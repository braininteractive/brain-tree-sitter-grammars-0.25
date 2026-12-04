#include "include/scanner.h"
#include "include/base_types.h"
#include "include/quick_buffer.h"
#include "include/utils.h"
#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#ifndef LIST_INIT_SIZE
#define LIST_INIT_SIZE 10
#endif  // ifndef LIST_INIT_SIZE

#ifndef LIST_GROW_SIZE
#define LIST_GROW_SIZE 10
#endif  // ifndef LIST_GROW_SIZE

void *tree_sitter_asciidoc_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_malloc(sizeof(Scanner));
    scanner_init(scanner);
    return scanner;
}

void tree_sitter_asciidoc_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    scanner_free(scanner);
    ts_free(scanner);
}

unsigned tree_sitter_asciidoc_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;

    QuickBuffer qb = quick_buffer_new(buffer, TREE_SITTER_SERIALIZATION_BUFFER_SIZE);

    scanner_serialize(scanner, &qb);

    return qb.pos;
}

void tree_sitter_asciidoc_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *s = (Scanner *)payload;
    // An empty state (the start of a parse) must reset the block stack, or a
    // parser reused for another document would inherit the previous one's.
    s->len = 0;
    if(!buffer || length == 0) {
        return;
    }

    QuickBuffer qb = quick_buffer_new((void *)buffer, length);
    scanner_deserialize(s, &qb);
}

