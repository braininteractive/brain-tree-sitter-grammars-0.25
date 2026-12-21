#include "tree_sitter/parser.h"

#include <stdlib.h>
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
    // Declared by the JavaScript grammar. Produced where no expression ends (`return`, `var x`,
    // an import) before a line starting with a template, a regex or a sign; before a '(' or '['
    // there, this scanner inserts an AUTOMATIC_SEMICOLON instead (see scan_automatic_semicolon).
    AUTOMATIC_SEMICOLON_BEFORE_BRACKET,
    // Declared by the JavaScript grammar; produced (empty) only before `/=` (see `_await_operand`).
    AWAIT_OPERAND,
    // Declared by the JavaScript grammar (fork.21 there): string contents (see scan_string_fragment).
    DOUBLE_STRING_FRAGMENT,
    SINGLE_STRING_FRAGMENT,
    // Declared by the JavaScript grammar (fork.21 there); never produced: valid where import
    // attributes may follow a module specifier, and right after the `let` of a declaration.
    IMPORT_ATTRIBUTE_FOLLOWS,
    LET_BINDING,
    // Declared by the JavaScript grammar (fork.23 there); never produced: valid right after the
    // name (`?`, `!` or type) of a class field, and where a property name may start.
    FIELD_NAME_END,
    PROPERTY_NAME_FOLLOWS,
    // Declared by the JavaScript grammar (fork.26 there): produced (empty) right after the block
    // body of an arrow function, when a line break and a token that cannot continue it follow.
    ARROW_BODY_END,
    // Declared by the JavaScript grammar (fork.29 there): the `&` fragments of JSX strings (see
    // scan_jsx_ampersand_fragment).
    DOUBLE_JSX_AMPERSAND_FRAGMENT,
    SINGLE_JSX_AMPERSAND_FRAGMENT,
    FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON,
    ERROR_RECOVERY,
    LESS_THAN,
    TYPE_MEMBER_AUTOMATIC_SEMICOLON,
    // Zero-width, after a `>` comparison operator (see scan_comparison_line_break).
    COMPARISON_LINE_BREAK,
};

// Fork addition (fork.26, from the JavaScript fork): set when `ARROW_BODY_END` is produced; the next
// call then inserts the semicolon that ends the statement. It is part of the serialized state, so
// after an arrow function reused by an incremental parse the decision taken at its end still applies.
typedef struct {
    bool semicolon_pending;
} Scanner;

static inline void *scanner_create(void) { return calloc(1, sizeof(Scanner)); }

static inline void scanner_destroy(void *payload) { free(payload); }

static inline unsigned scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    if (!scanner->semicolon_pending) {
        return 0;
    }
    buffer[0] = 1;
    return 1;
}

static inline void scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    scanner->semicolon_pending = length > 0 && buffer[0] == 1;
}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static inline bool is_identifier_part(int32_t c) {
    return iswalnum(c) || c == '_' || c == '$' || c == '\\' || c >= 0x80;
}

static inline bool is_line_terminator(int32_t c) { return c == '\n' || c == '\r' || c == 0x2028 || c == 0x2029; }

// Fork addition (fork.22, from the JavaScript fork): the contents of a string literal up to its
// quote, a backslash or a line break. The generated lexer never matches a NUL character in a negated
// set, so `[^"\\\r\n]+` stopped at a NUL byte inside a string, which tsc allows; only the real end
// of input stops here.
static bool scan_string_fragment(TSLexer *lexer, int32_t quote, enum TokenType symbol) {
    bool has_content = false;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == quote || c == '\\' || c == '\n' || c == '\r' || (c == 0 && lexer->eof(lexer))) {
            break;
        }
        advance(lexer);
        has_content = true;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = symbol;
    return has_content;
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

// The decision after a `/` that opens no comment, at the start of the next line.
static bool regex_or_division_on_next_line(TSLexer *lexer, const bool *valid_symbols, bool statement_ends) {
    // Fork addition (fork.22, from the JavaScript fork): `await /=/g`, the operand of `await` is a
    // regex (`/=` would make `await` a name).
    if (valid_symbols[AWAIT_OPERAND] && lexer->lookahead == '=') {
        lexer->result_symbol = AWAIT_OPERAND;
        return true;
    }
    // After the block body of an arrow function, a regex at the start of the next statement.
    if (valid_symbols[ARROW_BODY_END] && valid_symbols[AUTOMATIC_SEMICOLON]) {
        lexer->result_symbol = ARROW_BODY_END;
        return true;
    }
    // A division, or a regex at the start of the next statement.
    if (statement_ends) {
        lexer->result_symbol = AUTOMATIC_SEMICOLON_BEFORE_BRACKET;
        return true;
    }
    return false;
}

