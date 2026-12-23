/**
 * tree-sitter-cmd — a grammar for Windows cmd.exe / batch (.bat, .cmd) scripts.
 *
 * Design notes live in GRAMMAR_DESIGN.md. The short version:
 *
 *   - cmd.exe has no whole-file grammar; each physical line is expanded, parsed
 *     and executed in turn. We model the whole file as one CST for tooling.
 *   - `extras` contains only horizontal whitespace. A caret-newline is not
 *     transparent: cmd discards the newline, then treats the first character
 *     of the next physical line as a forced literal. The grammar keeps the
 *     complete `^\nX` spelling in an `escape_sequence` node.
 *   - A "word" (command name / argument) is a run of adjacent fragments: bare
 *     text, quoted strings, caret escapes and expansions. Adjacency without
 *     whitespace is expressed with the zero-width external `_concat` token, so
 *     `C:\%ROOT%\bin` is one argument but `a b` is two.
 *   - Expansions (`%VAR%`, `!VAR!`, `%1`, `%*`, `%~dp0`, `%%i`, `%%`) are single
 *     tokens, so maximal munch prefers a real expansion over a stray `%`/`!`
 *     with no parser ambiguity, while a lone `%` still falls back to literal.
 *   - Keywords are case-insensitive and recognised by keyword extraction
 *     (`word: $._cmd_text`): a keyword matches only as a whole word, so `set`
 *     is a keyword but `setlocal` is a command, with no token precedence needed.
 *   - The unary quiet operator `@` binds below the command-operator ladder.
 *     Binary operators bind, lowest to highest: `&` < `||` < `&&` < `|`
 *     (matching ReactOS's `OpString` ordering).
 *
 * @author tree-sitter-cmd contributors
 * @license MIT
 */

/* eslint-disable no-undef */

// Keyword/bareword disambiguation uses keyword extraction (see the header
// note), so the PREC table below covers only command operators, not keywords.

// Operator precedences, lowest to highest binding.
const PREC = {
  QUIET: 0, // @
  SEQ: 1, // &
  OR: 2, // ||
  AND: 3, // &&
  PIPE: 4, // |
  COMMAND: 5, // a simple command greedily owns its argument tail
};

// Modifier letters for %~ / %%~ expansions (case-insensitive).
const TILDE_MODS = '[dpnxfsatzDPNXFSATZ]*';
// An optional `$ENV:` PATH-search clause inside a %~ expansion.
const PATH_SEARCH_REQUIRED = '\\$[^:\\r\\n]+:';
const PATH_SEARCH = '(?:' + PATH_SEARCH_REQUIRED + ')?';
// The whole-token spellings of the percent expansions. The scanner splits them
// into named children when it can (see `_ref_start`); these remain for places
// where the parser lexes them without the scanner.
const VARIABLE_TOKEN = /%[^%0-9~*\r\n][^%\r\n]*%/;
const PARAMETER_TILDE_TOKEN = new RegExp(
  '%~' + TILDE_MODS + PATH_SEARCH + '[0-9]',
);
// A FOR loop variable name is a single character — cmd accepts almost anything,
// not just letters (e.g. `%%#`, `%%1`/`%%2` from `tokens=1,2`, `%%@`). Exclude
// whitespace, `%`, operators, separators and quotes. `*` and `~` are valid names.
// A caret is no name either: cmd reads `%%` as `%` before it handles escapes,
// so in `%%^)` the caret escapes the `)` (a literal percent sign and a `)`).
// A colon, a slash, a bang or a bracket ends the doubled spelling of a variable
// (`%%PATH%%;`, `%%ROOT%%\\bin`), so `%%` is a literal percent sign before it.
const FOR_VAR = '[^ \\t\\r\\n%&|<>()="^,;:!\\\\/\\[\\]\'`]';
// Right after FOR there is no such reading, so a declaration takes these signs:
// `for %%[ in (a b) do`.
const FOR_VAR_SIGN = '[:!\\\\/\\[\\]\'`]';
// The name after modifier letters. cmd takes the character after them when it
// names a variable, else the last of the letters: `%%~nf.txt` is `%%~nf` and
// `.txt`. Scripts name no variable with other punctuation.
const FOR_VAR_MODIFIED = '[A-Za-z0-9#@*]';

/** Build a case-insensitive regexp source for a literal word. */
function ciSource(word) {
  return word
    .split('')
    .map((ch) =>
      /[a-zA-Z]/.test(ch)
        ? `[${ch.toLowerCase()}${ch.toUpperCase()}]`
        : ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'),
    )
    .join('');
}

/** Case-insensitive keyword as a single token. */
function ci(word) {
  return token(new RegExp(ciSource(word)));
}

/**
 * Case-insensitive keyword aliased to the named `keyword` node so it appears in
 * the tree and is targetable by `(keyword)` highlight queries. Aliasing to the
 * *symbol* `$.keyword` (not the string `'keyword'`) is what makes it a named
 * node — hence `kw` takes `$`. (`rem` shares the same node via `$._rem`.)
 */
function kw($, word) {
  return alias(ci(word), $.keyword);
}

/**
 * A `/x` option flag (e.g. `/p`, `/a`, `/i`, `/f`). These appear only right
 * after their statement keyword and must win against a bareword in that slot
 * (e.g. `set /p` is the prompt flag, not a display of a variable named `/p`),
 * so they carry elevated token precedence.
 */
function opt(word) {
  return token(prec(3, new RegExp(ciSource(word))));
}

/**
 * A "word" (command name or argument): one lead fragment followed by zero or
 * more fragments joined by the zero-width external `_concat` token, so adjacent
 * fragments with no whitespace are one word (`C:\%ROOT%\bin`) while a space
 * splits them. `frag` defaults to `lead` where the lead and the fragments that
 * may follow it are drawn from the same set.
 */
function wordOf($, lead, frag = lead) {
  return seq(lead, repeat(seq($._concat, frag)));
}

/** A word in a slot where cmd treats `,`, `;`, and `=` as separators. */
function standardWordOf($, lead, frag = lead) {
  return seq(lead, repeat(seq($._standard_concat, frag)));
}

/**
 * A name made of adjacent fragments. A name that is one plain fragment is a
 * leaf. In any other name each plain part is a `text` node beside the quoted
 * strings, escapes and expansions, in source order. `frag` is `special` or the
 * aliased `plain`.
 */
function nameOf($, plain, special, concat, frag) {
  return choice(
    plain,
    seq(alias(plain, $.text), repeat1(seq(concat, frag))),
    seq(special, repeat(seq(concat, frag))),
  );
}

/**
 * A part of a delayed reference, plain or with percent references inside it.
 * The plain text beside such a reference is a `text` node.
 */
function referencePart($, plain) {
  return choice(
    plain,
    seq(
      optional(alias(plain, $.text)),
      $._nested_reference,
      repeat(choice(alias(plain, $.text), $._nested_reference)),
    ),
  );
}

/**
 * The name of a command and the sign that may end it. cmd ends the name of an
 * internal command at a sign as well as at a blank: `cd..` is `cd ..` and
 * `dir/w` is `dir /w`, so the sign starts the first argument. ECHO drops its
 * sign and prints the rest: `echo.text`, `echo(text`. The scanner knows the
 * internal commands and emits one of the two tokens when a sign follows.
 */
function commandName($, name, internal, echo) {
  return choice(
    field('name', name),
    field('name', alias(internal, $.command_name)),
    seq(
      field('name', alias(echo, $.command_name)),
      choice(
        seq(
          $._echo_sign,
          optional(field('argument', alias($._echo_digit, $.argument))),
        ),
        token.immediate('('),
      ),
    ),
  );
}

/**
 * The keyword of a statement that cmd looks up as an internal command. A sign
 * may follow it without a blank. The word token ends before `:` and `/`; the
 * scanner reads the keyword before the other signs: `call.\x.cmd`, `goto+x`.
 */
function statementName($, word, name) {
  return choice(kw($, word), alias(name, $.keyword));
}

/** A redirection plus separators before the parser resumes its outer rule. */
function redirected($) {
  return seq(
    field('redirect', $._redirection),
    optional($._standard_separator),
  );
}

/** A contiguous quoted SET name segment, including expansions and inner quotes. */
function quotedSetName($, text) {
  return choice(
    text,
    prec.right(
      seq(
        repeat(alias(text, $.text)),
        $._set_quoted_name_special,
        repeat(
          choice(
            alias($._set_quoted_name_tail_text, $.text),
            $._set_quoted_name_special,
          ),
        ),
      ),
    ),
  );
}

/** A contiguous unquoted SET name segment. */
function setName($, text) {
  return choice(
    text,
    prec.right(
      seq(
        repeat1(alias(text, $.text)),
        alias($._set_name_string, $.string),
        repeat($._set_name_fragment),
      ),
    ),
    prec.right(
      seq(
        repeat(alias(text, $.text)),
        $._set_name_special,
        repeat($._set_name_fragment),
      ),
    ),
  );
}

/**
 * Percent expansions that run before redirection parsing. Delayed and FOR
 * expansions run too late to supply a handle duplication target.
 */
