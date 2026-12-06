#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <stdint.h>
#include <string.h>

enum TokenType {
  MULTI_STR_CONTENT,
  MULTI_BYTES_CONTENT,
  RAW_STR_CONTENT,
  RAW_BYTES_CONTENT,
  MULTI_RAW_STR_CONTENT,
  MULTI_RAW_BYTES_CONTENT,
  MULTIPLIER,
  ERROR_SENTINEL,
  HASH_RAW_START,
  HASH_RAW_CONTENT,
  HASH_RAW_END,
  HASH_RAW_INTERPOLATION_START,
};

// A raw string: its number of '#' and its kind.
typedef struct {
  uint8_t hashes;
  uint8_t kind;
} RawString;

#define KIND_BYTES 1
#define KIND_MULTILINE 2

// fork: a raw string with several '#' (##"a"#b"##) takes the same number of
// '#' in its closing delimiter, escapes and interpolations (\##(x)), and its
// interpolations can hold further such strings: the scanner keeps a stack of
// the ones that are open, saved as it is, two bytes a string. When none is
// open, which is nearly always, the state is empty.
#define MAX_DEPTH (TREE_SITTER_SERIALIZATION_BUFFER_SIZE / sizeof(RawString))

typedef struct {
  unsigned depth;
  RawString stack[MAX_DEPTH];
} Scanner;

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

// scan_multiline scans the content of a multiline string or bytes literal
// without '#' delimiters, stopping before an interpolation, an escaped
// newline, or the closing quotes.
static bool scan_multiline(TSLexer *lexer, int c) {
  bool has_content = false;
  if (c == '"') {
    lexer->result_symbol = MULTI_STR_CONTENT;
  } else if (c == '\'') {
    lexer->result_symbol = MULTI_BYTES_CONTENT;
  }

  while (true) {
    switch (lexer->lookahead) {
    case '\'':
    case '"':
      if (lexer->lookahead != c) {
        // fork (upstream): the other quote character is content, as in
        // '""' in a """ string.
        advance(lexer);
        has_content = true;
        break;
      }
      lexer->mark_end(lexer);
      advance(lexer);
      if (lexer->lookahead == c) {
        advance(lexer);
        if (lexer->lookahead == c) {
          return has_content;
        }
      }
      // fork (upstream): quotes that do not close the literal are content,
      // as in \(a)"\(b).
      has_content = true;
      break;
    case '\\':
      lexer->mark_end(lexer);
      advance(lexer);
      // fork (upstream): a backslash at the end of a line is an escape,
      // which the grammar scans.
      if (lexer->lookahead == '(' || lexer->lookahead == '\n' ||
          lexer->lookahead == '\r') {
        return has_content;
      }
      // FIXME: Accept anything after '\'
      advance(lexer);
      has_content = true;
      break;
    case '\0':
      if (lexer->eof(lexer)) {
        return false;
      }
      advance(lexer);
      has_content = true;
      break;
    default:
      advance(lexer);
      has_content = true;
      break;
    }
  }
}

// scan_hashes advances over up to n '#' characters and reports whether there
// were n of them.
static bool scan_hashes(TSLexer *lexer, unsigned n) {
  for (unsigned i = 0; i < n; i++) {
    if (lexer->lookahead != '#') {
      return false;
    }
    advance(lexer);
  }
  return true;
}

// fork (upstream): scan_raw_body scans the content of a raw string up to its
// closing delimiter, an interpolation or an escape, which take as many '#'
// as the string; other quotes, backslashes and '#' are content. With one '#'
// (s is NULL) the grammar's lexer reads the delimiter, the interpolation and
// the escape; with several, the delimiter and the interpolation are tokens of
// this scanner and the escape is the grammar's.
static bool scan_raw_body(Scanner *s, TSLexer *lexer, const bool *valid_symbols,
                          RawString str, enum TokenType content) {
  int32_t quote = str.kind & KIND_BYTES ? '\'' : '"';
  unsigned quotes = str.kind & KIND_MULTILINE ? 3 : 1;
  bool has_content = false;
  lexer->result_symbol = content;

  while (true) {
    if (lexer->lookahead == quote) {
      lexer->mark_end(lexer);
      unsigned n = 0;
      while (n < quotes && lexer->lookahead == quote) {
        advance(lexer);
        n++;
      }
      if (n == quotes && scan_hashes(lexer, str.hashes)) {
        if (has_content) {
          return true;
        }
        if (s == NULL || !valid_symbols[HASH_RAW_END]) {
          return false;
        }
        lexer->mark_end(lexer);
        s->depth--;
        lexer->result_symbol = HASH_RAW_END;
        return true;
      }
      has_content = true;
      continue;
    }
    if (lexer->lookahead == '\\') {
      lexer->mark_end(lexer);
      advance(lexer);
      if (scan_hashes(lexer, str.hashes)) {
        if (has_content) {
          return true;
        }
        if (s != NULL && lexer->lookahead == '(' &&
            valid_symbols[HASH_RAW_INTERPOLATION_START]) {
          advance(lexer);
          lexer->mark_end(lexer);
          lexer->result_symbol = HASH_RAW_INTERPOLATION_START;
          return true;
        }
        return false;
      }
      has_content = true;
      continue;
    }
    if (lexer->eof(lexer)) {
      return false;
    }
    advance(lexer);
    has_content = true;
  }
}

