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
    SVELTE_RAW_TEXT,
    SVELTE_RAW_TEXT_EACH,
    SVELTE_RAW_TEXT_SNIPPET_ARGUMENTS,
    AT,
    HASH,
    SLASH,
    COLON,
    SVELTE_RAW_TEXT_EMPTY,
    SVELTE_RAW_TEXT_DECLARATION,
    SNIPPET_TYPE_PARAMETERS,
    ATTRIBUTE_VALUE,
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

static String scan_tag_name(TSLexer *lexer) {
    String tag_name = array_new();
    // Component names are JavaScript identifiers (`<ICONS.CHEVRON_LEFT>`, `<Icons.$lock>`).
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == ':' ||
           lexer->lookahead == '.' || lexer->lookahead == '_' || lexer->lookahead == '$') {
        // In `tree-sitter-html`, this is where each character is uppercased,
        // but we're preserving the original case. Why?
        //
        // The comparisons for HTML are case-insensitive, since browsers parse
        // HTML tag names in a case-insensitive manner. But Svelte enforces
        // that all usages of plain HTML are in lowercase! Imported Svelte
        // components, on the other hand, must have an initial capital letter.
        //
        // For the purposes of this parser, we'll enforce HTML's rules about
        // containment and void tags only on all-lowercase tag names.
        //
        // There are some hypothetical tag names that we could confidently flag
        // as invalid — element names like `inupt` that fail to meet the naming
        // requirements for both custom elements and Svelte components. We can
        // leave that for later, though.
        array_push(&tag_name, lexer->lookahead);
        advance(lexer);
    }
    return tag_name;
}

static bool scan_comment(TSLexer *lexer) {
    if (lexer->lookahead != '-') {
        return false;
    }
    advance(lexer);
    if (lexer->lookahead != '-') {
        return false;
    }
    advance(lexer);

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
            default:
                dashes = 0;
        }
        advance(lexer);
    }
    return false;
}

static bool scan_javascript_template_string(TSLexer *lexer);

static bool scan_javascript_quoted_string(TSLexer *lexer, int32_t delimiter);

// After consuming a forward slash and seeing an asterisk immediately after it,
// call this function to advance the lexer to the end of the JavaScript block
// comment.
static bool scan_javascript_block_comment(TSLexer *lexer) {
    if (lexer->lookahead != '*') {
        return false;
    }
    advance(lexer);
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '*':
                advance(lexer);
                if (lexer->lookahead == '/') {
                    advance(lexer);
                    return true;
                }
                break;
            default:
                advance(lexer);
        }
    }
    return false;
}

// After consuming a forward slash and seeing another forward slash immediately
// after it, call this function to advance the lexer to the end of the
// JavaScript line comment.
static bool scan_javascript_line_comment(TSLexer *lexer) {
    if (lexer->lookahead != '/') {
        return false;
    }
    advance(lexer);
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '\n':
            case '\r':
                advance(lexer);
                return true;
            default:
                advance(lexer);
        }
    }
    return false;
}

// When you see a `{` in front of you in a JavaScript context, call this
// function to scan through until the next balanced (unescaped) brace.
static bool scan_javascript_balanced_brace(TSLexer *lexer) {
    if (lexer->lookahead != '{') {
        return false;
    }
    uint8_t brace_level = 0;
    advance(lexer);
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '`':
                scan_javascript_template_string(lexer);
                break;
            case '\\':
                // Escape character. Advance twice.
                advance(lexer);
                advance(lexer);
                break;
            case '\'':
            case '"':
                scan_javascript_quoted_string(lexer, lexer->lookahead);
                break;
            case '{':
                brace_level++;
                advance(lexer);
                break;
            case '}':
                advance(lexer);
                if (brace_level == 0) {
                    return true;
                }
                brace_level--;
                break;
            default:
                advance(lexer);
        }
    }
    return false;
}

