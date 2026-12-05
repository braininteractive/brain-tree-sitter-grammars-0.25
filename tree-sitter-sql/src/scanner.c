#include "tree_sitter/parser.h"
#include <stdlib.h>
#include <string.h>
#include <wctype.h>

enum TokenType {
  DOLLAR_QUOTED_STRING_START_TAG,
  DOLLAR_QUOTED_STRING_END_TAG,
  DOLLAR_QUOTED_STRING,
  CLIENT_COMMAND,
  CUSTOM_DELIMITER,
  COPY_DATA_START,
  COPY_DATA,
  COMPOUND_BODY,
  HASH_COMMENT,
  VERSION_COMMENT,
};

#define MALLOC_STRING_SIZE 1024
// Longest statement delimiter accepted by `DELIMITER x` (MySQL allows any
// string; real scripts use one to three characters such as `//`, `$$`, `;;`).
#define MAX_DELIMITER 16

typedef struct LexerState {
  char* start_tag;
  // Statement delimiter set by a MySQL client `DELIMITER x` command; empty
  // when the default `;` is in force.
  char delimiter[MAX_DELIMITER];
  unsigned char delimiter_length;
} LexerState;

void *tree_sitter_sql_external_scanner_create() {
  LexerState *state = malloc(sizeof(LexerState));
  state->start_tag = NULL;
  state->delimiter_length = 0;
  return state;
}

void tree_sitter_sql_external_scanner_destroy(void *payload) {
  LexerState *state = (LexerState*)payload;
  if (state->start_tag != NULL) {
    free(state->start_tag);
    state->start_tag = NULL;
  }
  free(payload);
}

static char* add_char(char* text, size_t* text_size, char c, int index) {
  if (text == NULL) {
    text = malloc(sizeof(char) * MALLOC_STRING_SIZE);
    *text_size = MALLOC_STRING_SIZE;
  }

  if ((size_t)index + 1 >= *text_size) {
    size_t old_size = *text_size;
    *text_size += MALLOC_STRING_SIZE;
    char* tmp = malloc(*text_size * sizeof(char));
    memcpy(tmp, text, old_size);
    free(text);
    text = tmp;
  }

  text[index] = c;
  text[index + 1] = '\0';
  return text;
}

static char* scan_dollar_string_tag(TSLexer *lexer) {
  char* tag = NULL;
  int index = 0;
  size_t* text_size = malloc(sizeof(size_t));
  *text_size = 0;
  if (lexer->lookahead == '$') {
    tag = add_char(tag, text_size, '$', index);
    lexer->advance(lexer, false);
  } else {
    free(text_size);
    return NULL;
  }

  while (lexer->lookahead != '$' && !iswspace(lexer->lookahead) && !lexer->eof(lexer)) {
    tag = add_char(tag, text_size, lexer->lookahead, ++index);
    lexer->advance(lexer, false);
  }

  if (lexer->lookahead == '$') {
    tag = add_char(tag, text_size, lexer->lookahead, ++index);
    lexer->advance(lexer, false);
    free(text_size);
    return tag;
  } else {
    free(tag);
    free(text_size);
    return NULL;
  }
}

static bool is_word_char(int32_t c) {
  return iswalnum(c) || c == '_';
}

static bool word_is(const char *word, const char *expected) {
  return strcmp(word, expected) == 0;
}

// Procedural-language (PL/pgSQL) statements that the SQL grammar cannot parse
// as a function body: a body using one of them is returned as one opaque
// dollar-quoted string instead of being parsed statement by statement.
static bool is_procedural_word(const char *word, const char *previous) {
  if (word_is(word, "elsif") || word_is(word, "elseif") || word_is(word, "loop") ||
      word_is(word, "raise") || word_is(word, "perform") || word_is(word, "exception") ||
      word_is(word, "foreach") || word_is(word, "assert") || word_is(word, "diagnostics") ||
      word_is(word, "execute")) {
    return true;
  }
  if (word_is(previous, "end") && (word_is(word, "if") || word_is(word, "case"))) {
    return true;
  }
  if (word_is(previous, "return") && (word_is(word, "query") || word_is(word, "next"))) {
    return true;
  }
  if (word_is(previous, "then") || word_is(previous, "else")) {
    // `IF ... THEN stmt` / `ELSE stmt`; a CASE expression yields a value here
    // instead (`THEN 1`, `ELSE 'x'`), which is never one of these words.
    return word_is(word, "insert") || word_is(word, "update") || word_is(word, "delete") ||
           word_is(word, "select") || word_is(word, "return") || word_is(word, "raise") ||
           word_is(word, "perform") || word_is(word, "execute") || word_is(word, "alter") ||
           word_is(word, "create") || word_is(word, "drop");
  }
  return false;
}

