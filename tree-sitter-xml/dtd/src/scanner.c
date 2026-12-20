#define TS_DTD
#include "../../common/scanner.h"

#ifdef _MSC_VER
#pragma warning(push)
#pragma warning(disable : 4100)
#elif defined(__GNUC__) || defined(__clang__)
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wunused-parameter"
#endif

/// Check if the lexer is in error recovery mode
static inline bool in_error_recovery(const bool *valid_symbols) {
    return valid_symbols[PI_TARGET] && valid_symbols[PI_CONTENT] && valid_symbols[COMMENT] &&
           valid_symbols[IGNORE_SECT_CONTENTS];
}

/// Scan for the contents of an ignored conditional section: anything up to the
/// closing `]]>`, where nested `<![` ... `]]>` pairs are skipped
/// @see https://www.w3.org/TR/xml/#NT-ignoreSectContents
static bool scan_ignore_sect_contents(TSLexer *lexer) {
    bool advanced_once = false;
    uint32_t depth = 0;

    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '<') {
            advance(lexer);
            if (lexer->lookahead == '!') {
                advance(lexer);
                if (lexer->lookahead == '[') {
                    advance(lexer);
                    ++depth;
                }
            }
        } else if (lexer->lookahead == ']') {
            if (depth == 0) lexer->mark_end(lexer);
            uint32_t brackets = 0;
            while (lexer->lookahead == ']') {
                advance(lexer);
                ++brackets;
            }
            if (brackets >= 2 && lexer->lookahead == '>') {
                if (depth == 0) {
                    lexer->result_symbol = IGNORE_SECT_CONTENTS;
                    return advanced_once;
                }
                advance(lexer);
                --depth;
            }
        } else if (is_xml_char(lexer->lookahead)) {
            advance(lexer);
        } else {
            break;
        }
        advanced_once = true;
    }

    // unterminated section (or an illegal character): hand over what was read
    if (advanced_once) {
        lexer->mark_end(lexer);
        lexer->result_symbol = IGNORE_SECT_CONTENTS;
    }
    return advanced_once;
}

bool tree_sitter_dtd_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (in_error_recovery(valid_symbols))
        return false;

    if (valid_symbols[IGNORE_SECT_CONTENTS])
        return scan_ignore_sect_contents(lexer);

    if (valid_symbols[PI_TARGET])
        return scan_pi_target(lexer, valid_symbols);

    if (valid_symbols[PI_CONTENT])
        return scan_pi_content(lexer);

    if (valid_symbols[COMMENT] && lexer->lookahead == '<') {
        advance(lexer);
        advance_if_eq(lexer, '!');
        return scan_comment(lexer);
    }

    return false;
}

void *tree_sitter_dtd_external_scanner_create() { return NULL; }

void tree_sitter_dtd_external_scanner_destroy(void *payload) {}

unsigned tree_sitter_dtd_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_dtd_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

#ifdef _MSC_VER
#pragma warning(pop)
#elif defined(__GNUC__) || defined(__clang__)
#pragma GCC diagnostic pop
#endif