bool tree_sitter_asciidoc_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *s = (Scanner *)payload;

    if(lexer->eof(lexer)) {
        if(valid_symbols[TOKEN_TYPE_EOF]) {
            lexer->result_symbol = TOKEN_TYPE_EOF;
            return true;
        }
    }

    // Line break after the document title (`_author_nl`) or after the author
    // line (`_revision_nl`): emitted only when the next line has the shape of
    // an author (revision) line, so a sentence right after a title stays body
    // text.  Nothing else can start on a line break, so a miss returns false.
    if((valid_symbols[TOKEN_AUTHOR_NL] || valid_symbols[TOKEN_REVISION_NL]) && is_newline(lexer->lookahead)) {
        if(lexer->lookahead == '\r') {
            lexer->advance(lexer, false);
        }
        if(lexer->lookahead != '\n') {
            return false;
        }
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        if(valid_symbols[TOKEN_AUTHOR_NL]) {
            if(scan_author_line(lexer)) {
                lexer->result_symbol = TOKEN_AUTHOR_NL;
                return true;
            }
            return false;
        }
        if(scan_revision_line(lexer)) {
            lexer->result_symbol = TOKEN_REVISION_NL;
            return true;
        }
        return false;
    }

    usize start_pos = lexer->get_column(lexer);

    // The `|` of an empty cell (`||`): the bar directly followed by another.
    if(start_pos != 0 && valid_symbols[TOKEN_EMPTY_CELL_BAR] && lexer->lookahead == '|') {
        lexer->advance(lexer, false);
        if(lexer->lookahead == '|') {
            lexer->mark_end(lexer);
            lexer->result_symbol = TOKEN_EMPTY_CELL_BAR;
            return true;
        }
        return false;
    }

    if(valid_symbols[TOKEN_BLOCK_COMMENT_END_MARKER]) {
        if(start_pos != 0) {
            return false;
        }
        if(parse_sequence(lexer, "////")) {
            while(lexer->lookahead == '/') {
                lexer->advance(lexer, false);
            }
            if(blank_rest(lexer)) {
                lexer->result_symbol = TOKEN_BLOCK_COMMENT_END_MARKER;
                return true;
            }
        }

        return false;
    }

    if(start_pos == 0) {
        i32 first_char = lexer->lookahead;
        bool setext_title = false;
        for(int i = 0; i <= 4; ++i) {
            setext_title = setext_title || valid_symbols[TOKEN_SETEXT_TITLE_H0 + i];
        }

        // Setext underline: right after a setext title line only the title
        // markers are expected (no block can start there).
        if(!valid_symbols[TOKEN_ELEMENT_ATTR_MARKER] && !setext_title) {
            int level = setext_level(first_char);
            if(level >= 0 && valid_symbols[TOKEN_TITLE_H0_MARKER + level]) {
                while(lexer->lookahead == first_char) {
                    lexer->advance(lexer, false);
                }
                lexer->mark_end(lexer);
                while(is_white_space(lexer->lookahead)) {
                    lexer->advance(lexer, false);
                }
                if(is_newline(lexer->lookahead) || is_eof(lexer)) {
                    lexer->result_symbol = TOKEN_TITLE_H0_MARKER + level;
                    return true;
                }
                return false;
            }
        }

        if(valid_symbols[TOKEN_ADMONITION_NOTE]) {
            do {
                if(parse_sequence(lexer, "NOTE")) {
                    lexer->result_symbol = TOKEN_ADMONITION_NOTE;
                } else if(parse_sequence(lexer, "TIP")) {
                    lexer->result_symbol = TOKEN_ADMONITION_TIP;
                } else if(parse_sequence(lexer, "IMPORTANT")) {
                    lexer->result_symbol = TOKEN_ADMONITION_IMPORTANT;
                } else if(parse_sequence(lexer, "CAUTION")) {
                    lexer->result_symbol = TOKEN_ADMONITION_CAUTION;
                } else if(parse_sequence(lexer, "WARNING")) {
                    lexer->result_symbol = TOKEN_ADMONITION_WARNING;
                } else {
                    break;
                }

                // mark_end caps the token at the keyword word; the colon and
                // space are only lookahead.  Advance them with skip=false: a
                // skip=true advance after mark_end would collapse the token to
                // a zero-width marker (the label would fall outside the tree).
                lexer->mark_end(lexer);
                if(lexer->lookahead == ':') {
                    lexer->advance(lexer, false);
                    if(lexer->lookahead == ' ') {
                        return true;
                    }
                }
            } while(0);
        }

        bool is_alpha_lower = is_ascii_alpha_lower(lexer->lookahead);
        if(valid_symbols[TOKEN_LIST_MARKER_ALPHA]) {
            if(parse_ordered_marker(lexer)) {
                return true;
            }
        }

        if(is_alpha_lower && scanner_is_matching_raw_block(s)) {
            if(valid_symbols[TOKEN_BLOCK_MACRO_NAME]) {
                if(parse_sequence(lexer, "include")) {
                    lexer->mark_end(lexer);
                    if(parse_sequence(lexer, "::") && scan_macro_rest(lexer)) {
                        lexer->result_symbol = TOKEN_BLOCK_MACRO_NAME;
                        return true;
                    }
                }
            }
        }

        if(is_alpha_lower && !scanner_is_matching_raw_block(s)) {
            if(valid_symbols[TOKEN_BLOCK_MACRO_NAME] || valid_symbols[TOKEN_TERM]) {
                while(is_ascii_alpha_lower(lexer->lookahead)) {
                    lexer->advance(lexer, false);
                }
                lexer->mark_end(lexer);
                i32 c = lexer->lookahead;
                if(c == ':' || c == ';') {
                    usize run = 0;
                    while(lexer->lookahead == c) {
                        lexer->advance(lexer, false);
                        ++run;
                    }
                    bool followed_ws = is_white_space(lexer->lookahead) || is_newline(lexer->lookahead) || is_eof(lexer);
                    bool desc_run = (c == ':' && run >= 2 && run <= 4) || (c == ';' && run == 2);
                    // `name:: ` (delimiter followed by space/EOL) is a
                    // description-list term, whereas `name::target[]` is a
                    // block macro.  mark_end sits after the bare word, so the
                    // delimiter run we just consumed is only lookahead.
                    if(valid_symbols[TOKEN_TERM] && desc_run && followed_ws) {
                        lexer->result_symbol = TOKEN_TERM;
                        return true;
                    }
                    if(valid_symbols[TOKEN_BLOCK_MACRO_NAME] && c == ':' && run == 2 && scan_macro_rest(lexer)) {
                        lexer->result_symbol = TOKEN_BLOCK_MACRO_NAME;
                        return true;
                    }
                }
            }
        }

        if(lexer->get_column(lexer) == 0) {
            switch(lexer->lookahead) {
                case '=': {
                    consume('=', lexer, false, NULL, USIZE_MAX);
                    lexer->mark_end(lexer);
                    usize run = lexer->get_column(lexer);
                    bool ws_after = is_white_space(lexer->lookahead);
                    // A title needs text after the blanks; a delimiter
                    // only (trailing) blanks.
                    bool rest_blank = blank_rest(lexer);
                    if(!scanner_is_matching_raw_block(s) &&
                       (valid_symbols[TOKEN_DELIMITED_BLOCK_START_MARKER] ||
                        valid_symbols[TOKEN_DELIMITED_BLOCK_END_MARKER])) {
                        usize counter = run;
                        if(counter >= 4 && rest_blank) {
                            if(scanner_is_matching(s, BLOCK_KIND_DELIMITED, counter)) {
                                lexer->result_symbol = TOKEN_DELIMITED_BLOCK_END_MARKER;
                                scanner_pop(s);
                            } else {
                                scanner_push(s, BLOCK_KIND_DELIMITED, counter);
                                lexer->result_symbol = TOKEN_DELIMITED_BLOCK_START_MARKER;
                            }
                            return true;
                        }
                    }

                    if(!scanner_is_matching_raw_block(s)) {
                        usize level = TOKEN_TITLE_H0_MARKER - 1 + run;
                        if(level <= TOKEN_TITLE_H5_MARKER && ws_after && !rest_blank && valid_symbols[level]) {
                            lexer->result_symbol = level;
                            return true;
                        }
                    }
                    break;
                }
                case '#': {
                    // Markdown-style ATX heading (compat syntax): a run of `#`
                    // maps to the same section levels as `=` (`#` -> level 0,
                    // `######` -> level 5), requiring a space before the title.
                    consume('#', lexer, false, NULL, USIZE_MAX);
                    lexer->mark_end(lexer);
                    if(!scanner_is_matching_raw_block(s)) {
                        usize level = TOKEN_TITLE_H0_MARKER - 1 + lexer->get_column(lexer);
                        bool ws_after = is_white_space(lexer->lookahead);
                        if(level <= TOKEN_TITLE_H5_MARKER && ws_after && !blank_rest(lexer) && valid_symbols[level]) {
                            lexer->result_symbol = level;
                            return true;
                        }
                    }
                    break;
                }
                case '*': {
                    usize counter = 0;
                    consume('*', lexer, false, &counter, USIZE_MAX);
                    lexer->mark_end(lexer);
                    bool is_unordered_marker = is_white_space(lexer->lookahead);

                    if(valid_symbols[TOKEN_SIDEBAR_BLOCK_START_MARKER] || valid_symbols[TOKEN_SIDEBAR_BLOCK_END_MARKER]) {
                        usize col = lexer->get_column(lexer);
                        if(col >= 4 && blank_rest(lexer)) {
                            if(scanner_is_matching(s, BLOCK_KIND_SIDEBAR, col)) {
                                scanner_pop(s);
                                lexer->result_symbol = TOKEN_SIDEBAR_BLOCK_END_MARKER;
                                return true;
                            } else {
                                if(!scanner_is_matching_raw_block(s)) {
                                    scanner_push(s, BLOCK_KIND_SIDEBAR, col);
                                    lexer->result_symbol = TOKEN_SIDEBAR_BLOCK_START_MARKER;
                                    return true;
                                }
                            }
                        }
                    }

                    if(valid_symbols[TOKEN_BREAKS_MARKS]) {
                        skip_white_space(lexer);
                        while(lexer->lookahead == '*') {
                            lexer->advance(lexer, false);
                            skip_white_space(lexer);
                            ++counter;
                            if(counter > 3) {
                                break;
                            }
                        }
                        if(counter == 3 && is_line_end(lexer)) {
                            lexer->result_symbol = TOKEN_BREAKS_MARKS;
                            lexer->mark_end(lexer);
                            return true;
                        }
                    }

                    if(valid_symbols[TOKEN_LIST_MARKER_STAR] && is_unordered_marker) {
                        lexer->result_symbol = TOKEN_LIST_MARKER_STAR;
                        return true;
                    }

                    break;
                }
                case '-': {
                    usize counter = 0;
                    consume('-', lexer, false, &counter, USIZE_MAX);
                    lexer->mark_end(lexer);
                    bool is_unordered_marker = is_white_space(lexer->lookahead);
                    usize run = lexer->get_column(lexer);
                    if(valid_symbols[TOKEN_OPEN_BLOCK_MARKER]) {
                        if(run == 2 && blank_rest(lexer)) {
                            lexer->result_symbol = TOKEN_OPEN_BLOCK_MARKER;
                            return true;
                        }
                    }

                    if(valid_symbols[TOKEN_QUOTED_PARAGRAPH_MARKER]) {
                        if(run == 2 && is_unordered_marker) {
                            lexer->result_symbol = TOKEN_QUOTED_PARAGRAPH_MARKER;
                            return true;
                        }
                    }

                    if(valid_symbols[TOKEN_LISTING_BLOCK_START_MARKER] || valid_symbols[TOKEN_LISTING_BLOCK_END_MARKER]) {
                        usize counter = run;
                        if(counter >= 4 && blank_rest(lexer)) {
                            if(scanner_is_matching(s, BLOCK_KIND_LISTING, counter)) {
                                scanner_pop(s);
                                lexer->result_symbol = TOKEN_LISTING_BLOCK_END_MARKER;
                                return true;
                            } else {
                                if(!scanner_is_matching_raw_block(s)) {
                                    scanner_push(s, BLOCK_KIND_LISTING, counter);
                                    lexer->result_symbol = TOKEN_LISTING_BLOCK_START_MARKER;
                                    return true;
                                }
                            }
                        }
                    }

                    if(valid_symbols[TOKEN_BREAKS_MARKS]) {
                        skip_white_space(lexer);
                        while(lexer->lookahead == '-') {
                            lexer->advance(lexer, false);
                            skip_white_space(lexer);
                            ++counter;
                            if(counter > 3) {
                                break;
                            }
                        }
                        if(counter == 3 && is_line_end(lexer)) {
                            lexer->result_symbol = TOKEN_BREAKS_MARKS;
                            lexer->mark_end(lexer);
                            return true;
                        }
                    }

                    if(valid_symbols[TOKEN_LIST_MARKER_HYPHEN] && is_unordered_marker) {
                        lexer->result_symbol = TOKEN_LIST_MARKER_HYPHEN;
                        return true;
                    }
                    break;
                }
                case '`': {
                    // Markdown-style fenced code block (compat): a line of
                    // 3+ backticks, optionally followed by an info string
                    // (language) on the opening fence.  It reuses the listing
                    // block markers but is tracked with a dedicated stack kind
                    // so a backtick fence never closes a `----` block of the
                    // same length.
                    usize counter = 0;
                    consume('`', lexer, false, &counter, USIZE_MAX);
                    if((valid_symbols[TOKEN_LISTING_BLOCK_START_MARKER] ||
                        valid_symbols[TOKEN_LISTING_BLOCK_END_MARKER]) &&
                       counter >= 3) {
                        if(scanner_is_matching(s, BLOCK_KIND_FENCED, counter)) {
                            // Closing fence: bare backticks only.
                            lexer->mark_end(lexer);
                            if(blank_rest(lexer)) {
                                scanner_pop(s);
                                lexer->result_symbol = TOKEN_LISTING_BLOCK_END_MARKER;
                                return true;
                            }
                        } else if(!scanner_is_matching_raw_block(s)) {
                            // Opening fence: pull the rest of the line (the
                            // info string) into the marker so the body starts
                            // on the next line.
                            while(!is_newline(lexer->lookahead) && !is_eof(lexer)) {
                                lexer->advance(lexer, false);
                            }
                            lexer->mark_end(lexer);
                            scanner_push(s, BLOCK_KIND_FENCED, counter);
                            lexer->result_symbol = TOKEN_LISTING_BLOCK_START_MARKER;
                            return true;
                        }
                    }
                    break;
                }
                case '.': {
                    consume('.', lexer, false, NULL, USIZE_MAX);
                    lexer->mark_end(lexer);
                    usize run = lexer->get_column(lexer);
                    bool ws_after = is_white_space(lexer->lookahead);
                    if(valid_symbols[TOKEN_LITERAL_BLOCK_MARKER]) {
                        usize counter = run;
                        if(counter >= 4 && blank_rest(lexer)) {
                            if(scanner_is_matching(s, BLOCK_KIND_LITERAL, counter)) {
                                scanner_pop(s);
                                lexer->result_symbol = TOKEN_LITERAL_BLOCK_MARKER;
                                return true;
                            } else if(!scanner_is_matching_raw_block(s)) {
                                scanner_push(s, BLOCK_KIND_LITERAL, counter);
                                lexer->result_symbol = TOKEN_LITERAL_BLOCK_MARKER;
                                return true;
                            }
                        }
                    }

                    if(valid_symbols[TOKEN_LIST_MARKER_DOT]) {
                        if(ws_after) {
                            lexer->result_symbol = TOKEN_LIST_MARKER_DOT;
                            return true;
                        }
                    }

                    // A cell specifier starting with a dot (`.3+|`, `.^|`).
                    if(valid_symbols[TOKEN_CELL_ATTR] && run == 1 &&
                       (is_ascii_digit(lexer->lookahead) || lexer->lookahead == '<' || lexer->lookahead == '^' ||
                        lexer->lookahead == '>')) {
                        if(parse_number(lexer)) {
                            if(lexer->lookahead == '+' || lexer->lookahead == '*') {
                                lexer->advance(lexer, false);
                            }
                        } else {
                            lexer->advance(lexer, false);
                        }
                        while(parse_table_attr(lexer)) {
                        }
                        if(lexer->lookahead == '|' ||
                           (lexer->lookahead == '!' && !valid_symbols[TOKEN_TABLE_BLOCK_MARKER])) {
                            lexer->mark_end(lexer);
                            lexer->result_symbol = TOKEN_CELL_ATTR;
                            return true;
                        }
                        return false;
                    }

                    bool title_block_title = false;
                    for(int i = 0; i <= 5; ++i) {
                        title_block_title = title_block_title || valid_symbols[TOKEN_TITLE_BLOCK_TITLE_H0 + i];
                    }
                    if(valid_symbols[TOKEN_BLOCK_TITLE_MARKER] || title_block_title) {
                        if(run == 1) {
                            lexer->mark_end(lexer);
                            // A block title in front of a section title gets
                            // the marker of that title's level.
                            if(title_block_title && !is_white_space(lexer->lookahead) &&
                               !is_newline(lexer->lookahead)) {
                                int level = scan_title_after_attrs(lexer);
                                if(level >= 0 && valid_symbols[TOKEN_TITLE_BLOCK_TITLE_H0 + level]) {
                                    lexer->result_symbol = TOKEN_TITLE_BLOCK_TITLE_H0 + level;
                                    return true;
                                }
                            }
                            if(valid_symbols[TOKEN_BLOCK_TITLE_MARKER]) {
                                lexer->result_symbol = TOKEN_BLOCK_TITLE_MARKER;
                                return true;
                            }
                            return false;
                        }
                    }

                    break;
                }
                case ':': {  // DSV table (:===) or document attribute (:name:)
                    lexer->advance(lexer, false);
                    lexer->mark_end(lexer);  // document-attr marker is just the colon
                    if(valid_symbols[TOKEN_DSV_TABLE_BLOCK_MARKER] && lexer->lookahead == '=') {
                        // Count the `=` run by hand rather than with consume(),
                        // which would move mark_end past the colon and corrupt
                        // the document-attr fallback below.
                        usize counter = 0;
                        while(lexer->lookahead == '=') {
                            lexer->advance(lexer, false);
                            ++counter;
                        }
                        if(counter >= 3 && blank_rest(lexer)) {
                            if(scanner_is_matching(s, BLOCK_KIND_DSV_TABLE, 0)) {
                                if(scanner_is_matching(s, BLOCK_KIND_DSV_TABLE, counter)) {
                                    lexer->mark_end(lexer);
                                    lexer->result_symbol = TOKEN_DSV_TABLE_BLOCK_MARKER;
                                    scanner_pop(s);
                                    return true;
                                }
                            } else {
                                lexer->mark_end(lexer);
                                lexer->result_symbol = TOKEN_DSV_TABLE_BLOCK_MARKER;
                                scanner_push(s, BLOCK_KIND_DSV_TABLE, counter);
                                return true;
                            }
                        }
                    }
                    // An attribute entry: `:name:` (or `:name!:`), then a blank
                    // and the value, or the end of the line.
                    if(valid_symbols[TOKEN_DOCUMENT_ATTR_MARKER] &&
                       (is_word_char(lexer->lookahead) || lexer->lookahead == '!')) {
                        while(lexer->lookahead != ':' && !is_line_end(lexer)) {
                            lexer->advance(lexer, false);
                        }
                        if(lexer->lookahead == ':') {
                            lexer->advance(lexer, false);
                            if(lexer->lookahead == ' ' || is_line_end(lexer)) {
                                lexer->result_symbol = TOKEN_DOCUMENT_ATTR_MARKER;
                                return true;
                            }
                        }
                    }
                    return false;
                }
                case '[': {
                    bool title_attr = false;
                    for(int i = 0; i <= 5; ++i) {
                        title_attr = title_attr || valid_symbols[TOKEN_TITLE_ATTR_H0 + i];
                    }
                    if(valid_symbols[TOKEN_ELEMENT_ATTR_MARKER] || title_attr) {
                        lexer->advance(lexer, false);
                        // `[[` is a block anchor, not an attribute list.  `[#`
                        // is the id shorthand (`[#id]`) and is handled by the
                        // grammar, so it must not be rejected here.
                        if(lexer->lookahead == '[') {
                            return false;
                        }
                        lexer->mark_end(lexer);
                        // An attribute line is `[...]` alone on its line
                        // (trailing blanks allowed), starting with a word
                        // character, `.`, `#`, `%`, `{`, `,`, a quote or the
                        // closing `]`.  Any other line starting with `[` is
                        // ordinary text.
                        i32 c0 = lexer->lookahead;
                        if(!(is_word_char(c0) || c0 == '.' || c0 == '#' || c0 == '%' || c0 == '{' || c0 == ',' ||
                             c0 == '"' || c0 == '\'' || c0 == ']')) {
                            return false;
                        }
                        i32 last = 0;
                        while(!is_newline(lexer->lookahead) && !is_eof(lexer)) {
                            if(!is_white_space(lexer->lookahead)) {
                                last = lexer->lookahead;
                            }
                            lexer->advance(lexer, false);
                        }
                        if(last != ']') {
                            return false;
                        }
                        // Between the cells of a table (no block can start
                        // here) an attribute list may only precede a nested
                        // `!===` table; otherwise the line is cell text.
                        if(valid_symbols[TOKEN_CELL_ATTR] && !valid_symbols[TOKEN_LISTING_BLOCK_START_MARKER]) {
                            while(is_newline(lexer->lookahead)) {
                                lexer->advance(lexer, false);
                            }
                            if(lexer->lookahead != '!') {
                                return false;
                            }
                            lexer->advance(lexer, false);
                            if(lexer->lookahead != '=') {
                                return false;
                            }
                        }
                        // An attribute list in front of a section title gets
                        // the marker of that title's level.
                        if(title_attr) {
                            int level = scan_title_after_attrs(lexer);
                            if(level >= 0 && valid_symbols[TOKEN_TITLE_ATTR_H0 + level]) {
                                lexer->result_symbol = TOKEN_TITLE_ATTR_H0 + level;
                                return true;
                            }
                        }
                        if(valid_symbols[TOKEN_ELEMENT_ATTR_MARKER]) {
                            lexer->result_symbol = TOKEN_ELEMENT_ATTR_MARKER;
                            return true;
                        }
                        return false;
                    }
                    break;
                }
                case '\'': {
                    if(valid_symbols[TOKEN_BREAKS_MARKS]) {
                        if(parse_breaks('\'', lexer)) {
                            lexer->result_symbol = TOKEN_BREAKS_MARKS;
                            return true;
                        }
                    }
                    break;
                }
                case '<': {
                    if(valid_symbols[TOKEN_BREAKS_MARKS]) {
                        if(parse_breaks('<', lexer)) {
                            lexer->result_symbol = TOKEN_BREAKS_MARKS;
                            return true;
                        }
                    }
                    if(valid_symbols[TOKEN_CALLOUT_LIST_MARKER]) {
                        if(lexer->get_column(lexer) == 1) {
                            if(parse_sequence(lexer, ".>")) {
                                lexer->mark_end(lexer);
                                lexer->result_symbol = TOKEN_CALLOUT_LIST_MARKER;
                                if(is_white_space(lexer->lookahead)) {
                                    return true;
                                }
                            }
                            if(parse_number(lexer)) {
                                if(lexer->lookahead == '>') {
                                    lexer->advance(lexer, false);
                                    lexer->mark_end(lexer);
                                    if(is_white_space(lexer->lookahead)) {
                                        lexer->result_symbol = TOKEN_CALLOUT_LIST_MARKER;
                                        return true;
                                    }
                                }
                            }
                        }
                    }
                    break;
                }
                case ',': {  // CSV table
                    if(valid_symbols[TOKEN_CSV_TABLE_BLOCK_MARKER]) {
                        lexer->advance(lexer, false);
                        usize counter = 0;
                        consume('=', lexer, false, &counter, USIZE_MAX);
                        if(counter >= 3 && blank_rest(lexer)) {
                            if(scanner_is_matching(s, BLOCK_KIND_CSV_TABLE, 0)) {
                                if(scanner_is_matching(s, BLOCK_KIND_CSV_TABLE, counter)) {
                                    lexer->mark_end(lexer);
                                    lexer->result_symbol = TOKEN_CSV_TABLE_BLOCK_MARKER;
                                    scanner_pop(s);
                                    return true;
                                }
                            } else {
                                lexer->mark_end(lexer);
                                lexer->result_symbol = TOKEN_CSV_TABLE_BLOCK_MARKER;
                                scanner_push(s, BLOCK_KIND_CSV_TABLE, counter);
                                return true;
                            }
                        }
                    }
                    break;
                }
                case '|': {  // Table
                    if(valid_symbols[TOKEN_TABLE_BLOCK_MARKER] || valid_symbols[TOKEN_EMPTY_CELL_BAR]) {
                        lexer->advance(lexer, false);
                        if(valid_symbols[TOKEN_EMPTY_CELL_BAR] && lexer->lookahead == '|') {
                            lexer->mark_end(lexer);
                            lexer->result_symbol = TOKEN_EMPTY_CELL_BAR;
                            return true;
                        }
                        if(!valid_symbols[TOKEN_TABLE_BLOCK_MARKER]) {
                            return false;
                        }
                        usize counter = 0;
                        consume('=', lexer, false, &counter, USIZE_MAX);
                        if(counter >= 3 && blank_rest(lexer)) {
                            if(scanner_is_matching(s, BLOCK_KIND_TABLE, 0)) {
                                if(scanner_is_matching(s, BLOCK_KIND_TABLE, counter)) {
                                    lexer->mark_end(lexer);
                                    lexer->result_symbol = TOKEN_TABLE_BLOCK_MARKER;
                                    scanner_pop(s);
                                    return true;
                                }
                            } else {
                                lexer->mark_end(lexer);
                                lexer->result_symbol = TOKEN_TABLE_BLOCK_MARKER;
                                scanner_push(s, BLOCK_KIND_TABLE, counter);
                                return true;
                            }
                        }
                    }
                    break;
                }
                case '!': {  // NTable
                    if(valid_symbols[TOKEN_NTABLE_BLOCK_MARKER]) {
                        lexer->advance(lexer, false);
                        consume('=', lexer, false, NULL, USIZE_MAX);
                        if(blank_rest(lexer)) {
                            lexer->mark_end(lexer);
                            lexer->result_symbol = TOKEN_NTABLE_BLOCK_MARKER;
                            return true;
                        }
                    }
                    break;
                }
                case '/': {
                    if(valid_symbols[TOKEN_LINE_COMMENT_MARKER] ||
                       valid_symbols[TOKEN_BLOCK_COMMENT_START_MARKER]) {
                        if(parse_sequence(lexer, "//")) {
                            lexer->mark_end(lexer);
                            if(valid_symbols[TOKEN_BLOCK_COMMENT_START_MARKER]) {
                                if(parse_sequence(lexer, "//")) {
                                    while(lexer->lookahead == '/') {
                                        lexer->advance(lexer, false);
                                    }
                                    if(blank_rest(lexer)) {
                                        lexer->result_symbol = TOKEN_BLOCK_COMMENT_START_MARKER;
                                        lexer->mark_end(lexer);
                                        return true;
                                    }
                                }
                            }
                            lexer->result_symbol = TOKEN_LINE_COMMENT_MARKER;
                            return true;
                        }
                    }
                    break;
                }
                case '_': {
                    if(valid_symbols[TOKEN_QUOTED_BLOCK_START_MARKER] || valid_symbols[TOKEN_QUOTED_BLOCK_END_MARKER]) {
                        consume('_', lexer, false, NULL, USIZE_MAX);
                        lexer->mark_end(lexer);
                        usize counter = lexer->get_column(lexer);
                        if(counter >= 4 && blank_rest(lexer)) {
                            if(scanner_is_matching(s, BLOCK_KIND_QUOTED, counter)) {
                                scanner_pop(s);
                                lexer->result_symbol = TOKEN_QUOTED_BLOCK_END_MARKER;
                                return true;
                            }
                            if(!scanner_is_matching_raw_block(s)) {
                                scanner_push(s, BLOCK_KIND_QUOTED, counter);
                                lexer->result_symbol = TOKEN_QUOTED_BLOCK_START_MARKER;
                                return true;
                            }
                        }
                    }
                    break;
                }
                case '>': {
                    if(valid_symbols[TOKEN_QUOTED_BLOCK_MD_MARKER]) {
                        lexer->advance(lexer, false);
                        lexer->mark_end(lexer);
                        lexer->result_symbol = TOKEN_QUOTED_BLOCK_MD_MARKER;
                        if(is_white_space(lexer->lookahead) || is_eof(lexer) || is_newline(lexer->lookahead)) {
                            return true;
                        }
                    }
                    break;
                }
                case '+': {
                    lexer->advance(lexer, false);
                    if(valid_symbols[TOKEN_LIST_CONTINUATION]) {
                        if(blank_rest(lexer)) {
                            lexer->result_symbol = TOKEN_LIST_CONTINUATION;
                            lexer->mark_end(lexer);
                            return true;
                        }
                    }
                    if(valid_symbols[TOKEN_PASSTHROUGH_BLOCK_MARKER]) {
                        if(parse_sequence(lexer, "+++")) {
                            lexer->mark_end(lexer);
                            lexer->result_symbol = TOKEN_PASSTHROUGH_BLOCK_MARKER;
                            if(blank_rest(lexer)) {
                                return true;
                            }
                        }
                    }
                }
            }
        }

        if(
            lexer->get_column(lexer) == 0 && valid_symbols[TOKEN_IDENT_MARKER] && is_white_space(lexer->lookahead)
        ) {
            skip_white_space(lexer);
            if(!is_new_line(lexer->lookahead) && !is_eof(lexer)) {
                lexer->mark_end(lexer);
                lexer->result_symbol = TOKEN_IDENT_MARKER;
                return true;
            }
        }

        // Description-list term: the run of text at the start of a line that
        // is terminated by a description marker (`::`/`:::`/`::::`/`;;`
        // followed by whitespace or a line break), e.g. the `CPU` in
        // `CPU:: the brain`.  This is probed last, so every other line-start
        // construct gets first refusal; the emitted token spans from column 0
        // (where the scan began) to just before the delimiter run regardless
        // of how far earlier probes advanced the cursor.  When no marker is
        // found it returns false and the line stays an ordinary paragraph.
        //
        // The same pass measures the line for a setext (two-line) section
        // title: a line that is followed by a uniform underline within one
        // column of its length becomes `_setext_title_h<level>`.
        if((valid_symbols[TOKEN_TERM] || setext_title) && !scanner_is_matching_raw_block(s)) {
            usize term_len = 0;
            usize text_end = lexer->get_column(lexer);
            bool has_word = is_word_char(first_char);
            while(!is_newline(lexer->lookahead) && !is_eof(lexer)) {
                i32 c = lexer->lookahead;
                if(valid_symbols[TOKEN_TERM] && (c == ':' || c == ';') && term_len > 0) {
                    lexer->mark_end(lexer);
                    usize run = 0;
                    while(lexer->lookahead == c) {
                        lexer->advance(lexer, false);
                        ++run;
                    }
                    bool valid_run = (c == ':' && run >= 2 && run <= 4) || (c == ';' && run == 2);
                    if(valid_run && (is_white_space(lexer->lookahead) || is_newline(lexer->lookahead) || is_eof(lexer))) {
                        lexer->result_symbol = TOKEN_TERM;
                        return true;
                    }
                    term_len += run;
                    text_end = lexer->get_column(lexer);
                    continue;
                }
                lexer->advance(lexer, false);
                ++term_len;
                if(!is_white_space(c)) {
                    text_end = lexer->get_column(lexer);
                    has_word = has_word || is_word_char(c);
                }
            }
            if(setext_title && has_word && first_char != '.' && !is_white_space(first_char) && !is_eof(lexer)) {
                lexer->mark_end(lexer);
                int level = scan_setext_underline(lexer, text_end);
                if(level >= 0 && valid_symbols[TOKEN_SETEXT_TITLE_H0 + level]) {
                    lexer->result_symbol = TOKEN_SETEXT_TITLE_H0 + level;
                    return true;
                }
            }
            return false;
        }
    }

    // Description-list marker: `::`, `:::`, `::::` or `;;`, always followed
    // by whitespace or a line break.  It is only valid once a term has been
    // read, i.e. mid-line, so the column-0 block above is skipped and the
    // lexer sits on the delimiter run.  A run that is not a valid marker
    // (e.g. a lone `:` in a URL or `a::b` without trailing space) returns
    // false so the delimiter falls back to ordinary term text.
    if(valid_symbols[TOKEN_DESCRIPTION_MARKER] &&
       (lexer->lookahead == ':' || lexer->lookahead == ';')) {
        i32 delim = lexer->lookahead;
        usize run = 0;
        while(lexer->lookahead == delim) {
            lexer->advance(lexer, false);
            ++run;
        }
        bool valid_run = (delim == ':' && run >= 2 && run <= 4) || (delim == ';' && run == 2);
        if(valid_run && (is_white_space(lexer->lookahead) || is_newline(lexer->lookahead) || is_eof(lexer))) {
            lexer->mark_end(lexer);
            lexer->result_symbol = TOKEN_DESCRIPTION_MARKER;
            return true;
        }
        return false;
    }

    if(valid_symbols[TOKEN_CALLOUT_MARKER]) {
        parse_sequence(lexer, "#");
        parse_sequence(lexer, "//");
        parse_sequence(lexer, ";;");
        skip_white_space(lexer);

        if(parse_sequence(lexer, "<.>")) {
            lexer->mark_end(lexer);
            if(is_newline(lexer->lookahead)) {
                lexer->result_symbol = TOKEN_CALLOUT_MARKER;
                return true;
            }
        }

        if(parse_number(lexer)) {
            if(lexer->lookahead == '>') {
                lexer->advance(lexer, false);
                lexer->mark_end(lexer);
                if(is_newline(lexer->lookahead)) {
                    lexer->result_symbol = TOKEN_CALLOUT_MARKER;
                    return true;
                }
            }
        }

        if(parse_sequence(lexer, "!--")) {
            if(lexer->lookahead == '.' || parse_number(lexer)) {
                if(parse_sequence(lexer, "-->")) {
                    lexer->mark_end(lexer);
                    if(is_new_line(lexer->lookahead)) {
                        lexer->result_symbol = TOKEN_CALLOUT_MARKER;
                        return true;
                    }
                }
            }
        }
    }

    if(
        start_pos == lexer->get_column(lexer) &&
        valid_symbols[TOKEN_CELL_ATTR]
    ) {
        bool has_token = false;
        while(parse_table_attr(lexer)) {
            has_token = true;
        }

        // `!` separates cells only inside a nested (`!===`) table, where the
        // outer `|===` marker is not expected.
        if(has_token) {
            if(lexer->lookahead == '|' || (lexer->lookahead == '!' && !valid_symbols[TOKEN_TABLE_BLOCK_MARKER])) {
                lexer->result_symbol = TOKEN_CELL_ATTR;
                lexer->mark_end(lexer);
                return true;
            }
        }
    }

    return false;
}

