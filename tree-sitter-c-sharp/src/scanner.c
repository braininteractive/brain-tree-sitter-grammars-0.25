#include "tree_sitter/alloc.h"
#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <string.h>
#include <wctype.h>

enum TokenType {
    OPT_SEMI,
    INTERPOLATION_REGULAR_START,
    INTERPOLATION_VERBATIM_START,
    INTERPOLATION_RAW_START,
    INTERPOLATION_START_QUOTE,
    INTERPOLATION_END_QUOTE,
    INTERPOLATION_OPEN_BRACE,
    INTERPOLATION_CLOSE_BRACE,
    INTERPOLATION_STRING_CONTENT,
    RAW_STRING_START,
    RAW_STRING_END,
    RAW_STRING_CONTENT,
    LAMBDA_PAREN_OPEN,
    PREPROC_ELSE_IF_START,
    CONDITIONAL_MEMBER_QUESTION,
    PREPROC_IF_START,
    PREPROC_ENDIF,
    PREPROC_FALLBACK_IF,
    PREPROC_ENDIF_DIRECTIVE,
    PREPROC_INACTIVE_BRANCH,
    PREPROC_EOF,
    CONDITIONAL_ELEMENT_QUESTION,
    CAST_CLOSE_PAREN,
};

typedef enum {
    REGULAR = 1 << 0,
    VERBATIM = 1 << 1,
    RAW = 1 << 2,
} StringType;

typedef struct {
    uint8_t dollar_count;
    uint8_t open_brace_count;
    uint8_t quote_count;
    StringType string_type;
} Interpolation;

static inline bool is_regular(Interpolation *interpolation) { return interpolation->string_type & REGULAR; }

static inline bool is_verbatim(Interpolation *interpolation) { return interpolation->string_type & VERBATIM; }

static inline bool is_raw(Interpolation *interpolation) { return interpolation->string_type & RAW; }

// Open `#if` groups, innermost last. A set bit marks a group read with its
// first branch active (see `scan_conditional_directive`).
#define PP_MAX_DEPTH 255

typedef struct {
    uint8_t quote_count;
    Array(Interpolation) interpolation_stack;
    uint8_t pp_depth;
    uint8_t pp_fallback[(PP_MAX_DEPTH + 7) / 8];
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// ---- Helpers for LAMBDA_PAREN_OPEN scanning ---------------------------

static inline bool is_id_start(int32_t c) {
    return c == '_' || iswalpha(c);
}

static inline bool is_id_continue(int32_t c) {
    return c == '_' || iswalnum(c);
}

// Skip whitespace, line comments (//...), and block comments (/* ... */).
// Does NOT skip preprocessor directives — simple-lambda parameter lists
// cannot legally contain them.
static void skip_ws_and_comments(TSLexer *lexer) {
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
            advance(lexer);
        } else if (c == '/') {
            advance(lexer);
            if (lexer->lookahead == '/') {
                while (lexer->lookahead != 0 && lexer->lookahead != '\n') {
                    advance(lexer);
                }
            } else if (lexer->lookahead == '*') {
                advance(lexer);
                int32_t prev = 0;
                while (lexer->lookahead != 0 &&
                       !(prev == '*' && lexer->lookahead == '/')) {
                    prev = lexer->lookahead;
                    advance(lexer);
                }
                if (lexer->lookahead == '/') advance(lexer);
            } else {
                // a stray '/' isn't valid in a param list; bail out by
                // making the caller see something unexpected
                return;
            }
        } else {
            return;
        }
    }
}

// Consume an identifier into a fixed-size buffer. Returns the actual
// length consumed (may exceed `max`, in which case `buf` is only filled
// up to `max` bytes — useful for "too long to be a keyword" detection).
static size_t consume_identifier_into(TSLexer *lexer, char *buf, size_t max) {
    size_t n = 0;
    while (is_id_continue(lexer->lookahead)) {
        if (n < max) {
            buf[n] = (char)lexer->lookahead;
        }
        n++;
        advance(lexer);
    }
    return n;
}

// True iff the first `n` bytes of `buf` equal the C string `kw`.
static bool buf_equals(const char *buf, size_t n, const char *kw) {
    size_t klen = strlen(kw);
    return n == klen && memcmp(buf, kw, klen) == 0;
}

void *tree_sitter_c_sharp_external_scanner_create() {
    Scanner *scanner = ts_calloc(1, sizeof(Scanner));
    array_init(&scanner->interpolation_stack);
    return scanner;
}

void tree_sitter_c_sharp_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    array_delete(&scanner->interpolation_stack);
    ts_free(scanner);
}

unsigned tree_sitter_c_sharp_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;

    if (scanner->interpolation_stack.size * 4 + 3 + sizeof(scanner->pp_fallback) >
        TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
        return 0;
    }

    unsigned size = 0;

    buffer[size++] = (char)scanner->quote_count;
    buffer[size++] = (char)scanner->interpolation_stack.size;

    for (unsigned i = 0; i < scanner->interpolation_stack.size; i++) {
        Interpolation interpolation = scanner->interpolation_stack.contents[i];
        buffer[size++] = (char)interpolation.dollar_count;
        buffer[size++] = (char)interpolation.open_brace_count;
        buffer[size++] = (char)interpolation.quote_count;
        buffer[size++] = (char)interpolation.string_type;
    }

    buffer[size++] = (char)scanner->pp_depth;
    unsigned pp_bytes = ((unsigned)scanner->pp_depth + 7) / 8;
    memcpy(&buffer[size], scanner->pp_fallback, pp_bytes);
    size += pp_bytes;

    return size;
}

void tree_sitter_c_sharp_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;

    scanner->quote_count = 0;
    array_clear(&scanner->interpolation_stack);
    scanner->pp_depth = 0;
    memset(scanner->pp_fallback, 0, sizeof(scanner->pp_fallback));
    unsigned size = 0;

    if (length > 0) {
        scanner->quote_count = (unsigned char)buffer[size++];
        scanner->interpolation_stack.size = (unsigned char)buffer[size++];
        array_reserve(&scanner->interpolation_stack, scanner->interpolation_stack.size);

        for (unsigned i = 0; i < scanner->interpolation_stack.size; i++) {
            Interpolation interpolation = {0};
            interpolation.dollar_count = buffer[size++];
            interpolation.open_brace_count = buffer[size++];
            interpolation.quote_count = buffer[size++];
            interpolation.string_type = (unsigned char)buffer[size++];
            scanner->interpolation_stack.contents[i] = interpolation;
        }

        if (size < length) {
            scanner->pp_depth = (unsigned char)buffer[size++];
            unsigned pp_bytes = ((unsigned)scanner->pp_depth + 7) / 8;
            memcpy(scanner->pp_fallback, &buffer[size], pp_bytes);
            size += pp_bytes;
        }
    }

    assert(size == length);
}

