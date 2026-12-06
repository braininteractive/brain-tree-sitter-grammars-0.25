#include "tree_sitter/parser.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wctype.h>

#define TOKEN_COUNT 45

enum TokenType {
    BLOCK_COMMENT,
    RAW_STR_PART,
    RAW_STR_CONTINUING_INDICATOR,
    RAW_STR_END_PART,
    IMPLICIT_SEMI,
    EXPLICIT_SEMI,
    ARROW_OPERATOR,
    DOT_OPERATOR,
    CONJUNCTION_OPERATOR,
    DISJUNCTION_OPERATOR,
    NIL_COALESCING_OPERATOR,
    DOUBLE_OPTIONAL,
    EQUAL_SIGN,
    EQ_EQ,
    PLUS_THEN_WS,
    MINUS_THEN_WS,
    BANG,
    THROWS_KEYWORD,
    RETHROWS_KEYWORD,
    DEFAULT_KEYWORD,
    WHERE_KEYWORD,
    ELSE_KEYWORD,
    CATCH_KEYWORD,
    AS_KEYWORD,
    AS_QUEST,
    AS_BANG,
    ASYNC_KEYWORD,
    CUSTOM_OPERATOR,
    HASH_SYMBOL,
    DIRECTIVE_IF,
    DIRECTIVE_ELSEIF,
    DIRECTIVE_ELSE,
    DIRECTIVE_ENDIF,
    FAKE_TRY_BANG,
    CONDITION_BODY,
    COPY_KEYWORD,
    CONSUME_KEYWORD,
    UNSAFE_KEYWORD,
    FAKE_STR_TEXT,
    OBSERVERS_START,
    KEY_PATH_DOT,
    CUSTOM_POSTFIX_OPERATOR,
    EACH_KEYWORD,
    OPERATOR_NAME_BEFORE_GENERICS,
    YIELD_KEYWORD,
    EXTENDED_REGEX_WITH_HASHES
};

#define OPERATOR_COUNT 20

/// Identifies fixed operators by their position in the shared lookup tables.
enum OperatorIndex {
    /// Identifies the arrow operator.
    OPERATOR_INDEX_ARROW,
    /// Identifies the dot operator.
    OPERATOR_INDEX_DOT,
    /// Identifies the conjunction operator.
    OPERATOR_INDEX_CONJUNCTION,
    /// Identifies the disjunction operator.
    OPERATOR_INDEX_DISJUNCTION,
    /// Identifies the nil-coalescing operator.
    OPERATOR_INDEX_NIL_COALESCING,
    /// Identifies the assignment operator.
    OPERATOR_INDEX_EQUAL_SIGN,
    /// Identifies the equality operator.
    OPERATOR_INDEX_EQUALITY,
    /// Identifies the whitespace-sensitive plus operator.
    OPERATOR_INDEX_PLUS_THEN_WHITESPACE,
    /// Identifies the whitespace-sensitive minus operator.
    OPERATOR_INDEX_MINUS_THEN_WHITESPACE,
    /// Identifies the bang operator.
    OPERATOR_INDEX_BANG,
    /// Identifies the throws keyword.
    OPERATOR_INDEX_THROWS,
    /// Identifies the rethrows keyword.
    OPERATOR_INDEX_RETHROWS,
    /// Identifies the default keyword.
    OPERATOR_INDEX_DEFAULT,
    /// Identifies the where keyword.
    OPERATOR_INDEX_WHERE,
    /// Identifies the else keyword.
    OPERATOR_INDEX_ELSE,
    /// Identifies the catch keyword.
    OPERATOR_INDEX_CATCH,
    /// Identifies the as keyword.
    OPERATOR_INDEX_AS,
    /// Identifies the conditional cast operator.
    OPERATOR_INDEX_AS_QUESTION,
    /// Identifies the forced cast operator.
    OPERATOR_INDEX_AS_BANG,
    /// Identifies the async keyword.
    OPERATOR_INDEX_ASYNC
};

static const char *const OPERATORS[OPERATOR_COUNT] = {
    "->",
    ".",
    "&&",
    "||",
    "??",
    "=",
    "==",
    "+",
    "-",
    "!",
    "throws",
    "rethrows",
    "default",
    "where",
    "else",
    "catch",
    "as",
    "as?",
    "as!",
    "async"
};

enum IllegalTerminatorGroup {
    ALPHANUMERIC,
    OPERATOR_SYMBOLS,
    OPERATOR_OR_DOT,
    NON_WHITESPACE
};

static const enum IllegalTerminatorGroup OP_ILLEGAL_TERMINATORS[OPERATOR_COUNT] = {
    OPERATOR_SYMBOLS, // ->
    OPERATOR_OR_DOT,  // .
    OPERATOR_SYMBOLS, // &&
    OPERATOR_SYMBOLS, // ||
    OPERATOR_SYMBOLS, // ??
    OPERATOR_SYMBOLS, // =
    OPERATOR_SYMBOLS, // ==
    NON_WHITESPACE,   // +
    NON_WHITESPACE,   // -
    OPERATOR_SYMBOLS, // !
    ALPHANUMERIC,     // throws
    ALPHANUMERIC,     // rethrows
    ALPHANUMERIC,     // default
    ALPHANUMERIC,     // where
    ALPHANUMERIC,     // else
    ALPHANUMERIC,     // catch
    ALPHANUMERIC,     // as
    OPERATOR_SYMBOLS, // as?
    OPERATOR_SYMBOLS, // as!
    ALPHANUMERIC      // async
};

static const enum TokenType OP_SYMBOLS[OPERATOR_COUNT] = {
    ARROW_OPERATOR,
    DOT_OPERATOR,
    CONJUNCTION_OPERATOR,
    DISJUNCTION_OPERATOR,
    NIL_COALESCING_OPERATOR,
    EQUAL_SIGN,
    EQ_EQ,
    PLUS_THEN_WS,
    MINUS_THEN_WS,
    BANG,
    THROWS_KEYWORD,
    RETHROWS_KEYWORD,
    DEFAULT_KEYWORD,
    WHERE_KEYWORD,
    ELSE_KEYWORD,
    CATCH_KEYWORD,
    AS_KEYWORD,
    AS_QUEST,
    AS_BANG,
    ASYNC_KEYWORD
};

static const uint64_t OP_SYMBOL_SUPPRESSOR[OPERATOR_COUNT] = {
    0, // ARROW_OPERATOR,
    0, // DOT_OPERATOR,
    0, // CONJUNCTION_OPERATOR,
    0, // DISJUNCTION_OPERATOR,
    0, // NIL_COALESCING_OPERATOR,
    0, // EQUAL_SIGN,
    0, // EQ_EQ,
    0, // PLUS_THEN_WS,
    0, // MINUS_THEN_WS,
    1ULL << FAKE_TRY_BANG, // BANG,
        0, // THROWS_KEYWORD,
        0, // RETHROWS_KEYWORD,
        0, // DEFAULT_KEYWORD,
        0, // WHERE_KEYWORD,
        0, // ELSE_KEYWORD,
        0, // CATCH_KEYWORD,
        0, // AS_KEYWORD,
        0, // AS_QUEST,
        0, // AS_BANG,
        0, // ASYNC_KEYWORD
};

#define RESERVED_OP_COUNT 45

static const char *const RESERVED_OPS[RESERVED_OP_COUNT] = {
    "/",
    "=",
    "-",
    "+",
    "!",
    "*",
    "%",
    "<",
    ">",
    "&",
    "|",
    "^",
    "?",
    "~",
    ".",
    // Not `..`, which the grammar does not lex: like any operator of the user's, it is a custom one (`a .. b`).
    "->",
    "/*",
    "*/",
    "+=",
    "-=",
    "*=",
    "/=",
    "%=",
    ">>",
    "<<",
    "++",
    "--",
    "===",
    "...",
    "..<",
    // The standard library's other operators: overflow arithmetic and the compound assignments, which have their
    // precedence groups in the grammar (`&+` adds, `&*` multiplies, `&<<` shifts, `|=` assigns).
    "&+",
    "&-",
    "&*",
    "&<<",
    "&>>",
    "<<=",
    ">>=",
    "&=",
    "|=",
    "^=",
    "&+=",
    "&-=",
    "&*=",
    "&<<=",
    "&>>="
};

static bool is_cross_semi_token(enum TokenType op) {
    switch(op) {
    case ARROW_OPERATOR:
    case DOT_OPERATOR:
    case EQUAL_SIGN:
    case EQ_EQ:
    case PLUS_THEN_WS:
    case MINUS_THEN_WS:
    case THROWS_KEYWORD:
    case RETHROWS_KEYWORD:
    case DEFAULT_KEYWORD:
    case WHERE_KEYWORD:
    case ELSE_KEYWORD:
    case CATCH_KEYWORD:
    case AS_KEYWORD:
    case AS_QUEST:
    case AS_BANG:
    case ASYNC_KEYWORD:
    case CUSTOM_OPERATOR:
        return true;
    case BANG:
    default:
        return false;
    }
}

#define NON_CONSUMING_CROSS_SEMI_CHAR_COUNT 8
static const uint32_t NON_CONSUMING_CROSS_SEMI_CHARS[NON_CONSUMING_CROSS_SEMI_CHAR_COUNT] = {
    '?', ':', '{', '&', '|', '^', '<', '>'
};

/**
 * All possible results of having performed some sort of parsing.
 *
 * A parser can return a result along two dimensions:
 * 1. Should the scanner continue trying to find another result?
 * 2. Was some result produced by this parsing attempt?
 *
 * These are flattened into a single enum together. When the function returns one of the `TOKEN_FOUND` cases, it
 * will always populate its `symbol_result` field. When it returns one of the `STOP_PARSING` cases, callers should
 * immediately return (with the value, if there is one).
 */
