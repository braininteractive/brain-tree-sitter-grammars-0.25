// fork: conditional groups read with their first branch active. Shared by the C and C++ scanners.
//
// Where the grammar cannot take a structural `preproc_if` / `preproc_ifdef` (`#if X` / `b_(x),` /
// `#endif` in an initializer list, half a parameter list or an expression), the group is read as
// the compiler reads it with its first branch active: `preproc_if_directive` (the `#if` line),
// the first branch as ordinary code, then `preproc_inactive_branch` (`#elif` / `#else` with the
// rest of the group, to the end of its `#endif` line) or `preproc_endif_directive`, all extras.
// Wherever a structural group is valid (the grammar's marker tokens say where), the directive is
// left to the grammar, as upstream lexes it, unless the group, read ahead to its `#endif`, cannot
// be one: a branch that closes a bracket it did not open or leaves one open (`} else if (y) {`),
// starts or ends with `else`, ends a statement head (`if (x)`), a declaration (`const`, `char *`,
// `__attribute__((unused))`, `extern "C"`) or an expression (`i =`), or a first branch that ends a
// function head whose body follows the `#endif`, an expression that goes on after it, or an `if`
// whose `else` follows it. The two halves of the C++ guard (`extern "C" {`, and a lone `}` under a
// condition that names `__cplusplus`, or with no `#else` while no block that a group read with its
// first branch active opened is still open) are left to the grammar, and so are include guards and
// `#if 0`. Every group inside a group read with its first branch active is read so too: the
// scanner state is the number of such open groups, and their `#elif` / `#else` / `#endif` are
// theirs wherever their branch ends, with the number of blocks their first branches left open
// (`#if X` / `if (p) {` / `#endif` ... `#if X` / `}` / `#endif`).

#ifndef TREE_SITTER_PREPROC_H_
#define TREE_SITTER_PREPROC_H_

#include "tree_sitter/parser.h"

#include <stdint.h>

typedef enum { PP_OTHER, PP_IF, PP_IFDEF, PP_IFNDEF, PP_ELIF, PP_ELSE, PP_ENDIF, PP_DEFINE } PPKind;

static inline void pp_advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline bool pp_is_space(int32_t c) { return c == ' ' || c == '\t' || c == '\f' || c == '\v' || c == '\r'; }

static inline bool pp_is_word(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '$' ||
           c > 0x7f;
}

static bool pp_name_is(const char *w, unsigned n, const char *name) {
    unsigned i = 0;
    for (; i < n; i++) {
        if (name[i] != w[i]) return false;
    }
    return name[i] == 0;
}

// The names of the conditional directives, the only ones pp_read_directive_name tells apart.
static const char *const PP_CONDITIONAL_NAMES[] = {
    "if", "ifdef", "ifndef", "elif", "elifdef", "elifndef", "else", "endif", NULL,
};

// Whether the `n` characters of `w` begin the name of a conditional directive.
static bool pp_conditional_prefix(const char *w, unsigned n) {
    for (const char *const *name = PP_CONDITIONAL_NAMES; *name; name++) {
        unsigned i = 0;
        while (i < n && (*name)[i] == w[i]) i++;
        if (i == n) return true;
    }
    return false;
}

// At `#`: the kind of a conditional directive, its name consumed with the `#` and the blanks
// before it. Any other directive is PP_OTHER, its name read only as far as it differs from every
// conditional directive's (`#define`, `#include` and `#pragma` lines are the most frequent ones).
static PPKind pp_read_directive_name(TSLexer *lexer) {
    pp_advance(lexer);
    while (pp_is_space(lexer->lookahead)) pp_advance(lexer);
    char name[8];
    unsigned n = 0;
    while (pp_is_word(lexer->lookahead)) {
        if (n == sizeof name) return PP_OTHER;
        name[n] = (char)lexer->lookahead;
        if (!pp_conditional_prefix(name, n + 1)) return PP_OTHER;
        n++;
        pp_advance(lexer);
    }
    if (pp_name_is(name, n, "if")) return PP_IF;
    if (pp_name_is(name, n, "ifdef")) return PP_IFDEF;
    if (pp_name_is(name, n, "ifndef")) return PP_IFNDEF;
    if (pp_name_is(name, n, "elif") || pp_name_is(name, n, "elifdef") || pp_name_is(name, n, "elifndef")) {
        return PP_ELIF;
    }
    if (pp_name_is(name, n, "else")) return PP_ELSE;
    if (pp_name_is(name, n, "endif")) return PP_ENDIF;
    return PP_OTHER;
}

