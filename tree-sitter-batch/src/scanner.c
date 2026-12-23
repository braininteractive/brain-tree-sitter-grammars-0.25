#include "tree_sitter/parser.h"
#include "tree_sitter/alloc.h"

#include <string.h>

// External tokens for tree-sitter-cmd.
//
//   CONCAT       - zero-width join of adjacent word fragments (bare text,
//                  quoted strings, caret escapes, %VAR%/!VAR!, ...) when there
//                  is no whitespace between them (the tree-sitter-bash trick).
//   STANDARD_CONCAT
//                - the same join in parser slots where `,`, `;`, and `=` are
//                  token separators.
//   IF_ATTACHED_OPERAND
//                - zero-width selection of the RHS word attached to `==`.
//   IF_FLAG / IF_NOT / IF_CONDITION_KEYWORD
//                - IF control words followed by a standard source separator.
//   REDIRECT_CONCAT
//                - adjacent filename fragments; standard separators end the
//                  target, while an attached opening parenthesis is literal.
//   REM          - the `rem` comment keyword (whole-word; tree-sitter declines
//                  to keyword-extract it).
//   REM_TEXT     - the opaque body of a REM comment through end of line.
//   ESCAPED_REDIRECT_DIGIT
//                - a digit before redirection that follows escaped ordinary
//                  text and remains part of that word.
//   REDIRECT_SOURCE
//                - a source file descriptor digit immediately followed by a
//                  redirection operator.
//   EMPTY_BLOCK_OPEN
//                - `(` that opens a command block whose next non-whitespace
//                  byte is its closing `)`.
//   BLOCK_OPEN   - any other `(` that opens a command block or FOR set.
//   BLOCK_CLOSE  - `)` that closes a structural block / FOR set.
//   LPAREN/RPAREN- a literal `(` / `)` appearing in an argument or IF operand.
//   CARET_ESCAPE - the source caret that escapes a following `%`/`!`
//                  expansion. It covers either `^` or a continued `^` plus
//                  newline, but not the sigil. Keeping the sigil outside this
//                  token preserves the following expansion node.
//   STRING_END   - the terminator of a double-quoted string. Inside a string the
//                  grammar offers this token; we consume a closing `"`, or match
//                  zero-width at end of line / end of input so an unterminated
//                  quote still closes (cmd runs an open quote to end of line).
//   DELAYED_QUOTE_TEXT
//                - source text for a delayed reference that opens a quote in a
//                  caret-SET payload or filename, including its quoted suffix.
//   SET_STRING_START
//                - opening SET wrapper quote; resets its outer quote phase.
//   SET_INNER_QUOTE / SET_STRING_END
//                - quotes inside a quoted SET binding and its last wrapper
//                  quote. Like STRING_END, SET_STRING_END also matches
//                  zero-width at end of line / end of input.
//   SET_NAME_TEXT / SET_NAME_TAIL_TEXT
//                - quoted name fragments that honor the outer quote phase.
//   SET_VALUE_TEXT
//                - a quoted SET value fragment, stopping at outer operators.
//   SET_IGNORED_SUFFIX
//                - opaque text after the last quote of a quoted SET binding.
//                  cmd discards this text when it truncates at the last quote.
//   LABEL_LEADING_SPACE
//                - horizontal space after a definition colon, emitted only
//                  when a valid label-name byte follows. This keeps a `:` line
//                  containing only whitespace on the colon-comment path.
//   SET_BINDING_END
//                - zero-width confirmation that the next byte
//                  after a redirected unquoted SET name is its `=` delimiter.
//   SET_ESCAPED_EQUALS
//                - an active caret escape that exposes a SET binding delimiter.
//   SET_NAME_REDIRECT
//                - zero-width confirmation that a redirect in a quoted name
//                  precedes another surviving wrapper quote.
//   BODY_BOUNDARY
//                - zero-width marker at newline or EOF when an IF/ELSE/FOR body
//                  is absent. The grammar aliases it to an anonymous
//                  implementation terminal; its visibility to error recovery
//                  makes skipping the real boundary costlier than recording
//                  the required MISSING command.
//   BODY_BOUNDARY_AGAIN
//                - the second hidden marker at the same physical boundary.
//   BLOCK_BODY_BOUNDARY
//                - a zero-width marker immediately before a block close.
//   COMMAND_START
//                - deliberately declined after BODY_BOUNDARY, so Tree-sitter
//                  records a genuine anonymous MISSING command for the body.
//   FOREIGN_LINE - one physical line after a top-level GOTO or EXIT line,
//                  before the next label definition. cmd never reaches these
//                  lines. The grammar offers them as a second reading of that
//                  region, used only when the batch reading fails.
//   LINE_MARK / JUMP_MARK
//                - zero-width marks at the start of a top-level line that
//                  begins with a letter, `@`, `;`, `,` or `=`, and before a
//                  label line that ends a region. JUMP_MARK means the line
//                  always leaves the script position: one of its `&` segments
//                  starts with GOTO with a target or EXIT outside a pipeline,
//                  and it has no line continuation. It is emitted at most once
//                  between two label lines. Only a JUMP_MARK line can precede
//                  FOREIGN_LINE.
//   MACRO_NEWLINE_VARIABLE / MACRO_NEWLINE
//                - a `%\n%` reference that ends a line inside an unquoted SET
//                  value, then that line ending. The macro idiom stores an
//                  escaped line feed in `\n`, so the value continues.
//   STRAY_RPAREN - a `)` that starts a command line with no block open and has
//                  more text after it on the line. cmd ignores such a line.
//   LONE_RPAREN  - the same `)` alone on its line (blanks aside), ignored too.
//   MACRO_BLOCK_OPEN - a `(` that ends the line after a leading variable, as
//                  in `%IF_DEBUG% (`. It opens a block like BLOCK_OPEN.
//   CALL_LABEL_COLON - the `:` of `call :label` when a label name follows it.
//                  Otherwise the colon starts ordinary argument text.
//   INTERNAL_NAME / ECHO_NAME
//                - the name of an internal command that a sign ends, without a
//                  blank: `cd` in `cd..`, `echo` in `echo.text`. The sign after
//                  INTERNAL_NAME starts the first argument. ECHO skips its own.
//   PROGRAM_NAME - the plain name of a program with a sign that would end the
//                  name of an internal command: `tools/run`.
//   GOTO_NAME / CALL_NAME / SET_COMMAND_NAME
//                - the keyword of a statement that a dot, a backslash or a plus
//                  sign ends: `call` in `call.\x.cmd`.
//   LABEL_CONCAT - the join of adjacent fragments in the name of a GOTO or CALL
//                  target. cmd ends that name at `:` and `+` too.
//   CALL_LABEL_REST - the text right after the name of a CALL label, from a
//                  colon or a plus sign on: `:x` in `call :sub:x`. cmd ignores
//                  it. The internal lexer cannot read it, since an argument may
//                  start with the same signs after a blank.
//   LABEL_NAME   - the name that a label line defines. A blank, `:`, `+`, a
//                  standard separator or an operator ends it, as in a GOTO
//                  target. A parenthesis does not.
//   ERROR_SENTINEL - unused final token that detects Tree-sitter's all-symbol
//                    error-recovery state. The scanner declines in that state so
//                    zero-width CONCAT / STANDARD_CONCAT / REDIRECT_CONCAT /
//                    binding-end / STRING_END tokens cannot stall recovery.
//
// `cmd.exe` parentheses are context-sensitive: `(` is structural where a
// command/set is expected and literal in an argument; `)` closes a block only
// when one is open (depth > 0). This mirrors cmd's tokenizer (see ReactOS
// base/shell/cmd/parser.c): a `(` only begins a block at the start of a command
// token; a `(` appearing mid-argument is just a literal character and does NOT
// increase the block-nesting depth. Conversely, while inside a block, the first
// unescaped `)` always closes it — a literal `(` in an argument never protects a
// later `)`. (That is exactly why cmd requires `^)` to echo a close-paren inside
// a block.) So we track only a single depth counter of open *blocks*: `(` vs
// literal is chosen from `valid_symbols` (the grammar offers a block-open only
// where a command/set may begin), and a `)` is BLOCK_CLOSE whenever a block is
// open (preferred over a literal RPAREN), else a literal RPAREN at depth 0.

enum TokenType {
    CONCAT,
    STANDARD_CONCAT,
    IF_ATTACHED_OPERAND,
    IF_FLAG,
    IF_NOT,
    IF_CONDITION_KEYWORD,
    KEYWORD_BOUNDARY,
    REDIRECT_CONCAT,
    REM,
    REM_TEXT,
    REDIRECT_SOURCE,
    ESCAPED_REDIRECT_DIGIT,
    ARGUMENT_TEXT,
    ARGUMENT_EQUALS_TEXT,
    SET_UNQUOTED_SPACE,
    EMPTY_BLOCK_OPEN,
    BLOCK_OPEN,
    BLOCK_CLOSE,
    LPAREN,
    RPAREN,
    CARET_ESCAPE,
    DELAYED_VARIABLE,
    DELAYED_QUOTE_TEXT,
    DELAYED_LITERAL,
    STRING_END,
    SET_STRING_START,
    SET_INNER_QUOTE,
    SET_STRING_END,
    SET_NAME_TEXT,
    SET_NAME_TAIL_TEXT,
    SET_VALUE_TEXT,
    SET_IGNORED_SUFFIX,
    LABEL_LEADING_SPACE,
    SET_BINDING_END,
    SET_ESCAPED_EQUALS,
    SET_NAME_REDIRECT,
    BODY_BOUNDARY,
    BODY_BOUNDARY_AGAIN,
    BLOCK_BODY_BOUNDARY,
    COMMAND_START,
    FOREIGN_LINE,
    LINE_MARK,
    JUMP_MARK,
    MACRO_NEWLINE_VARIABLE,
    MACRO_NEWLINE,
    STRAY_RPAREN,
    MACRO_BLOCK_OPEN,
    CALL_LABEL_COLON,
    LONE_RPAREN,
    REF_START,
    DELAYED_START,
    REF_DELIM,
    REF_NAME,
    REF_MOD,
    REF_MOD_SUBSTRING,
    REF_PART_A,
    REF_SEP,
    REF_PART_B,
    REF_NUMBER,
    REF_PATH,
    FOR_F_PLAIN,
    FOR_F_BACKQ,
    FQ_OPEN_SQ,
    FQ_OPEN_BQ,
    FQ_CLOSE,
    FQ_TEXT,
    FQ_CONCAT,
    FQ_PIPE,
    FQ_AMP,
    FQ_AND,
    FQ_OR,
    FQ_REDIR_OP,
    FQ_DUP_OP,
    FQ_REDIR_SOURCE,
    FQ_STRING_MARK,
    FQ_FILE_MARK,
    FQ_LITERAL_OPEN,
    FQ_LITERAL_TEXT,
    FQ_NAME_TEXT,
    FQ_NAME_CONCAT,
    FQ_ESCAPE,
    FQ_BREAK,
    INTERNAL_NAME,
    ECHO_NAME,
    PROGRAM_NAME,
    GOTO_NAME,
    CALL_NAME,
    SET_COMMAND_NAME,
    LABEL_CONCAT,
    CALL_LABEL_REST,
    LABEL_NAME,
    ERROR_SENTINEL,
};

// A variable reference is verified as a whole, then handed out as a short plan
// of tokens (delimiter, name, operation, ...). Each entry is a token type and
// the number of characters it covers.
#define REF_PLAN_MAX 40

// What a FOR /F command remembers between two tokens.
typedef enum {
    // The last token of the scanner was a line break. It ends a word, so the
    // fragment at the start of this line starts one.
    FQ_BROKE = 1,
    // A descriptor digit is next, right after a fragment: `"a"2^>nul`.
    FQ_SPLIT = 2,
    // The first character of the command is still to come.
    FQ_FIRST = 4,
    // An odd number of `^"` was read. The inner command line sees them as
    // quotes, this one does not.
    FQ_QUOTED = 8,
    // The last token joined a word to the caret line end that is next.
    FQ_INSIDE = 16,
    // The command starts with `^"` and holds another quote. The inner command
    // line takes the first and the last quote off.
    FQ_STRIPPED = 32,
} FqFlag;

typedef struct {
    uint32_t depth; // number of currently-open structural blocks
    uint8_t body_boundaries;
    bool set_in_quote;
    bool delayed_literal;
    // Retain literal-bang history until the string ends. Clearing it at the
    // paired bang or a later expansion can make changed_ranges skip the rest
    // of an old delayed_variable that overlaps the string's literal suffix.
    bool delayed_literal_seen;
    // Set by a JUMP_MARK and cleared by the next label line. Later jump lines
    // in the same stretch get a plain LINE_MARK, so only one alternative
    // reading starts per stretch and readings never tie.
    bool in_region;
    // The quote that closes the FOR /F command or string being read, or 0.
    uint8_t fq_quote;
    // The column of that closing quote, and the line breaks left before its
    // line. A quote elsewhere in the command is an ordinary character: cmd ends
    // the command at the last one.
    uint32_t fq_col;
    uint16_t fq_rows;
    // The last double quote of the command: its column, and the line breaks
    // between its line and the one of the closing quote.
    uint32_t dq_col;
    uint16_t dq_rows;
    uint8_t fq_flags; // FqFlag
    // Pending parts of a verified variable reference.
    uint8_t plan_n;
    uint8_t plan_i;
    uint8_t plan_tok[REF_PLAN_MAX];
    uint16_t plan_len[REF_PLAN_MAX];
} Scanner;

// Forget the FOR /F set being read.
static void fq_clear(Scanner *s) {
    s->fq_quote = 0;
    s->fq_col = 0;
    s->fq_rows = 0;
    s->dq_col = 0;
    s->dq_rows = 0;
    s->fq_flags = 0;
}

// A token crossed line breaks of the FOR /F set being read.
static void fq_pass_breaks(Scanner *s, uint32_t breaks) {
    s->fq_rows = breaks < s->fq_rows ? (uint16_t)(s->fq_rows - breaks) : 0;
}

void *tree_sitter_cmd_external_scanner_create(void) {
    Scanner *s = ts_calloc(1, sizeof(Scanner));
    return s;
}

void tree_sitter_cmd_external_scanner_destroy(void *payload) {
    ts_free(payload);
}

// The state is stored with the parts that are in use, so that it seldom takes
// more than the 24 bytes tree-sitter keeps without an allocation.
static void put(char *buffer, unsigned *n, uint32_t value, unsigned bytes) {
    for (unsigned i = 0; i < bytes; i++)
        buffer[(*n)++] = (char)((value >> (8 * i)) & 0xff);
}

static uint32_t take(const char *buffer, unsigned *n, unsigned bytes) {
    uint32_t value = 0;
    for (unsigned i = 0; i < bytes; i++)
        value |= (uint32_t)(uint8_t)buffer[(*n)++] << (8 * i);
    return value;
}

enum { STATE_SIZE = 8, STATE_FQ_SIZE = 13, STATE_PART_SIZE = 3 };

