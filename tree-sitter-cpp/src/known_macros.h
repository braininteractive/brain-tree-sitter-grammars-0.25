// fork: well-known macros, recognised by name. Shared by the C and C++ scanners.
//
// The grammar already reads most annotation macros (`__init`, `V8_EXPORT_PRIVATE`, `WINAPI`) by
// their shape, as a `macro_modifier`, a type or a macro line, and every place where it does keeps
// that reading: only the forms it cannot take at all are recognised here, so a file that parses
// without them parses to the same tree with them.
//  - an annotation that takes arguments, inside a declaration: `static __printf(1, 2) void f(...)`,
//    `u8 __aligned(8) buf[16]`, `} __aligned(4) s_t;` (its arguments are literals or expressions,
//    never parameter declarations). Not at the start of a line, where the grammar reads
//    `__printf(1, 2)` as a call before the declaration.
//  - Qt's access words in a class body: `signals:`, `public slots:`, `Q_SIGNALS:`, `private Q_SLOTS:`.
//  - gMock's `MOCK_METHOD(int, F, (int a, int b), (const, override));` in a class body, when an
//    argument cannot be a parameter: a parenthesized argument that is empty or holds more than one
//    word, or a return type with `::`, `<`, `*` or `&`.
//  - Linux's `SYSCALL_DEFINE0` ... `SYSCALL_DEFINE6` and `COMPAT_SYSCALL_DEFINE0` ... at the start of a
//    line, which expand to a function's type, name and parameters (C only: tree-sitter-cpp reads
//    `NAME(...) {` as a constructor-like definition).
//  - in C++, OpenSSL's macros that expand to a type, where a type may start: `STACK_OF(X509) *chain`,
//    `typedef LHASH_OF(CONF_VALUE) CONF_VALUES;` (C++ reads `F(T) *x` as a call or a declarator, and
//    takes `NAME(type)` by its shape only after a qualifier or a storage class).

#ifndef TREE_SITTER_KNOWN_MACROS_H_
#define TREE_SITTER_KNOWN_MACROS_H_

#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

// Every scan below reads at most this many characters past the name, so a scanner call stays bounded.
#define KM_BUDGET 4096

static const char *const KM_ANNOTATIONS_WITH_ARGUMENTS[] = {
    "__printf",  "__scanf",      "__aligned",    "__section",        "__acquires",       "__releases",
    "__must_hold", "__counted_by", "__alloc_size", "__assume_aligned", "__cond_acquires", NULL,
};

static bool km_in(const char *const *list, const char *w) {
    for (; *list; list++) {
        if (strcmp(*list, w) == 0) return true;
    }
    return false;
}

static inline bool km_is_word(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static inline void km_skip_hspace(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
}

// Reads a word; false if it does not fit in `size` bytes (then it is no known name).
static bool km_read_word(TSLexer *lexer, char *w, unsigned size) {
    unsigned n = 0;
    bool fits = true;
    while (km_is_word(lexer->lookahead)) {
        if (n + 1 < size) w[n++] = (char)lexer->lookahead;
        else fits = false;
        lexer->advance(lexer, false);
    }
    w[n] = 0;
    return fits && n > 0;
}

static inline void km_skip_space(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\n' || lexer->lookahead == '\r') {
        lexer->advance(lexer, false);
    }
}

// Skips a parenthesized group (the lookahead is `(`); false at the end of the file. `single` tells
// whether it held a single name, `(PAGE_SIZE)`.
static bool km_skip_parens(TSLexer *lexer, bool *single) {
    unsigned depth = 0, words = 0, budget = KM_BUDGET;
    bool other = false, word = false;
    do {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || budget-- == 0) return false;
        if (km_is_word(c)) {
            if (!word && (c < '0' || c > '9')) words++;
            else if (!word) other = true;
            word = true;
        } else {
            word = false;
            if (c == '(') depth++;
            else if (c == ')') depth--;
            if (depth > 1 || (c != '(' && c != ')' && c != ' ' && c != '\t')) other = true;
        }
        lexer->advance(lexer, false);
    } while (depth > 0);
    *single = words == 1 && !other;
    return true;
}