enum ParseDirective {
    CONTINUE_PARSING_NOTHING_FOUND,
    CONTINUE_PARSING_TOKEN_FOUND,
    CONTINUE_PARSING_SLASH_CONSUMED,
    STOP_PARSING_NOTHING_FOUND,
    STOP_PARSING_TOKEN_FOUND,
    STOP_PARSING_END_OF_FILE
};

struct ScannerState {
    uint32_t ongoing_raw_str_hash_count;
    /// Whether the raw string being lexed is a multi-line one (`#"""`), which only `"""#` closes.
    bool ongoing_raw_str_is_multiline;
    /// After a block comment that a line break precedes or that contains one, one more than the column it ends at;
    /// otherwise 0. As in Swift, the token after it then starts a line (`f()` NEWLINE `/* c */ g()` is two
    /// statements): the scan that starts at that column, right after the comment, treats its whitespace as a line
    /// break. The scanner itself emits the comment (they nest), so it cannot emit `_implicit_semi` before it.
    uint32_t line_break_column;
};

void *tree_sitter_swift_external_scanner_create() {
    void *payload = calloc(1, sizeof(struct ScannerState));
    if (!payload) {
        fprintf(stderr, "tree-sitter-swift: out of memory allocating scanner state\n");
        exit(1);
    }
    return payload;
}

void tree_sitter_swift_external_scanner_destroy(void *payload) {
    free(payload);
}

void tree_sitter_swift_external_scanner_reset(void *payload) {
    struct ScannerState *state = (struct ScannerState *)payload;
    state->ongoing_raw_str_hash_count = 0;
    state->ongoing_raw_str_is_multiline = false;
    state->line_break_column = 0;
}

unsigned tree_sitter_swift_external_scanner_serialize(void *payload, char *buffer) {
    struct ScannerState *state = (struct ScannerState *)payload;
    uint32_t hash_count = state->ongoing_raw_str_hash_count;
    buffer[0] = (hash_count >> 24) & 0xff;
    buffer[1] = (hash_count >> 16) & 0xff;
    buffer[2] = (hash_count >> 8) & 0xff;
    buffer[3] = (hash_count) & 0xff;
    buffer[4] = state->ongoing_raw_str_is_multiline;
    uint32_t column = state->line_break_column;
    buffer[5] = (column >> 24) & 0xff;
    buffer[6] = (column >> 16) & 0xff;
    buffer[7] = (column >> 8) & 0xff;
    buffer[8] = (column) & 0xff;
    return 9;
}

void tree_sitter_swift_external_scanner_deserialize(
    void *payload,
    const char *buffer,
    unsigned length
) {
    struct ScannerState *initial = (struct ScannerState *)payload;
    initial->ongoing_raw_str_hash_count = 0;
    initial->ongoing_raw_str_is_multiline = false;
    initial->line_break_column = 0;
    if (length < 4) {
        return;
    }

    uint32_t hash_count = (
                              (((uint32_t) buffer[0]) << 24) |
                              (((uint32_t) buffer[1]) << 16) |
                              (((uint32_t) buffer[2]) << 8) |
                              (((uint32_t) buffer[3]))
                          );
    struct ScannerState *state = (struct ScannerState *)payload;
    state->ongoing_raw_str_hash_count = hash_count;
    state->ongoing_raw_str_is_multiline = length > 4 && buffer[4];
    if (length >= 9) {
        state->line_break_column = (
                                       (((uint32_t) (uint8_t) buffer[5]) << 24) |
                                       (((uint32_t) (uint8_t) buffer[6]) << 16) |
                                       (((uint32_t) (uint8_t) buffer[7]) << 8) |
                                       (((uint32_t) (uint8_t) buffer[8]))
                                   );
    }
}

static void advance(TSLexer *lexer) {
    lexer->advance(lexer, false);
}

static bool should_treat_as_wspace(int32_t character) {
    return iswspace(character) || (((int32_t) ';') == character);
}

static bool any_reserved_ops(uint8_t *encountered_reserved_ops) {
    for (int op_idx = 0; op_idx < RESERVED_OP_COUNT; op_idx++) {
        if (encountered_reserved_ops[op_idx] == 2) {
            return true;
        }
    }

    return false;
}

static bool is_legal_custom_operator(
    int32_t char_idx,
    int32_t first_char,
    int32_t cur_char
) {
    bool is_first_char = !char_idx;
    switch (cur_char) {
    case '=':
    case '-':
    case '+':
    case '!':
    case '%':
    case '<':
    case '>':
    case '&':
    case '|':
    case '^':
    case '?':
    case '~':
        return true;
    case '.':
        // Grammar allows `.` for any operator that starts with `.`
        return is_first_char || first_char == '.';
    case '*':
    case '/':
        // Not listed in the grammar, but `/*` and `//` can't be the start of an operator since they start comments
        return char_idx != 1 || first_char != '/';
    default:
        if (
            (cur_char >= 0x00A1 && cur_char <= 0x00A7) ||
            (cur_char == 0x00A9) ||
            (cur_char == 0x00AB) ||
            (cur_char == 0x00AC) ||
            (cur_char == 0x00AE) ||
            (cur_char >= 0x00B0 && cur_char <= 0x00B1) ||
            (cur_char == 0x00B6) ||
            (cur_char == 0x00BB) ||
            (cur_char == 0x00BF) ||
            (cur_char == 0x00D7) ||
            (cur_char == 0x00F7) ||
            (cur_char >= 0x2016 && cur_char <= 0x2017) ||
            (cur_char >= 0x2020 && cur_char <= 0x2027) ||
            (cur_char >= 0x2030 && cur_char <= 0x203E) ||
            (cur_char >= 0x2041 && cur_char <= 0x2053) ||
            (cur_char >= 0x2055 && cur_char <= 0x205E) ||
            (cur_char >= 0x2190 && cur_char <= 0x23FF) ||
            (cur_char >= 0x2500 && cur_char <= 0x2775) ||
            (cur_char >= 0x2794 && cur_char <= 0x2BFF) ||
            (cur_char >= 0x2E00 && cur_char <= 0x2E7F) ||
            (cur_char >= 0x3001 && cur_char <= 0x3003) ||
            (cur_char >= 0x3008 && cur_char <= 0x3020) ||
            (cur_char == 0x3030)
        ) {
            return true;
        } else if (
            (cur_char >= 0x0300 && cur_char <= 0x036f) ||
            (cur_char >= 0x1DC0 && cur_char <= 0x1DFF) ||
            (cur_char >= 0x20D0 && cur_char <= 0x20FF) ||
            (cur_char >= 0xFE00 && cur_char <= 0xFE0F) ||
            (cur_char >= 0xFE20 && cur_char <= 0xFE2F) ||
            (cur_char >= 0xE0100 && cur_char <= 0xE01EF)
        ) {
            return !is_first_char;
        } else {
            return false;
        }
    }
}

