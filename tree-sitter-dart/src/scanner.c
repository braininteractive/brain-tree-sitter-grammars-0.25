#include "tree_sitter/parser.h"
#include <string.h>
#include <wctype.h>

enum TokenType {
  TEMPLATE_CHARS_SINGLE,
  TEMPLATE_CHARS_DOUBLE,
  TEMPLATE_CHARS_SINGLE_SINGLE,
  TEMPLATE_CHARS_DOUBLE_SINGLE,
  TEMPLATE_CHARS_RAW_SLASH,
  BLOCK_COMMENT,
  DOCUMENTATION_BLOCK_COMMENT,
  GENERIC_LT,
  LOCAL_TYPE_PARAMETERS_LT,
};

void *tree_sitter_dart_external_scanner_create() { return NULL; }
void tree_sitter_dart_external_scanner_destroy(void *p) {}
void tree_sitter_dart_external_scanner_reset(void *p) {}
unsigned tree_sitter_dart_external_scanner_serialize(void *p, char *buffer) { return 0; }
void tree_sitter_dart_external_scanner_deserialize(void *p, const char *b, unsigned n) {}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }
static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static bool scan_multiline_comments(TSLexer *lexer) {

    bool documentation_comment = false;
    advance(lexer);
    if (lexer->lookahead != '*') return false;
    advance(lexer);
    if (lexer->lookahead == '*') documentation_comment = true;

    bool after_star = false;
    unsigned nesting_depth = 1;
    for (;;) {
      switch (lexer->lookahead) {
        case '\0':
          return false;
        case '*':
          advance(lexer);
          after_star = true;
          break;
        case '/':
          if (after_star) {
            advance(lexer);
            after_star = false;
            nesting_depth--;
            if (nesting_depth == 0) {
              if (!documentation_comment) {
                lexer->result_symbol = BLOCK_COMMENT;
              } else {
                lexer->result_symbol = DOCUMENTATION_BLOCK_COMMENT;
              }
              return true;
            }
          } else {
            advance(lexer);
            after_star = false;
            if (lexer->lookahead == '*') {
              nesting_depth++;
              advance(lexer);
            }
          }
          break;
        default:
          advance(lexer);
          after_star = false;
          break;
      }
    }
  return false;
}


static bool scan_templates(TSLexer *lexer, const bool *valid_symbols) {
  if(valid_symbols[TEMPLATE_CHARS_DOUBLE]) {
              lexer->result_symbol = TEMPLATE_CHARS_DOUBLE;
  } else if (valid_symbols[TEMPLATE_CHARS_SINGLE]) {
              lexer->result_symbol = TEMPLATE_CHARS_SINGLE;
  } else if (valid_symbols[TEMPLATE_CHARS_SINGLE_SINGLE]) {
              lexer->result_symbol = TEMPLATE_CHARS_SINGLE_SINGLE;
  } else {
              lexer->result_symbol = TEMPLATE_CHARS_DOUBLE_SINGLE;
  }
  for (bool has_content = false;; has_content = true) {
    lexer->mark_end(lexer);
    switch (lexer->lookahead) {
      case '\'':
      case '"':
        return has_content;
      case '\n':
        if (valid_symbols[TEMPLATE_CHARS_DOUBLE_SINGLE] || valid_symbols[TEMPLATE_CHARS_SINGLE_SINGLE]) return false;
        advance(lexer);
        break;
      case '\0':
        return false;
      case '$':
        return has_content;
      case '\\':
        if (valid_symbols[TEMPLATE_CHARS_RAW_SLASH]) {
            lexer->result_symbol = TEMPLATE_CHARS_RAW_SLASH;
            advance(lexer);
        } else {
            return has_content;
        }
        break;
      default:
        advance(lexer);
    }
  }
  return true;
}



// Dart's rule for `<` after an expression (`f<T>(x)`, `C<T>.new`,
// `List<int>.filled(1, 2)`): it opens type arguments only if the tokens up
// to the matching `>` can form type arguments and the next token is one of
// `( . == != ) ] } ; : ,` or the end of input (the analyzer's
// `computeMethodTypeArguments` / `_mayFollowTypeArgs`). Otherwise `<` is
// the relational operator: `f(a < b, c > -d)` passes two arguments.
// The token is the `<` alone; the rest is only looked at.
#define GENERIC_LOOKAHEAD_LIMIT 2048

