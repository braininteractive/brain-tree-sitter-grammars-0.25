// External scanner for tree-sitter-jsp.
// Handles JSP comment content: everything between <%-- and --%>.

#include "tree_sitter/parser.h"

enum TokenType {
    COMMENT_CONTENT,
};

void *tree_sitter_jsp_external_scanner_create(void) { return NULL; }
void tree_sitter_jsp_external_scanner_destroy(void *payload) {}
unsigned tree_sitter_jsp_external_scanner_serialize(void *payload, char *buffer) { return 0; }
void tree_sitter_jsp_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

bool tree_sitter_jsp_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (!valid_symbols[COMMENT_CONTENT]) return false;

    // The comment ends at the first "--%>". That is always the end of a run
    // of two or more dashes followed by "%>"; the grammar's closing token
    // takes the whole run, so the content stops before the run.
    bool has_content = false;
    lexer->result_symbol = COMMENT_CONTENT;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '-') {
            lexer->mark_end(lexer);
            unsigned dashes = 0;
            while (lexer->lookahead == '-') {
                lexer->advance(lexer, false);
                dashes++;
            }
            if (dashes >= 2 && lexer->lookahead == '%') {
                lexer->advance(lexer, false);
                if (lexer->lookahead == '>') return has_content;
            }
            has_content = true;
        } else {
            lexer->advance(lexer, false);
            has_content = true;
        }
    }

    // EOF reached without finding --%>
    lexer->mark_end(lexer);
    return has_content;
}