// Whether the characters of a directive line spell `cplusplus` (`__cplusplus`), one at a time.
static bool pp_match_cplusplus(unsigned *matched, int32_t c) {
    static const char pattern[] = "cplusplus";
    if (c == pattern[*matched]) {
        if (++*matched == sizeof pattern - 1) {
            *matched = 0;
            return true;
        }
        return false;
    }
    *matched = c == 'c' ? 1 : 0;
    return false;
}

// The rest of a directive line, `\` continuations included, up to its last character outside a
// comment: a comment that ends the line is left to the grammar. The newline is not consumed.
// Whether the line names `__cplusplus`.
static bool pp_skip_line_rest(TSLexer *lexer) {
    unsigned matched = 0;
    bool cplusplus = false;
    lexer->mark_end(lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        int32_t c = lexer->lookahead;
        pp_advance(lexer);
        if (pp_match_cplusplus(&matched, c)) cplusplus = true;
        if (c == '\\') {
            if (lexer->lookahead == '\r') pp_advance(lexer);
            if (lexer->lookahead == '\n') pp_advance(lexer);
            lexer->mark_end(lexer);
        } else if (c == '/' && lexer->lookahead == '/') {
            // (read to the newline, so that a read-ahead starts on the next line)
            while (!lexer->eof(lexer) && lexer->lookahead != '\n') pp_advance(lexer);
            return cplusplus;
        } else if (c == '/' && lexer->lookahead == '*') {
            pp_advance(lexer);
            while (!lexer->eof(lexer)) {
                int32_t d = lexer->lookahead;
                pp_advance(lexer);
                if (d == '*' && lexer->lookahead == '/') {
                    pp_advance(lexer);
                    break;
                }
            }
        } else if (!pp_is_space(c)) {
            lexer->mark_end(lexer);
        }
    }
    return cplusplus;
}

// After `#elif` / `#else`: the rest of the group, to the end of the line of the `#endif` that
// closes it. Block comments are skipped, so a directive inside one does not count.
static void pp_skip_inactive(TSLexer *lexer) {
    unsigned nested = 0;
    bool line_start = false;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '\n') {
            line_start = true;
            pp_advance(lexer);
            continue;
        }
        if (pp_is_space(c)) {
            pp_advance(lexer);
            continue;
        }
        if (c == '/') {
            pp_advance(lexer);
            if (lexer->lookahead == '*') {
                pp_advance(lexer);
                while (!lexer->eof(lexer)) {
                    int32_t d = lexer->lookahead;
                    pp_advance(lexer);
                    if (d == '*' && lexer->lookahead == '/') {
                        pp_advance(lexer);
                        break;
                    }
                }
            } else if (lexer->lookahead == '/') {
                while (!lexer->eof(lexer) && lexer->lookahead != '\n') pp_advance(lexer);
            }
            line_start = false;
            continue;
        }
        if (c == '#' && line_start) {
            PPKind kind = pp_read_directive_name(lexer);
            if (kind == PP_IF || kind == PP_IFDEF || kind == PP_IFNDEF) {
                nested++;
            } else if (kind == PP_ENDIF) {
                if (nested == 0) {
                    pp_skip_line_rest(lexer);
                    return;
                }
                nested--;
            }
            line_start = false;
            continue;
        }
        line_start = false;
        pp_advance(lexer);
    }
    lexer->mark_end(lexer);
}

typedef struct {
    uint16_t group_start, group_open, if_directive, inactive_branch, endif_directive;
} PPSymbols;

// The scanner state: the open groups read with their first branch active, and the blocks that the
// first branches of such groups opened and no lone `}` group has closed yet.
typedef struct {
    uint8_t depth, open_blocks;
} PPState;

// The read-ahead of pp_group_splits: it never marks the token's end, and stops after
// PP_LOOKAHEAD_LIMIT characters, leaving a longer group to the grammar, so that the groups of a
// long file are not each read again by the groups around them.
#define PP_LOOKAHEAD_LIMIT (1 << 12)
#define PP_LOOKAHEAD_DEPTH 16

