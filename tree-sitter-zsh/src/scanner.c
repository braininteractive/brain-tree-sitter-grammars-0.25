#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <assert.h>
#include <ctype.h>
#include <string.h>
#include <wctype.h>

enum TokenType {
    HEREDOC_START,
    SIMPLE_HEREDOC_BODY,
    HEREDOC_BODY_BEGINNING,
    HEREDOC_CONTENT,
    HEREDOC_END,
    FILE_DESCRIPTOR,
    EMPTY_VALUE,
    CONCAT,
    VARIABLE_NAME,
    TEST_OPERATOR,
    REGEX,
    REGEX_NO_SLASH,
    REGEX_NO_SPACE,
    EXPANSION_WORD,
    EXTGLOB_PATTERN,
    BARE_DOLLAR,
    BRACE_START,
    IMMEDIATE_DOUBLE_HASH,
    EXTERNAL_EXPANSION_SYM_HASH,
    EXTERNAL_EXPANSION_SYM_BANG,
    EXTERNAL_EXPANSION_SYM_EQUAL,
    CLOSING_BRACE,
    CLOSING_BRACKET,
    HEREDOC_ARROW,
    HEREDOC_ARROW_DASH,
    NEWLINE,
    OPENING_PAREN,
    ESAC,
    ERROR_RECOVERY,
    LINE_CONTINUATION,
    DOLLAR_PAREN_SUBSHELL,
    PAREN_SUBSHELL,
    STRING_CONTENT,
    STRING_DOLLAR,
    HEREDOC_PIPE_EOL,
    HEREDOC_PIPE_STDERR_EOL,
    HEREDOC_OR_EOL,
    HEREDOC_AND_EOL,
    HEREDOC_SEMICOLON_EOL,
    HEREDOC_BACKGROUND_EOL,
    BACKTICK_OPEN,
    BACKTICK_CLOSE,
    DOLLAR_BACKTICK_OPEN,
    BACKTICK_QUOTE,
    COMMENT,
    WORD,
    EXPANSION_FLAGS,
    HEREDOC_BACKGROUND_END,
    TILDE_EXPANSION,
    ASSIGNMENT_WORD,
    SHORT_BODY_END,
    SUBSCRIPT_FLAGS,
    MODIFIER,
    SIMPLE_MODIFIER,
    SUBSCRIPT_OPEN,
    RANGE_COMMA,
    RANGE_START_NUMBER,
    RANGE_START_WORD,
    GLOB_QUALIFIERS,
    GLOB_FLAGS,
    GLOB_GROUP,
    PREFIXED_NAME,
    SUBSCRIPT_PATTERN,
    PREFIXED_SPECIAL_NAME,
    CASE_ITEM_PAREN,
};

typedef Array(char) String;

typedef struct {
    bool is_raw;
    bool started;
    bool allows_indent;
    // Fork addition: how many here-document bodies were in progress when this one
    // was opened (see `current_heredoc`).
    uint8_t depth;
    // Fork addition (fork.21): whether the line that opened this here-document
    // ended in `&` (see `HEREDOC_BACKGROUND_END`).
    bool background;
    String delimiter;
    String current_leading_word;
} Heredoc;

#define heredoc_new()                                                                                                  \
    {                                                                                                                  \
        .is_raw = false,                                                                                               \
        .started = false,                                                                                              \
        .allows_indent = false,                                                                                        \
        .depth = 0,                                                                                                    \
        .background = false,                                                                                           \
        .delimiter = array_new(),                                                                                      \
        .current_leading_word = array_new(),                                                                           \
    };

typedef struct {
    uint8_t last_glob_paren_depth;
    bool ext_was_in_double_quote;
    bool ext_saw_outside_quote;
    // Fork change: whether the last `<<` was `<<-`. The here-document itself is
    // pushed when its delimiter is scanned: `<<` is also the arithmetic shift
    // operator, and upstream pushed an empty here-document for every one of those.
    bool heredoc_arrow_dash;
    // Fork addition (fork.15): whether a backtick substitution is open (one
    // nested with `\`` is read as an escaped backtick, as upstream did), whether
    // it is in a double-quoted string (`\"` is then a quote), and whether a
    // comment starts right after its opening backtick.
    uint8_t backtick_depth;
    bool backtick_in_string;
    bool backtick_comment_next;
    // Fork addition (fork.21): a here-document whose line ended in `&` has just
    // ended, at this column; the statement it belongs to ends there.
    bool heredoc_background_pending;
    uint32_t heredoc_background_column;
    // zsh: a group glued to a word of a condition comes next (`[[ $a = $b(x|y) ]]`);
    // it is a pattern group there, never glob qualifiers. Set with the `_concat`
    // before the group, cleared by the next token.
    bool condition_group_next;
    Array(Heredoc) heredocs;
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

static inline bool in_error_recovery(const bool *valid_symbols) { return valid_symbols[ERROR_RECOVERY]; }

static inline void reset_string(String *string) {
    if (string->size > 0) {
        memset(string->contents, 0, string->size);
        array_clear(string);
    }
}

static inline void reset_heredoc(Heredoc *heredoc) {
    heredoc->is_raw = false;
    heredoc->started = false;
    heredoc->allows_indent = false;
    reset_string(&heredoc->delimiter);
}

static inline void reset(Scanner *scanner) {
    for (uint32_t i = 0; i < scanner->heredocs.size; i++) {
        reset_heredoc(array_get(&scanner->heredocs, i));
    }
}

// Fork change: here-documents were read last-opened-first, so with several
// opened on one line (`cat <<A <<B`, `cat <<A && cat <<B`, `cmd <<A; cmd <<B`) the
// first body was matched against the wrong delimiter. Bodies now follow in the
// order the here-documents were opened, except that one opened while a body is
// being read (inside `$(...)` in that body) is read first: the current
// here-document is the first one of the deepest group.
static uint32_t current_heredoc_index(Scanner *scanner) {
    uint8_t max_depth = 0;
    for (uint32_t i = 0; i < scanner->heredocs.size; i++) {
        if (array_get(&scanner->heredocs, i)->depth > max_depth) {
            max_depth = array_get(&scanner->heredocs, i)->depth;
        }
    }
    for (uint32_t i = 0; i < scanner->heredocs.size; i++) {
        if (array_get(&scanner->heredocs, i)->depth == max_depth) {
            return i;
        }
    }
    return 0;
}

static inline Heredoc *current_heredoc(Scanner *scanner) {
    return array_get(&scanner->heredocs, current_heredoc_index(scanner));
}

static inline void remove_current_heredoc(Scanner *scanner) {
    uint32_t index = current_heredoc_index(scanner);
    Heredoc *heredoc = array_get(&scanner->heredocs, index);
    scanner->heredoc_background_pending = false;
    array_delete(&heredoc->current_leading_word);
    array_delete(&heredoc->delimiter);
    array_erase(&scanner->heredocs, index);
}

// Fork addition (fork.21): end the current here-document, where its end token
// ends. If its line ended in `&`, the statement ends here too (see
// `HEREDOC_BACKGROUND_END`).
static inline void end_current_heredoc(Scanner *scanner, TSLexer *lexer) {
    bool background = current_heredoc(scanner)->background;
    remove_current_heredoc(scanner);
    if (background) {
        scanner->heredoc_background_pending = true;
        scanner->heredoc_background_column = lexer->get_column(lexer);
    }
}

static inline void push_heredoc(Scanner *scanner, bool allows_indent) {
    uint8_t depth = 0;
    for (uint32_t i = 0; i < scanner->heredocs.size; i++) {
        if (array_get(&scanner->heredocs, i)->started && depth < UINT8_MAX) {
            depth++;
        }
    }
    Heredoc heredoc = heredoc_new();
    heredoc.allows_indent = allows_indent;
    heredoc.depth = depth;
    array_push(&scanner->heredocs, heredoc);
}

static unsigned serialize(Scanner *scanner, char *buffer) {
    uint32_t size = 0;

    buffer[size++] = (char)scanner->last_glob_paren_depth;
    buffer[size++] = (char)scanner->ext_was_in_double_quote;
    buffer[size++] = (char)scanner->ext_saw_outside_quote;
    buffer[size++] = (char)scanner->heredoc_arrow_dash;
    buffer[size++] = (char)scanner->backtick_depth;
    buffer[size++] = (char)scanner->backtick_in_string;
    buffer[size++] = (char)scanner->backtick_comment_next;
    buffer[size++] = (char)scanner->heredoc_background_pending;
    memcpy(&buffer[size], &scanner->heredoc_background_column, sizeof(uint32_t));
    size += sizeof(uint32_t);
    buffer[size++] = (char)scanner->condition_group_next;
    buffer[size++] = (char)scanner->heredocs.size;

    for (uint32_t i = 0; i < scanner->heredocs.size; i++) {
        Heredoc *heredoc = array_get(&scanner->heredocs, i);
        if (size + 5 + sizeof(uint32_t) + heredoc->delimiter.size >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
            return 0;
        }

        buffer[size++] = (char)heredoc->is_raw;
        buffer[size++] = (char)heredoc->started;
        buffer[size++] = (char)heredoc->allows_indent;
        buffer[size++] = (char)heredoc->depth;
        buffer[size++] = (char)heredoc->background;

        memcpy(&buffer[size], &heredoc->delimiter.size, sizeof(uint32_t));
        size += sizeof(uint32_t);
        if (heredoc->delimiter.size > 0) {
            memcpy(&buffer[size], heredoc->delimiter.contents, heredoc->delimiter.size);
            size += heredoc->delimiter.size;
        }
    }
    return size;
}

static void deserialize(Scanner *scanner, const char *buffer, unsigned length) {
    if (length == 0) {
        reset(scanner);
        scanner->backtick_depth = 0;
        scanner->backtick_in_string = false;
        scanner->backtick_comment_next = false;
        scanner->heredoc_background_pending = false;
        scanner->heredoc_background_column = 0;
        scanner->condition_group_next = false;
        while (scanner->heredocs.size > 0) {
            Heredoc *heredoc = array_back(&scanner->heredocs);
            array_delete(&heredoc->current_leading_word);
            array_delete(&heredoc->delimiter);
            array_pop(&scanner->heredocs);
        }
    } else {
        uint32_t size = 0;
        scanner->last_glob_paren_depth = buffer[size++];
        scanner->ext_was_in_double_quote = buffer[size++];
        scanner->ext_saw_outside_quote = buffer[size++];
        scanner->heredoc_arrow_dash = buffer[size++];
        scanner->backtick_depth = buffer[size++];
        scanner->backtick_in_string = buffer[size++];
        scanner->backtick_comment_next = buffer[size++];
        scanner->heredoc_background_pending = buffer[size++];
        memcpy(&scanner->heredoc_background_column, &buffer[size], sizeof(uint32_t));
        size += sizeof(uint32_t);
        scanner->condition_group_next = buffer[size++];
        uint32_t heredoc_count = (unsigned char)buffer[size++];
        for (uint32_t i = 0; i < heredoc_count; i++) {
            Heredoc *heredoc = NULL;
            if (i < scanner->heredocs.size) {
                heredoc = array_get(&scanner->heredocs, i);
            } else {
                Heredoc new_heredoc = heredoc_new();
                array_push(&scanner->heredocs, new_heredoc);
                heredoc = array_back(&scanner->heredocs);
            }

            heredoc->is_raw = buffer[size++];
            heredoc->started = buffer[size++];
            heredoc->allows_indent = buffer[size++];
            heredoc->depth = (uint8_t)buffer[size++];
            heredoc->background = buffer[size++];

            memcpy(&heredoc->delimiter.size, &buffer[size], sizeof(uint32_t));
            size += sizeof(uint32_t);
            array_reserve(&heredoc->delimiter, heredoc->delimiter.size);

            if (heredoc->delimiter.size > 0) {
                memcpy(heredoc->delimiter.contents, &buffer[size], heredoc->delimiter.size);
                size += heredoc->delimiter.size;
            }
        }
        // Fork change: drop here-documents left over from a longer state (upstream
        // kept them, so the stack could disagree with the serialized state).
        while (scanner->heredocs.size > heredoc_count) {
            Heredoc *heredoc = array_back(&scanner->heredocs);
            array_delete(&heredoc->current_leading_word);
            array_delete(&heredoc->delimiter);
            array_pop(&scanner->heredocs);
        }
        assert(size == length);
    }
}

/**
 * Consume a "word" in POSIX parlance, and returns it unquoted.
 *
 * This is an approximate implementation that doesn't deal with any
 * POSIX-mandated substitution, and assumes the default value for
 * IFS.
 */
static bool advance_word(TSLexer *lexer, String *unquoted_word) {
    bool empty = true;

    int32_t quote = 0;
    if (lexer->lookahead == '\'' || lexer->lookahead == '"') {
        quote = lexer->lookahead;
        advance(lexer);
    }

    // Fork change: an unquoted word also ends at a shell metacharacter
    // (`cat <<EOF; cmd`, `cat <<EOF|grep x`); upstream only stopped at whitespace.
    while (lexer->lookahead &&
           !(quote ? lexer->lookahead == quote || lexer->lookahead == '\r' || lexer->lookahead == '\n'
                   : iswspace(lexer->lookahead) || lexer->lookahead == ';' || lexer->lookahead == '&' ||
                         lexer->lookahead == '|' || lexer->lookahead == '<' || lexer->lookahead == '>' ||
                         lexer->lookahead == '(' || lexer->lookahead == ')')) {
        if (lexer->lookahead == '\\') {
            advance(lexer);
            if (!lexer->lookahead) {
                return false;
            }
        }
        empty = false;
        array_push(unquoted_word, lexer->lookahead);
        advance(lexer);
    }
    array_push(unquoted_word, '\0');

    if (quote && lexer->lookahead == quote) {
        advance(lexer);
    }

    return !empty;
}

// Fork change: `consumed_dollar` tells the caller that a `$` was consumed but is
// not a bare dollar; the caller must then stop (upstream went on scanning after
// the `$`, so `x=$$` could become one bare-dollar token).
// Fork addition (fork.14): after `$((` or `((`, whether the text up to the
// parenthesis that closes the inner one is followed by a second `)` (an
// arithmetic expansion or command) or by anything else (a substitution or
// subshell whose first command is a subshell: `$((cmd) | x)`), as bash decides.
// Quoted parts and escapes are skipped; an unclosed group counts as arithmetic.
static bool double_paren_opens_subshell(TSLexer *lexer) {
    uint32_t depth = 0;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '\\') {
            advance(lexer);
            if (!lexer->eof(lexer)) {
                advance(lexer);
            }
            continue;
        }
        if (c == '\'' || c == '"') {
            advance(lexer);
            while (!lexer->eof(lexer) && lexer->lookahead != c) {
                if (c == '"' && lexer->lookahead == '\\') {
                    advance(lexer);
                    if (lexer->eof(lexer)) {
                        break;
                    }
                }
                advance(lexer);
            }
            if (!lexer->eof(lexer)) {
                advance(lexer);
            }
            continue;
        }
        if (c == '(') {
            depth++;
        } else if (c == ')') {
            if (depth == 0) {
                advance(lexer);
                return lexer->lookahead != ')';
            }
            depth--;
        }
        advance(lexer);
    }
    return false;
}

