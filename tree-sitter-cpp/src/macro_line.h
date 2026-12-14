// fork: whole-line macros: `Q_OBJECT`, `DISALLOW_COPY_AND_ASSIGN(Foo)`, `ABSL_NAMESPACE_BEGIN`.
//
// Scanned only where the grammar can start a top-level item, a block item or a member. The token is
// the macro name. It is emitted only when the name starts its line, is upper case
// (`[A-Z][A-Z0-9_]{2,}`), is followed on its logical line by nothing or by one balanced `( ... )` and
// then the line end (no `;`, no `{`), and the next non-blank line starts an item the macro cannot
// belong to (see ml_next_item_ok) or the file ends. Where a statement or a file-level item starts,
// `NAME( ... );` is also taken when its arguments plainly cannot be expressions
// (`MOCK_METHOD(int, f, (), (override));`). Because the decision is lexical, no GLR version is added.
// Shared by the C and C++ scanners (`cpp` selects which argument forms the grammar reads itself).

#ifndef TREE_SITTER_MACRO_LINE_H_
#define TREE_SITTER_MACRO_LINE_H_

#include "tree_sitter/parser.h"

static inline void ml_advance(TSLexer *lexer) { lexer->advance(lexer, false); }

// `w` (length n) equals the NUL-terminated `word`.
static bool ml_word_is(const char *w, unsigned n, const char *word) {
    unsigned i = 0;
    for (; i < n; i++) {
        if (word[i] != w[i]) return false;
    }
    return word[i] == 0;
}

static inline bool ml_is_upper(int32_t c) { return c >= 'A' && c <= 'Z'; }
static inline bool ml_is_digit(int32_t c) { return c >= '0' && c <= '9'; }
static inline bool ml_is_word(int32_t c) {
    return ml_is_upper(c) || ml_is_digit(c) || c == '_' || (c >= 'a' && c <= 'z') || c == '$' || c > 0x7f;
}
static inline bool ml_is_hspace(int32_t c) { return c == ' ' || c == '\t' || c == '\f' || c == '\v'; }

// Skip spaces, tabs and backslash-newline continuations on the current logical line, and `/* */`
// comments that close on it. Returns false on a malformed comment start.
static bool ml_skip_hspace(TSLexer *lexer) {
    for (;;) {
        if (ml_is_hspace(lexer->lookahead)) {
            ml_advance(lexer);
        } else if (lexer->lookahead == '\\') {
            ml_advance(lexer);
            if (lexer->lookahead == '\r') ml_advance(lexer);
            if (lexer->lookahead != '\n') return false;
            ml_advance(lexer);
        } else if (lexer->lookahead == '/') {
            ml_advance(lexer);
            if (lexer->lookahead == '/') {
                while (!lexer->eof(lexer) && lexer->lookahead != '\n') ml_advance(lexer);
                return true;
            }
            if (lexer->lookahead != '*') return false;
            ml_advance(lexer);
            for (;;) {
                if (lexer->eof(lexer)) return false;
                if (lexer->lookahead == '\n') return false;
                if (lexer->lookahead == '*') {
                    ml_advance(lexer);
                    if (lexer->lookahead == '/') { ml_advance(lexer); break; }
                } else {
                    ml_advance(lexer);
                }
            }
        } else {
            return true;
        }
    }
}

// Skip a string or character literal whose opening quote is the lookahead.
static bool ml_skip_quoted(TSLexer *lexer) {
    int32_t quote = lexer->lookahead;
    ml_advance(lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != quote) {
        if (lexer->lookahead == '\n') return false;
        if (lexer->lookahead == '\\') ml_advance(lexer);
        ml_advance(lexer);
    }
    if (lexer->lookahead != quote) return false;
    ml_advance(lexer);
    return true;
}

// Words that may stand before another word inside an expression.
static bool ml_prefix_word(const char *w, unsigned n) {
    static const char *const words[] = {
        "sizeof", "alignof", "_Alignof", "typeof", "__typeof__", "__typeof", "defined", "new", "delete",
        "return", "case", "throw", "co_await", "co_yield", "co_return", "struct", "union", "enum",
        "class", "typename", "template", "operator", "else", "do", NULL,
    };
    for (unsigned i = 0; words[i]; i++) {
        if (ml_word_is(w, n, words[i])) return true;
    }
    return false;
}

