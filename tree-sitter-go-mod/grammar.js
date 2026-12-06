// https://golang.org/ref/mod#go-mod-file-grammar
module.exports = grammar({
  name: "gomod",

  extras: ($) => [$.comment, /\s/],

  // fork.15: the newline that ends a directive may also be the end of the
  // file (src/scanner.c); the sentinel marks error recovery
  externals: ($) => ["\n", $._error_sentinel],

  rules: {
    source_file: ($) => repeat($._directive),

    _directive: ($) =>
      choice(
        $.module_directive,
        $.go_directive,
        $.tool_directive,
        $.toolchain_directive,
        $.require_directive,
        $.exclude_directive,
        $.replace_directive,
        $.retract_directive,
        $.ignore_directive,
        $.godebug_directive,
      ),

    _string_literal: ($) =>
      choice($.raw_string_literal, $.interpreted_string_literal),

    raw_string_literal: ($) => token(seq("`", repeat(/[^`]/), "`")),

    interpreted_string_literal: ($) =>
      seq(
        '"',
        repeat(
          choice(token.immediate(prec(1, /[^"\n\\]+/)), $.escape_sequence),
        ),
        '"',
      ),

    escape_sequence: ($) =>
      token.immediate(
        seq(
          "\\",
          choice(
            /[^xuU]/,
            /\d{2,3}/,
            /x[0-9a-fA-F]{2,}/,
            /u[0-9a-fA-F]{4}/,
            /U[0-9a-fA-F]{8}/,
          ),
        ),
      ),

    // fork: a one-character identifier is allowed too (`module _`, written by
    // tools such as bingo).
    // fork.15: the characters of modfile's identifiers: no blank and none of
    // `( ) [ ] { } ,`, not starting with a quote (a quoted string is a string
    // literal), and `//` ends it (a comment starts); an absolute path
    // (`=> /abs/dir`) and a trailing `/` are part of it.
    _identifier: ($) =>
      token(
        /([^\s()\[\]{},\/"`]|\/[^\s()\[\]{},\/])([^\s()\[\]{},\/]|\/[^\s()\[\]{},\/])*\/?/,
      ),
    _string_or_ident: ($) => choice($._string_literal, $._identifier),

    module_path: ($) => $._string_or_ident,
    go_version: ($) => $._string_or_ident,
    version: ($) => $._string_or_ident,
    tool: ($) => $._string_or_ident,

    module_directive: ($) =>
      seq(
        "module",
        choice($.module_path, seq("(", "\n", $.module_path, "\n", ")")),
      ),

    go_directive: ($) => seq("go", $.go_version, "\n"),

    toolchain_directive: ($) =>
      seq("toolchain", field("name", $.toolchain_name)),

    toolchain_name: ($) => $._string_or_ident,

    require_directive: ($) =>
      seq(
        "require",
        choice(
          $.require_spec,
          block($.require_spec),
        ),
      ),

    require_spec: ($) => seq($.module_path, $.version, "\n"),

    exclude_directive: ($) =>
      seq(
        "exclude",
        choice(
          $.exclude_spec,
          block($.exclude_spec),
        ),
      ),

    exclude_spec: ($) => seq($.module_path, $.version, "\n"),

    replace_directive: ($) =>
      seq(
        "replace",
        choice(
          $.replace_spec,
          block($.replace_spec),
        ),
      ),

    replace_spec: ($) =>
      choice(
        seq($.module_path, optional($.version), "=>", $.file_path, "\n"),
        seq(
          $.module_path,
          optional($.version),
          "=>",
          $.module_path,
          $.version,
          "\n",
        ),
      ),

    tool_directive: ($) =>
      seq("tool", choice($.tool, block($.tool))),

    // fork.15: a quoted path (`=> "../my dir"`, `ignore "./a b"`), as modfile reads it
    file_path: ($) => $._string_or_ident,

    retract_directive: ($) =>
      seq(
        "retract",
        choice(
          block($.retract_spec),
          $.retract_spec,
        ),
      ),

    retract_spec: ($) =>
      seq(
        choice(seq("[", $.version, prec(1, ","), $.version, "]"), $.version),
        "\n",
      ),

    ignore_directive: ($) =>
      seq(
        "ignore",
        choice(
          block($.ignore_spec),
          $.ignore_spec,
        ),
      ),

    ignore_spec: ($) => seq($.file_path, "\n"),

    // fork: `godebug key=value` (Go 1.23), single-line or block form.
    godebug_directive: ($) =>
      seq(
        "godebug",
        choice(
          $.godebug_spec,
          block($.godebug_spec),
        ),
      ),

    godebug_spec: ($) =>
      seq(
        field("key", $.godebug_key),
        token.immediate("="),
        field("value", $.godebug_value),
        "\n",
      ),

    godebug_key: ($) => /[^\s=,()\[\]"'`]+/,

    godebug_value: ($) => token.immediate(/[^\s,"'`]+/),

    comment: ($) => seq("//", /.*/),
  },
});

// fork.15: a block may also be empty and on one line (`require ()`), as
// modfile reads it
function block(rule) {
  return seq("(", optional(seq("\n", repeat(rule))), ")", "\n");
}
