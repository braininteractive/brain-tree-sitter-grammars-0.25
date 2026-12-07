// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT License. See the LICENSE file in the project root for full license information.

#include "tree_sitter/parser.h"
#include <string.h>
#include <wctype.h>

enum TOKEN_TYPE {
    STATEMENT_TERMINATOR,
    END_OF_PARAMETERS,
    DOT_FOREACH,
    TRAILING_DOT
};

/* --- API --- */

void *tree_sitter_powershell_external_scanner_create();

void tree_sitter_powershell_external_scanner_destroy(void *p);

unsigned tree_sitter_powershell_external_scanner_serialize(void *payload, char *buffer);

void tree_sitter_powershell_external_scanner_deserialize(void *payload, const char *buffer, unsigned length);

bool tree_sitter_powershell_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols);

/* --- Internal Functions --- */

static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// After a newline, does the next line continue the statement before it?
// - A line starting with `|` or `||` continues the pipeline (PowerShell 7),
//   past comment lines but not past a blank line.
// - `else`/`elseif` of an `if` and `catch`/`finally` of a `try` (past blank
//   lines and `#` comments) never start a statement, so a newline before them
//   is not a statement terminator (`$x = if ($a) { 1 }<newline>else { 2 }`).
static bool next_word_continues_statement(TSLexer *lexer)
{
    bool blank_line = false;
    bool line_empty = true;
    skip(lexer); // the newline that ends the statement's line
    for (;;) {
        if (lexer->lookahead == '\n') {
            if (line_empty) blank_line = true;
            line_empty = true;
            skip(lexer);
        } else if (lexer->lookahead == '#') {
            line_empty = false;
            while (lexer->lookahead != '\n' && lexer->lookahead != 0) skip(lexer);
        } else if (iswspace(lexer->lookahead)) {
            skip(lexer);
        } else {
            break;
        }
    }
    if (lexer->lookahead == '|') return !blank_line;
    static const char *const words[] = {"elseif", "else", "catch", "finally"};
    char word[8];
    unsigned n = 0;
    while (n < sizeof(word) - 1 && iswalpha(lexer->lookahead)) {
        word[n++] = (char)towlower(lexer->lookahead);
        skip(lexer);
    }
    word[n] = '\0';
    if (iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '-') return false;
    for (unsigned i = 0; i < sizeof(words) / sizeof(words[0]); i++) {
        if (strcmp(word, words[i]) == 0) return true;
    }
    return false;
}

static bool scan_statement_terminator(void *payload, TSLexer *lexer, const bool *valid_symbols)
{
    if (valid_symbols[STATEMENT_TERMINATOR]) {
        lexer->result_symbol = STATEMENT_TERMINATOR;
        // This token has no characters -- everything is lookahead to determine its existence
        lexer->mark_end(lexer);

        for (;;) {
            if (lexer->lookahead == 0) return true;
            if (lexer->lookahead == '}') return true;
            if (lexer->lookahead == ';') return true;
            if (lexer->lookahead == ')') return true;
            if (lexer->lookahead == '\n') return !next_word_continues_statement(lexer);
            if (lexer->lookahead == '`') {
                // A line continuation (backtick + newline) is whitespace here.
                skip(lexer);
                if (lexer->lookahead == '\r') skip(lexer);
                if (lexer->lookahead != '\n') return false;
                skip(lexer);
                continue;
            }
            // a no-break space is a blank (pwsh)
            if (!iswspace(lexer->lookahead) && lexer->lookahead != 0xa0) return false;
            skip(lexer);
        }
    }

    return false;
}

// `--` followed by a blank or the end of the command: the end-of-parameters
// marker of a command line, which the internal lexer would read as `--` (the
// pre-decrement operator) followed by an operand.
static bool scan_end_of_parameters(TSLexer *lexer)
{
    lexer->advance(lexer, false);
    if (lexer->lookahead != '-') return false;
    lexer->advance(lexer, false);
    switch (lexer->lookahead) {
        case 0: case ' ': case '\t': case '\r': case '\n':
        case ';': case ')': case '}': case '|':
            lexer->mark_end(lexer);
            lexer->result_symbol = END_OF_PARAMETERS;
            return true;
        default:
            return false;
    }
}

// A dot right after a command argument and before a blank or the end of
// the line is a bare word (pwsh): `Write-Host "Done".` passes "Done" and ".".
// `.foreach` (any case) right before `(` or `{`: the ForEach method,
// `$a.ForEach({ $_ })` or `$a.ForEach{ $_ }`. `$a.ForEach` alone and
// `$a.ForeachObject` are member accesses (pwsh), lexed by the parser.
static bool scan_dot(TSLexer *lexer, const bool *valid_symbols)
{
    static const char word[] = "foreach";
    lexer->advance(lexer, false); // the dot
    if (valid_symbols[TRAILING_DOT]) {
        switch (lexer->lookahead) {
            case ' ': case '\t': case '\r': case '\n': case 0x00a0:
                lexer->mark_end(lexer);
                lexer->result_symbol = TRAILING_DOT;
                return true;
            default:
                if (lexer->eof(lexer)) {
                    lexer->mark_end(lexer);
                    lexer->result_symbol = TRAILING_DOT;
                    return true;
                }
        }
    }
    if (!valid_symbols[DOT_FOREACH]) return false;
    for (unsigned i = 0; word[i] != '\0'; i++) {
        if (towlower(lexer->lookahead) != word[i]) return false;
        lexer->advance(lexer, false);
    }
    if (lexer->lookahead != '(' && lexer->lookahead != '{') return false;
    lexer->mark_end(lexer);
    lexer->result_symbol = DOT_FOREACH;
    return true;
}

/* --- API Implementation --- */

bool tree_sitter_powershell_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols)
{
    if (valid_symbols[END_OF_PARAMETERS] && lexer->lookahead == '-') {
        return scan_end_of_parameters(lexer);
    }
    if ((valid_symbols[DOT_FOREACH] || valid_symbols[TRAILING_DOT]) && lexer->lookahead == '.') {
        return scan_dot(lexer, valid_symbols);
    }
    return scan_statement_terminator(payload, lexer, valid_symbols);
}

void *tree_sitter_powershell_external_scanner_create()
{
    return NULL;
}

void tree_sitter_powershell_external_scanner_destroy(void *p)
{
}

unsigned tree_sitter_powershell_external_scanner_serialize(void *payload, char *buffer)
{
    return 0;
}

void tree_sitter_powershell_external_scanner_deserialize(void *payload, const char *buffer, unsigned length)
{
}
