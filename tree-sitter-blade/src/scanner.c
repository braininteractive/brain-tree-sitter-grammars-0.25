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
    VERBATIM_BODY,
    PHP_BODY,
    RAW_TEXT_CONTINUATION,
    RAW_TEXT_DIRECTIVE,
    HTML_COMMENT_START,
    HTML_COMMENT_TEXT,
    HTML_COMMENT_END,
    DYNAMIC_IMPLICIT_END,
    CDATA_START,
    CDATA_TEXT,
    CDATA_END,
    PHP_BLOCK_START,
    CUSTOM_BLOCK_START,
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

// Reads the lookahead character into the token and returns it.
static inline int32_t take(TSLexer *lexer) {
    int32_t c = lexer->lookahead;
    advance(lexer);
    return c;
}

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
        if (tag->type == CUSTOM || tag->type == X_SLOT) {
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
                if (tag.type == CUSTOM || tag.type == X_SLOT) {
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
    // As in tree-sitter-html: a tag name starts with a letter, and `_`, `.` and
    // non-ASCII characters are part of it too (`<x-slot:table_header>`).
    if (!iswalpha(lexer->lookahead)) {
        return tag_name;
    }
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == ':' ||
           lexer->lookahead == '.' || lexer->lookahead == '_' || lexer->lookahead >= 0x80) {
        array_push(&tag_name, towupper(lexer->lookahead));
        advance(lexer);
    }
    return tag_name;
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
            // A Blade file is often a fragment: an element it leaves open (a
            // `header` partial whose `footer` closes it) ends with the file.
            lexer->eof(lexer)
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

static bool scan_end_tag_name(Scanner *scanner, TSLexer *lexer) {
    String tag_name = scan_tag_name(lexer);

    if (tag_name.size == 0) {
        array_delete(&tag_name);
        return false;
    }

    Tag tag = tag_for_name(tag_name);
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


// ---------------------------------------------------------------------------
// Blade `@name` sequences the grammar's own tokens cannot classify.
//
// CUSTOM_DIRECTIVE: `@name(...)` for a name the grammar does not know, when no
//   `@endname` follows (the grammar treats `@name(...) ... @endname` as a custom
//   `Blade::if` block): a custom directive such as `@icon('x')` or `@lang('k')`.
//   The search for `@endname` stops at the next `@name`, so repeated uses of one
//   directive stay linear. Also the one-line `@push('stack', $content)` and
//   `@prepend('stack', $content)`, which take no `@endpush`/`@endprepend`.
// CUSTOM_BLOCK_START: `@name` of such a block, whole also when a built-in name
//   starts it (`@canBeImpersonated($user) ... @endCanBeImpersonated`, not `@can`).
// AT_TEXT: `@name` not followed by `(` that is no directive Blade knows: text,
//   as in `user@example.com`. Inside a quoted attribute value (the grammar's
//   never-produced ATTRIBUTE_VALUE_MARKER is valid there) only `@end...`,
//   `@else...` and `@unless...` stay directives: `refs="menu@content"` is text.
// AT_ATTRIBUTE_NAME: an attribute name starting with `@` that is no directive:
//   `@click.prevent="..."`, `@cancel="..."` (not `@can`), `@error="..."`.
//   Directives keep their arguments (`@class([...])`) or are block parts
//   (`@else`, `@endif`) of a conditional among the attributes, as are `@auth`
//   and `@guest` without a guard (`<button @guest disabled @endguest>`).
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

// Names the grammar knows only as directives with arguments that Blade itself
// does not compile (package directives: `@livewire(...)`, `@svg(...)`): with no
// `(` they are text, as in `@import "tailwindcss";`.
static bool takes_arguments_only(const char *name) {
    static const char *const NAMES[] = {"asset", "extract", "field", "import", "livewire",
                                        "options", "servers", "set", "svg", "thumbnail"};
    for (size_t i = 0; i < sizeof(NAMES) / sizeof(NAMES[0]); i++) {
        if (strcmp(name, NAMES[i]) == 0) {
            return true;
        }
    }
    return false;
}

static inline bool starts_with(const char *s, const char *prefix) { return strncasecmp(s, prefix, strlen(prefix)) == 0; }

// Blade's own directives (the `compile...` methods of Laravel 13's
// BladeCompiler, lower-cased): Blade compiles them in a script or a style too.
// Matched case-insensitively, as Blade resolves them.
static const char *const BLADE_DIRECTIVES[] = {
    "append", "auth", "aware", "bool", "break", "can", "canany", "cannot", "case", "checked", "choice", "class",
    "component", "componentfirst", "context", "continue", "csrf", "dd", "default", "disabled", "dump", "each",
    "else", "elseauth", "elsecan", "elsecanany", "elsecannot", "elseguest", "elseif", "elsepush", "elsepushif",
    "empty", "endauth", "endcan", "endcanany", "endcannot", "endcomponent", "endcomponentclass",
    "endcomponentfirst", "endcontext", "endempty", "endenv", "enderror", "endfor", "endforeach", "endforelse",
    "endfragment", "endguest", "endif", "endisset", "endlang", "endonce", "endprepend", "endprependonce",
    "endproduction", "endpush", "endpushif", "endpushonce", "endsection", "endsession", "endslot", "endswitch",
    "endunless", "endwhile", "env", "error", "extends", "extendsfirst", "fonts", "for", "foreach", "forelse",
    "fragment", "guest", "hassection", "hasstack", "if", "include", "includefirst", "includeif",
    "includeisolated", "includeunless", "includewhen", "inject", "isset", "js", "json", "lang", "method", "once",
    "overwrite", "parent", "php", "prepend", "prependonce", "production", "props", "push", "pushif", "pushonce",
    "readonly", "required", "section", "sectionmissing", "selected", "session", "show", "slot", "stack", "stop",
    "style", "switch", "unless", "unset", "use", "vite", "vitereactrefresh", "while", "yield",
};

static bool is_blade_directive(const char *name) {
    for (size_t i = 0; i < sizeof(BLADE_DIRECTIVES) / sizeof(BLADE_DIRECTIVES[0]); i++) {
        if (strcasecmp(name, BLADE_DIRECTIVES[i]) == 0) {
            return true;
        }
    }
    return false;
}

// Those of them the grammar has an inline-directive token for (in any letter case).
static const char *const INLINE_DIRECTIVE_TOKENS[] = {
    "aware", "each", "extends", "include", "includeFirst", "includeIf", "includeUnless", "includeWhen",
    "inject", "js", "json", "method", "props", "stack", "use", "vite", "yield",
};

static bool is_inline_directive_token(const char *name) {
    for (size_t i = 0; i < sizeof(INLINE_DIRECTIVE_TOKENS) / sizeof(INLINE_DIRECTIVE_TOKENS[0]); i++) {
        if (strcasecmp(name, INLINE_DIRECTIVE_TOKENS[i]) == 0) {
            return true;
        }
    }
    return false;
}

// Text in which Blade still compiles echoes, comments, PHP and directives.
static bool php_block_follows(TSLexer *lexer);

typedef enum {
    TEXT_RAW,            // a script or style element's content
    TEXT_COMMENT_START,  // an HTML comment, after its `<!--`
    TEXT_COMMENT_REST,   // an HTML comment, after a Blade construct in it
    TEXT_CDATA_START,    // a CDATA section, after its `<![CDATA[`
    TEXT_CDATA_REST,     // a CDATA section, after a Blade construct in it
} TextMode;

// RAW_TEXT (right after the start tag; empty for an empty element) and
// RAW_TEXT_CONTINUATION (after a Blade construct; never empty): the content of
// a script or style element up to its end tag or up to what Blade compiles
// there: `{{` (also `{{--` and `{{{`) and `{!!` unless a `@` escapes them,
// `<?php` and `<?=`, `@php`, `@verbatim` and Blade's directives above. A `@`
// starts a directive when no letter, digit, `_` or `@` comes right before it
// (Blade's `\B@`; `@@name` is the text `@name`), and escapes an echo after
// anything (`v@{{ $a }}` is the text `v{{ $a }}`). At such a construct with
// nothing before it, the grammar's tokens take over; a directive the grammar
// has no token for there is a CUSTOM_DIRECTIVE when `(` follows (`@lang(...)`,
// `@if (...)`), else a RAW_TEXT_DIRECTIVE (`@else`, `@endif`): block
// directives are flat in a script or a style.
// An HTML comment holding such a construct (`<!-- {{ $a }} -->`) is cut the
// same way: HTML_COMMENT_START (`<!--` and the text up to the first one),
// HTML_COMMENT_TEXT (between two; never empty) and HTML_COMMENT_END (the text
// after the last one and `-->`). A comment without one stays a COMMENT. So is
// a CDATA section, up to `]]>` (CDATA_START, CDATA_TEXT, CDATA_END); one
// without a Blade construct is a COMMENT, also when it runs to the end of the
// file, as in tree-sitter-html.
static bool scan_blade_text(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols, TextMode mode) {
    const char *end_delimiter = NULL;
    if (mode == TEXT_RAW) {
        if (stack_size(scanner) == 0) {
            return false;
        }
        end_delimiter = stack_back(scanner)->type == SCRIPT ? "</SCRIPT" : "</STYLE";
    }
    const bool may_be_empty = mode == TEXT_RAW && valid_symbols[RAW_TEXT];
    bool empty = mode != TEXT_COMMENT_START && mode != TEXT_CDATA_START;  // `<!--`, `<![CDATA[` is read
    bool at_end = false;  // before the end tag, after `-->` or `]]>`
    const int32_t closer = mode == TEXT_CDATA_START || mode == TEXT_CDATA_REST ? ']' : '-';
    unsigned closers = 0;  // how many of them were just read
    int32_t previous = 0;  // the last character read

    lexer->mark_end(lexer);
    while (!lexer->eof(lexer)) {
        if (mode != TEXT_RAW) {
            if (lexer->lookahead == '>' && closers >= 2) {
                advance(lexer);
                lexer->mark_end(lexer);
                at_end = true;
                break;
            }
            closers = lexer->lookahead == closer ? closers + 1 : 0;
        }
        if (lexer->lookahead == '<') {
            previous = take(lexer);
            if (mode == TEXT_RAW && lexer->lookahead == '/') {
                previous = take(lexer);
                unsigned i = 2;
                while (end_delimiter[i] != '\0' && (int32_t)towupper(lexer->lookahead) == end_delimiter[i]) {
                    previous = take(lexer);
                    i++;
                }
                if (end_delimiter[i] == '\0') {
                    at_end = true;
                    break;
                }
            } else if (lexer->lookahead == '?') {
                previous = take(lexer);
                if (lexer->lookahead == '=') {
                    break;
                }
                unsigned i = 0;
                while (i < 3 && (int32_t)towlower(lexer->lookahead) == "php"[i]) {
                    previous = take(lexer);
                    i++;
                }
                if (i == 3) {
                    break;
                }
            }
        } else if (lexer->lookahead == '{') {
            previous = take(lexer);
            if (lexer->lookahead == '{') {
                break;
            }
            if (lexer->lookahead == '!') {
                previous = take(lexer);
                if (lexer->lookahead == '!') {
                    break;
                }
            }
        } else if (lexer->lookahead == '@') {
            const bool directive_start = !is_directive_name_char(previous) && previous != '@';
            unsigned at_signs = 0;
            while (lexer->lookahead == '@') {
                previous = take(lexer);
                at_signs++;
            }
            if (lexer->lookahead == '{') {
                // `@{{ $a }}`, `@{!! $a !!}`, also `v@{{ $a }}` and `@@{{ $a }}`:
                // Blade's echo patterns take the `@` before them wherever it is.
                while (lexer->lookahead == '{' || lexer->lookahead == '!') {
                    previous = take(lexer);
                }
            } else if (directive_start && at_signs == 1) {
                char name[DIRECTIVE_NAME_MAX];
                size_t length = 0;
                while (is_directive_name_char(lexer->lookahead) && length + 1 < DIRECTIVE_NAME_MAX) {
                    name[length++] = (char)lexer->lookahead;
                    previous = take(lexer);
                }
                name[length] = '\0';
                bool stop = false;
                enum TokenType symbol = RAW_TEXT;  // RAW_TEXT: the grammar's own token
                if (length > 0 && !is_directive_name_char(lexer->lookahead)) {
                    if (strcmp(name, "php") == 0 || strcmp(name, "verbatim") == 0) {
                        stop = true;
                        if (empty && strcmp(name, "php") == 0 && valid_symbols[PHP_BLOCK_START]) {
                            lexer->mark_end(lexer);
                            if (php_block_follows(lexer)) {
                                lexer->result_symbol = PHP_BLOCK_START;
                                return true;
                            }
                            return false;
                        }
                    } else if (is_blade_directive(name)) {
                        stop = true;
                        if (empty) {
                            lexer->mark_end(lexer);
                        }
                        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                            previous = take(lexer);
                        }
                        if (lexer->lookahead != '(') {
                            symbol = RAW_TEXT_DIRECTIVE;
                        } else if (!is_inline_directive_token(name)) {
                            symbol = CUSTOM_DIRECTIVE;
                        }
                    }
                }
                if (stop) {
                    if (!empty) {
                        break;
                    }
                    if (symbol != RAW_TEXT && valid_symbols[symbol]) {
                        lexer->result_symbol = symbol;
                        return true;
                    }
                    return false;
                }
            }
        } else {
            previous = take(lexer);
        }
        // What was read is text.
        empty = false;
        lexer->mark_end(lexer);
    }

    switch (mode) {
        case TEXT_COMMENT_START:
            if (at_end) {
                lexer->result_symbol = COMMENT;
                return true;
            }
            // Before a Blade construct, or an unterminated comment.
            lexer->result_symbol = HTML_COMMENT_START;
            return !lexer->eof(lexer);
        case TEXT_COMMENT_REST:
            if (at_end) {
                lexer->result_symbol = HTML_COMMENT_END;
                return true;
            }
            lexer->result_symbol = HTML_COMMENT_TEXT;
            return !empty && !lexer->eof(lexer);
        case TEXT_CDATA_START:
            // Before a Blade construct; without one, the section is a comment.
            lexer->result_symbol = at_end || lexer->eof(lexer) ? COMMENT : CDATA_START;
            return true;
        case TEXT_CDATA_REST:
            if (at_end || lexer->eof(lexer)) {
                lexer->result_symbol = CDATA_END;
                return true;
            }
            lexer->result_symbol = CDATA_TEXT;
            return !empty;
        case TEXT_RAW:
            break;
    }
    if (empty && !(may_be_empty && (at_end || lexer->eof(lexer)))) {
        return false;
    }
    if (!may_be_empty && !valid_symbols[RAW_TEXT_CONTINUATION]) {
        // Right after raw text: only a Blade construct or the end tag.
        return false;
    }
    lexer->result_symbol = may_be_empty ? RAW_TEXT : RAW_TEXT_CONTINUATION;
    return true;
}

// A "bogus comment" (HTML living standard), as in tree-sitter-html: `<![if IE]>`,
// `<![endif]>`, `</</td>` ... run to the next `>` and are comments.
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

// `<![CDATA[ ... ]]>` where no node starts (between attributes), as
// tree-sitter-html scans it: a comment.
static bool scan_cdata_section(TSLexer *lexer) {
    unsigned brackets = 0;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '>' && brackets >= 2) {
            advance(lexer);
            break;
        }
        brackets = lexer->lookahead == ']' ? brackets + 1 : 0;
        advance(lexer);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

// After `<!`: an HTML comment, a doctype (left to the grammar), a CDATA section
// or a bogus comment.
static bool scan_comment(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    if (lexer->lookahead == 'd' || lexer->lookahead == 'D') {
        static const char DOCTYPE[] = "DOCTYPE";
        unsigned i = 0;
        while (i < sizeof(DOCTYPE) - 1 && (unsigned)towupper(lexer->lookahead) == (unsigned char)DOCTYPE[i]) {
            advance(lexer);
            i++;
        }
        return i < sizeof(DOCTYPE) - 1 && valid_symbols[COMMENT] && scan_bogus_comment(lexer);
    }
    if (lexer->lookahead == '[') {
        static const char CDATA[] = "[CDATA[";
        unsigned i = 0;
        while (i < sizeof(CDATA) - 1 && lexer->lookahead == CDATA[i]) {
            advance(lexer);
            i++;
        }
        if (i == sizeof(CDATA) - 1) {
            if (valid_symbols[CDATA_START]) {
                // Where a node may start: Blade constructs in the section are parsed.
                return scan_blade_text(scanner, lexer, valid_symbols, TEXT_CDATA_START);
            }
            return valid_symbols[COMMENT] && scan_cdata_section(lexer);
        }
        return valid_symbols[COMMENT] && scan_bogus_comment(lexer);
    }
    if (lexer->lookahead != '-') {
        return valid_symbols[COMMENT] && scan_bogus_comment(lexer);
    }
    advance(lexer);
    if (lexer->lookahead != '-') {
        return valid_symbols[COMMENT] && scan_bogus_comment(lexer);
    }
    advance(lexer);
    if (valid_symbols[HTML_COMMENT_START]) {
        // Where a node may start: Blade constructs in the comment are parsed.
        return scan_blade_text(scanner, lexer, valid_symbols, TEXT_COMMENT_START);
    }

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

// VERBATIM_BODY: what lies between `@verbatim` and `@endverbatim`, which Blade
// leaves as it is, from its first to its last non-space character.
static bool scan_verbatim_body(TSLexer *lexer) {
    static const char end[] = "@endverbatim";  // matched case-sensitively, as Blade does
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    bool empty = true;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '@') {
            unsigned i = 0;
            while (end[i] != '\0' && lexer->lookahead == end[i]) {
                advance(lexer);
                i++;
            }
            if (end[i] == '\0') {
                break;
            }
            empty = false;
            lexer->mark_end(lexer);
            continue;
        }
        bool space = iswspace(lexer->lookahead);
        advance(lexer);
        if (!space) {
            empty = false;
            lexer->mark_end(lexer);
        }
    }
    if (empty) {
        return false;
    }
    lexer->result_symbol = VERBATIM_BODY;
    return true;
}