static inline bool scan_bare_dollar(TSLexer *lexer, const bool *valid_symbols, bool *consumed_dollar) {
    while (iswspace(lexer->lookahead) && lexer->lookahead != '\n' && !lexer->eof(lexer)) {
        skip(lexer);
    }

    if (lexer->lookahead == '$') {
        advance(lexer);
        lexer->result_symbol = BARE_DOLLAR;
        lexer->mark_end(lexer);
        // Fork change: a `$` is literal before anything that cannot start an
        // expansion (`IFS=$)`, `echo $;`, `sed -e /^$/d`); upstream only before
        // whitespace, the end of input and `"`.
        int32_t c = lexer->lookahead;
        // Fork change (fork.15): `$"..."` is a translated string wherever a word
        // may stand (`echo $"Usage: $0"`); upstream only in an assignment value
        // and otherwise read a lone `$` and a string, two arguments.
        bool bare = (iswspace(c) || lexer->eof(lexer) ||
                     !(iswalnum(c) || c == '_' || c == '{' || c == '(' || c == '[' || c == '\'' || c == '*' ||
                       c == '@' || c == '#' || c == '?' || c == '$' || c == '!' || c == '-' || c == '\"'));
        // zsh: a prefix operator before a name (`$+commands`, `$=x`, `$~p`, `$^a`).
        if (c == '+' || c == '=' || c == '~' || c == '^') {
            while (lexer->lookahead == '+' || lexer->lookahead == '=' || lexer->lookahead == '~' ||
                   lexer->lookahead == '^') {
                advance(lexer);
            }
            bare = !(iswalnum(lexer->lookahead) || lexer->lookahead == '_');
            *consumed_dollar = true;
            return bare;
        }
        *consumed_dollar = !bare;
        // Fork addition (fork.14): `$((cmd) | x)` (see `double_paren_opens_subshell`).
        if (c == '(' && valid_symbols[DOLLAR_PAREN_SUBSHELL]) {
            advance(lexer);
            lexer->mark_end(lexer);
            if (lexer->lookahead == '(') {
                advance(lexer);
                if (double_paren_opens_subshell(lexer)) {
                    lexer->result_symbol = DOLLAR_PAREN_SUBSHELL;
                    return true;
                }
            }
            return false;
        }
        return bare;
    }

    return false;
}

static bool scan_heredoc_start(Heredoc *heredoc, TSLexer *lexer) {
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }

    lexer->result_symbol = HEREDOC_START;
    heredoc->is_raw = lexer->lookahead == '\'' || lexer->lookahead == '"' || lexer->lookahead == '\\';

    bool found_delimiter = advance_word(lexer, &heredoc->delimiter);
    if (!found_delimiter) {
        reset_string(&heredoc->delimiter);
        return false;
    }
    return found_delimiter;
}

static bool scan_heredoc_end_identifier(Heredoc *heredoc, TSLexer *lexer) {
    reset_string(&heredoc->current_leading_word);
    // Scan the first 'n' characters on this line, to see if they match the
    // heredoc delimiter
    int32_t size = 0;
    if (heredoc->delimiter.size > 0) {
        while (lexer->lookahead != '\0' && lexer->lookahead != '\n' &&
               (int32_t)*array_get(&heredoc->delimiter, size) == lexer->lookahead &&
               heredoc->current_leading_word.size < heredoc->delimiter.size) {
            array_push(&heredoc->current_leading_word, lexer->lookahead);
            advance(lexer);
            size++;
        }
    }
    array_push(&heredoc->current_leading_word, '\0');
    // Fork change (fork.14): the delimiter must be the whole word: a line
    // `EOF2` does not end a here-document opened with `<<EOF`.
    if (iswalnum(lexer->lookahead) || lexer->lookahead == '_') {
        return false;
    }
    return heredoc->delimiter.size == 0
               ? false
               : strcmp(heredoc->current_leading_word.contents, heredoc->delimiter.contents) == 0;
}

// Fork addition (fork.15): whether a `$` followed by `c` starts an expansion
// in a here-document body (names, positional and special parameters, `${`,
// `$(`, `$((`, `$[`).
static inline bool starts_heredoc_expansion(int32_t c) {
    return iswalnum(c) || c == '_' || c == '{' || c == '(' || c == '[' || c == '@' || c == '*' || c == '#' ||
           c == '?' || c == '-' || c == '$' || c == '!';
}

// Fork addition (fork.15): whether a `$` followed by `c` starts an expansion or
// a `$'...'` string, which ends a word scanned here (`${v:-$_x}`, `*$sep*`).
static inline bool starts_word_expansion(int32_t c) { return starts_heredoc_expansion(c) || c == '\''; }

// Fork addition (fork.15): whether a `$` followed by `c` starts an expansion
// or a `$'...'` / `$"..."` string in a parameter-expansion pattern.
static inline bool starts_pattern_expansion(int32_t c) {
    return starts_heredoc_expansion(c) || c == '\'' || c == '"';
}

static bool scan_heredoc_content(Scanner *scanner, TSLexer *lexer, enum TokenType middle_type,
                                 enum TokenType end_type) {
    bool did_advance = false;
    // Fork addition (fork.24): whether text (not only the skipped line break
    // that ends the command line) is in the token. At the start of a body, text
    // before the first expansion is returned as `heredoc_content` and a body
    // that starts with an expansion gets the zero-width beginning; upstream put
    // that text in the hidden beginning, where it had no node.
    bool has_text = false;
    Heredoc *heredoc = current_heredoc(scanner);

    // Fork change (fork.24): a body that starts after the delimiter of the one
    // before it (`cat <<A <<B`) starts after the rest of that line. The first
    // body starts after the grammar's line break, at its first column: there a
    // line break is an empty first line and blanks are text, where upstream
    // skipped them and they had no node.
    if (middle_type == HEREDOC_BODY_BEGINNING && lexer->get_column(lexer) != 0) {
        if (lexer->lookahead == '\r') {
            skip(lexer);
        }
        if (lexer->lookahead == '\n') {
            skip(lexer);
        }
    }

    for (;;) {
        switch (lexer->lookahead) {
            case '\0': {
                if (lexer->eof(lexer) && did_advance) {
                    // Fork change (fork.14): the body runs to the end of the input
                    // when its last line has no newline; upstream ended it at the
                    // start of that line, which then read as a command.
                    lexer->mark_end(lexer);
                    reset_heredoc(heredoc);
                    lexer->result_symbol = end_type;
                    return true;
                }
                // Fork addition (fork.14): an empty body at the end of the input
                // (`cat <<EOF` on the last line); the end follows, zero-width.
                if (lexer->eof(lexer) && end_type == SIMPLE_HEREDOC_BODY) {
                    lexer->mark_end(lexer);
                    lexer->result_symbol = end_type;
                    return true;
                }
                return false;
            }

            case '\\': {
                did_advance = true;
                has_text = true;
                advance(lexer);
                advance(lexer);
                break;
            }

            case '$': {
                if (heredoc->is_raw) {
                    did_advance = true;
                    has_text = true;
                    advance(lexer);
                    break;
                }
                if (did_advance) {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (starts_heredoc_expansion(lexer->lookahead)) {
                        lexer->result_symbol = middle_type == HEREDOC_BODY_BEGINNING && has_text ? HEREDOC_CONTENT
                                                                                                 : middle_type;
                        heredoc->started = true;
                        return true;
                    }
                    // Fork change (fork.24): a `$` that starts no expansion is text
                    // and does not start the body's parts; upstream marked the body
                    // started here, and the text of a body without expansions then
                    // stayed in the hidden beginning.
                    has_text = true;
                    break;
                }
                // Fork change (fork.15): also after the blanks that start the first
                // line (`\t$a`); upstream only at its first column.
                if (middle_type == HEREDOC_BODY_BEGINNING) {
                    lexer->result_symbol = middle_type;
                    heredoc->started = true;
                    return true;
                }
                // Fork change (fork.15): a `$` that starts no expansion is text
                // (`${a}$ b`); upstream left it to the grammar, which expected one.
                advance(lexer);
                if (starts_heredoc_expansion(lexer->lookahead)) {
                    return false;
                }
                did_advance = true;
                has_text = true;
                break;
            }

            // Fork addition (fork.15): a backtick substitution in an unquoted body.
            case '`': {
                if (heredoc->is_raw) {
                    did_advance = true;
                    has_text = true;
                    advance(lexer);
                    break;
                }
                if (did_advance) {
                    lexer->mark_end(lexer);
                    lexer->result_symbol =
                        middle_type == HEREDOC_BODY_BEGINNING && has_text ? HEREDOC_CONTENT : middle_type;
                    heredoc->started = true;
                    return true;
                }
                if (middle_type == HEREDOC_BODY_BEGINNING) {
                    lexer->result_symbol = middle_type;
                    heredoc->started = true;
                    return true;
                }
                return false;
            }

            case '\n': {
                // Fork change (fork.24): a line break here is text of the body
                // (after an expansion: `$x` + newline + delimiter); upstream skipped
                // it when it came first, and returned an empty `heredoc_content` on
                // the delimiter's line.
                advance(lexer);
                has_text = true;
                did_advance = true;
                if (heredoc->allows_indent) {
                    while (iswspace(lexer->lookahead)) {
                        advance(lexer);
                        has_text = true;
                    }
                }
                lexer->result_symbol = heredoc->started ? middle_type : end_type;
                lexer->mark_end(lexer);
                if (scan_heredoc_end_identifier(heredoc, lexer)) {
                    if (lexer->result_symbol == HEREDOC_END) {
                        end_current_heredoc(scanner, lexer);
                    }
                    return true;
                }
                has_text = has_text || heredoc->current_leading_word.size > 1;
                break;
            }

            default: {
                if (lexer->get_column(lexer) == 0) {
                    // an alternative is to check the starting column of the
                    // heredoc body and track that statefully
                    bool blank = false;
                    // Fork change (fork.15): blanks, not a line break: on an empty
                    // CRLF line the `\r` took its `\n` and the next line with it, so
                    // a delimiter there was not seen.
                    // Fork change (fork.24): blanks that start the body are text too;
                    // upstream skipped them.
                    while (iswspace(lexer->lookahead) && lexer->lookahead != '\r' && lexer->lookahead != '\n') {
                        advance(lexer);
                        did_advance = true;
                        has_text = true;
                        blank = true;
                    }
                    if (end_type != SIMPLE_HEREDOC_BODY) {
                        lexer->result_symbol = middle_type;
                        if (scan_heredoc_end_identifier(heredoc, lexer)) {
                            return true;
                        }
                    }
                    if (end_type == SIMPLE_HEREDOC_BODY) {
                        lexer->result_symbol = end_type;
                        lexer->mark_end(lexer);
                        if (scan_heredoc_end_identifier(heredoc, lexer)) {
                            return true;
                        }
                    }
                    has_text = has_text || heredoc->current_leading_word.size > 1;
                    // Fork change (fork.15): after the blanks that start a line, the
                    // next character is looked at again (`  $a`, `\t${b}`, `  $(c)`);
                    // upstream took it as text.
                    if (blank) {
                        break;
                    }
                }
                did_advance = true;
                has_text = true;
                advance(lexer);
                break;
            }
        }
    }
}

// Fork addition (fork.15): the text of a double-quoted string, up to a `"`, a
// backtick or a `$`; a backslash escapes the next character (a newline too).
// Blanks and newlines are text here, not separators.
static bool scan_string_content(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols, bool *advanced) {
    bool has_content = false;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == '"' || c == '`') {
            break;
        }
        // Fork addition (fork.15): in a backtick substitution bash first removes
        // the backslash before `$`, a backtick or a backslash (and before `"`
        // when the substitution is in a double-quoted string), then parses the
        // text. So of a run of N backslashes the string sees N/2 before such a
        // character (`\$` is an expansion, `\\$` and `\\\$` are text, `\\\\$`
        // is a backslash and an expansion), and the odd backslash before any
        // other character stays. `\"` is then the string's own quote.
        if (c == '\\' && scanner->backtick_depth > 0) {
            uint32_t run = 0;
            while (lexer->lookahead == '\\') {
                // The end before the last backslash of an odd run (see `\"`).
                if (run % 2 == 0) {
                    lexer->mark_end(lexer);
                }
                advance(lexer);
                run++;
            }
            c = lexer->lookahead;
            if (lexer->eof(lexer)) {
                has_content = true;
                break;
            }
            bool removed = c == '$' || c == '`' || (c == '"' && scanner->backtick_in_string);
            uint32_t seen = run / 2 + (run % 2 == 1 && !removed ? 1 : 0);
            if (c == '"' && scanner->backtick_in_string && run % 2 == 1 && seen % 2 == 0 &&
                valid_symbols[BACKTICK_QUOTE]) {
                if (has_content || run > 1) {
                    lexer->result_symbol = STRING_CONTENT;
                    return true;
                }
                advance(lexer);
                lexer->mark_end(lexer);
                lexer->result_symbol = BACKTICK_QUOTE;
                return true;
            }
            has_content = true;
            // An escaped character is text, and so is a backtick after an odd
            // run (a nested substitution, which is not read); after an even run
            // the backtick ends the substitution. Anything else is looked at
            // again: a `$` may start an expansion, a `"` may end the string.
            if (c == '`' ? run % 2 == 1 : seen % 2 == 1) {
                advance(lexer);
            }
            continue;
        }
        if (c == '$') {
            if (has_content) {
                break;
            }
            // A `$` that starts no expansion is literal (`"s/$/x/"`); before the
            // closing quote the grammar takes it (`"a$"`).
            advance(lexer);
            c = lexer->lookahead;
            // A substitution whose first command is a subshell (`"$((cmd) 2>&1)"`),
            // as outside a string (see `double_paren_opens_subshell`).
            if (c == '(' && valid_symbols[DOLLAR_PAREN_SUBSHELL]) {
                advance(lexer);
                lexer->mark_end(lexer);
                if (lexer->lookahead == '(') {
                    advance(lexer);
                    if (double_paren_opens_subshell(lexer)) {
                        lexer->result_symbol = DOLLAR_PAREN_SUBSHELL;
                        return true;
                    }
                }
                *advanced = true;
                return false;
            }
            if (!valid_symbols[STRING_DOLLAR] || lexer->eof(lexer) || c == '"' || c == '`' || c == '{' ||
                c == '(' || c == '[' || iswalnum(c) || c == '_' || c == '@' || c == '*' || c == '#' ||
                c == '?' || c == '-' || c == '$' || c == '!') {
                // The `$` is lexed again by the grammar's own tokens.
                *advanced = true;
                return false;
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = STRING_DOLLAR;
            return true;
        }
        advance(lexer);
        if (c == '\\') {
            if (lexer->eof(lexer)) {
                break;
            }
            advance(lexer);
        }
        has_content = true;
    }
    if (!has_content) {
        return false;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = STRING_CONTENT;
    return true;
}

// Characters that end a word (see `word` in grammar.js), besides blanks.
static inline bool is_word_delimiter(int32_t c) {
    return c == '\'' || c == '"' || c == '<' || c == '>' || c == '{' || c == '}' || c == '[' || c == ']' ||
           c == '(' || c == ')' || c == '`' || c == '$' || c == '|' || c == '&' || c == ';' || c == '\\';
}

