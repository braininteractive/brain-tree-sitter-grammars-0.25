#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <assert.h>
#include <string.h>
#include <wctype.h>

#include "macro_line.h"
#include "preproc.h"
#include "known_macros.h"

enum TokenType {
    RAW_STRING_DELIMITER,
    RAW_STRING_CONTENT,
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
    QT_ACCESS_WORD,
    MOCK_METHOD_NAME,
    TYPE_MACRO_NAME,
    FUNCTION_MACRO_NAME,
};

static const PPSymbols PP_SYMBOLS = {
    PREPROC_GROUP_START, PREPROC_GROUP_OPEN, PREPROC_IF_DIRECTIVE, PREPROC_INACTIVE_BRANCH, PREPROC_ENDIF_DIRECTIVE,
};

/// The spec limits delimiters to 16 chars
#define MAX_DELIMITER_LENGTH 16

typedef struct {
    uint8_t delimiter_length;
    wchar_t delimiter[MAX_DELIMITER_LENGTH];
    // fork: the conditional groups read with their first branch active (preproc.h)
    PPState preproc;
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void reset(Scanner *scanner) {
    scanner->delimiter_length = 0;
    memset(scanner->delimiter, 0, sizeof scanner->delimiter);
}

/// Scan the raw string delimiter in R"delimiter(content)delimiter"
static bool scan_raw_string_delimiter(Scanner *scanner, TSLexer *lexer) {
    if (scanner->delimiter_length > 0) {
        // Closing delimiter: must exactly match the opening delimiter.
        // We already checked this when scanning content, but this is how we
        // know when to stop. We can't stop at ", because R"""hello""" is valid.
        for (int i = 0; i < scanner->delimiter_length; ++i) {
            if (lexer->lookahead != scanner->delimiter[i]) {
                return false;
            }
            advance(lexer);
        }
        reset(scanner);
        return true;
    }

    // Opening delimiter: record the d-char-sequence up to (.
    // d-char is any basic character except parens, backslashes, and spaces.
    for (;;) {
        if (scanner->delimiter_length >= MAX_DELIMITER_LENGTH || lexer->eof(lexer) || lexer->lookahead == '\\' ||
            iswspace(lexer->lookahead)) {
            return false;
        }
        if (lexer->lookahead == '(') {
            // Rather than create a token for an empty delimiter, we fail and
            // let the grammar fall back to a delimiter-less rule.
            return scanner->delimiter_length > 0;
        }
        scanner->delimiter[scanner->delimiter_length++] = lexer->lookahead;
        advance(lexer);
    }
}

/// Scan the raw string content in R"delimiter(content)delimiter"
static bool scan_raw_string_content(Scanner *scanner, TSLexer *lexer) {
    // The progress made through the delimiter since the last ')'.
    // The delimiter may not contain ')' so a single counter suffices.
    for (int delimiter_index = -1;;) {
        // If we hit EOF, consider the content to terminate there.
        // This forms an incomplete raw_string_literal, and models the code
        // well.
        if (lexer->eof(lexer)) {
            lexer->mark_end(lexer);
            return true;
        }

        if (delimiter_index >= 0) {
            if (delimiter_index == scanner->delimiter_length) {
                if (lexer->lookahead == '"') {
                    return true;
                }
                delimiter_index = -1;
            } else {
                if (lexer->lookahead == scanner->delimiter[delimiter_index]) {
                    delimiter_index += 1;
                } else {
                    delimiter_index = -1;
                }
            }
        }

        if (delimiter_index == -1 && lexer->lookahead == ')') {
            // The content doesn't include the )delimiter" part.
            // We must still scan through it, but exclude it from the token.
            lexer->mark_end(lexer);
            delimiter_index = 0;
        }

        advance(lexer);
    }
}

void *tree_sitter_cpp_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    memset(scanner, 0, sizeof(Scanner));
    return scanner;
}

