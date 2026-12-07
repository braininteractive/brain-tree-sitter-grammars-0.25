#include <stdio.h>
#include "tree_sitter/parser.h"
#include <string.h>
#include <wctype.h>

enum TokenType {
    INLINE_COMMENT_CONTENT,
    PAIRED_COMMENT_CONTENT,
    PAIRED_COMMENT_CONTENT_LIQ,
    RAW_CONTENT,
    FRONT_MATTER,
    DOC_CONTENT,
    DOC_PARAM_NAME,
    DOC_EXAMPLE_CONTENT,
    NONE,
    JSON_CONTENT,
    JS_CONTENT,
    STYLESHEET_CONTENT
};

// fork: read-only and file-local (were mutable, exported globals)
static const char end[] = "end";
static const char raw_tag[] = "raw";
static const char comment_tag[] = "comment";
static const char doc_tag[] = "doc";
static const char schema_tag[] = "schema";
static const char javascript_tag[] = "javascript";
static const char stylesheet_tag[] = "stylesheet";

static void advance(TSLexer *lexer) {
    lexer->advance(lexer, false);
}

static void advance_ws(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        lexer->advance(lexer, true);
    }
}

// fork.20: whitespace inside a token is read, not skipped: a skipped
// character moves the start of the token being scanned
static void advance_space(TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        advance(lexer);
    }
}

static bool scan_str(TSLexer *lexer, const char *str) {
    for (int i = 0; str[i] != '\0'; i++) {
        if (lexer->lookahead == str[i]) {
            advance(lexer);
        } else {
            return false;
        }
    }
    return true;
}

static bool is_next_and_advance(TSLexer *lexer, char c) {
    bool is_next = lexer->lookahead == c;
    advance(lexer);
    return is_next;
}

