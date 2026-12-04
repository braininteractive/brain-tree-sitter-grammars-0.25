#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <stdint.h>
#include <string.h>

enum TokenType {
  END,
  ERROR_SENTINEL,
  END_GUARD,
  DECLARE,
  DECLARED_PREFIX_HIGH,
  DECLARED_PREFIX_MID,
  DECLARED_PREFIX_LOW,
  DECLARED_POSTFIX,
};

// Prefix and postfix operators declared by `:- op(P, Type, Names)` directives
// read so far (see scan_directive). Each entry is serialized as a flags byte,
// a length byte and the name, so the table must fit the serialization buffer.
#define MAX_OPERATORS 96
#define MAX_NAME 32

enum {
  PREFIX_BAND_MASK = 3, // 0 none, 1 low (< 500), 2 mid (500-999), 3 high (>= 1000)
  POSTFIX_FLAG = 4,
};

typedef struct {
  uint8_t flags;
  uint8_t length;
  char name[MAX_NAME];
} Operator;

typedef struct {
  uint16_t count;
  Operator operators[MAX_OPERATORS];
} Scanner;

void *tree_sitter_swi_prolog_external_scanner_create(void) {
  Scanner *scanner = ts_calloc(1, sizeof(Scanner));
  return scanner;
}

void tree_sitter_swi_prolog_external_scanner_destroy(void *payload) { ts_free(payload); }

static unsigned serialized_size(const Scanner *scanner) {
  unsigned size = 1;
  for (unsigned i = 0; i < scanner->count; i++) size += 2 + scanner->operators[i].length;
  return size;
}

unsigned tree_sitter_swi_prolog_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = payload;
  unsigned size = 0;
  buffer[size++] = (char)scanner->count;
  for (unsigned i = 0; i < scanner->count; i++) {
    const Operator *op = &scanner->operators[i];
    buffer[size++] = (char)op->flags;
    buffer[size++] = (char)op->length;
    memcpy(&buffer[size], op->name, op->length);
    size += op->length;
  }
  return size;
}

void tree_sitter_swi_prolog_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = payload;
  scanner->count = 0;
  if (length == 0) return;
  unsigned count = (uint8_t)buffer[0];
  unsigned size = 1;
  for (unsigned i = 0; i < count && i < MAX_OPERATORS && size + 2 <= length; i++) {
    Operator *op = &scanner->operators[i];
    op->flags = (uint8_t)buffer[size++];
    op->length = (uint8_t)buffer[size++];
    if (op->length > MAX_NAME || size + op->length > length) return;
    memcpy(op->name, &buffer[size], op->length);
    size += op->length;
    scanner->count = (uint16_t)(i + 1);
  }
}

// Layout is Unicode White_Space: LAYOUT_CODE_POINTS in grammar/lexical.js,
// which grammar.js skips between tokens.
static bool is_layout(int32_t c) {
  switch (c) {
    case '\t': case '\n': case '\v': case '\f': case '\r': case ' ':
    case 0x85: case 0xA0: case 0x1680: case 0x2028: case 0x2029:
    case 0x202F: case 0x205F: case 0x3000:
      return true;
    default:
      return c >= 0x2000 && c <= 0x200A;
  }
}

static bool is_lower(int32_t c) { return c >= 'a' && c <= 'z'; }