/// Collects valid fixed operators that can begin with the character.
static uint32_t collect_fixed_operator_candidates(
    int32_t character,
    const bool *valid_symbols,
    uint8_t *candidates
) {
    uint32_t count = 0;
    switch (character) {
    case '-':
        // `->` is one token wherever it appears, as Swift lexes it, never `-` then `>`: where the arrow is not valid,
        // the reading that meets it fails (`F<([Int]) -> [Int]> { $0 }` is not `F < ([Int]) - (>[Int]) > { $0 }`).
        candidates[count++] = OPERATOR_INDEX_ARROW;
        if (valid_symbols[MINUS_THEN_WS]) {
            candidates[count++] = OPERATOR_INDEX_MINUS_THEN_WHITESPACE;
        }
        break;
    case '.':
        if (valid_symbols[DOT_OPERATOR]) {
            candidates[count++] = OPERATOR_INDEX_DOT;
        }
        break;
    case '&':
        if (valid_symbols[CONJUNCTION_OPERATOR]) {
            candidates[count++] = OPERATOR_INDEX_CONJUNCTION;
        }
        break;
    case '|':
        if (valid_symbols[DISJUNCTION_OPERATOR]) {
            candidates[count++] = OPERATOR_INDEX_DISJUNCTION;
        }
        break;
    case '?':
        if (
            valid_symbols[NIL_COALESCING_OPERATOR] ||
            valid_symbols[DOUBLE_OPTIONAL]
        ) {
            candidates[count++] = OPERATOR_INDEX_NIL_COALESCING;
        }
        break;
    case '=':
        if (valid_symbols[EQUAL_SIGN]) {
            candidates[count++] = OPERATOR_INDEX_EQUAL_SIGN;
        }
        if (valid_symbols[EQ_EQ]) {
            candidates[count++] = OPERATOR_INDEX_EQUALITY;
        }
        break;
    case '+':
        if (valid_symbols[PLUS_THEN_WS]) {
            candidates[count++] = OPERATOR_INDEX_PLUS_THEN_WHITESPACE;
        }
        break;
    case '!':
        if (valid_symbols[BANG]) {
            candidates[count++] = OPERATOR_INDEX_BANG;
        }
        break;
    case 't':
        if (valid_symbols[THROWS_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_THROWS;
        }
        break;
    case 'r':
        if (valid_symbols[RETHROWS_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_RETHROWS;
        }
        break;
    case 'd':
        if (valid_symbols[DEFAULT_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_DEFAULT;
        }
        break;
    case 'w':
        if (valid_symbols[WHERE_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_WHERE;
        }
        break;
    case 'e':
        if (valid_symbols[ELSE_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_ELSE;
        }
        break;
    case 'c':
        if (valid_symbols[CATCH_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_CATCH;
        }
        break;
    case 'a':
        if (valid_symbols[AS_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_AS;
        }
        if (valid_symbols[AS_QUEST]) {
            candidates[count++] = OPERATOR_INDEX_AS_QUESTION;
        }
        if (valid_symbols[AS_BANG]) {
            candidates[count++] = OPERATOR_INDEX_AS_BANG;
        }
        if (valid_symbols[ASYNC_KEYWORD]) {
            candidates[count++] = OPERATOR_INDEX_ASYNC;
        }
        break;
    default:
        break;
    }
    return count;
}

/// Swift's `isRightBound` for the character after an operator: an operator is not right-bound before whitespace, a
/// closing bracket, `,`, `;`, `:` or the end of the file, nor before a `.` when it is left-bound (`x^.y` is postfix,
/// `^.y` prefix).
static bool operator_is_right_bound(TSLexer *lexer, bool left_bound) {
    if (lexer->eof(lexer)) {
        return false;
    }
    switch (lexer->lookahead) {
    case ')': case ']': case '}': case ',': case ';': case ':':
        return false;
    case '.':
        return !left_bound;
    default:
        return !iswspace(lexer->lookahead);
    }
}

static bool eat_operators(
    TSLexer *lexer,
    const bool *valid_symbols,
    bool mark_end,
    bool token_is_immediate,
    const int32_t prior_char,
    enum TokenType *symbol_result,
    bool *saw_reserved_operator
) {
    *saw_reserved_operator = false;
    int32_t first_char = prior_char ? prior_char : lexer->lookahead;
    bool possible_custom_operator = valid_symbols[CUSTOM_OPERATOR] &&
                                    is_legal_custom_operator(0, first_char, first_char);
    uint8_t possible_operators[4];
    uint32_t possible_operator_count = collect_fixed_operator_candidates(
                                           first_char,
                                           valid_symbols,
                                           possible_operators
                                       );
    if (possible_operator_count == 0 && !possible_custom_operator) {
        return false;
    }

    uint8_t reserved_operators[RESERVED_OP_COUNT];
    if (possible_custom_operator) {
        for (int op_idx = 0; op_idx < RESERVED_OP_COUNT; op_idx++) {
            reserved_operators[op_idx] = RESERVED_OPS[op_idx][0] == first_char;
        }
    }

    int32_t last_examined_char = first_char;
    int32_t second_char = 0;
    bool only_angle_brackets = true;
    // Whether the characters read so far make a legal operator of the user's. Unlike `possible_custom_operator`, not
    // falsified by the character after them, which the loop reads to end the run.
    bool legal_run = possible_custom_operator;

    int32_t str_idx = prior_char ? 1 : 0;
    int32_t full_match = -1;
    // Whether a comment follows the run: inside a run, `//` and `/*` start one, as in Swift's lexer, which ends the
    // operator before them (`x^/* c */`, `a =/* c */ b`). The run then ends as at whitespace, and the token before
    // the `/`, where its end is already marked.
    bool comment_follows = false;
    while(true) {
        // Look past a `/` inside the run, with the token's end kept before it. Not a second `/` at the start (`//` is
        // a comment, never a run), and only where this call marks the end: a caller that marks it itself sees the
        // `/` as part of the run, as before.
        bool past_slash = false;
        if (str_idx > 0 && lexer->lookahead == '/' && !(str_idx == 1 && first_char == '/') && mark_end) {
            lexer->mark_end(lexer);
            lexer->advance(lexer, false);
            past_slash = true;
            comment_follows = lexer->lookahead == '/' || lexer->lookahead == '*';
        }
        const int32_t cur = past_slash ? '/' : lexer->lookahead;
        uint32_t candidate_idx = 0;
        while (candidate_idx < possible_operator_count) {
            int op_idx = possible_operators[candidate_idx];

            if (OPERATORS[op_idx][str_idx] == '\0') {
                // Make sure that the operator is allowed to have the next character as its lookahead.
                enum IllegalTerminatorGroup illegal_terminators = OP_ILLEGAL_TERMINATORS[op_idx];
                switch (comment_follows ? ' ' : cur) {
                // See "Operators":
                // https://docs.swift.org/swift-book/ReferenceManual/LexicalStructure.html#ID418
                case '/':
                case '=':
                case '-':
                case '+':
                case '!':
                case '*':
                case '%':
                case '<':
                case '>':
                case '&':
                case '|':
                case '^':
                case '?':
                case '~':
                    if (illegal_terminators == OPERATOR_SYMBOLS) {
                        break;
                    } // Otherwise, intentionally fall through to the OPERATOR_OR_DOT case
                // fall through
                case '.':
                    if (illegal_terminators == OPERATOR_OR_DOT) {
                        break;
                    } // Otherwise, fall through to DEFAULT which checks its groups directly
                // fall through
                default:
                    if (iswalnum(cur) && illegal_terminators == ALPHANUMERIC) {
                        break;
                    }

                    if (!comment_follows && !iswspace(cur) && illegal_terminators == NON_WHITESPACE) {
                        break;
                    }

                    full_match = op_idx;
                    if (mark_end && !past_slash) {
                        lexer->mark_end(lexer);
                    }
                }

                possible_operator_count -= 1;
                possible_operators[candidate_idx] = possible_operators[possible_operator_count];
                continue;
            }

            if (OPERATORS[op_idx][str_idx] != cur) {
                possible_operator_count -= 1;
                possible_operators[candidate_idx] = possible_operators[possible_operator_count];
                continue;
            }

            candidate_idx += 1;
        }

        if (comment_follows) {
            break;
        }

        if (possible_custom_operator) {
            for (int op_idx = 0; op_idx < RESERVED_OP_COUNT; op_idx++) {
                if (!reserved_operators[op_idx]) {
                    continue;
                }

                if (RESERVED_OPS[op_idx][str_idx] == '\0') {
                    reserved_operators[op_idx] = 0;
                    continue;
                }

                if (RESERVED_OPS[op_idx][str_idx] != cur) {
                    reserved_operators[op_idx] = 0;
                    continue;
                }

                if (RESERVED_OPS[op_idx][str_idx + 1] == '\0') {
                    reserved_operators[op_idx] = 2;
                    continue;
                }
            }
        }

        possible_custom_operator = possible_custom_operator && is_legal_custom_operator(
                                       str_idx,
                                       first_char,
                                       cur
                                   );

        uint32_t encountered_ops = possible_operator_count;
        if (encountered_ops == 0) {
            if (!possible_custom_operator) {
                break;
            } else if (mark_end && full_match == -1 && !past_slash) {
                lexer->mark_end(lexer);
            }
        }

        last_examined_char = cur;
        if (str_idx == 1) {
            second_char = cur;
        }
        if (cur != '<' && cur != '>') {
            only_angle_brackets = false;
        }
        legal_run = possible_custom_operator;
        if (!past_slash) {
            lexer->advance(lexer, false);
        }
        str_idx += 1;

        if (encountered_ops == 0 && !is_legal_custom_operator(
                    str_idx,
                    first_char,
                    lexer->lookahead
                )) {
            break;
        }
    }

    if (full_match != -1) {
        // We have a match -- first see if that match has a symbol that suppresses it. For example, in `try!`, we do not
        // want to emit the `!` as a symbol in our scanner, because we want the parser to have the chance to parse it as
        // an immediate token.
        uint64_t suppressing_symbols = OP_SYMBOL_SUPPRESSOR[full_match];
        if (suppressing_symbols) {
            for (uint64_t suppressor = 0; suppressor < TOKEN_COUNT; suppressor++) {
                if (!(suppressing_symbols & 1ULL << suppressor)) {
                    continue;
                }

                // The suppressing symbol is valid in this position, so skip it.
                if (valid_symbols[suppressor]) {
                    return false;
                }
            }
        }
        enum TokenType matched_symbol = OP_SYMBOLS[full_match];
        if (
            matched_symbol == NIL_COALESCING_OPERATOR &&
            valid_symbols[DOUBLE_OPTIONAL]
        ) {
            if (!token_is_immediate && !valid_symbols[NIL_COALESCING_OPERATOR]) {
                return false;
            }
            matched_symbol = token_is_immediate
                             ? DOUBLE_OPTIONAL
                             : NIL_COALESCING_OPERATOR;
        }
        // A `==`, `&&` or `||` bound on the right where an operand starts is a user's prefix operator, by Swift's rule
        // (`let a = ==w`): the grammar reads these only as binary operators or as references (`xs.map(==)`). Not after
        // an operand (`a ==b`, where a postfix operator could come), not as a function's name (`func ==(lhs:`), and not
        // during error recovery.
        if (
            mark_end &&
            (matched_symbol == EQ_EQ || matched_symbol == CONJUNCTION_OPERATOR || matched_symbol == DISJUNCTION_OPERATOR) &&
            valid_symbols[CUSTOM_OPERATOR] &&
            !valid_symbols[CUSTOM_POSTFIX_OPERATOR] &&
            !valid_symbols[OPERATOR_NAME_BEFORE_GENERICS] &&
            !valid_symbols[RAW_STR_CONTINUING_INDICATOR] &&
            !comment_follows && operator_is_right_bound(lexer, false)
        ) {
            matched_symbol = CUSTOM_OPERATOR;
        }
        *symbol_result = matched_symbol;
        return true;
    }

    // `++` and `--`, which the grammar lexes itself as prefix and postfix operators (`--n`, `i++`).
    bool increment_or_decrement = str_idx == 2 && (first_char == '+' || first_char == '-') && second_char == first_char;

    // A left-bound operator that is not right-bound is postfix in Swift, whatever its characters: a user's postfix
    // operator (`fa^`, `x^.y`, `n%`). Not one that the grammar reads itself after an operand (`++`, `--`, `...`, `?`,
    // `!`), nor a run of `<` and `>`, which may close generic arguments. Not during error recovery.
    if (
        token_is_immediate &&
        mark_end &&
        legal_run &&
        valid_symbols[CUSTOM_POSTFIX_OPERATOR] &&
        !valid_symbols[RAW_STR_CONTINUING_INDICATOR] &&
        first_char != '.' && first_char != '?' && first_char != '!' &&
        !only_angle_brackets &&
        !increment_or_decrement &&
        (comment_follows || !operator_is_right_bound(lexer, true))
    ) {
        if (!comment_follows) lexer->mark_end(lexer);
        *symbol_result = CUSTOM_POSTFIX_OPERATOR;
        return true;
    }

    // A `~`, `++` or `--` between operands, bound on both sides or on neither, is binary by Swift's rule: a user's
    // operator (`a ~ b`, `xs ++ ys`), as Swift's own are unary only, which the grammar lexes itself (`~x`, `i++`).
    // Not during error recovery.
    if (
        mark_end &&
        legal_run &&
        (increment_or_decrement || (str_idx == 1 && first_char == '~')) &&
        valid_symbols[CUSTOM_POSTFIX_OPERATOR] &&
        !valid_symbols[RAW_STR_CONTINUING_INDICATOR] &&
        token_is_immediate == (!comment_follows && operator_is_right_bound(lexer, token_is_immediate))
    ) {
        if (!comment_follows) lexer->mark_end(lexer);
        *symbol_result = CUSTOM_OPERATOR;
        return true;
    }

    // An operator that starts an operand, bound to it on the right, is prefix in Swift: where the grammar lexes it
    // itself only as a binary operator (`^t`, `*p`, `%x`, `|x`, `<<x`), it is a user's prefix operator. Not one
    // that the grammar reads as prefix itself (`-`, `+`, `!`, `&`, `~`, `++`, `--`, `...`, `..<`, an implicit
    // member's `.`), nor `=`, `->`, a `?` or a `/` (a regex literal's start). Not as a function's name, where no
    // operand starts (`func +=(lhs:`), and not during error recovery.
    bool grammar_prefix_run = first_char == '.' || first_char == '/' || first_char == '?' || increment_or_decrement ||
                              (str_idx == 2 && first_char == '-' && second_char == '>') ||
                              (str_idx == 1 && (first_char == '-' || first_char == '+' || first_char == '!' ||
                                                first_char == '&' || first_char == '~' || first_char == '='));
    if (
        mark_end &&
        legal_run &&
        valid_symbols[CUSTOM_OPERATOR] &&
        !valid_symbols[CUSTOM_POSTFIX_OPERATOR] &&
        !valid_symbols[OPERATOR_NAME_BEFORE_GENERICS] &&
        !valid_symbols[RAW_STR_CONTINUING_INDICATOR] &&
        any_reserved_ops(reserved_operators) &&
        !grammar_prefix_run &&
        !comment_follows && operator_is_right_bound(lexer, false)
    ) {
        lexer->mark_end(lexer);
        *symbol_result = CUSTOM_OPERATOR;
        return true;
    }

    // An operator function's name that ends in `<` before a name (`func ==<T>`, `func <<T>`): the `<` opens the
    // function's generic parameters, as Swift splits it there, and the name ends before it, where the loop last
    // marked the end. Anywhere else the `<` is the operator's (`infix operator <<<: P`, `f<<<g`, `xs[a, ..<n]`).
    int32_t next = lexer->lookahead;
    if (
        mark_end &&
        legal_run &&
        valid_symbols[OPERATOR_NAME_BEFORE_GENERICS] &&
        !valid_symbols[RAW_STR_CONTINUING_INDICATOR] &&
        str_idx >= 2 &&
        last_examined_char == '<' &&
        (iswalpha(next) || next == '_' || next == '`')
    ) {
        *symbol_result = OPERATOR_NAME_BEFORE_GENERICS;
        return true;
    }

    if (possible_custom_operator && !any_reserved_ops(reserved_operators)) {
        if (mark_end && !comment_follows) {
            lexer->mark_end(lexer);
        }
        *symbol_result = CUSTOM_OPERATOR;
        return true;
    }

    // The whole run is an operator that the grammar lexes itself (`*`, `%`, `===`, `+=`, `...`); the lexer stands
    // right after it.
    *saw_reserved_operator = possible_custom_operator;
    return false;
}

static enum ParseDirective eat_comment(
    TSLexer *lexer,
    const bool *valid_symbols,
    bool mark_end,
    enum TokenType *symbol_result,
    bool *contains_line_break
) {
    if (lexer->lookahead != '/') {
        return CONTINUE_PARSING_NOTHING_FOUND;
    }

    advance(lexer);

    if (lexer->lookahead != '*') {
        return CONTINUE_PARSING_SLASH_CONSUMED;
    }

    advance(lexer);

    bool after_star = false;
    unsigned nesting_depth = 1;
    for (;;) {
        switch (lexer->lookahead) {
        case '\0':
            return STOP_PARSING_END_OF_FILE;
        case '*':
            advance(lexer);
            after_star = true;
            break;
        case '/':
            if (after_star) {
                advance(lexer);
                after_star = false;
                nesting_depth--;
                if (nesting_depth == 0) {
                    if (mark_end) {
                        lexer->mark_end(lexer);
                    }
                    *symbol_result = BLOCK_COMMENT;
                    return STOP_PARSING_TOKEN_FOUND;
                }
            } else {
                advance(lexer);
                after_star = false;
                if (lexer->lookahead == '*') {
                    nesting_depth++;
                    advance(lexer);
                }
            }
            break;
        case '\n':
        case '\r':
            if (contains_line_break) {
                *contains_line_break = true;
            }
            advance(lexer);
            after_star = false;
            break;
        default:
            advance(lexer);
            after_star = false;
            break;
        }
    }
}

/// Looks past `name:` (one identifier, then a single colon) for a `{` on the same line, consuming what it reads.
static bool labeled_closure_follows(TSLexer *lexer) {
    if (!(iswalpha(lexer->lookahead) || lexer->lookahead == '_')) {
        return false;
    }
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '_') {
        advance(lexer);
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }
    if (lexer->lookahead != ':') {
        return false;
    }
    advance(lexer);
    if (lexer->lookahead == ':') {
        return false;
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }
    return lexer->lookahead == '{';
}

static enum ParseDirective eat_whitespace(
    TSLexer *lexer,
    const bool *valid_symbols,
    enum TokenType *symbol_result,
    bool *saw_line_break,
    bool line_break_before
) {
    // Right after a block comment that a line break precedes or that contains one, as if the whitespace had one (see
    // `line_break_column`). A semicolon emitted here before any whitespace is empty.
    enum ParseDirective ws_directive = line_break_before
                                       ? CONTINUE_PARSING_TOKEN_FOUND
                                       : CONTINUE_PARSING_NOTHING_FOUND;
    if (line_break_before) {
        *saw_line_break = true;
        lexer->mark_end(lexer);
    }
    bool semi_is_valid = valid_symbols[IMPLICIT_SEMI] && valid_symbols[EXPLICIT_SEMI];
    uint32_t lookahead;
    while (should_treat_as_wspace(lookahead = lexer->lookahead)) {
        if (lookahead == ';') {
            if (semi_is_valid) {
                ws_directive = STOP_PARSING_TOKEN_FOUND;
                lexer->advance(lexer, false);
                // The `;` is the token, even after whitespace already marked as its end (`f() ; g()`).
                lexer->mark_end(lexer);
            }

            break;
        }

        lexer->advance(lexer, true);

        lexer->mark_end(lexer);

        if (lookahead == '\n' || lookahead == '\r') {
            *saw_line_break = true;
        }

        if (ws_directive == CONTINUE_PARSING_NOTHING_FOUND && (lookahead == '\n' || lookahead == '\r')) {
            ws_directive = CONTINUE_PARSING_TOKEN_FOUND;
        }
    }

    enum ParseDirective any_comment = CONTINUE_PARSING_NOTHING_FOUND;
    if (ws_directive == CONTINUE_PARSING_TOKEN_FOUND && lookahead == '/') {
        bool has_seen_single_comment = false;
        while (lexer->lookahead == '/') {
            // It's possible that this is a comment - start an exploratory mission to find out, and if it is, look for what
            // comes after it. We care about what comes after it for the purpose of suppressing the newline.

            enum TokenType multiline_comment_result;
            any_comment = eat_comment(lexer, valid_symbols, /* mark_end */ false, &multiline_comment_result, NULL);
            if (any_comment == STOP_PARSING_TOKEN_FOUND) {
                // This is a multiline comment. This scanner should be parsing those, so we might want to bail out and
                // emit it instead. However, we only want to do that if we haven't advanced through a _single_ line
                // comment on the way - otherwise that will get lumped into this.
                if (!has_seen_single_comment) {
                    lexer->mark_end(lexer);
                    *symbol_result = multiline_comment_result;
                    return STOP_PARSING_TOKEN_FOUND;
                }
            } else if (any_comment == STOP_PARSING_END_OF_FILE) {
                return STOP_PARSING_END_OF_FILE;
            } else if (any_comment == CONTINUE_PARSING_SLASH_CONSUMED) {
                // We accidentally ate a slash -- we should actually bail out, say we saw nothing, and let the next pass
                // take it from after the newline.
                return CONTINUE_PARSING_SLASH_CONSUMED;
            } else if (lexer->lookahead == '/') {
                // There wasn't a multiline comment, which we know means that the comment parser ate its `/` and then
                // bailed out. If it had seen anything comment-like after that first `/` it would have continued going
                // and eventually had a well-formed comment or an EOF. Thus, if we're currently looking at a `/`, it's
                // the second one of those and it means we have a single-line comment.
                has_seen_single_comment = true;
                while (lexer->lookahead != '\n' && lexer->lookahead != '\0') {
                    lexer->advance(lexer, true);
                }
            } else if (iswspace(lexer->lookahead)) {
                // We didn't see any type of comment - in fact, we saw an operator that we don't normally treat as an
                // operator. Still, this is a reason to stop parsing.
                return STOP_PARSING_NOTHING_FOUND;
            }

            // If we skipped through some comment, we're at whitespace now, so advance.
            while(iswspace(lexer->lookahead)) {
                any_comment = CONTINUE_PARSING_NOTHING_FOUND; // We're advancing, so clear out the comment
                lexer->advance(lexer, true);
            }
        }

        enum TokenType operator_result;
        bool saw_reserved_operator;
        bool saw_operator = eat_operators(
                                lexer,
                                valid_symbols,
                                /* mark_end */ false,
                                /* token_is_immediate */ false,
                                '\0',
                                &operator_result,
                                &saw_reserved_operator
                            );
        if (saw_operator || (saw_reserved_operator && iswspace(lexer->lookahead))) {
            // The operator we saw should suppress the newline, so bail out. A binary operator that the grammar lexes
            // itself does too (see the end of `tree_sitter_swift_external_scanner_scan`).
            return STOP_PARSING_NOTHING_FOUND;
        } else {
            // Promote the implicit newline to an explicit one so we don't check for operators again.
            *symbol_result = IMPLICIT_SEMI;
            ws_directive = STOP_PARSING_TOKEN_FOUND;
        }
    }

    // Let's consume operators that can live after a "semicolon" style newline. Before we do that, though, we want to
    // check for a set of characters that we do not consume, but that still suppress the semi.
    if (ws_directive == CONTINUE_PARSING_TOKEN_FOUND) {
        for (int i = 0; i < NON_CONSUMING_CROSS_SEMI_CHAR_COUNT; i++) {
            if (NON_CONSUMING_CROSS_SEMI_CHARS[i] == lookahead) {
                return CONTINUE_PARSING_NOTHING_FOUND;
            }
        }
    }

    if (semi_is_valid && ws_directive != CONTINUE_PARSING_NOTHING_FOUND) {
        // If the upcoming token is a compiler directive (`#if`/`#elseif`/`#else`/`#endif`) that is
        // valid in this parse state, prefer emitting the directive over an implicit semicolon. This
        // matters when a directive is the *first* member of a type body (e.g. a `#if` directly after
        // a `{`): there both a separator-style semi and the directive are valid, but the semi has no
        // slot in the grammar, so emitting it produces a spurious error. Suppressing the semi here
        // lets the directive be scanned instead. In a genuine separator position (e.g. between two
        // members) the directive tokens are not valid until the semi has been consumed, so this does
        // not interfere with using a newline as a member/statement separator.
        bool directive_is_valid = valid_symbols[DIRECTIVE_IF] || valid_symbols[DIRECTIVE_ELSEIF] ||
            valid_symbols[DIRECTIVE_ELSE] || valid_symbols[DIRECTIVE_ENDIF];
        if (lookahead == '#' && directive_is_valid) {
            return CONTINUE_PARSING_NOTHING_FOUND;
        }

        // A labeled trailing closure on the line after the previous closure (`}` NEWLINE `onError: { e in`): `name:`
        // followed by `{` never starts a statement (a statement label precedes a loop, `if`, `switch` or `do`). Looked
        // for only where no keyword that continues a statement across the newline (`else`, `catch`, `as`, ...) may
        // start: after an identifier, the caller would only have emitted the semicolon, which this then does itself.
        uint8_t keyword_candidates[4];
        if (
            ws_directive == CONTINUE_PARSING_TOKEN_FOUND &&
            (iswalpha(lookahead) || lookahead == '_') &&
            collect_fixed_operator_candidates(lookahead, valid_symbols, keyword_candidates) == 0
        ) {
            if (labeled_closure_follows(lexer)) {
                return STOP_PARSING_NOTHING_FOUND;
            }
            *symbol_result = IMPLICIT_SEMI;
            return STOP_PARSING_TOKEN_FOUND;
        }

        *symbol_result = lookahead == ';' ? EXPLICIT_SEMI : IMPLICIT_SEMI;
        return ws_directive;
    }

    return CONTINUE_PARSING_NOTHING_FOUND;
}

#define DIRECTIVE_COUNT 4
static const char *const DIRECTIVES[OPERATOR_COUNT] = {
    "if",
    "elseif",
    "else",
    "endif"
};

static const enum TokenType DIRECTIVE_SYMBOLS[DIRECTIVE_COUNT] = {
    DIRECTIVE_IF,
    DIRECTIVE_ELSEIF,
    DIRECTIVE_ELSE,
    DIRECTIVE_ENDIF
};

static enum TokenType find_possible_compiler_directive(TSLexer *lexer) {
    bool possible_directives[DIRECTIVE_COUNT];
    for (int dir_idx = 0; dir_idx < DIRECTIVE_COUNT; dir_idx++) {
        possible_directives[dir_idx] = true;
    }

    int32_t str_idx = 0;
    int32_t full_match = -1;
    while(true) {
        for (int dir_idx = 0; dir_idx < DIRECTIVE_COUNT; dir_idx++) {
            if (!possible_directives[dir_idx]) {
                continue;
            }

            uint8_t expected_char = DIRECTIVES[dir_idx][str_idx];
            if (expected_char == '\0') {
                full_match = dir_idx;
                lexer->mark_end(lexer);
                // The directive has matched in full. Stop considering it: at the
                // end of input the lookahead is 0 as well, and comparing it with
                // the terminator would carry the match past the end of the string.
                possible_directives[dir_idx] = false;
                continue;
            }

            if (expected_char != lexer->lookahead) {
                possible_directives[dir_idx] = false;
                continue;
            }
        }

        uint8_t match_count = 0;
        for (int dir_idx = 0; dir_idx < DIRECTIVE_COUNT; dir_idx += 1) {
            if (possible_directives[dir_idx]) {
                match_count += 1;
            }
        }

        if (match_count == 0) {
            break;
        }

        lexer->advance(lexer, false);
        str_idx += 1;
    }

    if (full_match == -1) {
        // No compiler directive found, so just match the starting symbol
        return HASH_SYMBOL;
    }

    return DIRECTIVE_SYMBOLS[full_match];
}

/// An extended regex literal with two or more `#` (SE-0354), past its `#`s, the lookahead its opening `/`:
/// `##/a/#b/##`. As in Swift, it ends at the first `/` that as many `#` follow and no `\` escapes, on the same line;
/// opened by a line break (`##/` NEWLINE), at the first such `/` that starts a line, after spaces or tabs. One `#`
/// stays the grammar's (`_extended_regex_literal`, `_multiline_regex_literal`).
static bool eat_extended_regex_with_hashes(TSLexer *lexer, uint32_t hash_count) {
    advance(lexer);
    bool is_multiline = lexer->lookahead == '\n' || lexer->lookahead == '\r';
    bool at_line_start = false;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '\n' || c == '\r') {
            if (!is_multiline) {
                return false;
            }
            at_line_start = true;
            advance(lexer);
        } else if (c == '\\') {
            advance(lexer);
            if (lexer->eof(lexer) || (!is_multiline && (lexer->lookahead == '\n' || lexer->lookahead == '\r'))) {
                return false;
            }
            at_line_start = false;
            advance(lexer);
        } else if (c == '/' && (!is_multiline || at_line_start)) {
            advance(lexer);
            uint32_t closing_hashes = 0;
            while (lexer->lookahead == '#' && closing_hashes < hash_count) {
                closing_hashes += 1;
                advance(lexer);
            }
            if (closing_hashes == hash_count) {
                lexer->mark_end(lexer);
                return true;
            }
            at_line_start = false;
        } else {
            at_line_start = at_line_start && (c == ' ' || c == '\t');
            advance(lexer);
        }
    }
    return false;
}

static bool eat_raw_str_part(
    struct ScannerState *state,
    TSLexer *lexer,
    const bool *valid_symbols,
    enum TokenType *symbol_result
) {
    uint32_t hash_count = state->ongoing_raw_str_hash_count;
    bool is_multiline = state->ongoing_raw_str_is_multiline;
    // Only while on the line of the opening delimiter: how many `"` start the text, and whether anything else has.
    bool on_opening_line = false;
    uint32_t leading_quotes = 0;
    bool past_leading_quotes = false;
    if (!valid_symbols[RAW_STR_PART]) {
        return false;
    } else if (hash_count == 0) {
        // If this is a raw_str_part, it's the first one - look for hashes
        while (lexer->lookahead == '#') {
            hash_count += 1;
            advance(lexer);
        }

        if (hash_count == 0) {
            return false;
        }

        if (lexer->lookahead == '"') {
            advance(lexer);
            on_opening_line = true;
            is_multiline = false;
        } else if (hash_count == 1) {
            lexer->mark_end(lexer);
            *symbol_result = find_possible_compiler_directive(lexer);
            return true;
        } else if (lexer->lookahead == '/' && valid_symbols[EXTENDED_REGEX_WITH_HASHES]) {
            if (!eat_extended_regex_with_hashes(lexer, hash_count)) {
                return false;
            }
            *symbol_result = EXTENDED_REGEX_WITH_HASHES;
            return true;
        } else {
            return false;
        }

    } else if (valid_symbols[RAW_STR_CONTINUING_INDICATOR]) {
        // This is the end of an interpolation - now it's another raw_str_part. This is a synthetic
        // marker to tell us that the grammar just consumed a `(` symbol to close a raw
        // interpolation (since we don't want to fire on every `(` in existence). We don't have
        // anything to do except continue.
    } else {
        return false;
    }

    // We're in a state where anything other than `hash_count` hash symbols in a row should be eaten
    // and is part of a string.
    // The last character _before_ the hashes will tell us what happens next.
    // Matters are also complicated by the fact that we don't want to consume every character we
    // visit; if we see a `\#(`, for instance, with the appropriate number of hash symbols, we want
    // to end our parsing _before_ that sequence. This allows highlighting tools to treat that as a
    // separate token.
    //
    // As in Swift's lexer, `#"""` opens a multi-line raw string when no `"` and the hashes close a single-line one
    // on the same line (`#"""#` is the text `"`): only `"""` and the hashes close it, so a `"#` in its text is text.
    uint32_t quote_run = 0; // `"` characters right before the lookahead
    while (lexer->lookahead != '\0') {
        uint8_t last_char = '\0';
        lexer->mark_end(lexer); // We always want to parse thru the start of the string so far
        // Advance through anything that isn't a hash symbol, because we want to count those.
        while (lexer->lookahead != '#' && lexer->lookahead != '\0') {
            last_char = lexer->lookahead;
            advance(lexer);
            quote_run = last_char == '"' ? quote_run + 1 : 0;
            if (on_opening_line) {
                if (last_char == '\n') {
                    on_opening_line = false;
                    is_multiline = leading_quotes >= 2;
                } else if (last_char == '"' && !past_leading_quotes) {
                    leading_quotes += 1;
                } else {
                    past_leading_quotes = true;
                }
            }
            if (last_char != '\\' || lexer->lookahead == '\\') {
                // Mark a new end, but only if we didn't just advance past a `\` symbol, since we
                // don't want to consume that. Exception: if this is a `\` that happens _right
                // after_ another `\`, we for some reason _do_ want to consume that, because
                // apparently that is parsed as a literal `\` followed by something escaped.
                lexer->mark_end(lexer);
            }
        }

        // We hit at least one hash - count them and see if they match.
        uint32_t current_hash_count = 0;
        while (lexer->lookahead == '#' && current_hash_count < hash_count) {
            current_hash_count += 1;
            advance(lexer);
        }

        // If we saw exactly the right number of hashes, one of four things is true:
        // 1. We're trying to interpolate into this string.
        // 2. The string just ended.
        // 3. This is an escape (`\#n`, `\#"`, `\#\`).
        // 4. This was just some hash characters doing nothing important.
        if (current_hash_count == hash_count) {
            if (last_char == '\\' && lexer->lookahead == '(') {
                // Interpolation case! Don't consume those chars; they get saved for grammar.js.
                *symbol_result = RAW_STR_PART;
                state->ongoing_raw_str_hash_count = hash_count;
                // Text after the opening delimiter of a multi-line string is not allowed.
                state->ongoing_raw_str_is_multiline = is_multiline && !on_opening_line;
                return true;
            } else if (is_multiline ? quote_run >= 3 : last_char == '"') {
                // The string is finished! Mark the end here, on the very last hash symbol.
                lexer->mark_end(lexer);
                *symbol_result = RAW_STR_END_PART;
                state->ongoing_raw_str_hash_count = 0;
                state->ongoing_raw_str_is_multiline = false;
                return true;
            } else if (last_char == '\\' && lexer->lookahead != '\0') {
                // The escaped character is text: an escaped `\` starts no escape and an escaped `"` closes nothing
                // (`#"\#\#(x)"#` is the text `\#(x)`).
                advance(lexer);
            }
            // Nothing special happened - let the string continue.
        }
        quote_run = 0;
    }

    return false;
}

/// Advances past a string literal whose opening `"` is the lookahead (`"..."` or `"""..."""`, escapes included).
static void skip_string_literal(TSLexer *lexer) {
    lexer->advance(lexer, false);
    bool multiline = false;
    if (lexer->lookahead == '"') {
        lexer->advance(lexer, false);
        if (lexer->lookahead != '"') {
            return; // `""`
        }
        lexer->advance(lexer, false);
        multiline = true;
    }
    uint32_t quotes = 0;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        lexer->advance(lexer, false);
        if (c == '\\') {
            if (!lexer->eof(lexer)) {
                lexer->advance(lexer, false);
            }
            quotes = 0;
        } else if (c == '"') {
            quotes += 1;
            if (!multiline || quotes == 3) {
                return;
            }
        } else if (c == '\n' && !multiline) {
            return;
        } else {
            quotes = 0;
        }
    }
}

/// Advances past whitespace and comments; reports whether a line break was among them.
static bool skip_trivia(TSLexer *lexer) {
    bool saw_line_break = false;
    while (!lexer->eof(lexer)) {
        if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
            saw_line_break = true;
            lexer->advance(lexer, false);
        } else if (iswspace(lexer->lookahead)) {
            lexer->advance(lexer, false);
        } else if (lexer->lookahead == '/') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '/') {
                while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                    lexer->advance(lexer, false);
                }
            } else if (lexer->lookahead == '*') {
                lexer->advance(lexer, false);
                int depth = 1;
                while (!lexer->eof(lexer) && depth > 0) {
                    int32_t c = lexer->lookahead;
                    lexer->advance(lexer, false);
                    if (c == '*' && lexer->lookahead == '/') {
                        lexer->advance(lexer, false);
                        depth -= 1;
                    } else if (c == '/' && lexer->lookahead == '*') {
                        lexer->advance(lexer, false);
                        depth += 1;
                    } else if (c == '\n') {
                        saw_line_break = true;
                    }
                }
            } else {
                return saw_line_break; // a `/` operator: the caller looks at what follows it
            }
        } else {
            break;
        }
    }
    return saw_line_break;
}

