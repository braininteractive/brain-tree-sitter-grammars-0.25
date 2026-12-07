// Hand-written external scanner for tree-sitter-groovy.
//
// Handles §6.2 slashy-string-start and §6.6 line/block/groovydoc
// comments. Both start with `/`; combining the dispatch keeps the
// in-grammar lexer from partially consuming the leading `/`.
//
// State: one flag, set only on a comment returned by the separator scan
// (see `scan_separator`) and cleared by every other token.

#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <string.h>
#include <wctype.h>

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
    AUTOMATIC_SEPARATOR,
    COMMAND_START,
    COMMAND_PATH_START,
    TYPELESS_METHOD_START,
    COMMAND_ARGUMENT_START,
    SCRIPT_METHOD_START,
    DECLARATOR_SENTINEL,
    LATE_PATH_START,
};

// The one piece of state: the comment just returned followed a newline
// that may end the statement before it (`foo()` NEWLINE `/** c */ bar()`),
// so the separator decision after the comment still counts that newline.
typedef struct {
    bool newline_before_comment;
} Scanner;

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

static void read_word(TSLexer *lexer, char *word, size_t size, bool *long_word);
static bool skip_call_arguments(TSLexer *lexer);

// The look-aheads below give up past this nesting depth: they run at
// every `(` that may open a command or a cast, so an unbounded depth
// would make `((((…` quadratic. Real receivers and type arguments
// nest a few levels.
#define LOOKAHEAD_MAX_DEPTH 32

// Called just after a `<` that directly follows a name. Looks ahead for
// a balanced, type-shaped argument list: names, dots, `?`, `,`, `[]`,
// `&`, annotations (`@Nullable String`), comments and nested `<…>` up to
// the matching `>`. Anything else
// (`(`, `&&`, `:`, operators, literals) means the `<` is a comparison,
// and so do two names in a row unless one is `extends` or `super`
// (`a < b` NEWLINE `b > a`). The caller has already marked the token
// end, so this look-ahead is not consumed.
static bool looks_like_type_arguments(TSLexer *lexer) {
    unsigned depth = 1;
    bool saw_name = false;
    bool prev_amp = false;
    // The last token was a name other than `extends` / `super`.
    bool prev_name = false;
    unsigned budget = 4096;
    while (!lexer->eof(lexer) && budget-- > 0) {
        int32_t c = lexer->lookahead;
        if (is_ident_start(c)) {
            char word[8];
            bool long_word;
            read_word(lexer, word, sizeof(word), &long_word);
            bool bound = !long_word && (strcmp(word, "extends") == 0 || strcmp(word, "super") == 0);
            if (prev_name && !bound) {
                return false;
            }
            saw_name = true;
            prev_name = !bound;
            prev_amp = false;
            continue;
        }
        if (c != ' ' && c != '\t' && c != '\n' && c != '\r') {
            prev_name = false;
        }
        if (c == '@') {
            // `Map<String, @Nullable String>`: a type annotation, maybe with
            // arguments (GroovyParser.g4 `typeArgument: annotationsOpt …`).
            lexer->advance(lexer, false);
            if (!is_ident_start(lexer->lookahead)) {
                return false;
            }
            while (is_ident_char(lexer->lookahead) || lexer->lookahead == '.') {
                lexer->advance(lexer, false);
            }
            if (lexer->lookahead == '(' && !skip_call_arguments(lexer)) {
                return false;
            }
            continue;
        }
        if (c >= '0' && c <= '9') {
            return false;
        }
        switch (c) {
            case '<':
                if (++depth > LOOKAHEAD_MAX_DEPTH) {
                    return false;
                }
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
            case '/':
                // `Map<String /* name */, T>`: a comment, never a division.
                lexer->advance(lexer, false);
                if (lexer->lookahead == '/') {
                    while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                        lexer->advance(lexer, false);
                    }
                    continue;
                }
                if (lexer->lookahead != '*') {
                    return false;
                }
                lexer->advance(lexer, false);
                for (;;) {
                    if (lexer->eof(lexer) || budget-- == 0) {
                        return false;
                    }
                    int32_t d = lexer->lookahead;
                    lexer->advance(lexer, false);
                    if (d == '*' && lexer->lookahead == '/') {
                        break;
                    }
                }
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

// Called on the closing `>` of type arguments: true when a `)` follows
// (`(List <T>) x`), or a declared name, then `=`, `;`, `,`, `:` or the
// end of the line (`Map <K, V> m = [:]`), where a comparison chain would
// be meaningless.
static bool declares_after_type_arguments(TSLexer *lexer) {
    lexer->advance(lexer, false);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '['
           || lexer->lookahead == ']') {
        lexer->advance(lexer, false);
    }
    if (lexer->lookahead == ')') {
        return true;
    }
    if (!is_ident_start(lexer->lookahead)) {
        return false;
    }
    while (is_ident_char(lexer->lookahead)) {
        lexer->advance(lexer, false);
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        lexer->advance(lexer, false);
    }
    switch (lexer->lookahead) {
        case '=':
            lexer->advance(lexer, false);
            return lexer->lookahead != '=' && lexer->lookahead != '~';
        case ';': case ',': case ':': case '\n': case '\r':
            return true;
        default:
            return lexer->eof(lexer);
    }
}

// Matches the rest of the keyword `rest` (its first letter already
// consumed) as a whole word.
static bool scan_keyword_rest(TSLexer *lexer, const char *rest) {
    for (; *rest; rest++) {
        if (lexer->lookahead != *rest) {
            return false;
        }
        advance(lexer);
    }
    return !is_ident_char(lexer->lookahead);
}

// Called just after a `<` that starts a line: a type-parameter list
// (`<T>`, `<K, V>`, `<T extends X>`) opens a generic method declaration,
// so the previous line has ended; anything else is a `<` comparison or
// shift continuing it.
static bool starts_type_parameters(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }
    if (!is_ident_start(lexer->lookahead)) {
        return false;
    }
    while (is_ident_char(lexer->lookahead)) {
        advance(lexer);
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }
    if (lexer->lookahead == '>' || lexer->lookahead == ',') {
        return true;
    }
    if (lexer->lookahead == 'e') {
        advance(lexer);
        return scan_keyword_rest(lexer, "xtends");
    }
    return false;
}

