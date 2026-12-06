/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const newline = /\r?\n/;

const decimal_integer = /[+-]?(0|[1-9](_?[0-9])*)/;
const decimal_integer_in_float_exponent_part = /[+-]?[0-9](_?[0-9])*/; // allow leading zeros
const hexadecimal_integer = /0x[0-9a-fA-F](_?[0-9a-fA-F])*/;
const octal_integer = /0o[0-7](_?[0-7])*/;
const binary_integer = /0b[01](_?[01])*/;
const float_fractional_part = /[.][0-9](_?[0-9])*/;
const float_exponent_part = seq(/[eE]/, decimal_integer_in_float_exponent_part);

// Fork change: RFC 3339 date-fullyear is exactly four digits (upstream accepted any count).
const rfc3339_date = /([0-9]{4})-(0[1-9]|1[012])-(0[1-9]|[12][0-9]|3[01])/;
const rfc3339_delimiter = /[ tT]/;
// Fork change: seconds are optional (TOML 1.1); a fraction needs seconds.
const rfc3339_time = /([01][0-9]|2[0-3]):([0-5][0-9])(:([0-5][0-9]|60)([.][0-9]+)?)?/;
const rfc3339_offset = /([zZ])|([+-]([01][0-9]|2[0-3]):[0-5][0-9])/;

module.exports = grammar({
  name: 'toml',

  externals: $ => [
    $._line_ending_or_eof,
    $._multiline_basic_string_content,
    $._multiline_basic_string_end,
    $._multiline_literal_string_content,
    $._multiline_literal_string_end,
  ],

  extras: $ => [$.comment, /[ \t]/],

  rules: {
    document: $ =>
      seq(
        repeat(choice($.pair, newline)),
        repeat(choice($.table, $.table_array_element)),
      ),

    comment: $ =>
      token(prec(-1, seq(
        '#',
        repeat(/[^\x00-\x08\x0a-\x1f\x7f]/),
      ))),

    table: $ =>
      seq(
        '[',
        choice($.dotted_key, $._key),
        ']',
        $._line_ending_or_eof,
        repeat(choice($.pair, newline)),
      ),

    table_array_element: $ =>
      seq(
        '[[',
        choice($.dotted_key, $._key),
        ']]',
        $._line_ending_or_eof,
        repeat(choice($.pair, newline)),
      ),

    pair: $ => seq($._inline_pair, $._line_ending_or_eof),
    _inline_pair: $ => seq(choice($.dotted_key, $._key), '=', $._inline_value),

    _key: $ => choice($.bare_key, $.quoted_key),
    dotted_key: $ => seq(choice($.dotted_key, $._key), '.', $._key),
    bare_key: $ => /[A-Za-z0-9_-]+/,
    quoted_key: $ => choice($._basic_string, $._literal_string),

    _inline_value: $ =>
      choice(
        $.string,
        $.integer,
        $.float,
        $.boolean,
        $.offset_date_time,
        $.local_date_time,
        $.local_date,
        $.local_time,
        $.array,
        $.inline_table,
      ),

    string: $ =>
      choice(
        $._basic_string,
        $._multiline_basic_string,
        $._literal_string,
        $._multiline_literal_string,
      ),
    _basic_string: $ =>
      seq(
        '"',
        repeat(
          choice(
            token.immediate(
              repeat1(/[^\x00-\x08\x0a-\x1f\x22\x5c\x7f]/),
            ),
            $.escape_sequence,
          ),
        ),
        token.immediate('"'),
      ),
    _multiline_basic_string: $ =>
      seq(
        '"""',
        repeat(
          choice(
            token.immediate(
              repeat1(/[^\x00-\x08\x0a-\x1f\x22\x5c\x7f]/),
            ),
            $._multiline_basic_string_content,
            token.immediate(newline),
            $.escape_sequence,
            alias($._escape_line_ending, $.escape_sequence),
          ),
        ),
        $._multiline_basic_string_end,
      ),
    // Fork change: `\e` and `\xHH` (TOML 1.1); `\u`/`\U` take Unicode scalar
    // values only (no surrogates D800-DFFF, nothing above 10FFFF).
    escape_sequence: $ =>
      token.immediate(seq('\\', choice(
        /[btnfre"\\]/,
        /x[0-9a-fA-F]{2}/,
        /u([0-9a-cA-Ce-fE-F][0-9a-fA-F]{3}|[dD][0-7][0-9a-fA-F]{2})/,
        /U(0000([0-9a-cA-Ce-fE-F][0-9a-fA-F]{3}|[dD][0-7][0-9a-fA-F]{2})|000[1-9a-fA-F][0-9a-fA-F]{4}|0010[0-9a-fA-F]{4})/,
      ))),
    // Fork change: whitespace may follow the line-ending backslash (TOML 1.0).
    _escape_line_ending: $ => token.immediate(seq(/\\[ \t]*/, newline)),
    _literal_string: $ =>
      seq(
        '\'',
        optional(
          token.immediate(
            repeat1(/[^\x00-\x08\x0a-\x1f\x27\x7f]/),
          ),
        ),
        token.immediate('\''),
      ),
    _multiline_literal_string: $ =>
      seq(
        '\'\'\'',
        repeat(
          choice(
            token.immediate(
              repeat1(/[^\x00-\x08\x0a-\x1f\x27\x7f]/),
            ),
            $._multiline_literal_string_content,
            token.immediate(newline),
          ),
        ),
        $._multiline_literal_string_end,
      ),

    integer: $ =>
      choice(
        decimal_integer,
        hexadecimal_integer,
        octal_integer,
        binary_integer,
      ),

    float: $ =>
      choice(
        token(
          seq(
            decimal_integer,
            choice(
              float_fractional_part,
              seq(optional(float_fractional_part), float_exponent_part),
            ),
          ),
        ),
        /[+-]?(inf|nan)/,
      ),

    boolean: $ => /true|false/,

    offset_date_time: $ =>
      token(seq(rfc3339_date, rfc3339_delimiter, rfc3339_time, rfc3339_offset)),
    local_date_time: $ =>
      token(seq(rfc3339_date, rfc3339_delimiter, rfc3339_time)),
    local_date: $ => rfc3339_date,
    local_time: $ => rfc3339_time,

    array: $ =>
      seq(
        '[',
        repeat(newline),
        optional(
          seq(
            $._inline_value,
            repeat(newline),
            repeat(seq(',', repeat(newline), $._inline_value, repeat(newline))),
            optional(seq(',', repeat(newline))),
          ),
        ),
        ']',
      ),

    // Fork change: newlines (hence comments) and a trailing comma are allowed
    // inside inline tables (TOML 1.1). The contents are a hidden rule, so their
    // parse states are shared by every place an inline table can appear.
    inline_table: $ => seq('{', optional($._inline_table_body), '}'),
    _inline_table_body: $ =>
      choice(
        repeat1(newline),
        seq(
          $._inline_table_entry,
          repeat(seq(',', $._inline_table_entry)),
          optional(seq(',', repeat(newline))),
        ),
      ),
    _inline_table_entry: $ => seq(repeat(newline), alias($._inline_pair, $.pair), repeat(newline)),
  },
});