/// Swift's rule (`isValidTrailingClosure`) for a `{` after an expression where a condition's block may start
/// (`if`, `while`, `for`, `switch`, `catch`): it starts a trailing closure only if the token after it is on its line
/// and the matching `}` is followed by `{`, `where` or `,`, or, on the same line, by `[`, `(`, `.`, `?`, `!`, an
/// operator, `is` or `as` (`for x in xs.filter { $0 > 1 } {`). Advances past the group.
static bool brace_group_is_trailing_closure(TSLexer *lexer) {
    lexer->advance(lexer, false); // `{`
    while (!lexer->eof(lexer) && (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
        lexer->advance(lexer, false);
    }
    if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
        return false;
    }
    int depth = 1;
    while (!lexer->eof(lexer) && depth > 0) {
        int32_t c = lexer->lookahead;
        if (c == '"') {
            skip_string_literal(lexer);
            continue;
        }
        if (c == '/') {
            skip_trivia(lexer);
            if (lexer->lookahead != '/') {
                continue;
            }
            lexer->advance(lexer, false);
            continue;
        }
        if (c == '{') {
            depth += 1;
        } else if (c == '}') {
            depth -= 1;
        }
        lexer->advance(lexer, false);
    }
    if (depth > 0) {
        return false;
    }
    bool saw_line_break = skip_trivia(lexer);
    int32_t c = lexer->lookahead;
    if (c == '{' || c == ',') {
        return true;
    }
    if (c == 'w' || c == 'i' || c == 'a') {
        // `where` on any line; `is` and `as` only on the same line
        const char *word = c == 'w' ? "where" : (c == 'i' ? "is" : "as");
        for (const char *p = word; *p; p++) {
            if (lexer->lookahead != *p) {
                return false;
            }
            lexer->advance(lexer, false);
        }
        bool whole_word = !iswalnum(lexer->lookahead) && lexer->lookahead != '_';
        return whole_word && (c == 'w' || !saw_line_break);
    }
    if (saw_line_break) {
        return false;
    }
    switch (c) {
    case '[': case '(': case '.': case '?': case '!':
    case '+': case '-': case '*': case '/': case '%': case '<': case '>': case '=': case '&': case '|': case '^':
    case '~':
        return true;
    default:
        return false;
    }
}