// Fork addition (fork.15): in a backtick substitution, a word that starts with
// `\\` and a character that would end a word (`\\(`, `\\$`, `\\;`): bash
// removes one backslash before it parses the text, so the character is escaped.
// Called after the first backslash; the rest is read as `word` reads it.
static bool scan_backtick_word(TSLexer *lexer) {
    advance(lexer);
    int32_t c = lexer->lookahead;
    if (lexer->eof(lexer) || c == '`' || iswspace(c) || !is_word_delimiter(c)) {
        // The grammar's own word reads the same text.
        return false;
    }
    advance(lexer);
    lexer->mark_end(lexer);
    for (;;) {
        c = lexer->lookahead;
        if (lexer->eof(lexer) || iswspace(c)) {
            break;
        }
        if (c == '\\') {
            advance(lexer);
            c = lexer->lookahead;
            if (lexer->eof(lexer) || c == '`' || (iswspace(c) && c != ' ')) {
                break;
            }
            if (c == '\\') {
                advance(lexer);
                c = lexer->lookahead;
                if (!lexer->eof(lexer) && c != '`' && !iswspace(c)) {
                    advance(lexer);
                }
            } else {
                advance(lexer);
            }
            lexer->mark_end(lexer);
            continue;
        }
        if (is_word_delimiter(c)) {
            break;
        }
        advance(lexer);
        lexer->mark_end(lexer);
        // An extglob group (`@(a|b)`) is part of the word.
        if ((c == '?' || c == '*' || c == '+' || c == '@' || c == '!') && lexer->lookahead == '(') {
            advance(lexer);
            while (!lexer->eof(lexer) && !iswspace(lexer->lookahead) && lexer->lookahead != '(' &&
                   lexer->lookahead != ')' && lexer->lookahead != '\'' && lexer->lookahead != '"' &&
                   lexer->lookahead != '`' && lexer->lookahead != '$' && lexer->lookahead != ';' &&
                   lexer->lookahead != '&' && lexer->lookahead != '<' && lexer->lookahead != '>') {
                advance(lexer);
            }
            if (lexer->lookahead != ')') {
                break;
            }
            advance(lexer);
            lexer->mark_end(lexer);
        }
    }
    lexer->result_symbol = WORD;
    return true;
}

// Fork addition (fork.15): the rest of a `<<` / `<<-` operator after its first
// `<` (also read where a process substitution may follow a word, see `scan`).
static bool scan_heredoc_arrow(Scanner *scanner, TSLexer *lexer) {
    if (lexer->lookahead != '<') {
        return false;
    }
    advance(lexer);
    if (lexer->lookahead == '-') {
        advance(lexer);
        scanner->heredoc_arrow_dash = true;
        lexer->result_symbol = HEREDOC_ARROW_DASH;
    } else if (lexer->lookahead == '<' || lexer->lookahead == '=') {
        return false;
    } else {
        scanner->heredoc_arrow_dash = false;
        lexer->result_symbol = HEREDOC_ARROW;
    }
    lexer->mark_end(lexer);
    return true;
}

// zsh: the closing delimiter of a flag or modifier argument opened with `c`:
// `(`, `[`, `{` and `<` close with their pair, any other character with itself.
static inline int32_t closing_delimiter(int32_t c) {
    return c == '(' ? ')' : c == '[' ? ']' : c == '{' ? '}' : c == '<' ? '>' : c;
}

// zsh: reads one delimited argument of a flag or modifier (`:,:` of `j:,:`,
// `/a/` of `s/a/`), from its opening delimiter. A backslash is plain text
// (`s:\:` splits at backslashes). False at the end of the line or input.
static bool scan_delimited_argument(TSLexer *lexer) {
    int32_t open = lexer->lookahead;
    if (lexer->eof(lexer) || open == '\n' || open == '\r') {
        return false;
    }
    int32_t close = closing_delimiter(open);
    advance(lexer);
    while (lexer->lookahead != close) {
        if (lexer->eof(lexer) || lexer->lookahead == '\n') {
            return false;
        }
        advance(lexer);
    }
    advance(lexer);
    return true;
}

// zsh: a flag group, `(…)` right after `${` (parameter expansion flags,
// zshexpn) or right after the `[` of a subscript (subscript flags, zshparam).
// Flags are characters; those listed in `with_argument` take one argument
// between delimiters (`j:,:`, `s/ /`, `ws:,:`), `l` and `r` up to three
// (`l:10::0:`). One token: the flags have no further structure.
static bool scan_flag_group(TSLexer *lexer, const char *flags, const char *with_argument) {
    if (lexer->lookahead != '(') {
        return false;
    }
    advance(lexer);
    bool any = false;
    while (lexer->lookahead != ')') {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c > 127 || !strchr(flags, (char)c) || c == 0) {
            return false;
        }
        advance(lexer);
        any = true;
        if (strchr(with_argument, (char)c)) {
            int32_t open = lexer->lookahead;
            if (!scan_delimited_argument(lexer)) {
                return false;
            }
            if (c == 'l' || c == 'r') {
                for (int i = 0; i < 2 && lexer->lookahead == open; i++) {
                    if (!scan_delimited_argument(lexer)) {
                        return false;
                    }
                }
            }
        }
    }
    advance(lexer);
    return any;
}

#define EXPANSION_FLAG_CHARACTERS "#%@AabBcCDeEfFgiIjklLmMnNoOpPqQrRsStuUvVwWXzZ0~^=-+*_"
#define EXPANSION_FLAGS_WITH_ARGUMENT "gIjlrsZ_"
#define SUBSCRIPT_FLAG_CHARACTERS "wspfrRiIkKenb"
#define SUBSCRIPT_FLAGS_WITH_ARGUMENT "snb"

// zsh: a modifier, `:h`, `:t2`, `:s/a/b/`, `:gs/a/b/` (zshexpn, Modifiers), after
// a parameter name or subscript. Inside braces also `:&`, `:g&` and the `f`,
// `F:n:`, `w` and `W:sep:` prefixes, which apply the modifier written right
// after them. Called on the `:`. Returns false where the character after the
// `:` starts no modifier (`$a:b` is `$a` followed by `:b`).
static bool scan_modifier(TSLexer *lexer, bool braced) {
    advance(lexer);
    for (;;) {
        int32_t c = lexer->lookahead;
        if (braced && (c == 'f' || c == 'w')) {
            advance(lexer);
            continue;
        }
        if (braced && (c == 'F' || c == 'W')) {
            advance(lexer);
            if (!scan_delimited_argument(lexer)) {
                return false;
            }
            continue;
        }
        if (c == 'g') {
            advance(lexer);
            c = lexer->lookahead;
            if (c != 's' && !(braced && c == '&')) {
                return false;
            }
        }
        if (c == 's') {
            advance(lexer);
            int32_t delimiter = lexer->lookahead;
            if (lexer->eof(lexer) || iswspace(delimiter) || delimiter == '}') {
                return false;
            }
            advance(lexer);
            // The left side, then the right side; the last delimiter may be left
            // out at the end of the word (or before the `}`).
            for (int side = 0; side < 2; side++) {
                while (lexer->lookahead != delimiter) {
                    int32_t d = lexer->lookahead;
                    if (lexer->eof(lexer) || d == '\n' || (side == 1 && (braced ? d == '}' : iswspace(d)))) {
                        return side == 1;
                    }
                    if (d == '\\') {
                        advance(lexer);
                        if (lexer->eof(lexer) || lexer->lookahead == '\n') {
                            return false;
                        }
                    }
                    advance(lexer);
                }
                advance(lexer);
            }
            return true;
        }
        if (c == 'h' || c == 't') {
            advance(lexer);
            while (iswdigit(lexer->lookahead)) {
                advance(lexer);
            }
            return true;
        }
        if (c == 'a' || c == 'A' || c == 'c' || c == 'e' || c == 'l' || c == 'P' || c == 'q' || c == 'Q' || c == 'r' ||
            c == 'u' || (braced && c == '&')) {
            advance(lexer);
            return true;
        }
        return false;
    }
}

// zsh: whether a word goes on after this point (its next character is not a
// blank, an operator or the end of the input).
static inline bool word_continues(TSLexer *lexer) {
    int32_t c = lexer->lookahead;
    return !(lexer->eof(lexer) || iswspace(c) || c == ';' || c == '&' || c == '|' || c == '<' || c == '>' ||
             c == ')' || c == '`');
}

// zsh: the rest of a numeric range glob, `<1-10>`, `<->` (zshexpn, Glob
// Operators), after its `<`.
static bool scan_number_range(TSLexer *lexer) {
    while (iswdigit(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != '-') {
        return false;
    }
    advance(lexer);
    while (iswdigit(lexer->lookahead)) {
        advance(lexer);
    }
    if (lexer->lookahead != '>') {
        return false;
    }
    advance(lexer);
    return true;
}

// zsh: the rest of a brace range after its `{` (zshexpn, Brace Expansion):
// `{1..10}`, `{-2..2}`, `{1..10..2}`, `{a..e}`: two or three bounds, numbers
// or two single letters (`letter_read`: the first letter was read).
static bool scan_brace_range(TSLexer *lexer, bool letter_read) {
    bool letters = letter_read;
    for (int bound = letter_read ? 1 : 0; bound < 3; bound++) {
        if (bound > 0) {
            if (lexer->lookahead != '.') {
                return false;
            }
            advance(lexer);
            if (lexer->lookahead != '.') {
                return false;
            }
            advance(lexer);
        }
        if (bound < 2 && iswalpha(lexer->lookahead) && (bound == 0 || letters)) {
            letters = true;
            advance(lexer);
        } else if (letters && bound < 2) {
            return false;
        } else {
            if (lexer->lookahead == '-') {
                advance(lexer);
            }
            if (!iswdigit(lexer->lookahead)) {
                return false;
            }
            while (iswdigit(lexer->lookahead)) {
                advance(lexer);
            }
        }
        if (bound > 0 && lexer->lookahead == '}') {
            lexer->result_symbol = BRACE_START;
            return true;
        }
    }
    return false;
}

// zsh: the text of a subscript after its flags (`(r)a*`, `(I)-(a|b)`, `(i)
// x y`) up to the `]` that closes the subscript, or to a quote or an
// expansion, which are parts of their own.
static bool scan_subscript_pattern(TSLexer *lexer) {
    uint32_t depth = 0;
    bool any = false;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == '\n' || c == '"' || c == '\'' || c == '`') {
            break;
        }
        if (c == ']' && depth == 0) {
            break;
        }
        if (c == '$') {
            lexer->mark_end(lexer);
            advance(lexer);
            if (lexer->lookahead != ']' && lexer->lookahead != ')' && lexer->lookahead != '|') {
                lexer->result_symbol = SUBSCRIPT_PATTERN;
                return any;
            }
            any = true;
            continue;
        }
        if (c == '[' || c == '(') {
            depth++;
        } else if ((c == ']' || c == ')') && depth > 0) {
            depth--;
        } else if (c == '\\') {
            advance(lexer);
            if (lexer->eof(lexer) || lexer->lookahead == '\n') {
                break;
            }
        }
        advance(lexer);
        any = true;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = SUBSCRIPT_PATTERN;
    return any;
}

// zsh: a group that a word continues with, or starts with where no `(` is
// expected: glob flags `(#i)` (`GLOB_FLAGS`), glob qualifiers at the end of
// the word, `(N)`, `(.om[1,3])`, or anywhere as `(#q…)` (`GLOB_QUALIFIERS`),
// or a pattern group `(a|b)`, `(*)` (`GLOB_GROUP`, a part of the word). As
// zsh decides (BARE_GLOB_QUAL): a group at the end of the word that holds no
// `|` is a list of qualifiers.
static bool scan_word_group(TSLexer *lexer, const bool *valid_symbols, bool in_condition) {
    bool has_bar = false;
    advance(lexer);
    if (lexer->lookahead == '#') {
        advance(lexer);
        bool qualifier = lexer->lookahead == 'q';
        uint32_t depth = 1;
        while (depth > 0) {
            int32_t c = lexer->lookahead;
            if (lexer->eof(lexer) || c == '\n' || (!qualifier && iswspace(c))) {
                return false;
            }
            if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
            }
            advance(lexer);
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = qualifier ? GLOB_QUALIFIERS : GLOB_FLAGS;
        return valid_symbols[lexer->result_symbol];
    }
    // The group, to the matching `)`: quoted parts and nested groups included,
    // blanks may stand inside. An empty group is none (`f()`, `echo a ()`).
    uint32_t depth = 1;
    bool empty = true;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == '\n') {
            return false;
        }
        if (c == '\\') {
            advance(lexer);
            if (lexer->eof(lexer) || lexer->lookahead == '\n') {
                return false;
            }
            advance(lexer);
            continue;
        }
        if (c == '\'' || c == '"') {
            advance(lexer);
            while (lexer->lookahead != c) {
                if (lexer->eof(lexer)) {
                    return false;
                }
                if (c == '"' && lexer->lookahead == '\\') {
                    advance(lexer);
                    if (lexer->eof(lexer)) {
                        return false;
                    }
                }
                advance(lexer);
            }
            advance(lexer);
            continue;
        }
        advance(lexer);
        if (c == '(') {
            depth++;
        } else if (c == ')') {
            if (--depth == 0) {
                break;
            }
        } else if (c == '|' && depth == 1) {
            has_bar = true;
        }
        if (c != ' ' && c != '\t') {
            empty = false;
        }
    }
    if (empty) {
        return false;
    }
    lexer->mark_end(lexer);
    if (!has_bar && !in_condition && !word_continues(lexer) && valid_symbols[GLOB_QUALIFIERS]) {
        lexer->result_symbol = GLOB_QUALIFIERS;
        return true;
    }
    lexer->result_symbol = GLOB_GROUP;
    return valid_symbols[GLOB_GROUP];
}

// zsh: in a subscript, the first operand of a range `[2,-1]` when it is plain
// text up to the `,` (a word token would read on over the comma). Called at the
// start of the operand; a number (`-?[0-9]+`) or a word.
static bool scan_range_start(TSLexer *lexer) {
    bool number = true;
    bool any = false;
    if (lexer->lookahead == '-') {
        advance(lexer);
    }
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == ',') {
            break;
        }
        if (lexer->eof(lexer) || iswspace(c) || c == ']' || c == '[' || c == '$' || c == '"' || c == '\'' ||
            c == '`' || c == '\\' || c == '(' || c == ')' || c == '{' || c == '}' || c == ';' || c == '&' ||
            c == '|' || c == '<' || c == '>') {
            return false;
        }
        if (!iswdigit(c)) {
            number = false;
        }
        advance(lexer);
        any = true;
    }
    if (!any) {
        return false;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = number ? RANGE_START_NUMBER : RANGE_START_WORD;
    return true;
}

// Fork addition (fork.21): a tilde-prefix that bash expands (bash manual, Tilde
// Expansion; `bash_tilde_find_word` in general.c): an unquoted `~` at the start
// of a word, then a login name, or `+` / `-` and digits (the directory stack).
// It ends at a `/`, at the end of the word or, in the value of an assignment,
// at a `:`. Anything else in it (a quote, a `$`, a glob character) leaves the
// word as it is: bash looks up no such name.
static inline bool tilde_expansion_valid(const bool *valid_symbols) {
    return valid_symbols[TILDE_EXPANSION] && !in_error_recovery(valid_symbols) && !valid_symbols[EXTGLOB_PATTERN] &&
           !valid_symbols[EXPANSION_WORD];
}

