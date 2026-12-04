#include "tag.h"
#include "tree_sitter/parser.h"

#include <wctype.h>

enum TokenType {
    START_TAG_NAME,
    SCRIPT_START_TAG_NAME,
    STYLE_START_TAG_NAME,
    END_TAG_NAME,
    ERRONEOUS_END_TAG_NAME,
    SELF_CLOSING_TAG_DELIMITER,
    IMPLICIT_END_TAG,
    RAW_TEXT,
    COMMENT,
    RCDATA_TEXT,
};

typedef struct {
    Array(Tag) tags;
} Scanner;

#define MAX(a, b) ((a) > (b) ? (a) : (b))

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static unsigned serialize(Scanner *scanner, char *buffer) {
    uint16_t tag_count = scanner->tags.size > UINT16_MAX ? UINT16_MAX : scanner->tags.size;
    uint16_t serialized_tag_count = 0;

    unsigned size = sizeof(tag_count);
    memcpy(&buffer[size], &tag_count, sizeof(tag_count));
    size += sizeof(tag_count);

    for (; serialized_tag_count < tag_count; serialized_tag_count++) {
        Tag tag = scanner->tags.contents[serialized_tag_count];
        if (tag.type == CUSTOM) {
            unsigned name_length = tag.custom_tag_name.size;
            if (name_length > UINT8_MAX) {
                name_length = UINT8_MAX;
            }
            if (size + 2 + name_length >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
                break;
            }
            buffer[size++] = (char)tag.type;
            buffer[size++] = (char)name_length;
            strncpy(&buffer[size], tag.custom_tag_name.contents, name_length);
            size += name_length;
        } else {
            if (size + 1 >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
                break;
            }
            buffer[size++] = (char)tag.type;
        }
    }

    memcpy(&buffer[0], &serialized_tag_count, sizeof(serialized_tag_count));
    return size;
}

static void deserialize(Scanner *scanner, const char *buffer, unsigned length) {
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        tag_free(&scanner->tags.contents[i]);
    }
    array_clear(&scanner->tags);

    if (length > 0) {
        unsigned size = 0;
        uint16_t tag_count = 0;
        uint16_t serialized_tag_count = 0;

        memcpy(&serialized_tag_count, &buffer[size], sizeof(serialized_tag_count));
        size += sizeof(serialized_tag_count);

        memcpy(&tag_count, &buffer[size], sizeof(tag_count));
        size += sizeof(tag_count);

        array_reserve(&scanner->tags, tag_count);
        if (tag_count > 0) {
            unsigned iter = 0;
            for (iter = 0; iter < serialized_tag_count; iter++) {
                Tag tag = tag_new();
                tag.type = (TagType)(uint8_t)buffer[size++];
                if (tag.type == CUSTOM) {
                    uint16_t name_length = (uint8_t)buffer[size++];
                    array_reserve(&tag.custom_tag_name, name_length);
                    tag.custom_tag_name.size = name_length;
                    memcpy(tag.custom_tag_name.contents, &buffer[size], name_length);
                    size += name_length;
                }
                array_push(&scanner->tags, tag);
            }
            // add zero tags if we didn't read enough, this is because the
            // buffer had no more room but we held more tags.
            for (; iter < tag_count; iter++) {
                array_push(&scanner->tags, tag_new());
            }
        }
    }
}

// A tag name starts with a letter; it may then contain `_`, `.` and
// non-ASCII characters as well (`<foo_bar>`, `<x.y>`).
static String scan_tag_name(TSLexer *lexer) {
    String tag_name = array_new();
    if (!iswalpha(lexer->lookahead)) {
        return tag_name;
    }
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == ':' ||
           lexer->lookahead == '_' || lexer->lookahead == '.' || lexer->lookahead >= 0x80) {
        array_push(&tag_name, towupper(lexer->lookahead));
        advance(lexer);
    }
    return tag_name;
}

