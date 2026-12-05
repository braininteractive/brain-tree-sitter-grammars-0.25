#include "tree_sitter/parser.h"

#include <wctype.h>

enum TokenType {
    AUTOMATIC_SEMICOLON,
    TEMPLATE_CHARS,
    TERNARY_QMARK,
    HTML_COMMENT,
    LOGICAL_OR,
    ESCAPE_SEQUENCE,
    REGEX_PATTERN,
    JSX_TEXT,
    // Declared by the JavaScript grammar; never produced here: before a '(' or '[' that cannot
    // continue an expression, this scanner already inserts an AUTOMATIC_SEMICOLON.
    AUTOMATIC_SEMICOLON_BEFORE_BRACKET,
    FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON,
    ERROR_RECOVERY,
    LESS_THAN,
};

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static inline bool is_identifier_part(int32_t c) {
    return iswalnum(c) || c == '_' || c == '$' || c == '\\' || c >= 0x80;
}

static bool scan_template_chars(TSLexer *lexer) {
    lexer->result_symbol = TEMPLATE_CHARS;
    for (bool has_content = false;; has_content = true) {
        lexer->mark_end(lexer);
        switch (lexer->lookahead) {
            case '`':
                return has_content;
            case '\0':
                // A NUL character is valid template content; only the real end of input stops.
                if (lexer->eof(lexer)) {
                    return false;
                }
                advance(lexer);
                break;
            case '$':
                advance(lexer);
                if (lexer->lookahead == '{') {
                    return has_content;
                }
                break;
            case '\\':
                return has_content;
            default:
                advance(lexer);
        }
    }
}

static bool scan_whitespace_and_comments(TSLexer *lexer, bool *scanned_comment) {
    for (;;) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }

        if (lexer->lookahead == '/') {
            skip(lexer);

            if (lexer->lookahead == '/') {
                skip(lexer);
                while (lexer->lookahead != 0 && lexer->lookahead != '\n') {
                    skip(lexer);
                }
                *scanned_comment = true;
            } else if (lexer->lookahead == '*') {
                skip(lexer);
                while (lexer->lookahead != 0) {
                    if (lexer->lookahead == '*') {
                        skip(lexer);
                        if (lexer->lookahead == '/') {
                            skip(lexer);
                            break;
                        }
                    } else {
                        skip(lexer);
                    }
                }
            } else {
                return false;
            }
        } else {
            return true;
        }
    }
}

