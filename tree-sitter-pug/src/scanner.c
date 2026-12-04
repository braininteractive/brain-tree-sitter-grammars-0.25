#include "tree_sitter/parser.h"
#include <assert.h>
#include <string.h>

#define MAX(a, b) ((a) > (b) ? (a) : (b))

#define VEC_RESIZE(vec, _cap)                                                  \
    void *tmp = realloc((vec).data, (_cap) * sizeof((vec).data[0]));           \
    assert(tmp != NULL);                                                       \
    (vec).data = tmp;                                                          \
    (vec).cap = (_cap);

#define VEC_GROW(vec, _cap)                                                    \
    if ((vec).cap < (_cap)) {                                                  \
        VEC_RESIZE((vec), (_cap));                                             \
    }

#define VEC_PUSH(vec, el)                                                      \
    if ((vec).cap == (vec).len) {                                              \
        VEC_RESIZE((vec), MAX(16, (vec).len * 2));                             \
    }                                                                          \
    (vec).data[(vec).len++] = (el);

#define VEC_POP(vec) (vec).len--;

#define VEC_NEW                                                                \
    { .len = 0, .cap = 0, .data = NULL }

#define VEC_BACK(vec) ((vec).data[(vec).len - 1])

#define VEC_FREE(vec)                                                          \
    {                                                                          \
        if ((vec).data != NULL)                                                \
            free((vec).data);                                                  \
    }

#define VEC_CLEAR(vec) (vec).len = 0;

enum TokenType {
    NEWLINE,
    INDENT,
    DEDENT,
    ATTRIBUTE_JAVASCRIPT,
    ARGUMENT_JAVASCRIPT,
    INTERPOLATION_JAVASCRIPT,
    PIPE_WHITESPACE,
};

typedef struct {
    uint32_t len;
    uint32_t cap;
    uint16_t *data;
} indent_vec;

static indent_vec indent_vec_new() {
    indent_vec vec = VEC_NEW;
    vec.data = calloc(1, sizeof(uint16_t));
    vec.cap = 1;
    return vec;
}