// Type names that cannot stand alone as an expression argument (`FIELD_LIST(uint8_t)`).
static bool ml_type_word(const char *w, unsigned n) {
    static const char *const words[] = {
        "bool", "char", "int", "float", "double", "void", "short", "long", "signed", "unsigned",
        "size_t", "ssize_t", "ptrdiff_t", "intptr_t", "uintptr_t", "charptr_t", "nullptr_t", "max_align_t",
        "int8_t", "int16_t", "int32_t", "int64_t", "uint8_t", "uint16_t", "uint32_t", "uint64_t",
        "char8_t", "char16_t", "char32_t", "wchar_t", "auto", NULL,
    };
    for (unsigned i = 0; words[i]; i++) {
        if (ml_word_is(w, n, words[i])) return true;
    }
    return false;
}

// Two words in a row that no argument reading of the grammar accepts. C reads type arguments
// (`int`, `unsigned char`, `struct s *`) itself, so there only a qualifier or a type keyword
// before another word counts (`const T`, `int x`); C++ reads none of them.
static bool ml_odd_pair(const char *w, unsigned n, bool cpp) {
    if (ml_prefix_word(w, n)) return false;
    if (cpp) return true;
    if (ml_word_is(w, n, "const") || ml_word_is(w, n, "volatile") || ml_word_is(w, n, "restrict")) return true;
    if (ml_word_is(w, n, "unsigned") || ml_word_is(w, n, "signed") || ml_word_is(w, n, "long") ||
        ml_word_is(w, n, "short")) {
        return false;
    }
    return ml_type_word(w, n);
}

static bool ml_qualifier_word(const char *w, unsigned n) {
    return ml_word_is(w, n, "const") || ml_word_is(w, n, "volatile") || ml_word_is(w, n, "restrict") ||
           ml_word_is(w, n, "constexpr") || ml_word_is(w, n, "static") || ml_word_is(w, n, "mutable");
}

static bool ml_tag_word(const char *w, unsigned n) {
    return ml_word_is(w, n, "struct") || ml_word_is(w, n, "union") || ml_word_is(w, n, "enum");
}

// Skip the rest of a raw string literal `R"delim( ... )delim"`; the lookahead is its `"`.
static bool ml_skip_raw_string(TSLexer *lexer) {
    char delimiter[16];
    unsigned length = 0;
    ml_advance(lexer);
    while (lexer->lookahead != '(') {
        if (lexer->eof(lexer) || length == sizeof delimiter || lexer->lookahead == '\n') return false;
        delimiter[length++] = (char)lexer->lookahead;
        ml_advance(lexer);
    }
    ml_advance(lexer);
    for (;;) {
        if (lexer->eof(lexer)) return false;
        if (lexer->lookahead != ')') {
            ml_advance(lexer);
            continue;
        }
        ml_advance(lexer);
        unsigned i = 0;
        while (i < length && lexer->lookahead == delimiter[i]) {
            ml_advance(lexer);
            i++;
        }
        if (i == length && lexer->lookahead == '"') {
            ml_advance(lexer);
            return true;
        }
    }
}