enum SeparatorResult {
    SEPARATOR_UNDECIDED,  // no newline: only spaces were skipped
    SEPARATOR_EMIT,
    SEPARATOR_REJECT,     // the next line continues the statement
    SEPARATOR_COMMENT,    // a comment came first; decide after it
    SEPARATOR_LATE_PATH,  // a command receiver path goes on (LATE_PATH_START)
};

// Whether a line starting with the character under the cursor continues
// the statement on the line before it: Groovy separates statements with
// `;` or a newline (GroovyParser.g4 `sep`), except that a newline may
// come before the operators the grammar writes with a leading `nls`:
// `.` `?.` `*.` `.&` `::` `?` `?:` `:` `*` `%` `<<` `>>` `..` `<` `>`
// `<=` `>=` `==` `!=` `=~` `in` `instanceof` `as` `&` `^` `|` `&&` `||`
// `=` and the compound assignments, and before a closure (a closure on
// the next line is a trailing argument). It is never a continuation
// before `+` / `-` (unary on the next line), `(` or `[`. `else`,
// `catch`, `finally` and `throws` never start a statement; the grammar
// allows a newline before each (`(nls | sep) ELSE`, `nls catchClause`,
// `nls finallyBlock`, `nls THROWS`). Look-ahead only: the caller has
// marked the token end.
static bool continues_statement(TSLexer *lexer, const bool *valid_symbols) {
    switch (lexer->lookahead) {
        case ';':
        case '.': case '?': case ':': case '*': case '%': case '=': case '>':
        case '&': case '|': case '^': case ',': case ')': case ']':
        case '\\':
            return true;
        case '{':
            // A closure continues an expression (GroovyParser.g4
            // `pathElement: nls closureOrLambdaExpression`) and a body a
            // declaration (`nls methodBody`), but nothing continues a
            // declarator without initializer: in `private Index next`
            // NEWLINE `{ … }` the block is the next member.
            return !valid_symbols[DECLARATOR_SENTINEL];
        case '<':
            advance(lexer);
            return !starts_type_parameters(lexer);
        case '!':
            // `!=`, `!in`, `!instanceof` continue; `!x` starts a statement.
            advance(lexer);
            if (lexer->lookahead == '=') {
                return true;
            }
            if (lexer->lookahead == 'i') {
                advance(lexer);
                if (lexer->lookahead == 'n') {
                    advance(lexer);
                    return !is_ident_char(lexer->lookahead) || scan_keyword_rest(lexer, "stanceof");
                }
            }
            return false;
        case '+':
        case '-':
            // `+=`, `-=`, `->` continue; `+x`, `-x`, `++x`, `--x` start a statement.
            advance(lexer);
            return lexer->lookahead == '=' || lexer->lookahead == '>';
        case 'i':
            advance(lexer);
            if (lexer->lookahead == 'n') {
                advance(lexer);
                return !is_ident_char(lexer->lookahead) || scan_keyword_rest(lexer, "stanceof");
            }
            return false;
        case 'a':
            advance(lexer);
            return scan_keyword_rest(lexer, "s");
        case 'e':
            advance(lexer);
            return scan_keyword_rest(lexer, "lse");
        case 'c':
            advance(lexer);
            return scan_keyword_rest(lexer, "atch");
        case 'f':
            advance(lexer);
            return scan_keyword_rest(lexer, "inally");
        case 't':
            advance(lexer);
            return scan_keyword_rest(lexer, "hrows");
        default:
            return false;
    }
}

// AUTOMATIC_SEPARATOR (SPECIFICATION.md §6.4): a zero-width token where
// a newline ends the statement (see `continues_statement`); it is also
// emitted before `}` and at end of input. A comment after the newline is
// returned first. Groovy's lexer turns a comment into a newline, or drops
// it when code follows it on its line (GroovyLexer.g4 `ML_COMMENT`), so
// in `foo()` NEWLINE `/** c */ bar()` the newline before the comment
// still ends the statement: `*newline_before_comment` (in: such a newline
// came before the cursor; out: it counts for the next call) carries it
// over the comment. After a line comment, or a block comment that ends
// its line, the next call sees the newline itself.
static bool scan_late_path(TSLexer *lexer);

static enum SeparatorResult scan_separator(TSLexer *lexer, const bool *valid_symbols, bool *space,
                                           bool *newline_before_comment) {
    lexer->mark_end(lexer);
    bool newline = *newline_before_comment;
    *newline_before_comment = false;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == ' ' || c == '\t' || c == '\f' || c == '\v') {
            *space = true;
            lexer->advance(lexer, true);
        } else if (c == '\n' || c == '\r') {
            newline = true;
            lexer->advance(lexer, true);
        } else if (c == '\\') {
            // `\` + newline is a line continuation, i.e. whitespace.
            lexer->advance(lexer, true);
            if (lexer->lookahead == '\r') {
                lexer->advance(lexer, true);
            }
            if (lexer->lookahead != '\n') {
                return SEPARATOR_REJECT;
            }
            lexer->advance(lexer, true);
        } else {
            break;
        }
    }
    if (lexer->eof(lexer) || lexer->lookahead == '}') {
        return SEPARATOR_EMIT;
    }
    if (lexer->lookahead == '.' && valid_symbols[LATE_PATH_START]) {
        // Nothing else starts with a `.` here: the path continues the
        // statement, a command or not.
        return scan_late_path(lexer) ? SEPARATOR_LATE_PATH : SEPARATOR_REJECT;
    }
    if (!newline) {
        return SEPARATOR_UNDECIDED;
    }
    if (lexer->lookahead != '/') {
        return continues_statement(lexer, valid_symbols) ? SEPARATOR_REJECT : SEPARATOR_EMIT;
    }
    advance(lexer);
    if (lexer->lookahead != '/' && lexer->lookahead != '*') {
        // A slashy string starts the next statement.
        return SEPARATOR_EMIT;
    }
    if (!scan_comment(lexer, valid_symbols)) {
        return SEPARATOR_REJECT;
    }
    // Code after the comment on its line: the next call starts there.
    // Carry the newline only when that call will end the statement (or
    // return another comment), so the state never outlives it.
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\f'
           || lexer->lookahead == '\v') {
        advance(lexer);
    }
    *newline_before_comment = !lexer->eof(lexer) && lexer->lookahead != '\n'
                              && lexer->lookahead != '\r' && !continues_statement(lexer, valid_symbols);
    return SEPARATOR_COMMENT;
}

