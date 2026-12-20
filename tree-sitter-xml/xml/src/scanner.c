#define TS_XML
#include "../../common/scanner.h"
#include "tree_sitter/alloc.h"
#include "tree_sitter/array.h"

#include <string.h>

/// Names longer than this are kept as their first bytes and a hash of the whole
#define MAX_TAG_NAME_LENGTH UINT8_MAX

/// The names of the open elements, from the outermost to the innermost.
///
/// The innermost elements are in `names` / `ends`: all names are kept in one
/// buffer, and `ends[i]` is the end of the name of the i-th of them. The
/// `wildcards` outer elements are open, but their names did not fit into the
/// serialized state (see `serialize`), so any end tag may close them.
///
/// `cdata_brackets` is the number of `]` that still have to be returned as
/// content of a CDSect, right before its closing `]]>` (see `scan_cdata`).
typedef struct {
    Array(char) names;
    Array(uint32_t) ends;
    uint32_t wildcards;
    uint32_t cdata_brackets;
} Scanner;

static inline uint32_t tag_begin(const Scanner *scanner, uint32_t index) {
    return index == 0 ? 0 : *array_get(&scanner->ends, index - 1);
}

static inline void push_tag(Scanner *scanner, const char *name, uint32_t length) {
    array_extend(&scanner->names, length, name);
    array_push(&scanner->ends, scanner->names.size);
}

static inline void pop_tag(Scanner *scanner) {
    if (scanner->ends.size > 0) {
        (void)array_pop(&scanner->ends);
        scanner->names.size = scanner->ends.size == 0 ? 0 : *array_back(&scanner->ends);
    } else if (scanner->wildcards > 0) {
        --scanner->wildcards;
    }
}

/// Read a name (Name) into `name` as UTF-8. Returns its length in bytes (0 if
/// there is no name): at most MAX_TAG_NAME_LENGTH, the last four bytes of a
/// longer name being replaced by a hash of it.
static uint32_t scan_tag_name(TSLexer *lexer, char *name) {
    uint32_t length = 0;
    uint32_t hash = 2166136261u;
    int32_t chr = lexer->lookahead;
    if (!is_valid_name_start_char(chr)) return 0;
    do {
        uint8_t bytes[4];
        uint32_t count;
        if (chr < 0x80) {
            bytes[0] = (uint8_t)chr;
            count = 1;
        } else if (chr < 0x800) {
            bytes[0] = (uint8_t)(0xC0 | (chr >> 6));
            bytes[1] = (uint8_t)(0x80 | (chr & 0x3F));
            count = 2;
        } else if (chr < 0x10000) {
            bytes[0] = (uint8_t)(0xE0 | (chr >> 12));
            bytes[1] = (uint8_t)(0x80 | ((chr >> 6) & 0x3F));
            bytes[2] = (uint8_t)(0x80 | (chr & 0x3F));
            count = 3;
        } else {
            bytes[0] = (uint8_t)(0xF0 | (chr >> 18));
            bytes[1] = (uint8_t)(0x80 | ((chr >> 12) & 0x3F));
            bytes[2] = (uint8_t)(0x80 | ((chr >> 6) & 0x3F));
            bytes[3] = (uint8_t)(0x80 | (chr & 0x3F));
            count = 4;
        }
        for (uint32_t i = 0; i < count; ++i, ++length) {
            if (length < MAX_TAG_NAME_LENGTH) name[length] = (char)bytes[i];
            hash = (hash ^ bytes[i]) * 16777619u;
        }
        advance(lexer);
        chr = lexer->lookahead;
    } while (is_valid_name_char(chr));
    if (length > MAX_TAG_NAME_LENGTH) {
        memcpy(&name[MAX_TAG_NAME_LENGTH - sizeof hash], &hash, sizeof hash);
        length = MAX_TAG_NAME_LENGTH;
    }
    return length;
}

static bool scan_start_tag_name(Scanner *scanner, TSLexer *lexer) {
    char name[MAX_TAG_NAME_LENGTH];
    uint32_t length = scan_tag_name(lexer, name);
    if (length == 0) return false;
    push_tag(scanner, name, length);
    lexer->result_symbol = START_TAG_NAME;
    return true;
}

