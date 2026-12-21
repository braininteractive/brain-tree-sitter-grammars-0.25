#include "tree_sitter/parser.h"

#include <stdio.h>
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
    AUTOMATIC_SEMICOLON_BEFORE_BRACKET,
    AWAIT_OPERAND,
    DOUBLE_STRING_FRAGMENT,
    SINGLE_STRING_FRAGMENT,
    IMPORT_ATTRIBUTE_FOLLOWS,
    LET_BINDING,
    FIELD_NAME_END,
    PROPERTY_NAME_FOLLOWS,
    ARROW_BODY_END,
    // Fork change (fork.29): the `&` fragments of JSX strings (see scan_jsx_ampersand_fragment).
    DOUBLE_JSX_AMPERSAND_FRAGMENT,
    SINGLE_JSX_AMPERSAND_FRAGMENT,
};

// Fork addition (fork.26): set when `ARROW_BODY_END` is produced; the next call then inserts the
// semicolon that ends the statement. It is part of the serialized state, so after an arrow
// function reused by an incremental parse the decision taken at its end still applies.
typedef struct {
    bool semicolon_pending;
} Scanner;

void *tree_sitter_javascript_external_scanner_create() { return calloc(1, sizeof(Scanner)); }

void tree_sitter_javascript_external_scanner_destroy(void *p) { free(p); }

unsigned tree_sitter_javascript_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    if (!scanner->semicolon_pending) {
        return 0;
    }
    buffer[0] = 1;
    return 1;
}

void tree_sitter_javascript_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    scanner->semicolon_pending = length > 0 && buffer[0] == 1;
}

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static inline bool is_identifier_part(int32_t c) {
    return iswalnum(c) || c == '_' || c == '$' || c == '\\' || c >= 0x80;
}

static inline bool is_line_terminator(int32_t c) { return c == '\n' || c == '\r' || c == 0x2028 || c == 0x2029; }

// Fork addition (fork.21): the contents of a string literal up to its quote, a backslash or a line
// break. The generated lexer never matches a NUL character in a negated set (`lookahead != 0`), so
// `[^"\\\r\n]+` stopped at a NUL byte inside a string, which ECMAScript allows; only the real end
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

// Where the text skipped by `scan_whitespace_and_comments` holds a line terminator.
typedef enum {
    LINE_BREAK_NONE,
    LINE_BREAK_IN_COMMENT, // only inside a block comment
    LINE_BREAK_OUTSIDE,    // outside comments, or a line comment (which runs to one)
} LineBreak;

typedef enum {
    REJECT,     // Semicolon is illegal, ie a syntax error occurred
    NO_NEWLINE, // Unclear if semicolon will be legal, continue
    ACCEPT,     // Semicolon is legal, assuming a comment was encountered
} WhitespaceResult;

/**
 * @param consume If false, only consume enough to check if comment indicates semicolon-legality
 * @param line_break If not NULL, set to where the text skipped holds a line terminator
 */
static WhitespaceResult scan_whitespace_and_comments(TSLexer *lexer, bool *scanned_comment, bool consume,
                                                     LineBreak *line_break) {
    bool saw_block_newline = false;
    bool saw_line_break = false;

    for (;;) {
        while (iswspace(lexer->lookahead)) {
            if (is_line_terminator(lexer->lookahead)) {
                saw_line_break = true;
            }
            skip(lexer);
        }

        if (line_break) {
            *line_break = saw_line_break      ? LINE_BREAK_OUTSIDE
                          : saw_block_newline ? LINE_BREAK_IN_COMMENT
                                              : LINE_BREAK_NONE;
        }

        if (lexer->lookahead == '/') {
            skip(lexer);

            if (lexer->lookahead == '/') {
                skip(lexer);
                while (lexer->lookahead != 0 && lexer->lookahead != '\n' && lexer->lookahead != 0x2028 &&
                       lexer->lookahead != 0x2029) {
                    skip(lexer);
                }
                *scanned_comment = true;
                saw_line_break = true;
            } else if (lexer->lookahead == '*') {
                skip(lexer);
                while (lexer->lookahead != 0) {
                    if (lexer->lookahead == '*') {
                        skip(lexer);
                        if (lexer->lookahead == '/') {
                            skip(lexer);
                            *scanned_comment = true;

                            if (lexer->lookahead != '/' && !consume) {
                                if (line_break) {
                                    *line_break = saw_line_break      ? LINE_BREAK_OUTSIDE
                                                  : saw_block_newline ? LINE_BREAK_IN_COMMENT
                                                                      : LINE_BREAK_NONE;
                                }
                                return saw_block_newline ? ACCEPT : NO_NEWLINE;
                            }

                            break;
                        }
                    } else if (lexer->lookahead == '\n' || lexer->lookahead == 0x2028 || lexer->lookahead == 0x2029) {
                        saw_block_newline = true;
                        skip(lexer);
                    } else {
                        skip(lexer);
                    }
                }
            } else {
                return REJECT;
            }
        } else {
            return ACCEPT;
        }
    }
}