// Outcome of `scan_lambda_paren_open` — distinguishes "didn't start"
// (lexer untouched, wrapper can fall through to other token handlers)
// from "started and failed" (lexer cursor advanced past characters
// the wrapper must not let other handlers consume — they would emit
// tokens with wrong spans, e.g. an `INTERPOLATION_REGULAR_START`
// span covering `(false, $` in `return (false, $"...");`).
typedef enum {
    LAMBDA_SCAN_NO_PAREN,         // not a '(', no advance() done
    LAMBDA_SCAN_FAILED_AFTER_PAREN, // '(' was consumed, dirty state
    LAMBDA_SCAN_SUCCESS,
} LambdaScanResult;

// Try to recognize a C# 14 simple-lambda parameter list at the current
// position. On SUCCESS, `lexer->result_symbol` is LAMBDA_PAREN_OPEN
// and `mark_end` is set on the opening '('. On NO_PAREN, the lexer is
// untouched (only `skip(lexer)` over leading whitespace, which doesn't
// participate in token boundaries). On FAILED_AFTER_PAREN, the lexer
// has advanced past at least the opening '(' and the caller must
// surface this as a false return from the external_scanner_scan
// function so tree-sitter rewinds.
//
// Grammar of the pattern (after the opening '('):
//
//   element (',' element)* ')' '=>'
//
//   element  := modifier+ identifier
//             | identifier
//
//   modifier ∈ { scoped, ref, out, in, readonly }
//
// At least one element must carry a modifier; otherwise we'd over-fire
// on plain `(x, y) => ...` which is already handled by the existing
// `_lambda_parameters` choice.
//
// Implementation note: identifier-tokens are consumed *whole* into a
// small buffer before being classified as modifier-or-name. A
// character-by-character probe against each candidate keyword would be
// unworkable because `ref` is a prefix of `readonly` (they share `re`)
// and TSLexer has no rewind primitive: any probe order leaves one of
// the two keywords unreachable. Buffering the whole identifier
// sidesteps the prefix conflict entirely.
static LambdaScanResult scan_lambda_paren_open(TSLexer *lexer) {
    // External scanners run before whitespace `extras` are skipped, so
    // we need to skip leading whitespace/comments ourselves before
    // checking for the opening '('. `skip(lexer)` consumes the char as
    // an extra (not part of any token), so even on NO_PAREN return the
    // wrapper's fall-through into other handlers is safe — those
    // handlers do their own whitespace skipping.
    while (iswspace(lexer->lookahead)) {
        skip(lexer);
    }
    if (lexer->lookahead != '(') return LAMBDA_SCAN_NO_PAREN;
    advance(lexer);
    lexer->mark_end(lexer);

    // From this point on, the lexer cursor has moved past '('. Any
    // return must be FAILED_AFTER_PAREN unless we reach SUCCESS.
    #define BAIL return LAMBDA_SCAN_FAILED_AFTER_PAREN

    // We require at least one "hard" modifier (ref/out/in/readonly) across
    // the whole list before committing. `scoped` alone is not a valid C#
    // parameter modifier — it must always combine with a hard modifier —
    // and `scoped` is also a legal type name, so accepting `(scoped x) =>`
    // as a modifier+name pair would collide with the existing
    // `parameter_list` path on input that semantically means
    // type+identifier.
    bool saw_hard_modifier = false;
    bool expecting_element = true;

    for (;;) {
        skip_ws_and_comments(lexer);
        int32_t c = lexer->lookahead;

        if (c == 0) BAIL;   // EOF mid-list

        if (c == ')') {
            advance(lexer);
            skip_ws_and_comments(lexer);
            if (!saw_hard_modifier) BAIL;
            if (lexer->lookahead != '=') BAIL;
            advance(lexer);
            if (lexer->lookahead != '>') BAIL;
            lexer->result_symbol = LAMBDA_PAREN_OPEN;
            return LAMBDA_SCAN_SUCCESS;
        }

        if (!expecting_element) {
            if (c != ',') BAIL;
            advance(lexer);
            expecting_element = true;
            continue;
        }

        // Consume identifier-tokens in this element. Each one is either a
        // parameter modifier (`scoped`/`ref`/`out`/`in`/`readonly`) — in which
        // case we continue looking for more — or the parameter name, which
        // ends the element. Consuming the whole token before classifying
        // avoids any need to rewind the lexer on a prefix-conflict (e.g. ref
        // vs readonly).
        bool consumed_name = false;
        while (!consumed_name) {
            skip_ws_and_comments(lexer);
            if (!is_id_start(lexer->lookahead)) BAIL;

            char buf[9];  // "readonly" is 8 chars
            size_t n = consume_identifier_into(lexer, buf, sizeof(buf));

            bool is_hard_modifier = (n <= 8) && (
                buf_equals(buf, n, "ref") ||
                buf_equals(buf, n, "out") ||
                buf_equals(buf, n, "in") ||
                buf_equals(buf, n, "readonly")
            );
            bool is_soft_modifier = (n == 6) && buf_equals(buf, n, "scoped");

            if (is_hard_modifier) {
                saw_hard_modifier = true;
            } else if (is_soft_modifier) {
                // `scoped` is a modifier only when followed by a hard
                // modifier; keep scanning. If the element turns out to
                // end with `scoped <identifier>` and no hard modifier
                // appeared, the final `saw_hard_modifier` check fails
                // and we fall back to the regular parameter_list path.
            } else {
                consumed_name = true;
            }
        }
        expecting_element = false;
    }
}
#undef BAIL


// ---- Conditional directives -------------------------------------------
//
// `#if`, `#endif` (and, for a group read with its first branch active, `#elif`
// and `#else`) are lexed here, so the scanner can keep a stack of open groups.
//
// At `#if` the scanner reads the whole group ahead (up to its `#endif`) and
// decides how it is parsed:
//
//   structural  `preproc_if` with `#elif`/`#else` alternatives. Chosen when the
//               grammar accepts a block here and every branch holds whole
//               items (brackets balanced, ending in `;`, `}` or `]`, no
//               `case`/`default:` label of an enclosing switch, not followed
//               by `else`, `catch` or `finally`), or every branch holds an
//               expression or comma-separated elements and the group is not
//               followed by a word, `{` or `=>` (which would continue a
//               construct the branches only began).
//   fallback    the block splits a construct (`#if A public #else internal
//               #endif class C`, two method headers sharing one body, half an
//               expression, labels of a switch section) or sits where no block
//               is allowed (between switch-expression arms, in a parameter
//               list). It is read the way the compiler reads it with the first
//               branch active: `preproc_if_directive` is an extra, the first
//               branch is ordinary code, and the rest of the group, from
//               `#elif`/`#else` to `#endif`, is one `preproc_inactive_branch`
//               extra (or a lone `#endif` is a `preproc_endif_directive`).
//
// The fallback takes groups a structural parse cannot accept. The one
// exception: elements of a list followed by a word (`a, #if X b, #endif c`)
// are read with the fallback even in a collection, where a block would fit,
// because in an argument or parameter list it would not.