// Words that start an SQL (or PL/pgSQL) statement rather than an assignment.
static bool is_statement_keyword(const char *word) {
  static const char *const KEYWORDS[] = {
    "select", "insert", "update", "delete", "with", "return", "perform", "raise", "if",
    "else", "elsif", "elseif", "loop", "for", "foreach", "while", "begin", "end", "declare",
    "exit", "continue", "execute", "open", "fetch", "close", "null", "create", "alter",
    "drop", "grant", "revoke", "truncate", "copy", "call", "do", "set", "lock", "comment",
    "analyze", "vacuum", "notify", "listen", "get", "case", "merge", "values", "reset",
    "refresh", "commit", "rollback", "assert", "move", "show", "explain", NULL,
  };
  for (const char *const *k = KEYWORDS; *k; k++) {
    if (strcmp(word, *k) == 0) {
      return true;
    }
  }
  return false;
}

static void skip_to_line_end(TSLexer *lexer) {
  while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
    lexer->advance(lexer, false);
  }
}

// Scan a dollar-quoted body whose start tag has just been consumed, up to and
// including the matching end tag. Returns whether the end tag was found;
// `procedural` tells whether the body uses PL/pgSQL statements.
static bool scan_dollar_body(TSLexer *lexer, const char *tag, bool *procedural) {
  char word[16];
  char previous[16];
  unsigned word_length = 0;
  bool word_too_long = false;
  bool seen_begin = false;
  bool at_statement_start = false;
  previous[0] = '\0';
  *procedural = false;
  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (is_word_char(c)) {
      if (word_length < sizeof(word) - 1) {
        word[word_length++] = (char)towlower(c);
      } else {
        word_too_long = true;
      }
      lexer->advance(lexer, false);
      continue;
    }
    // end of a word
    bool assignment_check = false;
    if (word_too_long) {
      previous[0] = '\0';
      at_statement_start = false;
    } else if (word_length > 0) {
      word[word_length] = '\0';
      if (is_procedural_word(word, previous)) {
        *procedural = true;
      }
      if (word_is(word, "begin")) {
        seen_begin = true;
      }
      assignment_check = at_statement_start && seen_begin && !is_statement_keyword(word);
      at_statement_start = word_is(word, "begin") || word_is(word, "then") || word_is(word, "else") ||
                           word_is(word, "loop");
      strcpy(previous, word);
    }
    word_length = 0;
    word_too_long = false;
    if (assignment_check) {
      // `x = 1;` or `NEW.updated_at = now();`: a PL/pgSQL assignment
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
      if (lexer->lookahead == '.') {
        lexer->advance(lexer, false);
        while (is_word_char(lexer->lookahead)) lexer->advance(lexer, false);
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
      }
      if (lexer->lookahead == '=') {
        *procedural = true;
      }
      previous[0] = '\0';
      continue;
    }
    if (c == ';') {
      at_statement_start = true;
    }
    if (c == '$') {
      previous[0] = '\0';
      char *end_tag = scan_dollar_string_tag(lexer);
      if (end_tag != NULL) {
        bool found = strcmp(end_tag, tag) == 0;
        free(end_tag);
        if (found) {
          return true;
        }
      }
      continue;
    }
    if (!iswspace(c)) {
      previous[0] = '\0';
    }
    lexer->advance(lexer, false);
    if (c == '\'') {
      // string literal ('' is an escaped quote: two literals back to back)
      while (!lexer->eof(lexer) && lexer->lookahead != '\'') {
        lexer->advance(lexer, false);
      }
      lexer->advance(lexer, false);
      continue;
    }
    if (c == '-' && lexer->lookahead == '-') {
      skip_to_line_end(lexer);
      continue;
    }
    if (c == ':' && lexer->lookahead == '=' && seen_begin) {
      *procedural = true;
    } else if (c == '%' && (towlower(lexer->lookahead) == 't' || towlower(lexer->lookahead) == 'r')) {
      // `col%TYPE`, `tbl%ROWTYPE`
      *procedural = true;
    } else if (c == '#' && iswalpha(lexer->lookahead)) {
      // `#variable_conflict use_column`
      *procedural = true;
    }
  }
  return false;
}

static bool scan_delimiter_command(LexerState *state, TSLexer *lexer, unsigned matched);

