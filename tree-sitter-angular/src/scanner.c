#include "tag.h"
#include "tree_sitter/parser.h"

#include <wctype.h>

enum TokenType {
  START_TAG_NAME,
  SCRIPT_START_TAG_NAME,
  STYLE_START_TAG_NAME,
  END_TAG_NAME,
  ERRONEOUS_END_TAG_NAME,
  SELF_CLOSING_TAG_DELIMITER,
  IMPLICIT_END_TAG,
  RAW_TEXT,
  COMMENT,
  INTERPOLATION_START,
  INTERPOLATION_END,
  CONTROL_FLOW_START,
  EMPTY_QUOTED_STRING,
  NON_NULL_ASSERTION,
  LOOSE_LT,
  LOOSE_AT,
};

typedef struct {
  Array(Tag) tags;
  // The open elements that did not fit in the serialization buffer: how many
  // there are and where they sit in the stack (just above the serialized
  // ones). Each behaves as `placeholder` (`tag_new()`), exactly as when every
  // one of them was a stack entry, but deserializing no longer takes time
  // proportional to the nesting depth.
  unsigned unknown_index;
  unsigned unknown_count;
  Tag placeholder;
} Scanner;

#define MAX(a, b) ((a) > (b) ? (a) : (b))

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static inline bool is_ascii_alpha(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
}

// The number of open elements.
static inline unsigned stack_size(const Scanner *scanner) {
  return scanner->tags.size + scanner->unknown_count;
}

// The open element at `index`, 0 being the outermost.
static inline Tag *stack_at(Scanner *scanner, unsigned index) {
  if (index < scanner->unknown_index) {
    return &scanner->tags.contents[index];
  }
  if (index < scanner->unknown_index + scanner->unknown_count) {
    return &scanner->placeholder;
  }
  return &scanner->tags.contents[index - scanner->unknown_count];
}

// The innermost open element; the stack must not be empty.
static inline Tag *stack_back(Scanner *scanner) {
  return stack_at(scanner, stack_size(scanner) - 1);
}

static inline void push_tag(Scanner *scanner, Tag tag) {
  array_push(&scanner->tags, tag);
}

static void pop_tag(Scanner *scanner) {
  if (scanner->unknown_count > 0 &&
      scanner->tags.size == scanner->unknown_index) {
    scanner->unknown_count--;
    return;
  }
  Tag popped_tag = array_pop(&scanner->tags);
  tag_free(&popped_tag);
  if (scanner->unknown_index > scanner->tags.size) {
    scanner->unknown_index = scanner->tags.size;
  }
}

static unsigned serialize(Scanner *scanner, char *buffer) {
  uint16_t tag_count =
      stack_size(scanner) > UINT16_MAX ? UINT16_MAX : stack_size(scanner);
  uint16_t serialized_tag_count = 0;

  unsigned size = sizeof(tag_count);
  memcpy(&buffer[size], &tag_count, sizeof(tag_count));
  size += sizeof(tag_count);

  for (; serialized_tag_count < tag_count; serialized_tag_count++) {
    const Tag *tag = stack_at(scanner, serialized_tag_count);

    if (tag->type == CUSTOM) {
      unsigned name_length = tag->custom_tag_name.size;
      if (name_length > UINT8_MAX) {
        name_length = UINT8_MAX;
      }

      if (size + 2 + name_length >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
        break;
      }

      // TODO try to cast to char
      buffer[size++] =
          (unsigned char)tag->type; // <-- This is because otherwise it is read
                                    // as a negative value
      buffer[size++] = (unsigned char)name_length;
      strncpy(&buffer[size], tag->custom_tag_name.contents, name_length);
      size += name_length;
    } else {
      if (size + 1 >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
        break;
      }
      buffer[size++] = (char)tag->type;
    }
  }

  memcpy(&buffer[0], &serialized_tag_count, sizeof(serialized_tag_count));
  return size;
}

