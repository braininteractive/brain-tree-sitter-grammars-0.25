const { anySep1, escaped_ch, anySep } = require('../../common/common');

// One or more `cell`s separated by `sep`, where any cell may be empty but the
// whole record may not (so a blank line is never mistaken for a row).
function dsvSep(sep, cell) {
  return choice(
    seq(cell, repeat(seq(sep, optional(cell)))),
    seq(sep, optional(cell), repeat(seq(sep, optional(cell)))),
  );
}

exports.rules = {
  // CSV (`,===`) and DSV (`:===`) tables share the `<delim>===` fence with
  // `|===` tables but separate their cells with a comma or colon instead of
  // a leading `|`.  Each record is one line of delimiter-separated cells.
  csv_table_block: $ =>
    prec.left(
      seq(
        $.csv_table_block_marker,
        repeat($.csv_record),
        $.csv_table_block_marker,
      ),
    ),
  // A record is non-empty (the bare newline after the opening fence is not a
  // row) but individual fields may be empty, as in `a,,c` or `,b`.
  csv_record: $ => seq(dsvSep(',', alias(repeat1(/[^,\r\n]/), $.table_cell_content)), $._block_end),

  dsv_table_block: $ =>
    prec.left(
      seq(
        $.dsv_table_block_marker,
        repeat($.dsv_record),
        $.dsv_table_block_marker,
      ),
    ),
  dsv_record: $ => seq(dsvSep(':', alias(repeat1(/[^:\r\n]/), $.table_cell_content)), $._block_end),

  // Rows may be indented, and the data may start with text before the first
  // `|` (CSV/DSV data in a `|===` table with `format=csv`, or preprocessor
  // lines); that text is kept as one `table_cell_content`.
  table_block: $ =>
    prec.left(
      seq(
        $.table_block_marker,
        optional($._WHITE_SPACE),
        optional(alias($._table_lead_text, $.table_cell_content)),
        repeat(choice($.table_cell, $.ntable_block)),
        $.table_block_marker,
      ),
    ),
  _table_lead_text: _ => token(seq(/[^|\s]/, /[^|]*/)),

  table_cell: $ =>
    prec.right(
      seq(
        optional($.table_cell_attr),
        choice(
          // A cell whose content starts on the next line holds blocks and
          // plain text (as in an `a|` cell or a one-cell-per-line layout).
          seq(
            '|',
            token.immediate(/\r?\n/),
            repeat(
              choice(
                alias($._cell_section_block, $.section_block),
                $.list_continuation,
                alias($._table_cell_text, $.table_cell_content),
              ),
            ),
          ),
          seq('|', $.table_cell_content),
          // The first bar of `||` opens an empty cell.
          alias($._empty_cell_bar, '|'),
        ),
      ),
    ),
  table_cell_content: $ => prec.right(repeat1(choice(/[^|]/, '\\|'))),
  // Text of a block-style cell, one line at a time (line breaks are extras).
  _table_cell_text: $ => prec.right(repeat1(choice(/[^|\r\n]/, '\\|'))),

  ntable_block: $ =>
    prec.left(
      seq(
        optional($.element_attr),
        $.ntable_block_marker,
        repeat($.ntable_cell),
        $.ntable_block_marker,
      ),
    ),
  ntable_cell: $ =>
    seq(
      optional($.table_cell_attr),
      choice(
        seq(
          '!',
          token.immediate(/\r?\n/),
          alias($._section_block, $.section_block),
        ),
        seq('!', repeat1(escaped_ch('!'))),
      ),
    ),
};