bool parse_ordered_marker(TSLexer *lexer) {
    if(lexer->get_column(lexer) != 0) {
        return false;
    }

    if(is_ascii_digit(lexer->lookahead)) {
        while(is_ascii_digit(lexer->lookahead)) {
            lexer->advance(lexer, false);
        }
        lexer->result_symbol = TOKEN_LIST_MARKER_DIGIT;
    } else if(is_ascii_alpha_lower(lexer->lookahead)) {
        lexer->result_symbol = TOKEN_LIST_MARKER_ALPHA;
        lexer->advance(lexer, false);
    } else if(is_geek_lower(lexer->lookahead)) {
        lexer->result_symbol = TOKEN_LIST_MARKER_GEEK;
        lexer->advance(lexer, false);
    } else {
        return false;
    }

    if(lexer->lookahead != '.') {
        return false;
    }
    lexer->advance(lexer, false);
    if(!is_white_space(lexer->lookahead)) {
        return false;
    }
    lexer->mark_end(lexer);
    return true;
}

static inline bool is_word_char(i32 ch) {
    return is_ascii_digit(ch) || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == '_' || ch >= 0x80;
}

// Level of a setext underline character, or -1.
static inline int setext_level(i32 ch) {
    switch(ch) {
        case '=':
            return 0;
        case '-':
            return 1;
        case '~':
            return 2;
        case '^':
            return 3;
        case '+':
            return 4;
        default:
            return -1;
    }
}

