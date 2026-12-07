#include "string.h"
#include "tree_sitter/alloc.h"
#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <stdint.h>
#include <wctype.h>
enum TokenType {
  START_TAG_NAME,
  END_TAG_NAME,
  ERRONEOUS_END_TAG_NAME,
  START_DELIMITER,
  END_DELIMITER,
  COMMENT_CONTENT,
  IDENTIFIER_CONTENT,
  SET_START_DELIMITER_CONTENT,
  SET_END_DELIMITER_CONTENT,
  OLD_END_DELIMITER,
  TEXT,
};

#define DEFAULT_START_DELIMITER '{'
#define DEFAULT_END_DELIMITER '}'
#define DEFAULT_SIZE 2

typedef Array(char) String;

typedef struct {
  String tag_name;
} Tag;

static inline void tag_free(Tag *tag) { array_delete(&tag->tag_name); }

static inline Tag tag_new() {
  Tag tag;
  tag.tag_name = (String)array_new();
  return tag;
}

static inline bool tag_eq(const Tag *self, const Tag *other) {
  if (self->tag_name.size != other->tag_name.size) {
    return false;
  }
  if (memcmp(self->tag_name.contents, other->tag_name.contents,
             self->tag_name.size) != 0) {
    return false;
  }
  return true;
}

typedef struct {
  Array(Tag) tags;
  String start_delimiter;
  String end_delimiter;
  String old_end_delimiter;
  // The open sections that did not fit in the serialization buffer: how many
  // there are and where they sit in the stack (just above the serialized
  // ones). Each behaves as `placeholder` (`tag_new()`), exactly as when every
  // one of them was a stack entry, but deserializing no longer takes time
  // proportional to the nesting depth.
  unsigned unknown_index;
  unsigned unknown_count;
  Tag placeholder;
} Scanner;

// The number of open sections.
static inline unsigned stack_size(const Scanner *scanner) {
  return scanner->tags.size + scanner->unknown_count;
}

// The open section at `index`, 0 being the outermost.
static inline Tag *stack_at(Scanner *scanner, unsigned index) {
  if (index < scanner->unknown_index) {
    return &scanner->tags.contents[index];
  }
  if (index < scanner->unknown_index + scanner->unknown_count) {
    return &scanner->placeholder;
  }
  return &scanner->tags.contents[index - scanner->unknown_count];
}

// The innermost open section; the stack must not be empty.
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

static int get_delimiter(String delimiter, uint32_t i, char def) {
  if (delimiter.size >= i + 1)
    return *array_get(&delimiter, i);
  return def;
}

static String scan_tag_name(Scanner *scanner, TSLexer *lexer) {
  String tag_name = array_new();
  char first = get_delimiter(scanner->end_delimiter, 0, DEFAULT_END_DELIMITER);
  while (lexer->lookahead != first && !lexer->eof(lexer)) {
    if (iswspace(lexer->lookahead))
      break;

    array_push(&tag_name, lexer->lookahead);
    lexer->advance(lexer, false);
  }
  return tag_name;
}