/// Swift's rule (`atStartOfGetSetAccessor`) for a `{` after a variable's initial value: it opens the variable's
/// observers, never a trailing closure, when `willSet` or `didSet` comes first in it, after any attributes
/// (`{ @MainActor didSet {`). Advances past what it reads.
static bool brace_opens_observers(TSLexer *lexer) {
    lexer->advance(lexer, false); // `{`
    skip_trivia(lexer);
    while (lexer->lookahead == '@') {
        lexer->advance(lexer, false);
        if (!iswalpha(lexer->lookahead) && lexer->lookahead != '_') {
            return false;
        }
        while (iswalnum(lexer->lookahead) || lexer->lookahead == '_') {
            lexer->advance(lexer, false);
        }
        skip_trivia(lexer);
        if (lexer->lookahead == '(') {
            int depth = 0;
            while (!lexer->eof(lexer)) {
                int32_t c = lexer->lookahead;
                if (c == '"') {
                    skip_string_literal(lexer);
                    continue;
                }
                lexer->advance(lexer, false);
                if (c == '(') {
                    depth += 1;
                } else if (c == ')' && --depth == 0) {
                    break;
                }
            }
            skip_trivia(lexer);
        }
    }
    const char *word = lexer->lookahead == 'w' ? "willSet" : (lexer->lookahead == 'd' ? "didSet" : NULL);
    if (word == NULL) {
        return false;
    }
    for (const char *p = word; *p; p++) {
        if (lexer->lookahead != *p) {
            return false;
        }
        lexer->advance(lexer, false);
    }
    return !iswalnum(lexer->lookahead) && lexer->lookahead != '_';
}

