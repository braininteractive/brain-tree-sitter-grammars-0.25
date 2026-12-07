#include "tree_sitter/parser.h"
#include <assert.h>

#define MAX(a, b) ((a) > (b) ? (a) : (b))

#define MAX_INDENT_DEPTH 1024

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

enum TokenType { NEWLINE, INDENT, DEDENT, LUA_CODE };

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
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

unsigned tree_sitter_nginx_external_scanner_serialize(void *payload,
                                                    char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    size_t size = 0;

    int iter = 1;
    for (; iter < scanner->indents.len &&
           size < TREE_SITTER_SERIALIZATION_BUFFER_SIZE;
         ++iter) {
        buffer[size++] = (char)scanner->indents.data[iter];
    }

    return size;
}

void tree_sitter_nginx_external_scanner_deserialize(void *payload,
                                                  const char *buffer,
                                                  unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    VEC_CLEAR(scanner->indents);
    VEC_PUSH(scanner->indents, 0);

    if (length > 0) {
        unsigned max_push = length;
        if (max_push > MAX_INDENT_DEPTH - 1) {
            max_push = MAX_INDENT_DEPTH - 1;
        }
        for (size_t i = 0; i < max_push; i++) {
            VEC_PUSH(scanner->indents, (unsigned char)buffer[i]);
        }
        return;
    }
}

void *tree_sitter_nginx_external_scanner_create() {
    Scanner *scanner = calloc(1, sizeof(Scanner));
    scanner->indents = indent_vec_new();
    tree_sitter_nginx_external_scanner_deserialize(scanner, NULL, 0);
    return scanner;
}

static inline bool is_space(int32_t c) {
    return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' ||
           c == '\v';
}

// A Lua long bracket: "[", n "=", "[" ... "]", n "=", "]" (a long string, or a long
// comment after "--"). The lookahead is on the first "["; false if no long bracket
// opens there (the "[" and any "=" are consumed then).
static bool scan_long_bracket(TSLexer *lexer) {
    advance(lexer);
    unsigned level = 0;
    while (lexer->lookahead == '=') {
        level++;
        advance(lexer);
    }
    if (lexer->lookahead != '[') {
        return false;
    }
    advance(lexer);
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead != ']') {
            advance(lexer);
            continue;
        }
        advance(lexer);
        unsigned n = 0;
        while (lexer->lookahead == '=') {
            n++;
            advance(lexer);
        }
        if (n == level && lexer->lookahead == ']') {
            advance(lexer);
            return true;
        }
    }
    return true;
}

// A Lua short string: '...' or "...", "\" escaping the next character. It ends at
// its quote, or (unterminated) at the end of the line.
static void scan_short_string(TSLexer *lexer) {
    int32_t quote = lexer->lookahead;
    advance(lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != quote &&
           lexer->lookahead != '\n') {
        if (lexer->lookahead == '\\') {
            advance(lexer);
            if (lexer->eof(lexer)) {
                return;
            }
        }
        advance(lexer);
    }
    if (lexer->lookahead == quote) {
        advance(lexer);
    }
}

// The Lua code of a *_by_lua_block block, up to its closing "}", as lua-nginx-module
// reads it (ngx_http_lua_conf_read_lua_token): braces count, except in strings and
// comments ("-- ...", "--[[ ... ]]"). Blanks around the code are left out.
static bool scan_lua_code(TSLexer *lexer) {
    while (is_space(lexer->lookahead)) {
        skip(lexer);
    }
    unsigned depth = 0;
    bool has_code = false;
    for (;;) {
        if (lexer->eof(lexer)) {
            return false;
        }
        int32_t c = lexer->lookahead;
        if (c == '}' && depth == 0) {
            break;
        }
        if (is_space(c)) {
            advance(lexer);
            continue;
        }
        if (c == '{') {
            depth++;
            advance(lexer);
        } else if (c == '}') {
            depth--;
            advance(lexer);
        } else if (c == '"' || c == '\'') {
            scan_short_string(lexer);
        } else if (c == '[') {
            scan_long_bracket(lexer);
        } else if (c == '-') {
            advance(lexer);
            if (lexer->lookahead == '-') {
                advance(lexer);
                if (lexer->lookahead != '[' || !scan_long_bracket(lexer)) {
                    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                        advance(lexer);
                    }
                }
            }
        } else {
            advance(lexer);
        }
        lexer->mark_end(lexer);
        has_code = true;
    }
    lexer->result_symbol = LUA_CODE;
    return has_code;
}

bool tree_sitter_nginx_external_scanner_scan(void *payload, TSLexer *lexer,
                                           const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    // LUA_CODE is valid only after the "{" of a *_by_lua_block directive; INDENT is
    // valid in no parse state, so with it this is error recovery
    if (valid_symbols[LUA_CODE] && !valid_symbols[INDENT]) {
        return scan_lua_code(lexer);
    }
    if (lexer->lookahead == '\n') {
        if (valid_symbols[NEWLINE]) {
            skip(lexer);
            lexer->result_symbol = NEWLINE;
            return true;
        }
        return false;
    }

    if (lexer->lookahead && lexer->get_column(lexer) == 0) {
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
            } else {
                break;
            }
        }

        if (indent_length > VEC_BACK(scanner->indents) &&
            valid_symbols[INDENT]) {
            if (scanner->indents.len < MAX_INDENT_DEPTH) {
                VEC_PUSH(scanner->indents, indent_length);
                lexer->result_symbol = INDENT;
                return true;
            }
        }
        if (indent_length < VEC_BACK(scanner->indents) &&
            valid_symbols[DEDENT]) {
            VEC_POP(scanner->indents);
            lexer->result_symbol = DEDENT;
            return true;
        }
    }

    return false;
}

void tree_sitter_nginx_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    VEC_FREE(scanner->indents);
    free(scanner);
}


