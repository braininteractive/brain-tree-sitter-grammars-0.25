/**
 * @file Cue grammar for tree-sitter
 * @author Jean-Philippe Braun <eon@patapon.info>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 * @see {@link https://cuelang.org|official website}
 * @see {@link https://github.com/cue-lang/cue/blob/master/doc/ref/spec.md|official syntax spec}
 */

// deno-lint-ignore-file ban-ts-comment
/* eslint-disable arrow-parens */
/* eslint-disable camelcase */
/* eslint-disable-next-line spaced-comment */
/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

/**
 * Creates a rule to match one or more of the rules separated by the separator
 * and optionally adds a trailing separator (default is false).
 *
 * @param {Rule} rule
 * @param {string} separator - The separator to use.
 * @param {boolean?} trailing_separator - Whether to allow a trailing separator or not.
 *
 * @return {SeqRule}
 *
 */
function listSeq(rule, separator, trailing_separator = false) {
  return trailing_separator ?
    seq(rule, repeat(seq(separator, rule)), optional(separator)) :
    seq(rule, repeat(seq(separator, rule)));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 * @param {boolean?} trailing_separator - Whether to allow a trailing separator or not.
 *
 * @return {SeqRule}
 */
function commaSep1(rule, trailing_separator = false) {
  return listSeq(rule, ',', trailing_separator);
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 * @param {boolean?} trailing_separator - Whether to allow a trailing separator or not.
 *
 * @return {ChoiceRule}
 *
 */
function commaSep(rule, trailing_separator = false) {
  return optional(commaSep1(rule, trailing_separator));
}

/**
 * Creates a rule to match one or more of the rules optionally separated by a comma
 *
 * @param {Rule} rule
 *
 * @return {SeqRule}
 *
 */
function optionalCommaSep1(rule) {
  return seq(rule, repeat(seq(optional(','), rule)), optional(','));
}

/**
 * Creates a rule to optionally match one or more of the rules optionally separated by a comma
 *
 * @param {Rule} rule
 *
 * @return {ChoiceRule}
 *
 */
function optionalCommaSep(rule) {
  return optional(optionalCommaSep1(rule));
}

const PREC = {
  bitwise_or: 1,
  bitwise_and: 2,
  or: 3,
  and: 4,
  compare: 5,
  add: 6,
  multiply: 7,
  unary: 8,
  call: 9,
};

const primitive_types = [
  'number',
  'float',
  'float32',
  'float64',
  'uint',
  'uint8',
  'uint16',
  'uint32',
  'uint64',
  'uint128',
  'int',
  'int8',
  'int16',
  'int32',
  'int64',
  'int128',
  'string',
  'bytes',
  'bool',
  'rune',
];

module.exports = grammar({
  name: 'cue',

  extras: $ => [
    $.comment,
    /\s/,
  ],

  externals: $ => [
    $._multi_str_content,
    $._multi_bytes_content,
    $._raw_str_content,
    $._raw_bytes_content,
    $._multi_raw_str_content,
    $._multi_raw_bytes_content,
    $.multiplier,
    // fork (upstream): never produced; valid only during error recovery,
    // where the scanner reads nothing (no string content up to the end of
    // the file from every position)
    $._error_sentinel,
    // fork: raw strings with several '#', as in ##"a"#b"##. The grammar's
    // lexer reads the first two '#'; the scanner reads the rest of the
    // opening delimiter and counts the '#', so that it finds the closing
    // delimiter, the interpolations (\##() and the escapes (\##n) of the
    // string. Raw strings with one '#' are read as before: the scanner is
    // not called where a string may start, so other code does not pay for it.
    $._hash_raw_start,
    $._hash_raw_content,
    $._hash_raw_end,
    $._hash_raw_interpolation_start,
  ],

  inline: $ => [
    $.keyword_identifier,
  ],

  supertypes: $ => [
    $.expression,
    $.primary_expression,
    $.literal,
  ],

  conflicts: $ => [
    [$._embedding, $._label_alias_expr],
    [$._label_name, $.primary_expression],
    [$._label_name, $.string],
    // fork (upstream): nested attribute brackets
    [$._attr_item],
  ],

  word: $ => $.identifier,

  rules: {
    source_file: $ => prec(1, seq(
      optionalCommaSep($.attribute),
      optional($.package_clause),
      optionalCommaSep($.import_declaration),
      optionalCommaSep($._declaration),
    )),

    _package_identifier: $ => alias($.identifier, $.package_identifier),

    package_clause: $ => seq(
      'package',
      $._package_identifier,
    ),

    import_declaration: $ => seq(
      'import',
      choice(
        $.import_spec,
        $.import_spec_list,
      ),
    ),

    import_spec: $ => seq(
      optional(field('name', choice(
        '.',
        '_',
        $._package_identifier,
      ))),
      field('path', $.string),
    ),

    import_spec_list: $ => seq(
      '(',
      optionalCommaSep($.import_spec),
      ')',
    ),

    identifier: _ => token(choice(
      seq(
        optional(choice('_#', '#', '_')),
        choice(/\p{L}/, '$', '_'),
        repeat(choice(/\p{L}/, '$', '_', /[0-9]/)),
      ),
      choice('_#', '#', '_'),
    )),
    keyword_identifier: $ => prec(-3, alias(
      choice(
        'let',
        'if',
        'for',
        'else',
        'try',
        ...primitive_types,
      ),
      $.identifier,
    )),

    attribute: $ => seq(
      '@',
      field('name', $.identifier),
      '(',
      optional(choice(',', '-')),
      repeat($._attr_group),
      ')',
    ),
    // fork (upstream): brackets nest in the body of an attribute, as in
    // @foo((x)), @foo(a=b(c)) and @foo(a=[1, 2]). Only (), [] and {} nest, as
    // in CUE: < and > are ordinary characters, as in @test(eq, <4).
    _attr_group: $ => prec.right(choice(
      $._attr_item,
      ',',
      prec.right(seq('=', optional(choice($._attr_item, $.attr_path, $._attr_brackets)))),
      $._attr_brackets,
    )),

    _attr_brackets: $ => prec.right(choice(
      seq('(', repeat($._attr_group), ')'),
      seq('[', repeat($._attr_group), ']'),
      seq('{', repeat($._attr_group), '}'),
    )),

    _attr_item: $ => choice(
      alias($._attr_string, $.string),
      $.number,
      $.float,
      $.si_unit,
      $.boolean,
      $.null,
      $.top,
      $.bottom,
      $.primitive_type,
      seq('[', ']', alias($._attr_item, $.slice_type)),
      // fork (upstream): a * may stand alone, as in @foo(*[1] | [2]).
      seq('*', optional(prec.dynamic(1, alias($._attr_item, $.pointer_type)))),
      $.package_path,
      $.identifier,
      prec(-1, /[^0-9_]/),
    ),
    attr_path: _ => /(?:\/[\p{L}\d\.]+)*[\p{L}\d\.]+(?:\/[\p{L}\d\.]+)*(?:\/)?/,
    package_path: $ => seq($.identifier, repeat1(seq('.', $.identifier))),

    builtin_function: _ => choice(
      'len',
      'close',
      'and',
      'or',
      'div',
      'mod',
      'quo',
      'rem',
      'matchN',
      'matchIf',
      'error',
    ),

    _declaration: $ => prec(-1, choice(
      $.attribute,
      $.field,
      $.ellipsis,
      $._embedding,
      $.let_clause,
    )),

    _list_elem: $ => prec.right(choice(
      $.ellipsis,
      seq(
        $._embedding,
        optional(repeat(seq(',', $._embedding))),
        optional(seq(',', $.ellipsis)),
        optional(','),
      ),
    )),

    list_lit: $ => seq('[', repeat($._list_elem), ']'),

    struct_lit: $ => seq(
      '{',
      optionalCommaSep($._declaration),
      '}',
    ),

    ellipsis: $ => prec.left(seq(
      '...',
      optional($.expression),
    )),

    _embedding: $ => choice(
      $.comprehension,
      $._alias_expr,
    ),

    _label_name: $ => choice(
      prec.dynamic(1, $.identifier),
      prec(1, $.keyword_identifier),
      prec(1, alias($.primitive_type, $.identifier)),
      prec(1, alias($.builtin_function, $.identifier)),
      // fork (upstream): null, true, false and _ name fields too, and a raw
      // string is a label like any other string ($.null rather than 'null',
      // so that the null literal stays a single token)
      prec(1, alias(choice($.null, 'true', 'false', '_'), $.identifier)),
      prec.dynamic(1, alias($._simple_string_lit, $.string)),
      prec.dynamic(1, alias($._simple_raw_string_lit, $.string)),
      prec.dynamic(1, alias($._hash_raw_lit, $.string)),
      prec.dynamic(1, $.selector_expression),
      prec.dynamic(1, alias($.parenthesized_expression, $.dynamic)),
    ),

    _label_alias_expr: $ => alias($._alias_expr, $.optional),

    required: $ => seq($._label_name, '!'),

    optional: $ => seq($._label_name, '?'),

    _label_expr: $ => choice(
      $._label_name,
      $.optional,
      $.required,
      seq('[', $._label_alias_expr, ']'),
    ),

    label: $ => seq(
      optional(seq(
        field('alias', choice($.identifier, $.keyword_identifier)),
        '=',
      )),
      $._label_expr,
    ),

    postfix_alias: $ => seq(
      '~',
      choice(
        field('field', $.identifier),
        // fork: `~(X)` names the field only (CUE v0.18)
        seq('(', field('field', $.identifier), ')'),
        seq('(', field('label', $.identifier), ',', field('field', $.identifier), ')'),
      ),
    ),

    field: $ => prec.right(seq(
      repeat1(seq($.label, optional($.postfix_alias), ':')),
      $._value,
      optional($.attribute),
    )),

    _value: $ => alias($._alias_expr, $.value),

    for_clause: $ => seq(
      'for',
      choice($.identifier, '_'),
      optional(seq(',', choice($.identifier, '_'))),
      'in', $.expression,
    ),

    guard_clause: $ => seq('if', field('condition', $.expression)),

    let_clause: $ => seq('let', field('left', $.identifier), '=', field('right', $.expression)),

    _clause: $ => choice($.for_clause, $.guard_clause, $.let_clause, $.try_clause),

    try_clause: $ => seq(
      'try',
      optional(seq(field('left', $.identifier), '=', field('right', $.expression))),
    ),

    comprehension: $ => prec.right(seq(
      choice($.for_clause, $.guard_clause, $.try_clause),
      repeat(seq(optional(','), $._clause)),
      $.struct_lit,
      optional($.else_clause),
    )),

    else_clause: $ => seq('else', $.struct_lit),

    _alias_expr: $ => seq(
      optional(seq(field('alias', $.identifier), '=')),
      $.expression,
    ),

    expression: $ => prec.left(choice(
      $.primary_expression,
      $.unary_expression,
      $.binary_expression,
    )),

    primary_expression: $ => choice(
      $._builtin_reference,
      $.parenthesized_expression,
      $.selector_expression,
      $.index_expression,
      $.call_expression,
      $.postfix_expression,
      $.identifier,
      $.literal,
    ),

    // fork (upstream): the name of a builtin function used as a reference,
    // as in x: len, rather than called.
    _builtin_reference: $ => alias($.builtin_function, $.identifier),

    postfix_expression: $ => prec(PREC.call, seq(
      $.primary_expression,
      '?',
    )),

    binary_expression: $ => {
      const table = [
        ['+', PREC.add],
        ['-', PREC.add],
        ['*', PREC.multiply],
        ['/', PREC.multiply],
        ['|', PREC.bitwise_or],
        ['&', PREC.bitwise_and],
        ['||', PREC.or],
        ['&&', PREC.and],
        [choice('==', '=~', '!~', '!=', '<', '<=', '>', '>='), PREC.compare],
      ];

      // @ts-ignore
      return choice(...table.map(([operator, precedence]) => prec.left(precedence, seq(
        field('left', $.expression),
        // @ts-ignore
        field('operator', operator),
        field('right', $.expression),
      ))));
    },

    unary_expression: $ => {
      // fork: `==` is unary too (CUE v0.15)
      const unary_operators = ['+', '-', '!', '*', '==', '!=', '<', '<=', '>', '>=', '=~', '!~'];

      return choice(...unary_operators.map((operator) => prec(PREC.unary, seq(
        field('operator', operator),
        field('argument', $.expression),
      ))));
    },

    parenthesized_expression: $ => seq('(', $.expression, ')'),

    // fork (upstream): a call applies to any operand, as in f(1), int(1) and
    // [1](0).
    call_expression: $ => prec(PREC.call, seq(
      field('function', choice(
        $.builtin_function,
        $.primary_expression,
      )),
      $.arguments,
    )),

    // fork (upstream): an index may end with a comma, as in l[0,] and l[1
    // followed by a newline (CUE inserts the comma)
    index_expression: $ => prec(PREC.call, seq(
      $.primary_expression,
      token.immediate('['),
      field('index', $.expression),
      optional(','),
      ']',
    )),

    selector_expression: $ => seq(
      $.primary_expression,
      '.',
      choice($.identifier, alias($._simple_string_lit, $.string)),
    ),

    // fork (upstream): the arguments directly follow the function, as cue fmt
    // writes them, so that a dynamic label such as (k) on the next line is
    // not taken as a call.
    arguments: $ => seq(
      token.immediate('('),
      commaSep(optional($.expression)),
      ')',
    ),

    literal: $ =>
      choice(
        $.struct_lit,
        $.list_lit,
        $.string,
        $.number,
        $.float,
        $.si_unit,
        $.boolean,
        $.null,
        $.top,
        $.bottom,
        $.primitive_type,
      ),

    primitive_type: _ => choice(...primitive_types),

    top: _ => '_',

    bottom: _ => '_|_',

    boolean: _ => choice('true', 'false'),

    null: _ => 'null',

    number: _ => {
      // fork (upstream): an underscore may follow the base prefix (0x_ff)
      const binary_literal = seq(
        /0[bB]_?/,
        /[01](_?[01])*/,
      );

      const hex_literal = seq(
        /0[xX]_?/,
        /[\da-fA-F](_?[\da-fA-F])*/,
      );

      const octal_literal = seq(
        optional(choice('-', '+')),
        /0[oO]_?/,
        /[0-7](_?[0-7])*/,
      );

      const decimal_digits = /\d(_?\d)*/;
      const signed_integer = seq(optional(choice('-', '+')), decimal_digits);

      const decimal_integer_literal = choice(
        '0',
        seq(optional('0'), /[1-9]/, optional(seq(optional('_'), decimal_digits))),
      );

      const decimal_literal = choice(
        seq(optional(choice('-', '+')), decimal_integer_literal),
        decimal_digits,
        signed_integer,
      );


      return token(choice(
        hex_literal,
        binary_literal,
        decimal_literal,
        octal_literal,
      ));
    },

    float: _ => {
      const hex_digit = /[0-9a-fA-F]/;
      const hex_digits = seq(hex_digit, repeat(seq(optional('_'), hex_digit)));

      const decimal_digits = /\d(_?\d)*/;

      const decimal_exponent = seq(choice('e', 'E'), optional(choice('+', '-')), decimal_digits);

      const decimal_float_literal = choice(
        seq(optional('-'), optional(decimal_digits), '.', optional(decimal_digits), optional(decimal_exponent)),
        seq(decimal_digits, decimal_exponent),
      );

      const hex_exponent = seq(choice('p', 'P'), optional(choice('+', '-')), decimal_digits);
      const hex_mantissa = choice(
        seq(optional('_'), hex_digits, '.', optional(hex_digits)),
        seq(optional('_'), hex_digits),
        seq('.', hex_digits),
      );
      const hex_float_literal = seq('0', choice('x', 'X'), hex_mantissa, hex_exponent);

      return token(choice(decimal_float_literal, hex_float_literal));
    },

    // fork (upstream): a number with a multiplier, as in 1Ki and 1.5G. The
    // external scanner recognizes the multiplier only directly after the
    // number, so that a label on the next line, such as Pi, is not taken as
    // one (an immediate token made of letters is a keyword of identifier,
    // and keywords ignore immediacy).
    si_unit: $ => seq(
      choice($.float, $.number),
      field('unit', $.multiplier),
    ),

    escape_char: _ => token.immediate(seq(
      '\\',
      repeat('#'),
      seq(choice('a', 'b', 'f', 'n', 'r', 't', 'v', '/', '\\', '\'', '"')),
    )),

    escape_byte: _ => token.immediate(seq(
      '\\',
      repeat('#'),
      choice(
        /[0-7]{3}/, // octal byte value
        /x[0-9a-fA-F]{2}/, // hex byte value
      ),
    )),

    _escape_unicode: $ => choice(
      $.escape_char,
      alias(token.immediate(seq(
        '\\',
        repeat('#'),
        choice(
          /u[0-9a-fA-F]{4}/,
          /U[0-9a-fA-F]{8}/,
        ))),
      $.escape_unicode,
      ),
    ),

    // fork (upstream): in a multiline literal, a backslash at the end of a
    // line escapes the newline.
    _escape_newline: _ => token.immediate(seq('\\', repeat('#'), /\r?\n/)),

    // fork: the strings of an attribute body, all but the raw strings with
    // several '#': there `##` stays two characters, as before.
    _attr_string: $ => choice(
      $._simple_string_lit,
      $._simple_bytes_lit,
      $._multiline_string_lit,
      $._multiline_bytes_lit,
      $._simple_raw_string_lit,
      $._simple_raw_bytes_lit,
      $._multiline_raw_string_lit,
      $._multiline_raw_bytes_lit,
    ),

    string: $ => choice(
      $._simple_string_lit,
      $._simple_bytes_lit,
      $._multiline_string_lit,
      $._multiline_bytes_lit,
      $._simple_raw_string_lit,
      $._simple_raw_bytes_lit,
      $._multiline_raw_string_lit,
      $._multiline_raw_bytes_lit,
      $._hash_raw_lit,
    ),

    _simple_string_lit: $ => seq(
      '"',
      repeat(choice(
        token.immediate(prec(1, /[^"\n\\]+/)),
        $.interpolation,
        $._escape_unicode,
      )),
      '"',
    ),

    _simple_bytes_lit: $ => seq(
      '\'',
      repeat(choice(
        token.immediate(prec(1, /[^'\n\\]+/)),
        $.interpolation,
        $.escape_byte,
        $._escape_unicode,
      )),
      '\'',
    ),

    _multiline_string_lit: $ => seq(
      token('"""'),
      repeat(choice(
        $._multi_str_content,
        $.interpolation,
        $._escape_unicode,
        alias($._escape_newline, $.escape_char),
      )),
      token('"""'),
    ),

    _multiline_bytes_lit: $ => seq(
      token('\'\'\''),
      repeat(choice(
        $._multi_bytes_content,
        $.interpolation,
        $.escape_byte,
        $._escape_unicode,
        alias($._escape_newline, $.escape_char),
      )),
      token('\'\'\''),
    ),

    _simple_raw_string_lit: $ => choice(
      seq(
        '#"',
        repeat(choice(
          $._raw_str_content,
          $.raw_interpolation,
          $._escape_unicode,
        )),
        '"#',
      ),
      // fork (upstream): three quotes that are not followed by a newline
      // are the content of a one-line literal, as in #"""# (CUE v0.18).
      '#"""#',
    ),

    _simple_raw_bytes_lit: $ => choice(
      seq(
        '#\'',
        repeat(choice(
          $._raw_bytes_content,
          $.raw_interpolation,
          $.escape_byte,
          $._escape_unicode,
        )),
        '\'#',
      ),
      // fork (upstream): as #"""#.
      '#\'\'\'#',
    ),

    _multiline_raw_string_lit: $ => seq(
      token('#"""'),
      repeat(choice(
        $._multi_raw_str_content,
        $.raw_interpolation,
        $._escape_unicode,
        alias($._escape_newline, $.escape_char),
      )),
      token('"""#'),
    ),

    _multiline_raw_bytes_lit: $ => seq(
      token('#\'\'\''),
      repeat(choice(
        $._multi_raw_bytes_content,
        $.raw_interpolation,
        $.escape_byte,
        $._escape_unicode,
        alias($._escape_newline, $.escape_char),
      )),
      token('\'\'\'#'),
    ),

    // fork: the first two '#' of a raw string with several (hidden, as the
    // rest of its delimiters).
    _hashes: _ => /##/,

    // fork: a raw string with several '#', string or bytes, on one line or
    // several: one rule for the four kinds of literal, whose delimiters are
    // hidden (the scanner knows which kind it reads).
    _hash_raw_lit: $ => seq(
      $._hashes,
      $._hash_raw_start,
      repeat(choice(
        $._hash_raw_content,
        $.raw_interpolation,
        $.escape_byte,
        $._escape_unicode,
        alias($._escape_newline, $.escape_char),
      )),
      $._hash_raw_end,
    ),

    interpolation: $ => seq('\\(', $.expression, ')'),

    raw_interpolation: $ => seq(
      choice('\\#(', alias($._hash_raw_interpolation_start, '\\#(')),
      $.expression,
      ')',
    ),

    comment: _ => token(seq('//', /.*/)),
  },
});

module.exports.PREC = PREC;
