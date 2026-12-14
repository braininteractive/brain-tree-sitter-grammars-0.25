#include "tree_sitter/parser.h"

#include <string.h>
#include <wctype.h>

enum TokenType {
    DESCENDANT_OP,
    PSEUDO_CLASS_SELECTOR_COLON,
    ERROR_RECOVERY,
    URL_NAME,
    UNQUOTED_URL,
    EXPRESSION_NAME,
    EXPRESSION_BODY,
    HASH_HACK_PROPERTY_NAME,
    IF_NAME,
    WILDCARD_IDENTIFIER,
    AMBIGUOUS_COLON,
    UNIT,
    MATH_FUNCTION_NAME,
};

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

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

static inline bool is_ascii_letter(int32_t c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }

static inline bool is_hex_digit(int32_t c) {
    return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
}

// The unit right after a number, as the pattern `[a-zA-Z%]+|\\[^\r\n0-9a-fA-F][a-zA-Z0-9_]*`:
// letters or `%` (`12px`, `50%`), or an escape that is not a hex one (`1\/2`, but not the
// IE hack `120px\9`). The lookahead is a letter, `%` or a backslash.
static bool scan_unit(TSLexer *lexer) {
    if (lexer->lookahead == '\\') {
        advance(lexer);
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == '\r' || c == '\n' || is_hex_digit(c)) {
            return false;
        }
        advance(lexer);
        while (is_ascii_letter(lexer->lookahead) || (lexer->lookahead >= '0' && lexer->lookahead <= '9') ||
               lexer->lookahead == '_') {
            advance(lexer);
        }
    } else {
        while (is_ascii_letter(lexer->lookahead) || lexer->lookahead == '%') {
            advance(lexer);
        }
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = UNIT;
    return true;
}

// Fork addition (fork.23): the math functions of CSS Values 4 ("Mathematical
// Expressions"), and the prefixed `calc` of older engines.
static const char *const MATH_FUNCTIONS[] = {
    "calc", "min",  "max",  "clamp", "round", "mod",   "rem", "sin", "cos",  "tan", "asin",
    "acos", "atan", "atan2", "pow",  "sqrt",  "hypot", "log", "exp", "abs", "sign", NULL,
};

static bool is_math_function(const char *name) {
    if (strncmp(name, "-webkit-", 8) == 0) {
        return strcmp(name + 8, "calc") == 0;
    }
    if (strncmp(name, "-moz-", 5) == 0) {
        return strcmp(name + 5, "calc") == 0;
    }
    for (const char *const *f = MATH_FUNCTIONS; *f; f++) {
        if (strcmp(name, *f) == 0) {
            return true;
        }
    }
    return false;
}

// `url(` / `expression(` / `if(` / a math function: the function name, matched
// without case, when an opening parenthesis follows immediately.
static bool scan_raw_function_name(TSLexer *lexer, const bool *valid_symbols) {
    static const char URL[] = "url";
    static const char EXPRESSION[] = "expression";
    static const char IF[] = "if";
    char name[16];
    unsigned length = 0;
    while (length < sizeof(name) - 1 && lexer->lookahead < 128 &&
           (iswalnum(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == '_')) {
        name[length++] = (char)towlower(lexer->lookahead);
        advance(lexer);
    }
    name[length] = '\0';
    if (lexer->lookahead != '(') {
        return false;
    }
    lexer->mark_end(lexer);
    if (valid_symbols[URL_NAME] && length == sizeof(URL) - 1 && memcmp(name, URL, length) == 0) {
        lexer->result_symbol = URL_NAME;
        return true;
    }
    if (valid_symbols[EXPRESSION_NAME] && length == sizeof(EXPRESSION) - 1 && memcmp(name, EXPRESSION, length) == 0) {
        lexer->result_symbol = EXPRESSION_NAME;
        return true;
    }
    if (valid_symbols[IF_NAME] && length == sizeof(IF) - 1 && memcmp(name, IF, length) == 0) {
        lexer->result_symbol = IF_NAME;
        return true;
    }
    if (valid_symbols[MATH_FUNCTION_NAME] && is_math_function(name)) {
        lexer->result_symbol = MATH_FUNCTION_NAME;
        return true;
    }
    return false;
}

// `#name:` where no `{` follows before the next `;` or `}`: the legacy IE7
// property hack `#zoom: 1`, not an id selector such as `#main:hover { ... }`.
static bool scan_hash_hack_property_name(TSLexer *lexer) {
    advance(lexer);
    if (!(iswalpha(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '-')) {
        return false;
    }
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '-') {
        advance(lexer);
    }
    lexer->mark_end(lexer);
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != ':') {
        return false;
    }
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '{') {
            return false;
        }
        if (c == ';' || c == '}') {
            break;
        }
        if (c == '"' || c == '\'') {
            skip_string(lexer);
        } else {
            advance(lexer);
        }
    }
    lexer->result_symbol = HASH_HACK_PROPERTY_NAME;
    return true;
}

