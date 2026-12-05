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
    LINE_CONTINUATION_AT_EOF,
    DOLLAR_PAREN_SUBSHELL,
    PAREN_SUBSHELL,
};

typedef Array(char) String;

typedef struct {
    bool is_raw;
    bool started;
    bool allows_indent;
    // Fork addition: how many here-document bodies were in progress when this one
    // was opened (see `current_heredoc`).
    uint8_t depth;
    String delimiter;
    String current_leading_word;
} Heredoc;

#define heredoc_new()                                                                                                  \
    {                                                                                                                  \
        .is_raw = false,                                                                                               \
        .started = false,                                                                                              \
        .allows_indent = false,                                                                                        \
        .depth = 0,                                                                                                    \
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
    array_delete(&heredoc->current_leading_word);
    array_delete(&heredoc->delimiter);
    array_erase(&scanner->heredocs, index);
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
    buffer[size++] = (char)scanner->heredocs.size;

    for (uint32_t i = 0; i < scanner->heredocs.size; i++) {
        Heredoc *heredoc = array_get(&scanner->heredocs, i);
        if (size + 4 + sizeof(uint32_t) + heredoc->delimiter.size >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
            return 0;
        }

        buffer[size++] = (char)heredoc->is_raw;
        buffer[size++] = (char)heredoc->started;
        buffer[size++] = (char)heredoc->allows_indent;
        buffer[size++] = (char)heredoc->depth;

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
        // In an assignment value (where an empty value is also valid) `$"..."` is a
        // translated string, not a `$` followed by a string.
        bool bare = !(c == '\"' && valid_symbols[EMPTY_VALUE]) &&
                    (iswspace(c) || lexer->eof(lexer) || c == '\"' ||
                     !(iswalnum(c) || c == '_' || c == '{' || c == '(' || c == '[' || c == '\'' || c == '*' ||
                       c == '@' || c == '#' || c == '?' || c == '$' || c == '!' || c == '-'));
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

static bool scan_heredoc_content(Scanner *scanner, TSLexer *lexer, enum TokenType middle_type,
                                 enum TokenType end_type) {
    bool did_advance = false;
    Heredoc *heredoc = current_heredoc(scanner);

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
                advance(lexer);
                advance(lexer);
                break;
            }

            case '$': {
                if (heredoc->is_raw) {
                    did_advance = true;
                    advance(lexer);
                    break;
                }
                if (did_advance) {
                    lexer->mark_end(lexer);
                    lexer->result_symbol = middle_type;
                    heredoc->started = true;
                    advance(lexer);
                    if (iswalpha(lexer->lookahead) || lexer->lookahead == '{' || lexer->lookahead == '(') {
                        return true;
                    }
                    break;
                }
                if (middle_type == HEREDOC_BODY_BEGINNING && lexer->get_column(lexer) == 0) {
                    lexer->result_symbol = middle_type;
                    heredoc->started = true;
                    return true;
                }
                return false;
            }

            case '\n': {
                if (!did_advance) {
                    skip(lexer);
                } else {
                    advance(lexer);
                }
                did_advance = true;
                if (heredoc->allows_indent) {
                    while (iswspace(lexer->lookahead)) {
                        advance(lexer);
                    }
                }
                lexer->result_symbol = heredoc->started ? middle_type : end_type;
                lexer->mark_end(lexer);
                if (scan_heredoc_end_identifier(heredoc, lexer)) {
                    if (lexer->result_symbol == HEREDOC_END) {
                        remove_current_heredoc(scanner);
                    }
                    return true;
                }
                break;
            }

            default: {
                if (lexer->get_column(lexer) == 0) {
                    // an alternative is to check the starting column of the
                    // heredoc body and track that statefully
                    while (iswspace(lexer->lookahead)) {
                        if (did_advance) {
                            advance(lexer);
                        } else {
                            skip(lexer);
                        }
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
                }
                did_advance = true;
                advance(lexer);
                break;
            }
        }
    }
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    // Set when an expansion operand that began with word characters goes on with
    // characters a plain word cannot hold (see `expansion_word`).
    bool expansion_word_advanced = false;

    // Fork change: inside a subscript, right after a `$` (a variable name may
    // follow), a name is not a concatenation: in `${a[$i,$j]}` the `$` before `j`
    // would otherwise end the subscript's concatenation as a literal `$`.
    bool name_follows_dollar = valid_symbols[VARIABLE_NAME] && valid_symbols[CONCAT] &&
                               valid_symbols[CLOSING_BRACKET] &&
                               (iswalpha(lexer->lookahead) || lexer->lookahead == '_');

    if (valid_symbols[CONCAT] && !in_error_recovery(valid_symbols) && !name_follows_dollar) {
        // Fork addition: inside a `${...}` operand, `<` `>` `;` `|` `&` `(` `)` are
        // literal characters, so they continue the operand (`${x//a/<b>${y}<c>}`).
        if ((valid_symbols[EXPANSION_WORD] || valid_symbols[CLOSING_BRACE]) &&
            (lexer->lookahead == '<' || lexer->lookahead == '>' || lexer->lookahead == ';' ||
             lexer->lookahead == '|' || lexer->lookahead == '&' || lexer->lookahead == '(' ||
             lexer->lookahead == ')')) {
            lexer->result_symbol = CONCAT;
            return true;
        }
        if (!(lexer->lookahead == 0 || iswspace(lexer->lookahead) || lexer->lookahead == '>' ||
              lexer->lookahead == '<' || lexer->lookahead == ')' || lexer->lookahead == '(' ||
              lexer->lookahead == ';' || lexer->lookahead == '&' || lexer->lookahead == '|' ||
              (lexer->lookahead == '}' && valid_symbols[CLOSING_BRACE]) ||
              (lexer->lookahead == ']' && valid_symbols[CLOSING_BRACKET]))) {
            lexer->result_symbol = CONCAT;
            // So for a`b`, we want to return a concat. We check if the
            // 2nd backtick has whitespace after it, and if it does we
            // return concat.
            if (lexer->lookahead == '`') {
                lexer->mark_end(lexer);
                advance(lexer);
                while (lexer->lookahead != '`' && !lexer->eof(lexer)) {
                    // Fork change (fork.14): an escaped backtick (`\``) delimits
                    // nothing; upstream took it for the end of a substitution
                    // concatenated here (`x=`a`` then `echo \`` on a later line).
                    if (lexer->lookahead == '\\') {
                        advance(lexer);
                        if (lexer->eof(lexer)) {
                            break;
                        }
                    }
                    advance(lexer);
                }
                if (lexer->eof(lexer)) {
                    return false;
                }
                if (lexer->lookahead == '`') {
                    advance(lexer);
                }
                return iswspace(lexer->lookahead) || lexer->eof(lexer);
            }
            // strings w/ expansions that contains escaped quotes or
            // backslashes need this to return a concat
            if (lexer->lookahead == '\\') {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '"' || lexer->lookahead == '\'' || lexer->lookahead == '\\') {
                    return true;
                }
                // Fork change: any escaped non-space character continues the word
                // (`$dir/$a\,$b`, `${v:-$host\:8081}`).
                if (!lexer->eof(lexer) && !iswspace(lexer->lookahead)) {
                    return true;
                }
                if (lexer->eof(lexer)) {
                    return false;
                }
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

    if ((valid_symbols[HEREDOC_BODY_BEGINNING] || valid_symbols[SIMPLE_HEREDOC_BODY]) && scanner->heredocs.size > 0 &&
        !current_heredoc(scanner)->started && !in_error_recovery(valid_symbols)) {
        return scan_heredoc_content(scanner, lexer, HEREDOC_BODY_BEGINNING, SIMPLE_HEREDOC_BODY);
    }

    if (valid_symbols[HEREDOC_END] && scanner->heredocs.size > 0) {
        Heredoc *heredoc = current_heredoc(scanner);
        if (scan_heredoc_end_identifier(heredoc, lexer)) {
            remove_current_heredoc(scanner);
            lexer->result_symbol = HEREDOC_END;
            return true;
        }
        // Fork addition (fork.14): a here-document left open at the end of the
        // input ends there (bash warns "delimited by end-of-file" and runs it).
        if (lexer->eof(lexer) && !in_error_recovery(valid_symbols)) {
            remove_current_heredoc(scanner);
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
            // (see LINE_CONTINUATION_AT_EOF below).
            if (lexer->eof(lexer) && valid_symbols[LINE_CONTINUATION_AT_EOF]) {
                lexer->mark_end(lexer);
                lexer->result_symbol = LINE_CONTINUATION_AT_EOF;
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
                    if (lexer->eof(lexer) && valid_symbols[LINE_CONTINUATION_AT_EOF]) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = LINE_CONTINUATION_AT_EOF;
                        return true;
                    }
                } else {
                    if (lexer->lookahead == '\\' && valid_symbols[EXPANSION_WORD]) {
                        goto expansion_word;
                    }
                    return false;
                }
            } else {
                break;
            }
        }

        // no '*', '@', '?', '-', '$', '0', '_'
        if (!valid_symbols[EXPANSION_WORD] &&
            (lexer->lookahead == '*' || lexer->lookahead == '@' || lexer->lookahead == '?' || lexer->lookahead == '-' ||
             lexer->lookahead == '0' || lexer->lookahead == '_')) {
            lexer->mark_end(lexer);
            advance(lexer);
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
            if (lexer->lookahead == '<') {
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
                return true;
            }
            return false;
        }

        bool is_number = true;
        if (iswdigit(lexer->lookahead)) {
            advance(lexer);
        } else if (iswalpha(lexer->lookahead) || lexer->lookahead == '_') {
            is_number = false;
            advance(lexer);
        } else {
            if (lexer->lookahead == '{') {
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

        if (valid_symbols[VARIABLE_NAME]) {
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
            // `kube::log::status`), never a variable followed by `:`.
            if (lexer->lookahead == ':' && !valid_symbols[CLOSING_BRACE] && !valid_symbols[OPENING_PAREN]) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == ':') {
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
                (lexer->lookahead == '#' && !is_number) ||
                (lexer->lookahead == '@' &&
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
        if (valid_symbols[REGEX] || valid_symbols[REGEX_NO_SPACE]) {
            while (iswspace(lexer->lookahead)) {
                skip(lexer);
            }
        }

        // Fork addition (fork.14): a `=~` pattern that starts with a quoted
        // part followed by a group (`=~ "v "([0-9.]+)`) is one regex; a lone
        // quoted string stays a `string`.
        bool quoted_prefix = false;
        if (lexer->lookahead == '"' && valid_symbols[REGEX_NO_SPACE] && !valid_symbols[REGEX] &&
            !valid_symbols[REGEX_NO_SLASH]) {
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

        if ((lexer->lookahead != '"' && lexer->lookahead != '\'') ||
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

            if (lexer->lookahead == '$' && valid_symbols[REGEX_NO_SLASH]) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '(') {
                    return false;
                }
            }

            lexer->mark_end(lexer);

            State state = {false, quoted_prefix, quoted_prefix, false, false, false, 0, 0, 0, 0};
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
                if (state.in_single_quote) {
                    if (lexer->lookahead == '\'') {
                        state.in_single_quote = false;
                        advance(lexer);
                        lexer->mark_end(lexer);
                    }
                }
                switch (lexer->lookahead) {
                    case '\\':
                        state.last_was_escape = true;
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
                        if (state.brace_depth == 0) {
                            state.done = true;
                        }
                        state.brace_depth--;
                        state.last_was_escape = false;
                        break;
                    case '\'':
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
                        if (!was_space || state.paren_depth > 0) {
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
                            if (!lexer->eof(lexer) && lexer->lookahead != '[' && lexer->lookahead != '/') {
                                advance(lexer);
                                lexer->mark_end(lexer);
                            }
                        } else {
                            bool was_space = !state.in_single_quote && iswspace(lexer->lookahead);
                            advance(lexer);
                            state.advanced_once = true;
                            if (!was_space) {
                                lexer->mark_end(lexer);
                            }
                        }
                    } else if (valid_symbols[REGEX_NO_SPACE]) {
                        if (lexer->lookahead == '\\') {
                            state.found_non_alnumdollarunderdash = true;
                            bool at_start = !state.advanced_once;
                            advance(lexer);
                            state.advanced_once = true;
                            // Fork change (fork.14): a line continuation before the
                            // pattern (`[[ $r =~ \` newline `"text" ]]`) is not part
                            // of it; leave it to the extras.
                            if (at_start && (lexer->lookahead == '\n' || lexer->lookahead == '\r')) {
                                return false;
                            }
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
            if (valid_symbols[REGEX] && !state.advanced_once) {
                return false;
            }
            return true;
        }
    }

extglob_pattern:
    if (valid_symbols[EXTGLOB_PATTERN] && !in_error_recovery(valid_symbols)) {
        // first skip ws, then check for ? * + @ !
        bool skipped_space = false;
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
            skipped_space = true;
        }

        // Fork addition (fork.14): the `]` closing a bracket expression right
        // after a quoted part (`["$chars"])`).
        if (lexer->lookahead == '?' || lexer->lookahead == '*' || lexer->lookahead == '+' || lexer->lookahead == '@' ||
            lexer->lookahead == '!' || lexer->lookahead == '-' || lexer->lookahead == ')' || lexer->lookahead == '\\' ||
            lexer->lookahead == '.' || lexer->lookahead == '[' || (iswalpha(lexer->lookahead)) ||
            (lexer->lookahead == ']' && !skipped_space)) {
            if (lexer->lookahead == '\\') {
                advance(lexer);
                if ((iswspace(lexer->lookahead) || lexer->lookahead == '"') && lexer->lookahead != '\r' &&
                    lexer->lookahead != '\n') {
                    advance(lexer);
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
            bool was_non_alpha = !iswalpha(lexer->lookahead);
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
            if (lexer->lookahead == ')' && scanner->last_glob_paren_depth == 0) {
                lexer->mark_end(lexer);
                advance(lexer);
                if (iswspace(lexer->lookahead)) {
                    lexer->result_symbol = EXTGLOB_PATTERN;
                    return was_non_alpha;
                }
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
                if (lexer->lookahead == '{' || lexer->lookahead == '(') {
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

            if (!iswalnum(lexer->lookahead) && lexer->lookahead != '(' && lexer->lookahead != '"' &&
                lexer->lookahead != '[' && lexer->lookahead != '?' && lexer->lookahead != '/' &&
                lexer->lookahead != '\\' && lexer->lookahead != '_' && lexer->lookahead != '*') {
                return false;
            }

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
                    if (state.paren_depth == 0 && state.bracket_depth == 0 && state.brace_depth == 0) {
                        lexer->result_symbol = EXTGLOB_PATTERN;
                        return true;
                    }
                }

                if (!state.done) {
                    bool was_space = iswspace(lexer->lookahead);
                    if (lexer->lookahead == '$') {
                        lexer->mark_end(lexer);
                        if (!iswalpha(lexer->lookahead) && lexer->lookahead != '.' && lexer->lookahead != '\\') {
                            state.saw_non_alphadot = true;
                        }
                        advance(lexer);
                        if (lexer->lookahead == '(' || lexer->lookahead == '{') {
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
    if (valid_symbols[EXPANSION_WORD]) {
        bool advanced_once = expansion_word_advanced;
        bool advance_once_space = false;
        for (;;) {
            if (lexer->lookahead == '\"') {
                return false;
            }
            // Fork addition: a backtick command substitution is not part of the word.
            if (lexer->lookahead == '`' && !advanced_once && !advance_once_space) {
                return false;
            }
            if (lexer->lookahead == '$') {
                lexer->mark_end(lexer);
                advance(lexer);
                if (lexer->lookahead == '{' || lexer->lookahead == '(' || lexer->lookahead == '\'' ||
                    iswalnum(lexer->lookahead)) {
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
                while (lexer->lookahead != ')' && !lexer->eof(lexer)) {
                    // if we find a $( or ${ assume this is valid and is
                    // a garbage concatenation of some weird word + an
                    // expansion
                    // I wonder where this can fail
                    if (lexer->lookahead == '$') {
                        lexer->mark_end(lexer);
                        advance(lexer);
                        if (lexer->lookahead == '{' || lexer->lookahead == '(' || lexer->lookahead == '\'' ||
                            iswalnum(lexer->lookahead)) {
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
            advanced_once = advanced_once || !iswspace(lexer->lookahead);
            advance_once_space = advance_once_space || iswspace(lexer->lookahead);
            advance(lexer);
        }
    }

brace_start:
    if (valid_symbols[BRACE_START] && !in_error_recovery(valid_symbols)) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }

        if (lexer->lookahead != '{') {
            return false;
        }

        advance(lexer);
        lexer->mark_end(lexer);

        while (isdigit(lexer->lookahead)) {
            advance(lexer);
        }

        if (lexer->lookahead != '.') {
            return false;
        }
        advance(lexer);

        if (lexer->lookahead != '.') {
            return false;
        }
        advance(lexer);

        while (isdigit(lexer->lookahead)) {
            advance(lexer);
        }

        if (lexer->lookahead != '}') {
            return false;
        }

        lexer->result_symbol = BRACE_START;
        return true;
    }

    return false;
}

void *tree_sitter_bash_external_scanner_create() {
    Scanner *scanner = calloc(1, sizeof(Scanner));
    array_init(&scanner->heredocs);
    return scanner;
}

bool tree_sitter_bash_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;
    return scan(scanner, lexer, valid_symbols);
}

unsigned tree_sitter_bash_external_scanner_serialize(void *payload, char *state) {
    Scanner *scanner = (Scanner *)payload;
    return serialize(scanner, state);
}

void tree_sitter_bash_external_scanner_deserialize(void *payload, const char *state, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    deserialize(scanner, state, length);
}

void tree_sitter_bash_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    for (size_t i = 0; i < scanner->heredocs.size; i++) {
        Heredoc *heredoc = array_get(&scanner->heredocs, i);
        array_delete(&heredoc->current_leading_word);
        array_delete(&heredoc->delimiter);
    }
    array_delete(&scanner->heredocs);
    free(scanner);
}
