#include "tree_sitter/parser.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <wctype.h>

enum TokenType {
    COMMENT,
    RAW_TEXT,
    START_TAG_NAME,
    VOID_START_TAG_NAME,
    END_TAG_NAME,
    ERRONEOUS_END_TAG_NAME,
    IMPLICIT_END_TAG,
    SELF_CLOSING_DELIMITER,
    OPEN_BLOCK,
    CLOSE_BLOCK,
    INVERSE_BLOCK_START,
};

// The scanner keeps a stack of the open elements and Handlebars blocks, so
// that a template whose HTML is not balanced (a Handlebars template is plain
// text to the Handlebars compiler: a tag may be opened in one block or partial
// and closed in another) still parses:
//
//   - an element still open when its enclosing block closes (`{{/if}}`), when
//     an end tag closes an element further out, or at the end of the file, is
//     ended by a zero-width IMPLICIT_END_TAG;
//   - an end tag that closes no element of the current block is an
//     ERRONEOUS_END_TAG_NAME (an element made of its end tag alone).
//
// Entries are tag names, or BLOCK_MARKER for a Handlebars block. Only the top
// of the stack is serialized when it is deep; the entries below are counted
// in `hidden` and behave as elements of unknown name.

#define MAX_NAME 62
#define BLOCK_MARKER 0xff

typedef struct {
    uint8_t len;  // BLOCK_MARKER for a block
    char name[MAX_NAME];
} Entry;

typedef struct {
    uint32_t hidden;
    uint32_t len;
    uint32_t cap;
    Entry *data;
} Scanner;

static void push(Scanner *s, Entry e) {
    if (s->len == s->cap) {
        uint32_t cap = s->cap ? s->cap * 2 : 16;
        Entry *data = realloc(s->data, cap * sizeof(Entry));
        if (!data) return;
        s->data = data;
        s->cap = cap;
    }
    s->data[s->len++] = e;
}

static void pop(Scanner *s) {
    if (s->len > 0) {
        s->len--;
    } else if (s->hidden > 0) {
        s->hidden--;
    }
}

static bool is_empty(const Scanner *s) { return s->len == 0 && s->hidden == 0; }

// The top of the stack is an element (a hidden entry counts as one).
static bool top_is_tag(const Scanner *s) {
    if (s->len > 0) return s->data[s->len - 1].len != BLOCK_MARKER;
    return s->hidden > 0;
}

void *tree_sitter_glimmer_external_scanner_create(void) {
    return calloc(1, sizeof(Scanner));
}

void tree_sitter_glimmer_external_scanner_destroy(void *payload) {
    Scanner *s = (Scanner *)payload;
    free(s->data);
    free(s);
}

unsigned tree_sitter_glimmer_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *s = (Scanner *)payload;
    // Keep as many entries from the top as fit; count the others as hidden.
    unsigned size = 8;
    uint32_t first = s->len;
    while (first > 0) {
        const Entry *e = &s->data[first - 1];
        unsigned need = 1 + (e->len == BLOCK_MARKER ? 0 : e->len);
        if (size + need > TREE_SITTER_SERIALIZATION_BUFFER_SIZE) break;
        size += need;
        first--;
    }
    uint32_t hidden = s->hidden + first;
    uint32_t count = s->len - first;
    memcpy(buffer, &hidden, 4);
    memcpy(buffer + 4, &count, 4);
    unsigned pos = 8;
    for (uint32_t i = first; i < s->len; i++) {
        const Entry *e = &s->data[i];
        buffer[pos++] = (char)e->len;
        if (e->len != BLOCK_MARKER) {
            memcpy(buffer + pos, e->name, e->len);
            pos += e->len;
        }
    }
    return pos;
}

void tree_sitter_glimmer_external_scanner_deserialize(void *payload, const char *buffer,
                                                      unsigned length) {
    Scanner *s = (Scanner *)payload;
    s->len = 0;
    s->hidden = 0;
    if (length < 8) return;
    uint32_t count;
    memcpy(&s->hidden, buffer, 4);
    memcpy(&count, buffer + 4, 4);
    unsigned pos = 8;
    for (uint32_t i = 0; i < count && pos < length; i++) {
        Entry e;
        e.len = (uint8_t)buffer[pos++];
        if (e.len != BLOCK_MARKER) {
            if (e.len > MAX_NAME || pos + e.len > length) break;
            memcpy(e.name, buffer + pos, e.len);
            pos += e.len;
        }
        push(s, e);
    }
}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static bool scan_handlebars_comment(TSLexer *lexer);

