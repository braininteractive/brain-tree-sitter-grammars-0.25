#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <string.h>
#include <wctype.h>

enum TokenType {
    SEMI,
    CLASS_MEMBER_SEMI,
    BLOCK_COMMENT,
    NOT_IS,
    IN,
    Q_DOT,
    MULTILINE_STRING_CONTENT,
    CONSTRUCTOR,
    GET,
    SET,
    FIELD,
    DOLLAR,
    ACCESSOR_SEMI,
    MULTILINE_DOLLAR_STRING_CONTENT,
    Q_BEFORE_COLONS,
    STRING_DOLLARS,
    NOT_IN,
    MODIFIER_LINE_BREAK,
    CATCH,
    FINALLY,
    LAMBDA_AFTER_CALLEE,
    BRACE_CONTINUES,
};

#define MAX_WORD_SIZE 16

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static bool scan_word(TSLexer *lexer, const char *const word) {
    for (uint8_t i = 0; word[i] != '\0'; i++) {
        if (lexer->lookahead != word[i]) {
            return false;
        }
        skip(lexer);
    }
    return true;
}

// Called just after `?.`: does a function type with a nullable receiver go on, `Any?.(Int) -> R`?
// Then `?` and `.` are two tokens, as in a type Kotlin never joins them into a safe call.
static bool function_type_follows(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != '(') {
        return false;
    }
    unsigned depth = 0;
    do {
        if (lexer->eof(lexer)) {
            return false;
        }
        if (lexer->lookahead == '(') {
            depth++;
        } else if (lexer->lookahead == ')') {
            depth--;
        }
        advance(lexer);
    } while (depth > 0);
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != '-') {
        return false;
    }
    advance(lexer);
    return lexer->lookahead == '>';
}

static bool scan_words(TSLexer *lexer, const char *const *words, char scanned_word[MAX_WORD_SIZE], uint8_t *index) {
    if (!scanned_word[0]) {
        for (uint8_t i = 0; i < MAX_WORD_SIZE - 1; i++) {
            if (!iswalpha(lexer->lookahead)) {
                if (i == 0) {
                    return false;
                }
                break;
            }
            scanned_word[i] = (char)lexer->lookahead;
            skip(lexer);
        }
        // A longer identifier (`in1`, `get_x`) is not a keyword.
        if (iswalnum(lexer->lookahead) || lexer->lookahead == '_') {
            scanned_word[0] = '\x01';
        }
    }

    for (uint8_t i = 0; words[i] != NULL; i++) {
        if (strncmp(scanned_word, words[i], MAX_WORD_SIZE) == 0) {
            if (index != NULL) {
                *index = i;
            }
            return true;
        }
    }

    return false;
}

static const char *const MODIFIER_WORDS[] = {
    "public",   "private", "protected",   "internal", "abstract", "final",  "open",   "override", "lateinit",
    "vararg",   "noinline", "crossinline", "external", "suspend",  "inline", "actual", "expect",   NULL,
};

enum {
    WORD_ELSE,
    WORD_IN,
    WORD_INSTANCEOF,
    WORD_GET,
    WORD_SET,
    WORD_CONSTRUCTOR,
    WORD_BY,
    WORD_AS,
    WORD_WHERE,
    WORD_FIELD,
    WORD_CATCH,
    WORD_FINALLY,
};

// The words that start a declaration after its modifiers, and the modifiers MODIFIER_WORDS leaves out
static const char *const DECLARATION_WORDS[] = {
    "class", "interface", "fun", "val", "var", "object", "typealias", NULL,
};

static const char *const OTHER_MODIFIER_WORDS[] = {
    "sealed", "data", "enum", "inner", "value", "annotation", "const", "operator", "tailrec", "infix", NULL,
};

static const char *const CONTINUATION_WORDS[] = {
    "else", "in", "instanceof", "get", "set", "constructor", "by", "as", "where", "field", "catch", "finally", NULL,
};

static inline void skip_blanks(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        skip(lexer);
    }
}