typedef struct {
    TSLexer *lexer;
    unsigned budget;
} PPLook;

static inline bool pp_look_advance(PPLook *look) {
    if (look->budget == 0 || look->lexer->eof(look->lexer)) return false;
    look->budget--;
    look->lexer->advance(look->lexer, false);
    return true;
}

// After `/*`: to the end of the comment.
static void pp_look_comment(PPLook *look) {
    for (;;) {
        int32_t d = look->lexer->lookahead;
        if (!pp_look_advance(look)) return;
        if (d == '*' && look->lexer->lookahead == '/') {
            pp_look_advance(look);
            return;
        }
    }
}

// The rest of a directive line, `\` continuations and block comments included. Whether the line
// names `__cplusplus`.
static bool pp_look_line_rest(PPLook *look) {
    TSLexer *lexer = look->lexer;
    unsigned matched = 0;
    bool cplusplus = false;
    while (lexer->lookahead != '\n') {
        int32_t c = lexer->lookahead;
        if (!pp_look_advance(look)) break;
        if (pp_match_cplusplus(&matched, c)) cplusplus = true;
        if (c == '\\' && lexer->lookahead == '\r') pp_look_advance(look);
        if (c == '\\' && lexer->lookahead == '\n') {
            pp_look_advance(look);
        } else if (c == '/' && lexer->lookahead == '*') {
            pp_look_advance(look);
            pp_look_comment(look);
        }
    }
    return cplusplus;
}

// Blanks, newlines and comments.
static void pp_look_blanks(PPLook *look) {
    TSLexer *lexer = look->lexer;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (pp_is_space(c) || c == '\n') {
            if (!pp_look_advance(look)) return;
        } else if (c == '/') {
            if (!pp_look_advance(look)) return;
            if (lexer->lookahead == '*') {
                pp_look_advance(look);
                pp_look_comment(look);
            } else if (lexer->lookahead == '/') {
                while (lexer->lookahead != '\n' && pp_look_advance(look)) {}
            } else {
                return;
            }
        } else {
            return;
        }
    }
}

// A token of the read-ahead: a punctuation character stands for itself, a word or a literal for
// the negation of its kind.
typedef enum {
    PT_OTHER = 1,
    PT_ELSE,
    PT_MODIFIER,
    PT_STATEMENT_HEAD,
    PT_ATTRIBUTE,
    PT_EXTERN,
    PT_STRING,
} PPTokenKind;

static PPTokenKind pp_word_kind(const char *w, unsigned n) {
    // the keywords that a declaration goes on after
    static const char *const modifiers[] = {
        "const",    "volatile",  "restrict",  "__restrict", "__restrict__", "static", "inline",    "__inline",
        "__inline__", "register", "_Thread_local", "thread_local", "__thread", "_Noreturn", "constexpr", "virtual",
        "explicit", "friend",    "unsigned",  "signed",     "long",         "short",  "int",       "char",
        "void",     "float",     "double",    "_Bool",      "bool",         "struct", "union",     "enum",
        "class",    NULL,
    };
    if (pp_name_is(w, n, "else")) return PT_ELSE;
    if (pp_name_is(w, n, "extern")) return PT_EXTERN;
    if (pp_name_is(w, n, "if") || pp_name_is(w, n, "while") || pp_name_is(w, n, "for") ||
        pp_name_is(w, n, "switch")) {
        return PT_STATEMENT_HEAD;
    }
    if (pp_name_is(w, n, "__attribute__") || pp_name_is(w, n, "__attribute") || pp_name_is(w, n, "__declspec") ||
        pp_name_is(w, n, "alignas") || pp_name_is(w, n, "_Alignas")) {
        return PT_ATTRIBUTE;
    }
    for (unsigned i = 0; modifiers[i]; i++) {
        if (pp_name_is(w, n, modifiers[i])) return PT_MODIFIER;
    }
    return PT_OTHER;
}

// One branch of a group read ahead, its tokens counted as the first-branch reading reads them.
typedef struct {
    int balance, min_balance, attribute_level;
    unsigned count;
    int32_t last;       // the last token
    int32_t lead[3];    // the first three tokens, for `extern "C" {` and `}`
    int32_t item_head;  // the first token after the last `;`, `{` or `}`
    bool bounded;       // whether a token follows a `;`, `{` or `}`
    bool attribute_closed;
    bool cplusplus;  // the condition of its group names `__cplusplus`
} PPBranch;