// The lexer sits on the line break after a candidate title whose text spans
// `title_len` columns.  Returns the setext level (0-4) when the next line is a
// uniform run of one underline character (at least two, trailing blanks
// allowed) within one column of the title's length, otherwise -1.
static inline int scan_setext_underline(TSLexer *lexer, usize title_len) {
    if(lexer->lookahead == '\r') {
        lexer->advance(lexer, false);
    }
    if(lexer->lookahead != '\n') {
        return -1;
    }
    lexer->advance(lexer, false);
    i32 c = lexer->lookahead;
    int level = setext_level(c);
    if(level < 0) {
        return -1;
    }
    usize n = 0;
    while(lexer->lookahead == c) {
        lexer->advance(lexer, false);
        ++n;
    }
    while(is_white_space(lexer->lookahead)) {
        lexer->advance(lexer, false);
    }
    if(!is_newline(lexer->lookahead) && !is_eof(lexer)) {
        return -1;
    }
    if(n < 2 || n + 1 < title_len || title_len + 1 < n) {
        return -1;
    }
    return level;
}

// The lexer sits inside a block attribute line.  Looks past it and any
// further attribute lines, block titles and blank lines; returns the level of
// the section title that follows (0 for `= `, 1 for `== ` or a `-` underline,
// ...), or -1 when something else follows.
static inline int scan_title_after_attrs(TSLexer *lexer) {
    for(;;) {
        while(!is_newline(lexer->lookahead) && !is_eof(lexer)) {
            lexer->advance(lexer, false);
        }
        while(is_newline(lexer->lookahead)) {
            lexer->advance(lexer, false);
        }
        if(is_eof(lexer)) {
            return -1;
        }
        i32 c = lexer->lookahead;
        if(c == '[') {
            lexer->advance(lexer, false);
            if(lexer->lookahead == '[') {
                return -1;
            }
            continue;
        }
        if(c == '.') {
            lexer->advance(lexer, false);
            if(lexer->lookahead == '.' || is_white_space(lexer->lookahead) || is_newline(lexer->lookahead)) {
                return -1;
            }
            continue;
        }
        if(is_white_space(c)) {
            return -1;
        }
        if(c == '=' || c == '#') {
            usize n = 0;
            while(lexer->lookahead == c) {
                lexer->advance(lexer, false);
                ++n;
            }
            if(is_white_space(lexer->lookahead)) {
                return n <= 6 && !blank_rest(lexer) ? (int)n - 1 : -1;
            }
        }
        bool has_word = is_word_char(c);
        usize text_end = lexer->get_column(lexer);
        while(!is_newline(lexer->lookahead) && !is_eof(lexer)) {
            i32 ch = lexer->lookahead;
            lexer->advance(lexer, false);
            if(!is_white_space(ch)) {
                text_end = lexer->get_column(lexer);
                has_word = has_word || is_word_char(ch);
            }
        }
        if(!has_word || is_eof(lexer)) {
            return -1;
        }
        return scan_setext_underline(lexer, text_end);
    }
}

