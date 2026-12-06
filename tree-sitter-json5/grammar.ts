import { commaSep, repChoice } from "./utils";

export = grammar({
  name: "json5",

  // fork: JSON5 white space also counts NBSP, BOM, LS, PS and Zs
  extras: ($) => [$.comment, /[\s\u00A0\uFEFF\u2028\u2029\p{Zs}]/u],
  inline: ($) => [$.name],

  rules: {
    file: ($) => $._value,

    comment: (_) =>
      token(choice(
        // fork: a line comment ends at any LineTerminator (LF, CR, LS, PS)
        seq("//", /[^\r\n\u2028\u2029]*/),
        seq("/*", /([^*]|\*+[^/*])*\*+/, "/")
      )),

    object: ($) => seq("{", commaSep($.member), "}"),
    member: ($) => seq(field("name", $.name), ":", field("value", $._value)),
    name: ($) => choice($.string, $.identifier),
    identifier: (_) => {
      // fork: ECMAScript IdentifierName as the json5 package reads it:
      // letters, letter numbers, `$`, `_` and `\uXXXX` escapes to start;
      // then also combining marks, digits, connectors, ZWNJ and ZWJ
      const identifier_start = choice(/[\$_\p{L}\p{Nl}]/u, /\\u[0-9a-fA-F]{4}/);
      const identifier_part = choice(identifier_start, /[\p{Mn}\p{Mc}\p{Nd}\p{Pc}\u200C\u200D]/u);
      return token(seq(identifier_start, repeat(identifier_part)));
    },

    array: ($) => seq("[", commaSep($._value), "]"),

    string: (_) => {
      const escape_sequence = seq(
        "\\",
        choice(
          // fork: any other character but a digit 1-9 or a line terminator
          // stands for itself (`\a` is `a`), and `\0` is NUL
          /[^1-9xu\r\n\u2028\u2029]/,
          /u[0-9a-fA-F]{4}/,
          /x[0-9a-fA-F]{2}/,
          /\r\n|[\r\n\u2028\u2029]/  // Line continuation
        )
      );
      const double_quote = seq(
        '"',
        repChoice(
          escape_sequence,
          /[^"\\]+/
        ),
        '"'
      );
      const single_quote = seq(
        "'",
        repChoice(
          escape_sequence,
          /[^'\\]+/
        ),
        "'"
      );
      return token(choice(double_quote, single_quote));
    },

    number: (_) => {
      const hex_digit = /[0-9a-fA-F]+/;
      const hex_int = seq("0", /[xX]/, hex_digit);

      const dec_digit = /[0-9]/;
      const exp_part = seq(/[eE]/, optional(/[+-]/), repeat1(dec_digit));
      const int_literal = choice("0", seq(/[1-9]/, repeat(dec_digit)));
      const dec_literal = choice(
        seq(int_literal, ".", repeat(dec_digit), optional(exp_part)),
        seq(".", repeat(dec_digit), optional(exp_part)),
        seq(int_literal, optional(exp_part))
      );

      return token(
        seq(/[+-]?/, choice(hex_int, dec_literal, "Infinity", "NaN"))
      );
    },

    null: (_) => "null",
    true: (_) => "true",
    false: (_) => "false",

    _value: ($) =>
      choice($.object, $.array, $.number, $.string, $.null, $.true, $.false),
  },
});
