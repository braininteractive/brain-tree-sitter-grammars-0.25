// External scanner for tree-sitter-twig:
// - the literal body of `{% verbatim %}...{% endverbatim %}` and `{% raw %}...{% endraw %}`;
// - the `(` that opens the parameter list of an arrow function, `(a, b) => ...`,
//   told apart from a parenthesized expression by looking ahead for `) =>`;
// - inline comments, `# ...` up to the end of the line (or up to the `}}` / `%}`
//   that closes the tag), inside `{{ }}` and `{% %}` only.
// Stateless: nothing to serialize.

#include "tree_sitter/parser.h"

#include <stdbool.h>

enum TokenType { VERBATIM_TEXT, RAW_TEXT, ARROW_PARAMETERS_START, INLINE_COMMENT, NO_INLINE_COMMENT };

void *tree_sitter_twig_external_scanner_create(void) { return NULL; }

void tree_sitter_twig_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_twig_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_twig_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static inline bool is_word_char(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static inline bool is_space(int32_t c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f'; }

// Consume the body up to (not including) `{%[-~]? endWORD` where WORD is the
// opening tag's name, or to the end of the input. An empty body is no token.
static bool scan_body(TSLexer *lexer, const char *end_word) {
  bool has_content = false;
  for (;;) {
    if (lexer->eof(lexer)) {
      lexer->mark_end(lexer);
      return has_content;
    }
    if (lexer->lookahead != '{') {
      lexer->advance(lexer, false);
      has_content = true;
      continue;
    }
    // A candidate closing tag: remember where the body would end.
    lexer->mark_end(lexer);
    lexer->advance(lexer, false);
    if (lexer->lookahead != '%') {
      has_content = true;
      continue;
    }
    lexer->advance(lexer, false);
    if (lexer->lookahead == '-' || lexer->lookahead == '~') lexer->advance(lexer, false);
    while (is_space(lexer->lookahead)) lexer->advance(lexer, false);
    const char *w = end_word;
    while (*w && lexer->lookahead == (int32_t)(unsigned char)*w) {
      lexer->advance(lexer, false);
      w++;
    }
    if (*w == '\0' && !is_word_char(lexer->lookahead)) {
      // Found the closing tag; the token ends at the mark made before `{`.
      return has_content;
    }
    has_content = true;
  }
}

static inline bool is_name_start(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c >= 0x7f;
}

static inline bool is_name_char(int32_t c) { return is_name_start(c) || (c >= '0' && c <= '9'); }

// `(` [name (`,` name)*] `)` `=>`: the token is the `(` alone.
static bool scan_arrow_parameters_start(TSLexer *lexer) {
  while (is_space(lexer->lookahead)) lexer->advance(lexer, true);
  if (lexer->lookahead != '(') return false;
  lexer->advance(lexer, false);
  lexer->mark_end(lexer);
  while (is_space(lexer->lookahead)) lexer->advance(lexer, false);
  if (lexer->lookahead != ')') {
    for (;;) {
      if (!is_name_start(lexer->lookahead)) return false;
      while (is_name_char(lexer->lookahead)) lexer->advance(lexer, false);
      while (is_space(lexer->lookahead)) lexer->advance(lexer, false);
      if (lexer->lookahead == ')') break;
      if (lexer->lookahead != ',') return false;
      lexer->advance(lexer, false);
      while (is_space(lexer->lookahead)) lexer->advance(lexer, false);
    }
  }
  lexer->advance(lexer, false);  // `)`
  while (is_space(lexer->lookahead)) lexer->advance(lexer, false);
  if (lexer->lookahead != '=') return false;
  lexer->advance(lexer, false);
  if (lexer->lookahead != '>') return false;
  lexer->result_symbol = ARROW_PARAMETERS_START;
  return true;
}

// At `#`: the comment runs to the end of the line, or up to a closing `}}`,
// `%}`, `-}}`, `-%}`, `~}}`, `~%}` on the same line.
static bool scan_inline_comment(TSLexer *lexer) {
  lexer->advance(lexer, false);  // `#`
  for (;;) {
    lexer->mark_end(lexer);
    int32_t c = lexer->lookahead;
    if (lexer->eof(lexer) || c == '\n' || c == '\r') break;
    lexer->advance(lexer, false);
    if (c == '}' || c == '%') {
      if (lexer->lookahead == '}') break;
    } else if (c == '-' || c == '~') {
      if (lexer->lookahead == '}') {
        lexer->advance(lexer, false);
        if (lexer->lookahead == '}') break;
      } else if (lexer->lookahead == '%') {
        lexer->advance(lexer, false);
        if (lexer->lookahead == '}') break;
      }
    }
  }
  lexer->result_symbol = INLINE_COMMENT;
  return true;
}

bool tree_sitter_twig_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  if (valid_symbols[VERBATIM_TEXT] && valid_symbols[RAW_TEXT]) return false;  // error recovery
  if (valid_symbols[VERBATIM_TEXT]) {
    lexer->result_symbol = VERBATIM_TEXT;
    return scan_body(lexer, "endverbatim");
  }
  if (valid_symbols[RAW_TEXT]) {
    lexer->result_symbol = RAW_TEXT;
    return scan_body(lexer, "endraw");
  }
  if (valid_symbols[INLINE_COMMENT] && !valid_symbols[NO_INLINE_COMMENT]) {
    while (is_space(lexer->lookahead)) lexer->advance(lexer, true);
    if (lexer->lookahead == '#') return scan_inline_comment(lexer);
  }
  if (valid_symbols[ARROW_PARAMETERS_START]) return scan_arrow_parameters_start(lexer);
  return false;
}
