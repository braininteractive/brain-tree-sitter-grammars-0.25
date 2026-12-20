#pragma once

#include "tree_sitter/parser.h"
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

enum TokenType {
    PI_TARGET,
    PI_CONTENT,
    COMMENT,

#ifdef TS_XML
    CHAR_DATA,
    CDATA_TEXT,
    CDATA_BRACKET,
    XML_MODEL,
    XML_STYLESHEET,
    START_TAG_NAME,
    END_TAG_NAME,
    ERRONEOUS_END_NAME,
    SELF_CLOSING_TAG_DELIMITER,
#endif

#ifdef TS_DTD
    IGNORE_SECT_CONTENTS,
#endif
};

/// Advance the lexer if the next token matches the given character
#define advance_if_eq(lexer, chr) \
    if (!lexer->eof(lexer) && (lexer)->lookahead == (chr)) advance((lexer)); else return false

#ifdef _WIN32
#undef max
#undef min
#endif

/// Advance the lexer to the next token
static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

/// Check if the character is white space (S)
/// @see https://www.w3.org/TR/xml/#NT-S
static inline bool is_space(int32_t chr) {
    return chr == ' ' || chr == '\t' || chr == '\r' || chr == '\n';
}

/// Check if the character is allowed in a document (Char)
/// @see https://www.w3.org/TR/xml/#NT-Char
static inline bool is_xml_char(int32_t chr) {
    return chr == '\t' || chr == '\n' || chr == '\r' || (chr >= 0x20 && chr <= 0xD7FF) ||
           (chr >= 0xE000 && chr <= 0xFFFD) || (chr >= 0x10000 && chr <= 0x10FFFF);
}

/// Check if the character can start a name (NameStartChar)
/// @see https://www.w3.org/TR/xml/#NT-NameStartChar
static inline bool is_valid_name_start_char(int32_t chr) {
    return (chr >= 'a' && chr <= 'z') || (chr >= 'A' && chr <= 'Z') || chr == '_' || chr == ':' ||
           (chr >= 0xC0 && chr <= 0xD6) || (chr >= 0xD8 && chr <= 0xF6) || (chr >= 0xF8 && chr <= 0x2FF) ||
           (chr >= 0x370 && chr <= 0x37D) || (chr >= 0x37F && chr <= 0x1FFF) ||
           (chr >= 0x200C && chr <= 0x200D) || (chr >= 0x2070 && chr <= 0x218F) ||
           (chr >= 0x2C00 && chr <= 0x2FEF) || (chr >= 0x3001 && chr <= 0xD7FF) ||
           (chr >= 0xF900 && chr <= 0xFDCF) || (chr >= 0xFDF0 && chr <= 0xFFFD) ||
           (chr >= 0x10000 && chr <= 0xEFFFF);
}

/// Check if the character is valid in a name (NameChar)
/// @see https://www.w3.org/TR/xml/#NT-NameChar
static inline bool is_valid_name_char(int32_t chr) {
    return is_valid_name_start_char(chr) || (chr >= '0' && chr <= '9') || chr == '-' || chr == '.' ||
           chr == 0xB7 || (chr >= 0x300 && chr <= 0x36F) || (chr >= 0x203F && chr <= 0x2040);
}

#ifdef TS_XML
/// Check if the lexer is at a reference (EntityRef or CharRef) and consume it
static bool scan_reference(TSLexer *lexer) {
    advance_if_eq(lexer, '&');
    if (lexer->lookahead == '#') {
        advance(lexer);
        bool hex = lexer->lookahead == 'x';
        if (hex) advance(lexer);
        bool any = false;
        while ((lexer->lookahead >= '0' && lexer->lookahead <= '9') ||
               (hex && ((lexer->lookahead >= 'a' && lexer->lookahead <= 'f') ||
                        (lexer->lookahead >= 'A' && lexer->lookahead <= 'F')))) {
            advance(lexer);
            any = true;
        }
        if (!any) return false;
    } else {
        if (!is_valid_name_start_char(lexer->lookahead)) return false;
        while (is_valid_name_char(lexer->lookahead)) advance(lexer);
    }
    advance_if_eq(lexer, ';');
    return true;
}

