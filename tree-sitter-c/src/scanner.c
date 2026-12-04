#include "tree_sitter/parser.h"

#include "macro_line.h"

// fork: the only external tokens are the whole-line macro tokens of macro_line.h.
enum TokenType {
    MACRO_LINE_NAME,
    MACRO_LINE_CALL_NAME,
    MACRO_LINE_ARGUMENTS,
    MACRO_LINE_STATEMENT_NAME,
    MACRO_LINE_STATEMENT_ARGUMENTS,
};

void *tree_sitter_c_external_scanner_create(void) { return NULL; }

void tree_sitter_c_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_c_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload;
    (void)buffer;
    return 0;
}

void tree_sitter_c_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    (void)payload;
    (void)buffer;
    (void)length;
}

bool tree_sitter_c_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;
    if (valid_symbols[MACRO_LINE_NAME] && valid_symbols[MACRO_LINE_ARGUMENTS]) {
        // error recovery
        return false;
    }
    if (valid_symbols[MACRO_LINE_STATEMENT_ARGUMENTS]) {
        lexer->result_symbol = MACRO_LINE_STATEMENT_ARGUMENTS;
        return ml_scan_statement_arguments(lexer);
    }
    if (valid_symbols[MACRO_LINE_ARGUMENTS]) {
        lexer->result_symbol = MACRO_LINE_ARGUMENTS;
        return ml_scan_arguments(lexer, false);
    }
    if (valid_symbols[MACRO_LINE_NAME]) {
        int found = ml_scan(lexer, valid_symbols[MACRO_LINE_STATEMENT_NAME], false);
        if (found == 0) return false;
        lexer->result_symbol = found == 1 ? MACRO_LINE_NAME : found == 2 ? MACRO_LINE_CALL_NAME : MACRO_LINE_STATEMENT_NAME;
        return true;
    }
    return false;
}