/// Advances past the bracketed group at the lookahead (`(...)` or `[...]`, nesting and string literals included) and
/// reports whether what follows it on its line continues a statement that the group starts: a member access, an
/// optional or forced unwrap, an assignment (`=` but not `==`), a subscript or a call. A function type
/// (`(Int) -> Void`), closure parameters (`(x) in`) or anything else answers no.
static bool bracket_group_starts_statement(TSLexer *lexer) {
    int depth = 0;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '"') {
            lexer->advance(lexer, false);
            while (!lexer->eof(lexer) && lexer->lookahead != '"' && lexer->lookahead != '\n') {
                if (lexer->lookahead == '\\') {
                    lexer->advance(lexer, false);
                    if (lexer->eof(lexer)) {
                        return false;
                    }
                }
                lexer->advance(lexer, false);
            }
            if (lexer->lookahead != '"') {
                return false;
            }
            lexer->advance(lexer, false);
            continue;
        }
        if (c == '(' || c == '[' || c == '{') {
            depth++;
        } else if (c == ')' || c == ']' || c == '}') {
            depth--;
            if (depth == 0) {
                lexer->advance(lexer, false);
                break;
            }
        }
        lexer->advance(lexer, false);
    }
    if (depth != 0) {
        return false;
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, false);
    }
    switch (lexer->lookahead) {
        case '.':
        case '?':
        case '!':
        case '[':
        case '(':
            return true;
        case '=':
            lexer->advance(lexer, false);
            return lexer->lookahead != '=';
        default:
            return false;
    }
}