/// Check if the rest of a PI is a sequence of pseudo-attributes (`name="value"`)
/// @see https://www.w3.org/TR/xml-stylesheet/#NT-StyleSheetPI
static bool scan_pseudo_attributes(TSLexer *lexer) {
    for (;;) {
        bool spaced = false;
        while (is_space(lexer->lookahead)) {
            advance(lexer);
            spaced = true;
        }
        if (lexer->lookahead == '?') {
            advance(lexer);
            return lexer->lookahead == '>';
        }
        if (!spaced || !is_valid_name_start_char(lexer->lookahead)) return false;
        while (is_valid_name_char(lexer->lookahead)) advance(lexer);
        while (is_space(lexer->lookahead)) advance(lexer);
        advance_if_eq(lexer, '=');
        while (is_space(lexer->lookahead)) advance(lexer);
        int32_t quote = lexer->lookahead;
        if (quote != '"' && quote != '\'') return false;
        advance(lexer);
        while (lexer->lookahead != quote) {
            if (lexer->eof(lexer) || lexer->lookahead == '<') return false;
            if (lexer->lookahead == '&') {
                if (!scan_reference(lexer)) return false;
            } else if (is_xml_char(lexer->lookahead)) {
                advance(lexer);
            } else {
                return false;
            }
        }
        advance(lexer);
    }
}
#endif

/// Scan for the target of a PI node
///
/// `xml` (in any case) is reserved for the XML declaration, so it is left to the
/// grammar. The same goes for `xml-model` and `xml-stylesheet` when the rest of
/// the PI consists of pseudo-attributes only; otherwise they are plain targets.
static bool scan_pi_target(TSLexer *lexer, const bool *valid_symbols) {
#ifndef TS_XML
    (void)valid_symbols;
#endif
    if (!is_valid_name_start_char(lexer->lookahead)) return false;

    char head[16];
    uint32_t length = 0;
    while (is_valid_name_char(lexer->lookahead)) {
        if (length < sizeof head) {
            head[length] = lexer->lookahead < 0x80 ? (char)lexer->lookahead : '\xFF';
        }
        ++length;
        advance(lexer);
    }
    lexer->mark_end(lexer);

    if (length == 3 && (head[0] | 0x20) == 'x' && (head[1] | 0x20) == 'm' && (head[2] | 0x20) == 'l') {
        return false;
    }
#ifdef TS_XML
    if (valid_symbols[XML_MODEL] && length == 9 && memcmp(head, "xml-model", 9) == 0 &&
        scan_pseudo_attributes(lexer)) {
        return false;
    }
    if (valid_symbols[XML_STYLESHEET] && length == 14 && memcmp(head, "xml-stylesheet", 14) == 0 &&
        scan_pseudo_attributes(lexer)) {
        return false;
    }
#endif
    lexer->result_symbol = PI_TARGET;
    return true;
}

/// Scan for the content of a PI node: everything up to the closing `?>`
static bool scan_pi_content(TSLexer *lexer) {
    bool advanced_once = false;

    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '?') {
            lexer->mark_end(lexer);
            advance(lexer);
            if (lexer->lookahead == '>') {
                lexer->result_symbol = PI_CONTENT;
                return advanced_once;
            }
        } else if (is_xml_char(lexer->lookahead)) {
            advance(lexer);
        } else {
            break;
        }
        advanced_once = true;
    }

    // unterminated PI (or an illegal character): hand over what was read
    lexer->mark_end(lexer);
    lexer->result_symbol = PI_CONTENT;
    return advanced_once;
}

/// Scan for a Comment node, after the opening `<!`
/// @see https://www.w3.org/TR/xml/#NT-Comment
static bool scan_comment(TSLexer *lexer) {
    advance_if_eq(lexer, '-');
    advance_if_eq(lexer, '-');

    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '-') {
            advance(lexer);
            if (lexer->lookahead == '-') {
                // `--` is only allowed as the start of the closing `-->`
                advance(lexer);
                if (lexer->lookahead != '>') return false;
                advance(lexer);
                lexer->mark_end(lexer);
                lexer->result_symbol = COMMENT;
                return true;
            }
        } else if (is_xml_char(lexer->lookahead)) {
            advance(lexer);
        } else {
            return false;
        }
    }

    return false;
}
