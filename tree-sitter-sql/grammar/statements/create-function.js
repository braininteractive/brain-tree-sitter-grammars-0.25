import { paren_list, wrapped_in_parenthesis } from "../helpers.js";

export default {

  // This is only used in create function statement, it is not needed to check
  // the start tag match the end one. The usage of this syntax in other
  // context is done by _dollar_string.
  dollar_quote: () => /\$[^\$]*\$/,

  create_function: $ => prec.right(seq(
    $._create_function_head,
    $.object_reference,
    $.function_arguments,
    $.keyword_returns,
    choice(
      $._type,
      seq($.keyword_setof, $._type),
      seq($.keyword_table, $.column_definitions),
      $.keyword_trigger,
    ),
    repeat(
      $._function_characteristic,
    ),
    // ensure that there's only one function body -- other specifiers are less
    // variable but the body can have all manner of conflicting stuff
    $.function_body,
    repeat(
      $._function_characteristic,
    ),
  )),

  // CREATE [OR REPLACE] [DEFINER = user] FUNCTION [IF NOT EXISTS]: one hidden rule (shared
  // with the MySQL routine after `DELIMITER x`), so its optional words do not multiply the
  // states of the rest of the statement
  _create_function_head: $ => seq(
    $.keyword_create,
    optional($._or_replace),
    // MySQL: DEFINER = user
    optional(seq($.keyword_definer, '=', $._account)),
    $.keyword_function,
    optional($._if_not_exists),
  ),

  _function_characteristic: $ => choice(
    $.function_language,
    $.function_volatility,
    $.function_leakproof,
    $.function_security,
    $.function_safety,
    $.function_strictness,
    $.function_cost,
    $.function_rows,
    $.function_support,
    // PostgreSQL: SET search_path = public
    seq($.keyword_set, $.set_configuration),
    // MySQL: COMMENT 'text'
    seq($.keyword_comment, alias($._literal_string, $.literal)),
  ),

  _argmode: $ => choice(
    $.keyword_in,
    $.keyword_out,
    $.keyword_inout,
    $.keyword_variadic,
    seq($.keyword_in, $.keyword_out),
  ),

  function_argument: $ => seq(
    optional($._argmode),
    optional($.identifier),
    choice($._type, $._parametric_custom_type),
    optional(
      seq(
        choice($.keyword_default, '='),
        // PostgreSQL: DEFAULT 'ROW'::text, DEFAULT (1024 * 1024)
        $._expression,
      ),
    ),
  ),

    function_arguments: $ => paren_list(
      $.function_argument,
      false,
    ),

  _function_return: $ => seq(
    $.keyword_return,
    $._expression,
  ),

  function_declaration: $ => seq(
    $.identifier,
    $._type,
    optional(
      seq(
        ':=',
        choice(
          wrapped_in_parenthesis($.statement),
          // TODO are there more possibilities here? We can't use `_expression` since
          // that includes subqueries
          $.literal,
        ),
      ),
    ),
    ';',
  ),

  _function_body_statement: $ => choice(
    $.statement,
    $._function_return,
  ),

  _tsql_function_body_statement: $ => seq(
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
    $._function_return,
    $.keyword_end,
  ),

  function_body: $ => choice(
    seq(
      $._function_return,
      ';',
    ),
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
    seq(
      $.keyword_as,
      alias($._dollar_quoted_string_start_tag, $.dollar_quote),
      // LANGUAGE sql: one or more statements
      $._function_body_statement,
      repeat(seq(';', $._function_body_statement)),
      optional(';'),
      alias($._dollar_quoted_string_end_tag, $.dollar_quote),
    ),
    $._tsql_function_body_statement,
    // MySQL/MariaDB: BEGIN ... END
    $.compound_statement,
  ),

  function_language: $ => seq(
    $.keyword_language,
    // TODO Maybe we should do different version of function_body_statement in
    // regard to the defined language to match either sql, plsql or
    // plpgsql. Currently the function_body_statement support only sql.  And
    // maybe for other language the function_body should be a string.
    choice($.identifier, alias($._single_quote_string, $.literal)),
  ),

  function_volatility: $ => choice(
    $.keyword_immutable,
    $.keyword_stable,
    $.keyword_volatile,
    // MySQL
    seq(optional($.keyword_not), $.keyword_deterministic),
    seq($.keyword_contains, $.keyword_sql),
    seq($.keyword_no, $.keyword_sql),
    seq(choice($.keyword_reads, $.keyword_modifies), $.keyword_sql, $.keyword_data),
  ),

  function_leakproof: $ => seq(
    optional($.keyword_not),
    $.keyword_leakproof,
  ),

  function_security: $ => seq(
    optional(choice($.keyword_external, $.keyword_sql)),
    $.keyword_security,
    choice($.keyword_invoker, $.keyword_definer),
  ),

  function_safety: $ => seq(
    $.keyword_parallel,
    choice(
      $.keyword_safe,
      $.keyword_unsafe,
      $.keyword_restricted,
    ),
  ),

  function_strictness: $ => choice(
    seq(
      choice(
        $.keyword_called,
        seq(
          $.keyword_returns,
          $.keyword_null,
        ),
      ),
      $.keyword_on,
      $.keyword_null,
      $.keyword_input,
    ),
    $.keyword_strict,
  ),

  function_cost: $ => seq(
    $.keyword_cost,
    $._natural_number,
  ),

  function_rows: $ => seq(
    $.keyword_rows,
    $._natural_number,
  ),

  function_support: $ => seq(
    $.keyword_support,
    alias($._literal_string, $.literal),
  ),

};
