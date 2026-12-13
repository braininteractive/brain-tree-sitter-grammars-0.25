#include "tree_sitter/parser.h"

// T-SQL comments: `-- ...` up to the end of the line, and `/* ... */`, which
// nest: a `/*` inside a comment opens a nested comment that needs its own `*/`
// (https://learn.microsoft.com/en-us/sql/t-sql/language-elements/slash-star-comment-transact-sql).

enum TokenType {
  COMMENT,
};

void *tree_sitter_tsql_external_scanner_create(void) { return NULL; }

void tree_sitter_tsql_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_tsql_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_tsql_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static bool is_space(int32_t c) {
  return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v';
}

bool tree_sitter_tsql_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  if (!valid_symbols[COMMENT]) return false;

  while (is_space(lexer->lookahead)) lexer->advance(lexer, true);

  if (lexer->lookahead == '-') {
    lexer->advance(lexer, false);
    if (lexer->lookahead != '-') return false;
    while (lexer->lookahead != '\n' && lexer->lookahead != '\r' && !lexer->eof(lexer)) {
      lexer->advance(lexer, false);
    }
    lexer->result_symbol = COMMENT;
    return true;
  }

  if (lexer->lookahead == '/') {
    lexer->advance(lexer, false);
    if (lexer->lookahead != '*') return false;
    lexer->advance(lexer, false);
    unsigned depth = 1;
    while (!lexer->eof(lexer)) {
      if (lexer->lookahead == '*') {
        lexer->advance(lexer, false);
        if (lexer->lookahead == '/') {
          lexer->advance(lexer, false);
          if (--depth == 0) {
            lexer->result_symbol = COMMENT;
            return true;
          }
        }
      } else if (lexer->lookahead == '/') {
        lexer->advance(lexer, false);
        if (lexer->lookahead == '*') {
          lexer->advance(lexer, false);
          depth++;
        }
      } else {
        lexer->advance(lexer, false);
      }
    }
    // no closing `*/`: not a comment
    return false;
  }

  return false;
}
