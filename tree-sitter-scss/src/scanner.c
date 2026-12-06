#include "tree_sitter/parser.h"

#include <wctype.h>

enum TokenType {
    DESCENDANT_OP,
    PSEUDO_CLASS_SELECTOR_COLON,
    ERROR_RECOVERY,
    CONCAT,
    URL_NAME,
    UNQUOTED_URL,
    LEADING_CHILD_COMBINATOR,
    LEADING_SIBLING_COMBINATOR,
    LEADING_ADJACENT_SIBLING_COMBINATOR,
    MAP_KEY,
    WILDCARD_IDENTIFIER,
    AMBIGUOUS_COLON,
};

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

void *tree_sitter_scss_external_scanner_create() { return NULL; }

void tree_sitter_scss_external_scanner_destroy(void *payload) {}

void tree_sitter_scss_external_scanner_reset(void *payload) {}

unsigned tree_sitter_scss_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_scss_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

// Advances past a quoted string whose opening quote is the lookahead.
static void skip_string(TSLexer *lexer) {
    int32_t quote = lexer->lookahead;
    advance(lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != quote && lexer->lookahead != '\n') {
        if (lexer->lookahead == '\\') {
            advance(lexer);
        }
        advance(lexer);
    }
    if (lexer->lookahead == quote) {
        advance(lexer);
    }
}

// Advances past an interpolation `#{...}`; the lookahead is the `{`.
static void skip_interpolation(TSLexer *lexer) {
    unsigned depth = 0;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '"' || c == '\'') {
            skip_string(lexer);
            continue;
        }
        if (c == '{') {
            depth++;
        } else if (c == '}') {
            advance(lexer);
            if (--depth == 0) {
                return;
            }
            continue;
        }
        advance(lexer);
    }
}

// After a `:`: whether what follows up to the next `;`, `}` or `{` ends with a
// `{` (a selector such as `a:hover {`) rather than a `;` or `}` (a declaration).
// A `)` closing a parenthesis opened before the colon also ends a selector
// (`:extend(a:hover);`). Strings, comments and interpolations are skipped.
static bool colon_starts_selector(TSLexer *lexer) {
    unsigned depth = 0;
    for (;;) {
        if (lexer->eof(lexer)) {
            return false;
        }
        int32_t c = lexer->lookahead;
        if (c == ';' || c == '}') {
            return false;
        }
        if (c == '{') {
            return true;
        }
        if (c == '(') {
            depth++;
        } else if (c == ')') {
            if (depth == 0) {
                return true;
            }
            depth--;
        }
        if (c == '"' || c == '\'') {
            skip_string(lexer);
            continue;
        }
        if (c == '#') {
            advance(lexer);
            if (lexer->lookahead == '{') {
                skip_interpolation(lexer);
            }
            continue;
        }
        if (c == '/') {
            advance(lexer);
            if (lexer->lookahead == '*') {
                advance(lexer);
                while (!lexer->eof(lexer)) {
                    if (lexer->lookahead == '*') {
                        advance(lexer);
                        if (lexer->lookahead == '/') {
                            advance(lexer);
                            break;
                        }
                    } else {
                        advance(lexer);
                    }
                }
            } else if (lexer->lookahead == '/') {
                while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                    advance(lexer);
                }
            }
            continue;
        }
        advance(lexer);
    }
}

static inline bool is_wildcard_name_start(int32_t c) {
    return c < 128 && (iswalpha(c) || c == '_');
}

// A name pattern in an at-rule prelude, `tab-*` in `@utility tab-* { … }`: an identifier
// (`--x` or `-?[a-zA-Z_]…`) directly followed by `*`.
static bool scan_wildcard_identifier(TSLexer *lexer) {
    if (lexer->lookahead == '-') {
        advance(lexer);
        if (lexer->lookahead == '-') {
            advance(lexer);
        } else if (!is_wildcard_name_start(lexer->lookahead)) {
            return false;
        }
    } else if (!is_wildcard_name_start(lexer->lookahead)) {
        return false;
    }
    while ((lexer->lookahead < 128 && iswalnum(lexer->lookahead)) || lexer->lookahead == '-' ||
           lexer->lookahead == '_') {
        advance(lexer);
    }
    if (lexer->lookahead != '*') {
        return false;
    }
    advance(lexer);
    lexer->mark_end(lexer);
    lexer->result_symbol = WILDCARD_IDENTIFIER;
    return true;
}

// `url(`, matched without case, when the parenthesis follows immediately.
static bool scan_url_name(TSLexer *lexer) {
    static const char URL[] = "url";
    for (unsigned i = 0; i < 3; i++) {
        if (towlower(lexer->lookahead) != URL[i]) {
            return false;
        }
        advance(lexer);
    }
    if (lexer->lookahead != '(') {
        return false;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = URL_NAME;
    return true;
}

// The unquoted URL of `url(...)`: everything up to whitespace or `)`, in parts
// split by interpolations (`url(/img/bg#{$type}.png)`). Anything with a
// variable, a quote or a nested call is left to the ordinary argument rules.
static bool scan_unquoted_url(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    int32_t c = lexer->lookahead;
    if (c == '"' || c == '\'' || c == ')' || c == '$' || lexer->eof(lexer)) {
        return false;
    }
    unsigned length = 0;
    while (!lexer->eof(lexer) && !iswspace(lexer->lookahead) && lexer->lookahead != ')') {
        c = lexer->lookahead;
        if (c == '(' || c == '"' || c == '\'') {
            return false;
        }
        if (c == '#') {
            lexer->mark_end(lexer);
            advance(lexer);
            if (lexer->lookahead == '{') {
                lexer->result_symbol = UNQUOTED_URL;
                return length > 0;
            }
            length++;
            continue;
        }
        if (c == '\\') {
            advance(lexer);
            if (lexer->eof(lexer)) {
                break;
            }
        }
        advance(lexer);
        length++;
    }
    lexer->mark_end(lexer);
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != ')' || length == 0) {
        return false;
    }
    lexer->result_symbol = UNQUOTED_URL;
    return true;
}