static unsigned serialize(Scanner *scanner, char *buffer) {
  uint16_t tag_count =
      stack_size(scanner) > UINT16_MAX ? UINT16_MAX : stack_size(scanner);
  uint16_t serialized_tag_count = 0;

  unsigned size = sizeof(serialized_tag_count);
  memcpy(&buffer[size], &tag_count, sizeof(tag_count));
  size += sizeof(tag_count);

  for (; serialized_tag_count < tag_count; serialized_tag_count++) {
    const Tag *tag = stack_at(scanner, serialized_tag_count);
    uint32_t name_length = tag->tag_name.size;
    if (name_length > UINT8_MAX) {
      name_length = UINT8_MAX;
    }
    if (size + 2 + name_length >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
      break;
    }
    buffer[size++] = (char)name_length;
    strncpy(&buffer[size], tag->tag_name.contents, name_length);
    size += name_length;
  }

  memcpy(&buffer[0], &serialized_tag_count, sizeof(serialized_tag_count));

  uint32_t start_delimiter_length = scanner->start_delimiter.size;
  if (size + 2 + start_delimiter_length >=
      TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
    return size;
  }
  if (start_delimiter_length > UINT8_MAX) {
    start_delimiter_length = UINT8_MAX;
  }
  buffer[size++] = (char)start_delimiter_length;
  if (start_delimiter_length > 0) {
    strncpy(&buffer[size], scanner->start_delimiter.contents,
            start_delimiter_length);
    size += start_delimiter_length;
  }

  uint32_t end_delimiter_length = scanner->end_delimiter.size;
  if (size + 2 + end_delimiter_length >=
      TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
    return size;
  }
  if (end_delimiter_length > UINT8_MAX) {
    end_delimiter_length = UINT8_MAX;
  }
  buffer[size++] = (char)end_delimiter_length;
  if (end_delimiter_length > 0) {
    strncpy(&buffer[size], scanner->end_delimiter.contents,
            end_delimiter_length);
    size += end_delimiter_length;
  }

  uint32_t old_end_delimiter_length = scanner->old_end_delimiter.size;
  if (size + 2 + old_end_delimiter_length >=
      TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
    return size;
  }
  if (old_end_delimiter_length > UINT8_MAX) {
    old_end_delimiter_length = UINT8_MAX;
  }
  buffer[size++] = (char)old_end_delimiter_length;
  if (old_end_delimiter_length > 0) {
    strncpy(&buffer[size], scanner->old_end_delimiter.contents,
            old_end_delimiter_length);
    size += old_end_delimiter_length;
  }

  return size;
}

static void deserialize(Scanner *scanner, const char *buffer, unsigned length) {
  for (uint32_t i = 0; i < scanner->tags.size; i++) {
    tag_free(&scanner->tags.contents[i]);
  }
  array_clear(&scanner->tags);
  scanner->unknown_index = 0;
  scanner->unknown_count = 0;
  array_clear(&scanner->start_delimiter);
  array_clear(&scanner->end_delimiter);
  array_clear(&scanner->old_end_delimiter);

  if (length <= 0) {
    return;
  }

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
      if (size >= length) {
        tag_free(&tag);
        break;
      }
      uint16_t name_length = (uint8_t)buffer[size++];
      if (size + name_length > length) {
        tag_free(&tag);
        break;
      }
      array_reserve(&tag.tag_name, name_length);
      tag.tag_name.size = name_length;
      memcpy(tag.tag_name.contents, &buffer[size], name_length);
      size += name_length;
      push_tag(scanner, tag);
    }
    // The buffer had no more room for the other tags: they are unknown,
    // kept as a count above the ones read.
    scanner->unknown_index = scanner->tags.size;
    scanner->unknown_count = tag_count - iter;
  }

  // (serialize stops early when the buffer is full: read only what it wrote)
  if (size >= length) {
    return;
  }
  uint16_t start_delimiter_length = (uint8_t)buffer[size++];
  if (size + start_delimiter_length > length) {
    return;
  }
  if (start_delimiter_length > 0) {
    array_reserve(&scanner->start_delimiter, start_delimiter_length);
    scanner->start_delimiter.size = start_delimiter_length;
    memcpy(scanner->start_delimiter.contents, &buffer[size],
           start_delimiter_length);
    size += start_delimiter_length;
  }

  // (serialize stops early when the buffer is full: read only what it wrote)
  if (size >= length) {
    return;
  }
  uint16_t end_delimiter_length = (uint8_t)buffer[size++];
  if (size + end_delimiter_length > length) {
    return;
  }
  if (end_delimiter_length > 0) {
    array_reserve(&scanner->end_delimiter, end_delimiter_length);
    scanner->end_delimiter.size = end_delimiter_length;
    memcpy(scanner->end_delimiter.contents, &buffer[size],
           end_delimiter_length);
    size += end_delimiter_length;
  }

  // (serialize stops early when the buffer is full: read only what it wrote)
  if (size >= length) {
    return;
  }
  uint16_t old_end_delimiter_length = (uint8_t)buffer[size++];
  if (size + old_end_delimiter_length > length) {
    return;
  }
  if (old_end_delimiter_length > 0) {
    array_reserve(&scanner->old_end_delimiter, old_end_delimiter_length);
    scanner->old_end_delimiter.size = old_end_delimiter_length;
    memcpy(scanner->old_end_delimiter.contents, &buffer[size],
           old_end_delimiter_length);
    size += old_end_delimiter_length;
  }
}

