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
};

static const char *const CONTINUATION_WORDS[] = {
    "else", "in", "instanceof", "get", "set", "constructor", "by", "as", "where", "field", NULL,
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
    skip_blanks(lexer);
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

void *tree_sitter_kotlin_ng_external_scanner_create() { return NULL; }

void tree_sitter_kotlin_ng_external_scanner_destroy(void *payload) {}

unsigned tree_sitter_kotlin_ng_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_kotlin_ng_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

bool tree_sitter_kotlin_ng_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    // (Not during error recovery, when every symbol is valid: scanning string
    // text to the end of the file at each recovery step is quadratic.)
    if (valid_symbols[MULTILINE_STRING_CONTENT] && !valid_symbols[SEMI]) {
        bool did_advance = false;
        lexer->result_symbol = MULTILINE_STRING_CONTENT;
        while (!lexer->eof(lexer)) {
            switch (lexer->lookahead) {
                case '$':
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (iswalpha(lexer->lookahead) || lexer->lookahead == '{') {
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
        bool saw_newline = false;
        for (;;) {
            if (lexer->eof(lexer)) {
                return true;
            }

            if (lexer->lookahead == ';') {
                advance(lexer);
                lexer->mark_end(lexer);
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
            goto comment;
        }

        if (!saw_newline) {
            switch (lexer->lookahead) {
                case '!':
                    skip(lexer);
                    goto continue_not_is_from_semi;
                case '?':
                    if (valid_symbols[Q_DOT]) {
                        goto q_dot_from_semi;
                    }
                    return false;
                case 'i':
                    return scan_word(lexer, "import");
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
            case ',':
            case '.':
            case '*':
            case '%':
            case '>':
            case '<':
            case '=':
            case '{':
            case '[':
            case '|':
            case '&':
            case '/':
                return false;
            // Insert a semicolon before `--` and `++`, but not before binary `+` or `-`.
            // Insert before +/-{float}
            case '+':
                skip(lexer);
                if (lexer->lookahead == '+') {
                    return true;
                }
                return iswdigit(lexer->lookahead);
            case '-':
                skip(lexer);
                if (lexer->lookahead == '-') {
                    return true;
                }
                return iswdigit(lexer->lookahead);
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

                uint8_t index = -1;
                bool res = scan_words(lexer, CONTINUATION_WORDS, scanned_word, &index);

                // fork.14: no modifier precedes `as`, `in`, `else`, `by`, `where`, ...: the line
                // starts with a variable named like a modifier, `actual as T`, `open in xs`.
                if (after_modifier && res && index != WORD_GET && index != WORD_SET &&
                    index != WORD_CONSTRUCTOR) {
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
                        lexer->lookahead == '.' || lexer->lookahead == '=') {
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
                    if (!valid_symbols[is_set ? SET : GET] || !is_accessor(lexer, is_set)) {
                        return true;
                    }
                    if (valid_symbols[ACCESSOR_SEMI]) {
                        lexer->result_symbol = ACCESSOR_SEMI;
                        return true;
                    }
                    return false;
                }
                // An explicit backing field: `val state: StateFlow<T>` then `field = MutableStateFlow(x)`
                else if (index == WORD_FIELD) {
                    if (!valid_symbols[FIELD]) {
                        return true;
                    }
                    skip_blanks(lexer);
                    if (lexer->lookahead == '=') {
                        skip(lexer);
                        if (lexer->lookahead == '=') {
                            return true;
                        }
                    } else if (lexer->lookahead != ':') {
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
                if (valid_symbols[CONSTRUCTOR] || valid_symbols[GET] || valid_symbols[SET]) {
                    skip_annotations_and_modifiers(lexer, scanned_word);
                    // A primary constructor on the next line: `class A\n    @Inject internal constructor()`
                    if (valid_symbols[CONSTRUCTOR] && strncmp(scanned_word, "constructor", MAX_WORD_SIZE) == 0) {
                        return false;
                    }
                    // An annotated accessor on the next line: `    @Synchronized set(value) {`
                    bool is_get = strncmp(scanned_word, "get", MAX_WORD_SIZE) == 0;
                    bool is_set = strncmp(scanned_word, "set", MAX_WORD_SIZE) == 0;
                    if (((is_get && valid_symbols[GET]) || (is_set && valid_symbols[SET])) &&
                        is_accessor(lexer, is_set)) {
                        if (valid_symbols[ACCESSOR_SEMI]) {
                            lexer->result_symbol = ACCESSOR_SEMI;
                            return true;
                        }
                        return false;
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
                return true;
            }
        }
        return false;
    }

    if (valid_symbols[NOT_IS]) {
        if (lexer->lookahead == '!') {
            advance(lexer);
        continue_not_is_from_semi:
            if (lexer->lookahead == 'i') {
                advance(lexer);
                if (lexer->lookahead == 's') {
                    advance(lexer);
                    lexer->result_symbol = NOT_IS;
                    lexer->mark_end(lexer);
                    return !iswalnum(lexer->lookahead);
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
                return !iswalnum(lexer->lookahead);
            }
        }
    }

q_dot_from_semi:
    if (valid_symbols[Q_DOT]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '?') {
            advance(lexer);
            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
            if (lexer->lookahead == '.') {
                advance(lexer);
                lexer->result_symbol = Q_DOT;
                lexer->mark_end(lexer);
                return true;
            }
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
            switch (lexer->lookahead) {
                case '\0':
                    return false;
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
