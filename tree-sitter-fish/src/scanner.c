#include <tree_sitter/parser.h>
#include <stdlib.h>
#include <wctype.h>

enum TokenType {
    CONCAT,
    BRACKET_CONCAT,
    CONCAT_LIST,
    BEGIN_BRACE,
    VARIABLE_ASSIGNMENT_NAME,
    BLANK_LINE_CONTINUATION,
    INSIDE_QUOTES,  // never produced: tells that the scanner runs inside quotes
};

// The state: a BLANK_LINE_CONTINUATION (`cmd \<newline>`) was the last external
// token. The extras after a word leave the parser where a CONCAT may follow, so a
// word at the start of the next line would join the word before the blank; this
// flag stops that (see CONCAT below).
typedef struct {
    bool after_blank_continuation;
} Scanner;

void *tree_sitter_fish_external_scanner_create() { return calloc(1, sizeof(Scanner)); }
void tree_sitter_fish_external_scanner_destroy(void *p) { free(p); }
void tree_sitter_fish_external_scanner_reset(void *p) { ((Scanner *)p)->after_blank_continuation = false; }
unsigned tree_sitter_fish_external_scanner_serialize(void *p, char *buffer) {
    buffer[0] = (char)((Scanner *)p)->after_blank_continuation;
    return 1;
}
void tree_sitter_fish_external_scanner_deserialize(void *p, const char *b, unsigned n) {
    ((Scanner *)p)->after_blank_continuation = n > 0 && b[0];
}

// At the start of the line after a BLANK_LINE_CONTINUATION, no word continues.
// The column is asked for only then, and only where a CONCAT would follow (it
// may cost a pass over the line; the CONCAT ends the state).
static bool at_column_after_blank_continuation(Scanner *s, TSLexer *lexer, uint32_t column) {
    return s->after_blank_continuation && lexer->get_column(lexer) == column;
}

static bool scan(Scanner *s, TSLexer *lexer, const bool *valid_symbols);

bool tree_sitter_fish_external_scanner_scan(
    void *payload, TSLexer *lexer, const bool *valid_symbols
) {
    Scanner *s = payload;
    if (!scan(s, lexer, valid_symbols)) return false;
    s->after_blank_continuation = lexer->result_symbol == BLANK_LINE_CONTINUATION;
    return true;
}