static bool scan_raw_text(TSLexer *lexer) {
    // Scan everything up to (but not including) the closing `</style` or
    // `</script` tag, or a mustache: Glimmer reads mustaches before the HTML
    // (`<style>{{#if x}}…{{/if}}</style>`), so `{{` ends the raw text unless
    // it opens a comment (kept in the text) or is escaped (`\{{`).
    //
    // This is inspired by tree-sitter-html's raw_text scanning approach, but
    // simplified: we don't maintain an HTML tag stack, so we stop at whichever
    // of the two closing tags appears first.
    lexer->mark_end(lexer);

    const char *style_end = "</STYLE";
    const char *script_end = "</SCRIPT";
    const unsigned style_end_len = (unsigned)strlen(style_end);
    const unsigned script_end_len = (unsigned)strlen(script_end);

    unsigned style_i = 0;
    unsigned script_i = 0;
    // Whether any text was read: the token is never empty.
    bool has_text = false;
    int32_t previous = 0;

    while (lexer->lookahead) {
        if (lexer->lookahead == '{' && previous != '\\') {
            lexer->mark_end(lexer);
            has_text = has_text || previous != 0;
            advance(lexer);
            if (lexer->lookahead == '{') {
                advance(lexer);
                if (lexer->lookahead != '!' || !scan_handlebars_comment(lexer)) {
                    break;
                }
            }
            style_i = 0;
            script_i = 0;
            previous = '{';
            lexer->mark_end(lexer);
            has_text = true;
            continue;
        }

        const wint_t c = towupper(lexer->lookahead);

        if (c == (wint_t)style_end[style_i]) {
            style_i++;
        } else {
            style_i = (c == (wint_t)style_end[0]) ? 1 : 0;
        }

        if (c == (wint_t)script_end[script_i]) {
            script_i++;
        } else {
            script_i = (c == (wint_t)script_end[0]) ? 1 : 0;
        }

        if (style_i == style_end_len || script_i == script_end_len) {
            break;
        }

        previous = lexer->lookahead;
        advance(lexer);

        // Only mark the end once we are sure the consumed characters cannot be
        // the beginning of a closing delimiter.
        if (style_i == 0 && script_i == 0) {
            lexer->mark_end(lexer);
            has_text = true;
        }
    }

    lexer->result_symbol = RAW_TEXT;
    return has_text;
}

static bool scan_html_comment(TSLexer *lexer) {
    // Ensure the next characters are `!--`
    if (lexer->lookahead != '!') return false;
    advance(lexer);
    if (lexer->lookahead != '-') return false;
    advance(lexer);
    if (lexer->lookahead != '-') return false;
    advance(lexer);

    // Consume characters until we read `-->`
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

static bool scan_multi_line_handlebars_comment(TSLexer *lexer) {
    // Ensure the next character is `-`
    if (lexer->lookahead != '-') return false;

    // Consume characters until we read `--}}`
    unsigned dashes = 0;
    unsigned brackets = 0;
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '-':
                ++dashes;
                break;
            case '}':
                ++brackets;
                if (dashes >= 2 && brackets == 2) {
                    lexer->result_symbol = COMMENT;
                    advance(lexer);
                    lexer->mark_end(lexer);
                    return true;
                } else {
                    break;
                }
            default:
                dashes = 0;
                brackets = 0;
        }
        advance(lexer);
    }

    return false;
}

static bool scan_single_line_handlebars_comment(TSLexer *lexer) {
    // Consume characters until we read `}}`
    unsigned brackets = 0;
    while (lexer->lookahead) {
        switch (lexer->lookahead) {
            case '}':
                ++brackets;
                if (brackets == 2) {
                    lexer->result_symbol = COMMENT;
                    advance(lexer);
                    lexer->mark_end(lexer);
                    return true;
                } else {
                    break;
                }
            default:
                brackets = 0;
        }
        advance(lexer);
    }

    return false;
}