unsigned tree_sitter_cmd_external_scanner_serialize(void *payload,
                                                    char *buffer) {
    Scanner *s = payload;
    unsigned n = 0;
    put(buffer, &n, s->depth, 4);
    put(buffer, &n, s->body_boundaries, 1);
    put(buffer, &n,
        (uint32_t)s->set_in_quote | (uint32_t)s->delayed_literal << 1 |
            (uint32_t)s->delayed_literal_seen << 2 |
            (uint32_t)s->in_region << 3,
        1);
    put(buffer, &n, (uint32_t)(s->plan_n - s->plan_i), 1);
    put(buffer, &n, s->fq_quote, 1);
    if (s->fq_quote != 0) {
        put(buffer, &n, s->fq_col, 4);
        put(buffer, &n, s->fq_rows, 2);
        put(buffer, &n, s->dq_col, 4);
        put(buffer, &n, s->dq_rows, 2);
        put(buffer, &n, s->fq_flags, 1);
    }
    for (unsigned i = s->plan_i; i < s->plan_n; i++) {
        put(buffer, &n, s->plan_tok[i], 1);
        put(buffer, &n, s->plan_len[i], 2);
    }
    return n;
}

void tree_sitter_cmd_external_scanner_deserialize(void *payload,
                                                  const char *buffer,
                                                  unsigned length) {
    Scanner *s = payload;
    memset(s, 0, sizeof(*s));
    if (length < STATE_SIZE)
        return;
    unsigned n = 0;
    s->depth = take(buffer, &n, 4);
    s->body_boundaries = (uint8_t)take(buffer, &n, 1);
    uint32_t flags = take(buffer, &n, 1);
    s->set_in_quote = (flags & 1) != 0;
    s->delayed_literal = (flags & 2) != 0;
    s->delayed_literal_seen = (flags & 4) != 0;
    s->in_region = (flags & 8) != 0;
    unsigned parts = take(buffer, &n, 1);
    s->fq_quote = (uint8_t)take(buffer, &n, 1);
    if (s->fq_quote != 0) {
        if (length < STATE_SIZE + STATE_FQ_SIZE) {
            fq_clear(s);
            return;
        }
        s->fq_col = take(buffer, &n, 4);
        s->fq_rows = (uint16_t)take(buffer, &n, 2);
        s->dq_col = take(buffer, &n, 4);
        s->dq_rows = (uint16_t)take(buffer, &n, 2);
        s->fq_flags = (uint8_t)take(buffer, &n, 1);
    }
    if (parts > REF_PLAN_MAX || length < n + parts * STATE_PART_SIZE)
        return;
    s->plan_n = (uint8_t)parts;
    for (unsigned i = 0; i < parts; i++) {
        s->plan_tok[i] = (uint8_t)take(buffer, &n, 1);
        s->plan_len[i] = (uint16_t)take(buffer, &n, 2);
    }
}

// A character that terminates a word. At block depth zero, parentheses may be
// literal parts of an argument. Inside a block, a close parenthesis remains a
// boundary because it closes the innermost structural block.
static bool is_word_boundary(const Scanner *s, int32_t c) {
    switch (c) {
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case '&':
    case '|':
    case '<':
    case '>':
    case '=':
        return true;
    case '(':
    case ')':
        return s->depth > 0;
    default:
        return false;
    }
}

// An opening parenthesis immediately following an argument fragment remains
// part of that argument even while a structural block is open. Command names
// use STANDARD_CONCAT instead, so keeping this specific to CONCAT preserves
// command-position idioms such as `(echo()`.
static bool is_argument_concat_boundary(const Scanner *s, int32_t c) {
    return c != '(' && is_word_boundary(s, c);
}

// A boundary for quoted SET parameters. A close parenthesis only ends the
// parameter while a structural block is open; at depth zero it is ordinary
// command text, like it is for generic arguments.
static bool is_set_boundary(const Scanner *s, int32_t c) {
    switch (c) {
    case '\r':
    case '\n':
    case '&':
    case '|':
    case '<':
    case '>':
        return true;
    case ')':
        return s->depth > 0;
    default:
        return false;
    }
}

// Track only quote lookahead. This state is local to one scanner call.
typedef struct {
    enum {
        SET_SUFFIX_TEXT,
        SET_REDIRECT_OPERATOR,
        SET_REDIRECT_START,
        SET_REDIRECT_TEXT
    } phase;
    bool quoted;
    bool append;
    bool duplicate;
    unsigned escape;
    bool done;
    bool found_quote;
} SetQuoteLookahead;

static void advance_set_quote_lookahead(const Scanner *s,
                                        SetQuoteLookahead *look, int32_t c) {
    if (look->done || look->found_quote)
        return;
    if (look->escape) {
        // A caret continuation in a filename also protects the next character.
        if (look->phase == SET_REDIRECT_TEXT) {
            look->escape = look->escape == 1 && c == '\r'  ? 2
                           : look->escape < 3 && c == '\n' ? 3
                                                           : 0;
            return;
        }
        look->escape = 0;
        if (c != '\r' && c != '\n')
            return;
    }
    if (c == '\r' || c == '\n') {
        look->done = true;
        return;
    }
    for (;;) {
        switch (look->phase) {
        case SET_SUFFIX_TEXT:
            if (c == '"') {
                look->found_quote = true;
            } else if (!look->quoted && (c == '<' || c == '>')) {
                look->phase = SET_REDIRECT_OPERATOR;
                look->append = c == '>';
                look->duplicate = false;
            } else if (!look->quoted && is_set_boundary(s, c)) {
                look->done = true;
            } else if (!look->quoted && c == '^') {
                look->escape = 1;
            }
            return;
        case SET_REDIRECT_OPERATOR:
            if (c == '>' && look->append) {
                look->append = false;
                return;
            }
            look->phase = SET_REDIRECT_START;
            if (c == '&') {
                look->duplicate = true;
                return;
            }
            break;
        case SET_REDIRECT_START:
            if (c == ' ' || c == '\t' || c == ',' || c == ';' || c == '=')
                return;
            if (look->duplicate && c >= '0' && c <= '9') {
                look->phase = SET_SUFFIX_TEXT;
                return;
            }
            look->phase = SET_REDIRECT_TEXT;
            break;
        case SET_REDIRECT_TEXT:
            if (!look->quoted &&
                (is_set_boundary(s, c) || c == ' ' || c == '\t' || c == ',' ||
                 c == ';' || c == '=')) {
                look->phase = SET_SUFFIX_TEXT;
                break;
            }
            if (c == '"')
                look->quoted = !look->quoted;
            if (c == '^' && !look->quoted)
                look->escape = 1;
            return;
        }
    }
}

// Quotes in a removed redirect target cannot close SET. Percent variables are
// opaque here, matching the grammar's variable token. Keep the literal reading
// in parallel until a closing percent confirms the token, since an unmatched
// percent must not hide a later filename boundary or wrapper quote.
static bool has_later_set_quote(const Scanner *s, TSLexer *lexer, bool quoted) {
    SetQuoteLookahead look = {.quoted = quoted};
    SetQuoteLookahead literal = {0};
    bool percent_dup_target = false;
    enum {
        NO_PERCENT,
        PERCENT_START,
        PERCENT_VARIABLE,
        PARAMETER_MODIFIERS,
        PARAMETER_PATH_START,
        PARAMETER_PATH,
        PARAMETER_DIGIT
    } percent = NO_PERCENT;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        lexer->advance(lexer, false);
        if (percent != NO_PERCENT) {
            advance_set_quote_lookahead(s, &literal, c);
            if (percent >= PARAMETER_MODIFIERS) {
                if (percent == PARAMETER_MODIFIERS && c > 0 && c < 128 &&
                    strchr("dpnxfsatzDPNXFSATZ", c)) {
                    continue;
                }
                if (percent == PARAMETER_MODIFIERS && c == '$') {
                    percent = PARAMETER_PATH_START;
                    continue;
                }
                if (percent == PARAMETER_PATH_START && c != ':' && c != '\r' &&
                    c != '\n') {
                    percent = PARAMETER_PATH;
                    continue;
                }
                if (percent == PARAMETER_PATH && c != '\r' && c != '\n') {
                    if (c == ':')
                        percent = PARAMETER_DIGIT;
                    continue;
                }
                if ((percent == PARAMETER_MODIFIERS ||
                     percent == PARAMETER_DIGIT) &&
                    c >= '0' && c <= '9') {
                    if (percent_dup_target)
                        look.phase = SET_SUFFIX_TEXT;
                } else {
                    look = literal;
                }
                percent = NO_PERCENT;
            } else if (percent == PERCENT_START && c == '~') {
                percent = PARAMETER_MODIFIERS;
                continue;
            } else if (percent == PERCENT_START &&
                       (c == '%' || (c >= '0' && c <= '9') || c == '*' ||
                        c == '\r' || c == '\n')) {
                look = literal;
                if (percent_dup_target &&
                    ((c >= '0' && c <= '9') || c == '*')) {
                    look.phase = SET_SUFFIX_TEXT;
                }
                percent = NO_PERCENT;
            } else if (percent == PERCENT_VARIABLE && c == '%') {
                // Duplication consumes one expansion, unlike a filename word.
                if (percent_dup_target)
                    look.phase = SET_SUFFIX_TEXT;
                percent = NO_PERCENT;
            } else if (c == '\r' || c == '\n') {
                look = literal;
                percent = NO_PERCENT;
            } else {
                percent = PERCENT_VARIABLE;
                continue;
            }
        } else {
            bool starts_dup_target =
                look.phase == SET_REDIRECT_START && look.duplicate;
            advance_set_quote_lookahead(s, &look, c);
            if (c == '%' && look.phase == SET_REDIRECT_TEXT) {
                literal = look;
                percent_dup_target = starts_dup_target;
                percent = PERCENT_START;
            }
        }
        if (look.found_quote || look.done)
            return look.found_quote;
    }
    return percent == NO_PERCENT ? look.found_quote : literal.found_quote;
}

// The join that the grammar expects after the last fragment, if any.
static bool concat_symbol(const bool *valid_symbols, TSSymbol *symbol) {
    if (valid_symbols[REDIRECT_CONCAT])
        *symbol = REDIRECT_CONCAT;
    else if (valid_symbols[STANDARD_CONCAT])
        *symbol = STANDARD_CONCAT;
    else if (valid_symbols[LABEL_CONCAT])
        *symbol = LABEL_CONCAT;
    else if (valid_symbols[CONCAT])
        *symbol = CONCAT;
    else
        return false;
    return true;
}

static bool is_standard_word_boundary(const Scanner *s, int32_t c) {
    return is_word_boundary(s, c) || c == ',' || c == ';';
}

// Delayed expansion happens after outer CMD tokenization. A pair of bangs
// cannot hide an active operator or structural block close. Quotes can occur
// in substitution payloads, but still toggle protection of outer operators.
// Where the operation of a reference starts, found while its text is read.
typedef struct {
    int32_t colon; // first `:` after at least one name character
    int32_t eq;    // first `=` after the colon
    int32_t comma; // first `,` after `:~` and its offset start
    bool tilde;    // the character after the colon is `~`
} RefShape;

static void ref_shape_note(RefShape *shape, uint32_t idx, int32_t c) {
    if (shape->colon < 0) {
        if (c == ':' && idx > 0)
            shape->colon = (int32_t)idx;
        return;
    }
    if ((uint32_t)shape->colon + 1 == idx) {
        shape->tilde = c == '~';
        if (shape->tilde)
            return;
    }
    if (shape->tilde) {
        if (c == ',' && shape->comma < 0 && idx > (uint32_t)shape->colon + 1)
            shape->comma = (int32_t)idx;
    } else if (c == '=' && shape->eq < 0) {
        shape->eq = (int32_t)idx;
    }
}

// A plan under construction.
typedef struct {
    uint8_t n;
    bool over; // more parts than the scanner can keep
    uint8_t tok[REF_PLAN_MAX];
    uint16_t len[REF_PLAN_MAX];
} PlanBuf;

// A percent reference inside a delayed one. Percent expansion runs first, so
// `!s:~%i%,1!` has a reference in its offset. `start` and `len` count the
// characters of the delayed text; `plan` holds the parts of the reference.
#define NESTED_MAX 6
typedef struct {
    uint32_t start;
    uint32_t len;
    PlanBuf plan;
} NestedRef;

static void plan_push(PlanBuf *p, enum TokenType tok, uint32_t len) {
    if (p->n >= REF_PLAN_MAX || len > 0xFFFF) {
        p->over = true;
        return;
    }
    p->tok[p->n] = (uint8_t)tok;
    p->len[p->n] = (uint16_t)len;
    p->n++;
}

// Hand a finished plan to the scanner.
static void plan_install(Scanner *s, const PlanBuf *p) {
    s->plan_n = p->n;
    s->plan_i = 0;
    memcpy(s->plan_tok, p->tok, p->n);
    memcpy(s->plan_len, p->len, p->n * sizeof(uint16_t));
}

// The text part `tok` covering `len` characters from `start`, split around the
// references nested in it.
static void plan_text(PlanBuf *p, enum TokenType tok, uint32_t start,
                      uint32_t len, const NestedRef *nest, uint32_t nest_n) {
    uint32_t pos = start;
    uint32_t end = start + len;
    for (uint32_t k = 0; k < nest_n; k++) {
        if (nest[k].start < start || nest[k].start >= end)
            continue;
        if (nest[k].start > pos)
            plan_push(p, tok, nest[k].start - pos);
        plan_push(p, REF_START, 0);
        for (uint32_t e = 0; e < nest[k].plan.n; e++)
            plan_push(p, (enum TokenType)nest[k].plan.tok[e],
                      nest[k].plan.len[e]);
        pos = nest[k].start + nest[k].len;
    }
    if (pos < end)
        plan_push(p, tok, end - pos);
}

// Plan the parts of `%name...%` or `!name...!` whose `n` inner characters were
// read. The delimiter is the first and the last part, except that the opening
// bang of a delayed reference is its start token. The references nested in the
// text are planned inside the part that holds them.
static bool plan_variable(PlanBuf *p, bool delayed, const RefShape *shape,
                          uint32_t n, const NestedRef *nest, uint32_t nest_n) {
    if (n == 0)
        return false;
    p->n = 0;
    p->over = false;
    if (!delayed)
        plan_push(p, REF_DELIM, 1);
    if (shape->colon > 0 && shape->tilde) {
        uint32_t offset_start = (uint32_t)shape->colon + 2;
        plan_text(p, REF_NAME, 0, (uint32_t)shape->colon, nest, nest_n);
        plan_push(p, REF_MOD_SUBSTRING, 2);
        uint32_t end = shape->comma >= 0 ? (uint32_t)shape->comma : n;
        if (end > offset_start)
            plan_text(p, REF_PART_A, offset_start, end - offset_start, nest,
                      nest_n);
        if (shape->comma >= 0) {
            plan_push(p, REF_SEP, 1);
            if (n > (uint32_t)shape->comma + 1)
                plan_text(p, REF_PART_B, (uint32_t)shape->comma + 1,
                          n - (uint32_t)shape->comma - 1, nest, nest_n);
        }
    } else if (shape->colon > 0 && shape->eq >= 0) {
        plan_text(p, REF_NAME, 0, (uint32_t)shape->colon, nest, nest_n);
        plan_push(p, REF_MOD, 1);
        if ((uint32_t)shape->eq > (uint32_t)shape->colon + 1)
            plan_text(p, REF_PART_A, (uint32_t)shape->colon + 1,
                      (uint32_t)shape->eq - (uint32_t)shape->colon - 1, nest,
                      nest_n);
        plan_push(p, REF_SEP, 1);
        if (n > (uint32_t)shape->eq + 1)
            plan_text(p, REF_PART_B, (uint32_t)shape->eq + 1,
                      n - (uint32_t)shape->eq - 1, nest, nest_n);
    } else if (shape->colon > 0) {
        // A colon that starts neither a substring nor a replacement: cmd still
        // ends the name there, and the rest is a pattern with no replacement.
        plan_text(p, REF_NAME, 0, (uint32_t)shape->colon, nest, nest_n);
        plan_push(p, REF_MOD, 1);
        if (n > (uint32_t)shape->colon + 1)
            plan_text(p, REF_PART_A, (uint32_t)shape->colon + 1,
                      n - (uint32_t)shape->colon - 1, nest, nest_n);
    } else {
        plan_text(p, REF_NAME, 0, n, nest, nest_n);
    }
    plan_push(p, REF_DELIM, 1);
    return !p->over;
}