// A "bogus comment" (HTML living standard): `<?xml ...?>`, `<![if IE]>`,
// `<![endif]>`, `<!DOCCTYPE html>` ... run to the next `>` and are comments.
static bool scan_bogus_comment(TSLexer *lexer) {
    while (!lexer->eof(lexer) && lexer->lookahead != '>') {
        advance(lexer);
    }
    if (lexer->lookahead == '>') {
        advance(lexer);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

// `<![CDATA[ ... ]]>` in foreign content (SVG, MathML), kept as a comment.
static bool scan_cdata_section(TSLexer *lexer) {
    unsigned brackets = 0;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '>' && brackets >= 2) {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = COMMENT;
            return true;
        }
        brackets = lexer->lookahead == ']' ? brackets + 1 : 0;
        advance(lexer);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

static bool in_foreign_content(Scanner *scanner);
static bool scan_comment(TSLexer *lexer);

// After `<!`: a comment, a doctype (left to the grammar), a CDATA section in
// foreign content, or a bogus comment.
static bool scan_markup_declaration(Scanner *scanner, TSLexer *lexer) {
    if (lexer->lookahead == '-') {
        advance(lexer);
        if (lexer->lookahead == '-') {
            advance(lexer);
            return scan_comment(lexer);
        }
        return scan_bogus_comment(lexer);
    }
    if (lexer->lookahead == 'd' || lexer->lookahead == 'D') {
        static const char DOCTYPE[] = "DOCTYPE";
        unsigned i = 0;
        while (i < sizeof(DOCTYPE) - 1 && (unsigned)towupper(lexer->lookahead) == (unsigned char)DOCTYPE[i]) {
            advance(lexer);
            i++;
        }
        if (i == sizeof(DOCTYPE) - 1) {
            return false;
        }
        return scan_bogus_comment(lexer);
    }
    if (lexer->lookahead == '[') {
        static const char CDATA[] = "[CDATA[";
        unsigned i = 0;
        while (i < sizeof(CDATA) - 1 && lexer->lookahead == CDATA[i]) {
            advance(lexer);
            i++;
        }
        if (i == sizeof(CDATA) - 1 && in_foreign_content(scanner)) {
            return scan_cdata_section(lexer);
        }
    }
    return scan_bogus_comment(lexer);
}

// After `<!--`.
static bool scan_comment(TSLexer *lexer) {

    unsigned dashes = 0;
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '-':
                ++dashes;
                break;
            case '>':
                if (dashes >= 2) {
                    lexer->result_symbol = COMMENT;
                    advance(lexer);
                    lexer->mark_end(lexer);
                    return true;
                }
                dashes = 0;
                break;
            case '!':
                // `--!>` also ends a comment.
                if (dashes >= 2) {
                    advance(lexer);
                    if (lexer->lookahead == '>') {
                        lexer->result_symbol = COMMENT;
                        advance(lexer);
                        lexer->mark_end(lexer);
                        return true;
                    }
                    dashes = 0;
                    continue;
                }
                dashes = 0;
                break;
            default:
                dashes = 0;
        }
        advance(lexer);
    }
    return false;
}

static bool scan_raw_text(Scanner *scanner, TSLexer *lexer) {
    if (scanner->tags.size == 0) {
        return false;
    }

    lexer->mark_end(lexer);

    const char *end_delimiter = array_back(&scanner->tags)->type == SCRIPT ? "</SCRIPT" : "</STYLE";

    unsigned delimiter_index = 0;
    while (lexer->lookahead) {
        if (towupper(lexer->lookahead) == end_delimiter[delimiter_index]) {
            delimiter_index++;
            if (delimiter_index == strlen(end_delimiter)) {
                break;
            }
            advance(lexer);
        } else {
            delimiter_index = 0;
            advance(lexer);
            lexer->mark_end(lexer);
        }
    }

    lexer->result_symbol = RAW_TEXT;
    return true;
}

static bool in_foreign_content(Scanner *scanner) {
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        TagType ancestor = scanner->tags.contents[i].type;
        if (ancestor == SVG || ancestor == MATH) {
            return true;
        }
    }
    return false;
}

// `<title>` and `<textarea>` hold RCDATA (escapable raw text), except inside
// foreign content, where e.g. SVG's `<title>` is an ordinary element.
static bool in_rcdata_element(Scanner *scanner) {
    if (scanner->tags.size == 0) {
        return false;
    }
    TagType type = array_back(&scanner->tags)->type;
    if (type != TITLE && type != TEXTAREA) {
        return false;
    }
    return !in_foreign_content(scanner);
}

static const char *rcdata_end_delimiter(TagType type) { return type == TITLE ? "</TITLE" : "</TEXTAREA"; }

// Looks ahead (past the current token end) for `end_delimiter`, matched without
// case and followed by whitespace, `/` or `>`.
static bool has_end_tag_ahead(TSLexer *lexer, const char *end_delimiter) {
    const unsigned delimiter_length = (unsigned)strlen(end_delimiter);
    unsigned delimiter_index = 0;
    while (!lexer->eof(lexer)) {
        if (delimiter_index == delimiter_length) {
            if (iswspace(lexer->lookahead) || lexer->lookahead == '/' || lexer->lookahead == '>') {
                return true;
            }
            delimiter_index = 0;
            continue;
        }
        if ((unsigned)towupper(lexer->lookahead) == (unsigned char)end_delimiter[delimiter_index]) {
            delimiter_index++;
            advance(lexer);
        } else if (delimiter_index > 0) {
            // Re-examine the current character: it may start the delimiter.
            delimiter_index = 0;
        } else {
            advance(lexer);
        }
    }
    return false;
}