static bool scan_automatic_semicolon(TSLexer *lexer, const bool *valid_symbols, bool *scanned_comment) {
    lexer->result_symbol = AUTOMATIC_SEMICOLON;
    lexer->mark_end(lexer);

    for (;;) {
        if (lexer->lookahead == 0) {
            return true;
        }
        if (lexer->lookahead == '}') {
            // Automatic semicolon insertion breaks detection of object patterns
            // in a typed context:
            //   type F = ({a}: {a: number}) => number;
            // Therefore, disable automatic semicolons when followed by typing
            do {
                skip(lexer);
            } while (iswspace(lexer->lookahead));
            if (lexer->lookahead == ':') {
                return valid_symbols[LOGICAL_OR]; // Don't return false if we're in a ternary by checking if || is valid
            }
            return true;
        }
        if (!iswspace(lexer->lookahead)) {
            return false;
        }
        if (lexer->lookahead == '\n') {
            break;
        }
        skip(lexer);
    }

    skip(lexer);

    if (!scan_whitespace_and_comments(lexer, scanned_comment)) {
        return false;
    }

    switch (lexer->lookahead) {
        case '`':
        case ',':
        case '.':
        case ';':
        case '*':
        case '%':
        case '>':
        case '=':
        case '?':
        case '^':
        case '|':
        case '&':
        case '/':
        case ':':
            return false;

        case '{':
            if (valid_symbols[FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON]) {
                return false;
            }
            break;

            // Don't insert a semicolon before a '[' or '(', unless we're parsing
            // a type. Detect whether we're parsing a type or an expression using
            // the validity of a binary operator token.
        case '(':
        case '[':
            if (valid_symbols[LOGICAL_OR]) {
                return false;
            }
            break;

            // Likewise for '<': after an expression it is a comparison or type arguments, but
            // in a type, type arguments never start on a new line (as in tsc), so a line
            // starting with '<' begins the next member, e.g. a generic call signature:
            //   { (): State
            //     <U>(selector: (s: State) => U): U }
        case '<':
            if (valid_symbols[LOGICAL_OR]) {
                return false;
            }
            break;

            // Insert a semicolon before `--` and `++`, but not before binary `+` or `-`.
        case '+':
            skip(lexer);
            return lexer->lookahead == '+';
        case '-':
            skip(lexer);
            return lexer->lookahead == '-';

            // Don't insert a semicolon before `!=`, but do insert one before a unary `!`.
        case '!':
            skip(lexer);
            return lexer->lookahead != '=';

            // Don't insert a semicolon before `in` or `instanceof`, but do insert one
            // before an identifier (`index`, `in_len`, `$in`...).
        case 'i':
            skip(lexer);

            if (lexer->lookahead != 'n') {
                return true;
            }
            skip(lexer);

            // The `in` operator can only follow an expression; elsewhere `in` is a member name
            // (`in?: string` in an interface after a type).
            if (!is_identifier_part(lexer->lookahead)) {
                return !valid_symbols[LOGICAL_OR];
            }

            for (unsigned i = 0; i < 8; i++) {
                if (lexer->lookahead != "stanceof"[i]) {
                    return true;
                }
                skip(lexer);
            }

            if (!is_identifier_part(lexer->lookahead)) {
                return false;
            }
            break;

            // `export` + line break + `default`: after an expression (`export` is also a
            // reserved identifier), `default` followed by an expression or a declaration
            // continues the line; it starts a statement only as a switch label (`default:`) or a
            // member name (`default() {}`, `default = 1`, `default?: T`).
        case 'd':
            skip(lexer);
            if (!valid_symbols[LOGICAL_OR]) {
                return true;
            }
            for (unsigned i = 0; i < 6; i++) {
                if (lexer->lookahead != "efault"[i]) {
                    return true;
                }
                skip(lexer);
            }
            if (is_identifier_part(lexer->lookahead)) {
                return true;
            }
            bool skipped_comment = false;
            if (!scan_whitespace_and_comments(lexer, &skipped_comment)) {
                return true;
            }
            switch (lexer->lookahead) {
                case ':':
                case '?':
                case '(':
                case '<':
                case '=':
                case ';':
                case ',':
                case '}':
                case '!':
                    return true;
                default:
                    return false;
            }

            // `export { a }` + `from "./a"`: a module specifier continues the clause. An
            // identifier `from` followed by a string literal can never start a statement.
        case 'f':
            skip(lexer);
            for (unsigned i = 0; i < 3; i++) {
                if (lexer->lookahead != "rom"[i]) {
                    return true;
                }
                skip(lexer);
            }
            if (is_identifier_part(lexer->lookahead)) {
                return true;
            }
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                skip(lexer);
            }
            return lexer->lookahead != '"' && lexer->lookahead != '\'';
    }

    return true;
}

