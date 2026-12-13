#include "tree_sitter/parser.h"

// SQL*Plus ends the statement it is reading on a line that holds only `/` (store
// and run it) or only `.` (store it without running it). After a statement
// without its `;` (`SELECT * FROM t` then a `/` line) such a line ends the
// statement. Elsewhere `/` is the division operator and `.` the member access,
// so the scanner checks that the character starts a line and is alone on it.

enum TokenType {
  SLASH_LINE,
  PERIOD_LINE,
};

void *tree_sitter_plsql_external_scanner_create(void) { return NULL; }

void tree_sitter_plsql_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_plsql_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_plsql_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static bool is_blank(int32_t c) { return c == ' ' || c == '\t' || c == '\r' || c == '\f' || c == '\v'; }

bool tree_sitter_plsql_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  if (!valid_symbols[SLASH_LINE] && !valid_symbols[PERIOD_LINE]) return false;
  // the character starts a line: skip the end of the current line and any blank lines
  bool new_line = false;
  for (;;) {
    if (lexer->lookahead == '\n') {
      new_line = true;
    } else if (!is_blank(lexer->lookahead)) {
      break;
    }
    lexer->advance(lexer, true);
  }
  if (!new_line) return false;
  if (lexer->lookahead == '/' && valid_symbols[SLASH_LINE]) {
    lexer->result_symbol = SLASH_LINE;
  } else if (lexer->lookahead == '.' && valid_symbols[PERIOD_LINE]) {
    lexer->result_symbol = PERIOD_LINE;
  } else {
    return false;
  }
  lexer->advance(lexer, false);
  // and is alone on it
  while (is_blank(lexer->lookahead)) lexer->advance(lexer, false);
  return lexer->lookahead == '\n' || lexer->eof(lexer);
}
