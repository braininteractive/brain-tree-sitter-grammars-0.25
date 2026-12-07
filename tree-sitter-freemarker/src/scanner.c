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
// It also reads the unparsed bodies of `<#noparse>` and of the legacy
// `<#comment>`.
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
    NOPARSE_TEXT,
    COMMENT_TEXT,
    NOPARSE_EMPTY,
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

static inline bool is_name_start(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$' || c == '@' ||
           c == '\\' || c == '.' || c > 127;
}

// Scan up to the terminator of `kind`. Nesting is kept in a small stack of
// the expected closing characters; `"` / `'` entries are string literals.
static bool scan_content(TSLexer *lexer, enum TokenType kind) {
    // Content never starts with a name: where a name may come (after `<@`),
    // the grammar's directive_name takes it.
    if (kind != EXPRESSION && is_name_start(lexer->lookahead)) return false;

    char stack[MAX_DEPTH];
    unsigned depth = 0;
    unsigned length = 0;
    bool raw = false;  // the innermost string is a raw string (r"...")

    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer)) break;
        char top = depth > 0 ? stack[depth - 1] : 0;

        if (top == '"' || top == '\'') {
            // Inside a string literal. It ends at the first unescaped quote,
            // as FreeMarker's lexer reads it: an interpolation in the string
            // (`"${x}"`) is found in the string's value later, so a quote
            // inside it must be escaped (`"${x!\"\"}"`).
            if (c == top) {
                depth--;
                raw = false;
            } else if (c == '\\' && !raw) {
                advance(lexer);
                length++;
                if (lexer->eof(lexer)) break;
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

        // `<#-- ... -->` (also `[#--`, `<!--`, `[!--`) inside an FTL tag or an
        // interpolation is a comment, ended by `-->` or `--]`.
        if (c == '<' || c == '[') {
            advance(lexer);
            length++;
            if (lexer->lookahead == '#' || lexer->lookahead == '!') {
                advance(lexer);
                length++;
                if (lexer->lookahead == '-') {
                    advance(lexer);
                    length++;
                    if (lexer->lookahead == '-') {
                        advance(lexer);
                        length++;
                        unsigned dashes = 0;
                        while (!lexer->eof(lexer)) {
                            int32_t d = lexer->lookahead;
                            advance(lexer);
                            length++;
                            if (dashes >= 2 && (d == '>' || d == ']')) break;
                            dashes = d == '-' ? dashes + 1 : 0;
                        }
                        continue;
                    }
                }
            }
            if (c == '[' && depth < MAX_DEPTH) stack[depth++] = ']';
            continue;
        }

        switch (c) {
            case '(':
                if (depth < MAX_DEPTH) stack[depth++] = ')';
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

static inline bool is_ascii_letter(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
}

static inline bool is_blank(int32_t c) {
    return c == ' ' || c == '\t' || c == '\n' || c == '\r';
}

// Reads the rest of an end tag after `</#`: the letters of `name` (or of
// `alt`), blanks, then `>` or `]`.
static bool scan_end_tag_rest(TSLexer *lexer, const char *name, const char *alt) {
    unsigned i = 0;
    bool match_name = true, match_alt = alt != NULL;
    while (is_ascii_letter(lexer->lookahead)) {
        char c = (char)lexer->lookahead;
        if (match_name && (name[i] == 0 || name[i] != c)) match_name = false;
        if (match_alt && (alt[i] == 0 || alt[i] != c)) match_alt = false;
        i++;
        advance(lexer);
    }
    if (!((match_name && name[i] == 0) || (match_alt && alt[i] == 0))) return false;
    while (is_blank(lexer->lookahead)) advance(lexer);
    return lexer->lookahead == '>' || lexer->lookahead == ']';
}

// The body of <#noparse> or of the legacy <#comment>: everything up to the end
// tag, which FreeMarker recognizes as `<` or `[`, `/`, an optional `#`, the
// name, blanks, then `>` or `]` (`</#noparse>`, `</noparse >`, `[/#comment]`).
// An empty <#noparse> body is the zero-width NOPARSE_EMPTY.
static bool scan_unparsed_text(TSLexer *lexer, const bool *valid_symbols, enum TokenType symbol,
                               const char *name, const char *alt) {
    bool has_text = false;
    bool closed = false;
    while (!closed && !lexer->eof(lexer)) {
        if (lexer->lookahead == '<' || lexer->lookahead == '[') {
            lexer->mark_end(lexer);
            advance(lexer);
            if (lexer->lookahead == '/') {
                advance(lexer);
                if (lexer->lookahead == '#') advance(lexer);
                closed = scan_end_tag_rest(lexer, name, alt);
            }
            if (!closed) has_text = true;
            continue;
        }
        advance(lexer);
        has_text = true;
    }
    if (!closed) lexer->mark_end(lexer);
    if (has_text) {
        lexer->result_symbol = symbol;
        return true;
    }
    if (symbol == NOPARSE_TEXT && valid_symbols[NOPARSE_EMPTY]) {
        lexer->result_symbol = NOPARSE_EMPTY;
        return true;
    }
    return false;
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
    if (valid_symbols[NOPARSE_TEXT]) {
        return scan_unparsed_text(lexer, valid_symbols, NOPARSE_TEXT, "noparse", "noParse");
    }
    if (valid_symbols[COMMENT_TEXT]) {
        return scan_unparsed_text(lexer, valid_symbols, COMMENT_TEXT, "comment", NULL);
    }
    if (valid_symbols[EXPRESSION]) return scan_content(lexer, EXPRESSION);
    if (valid_symbols[DIRECTIVE_CONTENT]) return scan_content(lexer, DIRECTIVE_CONTENT);
    if (valid_symbols[SQUARE_DIRECTIVE_CONTENT]) {
        return scan_content(lexer, SQUARE_DIRECTIVE_CONTENT);
    }
    return false;
}
