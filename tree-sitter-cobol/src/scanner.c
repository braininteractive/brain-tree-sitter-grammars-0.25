#include <tree_sitter/parser.h>
#include <wctype.h>

enum TokenType {
    WHITE_SPACES,
    LINE_PREFIX_COMMENT,
    LINE_SUFFIX_COMMENT,
    LINE_COMMENT,
    COMMENT_ENTRY,
    multiline_string,
    EXEC_TEXT,
    POINT_DECIMAL,
    COMPILER_DIRECTIVE,
};

void *tree_sitter_COBOL_external_scanner_create() {
    return NULL;
}

static bool is_white_space(int c) {
    return iswspace(c) || c == ';' || c == ',';
}

// Read-only keyword table (fork: was a mutable, exported global). The paragraphs
// and divisions that end a comment entry (fork.15: "installation" was misspelt
// "installlation", so an INSTALLATION paragraph was read as comment text).
static const char *const any_content_keyword[] = {
    "author",
    "installation",
    "date-written",
    "date-compiled",
    "security",
    "identification division",
    "environment division",
    "data division",
    "procedure division",
};
static const int number_of_comment_entry_keywords =
    (int)(sizeof(any_content_keyword) / sizeof(any_content_keyword[0]));

// Reads the rest of a comment-entry line. True if the line starts the next
// paragraph or division instead: one of the keywords, starting in area A
// (columns 8-11) and followed by a period or a blank. Otherwise the text, from
// its first character to the end of the line or column 72, is read into the token.
// fork.15: a line that starts in area B (column 12 on) continues the comment
// entry, as comment-entries are written in area B and only area A starts a
// paragraph (it ended at a keyword anywhere on the line); the text was skipped,
// leaving an empty node at the end of the line.
static bool start_with_word( TSLexer *lexer, const char *const words[], int number_of_words) {
    while(lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, true);
    }

    bool continue_check[number_of_words];
    bool in_area_a = lexer->get_column(lexer) < 11;
    for(int i=0; i<number_of_words; ++i) {
        continue_check[i] = in_area_a;
    }

    for(int length = 0; ; ++length) {
        int32_t c = lexer->lookahead;
        bool at_end = lexer->get_column(lexer) >= 72 || c == '\n' || c == '\r' || lexer->eof(lexer);
        if(at_end) {
            return false;
        }

        // Only a keyword that still matches is read (fork: the pointer of a
        // keyword that had already failed was read past the end of its literal).
        for(int i=0; i<number_of_words; ++i) {
            if(!continue_check[i]) {
                continue;
            }
            unsigned char k = (unsigned char)words[i][length];
            if(k == 0) {
                if(c == '.' || c == ' ' || c == '\t') {
                    return true;
                }
                continue_check[i] = false;
            } else {
                continue_check[i] = c == (int32_t)towupper(k) || c == (int32_t)towlower(k);
            }
        }

        lexer->advance(lexer, false);
        if(c != ' ' && c != '\t') {
            lexer->mark_end(lexer);
        }
    }
}

static bool is_blank(int32_t c) {
    return c == ' ' || c == '\t';
}

static bool is_text_end(TSLexer *lexer) {
    return lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->eof(lexer) ||
           lexer->get_column(lexer) >= 72;
}