// Fork addition (fork.20): ECMAScript Annex B (B.1.1, HTML-like comments) makes `<!--` start a
// single-line comment anywhere in a script, after an expression too (`var v = 1 <!-- note`). In a
// module it is `<`, `!` and `--`; the grammar cannot tell the two goals apart and reads scripts.
// Called with the lexer on the `<`; the comment runs to the end of the line.
static bool scan_html_open_comment(TSLexer *lexer) {
    for (unsigned i = 0; i < 4; i++) {
        if (lexer->lookahead != "<!--"[i]) {
            return false;
        }
        advance(lexer);
    }
    while (lexer->lookahead != 0 && lexer->lookahead != '\n' && lexer->lookahead != 0x2028 &&
           lexer->lookahead != 0x2029) {
        advance(lexer);
    }
    lexer->result_symbol = HTML_COMMENT;
    lexer->mark_end(lexer);
    return true;
}

// Fork addition (fork.21): never-produced tokens whose validity tells where the scanner is.
typedef struct {
    bool await_operand;    // right after `await`
    bool attribute_follows; // after a module specifier, where import attributes may follow
    bool let_binding;      // right after the `let` of a declaration
    bool field_name_end;   // right after the name of a class field (fork.23)
    bool property_name_follows; // where a property name may start (fork.23)
    bool arrow_body_end;   // right after the block body of an arrow function (fork.26)
} AsiContext;

// Fork addition (fork.21): the decision after a `/` that opens no comment, at the start of the
// next line.
static bool regex_or_division_on_next_line(TSLexer *lexer, bool bracket_ends_statement, const AsiContext *context) {
    // `await /=/g`: the operand of `await`, a regex (`/=` would make `await` a name).
    if (context->await_operand && lexer->lookahead == '=') {
        lexer->result_symbol = AWAIT_OPERAND;
        return true;
    }
    // After the block body of an arrow function, a regex at the start of the next statement.
    if (context->arrow_body_end) {
        lexer->result_symbol = ARROW_BODY_END;
        return true;
    }
    // A division, or a regex at the start of the next statement.
    if (bracket_ends_statement) {
        lexer->result_symbol = AUTOMATIC_SEMICOLON_BEFORE_BRACKET;
        return true;
    }
    return false;
}

