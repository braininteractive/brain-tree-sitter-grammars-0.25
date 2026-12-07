const { commaSep } = require('./common.js');

exports.rules = {
  literal: $ =>
    choice(
      $.boolean_literal,
      $.null_literal,
      $.number_literal,
      $.float_literal,
      $.list_literal,
      $.tuple_literal,
      $.string_literal,
      $.concatenated_string,
      $.dict_literal,
    ),
  boolean_literal: _ => choice('true', 'false'),
  null_literal: _ => choice('null', 'none'),
  number_literal: $ =>
    seq(
      optional(choice('-', '+')),
      choice(
        $.dec_literal,
        $.oct_literal,
        $.bin_literal,
        $.hex_literal,
        $.big_dec_literal,
      ),
    ),
  dec_literal: _ => /\d[\d_]*/,
  big_dec_literal: $ =>
    seq($.dec_literal, choice('e', 'e+', 'e-'), optional('_'), $.dec_literal),
  oct_literal: _ => /0[oO][0-7_]+/,
  bin_literal: _ => /0[bB][01_]+/,
  hex_literal: _ => /0[xX][\da-fA-F_]+/,
  // Not a static precedence: `item.0.name` is an attribute path, so a number
  // followed by `.` is tried both ways and the float wins only when it fits.
  float_literal: $ =>
    prec.dynamic(
      1,
      seq(
        $.dec_literal,
        '.',
        $.dec_literal,
        // `1.5e3`, `2.0E-4`
        optional(seq(choice('e', 'E', 'e+', 'e-', 'E+', 'E-'), $.dec_literal)),
      ),
    ),

  list_literal: $ => seq('[', commaSep($.expression), optional(','), ']'),
  tuple_literal: $ =>
    prec(1, seq('(', commaSep($.expression), optional(','), ')')),
  dict_literal: $ =>
    seq('{', commaSep(seq($.expression, ':', $.expression)), optional(','), '}'),

  // `'a' "b"`: adjacent strings make one string
  concatenated_string: $ => seq($.string_literal, repeat1($.string_literal)),

  // `/\\./`: any escape, so `"a \\"` ends at its second quote.
  string_literal: _ =>
    choice(
      seq('"', repeat(choice(/[^"]/, '\\"', /\\(.|\r?\n)/)), '"'),
      seq("'", repeat(choice(/[^']/, "\\'", /\\(.|\r?\n)/)), "'"),
    ),
};
