#include "tree_sitter/parser.h"

#include <wctype.h>

// The name of a function-like macro used as a member of an @interface or an
// @implementation: `RCT_EXPORT_MODULE()`, `RCT_EXPORT_METHOD(run:(id)x) { … }`.
// It is an upper-case word with an underscore, `[A-Z][A-Z0-9]*_[A-Z0-9_]*`,
// that `(` follows. The token ends at the word; the `(` is left to the grammar.
// Any other upper-case word is left to the grammar too, which reads it as a
// type (`MY_TYPE *x;`) or a keyword (`NS_INLINE`, `FOUNDATION_EXPORT`).

enum TokenType {
  MACRO_MEMBER_NAME,
};

void *tree_sitter_objc_external_scanner_create(void) { return NULL; }

void tree_sitter_objc_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_objc_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_objc_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static inline bool is_upper_or_digit(int32_t c) { return (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'); }

// Characters an identifier may continue with (`\p{XID_Continue}`, `$`, `\u` escapes).
static inline bool continues_identifier(int32_t c) {
  return (c >= 'a' && c <= 'z') || is_upper_or_digit(c) || c == '_' || c == '$' || c == '\\' || c >= 0x80;
}

bool tree_sitter_objc_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  if (!valid_symbols[MACRO_MEMBER_NAME]) {
    return false;
  }

  while (iswspace(lexer->lookahead)) {
    lexer->advance(lexer, true);
  }

  if (lexer->lookahead < 'A' || lexer->lookahead > 'Z') {
    return false;
  }
  lexer->advance(lexer, false);
  while (is_upper_or_digit(lexer->lookahead)) {
    lexer->advance(lexer, false);
  }
  if (lexer->lookahead != '_') {
    return false;
  }
  while (is_upper_or_digit(lexer->lookahead) || lexer->lookahead == '_') {
    lexer->advance(lexer, false);
  }
  if (continues_identifier(lexer->lookahead)) {
    return false;
  }
  lexer->mark_end(lexer);

  while (iswspace(lexer->lookahead)) {
    lexer->advance(lexer, false);
  }
  if (lexer->lookahead != '(') {
    return false;
  }
  lexer->result_symbol = MACRO_MEMBER_NAME;
  return true;
}