// Words that cannot head a command expression: the Groovy keywords and
// the contextual words that start another kind of statement.
static const char *const COMMAND_STOP_WORDS[] = {
    "abstract", "as", "assert", "boolean", "break", "byte", "case", "catch",
    "char", "class", "const", "continue", "def", "default", "do", "double",
    "else", "enum", "extends", "false", "final", "finally", "float", "for",
    "goto", "if", "implements", "import", "in", "instanceof", "int",
    "interface", "long", "native", "new", "null", "package", "private",
    "protected", "public", "record", "return", "sealed", "short", "static",
    "strictfp", "switch", "synchronized", "throw", "throws", "trait",
    "transient", "true", "try", "var", "void", "volatile", "while", "yield",
};

// Reads an identifier into `word` (truncated; `*long_word` set when it
// does not fit).
static void read_word(TSLexer *lexer, char *word, size_t size, bool *long_word) {
    size_t len = 0;
    *long_word = false;
    while (is_ident_char(lexer->lookahead)) {
        if (len + 1 < size && lexer->lookahead < 0x80) {
            word[len++] = (char)lexer->lookahead;
        } else {
            *long_word = true;
        }
        advance(lexer);
    }
    word[len] = 0;
}

static bool is_stop_word(const char *word) {
    for (size_t i = 0; i < sizeof(COMMAND_STOP_WORDS) / sizeof(COMMAND_STOP_WORDS[0]); i++) {
        if (strcmp(word, COMMAND_STOP_WORDS[i]) == 0) {
            return true;
        }
    }
    return false;
}

// Keywords that Groovy also accepts as names (GroovyParser.g4 `identifier`).
static bool is_contextual_keyword(const char *word) {
    return strcmp(word, "var") == 0 || strcmp(word, "record") == 0 || strcmp(word, "trait") == 0
        || strcmp(word, "yield") == 0 || strcmp(word, "sealed") == 0;
}

// The primitive types and `void`, which name a class in an expression
// (GroovyParser.g4 `primary: builtInType`, `foo int, 100`).
static bool is_builtin_type(const char *word) {
    static const char *const TYPES[] = {"boolean", "byte", "char", "short", "int", "long", "float", "double", "void"};
    for (size_t i = 0; i < sizeof(TYPES) / sizeof(TYPES[0]); i++) {
        if (strcmp(word, TYPES[i]) == 0) {
            return true;
        }
    }
    return false;
}

// Character.isLowerCase on the first letter of a name.
static bool is_lower_start(int32_t c) {
    if (c >= 'a' && c <= 'z') {
        return true;
    }
    return c >= 0x80 && iswlower((wint_t)c);
}

// Look-ahead over a balanced `( … )` (call arguments inside a command
// receiver such as `expect(x).andReturn y`), skipping quoted strings;
// `*empty` (if given) tells whether only spaces came between the outer
// brackets.
static bool skip_brackets(TSLexer *lexer, bool *empty) {
    unsigned depth = 0;
    unsigned budget = 4096;
    if (empty) {
        *empty = true;
    }
    while (!lexer->eof(lexer) && budget-- > 0) {
        int32_t c = lexer->lookahead;
        if (empty && depth > 0 && c != ' ' && c != '\t' && c != ')' && c != ']') {
            *empty = false;
        }
        if (c == '(' || c == '[') {
            if (++depth > LOOKAHEAD_MAX_DEPTH) {
                return false;
            }
        } else if (c == ')' || c == ']') {
            advance(lexer);
            if (--depth == 0) {
                return true;
            }
            continue;
        } else if (c == '\'' || c == '"') {
            advance(lexer);
            while (!lexer->eof(lexer) && lexer->lookahead != c && lexer->lookahead != '\n' && budget-- > 0) {
                if (lexer->lookahead == '\\') {
                    advance(lexer);
                }
                advance(lexer);
            }
            if (lexer->lookahead != c) {
                return false;
            }
        }
        advance(lexer);
    }
    return false;
}

static bool skip_call_arguments(TSLexer *lexer) {
    return skip_brackets(lexer, NULL);
}

// Look-ahead over a parenthesised command receiver; `*type_shaped` tells
// whether its content could be a type (names, dots, type arguments and
// `[]`): `(String) x` is a cast (GroovyParser.g4 `castParExpression`),
// `(a.b(2)) closeTo(1, 0.1)` a command.
static bool skip_parenthesised(TSLexer *lexer, bool *type_shaped) {
    unsigned depth = 0;
    unsigned budget = 4096;
    int32_t previous = 0;
    *type_shaped = true;
    while (!lexer->eof(lexer) && budget-- > 0) {
        int32_t c = lexer->lookahead;
        if (c == '(' || c == '[') {
            if (depth > 0 && c == '(') {
                *type_shaped = false;
            }
            if (++depth > LOOKAHEAD_MAX_DEPTH) {
                return false;
            }
        } else if (c == ')' || c == ']') {
            if (c == ']' && previous != '[') {
                *type_shaped = false;
            }
            advance(lexer);
            if (--depth == 0) {
                return true;
            }
            previous = c;
            continue;
        } else if (c == '\'' || c == '"') {
            *type_shaped = false;
            advance(lexer);
            while (!lexer->eof(lexer) && lexer->lookahead != c && lexer->lookahead != '\n' && budget-- > 0) {
                if (lexer->lookahead == '\\') {
                    advance(lexer);
                }
                advance(lexer);
            }
            if (lexer->lookahead != c) {
                return false;
            }
        } else if (is_ident_char(c) ? !is_ident_char(previous) && !is_ident_start(c)
                                    : c != '.' && c != '<' && c != '>' && c != ',' && c != '?'
                                          && c != '&' && c != ' ' && c != '\t') {
            // A number or an operator.
            *type_shaped = false;
        }
        if (c != ' ' && c != '\t') {
            previous = c;
        }
        advance(lexer);
    }
    return false;
}

