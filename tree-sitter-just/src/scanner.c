#include "tree_sitter/parser.h"

#include <ctype.h>
#include <stdio.h>
#include <string.h>
#include <wctype.h>

#ifdef NDEBUG
#error "expected assertions to be enabled"
#endif

// Enable this for debugging
// #define DEBUG_PRINT

#ifndef __FILE_NAME__
#define __FILE_NAME__ __FILE__
#endif

#ifdef __GNUC__
#define unused_attr __attribute__((unused))
#else
#define unused_attr
#endif

#ifdef __wasm__
#define assertf(...) (void)0;
#else

#ifndef fprintf_s
#define fprintf_s fprintf // NOLINT
#endif

#ifdef DEBUG_PRINT
#define dbg_print(...)                                                         \
  do {                                                                         \
    fprintf_s(stderr, "    \033[96;1mparse: \033[0m");                         \
    fprintf_s(stderr, __VA_ARGS__);                                            \
  } while (0)
#else
#define dbg_print(...)
#endif

#define panic(...)                                                             \
  do {                                                                         \
    fprintf_s(stderr, "panic at %s:%d: ", __FILE_NAME__, __LINE__);            \
    fprintf_s(stderr, __VA_ARGS__);                                            \
    fprintf_s(stderr, "\n");                                                   \
    exit(1);                                                                   \
  } while (0);

#define assertf(condition, ...)                                                \
  do {                                                                         \
    if (__builtin_expect(!(condition), 0)) {                                   \
      panic(__VA_ARGS__);                                                      \
    }                                                                          \
  } while (0);

#ifndef __GNUC__
#define __builtin_expect(a, b) a
#endif

#endif

#define SBYTES sizeof(Scanner)

enum TokenType {
  INDENT,
  DEDENT,
  NEWLINE,
  TEXT,
  ERROR_RECOVERY,
  TOKEN_TYPE_END,
};

unused_attr static inline void assert_valid_token(const TSSymbol sym) {
  assertf(sym >= INDENT && sym < TOKEN_TYPE_END, "invalid symbol %d", sym);
}

typedef struct Scanner {
  uint32_t prev_indent;
  uint16_t advance_brace_count;
  bool has_seen_eof;
  // Fork change (fork.15): on the first line of a recipe body, the only line
  // where `#!` starts a shebang; on the others it is text
  bool body_start;
} Scanner;

// This function should create your scanner object. It will only be called once
// anytime your language is set on a parser. Often, you will want to allocate
// memory on the heap and return a pointer to it. If your external scanner
// doesn’t need to maintain any state, it’s ok to return NULL.
void *tree_sitter_just_external_scanner_create(void) {
  Scanner *ptr = (Scanner *)calloc(SBYTES, 1);
  assertf(ptr, "tree_sitter_just_external_scanner_create: out of memory");
  return ptr;
}

// This function should free any memory used by your scanner. It is called once
// when a parser is deleted or assigned a different language. It receives as an
// argument the same pointer that was returned from the create function. If your
// create function didn’t allocate any memory, this function can be a noop.
void tree_sitter_just_external_scanner_destroy(void *payload) {
  assertf(payload, "got null payload at destroy");
  free(payload);
}

// Serialize the state of the scanner. This is called when the parser is
// serialized. It receives as an argument the same pointer that was returned
// from the create function.
unsigned tree_sitter_just_external_scanner_serialize(void *payload,
                                                     char *buffer) {
  assertf(SBYTES < TREE_SITTER_SERIALIZATION_BUFFER_SIZE,
          "invalid scanner size");
  memcpy(buffer, payload, SBYTES);
  return SBYTES;
}

// Reconstruct a scanner from the serialized state. This is called when the
// parser is deserialized.
void tree_sitter_just_external_scanner_deserialize(void *payload,
                                                   const char *buffer,
                                                   unsigned length) {
  Scanner *ptr = (Scanner *)payload;
  if (length == 0) {
    // Fork change (fork.15): the whole state, as at creation (the brace count
    // of a previous parse was kept)
    memset(ptr, 0, SBYTES);
    return;
  }
  memcpy(ptr, buffer, SBYTES);
}

// Continue and include the preceding character in the token
static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

// Continue and discard the preceding character
static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// An EOF works as a dedent
static bool handle_eof(TSLexer *lexer, Scanner *state,
                       const bool *valid_symbols) {
  assertf(lexer->eof(lexer), "expected EOF");
  lexer->mark_end(lexer);

  if (valid_symbols[DEDENT]) {
    lexer->result_symbol = DEDENT;
    return true;
  }

  if (valid_symbols[NEWLINE]) {
    if (state->has_seen_eof) {
      // allow EOF to count for a single symbol. Don't return true more than
      // once, otherwise it will keep calling us thinking there are more tokens.
      return false;
    }

    lexer->result_symbol = NEWLINE;
    state->has_seen_eof = true;
    return true;
  }
  return false;
}