static bool is_alnum(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static bool is_symbol_char(int32_t c) {
  return c != 0 && strchr("#$&*+-./:<=>?@^~\\", (int)c) != NULL;
}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static void skip_layout(TSLexer *lexer) {
  while (!lexer->eof(lexer) && is_layout(lexer->lookahead)) advance(lexer);
}

// Read a name (an alphanumeric atom, a run of symbol characters or a quoted
// atom) into `name`; returns its length, or 0 if there is none or it is too
// long to be an operator this scanner tracks.
static unsigned read_name(TSLexer *lexer, char *name) {
  unsigned n = 0;
  bool too_long = false;
  if (lexer->lookahead == '\'') {
    advance(lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
      if (lexer->lookahead == '\'') {
        advance(lexer);
        if (lexer->lookahead != '\'') break;
      } else if (lexer->lookahead == '\\') {
        advance(lexer);
      }
      if (n < MAX_NAME) name[n++] = (char)lexer->lookahead;
      else too_long = true;
      advance(lexer);
    }
  } else if (is_lower(lexer->lookahead)) {
    while (is_alnum(lexer->lookahead)) {
      if (n < MAX_NAME) name[n++] = (char)lexer->lookahead;
      else too_long = true;
      advance(lexer);
    }
  } else if (is_symbol_char(lexer->lookahead)) {
    while (is_symbol_char(lexer->lookahead)) {
      if (n < MAX_NAME) name[n++] = (char)lexer->lookahead;
      else too_long = true;
      advance(lexer);
    }
  } else if (lexer->lookahead == '{' || lexer->lookahead == '[') {
    int32_t close = lexer->lookahead == '{' ? '}' : ']';
    name[n++] = (char)lexer->lookahead;
    advance(lexer);
    if (lexer->lookahead != close) return 0;
    name[n++] = (char)close;
    advance(lexer);
  } else if (lexer->lookahead == '|' || lexer->lookahead == '!' || lexer->lookahead == ';') {
    name[n++] = (char)lexer->lookahead;
    advance(lexer);
  }
  return too_long ? 0 : n;
}

static Operator *find(Scanner *scanner, const char *name, unsigned length) {
  for (unsigned i = 0; i < scanner->count; i++) {
    Operator *op = &scanner->operators[i];
    if (op->length == length && memcmp(op->name, name, length) == 0) return op;
  }
  return NULL;
}

// The prefix operators the grammar already knows (PREFIX_LOW, PREFIX_HIGH
// and the necks of grammar/operators.js): a declaration of one of them keeps
// the grammar's reading.
static const char *const KNOWN_PREFIX[] = {
  ":-", "?-", "\\+", "#\\", "?", "-", "+", "\\", "@", "#", "$",
  "dynamic", "discontiguous", "initialization", "meta_predicate", "module_transparent",
  "multifile", "public", "thread_local", "thread_initialization", "volatile", "table",
  "rdf_meta", "persistent", "record", "html_meta", "chr_constraint", "chr_type", "chr_option",
};

static bool is_known_prefix(const char *name, unsigned length) {
  for (unsigned i = 0; i < sizeof(KNOWN_PREFIX) / sizeof(KNOWN_PREFIX[0]); i++) {
    if (strlen(KNOWN_PREFIX[i]) == length && memcmp(KNOWN_PREFIX[i], name, length) == 0) return true;
  }
  return false;
}

static void declare(Scanner *scanner, unsigned priority, const char *type, const char *name, unsigned length) {
  bool prefix = strcmp(type, "fx") == 0 || strcmp(type, "fy") == 0;
  bool postfix = strcmp(type, "xf") == 0 || strcmp(type, "yf") == 0;
  if ((!prefix && !postfix) || length == 0) return;
  if (prefix && is_known_prefix(name, length)) return;
  Operator *op = find(scanner, name, length);
  if (op == NULL) {
    if (priority == 0 || scanner->count >= MAX_OPERATORS) return;
    if (serialized_size(scanner) + 2 + length > TREE_SITTER_SERIALIZATION_BUFFER_SIZE) return;
    op = &scanner->operators[scanner->count++];
    op->flags = 0;
    op->length = (uint8_t)length;
    memcpy(op->name, name, length);
  }
  if (prefix) {
    uint8_t band = priority == 0 ? 0 : priority >= 1000 ? 3 : priority >= 500 ? 2 : 1;
    op->flags = (uint8_t)((op->flags & ~PREFIX_BAND_MASK) | band);
  } else {
    op->flags = (uint8_t)(priority == 0 ? op->flags & ~POSTFIX_FLAG : op->flags | POSTFIX_FLAG);
  }
}

// An operator name in op/3, possibly module-qualified: `user:(mode)`.
static unsigned read_op_name(TSLexer *lexer, char *name) {
  unsigned length = read_name(lexer, name);
  skip_layout(lexer);
  if (length == 0 || lexer->lookahead != ':') return length;
  advance(lexer);
  skip_layout(lexer);
  bool parenthesized = lexer->lookahead == '(';
  if (parenthesized) {
    advance(lexer);
    skip_layout(lexer);
  }
  length = read_name(lexer, name);
  if (parenthesized) {
    skip_layout(lexer);
    if (lexer->lookahead != ')') return 0;
    advance(lexer);
  }
  return length;
}

// After `op(`: `Priority, Type, Name` or `Priority, Type, [Name, ...]`.
static void read_op_arguments(Scanner *scanner, TSLexer *lexer) {
  skip_layout(lexer);
  unsigned priority = 0;
  bool digits = false;
  while (lexer->lookahead >= '0' && lexer->lookahead <= '9') {
    if (priority < 10000) priority = priority * 10 + (unsigned)(lexer->lookahead - '0');
    digits = true;
    advance(lexer);
  }
  if (!digits) return;
  skip_layout(lexer);
  if (lexer->lookahead != ',') return;
  advance(lexer);
  skip_layout(lexer);
  char type[4];
  unsigned t = 0;
  while (is_lower(lexer->lookahead)) {
    if (t >= 3) return;
    type[t++] = (char)lexer->lookahead;
    advance(lexer);
  }
  type[t] = '\0';
  skip_layout(lexer);
  if (lexer->lookahead != ',') return;
  advance(lexer);
  skip_layout(lexer);
  char name[MAX_NAME];
  if (lexer->lookahead == '[') {
    advance(lexer);
    skip_layout(lexer);
    if (lexer->lookahead == ']') return;
    for (;;) {
      unsigned length = read_op_name(lexer, name);
      if (length == 0) return;
      declare(scanner, priority, type, name, length);
      skip_layout(lexer);
      if (lexer->lookahead != ',') return;
      advance(lexer);
      skip_layout(lexer);
    }
  }
  unsigned length = read_op_name(lexer, name);
  declare(scanner, priority, type, name, length);
}

// Read the rest of a directive, up to its terminating `.`, and record the
// operators of every `op(...)` call in it (`:- op(700, xfx, ===>).`,
// `:- module(m, [op(200, xf, ff)]).`). Quoted text and comments are skipped.
static void scan_directive(Scanner *scanner, TSLexer *lexer) {
  int32_t previous = ' ';
  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (c == '.') {
      advance(lexer);
      if (lexer->eof(lexer) || is_layout(lexer->lookahead) || lexer->lookahead == '%') return;
      previous = '.';
      continue;
    }
    if (c == '%') {
      while (!lexer->eof(lexer) && lexer->lookahead != '\n') advance(lexer);
      previous = ' ';
      continue;
    }
    if (c == '/') {
      advance(lexer);
      if (lexer->lookahead == '*') {
        advance(lexer);
        int32_t last = 0;
        while (!lexer->eof(lexer) && !(last == '*' && lexer->lookahead == '/')) {
          last = lexer->lookahead;
          advance(lexer);
        }
        advance(lexer);
        previous = ' ';
      } else {
        previous = '/';
      }
      continue;
    }
    if (c == '\'' || c == '"' || c == '`') {
      advance(lexer);
      while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '\\') {
          advance(lexer);
        } else if (lexer->lookahead == c) {
          advance(lexer);
          if (lexer->lookahead != c) break;
        }
        advance(lexer);
      }
      previous = c;
      continue;
    }
    if (c == '0' && !is_alnum(previous)) {
      advance(lexer);
      if (lexer->lookahead == '\'') {
        // A character code such as 0'a or 0'' : skip the quoted character.
        advance(lexer);
        if (lexer->lookahead == '\\') advance(lexer);
        advance(lexer);
      }
      previous = '0';
      continue;
    }
    if (c == 'o' && !is_alnum(previous)) {
      advance(lexer);
      if (lexer->lookahead == 'p') {
        advance(lexer);
        if (lexer->lookahead == '(') {
          advance(lexer);
          read_op_arguments(scanner, lexer);
          previous = ' ';
          continue;
        }
      }
      previous = 'p';
      continue;
    }
    previous = c;
    advance(lexer);
  }
}