static bool scan(Scanner *s, TSLexer *lexer, const bool *valid_symbols) {
    // The zero-width tokens first: they look at the character right here, before
    // BEGIN_BRACE and VARIABLE_ASSIGNMENT_NAME skip the blanks in front of them.
    if (valid_symbols[CONCAT_LIST]) {
        if (!(
            lexer->lookahead == 0 ||
            lexer->lookahead != '['
        )) {
            lexer->result_symbol = CONCAT_LIST;
            return true;
        }
    }

    // BLANK_LINE_CONTINUATION: blanks, `\` and a line break, then the comment
    // lines after it, as _line_continuation (an extra too). Outside quotes in
    // every parse state: an extra must lex the same in every state, since an
    // incremental parse may lex it after a reused node where a full parse lexes
    // it before that node is reduced. Not during error recovery (every symbol
    // valid, INSIDE_QUOTES included). Without the `\`, only the tokens that may
    // follow blanks remain.
    bool after_blanks = false;
    if (valid_symbols[BLANK_LINE_CONTINUATION] && !valid_symbols[INSIDE_QUOTES] &&
        (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, true);
        after_blanks = true;
    }
    if (after_blanks && lexer->lookahead == '\\') {
        lexer->advance(lexer, false);
        if (lexer->lookahead == '\r') lexer->advance(lexer, false);
        if (lexer->lookahead != '\n') return false;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        for (;;) {
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
            if (lexer->lookahead != '#') break;
            while (lexer->lookahead != '\n' && lexer->lookahead != '\r' && !lexer->eof(lexer)) {
                lexer->advance(lexer, false);
            }
            if (lexer->lookahead == '\r') lexer->advance(lexer, false);
            if (lexer->lookahead != '\n') break;
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
        }
        lexer->result_symbol = BLANK_LINE_CONTINUATION;
        return true;
    }

    if (valid_symbols[CONCAT] && !after_blanks) {
        // `\` and a line break continue the line: the word goes on only when
        // the next line does not start with a blank or an operator (`'a'\<newline>b`
        // is one word; `'a'\<newline>    | cmd` ends it before the pipe).
        // A `}` outside a brace expansion ends a word (fish 4.1): `{echo a}`.
        bool continued = false;
        lexer->mark_end(lexer);
        if (lexer->lookahead == '\\') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '\r') lexer->advance(lexer, false);
            if (lexer->lookahead != '\n') {
                lexer->result_symbol = CONCAT;
                return true;
            }
            lexer->advance(lexer, false);
            continued = true;
        }
        // `&` before a character of the word is part of the word (fish 3.5,
        // `ampersand-nobg-in-token`): `$a&b`, `"x"&"y"`. Before a blank, `;`,
        // `|`, `<`, `>`, another `&` or the end it ends the job (background).
        // Not during error recovery (BRACKET_CONCAT valid too).
        // A `&` that starts the line after a BLANK_LINE_CONTINUATION starts a
        // token: `cmd \<newline>&x`.
        if (!continued && lexer->lookahead == '&' && !valid_symbols[BRACKET_CONCAT]) {
            lexer->advance(lexer, false);
            switch (lexer->lookahead) {
                case 0: case ' ': case '\t': case '\r': case '\n':
                case '|': case ';': case '<': case '>': case '&':
                    return false;
                default:
                    if (lexer->eof(lexer) || at_column_after_blank_continuation(s, lexer, 1)) return false;
                    lexer->result_symbol = CONCAT;
                    return true;
            }
        }
        if (!(
            lexer->lookahead == 0 ||
            lexer->lookahead == '>' ||
            lexer->lookahead == '<' ||
            lexer->lookahead == ')' ||
            lexer->lookahead == '}' ||
            lexer->lookahead == ';' ||
            lexer->lookahead == '&' ||
            lexer->lookahead == '|' ||
            iswspace(lexer->lookahead) ||
            (continued && lexer->lookahead == '#')
        ) && (continued || !at_column_after_blank_continuation(s, lexer, 0))) {
            lexer->result_symbol = CONCAT;
            return true;
        }
        if (continued) return false;
    }

    // a command substitution glued to a brace item is part of it: `{a(echo ,)b}`
    if (valid_symbols[BRACKET_CONCAT] && !after_blanks) {
        if (!(
            lexer->lookahead == 0 ||
            lexer->lookahead == ')' ||
            lexer->lookahead == '}' ||
            lexer->lookahead == ',' ||
            iswspace(lexer->lookahead)
        )) {
            lexer->result_symbol = BRACKET_CONCAT;
            return true;
        }
    }

    // BEGIN_BRACE: a `{` where a command starts opens a block (fish 4.1), even
    // glued to the next word: `{echo a}`, `{echo,echo}` (no longer a brace
    // expansion). It takes priority over the internal '{' of brace_expansion.
    // During error recovery (every symbol valid, BRACKET_CONCAT included), only
    // a `{` before a blank or `;`.
    if (valid_symbols[BEGIN_BRACE]) {
        bool recovering = valid_symbols[BRACKET_CONCAT];
        // Skip leading whitespace (since whitespace is in extras)
        while (iswspace(lexer->lookahead)) {
            lexer->advance(lexer, true);  // skip=true for whitespace
        }

        if (lexer->lookahead == '{') {
            lexer->advance(lexer, false);  // consume '{'
            if (!recovering || lexer->lookahead == ';' || iswspace(lexer->lookahead)) {
                lexer->mark_end(lexer);
                lexer->result_symbol = BEGIN_BRACE;
                return true;
            }
            return false;
        }
        // Not matched - return false to let internal lexer try
        // (returning false resets lexer state)
    }

    // VARIABLE_ASSIGNMENT_NAME: the NAME of `NAME=value` at the start of a
    // statement (fish 3.1); the `=` follows the name directly. Not during error
    // recovery (every symbol valid, BRACKET_CONCAT included).
    if (valid_symbols[VARIABLE_ASSIGNMENT_NAME] && !valid_symbols[BRACKET_CONCAT]) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            lexer->advance(lexer, true);
        }
        bool name = false;
        while (iswalnum(lexer->lookahead) || lexer->lookahead == '_') {
            lexer->advance(lexer, false);
            name = true;
        }
        if (name && lexer->lookahead == '=') {
            lexer->mark_end(lexer);
            lexer->result_symbol = VARIABLE_ASSIGNMENT_NAME;
            return true;
        }
    }

    return false;
}