// fork: scan_hash_start scans the rest of the opening delimiter of a raw
// string with several '#', after the first two: more '#', then a quote, or
// three quotes and a newline for a multiline literal (otherwise, as in
// ##"""##, the literal is one line holding quotes).
static bool scan_hash_start(Scanner *s, TSLexer *lexer) {
  unsigned hashes = 2;
  while (lexer->lookahead == '#') {
    advance(lexer);
    hashes++;
  }
  if (hashes > UINT8_MAX || s->depth == MAX_DEPTH) {
    return false;
  }
  int32_t quote = lexer->lookahead;
  if (quote != '"' && quote != '\'') {
    return false;
  }
  advance(lexer);
  lexer->mark_end(lexer);
  uint8_t kind = quote == '\'' ? KIND_BYTES : 0;
  if (lexer->lookahead == quote) {
    advance(lexer);
    if (lexer->lookahead == quote) {
      advance(lexer);
      if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
        lexer->mark_end(lexer);
        kind |= KIND_MULTILINE;
      }
    }
  }
  s->stack[s->depth++] = (RawString){.hashes = (uint8_t)hashes, .kind = kind};
  lexer->result_symbol = HASH_RAW_START;
  return true;
}

// fork (upstream): the multiplier that directly follows a number, as in 1Ki
// and 1.5G. Being external, it is never read after white space.
static bool scan_multiplier(TSLexer *lexer) {
  switch (lexer->lookahead) {
  case 'K':
  case 'M':
  case 'G':
  case 'T':
  case 'P':
    break;
  default:
    return false;
  }
  advance(lexer);
  if (lexer->lookahead == 'i') {
    advance(lexer);
  }
  lexer->result_symbol = MULTIPLIER;
  return true;
}

static bool scan(Scanner *s, TSLexer *lexer, const bool *valid_symbols) {
  // fork (upstream): every token is valid during error recovery; scan none.
  if (valid_symbols[ERROR_SENTINEL]) {
    return false;
  }
  if (valid_symbols[MULTIPLIER] && scan_multiplier(lexer)) {
    return true;
  }
  if (valid_symbols[MULTI_STR_CONTENT]) {
    return scan_multiline(lexer, '"');
  }
  if (valid_symbols[MULTI_BYTES_CONTENT]) {
    return scan_multiline(lexer, '\'');
  }
  if (valid_symbols[RAW_STR_CONTENT]) {
    return scan_raw_body(NULL, lexer, valid_symbols, (RawString){1, 0},
                         RAW_STR_CONTENT);
  }
  if (valid_symbols[RAW_BYTES_CONTENT]) {
    return scan_raw_body(NULL, lexer, valid_symbols, (RawString){1, KIND_BYTES},
                         RAW_BYTES_CONTENT);
  }
  if (valid_symbols[MULTI_RAW_STR_CONTENT]) {
    return scan_raw_body(NULL, lexer, valid_symbols,
                         (RawString){1, KIND_MULTILINE}, MULTI_RAW_STR_CONTENT);
  }
  if (valid_symbols[MULTI_RAW_BYTES_CONTENT]) {
    return scan_raw_body(NULL, lexer, valid_symbols,
                         (RawString){1, KIND_BYTES | KIND_MULTILINE},
                         MULTI_RAW_BYTES_CONTENT);
  }
  if (valid_symbols[HASH_RAW_END]) {
    if (s->depth == 0) {
      return false;
    }
    return scan_raw_body(s, lexer, valid_symbols, s->stack[s->depth - 1],
                         HASH_RAW_CONTENT);
  }
  if (valid_symbols[HASH_RAW_START]) {
    return scan_hash_start(s, lexer);
  }
  return false;
}

void *tree_sitter_cue_external_scanner_create() {
  return ts_calloc(1, sizeof(Scanner));
}

bool tree_sitter_cue_external_scanner_scan(void *payload, TSLexer *lexer,
                                           const bool *valid_symbols) {
  return scan((Scanner *)payload, lexer, valid_symbols);
}

unsigned tree_sitter_cue_external_scanner_serialize(void *payload,
                                                    char *buffer) {
  Scanner *s = (Scanner *)payload;
  unsigned size = s->depth * sizeof(RawString);
  if (size > 0) {
    memcpy(buffer, s->stack, size);
  }
  return size;
}

void tree_sitter_cue_external_scanner_deserialize(void *payload,
                                                  const char *buffer,
                                                  unsigned length) {
  Scanner *s = (Scanner *)payload;
  s->depth = length / sizeof(RawString);
  if (s->depth > 0) {
    memcpy(s->stack, buffer, s->depth * sizeof(RawString));
  }
}

void tree_sitter_cue_external_scanner_destroy(void *payload) {
  ts_free(payload);
}