static bool scan_start_tag_name(Scanner *scanner, TSLexer *lexer) {
  String tag_name = scan_tag_name(scanner, lexer);
  if (tag_name.size == 0) {
    array_delete(&tag_name);
    return false;
  }

  Tag tag = tag_new();
  tag.tag_name = tag_name;
  push_tag(scanner, tag);
  lexer->result_symbol = START_TAG_NAME;
  return true;
}

static bool scan_end_tag_name(Scanner *scanner, TSLexer *lexer) {
  String tag_name = scan_tag_name(scanner, lexer);

  if (tag_name.size == 0) {
    array_delete(&tag_name);
    return false;
  }

  Tag tag = tag_new();
  tag.tag_name = tag_name;
  if (stack_size(scanner) > 0 && tag_eq(stack_back(scanner), &tag)) {
    pop_tag(scanner);
    lexer->result_symbol = END_TAG_NAME;
  } else {
    lexer->result_symbol = ERRONEOUS_END_TAG_NAME;
  }

  tag_free(&tag);
  return true;
}

static bool scan_start_delimiter(Scanner *scanner, TSLexer *lexer) {
  int start_delimiter_max = scanner->start_delimiter.size == 0
                                ? DEFAULT_SIZE
                                : scanner->start_delimiter.size;
  for (int i = 0; i < start_delimiter_max; i++) {
    int current_delimiter =
        get_delimiter(scanner->start_delimiter, i, DEFAULT_START_DELIMITER);
    if (lexer->lookahead != current_delimiter) {
      return false;
    }
    lexer->advance(lexer, false);
  }

  lexer->result_symbol = START_DELIMITER;
  return true;
}

static bool scan_end_delimiter(Scanner *scanner, TSLexer *lexer) {
  int end_delimiter_max = scanner->end_delimiter.size == 0
                              ? DEFAULT_SIZE
                              : scanner->end_delimiter.size;
  for (int i = 0; i < end_delimiter_max; i++) {
    int current_delimiter =
        get_delimiter(scanner->end_delimiter, i, DEFAULT_END_DELIMITER);
    if (lexer->lookahead != current_delimiter) {
      return false;
    }
    lexer->advance(lexer, false);
  }

  lexer->result_symbol = END_DELIMITER;
  return true;
}

// Comment (and partial) content runs up to the full end delimiter: a lone
// `}` inside a comment is content.
static bool scan_comment_content(Scanner *scanner, TSLexer *lexer) {
  unsigned end_delimiter_max = scanner->end_delimiter.size == 0
                                   ? DEFAULT_SIZE
                                   : scanner->end_delimiter.size;
  int first = get_delimiter(scanner->end_delimiter, 0, DEFAULT_END_DELIMITER);
  for (;;) {
    if (lexer->eof(lexer))
      return false;
    if (lexer->lookahead == first) {
      lexer->mark_end(lexer);
      unsigned i = 0;
      while (i < end_delimiter_max &&
             lexer->lookahead ==
                 get_delimiter(scanner->end_delimiter, i, DEFAULT_END_DELIMITER)) {
        lexer->advance(lexer, false);
        i++;
      }
      if (i == end_delimiter_max) {
        break;
      }
      continue;
    }
    lexer->advance(lexer, false);
  }
  lexer->result_symbol = COMMENT_CONTENT;
  return true;
}

static bool scan_identifier_content(Scanner *scanner, TSLexer *lexer) {
  int first_end =
      get_delimiter(scanner->end_delimiter, 0, DEFAULT_END_DELIMITER);
  lexer->advance(lexer, false);
  while (lexer->lookahead != first_end && lexer->lookahead != '.') {
    if (lexer->eof(lexer))
      return false;
    if (iswspace(lexer->lookahead))
      break;

    lexer->advance(lexer, false);
  }
  lexer->result_symbol = IDENTIFIER_CONTENT;
  return true;
}

static bool scan_start_delimiter_content(Scanner *scanner, TSLexer *lexer) {
  String content = array_new();
  while (!iswspace(lexer->lookahead)) {
    if (lexer->lookahead == '=' || lexer->eof(lexer)) {
      array_delete(&content);
      return false;
    }
    array_push(&content, lexer->lookahead);
    lexer->advance(lexer, false);
  }
  if (content.size == 0) {
    array_delete(&content);
    return false;
  }

  array_delete(&scanner->start_delimiter);
  scanner->start_delimiter = content;
  lexer->result_symbol = SET_START_DELIMITER_CONTENT;
  return true;
}