typedef enum {
    DIRECTIVE_OTHER,
    DIRECTIVE_IF,
    DIRECTIVE_ELIF,
    DIRECTIVE_ELSE,
    DIRECTIVE_ENDIF,
} DirectiveKind;

static inline bool pp_top_is_fallback(Scanner *scanner) {
    if (scanner->pp_depth == 0 || scanner->pp_depth > PP_MAX_DEPTH) return false;
    unsigned i = scanner->pp_depth - 1;
    return (scanner->pp_fallback[i >> 3] >> (i & 7)) & 1;
}

static inline void pp_push(Scanner *scanner, bool fallback) {
    if (scanner->pp_depth >= PP_MAX_DEPTH) return;
    unsigned i = scanner->pp_depth++;
    if (fallback) {
        scanner->pp_fallback[i >> 3] |= (uint8_t)(1u << (i & 7));
    } else {
        scanner->pp_fallback[i >> 3] &= (uint8_t)~(1u << (i & 7));
    }
}

static inline void pp_pop(Scanner *scanner) {
    if (scanner->pp_depth > 0) scanner->pp_depth--;
}

static inline bool is_line_space(int32_t c) {
    return c == ' ' || c == '\t' || c == '\r' || c == '\v' || c == '\f' || c == 0xA0 || c == 0x3000 ||
           c == 0xFEFF;
}

// At `#`: consume `#`, blanks and the directive name, and classify it.
static DirectiveKind read_directive_name(TSLexer *lexer) {
    advance(lexer);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') advance(lexer);
    char buf[6];
    size_t n = consume_identifier_into(lexer, buf, sizeof(buf));
    if (buf_equals(buf, n, "if")) return DIRECTIVE_IF;
    if (buf_equals(buf, n, "elif")) return DIRECTIVE_ELIF;
    if (buf_equals(buf, n, "else")) return DIRECTIVE_ELSE;
    if (buf_equals(buf, n, "endif")) return DIRECTIVE_ENDIF;
    return DIRECTIVE_OTHER;
}

static inline void skip_to_line_end(TSLexer *lexer) {
    while (!lexer->eof(lexer) && lexer->lookahead != '\n') advance(lexer);
}

// Shape of one branch of a group, read ahead at its `#if`.
typedef struct {
    int paren, bracket, brace;
    bool unbalanced;
    bool empty;
    bool label;          // `case …:` / `default:` outside any bracket of the branch
    bool semicolon;      // a `;` outside any bracket of the branch
    bool clause;         // starts with `catch`, `finally` or an accessor (`get {`, `set;`, …)
    bool arrow_first;    // starts with `=>`
    bool arrow;          // a later `=>` outside any bracket: a switch-expression arm or a lambda
    int32_t last, prev;  // last two significant characters ('a' = word, '"' = literal)
} BranchShape;

static void branch_reset(BranchShape *b) {
    memset(b, 0, sizeof(*b));
    b->empty = true;
}

static inline void branch_note(BranchShape *b, int32_t c) {
    b->empty = false;
    b->prev = b->last;
    b->last = c;
}

// Whole items: declarations, statements, attribute lists, a function body.
static bool branch_holds_items(const BranchShape *b) {
    if (b->unbalanced || b->paren || b->bracket || b->brace) return false;
    if (b->empty) return true;
    if (b->label || b->clause) return false;
    return b->last == ';' || b->last == '}' || b->last == ']';
}

// An expression, or comma-separated elements.
static bool branch_holds_expression(const BranchShape *b) {
    if (b->unbalanced || b->paren || b->bracket || b->brace) return false;
    if (b->empty) return true;
    if (b->label || b->clause || b->semicolon || b->arrow_first || b->arrow) return false;
    switch (b->last) {
        case '+':
        case '-':
            return b->prev == b->last;  // `i++`, `i--`
        case '>':
            return b->prev != '=';      // not `=>`
        case '*': case '/': case '%': case '&': case '|': case '^': case '~':
        case '<': case '=': case '?': case ':': case '.': case '(':
            return false;
        default:
            return true;
    }
}

// ---- Reading a group ahead -----------------------------------------------
//
// The look-ahead from a `#if` is bounded (bytes read and directive lines met),
// so a file of thousands of nested or unterminated groups stays linear. A
// group it cannot read to its `#endif` within the bounds keeps the grammar's
// own reading (structural where a block is allowed).

#define LOOKAHEAD_BYTES (128u * 1024u)
#define LOOKAHEAD_DIRECTIVES 32u

typedef struct {
    TSLexer *lexer;
    uint32_t left;        // characters that may still be read
    uint32_t directives;  // directive lines that may still be met
} Reader;

// The next character, or 0 at the end of the file or of the budget.
static inline int32_t peek(Reader *r) {
    if (r->left == 0 || r->lexer->eof(r->lexer)) return 0;
    return r->lexer->lookahead;
}

static inline void next(Reader *r) {
    if (r->left == 0 || r->lexer->eof(r->lexer)) return;
    r->left--;
    advance(r->lexer);
}

static inline void next_line(Reader *r) {
    while (peek(r) != 0 && peek(r) != '\n') next(r);
}

// At `#`: the directive's kind; the rest of its line is left unread.
static DirectiveKind read_directive(Reader *r) {
    next(r);
    while (peek(r) == ' ' || peek(r) == '\t') next(r);
    char buf[6];
    size_t n = 0;
    while (is_id_continue(peek(r))) {
        if (n < sizeof(buf)) buf[n] = (char)peek(r);
        n++;
        next(r);
    }
    if (r->directives > 0) r->directives--;
    if (buf_equals(buf, n, "if")) return DIRECTIVE_IF;
    if (buf_equals(buf, n, "elif")) return DIRECTIVE_ELIF;
    if (buf_equals(buf, n, "else")) return DIRECTIVE_ELSE;
    if (buf_equals(buf, n, "endif")) return DIRECTIVE_ENDIF;
    return DIRECTIVE_OTHER;
}

// After `/` with `/` or `*` next: the rest of the comment.
static void read_comment_rest(Reader *r) {
    if (peek(r) == '/') {
        next_line(r);
        return;
    }
    next(r);
    int32_t prev = 0;
    while (peek(r) != 0 && !(prev == '*' && peek(r) == '/')) {
        prev = peek(r);
        next(r);
    }
    if (peek(r) == '/') next(r);
}

static void read_code_until(Reader *r, int32_t close, unsigned depth);

