#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum TokenType {
    NEWLINE,
    INDENT,
    DEDENT,
    STRING_START,
    STRING_CONTENT,
    ESCAPE_INTERPOLATION,
    STRING_END,
    COMMENT,
    // Fork fix (fork.15): named in the order of `externals` (`]`, `)`, `}`).
    // Upstream called the first two CLOSE_PAREN and CLOSE_BRACKET, which did
    // not matter while they were only tested together.
    CLOSE_BRACKET,
    CLOSE_PAREN,
    CLOSE_BRACE,
    EXCEPT,
    // Fork addition: never valid in the grammar (see the dedent check below).
    DEDENT_MISMATCH,
    // Fork addition: never returned (a node-types.json compatibility shim).
    NODE_TYPES_COMPAT,
    // Fork addition (fork.15): the `:` that starts a format specifier.
    FORMAT_SPEC_COLON,
    // Fork addition (fork.15): brackets, counted by the scanner.
    OPEN_PAREN,
    OPEN_BRACKET,
    OPEN_BRACE,
};

typedef enum {
    SingleQuote = 1 << 0,
    DoubleQuote = 1 << 1,
    BackQuote = 1 << 2,
    Raw = 1 << 3,
    Format = 1 << 4,
    Triple = 1 << 5,
    Bytes = 1 << 6,
} Flags;

typedef struct {
    char flags;
} Delimiter;

static inline Delimiter new_delimiter() { return (Delimiter){0}; }

static inline bool is_format(Delimiter *delimiter) { return delimiter->flags & Format; }

static inline bool is_raw(Delimiter *delimiter) { return delimiter->flags & Raw; }

static inline bool is_triple(Delimiter *delimiter) { return delimiter->flags & Triple; }

static inline bool is_bytes(Delimiter *delimiter) { return delimiter->flags & Bytes; }

static inline int32_t end_character(Delimiter *delimiter) {
    if (delimiter->flags & SingleQuote) {
        return '\'';
    }
    if (delimiter->flags & DoubleQuote) {
        return '"';
    }
    if (delimiter->flags & BackQuote) {
        return '`';
    }
    return 0;
}

static inline void set_format(Delimiter *delimiter) { delimiter->flags |= Format; }

static inline void set_raw(Delimiter *delimiter) { delimiter->flags |= Raw; }

static inline void set_triple(Delimiter *delimiter) { delimiter->flags |= Triple; }

static inline void set_bytes(Delimiter *delimiter) { delimiter->flags |= Bytes; }

static inline void set_end_character(Delimiter *delimiter, int32_t character) {
    switch (character) {
        case '\'':
            delimiter->flags |= SingleQuote;
            break;
        case '"':
            delimiter->flags |= DoubleQuote;
            break;
        case '`':
            delimiter->flags |= BackQuote;
            break;
        default:
            assert(false);
    }
}

typedef struct {
    Array(uint16_t) indents;
    Array(Delimiter) delimiters;
    bool inside_interpolated_string;
    // Fork addition (fork.15): open brackets in the current logical line.
    uint16_t bracket_depth;
} Scanner;

// Fork fix (fork.15): true while any open string is an f-string or a
// t-string, so a replacement field that spans lines never gets a DEDENT.
// Upstream set the flag from the one string just opened or closed: a nested
// string (`f"""{f"a" +` on one line, an under-indented line after it) cleared
// it while the outer f-string was still open.
static inline bool inside_format_string(Scanner *scanner) {
    for (uint32_t i = 0; i < scanner->delimiters.size; i++) {
        if (is_format(array_get(&scanner->delimiters, i))) {
            return true;
        }
    }
    return false;
}

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// Fork addition (fork.15): returns a bracket the parser expects and keeps
// count of the open ones.
static bool scan_bracket(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    enum TokenType symbol;
    switch (lexer->lookahead) {
        case '(':
            symbol = OPEN_PAREN;
            break;
        case '[':
            symbol = OPEN_BRACKET;
            break;
        case '{':
            symbol = OPEN_BRACE;
            break;
        case ')':
            symbol = CLOSE_PAREN;
            break;
        case ']':
            symbol = CLOSE_BRACKET;
            break;
        case '}':
            symbol = CLOSE_BRACE;
            break;
        default:
            return false;
    }
    if (!valid_symbols[symbol]) {
        return false;
    }
    advance(lexer);
    lexer->mark_end(lexer);
    lexer->result_symbol = symbol;
    if (symbol == OPEN_PAREN || symbol == OPEN_BRACKET || symbol == OPEN_BRACE) {
        if (scanner->bracket_depth < UINT16_MAX) {
            scanner->bracket_depth++;
        }
    } else if (scanner->bracket_depth > 0) {
        scanner->bracket_depth--;
    }
    return true;
}

