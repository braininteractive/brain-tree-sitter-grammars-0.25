#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <wctype.h>

#include "tree_sitter/parser.h"

#define MAX_HEREDOCS 10
#define DEL_SPACE 512

typedef struct {
    bool in_heredoc;
    bool stripping_heredoc;
    // A comment line inside a continued instruction was just scanned: its
    // line break does not end the instruction.
    bool in_continued_comment;
    // The parser directives at the top of the file were read.
    bool started;
    // `# escape=`` `: line continuations use a backtick instead of `\\`.
    bool backtick_escape;
    unsigned heredoc_count;
    char *heredocs[MAX_HEREDOCS];
} scanner_state;

enum TokenType {
    HEREDOC_MARKER,
    HEREDOC_LINE,
    HEREDOC_END,
    HEREDOC_NL,
    ERROR_SENTINEL,
    END_OF_FILE,
    SHELL_BRACKET,
    COMMENT,
    CONTINUED_NEWLINE,
    PARSER_DIRECTIVES,
    LINE_CONTINUATION,
    REQUIRED_LINE_CONTINUATION,
    END_OF_OPTIONS,
    SINGLE_QUOTE_BACKSLASH,
};

void *tree_sitter_dockerfile_external_scanner_create() {
    scanner_state *state = malloc(sizeof(scanner_state));
    memset(state, 0, sizeof(scanner_state));
    return state;
}

void tree_sitter_dockerfile_external_scanner_destroy(void *payload) {
    if (!payload)
        return;

    scanner_state *state = payload;
    for (unsigned i = 0; i < MAX_HEREDOCS; i++) {
        if (state->heredocs[i]) {
            free(state->heredocs[i]);
        }
    }

    free(state);
}

unsigned tree_sitter_dockerfile_external_scanner_serialize(void *payload,
                                                           char *buffer) {
    scanner_state *state = payload;

    unsigned pos = 0;
    buffer[pos++] = (char)(state->in_heredoc | (state->in_continued_comment << 1) | (state->started << 2) |
                           (state->backtick_escape << 3));
    buffer[pos++] = state->stripping_heredoc;

    for (unsigned i = 0; i < state->heredoc_count; i++) {
        // Add the ending null byte to the length since we'll have to copy it as
        // well.
        unsigned len = strlen(state->heredocs[i]) + 1;

        // If we run out of space, just drop the heredocs that don't fit.
        // We need at least len + 1 bytes space since we'll copy len bytes below
        // and later add a null byte at the end.
        if (pos + len + 1 > TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
            break;
        }

        memcpy(&buffer[pos], state->heredocs[i], len);
        pos += len;
    }

    // Add a null byte at the end to make it easy to detect.
    buffer[pos++] = 0;
    return pos;
}

void tree_sitter_dockerfile_external_scanner_deserialize(void *payload,
                                                         const char *buffer,
                                                         unsigned length) {
    scanner_state *state = payload;
    // Free all current heredocs to avoid leaking memory when we overwrite the
    // array later.
    for (unsigned i = 0; i < state->heredoc_count; i++) {
        free(state->heredocs[i]);
        state->heredocs[i] = NULL;
    }

    if (length == 0) {
        state->in_heredoc = false;
        state->stripping_heredoc = false;
        state->in_continued_comment = false;
        state->started = false;
        state->backtick_escape = false;
        state->heredoc_count = 0;
    } else {
        unsigned pos = 0;
        state->in_heredoc = buffer[pos] & 1;
        state->in_continued_comment = (buffer[pos] >> 1) & 1;
        state->started = (buffer[pos] >> 2) & 1;
        state->backtick_escape = (buffer[pos++] >> 3) & 1;
        state->stripping_heredoc = buffer[pos++];

        unsigned heredoc_count = 0;
        for (unsigned i = 0; i < MAX_HEREDOCS; i++) {
            unsigned len = strlen(&buffer[pos]);

            // We found the ending null byte which means that we're done.
            if (len == 0)
                break;

            // Account for the ending null byte in strings (again).
            len++;
            char *heredoc = malloc(len);
            memcpy(heredoc, &buffer[pos], len);
            state->heredocs[i] = heredoc;
            heredoc_count++;

            pos += len;
        }

        state->heredoc_count = heredoc_count;
    }
}