// `DELIMITER x` (MySQL client), a psql meta-command such as `\connect db`, a
// sqlite3 dot-command such as `.mode csv`, or `exit` / `quit`: one line that
// is not SQL.
static bool scan_client_command(LexerState *state, TSLexer *lexer) {
  if (lexer->lookahead == '.') {
    // sqlite3 shell dot-command: `.mode csv`, `.import f t`
    lexer->advance(lexer, false);
    if (!iswalpha(lexer->lookahead)) {
      return false;
    }
    skip_to_line_end(lexer);
    lexer->mark_end(lexer);
    return true;
  }
  if (lexer->lookahead == '\\') {
    lexer->advance(lexer, false);
    if (lexer->lookahead == '\n' || lexer->eof(lexer)) {
      return false;
    }
    skip_to_line_end(lexer);
    lexer->mark_end(lexer);
    return true;
  }
  if (towlower(lexer->lookahead) == 'e' || towlower(lexer->lookahead) == 'q') {
    // `exit` / `quit` on a line of its own ends a mysql/sqlplus client script
    const char *word = towlower(lexer->lookahead) == 'e' ? "exit" : "quit";
    for (const char *k = word; *k; k++) {
      if (towlower(lexer->lookahead) != *k) {
        return false;
      }
      lexer->advance(lexer, false);
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
    if (lexer->lookahead == ';') lexer->advance(lexer, false);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
      lexer->advance(lexer, false);
    }
    if (!lexer->eof(lexer) && lexer->lookahead != '\n') {
      return false;
    }
    lexer->mark_end(lexer);
    return true;
  }
  return scan_delimiter_command(state, lexer, 0);
}

// `DELIMITER x`, of which the first `matched` letters have been consumed.
static bool scan_delimiter_command(LexerState *state, TSLexer *lexer, unsigned matched) {
  const char *keyword = "delimiter";
  for (const char *k = keyword + matched; *k; k++) {
    if (towlower(lexer->lookahead) != *k) {
      return false;
    }
    lexer->advance(lexer, false);
  }
  if (lexer->lookahead != ' ' && lexer->lookahead != '\t') {
    return false;
  }
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    lexer->advance(lexer, false);
  }
  char delimiter[MAX_DELIMITER];
  unsigned length = 0;
  while (!lexer->eof(lexer) && !iswspace(lexer->lookahead)) {
    if (length >= MAX_DELIMITER) {
      return false;
    }
    delimiter[length++] = (char)lexer->lookahead;
    lexer->advance(lexer, false);
  }
  if (length == 0) {
    return false;
  }
  skip_to_line_end(lexer);
  lexer->mark_end(lexer);
  if (length == 1 && delimiter[0] == ';') {
    state->delimiter_length = 0;
  } else {
    memcpy(state->delimiter, delimiter, length);
    state->delimiter_length = (unsigned char)length;
  }
  return true;
}

// The custom delimiter; returns CUSTOM_DELIMITER, CLIENT_COMMAND (when the
// text turns out to be a `DELIMITER x` line, e.g. with the delimiter `d//`),
// or -1.
static int scan_custom_delimiter(LexerState *state, TSLexer *lexer, bool command_valid) {
  const char *keyword = "delimiter";
  unsigned keyword_matched = 0;
  bool could_be_command = command_valid;
  for (unsigned i = 0; i < state->delimiter_length; i++) {
    if (lexer->lookahead != (unsigned char)state->delimiter[i]) {
      if (could_be_command && scan_delimiter_command(state, lexer, keyword_matched)) {
        return CLIENT_COMMAND;
      }
      return -1;
    }
    if (could_be_command && keyword[keyword_matched] != '\0' &&
        towlower(lexer->lookahead) == keyword[keyword_matched]) {
      keyword_matched++;
    } else {
      could_be_command = false;
    }
    lexer->advance(lexer, false);
  }
  lexer->mark_end(lexer);
  return CUSTOM_DELIMITER;
}

static bool at_copy_end_marker(TSLexer *lexer) {
  // positioned at the start of a line: is it exactly `\.`?
  if (lexer->lookahead != '\\') {
    return false;
  }
  lexer->advance(lexer, false);
  if (lexer->lookahead != '.') {
    return false;
  }
  lexer->advance(lexer, false);
  if (lexer->lookahead == '\r') {
    lexer->advance(lexer, false);
  }
  return lexer->eof(lexer) || lexer->lookahead == '\n';
}