bool tree_sitter_python_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    bool error_recovery_mode = valid_symbols[STRING_CONTENT] && valid_symbols[INDENT];
    bool within_brackets = valid_symbols[CLOSE_BRACE] || valid_symbols[CLOSE_PAREN] || valid_symbols[CLOSE_BRACKET];

    // Fork fix (fork.15): the parser expects this token only where the
    // expression of a replacement field may end, so a `:` there starts the
    // format specifier, as in CPython, even when `=` follows (`f"{x:=10}"`).
    // A `:` inside brackets of the field (`{d[a:b]}`, `{(x:=1)}`) is left to
    // the internal lexer.
    if (valid_symbols[FORMAT_SPEC_COLON] && !error_recovery_mode) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\f' ||
               lexer->lookahead == '\r' || lexer->lookahead == '\n') {
            skip(lexer);
        }
        if (lexer->lookahead == ':') {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = FORMAT_SPEC_COLON;
            return true;
        }
    }

    bool advanced_once = false;
    if (valid_symbols[ESCAPE_INTERPOLATION] && scanner->delimiters.size > 0 &&
        (lexer->lookahead == '{' || lexer->lookahead == '}') && !error_recovery_mode) {
        Delimiter *delimiter = array_back(&scanner->delimiters);
        if (is_format(delimiter)) {
            lexer->mark_end(lexer);
            bool is_left_brace = lexer->lookahead == '{';
            advance(lexer);
            advanced_once = true;
            if ((lexer->lookahead == '{' && is_left_brace) || (lexer->lookahead == '}' && !is_left_brace)) {
                advance(lexer);
                lexer->mark_end(lexer);
                lexer->result_symbol = ESCAPE_INTERPOLATION;
                return true;
            }
            // A single brace opens or closes a replacement field.
            if (valid_symbols[is_left_brace ? OPEN_BRACE : CLOSE_BRACE]) {
                lexer->mark_end(lexer);
                lexer->result_symbol = is_left_brace ? OPEN_BRACE : CLOSE_BRACE;
                if (is_left_brace) {
                    if (scanner->bracket_depth < UINT16_MAX) {
                        scanner->bracket_depth++;
                    }
                } else if (scanner->bracket_depth > 0) {
                    scanner->bracket_depth--;
                }
                return true;
            }
            return false;
        }
    }

    if (valid_symbols[STRING_CONTENT] && scanner->delimiters.size > 0 && !error_recovery_mode) {
        Delimiter *delimiter = array_back(&scanner->delimiters);
        int32_t end_char = end_character(delimiter);
        bool has_content = advanced_once;
        while (lexer->lookahead) {
            if ((advanced_once || lexer->lookahead == '{' || lexer->lookahead == '}') && is_format(delimiter)) {
                lexer->mark_end(lexer);
                lexer->result_symbol = STRING_CONTENT;
                return has_content;
            }
            if (lexer->lookahead == '\\') {
                if (is_raw(delimiter)) {
                    // Step over the backslash.
                    advance(lexer);
                    // Step over any escaped quotes.
                    if (lexer->lookahead == end_character(delimiter) || lexer->lookahead == '\\') {
                        advance(lexer);
                    }
                    // Step over newlines
                    if (lexer->lookahead == '\r') {
                        advance(lexer);
                        if (lexer->lookahead == '\n') {
                            advance(lexer);
                        }
                    } else if (lexer->lookahead == '\n') {
                        advance(lexer);
                    }
                    continue;
                }
                if (is_bytes(delimiter)) {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == 'N' || lexer->lookahead == 'u' || lexer->lookahead == 'U') {
                        // In bytes string, \N{...}, \uXXXX and \UXXXXXXXX are
                        // not escape sequences
                        // https://docs.python.org/3/reference/lexical_analysis.html#string-and-bytes-literals
                        advance(lexer);
                    } else {
                        lexer->result_symbol = STRING_CONTENT;
                        return has_content;
                    }
                } else {
                    lexer->mark_end(lexer);
                    lexer->result_symbol = STRING_CONTENT;
                    return has_content;
                }
            } else if (lexer->lookahead == end_char) {
                if (is_triple(delimiter)) {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == end_char) {
                        advance(lexer);
                        if (lexer->lookahead == end_char) {
                            if (has_content) {
                                lexer->result_symbol = STRING_CONTENT;
                            } else {
                                advance(lexer);
                                lexer->mark_end(lexer);
                                array_pop(&scanner->delimiters);
                                lexer->result_symbol = STRING_END;
                                scanner->inside_interpolated_string = inside_format_string(scanner);
                            }
                            return true;
                        }
                        lexer->mark_end(lexer);
                        lexer->result_symbol = STRING_CONTENT;
                        return true;
                    }
                    lexer->mark_end(lexer);
                    lexer->result_symbol = STRING_CONTENT;
                    return true;
                }
                if (has_content) {
                    lexer->result_symbol = STRING_CONTENT;
                } else {
                    advance(lexer);
                    array_pop(&scanner->delimiters);
                    lexer->result_symbol = STRING_END;
                    scanner->inside_interpolated_string = inside_format_string(scanner);
                }
                lexer->mark_end(lexer);
                return true;

            } else if (lexer->lookahead == '\n' && has_content && !is_triple(delimiter)) {
                return false;
            }
            advance(lexer);
            has_content = true;
        }
    }

    lexer->mark_end(lexer);

    bool found_end_of_line = false;
    uint16_t indent_length = 0;
    int32_t first_comment_indent_length = -1;
    // Fork fix (fork.15): indentation split by backslash continuations is
    // measured as CPython's tokenizer does it: the column of the first
    // backslash that is not at column 0, else the column reached on the
    // continuation lines. Upstream always took the latter, so a block
    // `if x:` / `    \` / `        a` / `    \` / `b` had `a` and `b` at
    // different levels.
    uint16_t continuation_indent_length = 0;
    bool skipped_continuation = false;
    for (;;) {
        if (lexer->lookahead == '\n') {
            found_end_of_line = true;
            indent_length = 0;
            continuation_indent_length = 0;
            skip(lexer);
        } else if (lexer->lookahead == ' ') {
            indent_length++;
            skip(lexer);
        } else if (lexer->lookahead == '\r' || lexer->lookahead == '\f') {
            indent_length = 0;
            skip(lexer);
        } else if (lexer->lookahead == '\t') {
            indent_length += 8;
            skip(lexer);
        } else if (lexer->lookahead == '#' && (found_end_of_line || valid_symbols[INDENT] || valid_symbols[DEDENT] ||
                                               valid_symbols[NEWLINE] || valid_symbols[EXCEPT])) {
            // Fork change (fork.14): a whole-line comment is skipped also where
            // no INDENT/DEDENT/NEWLINE is expected (between a decorator and its
            // definition): its column used to be taken for the next line's
            // indentation, and a comment at column 0 there closed the block.
            // If we haven't found an EOL yet,
            // then this is a comment after an expression:
            //   foo = bar # comment
            // Just return, since we don't want to generate an indent/dedent
            // token.
            if (!found_end_of_line) {
                return false;
            }
            if (first_comment_indent_length == -1) {
                first_comment_indent_length = (int32_t)indent_length;
                // Fork fix (fork.29): where no INDENT or NEWLINE can be returned and the comment
                // is not to the left of the current block (so no DEDENT either), the outcome is
                // already known: nothing, and the comment is left to the lexer. Reading on through
                // the following comments to the next line of code, as fork.14 to fork.28 did here,
                // read a run of N whole-line comments again for each of them (N^2/2 lines: 5,000
                // comment lines at the top of a module took 2.9 s, 500 times upstream's time).
                if (!valid_symbols[INDENT] && !(valid_symbols[NEWLINE] && !error_recovery_mode) &&
                    (scanner->indents.size == 0 ||
                     first_comment_indent_length >= (int32_t)*array_back(&scanner->indents))) {
                    return false;
                }
            }
            while (lexer->lookahead && lexer->lookahead != '\n') {
                skip(lexer);
            }
            skip(lexer);
            indent_length = 0;
            continuation_indent_length = 0;
        } else if (lexer->lookahead == '\\') {
            skip(lexer);
            if (lexer->lookahead == '\r') {
                skip(lexer);
            }
            if (lexer->lookahead == '\n' || lexer->eof(lexer)) {
                skip(lexer);
                skipped_continuation = true;
                if (continuation_indent_length == 0) {
                    continuation_indent_length = indent_length;
                }
            } else {
                return false;
            }
        } else if (lexer->eof(lexer)) {
            indent_length = 0;
            found_end_of_line = true;
            break;
        } else {
            if (continuation_indent_length > 0) {
                indent_length = continuation_indent_length;
            }
            break;
        }
    }

    if (found_end_of_line) {
        if (scanner->indents.size > 0) {
            uint16_t current_indent_length = *array_back(&scanner->indents);

            if (valid_symbols[INDENT] && indent_length > current_indent_length) {
                array_push(&scanner->indents, indent_length);
                lexer->result_symbol = INDENT;
                if (!error_recovery_mode) {
                    scanner->bracket_depth = 0;
                }
                return true;
            }

            bool next_tok_is_string_start =
                lexer->lookahead == '\"' || lexer->lookahead == '\'' || lexer->lookahead == '`';

            // Fork change (fork.15): no dedent is returned between brackets,
            // where CPython joins lines (`(a +` / `b)` with `b` at a lower
            // column), except at the end of the file, which closes every
            // block (error recovery of an unclosed bracket).
            bool between_brackets = (within_brackets || scanner->bracket_depth > 0) && !lexer->eof(lexer);
            if ((valid_symbols[DEDENT] ||
                 (!valid_symbols[NEWLINE] && !(valid_symbols[STRING_START] && next_tok_is_string_start) &&
                  !between_brackets)) &&
                indent_length < current_indent_length && !scanner->inside_interpolated_string &&

                // Wait to create a dedent token until we've consumed any
                // comments
                // whose indentation matches the current block.
                first_comment_indent_length < (int32_t)current_indent_length) {
                // Fork change: a dedent to a column that matches no enclosing
                // level ("unindent does not match any outer indentation
                // level", CPython's IndentationError) is an error. The levels
                // deeper than the column close with DEDENTs as usual; the last
                // one, which the column falls short of, is kept and narrowed to
                // this column, and a token that no grammar rule accepts is
                // returned instead of its DEDENT. That token is empty and sits
                // at the start of the offending line, so error recovery wraps
                // only it in an ERROR node and the line goes on in the block it
                // is indented into.
                if (valid_symbols[DEDENT] && !error_recovery_mode && scanner->indents.size > 1 &&
                    indent_length > *array_get(&scanner->indents, scanner->indents.size - 2)) {
                    *array_back(&scanner->indents) = indent_length;
                    lexer->mark_end(lexer);
                    lexer->result_symbol = DEDENT_MISMATCH;
                    return true;
                }
                array_pop(&scanner->indents);
                lexer->result_symbol = DEDENT;
                if (valid_symbols[DEDENT] && !error_recovery_mode) {
                    scanner->bracket_depth = 0;
                }
                return true;
            }
        }

        if (valid_symbols[NEWLINE] && !error_recovery_mode) {
            lexer->result_symbol = NEWLINE;
            // A logical line ends only outside brackets.
            scanner->bracket_depth = 0;
            return true;
        }
    }

    // A token after a comment or a line continuation is left for the next
    // call, so that those extras keep their own nodes. Fork fix (fork.15):
    // upstream did so after a comment only, and a string after a line
    // continuation took the continuation into its leading whitespace.
    if (first_comment_indent_length != -1 || skipped_continuation) {
        return false;
    }

    if (scan_bracket(scanner, lexer, valid_symbols)) {
        return true;
    }

    if (valid_symbols[STRING_START]) {
        Delimiter delimiter = new_delimiter();

        bool has_flags = false;
        // Fork fix (fork.15): only the prefixes of some Python version start a
        // string: r, u, b, f, t, br, rb, fr, rf, tr, rt and Python 2's ur, in
        // any case. Others (`fb"x"`, `ft"x"`, `rr"x"`) are a name followed by
        // a string, a syntax error.
        int32_t prefix[3] = {0, 0, 0};
        uint8_t prefix_length = 0;
        while (lexer->lookahead) {
            if (lexer->lookahead == 'f' || lexer->lookahead == 'F' || lexer->lookahead == 't' ||
                lexer->lookahead == 'T') {
                set_format(&delimiter);
            } else if (lexer->lookahead == 'r' || lexer->lookahead == 'R') {
                set_raw(&delimiter);
            } else if (lexer->lookahead == 'b' || lexer->lookahead == 'B') {
                set_bytes(&delimiter);
            } else if (lexer->lookahead != 'u' && lexer->lookahead != 'U') {
                break;
            }
            if (prefix_length < 3) {
                prefix[prefix_length++] = lexer->lookahead | 0x20;
            }
            has_flags = true;
            advance(lexer);
        }
        if (prefix_length == 3 ||
            (prefix_length == 2 && !(prefix[1] == 'r' ? prefix[0] != 'r' : prefix[0] == 'r' && prefix[1] != 'u'))) {
            return false;
        }

        if (lexer->lookahead == '`') {
            set_end_character(&delimiter, '`');
            advance(lexer);
            lexer->mark_end(lexer);
        } else if (lexer->lookahead == '\'') {
            set_end_character(&delimiter, '\'');
            advance(lexer);
            lexer->mark_end(lexer);
            if (lexer->lookahead == '\'') {
                advance(lexer);
                if (lexer->lookahead == '\'') {
                    advance(lexer);
                    lexer->mark_end(lexer);
                    set_triple(&delimiter);
                }
            }
        } else if (lexer->lookahead == '"') {
            set_end_character(&delimiter, '"');
            advance(lexer);
            lexer->mark_end(lexer);
            if (lexer->lookahead == '"') {
                advance(lexer);
                if (lexer->lookahead == '"') {
                    advance(lexer);
                    lexer->mark_end(lexer);
                    set_triple(&delimiter);
                }
            }
        }

        if (end_character(&delimiter)) {
            array_push(&scanner->delimiters, delimiter);
            lexer->result_symbol = STRING_START;
            scanner->inside_interpolated_string = inside_format_string(scanner);
            return true;
        }
        if (has_flags) {
            return false;
        }
    }

    return false;
}

