#include "tree_sitter/parser.h"

#include <stdlib.h>

enum TokenType {
    EOF_TOKEN,
    ADDRESS,
};

// Whether the end of the last line was already given.
typedef struct {
    bool ended;
} Scanner;

void *tree_sitter_ssh_config_external_scanner_create(void) { return calloc(1, sizeof(Scanner)); }

void tree_sitter_ssh_config_external_scanner_destroy(void *payload) { free(payload); }

unsigned tree_sitter_ssh_config_external_scanner_serialize(void *payload, char *buffer) {
    buffer[0] = (char)((Scanner *)payload)->ended;
    return 1;
}

void tree_sitter_ssh_config_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    ((Scanner *)payload)->ended = length > 0 && buffer[0];
}

static inline bool ends_word(int32_t c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '"'; }

// The host of `host:port` (readconf.c parse_fwd_field): an address in square brackets, or the
// characters up to the colon; a field with `/` is a socket path and `*` has a token of its own.
static bool scan_address(TSLexer *lexer) {
    if (lexer->lookahead == '[') {
        do {
            lexer->advance(lexer, false);
            if (lexer->eof(lexer) || ends_word(lexer->lookahead)) {
                return false;
            }
        } while (lexer->lookahead != ']');
        lexer->advance(lexer, false);
    } else {
        unsigned length = 0;
        bool star = true;
        while (!lexer->eof(lexer) && !ends_word(lexer->lookahead) && lexer->lookahead != ':') {
            if (lexer->lookahead == '/') {
                return false;
            }
            star = star && lexer->lookahead == '*';
            length++;
            lexer->advance(lexer, false);
        }
        if (length == 0 || (length == 1 && star)) {
            return false;
        }
    }
    if (lexer->lookahead != ':') {
        return false;
    }
    lexer->result_symbol = ADDRESS;
    return true;
}

bool tree_sitter_ssh_config_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    // both are never valid at once but in error recovery
    if (valid_symbols[EOF_TOKEN] && valid_symbols[ADDRESS]) {
        return false;
    }
    if (valid_symbols[ADDRESS]) {
        return scan_address(lexer);
    }
    // A file need not end with a newline: its last line, if it holds anything, ends with
    // an empty token at the end of the input, given once so that no empty line follows.
    if (valid_symbols[EOF_TOKEN] && !scanner->ended && lexer->eof(lexer) && lexer->get_column(lexer) > 0) {
        scanner->ended = true;
        lexer->result_symbol = EOF_TOKEN;
        return true;
    }
    return false;
}