static void skip_whitespace(TSLexer *lexer) {
    while (lexer->lookahead != '\0' && lexer->lookahead != '\n' &&
           iswspace(lexer->lookahead))
        lexer->advance(lexer, true);
}

// Skips blanks, line continuations and comment lines inside a JSON array.
static void skip_json_space(TSLexer *lexer) {
    for (;;) {
        if (lexer->eof(lexer)) {
            return;
        }
        if (iswspace(lexer->lookahead)) {
            lexer->advance(lexer, false);
        } else if (lexer->lookahead == '\\') {
            lexer->advance(lexer, false);
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
                   lexer->lookahead == '\r') {
                lexer->advance(lexer, false);
            }
            if (lexer->lookahead != '\n') {
                return;
            }
            lexer->advance(lexer, false);
        } else if (lexer->lookahead == '#') {
            while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                lexer->advance(lexer, false);
            }
        } else {
            return;
        }
    }
}

// Called just after a `[`: does the rest of the instruction read as a JSON
// array of strings (`["a", "b"]`, possibly followed by a comment)? Only
// looks ahead; the token has already been marked.
static bool is_json_string_array(TSLexer *lexer) {
    skip_json_space(lexer);
    if (lexer->lookahead != ']') {
        for (;;) {
            if (lexer->lookahead != '"') {
                return false;
            }
            lexer->advance(lexer, false);
            while (lexer->lookahead != '"') {
                if (lexer->eof(lexer)) {
                    return false;
                }
                if (lexer->lookahead == '\\') {
                    lexer->advance(lexer, false);
                    if (lexer->eof(lexer)) {
                        return false;
                    }
                }
                lexer->advance(lexer, false);
            }
            lexer->advance(lexer, false);
            skip_json_space(lexer);
            if (lexer->lookahead == ']') {
                break;
            }
            if (lexer->lookahead != ',') {
                return false;
            }
            lexer->advance(lexer, false);
            skip_json_space(lexer);
        }
    }
    lexer->advance(lexer, false);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
           lexer->lookahead == '\r') {
        lexer->advance(lexer, false);
    }
    return lexer->eof(lexer) || lexer->lookahead == '\n' ||
           lexer->lookahead == '#';
}

static inline void skip_blanks(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, false);
    }
}

// Called inside single quotes, after a `\` followed by `'`: if `\'` is read
// as an escaped quote, is the rest of the line left with an open quote?
// Docker takes characters inside single quotes as they are, so `'a\'b''` is
// `'a\'` `b` `''`; the grammar reads `\'` as an escape when that still closes
// every quote (`'it\'s'`).
static bool escape_leaves_open_quote(TSLexer *lexer) {
    lexer->advance(lexer, false);
    for (;;) {
        if (lexer->eof(lexer) || lexer->lookahead == '\n') {
            return true;
        }
        if (lexer->lookahead == '\\') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '\'' || lexer->lookahead == '\\') {
                lexer->advance(lexer, false);
            }
            continue;
        }
        if (lexer->lookahead == '\'') {
            lexer->advance(lexer, false);
            break;
        }
        lexer->advance(lexer, false);
    }
    unsigned quotes = 0;
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        if (lexer->lookahead == '\'') {
            quotes++;
        }
        lexer->advance(lexer, false);
    }
    return quotes % 2 == 1;
}

