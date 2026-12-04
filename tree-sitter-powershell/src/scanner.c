// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT License. See the LICENSE file in the project root for full license information.

#include "tree_sitter/parser.h"
#include <string.h>
#include <wctype.h>

enum TOKEN_TYPE {
    STATEMENT_TERMINATOR,
    END_OF_PARAMETERS
};

/* --- API --- */

void *tree_sitter_powershell_external_scanner_create();

void tree_sitter_powershell_external_scanner_destroy(void *p);

unsigned tree_sitter_powershell_external_scanner_serialize(void *payload, char *buffer);

void tree_sitter_powershell_external_scanner_deserialize(void *payload, const char *buffer, unsigned length);

bool tree_sitter_powershell_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols);

/* --- Internal Functions --- */

static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// After a newline, is the next word (past blank lines and `#` comments) one
// that continues the statement before it: `else`/`elseif` of an `if`, or
// `catch`/`finally` of a `try`? Those never start a statement, so a newline
// before them is not a statement terminator (`$x = if ($a) { 1 }<newline>else { 2 }`).
static bool next_word_continues_statement(TSLexer *lexer)
{
    for (;;) {
        if (lexer->lookahead == '#') {
            while (lexer->lookahead != '\n' && lexer->lookahead != 0) skip(lexer);
        } else if (iswspace(lexer->lookahead)) {
            skip(lexer);
        } else {
            break;
        }
    }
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
            if (!iswspace(lexer->lookahead)) return false;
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

/* --- API Implementation --- */

bool tree_sitter_powershell_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols)
{
    if (valid_symbols[END_OF_PARAMETERS] && lexer->lookahead == '-') {
        return scan_end_of_parameters(lexer);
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