// A string or character literal at the lookahead (`"…"`, `'…'`, `@"…"`, `$"…"`,
// `$@"…"`, `@$"…"`, `"""…"""`, `$$"""…"""`). Holes of interpolated strings are
// read as code, nested strings included. On `@ident` or a lone `$` only the
// prefix is read.
static void read_literal(Reader *r, unsigned depth) {
    bool verbatim = false;
    bool interpolated = false;
    while (peek(r) == '@' || peek(r) == '$') {
        if (peek(r) == '@') verbatim = true; else interpolated = true;
        next(r);
    }
    if (peek(r) == '\'') {
        next(r);
        while (peek(r) != 0 && peek(r) != '\'' && peek(r) != '\n') {
            if (peek(r) == '\\') next(r);
            next(r);
        }
        if (peek(r) == '\'') next(r);
        return;
    }
    if (peek(r) != '"') return;
    unsigned quotes = 0;
    while (peek(r) == '"' && quotes < 255) {
        next(r);
        quotes++;
    }
    if (quotes == 2) return;  // ""
    if (quotes >= 3) {
        // a raw string ends at a run of as many quotes
        while (peek(r) != 0) {
            if (peek(r) == '"') {
                unsigned run = 0;
                while (peek(r) == '"') {
                    next(r);
                    run++;
                }
                if (run >= quotes) return;
            } else {
                next(r);
            }
        }
        return;
    }
    while (peek(r) != 0) {
        int32_t c = peek(r);
        if (c == '"') {
            next(r);
            if (verbatim && peek(r) == '"') {
                next(r);
                continue;
            }
            return;
        }
        if (c == '\n' && !verbatim) return;
        if (c == '\\' && !verbatim) {
            next(r);
            next(r);
            continue;
        }
        if (c == '{' && interpolated) {
            next(r);
            if (peek(r) == '{') {
                next(r);
                continue;
            }
            if (depth < 8) read_code_until(r, '}', depth + 1);
            continue;
        }
        next(r);
    }
}

// Code up to and including the bracket `close` that balances it.
static void read_code_until(Reader *r, int32_t close, unsigned depth) {
    int nesting = 0;
    while (peek(r) != 0) {
        int32_t c = peek(r);
        if (c == '"' || c == '\'' || c == '@' || c == '$') {
            read_literal(r, depth);  // always reads at least the first character
            continue;
        }
        if (c == '/') {
            next(r);
            if (peek(r) == '/' || peek(r) == '*') read_comment_rest(r);
            continue;
        }
        if (c == '{' || c == '(' || c == '[') nesting++;
        if (c == '}' || c == ')' || c == ']') {
            if (nesting == 0 && c == close) {
                next(r);
                return;
            }
            nesting--;
        }
        next(r);
    }
}

typedef enum {
    FOLLOWER_OTHER,
    FOLLOWER_CONTINUES,  // a word, `{` or `=>`: may continue a construct the branches began
    FOLLOWER_CLAUSE,     // `else`, `catch` or `finally`: continues the branches' last statement
    FOLLOWER_CLOSE,      // `}`, `)`, `]` or the end of the file: nothing follows in the list or block
} Follower;

// After a group's `#endif` line: how does the next code (past blanks, comments
// and directive lines) start?
static Follower group_follower(Reader *r) {
    next_line(r);
    bool line_start = false;
    while (peek(r) != 0) {
        int32_t c = peek(r);
        if (c == '\n') {
            line_start = true;
            next(r);
        } else if (is_line_space(c)) {
            next(r);
        } else if (c == '#' && line_start) {
            next_line(r);
        } else if (c == '/') {
            next(r);
            if (peek(r) != '/' && peek(r) != '*') return FOLLOWER_OTHER;
            read_comment_rest(r);
            line_start = false;
        } else if (c == '=') {
            next(r);
            return peek(r) == '>' ? FOLLOWER_CONTINUES : FOLLOWER_OTHER;
        } else if (is_id_start(c)) {
            char buf[8];
            size_t n = 0;
            while (is_id_continue(peek(r))) {
                if (n < sizeof(buf)) buf[n] = (char)peek(r);
                n++;
                next(r);
            }
            if (buf_equals(buf, n, "else") || buf_equals(buf, n, "catch") || buf_equals(buf, n, "finally")) {
                return FOLLOWER_CLAUSE;
            }
            return FOLLOWER_CONTINUES;
        } else {
            if (c == '}' || c == ')' || c == ']') return FOLLOWER_CLOSE;
            return c == '{' || c == '@' ? FOLLOWER_CONTINUES : FOLLOWER_OTHER;
        }
    }
    return peek(r) == 0 && r->left > 0 ? FOLLOWER_CLOSE : FOLLOWER_OTHER;
}

typedef struct {
    bool terminated;        // the group's `#endif` was read
    bool items;             // every branch holds whole items
    bool expression;        // every branch holds an expression or elements
    bool code;              // some branch holds code (not only blanks and comments)
    bool starts_with_else;  // the first branch starts with the keyword `else`
    Follower follower;      // how the code after `#endif` starts
} GroupShape;

static inline void shape_end_branch(GroupShape *g, const BranchShape *b) {
    g->items = g->items && branch_holds_items(b);
    g->expression = g->expression && branch_holds_expression(b);
    g->code = g->code || !b->empty;
}

