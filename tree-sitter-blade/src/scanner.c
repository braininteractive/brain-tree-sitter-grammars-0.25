// -------------------------------------------------
// | https://github.com/tree-sitter/tree-sitter-html/blob/master/src/scanner.c
// | The Following is imported from tree-sitter-html
// | and modified to make it compatible with blade
// -------------------------------------------------
#include "tag.h"
#include "tree_sitter/parser.h"

#include <string.h>
#include <strings.h>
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
    CUSTOM_DIRECTIVE,
    AT_TEXT,
    ATTRIBUTE_VALUE_MARKER,
    AT_ATTRIBUTE_NAME,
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
        if (tag.type == CUSTOM || tag.type == X_SLOT) {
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
                tag.type = (TagType)buffer[size++];
                if (tag.type == CUSTOM || tag.type == X_SLOT) {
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

static String scan_tag_name(TSLexer *lexer) {
    String tag_name = array_new();
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == ':' || lexer->lookahead == '.') {
        array_push(&tag_name, towupper(lexer->lookahead));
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

static void pop_tag(Scanner *scanner) {
    Tag popped_tag = array_pop(&scanner->tags);
    tag_free(&popped_tag);
}

static bool scan_implicit_end_tag(Scanner *scanner, TSLexer *lexer) {
    Tag *parent = scanner->tags.size == 0 ? NULL : array_back(&scanner->tags);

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
            ((parent->type == HTML || parent->type == HEAD || parent->type == BODY) && lexer->eof(lexer))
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

static bool scan_end_tag_name(Scanner *scanner, TSLexer *lexer) {
    String tag_name = scan_tag_name(lexer);

    if (tag_name.size == 0) {
        array_delete(&tag_name);
        return false;
    }

    Tag tag = tag_for_name(tag_name);
    if (scanner->tags.size > 0 && tag_eq(array_back(&scanner->tags), &tag)) {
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
        if (scanner->tags.size > 0) {
            pop_tag(scanner);
            lexer->result_symbol = SELF_CLOSING_TAG_DELIMITER;
        }
        return true;
    }
    return false;
}


// ---------------------------------------------------------------------------
// Blade `@name` sequences the grammar's own tokens cannot classify.
//
// CUSTOM_DIRECTIVE: `@name(...)` for a name the grammar does not know, when no
//   `@endname` follows (the grammar treats `@name(...) ... @endname` as a custom
//   `Blade::if` block): a custom directive such as `@icon('x')` or `@lang('k')`.
//   The search for `@endname` stops at the next `@name`, so repeated uses of one
//   directive stay linear. Also the one-line `@push('stack', $content)` and
//   `@prepend('stack', $content)`, which take no `@endpush`/`@endprepend`.
// AT_TEXT: `@name` not followed by `(` that is no directive Blade knows: text,
//   as in `user@example.com`. Inside a quoted attribute value (the grammar's
//   never-produced ATTRIBUTE_VALUE_MARKER is valid there) only `@end...`,
//   `@else...` and `@unless...` stay directives: `refs="menu@content"` is text.
// AT_ATTRIBUTE_NAME: an attribute name starting with `@` that is no directive:
//   `@click.prevent="..."`, `@cancel="..."` (not `@can`), `@error="..."`.
//   Directives keep their arguments (`@class([...])`) or are block parts
//   (`@else`, `@endif`) of a conditional among the attributes.
// IMPLICIT_END_TAG before a directive that closes or splits a block (`@endif`,
//   `@else`, `@break`, ...) while an element opened inside that block is still
//   open (the grammar only lets the scanner close it there): a `<br>` inside
//   `@foreach ... @endforeach`, or `@if($link) <a href="..."> @endif` whose
//   `</a>` comes in a later `@if` (it is then an `erroneous_end_tag`).
// ---------------------------------------------------------------------------

// Directive names the grammar matches itself (generated from its `@...` tokens;
// names starting with `end`, `else` and `unless` are left to the grammar too).
static const char *const BUILTIN_DIRECTIVES[] = {
    "after", "append", "asset", "assets", "auth", "aware", "before", "break", "can", "canany",
    "cannot", "case", "checked", "class", "content", "continue", "csrf", "default", "disabled",
    "discord", "each", "else", "empty", "env", "error", "excerpt", "extends", "extract", "feature",
    "field", "finished", "for", "foreach", "forelse", "fragment", "guest", "hasSection", "if",
    "import", "include", "includeFirst", "includeIf", "includeUnless", "includeWhen", "inertia",
    "inertiaHead", "inject", "isset", "js", "json", "livewire", "livewireScriptConfig",
    "livewireScripts", "livewireStyles", "method", "microsoftTeams", "once", "options",
    "overwrite", "parent", "permalink", "persist", "php", "prepend", "prependOnce", "production",
    "props", "push", "pushIf", "pushOnce", "readonly", "required", "routes", "script", "section",
    "sectionMissing", "selected", "servers", "set", "setup", "show", "slack", "stack", "stop",
    "story", "style", "success", "svg", "switch", "task", "telegram", "teleport", "thumbnail",
    "title", "unless", "use", "verbatim", "vite", "viteReactRefresh", "volt", "while",
    "wireUiScripts", "yield",
};

#define DIRECTIVE_NAME_MAX 64

static inline bool is_directive_name_char(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static bool is_builtin_directive(const char *name) {
    for (size_t i = 0; i < sizeof(BUILTIN_DIRECTIVES) / sizeof(BUILTIN_DIRECTIVES[0]); i++) {
        if (strcasecmp(name, BUILTIN_DIRECTIVES[i]) == 0) {  // Blade resolves them case-insensitively
            return true;
        }
    }
    return false;
}

static inline bool starts_with(const char *s, const char *prefix) { return strncasecmp(s, prefix, strlen(prefix)) == 0; }

static inline bool is_attribute_name_char(int32_t c) {
    return c != 0 && c != '<' && c != '>' && c != '"' && c != '\'' && c != '/' && c != '=' && c != '{' && !iswspace(c);
}

// At `(`: whether the argument list has a comma at its top level.
static bool arguments_have_top_level_comma(TSLexer *lexer) {
    unsigned depth = 0;
    int32_t quote = 0;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (quote) {
            if (c == '\\') {
                advance(lexer);
            } else if (c == quote) {
                quote = 0;
            }
        } else if (c == '\'' || c == '"') {
            quote = c;
        } else if (c == '(' || c == '[' || c == '{') {
            depth++;
        } else if (c == ')' || c == ']' || c == '}') {
            if (depth <= 1) {
                return false;
            }
            depth--;
        } else if (c == ',' && depth == 1) {
            return true;
        }
        advance(lexer);
    }
    return false;
}

// Whether a matching `@end<name>` follows: same-name directives in between
// nest. Gives up (no) after 8 unmatched same-name directives or 1 MiB, which
// keeps a page full of one inline custom directive linear.
#define END_SEARCH_MAX_NESTING 8
#define END_SEARCH_MAX_CHARS (1u << 20)

static bool end_directive_follows(TSLexer *lexer, const char *name) {
    size_t name_length = strlen(name);
    char word[DIRECTIVE_NAME_MAX + 4];
    unsigned depth = 0;
    uint32_t budget = END_SEARCH_MAX_CHARS;
    while (!lexer->eof(lexer) && budget > 0) {
        if (lexer->lookahead != '@') {
            advance(lexer);
            budget--;
            continue;
        }
        advance(lexer);
        budget--;
        size_t length = 0;
        while (is_directive_name_char(lexer->lookahead)) {
            if (length < sizeof(word) - 1) {
                word[length] = (char)lexer->lookahead;
            }
            length++;
            advance(lexer);
            if (budget > 0) budget--;
        }
        if (length == 0 || length >= sizeof(word)) {
            continue;
        }
        word[length] = '\0';
        if (length == name_length + 3 && strncasecmp(word, "end", 3) == 0 && strcasecmp(word + 3, name) == 0) {
            if (depth == 0) {
                return true;
            }
            depth--;
        } else if (length == name_length && strcasecmp(word, name) == 0) {
            if (++depth > END_SEARCH_MAX_NESTING) {
                return false;
            }
        }
    }
    return false;
}

// Whether a directive ends or splits a block (`@empty(...)` is a block start).
static bool closes_block(const char *name) {
    static const char *const SPLITTERS[] = {"break", "case", "continue", "default", "empty", "show", "stop",
                                            "overwrite", "append"};
    if (starts_with(name, "end") || starts_with(name, "else")) {
        return true;
    }
    for (size_t i = 0; i < sizeof(SPLITTERS) / sizeof(SPLITTERS[0]); i++) {
        if (strcmp(name, SPLITTERS[i]) == 0) {
            return true;
        }
    }
    return false;
}

// At `@`.
static bool scan_at_sign(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    lexer->mark_end(lexer);
    advance(lexer);
    char name[DIRECTIVE_NAME_MAX];
    size_t length = 0;
    while (is_directive_name_char(lexer->lookahead)) {
        if (length + 1 >= DIRECTIVE_NAME_MAX) {
            return false;
        }
        name[length++] = (char)lexer->lookahead;
        advance(lexer);
    }
    if (length == 0) {
        return false;
    }
    name[length] = '\0';

    if (valid_symbols[IMPLICIT_END_TAG] && scanner->tags.size > 0 && closes_block(name) &&
        !(strcmp(name, "empty") == 0 && lexer->lookahead == '(')) {
        // Zero-width: the token ends at the mark made before `@`.
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        return true;
    }
    if (!valid_symbols[CUSTOM_DIRECTIVE] && !valid_symbols[AT_TEXT] && !valid_symbols[AT_ATTRIBUTE_NAME]) {
        return false;
    }
    lexer->mark_end(lexer);

    bool block_part = starts_with(name, "end") || starts_with(name, "else") || starts_with(name, "unless");
    bool builtin = block_part || is_builtin_directive(name);

    if (valid_symbols[AT_ATTRIBUTE_NAME]) {
        if (block_part) {
            return false;
        }
        if (lexer->lookahead == '(') {
            if (builtin || valid_symbols[CUSTOM_DIRECTIVE]) {
                return false;
            }
        } else if (is_attribute_name_char(lexer->lookahead)) {
            // `@click.prevent`, `@update:model-value`: the rest of the name
            while (is_attribute_name_char(lexer->lookahead)) {
                advance(lexer);
            }
            lexer->mark_end(lexer);
        } else {
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                advance(lexer);
            }
            if (lexer->lookahead == '(' && (builtin || valid_symbols[CUSTOM_DIRECTIVE])) {
                return false;
            }
        }
        lexer->result_symbol = AT_ATTRIBUTE_NAME;
        return true;
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }

    if (lexer->lookahead != '(') {
        // In an attribute value no argument-less directive but a block part applies.
        bool text = valid_symbols[ATTRIBUTE_VALUE_MARKER] ? !block_part : !builtin;
        if (text && valid_symbols[AT_TEXT]) {
            lexer->result_symbol = AT_TEXT;
            return true;
        }
        return false;
    }

    if (!valid_symbols[CUSTOM_DIRECTIVE]) {
        return false;
    }
    if (builtin) {
        if ((strcmp(name, "push") == 0 || strcmp(name, "prepend") == 0) && arguments_have_top_level_comma(lexer)) {
            lexer->result_symbol = CUSTOM_DIRECTIVE;
            return true;
        }
        return false;
    }
    if (end_directive_follows(lexer, name)) {
        return false;
    }
    lexer->result_symbol = CUSTOM_DIRECTIVE;
    return true;
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[RAW_TEXT] && !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME]) {
        return scan_raw_text(scanner, lexer);
    }

    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    // Both valid only during error recovery.
    bool error_recovery = valid_symbols[START_TAG_NAME] && valid_symbols[AT_TEXT];
    if (lexer->lookahead == '@' && !error_recovery &&
        (valid_symbols[CUSTOM_DIRECTIVE] || valid_symbols[AT_TEXT] || valid_symbols[IMPLICIT_END_TAG] ||
         valid_symbols[AT_ATTRIBUTE_NAME])) {
        return scan_at_sign(scanner, lexer, valid_symbols);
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
            // An end tag where no element can end, e.g. the `</a>` of an `<a>`
            // opened in an earlier `@if ... @endif`: erroneous, the stack is kept.
            if (valid_symbols[ERRONEOUS_END_TAG_NAME] && !valid_symbols[RAW_TEXT]) {
                String tag_name = scan_tag_name(lexer);
                if (tag_name.size == 0) {
                    array_delete(&tag_name);
                    return false;
                }
                array_delete(&tag_name);
                lexer->result_symbol = ERRONEOUS_END_TAG_NAME;
                return true;
            }
    }

    return false;
}

void *tree_sitter_blade_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    return scanner;
}

bool tree_sitter_blade_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    return scan(scanner, lexer, valid_symbols);
}

unsigned tree_sitter_blade_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    return serialize(scanner, buffer);
}

void tree_sitter_blade_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    deserialize(scanner, buffer, length);
}

void tree_sitter_blade_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        tag_free(&scanner->tags.contents[i]);
    }
    array_delete(&scanner->tags);
    ts_free(scanner);
}
