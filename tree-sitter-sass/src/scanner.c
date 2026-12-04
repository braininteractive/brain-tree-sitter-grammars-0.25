/**
 * @file External scanner for Sass indented syntax
 *
 * This scanner handles:
 * - Indentation tracking (INDENT/DEDENT tokens)
 * - Newline detection
 * - String content parsing with interpolation support
 */

#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <string.h>
#include <wctype.h>

enum TokenType {
  INDENT,
  DEDENT,
  NEWLINE,
  STRING_CONTENT,
  ERROR_SENTINEL,
  DESCENDANT_OP,
  PSEUDO_CLASS_COLON,
  SINGLE_QUOTED_STRING_CONTENT,
  UNQUOTED_URL,
  INDENTED_COMMENT,
  LEADING_CHILD_COMBINATOR,
  LEADING_SIBLING_COMBINATOR,
  LEADING_ADJACENT_SIBLING_COMBINATOR,
};

#define MAX_INDENT_DEPTH 100

typedef struct {
  uint16_t indent_stack[MAX_INDENT_DEPTH];
  uint8_t stack_size;
  uint8_t dedent_count;
  // Whether the newline that ends a last line without one was produced.
  uint8_t eof_newline;
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

void *tree_sitter_sass_external_scanner_create() {
  Scanner *scanner = ts_calloc(1, sizeof(Scanner));
  scanner->stack_size = 0;
  scanner->dedent_count = 0;
  scanner->indent_stack[0] = 0;
  return scanner;
}

void tree_sitter_sass_external_scanner_destroy(void *payload) {
  ts_free(payload);
}

unsigned tree_sitter_sass_external_scanner_serialize(void *payload,
                                                     char *buffer) {
  Scanner *scanner = payload;
  unsigned size = 0;

  buffer[size++] = scanner->stack_size;
  buffer[size++] = scanner->dedent_count;
  buffer[size++] = scanner->eof_newline;

  for (uint8_t i = 0; i < scanner->stack_size &&
                      size < TREE_SITTER_SERIALIZATION_BUFFER_SIZE - 2;
       i++) {
    buffer[size++] = scanner->indent_stack[i] & 0xFF;
    buffer[size++] = (scanner->indent_stack[i] >> 8) & 0xFF;
  }

  return size;
}

void tree_sitter_sass_external_scanner_deserialize(void *payload,
                                                   const char *buffer,
                                                   unsigned length) {
  Scanner *scanner = payload;
  scanner->stack_size = 0;
  scanner->dedent_count = 0;
  scanner->eof_newline = 0;

  if (length == 0) {
    scanner->indent_stack[0] = 0;
    return;
  }

  unsigned i = 0;
  scanner->stack_size = buffer[i++];
  if (i >= length)
    return;
  scanner->dedent_count = buffer[i++];
  if (i >= length)
    return;
  scanner->eof_newline = buffer[i++];

  for (uint8_t j = 0; j < scanner->stack_size && i + 1 < length; j++) {
    scanner->indent_stack[j] =
        (unsigned char)buffer[i] | ((unsigned char)buffer[i + 1] << 8);
    i += 2;
  }
}

// The unquoted URL of `url(...)`: everything up to whitespace or `)`, in parts
// split by interpolations (`url(/img/bg#{$type}.png)`). Anything starting with
// a variable, or with a quote or a nested call, is left to the ordinary
// argument rules.
static bool scan_unquoted_url(TSLexer *lexer) {
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    skip(lexer);
  }
  int32_t c = lexer->lookahead;
  if (c == '"' || c == '\'' || c == ')' || c == '$' || lexer->eof(lexer)) {
    return false;
  }
  unsigned length = 0;
  while (!lexer->eof(lexer) && !iswspace(lexer->lookahead) && lexer->lookahead != ')') {
    c = lexer->lookahead;
    if (c == '(' || c == '"' || c == '\'') {
      return false;
    }
    if (c == '#') {
      lexer->mark_end(lexer);
      advance(lexer);
      if (lexer->lookahead == '{') {
        lexer->result_symbol = UNQUOTED_URL;
        return length > 0;
      }
      length++;
      continue;
    }
    if (c == '\\') {
      advance(lexer);
      if (lexer->eof(lexer)) {
        break;
      }
    }
    advance(lexer);
    length++;
  }
  lexer->mark_end(lexer);
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    advance(lexer);
  }
  if (lexer->lookahead != ')' || length == 0) {
    return false;
  }
  lexer->result_symbol = UNQUOTED_URL;
  return true;
}

