/**
 * @file Matlab grammar for tree-sitter
 * @author Álan Crístoffer <acristoffers@startmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/* eslint-disable arrow-parens */
/* eslint-disable camelcase */
/* eslint-disable-next-line spaced-comment */
/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// Operator precedence of MATLAB (documentation, "Operator Precedence"), loosest first:
// `||`, `&&`, `|`, `&`, comparisons, `:`, binary `+ -`, `* / \ .* ./ .\`, unary `+ - ~`,
// then transpose and power (`.' .^ ' ^`, one level). Operators of one level associate to the
// left; a sign or `~` that starts an exponent binds tighter (MATLAB's level 3).
const PREC = {
  parenthesis: -1,
  or: 2,
  and: 4,
  bitwise_or: 6,
  bitwise_and: 8,
  compare: 10,
  range: 12,
  plus: 14,
  times: 16,
  unary: 18,
  not: 18,
  postfix: 20,
  power: 20,
  exponent_sign: 22,
  call: 23,
  member: 24,
};

module.exports = grammar({
  name: 'matlab',

  conflicts: ($) => [
    [$.field_expression],
    [$.range],
    [$.block],
    [$._index_range],
    [$._index_arguments],
    [$.function_call, $._function_call_with_keywords],
    [$.block, $._functionless_block],
    [$.function_definition, $._function_definition_with_end],
    [$._function_definition_with_end],
  ],

  externals: ($) => [
    $.comment,
    $.line_continuation,
    $.command_name,
    $.command_argument,
    $._single_quote_string_start,
    $._single_quote_string_end,
    $._double_quote_string_start,
    $._double_quote_string_end,
    $.formatting_sequence,
    $.escape_sequence,
    $.string_content,
    $._entry_delimiter,
    $._multioutput_variable_start,
    $._external_identifier,
    $._catch_identifier,
    $._transpose,
    $._ctranspose,
    $._eof,
    // Fork change (fork.14): hidden (`_error_sentinel`); only the scanner sees
    // it (valid in error recovery only), no rule uses it, so node-types has no entry.
    $._error_sentinel,
    $._number_with_trailing_point,
  ],

  extras: ($) => [/\s/, $.comment, $.line_continuation],

  rules: {
    source_file: ($) =>
      seq(
        repeat($._end_of_line),
        choice(
          optional(seq($._block, repeat($.function_definition))),
          repeat1($.function_definition),
        ),
      ),

    _block: ($) =>
      repeat1(
        seq(
          choice(
            $._statement,
            $._expression,
            alias($._function_definition_with_end, $.function_definition),
          ),
          choice(repeat1($._end_of_line), $._eof),
        ),
      ),
    _functionless_block: ($) =>
      prec(1, repeat1(
        seq(
          choice($._statement, $._expression),
          choice(repeat1($._end_of_line), $._eof),
        ),
      )),
    block: ($) => $._block,

    identifier: ($) => choice($._external_identifier, $._keywords),

    _statement: ($) =>
      choice(
        $.assignment,
        $.break_statement,
        $.class_definition,
        $.command,
        $.continue_statement,
        $.for_statement,
        $.global_operator,
        $.if_statement,
        $.persistent_operator,
        $.return_statement,
        $.spmd_statement,
        $.switch_statement,
        $.try_statement,
        $.while_statement,
      ),

    _expression: ($) => choice(...expressionKinds($)),

    parenthesis: ($) => prec(PREC.parenthesis, seq('(', $._expression, ')')),

    // The operand of every operator. Its precedence over `_expression` lets an expression run as
    // far as it can, as in MATLAB: `if a -b` tests `a - b`.
    _binary_expression: ($) => prec(1, choice(...expressionKinds($))),

    binary_operator: ($) => {
      const table = [
        [prec.left, '+', PREC.plus],
        [prec.left, '.+', PREC.plus],
        [prec.left, '-', PREC.plus],
        [prec.left, '.-', PREC.plus],
        [prec.left, '*', PREC.times],
        [prec.left, '.*', PREC.times],
        [prec.left, '/', PREC.times],
        [prec.left, './', PREC.times],
        [prec.left, '\\', PREC.times],
        [prec.left, '.\\', PREC.times],
        [prec.left, '^', PREC.power],
        [prec.left, '.^', PREC.power],
        [prec.left, '|', PREC.bitwise_or],
        [prec.left, '&', PREC.bitwise_and],
      ];

      return choice(
        // @ts-ignore
        ...table.map(([fn, operator, precedence]) =>
          fn(
            precedence,
            seq(
              field('left', $._binary_expression),
              // @ts-ignore
              operator,
              // @ts-ignore
              field('right', operator.endsWith('^') ? choice($._binary_expression, $._exponent_sign) : $._binary_expression),
            ),
          ),
        ),
      );
    },

    unary_operator: ($) =>
      prec(PREC.unary, seq(choice('+', '-'), field('operand', $._binary_expression))),

    indirect_access: ($) =>
      prec(
        -2,
        seq(
          '(',
          choice(
            $.number,
            $.binary_operator,
            $.field_expression,
            $.function_call,
            $.identifier,
            $.matrix,
            $.parenthesis,
            $.postfix_operator,
            $.string,
            $.unary_operator,
            $.not_operator,
          ),
          ')',
        ),
      ),
    field_expression: ($) =>
      prec.dynamic(
        PREC.member,
        seq(
          field('object', choice($.identifier, $.function_call)),
          repeat1(
            seq(
              '.',
              field(
                'field',
                choice(
                  $.identifier,
                  alias($._extended_keywords, $.identifier),
                  alias($._function_call_with_keywords, $.function_call),
                  $.indirect_access
                ),
              ),
            ),
          ),
        ),
      ),

    not_operator: ($) => prec(PREC.not, seq('~', $._binary_expression)),

    metaclass_operator: ($) => prec.left(seq('?', seq($.identifier, repeat(seq('.', $.identifier))))),

    handle_operator: ($) =>
      seq('@', seq($.identifier, repeat(seq('.', $.identifier)))),

    comparison_operator: ($) =>
      prec.left(
        PREC.compare,
        seq(
          $._binary_expression,
          choice('<', '<=', '==', '~=', '>=', '>'),
          $._binary_expression,
        ),
      ),

    boolean_operator: ($) =>
      choice(
        prec.left(
          PREC.and,
          seq(field('left', $._binary_expression), '&&', field('right', $._binary_expression)),
        ),
        prec.left(
          PREC.or,
          seq(field('left', $._binary_expression), '||', field('right', $._binary_expression)),
        ),
      ),

    postfix_operator: ($) =>
      prec.left(
        PREC.postfix,
        seq(
          field('operand', $._binary_expression),
          choice(alias($._transpose, "'"), alias($._ctranspose, ".'")),
        ),
      ),

    string: ($) =>
      choice(
        seq(
          alias($._double_quote_string_start, '"'),
          repeat(
            choice($.string_content, $.escape_sequence, $.formatting_sequence),
          ),
          alias($._double_quote_string_end, '"'),
        ),
        seq(
          alias($._single_quote_string_start, '\''),
          repeat(
            choice($.string_content, $.escape_sequence, $.formatting_sequence),
          ),
          alias($._single_quote_string_end, '\''),
        ),
      ),

    row: ($) =>
      seq(
        optional(','),
        choice($._expression, $.ignored_argument),
        repeat(
          seq(alias($._entry_delimiter, ','), choice($._expression, $.ignored_argument)),
        ),
        optional(alias($._entry_delimiter, ',')),
      ),
    matrix: ($) =>
      seq(
        '[',
        repeat(choice(/[,]*;[ ,;]*/, /[\r\n]/)),
        optional(seq($.row, repeat(seq(choice(/[,]*;[ ,;]*/, /[\r\n]/), optional($.row))))),
        ']',
      ),
    cell: ($) =>
      seq(
        '{',
        repeat(choice(/[,]*;[ ,;]*/, /[\r\n]/)),
        optional(seq($.row, repeat(seq(choice(/[,]*;[ ,;]*/, /[\r\n]/), optional($.row))))),
        '}',
      ),

    ignored_argument: (_) => prec(PREC.not + 1, '~'),

    // A = B
    // A(1) = B
    // A{1} = B
    // A.b = B
    // [A, B, C] = D
    assignment: ($) =>
      seq(
        field(
          'left',
          choice(
            $.identifier,
            $.field_expression,
            $.ignored_argument,
            $.function_call,
            $.multioutput_variable,
          ),
        ),
        '=',
        field('right', $._expression),
      ),

    multioutput_variable: ($) =>
      seq(
        alias($._multioutput_variable_start, '['),
        repeat("\n"),
        optionalCommaSep(
          choice(
            $.identifier,
            $.field_expression,
            $.ignored_argument,
            $.function_call,
            $.ignored_argument,
          ),
        ),
        ']',
      ),

    spread_operator: (_) => ':',

    _index_boolean_operator: ($) =>
      choice(
        prec.left(
          PREC.and,
          seq(field('left', alias($._index_binary_expression, $._expression)), '&&', field('right', alias($._index_binary_expression, $._expression))),
        ),
        prec.left(
          PREC.or,
          seq(field('left', alias($._index_binary_expression, $._expression)), '||', field('right', alias($._index_binary_expression, $._expression))),
        ),
      ),
    _index_comparison_operator: ($) =>
      prec.left(
        PREC.compare,
        seq(
          $._index_binary_expression,
          choice('<', '<=', '==', '~=', '>=', '>'),
          $._index_binary_expression,
        ),
      ),
    _index_not_operator: ($) => prec(PREC.not, seq('~', alias($._index_binary_expression, $._expression))),
    _index_unary_operator: ($) =>
      prec(PREC.unary, seq(choice('+', '-'), field('operand', $._index_binary_expression))),
    _index_postfix_operator: ($) =>
      prec.left(
        PREC.postfix,
        seq(
          field('operand', $._index_binary_expression),
          choice(alias($._transpose, "'"), alias($._ctranspose, ".'")),
        ),
      ),
    _index_row: ($) =>
      seq(
        optional(','),
        choice($._index_expression, $.ignored_argument),
        repeat(
          seq(alias($._entry_delimiter, ','), choice($._index_expression, $.ignored_argument)),
        ),
        optional(alias($._entry_delimiter, ',')),
      ),
    _index_matrix: ($) =>
      seq(
        '[',
        repeat("\n"),
        optional(seq(alias($._index_row, $.row), repeat(seq(choice(';', /[\r\n]/), optional(alias($._index_row, $.row)))))),
        ']',
      ),
    _index_range: ($) =>
      prec.right(
        PREC.range,
        choice(
          seq($._index_binary_expression, ':', $._index_binary_expression),
          prec.dynamic(1, seq($._index_binary_expression, ':', $._index_binary_expression, ':', $._index_binary_expression)),
        ),
      ),
    _index_parenthesis: ($) => prec(PREC.parenthesis, seq('(', $._index_expression, ')')),
    // _index_expression is intentionally a superset of _expression to avoid
    // conflicts like obj([1;end]) where the parser would otherwise reduce to
    // a non-index matrix/row too early.
    _index_expression: ($) => choice(...expressionKinds($, true)),
    // The operand of every operator inside an index or argument list (see `_binary_expression`).
    _index_binary_expression: ($) => prec(2, choice(...expressionKinds($, true))),
    _index_binary_operator: ($) => {
      const table = [
        [prec.left, '+', PREC.plus],
        [prec.left, '.+', PREC.plus],
        [prec.left, '-', PREC.plus],
        [prec.left, '.-', PREC.plus],
        [prec.left, '*', PREC.times],
        [prec.left, '.*', PREC.times],
        [prec.left, '/', PREC.times],
        [prec.left, './', PREC.times],
        [prec.left, '\\', PREC.times],
        [prec.left, '.\\', PREC.times],
        [prec.left, '^', PREC.power],
        [prec.left, '.^', PREC.power],
        [prec.left, '|', PREC.bitwise_or],
        [prec.left, '&', PREC.bitwise_and],
      ];
      return choice(
        // @ts-ignore
        ...table.map(([fn, op, p]) =>
          fn(p, seq(
            field('left', $._index_binary_expression),
            // @ts-ignore
            op,
            // @ts-ignore
            field('right', op.endsWith('^') ? choice($._index_binary_expression, $._index_exponent_sign) : $._index_binary_expression),
          )),
        ),
      );
    },
    _index_argument: ($) => choice($.spread_operator, $._index_expression),
    _index_arguments: ($) => commaSep1(field('argument', $._index_argument)),

    arguments: ($) =>
      choice(
        seq(
          $._index_arguments,
          optional(seq(',', commaSep1(seq($.identifier, '=', $._expression)))),
        ),
        commaSep1(seq($.identifier, '=', $._expression)),
      ),
    _args: ($) =>
      choice(
        seq('(', optional($.arguments), ')'),
        seq('{', optional($.arguments), '}'),
      ),
    function_call: ($) =>
      choice(
        prec.right(
          PREC.call,
          seq(
            field(
              'name',
              choice(
                alias($.end_keyword, $.identifier),
                $.identifier,
                $.function_call,
                $.field_expression,
              ),
            ),
            optional(seq('@', alias($.property_name, $.superclass))),
            $._args,
          ),
        ),
        prec.right(
          PREC.call,
          seq(
            field(
              'name',
              choice(
                $.identifier,
                $.function_call,
                $.field_expression,
              ),
            ),
            seq('@', alias($.property_name, $.superclass)),
            optional($._args),
          ),
        ),),
    _function_call_with_keywords: ($) =>
      choice(
        prec.right(
          PREC.call,
          seq(
            field(
              'name',
              choice(
                alias($.end_keyword, $.identifier),
                alias($._extended_keywords, $.identifier),
                $.identifier,
                $.function_call,
                $.field_expression,
              ),
            ),
            optional(seq('@', alias($.property_name, $.superclass))),
            $._args,
          ),
        ),
        prec.right(
          PREC.call,
          seq(
            field(
              'name',
              choice(
                $.identifier,
                $.function_call,
                $.field_expression,
              ),
            ),
            seq('@', alias($.property_name, $.superclass)),
            optional($._args),
          ),
        ),),

    command: ($) => prec.right(seq($.command_name, repeat($.command_argument))),

    // Unary operators cannot bind stronger in this case_clause, lest the world falls apart.
    range: ($) =>
      prec.right(
        PREC.range,
        choice(
          seq($._binary_expression, ':', $._binary_expression),
          prec.dynamic(1, seq($._binary_expression, ':', $._binary_expression, ':', $._binary_expression)),
        ),
      ),

    // MATLAB's precedence level 3 (`2^-3^2` is `(2^-3)^2`): a sign or `~` that starts an
    // exponent applies to the exponent's operand only.

    _index_exponent_not_operator: ($) => prec(PREC.exponent_sign, seq('~', exponentOperand($, true))),

    _index_exponent_unary_operator: ($) =>
      prec(PREC.exponent_sign, seq(choice('+', '-'), field('operand', exponentOperand($, true)))),

    _index_exponent_sign: ($) =>
      choice(
        alias($._index_exponent_unary_operator, $.unary_operator),
        alias($._index_exponent_not_operator, $.not_operator),
      ),

    _exponent_not_operator: ($) => prec(PREC.exponent_sign, seq('~', exponentOperand($, false))),

    _exponent_unary_operator: ($) =>
      prec(PREC.exponent_sign, seq(choice('+', '-'), field('operand', exponentOperand($, false)))),

    _exponent_sign: ($) =>
      choice(alias($._exponent_unary_operator, $.unary_operator), alias($._exponent_not_operator, $.not_operator)),

    return_statement: (_) => 'return',
    continue_statement: (_) => 'continue',
    break_statement: (_) => 'break',

    elseif_clause: ($) => prec.left(
      seq(
        'elseif',
        field('condition', $._expression),
        repeat($._end_of_line),
        optional($.block),
      )),
    else_clause: ($) => prec.left(seq('else', repeat($._end_of_line), optional($.block))),
    if_statement: ($) =>
      seq(
        'if',
        field('condition', $._expression),
        repeat($._end_of_line),
        optional($.block),
        repeat($.elseif_clause),
        optional($.else_clause),
        'end',
      ),

    iterator: ($) => seq($.identifier, '=', $._expression),
    parfor_options: ($) => choice($.number, $.identifier, $.field_expression, $.function_call, $.string),
    for_statement: ($) =>
      choice(
        seq(
          choice('for', 'parfor'),
          choice($.iterator, seq("(", $.iterator, ")")),
          repeat($._end_of_line),
          optional($.block),
          'end',
        ),
        seq(
          'parfor',
          '(',
          $.iterator,
          ',',
          $.parfor_options,
          ')',
          repeat($._end_of_line),
          optional($.block),
          'end',
        ),
      ),

    while_statement: ($) =>
      seq(
        'while',
        field('condition', $._expression),
        repeat($._end_of_line),
        optional($.block),
        'end',
      ),

    case_clause: ($) => prec.left(
      seq(
        'case',
        // MATLAB says it should be a `switch_expr`, but then accepts any expression
        field('condition', $._expression),
        repeat1($._end_of_line),
        optional($.block),
      )),
    otherwise_clause: ($) => prec.left(seq('otherwise', repeat($._end_of_line), optional($.block))),
    switch_statement: ($) =>
      seq(
        'switch',
        field('condition', $._expression),
        repeat($._end_of_line),
        repeat($.case_clause),
        optional($.otherwise_clause),
        'end',
      ),

    _lambda_arguments: ($) =>
      commaSep1(choice($.ignored_argument, $.identifier)),
    lambda: ($) =>
      prec.right(
        seq(
          '@',
          '(',
          alias(optional($._lambda_arguments), $.arguments),
          ')',
          field('expression', $._expression),
        ),
      ),

    global_operator: ($) => seq('global', repeat($.identifier)),

    persistent_operator: ($) => seq('persistent', repeat($.identifier)),

    _argument_attributes: ($) =>
      seq(
        '(',
        field('argument', $.identifier),
        repeat(seq(',', field('argument', $.identifier))),
        ')',
      ),
    class_property: ($) => seq($.identifier, '.?', $.identifier, repeat(seq('.', $.identifier))),
    arguments_statement: ($) =>
      prec.right(1, seq(
        'arguments',
        optional(alias($._argument_attributes, $.attributes)),
        repeat1($._end_of_line),
        repeat(seq(choice($.property, $.class_property), repeat1($._end_of_line))),
        'end',
        optional($._end_of_line),
      )),

    function_output: ($) =>
      seq(choice($.identifier, $.multioutput_variable), '='),
    function_arguments: ($) =>
      seq('(', field('arguments', optional($._lambda_arguments)), ')'),
    function_definition: ($) =>
      prec.dynamic(0, seq(
        'function',
        optional($.function_output),
        optional(choice('get.', 'set.')),
        field('name', choice($.identifier, $.property_name, alias($.end_keyword, $.identifier))),
        optional($.function_arguments),
        choice($._end_of_line, $._eof),
        repeat(seq(repeat(choice($.comment, $._end_of_line)), $.arguments_statement)),
        repeat(choice($.comment, $._end_of_line)),
        optional(alias($._functionless_block, $.block)),
        optional(seq(choice('end', 'endfunction'), optional(';'))),
      )),
    _function_definition_with_end: ($) =>
      prec.dynamic(1, seq(
        'function',
        optional($.function_output),
        optional(choice('get.', 'set.')),
        field('name', choice($.identifier, $.property_name, alias($.end_keyword, $.identifier))),
        optional($.function_arguments),
        optional(
          seq(
            $._end_of_line,
            repeat(seq(repeat(choice($.comment, $._end_of_line)), $.arguments_statement)),
            repeat(choice($.comment, $._end_of_line)),
            optional($.block),
          )
        ),
        choice('end', 'endfunction'),
        optional(';'),
      )),

    _negated_attribute: ($) => seq("~", $.identifier),
    attribute: ($) => choice(alias($._negated_attribute, $.not_operator), seq($.identifier, optional(seq('=', $._expression)))),
    attributes: ($) =>
      seq('(', $.attribute, repeat(seq(',', $.attribute)), ')'),
    superclasses: ($) =>
      seq('<', $.property_name, repeat(seq('&', $.property_name))),
    dimensions: ($) =>
      seq('(', commaSep1(choice($.number, $.spread_operator)), ')'),
    validation_functions: ($) =>
      seq(
        '{',
        optional(
          seq(
            choice($.function_call, $.identifier, $.field_expression),
            repeat(
              seq(
                optional(','),
                choice($.function_call, $.identifier, $.field_expression),
              ),
            ),
          ),
        ),
        '}',
      ),
    default_value: ($) => seq('=', $._expression),
    property_name: ($) =>
      prec.right(
        -1,
        seq(
          $.identifier,
          repeat(seq('.', $.identifier)),
          optional(seq('.', '*')),
        ),
      ),
    property: ($) =>
      prec.right(
        choice(
          seq(
            field(
              'name',
              choice($.identifier, $.property_name, $.ignored_argument),
            ),
            optional($.dimensions),
            optional(choice($.identifier, $.property_name)),
            optional($.validation_functions),
            optional($.default_value),
          ),
          seq(
            field(
              'name',
              choice($.identifier, $.property_name, $.ignored_argument),
            ),
            '@',
            $.identifier,
            alias(optional(choice('vector', 'matrix', 'scalar')), $.identifier),
            optional($.default_value),
          )
        ),
      ),
    properties: ($) =>
      seq(
        'properties',
        optional($.attributes),
        $._end_of_line,
        repeat(choice(seq($.property, $._end_of_line), $._end_of_line, $.comment)),
        'end',
      ),
    function_signature: ($) =>
      seq(
        optional($.function_output),
        optional(choice('get.', 'set.')),
        field('name', alias(choice($._external_identifier, 'get', 'set', 'arguments'), $.identifier)),
        optional($.function_arguments),
      ),
    methods: ($) =>
      seq(
        'methods',
        optional($.attributes),
        repeat($._end_of_line),
        repeat(
          seq(
            choice(
              $.comment,
              alias(seq($.function_output, field('name', alias('end', $.identifier)), $.function_arguments), $.function_signature),
              $.function_signature,
              alias($._function_definition_with_end, $.function_definition)),
            repeat($._end_of_line)),
        ),
        'end',
      ),
    events: ($) =>
      seq(
        'events',
        optional($.attributes),
        $._end_of_line,
        repeat(choice(seq($.identifier, $._end_of_line), $._end_of_line, $.comment)),
        'end',
      ),
    enum: ($) =>
      seq($.identifier, optional(seq('(', optional(commaSep1($._expression)), ')'))),
    enumeration: ($) =>
      seq(
        'enumeration',
        optional($.attributes),
        $._end_of_line,
        repeat(choice(seq($.enum, $._end_of_line), $._end_of_line, $.comment)),
        'end',
      ),
    class_definition: ($) =>
      seq(
        'classdef',
        optional($.attributes),
        field('name', $.identifier),
        optional($.superclasses),
        $._end_of_line,
        repeat(choice($.properties, $.methods, $.events, $.enumeration, $._end_of_line, $.comment)),
        'end',
      ),

    catch_clause: ($) => prec.left(
      seq(
        'catch',
        optional(seq(alias($._catch_identifier, $.identifier), $._end_of_line)),
        repeat($._end_of_line),
        optional($.block),
      )),
    try_statement: ($) =>
      seq(
        'try',
        repeat($._end_of_line),
        optional($.block),
        optional($.catch_clause),
        'end',
      ),

    spmd_statement: ($) =>
      seq(
        'spmd',
        optional(seq('(', optional(choice($._expression, seq($._expression, ',', $._expression))), ')')),
        repeat($._end_of_line),
        optional($.block),
        'end',
      ),

    // `1.` (a number ending in its point) comes from the scanner, which leaves `1./x` to
    // `1` `./` `x`.
    number: ($) => choice(
      /(\d+(\.\d+)?|\.\d+)([eEdD][+-]?\d+)?[ij]?/,
      $._number_with_trailing_point,
      /0[xX][\dA-Fa-f]+([suSU](8|16|32|64))?/,
      /0[bB][01]+([suSU](8|16|32|64))?/
    ),

    end_keyword: ($) => 'end',

    _keywords: ($) => choice("get", "set", "properties", "arguments", "enumeration", "events", "methods"),

    _extended_keywords: ($) => prec(100, choice(
      "break", "case", "catch", "classdef", "continue", "else", "elseif", "end", "for", "function",
      "global", "if", "otherwise", "parfor", "persistent", "return", "spmd", "switch", "try",
      "while",
    )),

    _end_of_line: ($) => choice(';', '\n', '\r', ','),
  },
});

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @return {SeqRule}
 *
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/**
 * Creates a rule to match zero or more of the rules optionally separated by a comma
 *
 * @param {Rule} rule
 *
 * @return {ChoiceRule}
 *
 */