// An author line: `;`-separated entries of one to three names (a word
// character, then word characters, `-`, `'` or `.`) and an optional `<email>`.
static inline bool scan_author_line(TSLexer *lexer) {
    for(;;) {
        usize words = 0;
        for(;;) {
            if(!is_word_char(lexer->lookahead)) {
                return false;
            }
            while(is_word_char(lexer->lookahead) || lexer->lookahead == '-' || lexer->lookahead == '\'' ||
                  lexer->lookahead == '.') {
                lexer->advance(lexer, false);
            }
            if(++words > 3) {
                return false;
            }
            if(!is_white_space(lexer->lookahead)) {
                break;
            }
            while(is_white_space(lexer->lookahead)) {
                lexer->advance(lexer, false);
            }
            if(lexer->lookahead == '<') {
                lexer->advance(lexer, false);
                bool at = false;
                while(lexer->lookahead != '>' && !is_newline(lexer->lookahead) && !is_eof(lexer)) {
                    at = at || lexer->lookahead == '@';
                    lexer->advance(lexer, false);
                }
                if(lexer->lookahead != '>' || !at) {
                    return false;
                }
                lexer->advance(lexer, false);
                while(is_white_space(lexer->lookahead)) {
                    lexer->advance(lexer, false);
                }
                break;
            }
            if(lexer->lookahead == ';' || is_newline(lexer->lookahead) || is_eof(lexer)) {
                break;
            }
        }
        if(lexer->lookahead == ';') {
            lexer->advance(lexer, false);
            if(!is_white_space(lexer->lookahead)) {
                return false;
            }
            while(is_white_space(lexer->lookahead)) {
                lexer->advance(lexer, false);
            }
            continue;
        }
        return is_newline(lexer->lookahead) || is_eof(lexer);
    }
}