// Reads a tilde-prefix from its `~` and tells whether it ends where bash ends one.
static bool scan_tilde_prefix(Scanner *scanner, TSLexer *lexer, bool in_assignment) {
    advance(lexer);
    if (lexer->lookahead == '+' || lexer->lookahead == '-') {
        advance(lexer);
        while (iswdigit(lexer->lookahead)) {
            advance(lexer);
        }
    } else if (lexer->lookahead == '[') {
        // zsh: a dynamic named directory, `~[name]` (zshexpn, Dynamic named
        // directories).
        while (lexer->lookahead != ']') {
            if (lexer->eof(lexer) || iswspace(lexer->lookahead)) {
                return false;
            }
            advance(lexer);
        }
        advance(lexer);
    } else {
        while (iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead == '.' ||
               lexer->lookahead == '-') {
            advance(lexer);
        }
    }
    int32_t c = lexer->lookahead;
    return c == '/' || (c == ':' && in_assignment) || lexer->eof(lexer) || iswspace(c) || c == ';' || c == '&' ||
           c == '|' || c == ')' || c == '<' || c == '>' || (c == '`' && scanner->backtick_depth > 0);
}

static bool scan_tilde_expansion(Scanner *scanner, TSLexer *lexer, bool in_assignment) {
    if (scan_tilde_prefix(scanner, lexer, in_assignment)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = TILDE_EXPANSION;
        return true;
    }
    return false;
}

// Fork addition (fork.23): in the value of an assignment bash also expands a
// tilde-prefix after each `:` (`PATH=~/bin:~/x`, `x=a:~/b`). Where a part of
// the value starts with a word character, this reads the word there (a
// tilde-prefix first, where one may start the value) and gives
// `_assignment_word` up to the last `:` that a valid tilde-prefix follows. A
// word without one is left to the grammar (false); an escaped `:` or `~`
// (`a\:~/b`, `a:\~/b`) is no such `:`.
static bool scan_assignment_word(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    int32_t c = lexer->lookahead;
    if (c == '~' && valid_symbols[TILDE_EXPANSION] && scan_tilde_prefix(scanner, lexer, true)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = TILDE_EXPANSION;
        return true;
    }
    bool found = false;
    while (!lexer->eof(lexer)) {
        c = lexer->lookahead;
        if (c == ':') {
            advance(lexer);
            if (lexer->lookahead == '~') {
                lexer->mark_end(lexer);
                if (scan_tilde_prefix(scanner, lexer, true)) {
                    found = true;
                    break;
                }
            }
        } else if (c == '\\') {
            advance(lexer);
            if (lexer->eof(lexer) || lexer->lookahead == '\r' || lexer->lookahead == '\n') {
                return false;
            }
            advance(lexer);
        } else if (is_word_delimiter(c) || iswspace(c)) {
            break;
        } else {
            advance(lexer);
        }
    }
    if (!found) {
        return false;
    }
    lexer->result_symbol = ASSIGNMENT_WORD;
    return true;
}

