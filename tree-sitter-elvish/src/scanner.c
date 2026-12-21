// SPDX-License-Identifier: 0BSD
//
// Fork (fork.29): the bareword parts written right after another part, with
// no blank between: in a compound expression (`$x.txt`, `(f)/sub`) and in the
// key of an option or a map item (`&'a'b=`). As lexer tokens they were valid
// in the same states as `number`, and the generated lexer copied the whole
// `number` automaton for each of those states.
//
// A part is the longest run of bareword characters (in a key: without `=`),
// unless the lexer would take the same text as another token, as before:
//   - `@` alone, where `@` is valid (`{|&a=$x@ rest|}`);
//   - a port followed by `>`: a redirection (`(f)2>err`, `$x stdout>`);
//   - in the key of an option among command arguments, a run that goes on
//     past `=`: a bareword argument (`&'a'b=c`).

#include "tree_sitter/parser.h"

enum TokenType {
  IMMEDIATE_BAREWORD,
  IMMEDIATE_KEY_BAREWORD,
  IMMEDIATE_OPTION_KEY_BAREWORD,
  AT,
  ERROR_SENTINEL,
};

void *tree_sitter_elvish_external_scanner_create(void) { return NULL; }

void tree_sitter_elvish_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_elvish_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_elvish_external_scanner_deserialize(void *payload, const char *buffer,
                                                     unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

// The BAREWORD class of grammar.js: `[\p{L}\p{N}!%+,./:@\\_~=-]` or a
// character outside ASCII; a key has no `=`.
static bool is_bareword_char(int32_t c, bool key) {
  if (c >= 0x80) return c <= 0x10FFFF;
  if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) return true;
  switch (c) {
    case '!': case '%': case '+': case ',': case '-': case '.': case '/':
    case ':': case '@': case '\\': case '_': case '~':
      return true;
    case '=':
      return !key;
    default:
      return false;
  }
}

static bool text_is(const char *text, unsigned length, const char *word) {
  unsigned i = 0;
  for (; i < length && word[i]; i++) {
    if (text[i] != word[i]) return false;
  }
  return i == length && !word[i];
}

// PORT of grammar.js: `\d+`, `-`, `stdin`, `stdout` or `stderr`.
static bool is_port(const char *text, unsigned length, bool all_digits) {
  return all_digits || text_is(text, length, "-") || text_is(text, length, "stdin") ||
         text_is(text, length, "stdout") || text_is(text, length, "stderr");
}

bool tree_sitter_elvish_external_scanner_scan(void *payload, TSLexer *lexer,
                                              const bool *valid_symbols) {
  (void)payload;
  // Error recovery, where every token is valid: the lexer had no such part
  // there.
  if (valid_symbols[ERROR_SENTINEL]) return false;

  enum TokenType token;
  if (valid_symbols[IMMEDIATE_BAREWORD]) {
    token = IMMEDIATE_BAREWORD;
  } else if (valid_symbols[IMMEDIATE_KEY_BAREWORD]) {
    token = IMMEDIATE_KEY_BAREWORD;
  } else if (valid_symbols[IMMEDIATE_OPTION_KEY_BAREWORD]) {
    token = IMMEDIATE_OPTION_KEY_BAREWORD;
  } else {
    return false;
  }
  bool key = token != IMMEDIATE_BAREWORD;

  // The run; its first characters are kept to tell `@` and a port.
  char text[8];
  unsigned length = 0;
  bool all_digits = true;
  while (is_bareword_char(lexer->lookahead, key)) {
    int32_t c = lexer->lookahead;
    if (length < sizeof text) text[length] = c < 0x80 ? (char)c : '\0';
    if (c < '0' || c > '9') all_digits = false;
    length++;
    lexer->advance(lexer, false);
  }
  if (length == 0) return false;

  if (valid_symbols[AT] && text_is(text, length, "@")) return false;
  if (lexer->lookahead == '>' && is_port(text, length, all_digits)) return false;
  if (token == IMMEDIATE_OPTION_KEY_BAREWORD && lexer->lookahead == '=') return false;

  lexer->result_symbol = token;
  return true;
}
