// Hand-written external scanner for tree-sitter-groovy.
//
// Handles §6.2 slashy-string-start and §6.6 line/block/groovydoc
// comments. Both start with `/`; combining the dispatch keeps the
// in-grammar lexer from partially consuming the leading `/`.
//
// Stateless — `create` returns NULL and the runtime calls
// `destroy` / `serialize` / `deserialize` as no-ops. When a future
// branch needs persistent state, introduce a struct then.

#include "tree_sitter/parser.h"

#include <string.h>

enum TokenType {
    SLASHY_STRING_START,
    LINE_COMMENT,
    BLOCK_COMMENT,
    GROOVYDOC_COMMENT,
    SAMELINE_IDENT,
    SAMELINE_BRACKET,
    ERROR_SENTINEL,
    DIVISION,
    STRING_SENTINEL,
    SAMELINE_ANY,
    TYPE_ARGUMENTS_OPEN,
};

static inline void advance(TSLexer *lexer) {
    lexer->advance(lexer, false);
}

static inline bool is_whitespace(int32_t c) {
    return c == ' ' || c == '\t' || c == '\n' || c == '\r';
}

static inline bool is_ident_start(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_'
        || c == '$' || c > 0x7f;
}

static inline bool is_ident_char(int32_t c) {
    return is_ident_start(c) || (c >= '0' && c <= '9');
}

// Line / block / groovydoc comment, called with the opening `/`
// consumed and the cursor on the second character (`/` or `*`). The
// token end is marked explicitly: a caller may have marked an earlier
// end (a zero-width marker it then decided against).
static bool scan_comment(TSLexer *lexer, const bool *valid_symbols) {
    int32_t next = lexer->lookahead;
    if (next == '/') {
        if (!valid_symbols[LINE_COMMENT]) {
            return false;
        }
        advance(lexer);
        // EOF-bounded loop: lexer->eof() guarantees termination on
        // unterminated input. Do not tighten without preserving the
        // EOF guard.
        while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
            advance(lexer);
        }
        lexer->result_symbol = LINE_COMMENT;
        lexer->mark_end(lexer);
        return true;
    }
    if (next == '*') {
        if (!(valid_symbols[BLOCK_COMMENT] || valid_symbols[GROOVYDOC_COMMENT])) {
            return false;
        }
        advance(lexer);
        bool is_groovydoc = false;
        if (lexer->lookahead == '*') {
            advance(lexer);
            is_groovydoc = true;
            if (lexer->lookahead == '/') {
                advance(lexer);
                if (!valid_symbols[GROOVYDOC_COMMENT]) {
                    return false;
                }
                lexer->result_symbol = GROOVYDOC_COMMENT;
                lexer->mark_end(lexer);
                return true;
            }
        }
        // EOF-bounded loop: a `/* …` without a closer terminates
        // here via lexer->eof(), not by going past end-of-input.
        while (!lexer->eof(lexer)) {
            if (lexer->lookahead == '*') {
                advance(lexer);
                if (lexer->lookahead == '/') {
                    advance(lexer);
                    if (is_groovydoc) {
                        if (!valid_symbols[GROOVYDOC_COMMENT]) {
                            return false;
                        }
                        lexer->result_symbol = GROOVYDOC_COMMENT;
                    } else {
                        if (!valid_symbols[BLOCK_COMMENT]) {
                            return false;
                        }
                        lexer->result_symbol = BLOCK_COMMENT;
                    }
                    lexer->mark_end(lexer);
                    return true;
                }
            } else {
                advance(lexer);
            }
        }
        return false;
    }
    return false;
}