// Emit the next planned part of a verified reference.
static bool scan_ref_part(Scanner *s, TSLexer *lexer,
                          const bool *valid_symbols) {
    enum TokenType tok = (enum TokenType)s->plan_tok[s->plan_i];
    uint32_t len = s->plan_len[s->plan_i];
    if (!valid_symbols[tok]) {
        s->plan_n = 0;
        s->plan_i = 0;
        return false;
    }
    for (uint32_t i = 0; i < len; i++) {
        if (lexer->lookahead == '\n')
            fq_pass_breaks(s, 1);
        lexer->advance(lexer, false);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = tok;
    s->plan_i++;
    if (s->plan_i >= s->plan_n) {
        s->plan_n = 0;
        s->plan_i = 0;
    }
    return true;
}

static bool is_tilde_modifier(int32_t c) {
    return c > 0 && c < 128 && strchr("dpnxfsatzDPNXFSATZ", c) != NULL;
}

// A percent reference at the lookahead: `%1`, `%~dp0`, `%name%`,
// `%name:a=b%` or `%name:~1,3%`. The lexer ends up zero-width at the percent
// sign; the text read ahead is handed out by `scan_ref_part`. Returns false
// when the text is not one of these, which leaves it to the internal lexer.
//
// `consumed` counts the characters a caller already read: the percent sign and
// the letters `\n` of a macro spelling (none of which is special here). The
// caller marked the start of the token before reading them.
static bool scan_percent_ref(Scanner *s, TSLexer *lexer, uint32_t consumed) {
    if (consumed == 0) {
        lexer->mark_end(lexer);
        lexer->advance(lexer, false);
        consumed = 1;
    }
    int32_t c = lexer->lookahead;
    PlanBuf plan = {0};
    if (consumed == 1 && c >= '0' && c <= '9') {
        plan_push(&plan, REF_DELIM, 1);
        plan_push(&plan, REF_NUMBER, 1);
        plan_install(s, &plan);
        lexer->result_symbol = REF_START;
        return true;
    }
    if (consumed == 1 && c == '~') {
        uint32_t len = 1;
        lexer->advance(lexer, false);
        while (is_tilde_modifier(lexer->lookahead)) {
            lexer->advance(lexer, false);
            len++;
        }
        uint32_t search = 0; // the `$NAME:` that looks for the file in a list
        if (lexer->lookahead == '$') {
            lexer->advance(lexer, false);
            search = 1;
            uint32_t name = 0;
            while (!lexer->eof(lexer) && lexer->lookahead != ':' &&
                   lexer->lookahead != '\r' && lexer->lookahead != '\n') {
                lexer->advance(lexer, false);
                search++;
                name++;
            }
            if (name == 0 || lexer->lookahead != ':')
                return false;
            lexer->advance(lexer, false);
            search++;
        }
        if (lexer->lookahead < '0' || lexer->lookahead > '9' ||
            len > 0xFFFF || search > 0xFFFF)
            return false;
        plan_push(&plan, REF_DELIM, 1);
        plan_push(&plan, REF_MOD, len);
        if (search > 0)
            plan_push(&plan, REF_PATH, search);
        plan_push(&plan, REF_NUMBER, 1);
        plan_install(s, &plan);
        lexer->result_symbol = REF_START;
        return true;
    }
    if (consumed == 1 &&
        (lexer->eof(lexer) || c == '%' || c == '*' || c == '\r' || c == '\n'))
        return false;
    RefShape shape = {.colon = -1, .eq = -1, .comma = -1};
    uint32_t idx = consumed - 1;
    while (!lexer->eof(lexer) && lexer->lookahead != '%') {
        c = lexer->lookahead;
        if (c == '\r' || c == '\n' || idx >= 0xFFFF)
            return false;
        ref_shape_note(&shape, idx, c);
        lexer->advance(lexer, false);
        idx++;
    }
    if (lexer->eof(lexer) || !plan_variable(&plan, false, &shape, idx, NULL, 0))
        return false;
    plan_install(s, &plan);
    lexer->result_symbol = REF_START;
    return true;
}

// The percent reference that starts at `text[i]`, if one does: its length, and
// its parts in `out`. The reading is the one `scan_percent_ref` makes of text
// the lexer reads.
static uint32_t nested_ref_at(const int32_t *text, uint32_t n, uint32_t i,
                              PlanBuf *out) {
    out->n = 0;
    out->over = false;
    if (i + 1 >= n)
        return 0;
    int32_t c = text[i + 1];
    if (c >= '0' && c <= '9') {
        plan_push(out, REF_DELIM, 1);
        plan_push(out, REF_NUMBER, 1);
        return 2;
    }
    if (c == '~') {
        uint32_t j = i + 2;
        uint32_t len = 1;
        while (j < n && is_tilde_modifier(text[j])) {
            j++;
            len++;
        }
        uint32_t search = 0;
        if (j < n && text[j] == '$') {
            j++;
            search = 1;
            uint32_t name = 0;
            while (j < n && text[j] != ':') {
                j++;
                search++;
                name++;
            }
            if (name == 0 || j >= n)
                return 0;
            j++;
            search++;
        }
        if (j >= n || text[j] < '0' || text[j] > '9')
            return 0;
        plan_push(out, REF_DELIM, 1);
        plan_push(out, REF_MOD, len);
        if (search > 0)
            plan_push(out, REF_PATH, search);
        plan_push(out, REF_NUMBER, 1);
        return out->over ? 0 : j + 1 - i;
    }
    if (c == '%' || c == '*')
        return 0;
    RefShape shape = {.colon = -1, .eq = -1, .comma = -1};
    uint32_t k = i + 1;
    while (k < n && text[k] != '%') {
        ref_shape_note(&shape, k - i - 1, text[k]);
        k++;
    }
    if (k >= n || !plan_variable(out, false, &shape, k - i - 1, NULL, 0))
        return 0;
    return k + 1 - i;
}

// Plan a delayed reference from its `n` characters of text. `gone` marks the
// ones that are not part of the expansion: the caret that cmd removed, and the
// line break it escapes.
static bool plan_delayed(PlanBuf *out, const int32_t *text,
                         const uint8_t *gone, uint32_t n) {
    RefShape shape = {.colon = -1, .eq = -1, .comma = -1};
    NestedRef nest[NESTED_MAX];
    uint32_t nest_n = 0;
    // cmd removes an unquoted caret before delayed expansion runs, so the
    // character after it is an ordinary one for the reference. A caret that
    // is left, from `^^`, escapes the character after it in the expansion.
    bool escaped = false;
    for (uint32_t i = 0; i < n; i++) {
        if (gone[i])
            continue;
        int32_t c = text[i];
        if (c == '%') {
            if (i + 1 < n && text[i + 1] == '%') {
                // A doubled percent sign is one literal percent sign.
                ref_shape_note(&shape, i, c);
                ref_shape_note(&shape, i + 1, c);
                i++;
                continue;
            }
            PlanBuf scratch;
            PlanBuf *into = nest_n < NESTED_MAX ? &nest[nest_n].plan : &scratch;
            uint32_t len = nested_ref_at(text, n, i, into);
            if (len > 0) {
                if (nest_n >= NESTED_MAX)
                    return false;
                nest[nest_n].start = i;
                nest[nest_n].len = len;
                nest_n++;
                escaped = false;
                ref_shape_note(&shape, i, 'x');
                i += len - 1;
                continue;
            }
        }
        if (escaped)
            escaped = false;
        else if (c == '^')
            escaped = true;
        else
            ref_shape_note(&shape, i, c);
    }
    return plan_variable(out, true, &shape, n, nest, nest_n);
}

#define DELAYED_TEXT_MAX 4096
#define DELAYED_NOTE(ch, flag)                                                 \
    do {                                                                       \
        if (idx < DELAYED_TEXT_MAX) {                                          \
            text[idx] = (ch);                                                  \
            gone[idx] = (flag);                                                \
        }                                                                      \
    } while (0)

static bool scan_delayed_variable(Scanner *s, TSLexer *lexer, bool quoted,
                                  bool set_context,
                                  bool conservative_quote_context,
                                  bool split_ok) {
    bool initially_quoted = quoted;
    bool saw_quote = false;
    // A colon ends the name. A double quote before it is not part of a name:
    // the text is two literal bangs, as in `if exist "!a" md "!a"`.
    bool in_name = true;
    bool quote_in_name = false;
    // The opening bang is the start token of a reference that can be split. It
    // is literal text when a quote stands in the name. Every other result moves
    // the mark forward.
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    bool has_content = false;
    // The text of the reference, kept to plan it when the closing bang comes.
    int32_t text[DELAYED_TEXT_MAX];
    uint8_t gone[DELAYED_TEXT_MAX];
    uint32_t idx = 0;
    uint32_t breaks = 0;        // line breaks read so far, each after a caret
    uint32_t marked_breaks = 0; // the ones before the marked end
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '\r' || c == '\n')
            return false;
        if (c == '!') {
            // `!!` is an empty reference that expands to nothing, so the
            // second bang never opens a reference with a later bang.
            if (!has_content) {
                lexer->advance(lexer, false);
                lexer->mark_end(lexer);
                lexer->result_symbol = DELAYED_VARIABLE;
                return true;
            }
            lexer->advance(lexer, false);
            // A delayed reference can open a quote in an otherwise unquoted
            // fragment. Keep that reference and its protected suffix as source text
            // through the quote's close. Splitting at the bangs would hide the quote
            // change or pair later bangs with the wrong reference.
            if (conservative_quote_context && quoted) {
                while (!lexer->eof(lexer) && lexer->lookahead != '\r' &&
                       lexer->lookahead != '\n') {
                    int32_t suffix = lexer->lookahead;
                    lexer->advance(lexer, false);
                    if (suffix == '"')
                        break;
                }
                lexer->mark_end(lexer);
                s->delayed_literal_seen = true;
                lexer->result_symbol = DELAYED_QUOTE_TEXT;
                return true;
            }
            // A quote in the name: the two bangs are text, and so is all that
            // stands between them, as in `echo Done! See "a.txt" now!`. A quote
            // in the operation: split there, so ordinary string rules retain
            // the actual quote ranges. The closing bang is literal in both.
            if (!set_context && (quote_in_name || quoted != initially_quoted)) {
                s->delayed_literal = true;
                s->delayed_literal_seen = true;
                fq_pass_breaks(s, marked_breaks);
                lexer->result_symbol = DELAYED_LITERAL;
                return true;
            }
            if (set_context)
                s->set_in_quote = quoted;
            PlanBuf plan = {0};
            if (split_ok && (!saw_quote || (set_context && !quote_in_name)) &&
                idx <= DELAYED_TEXT_MAX &&
                plan_delayed(&plan, text, gone, idx)) {
                plan_install(s, &plan);
                lexer->result_symbol = DELAYED_START;
                return true;
            }
            lexer->mark_end(lexer);
            fq_pass_breaks(s, breaks);
            lexer->result_symbol = DELAYED_VARIABLE;
            return true;
        }
        if (c == '"') {
            // A SET value never splits at the quote, so the mark can stay.
            if (!saw_quote && !set_context && !in_name) {
                lexer->mark_end(lexer);
                marked_breaks = breaks;
            }
            saw_quote = true;
            quote_in_name = quote_in_name || in_name;
            quoted = !quoted;
            has_content = true;
            lexer->advance(lexer, false);
            DELAYED_NOTE(c, 0);
            idx++;
            continue;
        }
        if (!quoted) {
            if (c == '&' || c == '|' || c == '<' || c == '>' ||
                (c == ')' && s->depth > 0))
                return false;
            if (c == '^') {
                lexer->advance(lexer, false);
                DELAYED_NOTE(c, 1);
                idx++;
                if (lexer->lookahead == '\r') {
                    lexer->advance(lexer, false);
                    DELAYED_NOTE('\r', 1);
                    idx++;
                    if (lexer->lookahead != '\n')
                        return false;
                }
                if (lexer->lookahead == '\n') {
                    lexer->advance(lexer, false);
                    DELAYED_NOTE('\n', 1);
                    idx++;
                    breaks++;
                }
                if (lexer->eof(lexer))
                    return false;
                c = lexer->lookahead;
            }
        }
        if (c == ':' && has_content)
            in_name = false;
        has_content = true;
        lexer->advance(lexer, false);
        DELAYED_NOTE(c, 0);
        idx++;
    }
    return false;
}

// ---------------------------------------------------------------------------
// FOR /F sets
// ---------------------------------------------------------------------------
// The set of FOR /F can be a command (`'...'`, or `` `...` `` with USEBACKQ), a
// string (`"..."`, or `'...'` with USEBACKQ) or a file name (`"..."` with
// USEBACKQ). cmd takes the quoted form only when it is the whole set, so the
// scanner starts one of them after reading ahead to the closing parenthesis.
// The text of a command keeps the caret-escaped operators `^|`, `^&`, `^>`,
// which the inner command line sees without the caret.

static void skip_ws(TSLexer *lexer);

static bool is_ascii_letter(int32_t c) {
    return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');
}

// ---------------------------------------------------------------------------
// Command words
// ---------------------------------------------------------------------------

// cmd recognizes REM at an internal-command separator. Other punctuation, such
// as the hyphen in `rem-foo`, continues the command name.
static bool is_rem_boundary(int32_t c) {
    switch (c) {
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case '&':
    case '|':
    case '<':
    case '>':
    case '(':
    case ')':
    case ':':
    case '.':
    case ',':
    case '/':
    case ';':
    case '=':
    case '[':
    case ']':
    case '\\':
        return true;
    default:
        return false;
    }
}

// The commands that cmd runs itself.
typedef enum {
    NOT_INTERNAL,
    INTERNAL,      // `\` after the name belongs to a path: `start\run.cmd`
    INTERNAL_PATH, // the command takes a path, so `\` starts it: `cd\temp`
    INTERNAL_ECHO,
    INTERNAL_STATEMENT, // it has a rule of its own outside a FOR /F command
} InternalCommand;