// `blanks_skipped`: blanks before the token were already skipped (see
// SHORT_BODY_END), so nothing that must touch the previous token (`_concat`)
// may start here.
static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols, bool blanks_skipped) {
    // A comment may start right after the backtick that was just opened (see
    // BACKTICK_OPEN); any other token clears that.
    bool comment_next = scanner->backtick_comment_next;
    scanner->backtick_comment_next = false;
    bool condition_group = scanner->condition_group_next;
    scanner->condition_group_next = false;
    // Blanks skipped by the backtick branch below, which the extglob branch needs.
    bool blank_skipped = blanks_skipped;

    if (!in_error_recovery(valid_symbols)) {
        int32_t c = lexer->lookahead;
        // zsh: a flag group after `${` or after the `[` of a subscript.
        if (c == '(' && valid_symbols[EXPANSION_FLAGS]) {
            lexer->result_symbol = EXPANSION_FLAGS;
            return scan_flag_group(lexer, EXPANSION_FLAG_CHARACTERS, EXPANSION_FLAGS_WITH_ARGUMENT) && (lexer->mark_end(lexer), true);
        }
        if (c == '(' && valid_symbols[SUBSCRIPT_FLAGS]) {
            lexer->mark_end(lexer);
            if (scan_flag_group(lexer, SUBSCRIPT_FLAG_CHARACTERS, SUBSCRIPT_FLAGS_WITH_ARGUMENT)) {
                lexer->mark_end(lexer);
                lexer->result_symbol = SUBSCRIPT_FLAGS;
                return true;
            }
            return false;
        }
        // zsh: the name after a prefix operator (`$#a`, `$+commands`), which a
        // concatenation must not take for more text after `$#`.
        if (valid_symbols[PREFIXED_NAME] && (iswalnum(c) || c == '_')) {
            bool digits = iswdigit(c);
            while (digits ? iswdigit(lexer->lookahead) : (iswalnum(lexer->lookahead) || lexer->lookahead == '_')) {
                advance(lexer);
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = PREFIXED_NAME;
            return true;
        }
        if (valid_symbols[PREFIXED_SPECIAL_NAME] && (c == '*' || c == '@')) {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = PREFIXED_SPECIAL_NAME;
            return true;
        }
        // zsh: the first operand of a subscript range (`$a[2,-1]`).
        if (valid_symbols[RANGE_START_WORD] && c != '$' && c != '"' && c != '\'' && c != '(' && c != ']' &&
            c != '`' && !iswspace(c)) {
            return scan_range_start(lexer);
        }
        if (c == ',' && valid_symbols[RANGE_COMMA]) {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = RANGE_COMMA;
            return true;
        }
        // zsh: `$name[…]` is a subscript (KSH_ARRAYS is off).
        if (c == '[' && valid_symbols[SUBSCRIPT_OPEN]) {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = SUBSCRIPT_OPEN;
            return true;
        }
        // zsh: a modifier after a parameter (`$x:t`, `${x:h:h}`); where none
        // starts, the `:` continues the word (`$a:b`) or is another operator
        // (`${a:-b}`).
        // In a pattern (`${v//:$dir:/:}`) the `:` after `$dir` is text of it.
        bool in_pattern = valid_symbols[REGEX] || valid_symbols[REGEX_NO_SLASH] || valid_symbols[REGEX_NO_SPACE] ||
                          valid_symbols[EXTGLOB_PATTERN] || valid_symbols[EXPANSION_WORD];
        if (c == ':' && (valid_symbols[MODIFIER] || (valid_symbols[SIMPLE_MODIFIER] && !in_pattern))) {
            bool braced = valid_symbols[MODIFIER];
            lexer->mark_end(lexer);
            if (scan_modifier(lexer, braced)) {
                lexer->mark_end(lexer);
                lexer->result_symbol = braced ? MODIFIER : SIMPLE_MODIFIER;
                return true;
            }
            // In a subscript after flags (`[(r)$w[1]:*]`) the text goes on.
            if (valid_symbols[SUBSCRIPT_PATTERN]) {
                scan_subscript_pattern(lexer);
                return true;
            }
            if (!braced && valid_symbols[CONCAT]) {
                lexer->result_symbol = CONCAT;
                return true;
            }
            return false;
        }
        if (valid_symbols[SUBSCRIPT_PATTERN] && c != '$' && c != '"' && c != '\'' && c != '`' && c != ']') {
            return scan_subscript_pattern(lexer);
        }
        // zsh: a group in a word: glob flags, qualifiers or a pattern group
        // (see `scan_word_group`). Where a `(` is expected it is that `(` (a
        // subshell, an array, `for x (…)`); `()` ends a function name.
        bool word_context = !valid_symbols[OPENING_PAREN] && !valid_symbols[EXTGLOB_PATTERN] &&
                            !valid_symbols[REGEX] && !valid_symbols[REGEX_NO_SLASH] && !valid_symbols[REGEX_NO_SPACE];
        // In a condition a word part is followed only by its `_concat` or a test
        // operator (`[[ $a = $b(x|y) ]]`, `[[ -n $f(#qN) ]]`).
        bool in_condition = word_context && valid_symbols[CONCAT] && valid_symbols[TEST_OPERATOR] &&
                            !valid_symbols[GLOB_GROUP] && !valid_symbols[GLOB_FLAGS];
        if (((valid_symbols[GLOB_GROUP] || valid_symbols[GLOB_FLAGS]) && word_context) ||
            (in_condition && c == '(' && !blanks_skipped)) {
            if (c == '(' && valid_symbols[CONCAT] && !blanks_skipped) {
                // Right after a part of the word, the group continues it.
                lexer->mark_end(lexer);
                advance(lexer);
                while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                    advance(lexer);
                }
                if (lexer->lookahead == ')') {
                    return false;
                }
                scanner->condition_group_next = in_condition;
                lexer->result_symbol = CONCAT;
                return true;
            }
            if (c == ' ' || c == '\t') {
                while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                    skip(lexer);
                }
                blanks_skipped = true;
                blank_skipped = true;
            }
            if (lexer->lookahead == '(' && (blanks_skipped || !valid_symbols[CONCAT])) {
                lexer->mark_end(lexer);
                return scan_word_group(lexer, valid_symbols, condition_group);
            }
            // A numeric range starts a word (`<1-10>`); any other `<` is a
            // redirection, or a here-document operator read here.
            if (lexer->lookahead == '<' && (blanks_skipped || !valid_symbols[CONCAT])) {
                advance(lexer);
                if (iswdigit(lexer->lookahead) || lexer->lookahead == '-') {
                    if (scan_number_range(lexer)) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = GLOB_GROUP;
                        return true;
                    }
                    return false;
                }
                return valid_symbols[HEREDOC_ARROW] && scan_heredoc_arrow(scanner, lexer);
            }
        }
    }

    if ((valid_symbols[STRING_CONTENT] || valid_symbols[STRING_DOLLAR]) && !in_error_recovery(valid_symbols)) {
        bool advanced = false;
        if (scan_string_content(scanner, lexer, valid_symbols, &advanced)) {
            return true;
        }
        if (advanced) {
            return false;
        }
    }

    // Set when an expansion operand that began with word characters goes on with
    // characters a plain word cannot hold (see `expansion_word`).
    bool expansion_word_advanced = false;

    // Fork change: inside a subscript, right after a `$` (a variable name may
    // follow), a name is not a concatenation: in `${a[$i,$j]}` the `$` before `j`
    // would otherwise end the subscript's concatenation as a literal `$`.
    bool name_follows_dollar = valid_symbols[VARIABLE_NAME] && valid_symbols[CONCAT] &&
                               valid_symbols[CLOSING_BRACKET] &&
                               (iswalpha(lexer->lookahead) || lexer->lookahead == '_');

    // Fork addition (fork.15): in a pattern, a quoted or expanded part follows
    // the one before it without a concatenation (`*${LF}$1:*`, `*"a"$b*`): the
    // grammar repeats them, and only the text of the pattern takes one.
    bool pattern_part_follows = valid_symbols[EXTGLOB_PATTERN] &&
                                (lexer->lookahead == '$' || lexer->lookahead == '"' ||
                                 lexer->lookahead == '\'' || lexer->lookahead == '`');

    if (valid_symbols[CONCAT] && !in_error_recovery(valid_symbols) && !name_follows_dollar &&
        !pattern_part_follows && !blanks_skipped) {
        // Fork addition: inside a `${...}` operand, `<` `>` `;` `|` `&` `(` `)` are
        // literal characters, so they continue the operand (`${x//a/<b>${y}<c>}`).
        if ((valid_symbols[EXPANSION_WORD] || valid_symbols[CLOSING_BRACE]) &&
            (lexer->lookahead == '<' || lexer->lookahead == '>' || lexer->lookahead == ';' ||
             lexer->lookahead == '|' || lexer->lookahead == '&' || lexer->lookahead == '(' ||
             lexer->lookahead == ')')) {
            lexer->result_symbol = CONCAT;
            return true;
        }
        // Fork addition (fork.15): a process substitution right after text is part
        // of the same word (`--file=<(cmd)`, `-f<(cmd)`), as in bash; upstream made
        // it a separate argument. Not in a string, where `<(` is text.
        if ((lexer->lookahead == '<' || lexer->lookahead == '>') && !valid_symbols[STRING_CONTENT]) {
            bool less = lexer->lookahead == '<';
            lexer->mark_end(lexer);
            advance(lexer);
            if (lexer->lookahead == '(') {
                lexer->result_symbol = CONCAT;
                return true;
            }
            // zsh: a numeric range continues the word (`a<->b`, `x<1-10>`).
            if (less && (iswdigit(lexer->lookahead) || lexer->lookahead == '-') && valid_symbols[GLOB_GROUP]) {
                lexer->result_symbol = CONCAT;
                return scan_number_range(lexer);
            }
            // The `<` read here may start a here-document operator (`cat<<EOF`).
            if (less && valid_symbols[HEREDOC_ARROW]) {
                return scan_heredoc_arrow(scanner, lexer);
            }
            return false;
        }
        if (!(lexer->lookahead == 0 || iswspace(lexer->lookahead) || lexer->lookahead == '>' ||
              lexer->lookahead == '<' || lexer->lookahead == ')' || lexer->lookahead == '(' ||
              lexer->lookahead == ';' || lexer->lookahead == '&' || lexer->lookahead == '|' ||
              (lexer->lookahead == '}' && valid_symbols[CLOSING_BRACE]) ||
              (lexer->lookahead == ']' && valid_symbols[CLOSING_BRACKET]) ||
              // Fork addition (fork.15): the backtick that ends a substitution.
              (lexer->lookahead == '`' && (scanner->backtick_depth > 0 || valid_symbols[BACKTICK_CLOSE])))) {
            lexer->result_symbol = CONCAT;
            // Fork change (fork.15): a backtick opens a substitution that continues
            // the word (upstream guessed from the text after the next backtick).
            // An empty one is the grammar's own joint when the word goes on after
            // it (`"a"`, newline, `"b"`); before a blank, an operator or the end it
            // is an empty substitution that ends the word (`echo``` newline). In a
            // string there is no such joint: the substitution follows (`"a``b"`).
            if (lexer->lookahead == '`') {
                lexer->mark_end(lexer);
                advance(lexer);
                while (iswspace(lexer->lookahead)) {
                    advance(lexer);
                }
                if (lexer->lookahead != '`' || valid_symbols[STRING_CONTENT] || valid_symbols[STRING_DOLLAR]) {
                    return true;
                }
                advance(lexer);
                return lexer->eof(lexer) || iswspace(lexer->lookahead) || lexer->lookahead == ';' ||
                       lexer->lookahead == '&' || lexer->lookahead == '|' || lexer->lookahead == ')' ||
                       lexer->lookahead == '<' || lexer->lookahead == '>';
            }
            // strings w/ expansions that contains escaped quotes or
            // backslashes need this to return a concat
            if (lexer->lookahead == '\\') {
                // The concatenation is empty and ends before the backslash.
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '"' || lexer->lookahead == '\'' || lexer->lookahead == '\\') {
                    return true;
                }
                // Fork change (fork.15): a line continuation is removed before the
                // word is read, as bash does: it is returned as an extra, and what
                // follows it is scanned as if it came right after the word (`'a'\`
                // newline `'b'` is one word). Left to the internal lexer, which skips
                // it as an extra, the tokens only this scanner reads were lost after
                // it: a backtick (`"a"\` newline `  `cmd``), a name before `=`, a
                // file descriptor, a here-document operator. Upstream went on to the
                // branches below with the backslash already read.
                if (lexer->lookahead == '\r') {
                    advance(lexer);
                }
                if (lexer->lookahead == '\n' && valid_symbols[LINE_CONTINUATION]) {
                    advance(lexer);
                    lexer->mark_end(lexer);
                    lexer->result_symbol = LINE_CONTINUATION;
                    return true;
                }
                // Fork change: any escaped character continues the word (`$dir/$a\,$b`,
                // `${v:-$host\:8081}`), an escaped blank too (`$a\ b`, fork.15).
                return !lexer->eof(lexer) && lexer->lookahead != '\n';
            } else {
                return true;
            }
        }
        if (iswspace(lexer->lookahead) && valid_symbols[CLOSING_BRACE] && !valid_symbols[EXPANSION_WORD]) {
            lexer->result_symbol = CONCAT;
            return true;
        }
    }

    if (valid_symbols[IMMEDIATE_DOUBLE_HASH] && !in_error_recovery(valid_symbols)) {
        // advance two # and ensure not } after
        if (lexer->lookahead == '#') {
            lexer->mark_end(lexer);
            advance(lexer);
            if (lexer->lookahead == '#') {
                advance(lexer);
                if (lexer->lookahead != '}') {
                    lexer->result_symbol = IMMEDIATE_DOUBLE_HASH;
                    lexer->mark_end(lexer);
                    return true;
                }
            }
        }
    }

    if (valid_symbols[EXTERNAL_EXPANSION_SYM_HASH] && !in_error_recovery(valid_symbols)) {
        if (lexer->lookahead == '#' || lexer->lookahead == '=' || lexer->lookahead == '!') {
            lexer->result_symbol = lexer->lookahead == '#'   ? EXTERNAL_EXPANSION_SYM_HASH
                                   : lexer->lookahead == '!' ? EXTERNAL_EXPANSION_SYM_BANG
                                                             : EXTERNAL_EXPANSION_SYM_EQUAL;
            advance(lexer);
            lexer->mark_end(lexer);
            while (lexer->lookahead == '#' || lexer->lookahead == '=' || lexer->lookahead == '!') {
                advance(lexer);
            }
            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
            if (lexer->lookahead == '}') {
                return true;
            }
            return false;
        }
    }

    if (valid_symbols[EMPTY_VALUE]) {
        if (iswspace(lexer->lookahead) || lexer->eof(lexer) || lexer->lookahead == ';' || lexer->lookahead == '&') {
            lexer->result_symbol = EMPTY_VALUE;
            return true;
        }
    }

    // Fork addition (fork.23): a part of an assignment value, and the
    // tilde-prefix after the `:` that ends `_assignment_word` (see
    // `_assignment_concatenation` in grammar.js).
    if (!in_error_recovery(valid_symbols)) {
        int32_t c = lexer->lookahead;
        if (valid_symbols[ASSIGNMENT_WORD] && !lexer->eof(lexer) && c != '#' && !is_word_delimiter(c) &&
            !iswspace(c)) {
            return scan_assignment_word(scanner, lexer, valid_symbols);
        }
        if (valid_symbols[TILDE_EXPANSION] && !valid_symbols[WORD] && lexer->lookahead == '~') {
            return scan_tilde_expansion(scanner, lexer, true);
        }
    }

    // Fork addition (fork.15): backtick substitutions (see `command_substitution`
    // in grammar.js). Outside one a backtick opens it; inside, a backtick ends
    // it, a comment ends before a backtick, `\\X` escapes X and `\"` is a quote
    // when the substitution is in a double-quoted string.
    if (in_error_recovery(valid_symbols)) {
        if (lexer->lookahead == '`') {
            advance(lexer);
            lexer->mark_end(lexer);
            if (scanner->backtick_depth > 0) {
                scanner->backtick_depth--;
                lexer->result_symbol = BACKTICK_CLOSE;
            } else {
                scanner->backtick_depth = 1;
                lexer->result_symbol = BACKTICK_OPEN;
            }
            return true;
        }
    } else if (valid_symbols[BACKTICK_OPEN] || valid_symbols[BACKTICK_CLOSE] || valid_symbols[BACKTICK_QUOTE] ||
               (scanner->backtick_depth > 0 && (valid_symbols[COMMENT] || valid_symbols[WORD]))) {
        // In text (strings, here-document bodies, expansion operands, regexes)
        // blanks are text: there only a backtick right here counts.
        bool in_text = valid_symbols[STRING_CONTENT] || valid_symbols[STRING_DOLLAR] ||
                       valid_symbols[HEREDOC_CONTENT] || valid_symbols[HEREDOC_BODY_BEGINNING] ||
                       valid_symbols[SIMPLE_HEREDOC_BODY] || valid_symbols[HEREDOC_END] ||
                       valid_symbols[EXPANSION_WORD] || valid_symbols[REGEX] || valid_symbols[REGEX_NO_SLASH] ||
                       valid_symbols[REGEX_NO_SPACE];
        bool escaped = false;
        if (!in_text) {
            for (;;) {
                int32_t c = lexer->lookahead;
                if (c == ' ' || c == '\t' || c == '\r' || c == '\v' || c == '\f' ||
                    (c == '\n' && !valid_symbols[NEWLINE])) {
                    skip(lexer);
                    blank_skipped = true;
                    continue;
                }
                // A pattern (`case` item, `[[ x == y ]]`) reads its own escapes.
                if (c == '\\' && !valid_symbols[HEREDOC_START] && !valid_symbols[EXTGLOB_PATTERN]) {
                    advance(lexer);
                    if (lexer->lookahead == '\r') {
                        advance(lexer);
                    }
                    if (lexer->lookahead == '\n') {
                        // A line continuation.
                        skip(lexer);
                        blank_skipped = true;
                        if (lexer->eof(lexer) && valid_symbols[LINE_CONTINUATION]) {
                            lexer->mark_end(lexer);
                            lexer->result_symbol = LINE_CONTINUATION;
                            return true;
                        }
                        continue;
                    }
                    escaped = true;
                }
                break;
            }
        }
        int32_t c = lexer->lookahead;
        if (escaped) {
            // After a backslash: only the forms of a backtick substitution are
            // ours; the rest is lexed again by the grammar.
            if (scanner->backtick_depth == 0) {
                return false;
            }
            if (c == '"' && scanner->backtick_in_string && valid_symbols[BACKTICK_QUOTE]) {
                advance(lexer);
                lexer->mark_end(lexer);
                lexer->result_symbol = BACKTICK_QUOTE;
                return true;
            }
            if (c == '\\' && valid_symbols[WORD]) {
                return scan_backtick_word(lexer);
            }
            return false;
        }
        if (c == '`') {
            if (valid_symbols[BACKTICK_CLOSE]) {
                advance(lexer);
                lexer->mark_end(lexer);
                if (scanner->backtick_depth > 0) {
                    scanner->backtick_depth--;
                }
                scanner->backtick_in_string = false;
                lexer->result_symbol = BACKTICK_CLOSE;
                return true;
            }
            if (valid_symbols[BACKTICK_OPEN] && scanner->backtick_depth == 0) {
                scanner->backtick_in_string = valid_symbols[STRING_CONTENT] || valid_symbols[STRING_DOLLAR];
                scanner->backtick_depth = 1;
                advance(lexer);
                lexer->mark_end(lexer);
                while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                    advance(lexer);
                }
                scanner->backtick_comment_next = lexer->lookahead == '#';
                lexer->result_symbol = BACKTICK_OPEN;
                return true;
            }
            // Inside a substitution a backtick cannot open another one.
            return false;
        }
        if (c == '#' && scanner->backtick_depth > 0 && valid_symbols[COMMENT] && !in_text &&
            (blank_skipped || comment_next || lexer->get_column(lexer) == 0)) {
            while (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '`') {
                advance(lexer);
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = COMMENT;
            return true;
        }
        // Fork addition (fork.21): a tilde-prefix that starts a word (`cd ~`,
        // `x=~/b`, `>~/out`); within a word the concatenation above was taken
        // first. An empty value is valid only at the start of the value of an
        // assignment, where a `:` also ends the prefix.
        if (c == '~' && !in_text && tilde_expansion_valid(valid_symbols)) {
            return scan_tilde_expansion(scanner, lexer, valid_symbols[EMPTY_VALUE]);
        }
    }

    // Fork addition (fork.14): the newline that starts a pending here-document
    // body. Left to the internal lexer, a body line starting with `\` or a
    // backtick was read as a word after the newline (`cat <<E`, then `\$x (`).
    if (valid_symbols[NEWLINE] && scanner->heredocs.size > 0 && !current_heredoc(scanner)->started &&
        !in_error_recovery(valid_symbols)) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
            skip(lexer);
        }
        if (lexer->lookahead == '\n') {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = NEWLINE;
            return true;
        }
    }

    // Fork addition (fork.15): a pipe or `&&` / `||` that ends the line while a
    // here-document is pending. Bash reads the body at that newline, so the
    // right-hand side follows the body (`cat <<EOF | sort &&`, body, `EOF`,
    // then `echo done`).
    if ((valid_symbols[HEREDOC_PIPE_EOL] || valid_symbols[HEREDOC_AND_EOL]) && scanner->heredocs.size > 0 &&
        !current_heredoc(scanner)->started && !in_error_recovery(valid_symbols)) {
        // Blanks are skipped as the other branches skip them.
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            skip(lexer);
        }
    }
    if ((valid_symbols[HEREDOC_PIPE_EOL] || valid_symbols[HEREDOC_AND_EOL]) && scanner->heredocs.size > 0 &&
        !current_heredoc(scanner)->started && !in_error_recovery(valid_symbols) &&
        (lexer->lookahead == '|' || lexer->lookahead == '&' || lexer->lookahead == ';')) {
        enum TokenType operator;
        if (lexer->lookahead == '|') {
            advance(lexer);
            if (lexer->lookahead == '|') {
                advance(lexer);
                operator = HEREDOC_OR_EOL;
            } else if (lexer->lookahead == '&') {
                advance(lexer);
                operator = HEREDOC_PIPE_STDERR_EOL;
            } else {
                operator = HEREDOC_PIPE_EOL;
            }
        } else if (lexer->lookahead == ';') {
            advance(lexer);
            if (lexer->lookahead == ';' || lexer->lookahead == '&') {
                return false;
            }
            operator = HEREDOC_SEMICOLON_EOL;
        } else {
            advance(lexer);
            if (lexer->lookahead == '&') {
                advance(lexer);
                operator = HEREDOC_AND_EOL;
            } else if (lexer->lookahead == '>') {
                return false;
            } else {
                operator = HEREDOC_BACKGROUND_EOL;
            }
        }
        if (!valid_symbols[operator]) {
            return false;
        }
        lexer->mark_end(lexer);
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
            advance(lexer);
        }
        if (lexer->lookahead == '#') {
            while (lexer->lookahead != '\n' && !lexer->eof(lexer)) {
                advance(lexer);
            }
        }
        if (lexer->lookahead == '\n') {
            // Fork addition (fork.21): bash runs the statement in the background
            // once the body of its here-document is read. Only when that body
            // is the last one pending: with two (`cat <<A <<B &`, `cat <<A;
            // cat <<B &`) the end of the statement is not the end of the body
            // that the `&` precedes.
            if (operator == HEREDOC_BACKGROUND_EOL &&
                current_heredoc_index(scanner) == scanner->heredocs.size - 1) {
                array_back(&scanner->heredocs)->background = true;
            }
            lexer->result_symbol = operator;
            return true;
        }
        return false;
    }

    if ((valid_symbols[HEREDOC_BODY_BEGINNING] || valid_symbols[SIMPLE_HEREDOC_BODY]) && scanner->heredocs.size > 0 &&
        !current_heredoc(scanner)->started && !in_error_recovery(valid_symbols)) {
        return scan_heredoc_content(scanner, lexer, HEREDOC_BODY_BEGINNING, SIMPLE_HEREDOC_BODY);
    }

    if (valid_symbols[HEREDOC_END] && scanner->heredocs.size > 0) {
        Heredoc *heredoc = current_heredoc(scanner);
        // Fork change (fork.24): the delimiter is a whole line (after tabs with
        // `<<-`): after an expansion in the middle of a line (`${x}EOF`) it is
        // text. Upstream ended the body there.
        if ((heredoc->allows_indent || lexer->get_column(lexer) == 0) && scan_heredoc_end_identifier(heredoc, lexer)) {
            end_current_heredoc(scanner, lexer);
            lexer->result_symbol = HEREDOC_END;
            return true;
        }
        // Fork addition (fork.14): a here-document left open at the end of the
        // input ends there (bash warns "delimited by end-of-file" and runs it).
        if (lexer->eof(lexer) && !in_error_recovery(valid_symbols)) {
            end_current_heredoc(scanner, lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = HEREDOC_END;
            return true;
        }
    }

    if (valid_symbols[HEREDOC_CONTENT] && scanner->heredocs.size > 0 && current_heredoc(scanner)->started &&
        !in_error_recovery(valid_symbols)) {
        return scan_heredoc_content(scanner, lexer, HEREDOC_CONTENT, HEREDOC_END);
    }

    if (valid_symbols[HEREDOC_START] && !in_error_recovery(valid_symbols)) {
        push_heredoc(scanner, scanner->heredoc_arrow_dash);
        if (scan_heredoc_start(array_back(&scanner->heredocs), lexer)) {
            return true;
        }
        Heredoc *heredoc = array_back(&scanner->heredocs);
        array_delete(&heredoc->current_leading_word);
        array_delete(&heredoc->delimiter);
        array_pop(&scanner->heredocs);
        return false;
    }

    // Fork addition (fork.14): `$((cmd) | x)` and `((a) | b)`. Only where no
    // other external token may start with `$` or `(` (with `_bare_dollar` valid,
    // `scan_bare_dollar` handles `$((`).
    if ((valid_symbols[DOLLAR_PAREN_SUBSHELL] || valid_symbols[PAREN_SUBSHELL]) && !in_error_recovery(valid_symbols) &&
        !valid_symbols[EXPANSION_WORD] && !valid_symbols[CLOSING_BRACE] && !valid_symbols[REGEX] &&
        !valid_symbols[REGEX_NO_SPACE] && !valid_symbols[REGEX_NO_SLASH]) {
        while (iswspace(lexer->lookahead) && (lexer->lookahead != '\n' || !valid_symbols[NEWLINE])) {
            skip(lexer);
        }
        bool dollar = lexer->lookahead == '$' && valid_symbols[DOLLAR_PAREN_SUBSHELL] && !valid_symbols[BARE_DOLLAR];
        if (dollar || (lexer->lookahead == '(' && valid_symbols[PAREN_SUBSHELL])) {
            if (dollar) {
                advance(lexer);
            }
            if (lexer->lookahead == '(') {
                advance(lexer);
                lexer->mark_end(lexer);
                if (lexer->lookahead == '(') {
                    advance(lexer);
                    if (double_paren_opens_subshell(lexer)) {
                        lexer->result_symbol = dollar ? DOLLAR_PAREN_SUBSHELL : PAREN_SUBSHELL;
                        return true;
                    }
                }
            }
            return false;
        }
    }

    if (valid_symbols[TEST_OPERATOR] && !valid_symbols[EXPANSION_WORD]) {
        while (iswspace(lexer->lookahead) && lexer->lookahead != '\n') {
            skip(lexer);
        }


        if (lexer->lookahead == '\\') {
            if (valid_symbols[EXTGLOB_PATTERN]) {
                goto extglob_pattern;
            }
            if (valid_symbols[REGEX_NO_SPACE]) {
                goto regex;
            }
            skip(lexer);

            if (lexer->eof(lexer)) {
                return false;
            }

            if (lexer->lookahead == '\r') {
                skip(lexer);
                if (lexer->lookahead == '\n') {
                    skip(lexer);
                }
            } else if (lexer->lookahead == '\n') {
                skip(lexer);
            } else {
                return false;
            }

            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }

            // Fork addition: a line continuation right before the end of the input
            // (see LINE_CONTINUATION below).
            if (lexer->eof(lexer) && valid_symbols[LINE_CONTINUATION]) {
                lexer->mark_end(lexer);
                lexer->result_symbol = LINE_CONTINUATION;
                return true;
            }
        }

        if (lexer->lookahead == '\n' && !valid_symbols[NEWLINE]) {
            skip(lexer);

            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
        }


        if (lexer->lookahead == '-') {
            advance(lexer);

            bool advanced_once = false;
            while (iswalpha(lexer->lookahead)) {
                advanced_once = true;
                advance(lexer);
            }

            if (iswspace(lexer->lookahead) && advanced_once) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '}' && valid_symbols[CLOSING_BRACE]) {
                    if (valid_symbols[EXPANSION_WORD]) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = EXPANSION_WORD;
                        return true;
                    }
                    return false;
                }
                lexer->result_symbol = TEST_OPERATOR;
                return true;
            }
            if (iswspace(lexer->lookahead) && valid_symbols[EXTGLOB_PATTERN]) {
                lexer->result_symbol = EXTGLOB_PATTERN;
                return true;
            }
            // Fork change (fork.15): the `-` and its letters are consumed. Only a
            // pattern or a regular expression goes on from them (`-f*)`,
            // `=~ -[0-9]+`). The other branches below skip blanks, which would drop
            // them (`cat - 1>&2`, `cmd -<<EOF`), or read a token that starts a
            // word, which would take them in (`cut -f1> out` is the word `-f1`
            // and a redirection, not the file descriptor `-f1`); leave the word to
            // the lexer.
            if (iswspace(lexer->lookahead) || lexer->eof(lexer) || lexer->lookahead == '<' ||
                lexer->lookahead == '>' ||
                !(valid_symbols[EXTGLOB_PATTERN] || valid_symbols[REGEX] || valid_symbols[REGEX_NO_SLASH] ||
                  valid_symbols[REGEX_NO_SPACE])) {
                return false;
            }
        }

        bool consumed_dollar = false;
        if (valid_symbols[BARE_DOLLAR] && !in_error_recovery(valid_symbols) &&
            scan_bare_dollar(lexer, valid_symbols, &consumed_dollar)) {
            return true;
        }
        if (consumed_dollar) {
            return false;
        }
    }

    if ((valid_symbols[VARIABLE_NAME] || valid_symbols[FILE_DESCRIPTOR] || valid_symbols[HEREDOC_ARROW]) &&
        !valid_symbols[REGEX_NO_SLASH] && !in_error_recovery(valid_symbols)) {
        for (;;) {
            if ((lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r' ||
                 (lexer->lookahead == '\n' && !valid_symbols[NEWLINE])) &&
                !valid_symbols[EXPANSION_WORD]) {
                skip(lexer);
            } else if (lexer->lookahead == '\\') {
                // Fork change (fork.15): in an expansion operand a backslash
                // escapes the next character, as in `expansion_word`
                // (`{ e=${e//a/\\\\}; }`); upstream skipped it and read the
                // operand from the next one.
                if (valid_symbols[EXPANSION_WORD]) {
                    goto expansion_word;
                }
                skip(lexer);

                if (lexer->eof(lexer)) {
                    lexer->mark_end(lexer);
                    lexer->result_symbol = VARIABLE_NAME;
                    return true;
                }

                if (lexer->lookahead == '\r') {
                    skip(lexer);
                }
                if (lexer->lookahead == '\n') {
                    skip(lexer);
                    // Fork addition: a line continuation right before the end of
                    // the input. The internal lexer cannot see the end of input
                    // after skipping this two-character separator, so the scanner
                    // skips it and returns an empty extra token at the end.
                    if (lexer->eof(lexer) && valid_symbols[LINE_CONTINUATION]) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = LINE_CONTINUATION;
                        return true;
                    }
                } else {
                    return false;
                }
            } else {
                break;
            }
        }

        // Whether the name starts with a digit, taken before the check below may
        // consume its first character (`_1KB=1000` is an assignment, `0a=1` is not).
        bool starts_with_digit = iswdigit(lexer->lookahead);

        // no '*', '@', '?', '-', '$', '0', '_'
        if (!valid_symbols[EXPANSION_WORD] &&
            (lexer->lookahead == '*' || lexer->lookahead == '@' || lexer->lookahead == '?' || lexer->lookahead == '-' ||
             lexer->lookahead == '0' || lexer->lookahead == '_')) {
            bool zero = lexer->lookahead == '0';
            lexer->mark_end(lexer);
            advance(lexer);
            // Fork addition (fork.15): the file descriptor 0 (`{ a; } 0</dev/null`);
            // upstream took its `<` for the start of a here-document operator.
            if (zero && valid_symbols[FILE_DESCRIPTOR] && (lexer->lookahead == '<' || lexer->lookahead == '>')) {
                lexer->mark_end(lexer);
                lexer->result_symbol = FILE_DESCRIPTOR;
                return true;
            }
            if (lexer->lookahead == '=' || lexer->lookahead == '[' || lexer->lookahead == ':' ||
                lexer->lookahead == '-' || lexer->lookahead == '%' || lexer->lookahead == '#' ||
                lexer->lookahead == '/') {
                return false;
            }
            if (valid_symbols[EXTGLOB_PATTERN] && iswspace(lexer->lookahead)) {
                lexer->mark_end(lexer);
                lexer->result_symbol = EXTGLOB_PATTERN;
                return true;
            }
        }

        if (valid_symbols[HEREDOC_ARROW] && lexer->lookahead == '<') {
            advance(lexer);
            return scan_heredoc_arrow(scanner, lexer);
        }

        bool is_number = true;
        if (iswdigit(lexer->lookahead)) {
            advance(lexer);
        } else if (iswalpha(lexer->lookahead) || lexer->lookahead == '_') {
            is_number = false;
            advance(lexer);
        } else {
            // Fork change (fork.15): a `{` where only an expansion word can start
            // (`${v:-{\}}`) begins that word; upstream went to `brace_start`, which
            // returned nothing there, so only error recovery read the word.
            if (lexer->lookahead == '{' &&
                (valid_symbols[BRACE_START] || valid_symbols[FILE_DESCRIPTOR] || !valid_symbols[EXPANSION_WORD])) {
                goto brace_start;
            }
            if (valid_symbols[EXPANSION_WORD]) {
                goto expansion_word;
            }
            if (valid_symbols[EXTGLOB_PATTERN]) {
                goto extglob_pattern;
            }
            return false;
        }

        for (;;) {
            if (iswdigit(lexer->lookahead)) {
                advance(lexer);
            } else if (iswalpha(lexer->lookahead) || lexer->lookahead == '_') {
                is_number = false;
                advance(lexer);
            } else {
                break;
            }
        }

        if (is_number && valid_symbols[FILE_DESCRIPTOR] && (lexer->lookahead == '>' || lexer->lookahead == '<')) {
            lexer->result_symbol = FILE_DESCRIPTOR;
            return true;
        }

        // Fork change (fork.15): a name never starts with a digit (`$1_NAME=x` is
        // `$1` and text, `1a=x` a word); upstream took `1_NAME` for a name.
        if (valid_symbols[VARIABLE_NAME] && (is_number || !starts_with_digit)) {
            if (lexer->lookahead == '+') {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '=' || lexer->lookahead == ':' || valid_symbols[CLOSING_BRACE]) {
                    lexer->result_symbol = VARIABLE_NAME;
                    return true;
                }
                return false;
            }
            if (lexer->lookahead == '/') {
                return false;
            }
            // Fork addition: `name::rest` is a word (a function name such as
            // `kube::log::status`), never a variable followed by `:`. Fork change
            // (fork.15): so is `name:rest` where a redirection may follow, among
            // a command's words (`eval s type:meta`, `a=1 type:meta`).
            if (lexer->lookahead == ':' && !valid_symbols[CLOSING_BRACE] && !valid_symbols[OPENING_PAREN]) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == ':' || valid_symbols[FILE_DESCRIPTOR]) {
                    return false;
                }
                lexer->result_symbol = VARIABLE_NAME;
                return true;
            }
            if (lexer->lookahead == '=' || lexer->lookahead == '[' ||
                (lexer->lookahead == ':' && !valid_symbols[CLOSING_BRACE] &&
                 !valid_symbols[OPENING_PAREN]) || // TODO(amaanq): more cases for regular word chars but not variable
                                                   // names for function words, only handling : for now? #235
                lexer->lookahead == '%' ||
                // Fork change (fork.14): `@` ends a name inside `${...}` (`${v@Q}`)
                // and after `$` (`$user@host`), not where a command name or an
                // argument may start (`@DIFF@ -u`, `v=1 @SHELL@ -c`: words).
                // Fork change (fork.15): so does `#` (`${v#x}`; `impl#get "$k"` is
                // a command).
                (((lexer->lookahead == '#' && !is_number) || lexer->lookahead == '@') &&
                 (valid_symbols[CLOSING_BRACE] || valid_symbols[BARE_DOLLAR] || !valid_symbols[FILE_DESCRIPTOR])) ||
                (lexer->lookahead == '-' && valid_symbols[CLOSING_BRACE])) {
                lexer->mark_end(lexer);
                lexer->result_symbol = VARIABLE_NAME;
                return true;
            }

            if (lexer->lookahead == '?') {
                lexer->mark_end(lexer);
                advance(lexer);
                lexer->result_symbol = VARIABLE_NAME;
                return iswalpha(lexer->lookahead);
            }
        }

        // Fork addition: an expansion operand that starts with word characters but
        // goes on with `<` `>` `;` `|` `&` (literal inside `${...}`, e.g.
        // `${v:-mem<250Mi}`) is one expansion word; a plain word token would stop
        // there and leave the rest unparseable.
        if (valid_symbols[EXPANSION_WORD]) {
            while (lexer->lookahead != '}' && lexer->lookahead != '$' && lexer->lookahead != '"' &&
                   lexer->lookahead != '\'' && lexer->lookahead != '`' && lexer->lookahead != '\\' &&
                   !iswspace(lexer->lookahead) && !lexer->eof(lexer)) {
                if (lexer->lookahead == '<' || lexer->lookahead == '>' || lexer->lookahead == ';' ||
                    lexer->lookahead == '|' || lexer->lookahead == '&') {
                    expansion_word_advanced = true;
                    goto expansion_word;
                }
                advance(lexer);
            }
        }

        return false;
    }

    bool consumed_dollar = false;
    if (valid_symbols[BARE_DOLLAR] && !in_error_recovery(valid_symbols) &&
        scan_bare_dollar(lexer, valid_symbols, &consumed_dollar)) {
        return true;
    }
    if (consumed_dollar) {
        return false;
    }

