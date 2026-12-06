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
    // The open elements that did not fit in the serialization buffer: how many
    // there are and where they sit in the stack (just above the serialized
    // ones). Each behaves as `placeholder` (`tag_new()`), exactly as when every
    // one of them was a stack entry, but deserializing no longer takes time
    // proportional to the nesting depth.
    unsigned unknown_index;
    unsigned unknown_count;
    Tag placeholder;
} Scanner;

#define MAX(a, b) ((a) > (b) ? (a) : (b))

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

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
        return;
    }
    Tag popped_tag = array_pop(&scanner->tags);
    tag_free(&popped_tag);
    if (scanner->unknown_index > scanner->tags.size) {
        scanner->unknown_index = scanner->tags.size;
    }
}

static unsigned serialize(Scanner *scanner, char *buffer) {
    uint16_t tag_count = stack_size(scanner) > UINT16_MAX ? UINT16_MAX : stack_size(scanner);
    uint16_t serialized_tag_count = 0;

    unsigned size = sizeof(tag_count);
    memcpy(&buffer[size], &tag_count, sizeof(tag_count));
    size += sizeof(tag_count);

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

        array_reserve(&scanner->tags, serialized_tag_count);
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
                push_tag(scanner, tag);
            }
            // The buffer had no more room for the other tags: they are
            // unknown, kept as a count above the ones read.
            scanner->unknown_index = scanner->tags.size;
            scanner->unknown_count = tag_count - iter;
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

// After `<!--`. `<!-->` and `<!--->` are complete (empty) comments. A comment
// that is not closed runs to the end of the file (eof-in-comment).
static bool scan_comment(TSLexer *lexer) {
    unsigned dashes = 0;
    if (lexer->lookahead == '-') {
        advance(lexer);
        dashes = 1;
    }
    if (lexer->lookahead == '>') {
        advance(lexer);
        lexer->mark_end(lexer);
        lexer->result_symbol = COMMENT;
        return true;
    }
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
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

// Whether an end tag name stops here (whitespace, `/` or `>`).
static inline bool is_tag_name_end(int32_t c) { return iswspace(c) || c == '/' || c == '>'; }

// Consumes `name` (upper case) matched without case; true if all of it matched.
static bool scan_name(TSLexer *lexer, const char *name) {
    for (; *name; name++) {
        if ((unsigned)towupper(lexer->lookahead) != (unsigned char)*name) {
            return false;
        }
        advance(lexer);
    }
    return true;
}

// The content of `<script>` (script data) or `<style>` (raw text), up to the
// element's end tag: `</script` or `</style` followed by whitespace, `/` or `>`.
// In a script, `<!--` starts an escaped section, within which `<script` starts
// a double-escaped one where `</script>` does not end the element
// (`<!-- document.write("<script></script>") -->`); `-->` ends both.
static bool scan_raw_text(Scanner *scanner, TSLexer *lexer) {
    if (stack_size(scanner) == 0) {
        return false;
    }

    const bool is_script = stack_back(scanner)->type == SCRIPT;
    const char *name = is_script ? "SCRIPT" : "STYLE";
    enum { DATA, ESCAPED, DOUBLE_ESCAPED } state = DATA;
    unsigned dashes = 0;

    lexer->mark_end(lexer);
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '<') {
            advance(lexer);
            dashes = 0;
            if (lexer->lookahead == '/') {
                advance(lexer);
                if (scan_name(lexer, name) && is_tag_name_end(lexer->lookahead)) {
                    if (state != DOUBLE_ESCAPED) {
                        break;
                    }
                    state = ESCAPED;
                }
            } else if (is_script && state == DATA && lexer->lookahead == '!') {
                advance(lexer);
                if (lexer->lookahead == '-') {
                    advance(lexer);
                    if (lexer->lookahead == '-') {
                        advance(lexer);
                        state = ESCAPED;
                        dashes = 2;
                    }
                }
            } else if (is_script && state == ESCAPED) {
                if (scan_name(lexer, "SCRIPT") && is_tag_name_end(lexer->lookahead)) {
                    state = DOUBLE_ESCAPED;
                }
            }
            // Not the end tag: what was consumed is content. Re-examine the
            // current character, which may start another `<`.
            lexer->mark_end(lexer);
            continue;
        }
        if (state != DATA) {
            if (lexer->lookahead == '-') {
                dashes++;
            } else if (lexer->lookahead == '>' && dashes >= 2) {
                state = DATA;
                dashes = 0;
            } else {
                dashes = 0;
            }
        }
        advance(lexer);
        lexer->mark_end(lexer);
    }

    lexer->result_symbol = RAW_TEXT;
    return true;
}