static InternalCommand internal_command(const char *word) {
    static const struct {
        const char *name;
        InternalCommand kind;
    } commands[] = {
        {"assoc", INTERNAL},          {"break", INTERNAL},
        {"call", INTERNAL_STATEMENT}, {"cd", INTERNAL_PATH},
        {"chdir", INTERNAL_PATH},     {"cls", INTERNAL},
        {"color", INTERNAL},          {"copy", INTERNAL_PATH},
        {"date", INTERNAL},           {"del", INTERNAL_PATH},
        {"dir", INTERNAL_PATH},       {"dpath", INTERNAL},
        {"echo", INTERNAL_ECHO},      {"endlocal", INTERNAL},
        {"erase", INTERNAL_PATH},     {"exit", INTERNAL},
        {"for", INTERNAL_STATEMENT},  {"ftype", INTERNAL},
        {"goto", INTERNAL_STATEMENT}, {"if", INTERNAL_STATEMENT},
        {"keys", INTERNAL},           {"md", INTERNAL_PATH},
        {"mkdir", INTERNAL_PATH},     {"mklink", INTERNAL_PATH},
        {"move", INTERNAL_PATH},      {"path", INTERNAL},
        {"pause", INTERNAL},          {"popd", INTERNAL},
        {"prompt", INTERNAL},         {"pushd", INTERNAL_PATH},
        {"rd", INTERNAL_PATH},        {"rem", INTERNAL_STATEMENT},
        {"ren", INTERNAL_PATH},       {"rename", INTERNAL_PATH},
        {"rmdir", INTERNAL_PATH},     {"set", INTERNAL_STATEMENT},
        {"setlocal", INTERNAL},       {"shift", INTERNAL},
        {"start", INTERNAL},          {"time", INTERNAL},
        {"title", INTERNAL},          {"type", INTERNAL_PATH},
        {"ver", INTERNAL},            {"verify", INTERNAL},
        {"vol", INTERNAL},
    };
    for (size_t i = 0; i < sizeof(commands) / sizeof(commands[0]); i++) {
        if (strcmp(word, commands[i].name) == 0)
            return commands[i].kind;
    }
    return NOT_INTERNAL;
}

// A sign that ends the name of an internal command. The standard separators do
// it too, and end every other name as well, so they need no token.
static bool is_name_sign(int32_t c) {
    switch (c) {
    case '.':
    case ':':
    case '/':
    case '\\':
    case '+':
    case '(':
    case '[':
    case ']':
        return true;
    default:
        return false;
    }
}

// The lookahead is a dot. True when the rest of the word is the extension of a
// program, as in `echo.exe` and `time.exe/t`: cmd looks for such a file before
// it takes the word for the internal command.
static bool at_program_extension(TSLexer *lexer) {
    static const char *const extensions[] = {"exe", "com", "bat", "cmd"};
    char ext[4] = {0};
    lexer->advance(lexer, false);
    for (int i = 0; i < 3; i++) {
        if (!is_ascii_letter(lexer->lookahead))
            return false;
        ext[i] = (char)(lexer->lookahead | 0x20);
        lexer->advance(lexer, false);
    }
    bool known = false;
    for (size_t i = 0; i < 4; i++)
        known = known || strcmp(ext, extensions[i]) == 0;
    if (!known)
        return false;
    switch (lexer->eof(lexer) ? 0 : lexer->lookahead) {
    case 0:
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case '&':
    case '|':
    case '<':
    case '>':
    case '(':
    case ')':
    case '^':
    case '%':
    case '!':
    case ',':
    case ';':
    case '=':
    case '/':
    case '+':
    case '[':
    case ']':
    case '\'':
    case '`':
        return true;
    default:
        return false;
    }
}

// A character of plain text in a command name.
static bool is_plain_name_char(int32_t c) {
    switch (c) {
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case '&':
    case '|':
    case '<':
    case '>':
    case '(':
    case ')':
    case '^':
    case '"':
    case '%':
    case '!':
    case ',':
    case ';':
    case '=':
        return false;
    default:
        return true;
    }
}

// The first character of a command name that is plain text. An at sign before a
// command is the quiet operator.
static bool is_plain_name_start(int32_t c) {
    return is_plain_name_char(c) && c != '@' && c != '.' && c != ':' &&
           c != '/' && c != '\\' && c != '[' && c != ']';
}

// The lookahead is in a plain name that is no keyword and no internal command.
// The internal lexer ends such a word at `/`, `:`, `[` and `]`, to find the
// keyword in `set/a`. This token reads it to its end. The internal lexer has
// tokens of its own for a word without a sign, and for `tool.exe` and `bin\x`.
static bool scan_program_name(TSLexer *lexer, const bool *valid_symbols) {
    if (!valid_symbols[PROGRAM_NAME])
        return false;
    bool has_sign = false;
    while (!lexer->eof(lexer) && is_plain_name_char(lexer->lookahead)) {
        int32_t c = lexer->lookahead;
        if (!has_sign && (c == '.' || c == '\\'))
            return false;
        has_sign = has_sign || c == '/' || c == ':' || c == '[' || c == ']';
        lexer->advance(lexer, false);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = PROGRAM_NAME;
    return has_sign;
}

// The token for the keyword of a statement before a sign that is no end of the
// word token, or ERROR_SENTINEL.
static enum TokenType statement_name(const char *word, int32_t next) {
    if (next == '.' || next == '\\' || next == '+') {
        if (strcmp(word, "goto") == 0)
            return GOTO_NAME;
        if (strcmp(word, "call") == 0)
            return CALL_NAME;
        if (strcmp(word, "set") == 0)
            return SET_COMMAND_NAME;
    }
    return ERROR_SENTINEL;
}

// The lookahead is the first character of a command. Match REM, the name of an
// internal command that a sign ends, and the name of a program with a sign.
// Every other name is left to the grammar.
static bool scan_command_word(const Scanner *s, TSLexer *lexer,
                              const bool *valid_symbols) {
    char word[sizeof("setlocal")];
    size_t length = 0;
    while (length < sizeof(word) - 1 && is_ascii_letter(lexer->lookahead)) {
        word[length++] = (char)(lexer->lookahead | 0x20);
        lexer->advance(lexer, false);
    }
    word[length] = '\0';
    int32_t next = lexer->eof(lexer) ? 0 : lexer->lookahead;
    if (valid_symbols[REM] && strcmp(word, "rem") == 0 &&
        (next == 0 || is_rem_boundary(next))) {
        lexer->mark_end(lexer);
        lexer->result_symbol = REM;
        return true;
    }
    InternalCommand kind =
        is_name_sign(next) ? internal_command(word) : NOT_INTERNAL;
    if (kind == NOT_INTERNAL)
        return scan_program_name(lexer, valid_symbols);
    enum TokenType symbol = INTERNAL_NAME;
    if (kind == INTERNAL_STATEMENT && s->fq_quote == 0)
        symbol = statement_name(word, next);
    if (!valid_symbols[symbol] || (kind == INTERNAL && next == '\\'))
        return false;
    lexer->mark_end(lexer);
    if (next == '.' && at_program_extension(lexer))
        return false;
    if (kind == INTERNAL_ECHO) {
        symbol = ECHO_NAME;
        // ECHO prints its help for `/?`, with or without a blank before it.
        if (next == '/') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '?')
                symbol = INTERNAL_NAME;
        }
    }
    lexer->result_symbol = symbol;
    return true;
}

enum { FQ_TOKEN = 1, FQ_DECLINE = 0, FQ_FAIL = -1 };
static bool fq_is_blank(int32_t c) { return c == ' ' || c == '\t'; }

static bool fq_is_break(int32_t c) { return c == '\r' || c == '\n'; }

// Blanks and line breaks may stand between the quote that ends a set and its
// parenthesis. True when that parenthesis is next.
static bool fq_closes(TSLexer *lexer) {
    while (fq_is_blank(lexer->lookahead) || fq_is_break(lexer->lookahead))
        lexer->advance(lexer, false);
    return lexer->lookahead == ')';
}

// Read a line break. A carriage return without a line feed is no line break.
static bool fq_read_break(TSLexer *lexer) {
    if (lexer->lookahead == '\r')
        lexer->advance(lexer, false);
    if (lexer->lookahead != '\n')
        return false;
    lexer->advance(lexer, false);
    return true;
}

// cmd reads at most this many characters of a command line.
#define FQ_SET_MAX 8191

// How far the text of a set was read, and what a parenthesis would end there.
typedef struct {
    bool in_string;
    bool at_quote; // the last character that is no blank is the quote
    bool closed;   // a parenthesis ended the set
    bool failed;   // a parenthesis stood where no quote ends the command
    uint32_t quote_row;
    uint32_t quote_col;
    uint32_t dq_row; // the last double quote, escaped or not
    uint32_t dq_col;
} FqReading;

// The end of a set, as the reading found it.
static bool fq_accept(Scanner *s, const FqReading *r, int32_t q) {
    if (!r->closed)
        return false;
    s->fq_quote = (uint8_t)q;
    s->fq_col = r->quote_col;
    s->fq_rows = (uint16_t)r->quote_row;
    s->dq_col = r->dq_col;
    s->dq_rows = (uint16_t)(r->quote_row - r->dq_row);
    s->fq_flags = FQ_FIRST;
    return true;
}

// The lookahead is the character after the opening quote. True when the set
// ends with the same quote and a parenthesis, with only blanks and line breaks
// between them. The place of that closing quote goes into the scanner state.
// cmd joins the lines of a set, so a line break between the quotes is a blank.
// A double quote protects the text up to the end of its line only.
//
// cmd expands `%name%` before it looks at quotes and parentheses, so the ones
// in `%x:"=%` do not count. Whether a percent sign starts such a reference is
// known at the next one, or at the end of the line. Up to there the text is
// read as if it does not, and `before` keeps the reading to return to.
static bool fq_verify_set(Scanner *s, TSLexer *lexer, int32_t q) {
    FqReading r = {0};
    FqReading before = {0};
    bool in_reference = false;
    uint32_t row = 0;
    uint32_t col = lexer->get_column(lexer);
    for (uint32_t n = 0; n < FQ_SET_MAX && !lexer->eof(lexer); n++) {
        int32_t c = lexer->lookahead;
        if (fq_is_break(c)) {
            in_reference = false;
            if (r.closed || r.failed)
                break;
            if (!fq_read_break(lexer))
                return false;
            r.in_string = false;
            row++;
            col = 0;
            continue;
        }
        if (c == '%') {
            lexer->advance(lexer, false);
            col++;
            if (in_reference) {
                in_reference = false;
                r = before;
            } else {
                int32_t next = lexer->lookahead;
                in_reference = next != '%' && next != '*' && next != '~' &&
                               !(next >= '0' && next <= '9');
                r.at_quote = false;
                before = r;
                if (next == '%') {
                    lexer->advance(lexer, false);
                    col++;
                }
            }
            continue;
        }
        if (r.closed || r.failed) {
            // Only the end of the reference can take the parenthesis back.
            lexer->advance(lexer, false);
            col++;
            continue;
        }
        if (!r.in_string && c == ')') {
            r.closed = r.at_quote;
            r.failed = !r.at_quote;
            if (!in_reference)
                break;
            lexer->advance(lexer, false);
            col++;
            continue;
        }
        if (!r.in_string && c == '^') {
            lexer->advance(lexer, false);
            col++;
            r.at_quote = false;
            if (lexer->lookahead == '%')
                continue;
            if (fq_is_break(lexer->lookahead)) {
                // A caret takes the line break away. A second one right after
                // it would be a line feed in the text of the command.
                if (!fq_read_break(lexer) || fq_is_break(lexer->lookahead))
                    return false;
                in_reference = false;
                row++;
                col = 0;
                // The closing quote may be the first character of its line.
                if (lexer->lookahead == q || lexer->lookahead == '%' ||
                    fq_is_blank(lexer->lookahead))
                    continue;
            }
            if (lexer->eof(lexer))
                return false;
            if (lexer->lookahead == '"') {
                r.dq_row = row;
                r.dq_col = col;
            }
            lexer->advance(lexer, false);
            col++;
            continue;
        }
        if (c == '"') {
            r.in_string = !r.in_string;
            r.dq_row = row;
            r.dq_col = col;
        }
        if (!fq_is_blank(c) || r.in_string) {
            r.at_quote = c == q && !r.in_string;
            r.quote_row = row;
            r.quote_col = col;
        }
        lexer->advance(lexer, false);
        col++;
    }
    return fq_accept(s, &r, q);
}

// The lookahead is a double quote that opens the whole set.
static bool fq_verify_string(TSLexer *lexer) {
    lexer->advance(lexer, false);
    while (lexer->lookahead != '"') {
        if (lexer->eof(lexer) || fq_is_break(lexer->lookahead))
            return false;
        lexer->advance(lexer, false);
    }
    lexer->advance(lexer, false);
    return fq_closes(lexer);
}

// Mark a FOR /F statement as plain or USEBACKQ by reading its option text.
static int scan_for_f_mark(Scanner *s, TSLexer *lexer,
                           const bool *valid_symbols) {
    (void)s;
    skip_ws(lexer);
    if (lexer->lookahead != '/')
        return FQ_DECLINE;
    lexer->mark_end(lexer);
    lexer->advance(lexer, false);
    if (lexer->lookahead != 'f' && lexer->lookahead != 'F')
        return FQ_FAIL;
    lexer->advance(lexer, false);
    int32_t c = lexer->lookahead;
    if (c != ' ' && c != '\t' && c != ',' && c != ';' && c != '=')
        return FQ_FAIL;
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
           lexer->lookahead == ',' || lexer->lookahead == ';' ||
           lexer->lookahead == '=')
        lexer->advance(lexer, false);
    // The options are one word: quoted, or with caret-escaped blanks. USEBACKQ
    // in any case selects the backquote forms. cmd compares the first seven
    // letters, and takes the next option right after them.
    static const char word[] = "useback";
    bool quoted = lexer->lookahead == '"';
    if (quoted)
        lexer->advance(lexer, false);
    bool found = false;
    int position = 0; // -1 once the word cannot match
    for (uint32_t i = 0; i < 4096 && !lexer->eof(lexer); i++) {
        c = lexer->lookahead;
        if (c == '\r' || c == '\n')
            break;
        if (quoted ? c == '"' : (c == ' ' || c == '\t' || c == '%'))
            break;
        if (!quoted && c == '^') {
            lexer->advance(lexer, false);
            c = lexer->lookahead;
            if (c == '\r' || c == '\n' || lexer->eof(lexer))
                break;
        }
        lexer->advance(lexer, false);
        if (c == ' ' || c == '\t')
            position = 0;
        else if (position >= 0 && (c | 0x20) == word[position])
            position++;
        else
            position = -1;
        if (position == 7) {
            found = true;
            break;
        }
    }
    enum TokenType symbol = found ? FOR_F_BACKQ : FOR_F_PLAIN;
    if (!valid_symbols[symbol])
        return FQ_FAIL;
    lexer->result_symbol = symbol;
    return FQ_TOKEN;
}