// After `COPY ... FROM stdin`: is the statement followed by `;` and inline
// data closed by a `\.` line (pg_dump output)? Zero-width token.
static bool scan_copy_data_start(TSLexer *lexer) {
  lexer->mark_end(lexer);
  if (lexer->lookahead != ';') {
    return false;
  }
  lexer->advance(lexer, false);
  skip_to_line_end(lexer);
  while (!lexer->eof(lexer)) {
    lexer->advance(lexer, false);  // the '\n'
    if (at_copy_end_marker(lexer)) {
      return true;
    }
    skip_to_line_end(lexer);
  }
  return false;
}

// The data lines of `COPY ... FROM stdin;` up to and including the `\.` line.
static bool scan_copy_data(TSLexer *lexer) {
  skip_to_line_end(lexer);  // rest of the COPY line after `;`
  while (!lexer->eof(lexer)) {
    lexer->advance(lexer, false);  // the '\n'
    if (at_copy_end_marker(lexer)) {
      lexer->mark_end(lexer);
      return true;
    }
    skip_to_line_end(lexer);
  }
  return false;
}

// Read one word (letters, digits, `_`) in lower case; returns its length.
static unsigned read_word(TSLexer *lexer, char *word, unsigned size) {
  unsigned length = 0;
  while (is_word_char(lexer->lookahead)) {
    if (length + 1 < size) {
      word[length] = (char)towlower(lexer->lookahead);
    }
    length++;
    lexer->advance(lexer, false);
  }
  word[length + 1 < size ? length : size - 1] = '\0';
  return length;
}

// Skip a quoted string or comment starting at the lookahead, if any.
static bool skip_quoted_or_comment(TSLexer *lexer) {
  int32_t c = lexer->lookahead;
  if (c == '\'' || c == '"' || c == '`') {
    lexer->advance(lexer, false);
    while (!lexer->eof(lexer) && lexer->lookahead != c) {
      if (lexer->lookahead == '\\' && c != '`') {
        lexer->advance(lexer, false);
        if (lexer->eof(lexer)) break;
      }
      lexer->advance(lexer, false);
    }
    lexer->advance(lexer, false);
    return true;
  }
  if (c == '#') {
    skip_to_line_end(lexer);
    return true;
  }
  if (c == '-') {
    lexer->advance(lexer, false);
    if (lexer->lookahead == '-') {
      skip_to_line_end(lexer);
    }
    return true;
  }
  if (c == '/') {
    lexer->advance(lexer, false);
    if (lexer->lookahead == '*') {
      lexer->advance(lexer, false);
      while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '*') {
          lexer->advance(lexer, false);
          if (lexer->lookahead == '/') {
            lexer->advance(lexer, false);
            break;
          }
          continue;
        }
        lexer->advance(lexer, false);
      }
    }
    return true;
  }
  return false;
}

// A MySQL/MariaDB stored-program body: `BEGIN ... END` with `;`-terminated
// statements (DECLARE, IF ... END IF, loops, handlers, ...), kept as one token.
// BEGIN/CASE open a level, END closes one (END IF / LOOP / WHILE / REPEAT
// close a construct that did not open one). A body without any `;` (T-SQL
// style) and `BEGIN ATOMIC` are left to the grammar.
static bool scan_compound_body(TSLexer *lexer) {
  char word[16];
  if (towlower(lexer->lookahead) != 'b') {
    return false;
  }
  read_word(lexer, word, sizeof word);
  if (strcmp(word, "begin") != 0) {
    return false;
  }
  while (iswspace(lexer->lookahead)) lexer->advance(lexer, false);
  if (towlower(lexer->lookahead) == 'a') {
    read_word(lexer, word, sizeof word);
    if (strcmp(word, "atomic") == 0) {
      return false;
    }
  }
  unsigned depth = 1;
  bool has_semicolon = false;
  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (is_word_char(c)) {
      read_word(lexer, word, sizeof word);
      if (strcmp(word, "begin") == 0 || strcmp(word, "case") == 0) {
        depth++;
      } else if (strcmp(word, "end") == 0) {
        lexer->mark_end(lexer);
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
        char next[16];
        next[0] = '\0';
        if (is_word_char(lexer->lookahead)) {
          read_word(lexer, next, sizeof next);
          if (strcmp(next, "if") == 0 || strcmp(next, "loop") == 0 || strcmp(next, "while") == 0 ||
              strcmp(next, "repeat") == 0) {
            continue;  // END IF / LOOP / WHILE / REPEAT
          }
        }
        depth--;
        if (depth == 0) {
          if (next[0] != '\0' && strcmp(next, "case") != 0) {
            lexer->mark_end(lexer);  // END label
          }
          return has_semicolon;
        }
      }
      continue;
    }
    if (c == ';') {
      has_semicolon = true;
      lexer->advance(lexer, false);
      continue;
    }
    if (skip_quoted_or_comment(lexer)) {
      continue;
    }
    lexer->advance(lexer, false);
  }
  return false;
}

