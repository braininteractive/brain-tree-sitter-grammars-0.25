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

const PREC = {
  UPDATE: 0,
  ASSIGN: 1,
  TERNARY: 2,
  LOGICAL_OR: 3,
  LOGICAL_AND: 4,
  BITWISE_OR: 5,
  BITWISE_XOR: 6,
  BITWISE_AND: 7,
  EQUALITY: 8,
  COMPARE: 9,
  TEST: 10,
  UNARY: 11,
  SHIFT: 12,
  ADD: 13,
  MULTIPLY: 14,
  EXPONENT: 15,
  NEGATE: 16,
  PREFIX: 17,
  POSTFIX: 18,
};

module.exports = grammar({
  name: 'bash',

  conflicts: $ => [
    [$._expression, $.command_name],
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
    [$.pipeline],
    [$.coproc_statement, $.command_name],
    [$._test_dynamic_binary_expression, $.command_name],
    [$._test_dynamic_unary_expression, $.command_name],
    [$._test_dynamic_binary_expression, $._test_dynamic_unary_expression, $.command_name],
  ],

  inline: $ => [
    $._statement,
    $._terminator,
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
    /\n/,
    '(',
    'esac',
    $.__error_recovery,
    // Fork addition: a line continuation just before the end of the input.
    $._line_continuation_at_eof,
    // Fork addition (fork.14): `$(` and `(` when `$((` / `((` open a
    // substitution or subshell that starts with a subshell (`$((cmd) | x)`),
    // not an arithmetic expansion or command.
    $._dollar_paren_subshell,
    $._paren_subshell,
  ],

  extras: $ => [
    $.comment,
    /\s/,
    /\\\r?\n/,
    $._line_continuation_at_eof,
    /\\( |\t|\v|\f)/,
  ],

  supertypes: $ => [
    $._statement,
    $._expression,
    $._primary_expression,
  ],

  word: $ => $.word,

  rules: {
    program: $ => optional($._statements),

    _statements: $ => prec(1, seq(
      repeat(seq(
        $._statement,
        $._terminator,
      )),
      $._statement,
      optional($._terminator),
    )),

    _terminated_statement: $ => repeat1(seq(
      $._statement,
      $._terminator,
    )),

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
      $.negated_command,
      $.for_statement,
      $.c_style_for_statement,
      $.while_statement,
      $.if_statement,
      $.case_statement,
      $.list,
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
        field('redirect', repeat1(alias($._assignment_file_redirect, $.file_redirect))),
      ))),
      prec.dynamic(-1, prec.right(-1, choice(
      seq(
        field('body', $._statement),
        field('redirect', choice(
          repeat1(choice(
            $.file_redirect,
            $.heredoc_redirect,
          )),
        )),
        // Fork addition (fork.14): a here-string after another redirection
        // (`cat >out <<<"x"`).
        optional(seq(
          field('redirect', $.herestring_redirect),
          repeat(field('redirect', choice($.file_redirect, $.heredoc_redirect, $.herestring_redirect))),
        )),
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
      field('redirect', repeat1($._redirect)),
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
        seq(
          choice('<&-', '>&-'),
          optional(field('destination', $._literal)),
        ),
      ),
    )),

    for_statement: $ => seq(
      choice('for', 'select'),
      field('variable', $._simple_variable_name),
      choice(
        seq(
          'in',
          field('value', repeat1($._literal)),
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
      field('initializer', commaSep($._c_expression)),
      $._c_terminator,
      field('condition', commaSep($._c_expression)),
      $._c_terminator,
      field('update', commaSep($._c_expression)),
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
      $.number,
      $.string,
      alias($._c_unary_expression, $.unary_expression),
      alias($._c_binary_expression, $.binary_expression),
      alias($._c_postfix_expression, $.postfix_expression),
      alias($._c_parenthesized_expression, $.parenthesized_expression),
      $.command_substitution,
    ),

    _c_variable_assignment: $ => seq(
      field('name', choice(alias($._c_word, $.variable_name), alias($._c_subscript, $.subscript))),
      '=',
      field('value', $._c_expression),
    ),
    _c_unary_expression: $ => prec(PREC.PREFIX, seq(
      field('operator', choice('++', '--')),
      $._c_expression_not_assignment,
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
      optional(prec(1, ';;')),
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
          // or `eval` (fork.14).
          field('name', choice($.word, alias('time', $.word), alias('eval', $.word))),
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
      field('redirect', optional($._redirect)),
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

    // Commands

    negated_command: $ => seq(
      '!',
      choice(
        prec(2, $.command),
        prec(1, $.variable_assignment),
        // Fork addition (fork.14): `! IFS=x v=($(cmd))` (upstream took the
        // assignments for a command prefix and reported a missing name).
        prec(1, $.variable_assignments),
        $.test_command,
        $.subshell,
        // Fork addition: `! { a && b; }` (upstream: a command named `{`).
        $.compound_statement,
      ),
    ),

    test_command: $ => seq(
      choice(
        seq('[', optional(choice(
          $._expression,
          $.redirected_statement,
          // Fork addition: `[` is a command, so its operator may be quoted or come
          // from a variable (`[ "$a" "!=" "$b" ]`, `[ $x $op 0 ]`, `[ "$op" "$f" ]`).
          prec.dynamic(-1, alias($._test_dynamic_binary_expression, $.binary_expression)),
          prec.dynamic(-1, alias($._test_dynamic_unary_expression, $.unary_expression)),
        )), ']'),
        seq(
          '[[',
          choice(
            $._expression,
            alias($._test_command_binary_expression, $.binary_expression),
            alias($._test_command_logical_expression, $.binary_expression),
          ),
          ']]',
        ),
      ),
    ),

    // Fork addition: a `x = pattern` comparison combined with `&&` / `||`
    // (`[[ $1 = --* || -z $2 ]]`); upstream only accepted it alone.
    _test_command_logical_expression: $ => prec.left(PREC.LOGICAL_OR, seq(
      field('left', choice(
        alias($._test_command_binary_expression, $.binary_expression),
        alias($._test_command_logical_expression, $.binary_expression),
      )),
      field('operator', choice('&&', '||')),
      field('right', choice(
        $._expression,
        alias($._test_command_binary_expression, $.binary_expression),
      )),
    )),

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

    _test_command_binary_expression: $ => prec(PREC.ASSIGN,
      seq(
        field('left', $._expression),
        field('operator', '='),
        field('right', alias($._regex_no_space, $.regex)),
      ),
    ),

    declaration_command: $ => prec.left(seq(
      choice('declare', 'typeset', 'export', 'readonly', 'local'),
      repeat(choice(
        $._literal,
        $._simple_variable_name,
        $.variable_assignment,
      )),
    )),

    unset_command: $ => prec.left(seq(
      choice('unset', 'unsetenv'),
      repeat(choice(
        $._literal,
        $._simple_variable_name,
      )),
    )),

    command: $ => choice(
      prec.left(seq(
        repeat(choice(
          $.variable_assignment,
          field('redirect', $._redirect),
        )),
        field('name', $.command_name),
        choice(
          commandArguments($),
          $.subshell,
        ),
      )),
      // Fork addition: `time` is a reserved word that may time a group
      // (`time { a; b; }`); upstream took the `{` for an argument and the
      // closing `}` for a command. The name and the other forms keep their
      // tree: `(command name: (command_name (word)) ...)`.
      prec.left(seq(
        repeat(choice(
          $.variable_assignment,
          field('redirect', $._redirect),
        )),
        field('name', alias($._time_name, $.command_name)),
        choice(
          commandArguments($),
          $.subshell,
          $.compound_statement,
        ),
      )),
      prec.left(seq(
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
        )),
      )),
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
      alias($._command_special_characters, $.word),
    ),

    _command_special_characters: $ => prec.right(-2, seq(
      $._special_character,
      repeat($._any_special_character),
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
        $._literal,
        $.array,
        $._empty_value,
        alias($._comment_word, $.word),
        // Fork addition: a lone `$` (`IFS=$`).
        alias($._bare_dollar, '$'),
      )),
    ),

    variable_assignments: $ => seq($.variable_assignment, repeat1($.variable_assignment)),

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
          field('destination', repeat1($._literal)),
        ),
        seq(
          choice('<&-', '>&-'), // close file descriptor
          optional(field('destination', $._literal)),
        ),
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
              optional($._heredoc_expression),
            ),
            $._heredoc_expression,
            $._heredoc_command,
          )),
          /\n/,
          choice($._heredoc_body, $._simple_heredoc_body),
        ),
        // Fork addition (fork.14): a pipe or `&&` / `||` that ends the line
        // (`cat <<EOF |`, body, `EOF`, then `grep x`): the body comes first,
        // then the right-hand side. Upstream took the body's first line for it.
        prec.right(-1, seq(
          optional(field('redirect', repeat1(choice($._redirect, $.heredoc_redirect)))),
          choice(
            seq(
              choice('|', '|&'),
              /\n/,
              choice($._heredoc_body, $._simple_heredoc_body),
              alias($._heredoc_pipeline_tail, $.pipeline),
            ),
            seq(
              field('operator', choice('||', '&&')),
              /\n/,
              choice($._heredoc_body, $._simple_heredoc_body),
              field('right', $._statement),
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
      // Fork change: `;` too (`cat <<A; cat <<B` on one line).
      field('operator', choice('||', '&&', ';')),
      field('right', $._statement),
    ),

    // Fork change: redirections may follow the arguments (`<<EOF cat >out`).
    _heredoc_command: $ => seq(
      repeat1(field('argument', $._literal)),
      optional(field('redirect', repeat1($._redirect))),
    ),

    _heredoc_body: $ => seq(
      $.heredoc_body,
      $.heredoc_end,
    ),

    heredoc_body: $ => seq(
      $._heredoc_body_beginning,
      repeat(choice(
        $.expansion,
        $.simple_expansion,
        $.command_substitution,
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
        [choice('=', '=~'), PREC.ASSIGN],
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
        prec(PREC.ASSIGN, seq(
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
      prec.right(PREC.UNARY, seq(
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
      alias(prec(-2, repeat1($._any_special_character)), $.word),
    ),

    _primary_expression: $ => choice(
      $.word,
      // Fork addition: a backtick substitution holding only a comment, the usual
      // way to annotate continued arguments (`--flag \`# why\` \`).
      alias(token(prec(1, /`[ \t]*#[^`\n]*`/)), $.comment),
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
      $.subscript,
      $.simple_expansion,
      $.expansion,
      $._simple_variable_name,
      $.variable_name,
      $.string,
      $.raw_string,
      // Fork addition (fork.14): `$"name"` (`$((1 << $"shift"))`).
      $.translated_string,
    )),

    _arithmetic_hex_expansion: $ => seq(
      /-?0x/,
      choice($.expansion, $.command_substitution, $.simple_expansion),
    ),

    _arithmetic_binary_expression: $ => {
      const table = [
        [choice('+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '&=', '^=', '|='), PREC.UPDATE],
        [choice('=', '=~'), PREC.ASSIGN],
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
        // @ts-ignore
        return prec.left(precedence, seq(
          field('left', $._arithmetic_expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $._arithmetic_expression),
        ));
      }));
    },

    _arithmetic_ternary_expression: $ => prec.left(PREC.TERNARY, seq(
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
      prec(PREC.UNARY, seq(
        field('operator', tokenLiterals(1, '-', '+', '~')),
        $._arithmetic_expression,
      )),
      prec.right(PREC.UNARY, seq(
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
      $._arithmetic_expression,
      ')',
    ),


    concatenation: $ => prec(-1, seq(
      choice(
        $._primary_expression,
        alias($._any_special_character, $.word),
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
      optional(seq($._concat, '$')),
    )),

    // Fork change: `}` is its own token, so that a lone `}` can be refused as a
    // command name (bash: "syntax error near unexpected token `}'"). It has a
    // lower precedence than the `}` that closes a group, which it used to tie
    // with (the closing `}` won); everywhere else it is accepted as before.
    _any_special_character: $ => choice($._special_character, $._special_close_brace),

    _special_character: _ => token(prec(-1, choice('{', '[', ']'))),

    _special_close_brace: _ => token(prec(-2, '}')),

    string: $ => seq(
      '"',
      repeat(seq(
        choice(
          seq(optional('$'), $.string_content),
          $.expansion,
          $.simple_expansion,
          $.command_substitution,
          $.arithmetic_expansion,
        ),
        optional($._concat),
      )),
      optional('$'),
      '"',
    ),

    string_content: _ => token(prec(-1, /([^"`$\\\r\n]|\\(.|\r?\n))+/)),

    translated_string: $ => seq('$', $.string),

    array: $ => seq(
      '(',
      repeat($._literal),
      ')',
    ),

    raw_string: _ => /'[^']*'/,

    ansi_c_string: _ => /\$'([^']|\\')*'/,

    number: $ => choice(
      /-?(0x)?[0-9]+(#[0-9A-Za-z@_]+)?/,
      // the base can be an expansion or command substitution
      // Fork change: or a simple expansion (`16#$digit`).
      seq(/-?(0x)?[0-9]+#/, choice($.expansion, $.command_substitution, $.simple_expansion)),
    ),

    simple_expansion: $ => seq(
      '$',
      choice(
        $._simple_variable_name,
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
        $.string,
        $.raw_string,
        alias(/\s+/, $.regex),
      )),
    ),

    _expansion_regex_replacement: $ => seq(
      field('operator', choice('/', '//', '/#', '/%')),
      optional(choice(
        alias($._regex_no_slash, $.regex),
        $.string,
        // Fork addition: a single-quoted pattern (`${url//'https://x/'/y}`).
        $.raw_string,
        $.command_substitution,
        seq($.string, alias($._regex_no_slash, $.regex)),
        seq($.raw_string, alias($._regex_no_slash, $.regex)),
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
      optional($.regex),
    ),

    _expansion_max_length: $ => seq(
      field('operator', ':'),
      optional(choice(
        $._simple_variable_name,
        // Fork addition: `${s:$i:1}`, `${@:$#}`.
        $.simple_expansion,
        $.number,
        $.arithmetic_expansion,
        $.expansion,
        $.parenthesized_expression,
        $.command_substitution,
        alias($._expansion_max_length_binary_expression, $.binary_expression),
        /\n/,
      )),
      optional(seq(
        field('operator', ':'),
        optional($.simple_expansion),
        optional(choice(
          $._simple_variable_name,
          $.number,
          $.arithmetic_expansion,
          $.expansion,
          $.parenthesized_expression,
          $.command_substitution,
          alias($._expansion_max_length_binary_expression, $.binary_expression),
          /\n/,
        )),
      )),
    ),

    _expansion_max_length_expression: $ => choice(
      $._simple_variable_name,
      $.number,
      $.expansion,
      alias($._expansion_max_length_binary_expression, $.binary_expression),
    ),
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
          alias($._expansion_word, $.word),
          $.array,
          $.process_substitution,
        ),
      )),
    )),

    command_substitution: $ => choice(
      seq('$(', $._statements, ')'),
      seq('$(', field('redirect', $.file_redirect), ')'),
      // Fork addition (fork.14): `$((cmd) | x)` (see `_dollar_paren_subshell`).
      seq(alias($._dollar_paren_subshell, '$('), $._statements, ')'),
      // Fork addition (fork.14): an empty substitution (`$()`, `$(` newline `)`,
      // `` echo`` ``) expands to nothing; upstream reported a missing word.
      seq('$(', ')'),
      prec.left(1, seq('`', '`')),
      prec(1, seq('`', $._statements, '`')),
      seq('$`', $._statements, '`'),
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
    _extglob_blob: $ => seq(
      $.extglob_pattern,
      repeat(seq(
        choice($.string, $.raw_string, $.expansion, $.command_substitution),
        optional($.extglob_pattern),
      )),
    ),

    comment: _ => token(prec(-10, /#.*/)),

    _comment_word: _ => token(prec(-8, seq(
      choice(
        noneOf(...SPECIAL_CHARACTERS),
        seq('\\', noneOf('\\s')),
      ),
      repeat(choice(
        noneOf(...SPECIAL_CHARACTERS),
        seq('\\', noneOf('\\s')),
        '\\ ',
      )),
    ))),

    _simple_variable_name: $ => alias(/\w+/, $.variable_name),
    _multiline_variable_name: $ => alias(
      token(prec(-1, /(\w|\\\r?\n)+/)),
      $.variable_name,
    ),

    _special_variable_name: $ => alias(choice('*', '@', '?', '!', '#', '-', '$', '_'), $.special_variable_name),

    // Fork change: a word may contain extglob groups (`ls @(a|b)`, `rm !(*.txt)`,
    // `*.@(jpg|png)`), which a plain word token stopped at.
    word: _ => token(seq(
      choice(
        noneOf('#', ...SPECIAL_CHARACTERS),
        seq('\\', noneOf('\\s')),
        EXTGLOB_GROUP,
      ),
      repeat(choice(
        noneOf(...SPECIAL_CHARACTERS),
        seq('\\', noneOf('\\s')),
        '\\ ',
        EXTGLOB_GROUP,
      )),
    )),

    _c_terminator: _ => choice(';', /\n/, '&'),
    _terminator: _ => choice(';', ';;', /\n/, '&'),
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
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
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
      choice('=~', '=='),
      choice($._literal, $.regex),
    )),
    field('redirect', $.herestring_redirect),
  ));
}