// A caret at the start of a FOR /F set. Before a sigil it escapes the first
// character of the expansion. Before a line break it takes that break away, so
// the quoted form may still follow. The caret and the break get a token of
// their own there, and the quote starts the next one. Any other caret is an
// ordinary escape.
static int fq_set_caret(TSLexer *lexer, const bool *valid_symbols) {
    lexer->advance(lexer, false);
    bool broke = fq_is_break(lexer->lookahead);
    if (broke && !fq_read_break(lexer))
        return FQ_FAIL;
    lexer->mark_end(lexer);
    if (lexer->lookahead == '%' || lexer->lookahead == '!') {
        lexer->result_symbol = CARET_ESCAPE;
        return valid_symbols[CARET_ESCAPE] ? FQ_TOKEN : FQ_FAIL;
    }
    if (!broke)
        return FQ_FAIL;
    while (fq_is_blank(lexer->lookahead) || fq_is_break(lexer->lookahead))
        lexer->advance(lexer, false);
    int32_t c = lexer->lookahead;
    if (c != '\'' && c != '`' && c != '"')
        return FQ_FAIL;
    lexer->result_symbol = FQ_BREAK;
    return FQ_TOKEN;
}

// The start of a FOR /F set after its parenthesis.
static int scan_fq_set_start(Scanner *s, TSLexer *lexer,
                             const bool *valid_symbols) {
    // Blanks and line breaks may stand between the parenthesis and the quote.
    // Nothing else is tried after they were skipped.
    bool broke = false;
    while (fq_is_blank(lexer->lookahead) || fq_is_break(lexer->lookahead)) {
        broke = broke || fq_is_break(lexer->lookahead);
        lexer->advance(lexer, true);
    }
    int32_t c = lexer->lookahead;
    if (c == '^')
        return fq_set_caret(lexer, valid_symbols);
    if (c == '\'' || c == '`') {
        enum TokenType symbol;
        if (c == '\'' && valid_symbols[FQ_OPEN_SQ])
            symbol = FQ_OPEN_SQ;
        else if (c == '`' && valid_symbols[FQ_OPEN_BQ])
            symbol = FQ_OPEN_BQ;
        else if (c == '\'' && valid_symbols[FQ_LITERAL_OPEN])
            symbol = FQ_LITERAL_OPEN;
        else
            return broke ? FQ_FAIL : FQ_DECLINE;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        if (!fq_verify_set(s, lexer, c))
            return FQ_FAIL;
        lexer->result_symbol = symbol;
        return FQ_TOKEN;
    }
    if (c == '"' &&
        (valid_symbols[FQ_STRING_MARK] || valid_symbols[FQ_FILE_MARK])) {
        lexer->mark_end(lexer);
        if (!fq_verify_string(lexer))
            return FQ_FAIL;
        lexer->result_symbol =
            valid_symbols[FQ_STRING_MARK] ? FQ_STRING_MARK : FQ_FILE_MARK;
        return FQ_TOKEN;
    }
    return broke ? FQ_FAIL : FQ_DECLINE;
}

// A word of the command stops at blanks, at the characters that start another
// token, and before the closing quote.
static bool fq_word_stop(int32_t c) {
    switch (c) {
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case '"':
    case '%':
    case '!':
    case '^':
    case '&':
    case '|':
    case '<':
    case '>':
    case ')':
        return true;
    default:
        return false;
    }
}

// The lookahead is the quote that ends the command. Any other quote of the
// same kind is an ordinary character of its word.
static bool fq_at_close(const Scanner *s, TSLexer *lexer) {
    return s->fq_rows == 0 && lexer->lookahead == s->fq_quote &&
           lexer->get_column(lexer) == s->fq_col;
}

// True when the inner command line reads the lookahead between quotes. A
// `"..."` string outside the lookahead does not count, since it holds a pair.
// When the last quote was taken off, a quote is missing after it.
static bool fq_in_quotes(const Scanner *s, TSLexer *lexer) {
    bool quoted = (s->fq_flags & FQ_QUOTED) != 0;
    if ((s->fq_flags & FQ_STRIPPED) == 0)
        return quoted;
    bool past_last = s->fq_rows < s->dq_rows ||
                     (s->fq_rows == s->dq_rows &&
                      lexer->get_column(lexer) > s->dq_col);
    return quoted != past_last;
}

static bool is_standard_separator(int32_t c) {
    return c == ',' || c == ';' || c == '=';
}

// Text of a word. `has` is true when its first character was read and marked.
// The name of a command also ends at a standard separator.
static int fq_text(Scanner *s, TSLexer *lexer, const bool *v, bool has) {
    enum TokenType symbol = v[FQ_NAME_TEXT] ? FQ_NAME_TEXT : FQ_TEXT;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || fq_word_stop(c) || fq_at_close(s, lexer) ||
            (symbol == FQ_NAME_TEXT && has && is_standard_separator(c)))
            break;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        has = true;
    }
    if (!has)
        return FQ_DECLINE;
    lexer->result_symbol = symbol;
    return FQ_TOKEN;
}

// A line break of the set, with the caret before it if there is one.
static int fq_break(Scanner *s, TSLexer *lexer) {
    if (!fq_read_break(lexer) || s->fq_rows == 0)
        return FQ_FAIL;
    lexer->mark_end(lexer);
    s->fq_rows--;
    s->fq_flags |= FQ_BROKE;
    lexer->result_symbol = FQ_BREAK;
    return FQ_TOKEN;
}

// The join of two fragments, in a name or in another word.
static int fq_concat(TSLexer *lexer, const bool *v) {
    lexer->result_symbol = v[FQ_NAME_CONCAT] ? FQ_NAME_CONCAT : FQ_CONCAT;
    return FQ_TOKEN;
}

// A caret in the command: an escaped operator, an ordinary escape, or the end
// of a line. cmd takes that caret and its line break away and reads the next
// character as text. Between two words this is a break like any other. Inside a
// word the token keeps the character, as `escape_sequence` does outside a set,
// except a sigil, which starts an expansion.
static int fq_caret(Scanner *s, TSLexer *lexer, const bool *v, bool skipped,
                    bool inside) {
    bool joined = (v[FQ_CONCAT] || v[FQ_NAME_CONCAT]) && !skipped;
    bool first = v[FQ_NAME_TEXT] && (s->fq_flags & FQ_FIRST) != 0;
    lexer->mark_end(lexer);
    lexer->advance(lexer, false);
    bool broke = fq_is_break(lexer->lookahead);
    if (broke) {
        if (s->fq_rows == 0 || !fq_read_break(lexer))
            return FQ_FAIL;
        s->fq_rows--;
    }
    int32_t c = lexer->lookahead;
    bool at_operator = c == '|' || c == '&' || c == '>' || c == '<';
    if (broke && (fq_is_blank(c) || fq_is_break(c) || fq_at_close(s, lexer) ||
                  (!joined && !inside && !at_operator))) {
        lexer->mark_end(lexer);
        s->fq_flags |= FQ_BROKE;
        lexer->result_symbol = FQ_BREAK;
        return FQ_TOKEN;
    }
    if (at_operator && !fq_in_quotes(s, lexer)) {
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        bool again = false; // a second caret and character follow
        int32_t second = 0;
        if (lexer->lookahead == '^') {
            lexer->advance(lexer, false);
            second = lexer->lookahead;
            again = true;
        }
        if (c == '|' || c == '&') {
            bool doubled = again && second == c;
            enum TokenType single = c == '|' ? FQ_PIPE : FQ_AMP;
            enum TokenType twice = c == '|' ? FQ_OR : FQ_AND;
            if (doubled && v[twice]) {
                lexer->advance(lexer, false);
                lexer->mark_end(lexer);
                lexer->result_symbol = twice;
                return FQ_TOKEN;
            }
            if (!v[single])
                return FQ_FAIL;
            lexer->result_symbol = single;
            return FQ_TOKEN;
        }
        if (again && second == '&' && v[FQ_DUP_OP]) {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            lexer->result_symbol = FQ_DUP_OP;
            return FQ_TOKEN;
        }
        if (!v[FQ_REDIR_OP])
            return FQ_FAIL;
        if (c == '>' && again && second == '>') {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
        }
        lexer->result_symbol = FQ_REDIR_OP;
        return FQ_TOKEN;
    }
    if (joined) {
        // The join comes first, and the line break is read again after it.
        if (broke) {
            s->fq_rows++;
            s->fq_flags |= FQ_INSIDE;
        }
        return fq_concat(lexer, v);
    }
    if (c == '%' || c == '!') {
        if (!v[CARET_ESCAPE])
            return FQ_FAIL;
        lexer->mark_end(lexer);
        lexer->result_symbol = CARET_ESCAPE;
        return FQ_TOKEN;
    }
    if (!v[FQ_ESCAPE] || lexer->eof(lexer))
        return FQ_FAIL;
    if (c == '"') {
        // The inner command line reads a quote.
        if (!first)
            s->fq_flags ^= FQ_QUOTED;
        else if (s->fq_rows != s->dq_rows ||
                 lexer->get_column(lexer) != s->dq_col)
            s->fq_flags |= FQ_STRIPPED;
    } else if (c == '^' && !broke) {
        // `^^^|` leaves `^|` and `^^^^` leaves `^^`: the inner command line
        // reads the bar and the second caret as text.
        lexer->advance(lexer, false);
        if (lexer->lookahead != '^')
            return FQ_FAIL;
        lexer->advance(lexer, false);
        c = lexer->lookahead;
        if (c != '|' && c != '&' && c != '<' && c != '>' && c != '^')
            return FQ_FAIL;
    } else if (!broke && !at_operator) {
        return FQ_FAIL;
    }
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = FQ_ESCAPE;
    return FQ_TOKEN;
}

// The lookahead is a digit. True when an escaped redirection follows it.
static bool fq_at_descriptor(TSLexer *lexer) {
    lexer->advance(lexer, false);
    if (lexer->lookahead != '^')
        return false;
    lexer->advance(lexer, false);
    return lexer->lookahead == '<' || lexer->lookahead == '>';
}

// The tokens of the command between the quotes of a FOR /F set.
static int scan_fq_command(Scanner *s, TSLexer *lexer, const bool *v) {
    // A line break ends a word like a blank does. The internal lexer may have
    // read a token after it, which the flag does not show.
    bool skipped =
        (s->fq_flags & FQ_SPLIT) != 0 ||
        ((s->fq_flags & FQ_BROKE) != 0 && lexer->get_column(lexer) == 0);
    bool inside = (s->fq_flags & FQ_INSIDE) != 0;
    s->fq_flags &= (uint8_t)~(FQ_BROKE | FQ_SPLIT | FQ_INSIDE);
    int32_t c = lexer->lookahead;
    if (fq_is_blank(c)) {
        skip_ws(lexer);
        skipped = true;
        c = lexer->lookahead;
    }
    if (lexer->eof(lexer))
        return FQ_DECLINE;
    if (fq_is_break(c))
        return fq_break(s, lexer);
    if (c == '^') {
        int r = fq_caret(s, lexer, v, skipped, inside);
        if (lexer->result_symbol != FQ_BREAK)
            s->fq_flags &= (uint8_t)~FQ_FIRST;
        return r;
    }
    // An at sign before a command is the quiet operator.
    if (c == '@' && v[INTERNAL_NAME])
        return FQ_FAIL;
    s->fq_flags &= (uint8_t)~FQ_FIRST;
    bool digit = c >= '0' && c <= '9' && !fq_in_quotes(s, lexer);
    bool at_close = fq_at_close(s, lexer);
    if ((v[FQ_CONCAT] || v[FQ_NAME_CONCAT]) && !skipped) {
        bool boundary = c == '&' || c == '|' || c == '<' || c == '>' ||
                        c == ')' || at_close ||
                        (v[FQ_NAME_CONCAT] && is_standard_separator(c));
        if (!boundary) {
            lexer->mark_end(lexer);
            // A digit after an escape is text. After any other fragment it is
            // the descriptor of an escaped redirection, as outside a set. An
            // empty break ends the word before it.
            if (digit && v[FQ_REDIR_SOURCE] && !v[ESCAPED_REDIRECT_DIGIT] &&
                fq_at_descriptor(lexer)) {
                s->fq_flags |= FQ_SPLIT;
                lexer->result_symbol = FQ_BREAK;
                return FQ_TOKEN;
            }
            return fq_concat(lexer, v);
        }
    }
    if (at_close) {
        if (!v[FQ_CLOSE])
            return FQ_FAIL;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        fq_clear(s);
        lexer->result_symbol = FQ_CLOSE;
        return FQ_TOKEN;
    }
    if (digit && (v[FQ_REDIR_SOURCE] || v[ESCAPED_REDIRECT_DIGIT])) {
        // Right after an escape or the sign of ECHO the digit is text.
        bool literal = v[ESCAPED_REDIRECT_DIGIT] && !skipped;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        if (lexer->lookahead == '^') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '<' || lexer->lookahead == '>') {
                lexer->result_symbol =
                    literal ? ESCAPED_REDIRECT_DIGIT : FQ_REDIR_SOURCE;
                return FQ_TOKEN;
            }
            if (!v[FQ_TEXT] && !v[FQ_NAME_TEXT])
                return FQ_FAIL;
            lexer->result_symbol = v[FQ_NAME_TEXT] ? FQ_NAME_TEXT : FQ_TEXT;
            return FQ_TOKEN;
        }
        if (!v[FQ_TEXT] && !v[FQ_NAME_TEXT])
            return FQ_FAIL;
        return fq_text(s, lexer, v, true);
    }
    if (v[INTERNAL_NAME] && is_ascii_letter(c)) {
        if (scan_command_word(s, lexer, v))
            return FQ_TOKEN;
        // An ordinary name. The letters read so far start it.
        lexer->mark_end(lexer);
        return fq_text(s, lexer, v, true);
    }
    if (v[FQ_TEXT] || v[FQ_NAME_TEXT])
        return fq_text(s, lexer, v, false);
    return FQ_DECLINE;
}

// The text of a string between quotes keeps its blanks.
static int scan_fq_literal(Scanner *s, TSLexer *lexer, const bool *v) {
    bool has = false;
    if (fq_at_close(s, lexer)) {
        if (!v[FQ_CLOSE])
            return FQ_FAIL;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        fq_clear(s);
        lexer->result_symbol = FQ_CLOSE;
        return FQ_TOKEN;
    }
    if (fq_is_break(lexer->lookahead))
        return fq_break(s, lexer);
    for (;;) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == '\r' || c == '\n' || c == '%' ||
            c == '!' || fq_at_close(s, lexer))
            break;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        has = true;
    }
    if (!has)
        return FQ_DECLINE;
    lexer->result_symbol = FQ_LITERAL_TEXT;
    return FQ_TOKEN;
}

static void skip_ws(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, true);
    }
}

// Caret removal exposes an equals sign before SET interprets its binding.
static bool scan_set_escaped_equals(TSLexer *lexer) {
    if (lexer->lookahead != '^')
        return false;
    lexer->advance(lexer, false);
    if (lexer->lookahead == '\r') {
        lexer->advance(lexer, false);
        if (lexer->lookahead != '\n')
            return false;
    }
    if (lexer->lookahead == '\n')
        lexer->advance(lexer, false);
    if (lexer->lookahead != '=')
        return false;
    lexer->advance(lexer, false);
    return true;
}