// Skips a closure argument that opens and closes on the current line
// (`{ it * 2 }`), one-line strings included; false when it does not
// close before the end of the line.
static bool skip_closure_on_line(TSLexer *lexer) {
    unsigned depth = 0;
    unsigned budget = 1024;
    do {
        int32_t c = lexer->lookahead;
        if (lexer->eof(lexer) || c == '\n' || c == '\r' || budget-- == 0) {
            return false;
        }
        if (c == '{') {
            depth++;
        } else if (c == '}') {
            depth--;
        } else if (c == '\'' || c == '"') {
            advance(lexer);
            while (lexer->lookahead != c) {
                if (lexer->eof(lexer) || lexer->lookahead == '\n' || budget-- == 0) {
                    return false;
                }
                if (lexer->lookahead == '\\') {
                    advance(lexer);
                }
                advance(lexer);
            }
        }
        advance(lexer);
    } while (depth > 0);
    return true;
}

// Skips the `Type(args)` of a `new` expression that starts a command
// receiver path (`new File(f).withWriter 'UTF-8', { … }`); true when a
// path (`.`, `?.`, `*.`) follows.
static bool skip_creation(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }
    for (;;) {
        if (!is_ident_start(lexer->lookahead)) {
            return false;
        }
        while (is_ident_char(lexer->lookahead)) {
            advance(lexer);
        }
        if (lexer->lookahead != '.') {
            break;
        }
        advance(lexer);
    }
    if (lexer->lookahead == '<') {
        unsigned depth = 0;
        unsigned budget = 256;
        do {
            if (lexer->lookahead == '<') {
                depth++;
            } else if (lexer->lookahead == '>') {
                depth--;
            } else if (lexer->lookahead == '\n' || lexer->eof(lexer) || budget-- == 0) {
                return false;
            }
            advance(lexer);
        } while (depth > 0);
    }
    if (lexer->lookahead != '(' || !skip_call_arguments(lexer)) {
        return false;
    }
    // A path (`new File(f).withWriter x`) or, after a space, the
    // receiver's own argument (`new A(x) b`, `new A(x).call(b)`).
    return lexer->lookahead == '.' || lexer->lookahead == '?' || lexer->lookahead == '*'
           || lexer->lookahead == ' ' || lexer->lookahead == '\t';
}

enum CommandResult {
    COMMAND_NONE,      // nothing but whitespace consumed: other tokens may still match
    COMMAND_EMIT,
    COMMAND_REJECT,    // looked ahead past a name: not a command
};

// COMMAND_START: zero-width, at the start of a statement or value that
// is a Groovy command expression (GroovyParser.g4 `commandExpression`:
// `println it`, `implementation project(':a')`, `log.info msg`,
// `id 'x' version 'y'`). It is emitted when a name path (`a`, `a.b`,
// `a?.b`, `a*.b`, `a(x).b`) is followed on the same line by a command
// argument (a name, a number, a string, a named argument, `!x`, `~x`).
// As in Groovy (SemanticPredicates.isInvalidLocalVariableDeclaration),
// `Type name` declares a variable when the last name of the path does
// not start with a lowercase letter (`String s`, `a.b.Foo x`, `Foo a, b`),
// and so does `type name = value` whatever its case; `foo bar` and
// `a.b.c x` are commands. COMMAND_PATH_START replaces it when the
// receiver is a path, so that the parser cannot take a shorter receiver
// than the scanner saw (`expect(x).andReturn y` is `expect(x).andReturn(y)`,
// never `expect` applied to `(x).andReturn`).
// Skips a one-line string that names a command (`'a.b' 'x'`,
// `"$name" value`); false for anything else.
static bool skip_string_name(TSLexer *lexer) {
    int32_t quote = lexer->lookahead;
    unsigned depth = 0;
    unsigned budget = 1024;
    advance(lexer);
    if (lexer->lookahead == quote) {
        advance(lexer);
        return lexer->lookahead != quote;  // `''` but not `'''`
    }
    while (budget-- > 0 && !lexer->eof(lexer) && lexer->lookahead != '\n') {
        int32_t c = lexer->lookahead;
        advance(lexer);
        if (c == '\\') {
            advance(lexer);
        } else if (depth == 0 && quote == '"' && c == '$' && lexer->lookahead == '{') {
            depth++;
            advance(lexer);
        } else if (depth > 0 && c == '{') {
            // `"${xs.collect { it.name }.join(", ")}"`: braces and strings
            // inside the interpolation are code.
            depth++;
        } else if (depth > 0 && c == '}') {
            depth--;
        } else if (depth > 0 && (c == '\'' || c == '"')) {
            while (budget-- > 0 && !lexer->eof(lexer) && lexer->lookahead != c && lexer->lookahead != '\n') {
                if (lexer->lookahead == '\\') {
                    advance(lexer);
                }
                advance(lexer);
            }
            if (lexer->lookahead != c) {
                return false;
            }
            advance(lexer);
        } else if (depth == 0 && c == quote) {
            return true;
        }
    }
    return false;
}

// Skips a `\` that ends its line, which joins the next line (an extra
// of the grammar, `include \` NEWLINE `'a', 'b'`); false on a `\`
// followed by anything else.
static bool skip_line_continuation(TSLexer *lexer, bool skip) {
    lexer->advance(lexer, skip);
    if (lexer->lookahead == '\r') {
        lexer->advance(lexer, skip);
    }
    if (lexer->lookahead != '\n') {
        return false;
    }
    lexer->advance(lexer, skip);
    return true;
}