regex:
    if ((valid_symbols[REGEX] || valid_symbols[REGEX_NO_SLASH] || valid_symbols[REGEX_NO_SPACE]) &&
        !in_error_recovery(valid_symbols)) {
        // Fork addition (fork.15): inside `${...}` the regex is a literal piece
        // of a pattern; it ends before a quoted part or an expansion, and a blank
        // in it is a literal character.
        bool in_pattern = valid_symbols[CLOSING_BRACE] && (valid_symbols[REGEX] || valid_symbols[REGEX_NO_SLASH]);

        if ((valid_symbols[REGEX] || valid_symbols[REGEX_NO_SPACE]) && !in_pattern) {
            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
        }

        // Fork change (fork.15): a line continuation before a `=~` pattern is
        // skipped here (`[[ $r =~ \` newline `^a(b) ]]`); left to the extras, it
        // was skipped by the internal lexer, which then read a word. A backslash
        // that escapes another character starts the pattern, with that character.
        bool escaped_first = false;
        if (valid_symbols[REGEX_NO_SPACE] && !valid_symbols[REGEX] && !valid_symbols[REGEX_NO_SLASH]) {
            while (lexer->lookahead == '\\') {
                advance(lexer);
                if (lexer->lookahead == '\r') {
                    advance(lexer);
                }
                if (lexer->lookahead != '\n') {
                    if (!lexer->eof(lexer)) {
                        advance(lexer);
                    }
                    escaped_first = true;
                    break;
                }
                skip(lexer);
                while (iswspace(lexer->lookahead)) {
                    skip(lexer);
                }
            }
        }

        // Fork addition (fork.14): a `=~` pattern that starts with a quoted
        // part followed by a group (`=~ "v "([0-9.]+)`) is one regex; a lone
        // quoted string stays a `string`.
        bool quoted_prefix = false;
        if (lexer->lookahead == '"' && valid_symbols[REGEX_NO_SPACE] && !valid_symbols[REGEX] &&
            !valid_symbols[REGEX_NO_SLASH] && !escaped_first) {
            advance(lexer);
            while (lexer->lookahead != '"') {
                if (lexer->eof(lexer)) {
                    return false;
                }
                if (lexer->lookahead == '\\') {
                    advance(lexer);
                    if (lexer->eof(lexer)) {
                        return false;
                    }
                }
                advance(lexer);
            }
            advance(lexer);
            if (lexer->lookahead != '(') {
                return false;
            }
            quoted_prefix = true;
        }

        if (escaped_first || (lexer->lookahead != '"' && lexer->lookahead != '\'') ||
            ((lexer->lookahead == '$' || lexer->lookahead == '\'') && valid_symbols[REGEX_NO_SLASH]) ||
            (lexer->lookahead == '\'' && valid_symbols[REGEX_NO_SPACE])) {
            typedef struct {
                bool done;
                bool advanced_once;
                bool found_non_alnumdollarunderdash;
                bool last_was_escape;
                bool in_single_quote;
                bool in_double_quote;
                uint32_t paren_depth;
                uint32_t bracket_depth;
                uint32_t brace_depth;
                // 1 right after `[`, 2 right after `[^`: a `]` there is literal.
                uint8_t bracket_first;
            } State;

            bool literal_dollar = false;
            if (lexer->lookahead == '$' && valid_symbols[REGEX_NO_SLASH]) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '(' || (in_pattern && starts_pattern_expansion(lexer->lookahead))) {
                    return false;
                }
                // A `$` that starts no expansion is literal; alone it is the whole pattern (`${v/$/}`).
                literal_dollar = true;
            }

            lexer->mark_end(lexer);

            State state = {false, quoted_prefix || literal_dollar || escaped_first, quoted_prefix || escaped_first,
                           false, false, false, 0, 0, 0, 0};
            int32_t last_char = 0;
            while (!state.done) {
                bool after_dollar = last_char == '$';
                last_char = lexer->lookahead;
                bool prev_was_escape = state.last_was_escape;
                uint8_t bracket_first = state.bracket_first;
                state.bracket_first = 0;
                // Fork addition (fork.14): a double-quoted part of a `=` / `=~`
                // pattern (`[[ $s = *"a b"* ]]`) is taken whole; upstream ended
                // the pattern at its first blank.
                if (state.in_double_quote) {
                    if (lexer->eof(lexer)) {
                        return false;
                    }
                    if (lexer->lookahead == '\\') {
                        advance(lexer);
                        if (lexer->eof(lexer)) {
                            return false;
                        }
                    } else if (lexer->lookahead == '"') {
                        state.in_double_quote = false;
                    }
                    advance(lexer);
                    continue;
                }
                // Fork change (fork.25): a single-quoted part is literal text up
                // to its closing quote; its brackets and parentheses neither open
                // nor close a group (`=~ '\(([^)]+)\)'`). Upstream counted them,
                // so the `)` in `[^)]` ended the regex inside the quotes.
                if (state.in_single_quote) {
                    if (lexer->eof(lexer)) {
                        return false;
                    }
                    if (lexer->lookahead != '\'') {
                        advance(lexer);
                        continue;
                    }
                    state.in_single_quote = false;
                    advance(lexer);
                    lexer->mark_end(lexer);
                    last_char = '\'';
                    state.last_was_escape = false;
                    continue;
                }
                if (in_pattern && !prev_was_escape && !state.in_single_quote) {
                    bool stop = lexer->lookahead == '"' || lexer->lookahead == '\'' || lexer->lookahead == '`';
                    if (lexer->lookahead == '$') {
                        lexer->mark_end(lexer);
                        advance(lexer);
                        stop = starts_pattern_expansion(lexer->lookahead);
                        if (!stop) {
                            state.advanced_once = true;
                            state.last_was_escape = false;
                            lexer->mark_end(lexer);
                            continue;
                        }
                    } else if (stop) {
                        lexer->mark_end(lexer);
                    }
                    if (stop) {
                        lexer->result_symbol = valid_symbols[REGEX_NO_SLASH] ? REGEX_NO_SLASH : REGEX;
                        return state.advanced_once;
                    }
                }
                switch (lexer->lookahead) {
                    case '\\':
                        // A backslash escapes the next character unless it is escaped itself.
                        state.last_was_escape = !prev_was_escape;
                        break;
                    case '\0':
                        return false;
                    case '(':
                        state.paren_depth++;
                        state.last_was_escape = false;
                        break;
                    case '[':
                        state.bracket_depth++;
                        state.bracket_first = 1;
                        state.last_was_escape = false;
                        break;
                    // Fork change (fork.14): a `]` first in a bracket expression
                    // is literal (`[^]]+`, `[]a]`); upstream closed the bracket
                    // there and ended the regex at the next `]`.
                    case '^':
                        if (bracket_first == 1) {
                            state.bracket_first = 2;
                        }
                        state.last_was_escape = false;
                        break;
                    // Fork change (fork.14): inside `${...}` only a `${` nests; the
                    // first other unquoted `}` closes the expansion, as in bash
                    // (`${v#*{\"k\":}`).
                    case '{':
                        if (!state.last_was_escape && (after_dollar || !valid_symbols[CLOSING_BRACE])) {
                            state.brace_depth++;
                        }
                        state.last_was_escape = false;
                        break;
                    // Fork change: inside `${...}` (a removal or replacement pattern)
                    // an unmatched `)` or `]` is a literal character
                    // (`${v%%]*}`, `${v/)*}`); elsewhere it still ends the regex.
                    case ')':
                        if (state.paren_depth == 0) {
                            if (valid_symbols[CLOSING_BRACE]) {
                                state.last_was_escape = false;
                                break;
                            }
                            state.done = true;
                        }
                        state.paren_depth--;
                        state.last_was_escape = false;
                        break;
                    case ']':
                        if (bracket_first != 0) {
                            state.last_was_escape = false;
                            break;
                        }
                        if (state.bracket_depth == 0) {
                            if (valid_symbols[CLOSING_BRACE]) {
                                state.last_was_escape = false;
                                break;
                            }
                            state.done = true;
                        }
                        state.bracket_depth--;
                        state.last_was_escape = false;
                        break;
                    case '}':
                        // Fork change (fork.15): an escaped `}` is a literal character
                        // (`${l#*\}}`); upstream closed the expansion there.
                        if (prev_was_escape) {
                            state.last_was_escape = false;
                            break;
                        }
                        if (state.brace_depth == 0) {
                            state.done = true;
                        }
                        state.brace_depth--;
                        state.last_was_escape = false;
                        break;
                    case '\'':
                        // Fork change (fork.15): an escaped quote is a literal character
                        // (`${v#\'}`); upstream started a quoted part there.
                        if (prev_was_escape) {
                            state.last_was_escape = false;
                            break;
                        }
                        // Enter or exit a single-quoted string.
                        state.in_single_quote = !state.in_single_quote;
                        advance(lexer);
                        state.advanced_once = true;
                        state.last_was_escape = false;
                        continue;
                    default:
                        state.last_was_escape = false;
                        break;
                }

                // Fork change (fork.14): a command argument after `==` or `=~`
                // (`test $c == 1`) is one word: it ends at an unquoted blank or
                // control operator. Upstream read on to the next unmatched `)`,
                // `]` or `}`, so inside a group or function body (`{ test $c ==
                // 1; }`) the closing brace was swallowed. Inside `${...}`
                // (a removal or replacement pattern) nothing changes.
                if (!state.done && valid_symbols[REGEX] && !valid_symbols[CLOSING_BRACE] &&
                    !state.in_single_quote && !prev_was_escape && state.paren_depth == 0 &&
                    (iswspace(lexer->lookahead) || lexer->lookahead == ';' || lexer->lookahead == '&' ||
                     lexer->lookahead == '|' || lexer->lookahead == '<' || lexer->lookahead == '>')) {
                    state.done = true;
                }
                if (!state.done) {
                    if (valid_symbols[REGEX]) {
                        bool was_space = !state.in_single_quote && iswspace(lexer->lookahead);
                        advance(lexer);
                        state.advanced_once = true;
                        if (!was_space || state.paren_depth > 0 || in_pattern) {
                            lexer->mark_end(lexer);
                        }
                    } else if (valid_symbols[REGEX_NO_SLASH]) {
                        // Fork change: a `/` inside a single-quoted part of the
                        // pattern does not end it (`${url//'https://a/'/b}`).
                        if (lexer->lookahead == '/' && !state.in_single_quote) {
                            lexer->mark_end(lexer);
                            lexer->result_symbol = REGEX_NO_SLASH;
                            return state.advanced_once;
                        }
                        if (lexer->lookahead == '\\') {
                            advance(lexer);
                            state.advanced_once = true;
                            // Fork change (fork.15): an escaped `/` is part of the pattern
                            // (`${p//\//_}`); upstream ended the pattern before it.
                            if (!lexer->eof(lexer) && lexer->lookahead != '[') {
                                advance(lexer);
                                lexer->mark_end(lexer);
                                // The escaped character is consumed.
                                state.last_was_escape = false;
                            }
                        } else {
                            bool was_space = !state.in_single_quote && iswspace(lexer->lookahead);
                            advance(lexer);
                            state.advanced_once = true;
                            if (!was_space || in_pattern) {
                                lexer->mark_end(lexer);
                            }
                        }
                    } else if (valid_symbols[REGEX_NO_SPACE]) {
                        if (lexer->lookahead == '\\') {
                            state.found_non_alnumdollarunderdash = true;
                            advance(lexer);
                            state.advanced_once = true;
                            if (!lexer->eof(lexer)) {
                                advance(lexer);
                            }
                        } else if (lexer->lookahead == '$') {
                            state.advanced_once = true;
                            lexer->mark_end(lexer);
                            advance(lexer);
                            // do not parse a command
                            // substitution
                            if (lexer->lookahead == '(') {
                                return false;
                            }
                            // end $ always means regex, e.g.
                            // 99999999$
                            if (iswspace(lexer->lookahead)) {
                                lexer->result_symbol = REGEX_NO_SPACE;
                                lexer->mark_end(lexer);
                                return true;
                            }
                        } else if (lexer->lookahead == '"' && !state.in_single_quote && !prev_was_escape) {
                            state.in_double_quote = true;
                            state.found_non_alnumdollarunderdash = true;
                            advance(lexer);
                            state.advanced_once = true;
                        } else {
                            bool was_space = !state.in_single_quote && iswspace(lexer->lookahead);
                            if (was_space && state.paren_depth == 0) {
                                lexer->mark_end(lexer);
                                lexer->result_symbol = REGEX_NO_SPACE;
                                return state.found_non_alnumdollarunderdash;
                            }
                            if (!iswalnum(lexer->lookahead) && lexer->lookahead != '$' && lexer->lookahead != '-' &&
                                lexer->lookahead != '_') {
                                state.found_non_alnumdollarunderdash = true;
                            }
                            advance(lexer);
                            state.advanced_once = true;
                        }
                    }
                }
            }

            lexer->result_symbol = valid_symbols[REGEX_NO_SLASH]   ? REGEX_NO_SLASH
                                   : valid_symbols[REGEX_NO_SPACE] ? REGEX_NO_SPACE
                                                                   : REGEX;
            // A pattern piece is never empty (the grammar repeats them).
            if ((valid_symbols[REGEX] || in_pattern) && !state.advanced_once) {
                return false;
            }
            return true;
        }
    }