// Keep punctuation in an argument, but stop before a descriptor following a
// separator. An internal text token would consume that digit before the
// scanner could recognize its redirection.
static bool scan_argument_text(TSLexer *lexer, const bool *valid_symbols,
                               enum TokenType symbol,
                               bool after_escaped_digit) {
    bool has_content = after_escaped_digit;
    bool descriptor_boundary = !after_escaped_digit;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '&' ||
            c == '|' || c == '<' || c == '>' || c == '(' || c == ')' ||
            c == '^' || c == '"' || c == '%' || c == '!')
            break;
        lexer->advance(lexer, false);
        if (descriptor_boundary && c >= '0' && c <= '9' &&
            (lexer->lookahead == '<' || lexer->lookahead == '>')) {
            if (has_content) {
                lexer->result_symbol = symbol;
                return true;
            }
            if (!valid_symbols[REDIRECT_SOURCE])
                return false;
            lexer->mark_end(lexer);
            lexer->result_symbol = REDIRECT_SOURCE;
            return true;
        }
        descriptor_boundary = c == ',' || c == ';' || c == '=';
        has_content = true;
        lexer->mark_end(lexer);
    }
    if (!has_content)
        return false;
    lexer->result_symbol = symbol;
    return true;
}

// The first character of a CALL label name: label text, an expansion or an
// escape. A separator, an operator, a quote or another colon is no name.
static bool is_call_label_start(int32_t c) {
    switch (c) {
    case 0:
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case ':':
    case '+':
    case ';':
    case ',':
    case '=':
    case '&':
    case '|':
    case '<':
    case '>':
    case '(':
    case ')':
    case '"':
        return false;
    default:
        return true;
    }
}

// The name of a GOTO or CALL target ends at a blank, a separator, `:` and `+`.
static bool is_label_name_boundary(const Scanner *s, int32_t c) {
    return is_argument_concat_boundary(s, c) || c == ',' || c == ';' ||
           c == ':' || c == '+';
}

static bool is_label_name_start(int32_t c) {
    switch (c) {
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case ':':
    case '+':
    case ';':
    case ',':
    case '=':
    case '&':
    case '|':
    case '<':
    case '>':
    case '(':
    case ')':
        return false;
    default:
        return true;
    }
}

// Reject a keyword before emitting it when another operand fragment follows.
// Checking only after an internal keyword token would lose that prefix from
// operands such as not"x", exist%N%, or /i^x.
static bool scan_if_keyword(TSLexer *lexer, const bool *valid_symbols) {
    char word[sizeof("cmdextversion")];
    size_t length = 0;
    while (length < sizeof(word) - 1) {
        int32_t c = lexer->lookahead;
        if (c >= 'A' && c <= 'Z')
            c += 'a' - 'A';
        if ((c < 'a' || c > 'z') && c != '/')
            break;
        word[length++] = (char)c;
        lexer->advance(lexer, false);
    }
    word[length] = '\0';
    int32_t c = lexer->lookahead;
    if (c != ' ' && c != '\t' && c != ',' && c != ';' && c != '=')
        return false;

    if (valid_symbols[IF_FLAG] && strcmp(word, "/i") == 0) {
        lexer->result_symbol = IF_FLAG;
    } else if (valid_symbols[IF_NOT] && strcmp(word, "not") == 0) {
        lexer->result_symbol = IF_NOT;
    } else if (valid_symbols[IF_CONDITION_KEYWORD] &&
               (strcmp(word, "exist") == 0 || strcmp(word, "defined") == 0 ||
                strcmp(word, "errorlevel") == 0 ||
                strcmp(word, "cmdextversion") == 0)) {
        lexer->result_symbol = IF_CONDITION_KEYWORD;
    } else {
        return false;
    }
    lexer->mark_end(lexer);
    return true;
}

// Classify a command-position `(` before returning its source-width token.
// EMPTY_BLOCK_OPEN is selected only when whitespace leads directly to `)`;
// otherwise the same byte remains an ordinary BLOCK_OPEN.
static bool scan_empty_or_block_open(Scanner *s, TSLexer *lexer,
                                     const bool *valid_symbols) {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    while (true) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            lexer->advance(lexer, false);
        }
        if (lexer->lookahead == '\n') {
            lexer->advance(lexer, false);
            continue;
        }
        if (lexer->lookahead == '\r') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '\n') {
                lexer->advance(lexer, false);
                continue;
            }
        }
        break;
    }
    if (lexer->lookahead != ')' && !valid_symbols[BLOCK_OPEN])
        return false;

    s->depth++;
    lexer->result_symbol =
        lexer->lookahead == ')' ? EMPTY_BLOCK_OPEN : BLOCK_OPEN;
    return true;
}


typedef enum {
    JUMP_SEGMENT_START,
    JUMP_SEGMENT_WORD,
    JUMP_SEGMENT_GOTO,
    JUMP_SEGMENT_JUMP,
    JUMP_SEGMENT_OTHER,
} JumpSegment;

// Classify the first word of a command once the byte after it is known.
static JumpSegment classify_jump_word(const char *word, size_t length,
                                      int32_t next) {
    bool separator = next == ' ' || next == '\t' || next == ',' ||
                     next == ';' || next == '=';
    if (length == 4 && memcmp(word, "goto", 4) == 0 &&
        (separator || next == ':' || next == '+'))
        return JUMP_SEGMENT_GOTO;
    if (length == 4 && memcmp(word, "exit", 4) == 0 &&
        (separator || next == '/' || next == '&' || next == '\r' ||
         next == '\n' || next == 0))
        return JUMP_SEGMENT_JUMP;
    return JUMP_SEGMENT_OTHER;
}

// Read the rest of the physical line and report whether it always jumps. A
// `&`-separated segment jumps when its first command is GOTO with a target or
// EXIT, and that command is not part of a pipeline. `&&` / `||` after it do
// not matter: the jump runs first. The caller has already marked a zero-width
// token end.
static bool line_is_jump(TSLexer *lexer) {
    JumpSegment state = JUMP_SEGMENT_START;
    bool frozen = false;
    bool piped = false;
    char word[5];
    size_t length = 0;
    bool quoted = false;
    while (true) {
        int32_t c = lexer->eof(lexer) ? 0 : lexer->lookahead;
        if (c == '\r') {
            lexer->advance(lexer, false);
            if (lexer->eof(lexer) || lexer->lookahead == '\n')
                c = '\n';
            else
                continue;
        }
        bool end = c == 0 || c == '\n';
        if (end || (!quoted && (c == '&' || c == '|'))) {
            if (state == JUMP_SEGMENT_WORD)
                state = classify_jump_word(word, length, c);
            if (end)
                return state == JUMP_SEGMENT_JUMP && !piped;
            lexer->advance(lexer, false);
            bool doubled = lexer->lookahead == c;
            if (doubled) {
                lexer->advance(lexer, false);
                frozen = true;
                if (state != JUMP_SEGMENT_JUMP)
                    state = JUMP_SEGMENT_OTHER;
                continue;
            }
            if (c == '|') {
                if (!frozen)
                    piped = true;
                continue;
            }
            if (state == JUMP_SEGMENT_JUMP && !piped)
                return true;
            state = JUMP_SEGMENT_START;
            frozen = false;
            piped = false;
            continue;
        }
        bool escaped = false;
        if (!quoted && c == '^') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '\r')
                lexer->advance(lexer, false);
            if (lexer->eof(lexer) || lexer->lookahead == '\n')
                return false;
            escaped = true;
        }
        if (c == '"')
            quoted = !quoted;
        switch (frozen ? JUMP_SEGMENT_OTHER : state) {
        case JUMP_SEGMENT_START:
            if (!escaped && (c == ' ' || c == '\t' || c == ',' || c == ';' ||
                             c == '=' || c == '@'))
                break;
            if (!escaped && is_ascii_letter(c)) {
                word[0] = (char)(c | 0x20);
                length = 1;
                state = JUMP_SEGMENT_WORD;
            } else {
                state = JUMP_SEGMENT_OTHER;
            }
            break;
        case JUMP_SEGMENT_WORD:
            if (!escaped && is_ascii_letter(c) && length < sizeof(word)) {
                word[length++] = (char)(c | 0x20);
            } else {
                state = escaped ? JUMP_SEGMENT_OTHER
                                : classify_jump_word(word, length, c);
            }
            break;
        case JUMP_SEGMENT_GOTO:
            if (!escaped && (c == '<' || c == '>'))
                state = JUMP_SEGMENT_OTHER;
            else if (escaped || (c != ' ' && c != '\t' && c != ',' &&
                                 c != ';' && c != '=' && c != ':'))
                state = JUMP_SEGMENT_JUMP;
            break;
        default:
            break;
        }
        lexer->advance(lexer, false);
    }
}

static bool is_region_label_char(int32_t c) {
    return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
           (c >= '0' && c <= '9') || c == '_' || c == '.' || c == '-';
}

// A label definition that can end an unreachable region: optional horizontal
// space, `:`, then a name character. `::` comment lines and `:#` style
// comment lines do not end the region. Neither does a `:name:` marker line:
// hybrid scripts use such markers to delimit embedded data that another
// interpreter extracts from the file.
static bool at_region_label(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t')
        lexer->advance(lexer, false);
    if (lexer->lookahead != ':')
        return false;
    lexer->advance(lexer, false);
    int32_t c = lexer->lookahead;
    if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
          (c >= '0' && c <= '9') || c == '_'))
        return false;
    while (!lexer->eof(lexer) && is_region_label_char(lexer->lookahead))
        lexer->advance(lexer, false);
    return lexer->eof(lexer) || lexer->lookahead != ':';
}

static void reset_line_state(Scanner *s) {
    s->depth = 0;
    s->body_boundaries = 0;
    s->set_in_quote = false;
    s->delayed_literal = false;
    s->delayed_literal_seen = false;
    // A set that was left open by an error does not carry into the next line.
    fq_clear(s);
    s->plan_n = 0;
    s->plan_i = 0;
}

// A zero-width LINE_MARK before a label line ends the stretch after a jump.
// Every reading emits it with the same state, so they merge there.
static bool scan_region_label_mark(Scanner *s, TSLexer *lexer) {
    reset_line_state(s);
    s->in_region = false;
    lexer->result_symbol = LINE_MARK;
    return true;
}

// Consume one physical line, including its newline, unless it starts a label
// definition.
static bool scan_foreign_line(Scanner *s, TSLexer *lexer,
                              const bool *valid_symbols) {
    if (lexer->eof(lexer))
        return false;
    lexer->mark_end(lexer);
    if (at_region_label(lexer))
        return valid_symbols[LINE_MARK] && scan_region_label_mark(s, lexer);
    while (!lexer->eof(lexer) && lexer->lookahead != '\n')
        lexer->advance(lexer, false);
    if (!lexer->eof(lexer))
        lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    reset_line_state(s);
    lexer->result_symbol = FOREIGN_LINE;
    return true;
}