// Dart's reserved words other than `void`: none of them can be part of a
// type, so `x < this, C > (x)` is two comparisons.
static bool is_reserved_word(const char *name) {
  static const char *const words[] = {
    "assert", "break", "case", "catch", "class", "const", "continue",
    "default", "do", "else", "enum", "false", "final", "finally", "for",
    "if", "in", "is", "new", "null", "rethrow", "return", "super", "switch",
    "this", "throw", "true", "try", "var", "while", "with",
  };
  for (unsigned i = 0; i < sizeof(words) / sizeof(words[0]); i++) {
    if (strcmp(name, words[i]) == 0) return true;
  }
  return false;
}

static bool is_ident_start(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$' || c > 0x7f;
}

static bool is_ident_part(int32_t c) {
  return is_ident_start(c) || (c >= '0' && c <= '9');
}

// Skips whitespace and comments; false on an unterminated comment or when
// a `/` does not start a comment.
static bool skip_space(TSLexer *lexer, unsigned *budget) {
  for (;;) {
    if (*budget == 0) return false;
    if (iswspace(lexer->lookahead)) {
      advance(lexer);
      (*budget)--;
      continue;
    }
    if (lexer->lookahead != '/') return true;
    advance(lexer);
    if (lexer->lookahead == '/') {
      while (lexer->lookahead != '\n' && !lexer->eof(lexer)) {
        if (*budget == 0) return false;
        advance(lexer);
        (*budget)--;
      }
    } else if (lexer->lookahead == '*') {
      advance(lexer);
      unsigned depth = 1;
      while (depth > 0) {
        if (lexer->eof(lexer) || *budget == 0) return false;
        int32_t c = lexer->lookahead;
        advance(lexer);
        (*budget)--;
        if (c == '*' && lexer->lookahead == '/') {
          advance(lexer);
          depth--;
        } else if (c == '/' && lexer->lookahead == '*') {
          advance(lexer);
          depth++;
        }
      }
    } else {
      return false;
    }
  }
}

// Skips a string literal starting at the quote under the cursor (single,
// double or triple quoted; escapes; interpolations are skipped as text).
static bool skip_string(TSLexer *lexer, unsigned *budget) {
  int32_t q = lexer->lookahead;
  advance(lexer);
  bool triple = false;
  if (lexer->lookahead == q) {
    advance(lexer);
    if (lexer->lookahead != q) return true;  // empty string
    advance(lexer);
    triple = true;
  }
  for (;;) {
    if (lexer->eof(lexer) || *budget == 0) return false;
    int32_t c = lexer->lookahead;
    advance(lexer);
    (*budget)--;
    if (c == '\\') {
      advance(lexer);
    } else if (c == q) {
      if (!triple) return true;
      if (lexer->lookahead == q) {
        advance(lexer);
        if (lexer->lookahead == q) {
          advance(lexer);
          return true;
        }
      }
    } else if (c == '\n' && !triple) {
      return false;
    }
  }
}

// Skips a bracketed group starting at the bracket under the cursor, with
// nested groups and string literals.
static bool skip_group(TSLexer *lexer, unsigned *budget) {
  unsigned depth = 0;
  for (;;) {
    if (!skip_space(lexer, budget) || lexer->eof(lexer) || *budget == 0) return false;
    int32_t c = lexer->lookahead;
    if (c == '\'' || c == '"') {
      if (!skip_string(lexer, budget)) return false;
      continue;
    }
    advance(lexer);
    (*budget)--;
    if (c == '(' || c == '[' || c == '{' || c == '<') {
      depth++;
    } else if (c == ')' || c == ']' || c == '}' || c == '>') {
      if (depth == 0) return false;
      if (--depth == 0) return true;
    }
  }
}

// After `f<T>(`: true if the parenthesized part is followed by a function
// body (`{`, `=>`, `async`, `sync`), i.e. `f<T>(T x) {}` declares a local
// function instead of calling `f`.
static bool is_function_declaration(TSLexer *lexer, unsigned *budget) {
  unsigned depth = 0;
  for (;;) {
    if (!skip_space(lexer, budget) || lexer->eof(lexer)) return false;
    int32_t c = lexer->lookahead;
    if (c == '\'' || c == '"') {
      if (!skip_string(lexer, budget)) return false;
      continue;
    }
    advance(lexer);
    (*budget)--;
    if (c == '(' || c == '[' || c == '{') {
      depth++;
    } else if (c == ')' || c == ']' || c == '}') {
      if (depth == 0) return false;
      if (--depth == 0) break;
    }
  }
  if (!skip_space(lexer, budget)) return false;
  switch (lexer->lookahead) {
    case '{':
      return true;
    case '=':
      advance(lexer);
      return lexer->lookahead == '>';
    case 'a':
    case 's': {
      const char *word = lexer->lookahead == 'a' ? "async" : "sync";
      for (const char *w = word; *w; w++) {
        if (lexer->lookahead != *w) return false;
        advance(lexer);
      }
      return !is_ident_part(lexer->lookahead);
    }
    default:
      return false;
  }
}