// PHP_BODY: the code after `<?php`, `<?=` or `<?`, up to `?>` or the end of the
// file, from its first to its last non-space character. As in PHP, `?>` does
// not end it inside a string or a `/* */` comment, but does inside a `//` or
// `#` comment.
static bool scan_php_body(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    int32_t quote = 0;
    bool block_comment = false;
    bool line_comment = false;
    bool empty = true;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (quote == 0 && !block_comment && c == '?') {
            advance(lexer);
            if (lexer->lookahead == '>') {
                break;
            }
            empty = false;
            lexer->mark_end(lexer);
            continue;
        }
        advance(lexer);
        if (quote != 0) {
            if (c == '\\' && !lexer->eof(lexer)) {
                advance(lexer);
            } else if (c == quote) {
                quote = 0;
            }
        } else if (block_comment) {
            if (c == '*' && lexer->lookahead == '/') {
                advance(lexer);
                block_comment = false;
            }
        } else if (line_comment) {
            line_comment = c != '\n' && c != '\r';
        } else if (c == '\'' || c == '"' || c == '`') {
            quote = c;
        } else if (c == '#') {
            line_comment = lexer->lookahead != '[';  // `#[Attribute]` is code
        } else if (c == '/' && lexer->lookahead == '/') {
            line_comment = true;
        } else if (c == '/' && lexer->lookahead == '*') {
            advance(lexer);
            block_comment = true;
        }
        if (!iswspace(c)) {
            empty = false;
            lexer->mark_end(lexer);
        }
    }
    if (empty) {
        return false;
    }
    lexer->result_symbol = PHP_BODY;
    return true;
}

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

