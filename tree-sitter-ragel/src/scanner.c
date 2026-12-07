// External scanner for Ragel: the host-language code around and inside the
// Ragel sections, which a context-free lexer cannot delimit.
//
// - host_code: code outside the sections, up to the next `%%`.
// - _block_code: code inside an action block `{ ... }`, up to the block's
//   closing brace; nested braces are counted (the state of this scanner).
// - _expression_code: code up to `;` (getkey, access, variable, fexec, fgoto *).
// - _line_end: the newline that ends a single-line `%%` section.
//
// Like ragel's own scanner (rlscan.rl), string and character literals and
// comments are skipped, so a `%%`, a brace or a `;` inside them is code. Ragel
// reads `/* */` and `//` comments in C-like hosts and `#` comments in Ruby; the
// host language is not known here, so all three are comments. Code stops before
// the action statements and values that Ragel interprets in host code (`fgoto`,
// `fcall`, `fpc`, ...), which the grammar parses.

#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

enum TokenType {
    HOST_CODE,
    BLOCK_CODE,
    EXPRESSION_CODE,
    LINE_END,
    ERROR_SENTINEL,
};

typedef enum { MODE_HOST, MODE_BLOCK, MODE_EXPRESSION } Mode;

typedef struct {
    // Brace depth inside the current action block: an action statement splits
    // the block's code, so the depth outlives one token.
    uint16_t depth;
} Scanner;

static const char *const KEYWORDS[] = {
    "fpc", "fc", "fcurs", "ftargs", "fentry", "fhold",
    "fexec", "fgoto", "fnext", "fcall", "fret", "fbreak",
};

#define MAX_KEYWORD_LENGTH 6

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static inline bool is_space(int32_t c) {
    return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v';
}

static inline bool is_word_start(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

static inline bool is_word_char(int32_t c) {
    return is_word_start(c) || (c >= '0' && c <= '9');
}

static bool is_keyword(const char *word, unsigned length) {
    for (unsigned i = 0; i < sizeof(KEYWORDS) / sizeof(KEYWORDS[0]); i++) {
        if (strlen(KEYWORDS[i]) == length && memcmp(KEYWORDS[i], word, length) == 0) {
            return true;
        }
    }
    return false;
}

// A string or character literal; the opening quote is the lookahead. As in
// ragel, a literal may span lines.
static void skip_literal(TSLexer *lexer) {
    int32_t quote = lexer->lookahead;
    advance(lexer);
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        advance(lexer);
        if (c == quote) {
            return;
        }
        if (c == '\\' && !lexer->eof(lexer)) {
            advance(lexer);
        }
    }
}

static void skip_line(TSLexer *lexer) {
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        advance(lexer);
    }
}

// After a `/`: a `/* */` or `//` comment, or nothing.
static void skip_comment(TSLexer *lexer) {
    if (lexer->lookahead == '/') {
        skip_line(lexer);
    } else if (lexer->lookahead == '*') {
        advance(lexer);
        while (!lexer->eof(lexer)) {
            int32_t c = lexer->lookahead;
            advance(lexer);
            if (c == '*' && lexer->lookahead == '/') {
                advance(lexer);
                return;
            }
        }
    }
}

// A Ruby regular expression literal, which ragel skips in Ruby host code (`/%%/` is not a
// section). The opening `/` is consumed; the literal ends at the next unescaped `/` on the
// same line.
static void skip_regex(TSLexer *lexer) {
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        int32_t c = lexer->lookahead;
        advance(lexer);
        if (c == '/') {
            return;
        }
        if (c == '\\' && !lexer->eof(lexer) && lexer->lookahead != '\n') {
            advance(lexer);
        }
    }
}

// A `/` starts a regular expression where an operand is expected: at the start, or after
// an operator or an opening bracket. A C-like host has no `/` there.
static inline bool regex_may_follow(int32_t previous) {
    switch (previous) {
        case 0:
        case '(':
        case ',':
        case '=':
        case ':':
        case '[':
        case '!':
        case '&':
        case '|':
        case '?':
        case '{':
        case ';':
        case '~':
            return true;
        default:
            return false;
    }
}

// A count in braces (`{2}`, `{1,}`, `{ ,3}`) is a repetition, not an action.
typedef struct {
    bool possible;
    bool comma;
} CountShape;

