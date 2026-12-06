// rules taken from:
// * https://git-scm.com/docs/gitignore#_pattern_format
// * https://linuxize.com/post/gitignore-ignoring-files-in-git/
// * https://github.com/git/git/blob/master/wildmatch.c

const NAMED_CHARACTER_CLASSES = [
  "alnum",
  "alpha",
  "blank",
  "cntrl",
  "digit",
  "graph",
  "lower",
  "print",
  "punct",
  "space",
  "upper",
  "xdigit",
].map(name => seq("[:", field("name", name), ":]"));

module.exports = grammar({
  name: "gitignore",
  extras: $ => [],

  // fork: trailing spaces (and a CR) of a last line that has no newline; a
  // space inside a pattern, read by the scanner with the rest of its run so
  // that a long run is not looked at again from each of its spaces; and a
  // marker that is never produced, valid only right after a backslash (where
  // a space is escaped, not a run)
  externals: $ => [$._eof_spaces, $._inner_space, $._escape_follows],
  rules: {
    // fork: the last line may end at the end of the file, without a newline
    document: $ => seq(repeat($._line), optional(choice($._last_line, $._eof_spaces))),

    // fork: trailing spaces are part of the line-end token, so spaces inside a
    // pattern (`a  b`, `*.js    # not a comment`) stay pattern characters
    _line: $ =>
      seq(
        optional(choice($.comment, $.pattern)),
        $._newline
      ),

    // fork: git trims the trailing spaces of the last line too
    _last_line: $ => choice($.comment, seq($.pattern, optional($._eof_spaces))),

    comment: $ => /#[^\n]*/,

    // fork: empty path segments (`//name`, `a//b`, `a//`) are accepted; git
    // treats every line that is not a comment as a pattern.
    pattern: $ =>
      choice(
        seq(
          optional(alias("!", $.negation)),
          repeat(field("relative_flag", $._directory_separator)),
          $._pattern,
          repeat(seq(repeat1(field("relative_flag", $._directory_separator)), $._pattern)),
          optional(seq(
            repeat(field("relative_flag", $._directory_separator)),
            field("directory_flag", $._directory_separator)
          ))
        ),
        // fork: a lone `!` (a no-op pattern for git)
        alias("!", $.negation)
      ),

    _directory_separator: $ =>
      choice($.directory_separator, $.directory_separator_escaped),
    directory_separator: $ => "/",
    directory_separator_escaped: $ => "\\/",

    _pattern: $ =>
      repeat1(
        choice(
          $.pattern_char,
          alias($._inner_space, $.pattern_char),
          $.pattern_char_escaped,
          $._wildcard,
          $.bracket_expr
        )
      ),

    pattern_char: $ => /[^\n/*?]/,

    // fork: a backslash that ends the line escapes nothing (git keeps the
    // pattern, which then matches no path); the line end is not escaped
    pattern_char_escaped: $ => seq("\\", optional(choice(token.immediate(prec(1, /[^\r\n/]/)), $._escape_follows))),

    _wildcard: $ =>
      choice(
        alias("?", $.wildcard_char_single),
        alias("*", $.wildcard_chars),
        alias("**", $.wildcard_chars_allow_slash)
      ),

    bracket_expr: $ =>
      seq(
        "[",
        optional(alias(choice("!", "^"), $.bracket_negation)),
        choice(
          seq($._bracket_pattern_closing_bracket, repeat($._bracket_pattern)),
          repeat1($._bracket_pattern)
        ),
        "]"
      ),

    _bracket_pattern: $ =>
      choice($._bracket_char, $.bracket_range, $.bracket_char_class),

    _bracket_pattern_closing_bracket: $ =>
      choice(
        $._bracket_char_closing_bracket,
        alias($._bracket_range_closing_bracket, $.bracket_range)
      ),
    _bracket_char_closing_bracket: $ => alias("]", $.bracket_char),
    _bracket_range_closing_bracket: $ =>
      seq($._bracket_char_closing_bracket, "-", $._bracket_char),

    _bracket_char: $ => choice($.bracket_char, $.bracket_char_escaped),
    // fork: `/` is a member like any other (`[a/b]` matches `a` or `b`)
    bracket_char: $ => /[^\n\]]/,
    bracket_char_escaped: $ => seq("\\", /[^\n]/),

    bracket_range: $ => seq($._bracket_char, "-", $._bracket_char),

    bracket_char_class: $ => choice(...NAMED_CHARACTER_CLASSES),

    // (at most 64 trailing spaces, so that a long run of spaces inside a
    // pattern is not scanned again from every one of its characters)
    _newline: $ => / {0,64}\r?\n/,
  },
});