// Skips a string literal ("..." or '...') whose opening quote is the lookahead.
static void skip_quoted(TSLexer *lexer) {
    int32_t quote = lexer->lookahead;
    skip(lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != quote && lexer->lookahead != '\n') {
        if (lexer->lookahead == '\\') {
            skip(lexer);
        }
        skip(lexer);
    }
    if (lexer->lookahead == quote) {
        skip(lexer);
    }
}

// Lookahead budget of the scanner's annotation and accessor checks, so that
// unbalanced brackets cannot make it scan to the end of the file each time.
#define LOOKAHEAD_BUDGET 16384

// Skips a bracketed group whose opening bracket (`(`, `[` or `<`) is the
// lookahead, across lines; only brackets of that kind are counted.
static void skip_group(TSLexer *lexer) {
    int32_t open = lexer->lookahead;
    int32_t close = open == '(' ? ')' : open == '[' ? ']' : '>';
    unsigned depth = 0;
    for (unsigned budget = LOOKAHEAD_BUDGET; budget > 0 && !lexer->eof(lexer); budget--) {
        if (lexer->lookahead == open) {
            depth++;
            skip(lexer);
        } else if (lexer->lookahead == close) {
            skip(lexer);
            if (--depth == 0) {
                return;
            }
        } else if (lexer->lookahead == '"' || lexer->lookahead == '\'') {
            skip_quoted(lexer);
        } else {
            skip(lexer);
        }
    }
}

// Skips one annotation (`@Ann`, `@get:Ann("x")`, `@a.b.Ann<T>(...)`, `@[A B]`);
// the lookahead is its `@`.
static void skip_annotation(TSLexer *lexer) {
    skip(lexer);
    if (lexer->lookahead == '[') {
        skip_group(lexer);
        return;
    }
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '.' ||
           lexer->lookahead == ':' || lexer->lookahead == '`') {
        skip(lexer);
    }
    if (lexer->lookahead == '<') {
        skip_group(lexer);
    }
    if (lexer->lookahead == '(') {
        skip_group(lexer);
    }
}

static inline bool is_label_start(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

// Where a lambda may follow the callee of a call, `f { }`: not where a `{` goes on by itself, after
// value arguments or a delegate (nor during error recovery, when every symbol is valid)
static inline bool lambda_may_follow_callee(const bool *valid_symbols) {
    return valid_symbols[LAMBDA_AFTER_CALLEE] && !valid_symbols[BRACE_CONTINUES];
}

static inline bool may_start_lambda(int32_t c) { return c == '{' || c == '@' || is_label_start(c); }

// Does a lambda argument start here? As Kotlin's annotatedLambda: annotations, a label, then
// the `{` (`{ }`, `loop@ { }`, `@Ann { }`).
static bool lambda_follows(TSLexer *lexer) {
    while (lexer->lookahead == '@') {
        skip_annotation(lexer);
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
    }
    if (is_label_start(lexer->lookahead)) {
        do {
            skip(lexer);
        } while (is_label_start(lexer->lookahead) || (lexer->lookahead >= '0' && lexer->lookahead <= '9'));
        if (lexer->lookahead != '@') {
            return false;
        }
        skip(lexer);
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
    }
    return lexer->lookahead == '{';
}

// Skips annotations and modifier words (and the blanks and line breaks
// between them); stops at the first other word, which is read into `word`.
static void skip_annotations_and_modifiers(TSLexer *lexer, char word[MAX_WORD_SIZE]) {
    for (;;) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        // fork.14: comments between them, `@Suppress("X") // why` + newline + `set(value) {`
        if (lexer->lookahead == '/') {
            skip(lexer);
            if (lexer->lookahead == '/') {
                while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                    skip(lexer);
                }
                continue;
            }
            if (lexer->lookahead == '*') {
                skip(lexer);
                for (unsigned budget = LOOKAHEAD_BUDGET; budget > 0 && !lexer->eof(lexer); budget--) {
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
                continue;
            }
            memset(word, 0, MAX_WORD_SIZE);
            return;
        }
        if (lexer->lookahead == '@') {
            skip_annotation(lexer);
            continue;
        }
        memset(word, 0, MAX_WORD_SIZE);
        if (!scan_words(lexer, MODIFIER_WORDS, word, NULL)) {
            return;
        }
    }
}

