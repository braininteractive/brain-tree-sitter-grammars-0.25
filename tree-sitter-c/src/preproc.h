// fork: conditional groups read with their first branch active. Shared by the C and C++ scanners.
//
// Where the grammar cannot take a structural `preproc_if` / `preproc_ifdef` (`#if X` / `b_(x),` /
// `#endif` in an initializer list, half a parameter list or an expression), the group is read as
// the compiler reads it with its first branch active: `preproc_if_directive` (the `#if` line),
// the first branch as ordinary code, then `preproc_inactive_branch` (`#elif` / `#else` with the
// rest of the group, to the end of its `#endif` line) or `preproc_endif_directive`, all extras.
// Wherever a structural group is valid (the grammar's marker tokens say where), the directive is
// left to the grammar, as upstream lexes it. The scanner state is the number of open groups read
// this way.

#ifndef TREE_SITTER_PREPROC_H_
#define TREE_SITTER_PREPROC_H_

#include "tree_sitter/parser.h"

#include <stdint.h>

typedef enum { PP_OTHER, PP_IF, PP_IFDEF, PP_IFNDEF, PP_ELIF, PP_ELSE, PP_ENDIF } PPKind;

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

// At `#`: the directive name, consumed with the `#` and the blanks before the name.
static PPKind pp_read_directive_name(TSLexer *lexer) {
    pp_advance(lexer);
    while (pp_is_space(lexer->lookahead)) pp_advance(lexer);
    char name[8];
    unsigned n = 0;
    while (pp_is_word(lexer->lookahead)) {
        if (n < sizeof name) name[n] = (char)lexer->lookahead;
        n++;
        pp_advance(lexer);
    }
    if (n > sizeof name) return PP_OTHER;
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

// The rest of a directive line, `\` continuations included, up to its last character outside a
// comment: a comment that ends the line is left to the grammar. The newline is not consumed.
static void pp_skip_line_rest(TSLexer *lexer) {
    lexer->mark_end(lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        int32_t c = lexer->lookahead;
        pp_advance(lexer);
        if (c == '\\') {
            if (lexer->lookahead == '\r') pp_advance(lexer);
            if (lexer->lookahead == '\n') pp_advance(lexer);
            lexer->mark_end(lexer);
        } else if (c == '/' && lexer->lookahead == '/') {
            return;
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

// At a `#` that starts its line, where no structural group may start or is open: a directive line
// of a group read with its first branch active.
static bool pp_scan(TSLexer *lexer, const bool *valid_symbols, uint8_t *depth, PPSymbols sym) {
    PPKind kind = pp_read_directive_name(lexer);
    switch (kind) {
        case PP_IF:
        case PP_IFDEF:
        case PP_IFNDEF:
            if (valid_symbols[sym.group_start] || *depth == UINT8_MAX) return false;
            pp_skip_line_rest(lexer);
            (*depth)++;
            lexer->result_symbol = sym.if_directive;
            return true;
        case PP_ELIF:
        case PP_ELSE:
            if (valid_symbols[sym.group_open] || *depth == 0) return false;
            pp_skip_inactive(lexer);
            (*depth)--;
            lexer->result_symbol = sym.inactive_branch;
            return true;
        case PP_ENDIF:
            if (valid_symbols[sym.group_open] || *depth == 0) return false;
            pp_skip_line_rest(lexer);
            (*depth)--;
            lexer->result_symbol = sym.endif_directive;
            return true;
        default:
            return false;
    }
}

#endif  // TREE_SITTER_PREPROC_H_
