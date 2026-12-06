// External scanner for tree-sitter-go-mod (fork).
//
// A directive ends with a newline; modfile also ends the last one at the end
// of the file. The newline token is external so that this scanner can give a
// zero-width newline there (after blanks, or a CR). Real newlines are left to
// the internal lexer. Stateless.

#include "tree_sitter/parser.h"

enum TokenType { NEWLINE, ERROR_SENTINEL };

void *tree_sitter_gomod_external_scanner_create(void) { return NULL; }

void tree_sitter_gomod_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_gomod_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_gomod_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

bool tree_sitter_gomod_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  if (valid_symbols[ERROR_SENTINEL] || !valid_symbols[NEWLINE]) return false;
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
    lexer->advance(lexer, true);
  }
  if (!lexer->eof(lexer)) return false;
  lexer->result_symbol = NEWLINE;
  return true;
}
