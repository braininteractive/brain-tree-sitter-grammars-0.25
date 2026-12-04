// External scanner (fork): line ends and multi-line values.
//
// - LINE_END ends a setting, a section header or a comment: a newline, the end
//   of the file, or nothing before a comment that ends the line
//   (`[section] ; note`).
// - CONTINUATION / BLOCK_CONTINUATION is a newline followed by a line indented
//   deeper than the setting it continues (Python configparser; blank lines and
//   comment lines in between are skipped): that line is one more value of the
//   setting. After `name =` with no value on its line,
//   every deeper line continues it (BLOCK_CONTINUATION); after a value, only a
//   deeper line without `=` does (CONTINUATION), so an indented `key = value`
//   stays a setting of its own.
// - SETTING_START is zero-width, at the first character of a setting name; it
//   records the indentation the continuation lines are compared with.

#include "tree_sitter/parser.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>

enum TokenType {
  SETTING_START,
  CONTINUATION,
  BLOCK_CONTINUATION,
  LINE_END,
  ERROR_SENTINEL,
};

typedef struct {
  uint32_t indent; // column of the name of the setting being parsed
} Scanner;

static inline bool is_newline(int32_t c) { return c == '\r' || c == '\n'; }

static inline void skip_blanks(TSLexer *lexer) {
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    lexer->advance(lexer, true);
  }
}

// After the newline: is the next line a continuation of the current value?
// Blank lines and comment lines in between are skipped, as configparser does
// (they stay blank lines and comments of their own). Reads ahead without
// moving the end of the token.
static bool next_line_continues(Scanner *scanner, TSLexer *lexer, bool block) {
  for (;;) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      lexer->advance(lexer, false);
    }
    if (lexer->eof(lexer)) return false;
    int32_t c = lexer->lookahead;
    if (c == '#' || c == ';') {
      while (!lexer->eof(lexer) && !is_newline(lexer->lookahead)) lexer->advance(lexer, false);
    }
    if (is_newline(lexer->lookahead)) {
      if (lexer->lookahead == '\r') lexer->advance(lexer, false);
      if (lexer->lookahead == '\n') lexer->advance(lexer, false);
      continue;
    }
    if (lexer->eof(lexer)) return false;
    break;
  }
  if (lexer->get_column(lexer) <= scanner->indent) return false;
  if (block) return true;
  while (!lexer->eof(lexer) && !is_newline(lexer->lookahead)) {
    if (lexer->lookahead == '=') return false;
    lexer->advance(lexer, false);
  }
  return true;
}

static bool scan_line_end(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  // the token is zero-width unless a newline or the end of the file follows
  // (trailing blanks are then part of it)
  lexer->mark_end(lexer);
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    lexer->advance(lexer, false);
  }
  if (lexer->eof(lexer)) {
    if (!valid_symbols[LINE_END]) return false;
    lexer->mark_end(lexer);
    lexer->result_symbol = LINE_END;
    return true;
  }
  if ((lexer->lookahead == '#' || lexer->lookahead == ';') && valid_symbols[LINE_END] &&
      !valid_symbols[CONTINUATION] && !valid_symbols[BLOCK_CONTINUATION]) {
    // a comment after a section header or a name without a value: the line
    // ends before it and the comment follows
    lexer->result_symbol = LINE_END;
    return true;
  }
  if (!is_newline(lexer->lookahead)) return false;

  if (lexer->lookahead == '\r') lexer->advance(lexer, false);
  if (lexer->lookahead == '\n') lexer->advance(lexer, false);
  lexer->mark_end(lexer);

  if (valid_symbols[BLOCK_CONTINUATION] || valid_symbols[CONTINUATION]) {
    bool block = valid_symbols[BLOCK_CONTINUATION];
    if (next_line_continues(scanner, lexer, block)) {
      lexer->result_symbol = block ? BLOCK_CONTINUATION : CONTINUATION;
      return true;
    }
  }
  if (!valid_symbols[LINE_END]) return false;
  lexer->result_symbol = LINE_END;
  return true;
}

bool tree_sitter_ini_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *scanner = (Scanner *)payload;
  if (valid_symbols[ERROR_SENTINEL]) return false; // error recovery: leave it to the internal lexer

  if (valid_symbols[LINE_END] || valid_symbols[CONTINUATION] || valid_symbols[BLOCK_CONTINUATION]) {
    return scan_line_end(scanner, lexer, valid_symbols);
  }

  if (valid_symbols[SETTING_START]) {
    skip_blanks(lexer);
    int32_t c = lexer->lookahead;
    if (lexer->eof(lexer) || is_newline(c) || c == '[' || c == '#' || c == ';' || c == '=') return false;
    lexer->mark_end(lexer);
    scanner->indent = lexer->get_column(lexer);
    lexer->result_symbol = SETTING_START;
    return true;
  }
  return false;
}

void *tree_sitter_ini_external_scanner_create(void) { return calloc(1, sizeof(Scanner)); }

void tree_sitter_ini_external_scanner_destroy(void *payload) { free(payload); }

unsigned tree_sitter_ini_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  memcpy(buffer, &scanner->indent, sizeof(scanner->indent));
  return sizeof(scanner->indent);
}

void tree_sitter_ini_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = (Scanner *)payload;
  scanner->indent = 0;
  if (length == sizeof(scanner->indent)) memcpy(&scanner->indent, buffer, sizeof(scanner->indent));
}