unsigned tree_sitter_python_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;

    size_t size = 0;

    buffer[size++] = (char)scanner->inside_interpolated_string;
    buffer[size++] = (char)(scanner->bracket_depth & 0xFF);
    buffer[size++] = (char)((scanner->bracket_depth >> 8) & 0xFF);

    size_t delimiter_count = scanner->delimiters.size;
    if (delimiter_count > UINT8_MAX) {
        delimiter_count = UINT8_MAX;
    }
    buffer[size++] = (char)delimiter_count;

    if (delimiter_count > 0) {
        memcpy(&buffer[size], scanner->delimiters.contents, delimiter_count);
    }
    size += delimiter_count;

    // Fork change: an entry is written only if both of its bytes fit. Upstream
    // tested `size < TREE_SITTER_SERIALIZATION_BUFFER_SIZE` before writing two
    // bytes: with an odd number of bytes before the stack (e.g. one open string
    // delimiter), the last entry ran one byte past the buffer.
    uint32_t iter = 1;
    for (; iter < scanner->indents.size && size + 2 <= TREE_SITTER_SERIALIZATION_BUFFER_SIZE; ++iter) {
        uint16_t indent_value = *array_get(&scanner->indents, iter);
        buffer[size++] = (char)(indent_value & 0xFF);
        buffer[size++] = (char)((indent_value >> 8) & 0xFF);
    }

    return size;
}