// Skips spaces, tabs, line continuations and `/* … */` comments that end
// on the same line; true when anything was skipped. Stops at a newline or
// a `//` comment.
static bool skip_inline_space(TSLexer *lexer, bool skipped) {
    for (;;) {
        if (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            advance(lexer);
            skipped = true;
        } else if (lexer->lookahead == '\\') {
            if (!skip_line_continuation(lexer, false)) {
                return false;
            }
            skipped = true;
        } else if (lexer->lookahead == '/') {
            advance(lexer);
            if (lexer->lookahead != '*') {
                return false;
            }
            advance(lexer);
            for (;;) {
                if (lexer->eof(lexer) || lexer->lookahead == '\n') {
                    return false;
                }
                int32_t c = lexer->lookahead;
                advance(lexer);
                if (c == '*' && lexer->lookahead == '/') {
                    advance(lexer);
                    break;
                }
            }
            skipped = true;
        } else {
            return skipped;
        }
    }
}

// At a `*` after a command receiver and a space: true for a spread first
// argument, `bridged *classes, x`, which a `,` tells from a product
// (`foo *x`, `then: 0 *_`; GroovyParser.g4 `expression` is greedy).
static bool skip_spread_argument(TSLexer *lexer) {
    advance(lexer);
    if (!is_ident_start(lexer->lookahead)) {
        return false;
    }
    while (is_ident_char(lexer->lookahead) || lexer->lookahead == '.') {
        advance(lexer);
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }
    return lexer->lookahead == ',';
}

// After a command receiver: true when a command argument follows on the
// same line, after at least one space (a `/* … */` comment counts).
static enum CommandResult scan_command_argument(TSLexer *lexer, bool last_lower, bool spaced) {
    char word[16];
    bool long_word;
    if (!skip_inline_space(lexer, spaced)) {
        return COMMAND_REJECT;
    }
    int32_t c = lexer->lookahead;
    if (is_ident_start(c)) {
        read_word(lexer, word, sizeof(word), &long_word);
        // A keyword cannot start the argument (`if (x) foo else bar`,
        // `x in xs`), except the ones that start an expression (a literal,
        // `new`, a primitive type), a contextual keyword naming a variable
        // (`publish var, name`) and a keyword used as a named-argument key
        // (`foo default: x`).
        if (!long_word && is_stop_word(word) && !is_contextual_keyword(word) && strcmp(word, "new") != 0
            && strcmp(word, "true") != 0 && strcmp(word, "false") != 0
            && strcmp(word, "null") != 0 && !is_builtin_type(word)) {
            if (lexer->lookahead != ':') {
                return COMMAND_REJECT;
            }
            advance(lexer);
            return lexer->lookahead == ':' ? COMMAND_REJECT : COMMAND_EMIT;
        }
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            advance(lexer);
        }
        int32_t d = lexer->lookahead;
        if (d == '=') {
            // `type name = value` declares; `foo bar == x` is a command.
            advance(lexer);
            return lexer->lookahead == '=' || lexer->lookahead == '~' ? COMMAND_EMIT : COMMAND_REJECT;
        }
        if (d == '-') {
            // `{ String s -> … }`: closure parameters.
            advance(lexer);
            return lexer->lookahead == '>' ? COMMAND_REJECT : COMMAND_EMIT;
        }
        if (!last_lower) {
            // `Type name`, `Type a, b` and `Type name(params) { }` declare,
            // and `(Type name) -> …` names a lambda parameter.
            if (d == ',' || d == '\n' || d == '\r' || d == ';' || d == '}' || d == '(' || d == ')'
                || lexer->eof(lexer)) {
                return COMMAND_REJECT;
            }
            if (d == '/') {
                advance(lexer);
                return lexer->lookahead == '/' || lexer->lookahead == '*' ? COMMAND_REJECT : COMMAND_EMIT;
            }
        }
        return COMMAND_EMIT;
    }
    if ((c >= '0' && c <= '9') || c == '\'' || c == '"' || c == '~') {
        return COMMAND_EMIT;
    }
    if (c == '(' || c == '[') {
        // `foo (x)` is a call and `foo [x]` an index, but
        // `assertEquals (-1), y` and `save [:], user` are commands.
        if (!skip_call_arguments(lexer)) {
            return COMMAND_REJECT;
        }
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            advance(lexer);
        }
        return lexer->lookahead == ',' ? COMMAND_EMIT : COMMAND_REJECT;
    }
    if (c == '*') {
        return skip_spread_argument(lexer) ? COMMAND_EMIT : COMMAND_REJECT;
    }
    if (c == '!') {
        // `foo !x` is a command; `foo != x`, `foo !in xs` are not.
        advance(lexer);
        if (lexer->lookahead == '=') {
            return COMMAND_REJECT;
        }
        if (lexer->lookahead == 'i') {
            advance(lexer);
            if (lexer->lookahead == 'n') {
                advance(lexer);
                if (!is_ident_char(lexer->lookahead) || scan_keyword_rest(lexer, "stanceof")) {
                    return COMMAND_REJECT;
                }
            }
        }
        return COMMAND_EMIT;
    }
    return COMMAND_REJECT;
}

// At the `.` after a call that spans lines: true for `.name` followed on
// its line by a command argument (`}` NEWLINE `.collect toList()`), the
// check scan_command_start makes for a path it can see whole.
static bool scan_late_path(TSLexer *lexer) {
    advance(lexer);
    if (!is_ident_start(lexer->lookahead)) {
        return false;
    }
    bool last_lower = is_lower_start(lexer->lookahead);
    char word[16];
    bool long_word;
    read_word(lexer, word, sizeof(word), &long_word);
    if (lexer->lookahead != ' ' && lexer->lookahead != '\t') {
        return false;
    }
    return scan_command_argument(lexer, last_lower, false) == COMMAND_EMIT;
}

// Reads the name after a path dot: an identifier, or a string
// (`log."$type" text`, GroovyParser.g4 `namePart`); false for anything
// else.
static bool read_path_name(TSLexer *lexer, char *word, size_t size, bool *long_word, bool *last_lower) {
    if (lexer->lookahead == '\'' || lexer->lookahead == '"') {
        *last_lower = true;
        return skip_string_name(lexer);
    }
    if (!is_ident_start(lexer->lookahead)) {
        return false;
    }
    *last_lower = is_lower_start(lexer->lookahead);
    read_word(lexer, word, size, long_word);
    return true;
}