// A revision line: `version[, date[: remark]]`.  A line without a comma must
// be a bare version (a digit, optionally after `v`); otherwise anything before
// the first `, ` is the version, then the date, then optionally `: ` and the
// remark.
static inline bool scan_revision_line(TSLexer *lexer) {
    i32 first = lexer->lookahead;
    if(is_white_space(first) || first == ':' || first == ',' || is_newline(first) || is_eof(lexer)) {
        return false;
    }
    bool versionish = is_ascii_digit(first);
    lexer->advance(lexer, false);
    if((first == 'v' || first == 'V') && is_ascii_digit(lexer->lookahead)) {
        versionish = true;
    }
    while(lexer->lookahead != ',' && !is_newline(lexer->lookahead) && !is_eof(lexer)) {
        lexer->advance(lexer, false);
    }
    if(lexer->lookahead != ',') {
        return versionish;
    }
    lexer->advance(lexer, false);
    if(!is_white_space(lexer->lookahead)) {
        return false;
    }
    while(is_white_space(lexer->lookahead)) {
        lexer->advance(lexer, false);
    }
    if(lexer->lookahead == ':' || is_newline(lexer->lookahead) || is_eof(lexer)) {
        return false;
    }
    while(lexer->lookahead != ':' && !is_newline(lexer->lookahead) && !is_eof(lexer)) {
        lexer->advance(lexer, false);
    }
    if(lexer->lookahead != ':') {
        return true;
    }
    lexer->advance(lexer, false);
    if(!is_white_space(lexer->lookahead)) {
        return false;
    }
    while(is_white_space(lexer->lookahead)) {
        lexer->advance(lexer, false);
    }
    return !is_newline(lexer->lookahead) && !is_eof(lexer);
}

