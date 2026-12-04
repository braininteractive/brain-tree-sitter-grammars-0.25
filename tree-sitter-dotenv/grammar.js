/// <reference types="tree-sitter-cli/dsl" />
// @ts-check
//
const integer_decimal = /(\-)?[1-9]\d*/
const integer_hexadecimal = /0[xX][0-9a-fA-F]+/
const float_fractional_part = /\.\d+/

module.exports = grammar({
  name: "dotenv",

  word: $ => $.identifier,

  externals: $ => [
    $._end_of_assignment,
    // a `$` that does not start a variable (`escape$`, `"cost: $5"`)
    $._lone_dollar,
  ],

  rules: {
    document: $ => repeat(choice(
      $.comment,
      $.assignment,
    )),

    assignment: $ => choice(
      seq(
        field("key", choice(
          $.identifier,
          alias("export", $.identifier),
        )),
        "=",
        optional(field("value", $._value)),
        $._end_of_assignment,
      ),
      prec(1, seq(
        "export",
        field("key", choice(
          $.identifier,
          alias("export", $.identifier),
        )),
        "=",
        optional(field("value", $._value)),
        $._end_of_assignment,
      )),
      // a key without `=` (python-dotenv: no value; docker: taken from the environment)
      seq(
        field("key", choice(
          $.identifier,
          alias("export", $.identifier),
        )),
        $._end_of_assignment,
      ),
      prec(1, seq(
        "export",
        field("key", choice(
          $.identifier,
          alias("export", $.identifier),
        )),
        $._end_of_assignment,
      )),
    ),

    comment: _ => /\#[^\n]*/,

    identifier: _ => /[A-Za-z_][A-Za-z0-9_]*/,
    variable: $ => seq('$', choice(
      $.identifier,
      // `${maven.property}` placeholders allow dots and dashes
      seq('{', alias(/[A-Za-z_][A-Za-z0-9_.\-]*/, $.identifier), '}')
    )),

    _value: $ => choice(
      $.string,
      $.number,
      $.boolean,
      $.variable,
      $.value,
      alias($._lone_dollar, $.value),
    ),

    // Strings

    string: $ => choice(
      $._string,
      $._literal_string,
      $._unquoted_string,
      $._unquoted_interpolation,
    ),

    // an unquoted value made of text and variables: `hello-${NAME}`, `$HOME/bin`
    _unquoted_interpolation: $ => seq(
      $._unquoted_part,
      repeat1($._unquoted_part),
    ),

    _unquoted_part: $ => choice(
      alias($.value, $.string_content),
      $.variable,
      alias($._lone_dollar, $.string_content),
    ),

    _unquoted_string: $ => alias(/[^\#\s\"\'\$]+(?:[ \t]+[^\#\s\"\'\$]+)+/, $.string_content),

    _literal_string: $ => seq(
      "'",
      optional(alias(/[^']+/, $.string_content)),
      "'",
    ),

    _string: $ => seq(
      '"',
      optional(repeat(choice(
        // a backslash escapes the next character (`\"`, `\$`, `\n`)
        alias(/([^"\\$]|\\(.|\r?\n))+/, $.string_content),
        $.variable,
        alias($._lone_dollar, $.string_content),
      ))),
      '"',
    ),

    // Numbers

    number: $ => choice(
      $.integer,
      $.float,
    ),

    integer: $ => choice(
      $.decimal,
      $.hexadecimal
    ),

    decimal: _ => integer_decimal,
    hexadecimal: _ => integer_hexadecimal,
    float: _ => token(seq(integer_decimal, float_fractional_part)),

    boolean: _ => token(choice('true', 'false')),

    // a backslash escapes the next character (`\$HOME`, `price\$`)
    value: _ => /([^#\s"'$\\]|\\[^\r\n]?)+/,
  },
});