static bool scan_end_delimiter_content(Scanner *scanner, TSLexer *lexer) {
  String content = array_new();
  // The new end delimiter runs up to `=`, or to the whitespace before it
  // (`{{= | | =}}`).
  while (lexer->lookahead != '=' && !iswspace(lexer->lookahead)) {
    if (lexer->eof(lexer)) {
      array_delete(&content);
      return false;
    }
    array_push(&content, lexer->lookahead);
    lexer->advance(lexer, false);
  }
  if (content.size == 0) {
    array_delete(&content);
    return false;
  }

  array_delete(&scanner->old_end_delimiter);
  scanner->old_end_delimiter = scanner->end_delimiter;
  scanner->end_delimiter = content;
  lexer->result_symbol = SET_END_DELIMITER_CONTENT;
  return true;
}

static bool scan_old_end_delimiter(Scanner *scanner, TSLexer *lexer) {
  int old_end_delimiter_max = scanner->old_end_delimiter.size == 0
                                  ? DEFAULT_SIZE
                                  : scanner->old_end_delimiter.size;
  for (int i = 0; i < old_end_delimiter_max; i++) {
    int current_delimiter =
        get_delimiter(scanner->old_end_delimiter, i, DEFAULT_END_DELIMITER);
    if (lexer->lookahead != current_delimiter) {
      return false;
    }
    lexer->advance(lexer, false);
  }

  lexer->result_symbol = OLD_END_DELIMITER;
  return true;
}

// Text runs up to the next start delimiter or the end of the file. A partial
// start delimiter (a lone `{`) and the end delimiter (`}}`) are plain text,
// as the specification has it. `matched` characters of a start delimiter have
// already been consumed by the caller (they are text).
static bool scan_text(Scanner *scanner, TSLexer *lexer, unsigned matched) {
  unsigned start_delimiter_max = scanner->start_delimiter.size == 0
                                     ? DEFAULT_SIZE
                                     : scanner->start_delimiter.size;
  unsigned size = matched;
  lexer->mark_end(lexer);
  while (!lexer->eof(lexer)) {
    int first = get_delimiter(scanner->start_delimiter, 0,
                              DEFAULT_START_DELIMITER);
    if (lexer->lookahead == first) {
      lexer->mark_end(lexer);
      unsigned i = 0;
      while (i < start_delimiter_max &&
             lexer->lookahead ==
                 get_delimiter(scanner->start_delimiter, i,
                               DEFAULT_START_DELIMITER)) {
        lexer->advance(lexer, false);
        i++;
      }
      if (i == start_delimiter_max) {
        break;  // a tag starts: the text ends before it
      }
      size += i;
      lexer->mark_end(lexer);
      continue;
    }
    lexer->advance(lexer, false);
    size++;
    lexer->mark_end(lexer);
  }
  if (size == 0) {
    return false;
  }
  lexer->result_symbol = TEXT;
  return true;
}