// Scans RCDATA text up to (not including) the element's end tag or a character
// reference, leaving out leading and trailing whitespace like `text` does.
static bool scan_rcdata_text(Scanner *scanner, TSLexer *lexer) {
    const char *end_delimiter = rcdata_end_delimiter(array_back(&scanner->tags)->type);
    const unsigned delimiter_length = (unsigned)strlen(end_delimiter);

    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    bool has_content = false;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '<') {
            unsigned delimiter_index = 0;
            while (delimiter_index < delimiter_length &&
                   (unsigned)towupper(lexer->lookahead) == (unsigned char)end_delimiter[delimiter_index]) {
                advance(lexer);
                delimiter_index++;
            }
            if (delimiter_index == delimiter_length &&
                (iswspace(lexer->lookahead) || lexer->lookahead == '/' || lexer->lookahead == '>' ||
                 lexer->eof(lexer))) {
                break;
            }
            // Not the end tag: what was consumed is text. Re-examine the
            // current character, which may start another `<` or a `&`.
            lexer->mark_end(lexer);
            has_content = true;
            continue;
        }

        if (lexer->lookahead == '&') {
            advance(lexer);
            if (lexer->lookahead == '#' || (lexer->lookahead < 128 && iswalpha(lexer->lookahead))) {
                // A character reference: leave it to the `entity` token.
                break;
            }
            lexer->mark_end(lexer);
            has_content = true;
            continue;
        }

        bool is_space = iswspace(lexer->lookahead);
        advance(lexer);
        if (!is_space) {
            lexer->mark_end(lexer);
            has_content = true;
        }
    }

    if (has_content) {
        lexer->result_symbol = RCDATA_TEXT;
        return true;
    }
    return false;
}

static void pop_tag(Scanner *scanner) {
    Tag popped_tag = array_pop(&scanner->tags);
    tag_free(&popped_tag);
}

static bool scan_implicit_end_tag(Scanner *scanner, TSLexer *lexer, bool slash_consumed) {
    Tag *parent = scanner->tags.size == 0 ? NULL : array_back(&scanner->tags);

    bool is_closing_tag = slash_consumed;
    if (!slash_consumed && lexer->lookahead == '/') {
        is_closing_tag = true;
        advance(lexer);
    } else if (!slash_consumed) {
        if (parent && tag_is_void(parent)) {
            pop_tag(scanner);
            lexer->result_symbol = IMPLICIT_END_TAG;
            return true;
        }
    }

    String tag_name = scan_tag_name(lexer);
    if (tag_name.size == 0 && !lexer->eof(lexer)) {
        array_delete(&tag_name);
        return false;
    }

    Tag next_tag = tag_for_name(tag_name);

    if (is_closing_tag) {
        // The tag correctly closes the topmost element on the stack
        if (scanner->tags.size > 0 && tag_eq(array_back(&scanner->tags), &next_tag)) {
            tag_free(&next_tag);
            return false;
        }

        // Otherwise, dig deeper and queue implicit end tags (to be nice in
        // the case of malformed HTML)
        for (unsigned i = scanner->tags.size; i > 0; i--) {
            if (scanner->tags.contents[i - 1].type == next_tag.type) {
                pop_tag(scanner);
                lexer->result_symbol = IMPLICIT_END_TAG;
                tag_free(&next_tag);
                return true;
            }
        }
    } else if (
        parent &&
        (
            !tag_can_contain(parent, &next_tag) ||
            (tag_end_is_optional_at_eof(parent) && lexer->eof(lexer))
        )
    ) {
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        tag_free(&next_tag);
        return true;
    }

    tag_free(&next_tag);
    return false;
}

