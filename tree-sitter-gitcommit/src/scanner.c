#include <tree_sitter/parser.h>
#include <wctype.h>

enum TokenType { CONVENTIONAL_PREFIX, TRAILER_VALUE, EOF_TOKEN, COMMENT_TAIL };

void *tree_sitter_gitcommit_external_scanner_create() { return NULL; }

void tree_sitter_gitcommit_external_scanner_destroy(void *p) {}

void tree_sitter_gitcommit_external_scanner_reset(void *p) {}

unsigned tree_sitter_gitcommit_external_scanner_serialize(void *p,
                                                          char *buffer) {
  return 0;
}

void tree_sitter_gitcommit_external_scanner_deserialize(void *p, const char *b,
                                                        unsigned n) {}

bool tree_sitter_gitcommit_external_scanner_scan(void *payload, TSLexer *lexer,
                                                 const bool *valid_symbols) {
  // fork: zero-width end of input, so a subject needs no final newline
  if (valid_symbols[EOF_TOKEN] && lexer->eof(lexer)) {
    lexer->result_symbol = EOF_TOKEN;
    return true;
  }

  // fork: the text of a comment line that ends the input without a newline;
  // a line with a newline is left to the comment token of the grammar (not
  // during error recovery, where every token is valid)
  if (valid_symbols[COMMENT_TAIL] && !valid_symbols[CONVENTIONAL_PREFIX] &&
      lexer->lookahead != '\n' && lexer->lookahead != '\r' &&
      !lexer->eof(lexer)) {
    while (lexer->lookahead != '\n' && lexer->lookahead != '\r' &&
           !lexer->eof(lexer)) {
      lexer->advance(lexer, false);
    }
    if (!lexer->eof(lexer)) {
      return false;
    }
    lexer->result_symbol = COMMENT_TAIL;
    return true;
  }

  if (valid_symbols[CONVENTIONAL_PREFIX]) {
    lexer->result_symbol = CONVENTIONAL_PREFIX;
    if (iswcntrl(lexer->lookahead) || iswspace(lexer->lookahead) ||
        lexer->lookahead == ':' || lexer->lookahead == '!' ||
        lexer->lookahead == '\0') {
      return false;
    }
    lexer->advance(lexer, false);

    while (!iswcntrl(lexer->lookahead) && !iswspace(lexer->lookahead) &&
           lexer->lookahead != ':' && lexer->lookahead != '!' &&
           lexer->lookahead != '(' && lexer->lookahead != ')' &&
           lexer->lookahead != '\0') {
      lexer->advance(lexer, false);
    }
    lexer->mark_end(lexer);

    if (lexer->lookahead == '(') {
      lexer->advance(lexer, false);

      if (lexer->lookahead == ')') {
        return false;
      }

      while (!iswcntrl(lexer->lookahead) && lexer->lookahead != '(' &&
             lexer->lookahead != ')' && lexer->lookahead != '\0') {
        lexer->advance(lexer, false);
      }

      if (lexer->lookahead != ')') {
        return false;
      }
      lexer->advance(lexer, false);
    }

    if (lexer->lookahead == '!') {
      lexer->advance(lexer, false);
    }

    return lexer->lookahead == ':' || lexer->lookahead == 0xff1a;
  }

  return false;
}
