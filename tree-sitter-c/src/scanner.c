#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include "macro_line.h"
#include "preproc.h"
#include "known_macros.h"

// fork: the whole-line macro tokens of macro_line.h, the conditional groups read with their first
// branch active of preproc.h, and the well-known macros of known_macros.h.
enum TokenType {
    MACRO_LINE_NAME,
    MACRO_LINE_CALL_NAME,
    MACRO_LINE_ARGUMENTS,
    MACRO_LINE_STATEMENT_NAME,
    MACRO_LINE_STATEMENT_ARGUMENTS,
    PREPROC_GROUP_START,
    PREPROC_GROUP_OPEN,
    PREPROC_LINE_END,
    PREPROC_IF_DIRECTIVE,
    PREPROC_INACTIVE_BRANCH,
    PREPROC_ENDIF_DIRECTIVE,
    KNOWN_MACRO_NAME,
};

static const PPSymbols PP_SYMBOLS = {
    PREPROC_GROUP_START, PREPROC_GROUP_OPEN, PREPROC_IF_DIRECTIVE, PREPROC_INACTIVE_BRANCH, PREPROC_ENDIF_DIRECTIVE,
};

// The state is that of the conditional groups read with their first branch active (preproc.h).
void *tree_sitter_c_external_scanner_create(void) { return ts_calloc(1, sizeof(PPState)); }

void tree_sitter_c_external_scanner_destroy(void *payload) { ts_free(payload); }

// Nothing when no group is open and no block they opened is, so that parse versions can still merge.
unsigned tree_sitter_c_external_scanner_serialize(void *payload, char *buffer) {
    PPState *state = (PPState *)payload;
    if (state->depth == 0 && state->open_blocks == 0) return 0;
    buffer[0] = (char)state->depth;
    buffer[1] = (char)state->open_blocks;
    return 2;
}

void tree_sitter_c_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    PPState *state = (PPState *)payload;
    state->depth = length > 0 ? (uint8_t)buffer[0] : 0;
    state->open_blocks = length > 1 ? (uint8_t)buffer[1] : 0;
}

bool tree_sitter_c_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    PPState *state = (PPState *)payload;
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
    bool newline = false;
    uint32_t skipped = ml_skip_blanks(lexer, &newline);
    if (lexer->lookahead == '#') {
        // not where a directive line has yet to end
        if (valid_symbols[PREPROC_LINE_END] || !valid_symbols[PREPROC_INACTIVE_BRANCH]) return false;
        return ml_line_start(lexer, newline, skipped) && pp_scan(lexer, valid_symbols, state, PP_SYMBOLS);
    }
    // fork: an annotation macro that takes arguments, inside a declaration (known_macros.h); a
    // macro line starts its line, this never does
    if (valid_symbols[KNOWN_MACRO_NAME] && lexer->lookahead == '_' && !ml_line_start(lexer, newline, skipped)) {
        lexer->result_symbol = KNOWN_MACRO_NAME;
        return km_scan_annotation(lexer);
    }
    if (valid_symbols[MACRO_LINE_NAME]) {
        int found = ml_scan(lexer, valid_symbols[MACRO_LINE_STATEMENT_NAME], false, newline, skipped);
        if (found == 0) return false;
        lexer->result_symbol = found == 1 ? MACRO_LINE_NAME : found == 2 ? MACRO_LINE_CALL_NAME : MACRO_LINE_STATEMENT_NAME;
        return true;
    }
    return false;
}