// PHP_BLOCK_START: `@php` that Blade's `@php(.*?)@endphp`, applied before
// anything else, takes up to the next `@endphp` although `(` follows it
// (`@php (string) $a = f(); @endphp`): an `@endphp` comes before any other
// `@php` (an `@php(...)` with no `@endphp` after it is the inline form).
static bool php_block_follows(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != '(') {
        return false;
    }
    uint32_t budget = END_SEARCH_MAX_CHARS;
    while (!lexer->eof(lexer) && budget > 0) {
        bool at = lexer->lookahead == '@';
        advance(lexer);
        budget--;
        if (!at) {
            continue;
        }
        char word[7];
        size_t length = 0;
        while (length < sizeof(word) - 1 && is_directive_name_char(lexer->lookahead)) {
            word[length++] = (char)lexer->lookahead;
            advance(lexer);
            budget = budget > 0 ? budget - 1 : 0;
        }
        word[length] = '\0';
        if (strcmp(word, "endphp") == 0) {
            return true;
        }
        if (strncmp(word, "php", 3) == 0) {
            return false;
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
        if (strcasecmp(name, SPLITTERS[i]) == 0) {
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

    if (valid_symbols[IMPLICIT_END_TAG] && stack_size(scanner) > 0 && closes_block(name) &&
        !(strcasecmp(name, "empty") == 0 && lexer->lookahead == '(')) {
        // Zero-width: the token ends at the mark made before `@`.
        pop_tag(scanner);
        lexer->result_symbol = IMPLICIT_END_TAG;
        return true;
    }
    if (valid_symbols[DYNAMIC_IMPLICIT_END] && closes_block(name) &&
        !(strcasecmp(name, "empty") == 0 && lexer->lookahead == '(')) {
        // `<{{ $tag }}>` opened in the block that ends here (zero-width).
        lexer->result_symbol = DYNAMIC_IMPLICIT_END;
        return true;
    }
    if (valid_symbols[PHP_BLOCK_START] && strcmp(name, "php") == 0) {
        lexer->mark_end(lexer);
        if (php_block_follows(lexer)) {
            lexer->result_symbol = PHP_BLOCK_START;
            return true;
        }
        return false;
    }
    if (!valid_symbols[CUSTOM_DIRECTIVE] && !valid_symbols[AT_TEXT] && !valid_symbols[AT_ATTRIBUTE_NAME]) {
        return false;
    }
    lexer->mark_end(lexer);
    const bool space_after = iswspace(lexer->lookahead);

    bool block_part = starts_with(name, "end") || starts_with(name, "else") || starts_with(name, "unless");
    bool builtin = block_part || is_builtin_directive(name);
    // Blade takes `@php ... @endphp` out of the template first: also among the
    // attributes and inside an attribute value.
    bool php_block = strcmp(name, "php") == 0;

    if (valid_symbols[AT_ATTRIBUTE_NAME]) {
        if (block_part || php_block) {
            return false;
        }
        if (is_attribute_name_char(lexer->lookahead) && lexer->lookahead != '(') {
            // `@click.prevent`, `@update:model-value`: the rest of the name
            while (is_attribute_name_char(lexer->lookahead)) {
                advance(lexer);
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = AT_ATTRIBUTE_NAME;
            return true;
        }
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            advance(lexer);
        }
        if (lexer->lookahead != '(' || (!builtin && !valid_symbols[CUSTOM_DIRECTIVE])) {
            if (lexer->lookahead != '(' && lexer->lookahead != '=' &&
                (strcasecmp(name, "auth") == 0 || strcasecmp(name, "guest") == 0)) {
                // `<button @guest disabled @endguest>`: a conditional without a guard
                return false;
            }
            lexer->result_symbol = AT_ATTRIBUTE_NAME;
            return true;
        }
        // A directive with its arguments among the attributes: the grammar's
        // own, or a custom one (`<button @action('submit_attrs')>`) below.
    } else {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            advance(lexer);
        }
    }

    if (lexer->lookahead != '(') {
        // In an attribute value no argument-less directive applies but a block
        // part, `@php`, and `@auth` / `@guest` before a space (`class="a @guest
        // b @endguest"`; `guest@guest.com` is text).
        bool guard = space_after && (strcasecmp(name, "auth") == 0 || strcasecmp(name, "guest") == 0);
        bool text = valid_symbols[ATTRIBUTE_VALUE_MARKER] ? !block_part && !php_block && !guard
                                                          : !builtin || takes_arguments_only(name);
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
        if ((strcasecmp(name, "push") == 0 || strcasecmp(name, "prepend") == 0) && arguments_have_top_level_comma(lexer)) {
            lexer->result_symbol = CUSTOM_DIRECTIVE;
            return true;
        }
        return false;
    }
    if (end_directive_follows(lexer, name)) {
        if (valid_symbols[CUSTOM_BLOCK_START]) {
            lexer->result_symbol = CUSTOM_BLOCK_START;
            return true;
        }
        return false;
    }
    lexer->result_symbol = CUSTOM_DIRECTIVE;
    return true;
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    // Never both valid but during error recovery.
    if (valid_symbols[VERBATIM_BODY] && !valid_symbols[PHP_BODY]) {
        return scan_verbatim_body(lexer);
    }
    if (valid_symbols[PHP_BODY] && !valid_symbols[VERBATIM_BODY]) {
        return scan_php_body(lexer);
    }

    // In an HTML comment holding Blade constructs, after one of them.
    if (valid_symbols[HTML_COMMENT_TEXT] && !valid_symbols[START_TAG_NAME]) {
        return scan_blade_text(scanner, lexer, valid_symbols, TEXT_COMMENT_REST);
    }
    // In a CDATA section holding Blade constructs, after one of them.
    if (valid_symbols[CDATA_TEXT] && !valid_symbols[START_TAG_NAME]) {
        return scan_blade_text(scanner, lexer, valid_symbols, TEXT_CDATA_REST);
    }
    // In a script or a style (RAW_TEXT_DIRECTIVE: also right after raw text).
    if ((valid_symbols[RAW_TEXT] || valid_symbols[RAW_TEXT_CONTINUATION] || valid_symbols[RAW_TEXT_DIRECTIVE]) &&
        !valid_symbols[START_TAG_NAME] && !valid_symbols[END_TAG_NAME]) {
        return scan_blade_text(scanner, lexer, valid_symbols, TEXT_RAW);
    }

    bool skipped_whitespace = false;
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
        skipped_whitespace = true;
    }

    // Both valid only during error recovery.
    bool error_recovery = valid_symbols[START_TAG_NAME] && valid_symbols[AT_TEXT];
    if (lexer->lookahead == '@' && !error_recovery &&
        (valid_symbols[CUSTOM_DIRECTIVE] || valid_symbols[AT_TEXT] || valid_symbols[IMPLICIT_END_TAG] ||
         valid_symbols[AT_ATTRIBUTE_NAME] || valid_symbols[DYNAMIC_IMPLICIT_END] || valid_symbols[PHP_BLOCK_START])) {
        return scan_at_sign(scanner, lexer, valid_symbols);
    }

    switch (lexer->lookahead) {
        case '<':
            lexer->mark_end(lexer);
            advance(lexer);

            if (lexer->lookahead == '!') {
                advance(lexer);
                return scan_comment(scanner, lexer, valid_symbols);
            }

            if (lexer->lookahead == '/') {
                advance(lexer);
                if (!iswalpha(lexer->lookahead) && lexer->lookahead != '{' && !iswspace(lexer->lookahead) &&
                    !error_recovery && valid_symbols[COMMENT]) {
                    // `</</td>`, `</>`: no end tag (`</{{ $tag }}>` is one).
                    return scan_bogus_comment(lexer);
                }
                if (valid_symbols[DYNAMIC_IMPLICIT_END] && !error_recovery) {
                    // The end tag of an enclosing element ends `<{{ $tag }}>` too.
                    if (iswalpha(lexer->lookahead)) {
                        lexer->result_symbol = DYNAMIC_IMPLICIT_END;
                        return true;
                    }
                    return false;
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
            if (valid_symbols[DYNAMIC_IMPLICIT_END] && !error_recovery && lexer->eof(lexer)) {
                lexer->result_symbol = DYNAMIC_IMPLICIT_END;
                return true;
            }
            break;

        case '/':
            if (valid_symbols[SELF_CLOSING_TAG_DELIMITER]) {
                return scan_self_closing_tag_delimiter(scanner, lexer);
            }
            break;

        default:
            if ((valid_symbols[START_TAG_NAME] || valid_symbols[END_TAG_NAME]) && !valid_symbols[RAW_TEXT]) {
                // `< b` is text, not a tag.
                return valid_symbols[START_TAG_NAME] ? !skipped_whitespace && scan_start_tag_name(scanner, lexer)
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
    scanner->placeholder = tag_new();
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