// Read a group ahead, from the end of its `#if` line to its `#endif`. Nested
// groups count with their first branch only, as the fallback reads them.
static GroupShape read_group_shape(TSLexer *lexer) {
    Reader reader = {lexer, LOOKAHEAD_BYTES, LOOKAHEAD_DIRECTIVES};
    Reader *r = &reader;
    GroupShape g = {false, true, true, false, false, FOLLOWER_OTHER};
    BranchShape b;
    branch_reset(&b);
    bool line_start = false;
    bool first_word = true;
    unsigned nested = 0;     // open nested groups
    unsigned skip_from = 0;  // > 0: inside the inactive part of the nested group at that depth

    while (peek(r) != 0) {
        int32_t c = peek(r);
        if (c == '\n') {
            line_start = true;
            next(r);
            continue;
        }
        if (is_line_space(c)) {
            next(r);
            continue;
        }
        if (c == '#' && line_start) {
            if (r->directives == 0) return g;  // too many directives: not read to the end
            DirectiveKind kind = read_directive(r);
            next_line(r);
            if (skip_from > 0) {
                if (kind == DIRECTIVE_IF) {
                    nested++;
                } else if (kind == DIRECTIVE_ENDIF) {
                    if (nested == skip_from) skip_from = 0;
                    nested--;
                }
                continue;
            }
            if (kind == DIRECTIVE_IF) {
                nested++;
            } else if (kind == DIRECTIVE_ELIF || kind == DIRECTIVE_ELSE) {
                if (nested == 0) {
                    shape_end_branch(&g, &b);
                    branch_reset(&b);
                    first_word = false;
                } else {
                    skip_from = nested;
                }
            } else if (kind == DIRECTIVE_ENDIF) {
                if (nested == 0) {
                    shape_end_branch(&g, &b);
                    g.terminated = true;
                    g.follower = group_follower(r);
                    return g;
                }
                nested--;
            }
            continue;
        }
        line_start = false;

        if (c == '/') {
            next(r);
            if (peek(r) == '/' || peek(r) == '*') {
                read_comment_rest(r);
            } else if (skip_from == 0) {
                branch_note(&b, '/');
                first_word = false;
            }
            continue;
        }
        if (c == '"' || c == '\'' || c == '@' || c == '$') {
            read_literal(r, 0);
            if (c == '@' && is_id_start(peek(r))) {
                while (is_id_continue(peek(r))) next(r);  // `@ident`: a word
            }
            if (skip_from == 0) {
                branch_note(&b, '"');
                first_word = false;
            }
            continue;
        }
        if (is_id_start(c)) {
            char buf[8];
            size_t n = 0;
            while (is_id_continue(peek(r))) {
                if (n < sizeof(buf)) buf[n] = (char)peek(r);
                n++;
                next(r);
            }
            if (skip_from > 0) continue;
            bool outside = b.paren == 0 && b.bracket == 0 && b.brace == 0;
            if (first_word && buf_equals(buf, n, "else")) g.starts_with_else = true;
            first_word = false;
            if (b.empty) {
                if (buf_equals(buf, n, "catch") || buf_equals(buf, n, "finally")) {
                    b.clause = true;
                } else if (buf_equals(buf, n, "get") || buf_equals(buf, n, "set") || buf_equals(buf, n, "init") ||
                           buf_equals(buf, n, "add") || buf_equals(buf, n, "remove")) {
                    while (is_line_space(peek(r)) || peek(r) == '\n') next(r);
                    int32_t after = peek(r);
                    if (after == '{' || after == ';' || after == '=') b.clause = true;
                }
            }
            if (outside && buf_equals(buf, n, "case")) b.label = true;
            if (outside && buf_equals(buf, n, "default") &&
                (b.last == 0 || b.last == ';' || b.last == '{' || b.last == '}' || b.last == ':')) {
                while (is_line_space(peek(r))) next(r);
                if (peek(r) == ':') b.label = true;
            }
            branch_note(&b, 'a');
            continue;
        }
        next(r);
        if (skip_from > 0) continue;
        first_word = false;
        if (c == '=' && peek(r) == '>') {
            if (b.empty) {
                b.arrow_first = true;
            } else if (b.paren == 0 && b.bracket == 0 && b.brace == 0) {
                b.arrow = true;
            }
        }
        if (c == ';' && b.paren == 0 && b.bracket == 0 && b.brace == 0) b.semicolon = true;
        switch (c) {
            case '(': b.paren++; break;
            case ')': if (--b.paren < 0) b.unbalanced = true; break;
            case '[': b.bracket++; break;
            case ']': if (--b.bracket < 0) b.unbalanced = true; break;
            case '{': b.brace++; break;
            case '}': if (--b.brace < 0) b.unbalanced = true; break;
            default: break;
        }
        branch_note(&b, c);
    }
    return g;
}

// From `#elif`/`#else` (already consumed with the rest of its line) to the end of
// the `#endif` that closes the group.
static void skip_inactive_branches(TSLexer *lexer) {
    unsigned nested = 0;
    bool line_start = false;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '\n') {
            line_start = true;
            advance(lexer);
            continue;
        }
        if (is_line_space(c)) {
            advance(lexer);
            continue;
        }
        if (c == '#' && line_start) {
            DirectiveKind kind = read_directive_name(lexer);
            if (kind == DIRECTIVE_IF) {
                nested++;
            } else if (kind == DIRECTIVE_ENDIF) {
                if (nested == 0) {
                    lexer->mark_end(lexer);
                    return;
                }
                nested--;
            }
            skip_to_line_end(lexer);
            continue;
        }
        line_start = false;
        advance(lexer);
    }
    lexer->mark_end(lexer);
}

// At `#` (blanks before it skipped). Returns false, leaving the directive to the
// grammar's own tokens, for anything but a conditional directive it handles.
static bool scan_conditional_directive(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols,
                                       bool recovering) {
    DirectiveKind kind = read_directive_name(lexer);
    switch (kind) {
        case DIRECTIVE_IF: {
            if (is_id_continue(lexer->lookahead)) return false;
            lexer->mark_end(lexer);
            bool structural = !recovering && valid_symbols[PREPROC_IF_START];
            bool else_block = !recovering && valid_symbols[PREPROC_ELSE_IF_START];
            if (structural || else_block) {
                skip_to_line_end(lexer);
                GroupShape shape = read_group_shape(lexer);
                if (else_block && shape.starts_with_else && (shape.items || !shape.terminated)) {
                    pp_push(scanner, false);
                    lexer->result_symbol = PREPROC_ELSE_IF_START;
                    return true;
                }
                // fork.15: a group without code (only blanks and comments) holds no item, yet
                // a block of it is one element of the list it sits in: `enum E { #if A #else
                // #endif X = 0 }` then needs a comma before `X`, and in `F(#if A #else #endif 1)`
                // it reads as the attribute lists of a lambda. It is a block only where nothing
                // follows it.
                bool fits = shape.code ? (shape.items && shape.follower != FOLLOWER_CLAUSE) ||
                                             (shape.expression && (shape.follower == FOLLOWER_OTHER ||
                                                                   shape.follower == FOLLOWER_CLOSE))
                                       : shape.follower == FOLLOWER_CLOSE;
                if (structural && (fits || !shape.terminated)) {
                    pp_push(scanner, false);
                    lexer->result_symbol = PREPROC_IF_START;
                    return true;
                }
            }
            pp_push(scanner, true);
            lexer->result_symbol = PREPROC_FALLBACK_IF;
            return true;
        }
        case DIRECTIVE_ELIF:
        case DIRECTIVE_ELSE:
            if (!pp_top_is_fallback(scanner)) return false;
            skip_to_line_end(lexer);
            skip_inactive_branches(lexer);
            pp_pop(scanner);
            lexer->result_symbol = PREPROC_INACTIVE_BRANCH;
            return true;
        case DIRECTIVE_ENDIF:
            if (is_id_continue(lexer->lookahead)) return false;
            lexer->mark_end(lexer);
            if (scanner->pp_depth > 0 && pp_top_is_fallback(scanner)) {
                pp_pop(scanner);
                lexer->result_symbol = PREPROC_ENDIF_DIRECTIVE;
                return true;
            }
            pp_pop(scanner);
            lexer->result_symbol =
                !recovering && valid_symbols[PREPROC_ENDIF] ? PREPROC_ENDIF : PREPROC_ENDIF_DIRECTIVE;
            return true;
        default:
            return false;
    }
}

// Match the grammar extras independently of the process locale.
// At the `[` of `?[`. The compiler reads the expression after `?`; when a `:`
// follows it, `?` starts a conditional (`c ? [x] : [y]`) and this returns false,
// leaving both readings to the grammar. A `]` or `,` right after `[` is a rank
// specifier (`int?[]`). `?`/`:` pairs of conditionals inside the expression are
// matched; brackets, strings and comments are skipped. The read is bounded.
#define ELEMENT_LOOKAHEAD_BYTES 4096u