bool tree_sitter_cmd_external_scanner_scan(void *payload, TSLexer *lexer,
                                           const bool *valid_symbols) {
    Scanner *s = payload;
    bool skipped_body_space = false;

    if (lexer->eof(lexer) || lexer->lookahead == '\r' ||
        lexer->lookahead == '\n') {
        s->delayed_literal = false;
        s->delayed_literal_seen = false;
        // A quote still open past its last line belongs to a set that failed
        // to parse.
        if (s->fq_rows == 0)
            fq_clear(s);
    }

    if (s->body_boundaries > 0 && !lexer->eof(lexer) &&
        lexer->lookahead != '\r' && lexer->lookahead != '\n') {
        s->body_boundaries = 0;
    }

    // The parts of a reference that was verified earlier come out first.
    if (s->plan_n > 0) {
        if (!valid_symbols[ERROR_SENTINEL])
            return scan_ref_part(s, lexer, valid_symbols);
        s->plan_n = 0;
        s->plan_i = 0;
    }

    // During error recovery Tree-sitter makes every external symbol valid. Do not
    // emit zero-width tokens in that state. A real close parenthesis must still
    // close an open block so a malformed statement does not consume later lines.
    if (valid_symbols[ERROR_SENTINEL]) {
        skip_ws(lexer);
        if (s->depth > 0 && lexer->lookahead == ')') {
            lexer->advance(lexer, false);
            s->depth--;
            lexer->result_symbol = BLOCK_CLOSE;
            return true;
        }
        return false;
    }

    if (valid_symbols[FOR_F_PLAIN]) {
        int r = scan_for_f_mark(s, lexer, valid_symbols);
        if (r != FQ_DECLINE)
            return r == FQ_TOKEN;
    }
    if (valid_symbols[FQ_OPEN_SQ] || valid_symbols[FQ_OPEN_BQ] ||
        valid_symbols[FQ_STRING_MARK] || valid_symbols[FQ_FILE_MARK] ||
        valid_symbols[FQ_LITERAL_OPEN]) {
        int r = scan_fq_set_start(s, lexer, valid_symbols);
        if (r != FQ_DECLINE)
            return r == FQ_TOKEN;
    }
    if (s->fq_quote != 0) {
        int r = FQ_DECLINE;
        if (valid_symbols[FQ_LITERAL_TEXT])
            r = scan_fq_literal(s, lexer, valid_symbols);
        else if (valid_symbols[FQ_TEXT] || valid_symbols[FQ_NAME_TEXT] ||
                 valid_symbols[FQ_CLOSE] || valid_symbols[FQ_CONCAT] ||
                 valid_symbols[FQ_NAME_CONCAT] || valid_symbols[FQ_REDIR_OP] ||
                 valid_symbols[FQ_DUP_OP])
            r = scan_fq_command(s, lexer, valid_symbols);
        if (r != FQ_DECLINE)
            return r == FQ_TOKEN;
    }

    // A label line ends the region. No other external token starts there.
    if (valid_symbols[FOREIGN_LINE] && s->depth == 0)
        return scan_foreign_line(s, lexer, valid_symbols);

    // Leading horizontal space is skipped by every token that can start a
    // top-level line, so skipping it here keeps the later checks unchanged.
    if (valid_symbols[LINE_MARK]) {
        fq_clear(s);
        skip_ws(lexer);
        if (!lexer->eof(lexer) && lexer->lookahead == ':' && s->in_region) {
            lexer->mark_end(lexer);
            if (at_region_label(lexer))
                return scan_region_label_mark(s, lexer);
            lexer->result_symbol = LINE_MARK;
            return true;
        }
        if (!lexer->eof(lexer) &&
            (lexer->lookahead == '@' || lexer->lookahead == ';' ||
             lexer->lookahead == ',' || lexer->lookahead == '=' ||
             is_ascii_letter(lexer->lookahead))) {
            lexer->mark_end(lexer);
            if (line_is_jump(lexer) && valid_symbols[JUMP_MARK] &&
                !s->in_region) {
                s->in_region = true;
                lexer->result_symbol = JUMP_MARK;
            } else {
                lexer->result_symbol = LINE_MARK;
            }
            return true;
        }
    }

    if (s->delayed_literal && valid_symbols[DELAYED_LITERAL] &&
        lexer->lookahead == '!') {
        if (concat_symbol(valid_symbols, &lexer->result_symbol))
            return true;
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        s->delayed_literal = false;
        s->delayed_literal_seen = true;
        lexer->result_symbol = DELAYED_LITERAL;
        return true;
    }

    if (valid_symbols[MACRO_NEWLINE]) {
        skip_ws(lexer);
        if (lexer->lookahead == '\r')
            lexer->advance(lexer, false);
        if (lexer->lookahead == '\n') {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            lexer->result_symbol = MACRO_NEWLINE;
            return true;
        }
        return false;
    }

    if (valid_symbols[MACRO_NEWLINE_VARIABLE] && lexer->lookahead == '%') {
        static const char spelling[] = "%\\n%";
        lexer->mark_end(lexer);
        for (size_t i = 0; spelling[i] != '\0'; i++) {
            if (lexer->lookahead != spelling[i]) {
                // Another percent reference: read it as one, from the start.
                if (valid_symbols[REF_START])
                    return scan_percent_ref(s, lexer, (uint32_t)i);
                return false;
            }
            lexer->advance(lexer, false);
        }
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t')
            lexer->advance(lexer, false);
        if (lexer->lookahead == '\r')
            lexer->advance(lexer, false);
        bool at_break = lexer->lookahead == '\n';
        if (!at_break && !valid_symbols[REF_START])
            return false;
        PlanBuf plan = {0};
        plan_push(&plan, REF_DELIM, 1);
        plan_push(&plan, REF_NAME, 2);
        plan_push(&plan, REF_DELIM, 1);
        plan_install(s, &plan);
        lexer->result_symbol = at_break ? MACRO_NEWLINE_VARIABLE : REF_START;
        return true;
    }

    // Whitespace is part of an unquoted SET value or prompt. Emit it before
    // any argument scanner can skip it as an ordinary command separator.
    if (valid_symbols[SET_UNQUOTED_SPACE] &&
        (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
        do {
            lexer->advance(lexer, false);
        } while (lexer->lookahead == ' ' || lexer->lookahead == '\t');
        lexer->mark_end(lexer);
        lexer->result_symbol = SET_UNQUOTED_SPACE;
        return true;
    }

    if (valid_symbols[ARGUMENT_EQUALS_TEXT] && lexer->lookahead == '=') {
        return scan_argument_text(lexer, valid_symbols, ARGUMENT_EQUALS_TEXT,
                                  false);
    }

    // Check immediately after an ordinary escape, before any branch can skip
    // whitespace. A separated digit may begin the next command's redirection.
    if (valid_symbols[ESCAPED_REDIRECT_DIGIT] && lexer->lookahead >= '0' &&
        lexer->lookahead <= '9') {
        lexer->mark_end(lexer);
        lexer->advance(lexer, false);
        if (lexer->lookahead == '<' || lexer->lookahead == '>') {
            lexer->mark_end(lexer);
            lexer->result_symbol = ESCAPED_REDIRECT_DIGIT;
            return true;
        }
        if (concat_symbol(valid_symbols, &lexer->result_symbol))
            return true;
        // SET payloads repeat fragments without a CONCAT token. Continue the
        // ordinary word after its first digit, which is literal after an escape.
        // Keep later digits in that same word unless a separator intervenes.
        if (valid_symbols[ARGUMENT_TEXT]) {
            lexer->mark_end(lexer);
            return scan_argument_text(lexer, valid_symbols, ARGUMENT_TEXT,
                                      true);
        }
        return false;
    }

    // ParseIf retains equals signs in the token attached to `==`, but skips
    // standard separators when fetching a separate operand. Do not skip extras
    // here: the source gap decides which word rule applies.
    if (valid_symbols[IF_ATTACHED_OPERAND]) {
        int32_t c = lexer->lookahead;
        if (!lexer->eof(lexer) && c != ' ' && c != '\t' && c != '\r' &&
            c != '\n' && c != ',' && c != ';' && c != '&' && c != '|' &&
            c != '<' && c != '>') {
            lexer->result_symbol = IF_ATTACHED_OPERAND;
            return true;
        }
        return false;
    }

    // ELSE, IN, and DO are compared against whole fetched tokens. A following quote,
    // expansion, caret, or opening parenthesis still belongs to that token.
    // Keep EOF/newline available so a bare control keyword retains its error.
    if (valid_symbols[KEYWORD_BOUNDARY]) {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) ||
            (c != '(' && is_standard_word_boundary(s, c))) {
            lexer->result_symbol = KEYWORD_BOUNDARY;
            return true;
        }
        return false;
    }

    if (valid_symbols[BLOCK_BODY_BOUNDARY]) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            lexer->advance(lexer, true);
        }
        if (s->depth > 0 && lexer->lookahead == ')') {
            lexer->mark_end(lexer);
            lexer->result_symbol = BLOCK_BODY_BOUNDARY;
            return true;
        }
    }

    if ((valid_symbols[BODY_BOUNDARY] || valid_symbols[BODY_BOUNDARY_AGAIN]) &&
        s->body_boundaries < 2) {
        if (s->body_boundaries == 0 && !valid_symbols[BODY_BOUNDARY])
            return false;
        enum TokenType boundary_symbol =
            s->body_boundaries == 1 && valid_symbols[BODY_BOUNDARY_AGAIN]
                ? BODY_BOUNDARY_AGAIN
                : BODY_BOUNDARY;
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            lexer->advance(lexer, true);
            skipped_body_space = true;
        }
        if (lexer->lookahead == '\r') {
            lexer->mark_end(lexer);
            lexer->advance(lexer, false);
            if (lexer->lookahead == '\n') {
                s->body_boundaries = boundary_symbol == BODY_BOUNDARY_AGAIN
                                         ? 0
                                         : s->body_boundaries + 1;
                lexer->result_symbol = boundary_symbol;
                return true;
            }
            return false;
        }
        if (lexer->eof(lexer) || lexer->lookahead == '\n') {
            lexer->mark_end(lexer);
            s->body_boundaries = boundary_symbol == BODY_BOUNDARY_AGAIN
                                     ? 0
                                     : s->body_boundaries + 1;
            lexer->result_symbol = boundary_symbol;
            return true;
        }

        // The missing-body branch can be valid while the condition still has an
        // adjacent fragment. Preserve that adjacency before considering a body;
        // spacing means the operand has ended and must not synthesize a join.
        if (!skipped_body_space && valid_symbols[STANDARD_CONCAT] &&
            !is_standard_word_boundary(s, lexer->lookahead)) {
            lexer->result_symbol = STANDARD_CONCAT;
            return true;
        }
        if (!skipped_body_space && valid_symbols[CONCAT] &&
            !is_argument_concat_boundary(s, lexer->lookahead)) {
            lexer->result_symbol = CONCAT;
            return true;
        }

        // Usually decline here so the internal lexer can distinguish the final IF
        // operand from the following command. Continue only for body starts whose
        // external tokens must be considered in this same scanner call.
        int32_t c = lexer->lookahead;
        if (c == '(' && skipped_body_space && valid_symbols[EMPTY_BLOCK_OPEN]) {
            return scan_empty_or_block_open(s, lexer, valid_symbols);
        }
        if (c == '(' && skipped_body_space && valid_symbols[BLOCK_OPEN]) {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            if (lexer->lookahead == ')' && valid_symbols[LPAREN]) {
                lexer->result_symbol = LPAREN;
                return true;
            }
            s->depth++;
            lexer->result_symbol = BLOCK_OPEN;
            return true;
        }
        if (c != '(' && c != ')' && c != '^' && c != '!' && c != '%' &&
            !is_plain_name_start(c)) {
            return false;
        }
    }

    // A label definition may ignore horizontal space after its colon, but only
    // when a real name follows. Looking ahead here keeps a whitespace-only colon
    // line on the colon-comment path.
    if (valid_symbols[LABEL_NAME]) {
        bool has_space = false;
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            lexer->advance(lexer, false);
            has_space = true;
        }
        if (lexer->eof(lexer) || !is_label_name_start(lexer->lookahead))
            return false;
        if (has_space) {
            lexer->mark_end(lexer);
            lexer->result_symbol = LABEL_LEADING_SPACE;
            return valid_symbols[LABEL_LEADING_SPACE];
        }
        do {
            lexer->advance(lexer, false);
        } while (!lexer->eof(lexer) &&
                 (is_label_name_start(lexer->lookahead) ||
                  lexer->lookahead == '(' || lexer->lookahead == ')'));
        lexer->mark_end(lexer);
        lexer->result_symbol = LABEL_NAME;
        return true;
    }

    // A redirect may split an unquoted SET binding name. Confirm the final gap
    // only when an actual assignment delimiter follows; otherwise a display's
    // terminal redirect must remain on the statement rather than inducing a
    // recovered, missing `=`.
    if (valid_symbols[SET_BINDING_END]) {
        lexer->mark_end(lexer);
        if (lexer->lookahead == '=' || scan_set_escaped_equals(lexer)) {
            lexer->result_symbol = SET_BINDING_END;
            return true;
        }
        return false;
    }

    // A descriptor after a quoted or expanded fragment competes with CONCAT.
    // Prefer the descriptor only when the digit is followed by `<` or `>`. If it
    // is not, return a zero-width CONCAT at the marked start of the token.
    // The body-boundary check may already have skipped whitespace. Keep that
    // source boundary for every adjacency check below.
    if (!skipped_body_space && valid_symbols[REDIRECT_SOURCE] &&
        lexer->lookahead >= '0' && lexer->lookahead <= '9' &&
        concat_symbol(valid_symbols, &lexer->result_symbol)) {
        lexer->mark_end(lexer);
        lexer->advance(lexer, false);
        if (lexer->lookahead == '<' || lexer->lookahead == '>') {
            lexer->mark_end(lexer);
            lexer->result_symbol = REDIRECT_SOURCE;
        }
        return true;
    }

    if (!skipped_body_space && valid_symbols[REDIRECT_CONCAT] &&
        !lexer->eof(lexer) &&
        !is_argument_concat_boundary(s, lexer->lookahead) &&
        lexer->lookahead != ',' && lexer->lookahead != ';') {
        lexer->result_symbol = REDIRECT_CONCAT;
        return true;
    }

    // STANDARD_CONCAT: the same adjacency rule in a standard-separator slot.
    if (!skipped_body_space && valid_symbols[STANDARD_CONCAT] &&
        !lexer->eof(lexer) && !is_standard_word_boundary(s, lexer->lookahead)) {
        lexer->result_symbol = STANDARD_CONCAT;
        return true;
    }

    // LABEL_CONCAT: a colon or a plus sign ends the name of a target. CALL reads
    // a quote there as an argument. cmd removes carets before it looks for the
    // end of the name, so an escaped delimiter ends it too. No blank was skipped
    // here, so CALL_LABEL_REST always touches the name.
    if ((valid_symbols[LABEL_CONCAT] || valid_symbols[CALL_LABEL_REST]) &&
        !lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        bool escaped = c == '^';
        if (escaped) {
            lexer->mark_end(lexer);
            lexer->advance(lexer, false);
            c = lexer->lookahead;
        }
        if (c == ':' || c == '+') {
            if (!valid_symbols[CALL_LABEL_REST])
                return false;
            do {
                lexer->advance(lexer, false);
            } while (!lexer->eof(lexer) &&
                     is_plain_name_char(lexer->lookahead));
            lexer->mark_end(lexer);
            lexer->result_symbol = CALL_LABEL_REST;
            return true;
        }
        if (escaped) {
            if (c == ' ' || c == '\t' || c == ',' || c == ';' || c == '=' ||
                !valid_symbols[LABEL_CONCAT])
                return false;
            lexer->result_symbol = LABEL_CONCAT;
            return true;
        }
    }
    if (valid_symbols[LABEL_CONCAT] && !lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (!is_label_name_boundary(s, c) &&
            (c != '"' || !valid_symbols[ARGUMENT_TEXT])) {
            lexer->result_symbol = LABEL_CONCAT;
            return true;
        }
    }

    // CONCAT: adjacency only, no whitespace skipping.
    if (!skipped_body_space && valid_symbols[CONCAT] && !lexer->eof(lexer) &&
        !is_argument_concat_boundary(s, lexer->lookahead)) {
        lexer->result_symbol = CONCAT;
        return true;
    }

    if (valid_symbols[REF_START] && lexer->lookahead == '%')
        return scan_percent_ref(s, lexer, 0);

    if (valid_symbols[DELAYED_VARIABLE] && lexer->lookahead == '!') {
        bool set_name_context =
            valid_symbols[SET_NAME_TEXT] || valid_symbols[SET_NAME_TAIL_TEXT];
        bool set_context = valid_symbols[SET_STRING_END] || set_name_context;
        return scan_delayed_variable(
            s, lexer,
            valid_symbols[STRING_END] || (set_context && s->set_in_quote),
            set_context, valid_symbols[DELAYED_QUOTE_TEXT],
            valid_symbols[DELAYED_START]);
    }

    // Name text is quoted initially, but expansions can expose outer syntax.
    // Keep the leading-space and post-expansion ranges distinct as before.
    bool want_set_name =
        valid_symbols[SET_NAME_TEXT] || valid_symbols[SET_NAME_TAIL_TEXT];
    bool starts_digit = lexer->lookahead >= '0' && lexer->lookahead <= '9';
    if (want_set_name || (valid_symbols[SET_NAME_REDIRECT] && starts_digit)) {
        bool tail = valid_symbols[SET_NAME_TAIL_TEXT];
        bool has_content = false;
        bool word_start = true;
        if (!tail && (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
            return false;
        }
        while (!lexer->eof(lexer)) {
            int32_t c = lexer->lookahead;
            if (c == '"' || c == '%' || c == '!' || c == '=' || c == '\r' ||
                c == '\n' || (!s->set_in_quote && is_set_boundary(s, c)))
                break;
            if (c == '^' && !s->set_in_quote)
                lexer->mark_end(lexer);
            if (!s->set_in_quote && word_start && c >= '0' && c <= '9') {
                lexer->mark_end(lexer);
                lexer->advance(lexer, false);
                if (lexer->lookahead == '<' || lexer->lookahead == '>') {
                    if (has_content) {
                        if (!want_set_name)
                            return false;
                        lexer->result_symbol =
                            tail ? SET_NAME_TAIL_TEXT : SET_NAME_TEXT;
                        return true;
                    }
                    if (valid_symbols[SET_NAME_REDIRECT]) {
                        if (!has_later_set_quote(s, lexer, false))
                            return false;
                        lexer->result_symbol = SET_NAME_REDIRECT;
                        return true;
                    }
                    if (valid_symbols[REDIRECT_SOURCE]) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = REDIRECT_SOURCE;
                        return true;
                    }
                    return false;
                }
            } else {
                lexer->advance(lexer, false);
            }
            if (c == '^' && !s->set_in_quote && !lexer->eof(lexer)) {
                bool valid_continuation = true;
                if (lexer->lookahead == '\r') {
                    lexer->advance(lexer, false);
                    if (lexer->lookahead != '\n')
                        valid_continuation = false;
                }
                if (lexer->lookahead == '\n')
                    lexer->advance(lexer, false);
                if (valid_continuation && lexer->lookahead == '=' &&
                    valid_symbols[SET_ESCAPED_EQUALS]) {
                    if (has_content) {
                        lexer->result_symbol =
                            tail ? SET_NAME_TAIL_TEXT : SET_NAME_TEXT;
                        return true;
                    }
                    lexer->advance(lexer, false);
                    lexer->mark_end(lexer);
                    lexer->result_symbol = SET_ESCAPED_EQUALS;
                    return true;
                }
                if (!lexer->eof(lexer) && lexer->lookahead != '%' &&
                    lexer->lookahead != '!') {
                    c = lexer->lookahead;
                    lexer->advance(lexer, false);
                }
            }
            word_start = c == ' ' || c == '\t' || c == ',' || c == ';' ||
                         c == '(' || c == ')' || c == '&' || c == '|' ||
                         c == '"';
            has_content = true;
        }
        if (has_content && want_set_name) {
            lexer->mark_end(lexer);
            lexer->result_symbol = tail ? SET_NAME_TAIL_TEXT : SET_NAME_TEXT;
            return true;
        }
        if (!want_set_name)
            return false;
    }

    if (valid_symbols[SET_NAME_REDIRECT] && !s->set_in_quote &&
        (lexer->lookahead == '<' || lexer->lookahead == '>')) {
        lexer->mark_end(lexer);
        if (has_later_set_quote(s, lexer, false)) {
            lexer->result_symbol = SET_NAME_REDIRECT;
            return true;
        }
        if (valid_symbols[SET_STRING_END]) {
            s->set_in_quote = false;
            lexer->result_symbol = SET_STRING_END;
            return true;
        }
        return false;
    }

    if (valid_symbols[SET_STRING_START]) {
        skip_ws(lexer);
        if (lexer->lookahead == '"') {
            lexer->advance(lexer, false);
            // SET trims initial horizontal space after removing its wrapper.
            // Keep that source in the opening token, outside the name field.
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t')
                lexer->advance(lexer, false);
            s->set_in_quote = true;
            lexer->result_symbol = SET_STRING_START;
            return true;
        }
    }

    if (valid_symbols[SET_ESCAPED_EQUALS] && lexer->lookahead == '^') {
        bool quoted_context = want_set_name || valid_symbols[SET_STRING_END];
        if (quoted_context && s->set_in_quote)
            return false;
        if (scan_set_escaped_equals(lexer)) {
            lexer->mark_end(lexer);
            lexer->result_symbol = SET_ESCAPED_EQUALS;
            return true;
        }
        return false;
    }

    // SET_INNER_QUOTE / SET_STRING_END: cmd uses the last quote in a quoted SET
    // binding as the wrapper close. Earlier quotes are name or value fragments.
    // Track the outer tokenizer's quote phase: operators are boundaries only
    // outside quotes, even though SET later treats earlier quotes as value text.
    if (valid_symbols[SET_INNER_QUOTE] || valid_symbols[SET_STRING_END]) {
        if (lexer->eof(lexer)) {
            if (valid_symbols[SET_STRING_END]) {
                s->set_in_quote = false;
                lexer->result_symbol = SET_STRING_END;
                return true;
            }
            return false;
        }
        int32_t la = lexer->lookahead;
        // A delayed name reference may already contain the closing source quote.
        // End that SET at the next active boundary without inserting a quote.
        if (la == '\r' || la == '\n' ||
            (!s->set_in_quote &&
             (valid_symbols[SET_NAME_TEXT] ||
              valid_symbols[SET_NAME_TAIL_TEXT]) &&
             is_set_boundary(s, la))) {
            if (valid_symbols[SET_STRING_END]) {
                s->set_in_quote = false;
                lexer->result_symbol = SET_STRING_END;
                return true;
            }
            return false;
        }
        if (la == '"') {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);

            bool quoted = !s->set_in_quote;
            bool has_later_quote = has_later_set_quote(s, lexer, quoted);

            if (has_later_quote && valid_symbols[SET_INNER_QUOTE]) {
                s->set_in_quote = quoted;
                lexer->result_symbol = SET_INNER_QUOTE;
                return true;
            }
            if (!has_later_quote && valid_symbols[SET_STRING_END]) {
                s->set_in_quote = quoted;
                lexer->result_symbol = SET_STRING_END;
                return true;
            }
            return false;
        }
    }

    // Values use the outer quote phase for operators, but retain every quote
    // before SET's final wrapper quote as source text. Stop at active redirects
    // so the grammar can keep each surviving value segment in its own range.
    if (valid_symbols[SET_VALUE_TEXT]) {
        bool has_content = false;
        bool word_start = true;
        while (!lexer->eof(lexer)) {
            int32_t c = lexer->lookahead;
            if (c == '"' || c == '%' || c == '!' || c == '\r' || c == '\n' ||
                (!s->set_in_quote && is_set_boundary(s, c)))
                break;
            if (!s->set_in_quote && word_start && c >= '0' && c <= '9') {
                lexer->mark_end(lexer);
                lexer->advance(lexer, false);
                if (lexer->lookahead == '<' || lexer->lookahead == '>') {
                    if (has_content) {
                        lexer->result_symbol = SET_VALUE_TEXT;
                        return true;
                    }
                    if (valid_symbols[REDIRECT_SOURCE]) {
                        lexer->mark_end(lexer);
                        lexer->result_symbol = REDIRECT_SOURCE;
                        return true;
                    }
                    return false;
                }
            } else {
                lexer->advance(lexer, false);
            }
            if (c == '^' && !s->set_in_quote && !lexer->eof(lexer)) {
                if (lexer->lookahead == '\r')
                    lexer->advance(lexer, false);
                if (lexer->lookahead == '\n')
                    lexer->advance(lexer, false);
                if (!lexer->eof(lexer) && lexer->lookahead != '%' &&
                    lexer->lookahead != '!') {
                    c = lexer->lookahead;
                    lexer->advance(lexer, false);
                }
            }
            word_start = c == ' ' || c == '\t' || c == ',' || c == ';' ||
                         c == '=' || c == '(' || c == ')' || c == '&' ||
                         c == '|' || c == '"';
            has_content = true;
            lexer->mark_end(lexer);
        }
        if (has_content) {
            lexer->result_symbol = SET_VALUE_TEXT;
            return true;
        }
    }

    // Text after the final wrapper quote is still part of the source parameter,
    // but cmd discards it after finding that quote. Keep it in one opaque node so
    // analyzers neither attach it to the value nor mistake it for another
    // command. Whitespace alone remains an extra. Caret escapes keep an operator
    // or close parenthesis inside the ignored suffix.
    if (valid_symbols[SET_IGNORED_SUFFIX]) {
        bool has_content = false;
        while (!lexer->eof(lexer) && lexer->lookahead != '\r' &&
               lexer->lookahead != '\n' &&
               (s->set_in_quote || !is_set_boundary(s, lexer->lookahead))) {
            int32_t la = lexer->lookahead;
            if (la != ' ' && la != '\t')
                has_content = true;
            lexer->advance(lexer, false);
            if (la == '^' && !s->set_in_quote && !lexer->eof(lexer)) {
                if (lexer->lookahead == '\r') {
                    lexer->advance(lexer, false);
                    if (lexer->lookahead != '\n')
                        break;
                }
                if (lexer->lookahead == '\n')
                    lexer->advance(lexer, false);
                // The first character after a continuation is a forced literal too.
                // A physical CRLF represents one newline, as in escape_sequence.
                if (!lexer->eof(lexer)) {
                    bool forced_cr = lexer->lookahead == '\r';
                    lexer->advance(lexer, false);
                    if (forced_cr && lexer->lookahead == '\n')
                        lexer->advance(lexer, false);
                }
            }
        }
        if (has_content) {
            s->set_in_quote = false;
            lexer->mark_end(lexer);
            lexer->result_symbol = SET_IGNORED_SUFFIX;
            return true;
        }
        return false;
    }

    // STRING_END: terminate a double-quoted string. Checked before whitespace
    // skipping because an interior space is string text, not a separator. Consume
    // a closing `"`, or match zero-width at a newline / end of input so an
    // unterminated quote still closes. Any other character is left for the
    // interior string-part tokens.
    if (valid_symbols[STRING_END]) {
        if (lexer->eof(lexer)) {
            s->delayed_literal_seen = false;
            lexer->result_symbol = STRING_END;
            return true;
        }
        int32_t la = lexer->lookahead;
        if (la == '"') {
            lexer->advance(lexer, false);
            s->delayed_literal_seen = false;
            lexer->result_symbol = STRING_END;
            return true;
        }
        if (la == '\r' || la == '\n') {
            s->delayed_literal_seen = false;
            lexer->result_symbol = STRING_END;
            return true;
        }
        return false;
    }

    // REM text is opaque. Consume it before operator and parenthesis tokens can
    // compete with a one-character comment body.
    if (valid_symbols[REM_TEXT]) {
        // `rem.` is not the comment form that hides a closing parenthesis.
        // Inside a block its first `)` still closes the block, as in
        // `if errorlevel 1 (exit) else (rem.)`.
        bool stop_at_close = lexer->lookahead == '.' && s->depth > 0;
        if (stop_at_close) {
            while (!lexer->eof(lexer) && lexer->lookahead != '\r' &&
                   lexer->lookahead != '\n' && lexer->lookahead != ')')
                lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            lexer->result_symbol = REM_TEXT;
            return true;
        }
        skip_ws(lexer);
        if (lexer->eof(lexer) || lexer->lookahead == '\r' ||
            lexer->lookahead == '\n') {
            return false;
        }
        while (!lexer->eof(lexer) && lexer->lookahead != '\r' &&
               lexer->lookahead != '\n') {
            lexer->advance(lexer, false);
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = REM_TEXT;
        return true;
    }

    bool want_command_word = valid_symbols[REM] || valid_symbols[INTERNAL_NAME];
    bool want_redirect_source = valid_symbols[REDIRECT_SOURCE];
    bool want_caret = valid_symbols[CARET_ESCAPE];
    bool want_delayed = valid_symbols[DELAYED_VARIABLE];
    bool want_text = valid_symbols[ARGUMENT_TEXT];
    bool want_if_keyword = valid_symbols[IF_FLAG] || valid_symbols[IF_NOT] ||
                           valid_symbols[IF_CONDITION_KEYWORD];
    bool want_paren = valid_symbols[EMPTY_BLOCK_OPEN] ||
                      valid_symbols[BLOCK_OPEN] || valid_symbols[BLOCK_CLOSE] ||
                      valid_symbols[LPAREN] || valid_symbols[RPAREN];
    bool want_ref = valid_symbols[REF_START];
    if (!want_command_word && !want_redirect_source && !want_caret &&
        !want_delayed && !want_text && !want_if_keyword && !want_paren &&
        !want_ref) {
        return false;
    }

    skip_ws(lexer);
    if (lexer->eof(lexer)) {
        return false;
    }

    int32_t c = lexer->lookahead;

    if (want_if_keyword &&
        (c == '/' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'))) {
        return scan_if_keyword(lexer, valid_symbols);
    }

    if (want_ref && c == '%')
        return scan_percent_ref(s, lexer, 0);

    if (want_delayed && c == '!') {
        return scan_delayed_variable(s, lexer, false, false,
                                     valid_symbols[DELAYED_QUOTE_TEXT],
                                     valid_symbols[DELAYED_START]);
    }

    if (valid_symbols[CALL_LABEL_COLON] && c == ':') {
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        if (is_call_label_start(lexer->lookahead)) {
            lexer->result_symbol = CALL_LABEL_COLON;
            return true;
        }
        if (!want_text)
            return false;
        return scan_argument_text(lexer, valid_symbols, ARGUMENT_TEXT, true);
    }

    if (want_text && c != '^' && c != '(' && c != ')') {
        return scan_argument_text(lexer, valid_symbols, ARGUMENT_TEXT, false);
    }

    // A source file descriptor is one digit directly adjacent to `<` or `>`.
    // Looking ahead here avoids stealing ordinary numeric arguments such as the
    // `2` in `echo 2 >file` or the `22` in `echo 22>file`.
    if (want_redirect_source && c >= '0' && c <= '9') {
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        if (lexer->lookahead == '<' || lexer->lookahead == '>') {
            lexer->result_symbol = REDIRECT_SOURCE;
            return true;
        }
        return scan_program_name(lexer, valid_symbols);
    }

    // Keep a caret before `%`/`!` separate from the expansion. The caret may be
    // directly adjacent, or it may first escape a physical newline. In the
    // continued form, consume through the newline but leave the sigil for the
    // grammar's expansion token.
    if (want_caret && c == '^') {
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        if (lexer->lookahead == '%' || lexer->lookahead == '!') {
            lexer->result_symbol = CARET_ESCAPE;
            return true;
        }

        if (lexer->lookahead == '\r') {
            lexer->advance(lexer, false);
            if (lexer->lookahead != '\n')
                return false;
        }
        if (lexer->lookahead == '\n') {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            if (lexer->lookahead == '%' || lexer->lookahead == '!') {
                lexer->result_symbol = CARET_ESCAPE;
                return true;
            }
        }
        return false;
    }

    if (want_command_word && is_plain_name_start(c))
        return scan_command_word(s, lexer, valid_symbols);

    if (c == '(' && valid_symbols[MACRO_BLOCK_OPEN]) {
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        while (!lexer->eof(lexer) &&
               (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
            lexer->advance(lexer, false);
        }
        if (lexer->eof(lexer) || lexer->lookahead == '\r' ||
            lexer->lookahead == '\n' || lexer->lookahead == ':') {
            s->depth++;
            lexer->result_symbol = MACRO_BLOCK_OPEN;
            return true;
        }
        if (valid_symbols[LPAREN]) {
            lexer->result_symbol = LPAREN;
            return true;
        }
        return false;
    }

    if (c == '(') {
        // Select the error-preserving empty-block branch before returning the
        // opening token. Looking ahead only across whitespace keeps this decision
        // local and leaves the token range on the source `(`.
        if (valid_symbols[EMPTY_BLOCK_OPEN]) {
            return scan_empty_or_block_open(s, lexer, valid_symbols);
        }

        // A block-open only where the grammar expects a command/set to begin;
        // otherwise the `(` is a literal paren that does not nest.
        if (valid_symbols[BLOCK_OPEN]) {
            lexer->advance(lexer, false);
            s->depth++;
            lexer->result_symbol = BLOCK_OPEN;
            return true;
        }
        if (valid_symbols[LPAREN]) {
            lexer->advance(lexer, false);
            lexer->result_symbol = LPAREN;
            return true;
        }
        return false;
    }

    if (c == ')') {
        if (s->depth == 0 && valid_symbols[STRAY_RPAREN]) {
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            while (!lexer->eof(lexer) &&
                   (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
                lexer->advance(lexer, false);
            }
            if (!lexer->eof(lexer) && lexer->lookahead != '\r' &&
                lexer->lookahead != '\n') {
                lexer->result_symbol = STRAY_RPAREN;
                return true;
            }
            // A lone `)`: ignored too ("functions similar to a REM statement"
            // before a newline or the end of the file).
            if (valid_symbols[LONE_RPAREN]) {
                lexer->result_symbol = LONE_RPAREN;
                return true;
            }
            lexer->result_symbol = RPAREN;
            return valid_symbols[RPAREN];
        }
        // While a block is open, the first unescaped `)` closes it — prefer
        // BLOCK_CLOSE over a literal RPAREN so literal `(` in arguments never
        // protect a later `)` inside a block (matching cmd).
        if (s->depth > 0 && valid_symbols[BLOCK_CLOSE]) {
            lexer->advance(lexer, false);
            s->depth--;
            lexer->result_symbol = BLOCK_CLOSE;
            return true;
        }
        // With no block open a `)` is literal text. cmd ends every token at a
        // `)` inside a block, so none is literal there, also where the grammar
        // offers only the literal: `(goto x >nul) else (echo y)`.
        if (s->depth == 0 && valid_symbols[RPAREN]) {
            lexer->advance(lexer, false);
            lexer->result_symbol = RPAREN;
            return true;
        }
        return false;
    }

    return false;
}