/// Called with the lexer just past a `/` where an expression may start. Swift reads a regex literal there when the
/// rest of the line closes one (SE-0354), as the grammar's `_oneline_regex_literal` does: then this reports nothing
/// and leaves the literal to the grammar. Otherwise the `/` begins a prefix operator applied to what follows it, as in
/// a case path (`/Action.child`), and this reports that operator. With no operand after it, it is an operator
/// reference (`qux(/^, /)`): reported as `eat_operators` would, a lone `/` or `/=` being left to the grammar.
static bool eat_prefix_slash_operator(TSLexer *lexer) {
    // The operator: the `/` and any operator characters after it.
    int32_t op_length = 1;
    int32_t op_last = '/';
    while (is_legal_custom_operator(op_length, '/', lexer->lookahead)) {
        if (lexer->lookahead == '/' || lexer->lookahead == '*') {
            // A `/` or `*` here could start a comment or close a regex: leave those to the grammar.
            return false;
        }
        op_last = lexer->lookahead;
        advance(lexer);
        op_length += 1;
    }
    lexer->mark_end(lexer);

    int32_t next = lexer->lookahead;
    bool has_operand = iswalnum(next) || next == '_' || next == '$' || next == '.' || next == '(' ||
                       next == '[' || next == '\\' || next == '`' || next >= 0x80;

    // Would the line close a regex literal? Its content holds no `/` but an escaped one (`\/`), and the character
    // before the closing `/` is not a space or tab but an escaped one (the grammar's `_oneline_regex_literal`).
    int32_t last = op_last;
    bool last_escaped = false;
    while (!lexer->eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
        if (lexer->lookahead == '\\') {
            advance(lexer);
            if (lexer->eof(lexer) || lexer->lookahead == '\n' || lexer->lookahead == '\r') {
                break;
            }
            last = lexer->lookahead;
            last_escaped = true;
            advance(lexer);
            continue;
        }
        if (lexer->lookahead == '/') {
            if (last_escaped || (last != '/' && last != ' ' && last != '\t')) {
                return false;
            }
            break;
        }
        last = lexer->lookahead;
        last_escaped = false;
        advance(lexer);
    }

    if (has_operand) {
        return true;
    }
    return op_length > 1 && !(op_length == 2 && op_last == '=');
}

/// Whether `c` may be part of an operator (`+`, `==`, `?`); a `.` only in one that starts with a dot.
static bool is_operator_char(int32_t c) {
    switch (c) {
    case '/': case '=': case '-': case '+': case '!': case '*': case '%':
    case '<': case '>': case '&': case '|': case '^': case '~': case '?':
        return true;
    default:
        return false;
    }
}

/// Advances past the rest of an operator whose first character is behind the lexer, and reports whether it is a
/// prefix operator, with no whitespace after it but its operand (`-x`, `&x`, `!.x`, `..<n`, a regex `/x/`).
static bool operator_is_prefix(TSLexer *lexer, bool dotted) {
    while (is_operator_char(lexer->lookahead) || (dotted && lexer->lookahead == '.')) {
        lexer->advance(lexer, false);
    }
    return !lexer->eof(lexer) && !iswspace(lexer->lookahead);
}

/// `copy`, `consume`, `each`, `unsafe` and `yield` are contextual keywords. Swift reads one as an operator (`each` as a
/// value pack's, `yield` as a statement's) only when what follows it on its line can start the operand (`copy x`,
/// `consume self`, `copy -x`, `each x`, `unsafe f()`, `yield &x`), and otherwise as an identifier: `copy.x`, `copy(x)`,
/// `copy[i]`, `copy { }`, `copy!`, `copy = y`, `copy + 1`, `each + iso`, `copy ?? y`, `copy is T`, `for copy in`,
/// `yield (x)`, or `copy` at the end of its line. `unsafe` also
/// takes a `(`, `[`, `{` or `.` after a space as the start of its operand (`unsafe (x)`), where `copy`, `consume` and
/// `each` are called, subscripted or navigated. The lexer cannot look past the word, so the scanner decides; when it
/// emits nothing, the word is an identifier.
static bool eat_contextual_expression_keyword(
    TSLexer *lexer,
    const bool *valid_symbols,
    enum TokenType *symbol_result
) {
    char word[8];
    int length = 0;
    while (iswalnum(lexer->lookahead) || lexer->lookahead == '_' || lexer->lookahead >= 0x80) {
        if (length == 7) {
            return false;
        }
        word[length++] = (char)lexer->lookahead;
        lexer->advance(lexer, false);
    }
    word[length] = '\0';
    enum TokenType symbol;
    if (strcmp(word, "copy") == 0) {
        symbol = COPY_KEYWORD;
    } else if (strcmp(word, "consume") == 0) {
        symbol = CONSUME_KEYWORD;
    } else if (strcmp(word, "each") == 0) {
        symbol = EACH_KEYWORD;
    } else if (strcmp(word, "unsafe") == 0) {
        symbol = UNSAFE_KEYWORD;
    } else if (strcmp(word, "yield") == 0) {
        symbol = YIELD_KEYWORD;
    } else {
        return false;
    }
    if (!valid_symbols[symbol]) {
        return false;
    }
    lexer->mark_end(lexer);
    *symbol_result = symbol;
    bool is_unsafe = symbol == UNSAFE_KEYWORD;
    bool spaced = false;
    for (;;) {
        if (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            spaced = true;
            lexer->advance(lexer, false);
        } else if (lexer->lookahead == '/') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '/') {
                return false; // a line comment: nothing follows on the line
            }
            if (lexer->lookahead != '*') {
                return spaced && operator_is_prefix(lexer, false);
            }
            lexer->advance(lexer, false);
            int depth = 1;
            while (!lexer->eof(lexer) && depth > 0) {
                int32_t c = lexer->lookahead;
                lexer->advance(lexer, false);
                if (c == '*' && lexer->lookahead == '/') {
                    lexer->advance(lexer, false);
                    depth -= 1;
                } else if (c == '/' && lexer->lookahead == '*') {
                    lexer->advance(lexer, false);
                    depth += 1;
                }
            }
            spaced = true;
        } else {
            break;
        }
    }
    int32_t c = lexer->lookahead;
    if (lexer->eof(lexer) || c == '\n' || c == '\r') {
        return false;
    }
    switch (c) {
    case '(': case '[': case '{':
        return is_unsafe && spaced;
    case '.':
        lexer->advance(lexer, false);
        if (lexer->lookahead == '.') {
            return spaced && operator_is_prefix(lexer, true); // `..<n` is an operand, `... n` a binary operator
        }
        return is_unsafe && spaced;
    case ')': case ']': case '}': case ',': case ':': case ';':
        return false;
    case '?':
        return false; // a ternary or an optional chain: never a prefix operator
    default:
        break;
    }
    if (is_operator_char(c)) {
        // Binary with whitespace on both sides or none, postfix with none before it: only a prefix one is an operand.
        if (!spaced) {
            return false;
        }
        lexer->advance(lexer, false);
        return operator_is_prefix(lexer, false);
    }
    if (iswalpha(c) || c == '_') {
        // A keyword that cannot start an operand makes the word a name: `copy is T`, `for copy in`, `guard let copy
        // else`, `case let copy where`.
        char next[6];
        int next_length = 0;
        while (iswalnum(lexer->lookahead) || lexer->lookahead == '_') {
            if (next_length == 5) {
                return true;
            }
            next[next_length++] = (char)lexer->lookahead;
            lexer->advance(lexer, false);
        }
        next[next_length] = '\0';
        return strcmp(next, "is") != 0 && strcmp(next, "as") != 0 && strcmp(next, "in") != 0 &&
               strcmp(next, "where") != 0 && strcmp(next, "else") != 0;
    }
    return true; // `$0`, a literal, `\.key`, `#line`, a backquoted name
}