bool tree_sitter_sql_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  LexerState *state = (LexerState*)payload;
  // Every symbol is valid only during error recovery.
  bool error_recovery = valid_symbols[DOLLAR_QUOTED_STRING_START_TAG] && valid_symbols[DOLLAR_QUOTED_STRING_END_TAG];

  if (!error_recovery && valid_symbols[COMPOUND_BODY]) {
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);
    if (towlower(lexer->lookahead) == 'b') {
      if (scan_compound_body(lexer)) {
        lexer->result_symbol = COMPOUND_BODY;
        return true;
      }
      return false;
    }
  }

  if (!error_recovery && valid_symbols[COPY_DATA]) {
    // right after the `;` of `COPY ... FROM stdin;`
    if (scan_copy_data(lexer)) {
      lexer->result_symbol = COPY_DATA;
      return true;
    }
    return false;
  }

  if (!error_recovery && valid_symbols[COPY_DATA_START]) {
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);
    if (scan_copy_data_start(lexer)) {
      lexer->result_symbol = COPY_DATA_START;
      return true;
    }
    return false;
  }

  if (valid_symbols[CUSTOM_DELIMITER] || valid_symbols[CLIENT_COMMAND]) {
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);
    if (valid_symbols[VERSION_COMMENT] && lexer->lookahead == '/') {
      // `/*!40101 ... */` followed by `;` (or the custom delimiter): the whole
      // statement is a comment for every server but MySQL
      lexer->advance(lexer, false);
      if (lexer->lookahead != '*') {
        // not a comment: maybe a custom delimiter such as `//`
        if (valid_symbols[CUSTOM_DELIMITER] && state->delimiter_length > 0 && state->delimiter[0] == '/') {
          for (unsigned i = 1; i < state->delimiter_length; i++) {
            if (lexer->lookahead != (unsigned char)state->delimiter[i]) return false;
            lexer->advance(lexer, false);
          }
          lexer->mark_end(lexer);
          lexer->result_symbol = CUSTOM_DELIMITER;
          return true;
        }
        return false;
      }
      lexer->advance(lexer, false);
      if (lexer->lookahead != '!') return false;
      while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '*') {
          lexer->advance(lexer, false);
          if (lexer->lookahead == '/') {
            lexer->advance(lexer, false);
            break;
          }
          continue;
        }
        lexer->advance(lexer, false);
      }
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
      if (state->delimiter_length > 0) {
        for (unsigned i = 0; i < state->delimiter_length; i++) {
          if (lexer->lookahead != (unsigned char)state->delimiter[i]) return false;
          lexer->advance(lexer, false);
        }
      } else {
        if (lexer->lookahead != ';') return false;
        lexer->advance(lexer, false);
      }
      lexer->mark_end(lexer);
      lexer->result_symbol = VERSION_COMMENT;
      return true;
    }
    if (valid_symbols[CUSTOM_DELIMITER] && state->delimiter_length > 0 &&
        lexer->lookahead == (unsigned char)state->delimiter[0]) {
      int symbol = scan_custom_delimiter(state, lexer, valid_symbols[CLIENT_COMMAND]);
      if (symbol < 0) {
        return false;
      }
      lexer->result_symbol = symbol;
      return true;
    }
    if (valid_symbols[HASH_COMMENT] && lexer->lookahead == '#') {
      // MySQL `# comment` line (also a `#!` shebang line)
      skip_to_line_end(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = HASH_COMMENT;
      return true;
    }
    if (valid_symbols[CLIENT_COMMAND] &&
        (lexer->lookahead == '\\' || lexer->lookahead == '.' || towlower(lexer->lookahead) == 'd' ||
         towlower(lexer->lookahead) == 'e' || towlower(lexer->lookahead) == 'q')) {
      if (scan_client_command(state, lexer)) {
        lexer->result_symbol = CLIENT_COMMAND;
        return true;
      }
      return false;
    }
  }

  if (!error_recovery && valid_symbols[DOLLAR_QUOTED_STRING_START_TAG] &&
      valid_symbols[DOLLAR_QUOTED_STRING] && state->start_tag == NULL) {
    // A function body: parse it as SQL statements (start tag) unless it is
    // written in a procedural language, then keep it as one string.
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);
    char* start_tag = scan_dollar_string_tag(lexer);
    if (start_tag == NULL) {
      return false;
    }
    lexer->mark_end(lexer);
    bool procedural = false;
    bool closed = scan_dollar_body(lexer, start_tag, &procedural);
    if (closed && procedural) {
      free(start_tag);
      lexer->mark_end(lexer);
      lexer->result_symbol = DOLLAR_QUOTED_STRING;
      return true;
    }
    state->start_tag = start_tag;
    lexer->result_symbol = DOLLAR_QUOTED_STRING_START_TAG;
    return true;
  }

  if (valid_symbols[DOLLAR_QUOTED_STRING_START_TAG] && state->start_tag == NULL) {
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);

    char* start_tag = scan_dollar_string_tag(lexer);
    if (start_tag == NULL) {
      return false;
    }
    if (state->start_tag != NULL) {
      free(state->start_tag);
      state->start_tag = NULL;
    }
    state->start_tag = start_tag;
    lexer->result_symbol = DOLLAR_QUOTED_STRING_START_TAG;
    return true;
  }

  if (valid_symbols[DOLLAR_QUOTED_STRING_END_TAG] && state->start_tag != NULL) {
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);

    char* end_tag = scan_dollar_string_tag(lexer);
    if (end_tag != NULL && strcmp(end_tag, state->start_tag) == 0) {
      free(state->start_tag);
      state->start_tag = NULL;
      lexer->result_symbol = DOLLAR_QUOTED_STRING_END_TAG;
      free(end_tag);
      return true;
    }
    if (end_tag != NULL) {
      free(end_tag);
    }
    return false;
  }

  if (valid_symbols[DOLLAR_QUOTED_STRING]) {
    lexer->mark_end(lexer);
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);

    char* start_tag = scan_dollar_string_tag(lexer);
    if (start_tag == NULL) {
      return false;
    }

    if (state->start_tag != NULL && strcmp(state->start_tag, start_tag) == 0) {
      free(start_tag);
      return false;
    }

    char* end_tag = NULL;
    while (true) {
      if (lexer->eof(lexer)) {
        free(start_tag);
        free(end_tag);
        return false;
      }

      end_tag = scan_dollar_string_tag(lexer);
      if (end_tag == NULL) {
        lexer->advance(lexer, false);
        continue;
      }

      if (strcmp(end_tag, start_tag) == 0) {
        free(start_tag);
        free(end_tag);
        lexer->mark_end(lexer);
        lexer->result_symbol = DOLLAR_QUOTED_STRING;
        return true;
      }

      free(end_tag);
      end_tag = NULL;
    }
  }

  return false;
}