static inline bool is_white_space(i32 ch) {
    return ch == ' ' || ch == '\t';
}

static inline bool is_ascii_digit(i32 ch) {
    return ch >= '0' && ch <= '9';
}

static inline bool is_ascii_alpha_lower(i32 ch) {
    return ch >= 'a' && ch <= 'z';
}

static inline bool is_geek_lower(i32 ch) {
    return ch >= 945 && ch <= 969;
}

static inline bool parse_breaks(char start, TSLexer *lexer) {
    i32 counter = 0;

    while(lexer->lookahead == start) {
        lexer->advance(lexer, false);
        skip_white_space(lexer);
        ++counter;
    }

    lexer->mark_end(lexer);

    return counter >= 3 && is_line_end(lexer);
}

static inline bool skip_white_space(TSLexer *lexer) {
    bool has_skiped = false;
    while(is_white_space(lexer->lookahead)) {
        lexer->advance(lexer, false);
        has_skiped = true;
    }

    return has_skiped;
}

static inline bool is_newline(i32 ch) {
    return ch == '\r' || ch == '\n';
}

static inline bool is_eof(TSLexer *lexer) {
    return lexer->eof(lexer);
}

// The lexer sits after the `::` of a block macro.  True when the rest of the
// line has the macro shape: a target (no blank at its start) then `[`, with
// the line ending in `]` (trailing blanks allowed).
static inline bool scan_macro_rest(TSLexer *lexer) {
    if(is_white_space(lexer->lookahead)) {
        return false;
    }
    while(lexer->lookahead != '[' && !is_line_end(lexer)) {
        lexer->advance(lexer, false);
    }
    if(lexer->lookahead != '[') {
        return false;
    }
    i32 last = 0;
    while(!is_line_end(lexer)) {
        if(!is_white_space(lexer->lookahead)) {
            last = lexer->lookahead;
        }
        lexer->advance(lexer, false);
    }
    return last == ']';
}

// A line break or the end of the input (a delimiter may close the last line).
static inline bool is_line_end(TSLexer *lexer) {
    return is_newline(lexer->lookahead) || lexer->eof(lexer);
}

