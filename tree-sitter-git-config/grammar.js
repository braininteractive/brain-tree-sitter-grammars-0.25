// reference: https://git-scm.com/docs/git-config#_syntax

const NEWLINE = /\r?\n/;
const WHITE_SPACE = /[ \t\f\v]/;
const ANYTHING = /[^\r\n]+/;

module.exports = grammar({
  name: "git_config",

  extras: ($) => [WHITE_SPACE],

  rules: {
    // fork: the last line may end at the end of the file, without a newline
    config: ($) =>
      seq(
        optional($.comment),
        repeat(seq(NEWLINE, optional($.comment))),
        repeat($.section)
      ),

    // fork: every line of the body is introduced by the newline before it, so
    // the last line needs no newline; the rest of the header line may hold a
    // variable (`[core] bare = false`)
    section: ($) =>
      prec.right(
        seq(
          $.section_header,
          optional($._section_line),
          repeat(seq(NEWLINE, optional($._section_line)))
        )
      ),

    // fork: the subsection name may be empty (`[a ""]`)
    section_header: ($) =>
      seq("[", $.section_name, optional(seq('"', optional($.subsection_name), '"')), "]"),

    // "Only alphanumeric characters, - and . are allowed in section names"
    // fork: `-` included (`[foo-bar]`)
    section_name: ($) => /[\w\.\-]+/,

    _section_line: ($) =>
      choice(seq($.variable, optional($.comment)), $.comment),

    // "Subsection names are case sensitive and can contain any characters except newline
    // and the null byte."
    subsection_name: ($) =>
      repeat1(choice(/[^\r\n\x00\"\\]+/, $.escape_sequence)),

    // "All the other lines (and the remainder of the line after the section header) are
    // recognized as setting variables, in the form name = value (or just name, which is
    // a short-hand to say that the variable is the boolean "true")."
    // fork: `name =` with nothing after it is an empty value
    variable: ($) =>
      seq(
        choice(
          seq($.name, "=", field("value", $._value)),
          seq($.name, "="),
          $.name
        )
      ),

    // "The variable names are case-insensitive, allow only alphanumeric characters and -,
    // and must start with an alphabetic character."
    name: ($) => /[a-zA-Z][\w\-]*/,

    // https://git-scm.com/docs/git-config#_values
    _value: ($) => choice($._boolean, $.integer, $.string),

    // NOTE: we diverge from the spec here to parse integers and empty strings
    // as integers and strings rather than booleans, which is syntactically
    // correct but possibly semantically incorrect.
    _boolean: ($) =>
      choice(
        // "Boolean true literals are yes, on, true, and 1."
        alias(choice($.true, "yes", "on"), $.true),
        // "Boolean false literals are no, off, false, 0 and the empty string."
        alias(choice($.false, "no", "off"), $.false)
      ),

    true: ($) => "true",
    false: ($) => "false",

    // "The value for many variables that specify various sizes can be suffixed with k, M,…
    // to mean "scale the number by 1024", "by 1024x1024", etc."
    integer: ($) => /\d+[kmgtpezyKMGTPEZY]?/,

    string: ($) => choice($._shell_command_string, repeat1($._string_fragment)),

    _shell_command_string: ($) =>
      seq(
        choice(
          // foo = !"..."
          seq($.shell_command, $._quoted_string),
          // foo = !...
          seq($.shell_command, $._unquoted_string),
          // foo = "!..."
          seq('"', $.shell_command, $._quoted_string_content, '"')
        ),
        repeat($._string_fragment)
      ),

    _string_fragment: ($) =>
      choice(
        $._quoted_string,
        $._unquoted_string,
        $.escape_sequence,
        $._line_continuation
      ),

    _quoted_string: ($) => seq('"', optional($._quoted_string_content), '"'),

    // The fallback class excludes newlines so that an unterminated quoted
    // string cannot swallow the rest of the file. Multi-line quoted values
    // are still supported via the explicit `_line_continuation` branch.
    _quoted_string_content: ($) =>
      repeat1(choice(/[^\"\r\n]/, $.escape_sequence, $._line_continuation)),

    _unquoted_string: ($) => choice(/[^\r\n;#" \t\f\v\\!][^\r\n;#"\\]*/, "!"),

    shell_command: ($) => prec(2, "!"),

    escape_sequence: ($) => /\\([btnfr"\\]|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8})/,

    // "A line that defines a value can be continued to the next line by ending it with a
    // backslash (\); the backslash and the end-of-line characters are discarded."
    _line_continuation: ($) => seq("\\", NEWLINE),

    comment: ($) => seq(/[#;]/, optional(ANYTHING)),
  },
});

function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}