static void deserialize(Scanner *scanner, const char *buffer, unsigned length) {
  for (unsigned i = 0; i < scanner->tags.size; i++) {
    tag_free(&scanner->tags.contents[i]);
  }

  array_clear(&scanner->tags);
  scanner->unknown_index = 0;
  scanner->unknown_count = 0;

  if (length > 0) {
    unsigned size = 0;
    uint16_t tag_count = 0;
    uint16_t serialized_tag_count = 0;

    memcpy(&serialized_tag_count, &buffer[size], sizeof(serialized_tag_count));
    size += sizeof(serialized_tag_count);

    memcpy(&tag_count, &buffer[size], sizeof(tag_count));
    size += sizeof(tag_count);

    array_reserve(&scanner->tags, serialized_tag_count);

    if (tag_count > 0) {
      unsigned iter = 0;

      for (iter = 0; iter < serialized_tag_count; iter++) {
        Tag tag = tag_new();

        // Try to cast to char
        tag.type =
            (unsigned char)buffer[size++]; // <-- This is because otherwise it
                                           // is read as a negative value
        if (tag.type == CUSTOM) {
          uint16_t name_length = (uint8_t)buffer[size++];
          array_reserve(&tag.custom_tag_name, name_length);
          tag.custom_tag_name.size = name_length;
          memcpy(tag.custom_tag_name.contents, &buffer[size], name_length);
          size += name_length;
        }
        push_tag(scanner, tag);
      }
      // The buffer had no more room for the other tags: they are
      // unknown, kept as a count above the ones read.
      scanner->unknown_index = scanner->tags.size;
      scanner->unknown_count = tag_count - iter;
    }
  }
}

static String scan_tag_name(TSLexer *lexer) {
  String tag_name = array_new();

  while (iswalnum(lexer->lookahead) || lexer->lookahead == '-' ||
         lexer->lookahead == ':') {
    array_push(&tag_name, towupper(lexer->lookahead));
    advance(lexer);
  }

  return tag_name;
}

static bool scan_comment(TSLexer *lexer) {
  if (lexer->lookahead != '-') {
    return false;
  }
  advance(lexer);

  if (lexer->lookahead != '-') {
    return false;
  }
  advance(lexer);

  unsigned dashes = 0;
  while (lexer->lookahead) {
    switch (lexer->lookahead) {
    case '-':
      ++dashes;
      break;
    case '>':
      if (dashes >= 2) {
        lexer->result_symbol = COMMENT;
        advance(lexer);
        lexer->mark_end(lexer);
        return true;
      }
    default:
      dashes = 0;
    }
    advance(lexer);
  }
  return false;
}

static bool scan_raw_text(Scanner *scanner, TSLexer *lexer) {
  if (stack_size(scanner) == 0) {
    return false;
  }

  lexer->mark_end(lexer);

  const char *end_delimiter = stack_back(scanner)->type == SCRIPT ? "</SCRIPT" : "</STYLE";

  unsigned delimiter_index = 0;
  while (lexer->lookahead) {
    if (towupper(lexer->lookahead) == end_delimiter[delimiter_index]) {
      delimiter_index++;
      if (delimiter_index == strlen(end_delimiter)) {
        break;
      }
      advance(lexer);
    } else {
      delimiter_index = 0;
      advance(lexer);
      lexer->mark_end(lexer);
    }
  }

  lexer->result_symbol = RAW_TEXT;
  return true;
}

static bool scan_implicit_end_tag(Scanner *scanner, TSLexer *lexer) {
  Tag *parent = stack_size(scanner) == 0 ? NULL : stack_back(scanner);

  bool is_closing_tag = false;
  if (lexer->lookahead == '/') {
    is_closing_tag = true;
    advance(lexer);
  } else {
    if (parent && tag_is_void(parent)) {
      pop_tag(scanner);
      lexer->result_symbol = IMPLICIT_END_TAG;
      return true;
    }
  }

  String tag_name = scan_tag_name(lexer);
  if (tag_name.size == 0 && !lexer->eof(lexer)) {
    array_delete(&tag_name);
    return false;
  }

  Tag next_tag = tag_for_name(tag_name);

  if (is_closing_tag) {
    // The tag correctly closes the topmost element on the stack
    if (stack_size(scanner) > 0 && tag_eq(stack_back(scanner), &next_tag)) {
      tag_free(&next_tag);
      return false;
    }

    // Otherwise, dig deeper and queue implicit end tags (to be nice in
    // the case of malformed HTML). The unknown tags all have the type of
    // `placeholder`.
    bool is_open = scanner->unknown_count > 0 &&
                   scanner->placeholder.type == next_tag.type;
    for (unsigned i = scanner->tags.size; i > 0 && !is_open; i--) {
      is_open = scanner->tags.contents[i - 1].type == next_tag.type;
    }
    if (is_open) {
      pop_tag(scanner);
      lexer->result_symbol = IMPLICIT_END_TAG;
      tag_free(&next_tag);
      return true;
    }
  } else if (
      parent &&
      (
        !tag_can_contain(parent, &next_tag) ||
        // An element still open at the end of the file ends there, as
        // Angular reads it.
        (parent->type != INTERPOLATION && lexer->eof(lexer))
      )
  ) {
    pop_tag(scanner);
    lexer->result_symbol = IMPLICIT_END_TAG;
    tag_free(&next_tag);
    return true;
  }

  tag_free(&next_tag);
  return false;
}

