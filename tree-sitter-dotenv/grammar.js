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
          alias($._other_key, $.identifier),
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
          alias($._other_key, $.identifier),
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
          alias($._other_key, $.identifier),
        )),
        $._end_of_assignment,
      ),
      prec(1, seq(
        "export",
        field("key", choice(
          $.identifier,
          alias("export", $.identifier),
          alias($._other_key, $.identifier),
        )),
        $._end_of_assignment,
      )),
    ),

    comment: _ => /\#[^\n]*/,

    identifier: _ => /[A-Za-z_][A-Za-z0-9_]*/,
    // fork: keys with dots or dashes, or starting with a digit (`my.key`,
    // `my-key`, `1KEY`); python-dotenv and the dotenv package both take them
    _other_key: _ => /[A-Za-z0-9_]*[.\-][A-Za-z0-9_.\-]*|[0-9][A-Za-z0-9_.\-]*/,
    variable: $ => seq('$', choice(
      $.identifier,
      // `${maven.property}` placeholders allow dots and dashes
      seq(
        '{',
        alias(/[A-Za-z_][A-Za-z0-9_.\-]*/, $.identifier),
        // fork: `${NAME:-default}` and the other POSIX forms (`:?`, `:+`, `:=`)
        optional(alias(/:[-=?+][^}\r\n]*/, $.expansion)),
        '}',
      ),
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
      // fork: several words before or after a variable (`Hello world $USER`)
      $._unquoted_string,
      $.variable,
      alias($._lone_dollar, $.string_content),
    ),

    // fork: after its first character a word may hold quotes and `#`; only
    // whitespace before `#` starts a comment (python-dotenv, docker compose)
    _unquoted_string: $ => alias(/[^#\s"'$][^\s$]*(?:[ \t]+[^#\s$][^\s$]*)+/, $.string_content),

    _literal_string: $ => seq(
      "'",
      // fork: `\'` and `\\` are escapes inside single quotes (python-dotenv, dotenv)
      optional(alias(/([^'\\]|\\(.|\r?\n))+/, $.string_content)),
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
    // fork: quotes and `#` may follow the first character (`it's`, `{"a":1}`, `a#b`)
    value: _ => /([^#\s"'$\\]|\\[^\r\n]?)([^\s$\\]|\\[^\r\n]?)*/,
  },
});