// At a first character of the start delimiter: the delimiter, or text that
// begins with a partial delimiter (`{ `).
static bool scan_start_delimiter_or_text(Scanner *scanner, TSLexer *lexer,
                                         const bool *valid_symbols) {
  unsigned start_delimiter_max = scanner->start_delimiter.size == 0
                                     ? DEFAULT_SIZE
                                     : scanner->start_delimiter.size;
  unsigned i = 0;
  while (i < start_delimiter_max &&
         lexer->lookahead ==
             get_delimiter(scanner->start_delimiter, i,
                           DEFAULT_START_DELIMITER)) {
    lexer->advance(lexer, false);
    i++;
  }
  // A start delimiter at the end of a line opens no tag (`new Map() {{`
  // followed by a line break, as jmustache reads it): it is text.
  if (i == start_delimiter_max && valid_symbols[TEXT] &&
      (lexer->lookahead == '\n' || lexer->lookahead == '\r')) {
    return scan_text(scanner, lexer, i);
  }
  if (i == start_delimiter_max) {
    if (!valid_symbols[START_DELIMITER]) {
      return false;
    }
    lexer->result_symbol = START_DELIMITER;
    return true;
  }
  if (!valid_symbols[TEXT]) {
    return false;
  }
  return scan_text(scanner, lexer, i);
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {

  while (iswspace(lexer->lookahead)) {
    lexer->advance(lexer, true);
  }

  int first_start =
      get_delimiter(scanner->start_delimiter, 0, DEFAULT_START_DELIMITER);
  int first_end =
      get_delimiter(scanner->end_delimiter, 0, DEFAULT_END_DELIMITER);

  bool error_recovery = valid_symbols[START_DELIMITER] &&
                        valid_symbols[END_DELIMITER] && valid_symbols[TEXT];
  if (!error_recovery && lexer->lookahead == first_start &&
      (valid_symbols[START_DELIMITER] || valid_symbols[TEXT])) {
    return scan_start_delimiter_or_text(scanner, lexer, valid_symbols);
  }
  if (valid_symbols[START_DELIMITER] && lexer->lookahead == first_start) {
    return scan_start_delimiter(scanner, lexer);
  }
  if (valid_symbols[END_DELIMITER] && lexer->lookahead == first_end) {
    return scan_end_delimiter(scanner, lexer);
  }
  // (not during error recovery, where a comment would run to the end of the
  // file at every position)
  if (valid_symbols[COMMENT_CONTENT] && !error_recovery) {
    return scan_comment_content(scanner, lexer);
  }
  if (valid_symbols[IDENTIFIER_CONTENT] && lexer->lookahead != first_start &&
      lexer->lookahead != first_end && lexer->lookahead != '&' &&
      lexer->lookahead != '^' && lexer->lookahead != '=' &&
      lexer->lookahead != '/' && lexer->lookahead != '!' &&
      lexer->lookahead != '#' && lexer->lookahead != '.' &&
      lexer->lookahead != '>' && lexer->lookahead != '$' &&
      lexer->lookahead != '<') {
    return scan_identifier_content(scanner, lexer);
  }
  if (valid_symbols[SET_START_DELIMITER_CONTENT]) {
    return scan_start_delimiter_content(scanner, lexer);
  }
  if (valid_symbols[SET_END_DELIMITER_CONTENT]) {
    return scan_end_delimiter_content(scanner, lexer);
  }
  if (valid_symbols[OLD_END_DELIMITER]) {
    return scan_old_end_delimiter(scanner, lexer);
  }

  if (valid_symbols[TEXT] && !error_recovery && !lexer->eof(lexer) &&
      lexer->lookahead != first_start) {
    return scan_text(scanner, lexer, 0);
  }

  if (valid_symbols[START_TAG_NAME]) {
    return scan_start_tag_name(scanner, lexer);
  }
  if (valid_symbols[END_TAG_NAME] || valid_symbols[ERRONEOUS_END_TAG_NAME]) {
    return scan_end_tag_name(scanner, lexer);
  }

  return false;
}

void *tree_sitter_mustache_external_scanner_create(void) {
  Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
  scanner->placeholder = tag_new();
  return scanner;
}

void tree_sitter_mustache_external_scanner_destroy(void *payload) {
  Scanner *scanner = (Scanner *)payload;
  for (unsigned i = 0; i < scanner->tags.size; i++) {
    tag_free(&scanner->tags.contents[i]);
  }
  array_delete(&scanner->tags);
  array_delete(&scanner->start_delimiter);
  array_delete(&scanner->end_delimiter);
  array_delete(&scanner->old_end_delimiter);
  ts_free(scanner);
}

unsigned tree_sitter_mustache_external_scanner_serialize(void *payload,
                                                         char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  return serialize(scanner, buffer);
}

void tree_sitter_mustache_external_scanner_deserialize(void *payload,
                                                       const char *buffer,
                                                       unsigned length) {
  Scanner *scanner = (Scanner *)payload;
  deserialize(scanner, buffer, length);
}

bool tree_sitter_mustache_external_scanner_scan(void *payload, TSLexer *lexer,
                                                const bool *valid_symbols) {
  Scanner *scanner = (Scanner *)payload;
  return scan(scanner, lexer, valid_symbols);
}