// Recognize an external token: true if one was found.
static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  if (lexer->eof(lexer)) {
    return handle_eof(lexer, scanner, valid_symbols);
  }

  // Handle backslash escaping for newlines. Fork change (fork.15): spaces and
  // escaped newlines (`\` right before the newline, just's lexer.rs) in any
  // order, so that a blank line after an escaped newline still ends the line:
  // only a `\` at the very start was seen, and the blank line was skipped with
  // the spaces (the next recipe became dependencies). In a recipe line, where
  // text is valid, a `\` is text.
  if (valid_symbols[NEWLINE]) {
    for (;;) {
      if (lexer->lookahead == '\\' && !valid_symbols[TEXT]) {
        skip(lexer);
        if (lexer->lookahead == '\r') {
          skip(lexer);
        }
        if (lexer->lookahead != '\n') {
          break;
        }
        skip(lexer);
      } else if (lexer->lookahead == '\n') {
        skip(lexer);
        lexer->result_symbol = NEWLINE;
        return true;
      } else if (iswspace(lexer->lookahead)) {
        skip(lexer);
      } else {
        break;
      }
    }
  }

  // Fork change (fork.15): not in error recovery (every external token is
  // valid there, the error recovery one too): the scanner is then called in
  // the middle of lines, and `get_column` counts the line from its start, so a
  // long line with errors took quadratic time (1 MB on one line: 37 s)
  if ((valid_symbols[INDENT] || valid_symbols[DEDENT]) &&
      !valid_symbols[ERROR_RECOVERY]) {
    while (!lexer->eof(lexer) && isspace(lexer->lookahead)) {
      switch (lexer->lookahead) {
      case '\n':
        if (valid_symbols[INDENT]) {
          return false;
        }

      case '\t':
      case ' ':
        skip(lexer);
        break;

      default:
        return false;
      }
    }

    if (lexer->eof(lexer)) {
      return handle_eof(lexer, scanner, valid_symbols);
    }

    uint32_t indent = lexer->get_column(lexer);

    if (indent > scanner->prev_indent && valid_symbols[INDENT] &&
        scanner->prev_indent == 0) {
      lexer->result_symbol = INDENT;
      scanner->prev_indent = indent;
      return true;
    }
    if (indent < scanner->prev_indent && valid_symbols[DEDENT] && indent == 0) {
      lexer->result_symbol = DEDENT;
      scanner->prev_indent = indent;
      return true;
    }
  }

  if (valid_symbols[TEXT]) {
    // Fork change (fork.15): the column only when it matters (see above)
    if ((lexer->lookahead == '\n' || lexer->lookahead == '@' ||
         lexer->lookahead == '-') &&
        lexer->get_column(lexer) == scanner->prev_indent) {
      return false;
    }

    bool advanced_once = false;

    while (lexer->lookahead == '{' && scanner->advance_brace_count > 0 &&
           !lexer->eof(lexer)) {
      scanner->advance_brace_count--;
      advance(lexer);
      advanced_once = true;
    }

    while (1) {
      if (lexer->eof(lexer)) {
        // Fork change (fork.15): the text before the end of the file is text
        if (advanced_once) {
          lexer->mark_end(lexer);
          lexer->result_symbol = TEXT;
          return true;
        }
        return handle_eof(lexer, scanner, valid_symbols);
      }

      while (!lexer->eof(lexer) && lexer->lookahead != '\n' &&
             lexer->lookahead != '{') {
        // Can't start with #! on the first line of a body, where it is a
        // shebang. Fork change (fork.15): only there; and the character after
        // a `#` is looked at again (a newline or `{{` ends the text)
        if (lexer->lookahead == '#' && !advanced_once && scanner->body_start) {
          advance(lexer);
          if (lexer->lookahead == '!') {
            return false;
          }
          advanced_once = true;
          continue;
        }

        advance(lexer);
        advanced_once = true;
      }

      if (lexer->lookahead == '\n' || lexer->eof(lexer)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = TEXT;
        if (advanced_once) {
          return true;
        }
        if (lexer->eof(lexer)) {
          return handle_eof(lexer, scanner, valid_symbols);
        }
        advance(lexer);
      } else if (lexer->lookahead == '{') {
        lexer->mark_end(lexer);
        advance(lexer);

        if (lexer->eof(lexer) ||
            lexer->lookahead == '\n') { // EOF without anything after {
          lexer->mark_end(lexer);
          lexer->result_symbol = TEXT;
          // Fork change (fork.15): the `{` is the text when nothing was before
          // it (a line of just `{` was an error)
          return true;
        }

        if (lexer->lookahead == '{') {
          advance(lexer);

          // Fork change (fork.15): `{{{{` is an escaped `{{`, text like the
          // rest (just's lexer takes it before it looks for `{{`); it was a
          // `{{` and an interpolation
          if (lexer->lookahead == '{') { // more braces!
            advance(lexer);
            if (lexer->lookahead == '{') {
              advance(lexer);
              advanced_once = true;
              continue;
            }
            scanner->advance_brace_count++;
          }

          // scan till a balanced pair of }} are found, then assume it's a valid
          // interpolation. Fork change (fork.15): past the end of a line that
          // ends with `\`, which continues the interpolation (just 1.15)
          bool escaped = false;
          while (!lexer->eof(lexer) &&
                 (lexer->lookahead != '\n' || escaped)) {
            escaped = lexer->lookahead == '\\' ||
                      (escaped && lexer->lookahead == '\r');
            advance(lexer);
            if (lexer->lookahead == '}') {
              advance(lexer);
              if (lexer->lookahead == '}') {
                lexer->result_symbol = TEXT;
                return advanced_once;
              }
            }
          }

          if (!advanced_once) {
            return false;
          }
        }
      }
    }
  }

  return false;
}

// This function is responsible for recognizing external tokens. It should
// return true if a token was recognized, and false otherwise.
bool tree_sitter_just_external_scanner_scan(void *payload, TSLexer *lexer,
                                            const bool *valid_symbols) {
  Scanner *scanner = (Scanner *)(payload);
  bool found = scan(scanner, lexer, valid_symbols);
  if (found) {
    // a body starts with an indent; its first line ends with text or a newline
    scanner->body_start = lexer->result_symbol == INDENT;
  }
  return found;
}