static bool scan_ternary_qmark(TSLexer *lexer) {
    for (;;) {
        if (!iswspace(lexer->lookahead)) {
            break;
        }
        skip(lexer);
    }

    if (lexer->lookahead == '?') {
        advance(lexer);

        /* Optional chaining. */
        if (lexer->lookahead == '?' || lexer->lookahead == '.') {
            return false;
        }

        lexer->mark_end(lexer);
        lexer->result_symbol = TERNARY_QMARK;

        /* TypeScript optional arguments contain the ?: sequence, possibly
           with whitespace. */
        for (;;) {
            if (!iswspace(lexer->lookahead)) {
                break;
            }
            advance(lexer);
        }

        // ... and so do optional tuple elements: `f<[string?]>()`.
        if (lexer->lookahead == ':' || lexer->lookahead == ')' || lexer->lookahead == ',' ||
            lexer->lookahead == ']') {
            return false;
        }

        if (lexer->lookahead == '.') {
            advance(lexer);
            if (iswdigit(lexer->lookahead)) {
                return true;
            }
            return false;
        }
        return true;
    }
    return false;
}

// `f<<T>(x: T) => T>()`: type arguments whose first type is a generic function type, which the
// lexer would read as a `<<` shift. Only the first `<` is taken, when a type parameter list, a
// parameter list and `=>` follow the second one.
static bool scan_less_than_before_generic_function(TSLexer *lexer) {
    advance(lexer);
    lexer->mark_end(lexer);
    if (lexer->lookahead != '<') {
        return false;
    }
    advance(lexer);
    unsigned depth = 0;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == ';') {
            return false;
        }
        if (c == '=') {
            advance(lexer);
            if (lexer->lookahead == '>') {
                advance(lexer);
            }
            continue;
        }
        if (c == '<' || c == '(' || c == '[' || c == '{') {
            depth++;
        } else if (c == '>' || c == ')' || c == ']' || c == '}') {
            if (depth == 0) {
                if (c != '>') {
                    return false;
                }
                advance(lexer);
                break;
            }
            depth--;
        }
        advance(lexer);
    }
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != '(') {
        return false;
    }
    advance(lexer);
    depth = 0;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer)) {
            return false;
        }
        if (c == '(') {
            depth++;
        } else if (c == ')') {
            if (depth == 0) {
                advance(lexer);
                break;
            }
            depth--;
        }
        advance(lexer);
    }
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != '=') {
        return false;
    }
    advance(lexer);
    if (lexer->lookahead != '>') {
        return false;
    }
    lexer->result_symbol = LESS_THAN;
    return true;
}

static bool scan_closing_comment(TSLexer *lexer) {
    while (iswspace(lexer->lookahead) || lexer->lookahead == 0x2028 || lexer->lookahead == 0x2029) {
        skip(lexer);
    }

    const char *comment_start = "<!--";
    const char *comment_end = "-->";

    if (lexer->lookahead == '<') {
        for (unsigned i = 0; i < 4; i++) {
            if (lexer->lookahead != comment_start[i]) {
                return false;
            }
            advance(lexer);
        }
    } else if (lexer->lookahead == '-') {
        for (unsigned i = 0; i < 3; i++) {
            if (lexer->lookahead != comment_end[i]) {
                return false;
            }
            advance(lexer);
        }
    } else {
        return false;
    }

    while (lexer->lookahead != 0 && lexer->lookahead != '\n' && lexer->lookahead != 0x2028 &&
           lexer->lookahead != 0x2029) {
        advance(lexer);
    }

    lexer->result_symbol = HTML_COMMENT;
    lexer->mark_end(lexer);

    return true;
}

static inline bool is_ascii_alpha(int32_t c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }

static inline bool is_ascii_digit(int32_t c) { return c >= '0' && c <= '9'; }

static inline bool is_ascii_hex_digit(int32_t c) {
    return is_ascii_digit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
}

// Consumes a candidate HTML character reference starting at `&` (mirrors the
// `html_character_reference` token: `&name;`, `&#123;` or `&#x1F600;`) and
// returns whether it is complete. The terminating `;` is not consumed.
static bool scan_jsx_character_reference(TSLexer *lexer) {
    advance(lexer);
    unsigned count = 0;
    if (lexer->lookahead == '#') {
        advance(lexer);
        if (lexer->lookahead == 'x' || lexer->lookahead == 'X') {
            advance(lexer);
            while (count < 6 && is_ascii_hex_digit(lexer->lookahead)) {
                advance(lexer);
                count++;
            }
        } else {
            while (count < 5 && is_ascii_digit(lexer->lookahead)) {
                advance(lexer);
                count++;
            }
        }
    } else {
        while (count < 30 && is_ascii_alpha(lexer->lookahead)) {
            advance(lexer);
            count++;
        }
    }
    return count > 0 && lexer->lookahead == ';';
}