static bool scan_end_tag_name(Scanner *scanner, TSLexer *lexer) {
    char name[MAX_TAG_NAME_LENGTH];
    uint32_t length = scan_tag_name(lexer, name);
    if (length == 0) return false;

    bool matches = false;
    if (scanner->ends.size > 0) {
        uint32_t index = scanner->ends.size - 1;
        uint32_t begin = tag_begin(scanner, index);
        uint32_t open_length = *array_get(&scanner->ends, index) - begin;
        matches = open_length == length && memcmp(&scanner->names.contents[begin], name, length) == 0;
    } else {
        matches = scanner->wildcards > 0;
    }
    if (matches) {
        pop_tag(scanner);
        lexer->result_symbol = END_TAG_NAME;
        return true;
    }
    lexer->result_symbol = ERRONEOUS_END_NAME;
    return false;
}

static bool scan_self_closing_tag_delimiter(Scanner *scanner, TSLexer *lexer) {
    advance_if_eq(lexer, '/');
    advance_if_eq(lexer, '>');
    pop_tag(scanner);
    lexer->mark_end(lexer);
    lexer->result_symbol = SELF_CLOSING_TAG_DELIMITER;
    return true;
}

/// Check if the lexer is in error recovery mode
static inline bool in_error_recovery(const bool *valid_symbols) {
    return valid_symbols[PI_TARGET] && valid_symbols[PI_CONTENT] && valid_symbols[COMMENT] &&
           valid_symbols[CHAR_DATA] && valid_symbols[CDATA_TEXT];
}

/// Scan for a CharData node: text up to the next `<` or `&`
/// @see https://www.w3.org/TR/xml/#NT-CharData
static bool scan_char_data(TSLexer *lexer) {
    bool advanced_once = false;

    while (!lexer->eof(lexer) && lexer->lookahead != '<' && lexer->lookahead != '&') {
        if (lexer->lookahead == ']') {
            // `]]>` must not appear in character data: the text ends before it
            lexer->mark_end(lexer);
            uint32_t brackets = 0;
            while (lexer->lookahead == ']') {
                advance(lexer);
                ++brackets;
            }
            if (brackets >= 2 && lexer->lookahead == '>') {
                lexer->result_symbol = CHAR_DATA;
                return advanced_once;
            }
        } else if (is_xml_char(lexer->lookahead)) {
            advance(lexer);
        } else {
            break;
        }
        advanced_once = true;
    }

    if (advanced_once) {
        lexer->mark_end(lexer);
        lexer->result_symbol = CHAR_DATA;
    }
    return advanced_once;
}

/// Scan for the content of a CDSect, up to the closing `]]>`
///
/// The content is returned as one CDATA_TEXT token. Its end is marked before
/// the first `]` of a run of brackets followed by `>`. A run of three or more
/// leaves `]` characters that belong to the content (`<![CDATA[a[i]]]>`).
/// The lexer can only mark the end of a token before it has looked at what
/// follows, so these are returned as CDATA_BRACKET tokens: first one bracket,
/// which is read together with the whole run, then the rest in one go, as
/// counted in `cdata_brackets`.
/// @see https://www.w3.org/TR/xml/#NT-CDSect
static bool scan_cdata(Scanner *scanner, TSLexer *lexer) {
    bool advanced_once = false;

    if (scanner->cdata_brackets > 0) {
        uint32_t brackets = scanner->cdata_brackets;
        scanner->cdata_brackets = 0;
        if (lexer->lookahead == ']') {
            while (brackets-- > 0 && lexer->lookahead == ']') advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = CDATA_BRACKET;
            return true;
        }
    }

    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == ']') {
            if (advanced_once) {
                lexer->mark_end(lexer);
            } else {
                advance(lexer);
                lexer->mark_end(lexer);
            }
            uint32_t brackets = advanced_once ? 0 : 1;
            while (lexer->lookahead == ']') {
                advance(lexer);
                ++brackets;
            }
            if (brackets >= 2 && lexer->lookahead == '>') {
                if (advanced_once) {
                    lexer->result_symbol = CDATA_TEXT;
                    return true;
                }
                if (brackets == 2) return false;
                scanner->cdata_brackets = brackets - 3;
                lexer->result_symbol = CDATA_BRACKET;
                return true;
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
        lexer->result_symbol = CDATA_TEXT;
    }
    return advanced_once;
}