// Reads the parser directives at the top of the file (`# syntax=...`,
// `# escape=``), without consuming them: returns whether the escape character
// is a backtick. Directives end at the first line that is not one.
static bool read_escape_directive(TSLexer *lexer) {
    bool backtick = false;
    if (lexer->lookahead == 0xFEFF) {
        lexer->advance(lexer, false);
    }
    for (unsigned lines = 0; lines < 64; lines++) {
        skip_blanks(lexer);
        if (lexer->lookahead != '#') {
            break;
        }
        lexer->advance(lexer, false);
        skip_blanks(lexer);
        char name[8] = {0};
        unsigned len = 0;
        while (iswalnum(lexer->lookahead)) {
            if (len < sizeof name - 1) {
                name[len] = (char)towlower(lexer->lookahead);
            }
            len++;
            lexer->advance(lexer, false);
        }
        skip_blanks(lexer);
        if (len == 0 || lexer->lookahead != '=') {
            break;
        }
        lexer->advance(lexer, false);
        skip_blanks(lexer);
        int32_t value = lexer->lookahead;
        bool single = false;
        if (value != '\n' && value != '\r' && !lexer->eof(lexer)) {
            lexer->advance(lexer, false);
            skip_blanks(lexer);
            single = lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->eof(lexer);
        }
        if (len == 6 && strcmp(name, "escape") == 0 && single) {
            if (value == '`') {
                backtick = true;
            } else if (value == '\\') {
                backtick = false;
            }
        }
        while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
            lexer->advance(lexer, false);
        }
        if (lexer->eof(lexer)) {
            break;
        }
        lexer->advance(lexer, false);
    }
    return backtick;
}

static bool scan_marker(scanner_state *state, TSLexer *lexer) {
    skip_whitespace(lexer);

    if (lexer->lookahead != '<')
        return false;
    lexer->advance(lexer, false);

    if (lexer->lookahead != '<')
        return false;
    lexer->advance(lexer, false);

    bool stripping = false;
    if (lexer->lookahead == '-') {
        stripping = true;
        lexer->advance(lexer, false);
    }

    int32_t quote = 0;
    if (lexer->lookahead == '"' || lexer->lookahead == '\'') {
        quote = lexer->lookahead;
        lexer->advance(lexer, false);
    }

    // Reserve a reasonable amount of space for the heredoc delimiter string.
    // Most heredocs (like EOF, EOT, EOS, FILE, etc.) are pretty short so we'll
    // usually only need a few bytes. We're also limited to less than 1024 bytes
    // by tree-sitter since our state has to fit in
    // TREE_SITTER_SERIALIZATION_BUFFER_SIZE.
    char delimiter[DEL_SPACE];

    // We start recording the actual string at position 1 since we store whether
    // it's a stripping heredoc in the first position (with either a dash or a
    // space).
    unsigned del_idx = 1;

    while (lexer->lookahead != '\0' &&
           (quote ? lexer->lookahead != quote : !iswspace(lexer->lookahead))) {
        if (lexer->lookahead == '\\') {
            lexer->advance(lexer, false);

            if (lexer->lookahead == '\0') {
                return false;
            }
        }

        if (del_idx > 0) {
            delimiter[del_idx++] = lexer->lookahead;
        }
        lexer->advance(lexer, false);

        // If we run out of space, stop recording the delimiter but keep
        // advancing the lexer to ensure that we at least parse the marker
        // correctly. Reserve two bytes: one for the strip indicator and
        // one for the terminating null byte.
        if (del_idx >= DEL_SPACE - 2) {
            del_idx = 0;
        }
    }

    if (quote) {
        if (lexer->lookahead != quote) {
            return false;
        }
        lexer->advance(lexer, false);
    }

    if (del_idx == 0) {
        lexer->result_symbol = HEREDOC_MARKER;
        return true;
    }

    delimiter[0] = stripping ? '-' : ' ';
    delimiter[del_idx] = '\0';

    // We copy the delimiter string to the heap here since we can't store our
    // stack-allocated string in our state (which is stored on the heap).
    char *del_copy = malloc(del_idx + 1);
    memcpy(del_copy, delimiter, del_idx + 1);

    if (state->heredoc_count == 0) {
        state->heredoc_count = 1;
        state->heredocs[0] = del_copy;
        state->stripping_heredoc = stripping;
    } else if (state->heredoc_count >= MAX_HEREDOCS) {
        free(del_copy);
    } else {
        state->heredocs[state->heredoc_count++] = del_copy;
    }

    lexer->result_symbol = HEREDOC_MARKER;
    return true;
}