static bool element_access_follows(TSLexer *lexer) {
    Reader r = {lexer, ELEMENT_LOOKAHEAD_BYTES, 0};
    next(&r);
    while (peek(&r) == ' ' || peek(&r) == '\t' || peek(&r) == '\r' || peek(&r) == '\n') next(&r);
    if (peek(&r) == ']' || peek(&r) == ',') return false;
    read_code_until(&r, ']', 0);
    unsigned pending = 0;
    for (int32_t c = peek(&r); c != 0; c = peek(&r)) {
        if (c == '"' || c == '\'' || c == '@' || c == '$') {
            read_literal(&r, 0);
        } else if (c == '/') {
            next(&r);
            if (peek(&r) == '/' || peek(&r) == '*') read_comment_rest(&r);
        } else if (c == '(' || c == '[' || c == '{') {
            next(&r);
            read_code_until(&r, c == '(' ? ')' : c == '[' ? ']' : '}', 0);
        } else if (c == ')' || c == ']' || c == '}' || c == ';' || c == ',') {
            return true;
        } else if (c == ':') {
            next(&r);
            if (peek(&r) == ':') {
                next(&r);
            } else if (pending == 0) {
                return false;
            } else {
                pending--;
            }
        } else if (c == '?') {
            next(&r);
            if (peek(&r) == '?') {
                next(&r);
            } else if (peek(&r) != '.' && peek(&r) != '[') {
                pending++;
            }
        } else {
            next(&r);
        }
    }
    return true;
}

static bool is_member_access_space(int32_t c) {
    return (c >= '\t' && c <= '\r') || c == ' ' || c == 0xA0 || c == 0x3000 || c == 0xFEFF;
}

static bool skip_member_access_trivia(TSLexer *lexer) {
    for (;;) {
        while (is_member_access_space(lexer->lookahead)) advance(lexer);
        if (lexer->lookahead != '/') return true;
        advance(lexer);
        if (lexer->lookahead == '/') {
            while (lexer->lookahead != 0 && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
                advance(lexer);
            }
        } else if (lexer->lookahead == '*') {
            advance(lexer);
            for (;;) {
                if (lexer->lookahead == 0) return false;
                int32_t c = lexer->lookahead;
                advance(lexer);
                if (c == '*' && lexer->lookahead == '/') {
                    advance(lexer);
                    break;
                }
            }
        } else {
            return false;
        }
    }
}

// The `)` of a cast whose type could also be an expression (§12.9.7): the next
// token must be able to start the operand and unable to continue an expression,
// so `~`, `!` (not `!=`), `(`, a literal, or an identifier or keyword other than
// `as`, `is` and `switch`; `[]` (an empty collection) also follows a cast. In a
// pattern `and`/`or`/`when` continue the pattern, and in a query its keywords
// continue the query, so they end a parenthesized expression instead.
static bool cast_operand_follows(TSLexer *lexer) {
    if (!skip_member_access_trivia(lexer)) return false;
    int32_t c = lexer->lookahead;
    if (c == '~' || c == '(' || c == '"' || c == '\'' || c == '$' || c == '@' || c == '\\' ||
        (c >= '0' && c <= '9')) {
        return true;
    }
    if (c == '!') {
        advance(lexer);
        return lexer->lookahead != '=';
    }
    if (c == '.') {
        advance(lexer);
        return lexer->lookahead >= '0' && lexer->lookahead <= '9';
    }
    if (c == '[') {
        advance(lexer);
        while (is_member_access_space(lexer->lookahead)) advance(lexer);
        return lexer->lookahead == ']';
    }
    if (!is_id_start(c)) return false;
    static const char *const ends[] = {
        "as", "is", "switch", "and", "or", "when", "where", "select", "group", "into",
        "orderby", "join", "let", "on", "equals", "by", "ascending", "descending",
    };
    char buf[12];
    size_t n = consume_identifier_into(lexer, buf, sizeof buf);
    for (size_t i = 0; i < sizeof ends / sizeof ends[0]; i++) {
        if (buf_equals(buf, n, ends[i])) return false;
    }
    return true;
}