// An annotation that takes arguments, followed by them and then by what can only be a type or a
// declarator: the token is the name only. Not when its arguments are a single name, which the
// grammar can read as a type (`static __aligned(PAGE_SIZE) u8 buf[64]`), nor when names and then
// `;`, `=` or `,` follow, which the grammar can read as annotations after a declarator
// (`} __packed __aligned(4) req;`, `int x __aligned(8);`).
static bool km_scan_annotation(TSLexer *lexer) {
    char w[24];
    bool single;
    if (!km_read_word(lexer, w, sizeof w) || !km_in(KM_ANNOTATIONS_WITH_ARGUMENTS, w)) return false;
    lexer->mark_end(lexer);
    km_skip_hspace(lexer);
    if (lexer->lookahead != '(' || !km_skip_parens(lexer, &single) || single) return false;
    for (unsigned words = 0; words < 8; words++) {
        km_skip_space(lexer);
        int32_t c = lexer->lookahead;
        if (c == '*' || c == '(' || c == '[') return true;
        if (!km_is_word(c) || (c >= '0' && c <= '9')) return false;
        char next[16];
        km_read_word(lexer, next, sizeof next);
        if (strncmp(next, "__attribute", 11) == 0) return false;
        km_skip_hspace(lexer);
        if (lexer->lookahead == '(') {
            // `report(...)`: a function declarator; `__cold(...)`: another annotation
            if (strncmp(next, "__", 2) != 0) return true;
            if (!km_skip_parens(lexer, &single)) return false;
        }
    }
    return false;
}

// `signals` / `slots` / `Q_SIGNALS` / `Q_SLOTS` followed by `:` (not `::`).
static inline bool km_qt_access_word(TSLexer *lexer, const char *w) {
    if (strcmp(w, "signals") != 0 && strcmp(w, "slots") != 0 && strcmp(w, "Q_SIGNALS") != 0 &&
        strcmp(w, "Q_SLOTS") != 0) {
        return false;
    }
    lexer->mark_end(lexer);
    km_skip_hspace(lexer);
    if (lexer->lookahead != ':') return false;
    lexer->advance(lexer, false);
    return lexer->lookahead != ':';
}

// After `MOCK_METHOD`: whether its arguments (up to the closing parenthesis) hold one that cannot
// be a parameter (see the top of this file). The token is the name only.
static inline bool km_mock_method(TSLexer *lexer) {
    lexer->mark_end(lexer);
    km_skip_hspace(lexer);
    if (lexer->lookahead != '(') return false;
    lexer->advance(lexer, false);
    unsigned depth = 1, argument = 0, words = 0, budget = KM_BUDGET;
    bool word = false, in_group = false, claim = false;
    char w[16];
    unsigned n = 0;
    while (depth > 0) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || budget-- == 0 || c == ';' || c == '{' || c == '}') return false;
        if (km_is_word(c)) {
            if (!word) {
                word = true;
                words++;
                n = 0;
            }
            if (n + 1 < sizeof w) w[n++] = (char)c;
            lexer->advance(lexer, false);
            continue;
        }
        if (word && in_group && depth == 2) {
            w[n] = 0;
            // `(noexcept)` is no parameter either
            if (strcmp(w, "noexcept") == 0) claim = true;
        }
        word = false;
        if (c == '(') {
            depth++;
            if (depth == 2) {
                in_group = true;
                words = 0;
            }
        } else if (c == ')') {
            // `()` is no parameter either
            if (depth == 2 && in_group && words != 1) claim = true;
            depth--;
        } else if (c == ',') {
            if (depth == 1) {
                argument++;
                in_group = false;
            } else if (depth == 2 && in_group) {
                claim = true;
            }
        } else if (depth == 1 && argument == 0 && (c == ':' || c == '<' || c == '*' || c == '&')) {
            claim = true;
        } else if (depth == 2 && in_group && c != ' ' && c != '\t' && c != '\n' && c != '\r') {
            // `(const Foo&)`, `(Foo*)`, `(std::string)`: not a single word
            claim = true;
        }
        lexer->advance(lexer, false);
    }
    return claim;
}

// `STACK_OF` / `LHASH_OF` followed by `(` (the word has been read and the token's end marked).
static inline bool km_type_macro(TSLexer *lexer, const char *w) {
    if (strcmp(w, "STACK_OF") != 0 && strcmp(w, "LHASH_OF") != 0) return false;
    km_skip_hspace(lexer);
    return lexer->lookahead == '(';
}

// `SYSCALL_DEFINE<n>` / `COMPAT_SYSCALL_DEFINE<n>` (n = 0 to 6) followed by `(` (the word has been
// read and the token's end marked).
static inline bool km_function_macro(TSLexer *lexer, const char *w) {
    const char *name = strncmp(w, "COMPAT_", 7) == 0 ? w + 7 : w;
    if (strncmp(name, "SYSCALL_DEFINE", 14) != 0 || name[14] < '0' || name[14] > '6' || name[15] != 0) {
        return false;
    }
    km_skip_hspace(lexer);
    return lexer->lookahead == '(';
}

#endif // TREE_SITTER_KNOWN_MACROS_H_