// Dart's rule for `<` after an expression (`f<T>(x)`, `C<T>.new`,
// `List<int>.filled(1, 2)`): it opens type arguments only if the tokens up to
// the matching `>` form type arguments and the next token is one of
// `( . == != ) ] } ; : ,` or the end of input (the analyzer's
// `computeMethodTypeArguments` / `_mayFollowTypeArgs`). Otherwise `<` is the
// relational operator: `f(a < b, c > -d)` passes two arguments. The token is
// the `<` alone; what follows is only looked at.
enum {
  OPEN_ANGLE,           // `<` of type arguments
  OPEN_FUNCTION_ANGLE,  // `<` of a function type's type parameters
  OPEN_PARAMS,          // `(` of a function type's parameters
  OPEN_RECORD,          // `(` of a record type, still needing a `,` or `{`
  OPEN_RECORD_DONE,     // `(` of a record type
  OPEN_BRACE,           // `{` of named parameters or fields
  OPEN_BRACKET,         // `[` of optional positional parameters
};

enum {
  AT_TYPE_START,  // after `<`, `,`, `(`, `{`, `[`
  AFTER_NAME,     // after an identifier
  AFTER_DOT,      // after `.` of `prefix.Type`
  AFTER_TYPE,     // after `>`, `)`, `?`
};

#define MAX_OPEN 64