void tree_sitter_python_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;

    array_delete(&scanner->delimiters);
    array_delete(&scanner->indents);
    array_push(&scanner->indents, 0);
    scanner->inside_interpolated_string = false;
    scanner->bracket_depth = 0;

    if (length > 0) {
        size_t size = 0;

        scanner->inside_interpolated_string = (bool)buffer[size++];
        scanner->bracket_depth = (uint16_t)((unsigned char)buffer[size] | ((unsigned char)buffer[size + 1] << 8));
        size += 2;

        size_t delimiter_count = (uint8_t)buffer[size++];
        if (delimiter_count > 0) {
            array_reserve(&scanner->delimiters, delimiter_count);
            scanner->delimiters.size = delimiter_count;
            memcpy(scanner->delimiters.contents, &buffer[size], delimiter_count);
            size += delimiter_count;
        }

        for (; size + 1 < length; size += 2) {
            uint16_t indent_value = (unsigned char)buffer[size] | ((unsigned char)buffer[size + 1] << 8);
            array_push(&scanner->indents, indent_value);
        }
    }
}

void *tree_sitter_python_external_scanner_create() {
#if defined(__STDC_VERSION__) && (__STDC_VERSION__ >= 201112L)
    _Static_assert(sizeof(Delimiter) == sizeof(char), "");
#else
    assert(sizeof(Delimiter) == sizeof(char));
#endif
    Scanner *scanner = calloc(1, sizeof(Scanner));
    array_init(&scanner->indents);
    array_init(&scanner->delimiters);
    tree_sitter_python_external_scanner_deserialize(scanner, NULL, 0);
    return scanner;
}

void tree_sitter_python_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    array_delete(&scanner->indents);
    array_delete(&scanner->delimiters);
    free(scanner);
}