// Called with the lexer on the `!` of `{{!`.
static bool scan_handlebars_comment(TSLexer *lexer) {
    if (lexer->lookahead != '!') return false;
    advance(lexer);

    // `{{!-- … --}}` runs to `--}}`; any other `{{! … }}` (`{{!- note -}}`,
    // `{{!}}`) to the first `}}`, as Handlebars reads them.
    if (lexer->lookahead == '-') {
        advance(lexer);
        if (lexer->lookahead == '-') {
            return scan_multi_line_handlebars_comment(lexer);
        }
    }
    return scan_single_line_handlebars_comment(lexer);
}

static bool is_tag_name_char(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
           c == '@' || c == ':' || c == '.' || c == '-' || c == '_';
}

// Read a tag name; returns its length (0: no name). Longer names are kept
// truncated to MAX_NAME bytes for comparison.
static unsigned read_tag_name(TSLexer *lexer, Entry *e) {
    unsigned n = 0;
    e->len = 0;
    while (is_tag_name_char(lexer->lookahead)) {
        if (e->len < MAX_NAME) e->name[e->len++] = (char)lexer->lookahead;
        n++;
        advance(lexer);
    }
    return n;
}

static int lower(int c) { return (c >= 'A' && c <= 'Z') ? c + 32 : c; }

static bool same_name(const Entry *a, const Entry *b) {
    if (a->len != b->len || a->len == BLOCK_MARKER) return false;
    for (unsigned i = 0; i < a->len; i++) {
        if (lower(a->name[i]) != lower(b->name[i])) return false;
    }
    return true;
}

static bool name_is(const Entry *e, const char *name) {
    size_t n = strlen(name);
    return e->len == n && memcmp(e->name, name, n) == 0;
}

static bool is_void_element(const Entry *e) {
    static const char *const VOID[] = {
        "area", "base", "br", "col", "embed", "hr", "img", "input",
        "link", "meta", "param", "source", "track", "wbr",
    };
    for (unsigned i = 0; i < sizeof(VOID) / sizeof(VOID[0]); i++) {
        if (name_is(e, VOID[i])) return true;
    }
    return false;
}

// Index of the innermost open element named `e` in the current block (above
// the innermost block marker), or -1.
static int64_t find_open_tag(const Scanner *s, const Entry *e) {
    for (int64_t i = (int64_t)s->len - 1; i >= 0; i--) {
        if (s->data[i].len == BLOCK_MARKER) return -1;
        if (same_name(&s->data[i], e)) return i;
    }
    return -1;
}

static bool scan_start_tag_name(Scanner *s, TSLexer *lexer, const bool *valid_symbols) {
    Entry e;
    if (read_tag_name(lexer, &e) == 0) return false;
    // `<style>` and `<script>` are raw-text elements, lexed by the grammar.
    if (name_is(&e, "style") || name_is(&e, "script")) return false;
    if (is_void_element(&e)) {
        if (!valid_symbols[VOID_START_TAG_NAME]) return false;
        lexer->result_symbol = VOID_START_TAG_NAME;
        return true;
    }
    if (!valid_symbols[START_TAG_NAME]) return false;
    push(s, e);
    lexer->result_symbol = START_TAG_NAME;
    return true;
}

static bool scan_end_tag_name(Scanner *s, TSLexer *lexer, const bool *valid_symbols) {
    Entry e;
    if (read_tag_name(lexer, &e) == 0) return false;
    bool matches = s->len > 0 ? same_name(&s->data[s->len - 1], &e) : s->hidden > 0;
    if (matches && valid_symbols[END_TAG_NAME]) {
        pop(s);
        lexer->result_symbol = END_TAG_NAME;
        return true;
    }
    if (valid_symbols[ERRONEOUS_END_TAG_NAME]) {
        lexer->result_symbol = ERRONEOUS_END_TAG_NAME;
        return true;
    }
    return false;
}