enum { NAMESPACE_HTML, NAMESPACE_SVG, NAMESPACE_MATHML };

static bool custom_tag_is(const Tag *tag, const char *name) {
    return tag->type == CUSTOM && tag->custom_tag_name.size == strlen(name) &&
           memcmp(tag->custom_tag_name.contents, name, tag->custom_tag_name.size) == 0;
}

// HTML integration points: the children of these SVG / MathML elements are
// HTML again (`<svg><foreignObject><textarea>`).
static bool is_html_integration_point(const Tag *tag, int namespace) {
    if (namespace == NAMESPACE_SVG) {
        return tag->type == TITLE || custom_tag_is(tag, "FOREIGNOBJECT") || custom_tag_is(tag, "DESC");
    }
    if (namespace == NAMESPACE_MATHML) {
        return custom_tag_is(tag, "MI") || custom_tag_is(tag, "MO") || custom_tag_is(tag, "MN") ||
               custom_tag_is(tag, "MS") || custom_tag_is(tag, "MTEXT") || custom_tag_is(tag, "ANNOTATION-XML");
    }
    return false;
}

// The namespace of a new element whose parent is `parent` (of `parent_namespace`).
static int child_namespace(const Tag *parent, int parent_namespace, const Tag *child) {
    if (child->type == SVG) {
        return NAMESPACE_SVG;
    }
    if (child->type == MATH) {
        return NAMESPACE_MATHML;
    }
    if (parent_namespace == NAMESPACE_HTML || is_html_integration_point(parent, parent_namespace)) {
        return NAMESPACE_HTML;
    }
    return parent_namespace;
}

// The namespace of the element on top of the stack.
static int current_namespace(Scanner *scanner) {
    int namespace = NAMESPACE_HTML;
    const Tag *parent = NULL;
    for (unsigned i = 0; i < stack_size(scanner); i++) {
        const Tag *tag = stack_at(scanner, i);
        namespace = child_namespace(parent, namespace, tag);
        parent = tag;
        if (i == scanner->unknown_index && scanner->unknown_count > 0) {
            // The other unknown tags, all alike, keep that namespace.
            i += scanner->unknown_count - 1;
        }
    }
    return namespace;
}

// Whether the current node is an SVG or MathML element (CDATA sections are
// recognised there; `<title>` is an ordinary element there).
static bool in_foreign_content(Scanner *scanner) { return current_namespace(scanner) != NAMESPACE_HTML; }

// Elements whose content is text only (HTML living standard): `<title>` and
// `<textarea>` hold RCDATA (character references are recognised), `<xmp>`,
// `<iframe>`, `<noembed>` and `<noframes>` raw text, and `<plaintext>` runs to
// the end of the document. Not inside foreign content (SVG, MathML), where e.g.
// SVG's `<title>` is an ordinary element.
static bool tag_type_is_text_only(TagType type) {
    switch (type) {
        case TITLE:
        case TEXTAREA:
        case XMP:
        case IFRAME:
        case NOEMBED:
        case NOFRAMES:
        case PLAINTEXT:
            return true;
        default:
            return false;
    }
}

static bool in_rcdata_element(Scanner *scanner) {
    if (stack_size(scanner) == 0) {
        return false;
    }
    TagType type = stack_back(scanner)->type;
    if (!tag_type_is_text_only(type)) {
        return false;
    }
    return !in_foreign_content(scanner);
}

static const char *rcdata_end_delimiter(TagType type) {
    switch (type) {
        case TITLE:
            return "</TITLE";
        case TEXTAREA:
            return "</TEXTAREA";
        case XMP:
            return "</XMP";
        case IFRAME:
            return "</IFRAME";
        case NOEMBED:
            return "</NOEMBED";
        case NOFRAMES:
            return "</NOFRAMES";
        default:
            return NULL;
    }
}