bool tree_sitter_xml_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    if (in_error_recovery(valid_symbols)) {
        return false;
    }

    if (valid_symbols[PI_TARGET]) {
        return scan_pi_target(lexer, valid_symbols);
    }

    if (valid_symbols[PI_CONTENT]) {
        return scan_pi_content(lexer);
    }

    if (valid_symbols[CDATA_TEXT]) {
        return scan_cdata(scanner, lexer);
    }

    if (valid_symbols[CHAR_DATA] && scan_char_data(lexer)) {
        return true;
    }

    switch (lexer->lookahead) {
        case '<':
            if (valid_symbols[COMMENT]) {
                advance(lexer);
                advance_if_eq(lexer, '!');
                return scan_comment(lexer);
            }
            break;
        case '/':
            if (valid_symbols[SELF_CLOSING_TAG_DELIMITER]) {
                return scan_self_closing_tag_delimiter(scanner, lexer);
            }
            break;
        default:
            if (valid_symbols[START_TAG_NAME]) {
                return scan_start_tag_name(scanner, lexer);
            }
            if (valid_symbols[END_TAG_NAME]) {
                return scan_end_tag_name(scanner, lexer);
            }
    }

    return false;
}

void *tree_sitter_xml_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    if (scanner == NULL) abort();
    array_init(&scanner->names);
    array_init(&scanner->ends);
    return scanner;
}

void tree_sitter_xml_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    array_delete(&scanner->names);
    array_delete(&scanner->ends);
    ts_free(scanner);
}

/// The state is the number of open elements whose name is not kept (wildcards),
/// the number of CDATA brackets still to return, then the names of the
/// innermost elements as length-prefixed bytes, innermost first, as many as
/// fit. Outer elements that do not fit come back as wildcards.
unsigned tree_sitter_xml_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    unsigned size = 2 * sizeof(uint32_t);
    uint32_t kept = 0;

    for (uint32_t index = scanner->ends.size; index > 0; --index) {
        uint32_t begin = tag_begin(scanner, index - 1);
        uint32_t length = *array_get(&scanner->ends, index - 1) - begin;
        if (size + 1 + length > TREE_SITTER_SERIALIZATION_BUFFER_SIZE) break;
        buffer[size++] = (char)(uint8_t)length;
        memcpy(&buffer[size], &scanner->names.contents[begin], length);
        size += length;
        ++kept;
    }

    uint32_t wildcards = scanner->wildcards + (scanner->ends.size - kept);
    memcpy(buffer, &wildcards, sizeof wildcards);
    memcpy(buffer + sizeof wildcards, &scanner->cdata_brackets, sizeof wildcards);
    return size;
}

void tree_sitter_xml_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    array_clear(&scanner->names);
    array_clear(&scanner->ends);
    scanner->wildcards = 0;
    scanner->cdata_brackets = 0;

    if (length < 2 * sizeof(uint32_t)) return;

    memcpy(&scanner->wildcards, buffer, sizeof(uint32_t));
    memcpy(&scanner->cdata_brackets, buffer + sizeof(uint32_t), sizeof(uint32_t));

    // read the stored names, innermost first
    uint16_t offsets[TREE_SITTER_SERIALIZATION_BUFFER_SIZE];
    uint32_t stored = 0;
    for (unsigned position = 2 * sizeof(uint32_t); position < length;) {
        unsigned next = position + 1 + (uint8_t)buffer[position];
        if (next > length) break;
        offsets[stored++] = (uint16_t)position;
        position = next;
    }

    for (uint32_t index = stored; index > 0; --index) {
        unsigned position = offsets[index - 1];
        push_tag(scanner, &buffer[position + 1], (uint8_t)buffer[position]);
    }
}