#define PP_EMPTY_BRANCH ((PPBranch){0, 0, -1, 0, 0, {0, 0, 0}, 0, false, false, false})

static inline bool pp_is_item_end(int32_t token) { return token == ';' || token == '{' || token == '}'; }

static void pp_branch_token(PPBranch *b, int32_t token) {
    if (b->count < 3) b->lead[b->count] = token;
    if (b->count == 0) {
        b->item_head = token;
    } else if (pp_is_item_end(b->last)) {
        b->item_head = token;
        b->bounded = true;
    }
    b->attribute_closed = false;
    if (token == '(' || token == '[' || token == '{') {
        if (token == '(' && b->last == -PT_ATTRIBUTE && b->attribute_level < 0) b->attribute_level = b->balance;
        b->balance++;
    } else if (token == ')' || token == ']' || token == '}') {
        b->balance--;
        if (b->balance < b->min_balance) b->min_balance = b->balance;
        if (token == ')' && b->balance == b->attribute_level) {
            b->attribute_closed = true;
            b->attribute_level = -1;
        }
    }
    b->last = token;
    b->count++;
}

// A branch that is half of the C++ guard, `extern "C" {`, or `}` (or `};`) under a condition that
// names `__cplusplus` or, with `lone_close`, under any condition, which the grammar takes as it is
// (otherwise a lone `}` closes a block that a group before opened, `#if X` / `if (p) {` / `#endif`
// ... `#if X` / `}` / `#endif`).
static bool pp_branch_is_guard_half(const PPBranch *b, bool lone_close) {
    bool extern_open = b->count == 3 && b->lead[0] == -PT_EXTERN && b->lead[1] == -PT_STRING && b->lead[2] == '{';
    bool close = b->lead[0] == '}' && (b->count == 1 || (b->count == 2 && b->lead[1] == ';'));
    return extern_open || (close && (b->cplusplus || lone_close));
}

// The first branch of a group inside, read after the tokens of the branch that holds it.
static void pp_branch_append(PPBranch *b, const PPBranch *inner) {
    if (inner->count == 0) return;
    for (unsigned i = 0; i < inner->count && b->count + i < 3; i++) b->lead[b->count + i] = inner->lead[i];
    bool boundary = b->count > 0 && pp_is_item_end(b->last);
    if (inner->bounded || boundary || b->count == 0) b->item_head = inner->item_head;
    b->bounded = b->bounded || boundary || inner->bounded;
    if (inner->min_balance + b->balance < b->min_balance) b->min_balance = inner->min_balance + b->balance;
    b->balance += inner->balance;
    b->last = inner->last;
    b->attribute_closed = inner->attribute_closed;
    b->count += inner->count;
}

// Whether a branch rules out a structural group. The C++ guard halves are left to the grammar.
static bool pp_branch_splits(const PPBranch *b, bool lone_close) {
    if (b->count == 0) return false;
    if (b->balance != 0 || b->min_balance < 0) return !pp_branch_is_guard_half(b, lone_close);
    if (b->lead[0] == -PT_ELSE || b->last == -PT_ELSE) return true;
    if (b->last == -PT_MODIFIER || b->last == -PT_EXTERN || b->attribute_closed) return true;
    // an operator, `i =`, `p = *` / `char *`, or a linkage that its declaration follows, `extern "C"`
    switch (b->last) {
        case '=': case '*': case '/': case '%': case '|': case '&': case '^': case '!': case '~': case '<':
        case '>': case '?': case '.':
            return true;
        default:
            break;
    }
    if (b->last == -PT_STRING && b->item_head == -PT_EXTERN) return true;
    // a statement head whose body follows, `if (x)` / `#endif` / `y();`
    return b->last == ')' && b->item_head == -PT_STATEMENT_HEAD;
}

// Whether a branch ends an operand, a name, literal, `)` or `]`, that an expression may go on from.
static bool pp_branch_ends_operand(const PPBranch *b) {
    return b->count > 0 && (b->last == -PT_OTHER || b->last == -PT_STRING || b->last == ')' || b->last == ']');
}

