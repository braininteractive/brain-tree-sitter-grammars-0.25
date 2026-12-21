import { comma_list } from "../helpers.js";

export default {

  _insert_statement: $ => seq(
    $.insert,
    optional($.returning),
  ),

  insert: $ => seq(
    choice(
      $.keyword_insert,
      $.keyword_replace
    ),
    // SQLite: INSERT OR REPLACE / IGNORE / ABORT / FAIL / ROLLBACK
    optional(
      seq(
        $.keyword_or,
        choice(
          $.keyword_replace,
          $.keyword_ignore,
          $.keyword_abort,
          $.keyword_fail,
          $.keyword_rollback,
        ),
      ),
    ),
    optional(
      choice(
        $.keyword_low_priority,
        $.keyword_delayed,
        $.keyword_high_priority,
      ),
    ),
    optional($.keyword_ignore),
    optional(
      choice(
        $.keyword_into,
        $.keyword_overwrite, // Spark SQL
      ),
    ),
    $._table_name,
    optional($.table_partition), // Spark SQL
    optional(
      seq(
        $.keyword_as,
        field('alias', $.identifier)
      ),
    ),
    // TODO we need a test for `insert...set`
    choice(
      $._insert_values,
      $._set_values,
    ),
    optional(
      choice(
        $._on_conflict,
        $._on_duplicate_key_update,
      ),
    ),
  ),

  _on_conflict: $ => seq(
    $.keyword_on,
    $.keyword_conflict,
    optional(
      choice(
        alias($._column_list, $.list),
        seq($.keyword_on, $.keyword_constraint, $.identifier),
      ),
    ),
    seq(
      $.keyword_do,
      choice(
        $.keyword_nothing,
        seq(
          $.keyword_update,
          $._set_values,
          optional($.where),
        ),
      ),
    ),
  ),

  _on_duplicate_key_update: $ => seq(
    $.keyword_on,
    $.keyword_duplicate,
    $.keyword_key,
    $.keyword_update,
    $.assignment_list,
  ),

  assignment_list: $ => seq(
    $.assignment,
    repeat(seq(',', $.assignment)),
  ),

  assignment: $ => seq(
    field('left',
      choice(
        alias(
          $._qualified_field,
          $.field,
        ),
        // PostgreSQL / SQL standard: UPDATE t SET (a, b) = (1, 2) | (SELECT ...)
        alias($._column_list, $.list),
      ),
    ),
    '=',
    field('right', $._expression),
  ),

  _insert_values: $ => choice(
    seq(
      optional(alias($._column_list, $.list)),
      choice(
        seq(
          $.keyword_values,
          comma_list($.list, true),
        ),
        $._dml_read,
      ),
    ),
    seq($.keyword_default, $.keyword_values),
  ),

  _set_values: $ => seq(
    $.keyword_set,
    comma_list($.assignment, true),
  ),

}
