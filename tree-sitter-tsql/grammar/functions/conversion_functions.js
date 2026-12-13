const { parens, parensComma } = require('../utils.js');

//https://learn.microsoft.com/en-us/sql/t-sql/functions/conversion-functions-transact-sql?view=sql-server-ver16
module.exports = {
  conversion_functions: $ => choice(
    seq($.cast_,parens($.expression, $.AS, $.data_type))
    //TRY_CAST ( expression AS data_type )
    ,seq($.try_cast_, parens(field('expression', $.expression), $.AS, field('type', $.data_type)))
    //CONVERT ( data_type , expression [ , style ] ), TRY_CONVERT likewise
    ,seq(choice($.convert_, $.try_convert_), parens(
      field('type', $.data_type), token(','), field('expression', $.expression)
      ,optional(seq(token(','), field('style', $.expression)))))
    //PARSE ( string_value AS data_type [ USING culture ] ), TRY_PARSE likewise
    ,seq(choice($.parse_, $.try_parse_), parens(
      field('expression', $.expression), $.AS, field('type', $.data_type)
      ,optional(seq(token(/USING/i), field('culture', $.expression)))))
  ),

  /*
CAST
CONVERT
PARSE
TRY_CAST
TRY_CONVERT
TRY_PARSE
*/

  cast_: $ => token(/CAST/i),
  convert_: $ => token(/CONVERT/i),
  parse_: $ => token(/PARSE/i),
  try_cast_: $ => token(/TRY_CAST/i),
  try_convert_: $ => token(/TRY_CONVERT/i),
  try_parse_: $ => token(/TRY_PARSE/i),

};