typedef struct {
    indent_vec indents;
    // A zero-width NEWLINE was emitted at the end of the file (once only).
    bool eof_newline;
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

unsigned tree_sitter_pug_external_scanner_serialize(void *payload,
                                                    char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    size_t size = 0;
    buffer[size++] = (char)scanner->eof_newline;

    int iter = 1;
    for (; iter < scanner->indents.len &&
           size < TREE_SITTER_SERIALIZATION_BUFFER_SIZE;
         ++iter) {
        buffer[size++] = (char)scanner->indents.data[iter];
    }

    return size;
}

void tree_sitter_pug_external_scanner_deserialize(void *payload,
                                                  const char *buffer,
                                                  unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    VEC_CLEAR(scanner->indents);
    VEC_PUSH(scanner->indents, 0);
    scanner->eof_newline = false;

    if (length > 0) {
        scanner->eof_newline = buffer[0] != 0;
        for (size_t i = 1; i < length; i++) {
            VEC_PUSH(scanner->indents, (unsigned char)buffer[i]);
        }
        return;
    }
}

void *tree_sitter_pug_external_scanner_create() {
    Scanner *scanner = calloc(1, sizeof(Scanner));
    scanner->indents = indent_vec_new();
    tree_sitter_pug_external_scanner_deserialize(scanner, NULL, 0);
    return scanner;
}

// A JavaScript expression: an attribute value (`a(href='/u/' + id)`) or a
// mixin argument (`+card(item, {big: true})`). Strings, template literals and
// brackets are skipped over; the expression ends at `,` or `)` outside them.
// An attribute value also ends at whitespace when the expression so far is
// complete and the next character does not continue it (pug's own rule: it
// is not a punctuator, or it is a quote, `:` or `...`). A value that is a
// single quoted string is left to the grammar (`quoted_attribute_value`).

static bool is_punctuator(int32_t c) {
    switch (c) {
        case '.': case '(': case ')': case ';': case ',': case '{': case '}':
        case '[': case ']': case ':': case '?': case '~': case '%': case '&':
        case '*': case '+': case '-': case '/': case '<': case '>': case '^':
        case '|': case '!': case '=':
            return true;
        default:
            return false;
    }
}

static bool is_ident_char(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
           (c >= '0' && c <= '9') || c == '_' || c == '$' || c > 127;
}

#define JS_MAX_DEPTH 64

static bool scan_javascript(TSLexer *lexer, enum TokenType kind) {
    bool attribute = kind == ATTRIBUTE_JAVASCRIPT;
    bool interpolation = kind == INTERPOLATION_JAVASCRIPT;
    char stack[JS_MAX_DEPTH];
    unsigned depth = 0;
    unsigned length = 0;
    // The last significant character, and the last word if it ended there.
    int32_t last = 0;
    char word[12];
    unsigned word_len = 0;
    bool in_word = false;
    unsigned strings = 0;   // string literals at depth 0
    bool other = false;     // anything else at depth 0
    unsigned ternary = 0;   // `?` still waiting for its `:`

    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') skip(lexer);

    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer)) break;
        char top = depth > 0 ? stack[depth - 1] : 0;

        if (top == '\'' || top == '"' || top == '`') {
            if (c == '\\') {
                advance(lexer);
                length++;
                if (lexer->eof(lexer)) break;
            } else if (c == top) {
                depth--;
                last = c;
            } else if (top == '`' && c == '$') {
                advance(lexer);
                length++;
                if (lexer->lookahead == '{' && depth < JS_MAX_DEPTH) {
                    stack[depth++] = '}';
                    advance(lexer);
                    length++;
                }
                continue;
            } else if (c == '\n' && top != '`') {
                break;  // unterminated string
            }
            advance(lexer);
            length++;
            continue;
        }

        if (depth == 0) {
            if (interpolation) {
                if (c == '}') break;
            } else if (c == ',' || c == ')') {
                break;
            }
            if (c == '\n' && !attribute) {
                // A mixin argument may span lines.
            } else if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
                if (!attribute) {
                    advance(lexer);
                    length++;
                    in_word = false;
                    continue;
                }
                // Possible end of the value.
                lexer->mark_end(lexer);
                while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
                       lexer->lookahead == '\r' || lexer->lookahead == '\n') {
                    advance(lexer);
                }
                int32_t n = lexer->lookahead;
                bool incomplete = ternary > 0 ||
                                  (last != 0 && is_punctuator(last) &&
                                   last != ')' && last != ']' && last != '}');
                if (!incomplete && word_len > 0 && last == word[word_len - 1]) {
                    static const char *const KEYWORDS[] = {
                        "new", "typeof", "void", "delete", "in", "instanceof",
                        "await", "yield",
                    };
                    for (unsigned k = 0; k < sizeof(KEYWORDS) / sizeof(KEYWORDS[0]); k++) {
                        if (strlen(KEYWORDS[k]) == word_len &&
                            memcmp(KEYWORDS[k], word, word_len) == 0) {
                            incomplete = true;
                        }
                    }
                }
                bool ends = lexer->eof(lexer) || n == ')' || n == ',' ||
                            (!incomplete && (!is_punctuator(n) || n == '\'' || n == '"' ||
                                             n == ':' || n == '.'));
                if (n == '.' && !incomplete) {
                    // `...spread` starts another attribute; `.method` continues.
                    advance(lexer);
                    ends = lexer->lookahead == '.';
                    if (!ends) {
                        last = '.';
                        length++;
                        in_word = false;
                        continue;
                    }
                }
                if (ends) {
                    if (length == 0 || (strings == 1 && !other)) return false;
                    lexer->result_symbol = ATTRIBUTE_JAVASCRIPT;
                    return true;
                }
                in_word = false;
                length++;
                continue;
            }
        }

        switch (c) {
            case '(':
                if (depth < JS_MAX_DEPTH) stack[depth++] = ')';
                break;
            case '[':
                if (depth < JS_MAX_DEPTH) stack[depth++] = ']';
                break;
            case '{':
                if (depth < JS_MAX_DEPTH) stack[depth++] = '}';
                break;
            case ')':
            case ']':
            case '}':
                if (depth > 0 && stack[depth - 1] == (char)c) depth--;
                break;
            case '\'':
            case '"':
            case '`':
                // A quote glued to a word (`true'`) does not open a string.
                if (in_word) break;
                if (depth == 0) {
                    if (c == '`') {
                        other = true;
                    } else {
                        strings++;
                    }
                }
                if (depth < JS_MAX_DEPTH) stack[depth++] = (char)c;
                break;
            default:
                break;
        }
        if (top == 0 && c != '\'' && c != '"' && c != ' ' && c != '\t') {
            other = true;
            if (c == '?') {
                if (last == '?') {
                    if (ternary > 0) ternary--;  // `??`
                } else {
                    ternary++;
                }
            } else if (c == '.' && last == '?') {
                if (ternary > 0) ternary--;  // `?.`
            } else if (c == ':' && ternary > 0) {
                ternary--;
            }
        }
        if (is_ident_char(c)) {
            if (!in_word) word_len = 0;
            if (word_len < sizeof(word)) word[word_len++] = (char)c;
            in_word = true;
        } else {
            in_word = false;
            word_len = 0;
        }
        if (c != ' ' && c != '\t' && c != '\n' && c != '\r') last = c;
        advance(lexer);
        length++;
    }

    lexer->mark_end(lexer);
    if (length == 0 || (!interpolation && strings == 1 && !other)) return false;
    lexer->result_symbol = kind;
    return true;
}