// Whether the token after a group's `#endif` continues an expression its first branch ends,
// `x = A` / `#else` / `x = B` / `#endif` / `| C;`: an operator that no statement or declaration
// starts with (or the `;` that ends it).
static bool pp_continues_expression(PPLook *look) {
    int32_t c = look->lexer->lookahead;
    if (c == '|' || c == '^' || c == '?' || c == '%' || c == '<' || c == '>' || c == '=' || c == ';') return true;
    if (c != '&' && c != '/') return false;
    pp_look_advance(look);
    int32_t d = look->lexer->lookahead;
    return c == '&' ? d == '&' : d != '/' && d != '*';
}

// After a group's `#endif`: whether an `else` follows, alone or first in the next group (or in a
// group that opens it), `if (x) { ... }` / `#endif` / `#ifdef B` / `#ifdef C` / `else { ... }`.
static bool pp_else_follows(PPLook *look) {
    TSLexer *lexer = look->lexer;
    for (unsigned groups = 0; lexer->lookahead == '#' && groups < 4; groups++) {
        if (!pp_look_advance(look)) return false;
        while (pp_is_space(lexer->lookahead) && pp_look_advance(look)) {}
        char name[7];
        unsigned n = 0;
        while (pp_is_word(lexer->lookahead) && n < sizeof name) {
            name[n++] = (char)lexer->lookahead;
            if (!pp_look_advance(look)) return false;
        }
        if (pp_is_word(lexer->lookahead)) return false;
        if (!pp_name_is(name, n, "if") && !pp_name_is(name, n, "ifdef") && !pp_name_is(name, n, "ifndef")) return false;
        pp_look_line_rest(look);
        pp_look_blanks(look);
    }
    char word[5];
    unsigned n = 0;
    while (pp_is_word(lexer->lookahead) && n < sizeof word) {
        word[n++] = (char)lexer->lookahead;
        if (!pp_look_advance(look)) break;
    }
    return n == 4 && pp_name_is(word, n, "else") && !pp_is_word(lexer->lookahead);
}

// After `#ifndef` / `#if`, on its line: the name an include guard tests, `#ifndef NAME`,
// `#if !defined(NAME)` (its length, 0 for any other condition). Stops after the name.
static unsigned pp_guard_name(TSLexer *lexer, PPKind kind, char *name, unsigned size) {
    while (pp_is_space(lexer->lookahead)) pp_advance(lexer);
    if (kind == PP_IF) {
        if (lexer->lookahead != '!') return 0;
        pp_advance(lexer);
        while (pp_is_space(lexer->lookahead)) pp_advance(lexer);
        for (const char *d = "defined"; *d; d++) {
            if (lexer->lookahead != *d) return 0;
            pp_advance(lexer);
        }
        while (pp_is_space(lexer->lookahead) || lexer->lookahead == '(') pp_advance(lexer);
    }
    unsigned n = 0;
    while (pp_is_word(lexer->lookahead)) {
        if (n == size) return 0;
        name[n++] = (char)lexer->lookahead;
        pp_advance(lexer);
    }
    return n;
}

// After `#if`: whether the condition is `0` alone (a comment may follow). Stops after the `0`.
static bool pp_condition_is_zero(TSLexer *lexer) {
    while (pp_is_space(lexer->lookahead)) pp_advance(lexer);
    if (lexer->lookahead != '0') return false;
    pp_advance(lexer);
    while (pp_is_space(lexer->lookahead)) pp_advance(lexer);
    return lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->lookahead == '/' || lexer->eof(lexer);
}