// Scans the text of a text-only element up to (not including) its end tag or,
// in RCDATA, a character reference, leaving out leading and trailing whitespace
// like `text` does. Without an end tag (always for `<plaintext>`), the text runs
// to the end of the document, where the element ends.
static bool scan_rcdata_text(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    const TagType type = stack_back(scanner)->type;
    const char *end_delimiter = rcdata_end_delimiter(type);
    const unsigned delimiter_length = end_delimiter ? (unsigned)strlen(end_delimiter) : 0;
    const bool has_references = type == TITLE || type == TEXTAREA;

    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    bool has_content = false;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '<' && end_delimiter) {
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

        if (lexer->lookahead == '&' && has_references) {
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
    if (lexer->eof(lexer) && valid_symbols[IMPLICIT_END_TAG]) {
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        return true;
    }
    return false;
}


// A start tag that an ancestor cannot contain also ends the elements in
// between when their end tags are implied (`<li><p>a<li>`, `<td><p>a<td>`,
// `<dt><p>a<dd>`): the element on top of the stack is closed first.
static bool start_tag_closes_ancestor(Scanner *scanner, const Tag *next_tag) {
    for (unsigned i = stack_size(scanner); i > 1; i--) {
        if (!tag_end_is_implied(stack_at(scanner, i - 1))) {
            return false;
        }
        if (!tag_can_contain(stack_at(scanner, i - 2), next_tag)) {
            return true;
        }
    }
    return false;
}

static bool scan_implicit_end_tag(Scanner *scanner, TSLexer *lexer, bool slash_consumed) {
    Tag *parent = stack_size(scanner) == 0 ? NULL : stack_back(scanner);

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
    } else if (
        parent &&
        (
            !tag_can_contain(parent, &next_tag) ||
            (tag_end_is_optional_at_eof(parent) && lexer->eof(lexer)) ||
            (!lexer->eof(lexer) && start_tag_closes_ancestor(scanner, &next_tag))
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

    Tag tag = tag_for_name(tag_name);
    push_tag(scanner, tag);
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
    if (valid_symbols[END_TAG_NAME] && stack_size(scanner) > 0 && tag_eq(stack_back(scanner), &tag)) {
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
        if (stack_size(scanner) > 0) {
            pop_tag(scanner);
            lexer->result_symbol = SELF_CLOSING_TAG_DELIMITER;
        }
        return true;
    }
    return false;
}

// Between nodes of an element's content (not inside a tag, not in error recovery).
static inline bool in_element_content(const bool *valid_symbols) {
    return valid_symbols[IMPLICIT_END_TAG] && !valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] &&
           !valid_symbols[END_TAG_NAME] && !valid_symbols[ERRONEOUS_END_TAG_NAME];
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME]) {
        return scan_raw_text(scanner, lexer);
    }

    if (valid_symbols[RCDATA_TEXT] && !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME] &&
        in_rcdata_element(scanner)) {
        return scan_rcdata_text(scanner, lexer, valid_symbols);
    }

    // A void element ends right after its start tag: what follows (text,
    // whitespace) is its parent's content. A following `<` is handled below
    // (a comment also ends it), so `<br></br>` keeps its end tag.
    if (in_element_content(valid_symbols) && stack_size(scanner) > 0 &&
        tag_is_void(stack_back(scanner)) && lexer->lookahead != '<') {
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        return true;
    }

    bool skipped_whitespace = false;
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
        skipped_whitespace = true;
    }

    // Text after `<head>`'s content belongs to the body ("in head": anything
    // else ends the head element).
    if (in_element_content(valid_symbols) && stack_size(scanner) > 0 &&
        stack_back(scanner)->type == HEAD && lexer->lookahead != '<' && !lexer->eof(lexer)) {
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        return true;
    }

    switch (lexer->lookahead) {
        case '<':
            lexer->mark_end(lexer);
            advance(lexer);

            if ((lexer->lookahead == '!' || lexer->lookahead == '?') && in_element_content(valid_symbols) && stack_size(scanner) > 0 &&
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
            if ((lexer->lookahead == '!' || lexer->lookahead == '?') && !valid_symbols[RCDATA_TEXT]) {
                return false;
            }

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
    scanner->placeholder = tag_new();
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