static bool scan_start_tag_name(Scanner *scanner, TSLexer *lexer) {
    String tag_name = scan_tag_name(lexer);
    if (tag_name.size == 0) {
        array_delete(&tag_name);
        return false;
    }

    Tag tag;
    TagType type = tag_type_for_name(&tag_name);
    if ((type == TITLE || type == TEXTAREA) && !in_foreign_content(scanner)) {
        // RCDATA runs to the matching end tag, so an unclosed `<title>` would
        // swallow the rest of the document. Only treat the content as RCDATA if
        // that end tag exists; otherwise keep the element as an ordinary one
        // (a custom-typed tag with the same name, so no RCDATA is scanned).
        lexer->mark_end(lexer);
        if (has_end_tag_ahead(lexer, rcdata_end_delimiter(type))) {
            tag = tag_for_name(tag_name);
        } else {
            tag = tag_new();
            tag.type = CUSTOM;
            tag.custom_tag_name = tag_name;
        }
    } else {
        tag = tag_for_name(tag_name);
    }
    array_push(&scanner->tags, tag);
    switch (tag.type) {
        case SCRIPT:
            lexer->result_symbol = SCRIPT_START_TAG_NAME;
            break;
        case STYLE:
            lexer->result_symbol = STYLE_START_TAG_NAME;
            break;
        default:
            lexer->result_symbol = START_TAG_NAME;
            break;
    }
    return true;
}

static bool scan_end_tag_name(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    String tag_name = scan_tag_name(lexer);

    if (tag_name.size == 0) {
        array_delete(&tag_name);
        return false;
    }

    Tag tag = tag_for_name(tag_name);
    bool result = true;
    if (valid_symbols[END_TAG_NAME] && scanner->tags.size > 0 && tag_eq(array_back(&scanner->tags), &tag)) {
        pop_tag(scanner);
        lexer->result_symbol = END_TAG_NAME;
    } else if (valid_symbols[ERRONEOUS_END_TAG_NAME]) {
        lexer->result_symbol = ERRONEOUS_END_TAG_NAME;
    } else {
        result = false;
    }

    tag_free(&tag);
    return result;
}

static bool scan_self_closing_tag_delimiter(Scanner *scanner, TSLexer *lexer) {
    advance(lexer);
    if (lexer->lookahead == '>') {
        advance(lexer);
        if (scanner->tags.size > 0) {
            pop_tag(scanner);
            lexer->result_symbol = SELF_CLOSING_TAG_DELIMITER;
        }
        return true;
    }
    return false;
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME]) {
        return scan_raw_text(scanner, lexer);
    }

    if (valid_symbols[RCDATA_TEXT] && !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME] &&
        in_rcdata_element(scanner)) {
        return scan_rcdata_text(scanner, lexer);
    }

    bool skipped_whitespace = false;
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
        skipped_whitespace = true;
    }

    switch (lexer->lookahead) {
        case '<':
            lexer->mark_end(lexer);
            advance(lexer);

            if (lexer->lookahead == '!') {
                advance(lexer);
                return scan_markup_declaration(scanner, lexer);
            }

            if (lexer->lookahead == '?') {
                return scan_bogus_comment(lexer);
            }

            if (lexer->lookahead == '/') {
                advance(lexer);
                if (!iswalpha(lexer->lookahead)) {
                    // `</>` or `</3`: not an end tag (a bogus comment).
                    return scan_bogus_comment(lexer);
                }
                return valid_symbols[IMPLICIT_END_TAG] && scan_implicit_end_tag(scanner, lexer, true);
            }

            if (valid_symbols[IMPLICIT_END_TAG]) {
                return scan_implicit_end_tag(scanner, lexer, false);
            }
            break;

        case '\0':
            if (valid_symbols[IMPLICIT_END_TAG]) {
                return scan_implicit_end_tag(scanner, lexer, false);
            }
            break;

        case '/':
            if (valid_symbols[SELF_CLOSING_TAG_DELIMITER]) {
                return scan_self_closing_tag_delimiter(scanner, lexer);
            }
            break;

        default:
            // A stray end tag outside any element (`</p>` at top level) is only
            // valid as an `erroneous_end_tag`, so ERRONEOUS_END_TAG_NAME alone
            // must be scanned too.
            if ((valid_symbols[START_TAG_NAME] || valid_symbols[END_TAG_NAME] ||
                 valid_symbols[ERRONEOUS_END_TAG_NAME]) &&
                !valid_symbols[RAW_TEXT]) {
                if (valid_symbols[START_TAG_NAME]) {
                    // `< b` is text, not a tag.
                    return !skipped_whitespace && scan_start_tag_name(scanner, lexer);
                }
                return scan_end_tag_name(scanner, lexer, valid_symbols);
            }
    }

    return false;
}

void *tree_sitter_html_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    return scanner;
}

bool tree_sitter_html_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    return scan(scanner, lexer, valid_symbols);
}

unsigned tree_sitter_html_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    return serialize(scanner, buffer);
}

void tree_sitter_html_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    deserialize(scanner, buffer, length);
}

void tree_sitter_html_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        tag_free(&scanner->tags.contents[i]);
    }
    array_delete(&scanner->tags);
    ts_free(scanner);
}