// When you see a single or double quote that starts a string, call this
// function to scan through until the end of the quoted string.
static bool scan_javascript_quoted_string(TSLexer *lexer, int32_t delimiter) {
    if (lexer->lookahead != delimiter) {
        return false;
    }
    advance(lexer);
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '\\':
                // Escape character. Advance again.
                advance(lexer);
                advance(lexer);
                break;
            default:
                if (lexer->lookahead == delimiter) {
                    advance(lexer);
                    return true;
                }
                advance(lexer);
        }
    }
    return false;
}

// When you see a backtick in a JavaScript context, call this function to scan
// through until the end of the template string.
static bool scan_javascript_template_string(TSLexer *lexer) {
    if (lexer->lookahead != '`') {
        return false;
    }
    advance(lexer);
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '$':
                advance(lexer);
                if (lexer->lookahead == '{') {
                    scan_javascript_balanced_brace(lexer);
                }
                break;
            case '\\':
                // Escape character. Advance again.
                advance(lexer);
                advance(lexer);
                break;
            case '`':
                advance(lexer);
                return true;
            default:
                advance(lexer);
        }
    }
    return false;
}

static bool scan_raw_text(Scanner *scanner, TSLexer *lexer) {
    if (stack_size(scanner) == 0) {
        return false;
    }

    lexer->mark_end(lexer);

    const char *end_delimiter = stack_back(scanner)->type == SCRIPT ? "</SCRIPT" : "</STYLE";

    unsigned delimiter_index = 0;
    while (lexer->lookahead) {
        if ((char)towupper(lexer->lookahead) == end_delimiter[delimiter_index]) {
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

// Like `scan_svelte_raw_text`, but designed to operate inside the parentheses
// of a `#snippet` definition. Consumes everything until just before the next
// balanced parenthesis.
static bool scan_svelte_raw_text_snippet(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    lexer->result_symbol = SVELTE_RAW_TEXT_SNIPPET_ARGUMENTS;
    uint8_t paren_level = 0;
    bool advanced_once = false;
    while (!lexer->eof(lexer)) {
        switch (lexer->lookahead) {
            case '/':
                advance(lexer);
                if (lexer->lookahead == '*') {
                    scan_javascript_block_comment(lexer);
                } else if (lexer->lookahead == '/') {
                    scan_javascript_line_comment(lexer);
                }
                break;
            case '\\':
                // Escape mode. Advance again.
                advance(lexer);
                break;
            case '"':
            case '\'':
                // A quoted string is starting. Advance past the end of the
                // closing delimiter.
                scan_javascript_quoted_string(lexer, lexer->lookahead);
                break;
            case '`':
                // A template string is starting. Advance past the end of the
                // closing delimiter.
                scan_javascript_template_string(lexer);
                break;
            case ')':
                if (paren_level == 0) {
                    lexer->mark_end(lexer);
                    return advanced_once;
                }
                advance(lexer);
                paren_level--;
                break;
            case '(':
                advance(lexer);
                paren_level++;
                break;
            default:
                advance(lexer);
                break;
        }
        advanced_once = true;
    }
    return false;
}

// The body of a regular expression literal, after its opening `/`, up to its
// closing `/` on the same line: quotes and braces in it are characters
// (`/<file type="html" id="([^"]+)"/`).
static void scan_javascript_regex(TSLexer *lexer) {
    bool in_class = false;
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        int32_t c = lexer->lookahead;
        advance(lexer);
        if (c == '\\') {
            if (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                advance(lexer);
            }
        } else if (c == '[') {
            in_class = true;
        } else if (c == ']') {
            in_class = false;
        } else if (c == '/' && !in_class) {
            return;
        }
    }
}

static bool scan_svelte_raw_text(TSLexer *lexer, const bool *valid_symbols) {
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    if ((lexer->lookahead == '@' && valid_symbols[AT]) || (lexer->lookahead == '#' && valid_symbols[HASH]) ||
        (lexer->lookahead == ':' && valid_symbols[COLON])) {
        return false;
    }

    // The presence of a special Svelte sigil disqualifies this as a raw text
    // node. This helps us distinguish those nodes from things like `{:else}`.
    bool has_sigil = lexer->lookahead == '@' || lexer->lookahead == '#' || lexer->lookahead == ':';
    if (has_sigil) {
        return false;
    }

    // Keep track of whether we've advanced even once. If we haven't, then that
    // implies we've encountered `{}``, which isn't a valid `svelte_raw_text`
    // node.
    bool advanced_once = false;

    if (lexer->lookahead == '/' && valid_symbols[SLASH]) {
        advance(lexer);
        if (lexer->lookahead == '*') {
            return scan_javascript_block_comment(lexer);
        }
        if (lexer->lookahead != '/') { // JavaScript comment
            return false;
        }

        advanced_once = true;
    }

    lexer->result_symbol = valid_symbols[SVELTE_RAW_TEXT_EACH] ? SVELTE_RAW_TEXT_EACH : SVELTE_RAW_TEXT;

    uint8_t brace_level = 0;
    // Whether the last character consumed can be part of an identifier: the
    // `as` of an `{#each}` block is a keyword only when it starts a word.
    bool after_word = false;
    // Whether the last token read ends an operand: a `/` after one divides,
    // after an operator it starts a regular expression. A leading `/` is never
    // one (`{/if}` closes a block to the Svelte compiler), so it counts as one.
    bool operand_end = true;

    // `{const x = …}`, `{let x = …}`: a declaration tag when the first word is
    // `const` or `let` and a binding follows, as the Svelte compiler decides.
    if (valid_symbols[SVELTE_RAW_TEXT_DECLARATION] && !advanced_once &&
        (lexer->lookahead == 'c' || lexer->lookahead == 'l')) {
        char word[6] = {0};
        unsigned length = 0;
        while (iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '$') {
            if (length < sizeof(word) - 1) {
                word[length] = (char)lexer->lookahead;
            }
            length++;
            advance(lexer);
        }
        advanced_once = true;
        after_word = true;
        operand_end = true;
        if (((length == 5 && strcmp(word, "const") == 0) || (length == 3 && strcmp(word, "let") == 0)) &&
            (iswspace(lexer->lookahead) || lexer->lookahead == '{' || lexer->lookahead == '[')) {
            lexer->result_symbol = SVELTE_RAW_TEXT_DECLARATION;
        }
    }

    // We're searching for a balanced `}`, but along the way we have to
    // consider characters that might put us into contexts for which braces
    // have a different meaning. For instance: a brace inside a comment
    // shouldn't count toward brace balancing, nor should a brace inside of a
    // string.
    while (!lexer->eof(lexer)) {
        switch (lexer->lookahead) {
            case '/':
                advance(lexer);
                advanced_once = true;
                after_word = false;
                if (lexer->lookahead == '*') {
                    scan_javascript_block_comment(lexer);
                } else if (lexer->lookahead == '/') {
                    scan_javascript_line_comment(lexer);
                } else if (!operand_end) {
                    scan_javascript_regex(lexer);
                    operand_end = true;
                } else {
                    operand_end = false;
                }
                break;
            case '\\':
                // Escape mode: the escaped character is consumed too, so that
                // `\/` in a regular expression does not start a comment.
                advance(lexer);
                if (!lexer->eof(lexer)) {
                    advance(lexer);
                }
                advanced_once = true;
                after_word = false;
                operand_end = true;
                break;
            case '"':
            case '\'':
                // A quoted string is starting. Advance past the end of the
                // closing delimiter.
                scan_javascript_quoted_string(lexer, lexer->lookahead);
                advanced_once = true;
                after_word = false;
                operand_end = true;
                break;
            case '`':
                // A template string is starting. Advance past the end of the
                // closing delimiter.
                scan_javascript_template_string(lexer);
                advanced_once = true;
                after_word = false;
                operand_end = true;
                break;
            case '}':
                if (brace_level == 0) {
                    lexer->mark_end(lexer);
                    // `{#each expression, index}` and `{#each expression}`
                    // (Svelte 5): no `as` was found.
                    if (lexer->result_symbol == SVELTE_RAW_TEXT_EACH && valid_symbols[SVELTE_RAW_TEXT]) {
                        lexer->result_symbol = SVELTE_RAW_TEXT;
                    }
                    return advanced_once;
                }
                advance(lexer);
                brace_level--;
                advanced_once = true;
                after_word = false;
                operand_end = true;
                break;

            case '{':
                advance(lexer);
                brace_level++;
                advanced_once = true;
                after_word = false;
                operand_end = false;
                break;

            case 'a':
                operand_end = true;
                if (lexer->result_symbol == SVELTE_RAW_TEXT_EACH && !after_word && brace_level == 0) {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    advanced_once = true;
                    after_word = true;
                    if (lexer->lookahead == 's') {
                        advance(lexer);
                        if (iswspace(lexer->lookahead)) {
                            return advanced_once;
                        }
                    }
                } else {
                    advance(lexer);
                    advanced_once = true;
                    after_word = true;
                }
                break;

            default:
                after_word = iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '$' ||
                             lexer->lookahead == '.';
                if (!iswspace(lexer->lookahead)) {
                    operand_end = (after_word && lexer->lookahead != '.') || lexer->lookahead == ')' ||
                                  lexer->lookahead == ']';
                }
                advance(lexer);
                advanced_once = true;
                break;
        }
    }

    return false;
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
        // the case of malformed Svelte). The unknown tags all have the type of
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
    } else if (parent &&
               (!tag_can_contain(parent, &next_tag) ||
                ((parent->type == HTML || parent->type == HEAD || parent->type == BODY) && lexer->eof(lexer)))) {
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
    // A name that matches the innermost open element is its end tag even where
    // the grammar does not expect one: a parse branch that cannot close the
    // element then fails at once, instead of living on with an `erroneous_end_tag`.
    if (stack_size(scanner) > 0 && tag_eq(stack_back(scanner), &tag)) {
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

// `{#snippet name<T extends string>(…)}`: from `<` to the matching `>`, past
// strings and the `>` of `=>`, as the Svelte compiler reads it.
static bool scan_snippet_type_parameters(TSLexer *lexer) {
    unsigned depth = 0;
    int32_t previous = 0;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        advance(lexer);
        if (c == '"' || c == '\'' || c == '`') {
            while (!lexer->eof(lexer) && lexer->lookahead != c) {
                if (lexer->lookahead == '\\') {
                    advance(lexer);
                }
                advance(lexer);
            }
            if (lexer->eof(lexer)) {
                return false;
            }
            advance(lexer);
        } else if (c == '<') {
            depth++;
        } else if (c == '>' && previous != '=' && depth > 0 && --depth == 0) {
            lexer->mark_end(lexer);
            lexer->result_symbol = SNIPPET_TYPE_PARAMETERS;
            return true;
        }
        previous = c;
    }
    return false;
}

// An unquoted attribute value: up to whitespace, a quote, `=`, `<`, `>`, a
// brace, or a `/>` that closes the tag (`<circle r=50/>`).
static bool scan_attribute_value(TSLexer *lexer) {
    bool advanced = false;
    while (!lexer->eof(lexer) && !iswspace(lexer->lookahead)) {
        switch (lexer->lookahead) {
            case '<':
            case '>':
            case '{':
            case '}':
            case '"':
            case '\'':
            case '=':
                lexer->result_symbol = ATTRIBUTE_VALUE;
                return advanced;
            case '/':
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '>') {
                    lexer->result_symbol = ATTRIBUTE_VALUE;
                    return advanced;
                }
                break;
            default:
                advance(lexer);
                break;
        }
        advanced = true;
        lexer->mark_end(lexer);
    }
    lexer->result_symbol = ATTRIBUTE_VALUE;
    return advanced;
}

// A JavaScript comment between the attributes of a tag (Svelte 5.50):
// `<div // note` or `<div /* note */ class="a">`.
static bool scan_tag_comment(TSLexer *lexer) {
    if (lexer->lookahead == '/') {
        while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
            advance(lexer);
        }
    } else {
        advance(lexer);
        for (;;) {
            if (lexer->eof(lexer)) {
                return false;
            }
            if (lexer->lookahead == '*') {
                advance(lexer);
                if (lexer->lookahead == '/') {
                    advance(lexer);
                    break;
                }
            } else {
                advance(lexer);
            }
        }
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

static bool scan_self_closing_tag_delimiter(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    advance(lexer);
    if ((lexer->lookahead == '/' || lexer->lookahead == '*') && valid_symbols[COMMENT]) {
        return scan_tag_comment(lexer);
    }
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

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME]) {
        return scan_raw_text(scanner, lexer);
    }

    // `{@debug}`: an empty argument list, as a zero-width `svelte_raw_text`.
    if (valid_symbols[SVELTE_RAW_TEXT_EMPTY] && !valid_symbols[START_TAG_NAME] && lexer->lookahead == '}') {
        lexer->mark_end(lexer);
        lexer->result_symbol = SVELTE_RAW_TEXT_EMPTY;
        return true;
    }

    // Like raw text, not in error recovery (the only time a tag name is valid
    // too): the text runs to its closing `)` or `}`, and scanning it again at
    // each position of a recovery took time proportional to the rest of the
    // file each time (1 MB of NUL bytes did not finish in a minute).
    if (valid_symbols[SVELTE_RAW_TEXT_SNIPPET_ARGUMENTS] && !valid_symbols[START_TAG_NAME]) {
        return scan_svelte_raw_text_snippet(lexer);
    }

    if ((valid_symbols[SVELTE_RAW_TEXT] || valid_symbols[SVELTE_RAW_TEXT_EACH]) && !valid_symbols[START_TAG_NAME]) {
        return scan_svelte_raw_text(lexer, valid_symbols);
    }

    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    if (valid_symbols[SNIPPET_TYPE_PARAMETERS] && !valid_symbols[START_TAG_NAME] && lexer->lookahead == '<') {
        return scan_snippet_type_parameters(lexer);
    }

    if (valid_symbols[ATTRIBUTE_VALUE] && !valid_symbols[START_TAG_NAME]) {
        return scan_attribute_value(lexer);
    }

    switch (lexer->lookahead) {
        case '<':
            lexer->mark_end(lexer);
            advance(lexer);

            if (lexer->lookahead == '!') {
                advance(lexer);
                return scan_comment(lexer);
            }

            if (valid_symbols[IMPLICIT_END_TAG]) {
                return scan_implicit_end_tag(scanner, lexer);
            }
            break;

        case '{':
        case '\0':
            if (valid_symbols[IMPLICIT_END_TAG]) {
                return scan_implicit_end_tag(scanner, lexer);
            }
            break;

        case '/':
            if (valid_symbols[SELF_CLOSING_TAG_DELIMITER]) {
                return scan_self_closing_tag_delimiter(scanner, lexer, valid_symbols);
            }
            break;

        default:
            if ((valid_symbols[START_TAG_NAME] || valid_symbols[END_TAG_NAME] ||
                valid_symbols[ERRONEOUS_END_TAG_NAME]) && !valid_symbols[RAW_TEXT]) {
                return valid_symbols[START_TAG_NAME] ? scan_start_tag_name(scanner, lexer)
                                                     : scan_end_tag_name(scanner, lexer, valid_symbols);
            }
    }

    return false;
}

void *tree_sitter_svelte_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    scanner->placeholder = tag_new();
    return scanner;
}

bool tree_sitter_svelte_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    return scan(scanner, lexer, valid_symbols);
}

unsigned tree_sitter_svelte_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    return serialize(scanner, buffer);
}

void tree_sitter_svelte_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    deserialize(scanner, buffer, length);
}

void tree_sitter_svelte_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        tag_free(array_get(&scanner->tags, i));
    }
    array_delete(&scanner->tags);
    ts_free(scanner);
}