// The unquoted URL of `url(...)`: everything up to whitespace or `)`.
static bool scan_unquoted_url(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    if (lexer->lookahead == '"' || lexer->lookahead == '\'' || lexer->lookahead == ')' || lexer->eof(lexer)) {
        return false;
    }
    while (!lexer->eof(lexer) && !iswspace(lexer->lookahead) && lexer->lookahead != ')') {
        if (lexer->lookahead == '\\') {
            advance(lexer);
            if (lexer->eof(lexer)) {
                break;
            }
        }
        advance(lexer);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = UNQUOTED_URL;
    return true;
}

// The script of `expression(...)`: everything up to the matching `)`.
static bool scan_expression_body(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    unsigned depth = 0;
    bool has_content = false;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == ')' && depth == 0) {
            break;
        }
        if (c == '"' || c == '\'') {
            skip_string(lexer);
        } else {
            if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
            }
            advance(lexer);
        }
        has_content = true;
        lexer->mark_end(lexer);
    }
    if (!has_content || lexer->eof(lexer)) {
        return false;
    }
    lexer->result_symbol = EXPRESSION_BODY;
    return true;
}

void *tree_sitter_css_external_scanner_create() { return NULL; }

void tree_sitter_css_external_scanner_destroy(void *payload) {}

unsigned tree_sitter_css_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_css_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

bool tree_sitter_css_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[ERROR_RECOVERY]) {
        return false;
    }

    // Only directly after a number: no whitespace is skipped.
    if (valid_symbols[UNIT]) {
        int32_t c = lexer->lookahead;
        if (is_ascii_letter(c) || c == '%' || c == '\\') {
            return scan_unit(lexer);
        }
    }

    if (valid_symbols[UNQUOTED_URL]) {
        return scan_unquoted_url(lexer);
    }

    if (valid_symbols[EXPRESSION_BODY]) {
        return scan_expression_body(lexer);
    }

    if ((valid_symbols[URL_NAME] || valid_symbols[EXPRESSION_NAME] || valid_symbols[IF_NAME] ||
         valid_symbols[MATH_FUNCTION_NAME]) &&
        !valid_symbols[DESCENDANT_OP] && !valid_symbols[PSEUDO_CLASS_SELECTOR_COLON]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        int32_t c = towlower(lexer->lookahead);
        if (c == 'u' || c == 'e' || c == 'i' ||
            (valid_symbols[MATH_FUNCTION_NAME] && c > 0 && c < 128 && strchr("acehlmprst-", (int)c) != NULL)) {
            return scan_raw_function_name(lexer, valid_symbols);
        }
        return false;
    }

    if (iswspace(lexer->lookahead) && valid_symbols[DESCENDANT_OP]) {
        lexer->result_symbol = DESCENDANT_OP;

        skip(lexer);
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        lexer->mark_end(lexer);

        if (lexer->lookahead == '*') {
            // `[class *="x"]`: an attribute operator, not a universal selector.
            advance(lexer);
            return lexer->lookahead != '=';
        }

        if (lexer->lookahead == '#' || lexer->lookahead == '.' || lexer->lookahead == '[' || lexer->lookahead == '-' ||
            lexer->lookahead == '&' || lexer->lookahead == '_' || lexer->lookahead == '\\' ||
            lexer->lookahead >= 0x80 || iswalnum(lexer->lookahead)) {
            return true;
        }

        if (lexer->lookahead == ':') {
            advance(lexer);
            if (iswspace(lexer->lookahead)) {
                return false;
            }
            // Where no declaration can continue, `a :hover` is a descendant pseudo-class.
            if (!valid_symbols[AMBIGUOUS_COLON]) {
                return true;
            }
            for (;;) {
                if (lexer->lookahead == ';' || lexer->lookahead == '}' || lexer->eof(lexer)) {
                    return false;
                }
                if (lexer->lookahead == '{') {
                    return true;
                }
                if (lexer->lookahead == '"' || lexer->lookahead == '\'') {
                    skip_string(lexer);
                    continue;
                }
                advance(lexer);
            }
        }
    }

    if (valid_symbols[HASH_HACK_PROPERTY_NAME] && !valid_symbols[DESCENDANT_OP]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '#') {
            return scan_hash_hack_property_name(lexer);
        }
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
            lexer->result_symbol = PSEUDO_CLASS_SELECTOR_COLON;

            // Where no declaration can continue, the colon starts a pseudo-class: no look-ahead, so
            // that a selector with many colons is read once (not once per colon).
            if (!valid_symbols[AMBIGUOUS_COLON]) {
                return true;
            }

            // We need a `{` to be a pseudo class selector, a `;` indicates a property.
            // This does not apply if we're in a comment, however.
            bool in_comment = false;
            while (lexer->lookahead != ';' && lexer->lookahead != '}' && !lexer->eof(lexer)) {
                if (!in_comment && (lexer->lookahead == '"' || lexer->lookahead == '\'')) {
                    // A `{` inside a string (`content: "{x}"`) does not open a block.
                    skip_string(lexer);
                } else {
                    advance(lexer);
                }
                if (lexer->lookahead == '{' && !in_comment) {
                    return true;
                }
                if (lexer->lookahead == '/' && !in_comment) {
                    advance(lexer);
                    if (lexer->lookahead == '*') {
                        in_comment = true;
                    }
                } else if (lexer->lookahead == '*' && in_comment) {
                    advance(lexer);
                    if (lexer->lookahead == '/') {
                        in_comment = false;
                    }
                }
            }

            // If we're at eof, and we happened to *not* find an opening brace to indicate we have a pseudo class
            // selector, we should *still* return one at EOF. This will improve error recovery, and the malformed code
            // can be parsed as an erroneous pseudo-class selector, rather than an erroneous property.
            return lexer->eof(lexer);
        }
    }

    return false;
}