// Skips trailing blanks; true when only a line end follows.  Delimiter lines
// may carry trailing blanks (Asciidoctor strips them).
static inline bool blank_rest(TSLexer *lexer) {
    skip_white_space(lexer);
    return is_line_end(lexer);
}

static inline bool is_new_line(i32 ch) {
    return ch == '\r' || ch == '\n';
}

static inline bool consume(i32 ch, TSLexer *lexer, bool skip_space, usize *counter, usize max) {
    bool has_space = false;
    if(skip_space) {
        has_space |= skip_white_space(lexer);
    }

    while(lexer->lookahead == ch) {
        lexer->advance(lexer, false);
        if(skip_space) {
            has_space |= skip_white_space(lexer);
        }
        --max;
        if(counter != NULL) {
            *counter += 1;
        }
        if(max == 0) {
            break;
        }
    }

    lexer->mark_end(lexer);
    return has_space;
}

static inline bool parse_sequence_impl(TSLexer *lexer, char const *sequence, usize len) {
    usize pos = 0;

    while(pos < len) {
        if(lexer->lookahead != sequence[pos]) {
            return false;
        }

        lexer->advance(lexer, false);
        ++pos;
    }

    return true;
}

static inline bool parse_number(TSLexer *lexer) {
    bool has_number = false;
    while(is_ascii_digit(lexer->lookahead)) {
        lexer->advance(lexer, false);
        has_number = true;
    }
    return has_number;
}

static const char table_cell_attr_align_left = '<';
static const char table_cell_attr_align_right = '>';
static const char table_cell_attr_align_middle = '^';
static const char table_cell_attr_style_none = 'd';
static const char table_cell_attr_style_strong = 's';
static const char table_cell_attr_style_emphasis = 'e';
static const char table_cell_attr_style_monospaced = 'm';
static const char table_cell_attr_style_header = 'h';
static const char table_cell_attr_style_literal = 'l';
static const char table_cell_attr_style_asciidoc = 'a';

static inline bool parse_table_attr(TSLexer *lexer) {
    if(lexer->lookahead == table_cell_attr_align_left ||
       lexer->lookahead == table_cell_attr_align_right ||
       lexer->lookahead == table_cell_attr_align_middle ||
       lexer->lookahead == table_cell_attr_style_none ||
       lexer->lookahead == table_cell_attr_style_strong ||
       lexer->lookahead == table_cell_attr_style_emphasis ||
       lexer->lookahead == table_cell_attr_style_monospaced ||
       lexer->lookahead == table_cell_attr_style_header ||
       lexer->lookahead == table_cell_attr_style_literal ||
       lexer->lookahead == table_cell_attr_style_asciidoc) {
        lexer->advance(lexer, false);
        return true;
    }
    // table_cell_span_vertical = /\.\d+[+*]?/; vertical alignment = /\.[<^>]/
    if(lexer->lookahead == '.') {
        lexer->advance(lexer, false);
        if(parse_number(lexer)) {
            if(lexer->lookahead == '+' || lexer->lookahead == '*') {
                lexer->advance(lexer, false);
            }
            return true;
        }
        if(lexer->lookahead == '<' || lexer->lookahead == '^' || lexer->lookahead == '>') {
            lexer->advance(lexer, false);
            return true;
        }
        return false;
    }
    // table_cell_span_width = /\d+\+/;
    // table_cell_span_vw = /\d+\.\d+\+/;
    if(parse_number(lexer)) {
        if(lexer->lookahead == '.') {
            lexer->advance(lexer, false);
            if(!parse_number(lexer)) {
                return false;
            }
        }
        // `+` spans, `*` duplicates the cell
        if(lexer->lookahead == '+' || lexer->lookahead == '*') {
            lexer->advance(lexer, false);
            return true;
        }
    }

    return false;
}

static inline bool scanner_is_matching(Scanner const *self, BlockKind kind, usize counter) {
    Node *top = scanner_top(self);
    if(!top) {
        return false;
    }

    if(counter == 0) {
        return top->kind == kind;
    }
    return top->kind == kind && top->counter == counter;
}
static inline Result scanner_serialize(Scanner const *self, QuickBuffer *qb) {
    Result ret = RESULT_OK;

    ret &= quick_buffer_write_usize(qb, self->len);
    ret &= quick_buffer_extend_bytes(qb, self->buffer, sizeof(Node) * self->len);

    return ret;
}

static inline Result scanner_deserialize(Scanner *self, QuickBuffer *qb) {
    Result ret = RESULT_OK;

    usize len = 0;
    ret &= quick_buffer_read_usize(qb, &len);
    if(self->capacity < len) {
        self->buffer = ts_realloc(self->buffer, len * sizeof(Node));
        self->capacity = len;
    }
    self->len = len;
    ret &= quick_buffer_read_bytes(qb, self->buffer, len * sizeof(Node));

    return ret;
}

static inline bool scanner_pop_kind(Scanner *self, BlockKind kind, usize counter) {
    if(scanner_is_matching(self, kind, counter)) {
        scanner_pop(self);
        return true;
    }

    return false;
}

static inline void scanner_pop(Scanner *self) {
    if(self->len == 0) {
        return;
    }
    self->len -= 1;
}

static inline void scanner_push(Scanner *self, BlockKind kind, usize counter) {
    const usize BUFFER_SIZE = TREE_SITTER_SERIALIZATION_BUFFER_SIZE - sizeof(usize);

    if(self->len == self->capacity) {
        usize grow_counter = BUFFER_SIZE / sizeof(Node) - self->capacity;
        if(grow_counter == 0) {
            return;
        }
        if(LIST_GROW_SIZE < grow_counter) {
            grow_counter = LIST_GROW_SIZE;
        }

        self->capacity = self->capacity + grow_counter;
        self->buffer = ts_realloc(self->buffer, sizeof(Node) * self->capacity);
    }

    Node *top = &(self->buffer[self->len++]);
    top->kind = kind;
    top->counter = counter;
}

static inline void scanner_init(Scanner *self) {
    bzero(self, sizeof(Scanner));
    self->buffer = ts_malloc(LIST_INIT_SIZE * sizeof(Node));
    self->capacity = LIST_INIT_SIZE;
}

static inline void scanner_free(Scanner *self) {
    ts_free(self->buffer);
    bzero(self, sizeof(Scanner));
}

static inline bool scanner_is_matching_raw_block(Scanner *self) {
    return scanner_is_matching(self, BLOCK_KIND_LISTING, 0) ||
           scanner_is_matching(self, BLOCK_KIND_FENCED, 0) ||
           scanner_is_matching(self, BLOCK_KIND_LITERAL, 0);
}

static inline Node *scanner_top(Scanner const *self) {
    if(self->len == 0) {
        return NULL;
    }

    return &(self->buffer[self->len - 1]);
}