// A `/*` comment without its `*/`: in the indented syntax it runs over the
// following lines indented more than it. A comment closed by `*/` is left to
// the `comment` token.
static bool scan_indented_comment(TSLexer *lexer) {
  uint32_t base = lexer->get_column(lexer);
  advance(lexer);
  if (lexer->lookahead != '*') {
    return false;
  }
  advance(lexer);
  for (;;) {
    if (lexer->eof(lexer)) {
      lexer->mark_end(lexer);
      lexer->result_symbol = INDENTED_COMMENT;
      return true;
    }
    int32_t c = lexer->lookahead;
    if (c == '*') {
      advance(lexer);
      if (lexer->lookahead == '/') {
        return false;
      }
      continue;
    }
    if (c != '\n' && c != '\r') {
      advance(lexer);
      continue;
    }
    lexer->mark_end(lexer);
    for (;;) {
      while (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
        advance(lexer);
      }
      uint32_t indent = 0;
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        indent += lexer->lookahead == '\t' ? 2 : 1;
        advance(lexer);
      }
      if (lexer->eof(lexer)) {
        lexer->result_symbol = INDENTED_COMMENT;
        return true;
      }
      if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
        continue;
      }
      if (indent <= base) {
        lexer->result_symbol = INDENTED_COMMENT;
        return true;
      }
      break;
    }
  }
}

static uint16_t current_indent(Scanner *scanner) {
  if (scanner->stack_size == 0)
    return 0;
  return scanner->indent_stack[scanner->stack_size - 1];
}

// After `name:` (the colon consumed): whether the line is a selector such as
// `a:hover` rather than a declaration `color:red`. As in Sass itself, it is a
// selector when the colon is directly followed by a name and the line either
// continues a selector list (ends with a comma) or has nested children.
static bool colon_starts_selector(Scanner *scanner, TSLexer *lexer) {
  int32_t c = lexer->lookahead;
  if (!(iswalpha(c) || c == '-' || c == '_' || c == '#' || c >= 0x80)) {
    return false;
  }
  int32_t last = 0;
  while (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
    c = lexer->lookahead;
    if (c == '"' || c == '\'') {
      advance(lexer);
      while (!lexer->eof(lexer) && lexer->lookahead != c && lexer->lookahead != '\n') {
        if (lexer->lookahead == '\\') {
          advance(lexer);
        }
        advance(lexer);
      }
      advance(lexer);
      last = c;
      continue;
    }
    if (c == '/') {
      advance(lexer);
      if (lexer->lookahead == '/') {
        break;
      }
      if (lexer->lookahead == '*') {
        while (!lexer->eof(lexer)) {
          advance(lexer);
          if (lexer->lookahead == '*') {
            advance(lexer);
            if (lexer->lookahead == '/') {
              advance(lexer);
              break;
            }
          }
        }
        continue;
      }
      last = '/';
      continue;
    }
    if (c != ' ' && c != '\t') {
      last = c;
    }
    advance(lexer);
  }
  if (last == ',') {
    return true;
  }
  // The indentation of the next non-blank line.
  for (;;) {
    while (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
      advance(lexer);
    }
    if (lexer->eof(lexer)) {
      return false;
    }
    while (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
      advance(lexer);
    }
    uint16_t indent = 0;
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      indent += lexer->lookahead == '\t' ? 2 : 1;
      advance(lexer);
    }
    if (lexer->eof(lexer)) {
      return false;
    }
    if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
      continue;
    }
    return indent > current_indent(scanner);
  }
}