static bool scan_content(scanner_state *state, TSLexer *lexer,
                         const bool *valid_symbols) {
    if (state->heredoc_count == 0) {
        state->in_heredoc = false;
        return false;
    }

    state->in_heredoc = true;

    if (state->stripping_heredoc) {
        skip_whitespace(lexer);
    }

    if (valid_symbols[HEREDOC_END]) {
        unsigned delim_idx = 1;
        // Look for the current heredoc delimiter.
        while (state->heredocs[0][delim_idx] != '\0' &&
               lexer->lookahead != '\0' &&
               lexer->lookahead == state->heredocs[0][delim_idx]) {
            lexer->advance(lexer, false);
            delim_idx++;
        }

        // Check if the entire string matched.
        if (state->heredocs[0][delim_idx] == '\0') {
            lexer->result_symbol = HEREDOC_END;

            // Shift the first heredoc off the list.
            free(state->heredocs[0]);

            for (unsigned i = 1; i < state->heredoc_count; i++) {
                state->heredocs[i - 1] = state->heredocs[i];
            }
            state->heredocs[state->heredoc_count - 1] = NULL;
            state->heredoc_count--;

            if (state->heredoc_count > 0) {
                state->stripping_heredoc = state->heredocs[0][0] == '-';
            } else {
                state->in_heredoc = false;
            }

            return true;
        }
    }

    if (!valid_symbols[HEREDOC_LINE])
        return false;

    lexer->result_symbol = HEREDOC_LINE;

    for (;;) {
        switch (lexer->lookahead) {
        case '\0':
            if (lexer->eof(lexer)) {
                state->in_heredoc = false;
                return true;
            }
            lexer->advance(lexer, false);
            break;

        case '\n':
            return true;

        default:
            lexer->advance(lexer, false);
        }
    }
}