// Called with the first word of a line after the modifiers in MODIFIER_WORDS: do the other
// modifiers and a declaration keyword follow (`class A`, `data class A`, `fun f()`)?
static bool is_declaration_start(TSLexer *lexer, char word[MAX_WORD_SIZE]) {
    while (!scan_words(lexer, DECLARATION_WORDS, word, NULL)) {
        if (!scan_words(lexer, OTHER_MODIFIER_WORDS, word, NULL)) {
            return false;
        }
        memset(word, 0, MAX_WORD_SIZE);
        skip_annotations_and_modifiers(lexer, word);
    }
    return true;
}

// Called just after the word `field` that starts a line, after its modifiers: does an explicit
// backing field start (`field = x`, `field: T`) rather than a use of a name (`field == x`)?
static bool is_backing_field(TSLexer *lexer) {
    skip_blanks(lexer);
    if (lexer->lookahead == '=') {
        skip(lexer);
        return lexer->lookahead != '=';
    }
    return lexer->lookahead == ':';
}

// Skips blanks, line breaks and comments (`// …`, `/* … */`, nested ones too), as Kotlin's parser
// does between the tokens of a declaration. False if it stops at a `/` that starts no comment or
// runs out of lookahead budget.
static bool skip_space_and_comments(TSLexer *lexer) {
    unsigned budget = LOOKAHEAD_BUDGET;
    while (budget > 0 && !lexer->eof(lexer)) {
        if (iswspace(lexer->lookahead)) {
            skip(lexer);
            budget--;
            continue;
        }
        if (lexer->lookahead != '/') {
            return true;
        }
        skip(lexer);
        budget--;
        if (lexer->lookahead == '/') {
            while (budget > 0 && !lexer->eof(lexer) && lexer->lookahead != '\n') {
                skip(lexer);
                budget--;
            }
        } else if (lexer->lookahead == '*') {
            skip(lexer);
            for (unsigned depth = 1; depth > 0 && budget > 0 && !lexer->eof(lexer); budget--) {
                int32_t c = lexer->lookahead;
                skip(lexer);
                if (c == '*' && lexer->lookahead == '/') {
                    skip(lexer);
                    depth--;
                } else if (c == '/' && lexer->lookahead == '*') {
                    skip(lexer);
                    depth++;
                }
            }
        } else {
            return false;
        }
    }
    return budget > 0;
}

// Called just after the word `get` or `set` that starts a line: does the rest
// read as a property accessor (`get() = x`, `get(): T {`, `set(value) {`,
// `private set`) rather than a use of a variable or function named so
// (`get(key)`, `get {`, `set = 1`, `set.add(x)`, `set(a, b)`)?
static bool is_accessor(TSLexer *lexer, bool is_set) {
    skip_blanks(lexer);
    if (lexer->eof(lexer)) {
        return true;
    }
    switch (lexer->lookahead) {
        case '(':
            break;
        case '\r':
        case '\n':
        case ';':
        case '}':
            return true;
        case '/':
            skip(lexer);
            return lexer->lookahead == '/' || lexer->lookahead == '*';
        default:
            return false;
    }
    skip(lexer);
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    if (!is_set) {
        if (lexer->lookahead != ')') {
            return false;
        }
        skip(lexer);
    } else {
        // `set(value)`, `set(value: T)`, `set(@Ann value)`: one parameter
        unsigned depth = 1;
        for (unsigned budget = LOOKAHEAD_BUDGET; depth > 0 && budget > 0 && !lexer->eof(lexer); budget--) {
            switch (lexer->lookahead) {
                case '(':
                    depth++;
                    break;
                case ')':
                    depth--;
                    break;
                case ',':
                case '"':
                case '\'':
                    if (depth == 1) {
                        return false;
                    }
                    break;
                default:
                    break;
            }
            skip(lexer);
        }
    }
    // the type or body may come after comments or on a later line, as in Kotlin
    // (`get()` then `{`, `set(value) // why` then `= …`)
    if (!skip_space_and_comments(lexer)) {
        return false;
    }
    if (lexer->lookahead == '=') {
        skip(lexer);
        return lexer->lookahead != '=';
    }
    return lexer->lookahead == '{' || lexer->lookahead == ':';
}