// `>`, `~` or `+` starting a relative selector: `> li { … }`. The lookahead is
// that character, after any whitespace.
static bool scan_leading_combinator(TSLexer *lexer) {
    advance(lexer);
    lexer->mark_end(lexer);
    // `~"…"` is an escaped string; `+_` and `+:` belong to a property merge.
    return lexer->lookahead != '"' && lexer->lookahead != '\'' && lexer->lookahead != '_' && lexer->lookahead != ':';
}

bool tree_sitter_scss_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[ERROR_RECOVERY]) {
        return false;
    }

    if ((valid_symbols[LEADING_CHILD_COMBINATOR] || valid_symbols[LEADING_SIBLING_COMBINATOR] ||
         valid_symbols[LEADING_ADJACENT_SIBLING_COMBINATOR]) &&
        !valid_symbols[DESCENDANT_OP]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        int32_t c = lexer->lookahead;
        if (c == '>' && valid_symbols[LEADING_CHILD_COMBINATOR]) {
            lexer->result_symbol = LEADING_CHILD_COMBINATOR;
            return scan_leading_combinator(lexer);
        }
        if (c == '~' && valid_symbols[LEADING_SIBLING_COMBINATOR]) {
            lexer->result_symbol = LEADING_SIBLING_COMBINATOR;
            return scan_leading_combinator(lexer);
        }
        if (c == '+' && valid_symbols[LEADING_ADJACENT_SIBLING_COMBINATOR]) {
            lexer->result_symbol = LEADING_ADJACENT_SIBLING_COMBINATOR;
            return scan_leading_combinator(lexer);
        }
        // Otherwise only whitespace was skipped: the other tokens are still possible.
    }

    if (valid_symbols[UNQUOTED_URL]) {
        return scan_unquoted_url(lexer);
    }

    if (valid_symbols[CONCAT]) {
        if (iswalnum(lexer->lookahead) || lexer->lookahead == '#' || lexer->lookahead == '-' ||
            lexer->lookahead == '_' || lexer->lookahead == '%' || lexer->lookahead == '\\') {
            lexer->result_symbol = CONCAT;
            if (lexer->lookahead == '#') {
                lexer->mark_end(lexer);
                advance(lexer);
                return lexer->lookahead == '{';
            }
            return true;
        }
    }

    if (iswspace(lexer->lookahead) && valid_symbols[DESCENDANT_OP]) {
        lexer->result_symbol = DESCENDANT_OP;

        skip(lexer);
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        lexer->mark_end(lexer);

        if (lexer->lookahead == '#' || lexer->lookahead == '.' || lexer->lookahead == '[' || lexer->lookahead == '-' ||
            lexer->lookahead == '*' || lexer->lookahead == '&' || lexer->lookahead == '%' || lexer->lookahead == '_' ||
            lexer->lookahead == '\\' || lexer->lookahead >= 0x80 || iswalnum(lexer->lookahead)) {
            return true;
        }

        if (lexer->lookahead == ':') {
            advance(lexer);
            if (iswspace(lexer->lookahead) || lexer->lookahead == '{') {
                return false;
            }
            // Where no declaration can continue, `a :hover` is a descendant pseudo-class.
            return !valid_symbols[AMBIGUOUS_COLON] || colon_starts_selector(lexer);
        }
        return false;
    }

    // `(key:value)`: a name directly followed by one colon and the value.
    if (valid_symbols[MAP_KEY] && !valid_symbols[DESCENDANT_OP]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        int32_t c = lexer->lookahead;
        if (iswalpha(c) || c == '-' || c == '_' || c >= 0x80) {
            while (iswalnum(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == '_' ||
                   lexer->lookahead >= 0x80) {
                advance(lexer);
            }
            lexer->mark_end(lexer);
            if (lexer->lookahead == ':') {
                advance(lexer);
                c = lexer->lookahead;
                if (c != ':' && c != '/' && c != 0 && !iswspace(c)) {
                    lexer->result_symbol = MAP_KEY;
                    return true;
                }
            }
            return false;
        }
    }

    if (valid_symbols[URL_NAME] && !valid_symbols[DESCENDANT_OP] && !valid_symbols[PSEUDO_CLASS_SELECTOR_COLON]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (towlower(lexer->lookahead) == 'u') {
            return scan_url_name(lexer);
        }
        return false;
    }

    if (valid_symbols[WILDCARD_IDENTIFIER] && !valid_symbols[DESCENDANT_OP]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead != ':') {
            return scan_wildcard_identifier(lexer);
        }
    }

    if (valid_symbols[PSEUDO_CLASS_SELECTOR_COLON]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == ':') {
            advance(lexer);
            if (lexer->lookahead == ':') {
                return false;
            }
            lexer->mark_end(lexer);
            // A space or a `{` after the colon: a declaration or a nested
            // property (`font: { family: x; }`), never a pseudo-class.
            if (iswspace(lexer->lookahead) || lexer->lookahead == '{') {
                return false;
            }
            // Where no declaration can continue, the colon starts a pseudo-class: no look-ahead, so
            // that a selector with many colons is read once (not once per colon). Elsewhere, we
            // need a { to be a pseudo class selector, a ; indicates a property.
            if (!valid_symbols[AMBIGUOUS_COLON] || colon_starts_selector(lexer)) {
                lexer->result_symbol = PSEUDO_CLASS_SELECTOR_COLON;
                return true;
            }
            return false;
        }
    }

    return false;
}
