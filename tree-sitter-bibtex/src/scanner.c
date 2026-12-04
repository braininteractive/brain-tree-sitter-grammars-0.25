// External scanner for the entry key (`@article{key, ...}`).
//
// The key may be empty (`@misc{,`), and a token that can match the empty
// string is lexed without first skipping blanks, so `@book{ key,` used to
// yield an empty key followed by an error.  The scanner skips the blanks
// itself and then reads the key, possibly empty.

#include "tree_sitter/parser.h"

#include <stdbool.h>

enum TokenType {
  KEY_BRACE,
  KEY_PAREN,
};

void *tree_sitter_bibtex_external_scanner_create(void) { return NULL; }

void tree_sitter_bibtex_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_bibtex_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_bibtex_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static bool is_blank(int32_t c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v'; }

bool tree_sitter_bibtex_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  bool brace = valid_symbols[KEY_BRACE];
  bool paren = valid_symbols[KEY_PAREN];
  // Both are never expected at once except during error recovery.
  if (brace == paren) {
    return false;
  }
  while (is_blank(lexer->lookahead)) {
    lexer->advance(lexer, true);
  }
  // `key_brace` stops at `,`, a blank or `}`; `key_paren` at `,` or a blank.
  while (!lexer->eof(lexer) && lexer->lookahead != ',' && !is_blank(lexer->lookahead) &&
         !(brace && lexer->lookahead == '}')) {
    lexer->advance(lexer, false);
  }
  lexer->mark_end(lexer);
  lexer->result_symbol = brace ? KEY_BRACE : KEY_PAREN;
  return true;
}
