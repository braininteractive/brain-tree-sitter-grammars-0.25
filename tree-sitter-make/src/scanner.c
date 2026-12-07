// External scanner for tree-sitter-make. It keeps no state; every token is
// decided by the next character only:
//   _eof            zero-width: ends the last line of a file that has no
//                   trailing newline;
//   _empty_pattern  zero-width: the empty pattern of `$(var:=.o)`;
//   _empty_value    zero-width: the empty replacement of `$(var:.c=)`, the
//                   empty variable `$()`, the empty argument of `$(info )`;
//   _dollar_eol     a lone `$` at the end of a line (`PATTERN := ^a+$`);
//   _empty_line     zero-width: the empty value of `VPATH :=`;
//   _define_body    the body of a `define`, up to the line of its matching
//                   `endef`; nested define/endef pairs are counted as GNU make
//                   counts them (lines not starting with a tab, first word);
//   _empty_argument zero-width: an empty function argument before a comma,
//                   `$(if $(X),,y)`;
//   _empty_target   zero-width: the missing target of a rule line starting
//                   with `:` or `&:` (`: a.o`, which make ignores);
//   _automatic_name zero-width: after `$(` or `${`, an automatic-variable
//                   character that is the whole name, with an optional `D` or
//                   `F` (`$(@D)`, `$(<:.c=.o)`); `$(%-objs)` names another
//                   variable.

#include "tree_sitter/parser.h"

#include <string.h>

enum TokenType {
  EOF_TOKEN,
  EMPTY_PATTERN,
  EMPTY_VALUE,
  DOLLAR_EOL,
  EMPTY_LINE,
  DEFINE_BODY,
  EMPTY_ARGUMENT,
  EMPTY_TARGET,
  AUTOMATIC_NAME,
};

static bool is_line_end(TSLexer *lexer) {
  return lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->eof(lexer);
}

static bool is_blank_or_line_end(TSLexer *lexer) {
  return lexer->lookahead == ' ' || lexer->lookahead == '\t' || is_line_end(lexer);
}

// Reads the first word of a line into `word` (at most 7 letters) and returns
// whether it is followed by a blank or the end of the line.
static bool read_first_word(TSLexer *lexer, char word[8]) {
  unsigned n = 0;
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    lexer->advance(lexer, false);
  }
  while (lexer->lookahead >= 'a' && lexer->lookahead <= 'z') {
    if (n == 7) {
      word[0] = 0;
      return false;
    }
    word[n++] = (char)lexer->lookahead;
    lexer->advance(lexer, false);
  }
  word[n] = 0;
  return is_blank_or_line_end(lexer);
}

static bool same(const char *a, const char *b) {
  while (*a && *a == *b) {
    a++;
    b++;
  }
  return *a == *b;
}

static bool scan_define_body(TSLexer *lexer) {
  unsigned depth = 0;
  bool continued = false; // the previous line ended with a line continuation
  bool has_content = false;
  for (;;) {
    if (lexer->eof(lexer)) {
      return false; // no `endef`
    }
    // make only looks for directives in lines that do not start with a tab
    if (!continued && lexer->lookahead != '\t') {
      char word[8];
      if (read_first_word(lexer, word)) {
        if (same(word, "define")) {
          depth++;
        } else if (same(word, "endef")) {
          if (depth == 0) {
            return has_content; // the token ends where this line starts
          }
          depth--;
        }
      }
    }
    unsigned backslashes = 0;
    while (!is_line_end(lexer)) {
      backslashes = lexer->lookahead == '\\' ? backslashes + 1 : 0;
      lexer->advance(lexer, false);
    }
    continued = backslashes % 2 == 1;
    if (lexer->lookahead == '\r') {
      lexer->advance(lexer, false);
    }
    if (lexer->lookahead == '\n') {
      lexer->advance(lexer, false);
    }
    has_content = true;
    lexer->mark_end(lexer);
  }
}

void *tree_sitter_make_external_scanner_create(void) { return NULL; }

void tree_sitter_make_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_make_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_make_external_scanner_deserialize(void *payload, const char *buffer,
                                                   unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

bool tree_sitter_make_external_scanner_scan(void *payload, TSLexer *lexer,
                                            const bool *valid_symbols) {
  (void)payload;

  // Error recovery marks every symbol valid; none of these tokens helps there.
  if (valid_symbols[EOF_TOKEN] && valid_symbols[EMPTY_PATTERN] && valid_symbols[EMPTY_VALUE]) {
    return false;
  }

  if (valid_symbols[DEFINE_BODY]) {
    lexer->result_symbol = DEFINE_BODY;
    if (scan_define_body(lexer)) {
      return true;
    }
    return false;
  }

  if (valid_symbols[EOF_TOKEN] && lexer->eof(lexer)) {
    lexer->mark_end(lexer);
    lexer->result_symbol = EOF_TOKEN;
    return true;
  }

  if (valid_symbols[EMPTY_LINE]) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      lexer->advance(lexer, true);
    }
    if (lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->eof(lexer)) {
      lexer->mark_end(lexer);
      lexer->result_symbol = EMPTY_LINE;
      return true;
    }
  }

  int32_t c = lexer->lookahead;
  if (valid_symbols[EMPTY_PATTERN] && c == '=') {
    lexer->mark_end(lexer);
    lexer->result_symbol = EMPTY_PATTERN;
    return true;
  }
  if (valid_symbols[EMPTY_VALUE] && (c == ')' || c == '}')) {
    lexer->mark_end(lexer);
    lexer->result_symbol = EMPTY_VALUE;
    return true;
  }
  if (valid_symbols[AUTOMATIC_NAME] && c != 0 && strchr("@%<?^+|*", c)) {
    lexer->mark_end(lexer);
    lexer->advance(lexer, false);
    c = lexer->lookahead;
    if (c == 'D' || c == 'F') {
      lexer->advance(lexer, false);
      c = lexer->lookahead;
    }
    if (c == ')' || c == '}' || c == ':') {
      lexer->result_symbol = AUTOMATIC_NAME;
      return true;
    }
    return false;
  }
  if (valid_symbols[EMPTY_ARGUMENT] && c == ',') {
    lexer->mark_end(lexer);
    lexer->result_symbol = EMPTY_ARGUMENT;
    return true;
  }

  if (valid_symbols[DOLLAR_EOL] && c == '$') {
    lexer->advance(lexer, false);
    c = lexer->lookahead;
    if (c == '\n' || c == '\r' || lexer->eof(lexer)) {
      lexer->mark_end(lexer);
      lexer->result_symbol = DOLLAR_EOL;
      return true;
    }
    return false;
  }
  if (valid_symbols[EMPTY_TARGET] &&
      (c == ' ' || c == '\n' || c == '\r' || c == '&' || c == ':')) {
    // a rule line, never a recipe line: line breaks and blanks before the
    // colon, no tab
    while (c == ' ' || c == '\n' || c == '\r') {
      lexer->advance(lexer, true);
      c = lexer->lookahead;
    }
    lexer->mark_end(lexer);
    if (c == '&') {
      lexer->advance(lexer, false);
      c = lexer->lookahead;
    }
    if (c == ':') {
      lexer->result_symbol = EMPTY_TARGET;
      return true;
    }
  }
  return false;
}