static enum CommandResult scan_command_start(TSLexer *lexer, bool *path) {
    // `when:\` NEWLINE `fails 'show'`: a line continuation is whitespace.
    for (;;) {
        if (iswspace(lexer->lookahead)) {
            lexer->advance(lexer, true);
        } else if (lexer->lookahead == '\\') {
            if (!skip_line_continuation(lexer, true)) {
                return COMMAND_REJECT;
            }
        } else {
            break;
        }
    }
    char word[16];
    bool long_word;
    bool last_lower = true;
    unsigned names = 1;
    // Whether the receiver so far ends with arguments, a closure or a
    // bracketed expression rather than a name.
    bool called = false;
    if (lexer->lookahead == '\'' || lexer->lookahead == '"') {
        // `'project.build.sourceEncoding' 'UTF-8'`, `"$name" value`: a
        // string names the method; `"abc".contains x`: or receives it.
        lexer->mark_end(lexer);
        if (!skip_string_name(lexer)) {
            return COMMAND_REJECT;
        }
        if (lexer->lookahead != '.') {
            *path = false;
            return scan_command_argument(lexer, true, false);
        }
        word[0] = '\0';
        long_word = true;
    } else if (lexer->lookahead == '(' || lexer->lookahead == '[') {
        // `(options.shell ?: shell).evaluate code`, `[a, b].collect { it.v } every { it }`:
        // a parenthesised receiver or a list followed by a path.
        lexer->mark_end(lexer);
        bool parenthesised = lexer->lookahead == '(';
        bool type_shaped = false;
        if (parenthesised ? !skip_parenthesised(lexer, &type_shaped) : !skip_call_arguments(lexer)) {
            return COMMAND_REJECT;
        }
        if (parenthesised && !type_shaped && (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
            // `(a.interest(2)) closeTo(438.84, 0.01)`: or by an argument.
            *path = false;
            return scan_command_argument(lexer, true, true);
        }
        if (lexer->lookahead != '.' && lexer->lookahead != '?' && lexer->lookahead != '*') {
            return COMMAND_REJECT;
        }
        word[0] = '\0';
        long_word = true;
        called = true;
    } else if (lexer->lookahead >= '0' && lexer->lookahead <= '9') {
        // `1.upto 9, { }`: a number followed by a path; `42 equalTo(x)`,
        // `3.14 closeTo(3.1, 0.05)`: or by an argument (GroovyParser.g4
        // `commandExpression`).
        lexer->mark_end(lexer);
        while (is_ident_char(lexer->lookahead)) {
            advance(lexer);
        }
        bool dotted = false;
        if (lexer->lookahead == '.') {
            advance(lexer);
            if (lexer->lookahead >= '0' && lexer->lookahead <= '9') {
                // The fraction and exponent of a decimal (`1.5e-3`).
                int32_t last = 0;
                while (is_ident_char(lexer->lookahead)
                       || ((lexer->lookahead == '+' || lexer->lookahead == '-') && (last == 'e' || last == 'E'))) {
                    last = lexer->lookahead;
                    advance(lexer);
                }
            } else {
                dotted = true;
            }
        }
        word[0] = '\0';
        long_word = true;
        if (dotted) {
            if (!read_path_name(lexer, word, sizeof(word), &long_word, &last_lower)) {
                return COMMAND_REJECT;
            }
            names++;
        } else if (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            *path = false;
            return scan_command_argument(lexer, true, true);
        } else if (lexer->lookahead != '.') {
            return COMMAND_REJECT;
        }
    } else {
        if (!is_ident_start(lexer->lookahead)) {
            return COMMAND_NONE;
        }
        lexer->mark_end(lexer);
        last_lower = is_lower_start(lexer->lookahead);
        read_word(lexer, word, sizeof(word), &long_word);
        if (!long_word && strcmp(word, "new") == 0) {
            if (!skip_creation(lexer)) {
                return COMMAND_REJECT;
            }
        } else if (!long_word && is_stop_word(word)
                   && !(lexer->lookahead == '.' && is_contextual_keyword(word))) {
            // `var.operation x`: a contextual keyword names a variable.
            return COMMAND_REJECT;
        }
    }
    bool this_or_super = names == 1 && !long_word && (strcmp(word, "this") == 0 || strcmp(word, "super") == 0);
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == '\n' || c == '\r') {
            // `e` NEWLINE `.message` NEWLINE `.contains "x"`: the path goes
            // on over newlines before a dot (GroovyParser.g4 `pathElement:
            // nls DOT …`); otherwise the line ends the statement.
            while (iswspace(lexer->lookahead)) {
                advance(lexer);
            }
            if (lexer->lookahead != '.' && lexer->lookahead != '?' && lexer->lookahead != '*') {
                return COMMAND_REJECT;
            }
            continue;
        }
        if (c == '[') {
            // `result[name].addAll xs`, `match[0][1].replace '/', '.'`:
            // subscripts followed by a path, or by an argument
            // (`project.tasks['check'] dependsOn('test')`), never after the
            // `[]` of an array type (`String[] names`).
            bool empty;
            if (!skip_brackets(lexer, &empty)) {
                return COMMAND_REJECT;
            }
            if (!empty && (lexer->lookahead == ' ' || lexer->lookahead == '\t')) {
                *path = true;
                return this_or_super && names == 1 ? COMMAND_REJECT : scan_command_argument(lexer, true, true);
            }
            if (lexer->lookahead != '.' && lexer->lookahead != '?' && lexer->lookahead != '*'
                && lexer->lookahead != '[') {
                return COMMAND_REJECT;
            }
            continue;
        }
        bool closure = false;
        if (c == ' ' || c == '\t' || c == '{') {
            // `queue.chainWith {it * 2} chainWith {it + 1}`, `xs.findAll { it.on }*.send 4`:
            // a call with a closure on one line continues the receiver like
            // one with arguments (GroovyParser.g4 `commandArgument`).
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                advance(lexer);
            }
            if (lexer->lookahead == '.' || lexer->lookahead == '\n' || lexer->lookahead == '\r') {
                // `edges[0].channel .is ch1`: spaces may come before the
                // dot (GroovyParser.g4 `pathElement: nls DOT …`).
                continue;
            }
            if (lexer->lookahead != '{') {
                // The receiver ends here; its argument follows the spaces.
                *path = names > 1;
                return this_or_super && names == 1 ? COMMAND_REJECT : scan_command_argument(lexer, last_lower, true);
            }
            if (!skip_closure_on_line(lexer)
                || (names == 1 && !called && (lexer->lookahead == ' ' || lexer->lookahead == '\t'))) {
                // A name and a closure (`times { x } y`) is a command of its
                // own, continued by the grammar.
                return COMMAND_REJECT;
            }
            closure = true;
        }
        if (c == '(' || closure) {
            called = true;
            if (!closure && !skip_call_arguments(lexer)) {
                return COMMAND_REJECT;
            }
            bool spaced = false;
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                advance(lexer);
                spaced = true;
            }
            if (!closure && lexer->lookahead == '{') {
                // `chainWith(group) {it * 2}.tap(q)`: arguments and a closure.
                if (!skip_closure_on_line(lexer)) {
                    return COMMAND_REJECT;
                }
                spaced = false;
                while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                    advance(lexer);
                    spaced = true;
                }
            }
            if (spaced) {
                // `object.get(k) is NULL` (GroovyParser.g4 `commandArgument`):
                // a name after a call applies to its result,
                // `object.get(k).is(NULL)`.
                if (!is_ident_start(lexer->lookahead)) {
                    return COMMAND_REJECT;
                }
                read_word(lexer, word, sizeof(word), &long_word);
                if (!long_word && is_stop_word(word)) {
                    return COMMAND_REJECT;
                }
                *path = true;
                if (lexer->lookahead == '(') {
                    // `wopr(1, 2) withIngress([a, b])`: the name is called
                    // on the result too, `wopr(1, 2).withIngress([a, b])`.
                    return COMMAND_EMIT;
                }
                if (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                        advance(lexer);
                    }
                    // `variable.then {it * 2} then {it + 1}`: a closure
                    // argument; `id("a") version ("1.0")`: arguments,
                    // whatever the spaces (GroovyParser.g4 `pathElement`).
                    return lexer->lookahead == '{' || lexer->lookahead == '('
                               ? COMMAND_EMIT
                               : scan_command_argument(lexer, true, true);
                }
                return scan_command_argument(lexer, true, false);
            }
            if (lexer->lookahead != '.' && lexer->lookahead != '?' && lexer->lookahead != '*') {
                return COMMAND_REJECT;
            }
            continue;
        }
        if (c == '.') {
            advance(lexer);
        } else if (c == '?') {
            advance(lexer);
            if (lexer->lookahead == '?') {
                advance(lexer);
            }
            if (lexer->lookahead != '.') {
                return COMMAND_REJECT;
            }
            advance(lexer);
        } else if (c == '*') {
            advance(lexer);
            if (lexer->lookahead != '.') {
                return COMMAND_REJECT;
            }
            advance(lexer);
        } else {
            break;
        }
        // `substitute(x).` NEWLINE `using module(y)`: newlines may follow
        // the dot (GroovyParser.g4 `pathElement: nls DOT nls …`).
        while (iswspace(lexer->lookahead)) {
            advance(lexer);
        }
        if (lexer->lookahead == '@') {
            // `result.@aces.addAll xs`: a field, `.@`.
            advance(lexer);
        }
        names++;
        if (!read_path_name(lexer, word, sizeof(word), &long_word, &last_lower)) {
            return COMMAND_REJECT;
        }
    }
    if (this_or_super && names == 1) {
        return COMMAND_REJECT;
    }
    *path = names > 1;
    if (lexer->lookahead == '\'' || lexer->lookahead == '"') {
        // `doNormalizeTest"/foobar", "/foobar"`: no space is needed
        // before a string argument.
        return COMMAND_EMIT;
    }
    return scan_command_argument(lexer, last_lower, false);
}

