/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const pipe_line = /[^\n]*[ \t]+\|[ \t]*\r?\n/;
const pipe_line_no_newline = /[^\n]*[ \t]+\|[ \t]*/;
// The content of a line: it does not end with the CR of a CRLF line break
// (Haml reads `\r\n` as one line break).
const line_content = /[^\n]*[^\r\n]/;

module.exports = grammar({
  name: "haml",
  externals: ($) => [
    $._newline,
    $._indent,
    $._dedent,
    $.ruby_attributes,
    // The zero-width code of a `-` alone on its line.
    $._empty_ruby_code,
  ],
  rules: {
    source_file: ($) =>
      repeat(
        choice(
          $.doctype,
          $.tag,
          $.comment,
          $.ruby_block_output,
          $.ruby_block_output_nuke,
          $.ruby_block_sanitized,
          $.ruby_block_preserve,
          $.ruby_block_run,
          $._interpolated_text,
          $.filter,
          $.escaped_text,
          // Plain text, e.g. raw HTML (`</td></tr>`), at the top level. It
          // never starts with a blank, so indentation stays outside tokens.
          alias($._top_level_text, $.verbatim_string),
        ),
      ),
    doctype: ($) =>
      seq(
        "!!!",
        optional(
          choice(
            alias("XML", $.doctype_xml),
            alias(/XML\s+\S+/, $.doctype_xml_encoding),
            alias(/[0-9]+/, $.doctype_version),
            alias(/[A-Z][a-z]+/, $.doctype_name),
          ),
        ),
      ),
    tag: ($) =>
      seq(
        choice($.tag_name, $.id, $.class),
        optional(repeat1(choice($.tag_name, $.id, $.class))),
        optional($.object_reference),
        optional($.attributes),
        optional(choice(
          alias(">", $.nuke_outer_whitespace),
          alias("<", $.nuke_inner_whitespace),
          // Both, in either order (`%p<>`, `%p><`).
          seq(alias(">", $.nuke_outer_whitespace), alias(token.immediate("<"), $.nuke_inner_whitespace)),
          seq(alias("<", $.nuke_inner_whitespace), alias(token.immediate(">"), $.nuke_outer_whitespace)),
        )),
        optional(alias("/", $.self_close_slash)),
        choice(
          $.ruby_block_output,
          $.ruby_block_output_nuke,
          $.ruby_block_sanitized,
          $.ruby_block_preserve,
          seq(" ", $.verbatim_string),
          seq($._newline, optional($._children)),
        ),
      ),
    _children: ($) =>
      prec.right(
        seq($._indent, repeat1($._children_choice), optional($._dedent)),
      ),
    _children_choice: ($) =>
      choice(
        $.tag,
        $.ruby_block_output,
        $.ruby_block_output_nuke,
        $.ruby_block_sanitized,
        $.ruby_block_preserve,
        $.ruby_block_run,
        $._interpolated_text,
        $.filter,
        $.escaped_text,
        $.verbatim_string,
        $.comment,
        $._newline,
      ),
    html_attributes: ($) =>
      seq("(", repeat(seq($.attribute, optional(" "))), ")"),
    attributes: ($) => repeat1(choice($.html_attributes, $.ruby_attributes)),
    object_reference: ($) =>
      seq(
        "[",
        choice(
          $.ruby_instance_variable,
          $.ruby_local_variable,
          $.ruby_global_variable,
        ),
        optional(seq(",", choice(
          alias(/:[a-z_]+/, $.object_prefix),
          $.ruby_local_variable,
        ))),
        "]",
      ),
    // Starts with %
    tag_name: () => /%[-:\w]+/,
    // Starts with #
    // Fork change (fork.14): the value is the `class_name` token aliased to
    // `"id"`, instead of the rule `class_or_id_value` (used only here). That
    // rule had the same pattern as `class_name`, so the generator made it a
    // rule wrapping the `class_name` token; node-types entries of rules are
    // keyed by name, so its anonymous alias `"id"` took the entry of the
    // named rule `id`, which had none. Same tree: `(id)` holding `#`, `"id"`.
    id: ($) => seq("#", alias($.class_name, "id")),
    // Starts with `.` (dot)
    class: ($) => seq(".", $.class_name),
    class_name: () => /[-:_a-zA-Z0-9\@]+/,
    comment: ($) => choice($._comment_line, $._comment_block),
    // HTML Comments starts with /
    _comment_line: ($) =>
      seq(
        choice("/", "-#"),
        $._text,
        $._newline,
        optional(seq($._indent, repeat1(seq($._text, $._newline)), $._dedent)),
      ),
    _comment_block: ($) =>
      seq(
        choice("/", "-#"),
        optional($.comment_condition),
        $._newline,
        $._indent,
        repeat1(seq($._text, $._newline)),
        $._dedent,
      ),
    comment_condition: ($) => seq("[", $._text, "]"),
    attribute_name: () => /#?[\w@\-:]+/,
    attribute: ($) =>
      seq($.attribute_name, optional(seq("=", choice($.quoted_attribute_value, $.ruby_value_ref)))),
    quoted_attribute_value: ($) =>
      choice(
        seq(
          "'",
          repeat(
            choice(
              $.ruby_interpolation,
              alias($._html_identifier, $.attribute_value),
            ),
          ),
          "'",
        ),
        seq(
          '"',
          repeat(
            choice(
              $.ruby_interpolation,
              alias($._html_identifier, $.attribute_value),
            ),
          ),
          '"',
        ),
      ),
    _text: () => /([^\n]*[^\r\n])?/,
    verbatim_string: ($) => token(
      prec(-1,
        choice(
          seq(pipe_line, repeat1(pipe_line)),
          line_content,
        ),
      ),
    ),
    _top_level_text: () => token(prec(-1, /[^ \t\r\n]([^\n]*[^\r\n])?/)),
    escaped_text: ($) => seq("\\", $._text, $._newline),
    ruby_block_output: ($) =>
      seq(
        "=",
        $.ruby_code,
        seq($._newline, optional($._children)),
      ),
    ruby_block_output_nuke: ($) =>
      seq(
        "!=",
        $.ruby_code,
        seq($._newline, optional($._children)),
      ),
    ruby_block_sanitized: ($) =>
      seq(
        "&=",
        $.ruby_code,
        seq($._newline, optional($._children)),
      ),
    ruby_block_preserve: ($) =>
      seq(
        "~",
        $.ruby_code,
        seq($._newline, optional($._children)),
      ),
    // `-` alone is a silent script with empty code (Haml reads it so); the
    // next line is not its code.
    ruby_block_run: ($) =>
      seq(
        "-",
        choice($.ruby_code, alias($._empty_ruby_code, $.ruby_code)),
        seq($._newline, optional($._children)),
      ),
    ruby_code: () =>
      token(
        prec(1,
          choice(
            seq(
              pipe_line_no_newline,
              repeat1(seq(/\r?\n[ \t]*/, pipe_line_no_newline)),
            ),
            seq(
              line_content,
              repeat(
                seq(
                  /,[ \t]*\r?\n[ \t]*/,
                  line_content,
                ),
              ),
            ),
          ),
        ),
      ),
    ruby_interpolation: ($) => seq("#", $.ruby_expression),
    // A line that starts with an interpolation is plain text: the rest of the
    // line (`#{n}. item`) follows as a `verbatim_string`.
    _interpolated_text: ($) =>
      seq(
        $.ruby_interpolation,
        optional(alias(token.immediate(prec(2, line_content)), $.verbatim_string)),
      ),
    ruby_expression: ($) =>
      seq(
        "{",
        repeat(choice(
          /[^{}]+/,
          $.ruby_expression,
        )),
        "}",
      ),
    ruby_class_variable: () => seq("@@", /[a-zA-Z0-9_]+/),
    ruby_instance_variable: () => seq("@", /[_a-zA-Z0-9]+/),
    ruby_global_variable: () => seq("$", /[a-zA-Z0-9_]+/),
    ruby_constant: () => /[A-Z][a-zA-Z0-9_]+/,
    ruby_local_variable: () => /[a-z_][a-zA-Z0-9_]+/,
    ruby_value_ref: ($) => choice(
      $.ruby_local_variable,
      $.ruby_class_variable,
      $.ruby_instance_variable,
      $.ruby_global_variable,
      $.ruby_constant
    ),
    _html_identifier: () => /[-:\w/.]+/,
    filter: ($) =>
      seq(
        ":",
        alias($._text, $.filter_name),
        $._newline,
        optional($.filter_body),
      ),
    filter_body: ($) =>
      prec.right(
        seq(
          $._indent,
          repeat1(choice(seq($._text, $._newline), $._newline)),
          optional($._dedent),
        ),
      ),
  },
});