// Skip a balanced `( ... )` (the lookahead is `(`), with strings, characters and comments. When
// `odd` is given, it is set if the arguments cannot all be expressions: two words in a row
// (`const T`, `int x READ x`, see ml_odd_pair), a `*` / `&` closing an argument that does not
// start with `struct` / `union` / `enum` (`void*,`), or, in C++, an argument that is a lone type
// name (`uint8_t`) or a type of several keywords (`unsigned char`), which no expression is.
static bool ml_skip_parens(TSLexer *lexer, bool *odd, bool cpp, bool *strict) {
    unsigned depth = 0;
    unsigned budget = 1 << 14;
    char word[16];
    unsigned word_length = 0;
    bool after_word = false, after_space = false, after_star = false;
    unsigned argument_tokens = 0;
    bool argument_type = false, argument_tag = false, argument_type_word = false, pending_strict = false;
    bool argument_type_words = true;
    while (budget-- > 0) {
        if (lexer->eof(lexer)) return false;
        int32_t c = lexer->lookahead;
        if (ml_is_word(c)) {
            if (after_word && after_space && odd && ml_odd_pair(word, word_length, cpp)) *odd = true;
            if (after_word && after_space && strict && depth == 1 && !ml_prefix_word(word, word_length) &&
                !ml_type_word(word, word_length) && !ml_qualifier_word(word, word_length)) {
                // the second word is checked once it is read
                pending_strict = true;
            }
            word_length = 0;
            bool number = ml_is_digit(c);
            while (ml_is_word(lexer->lookahead) || (number && lexer->lookahead == '.')) {
                if (word_length < sizeof word) word[word_length] = (char)lexer->lookahead;
                word_length++;
                ml_advance(lexer);
            }
            if (word_length > sizeof word) word_length = sizeof word;
            if (pending_strict && !ml_type_word(word, word_length) && !ml_qualifier_word(word, word_length)) {
                *strict = true;
            }
            pending_strict = false;
            if (lexer->lookahead == '"' && word_length > 0 && word[word_length - 1] == 'R' && word_length <= 3) {
                // a raw string literal: `R"(...)"`, `u8R"x(...)x"`
                if (!ml_skip_raw_string(lexer)) return false;
                if (depth == 1) argument_tokens++;
                after_word = false;
                after_space = false;
                after_star = false;
                continue;
            }
            if (depth == 1) {
                if (argument_tokens == 0) {
                    argument_type_word = ml_type_word(word, word_length);
                    argument_type = cpp && argument_type_word;
                    argument_tag = ml_tag_word(word, word_length);
                }
                if (!ml_type_word(word, word_length)) argument_type_words = false;
                argument_tokens++;
            }
            after_word = !number;
            after_space = false;
            after_star = false;
            continue;
        }
        if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
            after_space = true;
            ml_advance(lexer);
            continue;
        }
        if ((c == ',' || c == ')') && depth == 1) {
            if (after_star && !argument_tag && odd) *odd = true;
            if (argument_tokens == 1 && argument_type && odd) *odd = true;
            if (after_star && !argument_tag && strict) *strict = true;
            if (argument_tokens == 1 && argument_type_word && cpp && strict) *strict = true;
            if (argument_tokens > 1 && argument_type_words && cpp && strict) *strict = true;
            argument_tokens = 0;
            argument_type_words = true;
            argument_type = false;
            argument_type_word = false;
            argument_tag = false;
        } else if (depth >= 1) {
            if (depth == 1) {
                argument_tokens++;
                argument_type_words = false;
            }
        }
        after_star = (c == '*' || c == '&') && (after_word || after_star);
        after_word = false;
        after_space = false;
        if (c == '(') {
            depth++;
            ml_advance(lexer);
        } else if (c == ')') {
            ml_advance(lexer);
            if (--depth == 0) return true;
        } else if (c == '"' || c == '\'') {
            if (!ml_skip_quoted(lexer)) return false;
        } else if (c == '/') {
            ml_advance(lexer);
            if (lexer->lookahead == '/') {
                while (!lexer->eof(lexer) && lexer->lookahead != '\n') ml_advance(lexer);
            } else if (lexer->lookahead == '*') {
                ml_advance(lexer);
                for (;;) {
                    if (lexer->eof(lexer)) return false;
                    if (lexer->lookahead == '*') {
                        ml_advance(lexer);
                        if (lexer->lookahead == '/') { ml_advance(lexer); break; }
                    } else {
                        ml_advance(lexer);
                    }
                }
            }
        } else if (c == ';' || c == '{' || c == '}' || c == '#') {
            // a statement or a block inside: not a plain macro argument list
            return false;
        } else {
            ml_advance(lexer);
        }
    }
    return false;
}

