const { anySep1, escaped_ch } = require('../../common/common');

exports.rules = {
  // The document header: an optional attribute list, the level-0 title (ATX
  // `= Title` or setext `Title` over a `=` underline), then an optional author
  // line, revision line and header attribute entries.  The author and revision
  // lines are recognised only when the external scanner sees that the next
  // line has their shape (`_author_nl` / `_revision_nl` stand for the line
  // break before them); otherwise the header ends and the line is ordinary
  // body text, which may follow the header without a blank line.
  document_title: $ =>
    prec.right(
      seq(
        repeat(
          choice(
            alias($._title_element_attr_h0, $.element_attr),
            alias($._title_block_title_h0, $.block_title),
          ),
        ),
        choice(
          seq($.title_h0_marker, $._WHITE_SPACE, $.line),
          seq(
            $.title_h0_marker,
            $._WHITE_SPACE,
            alias($._author_title_line, $.line),
            $._author_header,
          ),
          seq(alias($._setext_title_h0, $.line), $.title_h0_marker, $._block_end),
          seq(alias($._setext_title_h0, $.line), $.title_h0_marker, $._author_nl, $._author_header),
        ),
        repeat(choice($.document_attr, $.block_macro)),
        optional($._block_end),
      ),
    ),
  _author_title_line: $ => seq(/[^\r\n]+/, $._author_nl),
  _author_header: $ =>
    seq($.author_line, choice($._block_end, seq($._revision_nl, $.revision_line))),
  author_line: $ => anySep1($.author, seq(';', $._WHITE_SPACE)),
  // One, two or three names (first, [middle,] last) and an optional
  // `<email>`; trailing blanks are allowed.
  author: $ =>
    seq(
      alias($._author_line_word, $.firstname),
      optional(
        seq(
          $._WHITE_SPACE,
          optional(seq(alias($._author_line_word, $.middlename), $._WHITE_SPACE)),
          alias($._author_line_word, $.lastname),
        ),
      ),
      optional(seq($._WHITE_SPACE, optional(seq('<', $.email, '>', optional($._WHITE_SPACE))))),
    ),
  _author_line_word: $ => repeat1(escaped_ch(' ;', true)),
  email: $ =>
    // biome-ignore lint/suspicious/noControlCharactersInRegex: xxx
    /(?:[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*|"(?:[\x01-\x08\x0b\x0c\x0e-\x1f\x21\x23-\x5b\x5d-\x7f]|\\[\x01-\x09\x0b\x0c\x0e-\x7f])*")@(?:(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?|\[(?:(?:(2(5[0-5]|[0-4][0-9])|1[0-9][0-9]|[1-9]?[0-9]))\.){3}(?:(2(5[0-5]|[0-4][0-9])|1[0-9][0-9]|[1-9]?[0-9])|[a-z0-9-]*[a-z0-9]:(?:[\x01-\x08\x0b\x0c\x0e-\x1f\x21-\x5a\x53-\x7f]|\\[\x01-\x09\x0b\x0c\x0e-\x7f])+)\])/,
  // `v1.0, 2026-01-01: remark`; the date and the remark are optional.
  revision_line: $ =>
    seq(
      $.revnumber,
      optional(
        seq(',', $._WHITE_SPACE, $.revdate, optional(seq(':', $._WHITE_SPACE, $.revremark))),
      ),
      $._block_end,
    ),
  revnumber: $ => repeat1(escaped_ch(',', true)),
  revdate: $ => repeat1(escaped_ch(':', true)),
  revremark: $ => repeat1(escaped_ch('', true)),
  document_attr: $ =>
    seq(
      $.document_attr_marker,
      alias(repeat1(escaped_ch(':', true)), $.attr_name),
      alias(':', $.document_attr_marker),
      optional(seq(token.immediate(' '), alias($.escaped_line, $.line))),
      $._block_end,
    ),
};