// After the `#if` line of a group where a structural group is valid: whether the group cannot be
// one (see the top of this file). An include guard (`guard`, `guard_length` > 0: `#define NAME`
// first in the group) is not read ahead: its first branch is the whole header. A lone `}` with no
// `#else` is the C++ guard's closing half under any condition when `lone_close` is set.
// `first_balance` is set to the brackets the first branch leaves open.
static bool pp_group_splits(TSLexer *lexer, bool cplusplus, const char *guard, unsigned guard_length,
                            bool lone_close, int *first_balance) {
    PPLook look = {lexer, PP_LOOKAHEAD_LIMIT};
    // the branch being read and, for each group open inside it, the first branch of that group (a
    // group's other branches are skipped); a guard half inside counts for nothing
    PPBranch branches[PP_LOOKAHEAD_DEPTH + 1];
    branches[0] = PP_EMPTY_BRANCH;
    branches[0].cplusplus = cplusplus;
    bool first_branch = true, first_ends_head = false, first_ends_operand = false, first_ends_name = false;
    unsigned nested = 0, skipping = 0;
    bool line_start = false;
    while (look.budget > 0 && !lexer->eof(lexer)) {
        PPBranch *branch = &branches[nested < PP_LOOKAHEAD_DEPTH ? nested : PP_LOOKAHEAD_DEPTH];
        int32_t c = lexer->lookahead;
        if (c == '\n') {
            line_start = true;
            pp_look_advance(&look);
            continue;
        }
        if (pp_is_space(c) || c == '\\') {
            pp_look_advance(&look);
            continue;
        }
        if (c == '/') {
            pp_look_advance(&look);
            if (lexer->lookahead == '*') {
                pp_look_advance(&look);
                pp_look_comment(&look);
                continue;
            }
            if (lexer->lookahead == '/') {
                while (lexer->lookahead != '\n' && pp_look_advance(&look)) {}
                continue;
            }
            line_start = false;
            if (!skipping) pp_branch_token(branch, '/');
            continue;
        }
        if (c == '#' && line_start) {
            pp_look_advance(&look);
            while (pp_is_space(lexer->lookahead) && pp_look_advance(&look)) {}
            char name[8];
            unsigned n = 0;
            while (pp_is_word(lexer->lookahead)) {
                if (n < sizeof name) name[n] = (char)lexer->lookahead;
                n++;
                if (!pp_look_advance(&look)) return false;
            }
            PPKind kind = PP_OTHER;
            if (n <= sizeof name) {
                if (pp_name_is(name, n, "if")) kind = PP_IF;
                else if (pp_name_is(name, n, "ifdef")) kind = PP_IFDEF;
                else if (pp_name_is(name, n, "ifndef")) kind = PP_IFNDEF;
                else if (pp_name_is(name, n, "elif") || pp_name_is(name, n, "elifdef") || pp_name_is(name, n, "elifndef")) kind = PP_ELIF;
                else if (pp_name_is(name, n, "else")) kind = PP_ELSE;
                else if (pp_name_is(name, n, "endif")) kind = PP_ENDIF;
                else if (pp_name_is(name, n, "define")) kind = PP_DEFINE;
            }
            if (kind == PP_DEFINE && guard_length > 0 && nested == 0 && first_branch && branch->count == 0) {
                // an include guard, `#ifndef NAME` / `#define NAME`
                while (pp_is_space(lexer->lookahead) && pp_look_advance(&look)) {}
                unsigned i = 0;
                while (i < guard_length && lexer->lookahead == guard[i] && pp_look_advance(&look)) i++;
                if (i == guard_length && !pp_is_word(lexer->lookahead)) return false;
            }
            bool names_cplusplus = pp_look_line_rest(&look);
            if (kind == PP_IF || kind == PP_IFDEF || kind == PP_IFNDEF) {
                nested++;
                if (nested <= PP_LOOKAHEAD_DEPTH) {
                    branches[nested] = PP_EMPTY_BRANCH;
                    branches[nested].cplusplus = names_cplusplus;
                }
            } else if (kind == PP_ELIF || kind == PP_ELSE) {
                if (nested == 0) {
                    if (first_branch) *first_balance = branch->balance;
                    if (pp_branch_splits(branch, false)) return true;
                    if (first_branch) {
                        first_ends_head = branch->last == ')';
                        first_ends_operand = pp_branch_ends_operand(branch);
                        first_ends_name = branch->count > 0 && branch->last == -PT_OTHER;
                    }
                    first_branch = false;
                    branches[0] = PP_EMPTY_BRANCH;
                    branches[0].cplusplus = names_cplusplus;
                } else if (!skipping) {
                    skipping = nested;
                }
            } else if (kind == PP_ENDIF) {
                if (nested == 0) {
                    if (first_branch) *first_balance = branch->balance;
                    if (pp_branch_splits(branch, lone_close && first_branch)) return true;
                    if (first_branch) {
                        first_ends_head = branch->last == ')';
                        first_ends_operand = pp_branch_ends_operand(branch);
                        first_ends_name = branch->count > 0 && branch->last == -PT_OTHER;
                    }
                    // the body of a function head that the group ends, the rest of an expression, or
                    // the `else` of an `if` it holds
                    pp_look_blanks(&look);
                    c = lexer->lookahead;
                    if (c == '{') return first_ends_head;
                    if (c == '#' || c == 'e') return pp_else_follows(&look);
                    // the call a name it ends goes on to, `(void)f_nl` / `#else` / `(void)f` / `#endif` / `(a);`
                    if (c == '(') return first_ends_name;
                    return first_ends_operand && pp_continues_expression(&look);
                }
                if (skipping == nested) skipping = 0;
                if (nested <= PP_LOOKAHEAD_DEPTH && !pp_branch_is_guard_half(&branches[nested], false)) {
                    pp_branch_append(&branches[nested - 1 < PP_LOOKAHEAD_DEPTH ? nested - 1 : PP_LOOKAHEAD_DEPTH],
                                     &branches[nested]);
                }
                nested--;
            }
            line_start = true;
            continue;
        }
        line_start = false;
        if (c == '"' || c == '\'') {
            pp_look_advance(&look);
            while (lexer->lookahead != c && lexer->lookahead != '\n') {
                if (lexer->lookahead == '\\') pp_look_advance(&look);
                if (!pp_look_advance(&look)) break;
            }
            if (lexer->lookahead == c) pp_look_advance(&look);
            if (!skipping) pp_branch_token(branch, -PT_STRING);
            continue;
        }
        if (pp_is_word(c)) {
            char word[16];
            unsigned n = 0;
            while (pp_is_word(lexer->lookahead)) {
                if (n < sizeof word) word[n] = (char)lexer->lookahead;
                n++;
                if (!pp_look_advance(&look)) break;
            }
            if (!skipping) pp_branch_token(branch, n > sizeof word ? -PT_OTHER : -(int32_t)pp_word_kind(word, n));
            continue;
        }
        pp_look_advance(&look);
        if (!skipping) pp_branch_token(branch, c);
    }
    return false;
}