// TYPELESS_METHOD_START: zero-width, before the name of a declaration
// with modifiers but no return type (`protected initAnt() { … }`,
// `static generate(agent, builder)`). Groovy makes such a declaration a
// constructor only when its name is the class name; class names are
// capitalised, so a name that does not start with a capital letter
// followed by `(` is a method. SCRIPT_METHOD_START is the same marker
// for a capitalised name, valid only outside a class (where there is
// no constructor): `private BOUND(x) { … }` in a script.
static bool scan_typeless_method_start(TSLexer *lexer, const bool *valid_symbols) {
    while (iswspace(lexer->lookahead)) {
        lexer->advance(lexer, true);
    }
    lexer->mark_end(lexer);
    if (lexer->lookahead == '\'' || lexer->lookahead == '"') {
        // `private "a feature"() { … }`: a string names a method, never
        // a constructor.
        lexer->result_symbol = TYPELESS_METHOD_START;
        if (!valid_symbols[TYPELESS_METHOD_START] || !skip_string_name(lexer)) {
            return false;
        }
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            advance(lexer);
        }
        return lexer->lookahead == '(';
    }
    if (!is_ident_start(lexer->lookahead)) {
        return false;
    }
    enum TokenType symbol = iswupper(lexer->lookahead) ? SCRIPT_METHOD_START : TYPELESS_METHOD_START;
    if (!valid_symbols[symbol]) {
        return false;
    }
    lexer->result_symbol = symbol;
    char word[16];
    bool long_word;
    read_word(lexer, word, sizeof(word), &long_word);
    if (!long_word && is_stop_word(word) && !is_contextual_keyword(word)) {
        // `final def (a, b) = f()`: a keyword never names the method.
        return false;
    }
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
    }
    return lexer->lookahead == '(';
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
        // A keyword is not a name: a binary-operator keyword (`x in xs`,
        // `x as T`, `x instanceof T`) continues the expression, and
        // `if (a) x = b else …` goes on with the `else`. The keywords
        // that start an expression and the contextual ones may follow.
        char word[16];
        bool long_word;
        read_word(lexer, word, sizeof(word), &long_word);
        if (!long_word && is_stop_word(word) && !is_contextual_keyword(word)
            && strcmp(word, "new") != 0 && strcmp(word, "true") != 0
            && strcmp(word, "false") != 0 && strcmp(word, "null") != 0) {
            return false;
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
    return ts_calloc(1, sizeof(Scanner));
}