bool tree_sitter_cpp_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    if (valid_symbols[RAW_STRING_DELIMITER] && valid_symbols[RAW_STRING_CONTENT]) {
        // we're in error recovery
        return false;
    }

    if (valid_symbols[MACRO_LINE_NAME] && valid_symbols[MACRO_LINE_ARGUMENTS]) {
        // error recovery
        return false;
    }

    // fork: whole-line upper-case macros (macro_line.h)
    if (valid_symbols[MACRO_LINE_STATEMENT_ARGUMENTS]) {
        lexer->result_symbol = MACRO_LINE_STATEMENT_ARGUMENTS;
        return ml_scan_statement_arguments(lexer);
    }
    if (valid_symbols[MACRO_LINE_ARGUMENTS]) {
        lexer->result_symbol = MACRO_LINE_ARGUMENTS;
        return ml_scan_arguments(lexer, true);
    }

    // No skipping leading whitespace: raw-string grammar is space-sensitive.
    if (valid_symbols[RAW_STRING_DELIMITER]) {
        lexer->result_symbol = RAW_STRING_DELIMITER;
        return scan_raw_string_delimiter(scanner, lexer);
    }

    if (valid_symbols[RAW_STRING_CONTENT]) {
        lexer->result_symbol = RAW_STRING_CONTENT;
        return scan_raw_string_content(scanner, lexer);
    }

    // fork: where a directive line has yet to end, none of the tokens below can start (a directive
    // starts on a line of its own, and no macro token is valid inside one): leave its blanks to the
    // grammar rather than read them twice (`#define REG__FIELD_MASK                 0x0000FFFFL`)
    if (valid_symbols[PREPROC_LINE_END]) return false;
    bool newline = false;
    uint32_t skipped = ml_skip_blanks(lexer, &newline);
    // fork: conditional groups the grammar cannot take where they stand (preproc.h)
    if (lexer->lookahead == '#') {
        if (!valid_symbols[PREPROC_INACTIVE_BRANCH]) return false;
        return ml_line_start(lexer, newline, skipped) &&
               pp_scan(lexer, valid_symbols, &scanner->preproc, PP_SYMBOLS);
    }

    // fork: an annotation macro that takes arguments, inside a declaration (known_macros.h); a
    // macro line starts its line, this never does
    if (valid_symbols[KNOWN_MACRO_NAME] && lexer->lookahead == '_' && !ml_line_start(lexer, newline, skipped)) {
        lexer->result_symbol = KNOWN_MACRO_NAME;
        return km_scan_annotation(lexer);
    }
    // fork: Qt's access words in a class body, gMock's `MOCK_METHOD(...)` and OpenSSL's `STACK_OF(T)`
    // where a type may start (known_macros.h); any other word may still start a macro line, as below
    bool qt = valid_symbols[QT_ACCESS_WORD] && (lexer->lookahead == 's' || lexer->lookahead == 'Q');
    bool mock = valid_symbols[MOCK_METHOD_NAME] && lexer->lookahead == 'M' &&
                ml_line_start(lexer, newline, skipped);
    bool type_macro = valid_symbols[TYPE_MACRO_NAME] && (lexer->lookahead == 'S' || lexer->lookahead == 'L');
    if (qt || mock || type_macro) {
        bool macro_line = valid_symbols[MACRO_LINE_NAME] && ml_is_upper(lexer->lookahead) &&
                          ml_line_start(lexer, newline, skipped);
        char word[49];
        bool upper;
        unsigned n = ml_read_word(lexer, word, 48, &upper);
        lexer->mark_end(lexer);
        word[n < 48 ? n : 48] = 0;
        if (qt && n <= 48 && km_qt_access_word(lexer, word)) {
            lexer->result_symbol = QT_ACCESS_WORD;
            return true;
        }
        if (mock && strcmp(word, "MOCK_METHOD") == 0) {
            lexer->result_symbol = MOCK_METHOD_NAME;
            return km_mock_method(lexer);
        }
        if (type_macro && n <= 8 && km_type_macro(lexer, word)) {
            lexer->result_symbol = TYPE_MACRO_NAME;
            return true;
        }
        if (!macro_line || !upper) return false;
        int found = ml_scan_line_rest(lexer, 0, n <= 48 && ml_scope_name(word, n),
                                      valid_symbols[MACRO_LINE_STATEMENT_NAME], true);
        if (found == 0) return false;
        lexer->result_symbol = found == 1 ? MACRO_LINE_NAME : found == 2 ? MACRO_LINE_CALL_NAME : MACRO_LINE_STATEMENT_NAME;
        return true;
    }

    if (valid_symbols[MACRO_LINE_NAME]) {
        int found = ml_scan(lexer, valid_symbols[MACRO_LINE_STATEMENT_NAME], true, newline, skipped);
        if (found == 0) return false;
        lexer->result_symbol = found == 1 ? MACRO_LINE_NAME : found == 2 ? MACRO_LINE_CALL_NAME : MACRO_LINE_STATEMENT_NAME;
        return true;
    }

    return false;
}

unsigned tree_sitter_cpp_external_scanner_serialize(void *payload, char *buffer) {
    static_assert(MAX_DELIMITER_LENGTH * sizeof(wchar_t) + 3 < TREE_SITTER_SERIALIZATION_BUFFER_SIZE,
                  "Serialized delimiter is too long!");

    Scanner *scanner = (Scanner *)payload;
    size_t size = scanner->delimiter_length * sizeof(wchar_t);
    memcpy(buffer, scanner->delimiter, size);
    // fork: three more bytes (an odd length, as a delimiter's is even) when a group read with its
    // first branch active or a block one opened is open; nothing otherwise, so that parse versions
    // can still merge
    if (scanner->preproc.depth > 0 || scanner->preproc.open_blocks > 0) {
        buffer[size++] = (char)scanner->preproc.depth;
        buffer[size++] = (char)scanner->preproc.open_blocks;
        buffer[size++] = 0;
    }
    return (unsigned)size;
}

void tree_sitter_cpp_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    scanner->preproc.depth = 0;
    scanner->preproc.open_blocks = 0;
    if (length % 2 == 1) {
        length -= 3;
        scanner->preproc.depth = (uint8_t)buffer[length];
        scanner->preproc.open_blocks = (uint8_t)buffer[length + 1];
    }
    assert(length % sizeof(wchar_t) == 0 && "Can't decode serialized delimiter!");
    scanner->delimiter_length = length / sizeof(wchar_t);
    if (length > 0) {
        memcpy(&scanner->delimiter[0], buffer, length);
    }
}

void tree_sitter_cpp_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    ts_free(scanner);
}
