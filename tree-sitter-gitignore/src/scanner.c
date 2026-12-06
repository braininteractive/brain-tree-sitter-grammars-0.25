// External scanner for tree-sitter-gitignore (fork).
//
// git trims the trailing spaces of every line, the last one included, also
// when the file does not end with a newline. Inside a line the newline token
// takes them (at most 64); on the last line nothing follows them but the end
// of the file, which only a scanner can see.
//
// Spaces are read a run at a time: at the first space of a run the scanner
// looks at the whole run once, and at what follows it. Trailing spaces before
// a newline are left to the newline token of the grammar; trailing spaces at
// the end of the file are one token; the spaces of a run inside a pattern are
// pattern characters, one token each, and the number still to come is kept in
// the state, so the run is not looked at again from each of its spaces. As
// with the newline token, only the last 64 spaces of a run count as trailing.

#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <stdint.h>
#include <string.h>

enum TokenType { EOF_SPACES, INNER_SPACE, ESCAPE_FOLLOWS };

#define MAX_TRAILING 64

typedef struct {
  // the spaces of the current run that are still pattern characters
  uint32_t inner;
} Scanner;

void *tree_sitter_gitignore_external_scanner_create(void) { return ts_calloc(1, sizeof(Scanner)); }

void tree_sitter_gitignore_external_scanner_destroy(void *payload) { ts_free(payload); }

unsigned tree_sitter_gitignore_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *s = (Scanner *)payload;
  memcpy(buffer, &s->inner, sizeof(s->inner));
  return sizeof(s->inner);
}

void tree_sitter_gitignore_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *s = (Scanner *)payload;
  s->inner = 0;
  if (length == sizeof(s->inner)) {
    memcpy(&s->inner, buffer, sizeof(s->inner));
  }
}

bool tree_sitter_gitignore_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *s = (Scanner *)payload;
  // Right after a backslash a space is escaped, and during error recovery
  // every token is valid: both are left to the grammar.
  if (valid_symbols[ESCAPE_FOLLOWS] || lexer->lookahead != ' ') {
    s->inner = 0;
    return false;
  }
  if (s->inner > 0 && valid_symbols[INNER_SPACE]) {
    lexer->advance(lexer, false);
    s->inner--;
    lexer->result_symbol = INNER_SPACE;
    return true;
  }
  s->inner = 0;
  if (!valid_symbols[EOF_SPACES] && !valid_symbols[INNER_SPACE]) {
    return false;
  }

  // The first space is the token if the run is inside a pattern.
  lexer->advance(lexer, false);
  lexer->mark_end(lexer);
  uint32_t n = 1;
  while (lexer->lookahead == ' ') {
    lexer->advance(lexer, false);
    if (n < UINT32_MAX) {
      n++;
    }
  }
  if (lexer->lookahead == '\r') {
    lexer->advance(lexer, false);
  }
  bool at_eof = lexer->eof(lexer);
  bool trailing = at_eof || lexer->lookahead == '\n';

  uint32_t inner = n;
  if (trailing) {
    inner = n > MAX_TRAILING ? n - MAX_TRAILING : 0;
  }
  if (inner > 0) {
    if (!valid_symbols[INNER_SPACE]) {
      return false;
    }
    s->inner = inner - 1;
    lexer->result_symbol = INNER_SPACE;
    return true;
  }
  if (at_eof && valid_symbols[EOF_SPACES]) {
    lexer->mark_end(lexer);
    lexer->result_symbol = EOF_SPACES;
    return true;
  }
  // Trailing spaces before a newline: the newline token of the grammar.
  return false;
}
