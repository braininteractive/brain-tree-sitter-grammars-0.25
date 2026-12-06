/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: 'ini',

  extras: $ => [
    $.comment,
    $._blank,
    /[\t ]/
  ],

  // fork: line ends and multi-line values come from src/scanner.c
  externals: $ => [
    $._setting_start,
    $._continuation,
    $._block_continuation,
    $._line_end,
    $._error_sentinel,
  ],

  rules: {
    document: $ => seq(
      repeat($._blank),  // Eat blank lines at top of file.
      optional(repeat(seq($.setting))),
      repeat($.section),
    ),

    // Section has:
    // - a title
    // - zero or more settings (name=value pairs)
    // - comments (optional)
    section: $ => prec.left(seq(
      $.section_name,
      repeat(seq(
        $.setting,
      )),
    )),

    // fork: the title may hold one level of brackets (`[[tool]]`, the
    // editorconfig glob `[[!.]*.md]`); a comment may follow the `]`; the
    // line end comes from the scanner (newline or end of file). As upstream,
    // the title is not limited to one line.
    section_name: $ => seq(
      '[',
      alias(/([^\[\]]|\[[^\[\]]*\])+/, $.text),
      ']',
      $._line_end,
    ),

    // fork (Python configparser):
    // - `:` separates the name and the value too (`key: value`; a `:` followed
    //   by a non-blank character stays in the name, as before: `a:b = c`);
    // - a name without a separator is a setting without a value (`skip-networking`);
    // - lines indented deeper than the name continue the value, one
    //   setting_value per line: every such line after `name =` with nothing
    //   after the `=`; after a value on the same line, only lines without `=`
    //   (an indented `key = value` stays a setting of its own);
    // - a name may hold `[` after its first character (`extension[] = x`);
    // - fork.15: a name may hold `;` or `#` inside a word (`test;3 = 345`, as
    //   configparser and inih read it); after a blank they start a comment.
    setting: $ => seq(
      $._setting_start,
      alias(/[^;#=\s\[]([^=:\s]|:+[^=:\s])*( +([^;#=:\s]|:+[^;#=:\s])([^=:\s]|:+[^=:\s])*)*/, $.setting_name),
      optional(seq(
        choice('=', ':'),
        optional(choice(
          seq(
            alias(/[^\r\n]+/, $.setting_value),
            repeat(seq($._continuation, $._continued_value)),
          ),
          repeat1(seq($._block_continuation, $._continued_value)),
        )),
      )),
      $._line_end,
    ),

    _continued_value: $ => alias(/[^ \t\r\n#;][^\r\n]*/, $.setting_value),

    comment: $ => seq(/[;#]/, alias(/[^\r\n]*/, $.text), $._line_end),

    // fork: a line ends at LF, CR LF or a lone CR (Python reads text files
    // with universal newlines); a value never takes the CR of a CR LF
    _blank: () => field('blank', /\r?\n|\r/),
  }
});