// Layout: [delimiter length][delimiter bytes][start tag, '\0'-terminated]
unsigned tree_sitter_sql_external_scanner_serialize(void *payload, char *buffer) {
  LexerState *state = (LexerState *)payload;
  if (state == NULL) {
    return 0;
  }
  unsigned size = 0;
  buffer[size++] = (char)state->delimiter_length;
  memcpy(buffer + size, state->delimiter, state->delimiter_length);
  size += state->delimiter_length;
  if (state->start_tag != NULL) {
    // + 1 for the '\0'
    size_t tag_length = strlen(state->start_tag) + 1;
    if (size + tag_length <= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
      memcpy(buffer + size, state->start_tag, tag_length);
      size += tag_length;
    }
  }
  if (size == 1) {
    return 0;
  }
  return size;
}

void tree_sitter_sql_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  LexerState *state = (LexerState *)payload;
  if (state->start_tag != NULL) {
    free(state->start_tag);
  }
  state->start_tag = NULL;
  state->delimiter_length = 0;
  if (length == 0) {
    return;
  }
  unsigned size = 0;
  unsigned char delimiter_length = (unsigned char)buffer[size++];
  if (delimiter_length > MAX_DELIMITER || size + delimiter_length > length) {
    return;
  }
  memcpy(state->delimiter, buffer + size, delimiter_length);
  state->delimiter_length = delimiter_length;
  size += delimiter_length;
  // A start tag is at least `$$` plus its '\0'.
  if (length > size + 1) {
    state->start_tag = malloc(length - size);
    memcpy(state->start_tag, buffer + size, length - size);
    state->start_tag[length - size - 1] = '\0';
  }
}