// Called just after a soft keyword (`by`, `as`, `where`) that starts a line:
// is it used as a variable instead (`where?.let {`, `by.write()`, `as = 1`)?
static bool is_used_as_identifier(TSLexer *lexer) {
    skip_blanks(lexer);
    switch (lexer->lookahead) {
        case '.':
        case '[':
            return true;
        case '?':
        case '!':
            skip(lexer);
            return lexer->lookahead == '.' || lexer->lookahead == '!';
        case '=':
            skip(lexer);
            return lexer->lookahead != '=';
        default:
            return false;
    }
}

typedef struct {
    // After a block comment that starts a line in a statement position (`g()` then `/* c */ h()`): the
    // column the comment ends in, plus one; else 0. The scan right after it acts on that line break.
    uint32_t column_after_comment;
} Scanner;

void *tree_sitter_kotlin_ng_external_scanner_create() { return ts_calloc(1, sizeof(Scanner)); }

void tree_sitter_kotlin_ng_external_scanner_destroy(void *payload) { ts_free(payload); }

unsigned tree_sitter_kotlin_ng_external_scanner_serialize(void *payload, char *buffer) {
    memcpy(buffer, payload, sizeof(Scanner));
    return sizeof(Scanner);
}

void tree_sitter_kotlin_ng_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    scanner->column_after_comment = 0;
    if (length == sizeof(Scanner)) {
        memcpy(scanner, buffer, sizeof(Scanner));
    }
}