bool tree_sitter_glimmer_external_scanner_scan(void *payload, TSLexer *lexer,
                                               const bool *valid_symbols) {
    Scanner *s = (Scanner *)payload;

    // When parsing a <style> element's content, the grammar expects a single
    // RAW_TEXT token that includes whitespace. RAW_TEXT and COMMENT are never
    // both valid in a real parse state: both valid means error recovery, where
    // swallowing the rest of the file as raw text would hide every later node.
    bool error_recovery = valid_symbols[RAW_TEXT] && valid_symbols[COMMENT];
    if (valid_symbols[RAW_TEXT] && !error_recovery) {
        return scan_raw_text(lexer);
    }

    if (!error_recovery) {
        // Right after `<` / `</`: the tag name.
        if (valid_symbols[START_TAG_NAME] || valid_symbols[VOID_START_TAG_NAME]) {
            return scan_start_tag_name(s, lexer, valid_symbols);
        }
        if (valid_symbols[END_TAG_NAME] || valid_symbols[ERRONEOUS_END_TAG_NAME]) {
            return scan_end_tag_name(s, lexer, valid_symbols);
        }
    }

    if (!error_recovery && valid_symbols[OPEN_BLOCK]) {
        // Right after `{{#` / `{{^`: a block opens.
        push(s, (Entry){.len = BLOCK_MARKER});
        lexer->result_symbol = OPEN_BLOCK;
        return true;
    }
    if (!error_recovery && valid_symbols[CLOSE_BLOCK]) {
        // Right after `{{/`: the innermost block closes.
        while (!is_empty(s) && top_is_tag(s)) pop(s);
        pop(s);
        lexer->result_symbol = CLOSE_BLOCK;
        return true;
    }

    // An implicit end tag is only emitted where the lookahead is not
    // whitespace: in element content, whitespace is text.
    bool had_space = iswspace(lexer->lookahead);
    bool may_end = !error_recovery && valid_symbols[IMPLICIT_END_TAG] && !had_space;

    // Eat whitespace for the comment token. Note: raw text must *not* take
    // this path, because whitespace is significant inside <style>.
    while (iswspace(lexer->lookahead)) {
        lexer->advance(lexer, true);
    }
    // Every other token but a comment is zero-width, or starts here.
    lexer->mark_end(lexer);

    if (!error_recovery && valid_symbols[SELF_CLOSING_DELIMITER] && lexer->lookahead == '/') {
        advance(lexer);
        if (lexer->lookahead != '>') return false;
        advance(lexer);
        lexer->mark_end(lexer);
        pop(s);
        lexer->result_symbol = SELF_CLOSING_DELIMITER;
        return true;
    }

    if (lexer->eof(lexer)) {
        if (may_end) {
            pop(s);
            lexer->result_symbol = IMPLICIT_END_TAG;
            return true;
        }
        return false;
    }

    switch (lexer->lookahead) {
        case '<':
            advance(lexer);
            if (lexer->lookahead == '!') {
                return valid_symbols[COMMENT] && scan_html_comment(lexer);
            }
            if (lexer->lookahead == '/' && may_end) {
                // `</name>` closing an element further out ends this one.
                advance(lexer);
                Entry e;
                if (read_tag_name(lexer, &e) == 0) return false;
                int64_t i = find_open_tag(s, &e);
                if (i >= 0 && i < (int64_t)s->len - 1) {
                    pop(s);
                    lexer->result_symbol = IMPLICIT_END_TAG;
                    return true;
                }
            }
            return false;

        case '{':
            advance(lexer);
            if (lexer->lookahead != '{') return false;
            advance(lexer);
            if (lexer->lookahead == '!') {
                return valid_symbols[COMMENT] && scan_handlebars_comment(lexer);
            }
            if (lexer->lookahead == '~') advance(lexer);
            if (lexer->lookahead == '^') {
                // `{{^name}}` opens an inverse block; `{{^}}` is an `else`.
                advance(lexer);
                lexer->mark_end(lexer);
                if (error_recovery || had_space || !valid_symbols[INVERSE_BLOCK_START]) {
                    return false;
                }
                while (lexer->lookahead == ' ' || lexer->lookahead == '\t') advance(lexer);
                if (lexer->lookahead == '}' || lexer->lookahead == '~') return false;
                lexer->result_symbol = INVERSE_BLOCK_START;
                return true;
            }
            // An element still open when its block closes ends here.
            if (lexer->lookahead == '/' && may_end && top_is_tag(s)) {
                pop(s);
                lexer->result_symbol = IMPLICIT_END_TAG;
                return true;
            }
            return false;

        default:
            return false;
    }
}