// Called just after a `<` that directly follows a name. Looks ahead for
// a balanced, type-shaped argument list: names, dots, `?`, `,`, `[]`,
// `&` and nested `<…>` up to the matching `>`. Anything else (`(`, `&&`,
// `:`, operators, literals) means the `<` is a comparison. The caller
// has already marked the token end, so this look-ahead is not consumed.
static bool looks_like_type_arguments(TSLexer *lexer) {
    unsigned depth = 1;
    bool saw_name = false;
    bool prev_amp = false;
    unsigned budget = 4096;
    while (!lexer->eof(lexer) && budget-- > 0) {
        int32_t c = lexer->lookahead;
        if (is_ident_start(c)) {
            saw_name = true;
            while (is_ident_char(lexer->lookahead)) {
                lexer->advance(lexer, false);
            }
            prev_amp = false;
            continue;
        }
        if (c >= '0' && c <= '9') {
            return false;
        }
        switch (c) {
            case '<':
                depth++;
                break;
            case '>':
                depth--;
                if (depth == 0) {
                    return saw_name;
                }
                break;
            case '&':
                if (prev_amp) {
                    return false;
                }
                lexer->advance(lexer, false);
                prev_amp = true;
                continue;
            case '?':
                saw_name = true;
                break;
            case '.': case ',': case '[': case ']':
            case ' ': case '\t': case '\n': case '\r':
                break;
            default:
                return false;
        }
        prev_amp = false;
        lexer->advance(lexer, false);
    }
    return false;
}

// Zero-width "the next token is on the same line" markers. Groovy ends
// a statement at a newline, but this grammar treats newlines as plain
// whitespace; the markers restore the newline rule exactly where a
// juxtaposed next statement would otherwise be misread:
//   SAMELINE_IDENT    before the declarator name of `def Type name`,
//                     `final Type name`, ... (so `def x` NEWLINE `x = 1`
//                     stays two statements), a `break` / `continue`
//                     label, an `instanceof` binding, and the argument
//                     of a one-argument command used as a value;
//   SAMELINE_BRACKET  before the `[` of a subscript (so `f()` NEWLINE
//                     `[1, 2].each {}` is a call followed by a list);
//   SAMELINE_ANY      before the value of `return`.
// The token is emitted only when no newline precedes the next character
// and that character can start what the marker introduces; the cursor
// never moves past the skipped spaces, so the token has zero width.
static bool scan_sameline(TSLexer *lexer, const bool *valid_symbols) {
    bool newline = false;
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t'
           || lexer->lookahead == '\n' || lexer->lookahead == '\r'
           || lexer->lookahead == '\f') {
        if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
            newline = true;
        }
        lexer->advance(lexer, true);
    }
    if (newline || lexer->eof(lexer)) {
        return false;
    }
    if (valid_symbols[SAMELINE_BRACKET] && lexer->lookahead == '[') {
        lexer->mark_end(lexer);
        lexer->result_symbol = SAMELINE_BRACKET;
        return true;
    }
    if (valid_symbols[SAMELINE_IDENT] && is_ident_start(lexer->lookahead)) {
        lexer->mark_end(lexer);
        // A binary-operator keyword (`x in xs`, `x as T`,
        // `x instanceof T`) continues the expression; it is not a name.
        char word[12];
        unsigned len = 0;
        while (is_ident_char(lexer->lookahead)) {
            if (len < sizeof(word) - 1) {
                word[len] = (char)lexer->lookahead;
            }
            len++;
            lexer->advance(lexer, false);
        }
        if (len < sizeof(word)) {
            word[len] = 0;
            if (strcmp(word, "in") == 0 || strcmp(word, "as") == 0
                || strcmp(word, "instanceof") == 0) {
                return false;
            }
        }
        lexer->result_symbol = SAMELINE_IDENT;
        return true;
    }
    if (valid_symbols[SAMELINE_ANY]) {
        int32_t c = lexer->lookahead;
        if (c == ';' || c == '}' || c == ')') {
            return false;
        }
        lexer->mark_end(lexer);
        if (c == '/') {
            // `return // note` is a comment, `return /re/` a value. The
            // peek cannot be undone, so a comment is scanned right here.
            lexer->advance(lexer, false);
            if (lexer->lookahead == '/' || lexer->lookahead == '*') {
                return scan_comment(lexer, valid_symbols);
            }
        }
        lexer->result_symbol = SAMELINE_ANY;
        return true;
    }
    return false;
}

