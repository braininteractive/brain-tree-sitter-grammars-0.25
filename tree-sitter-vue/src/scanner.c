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
    RCDATA_TEXT, // the text of root-level custom blocks
    TEMPLATE_START_TAG_NAME,
    TEXT_FRAGMENT,
    INTERPOLATION_TEXT,
    V_PRE,
};

typedef struct {
    Array(Tag) tags;
    // The open elements that did not fit in the serialization buffer: how many
    // there are and where they sit in the stack (just above the serialized
    // ones). Each behaves as `placeholder` (`tag_new()`), exactly as when every
    // one of them was a stack entry, but deserializing no longer takes time
    // proportional to the nesting depth.
    unsigned unknown_index;
    unsigned unknown_count;
    Tag placeholder;
    // Depth of the element that holds `v-pre` (0: none): Vue reads no
    // interpolation inside it.
    uint16_t v_pre_depth;
} Scanner;

#define MAX(a, b) ((a) > (b) ? (a) : (b))

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// #define advance(lexer)                                                                                                 \
//     do {                                                                                                               \
//         printf("advance %c, line: %d\n", lexer->lookahead, __LINE__);                                                  \
//         (lexer->advance)(lexer, false);                                                                                \
//     } while (0)
//
// #define skip(lexer) \
//     do { \
//         printf("skip %c, line: %d\n", lexer->lookahead, __LINE__); \
//         (lexer->advance)(lexer, true); \
//     } while (0)

// The number of open elements.
static inline unsigned stack_size(const Scanner *scanner) { return scanner->tags.size + scanner->unknown_count; }

// The open element at `index`, 0 being the outermost.
static inline Tag *stack_at(Scanner *scanner, unsigned index) {
    if (index < scanner->unknown_index) {
        return &scanner->tags.contents[index];
    }
    if (index < scanner->unknown_index + scanner->unknown_count) {
        return &scanner->placeholder;
    }
    return &scanner->tags.contents[index - scanner->unknown_count];
}

// The innermost open element; the stack must not be empty.
static inline Tag *stack_back(Scanner *scanner) { return stack_at(scanner, stack_size(scanner) - 1); }

static inline void push_tag(Scanner *scanner, Tag tag) { array_push(&scanner->tags, tag); }

static void pop_tag(Scanner *scanner) {
    if (scanner->unknown_count > 0 && scanner->tags.size == scanner->unknown_index) {
        scanner->unknown_count--;
    } else {
        Tag popped_tag = array_pop(&scanner->tags);
        tag_free(&popped_tag);
        if (scanner->unknown_index > scanner->tags.size) {
            scanner->unknown_index = scanner->tags.size;
        }
    }
    if (stack_size(scanner) < scanner->v_pre_depth) {
        scanner->v_pre_depth = 0;
    }
}