bool tree_sitter_sass_external_scanner_scan(void *payload, TSLexer *lexer,
                                            const bool *valid_symbols) {
  Scanner *scanner = payload;

  if (valid_symbols[ERROR_SENTINEL]) {
    return false;
  }

  if (valid_symbols[UNQUOTED_URL]) {
    return scan_unquoted_url(lexer);
  }


  if (valid_symbols[DEDENT] && scanner->dedent_count > 0) {
    scanner->dedent_count--;
    if (scanner->stack_size > 0)
      scanner->stack_size--;
    lexer->result_symbol = DEDENT;
    return true;
  }

  // The text of a string up to its closing quote, an escape or an
  // interpolation: `"` strings may hold `'` and the reverse.
  if (valid_symbols[STRING_CONTENT] || valid_symbols[SINGLE_QUOTED_STRING_CONTENT]) {
    bool has_content = false;
    int32_t quote = valid_symbols[STRING_CONTENT] ? '"' : '\'';
    enum TokenType symbol = valid_symbols[STRING_CONTENT] ? STRING_CONTENT : SINGLE_QUOTED_STRING_CONTENT;

    while (!lexer->eof(lexer)) {
      if (lexer->lookahead == quote) {
        lexer->mark_end(lexer);
        lexer->result_symbol = symbol;
        return has_content;
      }

      if (lexer->lookahead == '\\') {
        lexer->mark_end(lexer);
        lexer->result_symbol = symbol;
        return has_content;
      }

      if (lexer->lookahead == '#') {
        lexer->mark_end(lexer);
        advance(lexer);
        if (lexer->lookahead == '{') {
          lexer->result_symbol = symbol;
          return has_content;
        }
        has_content = true;
        continue;
      }

      if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
        return false;
      }

      advance(lexer);
      has_content = true;
    }

    return false;
  }

  bool found_newline = false;
  uint16_t indent = 0;

  if (valid_symbols[PSEUDO_CLASS_COLON] && lexer->lookahead == ':') {
    advance(lexer);
    if (lexer->lookahead != ':') {
      lexer->mark_end(lexer);
      if (colon_starts_selector(scanner, lexer)) {
        lexer->result_symbol = PSEUDO_CLASS_COLON;
        return true;
      }
    }
    return false;
  }

  // The descendant combinator: blanks followed, on the same line, by the start
  // of another compound selector (`ul li`, `.a &`, `.a #{$b}`).
  if (valid_symbols[DESCENDANT_OP] && (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      skip(lexer);
    }
    int32_t c = lexer->lookahead;
    if (c == '.' || c == '#' || c == '[' || c == '*' || c == '&' || c == '%' || c == '_' || c == '\\' ||
        c == '-' || c >= 0x80 || iswalpha(c)) {
      lexer->mark_end(lexer);
      lexer->result_symbol = DESCENDANT_OP;
      return true;
    }
    if (c == ':') {
      // `a :hover` (a pseudo-class after a space), not a declaration `a: b`.
      lexer->mark_end(lexer);
      advance(lexer);
      if (iswalpha(lexer->lookahead) || lexer->lookahead == ':') {
        lexer->result_symbol = DESCENDANT_OP;
        return true;
      }
      return false;
    }
  }

  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    skip(lexer);
  }

  // A semicolon at the end of a line ends the statement with the newline.
  if (valid_symbols[NEWLINE] && lexer->lookahead == ';') {
    advance(lexer);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      advance(lexer);
    }
    if (lexer->lookahead == '/') {
      advance(lexer);
      if (lexer->lookahead != '/') {
        return false;
      }
      while (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
        advance(lexer);
      }
    }
    if (lexer->eof(lexer)) {
      lexer->mark_end(lexer);
      lexer->result_symbol = NEWLINE;
      scanner->dedent_count = scanner->stack_size;
      return true;
    }
    if (lexer->lookahead != '\n' && lexer->lookahead != '\r') {
      return false;
    }
  }

  while (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
    found_newline = true;
    skip(lexer);
    indent = 0;

    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      if (lexer->lookahead == ' ') {
        indent++;
      } else {
        indent += 2;
      }
      skip(lexer);
    }

    while (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
      skip(lexer);
      indent = 0;
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        if (lexer->lookahead == ' ') {
          indent++;
        } else {
          indent += 2;
        }
        skip(lexer);
      }
    }
  }

  // A last line without a newline: the end of the file ends its statement.
  if (valid_symbols[NEWLINE] && !found_newline && lexer->eof(lexer) && !scanner->eof_newline) {
    scanner->eof_newline = 1;
    found_newline = true;
  }

  if (valid_symbols[NEWLINE] && found_newline) {
    lexer->mark_end(lexer);
    lexer->result_symbol = NEWLINE;

    uint16_t current = current_indent(scanner);

    if (lexer->eof(lexer)) {
      scanner->dedent_count = scanner->stack_size;
    }

    return true;
  }

  if (valid_symbols[INDENT]) {
    uint16_t current = current_indent(scanner);

    if (lexer->get_column(lexer) == 0) {
      indent = 0;
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        if (lexer->lookahead == ' ') {
          indent++;
        } else {
          indent += 2;
        }
        skip(lexer);
      }
    } else {
      indent = lexer->get_column(lexer);
    }

    if (indent > current && !lexer->eof(lexer) && lexer->lookahead != '\n' &&
        lexer->lookahead != '\r') {
      if (scanner->stack_size < MAX_INDENT_DEPTH) {
        scanner->indent_stack[scanner->stack_size++] = indent;
      }
      lexer->mark_end(lexer);
      lexer->result_symbol = INDENT;
      return true;
    }
  }

  if (valid_symbols[DEDENT]) {
    uint16_t col = lexer->get_column(lexer);
    uint16_t current = current_indent(scanner);

    if (col < current && scanner->stack_size > 0) {
      uint8_t dedents = 0;
      for (int i = scanner->stack_size - 1; i >= 0; i--) {
        if (scanner->indent_stack[i] > col) {
          dedents++;
        } else {
          break;
        }
      }

      if (dedents > 0) {
        scanner->dedent_count = dedents - 1;
        scanner->stack_size--;
        lexer->result_symbol = DEDENT;
        return true;
      }
    }
  }

  if (valid_symbols[INDENTED_COMMENT] && lexer->lookahead == '/') {
    return scan_indented_comment(lexer);
  }

  // `>`, `~` or `+` starting a relative selector (`> li`). A `+` directly
  // followed by a name is the `+mixin` shorthand instead.
  int32_t c = lexer->lookahead;
  if ((c == '>' && valid_symbols[LEADING_CHILD_COMBINATOR]) ||
      (c == '~' && valid_symbols[LEADING_SIBLING_COMBINATOR]) ||
      (c == '+' && valid_symbols[LEADING_ADJACENT_SIBLING_COMBINATOR])) {
    lexer->result_symbol = c == '>'   ? LEADING_CHILD_COMBINATOR
                           : c == '~' ? LEADING_SIBLING_COMBINATOR
                                      : LEADING_ADJACENT_SIBLING_COMBINATOR;
    advance(lexer);
    lexer->mark_end(lexer);
    return c != '+' || lexer->lookahead == ' ' || lexer->lookahead == '\t';
  }

  return false;
}