static bool scan_start_tag_name(Scanner *scanner, TSLexer *lexer) {
  String tag_name = scan_tag_name(lexer);
  if (tag_name.size == 0) {
    array_delete(&tag_name);
    return false;
  }

  Tag tag = tag_for_name(tag_name);
  push_tag(scanner, tag);

  switch (tag.type) {
  case SCRIPT:
    lexer->result_symbol = SCRIPT_START_TAG_NAME;
    break;
  case STYLE:
    lexer->result_symbol = STYLE_START_TAG_NAME;
    break;
  default:
    lexer->result_symbol = START_TAG_NAME;
    break;
  }
  return true;
}

static bool scan_end_tag_name(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  String tag_name = scan_tag_name(lexer);

  if (tag_name.size == 0) {
    array_delete(&tag_name);
    return false;
  }

  Tag tag = tag_for_name(tag_name);
  bool result = true;
  // A name that matches the innermost open element is its end tag even where
  // the grammar does not expect one: a parse branch that cannot close the
  // element then fails at once, instead of living on with an `erroneous_end_tag`.
  if (stack_size(scanner) > 0 && tag_eq(stack_back(scanner), &tag)) {
    pop_tag(scanner);
    lexer->result_symbol = END_TAG_NAME;
  } else if (valid_symbols[ERRONEOUS_END_TAG_NAME]) {
    lexer->result_symbol = ERRONEOUS_END_TAG_NAME;
  } else {
    result = false;
  }

  tag_free(&tag);
  return result;
}

static bool scan_self_closing_tag_delimiter(Scanner *scanner, TSLexer *lexer) {
  advance(lexer);
  if (lexer->lookahead == '>') {
    advance(lexer);
    if (stack_size(scanner) > 0) {
      pop_tag(scanner);
      lexer->result_symbol = SELF_CLOSING_TAG_DELIMITER;
    }
    return true;
  }
  return false;
}

// Whether the letters after an `@` begin with one of the block names Angular's
// lexer recognizes (a prefix match, as there: `@iffy` starts a block too).
static bool scan_block_name(TSLexer *lexer) {
  static const char *const NAMES[] = {
      "if",    "else",        "for",     "switch", "case", "default",
      "empty", "placeholder", "loading", "error",  "defer", "let",
  };
  char word[12];
  unsigned length = 0;
  while (length < sizeof(word) && is_ascii_alpha(lexer->lookahead)) {
    word[length++] = (char)lexer->lookahead;
    advance(lexer);
  }
  for (unsigned i = 0; i < sizeof(NAMES) / sizeof(NAMES[0]); i++) {
    size_t name_length = strlen(NAMES[i]);
    if (length >= name_length && memcmp(word, NAMES[i], name_length) == 0) {
      return true;
    }
  }
  return false;
}