// Skip blank lines and comment lines; the lookahead is then the first character of the next item.
static bool ml_skip_to_next_item(TSLexer *lexer) {
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v') {
            ml_advance(lexer);
        } else if (c == '/') {
            ml_advance(lexer);
            if (lexer->lookahead == '/') {
                while (!lexer->eof(lexer) && lexer->lookahead != '\n') ml_advance(lexer);
            } else if (lexer->lookahead == '*') {
                ml_advance(lexer);
                for (;;) {
                    if (lexer->eof(lexer)) return true;
                    if (lexer->lookahead == '*') {
                        ml_advance(lexer);
                        if (lexer->lookahead == '/') { ml_advance(lexer); break; }
                    } else {
                        ml_advance(lexer);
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

// Words that start an item no macro annotation stands before: a statement, an access label.
static bool ml_item_word(const char *w, unsigned n) {
    static const char *const words[] = {
        "return", "if", "for", "while", "switch", "do", "break", "continue", "goto", "case", "default",
        "using", "namespace", "template", "friend", "static_assert", "_Static_assert", "public",
        "private", "protected", "signals", "slots", "else", "try", "throw", "co_return", NULL,
    };
    for (unsigned i = 0; words[i]; i++) {
        if (ml_word_is(w, n, words[i])) return true;
    }
    return false;
}

// Words that start a declaration an annotation macro may stand before (`EIGEN_DEVICE_FUNC` /
// `static ...`). A macro line is accepted before them only when it has arguments
// (`DECLARE_ASN1_FUNCTIONS(T)`) or names a scope (`U_NAMESPACE_BEGIN`, `U_CDECL_END`).
static bool ml_declaration_word(const char *w, unsigned n) {
    static const char *const words[] = {
        "struct", "union", "enum", "class", "static", "extern", "typedef", NULL,
    };
    for (unsigned i = 0; words[i]; i++) {
        if (ml_word_is(w, n, words[i])) return true;
    }
    return false;
}

// `w` contains `part`.
static bool ml_contains(const char *w, unsigned n, const char *part) {
    for (unsigned i = 0; i < n; i++) {
        unsigned j = 0;
        while (part[j] && i + j < n && w[i + j] == part[j]) j++;
        if (!part[j]) return true;
    }
    return false;
}

// An upper-case name that opens or closes a scope: `U_NAMESPACE_BEGIN`, `G_END_DECLS`.
static bool ml_scope_name(const char *w, unsigned n) {
    return ml_contains(w, n, "BEGIN") || ml_contains(w, n, "END_") || ml_contains(w, n, "NAMESPACE") ||
           (n >= 4 && ml_word_is(w + n - 4, 4, "_END"));
}

static int ml_scan_line_rest(TSLexer *lexer, unsigned depth, bool scope_name, bool statement, bool cpp);

// Read a word into `word` (truncated); returns its length and whether it is an upper-case name.
static unsigned ml_read_word(TSLexer *lexer, char *word, unsigned size, bool *upper) {
    unsigned n = 0;
    *upper = ml_is_upper(lexer->lookahead);
    while (ml_is_word(lexer->lookahead)) {
        int32_t c = lexer->lookahead;
        if (!(ml_is_upper(c) || ml_is_digit(c) || c == '_')) *upper = false;
        if (n < size) word[n] = (char)c;
        n++;
        ml_advance(lexer);
    }
    if (n < 3) *upper = false;
    return n;
}

// The lookahead is the first character of the item after a macro line. Accept only an item the
// macro cannot be part of: the end of the body or file, a directive, `[[`, `~`, a statement or
// access keyword, another macro line, or an expression statement on a name (`x = 1;`, `p->f();`).
static bool ml_next_item_ok(TSLexer *lexer, unsigned depth, bool before_declaration) {
    if (lexer->eof(lexer)) return true;
    int32_t c = lexer->lookahead;
    if (c == '}' || c == '#' || c == '~') return true;
    if (c == '[') {
        ml_advance(lexer);
        return lexer->lookahead == '[';
    }
    if (!(ml_is_upper(c) || (c >= 'a' && c <= 'z') || c == '_')) return false;
    char word[48];
    bool upper;
    unsigned n = ml_read_word(lexer, word, sizeof word, &upper);
    if (n <= sizeof word && ml_item_word(word, n)) return true;
    if (n <= sizeof word && ml_declaration_word(word, n)) return before_declaration;
    while (ml_is_hspace(lexer->lookahead)) ml_advance(lexer);
    c = lexer->lookahead;
    if (upper && (c == '(' || c == '\n' || c == '\r' || c == '/' || c == '\\')) {
        return depth < 4 &&
               ml_scan_line_rest(lexer, depth + 1, n <= sizeof word && ml_scope_name(word, n), false, false) != 0;
    }
    if (c == '.') return true;
    if (c == '=') {
        ml_advance(lexer);
        return lexer->lookahead != '=';
    }
    if (c == '-') {
        ml_advance(lexer);
        return lexer->lookahead == '>' || lexer->lookahead == '-' || lexer->lookahead == '=';
    }
    if (c == '+') {
        ml_advance(lexer);
        return lexer->lookahead == '+' || lexer->lookahead == '=';
    }
    if (c == '|' || c == '^' || c == '%' || c == '/') {
        ml_advance(lexer);
        return lexer->lookahead == '=';
    }
    return false;
}

// The rest of a macro line after its name. Returns 0 if it is not one, 1 for a bare name, 2 for a
// name with arguments, 3 for `NAME(args);` whose arguments plainly cannot be expressions (a lone
// type name, a `*` / `&` closing an argument, two plain names in a row outside nested parentheses,
// in C++ a type of several keywords, `unsigned char`;
// only when `statement` is set: where a statement or a file-level item, not a member, starts).
static int ml_scan_line_rest(TSLexer *lexer, unsigned depth, bool scope_name, bool statement, bool cpp) {
    if (!ml_skip_hspace(lexer)) return 0;
    int result = 1;
    if (lexer->lookahead == '(') {
        bool strict = false;
        if (!ml_skip_parens(lexer, NULL, cpp, &strict)) return 0;
        result = 2;
        if (!ml_skip_hspace(lexer)) return 0;
        if (lexer->lookahead == ';') return statement && strict && depth == 0 ? 3 : 0;
    }
    if (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') return 0;
    if (!ml_skip_to_next_item(lexer)) return 0;
    return ml_next_item_ok(lexer, depth, result == 2 || scope_name) ? result : 0;
}

// result: see ml_scan_line_rest
// Skip the blanks and newlines before a token. Returns how many were skipped; `*newline` is set
// when one of them was a newline.
static uint32_t ml_skip_blanks(TSLexer *lexer, bool *newline) {
    uint32_t skipped = 0;
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\n' ||
           lexer->lookahead == '\r' || lexer->lookahead == '\f' || lexer->lookahead == '\v') {
        if (lexer->lookahead == '\n') *newline = true;
        skipped++;
        lexer->advance(lexer, true);
    }
    return skipped;
}

// Whether the lookahead starts its line, `skipped` blanks after the previous token: a directive's
// own newline may already be consumed, so count from the column.
static bool ml_line_start(TSLexer *lexer, bool newline, uint32_t skipped) {
    return newline || lexer->get_column(lexer) == skipped;
}

// After ml_skip_blanks.
static int ml_scan(TSLexer *lexer, bool statement, bool cpp, bool newline, uint32_t skipped) {
    if (!ml_is_upper(lexer->lookahead)) return 0;
    // the macro must start its line (only indentation before it): `UBool NAME(UErrorCode err);` is a
    // declaration.
    if (!ml_line_start(lexer, newline, skipped)) return 0;
    char word[48];
    bool upper;
    unsigned n = ml_read_word(lexer, word, sizeof word, &upper);
    if (!upper) return 0;
    lexer->mark_end(lexer);
    return ml_scan_line_rest(lexer, 0, n <= sizeof word && ml_scope_name(word, n), statement, cpp);
}

// The arguments of a macro line, as one token, when they cannot all be read as expressions.
static bool ml_scan_arguments(TSLexer *lexer, bool cpp) {
    while (ml_is_hspace(lexer->lookahead)) lexer->advance(lexer, true);
    if (lexer->lookahead != '(') return false;
    bool odd = false;
    if (!ml_skip_parens(lexer, &odd, cpp, NULL)) return false;
    lexer->mark_end(lexer);
    return odd;
}

// The arguments of a `NAME( ... );` macro statement (see ml_scan_line_rest), always one token.
static bool ml_scan_statement_arguments(TSLexer *lexer) {
    while (ml_is_hspace(lexer->lookahead)) lexer->advance(lexer, true);
    if (lexer->lookahead != '(') return false;
    if (!ml_skip_parens(lexer, NULL, false, NULL)) return false;
    lexer->mark_end(lexer);
    return true;
}

#endif // TREE_SITTER_MACRO_LINE_H_