function immediateExpansion($) {
  return choice(
    alias(
      choice($._variable_split, token.immediate(VARIABLE_TOKEN)),
      $.variable,
    ),
    alias(
      choice($._parameter_split, token.immediate(/%[0-9]/)),
      $.parameter,
    ),
    alias(token.immediate(/%\*/), $.all_arguments),
    alias(
      choice(
        $._parameter_tilde_split,
        token.immediate(PARAMETER_TILDE_TOKEN),
      ),
      $.parameter_tilde,
    ),
  );
}

/** The parenthesized set of a FOR /F, holding the given items. */
function forFSet($, items) {
  return choice(
    seq(
      alias($._block_open, '('),
      field('set', optional(alias(items, $.for_set))),
      alias($._block_close, ')'),
    ),
    field('set', alias($._for_set_expansion, $.for_set)),
  );
}

/** Preserve `@` prefixes on label definitions, which are not statements. */
function labelQuietPrefix($) {
  return repeat(
    seq(
      field('quiet', $.quiet),
      optional($._standard_separator),
    ),
  );
}

module.exports = grammar({
  name: 'cmd',

  externals: ($) => [
    $._concat,
    $._standard_concat,
    $._if_attached_operand,
    $._if_flag,
    $._if_not,
    $._if_condition_keyword,
    $._keyword_boundary,
    $._redirect_concat,
    $._rem,
    $._rem_text,
    $._redirect_source,
    $._escaped_redirect_digit,
    $._argument_text,
    $._argument_equals_text,
    $._set_unquoted_space,
    $._empty_block_open,
    $._block_open,
    $._block_close,
    $._lparen,
    $._rparen,
    $._caret_escape,
    $._delayed_variable_whole,
    $._delayed_quote_text,
    $._delayed_literal,
    $._string_end,
    $._set_string_start,
    $._set_inner_quote,
    $._set_string_end,
    $._set_quoted_name_text,
    $._set_quoted_name_tail_text,
    $._set_value_text,
    $._set_ignored_suffix,
    $._label_leading_space,
    $._set_binding_end,
    $._set_escaped_equals,
    $._set_name_redirect,
    $.body_boundary,
    $.body_boundary_again,
    $._block_body_boundary,
    $._command_start,
    $._foreign_line,
    $._line_mark,
    $._jump_mark,
    $._macro_newline_variable,
    $._macro_newline,
    $._stray_rparen,
    $._macro_block_open,
    $._call_label_colon,
    $._lone_rparen,
    // A percent or delayed reference is split into delimiter, name, operation
    // and number tokens. The scanner verifies the whole reference first, emits
    // the zero-width start token, then hands out the parts in order.
    $._ref_start,
    $._delayed_start,
    $._ref_delim,
    $._ref_name,
    $._ref_mod,
    $._ref_mod_substring,
    $._ref_part_a,
    $._ref_sep,
    $._ref_part_b,
    $._ref_number,
    $._ref_path,
    // FOR /F: the scanner reads the option text for USEBACKQ and marks the
    // statement, then reads the set as a command or a string (see below).
    $._for_f_plain,
    $._for_f_backq,
    $._fq_open_sq,
    $._fq_open_bq,
    $._fq_close,
    $._fq_text,
    $._fq_concat,
    $._fq_pipe,
    $._fq_amp,
    $._fq_and,
    $._fq_or,
    $._fq_redir_op,
    $._fq_dup_op,
    $._fq_redir_source,
    $._fq_string_mark,
    $._fq_file_mark,
    $._fq_literal_open,
    $._fq_literal_text,
    // The first word of that command, a caret escape the scanner reads whole,
    // and a line break between the quotes of the set.
    $._fq_name_text,
    $._fq_name_concat,
    $._fq_escape,
    $._fq_break,
    // An internal command whose name ends at a sign: `cd..`, and `echo.text`.
    // The plain name of a program that holds such a sign: `tools/run`.
    $._internal_name,
    $._echo_name,
    $._program_name,
    // The keyword of GOTO, CALL or SET that a sign follows: `call.\x.cmd`.
    $._goto_name,
    $._call_name,
    $._set_command_name,
    // The join of adjacent fragments in the name of a GOTO or CALL target, the
    // text right after the name of a CALL label, and the name that a label line
    // defines.
    $._label_concat,
    $._call_label_rest,
    $._label_name,
    // Tree-sitter marks every external token valid during error recovery. Keep
    // this unused token last so the scanner can detect that state and decline
    // zero-width tokens that would otherwise prevent recovery from advancing.
    $._error_sentinel,
  ],

  // Keyword extraction: a keyword only matches when it spans an entire word.
  word: ($) => $._cmd_text,

  // These pure choices are exposed as transparent supertypes so queries can
  // target the category without adding wrapper nodes to the CST.
  supertypes: ($) => [$._expansion, $._redirection],
  inline: ($) => [
    $._label_reference_ignored_tail,
    $._command_word,
    $._echo_sign,
  ],

  // Only horizontal whitespace is globally ignorable. A caret-newline cannot
  // be an extra: cmd discards the newline, then forces the first character of
  // the next physical line to be literal. `escape_sequence` consumes the full
  // `^\nX` spelling so a continued metacharacter cannot become an operator.
  // cmd reads a line break between the quotes of a FOR /F command as a blank.
  // The scanner emits that break only there.
  extras: ($) => [/[ \t]/, $._fq_break],

  conflicts: ($) => [
    [$.quiet_statement, $.label],
    [$._unit, $.label],
    [$.for_option],
    [$._for_f_option],
    [$.set_assignment],
    [$._set_prompt_body],
    [$.set_arith],
    [$.set_quoted],
    [$.set_display],
    [$.set_quoted, $.set_display],
    [$.set_display, $._set_binding],
    [$.label_reference],
    [$._line, $._jump_body],
  ],

  rules: {
    // A batch file is a sequence of physical lines. Every line is terminated by
    // a newline except, optionally, the last one.
    program: ($) =>
      seq(
        repeat(choice($._line, $._unreachable_lines)),
        optional(
          seq(
            optional(choice($._line_mark, $._jump_mark)),
            $._line_content,
          ),
        ),
      ),

    _line: ($) =>
      seq(
        optional(choice($._line_mark, $._jump_mark)),
        optional($._line_content),
        $._newline,
      ),

    // `_line_mark` and `_jump_mark` are zero-width scanner marks at the start
    // of a top-level line. `_jump_mark` marks a line with an `&` segment that
    // starts with GOTO with a target or EXIT outside a pipeline. The scanner
    // emits it at most once between two label lines.

    // A top-level line that always leaves the script position (GOTO or EXIT,
    // possibly after `@` or `cmd &`) makes the following lines unreachable
    // until the next label. cmd never reads them, so hybrid scripts keep code
    // in another language there. The scanner marks such a line, and the lines
    // after it get two readings: ordinary batch lines, and one `foreign_code`
    // node. The batch reading wins whenever it has no error (dynamic
    // precedence), so `foreign_code` only replaces text that is not batch.
    _unreachable_lines: ($) =>
      seq($._jump_mark, $._jump_body, $._newline, $.foreign_code),
    _jump_body: ($) => prec.dynamic(-1, $._line_content),
    // One physical line per token keeps both readings advancing together.
    // The reduction at the jump line already lowers the dynamic precedence.
    foreign_code: ($) => repeat1($._foreign_line),

    // Parser comments are recognized only at the lowest `&` precedence. They
    // may begin a physical line or follow `&`. The low-precedence `@` prefix
    // also recurses into this level. Direct IF/FOR bodies and operands of
    // `||`, `&&`, or `|` cannot consume a colon comment.
    _line_content: ($) =>
      choice(
        $._statement,
        $.label,
        $.colon_comment,
        $.paren_comment,
        $.empty_paren_comment,
        // cmd skips leading separators, so a line may hold only separators
        // or put them before a label or comment.
        seq(
          $._standard_separator,
          optional(
            choice($.label, $.colon_comment, $.paren_comment, $.empty_paren_comment),
          ),
        ),
      ),

    _newline: ($) => token(/\r?\n/),

    // ---------------------------------------------------------------------
    // Statements and the command-operator ladder.
    // ---------------------------------------------------------------------
    _statement: ($) =>
      choice(
        $._unit,
        $.seq_list,
        $.or_list,
        $.and_list,
        $.pipeline,
      ),

    seq_list: ($) =>
      prec.left(
        PREC.SEQ,
        seq(
          field('left', $._statement),
          '&',
          optional(
            field('right', choice($._statement, $.colon_comment)),
          ),
        ),
      ),

    or_list: ($) =>
      prec.left(
        PREC.OR,
        seq(field('left', $._statement), '||', field('right', $._statement)),
      ),

    and_list: ($) =>
      prec.left(
        PREC.AND,
        seq(field('left', $._statement), '&&', field('right', $._statement)),
      ),

    pipeline: ($) =>
      prec.left(
        PREC.PIPE,
        seq(field('left', $._statement), '|', field('right', $._statement)),
      ),

    // A statement unit is a leaf command form or a low-precedence `@` wrapper.
    _unit: ($) =>
      seq(
        optional($._standard_separator),
        choice(
          $.quiet_statement,
          $.command,
          $.block,
          $.rem_comment,
          $.if_statement,
          $.for_statement,
          $.goto_statement,
          $.bare_goto,
          $.call_statement,
          $.bare_call,
          $.set_statement,
          $.macro_block_statement,
        ),
      ),

    // `@` is a low-precedence unary operator. It suppresses the echo of the
    // complete statement that follows, including an operator expression.
    // ParsePrimary handles `@` by re-entering ParseCommandOp(C_OP_LOWEST), so a
    // colon parser comment is also a valid body here. Keep each stacked prefix
    // as its own source-backed wrapper so `@@cmd` retains both operators and
    // their nesting.
    quiet_statement: ($) =>
      prec.right(
        PREC.QUIET,
        seq(
          field('quiet', $.quiet),
          choice(
            field('body', choice($._statement, $.colon_comment)),
            $._missing_quiet_body,
          ),
        ),
      ),

    // A parenthesised compound. Newlines inside act like `&`. Redirections may
    // appear before or after the block. The parentheses are supplied by the
    // external scanner (which tracks block vs literal-paren nesting), so
    // `echo (text)` is literal but `( echo a )` is a block.
    block: ($) =>
      prec.right(
        seq(
          repeat(redirected($)),
          choice(
            seq(
              alias($._empty_block_open, '('),
              repeat($._newline),
              alias($._block_body_boundary, '_body_boundary'),
              $._empty_block_missing_name,
              alias($._block_close, ')'),
            ),
            seq(
              alias($._block_open, '('),
              optional($._block_body),
              alias($._block_close, ')'),
            ),
          ),
          // cmd skips separators after the closing parenthesis.
          optional($._standard_separator),
          repeat(redirected($)),
        ),
      ),
    _block_body: ($) =>
      seq(
        repeat($._newline),
        $._line_content,
        repeat(seq(repeat1($._newline), $._line_content)),
        repeat($._newline),
      ),
    // Keep the invalid block visible without synthesizing a normal `command`.
    // The preceding boundary makes the missing name local to this block.
    _empty_block_missing_name: ($) => alias($._cmd_text, $.command_name),
    command: ($) =>
      prec.right(
        PREC.COMMAND,
        seq(
          repeat(redirected($)),
          commandName($, $.command_name, $._internal_name, $._echo_name),
          repeat(
            choice(
              field('argument', $.argument),
              redirected($),
            ),
          ),
        ),
      ),

    // The sign after ECHO. cmd skips this one character, whatever it is.
    _echo_sign: ($) =>
      choice(
        ...['.', ':', '/', '\\', '+', '[', ']'].map((sign) =>
          token.immediate(sign),
        ),
      ),
    // A digit right after the sign is text, not a descriptor: `echo.2>file`. It
    // is a descriptor after `(`, which ends a word for cmd: `echo(2>file`.
    _echo_digit: ($) => alias($._escaped_redirect_digit, $.text),

    // The `@` echo-suppress prefix.
    quiet: ($) => '@',

    // ---------------------------------------------------------------------
    // Control flow — IF
    // ---------------------------------------------------------------------
    // IF [/I] [NOT] <condition> <command> [ELSE <command>]
    if_statement: ($) =>
      prec.right(
        seq(
          kw($, 'if'),
          optional($._standard_separator),
          optional(
            seq(
              alias($._if_flag, $.if_flag),
              $._required_standard_separator,
            ),
          ),
          optional(
            seq(
              alias($._if_not, $.not),
              $._required_standard_separator,
            ),
          ),
          field('condition', $._if_condition),
          // cmd parses the rest of each branch through its operator ladder.
          // `prec.right` keeps a following ELSE attached to this IF.
          choice(
            field('consequence', $._statement),
            $._missing_consequence,
          ),
          optional(
            seq(
              // Ordinary command text wins until the consequence has ended.
              // A block closes that tail and leaves ELSE available here.
              alias(token(prec(-1, new RegExp(ciSource('else')))), $.keyword),
              $._keyword_boundary,
              choice(
                field('alternative', $._statement),
                $._missing_alternative,
              ),
            ),
          ),
        ),
      ),

    // A variable that expands to an IF prefix, such as `%IF_DEBUG% (`, takes a
    // block when its `(` ends the line. The ELSE branch follows as for IF.
    macro_block_statement: ($) =>
      prec.right(
        seq(
          field('macro', $.variable),
          field('consequence', alias($._macro_block, $.block)),
          optional(
            seq(
              alias(token(prec(-1, new RegExp(ciSource('else')))), $.keyword),
              $._keyword_boundary,
              choice(
                field('alternative', $._statement),
                $._missing_alternative,
              ),
            ),
          ),
        ),
      ),

    _macro_block: ($) =>
      seq(
        alias($._macro_block_open, '('),
        optional($._block_body),
        alias($._block_close, ')'),
        repeat(redirected($)),
      ),

    _if_condition: ($) => choice($.comparison, $.unary_condition),

    comparison: ($) =>
      seq(
        field('left', $._if_operand),
        optional($._if_comparison_separator),
        choice(
          seq(
            field(
              'operator',
              alias('==', $.comparison_operator),
            ),
            choice(
              seq(
                $._if_attached_operand,
                field('right', alias($._if_attached_word, $.argument)),
              ),
              seq(
                $._required_standard_separator,
                field('right', $._if_operand),
              ),
            ),
          ),
          seq(
            field(
              'operator',
              alias(
                choice(
                  ci('equ'),
                  ci('neq'),
                  ci('lss'),
                  ci('leq'),
                  ci('gtr'),
                  ci('geq'),
                ),
                $.comparison_operator,
              ),
            ),
            $._required_if_operator_separator,
            field('right', $._if_operand),
          ),
        ),
      ),

    unary_condition: ($) =>
      seq(
        field(
          'kind',
          alias($._if_condition_keyword, $.condition_keyword),
        ),
        $._required_standard_separator,
        field('argument', $._if_operand),
      ),

    // An IF operand is a word whose bare text stops at `=` so that `a==b`
    // tokenises as `a`, `==`, `b`. It may also be fully wrapped in parentheses,
    // the classic `if (%1)==()` idiom for tolerating empty/odd arguments.
    _if_operand: ($) =>
      choice(
        alias($._if_word, $.argument),
        alias($._parenthesized_if_operand, $.argument),
      ),
    _parenthesized_if_operand: ($) =>
      prec(1, seq($._lparen, optional($._if_word), $._rparen)),
    _if_word: ($) => standardWordOf($, $._if_fragment),
    // ParseIf keeps every byte after an attached `==` in the same token.
    // The scanner selects this path only without a source delimiter after
    // `==`. A spaced operand retains the standard-separator word rules.
    _if_attached_word: ($) =>
      seq(
        choice(
          alias(token.immediate(prec(3, /=+/)), $.text),
          $._if_fragment,
        ),
        repeat(
          choice(
            seq($._standard_concat, $._if_fragment),
            alias(
              token.immediate(
                prec(3, /=[^ \t\r\n&|<>()^"%!,;]*/),
              ),
              $.text,
            ),
          ),
        ),
      ),
    _if_fragment: ($) =>
      choice(
        alias($._if_text, $.text),
        $.string,
        $._escape_fragment,
        // A lone caret escaping a following `%`/`!` (e.g. `if ^%V:~0,1% …`).
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
        alias($._lparen, $.text),
        alias($._rparen, $.text),
      ),
    _if_text: ($) => token(/[^ \t\r\n&|<>()^"%!,;=]+/),

    // ---------------------------------------------------------------------
    // Control flow — FOR
    // ---------------------------------------------------------------------
    // FOR [/D | /R [path] | /L | /F ["opts"]] %%v IN (set) DO <command>
    for_statement: ($) =>
      prec.right(
        seq(
          kw($, 'for'),
          optional($._standard_separator),
          choice(
            seq(
              optional(
                seq(
                  field('option', $.for_option),
                  $._required_standard_separator,
                ),
              ),
              $._for_binding,
              $._for_set,
              $._for_do,
            ),
            // FOR /F reads its set by the options: a quoted command, a string
            // or file names. The scanner reads the option text for USEBACKQ
            // and starts one of the two statements.
            seq(
              $._for_f_plain,
              field('option', alias($._for_f_option, $.for_option)),
              $._required_standard_separator,
              $._for_binding,
              $._for_f_plain_set,
              $._for_do,
            ),
            seq(
              $._for_f_backq,
              field('option', alias($._for_f_option, $.for_option)),
              $._required_standard_separator,
              $._for_binding,
              $._for_f_backq_set,
              $._for_do,
            ),
          ),
        ),
      ),
    _for_binding: ($) =>
      seq(
        field('variable', $._loop_variable_declaration),
        $._required_standard_separator,
        kw($, 'in'),
        $._keyword_boundary,
        optional($._standard_separator),
      ),
    _for_set: ($) =>
      choice(
        seq(
          alias($._block_open, '('),
          field('set', optional($.for_set)),
          alias($._block_close, ')'),
        ),
        // Percent expansion runs before FOR is parsed, so a variable can
        // supply the whole parenthesized set: `for %%a in %list% do`.
        field('set', alias($._for_set_expansion, $.for_set)),
      ),
    _for_do: ($) =>
      seq(
        optional($._standard_separator),
        kw($, 'do'),
        $._keyword_boundary,
        // Operators after DO remain inside the loop body.
        choice(
          field('body', $._statement),
          $._missing_for_body,
        ),
      ),

    // The set of FOR /F. Without USEBACKQ a set that is one `'...'` is a
    // command and one `"..."` is a string; with it the command is `` `...` ``,
    // `'...'` is a string and `"..."` is a file name. Any other set is a list
    // of file names, as in a plain FOR. The scanner checks that the quote
    // reaches the closing parenthesis before it starts one of these forms.
    _for_f_plain_set: ($) => forFSet($, $._for_f_plain_items),
    _for_f_backq_set: ($) => forFSet($, $._for_f_backq_items),
    // The line breaks around the quoted form (`in (` and `)` on lines of their
    // own) are read by the scanner before the opening mark; those after it are
    // taken here.
    _for_f_plain_items: ($) =>
      choice(
        seq(alias($._for_command_sq, $.for_command), repeat($._newline)),
        seq(alias($._for_plain_string, $.for_string), repeat($._newline)),
        $._for_files,
      ),
    _for_f_backq_items: ($) =>
      choice(
        seq(alias($._for_command_bq, $.for_command), repeat($._newline)),
        seq(alias($._for_backq_string, $.for_string), repeat($._newline)),
        seq(alias($._for_backq_file, $.for_file_name), repeat($._newline)),
        $._for_files,
      ),
    // The command may be empty: `in ('')`.
    _for_command_sq: ($) =>
      seq(
        $._fq_open_sq,
        optional(field('command', $._fq_statement)),
        $._fq_close,
      ),
    _for_command_bq: ($) =>
      seq(
        $._fq_open_bq,
        optional(field('command', $._fq_statement)),
        $._fq_close,
      ),
    _for_plain_string: ($) => seq($._fq_string_mark, $.string),
    _for_backq_file: ($) => seq($._fq_file_mark, $.string),
    // `'...'` with USEBACKQ is a string; its text keeps its spaces.
    _for_backq_string: ($) =>
      seq(
        $._fq_literal_open,
        repeat(
          choice(
            alias($._fq_literal_text, $.text),
            $._expansion,
            alias($._stray_sigil, $.text),
            alias($._delayed_literal, $.text),
          ),
        ),
        $._fq_close,
      ),

    // The command of a FOR /F set. Its operators and redirections are the
    // caret-escaped `^|`, `^&`, `^>` that stay in the set text, which the
    // inner command line sees without the caret.
    _fq_statement: ($) =>
      choice(
        alias($._fq_quiet_statement, $.quiet_statement),
        alias($._fq_command, $.command),
        alias($._fq_seq_list, $.seq_list),
        alias($._fq_or_list, $.or_list),
        alias($._fq_and_list, $.and_list),
        alias($._fq_pipeline, $.pipeline),
      ),
    _fq_quiet_statement: ($) =>
      prec.right(
        PREC.QUIET,
        seq(field('quiet', $.quiet), field('body', $._fq_statement)),
      ),
    _fq_seq_list: ($) =>
      prec.left(
        PREC.SEQ,
        seq(
          field('left', $._fq_statement),
          alias($._fq_amp, '&'),
          optional(field('right', $._fq_statement)),
        ),
      ),
    _fq_or_list: ($) =>
      prec.left(
        PREC.OR,
        seq(
          field('left', $._fq_statement),
          alias($._fq_or, '||'),
          field('right', $._fq_statement),
        ),
      ),
    _fq_and_list: ($) =>
      prec.left(
        PREC.AND,
        seq(
          field('left', $._fq_statement),
          alias($._fq_and, '&&'),
          field('right', $._fq_statement),
        ),
      ),
    _fq_pipeline: ($) =>
      prec.left(
        PREC.PIPE,
        seq(
          field('left', $._fq_statement),
          alias($._fq_pipe, '|'),
          field('right', $._fq_statement),
        ),
      ),
    _fq_command: ($) =>
      prec.right(
        PREC.COMMAND,
        seq(
          repeat($._fq_redirected),
          commandName(
            $,
            alias($._fq_name, $.command_name),
            $._fq_internal_name,
            $._fq_echo_name,
          ),
          repeat(
            choice(
              field('argument', alias($._fq_word, $.argument)),
              $._fq_redirected,
            ),
          ),
        ),
      ),
    _fq_redirected: ($) =>
      seq(
        field('redirect', choice(
          alias($._fq_redirect_file, $.redirect_file),
          alias($._fq_redirect_dup, $.redirect_dup),
        )),
        optional($._standard_separator),
      ),
    _fq_redirect_file: ($) =>
      seq(
        optional(
          field('source', alias($._fq_redir_source, $.file_descriptor)),
        ),
        field('operator', alias($._fq_redir_op, $.redirect_operator)),
        optional($._standard_separator),
        field('target', alias($._fq_word, $.argument)),
      ),
    _fq_redirect_dup: ($) =>
      seq(
        optional(
          field('source', alias($._fq_redir_source, $.file_descriptor)),
        ),
        field('operator', alias($._fq_dup_op, $.redirect_dup_operator)),
        $._redirect_dup_target,
      ),
    // The name ends at `,`, `;` and `=`, as outside a set. Its plain parts are
    // `text` nodes, also when there is only one.
    _fq_name: ($) =>
      seq(
        $._fq_name_fragment,
        repeat(seq($._fq_name_concat, $._fq_name_fragment)),
      ),
    _fq_name_fragment: ($) =>
      choice(alias($._fq_name_text, $.text), $._fq_special),
    _fq_internal_name: ($) => alias($._internal_name, $.text),
    _fq_echo_name: ($) => alias($._echo_name, $.text),
    _fq_word: ($) =>
      seq($._fq_fragment, repeat(seq($._fq_concat, $._fq_fragment))),
    _fq_fragment: ($) => choice(alias($._fq_text, $.text), $._fq_special),
    // `^^^|` leaves `^|` for the inner command line, where the bar is text, and
    // `^^^^` leaves `^^`, one caret. The scanner reads each as one escape. It
    // reads a caret that ends a line inside a word, and an escaped quote, too.
    _fq_special: ($) =>
      choice(
        $.string,
        $._escape_fragment,
        alias($._fq_escape, $.escape_sequence),
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
      ),

    // An absent controller or quiet-statement body retains only Tree-sitter's
    // anonymous MISSING command in the CST. The boundary markers are
    // implementation terminals.
    _missing_consequence: ($) =>
      seq(
        alias($.body_boundary, '_body_boundary'),
        alias($.body_boundary_again, '_body_boundary'),
        field('consequence', alias($._command_start, 'command')),
      ),
    _missing_alternative: ($) =>
      seq(
        alias($.body_boundary, '_body_boundary'),
        alias($.body_boundary_again, '_body_boundary'),
        field('alternative', alias($._command_start, 'command')),
      ),
    _missing_for_body: ($) =>
      seq(
        alias($.body_boundary, '_body_boundary'),
        alias($.body_boundary_again, '_body_boundary'),
        field('body', alias($._command_start, 'command')),
      ),
    _missing_quiet_body: ($) =>
      seq(
        alias($.body_boundary, '_body_boundary'),
        alias($.body_boundary_again, '_body_boundary'),
        field('body', alias($._command_start, 'command')),
      ),

    // FOR options. `/R [path]` and `/F [options]` each take one optional word.
    // `/D /R [path]`, pathless `/R /D`, and `/R path /D` are valid. Windows
    // rejects `/R /D path`: in that order the root cannot follow `/D`. No other
    // mixed switch set is valid. The optional argument cannot start with `/`,
    // which keeps an illegal second switch from becoming an `/F` option or an
    // ordinary `/R` path.
    // The argument may be quoted (`/f "tokens=2 delims=,"`) or caret-escaped and
    // unquoted (`/f tokens^=2-5^ delims^=.-_`).
    for_option: ($) =>
      choice(
        alias(opt('/l'), $.for_flag),
        seq(
          alias(opt('/d'), $.for_flag),
          optional(
            seq(
              $._required_standard_separator,
              alias(opt('/r'), $.for_flag),
              optional(
                seq(
                  $._required_standard_separator,
                  field('argument', alias($._for_arg, $.argument)),
                ),
              ),
            ),
          ),
        ),
        seq(
          alias(opt('/r'), $.for_flag),
          optional(
            seq(
              $._required_standard_separator,
              choice(
                alias(opt('/d'), $.for_flag),
                seq(
                  field('argument', alias($._for_arg, $.argument)),
                  optional(
                    seq(
                      $._required_standard_separator,
                      alias(opt('/d'), $.for_flag),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),

    _for_f_option: ($) =>
      seq(
        alias(opt('/f'), $.for_flag),
        optional(
          seq(
            $._required_standard_separator,
            field('argument', alias($._for_arg, $.argument)),
          ),
        ),
      ),

    _for_arg: ($) =>
      standardWordOf($, $._for_arg_lead, $._standard_fragment),
    _for_arg_lead: ($) =>
      choice(
        alias($._for_arg_text, $.text),
        $.string,
        $._escape_fragment,
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
        alias($._lparen, $.text),
        alias($._rparen, $.text),
      ),
    _for_arg_text: ($) =>
      token(/[^/,;= \t\r\n&|<>()^"%!][^,;= \t\r\n&|<>()^"%!]*/),

    _for_set_expansion: ($) => alias($._for_set_expansion_word, $.argument),
    _for_set_expansion_word: ($) =>
      seq($.variable, repeat(seq($._standard_concat, $._standard_fragment))),

    // Keep apostrophes and backticks in ordinary arguments. Their /F roles
    // depend on the complete option payload and the reconstructed whole set;
    // recognizing them here would invent quote syntax for plain FOR forms and
    // make unmatched delimiters recover as synthesized matches.
    for_set: ($) => $._for_files,
    _for_files: ($) =>
      repeat1(
        choice(
          alias($._standard_argument, $.argument),
          $._standard_separator,
          $._newline,
        ),
      ),

    // ---------------------------------------------------------------------
    // GOTO / CALL
    // ---------------------------------------------------------------------
    // GOTO label  /  GOTO :EOF. The target is the rest of the command up to a
    // cmd operator or redirection. The name of the label is its first word: a
    // blank, a colon, a plus sign or a standard separator ends it. cmd ignores
    // the text after the name, which stays in the CST as label text. cmd
    // removes redirections before interpreting that target, so preserve them
    // before the keyword and around the target.
    goto_statement: ($) =>
      prec.right(
        seq(
          repeat(redirected($)),
          statementName($, 'goto', $._goto_name),
          optional($._standard_separator),
          repeat(redirected($)),
          field('target', $.label_reference),
          repeat(redirected($)),
        ),
      ),

    // GOTO and CALL without a target. `(goto)` ends the current call frame,
    // `call` sets ERRORLEVEL to 1 and `(call )` sets it to 0.
    bare_goto: ($) =>
      prec.right(
        seq(
          repeat(redirected($)),
          statementName($, 'goto', $._goto_name),
          optional($._standard_separator),
          repeat(redirected($)),
        ),
      ),
    bare_call: ($) =>
      prec.right(
        seq(
          repeat(redirected($)),
          statementName($, 'call', $._call_name),
          repeat(redirected($)),
        ),
      ),

    label_reference: ($) =>
      choice(
        seq(
          optional($._label_reference_prefix),
          field('name', alias($._label_reference_name, $.label_name)),
          optional($._label_reference_ignored_tail),
        ),
        // A lookup delimiter inside quotes ends the name there.
        seq(
          optional($._label_reference_prefix),
          field('name', alias($._label_reference_quoted_prefix, $.label_name)),
          alias($._label_reference_quoted_tail, $.label_text),
          repeat(
            seq(
              repeat1(field('redirect', $._redirection)),
              alias($._label_reference_ignored_text, $.label_text),
            ),
          ),
        ),
        // Keep an empty or doubly-prefixed target, such as `goto ::name`, as a
        // target without inventing a resolvable label name.
        seq(
          $._label_reference_prefix,
          optional(
            seq(
              repeat(field('redirect', $._redirection)),
              alias($._label_reference_unnamed_text, $.label_text),
              repeat(
                seq(
                  repeat1(field('redirect', $._redirection)),
                  alias($._label_reference_ignored_text, $.label_text),
                ),
              ),
            ),
          ),
        ),
      ),
    // cmd skips one colon or plus sign.
    _label_reference_prefix: ($) =>
      seq(choice(':', '+'), optional(token.immediate(/[ \t]+/))),
    // One word: a leaf when it is plain text, else its parts in order.
    _label_reference_name: ($) =>
      choice(
        $._label_reference_text,
        $._label_reference_special,
        seq($._label_reference_head, $._label_reference_fragment),
      ),
    // The fragments before the last one, each with the join after it. The name
    // and the prefix of a split quoted span share it.
    _label_reference_head: ($) =>
      repeat1(seq($._label_reference_fragment, $._label_concat)),
    _label_reference_fragment: ($) =>
      choice(
        alias($._label_reference_text, $.text),
        $._label_reference_special,
      ),
    _label_reference_special: ($) =>
      choice(
        alias($._label_reference_quoted_name, $.string),
        $._label_name_special,
      ),
    _label_name_special: ($) =>
      choice(
        $._escape_fragment,
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
        alias($._lparen, $.text),
        alias($._rparen, $.text),
      ),
    // Quotes protect outer operators, but GOTO still stops lookup at its own
    // delimiters. A split quoted span keeps the name and ignored text separate.
    _label_reference_quoted_name: ($) =>
      seq('"', repeat($._label_reference_quoted_content), $._string_end),
    _label_reference_quoted_prefix: ($) =>
      seq(
        optional($._label_reference_head),
        alias($._label_reference_quoted_open, $.string),
      ),
    _label_reference_quoted_open: ($) =>
      seq('"', repeat($._label_reference_quoted_content)),
    _label_reference_quoted_content: ($) =>
      choice(
        token.immediate(/[^ \t\r\n":+;,=%!]+/),
        $._expansion,
        $._string_sigil,
      ),
    _label_reference_quoted_tail: ($) =>
      seq(
        token.immediate(/[ \t:+;,=]/),
        repeat($._string_part),
        $._string_end,
        repeat($._label_reference_ignored_word),
      ),
    _label_reference_text: ($) =>
      token(/[^ \t\r\n:^+;,=&|<>()%!"]+/),
    // The text after a colon that has no name, as in `goto ::name`.
    _label_reference_unnamed_text: ($) =>
      seq(
        choice(
          token(/[:+][^ \t\r\n,;=&|<>)^"%!]*/),
          token(/[,;=]/),
        ),
        repeat($._label_reference_ignored_word),
      ),
    // Redirections are siblings of the name and of each piece of ignored text,
    // so no node covers removed source.
    _label_reference_ignored_tail: ($) =>
      seq(
        repeat(field('redirect', $._redirection)),
        alias($._label_reference_ignored_text, $.label_text),
        repeat(
          seq(
            repeat1(field('redirect', $._redirection)),
            alias($._label_reference_ignored_text, $.label_text),
          ),
        ),
      ),
    _label_reference_ignored_text: ($) =>
      repeat1($._label_reference_ignored_word),
    // cmd expands the references in ignored text, so they keep their nodes.
    // With no block open, a `)` is ordinary ignored text.
    _label_reference_ignored_word: ($) =>
      choice(
        $._label_ignored_plain,
        token(/[,;=]/),
        $.string,
        $._escape_fragment,
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        $._stray_sigil,
        $._delayed_literal,
        $._rparen,
      ),
    _label_ignored_plain: ($) => token(/[^ \t\r\n,;=&|<>)^"%!]+/),

    // CALL :label args  /  CALL file args  /  CALL command. Redirections may
    // precede the keyword or appear anywhere in the argument tail (e.g.
    // `>log call "%~f0" <input %*`). Fork (fork.17): the target of `call
    // :label` is a `label_reference`, as for GOTO, so a subroutine call
    // resolves like a jump. Without the colon the target is a file or command.
    call_statement: ($) =>
      prec.right(
        seq(
          repeat(redirected($)),
          statementName($, 'call', $._call_name),
          repeat(redirected($)),
          field(
            'target',
            choice($.argument, alias($._call_label_reference, $.label_reference)),
          ),
          repeat(
            choice(
              field('argument', $.argument),
              redirected($),
            ),
          ),
        ),
      ),

    // The label of `call :label`: the first word after the colon. The words
    // after it are arguments of the subroutine. A second colon or a plus sign
    // ends the name, and cmd ignores the rest of that word.
    _call_label_reference: ($) =>
      seq(
        alias($._call_label_colon, ':'),
        field('name', alias($._call_label_name, $.label_name)),
        optional(alias($._call_label_tail, $.label_text)),
      ),
    _call_label_name: ($) =>
      nameOf(
        $,
        $._label_reference_text,
        $._label_name_special,
        $._label_concat,
        choice(
          alias($._label_reference_text, $.text),
          $._label_name_special,
        ),
      ),
    _call_label_tail: ($) =>
      wordOf(
        $,
        $._call_label_rest,
        choice(
          $._label_ignored_plain,
          $.string,
          $._expansion,
          $._stray_sigil,
          $._delayed_literal,
        ),
      ),

    // ---------------------------------------------------------------------
    // SET family
    // ---------------------------------------------------------------------
    set_statement: ($) =>
      prec.right(
        seq(
          repeat(redirected($)),
          statementName($, 'set', $._set_command_name),
          // Redirections before the payload remain statement children. Once a
          // SET branch starts, that branch keeps later redirections in source
          // order with the surrounding payload fragments.
          optional(
            choice(
              $._set_payload,
              seq(
                repeat1(field('redirect', $._redirection)),
                $._set_payload,
              ),
            ),
          ),
          // Keep terminal redirections on the statement, matching the existing
          // CST. Branch rules consume a redirection only when more payload
          // follows it.
          repeat(field('redirect', $._redirection)),
        ),
      ),
    _set_payload: ($) =>
      choice(
        $.set_prompt,
        $.set_arith,
        $.set_assignment,
        $.set_quoted,
        $.set_display,
      ),

    // SET name=value  (the value is the rest of the logical line)
    set_assignment: ($) =>
      seq(
        $._set_binding,
        $._set_binding_operator,
        optional(field('value', alias($._set_unquoted_value, $.argument))),
        repeat(
          seq(
            repeat1(field('redirect', $._redirection)),
            field('value', alias($._set_unquoted_value, $.argument)),
          ),
        ),
      ),
    // SET /P [name]=prompt. The name may be empty (the `<nul set /p=text` trick
    // for printing without a trailing newline). cmd also accepts the prompt in
    // the quoted `"name=prompt"` form (so the prompt can hold spaces, e.g.
    // `set /p "answer=Enter choice: "`); the quoted span runs first-quote to
    // last-quote like SET "x=y", so model that branch like set_quoted.
    set_prompt: ($) =>
      prec.right(
        seq(
          alias(opt('/p'), $.set_flag),
          repeat(field('redirect', $._redirection)),
          $._set_prompt_body,
        ),
      ),
    _set_prompt_body: ($) =>
      choice(
        seq(
          optional($._set_binding),
          $._set_binding_operator,
          optional(field('prompt', alias($._set_unquoted_value, $.argument))),
          repeat(
            seq(
              repeat1(field('redirect', $._redirection)),
              field('prompt', alias($._set_unquoted_value, $.argument)),
            ),
          ),
        ),
        seq(
          $._set_string_start,
          optional(
            field('name', alias($._set_quoted_name, $.variable_name)),
          ),
          repeat(
            seq(
              $._set_name_redirect,
              field('redirect', $._redirection),
              optional(
                field('name', alias($._set_quoted_name_tail, $.variable_name)),
              ),
            ),
          ),
          $._set_binding_operator,
          optional(field('prompt', alias($._set_quoted_value, $.argument))),
          repeat(
            seq(
              repeat1(field('redirect', $._redirection)),
              optional(field('prompt', alias($._set_quoted_value, $.argument))),
            ),
          ),
          $._set_string_end,
          optional($._set_ignored_tail),
        ),
      ),
    // Unquoted values retain all surviving horizontal whitespace. Redirections
    // split the payload into contiguous fields without removing their gaps.
    _set_unquoted_value: ($) =>
      prec.right(
        1,
        repeat1(
          choice(
            $._fragment,
            alias($._set_unquoted_space, $.text),
            $._macro_line_break,
          ),
        ),
      ),
    // A `%\n%` reference at the end of a line holds an escaped line feed in
    // the common macro idiom. Its expansion continues the SET value on the
    // next physical line, so multi-line macro definitions stay one value.
    _macro_line_break: ($) =>
      seq(alias($._macro_newline_reference, $.variable), $._macro_newline),
    _macro_newline_reference: ($) =>
      seq(
        $._macro_newline_variable,
        alias($._ref_delim, '%'),
        field('name', alias($._ref_name, $.variable_name)),
        alias($._ref_delim, '%'),
      ),

    // SET /A expression. Keep the arithmetic language opaque, but require at
    // least one expression. cmd rejects an empty payload after redirections are
    // removed.
    set_arith: ($) =>
      seq(
        alias(opt('/a'), $.set_flag),
        repeat1(
          choice(
            field('expression', $.argument),
            seq(
              repeat1(field('redirect', $._redirection)),
              field('expression', $.argument),
            ),
          ),
        ),
      ),
    // SET "name=value". Keep the binding fields visible instead of hiding the
    // assignment in a generic string. Earlier quotes remain name or value text.
    // The SET-specific terminator leaves the final quote as the wrapper close.
    // A caret-escaped opening quote is a literal during outer tokenization.
    // Keep that SET payload as ordinary fragments so operators, redirections,
    // and expansions retain their outer syntax roles.
    set_quoted: ($) =>
      choice(
        seq(
          $._set_string_start,
          optional(field('name', alias($._set_quoted_name, $.variable_name))),
          repeat(
            seq(
              $._set_name_redirect,
              field('redirect', $._redirection),
              optional(
                field('name', alias($._set_quoted_name_tail, $.variable_name)),
              ),
            ),
          ),
          $._set_binding_operator,
          optional(field('value', alias($._set_quoted_value, $.argument))),
          repeat(
            seq(
              repeat1(field('redirect', $._redirection)),
              optional(field('value', alias($._set_quoted_value, $.argument))),
            ),
          ),
          $._set_string_end,
          optional($._set_ignored_tail),
        ),
        seq(
          alias('^"', $.escape_sequence),
          repeat(
            choice(
              $._fragment,
              alias($._delayed_quote_text, $.text),
              seq(
                repeat1(field('redirect', $._redirection)),
                choice($._fragment, alias($._delayed_quote_text, $.text)),
              ),
            ),
          ),
        ),
      ),
    _set_quoted_value: ($) =>
      prec.right(
        1,
        repeat1(
          choice(
            alias($._set_value_text, $.text),
            $._expansion,
            alias($._string_sigil, $.text),
            alias($._set_inner_quote, $.text),
          ),
        ),
      ),
    _set_ignored_tail: ($) =>
      repeat1(
        choice(
          field(
            'ignored',
            alias($._set_ignored_suffix, $.set_ignored_suffix),
          ),
          seq(
            repeat1(field('redirect', $._redirection)),
            field(
              'ignored',
              alias($._set_ignored_suffix, $.set_ignored_suffix),
            ),
          ),
        ),
      ),
    // SET  /  SET prefix  (display). Redirections can split an unquoted query;
    // retain each surviving segment so tools can reconstruct the cmd input.
    // The quoted spelling keeps the same last-quote wrapper rule as an
    // assignment, and cmd strips that wrapper before taking the display path.
    set_display: ($) =>
      choice(
        seq(
          alias($._set_name, $.variable_name),
          repeat(
            seq(
              repeat1(field('redirect', $._redirection)),
              alias($._set_name_continuation, $.variable_name),
            ),
          ),
        ),
        seq(
          $._set_string_start,
          optional(alias($._set_quoted_name, $.variable_name)),
          repeat(
            seq(
              $._set_name_redirect,
              field('redirect', $._redirection),
              optional(alias($._set_quoted_name_tail, $.variable_name)),
            ),
          ),
          $._set_string_end,
          optional($._set_ignored_tail),
        ),
      ),

    // Inner quotes remain name text and toggle protection of outer operators.
    // Active redirects split the name into contiguous segments. A continuation
    // keeps leading spaces because they survive removal of the redirect.
    _set_quoted_name: ($) => quotedSetName($, $._set_quoted_name_text),
    _set_quoted_name_tail: ($) => quotedSetName($, $._set_quoted_name_tail_text),
    _set_quoted_name_special: ($) =>
      choice(
        $._expansion,
        alias($._string_sigil, $.text),
        alias($._set_inner_quote, $.text),
      ),

    // Redirections are removed before SET interprets its payload. Keep each
    // surviving name segment in a separate source-contiguous `variable_name`,
    // with the redirect as a sibling between them. The assignment form also
    // permits a final redirect immediately before `=`. The zero-width end
    // token verifies that the next byte really is `=`, so a
    // display's terminal redirect is not recovered as an assignment with a
    // missing delimiter.
    _set_binding: ($) =>
      seq(
        field('name', alias($._set_name, $.variable_name)),
        repeat(
          seq(
            repeat1(field('redirect', $._redirection)),
            choice(
              field('name', alias($._set_name_continuation, $.variable_name)),
              $._set_binding_end,
            ),
          ),
        ),
      ),

    // A SET variable name stops at `=` and may contain expansions (for example
    // `%~1r` or `_nt!nt!`) and internal spaces. Keep expansions as children of
    // `variable_name` so a static analyzer can recover the computed binding.
    // A leading plain-text fragment is non-space, which prevents the separator
    // after SET from becoming part of the name. Text after a special fragment
    // may begin with whitespace so the complete name range reaches `=`. `/a`
    // and `/p` still win their slot through token precedence.
    _set_name: ($) => setName($, $._set_name_text),
    _set_name_continuation: ($) => setName($, $._set_name_tail_text),
    _set_name_special: ($) =>
      choice(
        $._set_name_escape_fragment,
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
        alias($._lparen, $.text),
        alias($._rparen, $.text),
      ),
    _set_name_fragment: ($) =>
      choice(
        alias($._set_name_tail_text, $.text),
        $._set_name_special,
        alias($._set_name_string, $.string),
      ),
    // A quote inside an unquoted name is part of the name. Unlike the wrapper
    // after SET, it does not strip either quote. Keep '=' for the binding.
    _set_name_string: ($) =>
      seq(
        '"',
        repeat(choice(token.immediate(/[^"%!\r\n=]+/), $._expansion, $._string_sigil)),
        $._string_end,
      ),
    _set_binding_operator: ($) =>
      choice('=', alias($._set_escaped_equals, $.escape_sequence)),
    // An active escaped equals sign belongs to the binding delimiter. Other
    // escapes keep the same nodes as ordinary argument fragments.
    _set_name_escape_fragment: ($) =>
      choice(
        seq(
          alias($._text_escape, $.escape_sequence),
          optional(alias($._escaped_redirect_digit, $.text)),
        ),
        alias($._set_name_escape_sequence, $.escape_sequence),
      ),
    _set_name_escape_sequence: ($) =>
      token(choice(/\^[^\r\n%!=]/, /\^\r?\n(?:[^\r\n%!=]|\r?\n)/)),
    _set_name_text: ($) =>
      token(/[^ \t\r\n&|<>()^"%!=][^\r\n&|<>()^"%!=]*/),
    // Once a special fragment has established that this is a compound name,
    // adjacent text may begin with whitespace. Keeping this token immediate
    // prevents trailing name whitespace before `=` from being consumed as an
    // extra and lost from the `variable_name` range.
    _set_name_tail_text: ($) =>
      token.immediate(/[^\r\n&|<>()^"%!=]+/),

    // ---------------------------------------------------------------------
    // Redirections
    // ---------------------------------------------------------------------
    _redirection: ($) => choice($.redirect_file, $.redirect_dup),

    // `>`, `>>`, `<`, with an optional immediately-preceding source fd digit.
    // The external source token only matches a digit whose next byte is the
    // operator. The immediate operator branch then preserves that adjacency.
    redirect_file: ($) =>
      choice(
        seq(
          field(
            'source',
            alias($._redirect_source, $.file_descriptor),
          ),
          field(
            'operator',
            alias(token.immediate(/>>|>|</), $.redirect_operator),
          ),
          $._redirect_file_target,
        ),
        seq(
          field('operator', $.redirect_operator),
          $._redirect_file_target,
        ),
      ),
    redirect_operator: ($) => token(/>>|>|</),
    _redirect_file_target: ($) =>
      seq(
        optional($._standard_separator),
        field('target', alias($._redirect_argument, $.argument)),
      ),
    _redirect_argument: ($) =>
      seq(
        $._redirect_fragment,
        repeat(seq($._redirect_concat, $._redirect_fragment)),
      ),
    _redirect_fragment: ($) =>
      choice($._standard_fragment, alias($._delayed_quote_text, $.text)),

    // Handle duplication: `2>&1`, `>&2`, `<&3`. cmd skips its standard
    // separators before the target, but this parser phase does not treat a
    // caret-newline as such a separator. Keep both the spacing and target
    // immediate so a caret escape cannot bridge that boundary.
    redirect_dup: ($) =>
      choice(
        seq(
          field(
            'source',
            alias($._redirect_source, $.file_descriptor),
          ),
          field(
            'operator',
            alias(token.immediate(/[<>]&/), $.redirect_dup_operator),
          ),
          $._redirect_dup_target,
        ),
        seq(
          field('operator', $.redirect_dup_operator),
          $._redirect_dup_target,
        ),
      ),
    _redirect_dup_target: ($) =>
      seq(
        optional($._redirect_dup_spacing),
        field('target', $._redirect_dup_valid_target),
      ),
    _redirect_dup_valid_target: ($) =>
      choice(
        alias(token.immediate(/[0-9]/), $.file_descriptor),
        immediateExpansion($),
      ),
    _redirect_dup_spacing: ($) => token.immediate(/[ \t,;=]+/),
    redirect_dup_operator: ($) => token(/[<>]&/),
    file_descriptor: ($) => token.immediate(/[0-9]/),

    // ---------------------------------------------------------------------
    // Words: command names and arguments are runs of adjacent fragments.
    // ---------------------------------------------------------------------
    command_name: ($) =>
      nameOf(
        $,
        $._command_word,
        $._command_special,
        $._standard_concat,
        $._standard_fragment,
      ),

    // The first fragment of a command name may not begin with `@` (quiet) or
    // `:` (label). A lone `%`/`!` sigil can also lead a name: cmd happily parses
    // `! echo ...` as a command named `!` (it fails at runtime — a common
    // debug-disable trick), and `%`/`!` only form an expansion when they pair up.
    _command_word: ($) =>
      choice(
        $._cmd_path,
        $._cmd_punct_lead,
        $._cmd_text,
        $._program_name,
      ),
    _command_special: ($) =>
      choice(
        $.string,
        $._escape_fragment,
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
      ),
    // Preserve dotted executable names and explicit paths as one command-name
    // token. This keeps names such as `if.exe` from being mistaken for an
    // internal command when `_cmd_text` stops at cmd's keyword delimiters.
    _cmd_path: ($) =>
      token(
        prec(
          1,
          choice(
            /[^ \t\r\n&|<>()^"%!@:,/;=\[\]\\][^ \t\r\n&|<>()^"%!:,/;=\[\]\\]*[.\\][^ \t\r\n&|<>()^"%!,;=]*/,
            /\.{1,2}[\\/][^ \t\r\n&|<>()^"%!,;=]*/,
            /\\\\[^ \t\r\n&|<>()^"%!,;=]*/,
          ),
        ),
      ),
    // A generic command may itself begin with one of cmd's internal-command
    // delimiters. Keep that fallback without letting the same token swallow a
    // delimiter after a recognized keyword such as `set/a`.
    _cmd_punct_lead: ($) =>
      token(/[.,/;=\[\]\\][^ \t\r\n&|<>()^"%!,;=]*/),
    // cmd ends an internal-command name at `:.\,/;=[]`, so `goto:eof` is
    // `goto` + `:eof` and `set/a` is `set` + `/a`. Explicit paths and dotted
    // executable names are handled by `_cmd_path`, while a leading drive letter
    // remains one `_cmd_text` token. The scanner reads any other program name
    // that holds one of these signs.
    _cmd_text: ($) =>
      token(
        choice(
          /[A-Za-z]:[^ \t\r\n&|<>()^"%!,;=]*/,
          /[^ \t\r\n&|<>()^"%!@:,./;=\[\]\\][^ \t\r\n&|<>()^"%!:,./;=\[\]\\]*/,
        ),
      ),

    // `=` remains a word boundary in the scanner so IF `a==b` and SET
    // `name=value` can recognize their delimiters. In an ordinary argument,
    // however, an immediately-adjacent `=` continues the current word. The
    // immediate branch joins it without changing the scanner's global rule.
    argument: ($) =>
      seq(
        $._fragment,
        repeat(
          choice(
            seq($._concat, $._fragment),
            alias($._argument_equals_text, $.text),
          ),
        ),
      ),

    // cmd skips `,`, `;`, and `=` when fetching tokens at grammar
    // boundaries. This word form is used only in those slots. The ordinary
    // `argument` rule keeps the same punctuation literal in command tails.
    _standard_argument: ($) => standardWordOf($, $._standard_fragment),
    _standard_fragment: ($) =>
      choice(
        alias($._standard_text, $.text),
        $.string,
        $._escape_fragment,
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
        alias($._lparen, $.text),
        alias($._rparen, $.text),
      ),
    _standard_text: ($) => token(/[^ \t\r\n&|<>()^"%!,;=]+/),

    // ParseIf and ParseFor compare these spellings against a complete fetched
    // token. Consume the source delimiter explicitly so a short option or
    // operator token cannot match the prefix of a longer word. Immediate
    // lexical precedence keeps horizontal-space extras from hiding it.
    _required_standard_separator: ($) =>
      token.immediate(prec(3, /[ \t,;=]+/)),
    _required_if_operator_separator: ($) =>
      token.immediate(prec(3, /[ \t,;][ \t,;=]*/)),

    // These stay hidden in the CST, like spaces in the same parser slots. A
    // token covers the full run, including interleaved horizontal spaces,
    // so an optional separator does not make following CST fields repeatable.
    // Lexical precedence keeps a leading run out of `_cmd_punct_lead`.
    _standard_separator: ($) =>
      token(prec(2, /[,;=](?:[ \t]*[,;=])*/)),
    _if_comparison_separator: ($) =>
      token(prec(2, /[,;](?:[ \t]*[,;])*/)),

    _fragment: ($) =>
      choice(
        $.text,
        $.string,
        $._escape_fragment,
        // A lone caret escaping a following `%`/`!` expansion (`echo ^%PATH^%`).
        alias($._caret_escape, $.escape_sequence),
        $._expansion,
        // A `%` or `!` that is not part of an expansion is literal text.
        alias($._stray_sigil, $.text),
        alias($._delayed_literal, $.text),
        // Literal parentheses in argument position (the scanner only emits
        // these where a block cannot begin), e.g. `echo (text)`.
        alias($._lparen, $.text),
        alias($._rparen, $.text),
      ),

    text: ($) => $._argument_text,
    _stray_sigil: ($) => token(/[%!]/),

    // A caret escapes the single following character. When that character is
    // a newline, cmd discards it and forces the first character of the next
    // physical line to be literal. Keep `^X` and `^\nX` as source-visible
    // escape nodes. Do not consume `%`/`!` here: percent expansion precedes
    // caret handling, and delayed expansion follows it, so `_caret_escape`
    // keeps the caret separate from the expansion node in those cases.
    // A following digit does not start a descriptor after escaped ordinary
    // text. Escaped separators and quotes keep their descriptor boundary.
    _escape_fragment: ($) =>
      choice(
        seq(
          alias($._text_escape, $.escape_sequence),
          optional(alias($._escaped_redirect_digit, $.text)),
        ),
        $.escape_sequence,
      ),
    _text_escape: ($) =>
      token(
        prec(
          1,
          choice(
            /\^[^ \t\r\n,;=()&|"%!]/,
            /\^\r?\n[^ \t\r\n,;=()&|"%!]/,
          ),
        ),
      ),

    escape_sequence: ($) =>
      token(
        choice(
          /\^[^\r\n%!]/,
          /\^\r?\n(?:[^\r\n%!]|\r?\n)/,
        ),
      ),

    // cmd does not strip quotes; they only group, and `%VAR%`/`!VAR!` still
    // expand inside them, so the interior is sub-noded: literal text interleaved
    // with the same expansion forms used elsewhere. A quoted `%PATH%` is a real
    // `variable` node, while the surrounding literal text stays hidden (the
    // `string` node covers it). The terminator is the external `_string_end`:
    // the scanner consumes the closing `"`, or matches zero-width at end of line
    // / end of input so an unterminated quote still closes (cmd runs it to EOL).
    // Using an explicit terminator instead of an optional `"` avoids a lone `"`
    // parsing as a degenerate empty string, which would let `"%PATH%"` split
    // into two empty strings around a bare expansion. The literal-text and lone
    // `%`/`!` sigil tokens are `token.immediate` so interior spaces stay part of
    // the string rather than being skipped as whitespace extras.
    string: ($) => seq('"', repeat($._string_part), $._string_end),
    _string_part: ($) =>
      choice($._string_text, $._expansion, $._string_sigil),
    _string_text: ($) => token.immediate(/[^"%!\r\n]+/),
    _string_sigil: ($) => choice(token.immediate(/[%!]/), alias($._delayed_literal, $.text)),

    // ---------------------------------------------------------------------
    // Expansions (each is a single token; see header note)
    // ---------------------------------------------------------------------
    _expansion: ($) =>
      choice(
        $.variable,
        $.delayed_variable,
        $.parameter,
        $.all_arguments,
        $.parameter_tilde,
        $.loop_variable,
        alias($._loop_variable_modified, $.loop_variable),
        $.percent_literal,
      ),

    // %NAME%, %NAME:a=b% (substitution) and %NAME:~1,3% (substring). The name
    // runs up to the first colon that opens one of the two operations, or to
    // the closing percent sign. The scanner emits the parts; a reference it did
    // not split stays one `variable` token without children.
    variable: ($) => choice($._variable_split, $._variable_token),
    _variable_token: ($) => token(VARIABLE_TOKEN),
    _variable_split: ($) =>
      seq(
        $._ref_start,
        alias($._ref_delim, '%'),
        field('name', alias($._ref_name_parts, $.variable_name)),
        optional(field('operation', $._reference_operation)),
        alias($._ref_delim, '%'),
      ),
    // !NAME!, !NAME:a=b! and !NAME:~1,3! take the same shapes. Outside a SET
    // value, a reference whose text holds a quote is not split.
    delayed_variable: ($) =>
      choice($._delayed_split, $._delayed_variable_whole),
    _delayed_split: ($) =>
      seq(
        alias($._delayed_start, '!'),
        field('name', alias($._ref_name_parts, $.variable_name)),
        optional(field('operation', $._reference_operation)),
        alias($._ref_delim, '!'),
      ),
    // Percent expansion runs before delayed expansion, so the text of a
    // delayed reference can hold percent references: `!s:~%i%,1!`. The scanner
    // plans each of them inside the part that holds it.
    _nested_reference: ($) =>
      choice($.variable, $.parameter, $.parameter_tilde),
    _ref_name_parts: ($) => referencePart($, $._ref_name),
    _ref_part_a_parts: ($) => referencePart($, $._ref_part_a),
    _ref_part_b_parts: ($) => referencePart($, $._ref_part_b),
    _reference_operation: ($) =>
      choice($.variable_substitution, $.variable_substring),
    // `:pattern=replacement`; either part may be empty, and the pattern may
    // start with `*`. A colon with no `=` after it ends the name too: cmd
    // finds no replacement there, and the text is a pattern alone.
    variable_substitution: ($) =>
      seq(
        alias($._ref_mod, ':'),
        optional(
          field('pattern', alias($._ref_part_a_parts, $.substitution_pattern)),
        ),
        optional(
          seq(
            alias($._ref_sep, '='),
            optional(
              field(
                'replacement',
                alias($._ref_part_b_parts, $.substitution_replacement),
              ),
            ),
          ),
        ),
      ),
    // `:~offset` or `:~offset,length`; both may be negative.
    variable_substring: ($) =>
      seq(
        alias($._ref_mod_substring, ':~'),
        optional(field('offset', alias($._ref_part_a_parts, $.substring_offset))),
        optional(
          seq(
            alias($._ref_sep, ','),
            optional(
              field('length', alias($._ref_part_b_parts, $.substring_length)),
            ),
          ),
        ),
      ),
    // !NAME! is external so active outer operators cannot be swallowed by a
    // delayed reference. Recognition remains independent of runtime enablement.

    // %0..%9 positional parameters and %~dp0 style modified parameters. Both
    // carry the parameter number as a `parameter_number` child.
    parameter: ($) => choice($._parameter_split, $._parameter_token),
    _parameter_token: ($) => token(/%[0-9]/),
    _parameter_split: ($) =>
      seq(
        $._ref_start,
        alias($._ref_delim, '%'),
        field('number', alias($._ref_number, $.parameter_number)),
      ),
    // %* all command-line arguments.
    all_arguments: ($) => token(/%\*/),
    // %~modifiers[$ENV:]N argument modifiers, e.g. %~dp0, %~$PATH:1.
    parameter_tilde: ($) =>
      choice($._parameter_tilde_split, $._parameter_tilde_token),
    _parameter_tilde_token: ($) => token(PARAMETER_TILDE_TOKEN),
    _parameter_tilde_split: ($) =>
      seq(
        $._ref_start,
        alias($._ref_delim, '%'),
        field('modifiers', alias($._ref_mod, $.parameter_modifiers)),
        optional(field('search', alias($._ref_path, $.parameter_search))),
        field('number', alias($._ref_number, $.parameter_number)),
      ),
    // The unmodified token is shared by references and declarations. The
    // binder position aliases it to `loop_variable_declaration`, while the
    // modified form is reachable only through `_expansion` as a reference.
    _loop_variable_declaration: ($) =>
      choice(
        alias($.loop_variable, $.loop_variable_declaration),
        alias($._loop_variable_sign, $.loop_variable_declaration),
      ),
    loop_variable: ($) => token(new RegExp('%%' + FOR_VAR)),
    _loop_variable_sign: ($) => token(new RegExp('%%' + FOR_VAR_SIGN)),
    _loop_variable_modified: ($) =>
      token(
        choice(
          new RegExp('%%~' + FOR_VAR),
          new RegExp('%%~' + TILDE_MODS + FOR_VAR_MODIFIED),
          new RegExp('%%~' + TILDE_MODS + PATH_SEARCH_REQUIRED + FOR_VAR),
        ),
      ),
    // %% literal percent sign.
    percent_literal: ($) => token(/%%/),

    // ---------------------------------------------------------------------
    // Labels and comments
    // ---------------------------------------------------------------------
    label: ($) =>
      prec.dynamic(
        1,
        prec(
          2,
          seq(
            labelQuietPrefix($),
            token(/:/),
            optional($._label_leading_space),
            field('name', alias($._label_name, $.label_name)),
            optional(alias($._label_tail, $.label_text)),
          ),
        ),
      ),
    // The scanner reads the name. It ends at a blank, as in a GOTO target:
    // `:sub  what it does` defines `sub`, and cmd ignores the rest of the line.
    _label_tail: ($) => token(/[^ \t\r\n][^\r\n]*/),

    // Keep the body opaque. Expansion-shaped text inside REM is comment text,
    // not an expansion that tooling should treat as live code.
    rem_comment: ($) =>
      seq(
        repeat(redirected($)),
        alias($._rem, $.keyword),
        optional(alias($._rem_text, $.comment_text)),
      ),
    // Leading redirections are parsed but never performed: cmd ignores the
    // whole line. Hybrid scripts rely on this for headers such as `<# :` and
    // `<!-- :`, which open a comment in the other language.
    colon_comment: ($) =>
      prec(
        1,
        seq(
          repeat(redirected($)),
          choice(
            seq(token(/::/), optional(alias($._line_text, $.comment_text))),
            // A colon at command position consumes the rest of that physical
            // line. At top level, the higher-precedence `label` rule wins for
            // a valid label definition.
            seq(token(/:/), optional(alias($._line_text, $.comment_text))),
          ),
        ),
      ),
    // With no block open, cmd ignores a command line that starts with `)`
    // followed by more text, such as a stray `) else (` line.
    // A `)` alone on its line with no block open: cmd ignores it as well.
    empty_paren_comment: ($) => alias($._lone_rparen, ')'),
    paren_comment: ($) =>
      seq(alias($._stray_rparen, ')'), alias($._line_text, $.comment_text)),
    _line_text: ($) => token(/[^\r\n]+/),
  },
});