// Between nodes of an element's content (not inside a tag, not in error recovery).
static inline bool in_element_content(const bool *valid_symbols) {
  return valid_symbols[IMPLICIT_END_TAG] && !valid_symbols[RAW_TEXT] &&
         !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME] &&
         !valid_symbols[ERRONEOUS_END_TAG_NAME];
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  if (valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] &&
      !valid_symbols[END_TAG_NAME]) {
    return scan_raw_text(scanner, lexer);
  }

  // A void element ends right after its start tag, as in Angular's parser
  // and tree-sitter-html: what follows (text, an interpolation, a block, the
  // `}` that closes a block) is its parent's content. A following `<` is
  // handled below.
  if (in_element_content(valid_symbols) && stack_size(scanner) > 0 &&
      tag_is_void(stack_back(scanner)) && lexer->lookahead != '<') {
    pop_tag(scanner);
    lexer->result_symbol = IMPLICIT_END_TAG;
    return true;
  }

  while (iswspace(lexer->lookahead)) {
    skip(lexer);
  }

  switch (lexer->lookahead) {
  case '<':
    lexer->mark_end(lexer);
    advance(lexer);

    if (lexer->lookahead == '!') {
      // A comment after a void element belongs to the element's parent.
      if (in_element_content(valid_symbols) && stack_size(scanner) > 0 &&
          tag_is_void(stack_back(scanner))) {
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        return true;
      }
      advance(lexer);
      return scan_comment(lexer);
    }

    // A `<` that starts no tag is text, as Angular reads it (`<span><</span>`,
    // `<{{ label }}`, `<?xml version="1.0"?>`); a void element before it ends
    // first.
    if (valid_symbols[LOOSE_LT] && !valid_symbols[START_TAG_NAME] &&
        !is_ascii_alpha(lexer->lookahead) && lexer->lookahead != '/' &&
        !(valid_symbols[IMPLICIT_END_TAG] && stack_size(scanner) > 0 &&
          tag_is_void(stack_back(scanner)))) {
      lexer->mark_end(lexer);
      lexer->result_symbol = LOOSE_LT;
      return true;
    }

    if (valid_symbols[IMPLICIT_END_TAG]) {
      return scan_implicit_end_tag(scanner, lexer);
    }
    break;

  case '\0':
    if (valid_symbols[IMPLICIT_END_TAG]) {
      return scan_implicit_end_tag(scanner, lexer);
    }
    break;

  case '/':
    if (valid_symbols[SELF_CLOSING_TAG_DELIMITER]) {
      return scan_self_closing_tag_delimiter(scanner, lexer);
    }
    break;

  case '{':
    // Not in error recovery, the only time `}}` is valid too: re-opening an
    // interpolation at each `{{` of a run made every recovery wrap the whole
    // error again (100k `{` took 10 s).
    if (valid_symbols[INTERPOLATION_START] && !valid_symbols[INTERPOLATION_END]) {
      lexer->mark_end(lexer);
      advance(lexer);

      if (lexer->lookahead == '{') {
        advance(lexer);
        lexer->mark_end(lexer);
        Tag tag = (Tag){INTERPOLATION, {0}};
        push_tag(scanner, tag);
        lexer->result_symbol = INTERPOLATION_START;
        return true;
      }
    }
    break;

  case '}':
    if (valid_symbols[INTERPOLATION_END]) {
      lexer->mark_end(lexer);
      advance(lexer);

    if (lexer->lookahead == '}' &&
        stack_size(scanner) > 0 &&
        stack_back(scanner)->type == INTERPOLATION) {
        advance(lexer);
        lexer->mark_end(lexer);
        // VEC_POP(scanner->tags);
        pop_tag(scanner);
        lexer->result_symbol = INTERPOLATION_END;
        return true;
      }
    }

    break;

  case '!':
    // A non-null assertion (`value!`), not the start of `!=`, `!==` or `!.`.
    if (valid_symbols[NON_NULL_ASSERTION] && !valid_symbols[START_TAG_NAME]) {
      advance(lexer);
      if (lexer->lookahead != '=' && lexer->lookahead != '.') {
        lexer->mark_end(lexer);
        lexer->result_symbol = NON_NULL_ASSERTION;
        return true;
      }
    }
    break;

  case '@':
    // As in Angular's lexer, `@` starts a block only before a block name or
    // `let` (`@if`, `@defer`, `@let`); any other `@` is text (`@angular/core`,
    // `user@example.com`).
    if (valid_symbols[CONTROL_FLOW_START] || valid_symbols[LOOSE_AT]) {
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol =
          valid_symbols[LOOSE_AT] && !(valid_symbols[CONTROL_FLOW_START] && scan_block_name(lexer))
              ? LOOSE_AT
              : CONTROL_FLOW_START;
      return true;
    }
    break;

  case '"':
    if (valid_symbols[EMPTY_QUOTED_STRING]) {
      lexer->mark_end(lexer);
      advance(lexer);
      if (lexer->lookahead == '"') {
        advance(lexer);
        lexer->mark_end(lexer);
        lexer->result_symbol = EMPTY_QUOTED_STRING;
        return true;
      }
    }
    break;

  default:
    if ((valid_symbols[START_TAG_NAME] || valid_symbols[END_TAG_NAME] ||
        valid_symbols[ERRONEOUS_END_TAG_NAME]) &&
        !valid_symbols[RAW_TEXT]) {
      return valid_symbols[START_TAG_NAME] ? scan_start_tag_name(scanner, lexer)
                                           : scan_end_tag_name(scanner, lexer, valid_symbols);
    }
  }

  return false;
}

void *tree_sitter_angular_external_scanner_create() {
  Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
  scanner->placeholder = tag_new();
  return scanner;
}

bool tree_sitter_angular_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *scanner = (Scanner *)payload;
  return scan(scanner, lexer, valid_symbols);
}

unsigned tree_sitter_angular_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  return serialize(scanner, buffer);
}

void tree_sitter_angular_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = (Scanner *)payload;
  deserialize(scanner, buffer, length);
}

void tree_sitter_angular_external_scanner_destroy(void *payload) {
  Scanner *scanner = (Scanner *)payload;
  for (unsigned i = 0; i < scanner->tags.size; i++) {
    tag_free(&scanner->tags.contents[i]);
  }
  array_delete(&scanner->tags);
  ts_free(scanner);
}