bool tree_sitter_swift_external_scanner_scan(
    void *payload,
    TSLexer *lexer,
    const bool *valid_symbols
) {
    // Figure out our scanner state
    struct ScannerState *state = (struct ScannerState *)payload;

    // Right after a block comment that a line break precedes or that contains one (see `line_break_column`). The
    // column tells this scan from a later one that still reads the comment's state, when no token of the scanner's
    // has followed the comment.
    bool line_break_before = false;
    if (state->line_break_column != 0) {
        line_break_before = lexer->get_column(lexer) + 1 == state->line_break_column;
        state->line_break_column = 0;
    }

    // Inside a line or multi-line string literal, where its text may follow (`_fake_str_text`, never emitted),
    // nothing is trivia: a space or a `/*` there is the string's text, which the grammar lexes (`" /* \(x) */"`). Not
    // during error recovery, where every symbol is valid.
    if (valid_symbols[FAKE_STR_TEXT] && !valid_symbols[IMPLICIT_SEMI]) {
        return false;
    }

    // Consume any whitespace at the start.
    bool token_is_immediate = !should_treat_as_wspace(lexer->lookahead);
    enum TokenType ws_result;
    bool saw_line_break = false;
    enum ParseDirective ws_directive = eat_whitespace(
                                           lexer,
                                           valid_symbols,
                                           &ws_result,
                                           &saw_line_break,
                                           line_break_before
                                       );
    if (ws_directive == STOP_PARSING_TOKEN_FOUND) {
        if (ws_result == BLOCK_COMMENT) {
            // A line break precedes this comment.
            state->line_break_column = lexer->get_column(lexer) + 1;
        }
        lexer->result_symbol = ws_result;
        return true;
    }

    if (ws_directive == STOP_PARSING_NOTHING_FOUND || ws_directive == STOP_PARSING_END_OF_FILE) {
        return false;
    }

    bool has_ws_result = (ws_directive == CONTINUE_PARSING_TOKEN_FOUND);

    // A condition's block (see `brace_group_is_trailing_closure`). Not during error recovery, where every symbol is
    // valid, a raw string's continuation included.
    if (
        valid_symbols[CONDITION_BODY] &&
        !valid_symbols[RAW_STR_CONTINUING_INDICATOR] &&
        lexer->lookahead == '{'
    ) {
        lexer->mark_end(lexer);
        if (brace_group_is_trailing_closure(lexer)) {
            return false;
        }
        lexer->result_symbol = CONDITION_BODY;
        return true;
    }

    // A variable's observers after its initial value (see `brace_opens_observers`). Not during error recovery either.
    if (
        valid_symbols[OBSERVERS_START] &&
        !valid_symbols[RAW_STR_CONTINUING_INDICATOR] &&
        !has_ws_result &&
        lexer->lookahead == '{'
    ) {
        lexer->mark_end(lexer);
        if (!brace_opens_observers(lexer)) {
            return false;
        }
        lexer->result_symbol = OBSERVERS_START;
        return true;
    }

    // A `(` or `[` at the start of a line never opens a call's or subscript's arguments: it begins a new expression.
    // Where a statement may end here, `eat_whitespace` has already emitted `_implicit_semi`. Where one may not, but an
    // expression has just ended (an `as` cast could follow it), the newline would otherwise be skipped and the bracket
    // taken as a call or subscript suffix: inside an `if` condition, a block read as a trailing closure then
    // subscripts the next line (`if f() { return }` NEWLINE `[1].forEach { ... }`). Ending the expression anyway
    // fails that reading, and the parser keeps the one in which the line break ended a statement. During error
    // recovery every symbol is valid, the semi included, so this does not apply.
    if (
        saw_line_break &&
        valid_symbols[AS_KEYWORD] &&
        !valid_symbols[IMPLICIT_SEMI] &&
        (lexer->lookahead == '(' || lexer->lookahead == '[')
    ) {
        lexer->result_symbol = IMPLICIT_SEMI;
        return true;
    }

    // The same after a dotted name read as a type (only a `.` may follow, not an operand such as a raw string): there
    // the bracket would open a constructor's arguments (`let p = o.q` NEWLINE `(a ?? b).run()` read as
    // `o.q(a ?? b)`). An attribute's name never gets here: its dots are not `_dot` (see `_attribute_name`), so `.`
    // is not valid after it, and there a function type, closure parameters or a capture list may follow on the next
    // line (`@escaping @Sendable` NEWLINE `(Int) -> Void`, `{ @MainActor` NEWLINE `[weak self] (x: Int) in`). The
    // bracketed group is also looked past first: only one followed by what continues a statement that starts with it
    // (`.`, `?`, `!`, `=`, a subscript or a call) ends the expression. Past the group nothing may change what this
    // call returns, so it returns what the code below would have for a `(` or `[`.
    if (
        saw_line_break &&
        valid_symbols[DOT_OPERATOR] &&
        !valid_symbols[RAW_STR_PART] &&
        !valid_symbols[IMPLICIT_SEMI] &&
        (lexer->lookahead == '(' || lexer->lookahead == '[')
    ) {
        if (bracket_group_starts_statement(lexer)) {
            lexer->result_symbol = IMPLICIT_SEMI;
            return true;
        }
        if (has_ws_result) {
            lexer->result_symbol = ws_result;
            return true;
        }
        return false;
    }

    // Now consume comments (before custom operators so that those aren't treated as comments)
    enum TokenType comment_result;
    bool comment_has_line_break = false;
    enum ParseDirective comment = ws_directive == CONTINUE_PARSING_SLASH_CONSUMED
        ? ws_directive
        : eat_comment(lexer, valid_symbols, /* mark_end */ true, &comment_result, &comment_has_line_break);
    if (comment == STOP_PARSING_TOKEN_FOUND) {
        lexer->mark_end(lexer);
        if (saw_line_break || comment_has_line_break) {
            state->line_break_column = lexer->get_column(lexer) + 1;
        }
        lexer->result_symbol = comment_result;
        return true;
    }

    if (comment == STOP_PARSING_END_OF_FILE) {
        return false;
    }

    // A `/` where an expression may start (a raw string literal could start here too): a regex literal or a prefix
    // operator, see `eat_prefix_slash_operator`.
    if (
        !has_ws_result &&
        valid_symbols[CUSTOM_OPERATOR] &&
        valid_symbols[RAW_STR_PART] &&
        (comment == CONTINUE_PARSING_SLASH_CONSUMED || lexer->lookahead == '/')
    ) {
        if (comment != CONTINUE_PARSING_SLASH_CONSUMED) {
            advance(lexer);
        }
        if (eat_prefix_slash_operator(lexer)) {
            lexer->result_symbol = CUSTOM_OPERATOR;
            return true;
        }
        return false;
    }

    // `copy`, `consume`, `each`, `unsafe` and `yield` (see `eat_contextual_expression_keyword`). `catch` and `else`,
    // the only other words the scanner reads that start with one of their letters, are never valid where they are, but
    // during error recovery, where every symbol is.
    if (
        !has_ws_result &&
        comment == CONTINUE_PARSING_NOTHING_FOUND &&
        (
            (lexer->lookahead == 'c' && (valid_symbols[COPY_KEYWORD] || valid_symbols[CONSUME_KEYWORD]) &&
             !valid_symbols[CATCH_KEYWORD]) ||
            (lexer->lookahead == 'e' && valid_symbols[EACH_KEYWORD] && !valid_symbols[ELSE_KEYWORD]) ||
            (lexer->lookahead == 'u' && valid_symbols[UNSAFE_KEYWORD]) ||
            (lexer->lookahead == 'y' && valid_symbols[YIELD_KEYWORD])
        )
    ) {
        enum TokenType keyword_result;
        if (eat_contextual_expression_keyword(lexer, valid_symbols, &keyword_result)) {
            lexer->result_symbol = keyword_result;
            return true;
        }
        return false;
    }

    // A `?` or `!` right after an operand is a postfix operator of that one character, as Swift lexes it: `x??.y`
    // chains twice, `x!!` unwraps twice, `x?!.y` unwraps a chain and `a!=b` assigns to `a!`. The grammar lexes the `?`
    // itself. Only where a binary operator may follow, so not where a type may end in `??` (`as? T??`), nor during
    // error recovery, where every symbol is valid.
    if (
        token_is_immediate &&
        comment == CONTINUE_PARSING_NOTHING_FOUND &&
        (lexer->lookahead == '?' || lexer->lookahead == '!') &&
        valid_symbols[NIL_COALESCING_OPERATOR] &&
        !valid_symbols[DOUBLE_OPTIONAL]
    ) {
        if (lexer->lookahead == '?') {
            return false;
        }
        if (valid_symbols[BANG]) {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = BANG;
            return true;
        }
    }

    // Now consume any operators that might cause our whitespace to be suppressed.
    int32_t prior_char = comment == CONTINUE_PARSING_SLASH_CONSUMED ? '/' : '\0';
    // A key path's subscript right after its dot (`\.[id: 0]`): leave that `.` to the grammar's key path rule. The
    // scanner's `.` would end the key path at the `\` and start a member access with no name.
    if (!has_ws_result && prior_char == '\0' && lexer->lookahead == '.') {
        advance(lexer);
        if (lexer->lookahead == '[') {
            return false;
        }
        // Its optional-chaining or force-unwrap component (`\.?.count`, `\S.!.x`): Swift splits the `.?.` operator
        // that its lexer reads there into components. Not during error recovery.
        if (
            (lexer->lookahead == '?' || lexer->lookahead == '!') &&
            valid_symbols[KEY_PATH_DOT] &&
            !valid_symbols[RAW_STR_CONTINUING_INDICATOR]
        ) {
            lexer->mark_end(lexer);
            lexer->result_symbol = KEY_PATH_DOT;
            return true;
        }
        prior_char = '.';
    }
    enum TokenType operator_result;
    bool saw_reserved_operator;
    bool saw_operator = eat_operators(
                            lexer,
                            valid_symbols,
                            /* mark_end */ !has_ws_result,
                            token_is_immediate,
                            prior_char,
                            &operator_result,
                            &saw_reserved_operator
                        );

    if (saw_operator && (!has_ws_result || is_cross_semi_token(operator_result))) {
        lexer->result_symbol = operator_result;
        if (has_ws_result) lexer->mark_end(lexer);
        return true;
    }

    // An operator with whitespace on both sides is binary in Swift, the line break before it included: at the start
    // of a line, one that the grammar lexes itself (`*`, `%`, `===`, `+=`, `...`, `..<`) continues the expression of
    // the line before (`a.b` NEWLINE `* c.d`), as `+ ` and `- ` do above. Without whitespace after it (`*p`) it is a
    // prefix operator, which starts a new statement.
    if (has_ws_result && saw_reserved_operator && iswspace(lexer->lookahead)) {
        return false;
    }

    if (has_ws_result) {
        // Don't `mark_end`, since we may have advanced through some operators.
        lexer->result_symbol = ws_result;
        return true;
    }

    // NOTE: this will consume any `#` characters it sees, even if it does not find a result. Keep
    // it at the end so that it doesn't interfere with special literals or selectors!
    enum TokenType raw_str_result;
    bool saw_raw_str_part = eat_raw_str_part(state, lexer, valid_symbols, &raw_str_result);
    if (saw_raw_str_part) {
        lexer->result_symbol = raw_str_result;
        return true;
    }

    return false;
}