static unsigned serialize(Scanner *scanner, char *buffer) {
    uint16_t tag_count = stack_size(scanner) > UINT16_MAX ? UINT16_MAX : stack_size(scanner);
    uint16_t serialized_tag_count = 0;

    unsigned size = sizeof(tag_count);
    memcpy(&buffer[size], &tag_count, sizeof(tag_count));
    size += sizeof(tag_count);
    memcpy(&buffer[size], &scanner->v_pre_depth, sizeof(scanner->v_pre_depth));
    size += sizeof(scanner->v_pre_depth);

    for (; serialized_tag_count < tag_count; serialized_tag_count++) {
        const Tag *tag = stack_at(scanner, serialized_tag_count);
        if (tag->type == CUSTOM) {
            unsigned name_length = tag->custom_tag_name.size;
            if (name_length > UINT8_MAX) {
                name_length = UINT8_MAX;
            }
            if (size + 2 + name_length >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
                break;
            }
            buffer[size++] = (char)tag->type;
            buffer[size++] = (char)name_length;
            strncpy(&buffer[size], tag->custom_tag_name.contents, name_length);
            size += name_length;
        } else {
            if (size + 1 >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
                break;
            }
            buffer[size++] = (char)tag->type;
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
    scanner->v_pre_depth = 0;
    scanner->unknown_index = 0;
    scanner->unknown_count = 0;

    if (length > 0) {
        unsigned size = 0;
        uint16_t tag_count = 0;
        uint16_t serialized_tag_count = 0;

        memcpy(&serialized_tag_count, &buffer[size], sizeof(serialized_tag_count));
        size += sizeof(serialized_tag_count);

        memcpy(&tag_count, &buffer[size], sizeof(tag_count));
        size += sizeof(tag_count);

        memcpy(&scanner->v_pre_depth, &buffer[size], sizeof(scanner->v_pre_depth));
        size += sizeof(scanner->v_pre_depth);

        array_reserve(&scanner->tags, serialized_tag_count);
        if (tag_count > 0) {
            unsigned iter = 0;
            for (iter = 0; iter < serialized_tag_count; iter++) {
                Tag tag = tag_new();
                tag.type = (TagType)buffer[size++];
                if (tag.type == CUSTOM) {
                    uint16_t name_length = (uint8_t)buffer[size++];
                    array_reserve(&tag.custom_tag_name, name_length);
                    tag.custom_tag_name.size = name_length;
                    memcpy(tag.custom_tag_name.contents, &buffer[size], name_length);
                    size += name_length;
                }
                push_tag(scanner, tag);
            }
            // The buffer had no more room for the other tags: they are
            // unknown, kept as a count above the ones read.
            scanner->unknown_index = scanner->tags.size;
            scanner->unknown_count = tag_count - iter;
        }
    }
}

static String scan_tag_name(TSLexer *lexer, bool *has_upper) {
    String tag_name = array_new();
    *has_upper = false;
    // As in the HTML scanner: a letter, then the name characters of custom
    // elements. `.` also names namespaced components (`<Form.Input>`).
    if (!iswalpha(lexer->lookahead)) {
        return tag_name;
    }
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == ':' ||
           lexer->lookahead == '_' || lexer->lookahead == '.' || lexer->lookahead >= 0x80) {
        if (iswupper(lexer->lookahead)) {
            *has_upper = true;
        }
        array_push(&tag_name, towupper(lexer->lookahead));
        advance(lexer);
    }
    return tag_name;
}

// The Vue compiler gives HTML meaning (void elements, RCDATA) only to
// lower-case tag names: `<Input>`, `<Link>`, `<Col>` are components. Other
// names are custom-typed, and still match their end tag without case.
static Tag tag_for_vue_name(String name, bool has_upper) {
    if (!has_upper) {
        return tag_for_name(name);
    }
    TagType type = tag_type_for_name(&name);
    if (type == TEMPLATE || type == SCRIPT || type == STYLE) {
        return tag_for_name(name);
    }
    Tag tag = tag_new();
    tag.type = CUSTOM;
    tag.custom_tag_name = name;
    return tag;
}

// After `<!`. As in the Vue compiler, a comment ends at the first `-->` (or
// `--->`...), the dashes of `<!--` included, so `<!-->` and `<!--->` are
// complete (empty) comments; one that is not closed runs to the end of the file.
static bool scan_comment(TSLexer *lexer) {
    if (lexer->lookahead != '-') {
        return false;
    }
    advance(lexer);
    if (lexer->lookahead != '-') {
        return false;
    }
    advance(lexer);

    unsigned dashes = 2;
    while (!lexer->eof(lexer)) {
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
            default:
                dashes = 0;
        }
        advance(lexer);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

static bool scan_raw_text(Scanner *scanner, TSLexer *lexer) {
    if (stack_size(scanner) == 0) {
        return false;
    }

    lexer->mark_end(lexer);

    const char *end_delimiter = stack_back(scanner)->type == SCRIPT ? "</SCRIPT" : "</STYLE";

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

static bool scan_implicit_end_tag(Scanner *scanner, TSLexer *lexer) {
    Tag *parent = stack_size(scanner) == 0 ? NULL : stack_back(scanner);

    bool is_closing_tag = false;
    if (lexer->lookahead == '/') {
        is_closing_tag = true;
        advance(lexer);
    } else {
        if (parent && tag_is_void(parent)) {
            pop_tag(scanner);
            lexer->result_symbol = IMPLICIT_END_TAG;
            return true;
        }
    }

    bool has_upper;
    String tag_name = scan_tag_name(lexer, &has_upper);
    if (tag_name.size == 0 && !lexer->eof(lexer)) {
        array_delete(&tag_name);
        return false;
    }

    Tag next_tag = tag_for_vue_name(tag_name, has_upper);

    if (is_closing_tag) {
        // The tag correctly closes the topmost element on the stack
        if (stack_size(scanner) > 0 && tag_eq(stack_back(scanner), &next_tag)) {
            tag_free(&next_tag);
            return false;
        }

        // Otherwise, dig deeper and queue implicit end tags (to be nice in
        // the case of malformed HTML). The unknown tags all have the type of
        // `placeholder`.
        bool is_open = scanner->unknown_count > 0 && scanner->placeholder.type == next_tag.type;
        for (unsigned i = scanner->tags.size; i > 0 && !is_open; i--) {
            is_open = scanner->tags.contents[i - 1].type == next_tag.type;
        }
        if (is_open) {
            pop_tag(scanner);
            lexer->result_symbol = IMPLICIT_END_TAG;
            tag_free(&next_tag);
            return true;
        }
    } else if (parent && (parent->type == HTML || parent->type == HEAD || parent->type == BODY) && lexer->eof(lexer)) {
        // The Vue compiler closes an element only at its end tag (or an
        // ancestor's): no HTML optional-end-tag rules (`<p><div></div></p>`
        // nests).
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        tag_free(&next_tag);
        return true;
    }

    tag_free(&next_tag);
    return false;
}

// At the top level of the file, `<template lang="...">` with a language other
// than HTML: looks ahead through the start tag's attributes.
static bool template_has_foreign_lang(TSLexer *lexer) {
    for (;;) {
        while (iswspace(lexer->lookahead) || lexer->lookahead == '/') {
            advance(lexer);
        }
        if (lexer->eof(lexer) || lexer->lookahead == '>') {
            return false;
        }
        char name[5];
        unsigned length = 0;
        while (!lexer->eof(lexer) && !iswspace(lexer->lookahead) && lexer->lookahead != '=' &&
               lexer->lookahead != '>' && lexer->lookahead != '/') {
            if (length < sizeof(name)) {
                name[length] = (char)towlower(lexer->lookahead);
            }
            length++;
            advance(lexer);
        }
        while (iswspace(lexer->lookahead)) {
            advance(lexer);
        }
        if (lexer->lookahead != '=') {
            continue;
        }
        advance(lexer);
        while (iswspace(lexer->lookahead)) {
            advance(lexer);
        }
        int32_t quote = 0;
        if (lexer->lookahead == '"' || lexer->lookahead == '\'') {
            quote = lexer->lookahead;
            advance(lexer);
        }
        char value[5];
        unsigned value_length = 0;
        while (!lexer->eof(lexer) &&
               (quote ? lexer->lookahead != quote : !iswspace(lexer->lookahead) && lexer->lookahead != '>')) {
            if (value_length < sizeof(value)) {
                value[value_length] = (char)towlower(lexer->lookahead);
            }
            value_length++;
            advance(lexer);
        }
        if (quote && lexer->lookahead == quote) {
            advance(lexer);
        }
        if (length == 4 && memcmp(name, "lang", 4) == 0) {
            return !(value_length == 4 && memcmp(value, "html", 4) == 0);
        }
    }
}

static bool scan_start_tag_name(Scanner *scanner, TSLexer *lexer) {
    bool has_upper;
    String tag_name = scan_tag_name(lexer, &has_upper);

    if (tag_name.size == 0) {
        array_delete(&tag_name);
        return false;
    }

    Tag tag = tag_for_vue_name(tag_name, has_upper);
    TSSymbol symbol = START_TAG_NAME;
    switch (tag.type) {
        case TEMPLATE:
            symbol = TEMPLATE_START_TAG_NAME;
            if (stack_size(scanner) == 0) {
                // The body of `<template lang="pug">` is text: the tag is kept
                // custom-typed (named TEMPLATE), like a custom block.
                lexer->mark_end(lexer);
                if (template_has_foreign_lang(lexer)) {
                    tag_free(&tag);
                    tag = tag_new();
                    tag.type = CUSTOM;
                    array_push(&tag.custom_tag_name, 'T');
                    array_push(&tag.custom_tag_name, 'E');
                    array_push(&tag.custom_tag_name, 'M');
                    array_push(&tag.custom_tag_name, 'P');
                    array_push(&tag.custom_tag_name, 'L');
                    array_push(&tag.custom_tag_name, 'A');
                    array_push(&tag.custom_tag_name, 'T');
                    array_push(&tag.custom_tag_name, 'E');
                }
            }
            break;
        case SCRIPT:
            symbol = SCRIPT_START_TAG_NAME;
            break;
        case STYLE:
            symbol = STYLE_START_TAG_NAME;
            break;
        default:
            break;
    }
    push_tag(scanner, tag);
    lexer->result_symbol = symbol;
    return true;
}

static bool scan_end_tag_name(Scanner *scanner, TSLexer *lexer) {
    bool has_upper;
    String tag_name = scan_tag_name(lexer, &has_upper);

    if (tag_name.size == 0) {
        array_delete(&tag_name);
        return false;
    }

    Tag tag = tag_for_vue_name(tag_name, has_upper);
    if (stack_size(scanner) > 0 && tag_eq(stack_back(scanner), &tag)) {
        pop_tag(scanner);
        lexer->result_symbol = END_TAG_NAME;
    } else {
        lexer->result_symbol = ERRONEOUS_END_TAG_NAME;
    }

    tag_free(&tag);
    return true;
}

static bool scan_self_closing_tag_delimiter(Scanner *scanner, TSLexer *lexer) {
    advance(lexer);
    if (lexer->lookahead == '>') {
        advance(lexer);
        if (stack_size(scanner) > 0) {
            pop_tag(scanner);
            lexer->result_symbol = SELF_CLOSING_TAG_DELIMITER;
        }
        return true;
    }
    return false;
}

static bool in_foreign_content(Scanner *scanner) {
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        TagType type = scanner->tags.contents[i].type;
        if (type == SVG || type == MATH) {
            return true;
        }
    }
    // The unknown tags all have the type of `placeholder`.
    return scanner->unknown_count > 0 && (scanner->placeholder.type == SVG || scanner->placeholder.type == MATH);
}

static inline bool is_tag_name_end(int32_t c) { return iswspace(c) || c == '/' || c == '>'; }

// Consumes `name` (upper case) matched without case; true if all of it matched.
static bool scan_name(TSLexer *lexer, const char *name, unsigned length) {
    for (unsigned i = 0; i < length; i++) {
        if ((unsigned)towupper(lexer->lookahead) != (unsigned char)name[i]) {
            return false;
        }
        advance(lexer);
    }
    return true;
}

static void tag_upper_name(const Tag *tag, const char **name, unsigned *length) {
    if (tag->type == CUSTOM) {
        *name = tag->custom_tag_name.contents;
        *length = tag->custom_tag_name.size;
    } else {
        *name = tag_type_name(tag->type);
        *length = (unsigned)strlen(*name);
    }
}

// Top-level blocks other than `<template>`, `<script>` and `<style>` (custom
// blocks: `<i18n>`, `<docs>`, ...) and `<template lang="pug">` hold text up to
// their end tag; the Vue SFC compiler does not parse it.
static bool in_text_block(Scanner *scanner) {
    if (stack_size(scanner) != 1) {
        return false;
    }
    TagType type = stack_at(scanner, 0)->type;
    return type != TEMPLATE && type != SCRIPT && type != STYLE;
}

// `<textarea>` and `<title>` (outside SVG and MathML) hold text, interpolations
// and character references, as in the Vue template compiler.
static bool in_rcdata_element(Scanner *scanner) {
    if (stack_size(scanner) == 0) {
        return false;
    }
    TagType type = stack_back(scanner)->type;
    return (type == TEXTAREA || type == TITLE) && !in_foreign_content(scanner);
}

// The text of a text block, without leading and trailing whitespace, up to
// `</name` followed by whitespace, `/` or `>`.
static bool scan_block_text(Scanner *scanner, TSLexer *lexer) {
    const char *name;
    unsigned length;
    tag_upper_name(stack_back(scanner), &name, &length);

    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    bool has_content = false;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '<') {
            advance(lexer);
            if (lexer->lookahead == '/') {
                advance(lexer);
                if (scan_name(lexer, name, length) && (is_tag_name_end(lexer->lookahead) || lexer->eof(lexer))) {
                    break;
                }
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

// Between nodes of an element's content (not inside a tag, not in error recovery).
static inline bool in_element_content(const bool *valid_symbols) {
    return valid_symbols[IMPLICIT_END_TAG] && !valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] &&
           !valid_symbols[END_TAG_NAME];
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    // Zero-width mark after a `v-pre` attribute: the element being opened
    // (on top of the stack) and its content are not compiled.
    if (valid_symbols[V_PRE] && !valid_symbols[TEXT_FRAGMENT]) {
        if (scanner->v_pre_depth == 0) {
            scanner->v_pre_depth = stack_size(scanner);
        }
        lexer->result_symbol = V_PRE;
        return true;
    }

    if (valid_symbols[RCDATA_TEXT] && !valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] &&
        !valid_symbols[END_TAG_NAME] && in_text_block(scanner)) {
        return scan_block_text(scanner, lexer);
    }

    // A void element ends right after its start tag: the text that follows is
    // its parent's content.
    if (in_element_content(valid_symbols) && stack_size(scanner) > 0 && tag_is_void(stack_back(scanner)) &&
        lexer->lookahead != '<') {
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        return true;
    }

    bool is_error_recovery = valid_symbols[START_TAG_NAME] && valid_symbols[RAW_TEXT];
    // In `<textarea>` and `<title>`, a `<` that does not start the end tag is
    // text too (`<textarea><b></textarea>`).
    bool rcdata_lt = lexer->lookahead == '<' && valid_symbols[TEXT_FRAGMENT] && in_rcdata_element(scanner);
    if (!is_error_recovery && (lexer->lookahead != '<' || rcdata_lt) &&
        (valid_symbols[TEXT_FRAGMENT] || valid_symbols[INTERPOLATION_TEXT])) {
        bool advanced_once = false;
        bool has_content = false;

        if (!valid_symbols[COMMENT]) {
            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
        }

        while (!lexer->eof(lexer)) {
            switch (lexer->lookahead) {
                case '<':
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (valid_symbols[INTERPOLATION_TEXT]) {
                        // `{{ a < b }}`: only `}}` ends an interpolation.
                        advanced_once = true;
                        break;
                    }
                    if (in_rcdata_element(scanner)) {
                        if (lexer->lookahead == '/') {
                            const char *name;
                            unsigned length;
                            advance(lexer);
                            tag_upper_name(stack_back(scanner), &name, &length);
                            if (scan_name(lexer, name, length) && is_tag_name_end(lexer->lookahead)) {
                                goto loop_exit;
                            }
                        }
                        advanced_once = true;
                        has_content = true;
                        lexer->mark_end(lexer);
                        break;
                    }
                    if (iswalpha(lexer->lookahead) || lexer->lookahead == '!' || lexer->lookahead == '?' ||
                        lexer->lookahead == '/') {
                        goto loop_exit;
                    }
                    advanced_once = true;
                    has_content = true;
                    lexer->mark_end(lexer);
                    break;

                case '{':
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == '{' && scanner->v_pre_depth == 0) {
                        goto loop_exit;
                    }
                    advanced_once = true;
                    has_content = true;
                    lexer->mark_end(lexer);
                    break;

                case '&':
                    if (!valid_symbols[INTERPOLATION_TEXT]) {
                        lexer->mark_end(lexer);
                        advance(lexer);
                        if (lexer->lookahead == '#' || (lexer->lookahead < 128 && iswalpha(lexer->lookahead))) {
                            goto loop_exit;
                        }
                        advanced_once = true;
                        has_content = true;
                        lexer->mark_end(lexer);
                        break;
                    }
                    advance(lexer);
                    advanced_once = true;
                    break;

                case '}':
                    if (valid_symbols[INTERPOLATION_TEXT]) {
                        lexer->mark_end(lexer);
                        advance(lexer);
                        if (lexer->lookahead == '}') {
                            lexer->result_symbol = INTERPOLATION_TEXT;
                            return advanced_once;
                        }
                        break;
                    }
                    advance(lexer);
                    advanced_once = true;
                    has_content = true;
                    lexer->mark_end(lexer);
                    break;

                case '\r':
                    advance(lexer);
                    // Mirror `default` case behavior if this is _not_ a CRLF, otherwise fallthrough and handle newline
                    if (lexer->lookahead != '\n') {
                        advanced_once = true;
                        advance(lexer);
                        break;
                    }
                case '\n':
                    if (valid_symbols[TEXT_FRAGMENT]) {
                        lexer->mark_end(lexer);
                        while (iswspace(lexer->lookahead)) {
                            if (advanced_once) {
                                advance(lexer);
                            } else {
                                skip(lexer);
                            }
                        }
                        if (lexer->lookahead == '<') {
                            goto loop_exit;
                        }
                    } else {
                        advance(lexer);
                    }
                    break;

                default: {
                    advanced_once |= lexer->lookahead != '\n';
                    bool is_space = iswspace(lexer->lookahead);
                    advance(lexer);
                    if (!is_space) {
                        // Keeps the end of the text current, for text that runs to
                        // the end of the file; every other exit marks it itself.
                        lexer->mark_end(lexer);
                        has_content = true;
                    }
                    break;
                }
            }
        }

        if (lexer->eof(lexer)) {
            // Text running to the end of the file (stray characters after the
            // last block).
            if (has_content && valid_symbols[TEXT_FRAGMENT]) {
                lexer->result_symbol = TEXT_FRAGMENT;
                return true;
            }
            return false;
        }

    loop_exit:
        if (advanced_once) {
            lexer->result_symbol = TEXT_FRAGMENT;
            return true;
        }
        if (rcdata_lt) {
            return false;
        }
    }

    if (valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME]) {
        return scan_raw_text(scanner, lexer);
    }

    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    switch (lexer->lookahead) {
        case '<':
            lexer->mark_end(lexer);
            advance(lexer);

            if (lexer->lookahead == '!' && in_element_content(valid_symbols) && stack_size(scanner) > 0 &&
                tag_is_void(stack_back(scanner))) {
                // A void element ends at its start tag: a comment that
                // follows belongs to its parent.
                pop_tag(scanner);
                lexer->result_symbol = IMPLICIT_END_TAG;
                return true;
            }

            // A comment starts only where a node may (the base grammar's text
            // token is valid there), not inside a quoted attribute value
            // (`title="<!-- x -->"`).
            if (lexer->lookahead == '!' && !valid_symbols[RCDATA_TEXT]) {
                return false;
            }

            if (lexer->lookahead == '!') {
                advance(lexer);
                return scan_comment(lexer);
            }

            if (valid_symbols[IMPLICIT_END_TAG]) {
                return scan_implicit_end_tag(scanner, lexer);
            }
            break;

        case '\0':
            if (valid_symbols[IMPLICIT_END_TAG]) {
                return scan_implicit_end_tag(scanner, lexer);
            }
            break;

        case '/':
            if (valid_symbols[SELF_CLOSING_TAG_DELIMITER]) {
                return scan_self_closing_tag_delimiter(scanner, lexer);
            }
            break;

        default:
            if ((valid_symbols[START_TAG_NAME] || valid_symbols[END_TAG_NAME]) && !valid_symbols[RAW_TEXT]) {
                return valid_symbols[START_TAG_NAME] ? scan_start_tag_name(scanner, lexer)
                                                     : scan_end_tag_name(scanner, lexer);
            }
    }

    return false;
}

void *tree_sitter_vue_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    scanner->placeholder = tag_new();
    return scanner;
}

bool tree_sitter_vue_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    return scan(scanner, lexer, valid_symbols);
}

unsigned tree_sitter_vue_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    return serialize(scanner, buffer);
}

void tree_sitter_vue_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    deserialize(scanner, buffer, length);
}

void tree_sitter_vue_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        tag_free(array_get(&scanner->tags, i));
    }
    array_delete(&scanner->tags);
    ts_free(scanner);
}