static bool scan_automatic_semicolon(TSLexer *lexer, const bool *valid_symbols, bool *scanned_comment) {
    // Where only a member of an object type or an interface can end, the separator is optional
    // before the closing brace and nothing is inserted there: `{ a }` in `({ a }) => T` must stay
    // open to the object pattern reading.
    const bool type_member_only =
        !valid_symbols[AUTOMATIC_SEMICOLON] && !valid_symbols[FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON];
    lexer->result_symbol = type_member_only ? TYPE_MEMBER_AUTOMATIC_SEMICOLON : AUTOMATIC_SEMICOLON;
    lexer->mark_end(lexer);

    // At the end of an import, an export clause, a declaration whose last declarator has no
    // initializer, or a bare `return` / `break` / `continue` (no line break is allowed before their
    // operand), nothing can continue: a line starting with a template, a regex or a sign starts the
    // next statement. That position is told by the validity of the dedicated token and the
    // invalidity of `||` (no expression ends here).
    bool statement_ends = valid_symbols[AUTOMATIC_SEMICOLON_BEFORE_BRACKET] && !valid_symbols[LOGICAL_OR];

    // Fork addition (fork.22, from the JavaScript fork): a block comment that holds a line
    // terminator is a line terminator for semicolon insertion (ECMAScript 12.3; tsc's
    // hasPrecedingLineBreak), as in `a /*` + line break + `*/ b`.
    bool comment_line_break = false;

    for (;;) {
        if (lexer->lookahead == 0) {
            return !type_member_only;
        }
        if (lexer->lookahead == '}') {
            return !type_member_only;
        }
        if (lexer->lookahead == '\n') {
            skip(lexer);
            break;
        }
        if (lexer->lookahead == '/') {
            // Text is skipped from here on: the caller must not scan a `?` after it.
            *scanned_comment = true;
            skip(lexer);
            if (lexer->lookahead == '/') {
                // A line comment: the lexer reads it, the next call (at its line break) decides.
                return false;
            }
            if (lexer->lookahead != '*') {
                if (comment_line_break) {
                    return regex_or_division_on_next_line(lexer, valid_symbols, statement_ends);
                }
                // `await /=/g` on one line.
                if (valid_symbols[AWAIT_OPERAND] && lexer->lookahead == '=') {
                    lexer->result_symbol = AWAIT_OPERAND;
                    return true;
                }
                return false;
            }
            skip(lexer);
            for (;;) {
                if (lexer->eof(lexer)) {
                    return false;
                }
                if (lexer->lookahead == '*') {
                    skip(lexer);
                    if (lexer->lookahead == '/') {
                        skip(lexer);
                        break;
                    }
                    continue;
                }
                if (is_line_terminator(lexer->lookahead)) {
                    comment_line_break = true;
                }
                skip(lexer);
            }
            if (!comment_line_break) {
                // The lexer reads this comment; the next call, after it, decides.
                return false;
            }
            continue;
        }
        if (!iswspace(lexer->lookahead)) {
            // The next token follows a block comment holding a line break: the rules below apply.
            if (comment_line_break) {
                break;
            }
            return false;
        }
        skip(lexer);
    }

    if (!scan_whitespace_and_comments(lexer, scanned_comment)) {
        // A `/` that opens no comment: a division, or a regex at the start of the next statement.
        return regex_or_division_on_next_line(lexer, valid_symbols, statement_ends);
    }

    // Fork addition (fork.26, from the JavaScript fork): an arrow function is an
    // AssignmentExpression, which no operator, call, member access or template can continue; after
    // its block body only `,` `)` `]` `:` `;` `}` can follow. A line break then anything else ends
    // the statement, so the next line starts a statement (`() => {}` + line break + `/=+/.test(s)`).
    // The empty `ARROW_BODY_END` closes the arrow function, and the next call inserts the semicolon.
    if (valid_symbols[ARROW_BODY_END] && valid_symbols[AUTOMATIC_SEMICOLON]) {
        switch (lexer->lookahead) {
            case ',':
            case ')':
            case ']':
            case ':':
            case ';':
            case '}':
            case 0:
                break;
            default:
                lexer->result_symbol = ARROW_BODY_END;
                return true;
        }
    }

    if (statement_ends) {
        switch (lexer->lookahead) {
            case '`':
            case '+':
            case '-':
                lexer->result_symbol = AUTOMATIC_SEMICOLON_BEFORE_BRACKET;
                return true;
            default:
                break;
        }
    }

    // After `await` (an operator in modules and async functions), its operand may start on the
    // next line; only a line that cannot start an expression ends a statement there.
    if (valid_symbols[AWAIT_OPERAND]) {
        switch (lexer->lookahead) {
            case '}':
            case ')':
            case ']':
            case ';':
            case ',':
            case ':':
            case 0:
                break;
            default:
                return false;
        }
    }

    // Fork addition (fork.22, from the JavaScript fork): `let` + line break + a name or a pattern
    // is a declaration (`let` + line break + `{ a } = o`; tsc's isLetDeclaration): that token can
    // follow `let`, so no semicolon is inserted.
    if (valid_symbols[LET_BINDING]) {
        int32_t c = lexer->lookahead;
        if (c == '{' || c == '[' || (is_identifier_part(c) && !iswdigit(c))) {
            return false;
        }
    }

    // Fork addition (fork.22, from the JavaScript fork): `with` import attributes may start on the
    // next line (tsc parseImportDeclaration; `assert` may not).
    if (valid_symbols[IMPORT_ATTRIBUTE_FOLLOWS] && lexer->lookahead == 'w') {
        for (unsigned i = 0; i < 4; i++) {
            if (lexer->lookahead != "with"[i]) {
                return true;
            }
            skip(lexer);
        }
        return is_identifier_part(lexer->lookahead);
    }

    // Fork addition (fork.23, after the JavaScript fork): where no expression ends (as after the
    // name, `?`, `!` or type of a class field), `*` cannot continue: a generator method starts there
    // (`p: T` + line break + `*a() {}`; tsc parsePropertyDeclaration). Where a property name may
    // start, as after `static`, the member goes on (`static` + line break + `*a() {}`). The
    // JavaScript fork also tells a field's name by `_field_name_end`; here the end of its type
    // could not be told without splitting every state of a type, so `!valid_symbols[LOGICAL_OR]`
    // stands for it.
    if (valid_symbols[AUTOMATIC_SEMICOLON] && !valid_symbols[LOGICAL_OR] && !valid_symbols[PROPERTY_NAME_FOLLOWS] &&
        lexer->lookahead == '*') {
        return true;
    }

    switch (lexer->lookahead) {
        case '}':
            return !type_member_only;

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

// Consumes a candidate HTML character reference after its `&` (mirrors the
// `html_character_reference` token: `&name;`, `&#123;` or `&#x1F600;`) and
// returns whether it is complete. The terminating `;` is not consumed.
static bool scan_jsx_character_reference(TSLexer *lexer) {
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

// Fork change (fork.29): at an `&` in a JSX string, the `&` that starts no complete character
// reference (`title="R&D"`), with the letters, digits and `#` after it (`&[#A-Za-z0-9]*`), or alone
// before the closing quote (`"ends with &"`): the cases where the string fragment, which takes an
// `&` followed by any other character (`a & b`, `&1`), cannot start. A complete reference is the
// longer `html_character_reference`, left to the lexer. Up to fork.28 this was a lexer token,
// whose overlap with `html_character_reference` took 44 lexer states.
static bool scan_jsx_ampersand_fragment(TSLexer *lexer, int32_t quote, enum TokenType symbol) {
    advance(lexer);
    if (lexer->lookahead == '#' || is_ascii_alpha(lexer->lookahead)) {
        if (scan_jsx_character_reference(lexer)) {
            return false;
        }
        while (lexer->lookahead == '#' || is_ascii_alpha(lexer->lookahead) || is_ascii_digit(lexer->lookahead)) {
            advance(lexer);
        }
    } else if (lexer->lookahead != quote && lexer->lookahead != 0) {
        return false;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = symbol;
    return true;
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
            advance(lexer);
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

// Right after a `>` comparison operator: a line break before the right operand. tsc reads
// `a < b >` + line break as type arguments (`f<T>`, then the next statement) unless the next line
// continues a call (`(`, a template) or a comparison (`<`, `>`, a binary `+` or `-`)
// (canFollowTypeArgumentsInExpression). The token is zero-width, before any comment.
static bool scan_comparison_line_break(TSLexer *lexer) {
    lexer->result_symbol = COMPARISON_LINE_BREAK;
    lexer->mark_end(lexer);
    bool line_break = false;
    for (;;) {
        if (lexer->lookahead == '\n') {
            line_break = true;
            skip(lexer);
        } else if (iswspace(lexer->lookahead)) {
            skip(lexer);
        } else if (lexer->lookahead == '/') {
            skip(lexer);
            if (lexer->lookahead == '/') {
                while (lexer->lookahead != 0 && lexer->lookahead != '\n') {
                    skip(lexer);
                }
            } else if (lexer->lookahead == '*') {
                skip(lexer);
                for (;;) {
                    if (lexer->lookahead == 0) {
                        return false;
                    }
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
                return line_break; // a regex operand
            }
        } else {
            break;
        }
    }
    if (!line_break) {
        return false;
    }
    switch (lexer->lookahead) {
        case '(':
        case '`':
        case '<':
        case '>':
        case 0:
            return false;
        case '+':
        case '-': {
            int32_t sign = lexer->lookahead;
            skip(lexer);
            return lexer->lookahead == sign;
        }
        default:
            return true;
    }
}

static inline bool external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    bool semicolon_pending = scanner->semicolon_pending;
    scanner->semicolon_pending = false;
    if (semicolon_pending && valid_symbols[AUTOMATIC_SEMICOLON]) {
        lexer->mark_end(lexer);
        lexer->result_symbol = AUTOMATIC_SEMICOLON;
        return true;
    }

    // Inside a string literal (only one of the two is valid; both are during error recovery).
    if (valid_symbols[DOUBLE_STRING_FRAGMENT] != valid_symbols[SINGLE_STRING_FRAGMENT]) {
        return valid_symbols[DOUBLE_STRING_FRAGMENT] ? scan_string_fragment(lexer, '"', DOUBLE_STRING_FRAGMENT)
                                                     : scan_string_fragment(lexer, '\'', SINGLE_STRING_FRAGMENT);
    }

    // Inside a JSX string, at an `&` (only one of the two is valid; both are during error recovery).
    if (lexer->lookahead == '&' &&
        valid_symbols[DOUBLE_JSX_AMPERSAND_FRAGMENT] != valid_symbols[SINGLE_JSX_AMPERSAND_FRAGMENT]) {
        return valid_symbols[DOUBLE_JSX_AMPERSAND_FRAGMENT]
                   ? scan_jsx_ampersand_fragment(lexer, '"', DOUBLE_JSX_AMPERSAND_FRAGMENT)
                   : scan_jsx_ampersand_fragment(lexer, '\'', SINGLE_JSX_AMPERSAND_FRAGMENT);
    }

    if (valid_symbols[TEMPLATE_CHARS]) {
        if (valid_symbols[AUTOMATIC_SEMICOLON]) {
            return false;
        }
        return scan_template_chars(lexer);
    }

    if (valid_symbols[JSX_TEXT] && scan_jsx_text(lexer)) {
        return true;
    }

    if (valid_symbols[COMPARISON_LINE_BREAK] && !valid_symbols[ERROR_RECOVERY]) {
        return scan_comparison_line_break(lexer);
    }

    // Where `<<` may follow (a binary operator is valid), no other token here starts with `<`.
    if (valid_symbols[LESS_THAN] && valid_symbols[LOGICAL_OR] && !valid_symbols[ERROR_RECOVERY] &&
        lexer->lookahead == '<') {
        return scan_less_than_before_generic_function(lexer);
    }

    if (valid_symbols[AUTOMATIC_SEMICOLON] || valid_symbols[FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON] ||
        valid_symbols[TYPE_MEMBER_AUTOMATIC_SEMICOLON]) {
        bool scanned_comment = false;
        bool ret = scan_automatic_semicolon(lexer, valid_symbols, &scanned_comment);
        if (ret && lexer->result_symbol == ARROW_BODY_END) {
            scanner->semicolon_pending = true;
        }
        if (!ret && !scanned_comment && valid_symbols[TERNARY_QMARK] && lexer->lookahead == '?') {
            return scan_ternary_qmark(lexer);
        }
        return ret;
    }

    // Fork addition (fork.22, from the JavaScript fork): `await /=/g` where no statement can end
    // (`f(await /=/g)`): `/=` starts a regex operand, not an assignment to a name `await`.
    if (valid_symbols[AWAIT_OPERAND]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '/') {
            lexer->mark_end(lexer);
            advance(lexer);
            if (lexer->lookahead == '=') {
                lexer->result_symbol = AWAIT_OPERAND;
                return true;
            }
            return false;
        }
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