// Also decides `<` in a block after a name: the type parameters of a local
// function (`f<T extends num>(T x) {}`) when a parameter list and a body
// follow, as the analyzer's `looksLikeLocalFunction` does.
static bool scan_lt(TSLexer *lexer, const bool *valid_symbols) {
  advance(lexer);  // '<'
  lexer->mark_end(lexer);
  unsigned budget = GENERIC_LOOKAHEAD_LIMIT;
  bool bound = false;  // `extends`: type parameters, not type arguments
  uint8_t open[MAX_OPEN];
  unsigned depth = 0;
  open[depth++] = OPEN_ANGLE;
  int state = AT_TYPE_START;
  bool after_function = false;  // the last identifier was `Function`
  bool function_params = false; // a `>` just closed a function's type parameters
  unsigned dots = 0;            // dots in the current qualified name
  for (;;) {
    if (!skip_space(lexer, &budget) || budget == 0 || lexer->eof(lexer)) return false;
    int32_t c = lexer->lookahead;
    budget--;
    uint8_t top = open[depth - 1];
    bool in_list = top != OPEN_ANGLE && top != OPEN_FUNCTION_ANGLE;
    if (is_ident_start(c)) {
      char name[9];
      unsigned n = 0;
      while (is_ident_part(lexer->lookahead)) {
        if (n < 8) name[n] = (char)lexer->lookahead;
        n++;
        advance(lexer);
      }
      name[n < 8 ? n : 8] = 0;
      bool is_function = n == 8 && strcmp(name, "Function") == 0;
      if (n == 7 && strcmp(name, "extends") == 0 && depth == 1 && state == AFTER_NAME) {
        bound = true;
        state = AT_TYPE_START;
        continue;
      }
      if (n <= 8 && is_reserved_word(name)) return false;
      // A name right after a type: `Function` (`int Function()`), a
      // parameter or field name (`(int x, {required int y})`) or `extends`.
      if ((state == AFTER_NAME || state == AFTER_TYPE) && !is_function && !in_list &&
          top != OPEN_FUNCTION_ANGLE) {
        return false;
      }
      dots = state == AFTER_DOT ? dots + 1 : 0;
      if (dots > 1) return false;
      after_function = is_function;
      function_params = false;
      state = AFTER_NAME;
      continue;
    }
    advance(lexer);
    bool was_function = after_function, was_params = function_params;
    after_function = false;
    function_params = false;
    switch (c) {
      case '.':
        if (state != AFTER_NAME || lexer->lookahead == '.') return false;
        state = AFTER_DOT;
        break;
      case '<':
        if (state != AFTER_NAME || depth == MAX_OPEN) return false;
        open[depth++] = was_function ? OPEN_FUNCTION_ANGLE : OPEN_ANGLE;
        state = AT_TYPE_START;
        break;
      case '>':
        if (state != AFTER_NAME && state != AFTER_TYPE) return false;
        if (top != OPEN_ANGLE && top != OPEN_FUNCTION_ANGLE) return false;
        depth--;
        state = AFTER_TYPE;
        function_params = top == OPEN_FUNCTION_ANGLE;
        if (depth > 0) break;
        // The matching `>`: what follows decides.
        if (lexer->lookahead == '>' || lexer->lookahead == '=') return false;
        if (!skip_space(lexer, &budget)) return false;
        bool generic = valid_symbols[GENERIC_LT] && !bound;
        lexer->result_symbol = GENERIC_LT;
        switch (lexer->lookahead) {
          case '(':
            if (valid_symbols[LOCAL_TYPE_PARAMETERS_LT] && is_function_declaration(lexer, &budget)) {
              lexer->result_symbol = LOCAL_TYPE_PARAMETERS_LT;
              return true;
            }
            return generic;
          case ')': case ']': case '}': case ';': case ':': case ',':
            return generic;
          case '.':  // not `..`, nor a number such as `.2`
            advance(lexer);
            return generic && lexer->lookahead != '.' && !(lexer->lookahead >= '0' && lexer->lookahead <= '9');
          case '=': case '!':
            advance(lexer);
            return generic && lexer->lookahead == '=';
          default:
            return generic && lexer->eof(lexer);
        }
      case ',':
        if (state != AFTER_NAME && state != AFTER_TYPE) return false;
        if (top == OPEN_RECORD) open[depth - 1] = OPEN_RECORD_DONE;
        state = AT_TYPE_START;
        break;
      case '?':
        if (state != AFTER_NAME && state != AFTER_TYPE) return false;
        state = AFTER_TYPE;
        break;
      case '(':
        if (depth == MAX_OPEN) return false;
        if (was_function || was_params) {
          open[depth++] = OPEN_PARAMS;
        } else if (state == AT_TYPE_START) {
          open[depth++] = OPEN_RECORD;
        } else {
          return false;
        }
        state = AT_TYPE_START;
        if (lexer->lookahead == ')' && open[depth - 1] == OPEN_RECORD) open[depth - 1] = OPEN_RECORD_DONE;
        break;
      case ')':
        if (top != OPEN_PARAMS && top != OPEN_RECORD_DONE) return false;
        depth--;
        state = AFTER_TYPE;
        break;
      case '{':
        if (top != OPEN_PARAMS && top != OPEN_RECORD && top != OPEN_RECORD_DONE) return false;
        if (state != AT_TYPE_START || depth == MAX_OPEN) return false;
        if (top == OPEN_RECORD) open[depth - 1] = OPEN_RECORD_DONE;
        open[depth++] = OPEN_BRACE;
        break;
      case '}':
        if (top != OPEN_BRACE) return false;
        depth--;
        state = AFTER_TYPE;
        break;
      case '[':
        if (top != OPEN_PARAMS || state != AT_TYPE_START || depth == MAX_OPEN) return false;
        open[depth++] = OPEN_BRACKET;
        break;
      case ']':
        if (top != OPEN_BRACKET) return false;
        depth--;
        state = AFTER_TYPE;
        break;
      case '@': {
        // Metadata on a type parameter or record field:
        // `<@A() T>`, `<@A<double>() T>`, `(@m int x,)`.
        if (state != AT_TYPE_START) return false;
        if (!is_ident_start(lexer->lookahead)) return false;
        while (is_ident_part(lexer->lookahead) || lexer->lookahead == '.') advance(lexer);
        if (!skip_space(lexer, &budget)) return false;
        if (lexer->lookahead == '<' && (!skip_group(lexer, &budget) || !skip_space(lexer, &budget))) return false;
        if (lexer->lookahead == '(' && !skip_group(lexer, &budget)) return false;
        break;
      }
      default:
        return false;
    }
  }
}

bool tree_sitter_dart_external_scanner_scan(void *payload, TSLexer *lexer,
                                                  const bool *valid_symbols) {
  if (
      valid_symbols[TEMPLATE_CHARS_DOUBLE] ||
      valid_symbols[TEMPLATE_CHARS_SINGLE] ||
      valid_symbols[TEMPLATE_CHARS_DOUBLE_SINGLE] ||
      valid_symbols[TEMPLATE_CHARS_SINGLE_SINGLE]
  ) {
    return scan_templates(lexer, valid_symbols);
  }
  while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);

  // (Error recovery, where every symbol is valid, took the template branch.)
  if ((valid_symbols[GENERIC_LT] || valid_symbols[LOCAL_TYPE_PARAMETERS_LT]) && lexer->lookahead == '<') {
    return scan_lt(lexer, valid_symbols);
  }

  if (lexer->lookahead == '/') {
    return scan_multiline_comments(lexer);
  }
  return false;
}