bool tree_sitter_pug_external_scanner_scan(void *payload, TSLexer *lexer,
                                           const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    // Error recovery: every token is valid.
    bool error_recovery = valid_symbols[ATTRIBUTE_JAVASCRIPT] && valid_symbols[ARGUMENT_JAVASCRIPT] &&
                          valid_symbols[INTERPOLATION_JAVASCRIPT];
    if (!error_recovery && valid_symbols[ATTRIBUTE_JAVASCRIPT]) {
        return scan_javascript(lexer, ATTRIBUTE_JAVASCRIPT);
    }
    if (!error_recovery && valid_symbols[ARGUMENT_JAVASCRIPT]) {
        return scan_javascript(lexer, ARGUMENT_JAVASCRIPT);
    }
    if (!error_recovery && valid_symbols[INTERPOLATION_JAVASCRIPT]) {
        return scan_javascript(lexer, INTERPOLATION_JAVASCRIPT);
    }

    // Trailing whitespace before a line break (or the end of the file). After
    // `|` it is the piped text itself.
    if (!error_recovery && valid_symbols[PIPE_WHITESPACE] &&
        (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            advance(lexer);
        }
        if (lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->eof(lexer)) {
            lexer->mark_end(lexer);
            lexer->result_symbol = PIPE_WHITESPACE;
            return true;
        }
        return false;
    }
    if (valid_symbols[NEWLINE] && lexer->get_column(lexer) > 0) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            skip(lexer);
        }
    }
    if (lexer->lookahead == '\r') {
        skip(lexer);
    }

    // At the end of the file: the last line ends (even without a final line
    // break), then every open indentation level closes.
    if (lexer->eof(lexer)) {
        if (valid_symbols[NEWLINE] && !scanner->eof_newline) {
            scanner->eof_newline = true;
            lexer->result_symbol = NEWLINE;
            return true;
        }
        if (valid_symbols[DEDENT] && scanner->indents.len > 1) {
            VEC_POP(scanner->indents);
            lexer->result_symbol = DEDENT;
            return true;
        }
        return false;
    }

    // The line break that ends a line. (An empty line is skipped below, with
    // the indentation: it neither opens nor closes a block.)
    if (lexer->lookahead == '\n' && lexer->get_column(lexer) > 0) {
        if (valid_symbols[NEWLINE]) {
            skip(lexer);
            lexer->result_symbol = NEWLINE;
            return true;
        }
        return false;
    }

    if (lexer->get_column(lexer) == 0) {
        uint32_t indent_length = 0;

        // Indent tokens are zero width
        lexer->mark_end(lexer);

        for (;;) {
            if (lexer->lookahead == ' ') {
                indent_length++;
                skip(lexer);
            } else if (lexer->lookahead == '\t') {
                indent_length += 8;
                skip(lexer);
            } else if (lexer->lookahead == '\r') {
                skip(lexer);
            } else if (lexer->lookahead == '\n') {
                // A line holding only whitespace is skipped: it neither opens
                // nor closes an indentation level (and does not end a block
                // of code or text).
                skip(lexer);
                indent_length = 0;
            } else {
                break;
            }
        }
        if (lexer->eof(lexer)) {
            if (valid_symbols[NEWLINE] && !scanner->eof_newline) {
                scanner->eof_newline = true;
                lexer->result_symbol = NEWLINE;
                return true;
            }
            if (valid_symbols[DEDENT] && scanner->indents.len > 1) {
                VEC_POP(scanner->indents);
                lexer->result_symbol = DEDENT;
                return true;
            }
            return false;
        }

        if (indent_length > VEC_BACK(scanner->indents) &&
            valid_symbols[INDENT]) {
            VEC_PUSH(scanner->indents, indent_length);
            lexer->result_symbol = INDENT;
            return true;
        }
        if (indent_length < VEC_BACK(scanner->indents) &&
            valid_symbols[DEDENT]) {
            // A line indented less than the current block but more than the
            // enclosing one does not close the block: pug only allows that
            // inside a text block (a filter, `.` or comment body), whose
            // lines run on while indented more than the enclosing block.
            uint16_t below = scanner->indents.len >= 2
                                 ? scanner->indents.data[scanner->indents.len - 2]
                                 : 0;
            if (indent_length > below) {
                return false;
            }
            VEC_POP(scanner->indents);
            lexer->result_symbol = DEDENT;
            return true;
        }
    }

    return false;
}

void tree_sitter_pug_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    VEC_FREE(scanner->indents);
    free(scanner);
}