static bool scan_automatic_semicolon(TSLexer *lexer, bool comment_condition, bool bracket_ends_statement,
                                     const AsiContext *context, bool *scanned_comment) {
    lexer->result_symbol = AUTOMATIC_SEMICOLON;
    lexer->mark_end(lexer);

    // Fork addition (fork.21): a block comment that holds a line terminator is a line terminator
    // for semicolon insertion (ECMAScript 12.3), as in `a /*` + line break + `*/ b`.
    bool comment_line_break = false;

    for (;;) {
        if (lexer->lookahead == 0) {
            return true;
        }

        if (lexer->lookahead == '/') {
            LineBreak line_break = LINE_BREAK_NONE;
            WhitespaceResult result = scan_whitespace_and_comments(lexer, scanned_comment, false, &line_break);
            if (line_break == LINE_BREAK_OUTSIDE) {
                // A line comment or a line break: the next call, at that line break, decides.
                comment_line_break = false;
            } else if (line_break == LINE_BREAK_IN_COMMENT) {
                comment_line_break = true;
            }

            if (result == REJECT) {
                if (comment_line_break) {
                    return regex_or_division_on_next_line(lexer, bracket_ends_statement, context);
                }
                // `await /=/g` on one line.
                if (context->await_operand && lexer->lookahead == '=') {
                    lexer->result_symbol = AWAIT_OPERAND;
                    return true;
                }
                return false;
            }

            if (result == ACCEPT && comment_condition && lexer->lookahead != ',' && lexer->lookahead != '=' &&
                lexer->lookahead != ';') {
                return true;
            }
        }

        if (lexer->lookahead == '}') {
            return true;
        }

        if (lexer->is_at_included_range_start(lexer)) {
            return true;
        }

        if (lexer->lookahead == '\n' || lexer->lookahead == 0x2028 || lexer->lookahead == 0x2029) {
            skip(lexer);
            break;
        }

        // Fork addition (fork.20): `<!--` on the same line is a comment (see
        // `scan_html_open_comment`). After a block comment skipped here, the internal lexer
        // reads that comment first, and `<!--` is scanned on the next call. Any other `<` has
        // been read when this returns false, so the caller must not scan a `?` after it: the
        // flag says that text was skipped.
        if (lexer->lookahead == '<' && !*scanned_comment) {
            *scanned_comment = true;
            return scan_html_open_comment(lexer);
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

    if (scan_whitespace_and_comments(lexer, scanned_comment, true, NULL) == REJECT) {
        // A `/` that opens no comment: a division, or a regex at the start of the next statement.
        return regex_or_division_on_next_line(lexer, bracket_ends_statement, context);
    }

    // Fork addition (fork.26): an arrow function is an AssignmentExpression, which no operator, call,
    // member access or template can continue; after its block body only `,` `)` `]` `:` `;` `}` can
    // follow. A line break then anything else ends the statement (ECMAScript 12.10.1), so the next
    // line starts a statement (`() => {}` + line break + `/=+/.test(s)`, `(a)`, `[1].map(f)`).
    // The empty `ARROW_BODY_END` closes the arrow function, and the next call inserts the semicolon.
    if (context->arrow_body_end) {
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

    // After `await` (an operator in modules and async functions), its operand may start on the
    // next line; only a line that cannot start an expression ends a statement there.
    if (context->await_operand) {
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

    // Fork addition (fork.21): `let` + line break + a name or a pattern is a declaration
    // (`let` + line break + `{ a } = o`): that token can follow `let`, so no semicolon is inserted.
    if (context->let_binding) {
        int32_t c = lexer->lookahead;
        if (c == '{' || c == '[' || (is_identifier_part(c) && !iswdigit(c))) {
            return false;
        }
        // An HTML-like comment line between them (Annex B): read it, the next call decides.
        if (c == '<') {
            *scanned_comment = true;
            return scan_html_open_comment(lexer);
        }
    }

    // Fork addition (fork.21): import attributes may start on the next line (`with` has no
    // line-break restriction, and is no statement in a module).
    if (context->attribute_follows && lexer->lookahead == 'w') {
        for (unsigned i = 0; i < 4; i++) {
            if (lexer->lookahead != "with"[i]) {
                return true;
            }
            skip(lexer);
        }
        return is_identifier_part(lexer->lookahead);
    }

    // At the end of an import, an export clause, a declaration whose last declarator has no
    // initializer (`var x`), or a bare `return` / `break` / `continue` (no line break is allowed
    // before their operand), nothing can continue: a line starting with a bracket, a template, a
    // regex, `<` or a sign starts the next statement. That position is told by the validity of
    // the dedicated token and the invalidity of `||` (no expression ends here).
    if (bracket_ends_statement) {
        switch (lexer->lookahead) {
            case '(':
            case '[':
            case '`':
            case '/':
            case '<':
            case '+':
            case '-':
                lexer->result_symbol = AUTOMATIC_SEMICOLON_BEFORE_BRACKET;
                return true;
            default:
                break;
        }
    }

    // Fork addition (fork.23): after the name of a class field, `*` (a generator method) and `[` (a
    // computed name) cannot continue the field: they start the next member (`p` + line break +
    // `*a() {}` or `[k] = 1`). After `static`, `get` or `set`, which may also be a field's name, a
    // name may follow on the next line, so the member goes on (`static` + line break + `*a() {}`).
    // Both are known only right after the name token: after a reused field, no semicolon is
    // inserted here, so the parser breaks the field down and asks again after its name.
    if (context->field_name_end && !context->property_name_follows &&
        (lexer->lookahead == '*' || lexer->lookahead == '[')) {
        return true;
    }

    switch (lexer->lookahead) {
        case '`':
        case ',':
        case ':':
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
            return false;

        // Fork change (fork.20): a line that starts with `<!--` is a comment (Annex B, see
        // `scan_html_open_comment`) and ends the statement, as a line that starts with `-->` does;
        // any other `<` continues the expression (and, read here, is skipped text for the caller).
        case '<':
            *scanned_comment = true;
            for (unsigned i = 0; i < 4; i++) {
                if (lexer->lookahead != "<!--"[i]) {
                    return false;
                }
                skip(lexer);
            }
            return true;

        // Don't insert a semicolon before a '[' or '(' that can continue an expression (a call or
        // a subscript).
        case '[':
        case '(':
            return false;

        // Insert a semicolon before decimals literals but not otherwise.
        case '.':
            skip(lexer);
            return iswdigit(lexer->lookahead);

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
                return comment_condition;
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

        // `export` + line break + `default`: after an expression (`export` is also a reserved
        // identifier), `default` followed by an expression or a declaration continues the line;
        // it starts a statement only as a switch label (`default:`) or a member name
        // (`default() {}`, `default = 1`, `default?: T`).
        case 'd':
            skip(lexer);
            if (comment_condition) {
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
            if (scan_whitespace_and_comments(lexer, &skipped_comment, true, NULL) == REJECT) {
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

        // `export { a }` + `from "./a"`: a module specifier continues the clause. An identifier
        // `from` followed by a string literal can never start a statement.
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

        default:
            break;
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

    // Fork addition (fork.20): `<!--` after an expression is a comment (see `scan_html_open_comment`).
    if (lexer->lookahead == '<') {
        return scan_html_open_comment(lexer);
    }

    if (lexer->lookahead == '?') {
        advance(lexer);

        if (lexer->lookahead == '?') {
            return false;
        }

        lexer->mark_end(lexer);
        lexer->result_symbol = TERNARY_QMARK;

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

static bool scan_html_comment(TSLexer *lexer) {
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

bool tree_sitter_javascript_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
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

    if (valid_symbols[AUTOMATIC_SEMICOLON]) {
        bool scanned_comment = false;
        AsiContext context = {
            .await_operand = valid_symbols[AWAIT_OPERAND],
            .attribute_follows = valid_symbols[IMPORT_ATTRIBUTE_FOLLOWS],
            .let_binding = valid_symbols[LET_BINDING],
            .field_name_end = valid_symbols[FIELD_NAME_END],
            .property_name_follows = valid_symbols[PROPERTY_NAME_FOLLOWS],
            .arrow_body_end = valid_symbols[ARROW_BODY_END],
        };
        bool ret = scan_automatic_semicolon(
            lexer, !valid_symbols[LOGICAL_OR],
            valid_symbols[AUTOMATIC_SEMICOLON_BEFORE_BRACKET] && !valid_symbols[LOGICAL_OR], &context,
            &scanned_comment);
        if (ret && lexer->result_symbol == ARROW_BODY_END) {
            scanner->semicolon_pending = true;
        }
        if (!ret && !scanned_comment && valid_symbols[TERNARY_QMARK] && lexer->lookahead == '?') {
            return scan_ternary_qmark(lexer);
        }
        return ret;
    }

    // Fork addition (fork.21): `await /=/g` where no statement can end (`f(await /=/g)`): `/=` starts
    // a regex operand, not an assignment to a name `await` (see `scan_automatic_semicolon`).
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
        return scan_html_comment(lexer);
    }

    // Fork addition (fork.20): after an expression, `<!--` is a comment; `-->` is one only at the
    // start of a line (`a --> b` is `a-- > b`), which the cases above handle.
    if (valid_symbols[HTML_COMMENT] && valid_symbols[LOGICAL_OR] && !valid_symbols[ESCAPE_SEQUENCE] &&
        !valid_symbols[REGEX_PATTERN]) {
        while (iswspace(lexer->lookahead) || lexer->lookahead == 0x2028 || lexer->lookahead == 0x2029) {
            skip(lexer);
        }
        return lexer->lookahead == '<' && scan_html_open_comment(lexer);
    }

    return false;
}