bool tree_sitter_kotlin_ng_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    bool after_line_start_comment = scanner->column_after_comment != 0 &&
                                    lexer->get_column(lexer) + 1 == scanner->column_after_comment;
    scanner->column_after_comment = 0;
    bool comment_starts_line = false;

    // (Not during error recovery, when every symbol is valid: scanning string
    // text to the end of the file at each recovery step is quadratic.)
    // `$` signs that open no interpolation in a multi-dollar string are text (`$$"5$$"`); a run
    // before a name or `{` is left to the grammar, which takes the interpolation and extra `$` signs.
    if (valid_symbols[STRING_DOLLARS] && !valid_symbols[SEMI] && lexer->lookahead == '$') {
        while (lexer->lookahead == '$') {
            advance(lexer);
        }
        if (iswalpha(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '`' ||
            lexer->lookahead == '{') {
            return false;
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = STRING_DOLLARS;
        return true;
    }

    if (valid_symbols[MULTILINE_STRING_CONTENT] && !valid_symbols[SEMI]) {
        bool did_advance = false;
        lexer->result_symbol = MULTILINE_STRING_CONTENT;
        while (!lexer->eof(lexer)) {
            switch (lexer->lookahead) {
                case '$':
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (iswalpha(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '`' ||
                        lexer->lookahead == '{') {
                        return did_advance;
                    }
                    did_advance = true;
                    break;
                case '"':
                    lexer->mark_end(lexer);
                    // 3 or 4 quotes means we're done
                    advance(lexer);
                    if (lexer->lookahead == '"') {
                        advance(lexer);
                        if (lexer->lookahead == '"') {
                            advance(lexer);
                            if (lexer->lookahead == '"') {
                                advance(lexer);
                            }
                            return did_advance;
                        }
                    }
                    did_advance = true;
                    break;
                default:
                    advance(lexer);
                    did_advance = true;
                    break;
            }
        }
    }

    // Text of a multi-dollar raw string: every `$` is left to the grammar,
    // which tells interpolations (`$$x`, `$${x}`) from text.
    if (valid_symbols[MULTILINE_DOLLAR_STRING_CONTENT] && !valid_symbols[MULTILINE_STRING_CONTENT]) {
        bool did_advance = false;
        lexer->result_symbol = MULTILINE_DOLLAR_STRING_CONTENT;
        while (!lexer->eof(lexer)) {
            if (lexer->lookahead == '$') {
                lexer->mark_end(lexer);
                return did_advance;
            }
            if (lexer->lookahead == '"') {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '"') {
                    advance(lexer);
                    if (lexer->lookahead == '"') {
                        return did_advance;
                    }
                }
            } else {
                advance(lexer);
            }
            did_advance = true;
        }
        lexer->mark_end(lexer);
        return did_advance;
    }

    if (valid_symbols[SEMI] || valid_symbols[CLASS_MEMBER_SEMI]) {
        lexer->result_symbol = valid_symbols[SEMI] ? SEMI : CLASS_MEMBER_SEMI;
        lexer->mark_end(lexer);
        bool saw_newline = after_line_start_comment;
        char scanned_word_after_semi[MAX_WORD_SIZE] = {0};
        // The statement may end with a name like `sealed` or `inline` that could also be a modifier:
        // Kotlin reads a modifier when a declaration starts the next line, `sealed` then `class A`
        // (not during error recovery, when every symbol is valid)
        bool modifier_may_end_line = valid_symbols[MODIFIER_LINE_BREAK] && !valid_symbols[MULTILINE_STRING_CONTENT];
        for (;;) {
            if (lexer->eof(lexer)) {
                return true;
            }

            if (lexer->lookahead == ';') {
                advance(lexer);
                lexer->mark_end(lexer);
                // `var x = 0; private set`, `get() = a; set(value) = b`: an accessor after the `;`
                if (valid_symbols[ACCESSOR_SEMI]) {
                    skip_annotations_and_modifiers(lexer, scanned_word_after_semi);
                    bool is_get = strncmp(scanned_word_after_semi, "get", MAX_WORD_SIZE) == 0;
                    bool is_set = strncmp(scanned_word_after_semi, "set", MAX_WORD_SIZE) == 0;
                    if (((is_get && valid_symbols[GET]) || (is_set && valid_symbols[SET])) &&
                        is_accessor(lexer, is_set)) {
                        lexer->result_symbol = ACCESSOR_SEMI;
                    }
                }
                return true;
            }

            if (!iswspace(lexer->lookahead)) {
                break;
            }

            if (lexer->lookahead == '\n') {
                skip(lexer);
                saw_newline = true;
                break;
            }

            if (lexer->lookahead == '\r') {
                skip(lexer);

                if (lexer->lookahead == '\n') {
                    skip(lexer);
                }

                saw_newline = true;
                break;
            }

            skip(lexer);
        }

        // Skip whitespace and comments
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '/') {
            comment_starts_line = saw_newline;
            goto comment;
        }

        if (!saw_newline) {
            // a lambda right after the callee on the same line: `f { }`, `xs.forEach loop@{ }`
            if (lambda_may_follow_callee(valid_symbols) && may_start_lambda(lexer->lookahead)) {
                lexer->result_symbol = LAMBDA_AFTER_CALLEE;
                return lambda_follows(lexer);
            }
            switch (lexer->lookahead) {
                case '!':
                    skip(lexer);
                    goto continue_not_is_from_semi;
                case '?':
                    if (valid_symbols[Q_DOT] || valid_symbols[Q_BEFORE_COLONS]) {
                        goto q_dot_from_semi;
                    }
                    return false;
                case 'i':
                    return scan_word(lexer, "import") && !iswalnum(lexer->lookahead) && lexer->lookahead != '_';
                case ';':
                    advance(lexer);
                    lexer->mark_end(lexer);
                    return true;
                // the last statement or member before a `}` on the same line: `class A { val x = 1 }`
                case '}':
                    return true;
                // two file annotations on one line: `@file:JvmMultifileClass @file:JvmName("A")`
                case '@':
                    skip(lexer);
                    return scan_word(lexer, "file") && lexer->lookahead == ':';
                default:
                    return false;
            }
        }

        char scanned_word[MAX_WORD_SIZE] = {0};
        bool after_modifier = false;
        switch (lexer->lookahead) {
            // A callable reference without receiver starts a statement: `::f.invoke()`
            case ':':
                skip(lexer);
                return lexer->lookahead == ':';
            // the parameters of a primary constructor on the next line: `class A` then `(val x: Int)`
            // (a `constructor` may follow, and no expression ends here: a soft keyword `constructor`
            // could also be an infix call after an expression)
            case '(':
                return !valid_symbols[CONSTRUCTOR] || valid_symbols[Q_DOT];
            case ',':
            case '.':
            case '*':
            case '%':
            case '>':
            case '<':
            case '=':
            case '[':
            case '|':
            case '&':
            case '/':
                return false;
            // A `+` or `-` at the start of a line starts a new statement (`-x`, `++i`): Kotlin
            // continues an expression on the next line only after `.`, `?.`, `?:`, `&&`, `||`,
            // `as`, `:`. Not before `->` (a when branch or lambda parameters on the next line).
            case '+':
                return true;
            case '-':
                skip(lexer);
                return lexer->lookahead != '>';
            // A `{` on the next line goes on where it can by itself: a body (`class A` then `{`), a
            // block, the lambda after value arguments (`f(x)` then `{ }`). After any other callee the
            // line break ends the call, as in Kotlin: `x = y` then `{ }` is a lambda of its own.
            case '{':
                return lambda_may_follow_callee(valid_symbols);
            // Don't insert a semicolon before `!=`, but do insert one before a unary `!`.
            case '!':
                skip(lexer);
                if (lexer->lookahead == 'i' && valid_symbols[NOT_IS]) {
                    skip(lexer);
                    if (lexer->lookahead == 's') {
                        skip(lexer);
                        if (!iswalnum(lexer->lookahead)) {
                            return true;
                        }
                    }
                }
                return lexer->lookahead != '=';
            case '?':
                if (valid_symbols[Q_DOT]) {
                    goto q_dot_from_semi;
                }
                return true;
            case 'e':
            case 'i':
            case 'g':
            case 's':
            case 'p':
            case 'a':
            case 'f':
            case 'o':
            case 'l':
            case 'v':
            case 'n':
            case 'c':
            case 'b':
            case 'w':
            case 'd':
            case 't':
                while (scan_words(lexer, MODIFIER_WORDS, scanned_word, NULL)) {
                    after_modifier = true;
                    memset(scanned_word, 0, MAX_WORD_SIZE);
                    while (iswspace(lexer->lookahead)) {
                        skip(lexer);
                    }
                    if (lexer->lookahead == '@') {
                        // modifiers and annotations mixed: `private @Ann set`
                        skip_annotations_and_modifiers(lexer, scanned_word);
                        break;
                    }
                }

                if (modifier_may_end_line && is_declaration_start(lexer, scanned_word)) {
                    lexer->result_symbol = MODIFIER_LINE_BREAK;
                    return true;
                }

                uint8_t index = -1;
                bool res = scan_words(lexer, CONTINUATION_WORDS, scanned_word, &index);

                // fork.14: no modifier precedes `as`, `in`, `else`, `by`, `where`, ...: the line
                // starts with a variable named like a modifier, `actual as T`, `open in xs`.
                if (after_modifier && res && index != WORD_GET && index != WORD_SET &&
                    index != WORD_CONSTRUCTOR && index != WORD_FIELD) {
                    return true;
                }

                // If `CLASS_MEMBER_SEMI` is valid, we found a secondary constructor and so we want to insert a semi, OR
                // we found a variable named constructor whose field is being accessed
                if (index == WORD_CONSTRUCTOR) {
                    while (iswspace(lexer->lookahead)) {
                        skip(lexer);
                    }
                    // a primary constructor may follow the class name on the next line, also in a
                    // nested class (where a secondary constructor of the outer class could too)
                    if ((valid_symbols[CLASS_MEMBER_SEMI] && !valid_symbols[CONSTRUCTOR]) ||
                        lexer->lookahead == '.' || lexer->lookahead == '?' || lexer->lookahead == '=') {
                        return true;
                    }
                }
                // Ordinarily, we should not insert a semicolon if there is an `else` on the next line,
                // except for when it's a 'when entry', which has a `->` after the `else`.
                else if (index == WORD_ELSE) {
                    while (iswspace(lexer->lookahead)) {
                        skip(lexer);
                    }
                    if (lexer->lookahead == '-') {
                        skip(lexer);
                        if (lexer->lookahead == '>') {
                            return true;
                        }
                    }
                }
                // `get` / `set` on a new line: a property accessor, or a variable or function named so
                else if (index == WORD_GET || index == WORD_SET) {
                    bool is_set = index == WORD_SET;
                    if (valid_symbols[ACCESSOR_SEMI] && valid_symbols[is_set ? SET : GET] &&
                        is_accessor(lexer, is_set)) {
                        lexer->result_symbol = ACCESSOR_SEMI;
                    }
                    return true;
                }
                // An explicit backing field: `val state: StateFlow<T>` then `field = MutableStateFlow(x)`
                else if (index == WORD_FIELD) {
                    if (!valid_symbols[FIELD] || !is_backing_field(lexer)) {
                        return true;
                    }
                    if (valid_symbols[ACCESSOR_SEMI]) {
                        lexer->result_symbol = ACCESSOR_SEMI;
                        return true;
                    }
                    return false;
                }
                // `where`, `by` or `as` used as a variable
                else if ((index == WORD_BY || index == WORD_AS || index == WORD_WHERE) &&
                         is_used_as_identifier(lexer)) {
                    return true;
                }
                // `catch` or `finally` on the line after a `catch` block: the `try` goes on
                else if (index == WORD_CATCH || index == WORD_FINALLY) {
                    return !valid_symbols[index == WORD_CATCH ? CATCH : FINALLY];
                }
                // If `in` was found and this specific external keyword is valid,
                // return a semi since it's being used in a range test
                else if (index == WORD_IN && valid_symbols[IN]) {
                    return true;
                }
                return !res;
            case ';':
                advance(lexer);
                lexer->mark_end(lexer);
                return true;
            case '@':
                if (valid_symbols[CONSTRUCTOR] || valid_symbols[GET] || valid_symbols[SET] || valid_symbols[FIELD] ||
                    modifier_may_end_line) {
                    skip_annotations_and_modifiers(lexer, scanned_word);
                    // `inline` then `@Ann fun f()`
                    if (modifier_may_end_line && is_declaration_start(lexer, scanned_word)) {
                        lexer->result_symbol = MODIFIER_LINE_BREAK;
                        return true;
                    }
                    // A primary constructor on the next line: `class A\n    @Inject internal constructor()`
                    if (valid_symbols[CONSTRUCTOR] && strncmp(scanned_word, "constructor", MAX_WORD_SIZE) == 0) {
                        return false;
                    }
                    // An annotated accessor on the next line: `    @Synchronized set(value) {`
                    bool is_get = strncmp(scanned_word, "get", MAX_WORD_SIZE) == 0;
                    bool is_set = strncmp(scanned_word, "set", MAX_WORD_SIZE) == 0;
                    if (valid_symbols[ACCESSOR_SEMI] &&
                        ((is_get && valid_symbols[GET]) || (is_set && valid_symbols[SET])) &&
                        is_accessor(lexer, is_set)) {
                        lexer->result_symbol = ACCESSOR_SEMI;
                        return true;
                    }
                    // An annotated explicit backing field on the next line: `    @Anno field = x`
                    if (valid_symbols[ACCESSOR_SEMI] && valid_symbols[FIELD] &&
                        strncmp(scanned_word, "field", MAX_WORD_SIZE) == 0 && is_backing_field(lexer)) {
                        lexer->result_symbol = ACCESSOR_SEMI;
                        return true;
                    }
                }
                return true;

            default:
                return true;
        }
    }

    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    // a lambda right after the callee where line breaks end no statement: `g(f` then `{ })` (not
    // an `in` that starts a range test)
    if (lambda_may_follow_callee(valid_symbols) && may_start_lambda(lexer->lookahead) &&
        !(lexer->lookahead == 'i' && valid_symbols[IN])) {
        lexer->result_symbol = LAMBDA_AFTER_CALLEE;
        lexer->mark_end(lexer);
        return lambda_follows(lexer);
    }

    // `String?::length`: emit the `?` alone, so `?::` is not lexed as `?:` `:`
    if (valid_symbols[Q_BEFORE_COLONS] && !valid_symbols[MULTILINE_STRING_CONTENT] && lexer->lookahead == '?') {
        advance(lexer);
        lexer->mark_end(lexer);
        if (lexer->lookahead == ':') {
            advance(lexer);
            if (lexer->lookahead == ':') {
                lexer->result_symbol = Q_BEFORE_COLONS;
                return true;
            }
            return false;
        }
        if (valid_symbols[Q_DOT]) {
            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
            if (lexer->lookahead == '.') {
                advance(lexer);
                lexer->result_symbol = Q_DOT;
                lexer->mark_end(lexer);
                return !function_type_follows(lexer);
            }
        }
        return false;
    }

    // `!is`, `!in`: not the start of `!isEmpty()`, `!inside`
    if (valid_symbols[NOT_IS] || valid_symbols[NOT_IN]) {
        if (lexer->lookahead == '!') {
            advance(lexer);
        continue_not_is_from_semi:
            if (lexer->lookahead == 'i') {
                advance(lexer);
                if ((lexer->lookahead == 's' && valid_symbols[NOT_IS]) ||
                    (lexer->lookahead == 'n' && valid_symbols[NOT_IN])) {
                    lexer->result_symbol = lexer->lookahead == 's' ? NOT_IS : NOT_IN;
                    advance(lexer);
                    lexer->mark_end(lexer);
                    return !iswalnum(lexer->lookahead) && lexer->lookahead != '_';
                }
            }
        }
    }

    if (valid_symbols[IN]) {
        if (lexer->lookahead == 'i') {
            advance(lexer);
            if (lexer->lookahead == 'n') {
                advance(lexer);
                lexer->result_symbol = IN;
                lexer->mark_end(lexer);
                return !iswalnum(lexer->lookahead) && lexer->lookahead != '_';
            }
        }
    }

q_dot_from_semi:
    if (valid_symbols[Q_DOT] || valid_symbols[Q_BEFORE_COLONS]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '?') {
            advance(lexer);
            // `val d = String?::length`: the `?` alone
            if (lexer->lookahead == ':' && valid_symbols[Q_BEFORE_COLONS]) {
                lexer->mark_end(lexer);
                advance(lexer);
                lexer->result_symbol = Q_BEFORE_COLONS;
                return lexer->lookahead == ':';
            }
            if (!valid_symbols[Q_DOT]) {
                return false;
            }
            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
            if (lexer->lookahead == '.') {
                advance(lexer);
                lexer->result_symbol = Q_DOT;
                lexer->mark_end(lexer);
                return !function_type_follows(lexer);
            }
            // a `?` without `.` (`x as? T?` at the end of a line) is left to the grammar: it
            // must not be scanned into a comment that follows
            return false;
        }
    }

comment:
    if (valid_symbols[DOLLAR]) {
        return false;
    }

    if (lexer->lookahead == '/') {
        advance(lexer);
        if (lexer->lookahead != '*') {
            return false;
        }
        advance(lexer);

        bool after_star = false;
        unsigned nesting_depth = 1;
        for (;;) {
            if (lexer->eof(lexer)) {
                return false;
            }
            switch (lexer->lookahead) {
                case '*':
                    advance(lexer);
                    after_star = true;
                    break;
                case '/':
                    if (after_star) {
                        advance(lexer);
                        after_star = false;
                        nesting_depth--;
                        if (nesting_depth == 0) {
                            lexer->result_symbol = BLOCK_COMMENT;
                            lexer->mark_end(lexer);
                            if (comment_starts_line) {
                                scanner->column_after_comment = lexer->get_column(lexer) + 1;
                            }
                            return true;
                        }
                    } else {
                        advance(lexer);
                        after_star = false;
                        if (lexer->lookahead == '*') {
                            nesting_depth++;
                            advance(lexer);
                        }
                    }
                    break;
                default:
                    advance(lexer);
                    after_star = false;
                    break;
            }
        }
    }

    return false;
}
