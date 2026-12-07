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
    EMPTY_JAVASCRIPT,
    PARAMETER_PATTERN,
    MUSTACHE_START,
    PARAMETER_DEFAULT,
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

// Each open indentation level takes two bytes (an indentation may be wider than
// 255 columns); the levels that do not fit in the buffer are dropped.
unsigned tree_sitter_pug_external_scanner_serialize(void *payload,
                                                    char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    size_t size = 0;
    buffer[size++] = (char)scanner->eof_newline;

    for (uint32_t iter = 1; iter < scanner->indents.len &&
                            size + 2 <= TREE_SITTER_SERIALIZATION_BUFFER_SIZE;
         ++iter) {
        uint16_t indent = scanner->indents.data[iter];
        buffer[size++] = (char)(indent & 0xFF);
        buffer[size++] = (char)(indent >> 8);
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
        for (size_t i = 1; i + 1 < length; i += 2) {
            uint16_t indent = (uint16_t)((unsigned char)buffer[i] |
                                         ((unsigned char)buffer[i + 1] << 8));
            VEC_PUSH(scanner->indents, indent);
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
    // A mixin parameter's default or pattern is JavaScript even when it is a
    // single string (`label = 'OK'`): no grammar rule takes it.
    bool parameter = kind == PARAMETER_DEFAULT || kind == PARAMETER_PATTERN;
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

    // An attribute value or a mixin argument may start on the next line
    // (`a(href=` then the value); an interpolation is on one line.
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
           (!interpolation && (lexer->lookahead == '\r' || lexer->lookahead == '\n'))) {
        skip(lexer);
    }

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
                // A quote glued to a word (`true'`) does not open a string; a
                // backtick does (a tagged template: `` green`a ${b}` ``).
                if (in_word && c != '`') break;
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
    if (length == 0 || (!interpolation && !parameter && strings == 1 && !other)) return false;
    lexer->result_symbol = kind;
    return true;
}

bool tree_sitter_pug_external_scanner_scan(void *payload, TSLexer *lexer,
                                           const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    // Error recovery: every token is valid.
    bool error_recovery = valid_symbols[ATTRIBUTE_JAVASCRIPT] && valid_symbols[ARGUMENT_JAVASCRIPT] &&
                          valid_symbols[INTERPOLATION_JAVASCRIPT];

    // A destructuring parameter of a mixin (`{title, body}`, `[a, b] = []`):
    // the JavaScript up to the next `,` or `)` outside brackets.
    if (!error_recovery && valid_symbols[PARAMETER_PATTERN]) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
               lexer->lookahead == '\r' || lexer->lookahead == '\n') {
            skip(lexer);
        }
        if (lexer->lookahead == '{' || lexer->lookahead == '[') {
            return scan_javascript(lexer, PARAMETER_PATTERN);
        }
        return false;
    }
    // The default value of a mixin parameter, after `=`.
    if (!error_recovery && valid_symbols[PARAMETER_DEFAULT]) {
        return scan_javascript(lexer, PARAMETER_DEFAULT);
    }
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
    // `{{` opens an interpolation only if `}}` closes it on the same line;
    // otherwise both braces are text.
    if (!error_recovery && valid_symbols[MUSTACHE_START] && lexer->lookahead == '{') {
        advance(lexer);
        if (lexer->lookahead != '{') {
            return false;
        }
        advance(lexer);
        lexer->mark_end(lexer);
        while (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
            bool brace = lexer->lookahead == '}';
            advance(lexer);
            if (brace && lexer->lookahead == '}') {
                lexer->result_symbol = MUSTACHE_START;
                return true;
            }
        }
        return false;
    }

    // The runtime counts a column from the start of its line: asked at every
    // position of an error recovery (where every token is valid), that took
    // time proportional to the line each time (a 200 KB line of brackets took
    // 51 s). Error recovery asks only at a line break, once per line, and
    // reads no indentation.
    if (!error_recovery && valid_symbols[NEWLINE] &&
        (lexer->lookahead == ' ' || lexer->lookahead == '\t') &&
        lexer->get_column(lexer) > 0) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            skip(lexer);
        }
    }
    // The CR of a CRLF line break. At the start of a line it is a blank line,
    // left to the indentation below (skipping it here would put the LF at
    // column 1, where it would read as the end of a line with content).
    if (lexer->lookahead == '\r' && lexer->get_column(lexer) > 0) {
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
        if (valid_symbols[EMPTY_JAVASCRIPT] && !error_recovery) {
            lexer->result_symbol = EMPTY_JAVASCRIPT;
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

    if (!error_recovery && lexer->get_column(lexer) == 0) {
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
        // An indentation level is kept in 16 bits.
        if (indent_length > UINT16_MAX) {
            indent_length = UINT16_MAX;
        }
        if (lexer->eof(lexer)) {
            if (valid_symbols[NEWLINE] && !scanner->eof_newline) {
                scanner->eof_newline = true;
                lexer->result_symbol = NEWLINE;
                return true;
            }
            if (valid_symbols[EMPTY_JAVASCRIPT]) {
                lexer->result_symbol = EMPTY_JAVASCRIPT;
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
        // After a `-` alone on its line: no code block below it, so its code
        // is empty (zero width, before this line).
        if (valid_symbols[EMPTY_JAVASCRIPT]) {
            lexer->result_symbol = EMPTY_JAVASCRIPT;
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