extglob_pattern:
    if (valid_symbols[EXTGLOB_PATTERN] && !in_error_recovery(valid_symbols)) {
        // first skip ws, then check for ? * + @ !
        bool skipped_space = blank_skipped;
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
            skipped_space = true;
        }

        // Fork addition (fork.15): right after a quoted or expanded part of a
        // pattern, where no word can start, the rest of the pattern is read
        // whatever its first character (`*$t,x)`, `*${t}abc)`, `*$t\'*)`); the
        // checks below tell a pattern from a word.
        bool rest_of_pattern = !valid_symbols[TEST_OPERATOR] && !skipped_space && !lexer->eof(lexer) &&
                               lexer->lookahead != '"' && lexer->lookahead != '\'' && lexer->lookahead != '$' &&
                               lexer->lookahead != '`' && lexer->lookahead != '|' &&
                               lexer->lookahead != ')' && lexer->lookahead != ']' && lexer->lookahead != '}' &&
                               lexer->lookahead != ';' && lexer->lookahead != '&' && lexer->lookahead != '<' &&
                               lexer->lookahead != '>';

        // zsh: a pattern may start with a group (`(b|c)*`, `(#i)abc`); at the
        // start of a case item the `(` may be the item's own (CASE_ITEM_PAREN).
        bool item_start = valid_symbols[CASE_ITEM_PAREN];
        bool starts_with_group = lexer->lookahead == '(' && !item_start;

        // Fork addition (fork.14): the `]` closing a bracket expression right
        // after a quoted part (`["$chars"])`).
        if (rest_of_pattern || lexer->lookahead == '(' || lexer->lookahead == '<' || iswdigit(lexer->lookahead) ||
            lexer->lookahead == '^' || lexer->lookahead == '%' || lexer->lookahead == '?' || lexer->lookahead == '*' || lexer->lookahead == '+' ||
            lexer->lookahead == '@' || lexer->lookahead == '!' || lexer->lookahead == '-' || lexer->lookahead == ')' ||
            lexer->lookahead == '\\' || lexer->lookahead == '.' || lexer->lookahead == '[' ||
            (iswalpha(lexer->lookahead)) || (lexer->lookahead == ']' && !skipped_space)) {
            bool was_non_alpha = true;
            if (rest_of_pattern || starts_with_group) {
                goto pattern_rest;
            }
            // zsh: at the start of a case item a group followed by a blank is
            // the item's own parenthesis (`(a|b) cmd`, `((#i)x*) cmd`); one that
            // the pattern goes on after starts the pattern (`(a|b)*)`, `(#i)c*)`),
            // as zsh reads it.
            if (lexer->lookahead == '(') {
                advance(lexer);
                lexer->mark_end(lexer);
                uint32_t depth = 1;
                while (depth > 0) {
                    int32_t g = lexer->lookahead;
                    if (lexer->eof(lexer)) {
                        return false;
                    }
                    if (g == '\\') {
                        advance(lexer);
                        if (lexer->eof(lexer)) {
                            return false;
                        }
                    } else if (g == '(') {
                        depth++;
                    } else if (g == ')') {
                        depth--;
                    }
                    advance(lexer);
                }
                if (iswspace(lexer->lookahead) || lexer->eof(lexer)) {
                    lexer->result_symbol = CASE_ITEM_PAREN;
                    return true;
                }
                lexer->mark_end(lexer);
                scanner->last_glob_paren_depth = 0;
                was_non_alpha = true;
                goto pattern_rest;
            }
            // zsh: digits before a numeric range (`0.<2->.*`); other digits
            // are a word.
            if (iswdigit(lexer->lookahead)) {
                while (iswdigit(lexer->lookahead) || lexer->lookahead == '.') {
                    advance(lexer);
                }
                int32_t n = lexer->lookahead;
                if (n != '<' && n != '(' && n != '*' && n != '?' && n != '[' && n != ':') {
                    return false;
                }
                scanner->last_glob_paren_depth = 0;
                goto pattern_rest;
            }
            // zsh: a numeric range (`<->`, `<1-10>`) starts a pattern.
            if (lexer->lookahead == '<') {
                advance(lexer);
                if (!scan_number_range(lexer)) {
                    return false;
                }
                lexer->mark_end(lexer);
                if (iswspace(lexer->lookahead) || lexer->eof(lexer) ||
                    (lexer->lookahead == ')' && item_start)) {
                    lexer->result_symbol = EXTGLOB_PATTERN;
                    scanner->last_glob_paren_depth = 0;
                    return true;
                }
                goto pattern_rest;
            }
            if (lexer->lookahead == '\\') {
                advance(lexer);
                if ((iswspace(lexer->lookahead) || lexer->lookahead == '"') && lexer->lookahead != '\r' &&
                    lexer->lookahead != '\n') {
                    bool escaped_blank = lexer->lookahead != '"';
                    advance(lexer);
                    // Fork addition (fork.15): an escaped blank alone is a pattern
                    // too (`[[ $c == \  ]]`, `\ )` in a case).
                    if (escaped_blank &&
                        (iswspace(lexer->lookahead) || lexer->eof(lexer) || lexer->lookahead == ')')) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = EXTGLOB_PATTERN;
                        return true;
                    }
                } else {
                    return false;
                }
            }

            if (lexer->lookahead == ')' && scanner->last_glob_paren_depth == 0) {
                lexer->mark_end(lexer);
                advance(lexer);

                if (iswspace(lexer->lookahead)) {
                    return false;
                }
            }

            lexer->mark_end(lexer);
            was_non_alpha = !iswalpha(lexer->lookahead);
            if (lexer->lookahead != '[') {
                // no esac
                if (lexer->lookahead == 'e') {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == 's') {
                        advance(lexer);
                        if (lexer->lookahead == 'a') {
                            advance(lexer);
                            if (lexer->lookahead == 'c') {
                                advance(lexer);
                                if (iswspace(lexer->lookahead)) {
                                    return false;
                                }
                            }
                        }
                    }
                } else {
                    advance(lexer);
                }
            }

            // -\w is just a word, find something else special
            if (lexer->lookahead == '-') {
                lexer->mark_end(lexer);
                advance(lexer);
                while (iswalnum(lexer->lookahead)) {
                    advance(lexer);
                }

                if (lexer->lookahead == ')' || lexer->lookahead == '\\' || lexer->lookahead == '.') {
                    return false;
                }
                lexer->mark_end(lexer);
            }

            // case item -) or *)
            // Fork change (fork.15): whatever follows the `)` (`*)printf x;;`,
            // `*);;`); upstream read on into the item's command.
            if (lexer->lookahead == ')' && scanner->last_glob_paren_depth == 0) {
                lexer->mark_end(lexer);
                lexer->result_symbol = EXTGLOB_PATTERN;
                return was_non_alpha;
            }

            if (iswspace(lexer->lookahead)) {
                lexer->mark_end(lexer);
                lexer->result_symbol = EXTGLOB_PATTERN;
                scanner->last_glob_paren_depth = 0;
                return true;
            }

            if (lexer->lookahead == '$') {
                lexer->mark_end(lexer);
                advance(lexer);
                // Fork change (fork.15): also before `$name` (`*$sep*`), not only `${` / `$(`.
                if (starts_word_expansion(lexer->lookahead)) {
                    lexer->result_symbol = EXTGLOB_PATTERN;
                    return true;
                }
            }

            if (lexer->lookahead == '|') {
                lexer->mark_end(lexer);
                advance(lexer);
                lexer->result_symbol = EXTGLOB_PATTERN;
                return true;
            }

            // Fork change (fork.15): a single quote too, which ends the pattern
            // like a double quote (`]'('*` after `['<>']`).
            // zsh: any other character of a pattern too (`*.(a|b)`, `*:*:x`).
            if (!iswalnum(lexer->lookahead) && lexer->lookahead != '(' && lexer->lookahead != '"' &&
                lexer->lookahead != '<' && lexer->lookahead != '.' && lexer->lookahead != ':' &&
                lexer->lookahead != ',' && lexer->lookahead != '-' && lexer->lookahead != '+' &&
                lexer->lookahead != '=' && lexer->lookahead != '%' && lexer->lookahead != '@' &&
                lexer->lookahead != '^' && lexer->lookahead != '~' && lexer->lookahead != '#' &&
                lexer->lookahead != '\'' && lexer->lookahead != '[' && lexer->lookahead != '?' &&
                lexer->lookahead != '/' && lexer->lookahead != '\\' && lexer->lookahead != '_' &&
                lexer->lookahead != '*') {
                return false;
            }

        pattern_rest:;
            typedef struct {
                bool done;
                bool saw_non_alphadot;
                uint32_t paren_depth;
                uint32_t bracket_depth;
                uint32_t brace_depth;
            } State;

            State state = {false, was_non_alpha, scanner->last_glob_paren_depth, 0, 0};
            while (!state.done) {
                switch (lexer->lookahead) {
                    case '\0':
                        return false;
                    case '(':
                        state.paren_depth++;
                        break;
                    case '[':
                        state.bracket_depth++;
                        break;
                    case '{':
                        state.brace_depth++;
                        break;
                    case ')':
                        if (state.paren_depth == 0) {
                            state.done = true;
                        }
                        state.paren_depth--;
                        break;
                    case ']':
                        if (state.bracket_depth == 0) {
                            state.done = true;
                        }
                        state.bracket_depth--;
                        break;
                    case '}':
                        if (state.brace_depth == 0) {
                            state.done = true;
                        }
                        state.brace_depth--;
                        break;
                }

                if (lexer->lookahead == '|') {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    // Fork change (fork.15): outside an extglob group a bar ends the
                    // pattern even inside brackets or braces (`-[n|d]` is the case
                    // patterns `-[n` and `d]`), as it ends a word.
                    if (state.paren_depth == 0) {
                        lexer->result_symbol = EXTGLOB_PATTERN;
                        return true;
                    }
                    // Fork change (fork.15): the next character is counted like any
                    // other (`@(help|[h?])`); upstream read it without, so a `[`
                    // there was never closed and its `]` ended the pattern.
                    continue;
                }

                if (!state.done) {
                    bool was_space = iswspace(lexer->lookahead);
                    if (lexer->lookahead == '$') {
                        lexer->mark_end(lexer);
                        if (!iswalpha(lexer->lookahead) && lexer->lookahead != '.' && lexer->lookahead != '\\') {
                            state.saw_non_alphadot = true;
                        }
                        advance(lexer);
                        if (starts_word_expansion(lexer->lookahead)) {
                            lexer->result_symbol = EXTGLOB_PATTERN;
                            scanner->last_glob_paren_depth = state.paren_depth;
                            return state.saw_non_alphadot;
                        }
                    }
                    // Fork change (fork.14): inside an extglob group a blank or a
                    // line break does not end the pattern (`@(kvm|kmem|` newline
                    // `|data)` in `[[ ]]`).
                    if (was_space && state.paren_depth == 0) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = EXTGLOB_PATTERN;
                        scanner->last_glob_paren_depth = 0;
                        return state.saw_non_alphadot;
                    }
                    // Fork change: inside an extglob group a quoted part belongs to the
                    // pattern (`@("-e"|"--event")`); outside one, a single quote ends it
                    // like a double quote does (`?*' '?*`), so the string is parsed
                    // after it (upstream swallowed the opening single quote).
                    if ((lexer->lookahead == '"' || lexer->lookahead == '\'') && state.paren_depth > 0) {
                        int32_t quote = lexer->lookahead;
                        advance(lexer);
                        while (lexer->lookahead != quote && !lexer->eof(lexer)) {
                            if (quote == '"' && lexer->lookahead == '\\') {
                                advance(lexer);
                            }
                            advance(lexer);
                        }
                        if (lexer->eof(lexer)) {
                            return false;
                        }
                        advance(lexer);
                        lexer->mark_end(lexer);
                        state.saw_non_alphadot = true;
                        continue;
                    }
                    if (lexer->lookahead == '"' || lexer->lookahead == '\'') {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = EXTGLOB_PATTERN;
                        scanner->last_glob_paren_depth = 0;
                        return state.saw_non_alphadot;
                    }
                    if (lexer->lookahead == '\\') {
                        if (!iswalpha(lexer->lookahead) && lexer->lookahead != '.' && lexer->lookahead != '\\') {
                            state.saw_non_alphadot = true;
                        }
                        advance(lexer);
                        // Fork change (fork.14): any escaped character is literal
                        // (`*\]`, `\[*`); upstream only kept blanks and quotes.
                        if (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
                            advance(lexer);
                        }
                    } else {
                        if (!iswalpha(lexer->lookahead) && lexer->lookahead != '.' && lexer->lookahead != '\\') {
                            state.saw_non_alphadot = true;
                        }
                        advance(lexer);
                    }
                    if (!was_space) {
                        lexer->mark_end(lexer);
                    }
                }
            }

            lexer->result_symbol = EXTGLOB_PATTERN;
            scanner->last_glob_paren_depth = 0;
            return state.saw_non_alphadot;
        }
        scanner->last_glob_paren_depth = 0;

        return false;
    }