// fork.15: the text of one line of an EXEC block (`EXEC SQL ... END-EXEC`), from
// its first character to END-EXEC, the end of the line or column 72, whichever
// comes first. False when the line starts with END-EXEC, which is then lexed
// as the keyword. END-EXEC counts as a word of its own outside quotes.
static bool scan_exec_text(TSLexer *lexer) {
    static const char end_exec[] = "end-exec";
    while(is_blank(lexer->lookahead)) {
        lexer->advance(lexer, true);
    }
    bool has_text = false;
    bool word_start = true;
    int32_t quote = 0;
    while(!is_text_end(lexer)) {
        int32_t c = lexer->lookahead;
        if(quote == 0 && word_start && (c == 'e' || c == 'E')) {
            int i = 0;
            while(end_exec[i] != 0 && !is_text_end(lexer) &&
                  (int32_t)towlower(lexer->lookahead) == (int32_t)end_exec[i]) {
                lexer->advance(lexer, false);
                ++i;
            }
            if(end_exec[i] == 0 && (is_text_end(lexer) || is_blank(lexer->lookahead) || lexer->lookahead == '.')) {
                // the token ends at its last character, marked before END-EXEC
                if(!has_text) {
                    return false;
                }
                lexer->result_symbol = EXEC_TEXT;
                return true;
            }
            // a word that only starts like END-EXEC: text
            lexer->mark_end(lexer);
            has_text = true;
            word_start = false;
            continue;
        }
        if(quote == 0 && (c == '\'' || c == '"')) {
            quote = c;
        } else if(c == quote) {
            quote = 0;
        }
        lexer->advance(lexer, false);
        if(!is_blank(c)) {
            lexer->mark_end(lexer);
            has_text = true;
        }
        word_start = is_blank(c);
    }
    if(!has_text) {
        return false;
    }
    lexer->result_symbol = EXEC_TEXT;
    return true;
}

