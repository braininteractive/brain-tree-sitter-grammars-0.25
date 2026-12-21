export default {

  create_procedure: $ => prec.right(seq(
    $._create_procedure_head,
    $.object_reference,
    optional($.function_arguments),
    repeat($._function_characteristic),
    $.procedure_body,
    repeat($._function_characteristic),
  )),

  // CREATE [OR REPLACE] [DEFINER = user] PROCEDURE [IF NOT EXISTS]: one hidden rule (shared
  // with the MySQL routine after `DELIMITER x`), so its optional words do not multiply the
  // states of the rest of the statement
  _create_procedure_head: $ => seq(
    $.keyword_create,
    optional($._or_replace),
    // mariadb/mysql
    optional(seq($.keyword_definer, '=', $._account)),
    $.keyword_procedure,
    optional($._if_not_exists),
  ),

  procedure_body: $ => choice(
    // BEGIN ATOMIC block (SQL standard)
    seq(
      $.keyword_begin,
      $.keyword_atomic,
      repeat1(
        seq(
          $._function_body_statement,
          ';',
        ),
      ),
      $.keyword_end,
    ),
    // Dollar-quoted with optional DECLARE (PostgreSQL)
    seq(
      $.keyword_as,
      alias($._dollar_quoted_string_start_tag, $.dollar_quote),
      optional(
        seq(
          $.keyword_declare,
          // PL/pgSQL: the DECLARE section may be empty
          repeat(
            $.function_declaration,
          ),
        ),
      ),
      $.keyword_begin,
      repeat1(
        seq(
          $._function_body_statement,
          ';',
        ),
      ),
      $.keyword_end,
      optional(';'),
      alias($._dollar_quoted_string_end_tag, $.dollar_quote),
    ),
    // String literal body
    seq(
      $.keyword_as,
      alias(
        choice(
          $._single_quote_string,
          $._double_quote_string,
          // a procedural-language (PL/pgSQL) body, kept as one string
          $._dollar_quoted_string,
        ),
        $.literal
      ),
    ),
    // Dollar-quoted single statement (PostgreSQL)
    seq(
      $.keyword_as,
      alias($._dollar_quoted_string_start_tag, $.dollar_quote),
      // LANGUAGE sql: one or more statements
      $._function_body_statement,
      repeat(seq(';', $._function_body_statement)),
      optional(';'),
      alias($._dollar_quoted_string_end_tag, $.dollar_quote),
    ),
    // T-SQL style (no required RETURN)
    $._tsql_procedure_body_statement,
    // MySQL/MariaDB: BEGIN ... END
    $.compound_statement,
  ),

  _tsql_procedure_body_statement: $ => seq(
    optional($.keyword_as),
    $.keyword_begin,
    optional($.var_declarations),
    choice(
      repeat($.statement),
      repeat1(seq(
        $.keyword_begin,
        repeat($.statement),
        $.keyword_end,
      )),
    ),
    $.keyword_end,
  ),

};