// A name that the file declared as a prefix or postfix operator, where the
// grammar can use one. A name directly followed by `(` or `{` is a functor or
// a dict tag, never an operator.
static bool scan_declared_operator(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  char name[MAX_NAME];
  unsigned length = read_name(lexer, name);
  if (length == 0 || lexer->lookahead == '(' || lexer->lookahead == '{') return false;
  Operator *op = find(scanner, name, length);
  if (op == NULL) return false;
  lexer->mark_end(lexer);
  if ((op->flags & POSTFIX_FLAG) && valid_symbols[DECLARED_POSTFIX]) {
    lexer->result_symbol = DECLARED_POSTFIX;
    return true;
  }
  switch (op->flags & PREFIX_BAND_MASK) {
    case 3: lexer->result_symbol = DECLARED_PREFIX_HIGH; break;
    case 2: lexer->result_symbol = DECLARED_PREFIX_MID; break;
    case 1: lexer->result_symbol = DECLARED_PREFIX_LOW; break;
    default: return false;
  }
  return valid_symbols[lexer->result_symbol];
}

// The clause terminator is a `.` followed by layout, a `%` comment, a block
// comment or the end of input. Any other `.` belongs to a symbol atom or a
// dict call.
//
// The terminator is lexed as `end` even where the grammar does not expect
// one, such as right after an unknown prefix operator's argument: Prolog
// never reads it as an atom, and lexing it as `end` keeps a syntax error
// inside its own clause instead of swallowing the clauses after it.
bool tree_sitter_swi_prolog_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *scanner = payload;
  if (valid_symbols[ERROR_SENTINEL]) return false;

  while (is_layout(lexer->lookahead)) lexer->advance(lexer, true);

  if (valid_symbols[DECLARE]) {
    lexer->mark_end(lexer);
    scan_directive(scanner, lexer);
    lexer->result_symbol = DECLARE;
    return true;
  }

  if (lexer->lookahead == '.') {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);

    int32_t next = lexer->lookahead;
    if (lexer->eof(lexer) || is_layout(next) || next == '%') {
      lexer->result_symbol = END;
      return true;
    }
    // A block comment may follow the terminator directly: `a./* ... */`.
    if (next == '/') {
      lexer->advance(lexer, false);
      if (lexer->lookahead == '*') {
        lexer->result_symbol = END;
        return true;
      }
      return false;
    }
    // A declared operator made of symbol characters may start with a dot:
    // `:- op(9, yf, .>).` then `a .>`.
    if (scanner->count > 0 && is_symbol_char(next) && valid_symbols[DECLARED_POSTFIX]) {
      char name[MAX_NAME];
      unsigned length = 1;
      name[0] = '.';
      while (is_symbol_char(lexer->lookahead) && length < MAX_NAME) {
        name[length++] = (char)lexer->lookahead;
        lexer->advance(lexer, false);
      }
      if (is_symbol_char(lexer->lookahead)) return false;
      Operator *op = find(scanner, name, length);
      if (op != NULL && (op->flags & POSTFIX_FLAG)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = DECLARED_POSTFIX;
        return true;
      }
    }
    return false;
  }

  if (scanner->count > 0 &&
      (valid_symbols[DECLARED_PREFIX_HIGH] || valid_symbols[DECLARED_PREFIX_MID] ||
       valid_symbols[DECLARED_PREFIX_LOW] || valid_symbols[DECLARED_POSTFIX])) {
    return scan_declared_operator(scanner, lexer, valid_symbols);
  }
  return false;
}
