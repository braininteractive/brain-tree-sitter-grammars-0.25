// External scanner for FreeMarker: the parameters of a directive and the
// expression of an interpolation are opaque tokens, but they may contain
// string literals, parentheses, brackets and hash literals, which may in turn
// contain the characters that end the directive or interpolation. The scanner
// skips over those and stops only at the terminator that stands at depth 0
// outside any string:
//
//   DIRECTIVE_CONTENT         `<#...>`: before `>` or `/>`
//   SQUARE_DIRECTIVE_CONTENT  `[#...]`: before `]` or `/]`
//   EXPRESSION                `${...}`: before `}`
//
// The scanner keeps no state between tokens.

#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>

enum TokenType {
    DIRECTIVE_CONTENT,
    SQUARE_DIRECTIVE_CONTENT,
    EXPRESSION,
    IMPLICIT_DIRECTIVE_NAME,
};

void *tree_sitter_freemarker_external_scanner_create(void) { return NULL; }
void tree_sitter_freemarker_external_scanner_destroy(void *payload) { (void)payload; }
unsigned tree_sitter_freemarker_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload;
    (void)buffer;
    return 0;
}
void tree_sitter_freemarker_external_scanner_deserialize(void *payload, const char *buffer,
                                                         unsigned length) {
    (void)payload;
    (void)buffer;
    (void)length;
}

#define MAX_DEPTH 256

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

// Scan up to the terminator of `kind`. Nesting is kept in a small stack of
// the expected closing characters; `"` / `'` entries are string literals, in
// which `${` opens a nested expression (closed by `}`).
static bool scan_content(TSLexer *lexer, enum TokenType kind) {
    char stack[MAX_DEPTH];
    unsigned depth = 0;
    unsigned length = 0;
    bool raw = false;  // the innermost string is a raw string (r"...")

    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer)) break;
        char top = depth > 0 ? stack[depth - 1] : 0;

        if (top == '"' || top == '\'') {
            // Inside a string literal.
            if (c == top) {
                depth--;
                raw = false;
            } else if (c == '\\' && !raw) {
                advance(lexer);
                length++;
                if (lexer->eof(lexer)) break;
            } else if (c == '$' && !raw) {
                advance(lexer);
                length++;
                if (lexer->lookahead == '{') {
                    if (depth < MAX_DEPTH) stack[depth++] = '}';
                    advance(lexer);
                    length++;
                }
                continue;
            }
            advance(lexer);
            length++;
            continue;
        }

        if (depth == 0) {
            // A terminator at depth 0 ends the token (not included).
            if (kind == EXPRESSION && c == '}') break;
            if (kind == DIRECTIVE_CONTENT && c == '>') break;
            if (kind == SQUARE_DIRECTIVE_CONTENT && c == ']') break;
            if (c == '/' && kind != EXPRESSION) {
                // `/>` or `/]` ends the directive; any other `/` is content.
                lexer->mark_end(lexer);
                advance(lexer);
                int32_t next = lexer->lookahead;
                if ((kind == DIRECTIVE_CONTENT && next == '>') ||
                    (kind == SQUARE_DIRECTIVE_CONTENT && next == ']')) {
                    if (length == 0) return false;
                    lexer->result_symbol = kind;
                    return true;
                }
                length++;
                continue;
            }
        }

        switch (c) {
            case '(':
                if (depth < MAX_DEPTH) stack[depth++] = ')';
                break;
            case '[':
                if (depth < MAX_DEPTH) stack[depth++] = ']';
                break;
            case '{':
                if (depth < MAX_DEPTH) stack[depth++] = '}';
                break;
            case ')':
            case ']':
            case '}':
                if (depth > 0 && stack[depth - 1] == (char)c) depth--;
                break;
            case '"':
            case '\'': {
                // `r"..."` is a raw string: no escapes, no interpolations.
                if (depth < MAX_DEPTH) stack[depth++] = (char)c;
                break;
            }
            case 'r':
                advance(lexer);
                length++;
                if ((lexer->lookahead == '"' || lexer->lookahead == '\'') && depth < MAX_DEPTH) {
                    stack[depth++] = (char)lexer->lookahead;
                    raw = true;
                    advance(lexer);
                    length++;
                }
                continue;
            default:
                break;
        }
        advance(lexer);
        length++;
    }

    lexer->mark_end(lexer);
    if (length == 0) return false;
    lexer->result_symbol = kind;
    return true;
}

bool tree_sitter_freemarker_external_scanner_scan(void *payload, TSLexer *lexer,
                                                  const bool *valid_symbols) {
    (void)payload;
    // All three valid at once only happens in error recovery.
    if (valid_symbols[DIRECTIVE_CONTENT] && valid_symbols[SQUARE_DIRECTIVE_CONTENT] &&
        valid_symbols[EXPRESSION]) {
        return false;
    }
    if (valid_symbols[IMPLICIT_DIRECTIVE_NAME] &&
        (lexer->lookahead == '>' || lexer->lookahead == ']')) {
        // `</@>`: a zero-width name
        lexer->result_symbol = IMPLICIT_DIRECTIVE_NAME;
        return true;
    }
    if (valid_symbols[EXPRESSION]) return scan_content(lexer, EXPRESSION);
    if (valid_symbols[DIRECTIVE_CONTENT]) return scan_content(lexer, DIRECTIVE_CONTENT);
    if (valid_symbols[SQUARE_DIRECTIVE_CONTENT]) {
        return scan_content(lexer, SQUARE_DIRECTIVE_CONTENT);
    }
    return false;
}