void *tree_sitter_groovy_external_scanner_create(void) {
    return NULL;
}

void tree_sitter_groovy_external_scanner_destroy(void *payload) {
    (void)payload;
}

unsigned tree_sitter_groovy_external_scanner_serialize(
    void *payload,
    char *buffer
) {
    (void)payload;
    (void)buffer;
    return 0;
}

void tree_sitter_groovy_external_scanner_deserialize(
    void *payload,
    const char *buffer,
    unsigned length
) {
    (void)payload;
    (void)buffer;
    (void)length;
}

bool tree_sitter_groovy_external_scanner_scan(
    void *payload,
    TSLexer *lexer,
    const bool *valid_symbols
) {
    (void)payload;

    // Inside a GString / slashy body (STRING_SENTINEL is listed there
    // and nowhere else) `//` and `/*` are text, not comments: let the
    // in-grammar body tokens match.
    if (valid_symbols[STRING_SENTINEL] && !valid_symbols[ERROR_SENTINEL]) {
        return false;
    }

    if (valid_symbols[ERROR_SENTINEL]) {
        // Error recovery: every symbol is marked valid. Never invent
        // a zero-width marker there.
        if (valid_symbols[LINE_COMMENT] || valid_symbols[BLOCK_COMMENT]
            || valid_symbols[GROOVYDOC_COMMENT]) {
            goto comments;
        }
        return false;
    }
    if (valid_symbols[TYPE_ARGUMENTS_OPEN] && lexer->lookahead == '<') {
        // No whitespace skipped: the `<` touches the preceding name.
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        // `<<`, `<=`, `<=>` and the diamond `<>` are other tokens.
        if (lexer->lookahead != '<' && lexer->lookahead != '='
            && lexer->lookahead != '>'
            && looks_like_type_arguments(lexer)) {
            lexer->result_symbol = TYPE_ARGUMENTS_OPEN;
            return true;
        }
        return false;
    }

    if (valid_symbols[SAMELINE_IDENT] || valid_symbols[SAMELINE_BRACKET]
        || valid_symbols[SAMELINE_ANY]) {
        if (scan_sameline(lexer, valid_symbols)) {
            return true;
        }
        // Not a same-line marker: the cursor may have moved past a
        // word or a `/` (lookahead only), and tree-sitter rewinds it
        // when we return false. Only the comment / slashy / division
        // branches below can still match, and they need the cursor on
        // a `/`, which is the case only when nothing was consumed.
        if (lexer->lookahead != '/') {
            return false;
        }
    }

comments:;
    // SPECIFICATION.md §6.6 — line / block / groovydoc comments
    // and §6.2 slashy strings. Both start with `/`; combining their
    // dispatch keeps the in-grammar lexer from partially consuming
    // the leading `/`. Leading whitespace is skipped via
    // advance(true) so the scanner gets a chance to fire after the
    // in-grammar `\s` SKIP rule — without this, tree-sitter's lexer
    // eats `\n`, does NOT re-invoke the external scanner, then
    // fails on the following `/` and consumes it through error
    // recovery.
    bool wants_comment = valid_symbols[LINE_COMMENT]
        || valid_symbols[BLOCK_COMMENT]
        || valid_symbols[GROOVYDOC_COMMENT];
    bool wants_slashy = valid_symbols[SLASHY_STRING_START];
    bool wants_division = valid_symbols[DIVISION];
    if (!wants_comment && !wants_slashy && !wants_division) {
        return false;
    }

    while (is_whitespace(lexer->lookahead)) {
        lexer->advance(lexer, true);
    }
    if (lexer->lookahead != '/') {
        return false;
    }

    advance(lexer);
    // The division operator is this one `/` (when it is not a comment
    // opener). It is external so that the scanner knows whether an
    // operator can follow at all: where it cannot (after `(`, `,`, `=`,
    // `return`, …) a `/` can only open a slashy string.
    // Dispatch on the char after `/`:
    //   `/`  → line comment
    //   `*`  → block / groovydoc comment
    //   `=`  → augmented assign, in-grammar handles it
    //   else → slashy string (when valid_symbols allow)
    int32_t next = lexer->lookahead;
    if (next == '/' || next == '*') {
        return scan_comment(lexer, valid_symbols);
    }
    bool operand_only = wants_slashy && !wants_division
        && !valid_symbols[ERROR_SENTINEL];
    if (next == '=' && !operand_only) {
        // `/=` is the augmented-assign operator. The in-grammar
        // lexer owns it. Returning false here causes tree-sitter
        // to rewind the cursor to before the leading `/`, so the
        // in-grammar lexer can match `/=` cleanly. In operand
        // position (`replaceAll(/=/, '')`) it opens a slashy.
        return false;
    }
    if (!wants_slashy) {
        if (wants_division) {
            lexer->result_symbol = DIVISION;
            return true;
        }
        return false;
    }
    // Slashy string opening `/` — we've consumed it; the body and
    // closing `/` are matched by the grammar's `slashy_string` rule
    // via regex tokens, so `$identifier` and `${expr}` segments can
    // be exposed as structured children. SPECIFICATION.md §5.4 /
    // §6.2 require a context-sensitive emit. Three pragmatic guards
    // keep `a / b` and similar division contexts from being
    // mis-tokenised as the opening of a slashy:
    //
    //   (1) Reject an empty body (the next char after the opening
    //       `/` is a closing `/`) — `//` is already a line comment
    //       and `/=` is already trapped above, so an empty slashy
    //       is excluded.
    //   (2) Reject a body that starts with whitespace — `a / b`
    //       has a space immediately after the operator `/`, but
    //       every legal slashy regex starts with a non-whitespace
    //       char.
    //   (3) Look ahead through the body to confirm there is a
    //       closing `/` on the same line. Without this, `a / b\nc`
    //       at end of file would emit a slashy opener and leave
    //       the body unterminated.
    if (lexer->lookahead == '/') {
        return false;
    }
    if (is_whitespace(lexer->lookahead) && !operand_only) {
        if (wants_division) {
            lexer->result_symbol = DIVISION;
            return true;
        }
        return false;
    }
    // Look ahead (without consuming) to confirm a closing `/` exists
    // before a newline or EOF. `lexer->mark_end` records the position
    // where the slashy opener token ends; advancing past it during
    // look-ahead does not extend the token range as long as we do
    // not call `mark_end` again.
    lexer->mark_end(lexer);
    // A body that starts with a space (`(/ {a: 1}/)`) must close on the
    // same line even in operand position: `x / y` with the operand
    // misjudged (a GLR branch) must not swallow the following lines.
    bool multiline = operand_only && lexer->lookahead != ' '
        && lexer->lookahead != '\t';
    bool found_close = false;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '\\') {
            // Only `\/` is an escape in a slashy string.
            advance(lexer);
            if (lexer->lookahead == '/') {
                advance(lexer);
            }
            continue;
        }
        if (lexer->lookahead == '/') {
            found_close = true;
            break;
        }
        if ((lexer->lookahead == '\n' || lexer->lookahead == '\r')
            && !multiline) {
            // Where `/` could also be the division operator, only a
            // single-line slashy is recognised. In operand position a
            // slashy may span lines (Groovy allows it).
            break;
        }
        advance(lexer);
    }
    if (!found_close) {
        if (wants_division) {
            lexer->result_symbol = DIVISION;
            return true;
        }
        return false;
    }
    lexer->result_symbol = SLASHY_STRING_START;
    return true;
}