bool tree_sitter_c_sharp_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    uint8_t brace_advanced = 0;
    uint8_t quote_count = 0;
    bool did_advance = false;

    // Every symbol is valid during error recovery.
    bool recovering = valid_symbols[OPT_SEMI] && valid_symbols[INTERPOLATION_REGULAR_START];
    // A directive line is ending: the newline (or the end of the file) comes next.
    bool line_end_expected = !recovering && valid_symbols[PREPROC_EOF];
    bool in_string = !recovering &&
                     (valid_symbols[INTERPOLATION_STRING_CONTENT] || valid_symbols[RAW_STRING_CONTENT] ||
                      valid_symbols[INTERPOLATION_START_QUOTE] || valid_symbols[INTERPOLATION_END_QUOTE] ||
                      valid_symbols[RAW_STRING_END]);

    // Conditional directives: a `#` that is the first character of its line
    // (in `"#if"` the `#` is string content). Taken during error recovery too,
    // as extras, so the stack of open groups stays in step. A pending optional
    // `;` is emitted first, so a declaration ends before a block that follows it.
    if (!line_end_expected && !in_string && (recovering || !valid_symbols[OPT_SEMI])) {
        bool newline = false;
        uint32_t skipped = 0;
        while (is_member_access_space(lexer->lookahead)) {
            if (lexer->lookahead == '\n') newline = true;
            if (lexer->lookahead != 0xFEFF) skipped++;
            skip(lexer);
        }
        if (lexer->lookahead == '#' && (newline || lexer->get_column(lexer) == skipped)) {
            return scan_conditional_directive(scanner, lexer, valid_symbols, recovering);
        }
    }

    // Lambda-paren scanning advances forward speculatively past the
    // opening `(`. If it consumes input and then bails, the lexer
    // cursor is mispositioned and must not be reused by other token
    // handlers below — they would emit tokens with spans starting at
    // the original scan position but ending at the dirty cursor (e.g.
    // an INTERPOLATION_REGULAR_START swallowing `(false, $` in
    // `return (false, $"...");`). When the scanner consumed `(` but
    // didn't confirm a lambda, return false here so tree-sitter
    // rewinds and lets the built-in `(` tokenizer match.
    if (valid_symbols[LAMBDA_PAREN_OPEN]) {
        switch (scan_lambda_paren_open(lexer)) {
            case LAMBDA_SCAN_SUCCESS:
                return true;
            case LAMBDA_SCAN_FAILED_AFTER_PAREN:
                return false;
            case LAMBDA_SCAN_NO_PAREN:
                break;  // lexer untouched; fall through
        }
    }

    // error recovery, gives better trees this way
    if (recovering) {
        return false;
    }

    // The end of a directive line: a newline, or the end of a file whose last
    // line is a directive (`#pragma …`, `#endregion`, …).
    if (line_end_expected) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
            skip(lexer);
        }
        if (lexer->eof(lexer)) {
            lexer->result_symbol = PREPROC_EOF;
            return true;
        }
    }

    if (valid_symbols[CAST_CLOSE_PAREN]) {
        while (is_member_access_space(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == ')') {
            advance(lexer);
            lexer->mark_end(lexer);
            if (!cast_operand_follows(lexer)) return false;
            lexer->result_symbol = CAST_CLOSE_PAREN;
            return true;
        }
    }

    if (valid_symbols[CONDITIONAL_MEMBER_QUESTION] || valid_symbols[CONDITIONAL_ELEMENT_QUESTION]) {
        while (is_member_access_space(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '?') {
            advance(lexer);
            lexer->mark_end(lexer);
            if (!skip_member_access_trivia(lexer)) return false;
            if (lexer->lookahead == '.' && valid_symbols[CONDITIONAL_MEMBER_QUESTION]) {
                advance(lexer);
                if (lexer->lookahead < '0' || lexer->lookahead > '9') {
                    lexer->result_symbol = CONDITIONAL_MEMBER_QUESTION;
                    return true;
                }
            } else if (lexer->lookahead == '[' && valid_symbols[CONDITIONAL_ELEMENT_QUESTION] &&
                       element_access_follows(lexer)) {
                lexer->result_symbol = CONDITIONAL_ELEMENT_QUESTION;
                return true;
            }
            return false;
        }
    }

    if (valid_symbols[OPT_SEMI]) {
        lexer->result_symbol = OPT_SEMI;
        if (lexer->lookahead == ';') {
            advance(lexer);
        }
        return true;
    }

    if (valid_symbols[RAW_STRING_START]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }

        if (lexer->lookahead == '"') {
            while (lexer->lookahead == '"') {
                advance(lexer);
                quote_count++;
            }

            if (quote_count >= 3) {
                lexer->result_symbol = RAW_STRING_START;
                scanner->quote_count = quote_count;
                return true;
            }
        }
    }

    if (valid_symbols[RAW_STRING_END] && lexer->lookahead == '"') {
        while (lexer->lookahead == '"') {
            advance(lexer);
            quote_count++;
        }

        if (quote_count == scanner->quote_count) {
            lexer->result_symbol = RAW_STRING_END;
            scanner->quote_count = 0;
            return true;
        }

        did_advance = quote_count > 0;
    }

    if (valid_symbols[RAW_STRING_CONTENT]) {
        while (lexer->lookahead) {
            if (lexer->lookahead == '"') {
                lexer->mark_end(lexer);
                quote_count = 0;

                while (lexer->lookahead == '"') {
                    advance(lexer);
                    quote_count++;
                }

                if (quote_count == scanner->quote_count) {
                    lexer->result_symbol = RAW_STRING_CONTENT;
                    return true;
                }
            }
            advance(lexer);
            did_advance = true;
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = RAW_STRING_CONTENT;
        return true;
    }

    if (valid_symbols[INTERPOLATION_REGULAR_START] || valid_symbols[INTERPOLATION_VERBATIM_START] ||
        valid_symbols[INTERPOLATION_RAW_START]) {
        while (iswspace(lexer->lookahead)) {
            skip(lexer);
        }

        uint8_t dollar_advanced = 0;

        bool is_verbatim = false;

        if (lexer->lookahead == '@') {
            is_verbatim = true;
            advance(lexer);
        }

        while (lexer->lookahead == '$' && quote_count == 0) {
            advance(lexer);
            dollar_advanced++;
        }

        if (dollar_advanced > 0 && (lexer->lookahead == '"' || lexer->lookahead == '@')) {
            lexer->result_symbol = INTERPOLATION_REGULAR_START;
            Interpolation interpolation = {
                .dollar_count = dollar_advanced,
                .open_brace_count = 0,
                .quote_count = 0,
                .string_type = 0,
            };

            if (is_verbatim || lexer->lookahead == '@') {
                if (lexer->lookahead == '@') {
                    advance(lexer);
                    is_verbatim = true;
                }
                lexer->result_symbol = INTERPOLATION_VERBATIM_START;
                interpolation.string_type = VERBATIM;
            }

            lexer->mark_end(lexer);
            advance(lexer);

            if (lexer->lookahead == '"' && !is_verbatim) {
                advance(lexer);
                if (lexer->lookahead == '"') {
                    lexer->result_symbol = INTERPOLATION_RAW_START;
                    interpolation.string_type |= RAW;
                    array_push(&scanner->interpolation_stack, interpolation);
                } else {
                    // fork.15: two quotes are the empty regular string `$""`. Its quotes are the
                    // start and end quote tokens that follow, which need the interpolation pushed:
                    // without it `$""` was an ERROR.
                    interpolation.string_type |= REGULAR;
                    array_push(&scanner->interpolation_stack, interpolation);
                }
            } else {
                interpolation.string_type |= REGULAR;
                array_push(&scanner->interpolation_stack, interpolation);
            }

            return true;
        }
    }

    if (valid_symbols[INTERPOLATION_START_QUOTE] && scanner->interpolation_stack.size > 0) {
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        if (is_verbatim(current_interpolation) || is_regular(current_interpolation)) {
            if (lexer->lookahead == '"') {
                advance(lexer);
                current_interpolation->quote_count++;
            }
        } else {
            while (lexer->lookahead == '"') {
                advance(lexer);
                current_interpolation->quote_count++;
            }
        }

        lexer->result_symbol = INTERPOLATION_START_QUOTE;
        return current_interpolation->quote_count > 0;
    }

    if (valid_symbols[INTERPOLATION_END_QUOTE] && scanner->interpolation_stack.size > 0) {
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        if (is_raw(current_interpolation)) {
            while (lexer->lookahead == '"') {
                advance(lexer);
                quote_count++;
            }

            if (quote_count == current_interpolation->quote_count) {
                lexer->result_symbol = INTERPOLATION_END_QUOTE;
                array_pop(&scanner->interpolation_stack);
                return true;
            }

            did_advance = quote_count > 0;
        } else if (lexer->lookahead == '"') {
            // A regular or verbatim string ends at ONE quote. Counting the whole run of quotes
            // (as a raw string must) misread a verbatim `""` escape that follows a hole or the
            // start quote: in `$@"a ""{t}"""` the `"""` after `{t}` counted three, matched
            // nothing, and the content then ran past the real end of the string.
            advance(lexer);
            if (!is_verbatim(current_interpolation) || lexer->lookahead != '"') {
                lexer->result_symbol = INTERPOLATION_END_QUOTE;
                array_pop(&scanner->interpolation_stack);
                return true;
            }
            // `""` in a verbatim string is an escaped quote: both quotes are string content.
            advance(lexer);
            did_advance = true;
        }
    }

    // A brace token never starts after quotes taken above: those quotes are string content, and a
    // brace token here would span them (`$@"{a}""{b}"` read `""{` as the hole's brace).
    if (valid_symbols[INTERPOLATION_OPEN_BRACE] && scanner->interpolation_stack.size > 0 && !did_advance) {
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        // A raw string with N `$` opens a hole with the last N braces of a run; the braces
        // before them are content: `$$"""{{{x}}}"""` holds `{`, the hole `{{x}}` and `}`.
        // One leading brace is taken as content at a time until N braces remain. A run of 2N
        // braces is an error (CS9006): no token.
        if (is_raw(current_interpolation) && lexer->lookahead == '{' &&
            valid_symbols[INTERPOLATION_STRING_CONTENT]) {
            advance(lexer);
            lexer->mark_end(lexer);
            brace_advanced = 1;
            while (lexer->lookahead == '{' && brace_advanced < 2 * current_interpolation->dollar_count) {
                advance(lexer);
                brace_advanced++;
            }
            if (brace_advanced == 2 * current_interpolation->dollar_count) {
                return false;
            }
            if (brace_advanced > current_interpolation->dollar_count) {
                lexer->result_symbol = INTERPOLATION_STRING_CONTENT;
                return true;
            }
            if (brace_advanced == current_interpolation->dollar_count) {
                lexer->mark_end(lexer);
                current_interpolation->open_brace_count = brace_advanced;
                lexer->result_symbol = INTERPOLATION_OPEN_BRACE;
                return true;
            }
            // Fewer than N braces: content, scanned below.
            did_advance = true;
        }

        while (!did_advance && lexer->lookahead == '{' && brace_advanced < current_interpolation->dollar_count) {
            advance(lexer);
            brace_advanced++;
        }

        if (!did_advance && brace_advanced > 0 && brace_advanced == current_interpolation->dollar_count &&
            (brace_advanced == 0 || lexer->lookahead != '{')) {
            current_interpolation->open_brace_count = brace_advanced;
            lexer->result_symbol = INTERPOLATION_OPEN_BRACE;
            return true;
        }
    }

    if (valid_symbols[INTERPOLATION_CLOSE_BRACE] && scanner->interpolation_stack.size > 0 && !did_advance) {
        uint8_t brace_advanced = 0;
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        while (iswspace(lexer->lookahead)) {
            advance(lexer);
        }

        while (lexer->lookahead == '}') {
            advance(lexer);
            brace_advanced++;

            if (brace_advanced == current_interpolation->open_brace_count) {
                current_interpolation->open_brace_count = 0;
                lexer->result_symbol = INTERPOLATION_CLOSE_BRACE;
                return true;
            }
        }

        return false;
    }

    if (valid_symbols[INTERPOLATION_STRING_CONTENT] && scanner->interpolation_stack.size > 0) {
        lexer->result_symbol = INTERPOLATION_STRING_CONTENT;
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        while (lexer->lookahead) {
            // top-down approach, first see if it's raw
            if (is_raw(current_interpolation)) {
                if (lexer->lookahead == '"') {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == '"') {
                        advance(lexer);
                        uint8_t quote_advanced = 2;
                        while (lexer->lookahead == '"') {
                            quote_advanced++;
                            advance(lexer);
                        }
                        if (quote_advanced == current_interpolation->quote_count) {
                            return did_advance;
                        }
                    }
                }

                // A run of N braces ends the content (a hole, or content braces before one, taken
                // above); a shorter run is content.
                if (lexer->lookahead == '{') {
                    lexer->mark_end(lexer);
                    brace_advanced = 0;
                    while (lexer->lookahead == '{' && brace_advanced < current_interpolation->dollar_count) {
                        advance(lexer);
                        brace_advanced++;
                    }
                    if (brace_advanced == current_interpolation->dollar_count) {
                        return did_advance;
                    }
                    did_advance = true;
                    continue;
                }
                // N closing braces are never content (CS9007): the content ends before them.
                if (lexer->lookahead == '}') {
                    lexer->mark_end(lexer);
                    brace_advanced = 0;
                    while (lexer->lookahead == '}' && brace_advanced < current_interpolation->dollar_count) {
                        advance(lexer);
                        brace_advanced++;
                    }
                    if (brace_advanced == current_interpolation->dollar_count) {
                        return did_advance;
                    }
                    did_advance = true;
                    brace_advanced = 0;
                    continue;
                }
            }

            // then verbatim, since it could be verbatim + raw, but run the raw branch first
            else if (is_verbatim(current_interpolation)) {
                if (lexer->lookahead == '"') {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == '"') {
                        advance(lexer);
                        continue;
                    }
                    return did_advance;
                }

                if (lexer->lookahead == '{') {
                    lexer->mark_end(lexer);

                    while (lexer->lookahead == '{' && brace_advanced < current_interpolation->open_brace_count) {
                        advance(lexer);
                        brace_advanced++;
                    }

                    if (brace_advanced == current_interpolation->open_brace_count &&
                        (brace_advanced == 0 || lexer->lookahead != '{')) {
                        return did_advance;
                    }
                    // `{{` is an escaped brace, and both braces are content. Take the second one
                    // here and start counting again, so a `{` straight after the escape can still
                    // open a hole: in `$"{{{x}}}"` the third `{` starts `{x}`. Without the reset
                    // `brace_advanced` stays at the limit, the third `{` is read as content too,
                    // and the hole's expression becomes string text.
                    if (lexer->lookahead == '{') {
                        advance(lexer);
                        brace_advanced = 0;
                        did_advance = true;
                        continue;
                    }
                }
            }

            // finally regular
            else if (is_regular(current_interpolation)) {
                if (lexer->lookahead == '\\' || lexer->lookahead == '\n' || lexer->lookahead == '"') {
                    lexer->mark_end(lexer);
                    return did_advance;
                }

                if (lexer->lookahead == '{') {
                    lexer->mark_end(lexer);

                    while (lexer->lookahead == '{' && brace_advanced < current_interpolation->open_brace_count) {
                        advance(lexer);
                        brace_advanced++;
                    }

                    if (brace_advanced == current_interpolation->open_brace_count &&
                        (brace_advanced == 0 || lexer->lookahead != '{')) { // if we're in a brace we're not allowed to
                                                                            // collect more than the open_brace_count
                        return did_advance;
                    }
                    // An escaped `{{`: see the verbatim branch above.
                    if (lexer->lookahead == '{') {
                        advance(lexer);
                        brace_advanced = 0;
                        did_advance = true;
                        continue;
                    }
                }
            }

            if (lexer->lookahead != '{') {
                brace_advanced = 0;
            }
            advance(lexer);
            did_advance = true;
        }

        lexer->mark_end(lexer);
        return did_advance;
    }

    return false;
}
