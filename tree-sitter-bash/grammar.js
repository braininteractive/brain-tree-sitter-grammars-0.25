/**
 * @file Bash grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const SPECIAL_CHARACTERS = [
  '\'', '"',
  '<', '>',
  '{', '}',
  '\\[', '\\]',
  '(', ')',
  '`', '$',
  '|', '&', ';',
  '\\',
  '\\s',
];

// Fork addition: an extglob group without nesting, `@(a|b)`, `!(*.txt)`, `+([0-9])`.
const EXTGLOB_GROUP = /[?*+@!]\([^()\s'"`$;&<>]*\)/;

// Fork change (fork.15): a backslash escapes any character of a word but a line
// break, a blank included (`\ `); upstream escaped non-blank characters, and a
// blank only inside a word.
const ESCAPED_CHARACTER = /\\[^\r\n]/;

// Fork change (fork.15): a newline ends the statement before it. `\n` is also whitespace that
// may precede any token, so without lexical precedence the lexer reads on from it into the next
// line: a `\`-escaped word there became one word with it (`\n\rm`), and assignments alone took
// the next line's first word for their command (`a=1 b=2`, newline, `cmd`).
const NEWLINE = token(prec(1, /\n/));

const PREC = {
  UPDATE: 0,
  ASSIGN: 1,
  TERNARY: 2,
  LOGICAL_OR: 3,
  LOGICAL_AND: 4,
  // Fork addition (fork.15): `!` in a test negates a whole comparison
  // (`[[ ! $a =~ x ]]`), and binds tighter than `&&` / `||`.
  TEST_NOT: 5,
  BITWISE_OR: 6,
  BITWISE_XOR: 7,
  BITWISE_AND: 8,
  EQUALITY: 9,
  COMPARE: 10,
  TEST: 11,
  UNARY: 12,
  SHIFT: 13,
  ADD: 14,
  MULTIPLY: 15,
  EXPONENT: 16,
  NEGATE: 17,
  PREFIX: 18,
  POSTFIX: 19,
};

module.exports = grammar({
  name: 'bash',

  conflicts: $ => [
    // Fork addition (fork.15): a redirection after the arguments belongs to the
    // command when more arguments follow it, else to the statement.
    [$.command],
    [$._expression, $.command_name],
    [$._test_expression, $.command_name],
    [$.command, $.variable_assignments],
    [$.redirected_statement, $.command],
    [$.redirected_statement, $.command_substitution],
    [$.function_definition, $.command_name],
    [$.function_definition, $._time_name],
    [$._redirected_assignments, $.command],
    [$._redirected_assignments, $.list, $.command],
    [$.command, $._heredoc_pipeline_tail],
    [$._redirected_assignments, $._heredoc_pipeline_tail],
    [$._redirected_assignments, $.command, $._heredoc_pipeline_tail],
    [$._redirected_assignments, $.command, $.heredoc_redirect],
    [$.coproc_statement, $.command_name],
    [$._test_dynamic_binary_expression, $.command_name],
    [$._test_dynamic_unary_expression, $.command_name],
    [$._test_dynamic_binary_expression, $._test_dynamic_unary_expression, $.command_name],
    // Fork addition (fork.15): after `[`, special characters may be the
    // command name or an operand.
    [$._command_special_characters, $._special_characters],
  ],

  inline: $ => [
    $._statement,
    $._terminator,
    $._statement_terminator,
    $._literal,
    $._any_special_character,
    $._terminated_statement,
    $._terminated_or_closed_statement,
    $._closed_statement,
    $._test_dynamic_operand,
    $._primary_expression,
    $._simple_variable_name,
    $._multiline_variable_name,
    $._special_variable_name,
    $._c_word,
    $._statement_not_subshell,
    $._redirect,
  ],

  externals: $ => [
    $.heredoc_start,
    $.simple_heredoc_body,
    $._heredoc_body_beginning,
    $.heredoc_content,
    $.heredoc_end,
    $.file_descriptor,
    $._empty_value,
    $._concat,
    $.variable_name, // Variable name followed by an operator like '=' or '+='
    $.test_operator,
    $.regex,
    $._regex_no_slash,
    $._regex_no_space,
    $._expansion_word,
    $.extglob_pattern,
    $._bare_dollar,
    $._brace_start,
    $._immediate_double_hash,
    $._external_expansion_sym_hash,
    $._external_expansion_sym_bang,
    $._external_expansion_sym_equal,
    '}',
    ']',
    '<<',
    '<<-',
    NEWLINE,
    '(',
    'esac',
    $.__error_recovery,
    // Fork addition: a line continuation the scanner reads itself, just before
    // the end of the input or where it ends a word (see `_concat`).
    $._line_continuation,
    // Fork addition (fork.14): `$(` and `(` when `$((` / `((` open a
    // substitution or subshell that starts with a subshell (`$((cmd) | x)`),
    // not an arithmetic expansion or command.
    $._dollar_paren_subshell,
    $._paren_subshell,
    // Fork change (fork.15): the text of a double-quoted string is scanned
    // externally, because blanks and newlines there are text, not separators
    // (`" ${a}"`: upstream folded the leading blank into the `${` token, and a
    // newline split the content).
    $.string_content,
    // A `$` in a string that starts no expansion (`"s/$/x/"`).
    $._string_dollar,
    // Fork addition (fork.15): a pipe or `&&` / `||` that ends the line while a
    // here-document is pending (see `heredoc_redirect`).
    $._heredoc_pipe_eol,
    $._heredoc_pipe_stderr_eol,
    $._heredoc_or_eol,
    $._heredoc_and_eol,
    $._heredoc_semicolon_eol,
    $._heredoc_background_eol,
    // Fork addition (fork.15): backtick substitutions (see `command_substitution`).
    $._backtick_open,
    $._backtick_close,
    $._dollar_backtick_open,
    $._backtick_quote,
    $.comment,
    $.word,
    // Fork addition (fork.20): the inside of a `${...}` that starts like no
    // parameter expansion (see `expansion`).
    $.opaque_expansion_body,
    // Fork addition (fork.21): the end of a statement whose here-document line
    // ended in `&` (see `asynchronous_command`).
    $._heredoc_background_end,
    // Fork addition (fork.21): a tilde-prefix that bash expands (see `_literal`).
    $.tilde_expansion,
    // Fork addition (fork.23): the text of an assignment value up to a `:` that
    // a tilde-prefix follows (see `_assignment_concatenation`).
    $._assignment_word,
  ],

  extras: $ => [
    $.comment,
    /\s/,
    /\\\r?\n/,
    $._line_continuation,
    // Fork change (fork.15): an escaped blank is a character of a word (`tr -d
    // \ `, `$a\ b`), not a separator: upstream skipped it as an extra, which
    // dropped the argument or split the word.
  ],

  supertypes: $ => [
    $._statement,
    $._expression,
    $._primary_expression,
  ],

  word: $ => $.word,

  rules: {
    program: $ => optional($._statements),

    // Fork change (fork.20): a statement that `&` ends is an
    // `asynchronous_command`; `;`, `;;` and a newline end the others.
    _statements: $ => prec(1, seq(
      repeat(choice(
        seq($._statement, $._statement_terminator),
        $.asynchronous_command,
      )),
      choice(
        seq($._statement, optional($._statement_terminator)),
        $.asynchronous_command,
      ),
    )),

    _terminated_statement: $ => repeat1(choice(
      seq($._statement, $._statement_terminator),
      $.asynchronous_command,
    )),

    // Fork addition (fork.20): bash runs a command that the control operator
    // `&` ends asynchronously, in the background ("asynchronous commands",
    // bash manual, Lists of Commands). The node holds what `&` ends: a simple
    // command, a pipeline, a whole `&&` / `||` list (`a && b &`), a compound
    // command or a subshell. Not a `_statement`: it ends a statement list.
    // Fork change (fork.21): when the `&` ends the line of a here-document
    // (`cat <<EOF &`), bash reads the body before the statement ends, so the
    // `&` stays where it is written, inside the `heredoc_redirect` (as `&&`,
    // `||` and `|` do there), and the statement ends after the body: the
    // scanner then gives a zero-width token in place of the `&`.
    asynchronous_command: $ => choice(
      seq(field('body', $._statement), '&'),
      seq(
        field('body', $._heredoc_background_any),
        $._heredoc_background_end,
      ),
    ),

    // Fork addition (fork.21): what such a `&` ends: a statement whose last
    // redirection is that here-document, or a pipeline, negation or `&&` /
    // `||` list that ends with one. Spelled out so that the zero-width token
    // is valid only after such a here-document (in every statement end it
    // cost 10 % more parse states).
    _heredoc_background_any: $ => choice(
      alias($._heredoc_background_statement, $.redirected_statement),
      alias($._heredoc_background_pipeline, $.pipeline),
      alias($._heredoc_background_negated, $.negated_command),
      alias($._heredoc_background_list, $.list),
    ),
    _heredoc_background_pipeline: $ => prec.right(seq(
      $._statement_not_pipeline,
      repeat(seq(choice('|', '|&'), $._statement_not_pipeline)),
      choice('|', '|&'),
      alias($._heredoc_background_statement, $.redirected_statement),
    )),
    _heredoc_background_negated: $ => prec.right(seq(
      '!',
      choice(
        alias($._heredoc_background_pipeline, $.pipeline),
        alias($._heredoc_background_statement, $.redirected_statement),
      ),
    )),
    _heredoc_background_list: $ => prec.left(-1, seq(
      $._statement,
      choice('&&', '||'),
      $._heredoc_background_any,
    )),

    // Fork addition (fork.21): a `redirected_statement` whose last redirection
    // is a here-document with `&` at the end of its line.
    _heredoc_background_statement: $ => prec.dynamic(-1, prec.right(-1, seq(
      field('body', choice(
        $.variable_assignment,
        $.variable_assignments,
        $.command,
        $.declaration_command,
        $.unset_command,
        $.test_command,
        $.for_statement,
        $.c_style_for_statement,
        $.while_statement,
        $.if_statement,
        $.case_statement,
        $.compound_statement,
        $.function_definition,
        $.coproc_statement,
        $.subshell,
      )),
      // Fork change (fork.24): `redirect` on each redirection (see `for_statement`).
      optional(seq(
        field('redirect', $.file_redirect),
        repeat(field('redirect', choice($.file_redirect, $.herestring_redirect))),
      )),
      field('redirect', alias($._heredoc_background_redirect, $.heredoc_redirect)),
    ))),

    _heredoc_background_redirect: $ => seq(
      field('descriptor', optional($.file_descriptor)),
      choice('<<', '<<-'),
      $.heredoc_start,
      optional(field('redirect', repeat1(choice($._redirect, $.heredoc_redirect)))),
      optional(alias($._heredoc_pipeline, $.pipeline)),
      field('operator', alias($._heredoc_background_eol, '&')),
      NEWLINE,
      choice($._heredoc_body, $._simple_heredoc_body),
    ),

    // Fork addition: like bash, a list may end without a terminator when its last
    // command is a compound command closed by a keyword or `)` / `}`, so that the
    // next keyword follows directly (`{ if a; then b; fi }`, `case ... esac done`,
    // `if ( a ) then`).
    _terminated_or_closed_statement: $ => choice(
      $._terminated_statement,
      seq(
        optional($._terminated_statement),
        $._closed_statement,
      ),
    ),

    _closed_statement: $ => choice(
      // Fork addition (fork.15): a list whose last command is closed
      // (`if a && { b; } then`).
      alias($._closed_list, $.list),
      $.if_statement,
      $.case_statement,
      $.for_statement,
      $.c_style_for_statement,
      $.while_statement,
      $.compound_statement,
      $.subshell,
    ),

    // Statements

    _statement: $ => choice(
      $._statement_not_subshell,
      $.subshell,
    ),

    _statement_not_subshell: $ => choice(
      $.redirected_statement,
      $.variable_assignment,
      $.variable_assignments,
      $.command,
      $.declaration_command,
      $.unset_command,
      $.test_command,
      $.negated_command,
      $.for_statement,
      $.c_style_for_statement,
      $.while_statement,
      $.if_statement,
      $.case_statement,
      $.pipeline,
      $.list,
      $.compound_statement,
      $.function_definition,
      $.coproc_statement,
    ),

    _statement_not_pipeline: $ => prec(1, choice(
      $.redirected_statement,
      $.variable_assignment,
      $.variable_assignments,
      $.command,
      $.declaration_command,
      $.unset_command,
      $.test_command,
      $.for_statement,
      $.c_style_for_statement,
      $.while_statement,
      $.if_statement,
      $.case_statement,
      $.compound_statement,
      $.function_definition,
      $.coproc_statement,
      $.subshell,
    )),

    redirected_statement: $ => choice(
      // Fork addition (fork.14): assignments with redirections and no command
      // (`v=$(cmd) 2>/dev/null`) end at the end of the line, as in bash;
      // upstream took the next line's first word for the command name (and
      // produced an ERROR when there was none).
      prec.dynamic(1, prec.right(seq(
        field('body', $._redirected_assignments),
        repeat1(field('redirect', alias($._assignment_file_redirect, $.file_redirect))),
      ))),
      // Fork change (fork.15): so do redirections alone (`>out 2>&1`, newline,
      // `cmd`); upstream took the next line's first word for their command.
      // Fork change (fork.25): a here-document may end them (`>&2 <<-EOF`,
      // `2>&1 <<EOF`), as bash accepts; upstream read `<<` as `<` twice.
      prec.dynamic(1, prec.right(-1, choice(
        repeat1(field('redirect', $._redirect)),
        seq(repeat1(field('redirect', $._redirect)), field('redirect', $.heredoc_redirect)),
      ))),
      prec.dynamic(-1, prec.right(-1, choice(
      seq(
        // Fork change (fork.15): a redirection binds to the command before it,
        // never to a whole pipeline or `&&` / `||` list (`a && b >x`,
        // `a | b 2>&1`); upstream took the list or pipeline for the body.
        field('body', choice(
          $.variable_assignment,
          $.variable_assignments,
          $.command,
          $.declaration_command,
          $.unset_command,
          $.test_command,
          $.for_statement,
          $.c_style_for_statement,
          $.while_statement,
          $.if_statement,
          $.case_statement,
          $.compound_statement,
          $.function_definition,
          $.coproc_statement,
          $.subshell,
        )),
        // Fork change (fork.15): a here-document is the last redirection. The
        // rest of its line, its body and the statement that a line-ending `&&`,
        // `||` or `|` continues with are inside it, so a redirection after it
        // belongs to that statement (`cat <<EOF &&`, body, `a | b >out`: `b`'s);
        // upstream could give it to this statement.
        // Fork change (fork.24): `redirect` on each redirection (see
        // `for_statement`).
        choice(
          seq(
            field('redirect', $.file_redirect),
            // Fork addition (fork.14): a here-string after another redirection
            // (`cat >out <<<"x"`).
            repeat(field('redirect', choice($.file_redirect, $.herestring_redirect))),
            optional(field('redirect', $.heredoc_redirect)),
          ),
          field('redirect', $.heredoc_redirect),
        ),
      ),
      seq(
        // Fork change (fork.14): any compound command may take a here-string
        // (`( a ) <<< "$x"`, `{ a; } <<< x`); upstream only `if` and `while`.
        field('body', choice(
          $.if_statement, $.while_statement, $.subshell, $.compound_statement,
          $.for_statement, $.c_style_for_statement, $.case_statement,
        )),
        $.herestring_redirect,
      ),
      // Fork addition: a here-document before the command (`<<EOF cat >out`).
      field('redirect', $.heredoc_redirect),
      $.herestring_redirect,
    ))),
    ),

    _redirected_assignments: $ => choice($.variable_assignment, $.variable_assignments),

    // As `file_redirect`, with a single destination word: the words after it
    // are a command (`v=1 2>/dev/null cmd arg`).
    _assignment_file_redirect: $ => prec.left(seq(
      field('descriptor', optional($.file_descriptor)),
      choice(
        seq(
          choice('<', '>', '>>', '&>', '&>>', '<&', '>&', '>|', '<>'),
          field('destination', $._literal),
        ),
        choice('<&-', '>&-'),
      ),
    )),

    for_statement: $ => seq(
      choice('for', 'select'),
      field('variable', $._simple_variable_name),
      choice(
        seq(
          'in',
          // Fork change (fork.24): the field is on each word, not on the hidden
          // repeat (same tree and node types). A query `value: (word)` then
          // matches every word; with the field on the repeat, runtimes before
          // tree-sitter#6042 stop at the first one. Same for the `redirect` of
          // commands and statements; the here-document ones keep it on the
          // repeat (on each child it costs a fifth more parse states).
          repeat1(field('value', $._literal)),
          $._terminator,
        ),
        // Fork change: without `in`, the terminator is optional (`for arg do`).
        optional($._terminator),
      ),
      field('body', $.do_group),
    ),

    c_style_for_statement: $ => seq(
      'for',
      '((',
      choice($._for_body),
      '))',
      optional(';'),
      field('body', choice(
        $.do_group,
        $.compound_statement,
      )),
    ),
    _for_body: $ => seq(
      commaSepField('initializer', $._c_expression),
      $._c_terminator,
      commaSepField('condition', $._c_expression),
      $._c_terminator,
      commaSepField('update', $._c_expression),
    ),

    _c_expression: $ => choice(
      $._c_expression_not_assignment,
      alias($._c_variable_assignment, $.variable_assignment),
    ),
    _c_expression_not_assignment: $ => choice(
      $._c_word,
      // Fork addition: array elements in `for ((...))`, e.g. `i <= arr[0]`.
      alias($._c_subscript, $.subscript),
      $.simple_expansion,
      $.expansion,
      // Fork addition (fork.20): `i = $#1`, as in arithmetic expansions.
      alias($._arithmetic_concatenation, $.concatenation),
      $.number,
      // Fork addition (fork.15): a `0x` prefix followed by an expansion
      // (`i+=4*0x$h`), as in arithmetic expansions.
      alias($._arithmetic_hex_expansion, $.number),
      $.string,
      // Fork addition (fork.15): a single-quoted operand (`c <= '30'`), as in
      // arithmetic expansions and commands.
      $.raw_string,
      alias($._c_unary_expression, $.unary_expression),
      alias($._c_binary_expression, $.binary_expression),
      alias($._c_postfix_expression, $.postfix_expression),
      alias($._c_parenthesized_expression, $.parenthesized_expression),
      $.command_substitution,
      // Fork addition (fork.15): `$((n))` (upstream read a command substitution
      // holding a subshell) and `c ? a : b`.
      $.arithmetic_expansion,
      alias($._c_ternary_expression, $.ternary_expression),
    ),

    _c_variable_assignment: $ => seq(
      field('name', choice(alias($._c_word, $.variable_name), alias($._c_subscript, $.subscript))),
      '=',
      field('value', $._c_expression),
    ),
    _c_unary_expression: $ => choice(
      prec(PREC.PREFIX, seq(
        field('operator', choice('++', '--')),
        $._c_expression_not_assignment,
      )),
      // Fork addition (fork.15): `for ((i = -n; !done; i++))`.
      prec(PREC.NEGATE, seq(
        field('operator', choice('-', '+', '!', '~')),
        $._c_expression_not_assignment,
      )),
    ),
    _c_ternary_expression: $ => prec.right(PREC.TERNARY, seq(
      field('condition', $._c_expression_not_assignment),
      '?',
      field('consequence', $._c_expression_not_assignment),
      ':',
      field('alternative', $._c_expression_not_assignment),
    )),
    _c_binary_expression: $ => {
      const table = [
        [choice('+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '&=', '^=', '|='), PREC.UPDATE],
        [choice('||', '-o'), PREC.LOGICAL_OR],
        [choice('&&', '-a'), PREC.LOGICAL_AND],
        ['|', PREC.BITWISE_OR],
        ['^', PREC.BITWISE_XOR],
        ['&', PREC.BITWISE_AND],
        [choice('==', '!='), PREC.EQUALITY],
        [choice('<', '>', '<=', '>='), PREC.COMPARE],
        [choice('<<', '>>'), PREC.SHIFT],
        [choice('+', '-'), PREC.ADD],
        [choice('*', '/', '%'), PREC.MULTIPLY],
        ['**', PREC.EXPONENT],
      ];

      return choice(...table.map(([operator, precedence]) => {
        // @ts-ignore
        return prec[operator === '**' ? 'right' : 'left'](precedence, seq(
          field('left', $._c_expression_not_assignment),
          // @ts-ignore
          field('operator', operator),
          field('right', $._c_expression_not_assignment),
        ));
      }));
    },
    _c_postfix_expression: $ => prec(PREC.POSTFIX, seq(
      $._c_expression_not_assignment,
      field('operator', choice('++', '--')),
    )),
    _c_parenthesized_expression: $ => seq(
      '(',
      commaSep1($._c_expression),
      ')',
    ),
    _c_word: $ => alias(/[a-zA-Z_][a-zA-Z0-9_]*/, $.word),

    _c_subscript: $ => seq(
      field('name', alias(/[a-zA-Z_][a-zA-Z0-9_]*/, $.variable_name)),
      token.immediate('['),
      field('index', $._c_expression),
      ']',
    ),

    while_statement: $ => seq(
      choice('while', 'until'),
      field('condition', $._terminated_or_closed_statement),
      field('body', $.do_group),
    ),

    do_group: $ => seq(
      'do',
      optional($._terminated_or_closed_statement),
      'done',
    ),

    if_statement: $ => seq(
      'if',
      field('condition', $._terminated_or_closed_statement),
      'then',
      optional($._terminated_or_closed_statement),
      repeat($.elif_clause),
      optional($.else_clause),
      'fi',
    ),

    elif_clause: $ => seq(
      'elif',
      $._terminated_or_closed_statement,
      'then',
      optional($._terminated_or_closed_statement),
    ),

    else_clause: $ => seq(
      'else',
      optional($._terminated_or_closed_statement),
    ),

    case_statement: $ => seq(
      'case',
      field('value', $._literal),
      optional($._terminator),
      'in',
      optional($._terminator),
      optional(seq(
        repeat($.case_item),
        alias($.last_case_item, $.case_item),
      )),
      'esac',
    ),

    case_item: $ => seq(
      choice(
        seq(
          optional('('),
          field('value', choice($._literal, $._extglob_blob)),
          repeat(seq('|', field('value', choice($._literal, $._extglob_blob)))),
          ')',
        ),
      ),
      optional($._statements),
      prec(1, choice(
        field('termination', ';;'),
        field('fallthrough', choice(';&', ';;&')),
      )),
    ),

    last_case_item: $ => seq(
      optional('('),
      field('value', choice($._literal, $._extglob_blob)),
      repeat(seq('|', field('value', choice($._literal, $._extglob_blob)))),
      ')',
      optional($._statements),
      // Fork change (fork.15): the last item may end with `;&` / `;;&` too
      // (bash accepts them; upstream reported an error), and its `;;` is its
      // `termination` as in the other items.
      optional(prec(1, choice(
        field('termination', ';;'),
        field('fallthrough', choice(';&', ';;&')),
      ))),
    ),

    function_definition: $ => prec.right(seq(
      choice(
        seq(
          'function',
          field('name', $.word),
          optional(seq('(', ')')),
        ),
        seq(
          // Fork change: a function may be named `time` (a reserved word)
          // or `eval` (fork.14), or `unsetenv` (fork.15; not a bash builtin).
          field('name', choice(
            $.word,
            alias('time', $.word),
            alias('eval', $.word),
            alias('unsetenv', $.word),
          )),
          '(', ')',
        ),
      ),
      field(
        'body',
        choice(
          $.compound_statement,
          $.subshell,
          $.test_command,
          $.if_statement,
          // Fork addition (fork.14): any compound command may be the body
          // (`f() case $1 in ... esac`, `f() while ...; do ...; done`).
          $.case_statement,
          $.while_statement,
          $.for_statement,
          $.c_style_for_statement,
        ),
      ),
      // Fork change (fork.15): every redirection after the body belongs to the
      // definition (`f() { ...; } >log 2>&1`); upstream took only the first.
      repeat(field('redirect', $._redirect)),
    )),

    // Fork addition: `coproc [NAME] compound-command` / `coproc simple-command`.
    coproc_statement: $ => seq(
      'coproc',
      choice(
        prec.dynamic(1, seq(
          optional(field('name', $.word)),
          field('body', choice(
            $.compound_statement,
            $.subshell,
            $.while_statement,
            $.for_statement,
            $.c_style_for_statement,
            $.if_statement,
            $.case_statement,
            $.test_command,
          )),
        )),
        field('body', $.command),
      ),
    ),

    compound_statement: $ => choice(
      seq(
        '{',
        optional($._terminated_or_closed_statement),
        token(prec(-1, '}')),
      ),
      seq(
        '((',
        repeat(
          seq(
            $._arithmetic_expression,
            ',',
          ),
        ),
        $._arithmetic_expression,
        '))'),
    ),

    subshell: $ => seq(
      // Fork change (fork.14): `((a) | b)` is two subshells (see
      // `_paren_subshell`).
      choice('(', alias($._paren_subshell, '(')),
      $._statements,
      ')',
    ),

    pipeline: $ => prec.right(seq(
      $._statement_not_pipeline,
      repeat1(seq(
        choice('|', '|&'),
        $._statement_not_pipeline,
      )),
    )),

    list: $ => prec.left(-1, seq(
      $._statement,
      choice('&&', '||'),
      $._statement,
    )),

    _closed_list: $ => prec.left(-1, seq(
      $._statement,
      choice('&&', '||'),
      $._closed_statement,
    )),

    // Commands

    // Fork change (fork.15): as in bash, `!` negates a whole pipeline
    // (`! a | b`) and only starts one (`a | ! b` is a syntax error); upstream
    // negated the first command of the pipeline.
    negated_command: $ => prec.right(seq(
      '!',
      choice(
        $.pipeline,
        $._statement_not_pipeline,
        // `! ! a` (bash 4.4 and later).
        $.negated_command,
      ),
    )),



    test_command: $ => seq(
      choice(
        seq('[', optional(choice(
          $._test_expression,
          // Fork change (fork.15): a command inside `[ ]` is the last resort
          // (`[ ! cmd &>/dev/null ]`); upstream could read `[ "$a" == b ]`, the
          // newline after it and the following lines as one command.
          prec.dynamic(-1, $.redirected_statement),
          // `[ ! cmd &>/dev/null ]` (a negation holds its redirections, see
          // `negated_command`).
          prec.dynamic(-1, $.negated_command),
          // Fork addition: `[` is a command, so its operator may be quoted or come
          // from a variable (`[ "$a" "!=" "$b" ]`, `[ $x $op 0 ]`, `[ "$op" "$f" ]`).
          prec.dynamic(-1, alias($._test_dynamic_binary_expression, $.binary_expression)),
          prec.dynamic(-1, alias($._test_dynamic_unary_expression, $.unary_expression)),
        )), ']'),
        // Fork change (fork.15): `=` matches a pattern like `==` (see
        // `_test_binary_expression`); upstream read the right side of `=` as one
        // regex, at the top of the test only.
        seq('[[', $._test_expression, ']]'),
      ),
    ),

    _test_dynamic_binary_expression: $ => seq(
      field('left', $._test_dynamic_operand),
      // Fork change (fork.14): `\<` / `\>` compare strings (`[ "$a" \> "$b" ]`).
      field('operator', choice($.string, $.raw_string, $.simple_expansion, $.expansion, '\\<', '\\>')),
      field('right', $._test_dynamic_operand),
    ),

    _test_dynamic_unary_expression: $ => seq(
      field('operator', choice($.string, $.raw_string, $.simple_expansion, $.expansion)),
      $._test_dynamic_operand,
    ),

    _test_dynamic_operand: $ => choice(
      $.word, $.number, $.string, $.raw_string, $.simple_expansion, $.expansion, $.command_substitution,
    ),

    // Fork addition (fork.15): the expressions of `[ ]` and `[[ ]]`. They
    // compare words, so there are no arithmetic operators (upstream shared the
    // arithmetic expression: `~/f` was a bitwise not, `=~ --x` a decrement and
    // `*"a"*"b"` a product). The nodes are the usual `binary_expression`,
    // `unary_expression` and `parenthesized_expression`.
    _test_expression: $ => choice(
      $._literal,
      alias($._test_unary_expression, $.unary_expression),
      alias($._test_binary_expression, $.binary_expression),
      alias($._test_parenthesized_expression, $.parenthesized_expression),
    ),

    _test_unary_expression: $ => choice(
      prec.right(PREC.TEST_NOT, seq(
        field('operator', '!'),
        $._test_expression,
      )),
      prec.right(PREC.TEST, seq(
        field('operator', $.test_operator),
        $._test_expression,
      )),
    ),

    _test_binary_expression: $ => {
      const table = [
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        [choice('=', '==', '!=', '=~'), PREC.EQUALITY],
        [choice('<', '>'), PREC.COMPARE],
        [$.test_operator, PREC.TEST],
      ];
      return choice(
        ...table.map(([operator, precedence]) => prec.left(precedence, seq(
          field('left', $._test_expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $._test_expression),
        ))),
        prec(PREC.EQUALITY, seq(
          field('left', $._test_expression),
          field('operator', '=~'),
          field('right', alias($._regex_no_space, $.regex)),
        )),
        prec(PREC.EQUALITY, seq(
          field('left', $._test_expression),
          field('operator', choice('=', '==', '!=')),
          field('right', $._extglob_blob),
        )),
      );
    },

    _test_parenthesized_expression: $ => choice(
      seq('(', $._test_expression, ')'),
      // Fork addition (fork.15): `[` is a command, so its grouping parentheses are
      // escaped (`[ \( -f a \) -o \( -f b \) ]`).
      seq('\\(', $._test_expression, '\\)'),
    ),

    declaration_command: $ => prec.left(seq(
      choice('declare', 'typeset', 'export', 'readonly', 'local'),
      repeat(choice(
        $._literal,
        $._simple_variable_name,
        alias($._name_concatenation, $.concatenation),
        $.variable_assignment,
      )),
    )),


    unset_command: $ => prec.left(seq(
      choice('unset', 'unsetenv'),
      repeat(choice(
        $._literal,
        $._simple_variable_name,
        alias($._name_concatenation, $.concatenation),
        // Fork addition (fork.15): an array element (`unset arr[$i]`); upstream
        // split it into a name and a concatenation.
        $.subscript,
      )),
    )),

    command: $ => choice(
      seq(
        repeat(choice(
          $.variable_assignment,
          field('redirect', $._redirect),
        )),
        field('name', $.command_name),
        choice(
          commandArguments($),
          $.subshell,
        ),
      ),
      // Fork addition: `time` is a reserved word that may time a group
      // (`time { a; b; }`); upstream took the `{` for an argument and the
      // closing `}` for a command. The name and the other forms keep their
      // tree: `(command name: (command_name (word)) ...)`.
      seq(
        repeat(choice(
          $.variable_assignment,
          field('redirect', $._redirect),
        )),
        field('name', alias($._time_name, $.command_name)),
        choice(
          commandArguments($),
          $.subshell,
          $.compound_statement,
          // Fork addition (fork.15): the other compound commands
          // (`time for f in *; do ...; done`); upstream read `for` and the rest of
          // its line as arguments, and `do` / `done` as commands.
          $.for_statement,
          $.c_style_for_statement,
          $.while_statement,
          $.if_statement,
          $.case_statement,
          $.test_command,
        ),
      ),
      seq(
        repeat(choice(
          $.variable_assignment,
          field('redirect', $._redirect),
        )),
        field('name', alias($._eval_name, $.command_name)),
        repeat(choice(
          field('argument', $._literal),
          field('argument', alias($._bare_dollar, '$')),
          field('argument', $.variable_assignment),
          field('redirect', $.herestring_redirect),
          // Fork addition (fork.15): as in `commandArguments`.
          prec.dynamic(-2, field('redirect', $.file_redirect)),
        )),
      ),
    ),

    _time_name: $ => alias('time', $.word),

    // Fork addition (fork.14): bash parses the arguments of `eval` like
    // assignments, so a compound array assignment is valid there
    // (`eval local a=($b)`); upstream stopped at the `(`.
    _eval_name: $ => alias('eval', $.word),

    // Fork change: as `$._literal`, except that a run of special characters
    // may not start with `}`: in command position a `}` followed by a blank is
    // the reserved word, and one that closes nothing is a syntax error in bash
    // (`}x`, a concatenation, stays a command name).
    command_name: $ => choice(
      $.concatenation,
      $._primary_expression,
      $.tilde_expansion,
      alias($._command_special_characters, $.word),
    ),

    // Fork change (fork.15): it ends at a blank, like the word of special
    // characters in `_literal`.
    _command_special_characters: $ => prec.right(-2, seq(
      $._special_character,
      repeat($._immediate_special_character),
    )),

    variable_assignment: $ => seq(
      field('name', choice(
        $.variable_name,
        $.subscript,
      )),
      choice(
        '=',
        '+=',
      ),
      field('value', choice(
        // Fork change (fork.23): as `_literal`, with the tilde-prefixes that
        // follow a `:` (see `_assignment_concatenation`).
        $._assignment_literal,
        $.array,
        $._empty_value,
        alias($._comment_word, $.word),
        // Fork addition: a lone `$` (`IFS=$`).
        alias($._bare_dollar, '$'),
      )),
    ),

    // Fork addition (fork.23): bash expands a tilde-prefix in the value of an
    // assignment also after each `:` (bash manual, Tilde Expansion), so
    // `PATH=~/bin:~/x` and `x=a:~/b` hold a `tilde_expansion` after the `:`.
    // The scanner gives `_assignment_word`, the text up to such a `:`, only
    // where a valid tilde-prefix follows it; any other value is a word as in
    // `_literal`, and outside assignments (`echo a:~/b`) nothing changes.
    _assignment_literal: $ => choice(
      alias($._assignment_concatenation, $.concatenation),
      $._primary_expression,
      $.tilde_expansion,
      alias($._special_characters, $.word),
    ),

    _assignment_concatenation: $ => prec(-1, choice(
      seq(
        choice(
          $._primary_expression,
          alias($._any_special_character, $.word),
          $.tilde_expansion,
        ),
        repeat1(seq(choice($._concat, alias(/`\s*`/, '``')), $._assignment_part)),
      ),
      seq(
        $._colon_tilde_expansion,
        repeat(seq(choice($._concat, alias(/`\s*`/, '``')), $._assignment_part)),
      ),
    )),

    _assignment_part: $ => choice(
      $._primary_expression,
      alias($._any_special_character, $.word),
      alias($._comment_word, $.word),
      alias($._bare_dollar, '$'),
      $._colon_tilde_expansion,
    ),

    _colon_tilde_expansion: $ => seq(alias($._assignment_word, $.word), $.tilde_expansion),

    variable_assignments: $ => prec.dynamic(1, seq($.variable_assignment, repeat1($.variable_assignment))),

    subscript: $ => seq(
      field('name', $.variable_name),
      '[',
      field('index', choice($._literal, $.binary_expression, $.unary_expression, $.compound_statement, $.subshell)),
      optional($._concat),
      ']',
      optional($._concat),
    ),

    file_redirect: $ => prec.left(seq(
      field('descriptor', optional($.file_descriptor)),
      choice(
        seq(
          choice('<', '>', '>>', '&>', '&>>', '<&', '>&', '>|', '<>'),
          // Fork change (fork.15): one word, as in bash.
          field('destination', $._literal),
        ),
        // Fork change (fork.15): closing a file descriptor takes no word; the
        // next one is an argument (`exec 3<&- cmd`).
        choice('<&-', '>&-'), // close file descriptor
      ),
    )),

    heredoc_redirect: $ => seq(
      field('descriptor', optional($.file_descriptor)),
      choice('<<', '<<-'),
      $.heredoc_start,
      choice(
        seq(
          optional(choice(
            alias($._heredoc_pipeline, $.pipeline),
            seq(
              // Fork change: a further here-document may follow on the same line
              // (`cat <<A <<B`); its node nests here, and bodies follow in order.
              field('redirect', repeat1(choice($._redirect, $.heredoc_redirect))),
              // Fork change (fork.15): a pipe too (`cat <<EOF 2>&1 | sort`).
              optional(choice(alias($._heredoc_pipeline, $.pipeline), $._heredoc_expression)),
            ),
            $._heredoc_expression,
            $._heredoc_command,
          )),
          NEWLINE,
          choice($._heredoc_body, $._simple_heredoc_body),
        ),
        // Fork addition (fork.14): a pipe or `&&` / `||` that ends the line
        // (`cat <<EOF |`, body, `EOF`, then `grep x`): the body comes first,
        // then the right-hand side. Upstream took the body's first line for it.
        prec.right(-1, seq(
          optional(field('redirect', repeat1(choice($._redirect, $.heredoc_redirect)))),
          // Fork change (fork.15): a pipeline may come before that operator
          // (`cat <<EOF | sort &&`, body, `EOF`, then `echo done`). The scanner
          // tells the operator that ends the line from the one inside it, as bash
          // reads the body at that newline. (A `&&` / `||` / `;` list there too
          // would cost a third more parse states, for code not seen in practice.)
          optional(alias($._heredoc_pipeline, $.pipeline)),
          choice(
            seq(
              choice(alias($._heredoc_pipe_eol, '|'), alias($._heredoc_pipe_stderr_eol, '|&')),
              NEWLINE,
              choice($._heredoc_body, $._simple_heredoc_body),
              alias($._heredoc_pipeline_tail, $.pipeline),
            ),
            seq(
              field('operator', choice(alias($._heredoc_or_eol, '||'), alias($._heredoc_and_eol, '&&'))),
              NEWLINE,
              choice($._heredoc_body, $._simple_heredoc_body),
              field('right', $._statement),
            ),
            // `cat <<EOF;` / `cat <<EOF &`: the line ends the statement.
            seq(
              field('operator', choice(alias($._heredoc_semicolon_eol, ';'), alias($._heredoc_background_eol, '&'))),
              NEWLINE,
              choice($._heredoc_body, $._simple_heredoc_body),
            ),
          ),
        )),
      ),
    ),

    _heredoc_pipeline_tail: $ => $._statement,

    _heredoc_pipeline: $ => seq(
      choice('|', '|&'),
      $._statement,
    ),

    _heredoc_expression: $ => seq(
      // Fork change: `;` too (`cat <<A; cat <<B` on one line); fork.15: `&`.
      field('operator', choice('||', '&&', ';', '&')),
      field('right', $._statement),
    ),

    // Fork change: redirections may follow the arguments (`<<EOF cat >out`).
    _heredoc_command: $ => seq(
      repeat1(field('argument', $._literal)),
      optional(repeat1(field('redirect', $._redirect))),
    ),

    _heredoc_body: $ => seq(
      $.heredoc_body,
      $.heredoc_end,
    ),

    heredoc_body: $ => seq(
      // Fork change (fork.24): the text before the first expansion is a
      // `heredoc_content` (the scanner returns it in place of the beginning);
      // upstream kept it in the hidden beginning, where it had no node.
      choice($._heredoc_body_beginning, $.heredoc_content),
      repeat(choice(
        $.expansion,
        $.simple_expansion,
        $.command_substitution,
        // Fork addition (fork.15): `$((1 + 2))` (upstream read a command
        // substitution holding a subshell).
        $.arithmetic_expansion,
        $.heredoc_content,
      )),
    ),

    _simple_heredoc_body: $ => seq(
      alias($.simple_heredoc_body, $.heredoc_body),
      $.heredoc_end,
    ),

    herestring_redirect: $ => prec.left(seq(
      field('descriptor', optional($.file_descriptor)),
      '<<<',
      $._literal,
    )),

    _redirect: $ => choice($.file_redirect, $.herestring_redirect),

    // Expressions

    _expression: $ => choice(
      $._literal,
      $.unary_expression,
      $.ternary_expression,
      $.binary_expression,
      $.postfix_expression,
      $.parenthesized_expression,
    ),

    // https://tldp.org/LDP/abs/html/opprecedence.html
    binary_expression: $ => {
      const table = [
        [choice('+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '&=', '^=', '|='), PREC.UPDATE],
        // Fork change (fork.15): in a test, `=` and `=~` compare like `==`.
        [choice('=', '=~'), PREC.EQUALITY],
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        ['|', PREC.BITWISE_OR],
        ['^', PREC.BITWISE_XOR],
        ['&', PREC.BITWISE_AND],
        [choice('==', '!='), PREC.EQUALITY],
        [choice('<', '>', '<=', '>='), PREC.COMPARE],
        [$.test_operator, PREC.TEST],
        [choice('<<', '>>'), PREC.SHIFT],
        [choice('+', '-'), PREC.ADD],
        [choice('*', '/', '%'), PREC.MULTIPLY],
        ['**', PREC.EXPONENT],
      ];

      return choice(
        choice(...table.map(([operator, precedence]) => {
          // @ts-ignore
          return prec[operator === '**' ? 'right' : 'left'](precedence, seq(
            field('left', $._expression),
            // @ts-ignore
            field('operator', operator),
            field('right', $._expression),
          ));
        })),
        prec(PREC.EQUALITY, seq(
          field('left', $._expression),
          field('operator', '=~'),
          field('right', alias($._regex_no_space, $.regex)),
        )),
        prec(PREC.EQUALITY, seq(
          field('left', $._expression),
          field('operator', choice('==', '!=')),
          field('right', $._extglob_blob),
        )),
      );
    },

    ternary_expression: $ => prec.left(PREC.TERNARY, seq(
      field('condition', $._expression),
      '?',
      field('consequence', $._expression),
      ':',
      field('alternative', $._expression),
    )),

    unary_expression: $ => choice(
      prec(PREC.PREFIX, seq(
        field('operator', tokenLiterals(1, '++', '--')),
        $._expression,
      )),
      prec(PREC.UNARY, seq(
        field('operator', tokenLiterals(1, '-', '+', '~')),
        $._expression,
      )),
      prec.right(PREC.TEST_NOT, seq(
        field('operator', '!'),
        $._expression,
      )),
      prec.right(PREC.TEST, seq(
        field('operator', $.test_operator),
        $._expression,
      )),
    ),

    postfix_expression: $ => prec(PREC.POSTFIX, seq(
      $._expression,
      field('operator', choice('++', '--')),
    )),

    parenthesized_expression: $ => seq(
      '(',
      $._expression,
      ')',
    ),

    // Literals

    _literal: $ => choice(
      $.concatenation,
      $._primary_expression,
      // Fork addition (fork.21): an unquoted `~`, `~name`, `~+`, `~-` (with
      // digits for the directory stack) that starts a word and ends where the
      // tilde-prefix ends: at a `/`, at the end of the word or, in the value of
      // an assignment, at a `:` (bash manual, Tilde Expansion). The scanner
      // gives it only there, so `a~b`, `~$u`, `~"x"` and `"~/d"` keep their trees.
      $.tilde_expansion,
      // Fork change (fork.15): such a word ends at a blank (`echo [ a ] ]` has
      // two `]` words); upstream joined the characters across it.
      alias($._special_characters, $.word),
    ),

    _special_characters: $ => prec.right(-2, seq(
      $._any_special_character,
      repeat($._immediate_special_character),
    )),

    _primary_expression: $ => choice(
      $.word,
      alias($.test_operator, $.word),
      $.string,
      $.raw_string,
      $.translated_string,
      $.ansi_c_string,
      $.number,
      $.expansion,
      $.simple_expansion,
      $.command_substitution,
      $.process_substitution,
      $.arithmetic_expansion,
      $.brace_expression,
    ),

    arithmetic_expansion: $ => choice(
      seq('$((', commaSep1($._arithmetic_expression), '))'),
      seq('$[', $._arithmetic_expression, ']'),
    ),

    brace_expression: $ => seq(
      alias($._brace_start, '{'),
      alias(token.immediate(/\d+/), $.number),
      token.immediate('..'),
      alias(token.immediate(/\d+/), $.number),
      token.immediate('}'),
    ),

    _arithmetic_expression: $ => prec(1, choice(
      $._arithmetic_literal,
      alias($._arithmetic_unary_expression, $.unary_expression),
      alias($._arithmetic_ternary_expression, $.ternary_expression),
      alias($._arithmetic_binary_expression, $.binary_expression),
      alias($._arithmetic_postfix_expression, $.postfix_expression),
      alias($._arithmetic_parenthesized_expression, $.parenthesized_expression),
      $.command_substitution,
      // Fork addition (fork.14): the operator (and right operand) may come from
      // an expansion (`((pct $cond))`, `(( $a $op 2 ))`): bash expands, then
      // evaluates.
      prec.dynamic(-1, alias($._arithmetic_dynamic_binary_expression, $.binary_expression)),
    )),

    _arithmetic_dynamic_binary_expression: $ => prec.left(seq(
      field('left', $._arithmetic_expression),
      field('operator', choice($.simple_expansion, $.expansion)),
      optional(field('right', $._arithmetic_expression)),
    )),

    _arithmetic_literal: $ => prec(1, choice(
      $.number,
      // Fork addition: a `0x` prefix followed by an expansion (`$((0x$val))`).
      alias($._arithmetic_hex_expansion, $.number),
      alias($._arithmetic_subscript, $.subscript),
      $.simple_expansion,
      $.expansion,
      // Fork addition (fork.20): an expansion glued to digits (`$#1`, `$11`).
      alias($._arithmetic_concatenation, $.concatenation),
      // Fork addition (fork.15): a nested arithmetic expansion (`$(( $((a)) + 1 ))`);
      // upstream read `$((a))` there as a command substitution holding a subshell.
      $.arithmetic_expansion,
      $._simple_variable_name,
      $.variable_name,
      $.string,
      $.raw_string,
      // Fork addition (fork.14): `$"name"` (`$((1 << $"shift"))`).
      $.translated_string,
    )),

    // Fork addition (fork.15): in arithmetic an index is arithmetic too
    // (`a[b[i-1]]`, `a[m=(l+u)/2]`); upstream read a word or a test expression.
    _arithmetic_subscript: $ => seq(
      field('name', $.variable_name),
      '[',
      field('index', $._arithmetic_expression),
      ']',
    ),

    _arithmetic_hex_expansion: $ => seq(
      /-?0x/,
      choice($.expansion, $.command_substitution, $.simple_expansion),
    ),

    // Fork addition (fork.20): bash expands the text of an arithmetic
    // expression before it evaluates it, so an expansion followed by digits is
    // one operand: `$#1` is `$#` then `1` (with no arguments, `01`), and `$11`
    // is `$1` then `1` (a positional parameter after a bare `$` is one digit).
    // Fork change (fork.21): the glued text may also hold letters and `_`, a
    // `word` as in a command's argument: `$#n` is `$#` then `n` (in zsh, the
    // length of `$n`), `${x}n` is `${x}` then `n`.
    _arithmetic_concatenation: $ => seq(
      choice($.simple_expansion, $.expansion),
      choice(
        alias(token.immediate(/[0-9]+/), $.number),
        alias(token.immediate(/[0-9]*[A-Za-z_][0-9A-Za-z_]*/), $.word),
      ),
    ),

    _arithmetic_binary_expression: $ => {
      const table = [
        // Fork change (fork.15): every assignment operator is on one level (`a = b += 1`).
        [choice('=', '=~', '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '&=', '^=', '|='), PREC.ASSIGN],
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        ['|', PREC.BITWISE_OR],
        ['^', PREC.BITWISE_XOR],
        ['&', PREC.BITWISE_AND],
        [choice('==', '!='), PREC.EQUALITY],
        [choice('<', '>', '<=', '>='), PREC.COMPARE],
        [choice('<<', '>>'), PREC.SHIFT],
        [choice('+', '-'), PREC.ADD],
        [choice('*', '/', '%'), PREC.MULTIPLY],
        ['**', PREC.EXPONENT],
      ];

      return choice(...table.map(([operator, precedence]) => {
        // Fork change (fork.15): assignments and `**` group to the right
        // (`a = b = 1`, `2 ** 3 ** 2`), as in bash.
        // @ts-ignore
        return prec[precedence === PREC.ASSIGN || operator === '**' ? 'right' : 'left'](precedence, seq(
          field('left', $._arithmetic_expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $._arithmetic_expression),
        ));
      }));
    },

    // Fork change (fork.15): `a ? b : c ? d : e` nests in the alternative.
    _arithmetic_ternary_expression: $ => prec.right(PREC.TERNARY, seq(
      field('condition', $._arithmetic_expression),
      '?',
      field('consequence', $._arithmetic_expression),
      ':',
      field('alternative', $._arithmetic_expression),
    )),

    _arithmetic_unary_expression: $ => choice(
      prec(PREC.PREFIX, seq(
        field('operator', tokenLiterals(1, '++', '--')),
        $._arithmetic_expression,
      )),
      // Fork change (fork.15): unary `-`, `+`, `~` and `!` bind tighter than every
      // binary operator (`-a + b`, `-2 ** 2` is 4); upstream read `-(a + b)`.
      prec(PREC.NEGATE, seq(
        field('operator', tokenLiterals(1, '-', '+', '~')),
        $._arithmetic_expression,
      )),
      prec.right(PREC.NEGATE, seq(
        field('operator', '!'),
        $._arithmetic_expression,
      )),
    ),

    _arithmetic_postfix_expression: $ => prec(PREC.POSTFIX, seq(
      $._arithmetic_expression,
      field('operator', choice('++', '--')),
    )),

    _arithmetic_parenthesized_expression: $ => seq(
      '(',
      // Fork change (fork.15): a comma list, as at the top (`(x=0, y=1)`).
      commaSep1($._arithmetic_expression),
      ')',
    ),


    concatenation: $ => prec(-1, seq(
      choice(
        $._primary_expression,
        alias($._any_special_character, $.word),
        // Fork addition (fork.21): `~/b`, `~user/c` (only first: bash expands a
        // tilde-prefix at the start of a word).
        $.tilde_expansion,
      ),
      repeat1(seq(
        choice($._concat, alias(/`\s*`/, '``')),
        choice(
          $._primary_expression,
          alias($._any_special_character, $.word),
          alias($._comment_word, $.word),
          alias($._bare_dollar, '$'),
        ),
      )),
      // Fork change (fork.15): a trailing `$` is the `_bare_dollar` part above,
      // which the scanner gives only when no expansion follows; upstream also
      // took a plain `$` here, so `$d/$a-x` split into `$d/$` and `a-x`.
    )),

    // Fork change: `}` is its own token, so that a lone `}` can be refused as a
    // command name (bash: "syntax error near unexpected token `}'"). It has a
    // lower precedence than the `}` that closes a group, which it used to tie
    // with (the closing `}` won); everywhere else it is accepted as before.
    _any_special_character: $ => choice($._special_character, $._special_close_brace),

    _special_character: _ => token(prec(-1, choice('{', '[', ']'))),

    _special_close_brace: _ => token(prec(-2, '}')),

    _immediate_special_character: _ => token.immediate(prec(-2, choice('{', '[', ']', '}'))),

    string: $ => choice(
      seq('"', optional($._string_parts), '"'),
      // Fork addition (fork.15): `\"` in a backtick substitution that is
      // itself in a double-quoted string (`"`echo \"$x\"`"`).
      seq(alias($._backtick_quote, '"'), optional($._string_parts), alias($._backtick_quote, '"')),
    ),

    _string_parts: $ => choice(
      seq(
        repeat1(seq(
          choice(
            seq(optional(alias($._string_dollar, '$')), $.string_content),
            $.expansion,
            $.simple_expansion,
            $.command_substitution,
            $.arithmetic_expansion,
          ),
          optional($._concat),
        )),
        optional('$'),
      ),
      '$',
    ),


    translated_string: $ => seq('$', $.string),

    array: $ => seq(
      '(',
      repeat($._literal),
      ')',
    ),

    raw_string: _ => /'[^']*'/,

    // Fork change (fork.15): a backslash escapes any character, itself included
    // (`$'a\\' b '`); upstream read `\\'` as an escaped quote and ran on to the next `'`.
    ansi_c_string: _ => /\$'([^'\\]|\\[\s\S])*'/,

    number: $ => choice(
      // Fork change (fork.15): hexadecimal digits after `0x` / `0X` (`0x7f`);
      // upstream read decimal ones only.
      /-?(0[xX][0-9A-Fa-f]+|[0-9]+(#[0-9A-Za-z@_]+)?)/,
      // the base can be an expansion or command substitution
      // Fork change: or a simple expansion (`16#$digit`).
      seq(/-?(0x)?[0-9]+#/, choice($.expansion, $.command_substitution, $.simple_expansion)),
    ),

    simple_expansion: $ => seq(
      '$',
      choice(
        // Fork change (fork.15): after a bare `$`, a positional parameter is one
        // digit (`$10` is `$1` and `0`, `$1z` is `$1` and `z`); upstream read
        // `10` and `1z` as names. A line continuation inside a name joins its
        // halves (`$sing\` newline `levar` is `$singlevar`), as bash removes it
        // before reading the name.
        alias(/[A-Za-z_][A-Za-z0-9_]*(\\\r?\n[A-Za-z0-9_]+)*/, $.variable_name),
        alias(/[0-9]/, $.variable_name),
        $._multiline_variable_name,
        $._special_variable_name,
        $.variable_name,
        alias('!', $.special_variable_name),
        alias('#', $.special_variable_name),
      ),
    ),

    string_expansion: $ => seq('$', $.string),

    expansion: $ => seq(
      '${',
      optional($._expansion_body),
      '}',
    ),
    _expansion_body: $ => choice(
      // Fork addition (fork.20): a `${...}` whose first character starts no
      // parameter expansion (`${(M)x}`, `${${x}%y}` and `${~x}` in zsh) is read
      // whole and not analysed. bash accepts it while reading (`bash -n`) and
      // fails only when it runs it ("bad substitution"); the body ends at the
      // `}` that bash takes as the closing one (see the scanner).
      $.opaque_expansion_body,
      // ${!##} ${!#}
      repeat1(field(
        'operator',
        choice(
          alias($._external_expansion_sym_hash, '#'),
          alias($._external_expansion_sym_bang, '!'),
          alias($._external_expansion_sym_equal, '='),
        ),
      )),
      seq(
        optional(field('operator', token.immediate('!'))),
        choice($.variable_name, $._simple_variable_name, $._special_variable_name, $.subscript),
        choice(
          $._expansion_expression,
          $._expansion_regex,
          $._expansion_regex_replacement,
          $._expansion_regex_removal,
          $._expansion_max_length,
          $._expansion_operator,
        ),
      ),
      seq(
        field('operator', token.immediate('!')),
        choice($._simple_variable_name, $.variable_name),
        optional(field('operator', choice(
          token.immediate('@'),
          token.immediate('*'),
        ))),
      ),
      seq(
        optional(field('operator', immediateLiterals('#', '!', '='))),
        choice(
          $.subscript,
          $._simple_variable_name,
          $._special_variable_name,
          $.command_substitution,
        ),
        repeat(field(
          'operator',
          choice(
            alias($._external_expansion_sym_hash, '#'),
            alias($._external_expansion_sym_bang, '!'),
            alias($._external_expansion_sym_equal, '='),
          ),
        )),
      ),
    ),

    _expansion_expression: $ => prec(1, seq(
      field('operator', immediateLiterals('=', ':=', '-', ':-', '+', ':+', '?', ':?')),
      optional(seq(
        choice(
          alias($._concatenation_in_expansion, $.concatenation),
          $.command_substitution,
          // Fork addition (fork.15): `${a:-$((b + 1))}` (upstream read a
          // command substitution holding a subshell).
          $.arithmetic_expansion,
          // Fork addition (fork.15): `${a:-<(cmd)}`, as in a word.
          $.process_substitution,
          $.word,
          $.expansion,
          $.simple_expansion,
          $.array,
          $.string,
          $.raw_string,
          $.ansi_c_string,
          alias($._expansion_word, $.word),
        ),
      )),
    )),

    _expansion_regex: $ => seq(
      field('operator', choice('#', alias($._immediate_double_hash, '##'), '%', '%%')),
      repeat(choice(
        $.regex,
        alias(')', $.regex),
        // Fork change (fork.15): see _expansion_pattern_part.
        $._expansion_pattern_part,
        alias(/\s+/, $.regex),
      )),
    ),

    // Fork addition (fork.15): a pattern in `${v#p}`, `${v%p}`, `${v/p/s}` or `${v^p}` is a word:
    // its quoted parts and expansions are nodes between the literal `regex` pieces
    // (`${v#*"$sep"}`, `${v//:$dir:/:}`). Upstream read all but a leading string as one regex.
    _expansion_pattern_part: $ => choice(
      $.string,
      $.raw_string,
      $.ansi_c_string,
      $.translated_string,
      $.expansion,
      $.simple_expansion,
      $.command_substitution,
      $.arithmetic_expansion,
    ),

    _expansion_regex_replacement: $ => seq(
      field('operator', choice('/', '//', '/#', '/%')),
      // Fork change (fork.15): any sequence of regex pieces and pattern parts.
      repeat(choice(
        alias($._regex_no_slash, $.regex),
        $._expansion_pattern_part,
      )),
      // This can be elided
      optional(seq(
        field('operator', '/'),
        optional(seq(
          choice(
            $._primary_expression,
            alias(prec(-2, repeat1($._any_special_character)), $.word),
            seq($.command_substitution, alias($._expansion_word, $.word)),
            alias($._expansion_word, $.word),
            alias($._concatenation_in_expansion, $.concatenation),
            $.array,
          ),
          field('operator', optional('/')),
        )),
      )),
    ),

    _expansion_regex_removal: $ => seq(
      // Fork change (fork.14): also the case-toggle operators `~` / `~~`.
      field('operator', choice(',', ',,', '^', '^^', '~', '~~')),
      // Fork change (fork.15): see _expansion_pattern_part.
      repeat(choice($.regex, $._expansion_pattern_part)),
    ),

    _expansion_max_length: $ => seq(
      field('operator', ':'),
      optional(choice(
        $._simple_variable_name,
        // Fork addition: `${s:$i:1}`, `${@:$#}`.
        $.simple_expansion,
        // Fork addition (fork.20): `${@:$#1}`, as in arithmetic expansions.
        alias($._arithmetic_concatenation, $.concatenation),
        $.number,
        $.arithmetic_expansion,
        $.expansion,
        $.parenthesized_expression,
        $.command_substitution,
        alias($._expansion_max_length_binary_expression, $.binary_expression),
        alias($._expansion_max_length_unary_expression, $.unary_expression),
        alias($._expansion_max_length_postfix_expression, $.postfix_expression),
        alias($._expansion_max_length_subscript, $.subscript),
        NEWLINE,
      )),
      optional(seq(
        field('operator', ':'),
        optional($.simple_expansion),
        optional(choice(
          $._simple_variable_name,
          alias($._arithmetic_concatenation, $.concatenation),
          $.number,
          $.arithmetic_expansion,
          $.expansion,
          $.parenthesized_expression,
          $.command_substitution,
          alias($._expansion_max_length_binary_expression, $.binary_expression),
          alias($._expansion_max_length_unary_expression, $.unary_expression),
          alias($._expansion_max_length_postfix_expression, $.postfix_expression),
          alias($._expansion_max_length_subscript, $.subscript),
          NEWLINE,
        )),
      )),
    ),

    _expansion_max_length_expression: $ => choice(
      $._simple_variable_name,
      $.number,
      $.expansion,
      // Fork addition (fork.15): `$name`, array element and parenthesized
      // operands (`${s:$n + 1}`, `${s:3-$w}`, `${s:a[i]*2}`, `${s::(w-f)/2}`).
      $.simple_expansion,
      alias($._arithmetic_concatenation, $.concatenation),
      alias($._expansion_max_length_subscript, $.subscript),
      $.parenthesized_expression,
      alias($._expansion_max_length_binary_expression, $.binary_expression),
      alias($._expansion_max_length_unary_expression, $.unary_expression),
      alias($._expansion_max_length_postfix_expression, $.postfix_expression),
    ),

    // Fork addition (fork.15): an array element (`${s:len[0]:len[1]}`); its
    // index is arithmetic, as in `_arithmetic_subscript`.
    _expansion_max_length_subscript: $ => seq(
      field('name', $._simple_variable_name),
      token.immediate('['),
      field('index', $._arithmetic_expression),
      ']',
    ),

    // Fork addition (fork.15): `~` (`${s:~0}`, the last character) and a
    // counter's `++` / `--` (`${spin:i++%4:1}`). A `-`, `+` or `!` after the
    // `:` would be another operator (`${s:-x}`).
    _expansion_max_length_unary_expression: $ => prec(PREC.NEGATE, seq(
      field('operator', '~'),
      $._expansion_max_length_expression,
    )),

    _expansion_max_length_postfix_expression: $ => prec(PREC.POSTFIX, seq(
      $._simple_variable_name,
      field('operator', choice('++', '--')),
    )),
    _expansion_max_length_binary_expression: $ => {
      const table = [
        [choice('+', '-'), PREC.ADD],
        [choice('*', '/', '%'), PREC.MULTIPLY],
      ];

      return choice(...table.map(([operator, precedence]) => {
        // @ts-ignore
        return prec.left(precedence, seq(
          $._expansion_max_length_expression,
          // @ts-ignore
          field('operator', operator),
          $._expansion_max_length_expression,
        ));
      }));
    },

    _expansion_operator: _ => seq(
      field('operator', token.immediate('@')),
      field('operator', immediateLiterals('U', 'u', 'L', 'Q', 'E', 'P', 'A', 'K', 'a', 'k')),
    ),

    _concatenation_in_expansion: $ => prec(-2, seq(
      choice(
        $.word,
        $.variable_name,
        $.simple_expansion,
        $.expansion,
        $.string,
        $.raw_string,
        $.ansi_c_string,
        $.command_substitution,
        $.arithmetic_expansion,
        alias($._expansion_word, $.word),
        $.array,
        $.process_substitution,
      ),
      repeat1(seq(
        choice($._concat, alias(/`\s*`/, '``')),
        choice(
          $.word,
          $.variable_name,
          $.simple_expansion,
          $.expansion,
          $.string,
          $.raw_string,
          $.ansi_c_string,
          $.command_substitution,
          $.arithmetic_expansion,
          alias($._expansion_word, $.word),
          $.array,
          $.process_substitution,
        ),
      )),
    )),

    command_substitution: $ => choice(
      seq('$(', $._statements, ')'),
      // Fork change (fork.15): kept over a statement of redirections alone,
      // which wins at the end of a line (see `redirected_statement`).
      prec.dynamic(2, seq('$(', field('redirect', $.file_redirect), ')')),
      // Fork addition (fork.14): `$((cmd) | x)` (see `_dollar_paren_subshell`).
      seq(alias($._dollar_paren_subshell, '$('), $._statements, ')'),
      // Fork addition (fork.14): an empty substitution (`$()`, `$(` newline `)`,
      // `` echo`` ``) expands to nothing; upstream reported a missing word.
      seq('$(', ')'),
      // Fork change (fork.15): the backticks are scanned externally. As in
      // bash, the first unescaped backtick inside ends the substitution, one
      // backslash level is removed from its text (`\\(` is an escaped `(`,
      // `\"` is a quote when the substitution is in a double-quoted string),
      // and a comment ends before the backtick. A substitution nested with
      // `\`` stays text in a word.
      prec.left(1, seq(alias($._backtick_open, '`'), alias($._backtick_close, '`'))),
      prec(1, seq(alias($._backtick_open, '`'), $._statements, alias($._backtick_close, '`'))),
      seq(alias($._dollar_backtick_open, '$`'), $._statements, alias($._backtick_close, '`')),
      // Fork addition (Bash 5.3): `${ command; }` runs in the current shell,
      // `${| command; }` substitutes $REPLY.
      seq(
        choice(alias(/\$\{[ \t\n]/, '${'), '${|'),
        optional($._terminated_statement),
        token(prec(-1, '}')),
      ),
    ),

    process_substitution: $ => seq(
      choice('<(', '>('),
      $._statements,
      ')',
    ),

    // Fork change: a pattern may alternate glob parts and quoted/expanded parts
    // any number of times (`*"(c) "*" Inc."`); upstream allowed one such part.
    _extglob_blob: $ => prec.right(seq(
      $.extglob_pattern,
      repeat(seq(
        // Fork change (fork.15): also `$name`, `$((...))` and `$'...'` (`*$sep*`).
        choice($.string, $.raw_string, $.ansi_c_string, $.expansion, $.simple_expansion, $.command_substitution,
          $.arithmetic_expansion),
        // Fork change (fork.15): text glued to a quoted or expanded part
        // continues the pattern (`[[ $f == a${v}-b* ]]`; upstream read the
        // unary test operator `-b`).
        optional(seq(optional($._concat), $.extglob_pattern)),
      )),
    )),

    comment: _ => token(prec(-10, /#.*/)),

    _comment_word: _ => token(prec(-8, seq(
      choice(
        noneOf(...SPECIAL_CHARACTERS),
        ESCAPED_CHARACTER,
      ),
      repeat(choice(
        noneOf(...SPECIAL_CHARACTERS),
        ESCAPED_CHARACTER,
      )),
    ))),

    _simple_variable_name: $ => alias(/\w+/, $.variable_name),

    // Fork addition (fork.15): a name glued to more text is one word
    // (`export GIT_$1_NAME`, `unset X_{A,B}`); upstream took the name alone and
    // the rest for another argument.
    _name_concatenation: $ => prec(-1, seq(
      alias(/\w+/, $.word),
      repeat1(seq(
        $._concat,
        choice(
          $._primary_expression,
          alias($._any_special_character, $.word),
          alias($._comment_word, $.word),
          alias($._bare_dollar, '$'),
        ),
      )),
    )),

    // Fork change (fork.15): the name ends with a word character; a line
    // continuation after it ends the name (`"$a\` newline `:$b"`), as it does
    // for a simple name.
    _multiline_variable_name: $ => alias(
      token(prec(-1, /(\w|\\\r?\n)*\w/)),
      $.variable_name,
    ),

    _special_variable_name: $ => alias(choice('*', '@', '?', '!', '#', '-', '$', '_'), $.special_variable_name),

    // Fork change: a word may contain extglob groups (`ls @(a|b)`, `rm !(*.txt)`,
    // `*.@(jpg|png)`), which a plain word token stopped at.
    word: _ => token(seq(
      choice(
        noneOf('#', ...SPECIAL_CHARACTERS),
        ESCAPED_CHARACTER,
        EXTGLOB_GROUP,
      ),
      repeat(choice(
        noneOf(...SPECIAL_CHARACTERS),
        ESCAPED_CHARACTER,
        // Fork addition (fork.15): a line continuation inside a word joins its
        // two halves (`--opt=a,\` newline `b`); upstream ended the word there.
        // Before a blank it only ends the word (`if\` newline `  cmd`).
        seq(/\\\r?\n/, noneOf(...SPECIAL_CHARACTERS)),
        EXTGLOB_GROUP,
      )),
    )),

    _c_terminator: _ => choice(';', NEWLINE, '&'),
    _terminator: _ => choice(';', ';;', NEWLINE, '&'),
    _statement_terminator: _ => choice(';', ';;', NEWLINE),
  },
});

/**
 * Returns a regular expression that matches any character except the ones
 * provided.
 *
 * @param  {...string} characters
 *
 * @returns {RegExp}
 */
function noneOf(...characters) {
  const negatedString = characters.map(c => c == '\\' ? '\\\\' : c).join('');
  return new RegExp('[^' + negatedString + ']');
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a
 * comma, each rule and comma in the field `name`.
 *
 * Fork change (fork.24): replaces `field(name, commaSep(rule))`, whose field sat
 * on a hidden repeat (see `for_statement`); same tree and node types.
 *
 * @param {string} name
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function commaSepField(name, rule) {
  return optional(seq(field(name, rule), repeat(field(name, seq(',', rule)))));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/**
 *
 * Turns a list of rules into a choice of immediate rule
 *
 * @param {(RegExp | string)[]} literals
 *
 * @returns {ChoiceRule}
 */
function immediateLiterals(...literals) {
  return choice(...literals.map(l => token.immediate(l)));
}

/**
 *
 * Turns a list of rules into a choice of aliased token rules
 *
 * @param {number} precedence
 *
 * @param {(RegExp | string)[]} literals
 *
 * @returns {ChoiceRule}
 */
function tokenLiterals(precedence, ...literals) {
  return choice(...literals.map(l => token(prec(precedence, l))));
}

/**
 * The arguments (and here-strings) that follow a command name.
 *
 * @param {GrammarSymbols<string>} $
 *
 * @returns {RepeatRule}
 */
function commandArguments($) {
  return repeat(choice(
    field('argument', $._literal),
    field('argument', alias($._bare_dollar, '$')),
    field('argument', seq(
      '=~',
      choice($._literal, $.regex),
    )),
    // Fork change (fork.15): only `=~` takes a regex. After `==` (`test $a == b`,
    // `echo == $x`) comes a plain argument; upstream read `$x` there as a regex.
    field('argument', seq('==', $._literal)),
    field('redirect', $.herestring_redirect),
    // Fork addition (fork.15): redirections between the arguments (`echo >&2
    // "msg"`, `grep 2>/dev/null -q x f`); upstream took the arguments after a
    // redirection for more destinations of it. Redirections after the last
    // argument stay those of a `redirected_statement`.
    prec.dynamic(-2, field('redirect', $.file_redirect)),
  ));
}