static bool scan_jsx_text(TSLexer *lexer) {
    // saw_text will be true if we see any non-whitespace content, or any whitespace content that is not a newline and
    // does not immediately follow a newline.
    bool saw_text = false;
    // at_newline will be true if we are currently at a newline, or if we are at whitespace that is not a newline but
    // immediately follows a newline.
    bool at_newline = false;

    lexer->result_symbol = JSX_TEXT;

    // A bare `>` is text, as Babel 7 accepts it (`<p>a > b</p>`); JSX text never ends at it.
    while (lexer->lookahead != 0 && lexer->lookahead != '<' && lexer->lookahead != '{' && lexer->lookahead != '}') {
        if (lexer->lookahead == '&') {
            // A complete character reference is lexed as its own `html_character_reference` token, so the text ends
            // before it. Any other `&` (e.g. `Tom & Jerry`, `R&D`) is plain JSX text.
            lexer->mark_end(lexer);
            if (scan_jsx_character_reference(lexer)) {
                return saw_text;
            }
            at_newline = false;
            saw_text = true;
            continue;
        }

        bool is_wspace = iswspace(lexer->lookahead);
        if (lexer->lookahead == '\n') {
            at_newline = true;
        } else {
            // If at_newline is already true, and we see some whitespace, then it must stay true.
            // Otherwise, it should be false.
            //
            // See the table below to determine the logic for computing `saw_text`.
            //
            // |------------------------------------|
            // | at_newline | is_wspace | saw_text  |
            // |------------|-----------|-----------|
            // | false (0)  | false (0) | true  (1) |
            // | false (0)  | true  (1) | true  (1) |
            // | true  (1)  | false (0) | true  (1) |
            // | true  (1)  | true  (1) | false (0) |
            // |------------------------------------|

            at_newline &= is_wspace;
            if (!at_newline) {
                saw_text = true;
            }
        }

        advance(lexer);
    }

    lexer->mark_end(lexer);
    return saw_text;
}

static inline bool external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[TEMPLATE_CHARS]) {
        if (valid_symbols[AUTOMATIC_SEMICOLON]) {
            return false;
        }
        return scan_template_chars(lexer);
    }

    if (valid_symbols[JSX_TEXT] && scan_jsx_text(lexer)) {
        return true;
    }

    // Where `<<` may follow (a binary operator is valid), no other token here starts with `<`.
    if (valid_symbols[LESS_THAN] && valid_symbols[LOGICAL_OR] && !valid_symbols[ERROR_RECOVERY] &&
        lexer->lookahead == '<') {
        return scan_less_than_before_generic_function(lexer);
    }

    if (valid_symbols[AUTOMATIC_SEMICOLON] || valid_symbols[FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON]) {
        bool scanned_comment = false;
        bool ret = scan_automatic_semicolon(lexer, valid_symbols, &scanned_comment);
        if (!ret && !scanned_comment && valid_symbols[TERNARY_QMARK] && lexer->lookahead == '?') {
            return scan_ternary_qmark(lexer);
        }
        return ret;
    }
    if (valid_symbols[TERNARY_QMARK]) {
        return scan_ternary_qmark(lexer);
    }

    if (valid_symbols[HTML_COMMENT] && !valid_symbols[LOGICAL_OR] && !valid_symbols[ESCAPE_SEQUENCE] &&
        !valid_symbols[REGEX_PATTERN]) {
        return scan_closing_comment(lexer);
    }

    return false;
}