// fork.20: a word character of Liquid's tag names (`\w`)
static bool is_word_char(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

// fork.20: at `{`, reads `{%` or `{%-`, the tag name (`end` + `name` when
// `end_only`, else `name` with an optional `end`) and `%}` or `-%}`; with
// `markup`, any text between the name and `%}` (Liquid ignores the markup of
// `comment` and `endcomment`). The characters it reads are not skipped: when
// the tag is not there, they stay in the token being scanned.
static bool scan_tag(TSLexer *lexer, const char *name, bool end_only, bool markup) {
    advance(lexer);
    if (lexer->lookahead != '%') {
        return false;
    }
    advance(lexer);
    if (lexer->lookahead == '-') {
        advance(lexer);
    }
    advance_space(lexer);
    bool is_end = false;
    if (lexer->lookahead == 'e' && name[0] != 'e') {
        if (!scan_str(lexer, end)) {
            return false;
        }
        is_end = true;
    }
    if ((end_only && !is_end) || !scan_str(lexer, name)) {
        return false;
    }
    if (markup) {
        if (is_word_char(lexer->lookahead)) {
            return false;
        }
        while (!lexer->eof(lexer)) {
            if (lexer->lookahead == '%') {
                advance(lexer);
                if (lexer->lookahead == '}') {
                    return true;
                }
            } else {
                advance(lexer);
            }
        }
        return false;
    }
    advance_space(lexer);
    if (lexer->lookahead == '-') {
        advance(lexer);
    }
    if (lexer->lookahead != '%') {
        return false;
    }
    advance(lexer);
    return lexer->lookahead == '}';
}

// fork.20: LiquidDoc's annotations, `@` and one of these names at the start of
// a line; another `@` is text (`@this`, `a@b.c`).
static bool scan_annotation(TSLexer *lexer) {
    static const char *const names[] = {"param", "description", "example", "prompt"};
    char word[16];
    unsigned length = 0;
    advance(lexer);
    while (is_word_char(lexer->lookahead)) {
        if (length + 1 >= sizeof(word)) {
            return false;
        }
        word[length++] = (char)lexer->lookahead;
        advance(lexer);
    }
    word[length] = '\0';
    for (unsigned i = 0; i < sizeof(names) / sizeof(names[0]); i++) {
        if (strcmp(word, names[i]) == 0) {
            return true;
        }
    }
    return false;
}

bool tree_sitter_liquid_external_scanner_scan(
    void *payload,
    TSLexer *lexer,
    const bool *valid_symbols
) {

    // error recovery mode check
    if (valid_symbols[NONE]) {
        return false;
    }

    //front_matter
    if (valid_symbols[FRONT_MATTER]) {
        advance(lexer);
        if (valid_symbols[FRONT_MATTER] && lexer->lookahead == '-') {
            advance(lexer);
            if (lexer->lookahead != '-') {
                return false;
            }
            advance(lexer);
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                advance(lexer);
            }
            if (lexer->lookahead != '\n' && lexer->lookahead != '\r') {
                return false;
            }
            for (;;) {
                // advance over newline
                if (lexer->lookahead == '\r') {
                    advance(lexer);
                    if (lexer->lookahead == '\n') {
                        advance(lexer);
                    }
                } else {
                    advance(lexer);
                }
                // check for dashes
                size_t dash_count = 0;
                while (lexer->lookahead == '-') {
                    dash_count++;
                    advance(lexer);
                }
                if (dash_count == 3) {
                    // if exactly 3 check if next symbol (after eventual
                    // whitespace) is newline
                    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                        advance(lexer);
                    }
                    if (lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->lookahead == 0) {
                        // if so also consume newline
                        if (lexer->lookahead == '\r') {
                            advance(lexer);
                            if (lexer->lookahead == '\n') {
                                advance(lexer);
                            }
                        } else {
                            advance(lexer);
                        }
                        lexer->mark_end(lexer);
                        lexer->result_symbol = FRONT_MATTER;
                        return true;
                    }
                }
                // otherwise consume rest of line
                while (lexer->lookahead != '\n' && lexer->lookahead != '\r' &&
                    !lexer->eof(lexer)) {
                    advance(lexer);
                }
                // if end of file is reached, then this is not metadata
                if (lexer->eof(lexer)) {
                    break;
                }
            }
        }

        return false;
    }

    // fork.20: the raw body of `schema`, `javascript` or `stylesheet`, as
    // written (whitespace included), up to the `{% end<name> %}` that ends it
    if (valid_symbols[JSON_CONTENT] || valid_symbols[JS_CONTENT] || valid_symbols[STYLESHEET_CONTENT]) {
        const char *name = valid_symbols[JSON_CONTENT] ? schema_tag
            : valid_symbols[JS_CONTENT] ? javascript_tag : stylesheet_tag;
        lexer->result_symbol = valid_symbols[JSON_CONTENT] ? JSON_CONTENT
            : valid_symbols[JS_CONTENT] ? JS_CONTENT : STYLESHEET_CONTENT;
        bool has_content = false;
        while (!lexer->eof(lexer)) {
            lexer->mark_end(lexer);
            if (lexer->lookahead == '{') {
                if (scan_tag(lexer, name, true, false)) {
                    return has_content;
                }
            } else {
                advance(lexer);
            }
            has_content = true;
        }
        return false;
    }

    // fork.20: a `comment` block of `{% liquid %}` ends at the line whose first
    // word is `endcomment`, and a line whose first word is `comment` opens a
    // nested one (Liquid reads a line's first word as its tag); the other
    // lines, and the rest of the `comment` line, are its text.
    if (valid_symbols[PAIRED_COMMENT_CONTENT_LIQ]) {
        lexer->result_symbol = PAIRED_COMMENT_CONTENT_LIQ;
        bool line_start = false;
        while (!lexer->eof(lexer)) {
            int32_t c = lexer->lookahead;
            if (c == '\n' || c == '\r') {
                advance(lexer);
                line_start = true;
                continue;
            }
            if (line_start && (c == ' ' || c == '\t' || c == '\f' || c == '\v')) {
                advance(lexer);
                continue;
            }
            if (line_start) {
                line_start = false;
                lexer->mark_end(lexer);
                if ((c != 'e' || scan_str(lexer, end)) && lexer->lookahead == 'c'
                    && scan_str(lexer, comment_tag) && !is_word_char(lexer->lookahead)) {
                    return true;
                }
                continue;
            }
            if (c == '%') {
                // `%}` ends the `{% liquid %}` tag, and the comment with it
                advance(lexer);
                if (lexer->lookahead == '}') {
                    return false;
                }
                continue;
            }
            advance(lexer);
        }
        return false;
    }

    // paired comment, or raw content: up to `{% comment %}` / `{% endcomment %}`
    // (a comment) or `{% raw %}` / `{% endraw %}` (raw). fork.20: the body as
    // written, whitespace read, not skipped (a skipped character moved the
    // token's start: raw_content was empty, at the end of the body).
    if (valid_symbols[PAIRED_COMMENT_CONTENT] || valid_symbols[RAW_CONTENT]) {
        const char *name = valid_symbols[RAW_CONTENT] ? raw_tag : comment_tag;
        lexer->result_symbol = valid_symbols[RAW_CONTENT] ? RAW_CONTENT : PAIRED_COMMENT_CONTENT;
        while (!lexer->eof(lexer)) {
            lexer->mark_end(lexer);
            if (lexer->lookahead == '{') {
                if (scan_tag(lexer, name, false, !valid_symbols[RAW_CONTENT])) {
                    return true;
                }
            } else {
                advance(lexer);
            }
        }
        return false;
    }

    advance_ws(lexer);

    // inline comment
    if (valid_symbols[INLINE_COMMENT_CONTENT]) {

        if (lexer->lookahead == '#') {

            lexer->result_symbol = INLINE_COMMENT_CONTENT;
            advance(lexer);

            while (lexer->lookahead != 0) {

                lexer->mark_end(lexer);

                if (is_next_and_advance(lexer, '\n')) {
                    lexer->mark_end(lexer);
                    return true;
                }

                if (lexer->lookahead == '%') {
                    advance(lexer);

                    if (lexer->lookahead == '}') {
                        advance(lexer);
                        return true;
                    }
                }
            }
        }
    }

    // doc param name - matches identifier or [identifier] after @param {type}
    // Must be checked BEFORE doc_content so it's not consumed as text
    // fork.20: `[name]` holds anything but `]` on its line (`[settings.width]`,
    // `[minimum-items]`), a bare name may hold `-`; else the text is the
    // description (doc_content).
    if (valid_symbols[DOC_PARAM_NAME]) {
        if (lexer->lookahead == '[') {
            advance(lexer);
            bool empty = true;
            while (lexer->lookahead != ']' && lexer->lookahead != '\n' && lexer->lookahead != '\r'
                   && !lexer->eof(lexer)) {
                advance(lexer);
                empty = false;
            }
            if (lexer->lookahead == ']' && !empty) {
                advance(lexer);
                lexer->mark_end(lexer);
                lexer->result_symbol = DOC_PARAM_NAME;
                return true;
            }
        } else if (iswalpha(lexer->lookahead) || lexer->lookahead == '_') {
            advance(lexer);
            while (iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '-') {
                advance(lexer);
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = DOC_PARAM_NAME;
            return true;
        }
    }

    // doc example content - consumes everything until next @ annotation or {% enddoc %}
    // Must be checked BEFORE doc_content so it captures the full example block
    if (valid_symbols[DOC_EXAMPLE_CONTENT]) {
        bool has_content = false;
        bool line_start = true;

        while (lexer->lookahead != 0) {

            // stop at the next annotation (fork.20: at a line start, a known name)
            if (lexer->lookahead == '@' && line_start) {
                if (scan_annotation(lexer)) {
                    if (has_content) {
                        lexer->result_symbol = DOC_EXAMPLE_CONTENT;
                        return true;
                    }
                    return false;
                }
                line_start = false;
                has_content = true;
                lexer->mark_end(lexer);
                continue;
            }
            if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
                line_start = true;
            } else if (lexer->lookahead != ' ' && lexer->lookahead != '\t') {
                line_start = false;
            }

            if (lexer->lookahead == '{') {
                lexer->mark_end(lexer);
                advance(lexer);

                // check for {% enddoc %}
                if (lexer->lookahead == '%') {
                    advance(lexer);
                    if (lexer->lookahead == '-') {
                        advance(lexer);
                    }
                    advance_space(lexer);

                    if (lexer->lookahead == 'e' && scan_str(lexer, end) && scan_str(lexer, doc_tag)) {
                        advance_space(lexer);
                        if (lexer->lookahead == '-') {
                            advance(lexer);
                        }
                        if (lexer->lookahead == '%') {
                            advance(lexer);
                            if (lexer->lookahead == '}') {
                                advance(lexer);
                                lexer->result_symbol = DOC_EXAMPLE_CONTENT;
                                return has_content;
                            }
                        }
                    }
                    // not enddoc, continue (allow {%...%} in example content)
                    has_content = true;
                    continue;
                }

                // allow {{ and other { in example content
                has_content = true;
                continue;
            }

            advance(lexer);
            has_content = true;
            lexer->mark_end(lexer);
        }

        return false;
    }

    // doc content - stops at @annotations, {type}, or {% enddoc %}
    if (valid_symbols[DOC_CONTENT]) {
        bool has_content = false;
        bool line_start = true;

        while (lexer->lookahead != 0) {

            // stop at annotations (@param, @description, @example, @prompt;
            // fork.20: at a line start, a known name)
            if (lexer->lookahead == '@' && line_start) {
                if (scan_annotation(lexer)) {
                    if (has_content) {
                        lexer->result_symbol = DOC_CONTENT;
                        return true;
                    }
                    return false;
                }
                line_start = false;
                has_content = true;
                lexer->mark_end(lexer);
                continue;
            }
            if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
                line_start = true;
            } else if (lexer->lookahead != ' ' && lexer->lookahead != '\t') {
                line_start = false;
            }

            // stop at { for type annotations ({string}, {number}, etc.)
            // or for {% enddoc %}
            if (lexer->lookahead == '{') {
                lexer->mark_end(lexer);
                advance(lexer);

                // check for {% enddoc %}
                if (lexer->lookahead == '%') {
                    advance(lexer);
                    if (lexer->lookahead == '-') {
                        advance(lexer);
                    }
                    advance_space(lexer);

                    if (lexer->lookahead == 'e' && scan_str(lexer, end) && scan_str(lexer, doc_tag)) {
                        advance_space(lexer);
                        if (lexer->lookahead == '-') {
                            advance(lexer);
                        }
                        if (lexer->lookahead == '%') {
                            advance(lexer);
                            if (lexer->lookahead == '}') {
                                advance(lexer);
                                lexer->result_symbol = DOC_CONTENT;
                                return has_content;
                            }
                        }
                    }
                    // not enddoc, continue
                    has_content = true;
                    continue;
                }

                // { not followed by % — stop for doc_type
                if (has_content) {
                    lexer->result_symbol = DOC_CONTENT;
                    return true;
                }
                return false;
            }

            advance(lexer);
            has_content = true;
            lexer->mark_end(lexer);
        }
    }

    return false;
}

void *tree_sitter_liquid_external_scanner_create() { return NULL; }
void tree_sitter_liquid_external_scanner_destroy(void *payload) {}
unsigned tree_sitter_liquid_external_scanner_serialize(void *payload, char *buffer) { return 0; }
void tree_sitter_liquid_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

