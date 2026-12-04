#include "tree_sitter/parser.h"

#ifdef _MSC_VER
#pragma warning(disable : 4100)
#elif defined(__GNUC__) || defined(__clang__)
#pragma GCC diagnostic ignored "-Wunused-parameter"
#endif

#include <stdlib.h>

enum TokenType { FAKE_EOL };

// fork: the "end of file already emitted" flag lived in a static global shared by
// every parser in the process, so two parsers running at the same time (threads)
// overwrote each other's flag and could emit the zero-width end token forever.
// It now lives in the scanner payload; it is still fully carried by the
// serialized state (the runtime deserializes before every scan).
typedef struct {
  bool reached_eof;
} Scanner;

bool tree_sitter_properties_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *scanner = (Scanner *)payload;
  lexer->result_symbol = FAKE_EOL;
  return scanner->reached_eof = !scanner->reached_eof && valid_symbols[FAKE_EOL] && lexer->eof(lexer);
}

unsigned tree_sitter_properties_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  if (!scanner->reached_eof) return 0;
  buffer[0] = 1;
  return 1;
}

void tree_sitter_properties_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = (Scanner *)payload;
  scanner->reached_eof = length > 0 && buffer[0] != 0;
}

void *tree_sitter_properties_external_scanner_create() { return calloc(1, sizeof(Scanner)); }

void tree_sitter_properties_external_scanner_destroy(void *payload) { free(payload); }
