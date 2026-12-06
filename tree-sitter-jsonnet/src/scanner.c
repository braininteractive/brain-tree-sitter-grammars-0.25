// https://github.com/Azganoth/tree-sitter-lua/blob/master/src/scanner.cc
// https://github.com/MunifTanjim/tree-sitter-lua/
// and now here

#include <wctype.h>
#include <stdio.h>
#include <stdlib.h>
#include "tree_sitter/parser.h"

enum TokenType {
  STRING_START,
  STRING_CONTENT,
  STRING_END,
  VERBATIM_STRING_START,
};

// Scanner state must live in the per-parser payload, not in globals:
// parsers on different threads would otherwise race on shared state.
typedef struct {
  uint8_t inside_node;
  char ending_char;
  uint8_t level_count;
  // @'...' / @"...": no escapes; a doubled quote stands for one quote.
  uint8_t verbatim;
} Scanner;

static inline void consume(TSLexer *lexer) { lexer->advance(lexer, false); }
static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static inline bool consume_char(char c, TSLexer *lexer) {
  if (lexer->lookahead != c) {
    return false;
  }

  consume(lexer);
  return true;
}

static inline uint8_t consume_and_count_char(char c, TSLexer *lexer) {
  uint8_t count = 0;
  while (lexer->lookahead == c) {
    ++count;
    consume(lexer);
  }
  return count;
}

static inline void skip_whitespaces(TSLexer *lexer) {
  while (iswspace(lexer->lookahead)) {
    skip(lexer);
  }
}

void *tree_sitter_jsonnet_external_scanner_create() {
  return calloc(1, sizeof(Scanner));
}
void tree_sitter_jsonnet_external_scanner_destroy(void *payload) { free(payload); }

enum InsideNode { INSIDE_NONE,  INSIDE_STRING };

static inline void reset_state(Scanner *scanner) {
  scanner->inside_node = INSIDE_NONE;
  scanner->ending_char = 0;
  scanner->level_count = 0;
  scanner->verbatim = 0;
}

unsigned tree_sitter_jsonnet_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = payload;
  buffer[0] = scanner->inside_node;
  buffer[1] = scanner->ending_char;
  buffer[2] = scanner->level_count;
  buffer[3] = scanner->verbatim;
  return 4;
}

void tree_sitter_jsonnet_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = payload;
  reset_state(scanner);
  if (length == 0) return;
  scanner->inside_node = buffer[0];
  if (length == 1) return;
  scanner->ending_char = buffer[1];
  if (length == 2) return;
  scanner->level_count = buffer[2];
  if (length == 3) return;
  scanner->verbatim = buffer[3];
}

static bool scan_block_start(TSLexer *lexer) {
  if (consume_char('|', lexer) && consume_char('|', lexer) && consume_char('|', lexer)) {
    return true;
  }

  return false;
}

static bool scan_block_end(TSLexer *lexer) {
  if (consume_char('|', lexer) && consume_char('|', lexer) && consume_char('|', lexer)) {
    return true;
  }

  return false;
}

static void consume_line(TSLexer *lexer) {
  while (lexer->lookahead != '\n' && !lexer->eof(lexer)) {
    consume(lexer);
  }
  if (!lexer->eof(lexer)) {
    consume(lexer);
  }
}

// fork: a text block is `|||`, an optional `-`, the end of that line, then
// lines up to the closing `|||`. As in go-jsonnet, the first non-blank line
// sets the indentation and every later line that starts with it is content,
// even one that holds `|||`; the block closes at the first line that does
// not, where `|||` follows whitespace. The content token stops right before
// that `|||`. Lines go-jsonnet rejects (an unindented first line, a short
// line that is not the closing one) are kept as content.
#define BLOCK_INDENT_MAX 128