static void count_shape_add(CountShape *shape, int32_t c) {
    if (c == ',' && !shape->comma) {
        shape->comma = true;
    } else if (!(c >= '0' && c <= '9') && !is_space(c)) {
        shape->possible = false;
    }
}

static bool scan_code(Scanner *scanner, TSLexer *lexer, Mode mode, enum TokenType type) {
    while (is_space(lexer->lookahead)) {
        skip(lexer);
    }

    bool has_content = false;
    bool at_close = false;
    int32_t previous = 0;  // the last character of code, not counting spaces and comments
    CountShape shape = {.possible = mode == MODE_BLOCK, .comma = false};
    uint16_t depth = scanner->depth;

    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;

        if (is_space(c)) {
            advance(lexer);
            continue;
        }

        if (is_word_char(c)) {
            char word[MAX_KEYWORD_LENGTH];
            unsigned length = 0;
            bool keyword_shaped = is_word_start(c);
            while (is_word_char(lexer->lookahead)) {
                if (length < MAX_KEYWORD_LENGTH) {
                    word[length] = (char)lexer->lookahead;
                }
                length++;
                count_shape_add(&shape, lexer->lookahead);
                advance(lexer);
            }
            if (mode != MODE_HOST && keyword_shaped && length <= MAX_KEYWORD_LENGTH &&
                is_keyword(word, length)) {
                break;
            }
            lexer->mark_end(lexer);
            has_content = true;
            previous = 'a';
            continue;
        }

        switch (mode) {
            case MODE_HOST:
                if (c == '%') {
                    advance(lexer);
                    if (lexer->lookahead == '%') {
                        goto done;
                    }
                    lexer->mark_end(lexer);
                    has_content = true;
                    previous = '%';
                    continue;
                }
                break;
            case MODE_BLOCK:
                if (c == '}') {
                    if (depth == 0) {
                        at_close = true;
                        goto done;
                    }
                    depth--;
                } else if (c == '{') {
                    if (depth == UINT16_MAX) {
                        goto done;
                    }
                    depth++;
                }
                break;
            case MODE_EXPRESSION:
                if (c == ';') {
                    goto done;
                }
                break;
        }

        count_shape_add(&shape, c);
        if (c == '"' || c == '\'') {
            skip_literal(lexer);
            previous = 'a';
        } else if (c == '#') {
            skip_line(lexer);
        } else {
            advance(lexer);
            if (c == '/' && (lexer->lookahead == '/' || lexer->lookahead == '*')) {
                skip_comment(lexer);
            } else if (c == '/' && regex_may_follow(previous)) {
                skip_regex(lexer);
                previous = 'a';
            } else {
                previous = c;
            }
        }
        lexer->mark_end(lexer);
        has_content = true;
    }

done:
    if (!has_content || (shape.possible && at_close)) {
        return false;
    }
    scanner->depth = depth;
    lexer->result_symbol = type;
    return true;
}

static bool scan_line_end(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
        skip(lexer);
    }
    if (lexer->lookahead == '\n') {
        advance(lexer);
        lexer->mark_end(lexer);
        lexer->result_symbol = LINE_END;
        return true;
    }
    if (lexer->eof(lexer)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = LINE_END;
        return true;
    }
    return false;
}

void *tree_sitter_ragel_external_scanner_create(void) {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    return scanner;
}

void tree_sitter_ragel_external_scanner_destroy(void *payload) { ts_free(payload); }

unsigned tree_sitter_ragel_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    memcpy(buffer, &scanner->depth, sizeof(scanner->depth));
    return sizeof(scanner->depth);
}

void tree_sitter_ragel_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    scanner->depth = 0;
    if (length == sizeof(scanner->depth)) {
        memcpy(&scanner->depth, buffer, sizeof(scanner->depth));
    }
}

bool tree_sitter_ragel_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    if (valid_symbols[ERROR_SENTINEL]) {
        return false;
    }
    if (valid_symbols[LINE_END]) {
        return scan_line_end(lexer);
    }
    if (valid_symbols[BLOCK_CODE]) {
        return scan_code(scanner, lexer, MODE_BLOCK, BLOCK_CODE);
    }
    if (valid_symbols[EXPRESSION_CODE]) {
        return scan_code(scanner, lexer, MODE_EXPRESSION, EXPRESSION_CODE);
    }
    if (valid_symbols[HOST_CODE]) {
        scanner->depth = 0;
        return scan_code(scanner, lexer, MODE_HOST, HOST_CODE);
    }
    return false;
}
