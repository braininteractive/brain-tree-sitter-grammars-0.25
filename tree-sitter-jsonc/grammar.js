const json = require("tree-sitter-json/grammar");

module.exports = grammar(json, {
  name: "jsonc",

  extras: ($, original) => [...original, $.comment],

  rules: {
    document: ($, original) => optional(original),

    // Trailing commas are valid JSONC (tsconfig.json, VS Code settings,
    // etc. use them pervasively) — upstream only added comments.
    object: ($) =>
      seq("{", optional(seq(commaSep1($.pair), optional(","))), "}"),

    array: ($) =>
      seq("[", optional(seq(commaSep1($._value), optional(","))), "]"),

    // Fork change: string text outranks a comment, so `"//"`, `"/*"` and
    // `"\n// x"` stay strings (the comment extra is valid inside a string too,
    // and as the longer match it used to win).
    string_content: ($) =>
      repeat1(
        choice(token.immediate(prec(1, /[^\\"\n]+/)), $.escape_sequence)
      ),

    // Fork change: the escapes of JSON (RFC 8259 section 7), as VS Code's
    // jsonc-parser reads them: `\f` included, `\u` with its four hex digits.
    escape_sequence: (_) =>
      token.immediate(seq("\\", /(\"|\\|\/|b|f|n|r|t|u[0-9a-fA-F]{4})/)),

    // Fork change: JSON numbers (RFC 8259 section 6), the only ones jsonc-parser
    // reads; no hex, octal, binary, leading `+`, `.5` or `1.` as in JSON5.
    number: (_) =>
      token(
        seq(
          optional("-"),
          choice("0", /[1-9]\d*/),
          optional(/\.\d+/),
          optional(/[eE][+-]?\d+/)
        )
      ),

    comment: ($) =>
      token(
        choice(seq("//", /.*/), seq("/*", /[^*]*\*+([^/*][^*]*\*+)*/, "/"))
      ),
  },
});

function commaSep1(rule) {
  return seq(rule, repeat(seq(",", rule)));
}