void tree_sitter_groovy_external_scanner_destroy(void *payload) {
    ts_free(payload);
}

unsigned tree_sitter_groovy_external_scanner_serialize(
    void *payload,
    char *buffer
) {
    Scanner *scanner = (Scanner *)payload;
    if (!scanner->newline_before_comment) {
        return 0;
    }
    buffer[0] = 1;
    return 1;
}

void tree_sitter_groovy_external_scanner_deserialize(
    void *payload,
    const char *buffer,
    unsigned length
) {
    Scanner *scanner = (Scanner *)payload;
    scanner->newline_before_comment = length > 0 && buffer[0] == 1;
}

bool tree_sitter_groovy_external_scanner_scan(
    void *payload,
    TSLexer *lexer,
    const bool *valid_symbols
) {
    // The flag counts for this call only: every token returned below
    // serializes it cleared, except a comment that sets it again.
    Scanner *scanner = (Scanner *)payload;
    bool newline_before_comment = scanner->newline_before_comment;
    scanner->newline_before_comment = false;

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
    // Whether spaces were skipped before the current character (here or
    // by the separator scan, which stops on the same line).
    bool space = false;
    if (valid_symbols[TYPE_ARGUMENTS_OPEN]) {
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
            lexer->advance(lexer, true);
            space = true;
        }
    }
    if (valid_symbols[TYPE_ARGUMENTS_OPEN] && lexer->lookahead == '<') {
        // The `<` touches the preceding name (`i <n` compares). After
        // spaces it opens type arguments too where no operator can follow
        // the name (`Closure <V> value`), or before a declared name
        // (`Map <K, V> m = [:]`).
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        // `<<`, `<=`, `<=>` and the diamond `<>` are other tokens.
        if (lexer->lookahead != '<' && lexer->lookahead != '='
            && lexer->lookahead != '>'
            && looks_like_type_arguments(lexer)
            && (!space || !valid_symbols[DIVISION] || declares_after_type_arguments(lexer))) {
            lexer->result_symbol = TYPE_ARGUMENTS_OPEN;
            return true;
        }
        return false;
    }

    if (valid_symbols[AUTOMATIC_SEPARATOR]) {
        switch (scan_separator(lexer, valid_symbols, &space, &newline_before_comment)) {
            case SEPARATOR_EMIT:
                lexer->result_symbol = AUTOMATIC_SEPARATOR;
                return true;
            case SEPARATOR_COMMENT:
                scanner->newline_before_comment = newline_before_comment;
                return true;
            case SEPARATOR_LATE_PATH:
                lexer->result_symbol = LATE_PATH_START;
                return true;
            case SEPARATOR_REJECT:
                return false;
            case SEPARATOR_UNDECIDED:
                break;
        }
    }

    if (valid_symbols[COMMAND_ARGUMENT_START]) {
        // Between a command's receiver and its first argument: after a
        // space on the same line (or right before a string), the argument
        // starts with a name, a number, a string, `!`, `~` or a closure.
        // `foo (x)` is a call, `foo [1]` a subscript, `foo -1` a
        // subtraction and `a.b.c` a longer path, never a command.
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\\') {
            if (lexer->lookahead != '\\') {
                lexer->advance(lexer, true);
            } else if (!skip_line_continuation(lexer, true)) {
                return false;
            }
            space = true;
        }
        int32_t c = lexer->lookahead;
        bool quote = c == '\'' || c == '"';
        if ((space || quote)
            && (quote || is_ident_start(c) || (c >= '0' && c <= '9') || c == '!' || c == '~' || c == '{')) {
            lexer->mark_end(lexer);
            if (c == '{' && skip_closure_on_line(lexer)) {
                // `xs.findAll { it.on }*.send 4`: a closure followed by a
                // path is called by the receiver, not its argument.
                int32_t d = lexer->lookahead;
                if (d == '?' || d == '*') {
                    advance(lexer);
                    if (d == '?' && lexer->lookahead == '?') {
                        advance(lexer);
                    }
                    d = lexer->lookahead == '.' ? '.' : ' ';
                }
                if (d == '.') {
                    return false;
                }
            }
            lexer->result_symbol = COMMAND_ARGUMENT_START;
            return true;
        }
        if (space && (c == '(' || c == '[' || c == '*')) {
            // `assertEquals (-1), y`, `save [:], user` and
            // `bridged *classes, x` are commands: a `,` follows the first
            // argument. `foo (x)` is a call, `foo [x]` an index and
            // `foo *x` a product.
            lexer->mark_end(lexer);
            lexer->result_symbol = COMMAND_ARGUMENT_START;
            if (c == '*') {
                return skip_spread_argument(lexer);
            }
            if (!skip_call_arguments(lexer)) {
                return false;
            }
            while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
                advance(lexer);
            }
            return lexer->lookahead == ',';
        }
    }

    if (valid_symbols[TYPELESS_METHOD_START] || valid_symbols[SCRIPT_METHOD_START]) {
        return scan_typeless_method_start(lexer, valid_symbols);
    }

    if (valid_symbols[COMMAND_START] && valid_symbols[COMMAND_PATH_START]) {
        bool path = false;
        switch (scan_command_start(lexer, &path)) {
            case COMMAND_EMIT:
                lexer->result_symbol = path ? COMMAND_PATH_START : COMMAND_START;
                return true;
            case COMMAND_REJECT:
                return false;
            case COMMAND_NONE:
                break;
        }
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
            // Marked here: the separator check may have marked an earlier end.
            lexer->mark_end(lexer);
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
            lexer->mark_end(lexer);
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