bool tree_sitter_COBOL_external_scanner_scan(void *payload, TSLexer *lexer,
                                            const bool *valid_symbols) {
    if(lexer->lookahead == 0) {
        return false;
    }

    // Inside an EXEC block (COMMENT_ENTRY is valid only in the identification
    // division, or in error recovery, where every symbol is), `,` and `;` are
    // text of the other language, not separators.
    bool in_exec = valid_symbols[EXEC_TEXT] && !valid_symbols[COMMENT_ENTRY];

    if(valid_symbols[WHITE_SPACES]) {
        if(in_exec ? iswspace(lexer->lookahead) : is_white_space(lexer->lookahead)) {
            while(in_exec ? iswspace(lexer->lookahead) : is_white_space(lexer->lookahead)) {
                lexer->advance(lexer, true);
            }
            lexer->result_symbol = WHITE_SPACES;
            lexer->mark_end(lexer);
            return true;
        }
    }

    if(valid_symbols[LINE_PREFIX_COMMENT] && lexer->get_column(lexer) <= 5) {
        // fork: stop at end of input (advance() is a no-op there, so a file
        // ending inside columns 1-6 looped forever).
        while(lexer->get_column(lexer) <= 5 && !lexer->eof(lexer)) {
            lexer->advance(lexer, true);
        }
        lexer->result_symbol = LINE_PREFIX_COMMENT;
        lexer->mark_end(lexer);
        return true;
    }

    if(valid_symbols[LINE_COMMENT]) {
        if(lexer->get_column(lexer) == 6) {
            // fork.15: a debugging line (`D` or `d` in the indicator area) is
            // compiled as a comment line unless the SOURCE-COMPUTER paragraph
            // says WITH DEBUGGING MODE (COBOL-85 debug module); its indicator
            // was read as a word.
            if(lexer->lookahead == '*' || lexer->lookahead == '/' ||
               lexer->lookahead == 'D' || lexer->lookahead == 'd') {
                // fork: the comment spans its text, from the indicator to column 72
                // (the text was skipped, leaving an empty token at the end of the line);
                // columns 73-80 are the identification area, read as a suffix comment.
                while(lexer->lookahead != '\n' && lexer->lookahead != '\r' && lexer->lookahead != 0 &&
                      lexer->get_column(lexer) < 72) {
                    lexer->advance(lexer, false);
                }
                lexer->result_symbol = LINE_COMMENT;
                lexer->mark_end(lexer);
                return true;
            } else {
                lexer->advance(lexer, true);
                lexer->mark_end(lexer);
                return false;
            }
        }
    }

    if(valid_symbols[LINE_SUFFIX_COMMENT]) {
        if(lexer->get_column(lexer) >= 72) {
            while(lexer->lookahead != '\n' && lexer->lookahead != 0) {
                lexer->advance(lexer, true);
            }
            lexer->result_symbol = LINE_SUFFIX_COMMENT;
            lexer->mark_end(lexer);
            return true;
        }
    }

    if(valid_symbols[COMMENT_ENTRY]) {
        if(!start_with_word(lexer, any_content_keyword, number_of_comment_entry_keywords)) {
            lexer->result_symbol = COMMENT_ENTRY;
            return true;
        } else {
            return false;
        }
    }

    // fork.15: a decimal literal that starts with its point (`.5`, `-.25`). A
    // point in column 72, the last of the program text, is a separator period:
    // the internal lexer, which does not know columns, read it with the digits
    // of the identification area after it as a decimal (`VALUE ZERO.00012300`).
    if(valid_symbols[POINT_DECIMAL] &&
       (lexer->lookahead == '.' || lexer->lookahead == '+' || lexer->lookahead == '-')) {
        if(lexer->lookahead != '.') {
            lexer->advance(lexer, false);
        }
        if(lexer->lookahead == '.' && lexer->get_column(lexer) < 71) {
            lexer->advance(lexer, false);
            if(iswdigit(lexer->lookahead) && lexer->get_column(lexer) < 72) {
                while(iswdigit(lexer->lookahead) && lexer->get_column(lexer) < 72) {
                    lexer->advance(lexer, false);
                }
                lexer->mark_end(lexer);
                lexer->result_symbol = POINT_DECIMAL;
                return true;
            }
        }
        return false;
    }

    // fork.15: a compiler directive (`>>SOURCE FORMAT IS FIXED`), from `>>` to
    // the end of the line or column 72.
    if(valid_symbols[COMPILER_DIRECTIVE] && lexer->lookahead == '>') {
        lexer->advance(lexer, false);
        if(lexer->lookahead != '>') {
            return false;
        }
        while(!is_text_end(lexer)) {
            bool blank = is_blank(lexer->lookahead);
            lexer->advance(lexer, false);
            if(!blank) {
                lexer->mark_end(lexer);
            }
        }
        lexer->result_symbol = COMPILER_DIRECTIVE;
        return true;
    }

    if(valid_symbols[multiline_string]) {
        // An alphanumeric literal, in quotes or in apostrophes. One not closed by
        // column 72 continues on the next line, which has `-` in the indicator
        // area (column 7), after the first quote or apostrophe of its area B.
        // fork.15: apostrophes as well as quotes; the token spans the whole
        // literal, its continued lines included (the text before the last line
        // was skipped, so the token began at that line's quote); a doubled
        // quote stands for one and does not end the literal.
        int32_t quote = lexer->lookahead;
        if(quote != '"' && quote != '\'') {
            return false;
        }
        lexer->advance(lexer, false);
        while(true) {
            while(lexer->lookahead != quote && lexer->lookahead != '\n' && lexer->lookahead != '\r' &&
                  !lexer->eof(lexer) && lexer->get_column(lexer) < 72) {
                lexer->advance(lexer, false);
            }
            if(lexer->lookahead == quote) {
                lexer->advance(lexer, false);
                if(lexer->lookahead == quote && lexer->get_column(lexer) < 72) {
                    lexer->advance(lexer, false);
                    continue;
                }
                lexer->result_symbol = multiline_string;
                lexer->mark_end(lexer);
                return true;
            }
            // Not closed on this line: the identification area, the line end,
            // the sequence area and the indicator of the next line.
            while(lexer->lookahead != '\n' && !lexer->eof(lexer)) {
                lexer->advance(lexer, false);
            }
            if(lexer->eof(lexer)) {
                return false;
            }
            lexer->advance(lexer, false);
            for(int i=0; i<=5; ++i) {
                if(lexer->lookahead == '\n' || lexer->eof(lexer)) {
                    return false;
                }
                lexer->advance(lexer, false);
            }
            if(lexer->lookahead != '-') {
                return false;
            }
            lexer->advance(lexer, false);
            while(lexer->lookahead == ' ' && lexer->get_column(lexer) < 72) {
                lexer->advance(lexer, false);
            }
            if(lexer->lookahead != quote) {
                return false;
            }
            lexer->advance(lexer, false);
        }
    }

    if(in_exec) {
        return scan_exec_text(lexer);
    }

    return false;
}

unsigned tree_sitter_COBOL_external_scanner_serialize(void *payload, char *buffer) {
    return 0;
}

void tree_sitter_COBOL_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
}

void tree_sitter_COBOL_external_scanner_destroy(void *payload) {
}