static bool scan_block_content(TSLexer *lexer) {
  consume_line(lexer); // the `-` chomp marker and trailing whitespace
  char indent[BLOCK_INDENT_MAX];
  unsigned indent_len = 0;
  bool have_indent = false;
  while (!lexer->eof(lexer)) {
    unsigned n = 0;
    if (!have_indent) {
      while ((lexer->lookahead == ' ' || lexer->lookahead == '\t') && n < BLOCK_INDENT_MAX) {
        indent[n++] = (char)lexer->lookahead;
        consume(lexer);
      }
      if (n == 0 && (lexer->lookahead == '\n' || lexer->lookahead == '\r')) {
        consume_line(lexer); // a blank line before the first one
        continue;
      }
      have_indent = true;
      indent_len = n;
      if (n > 0) {
        consume_line(lexer);
        continue;
      }
    } else {
      while (n < indent_len && lexer->lookahead == indent[n]) {
        consume(lexer);
        n++;
      }
      if (indent_len > 0 && n == indent_len) {
        consume_line(lexer);
        continue;
      }
    }
    // Not indented like the block: the closing line, or kept as content.
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      consume(lexer);
    }
    if (lexer->lookahead == '|') {
      lexer->mark_end(lexer);
      if (scan_block_end(lexer)) {
        return true;
      }
    }
    consume_line(lexer);
  }
  return false;
}

static bool scan_string_start(Scanner *scanner, TSLexer *lexer) {
  if (lexer->lookahead == '"' || lexer->lookahead == '\'') {
    scanner->inside_node = INSIDE_STRING;
    scanner->ending_char = lexer->lookahead;
    consume(lexer);
    return true;
  }

  if (scan_block_start(lexer)) {
    scanner->inside_node = INSIDE_STRING;
    return true;
  }

  return false;
}

static bool scan_string_end(Scanner *scanner, TSLexer *lexer) {
  if (scanner->ending_char == 0) { // block string
    return scan_block_end(lexer);
  }

  if (consume_char(scanner->ending_char, lexer)) {
    return true;
  }

  return false;
}

static bool scan_verbatim_content(Scanner *scanner, TSLexer *lexer) {
  for (;;) {
    if (lexer->eof(lexer)) {
      lexer->mark_end(lexer);
      return true;
    }
    if (lexer->lookahead == scanner->ending_char) {
      lexer->mark_end(lexer);
      consume(lexer);
      if (lexer->lookahead != scanner->ending_char) return true;
    }
    consume(lexer);
  }
}

static bool scan_string_content(Scanner *scanner, TSLexer *lexer) {
  if (scanner->ending_char == 0) { // block string
    return scan_block_content(lexer);
  }

  if (scanner->verbatim) {
    return scan_verbatim_content(scanner, lexer);
  }

  // Jsonnet strings may span lines.
  while (lexer->lookahead != 0 && lexer->lookahead != scanner->ending_char) {
    while (consume_char('\\', lexer) && consume_char('z', lexer)) continue;

    if (lexer->lookahead == 0) {
      return true;
    }

    consume(lexer);
  }

  return true;
}

bool tree_sitter_jsonnet_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *scanner = payload;
  if (scanner->inside_node == INSIDE_STRING) {
    if (valid_symbols[STRING_END] && scan_string_end(scanner, lexer)) {
      reset_state(scanner);
      lexer->result_symbol = STRING_END;
      return true;
    }

    if (valid_symbols[STRING_CONTENT] && scan_string_content(scanner, lexer)) {
      lexer->result_symbol = STRING_CONTENT;
      return true;
    }

    return false;
  }

  skip_whitespaces(lexer);

  // Only valid right after `@` (never together with STRING_START, unless the
  // parser is recovering from an error).
  if (valid_symbols[VERBATIM_STRING_START] && !valid_symbols[STRING_START] &&
      (lexer->lookahead == '"' || lexer->lookahead == '\'')) {
    scanner->inside_node = INSIDE_STRING;
    scanner->ending_char = lexer->lookahead;
    scanner->verbatim = 1;
    consume(lexer);
    lexer->result_symbol = VERBATIM_STRING_START;
    return true;
  }

  if (valid_symbols[STRING_START] && scan_string_start(scanner, lexer)) {
    lexer->result_symbol = STRING_START;
    return true;
  }


  return false;
}