// At a `#` that starts its line: a directive line of a group read with its first branch active
// (`state->depth` of them are open), where no structural group may start, inside such a group, or
// where the group cannot be one.
static bool pp_scan(TSLexer *lexer, const bool *valid_symbols, PPState *state, PPSymbols sym) {
    uint8_t *depth = &state->depth;
    PPKind kind = pp_read_directive_name(lexer);
    switch (kind) {
        case PP_IF:
        case PP_IFDEF:
        case PP_IFNDEF:
            if (*depth == UINT8_MAX) return false;
            if (*depth == 0 && valid_symbols[sym.group_start]) {
                // where a structural group may start, the grammar takes `#if 0`, an include guard and
                // any group that can be one
                if (kind == PP_IF && pp_condition_is_zero(lexer)) return false;
                char guard[64];
                unsigned guard_length = kind == PP_IFDEF ? 0 : pp_guard_name(lexer, kind, guard, sizeof guard);
                bool cplusplus = pp_skip_line_rest(lexer) || (guard_length == 11 && pp_name_is(guard, 11, "__cplusplus"));
                int first_balance = 0;
                if (!pp_group_splits(lexer, cplusplus, guard, guard_length, state->open_blocks == 0, &first_balance)) {
                    return false;
                }
                // the blocks its first branch opens, or the one it closes
                if (first_balance > 0 && state->open_blocks < UINT8_MAX) state->open_blocks++;
                if (first_balance < 0 && state->open_blocks > 0) state->open_blocks--;
            } else {
                pp_skip_line_rest(lexer);
            }
            (*depth)++;
            lexer->result_symbol = sym.if_directive;
            return true;
        // the `#elif` / `#else` / `#endif` of the innermost open group, wherever its branch ends
        case PP_ELIF:
        case PP_ELSE:
            if (*depth == 0) return false;
            pp_skip_inactive(lexer);
            (*depth)--;
            lexer->result_symbol = sym.inactive_branch;
            return true;
        case PP_ENDIF:
            if (*depth == 0) return false;
            pp_skip_line_rest(lexer);
            (*depth)--;
            lexer->result_symbol = sym.endif_directive;
            return true;
        default:
            return false;
    }
}

#endif  // TREE_SITTER_PREPROC_H_
