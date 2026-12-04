#include "tree_sitter/parser.h"
#include "tree_sitter/alloc.h"
#include "tree_sitter/array.h"

enum TokenType {
    END_OF_ASSIGNMENT,
    LONE_DOLLAR,
};

void *tree_sitter_dotenv_external_scanner_create(void) {
    return NULL;
}

void tree_sitter_dotenv_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_dotenv_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload;
    (void)buffer;
    return 0;
}

void tree_sitter_dotenv_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    (void)payload;
    (void)buffer;
    (void)length;
}

void static advanceWS(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, true);
    }
}

static bool starts_variable(int32_t c) {
    return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '_' || c == '{';
}

bool tree_sitter_dotenv_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;

    // A `$` that does not start `$NAME` or `${NAME}` is plain text.
    if (valid_symbols[LONE_DOLLAR] && lexer->lookahead == '$') {
        lexer->advance(lexer, false);
        if (starts_variable(lexer->lookahead)) {
            return false;
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = LONE_DOLLAR;
        return true;
    }

    if (valid_symbols[END_OF_ASSIGNMENT]) {
        advanceWS(lexer);

        if (lexer->lookahead == '\r') {
            lexer->advance(lexer, true);
        }

        if (lexer->eof(lexer) 
            || lexer->lookahead == '#'
            || lexer->lookahead == '\n') {
            lexer->result_symbol = END_OF_ASSIGNMENT;
            return true;
        }
    }
    return false;
}