bool tree_sitter_dockerfile_external_scanner_scan(void *payload, TSLexer *lexer,
                                                  const bool *valid_symbols) {
    scanner_state *state = payload;

    // First call, at the start of the file: read the parser directives and
    // emit an empty token, so that the escape character is kept in the state.
    if (!state->started && valid_symbols[PARSER_DIRECTIVES] && !valid_symbols[ERROR_SENTINEL]) {
        lexer->mark_end(lexer);
        state->started = true;
        state->backtick_escape = read_escape_directive(lexer);
        lexer->result_symbol = PARSER_DIRECTIVES;
        return true;
    }

    if (valid_symbols[SINGLE_QUOTE_BACKSLASH] && !valid_symbols[ERROR_SENTINEL] && lexer->lookahead == '\\') {
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        if (lexer->lookahead != '\'' || !escape_leaves_open_quote(lexer)) {
            return false;
        }
        lexer->result_symbol = SINGLE_QUOTE_BACKSLASH;
        return true;
    }

    if (valid_symbols[ERROR_SENTINEL]) {
        if (state->in_heredoc) {
            return scan_content(state, lexer, valid_symbols);
        } else {
            return scan_marker(state, lexer);
        }
    }

    // Docker drops comment lines and empty lines inside a continued
    // instruction. They can only be met at the start of a line while the
    // instruction could still end (END_OF_FILE valid) after a continuation;
    // their line break must not end the instruction. The one other way to be
    // at the start of a line there is an empty heredoc_end (empty delimiter):
    // then a heredoc may follow (HEREDOC_NL) but no heredoc marker can.
    if (state->in_continued_comment) {
        state->in_continued_comment = false;
        if (valid_symbols[CONTINUED_NEWLINE] && lexer->lookahead == '\n') {
            lexer->advance(lexer, false);
            lexer->result_symbol = CONTINUED_NEWLINE;
            return true;
        }
    }
    if (valid_symbols[END_OF_FILE] && valid_symbols[COMMENT] &&
        valid_symbols[CONTINUED_NEWLINE] && !valid_symbols[HEREDOC_LINE] &&
        !valid_symbols[HEREDOC_END] &&
        !(valid_symbols[HEREDOC_NL] && !valid_symbols[HEREDOC_MARKER]) &&
        lexer->get_column(lexer) == 0) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            lexer->advance(lexer, true);
        }
        if (lexer->lookahead == '#') {
            // same extent as the `comment` rule: up to the line break
            while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                lexer->advance(lexer, false);
            }
            state->in_continued_comment = true;
            lexer->result_symbol = COMMENT;
            return true;
        }
        if (lexer->lookahead == '\r' || lexer->lookahead == '\n') {
            if (lexer->lookahead == '\r') {
                lexer->advance(lexer, false);
            }
            if (lexer->lookahead != '\n') {
                return false;
            }
            lexer->advance(lexer, false);
            lexer->result_symbol = CONTINUED_NEWLINE;
            return true;
        }
    }

    // HEREDOC_NL only matches a linebreak if there are open heredocs. This is
    // necessary to avoid a conflict in the grammar since a normal line break
    // could either be the start of a heredoc or the end of an instruction.
    if (valid_symbols[HEREDOC_NL]) {
        if (state->heredoc_count > 0 && lexer->lookahead == '\n') {
            lexer->result_symbol = HEREDOC_NL;
            lexer->advance(lexer, false);
            return true;
        }
    }

    // The checks below skip leading blanks (not newlines), as scan_marker
    // does anyway, so they leave its result unchanged.
    if (!valid_symbols[HEREDOC_LINE] && !valid_symbols[HEREDOC_END]) {
        if (valid_symbols[END_OF_FILE] || valid_symbols[SHELL_BRACKET] || valid_symbols[END_OF_OPTIONS] ||
            valid_symbols[LINE_CONTINUATION] || valid_symbols[REQUIRED_LINE_CONTINUATION]) {
            skip_whitespace(lexer);
        }

        // A line continuation with a backtick (`# escape=``), or one at the
        // very end of the file; the grammar lexes the usual `\\` + newline.
        int32_t escape = state->backtick_escape ? '`' : '\\';
        if ((valid_symbols[LINE_CONTINUATION] || valid_symbols[REQUIRED_LINE_CONTINUATION]) &&
            lexer->lookahead == escape) {
            lexer->advance(lexer, false);
            bool blanks = false;
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                blanks = true;
                lexer->advance(lexer, false);
            }
            if (lexer->lookahead == '\r') {
                lexer->advance(lexer, false);
            }
            if (lexer->lookahead == '\n' && state->backtick_escape) {
                lexer->advance(lexer, false);
            } else if (!lexer->eof(lexer)) {
                return false;
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = !blanks && valid_symbols[REQUIRED_LINE_CONTINUATION] ? REQUIRED_LINE_CONTINUATION
                                                                                        : LINE_CONTINUATION;
            return true;
        }

        // A bare `--` ending the options: `COPY -- src dst`
        if (valid_symbols[END_OF_OPTIONS] && lexer->lookahead == '-') {
            lexer->advance(lexer, false);
            if (lexer->lookahead != '-') {
                return false;
            }
            lexer->advance(lexer, false);
            if (lexer->lookahead != ' ' && lexer->lookahead != '\t') {
                return false;
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = END_OF_OPTIONS;
            return true;
        }

        // An instruction may end at the end of the file (no final newline).
        if (valid_symbols[END_OF_FILE] && lexer->eof(lexer)) {
            lexer->result_symbol = END_OF_FILE;
            return true;
        }

        // A shell-form command that starts with `[` (`RUN [ -f x ] && ...`):
        // Docker uses the JSON (exec) form only when the arguments are a
        // valid JSON array of strings, and the shell form otherwise.
        if (valid_symbols[SHELL_BRACKET] && lexer->lookahead == '[') {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            if (is_json_string_array(lexer)) {
                return false;
            }
            lexer->result_symbol = SHELL_BRACKET;
            return true;
        }
    }

    if (valid_symbols[HEREDOC_MARKER]) {
        return scan_marker(state, lexer);
    }

    if (valid_symbols[HEREDOC_LINE] || valid_symbols[HEREDOC_END]) {
        return scan_content(state, lexer, valid_symbols);
    }

    return false;
}