expansion_word:
    // Fork change (fork.15): not in error recovery, like the other branches that
    // read ahead: there every position would read on to the next `}` or quote,
    // which made long invalid input quadratic (a run of NUL bytes).
    if (valid_symbols[EXPANSION_WORD] && !in_error_recovery(valid_symbols)) {
        bool advanced_once = expansion_word_advanced;
        bool advance_once_space = false;
        // Fork addition (fork.15): whether the word holds a character that is
        // literal only inside `${...}` (`<` `>` `;` `|` `&` `(` `)`); a quote then
        // ends the word here (`${v:-a&"b"}`, `${r//x/"$P"&"$S"}`), as a plain
        // word token cannot read it.
        bool literal_operator = expansion_word_advanced;
        for (;;) {
            // Fork addition (fork.15): an escaped character belongs to the word, a
            // `}` or quote included (`${v:-{\}}` is `{}`).
            if (lexer->lookahead == '\\') {
                advance(lexer);
                if (lexer->eof(lexer)) {
                    return false;
                }
                advance(lexer);
                advanced_once = true;
                continue;
            }
            if (lexer->lookahead == '\"' || lexer->lookahead == '\'') {
                if (literal_operator) {
                    lexer->mark_end(lexer);
                    lexer->result_symbol = EXPANSION_WORD;
                    return true;
                }
                return false;
            }
            // Fork addition: a backtick command substitution is not part of the word.
            if (lexer->lookahead == '`' && !advanced_once && !advance_once_space) {
                return false;
            }
            if (lexer->lookahead == '$') {
                lexer->mark_end(lexer);
                advance(lexer);
                // Fork change (fork.15): also before `$_x`, `$@`, `$#`, ... (`${v:-$_x}`).
                if (starts_word_expansion(lexer->lookahead)) {
                    lexer->result_symbol = EXPANSION_WORD;
                    return advanced_once;
                }
                advanced_once = true;
            }

            if (lexer->lookahead == '}') {
                lexer->mark_end(lexer);
                lexer->result_symbol = EXPANSION_WORD;
                return advanced_once || advance_once_space;
            }

            if (lexer->lookahead == '(' && !(advanced_once || advance_once_space)) {
                lexer->mark_end(lexer);
                advance(lexer);
                while (lexer->lookahead != ')' && lexer->lookahead != '}' && !lexer->eof(lexer)) {
                    // if we find a $( or ${ assume this is valid and is
                    // a garbage concatenation of some weird word + an
                    // expansion
                    // I wonder where this can fail
                    if (lexer->lookahead == '$') {
                        lexer->mark_end(lexer);
                        advance(lexer);
                        if (starts_word_expansion(lexer->lookahead)) {
                            lexer->result_symbol = EXPANSION_WORD;
                            return advanced_once;
                        }
                        advanced_once = true;
                    } else {
                        advanced_once = advanced_once || !iswspace(lexer->lookahead);
                        advance_once_space = advance_once_space || iswspace(lexer->lookahead);
                        advance(lexer);
                    }
                }
                lexer->mark_end(lexer);
                if (lexer->lookahead == ')') {
                    advanced_once = true;
                    advance(lexer);
                    lexer->mark_end(lexer);
                    if (lexer->lookahead == '}') {
                        return false;
                    }
                } else if (lexer->lookahead == '}') {
                    // Fork addition (fork.15): a `(` that no `)` closes before the
                    // end of the expansion is text (`${v-(}`); upstream looked for
                    // the `)` past the `}` and left the `(` to the grammar, which
                    // read the start of an array.
                    advanced_once = true;
                    literal_operator = true;
                    continue;
                } else {
                    return false;
                }
            }

            if (lexer->lookahead == '\'') {
                return false;
            }

            if (lexer->eof(lexer)) {
                return false;
            }
            // Fork addition (fork.15): `<(` and `>(` start a process substitution,
            // as in a word (`${a:+--arg <(cmd)}`); the word ends before it.
            if (lexer->lookahead == '<' || lexer->lookahead == '>') {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '(') {
                    lexer->result_symbol = EXPANSION_WORD;
                    return advanced_once || advance_once_space;
                }
                literal_operator = true;
                advanced_once = true;
                continue;
            }
            literal_operator = literal_operator || lexer->lookahead == '<' || lexer->lookahead == '>' ||
                               lexer->lookahead == ';' || lexer->lookahead == '|' || lexer->lookahead == '&' ||
                               lexer->lookahead == '(' || lexer->lookahead == ')';
            advanced_once = advanced_once || !iswspace(lexer->lookahead);
            advance_once_space = advance_once_space || iswspace(lexer->lookahead);
            advance(lexer);
        }
    }

brace_start:
    if ((valid_symbols[BRACE_START] || valid_symbols[FILE_DESCRIPTOR]) && !in_error_recovery(valid_symbols)) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }

        if (lexer->lookahead != '{') {
            return false;
        }

        advance(lexer);
        lexer->mark_end(lexer);

        // Fork addition (fork.15): `{name}>file`, `{name[i]}<&-`: a redirection
        // that keeps its file descriptor in a variable. Upstream read the
        // `{name}` as an argument.
        if (valid_symbols[FILE_DESCRIPTOR] && (iswalpha(lexer->lookahead) || lexer->lookahead == '_')) {
            uint32_t length = 0;
            while (iswalnum(lexer->lookahead) || lexer->lookahead == '_') {
                advance(lexer);
                length++;
            }
            // zsh: a letter range (`{a..e}`).
            if (length == 1 && lexer->lookahead == '.' && valid_symbols[BRACE_START]) {
                return scan_brace_range(lexer, true);
            }
            if (lexer->lookahead == '[') {
                advance(lexer);
                while (!lexer->eof(lexer) && lexer->lookahead != ']' && !iswspace(lexer->lookahead)) {
                    advance(lexer);
                }
                if (lexer->lookahead != ']') {
                    return false;
                }
                advance(lexer);
            }
            if (lexer->lookahead != '}') {
                return false;
            }
            advance(lexer);
            if (lexer->lookahead == '<' || lexer->lookahead == '>') {
                lexer->mark_end(lexer);
                lexer->result_symbol = FILE_DESCRIPTOR;
                return true;
            }
            return false;
        }
        if (!valid_symbols[BRACE_START]) {
            return false;
        }

        return scan_brace_range(lexer, false);
    }

    return false;
}

void *tree_sitter_zsh_external_scanner_create() {
    Scanner *scanner = calloc(1, sizeof(Scanner));
    array_init(&scanner->heredocs);
    return scanner;
}

bool tree_sitter_zsh_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    // Fork addition (fork.21): right after the end of a here-document whose
    // line ended in `&`, a zero-width token ends the statement that the `&`
    // ended (`asynchronous_command`). The state of the end token is kept until
    // the next token of the scanner, hence the column check.
    if (scanner->heredoc_background_pending) {
        scanner->heredoc_background_pending = false;
        if (valid_symbols[HEREDOC_BACKGROUND_END] && !in_error_recovery(valid_symbols) &&
            lexer->get_column(lexer) == scanner->heredoc_background_column) {
            lexer->mark_end(lexer);
            lexer->result_symbol = HEREDOC_BACKGROUND_END;
            return true;
        }
    }
    // zsh: the end of the body of a short form (`for x (a b) print $x`, `if [[ a
    // ]] print b`, `repeat 3 print`; zshmisc, ALTERNATE FORMS FOR COMPLEX
    // COMMANDS). The body is one sublist, so it ends before what ends a
    // sublist: `;`, a newline, `&` (also `&|` / `&!`, not `&&` or `&>`), `)`, a
    // `}` that is a word of its own, a backtick that closes a substitution, a
    // comment and the end of the input (a here-document body ends before a
    // newline). A zero-width token, after the blanks.
    bool blanks_skipped = false;
    if (valid_symbols[SHORT_BODY_END] && !in_error_recovery(valid_symbols)) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            skip(lexer);
            blanks_skipped = true;
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = SHORT_BODY_END;
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == '\n' || c == '\r' || c == ';' || c == ')' || (c == '#' && blanks_skipped) ||
            (c == '`' && scanner->backtick_depth > 0)) {
            return true;
        }
        // No other token of this scanner starts with `&` or `}` where a short
        // body may end, so a failed look-ahead ends the scan.
        if (c == '&') {
            advance(lexer);
            return lexer->lookahead != '&' && lexer->lookahead != '>';
        }
        if (c == '}') {
            advance(lexer);
            c = lexer->lookahead;
            return lexer->eof(lexer) || iswspace(c) || c == ';' || c == '&' || c == '|' || c == ')' || c == '}';
        }
    }
    return scan(scanner, lexer, valid_symbols, blanks_skipped);
}

unsigned tree_sitter_zsh_external_scanner_serialize(void *payload, char *state) {
    Scanner *scanner = (Scanner *)payload;
    return serialize(scanner, state);
}

void tree_sitter_zsh_external_scanner_deserialize(void *payload, const char *state, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    deserialize(scanner, state, length);
}

void tree_sitter_zsh_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    for (size_t i = 0; i < scanner->heredocs.size; i++) {
        Heredoc *heredoc = array_get(&scanner->heredocs, i);
        array_delete(&heredoc->current_leading_word);
        array_delete(&heredoc->delimiter);
    }
    array_delete(&scanner->heredocs);
    free(scanner);
}