function optionalCommaSep(rule) {
  return optional(seq(rule, repeat(seq(optional(','), rule)), optional(',')));
}

/**
 * Every kind of expression; inside an index or argument list (`index`), the `_index_*` forms,
 * where `end` is an expression.
 *
 * @param {GrammarSymbols<string>} $
 * @param {boolean} [index]
 *
 * @return {RuleOrLiteral[]}
 */
function expressionKinds($, index = false) {
  return index ? [
    alias($._index_boolean_operator, $.boolean_operator),
    $.field_expression,
    $.function_call,
    $.handle_operator,
    $.identifier,
    $.cell,
    $.lambda,
    alias($._index_matrix, $.matrix),
    $.metaclass_operator,
    alias($._index_not_operator, $.not_operator),
    $.number,
    alias($._index_comparison_operator, $.comparison_operator),
    alias($._index_parenthesis, $.parenthesis),
    alias($._index_range, $.range),
    alias($._index_binary_operator, $.binary_operator),
    alias($._index_postfix_operator, $.postfix_operator),
    $.string,
    alias($._index_unary_operator, $.unary_operator),
    $.end_keyword,
  ] : [
    $.binary_operator,
    $.boolean_operator,
    $.cell,
    $.comparison_operator,
    $.function_call,
    $.handle_operator,
    $.identifier,
    $.lambda,
    $.matrix,
    $.metaclass_operator,
    $.not_operator,
    $.number,
    $.parenthesis,
    $.postfix_operator,
    $.range,
    $.string,
    $.unary_operator,
    $.field_expression,
  ];
}

/**
 * The operand of a sign or `~` that starts an exponent (`2^-x`): a primary, or another sign.
 *
 * @param {GrammarSymbols<string>} $
 * @param {boolean} index inside an index or argument list, where `end` is an expression
 *
 * @return {ChoiceRule}
 */
function exponentOperand($, index) {
  return index ? choice(
    $.cell,
    $.field_expression,
    $.function_call,
    $.identifier,
    alias($._index_matrix, $.matrix),
    $.number,
    alias($._index_parenthesis, $.parenthesis),
    $.string,
    $.end_keyword,
    alias($._index_exponent_unary_operator, $.unary_operator),
    alias($._index_exponent_not_operator, $.not_operator),
  ) : choice(
    $.cell,
    $.field_expression,
    $.function_call,
    $.identifier,
    $.matrix,
    $.number,
    $.parenthesis,
    $.string,
    alias($._exponent_unary_operator, $.unary_operator),
    alias($._exponent_not_operator, $.not_operator),
  );
}
