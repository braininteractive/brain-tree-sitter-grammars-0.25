import { comma_list } from "../helpers.js";

export default {

  set_statement: $ => seq(
    $.keyword_set,
    choice(
      seq(
        optional(choice($.keyword_session, $.keyword_local)),
        choice(
          seq(
            $._set_target,
            choice($.keyword_to, '=', ':='),
            $._set_first_value,
            repeat(seq(',', $._set_value)),
            // MySQL: SET a = 1, @b = 2, GLOBAL c = 3
            repeat(seq(',', $._set_assignment)),
          ),
          seq($.keyword_schema, $.literal),
          seq(
            $.keyword_names,
            choice($.literal, $.identifier, $.keyword_default),
            optional(seq($.keyword_collate, choice($.literal, $.identifier))),
          ),
          seq($.keyword_time, $.keyword_zone, choice($.literal, $.keyword_local, $.keyword_default)),
          seq($.keyword_session, $.keyword_authorization, choice($.identifier, $.keyword_default)),
          seq($.keyword_role, choice($.identifier, $.keyword_none)),
        ),
      ),
      // MySQL: SET GLOBAL x = 1, SET PERSIST x = 1
      seq(
        choice($.keyword_global, $.keyword_persist, $.keyword_persist_only),
        $._set_target,
        choice($.keyword_to, '=', ':='),
        $._set_first_value,
        repeat(seq(',', $._set_assignment)),
      ),
      // MySQL: SET CHARACTER SET utf8mb4
      seq(
        choice(seq($.keyword_character, $.keyword_set), $.keyword_charset),
        choice($.literal, $.identifier, $.keyword_default),
      ),
      seq($.keyword_constraints, choice($.keyword_all, comma_list($.identifier, true)), choice($.keyword_deferred, $.keyword_immediate)),
      seq(optional(choice($.keyword_global, $.keyword_session)), $.keyword_transaction, $._transaction_mode),
      seq($.keyword_transaction, $.keyword_snapshot, $._transaction_mode),
      seq($.keyword_session, $.keyword_characteristics, $.keyword_as, $.keyword_transaction, $._transaction_mode),
    ),
  ),

  // a setting, a MySQL user variable (@v) or system variable (@@v, @@session.v)
  _set_target: $ => choice(
    $.object_reference,
    seq($.op_unary_other, $.object_reference),
  ),

  _set_assignment: $ => seq(
    optional(choice($.keyword_global, $.keyword_session, $.keyword_local, $.keyword_persist, $.keyword_persist_only)),
    $._set_target,
    choice($.keyword_to, '=', ':='),
    $._set_first_value,
  ),

  // MySQL assigns any expression (SET v = v + 1, SET NEW.c = NOW()); a value
  // after a comma stays a plain value, the start of the next assignment.
  _set_first_value: $ => choice(
    $._set_value,
    $._expression,
  ),

  _set_value: $ => choice(
    prec(2, $.literal),
    $.keyword_default,
    prec(2, $.identifier),
    $.keyword_on,
    $.keyword_off,
    // MySQL: (SELECT ...), @@system_variable
    $.subquery,
    seq($.op_unary_other, $.object_reference),
  ),

  _transaction_mode: $ => seq(
    $._transaction_mode_item,
    repeat(seq(optional(','), $._transaction_mode_item)),
  ),

  _transaction_mode_item: $ => choice(
    seq(
      $.keyword_isolation,
      $.keyword_level,
      $._isolation_level,
    ),
    seq($.keyword_read, choice($.keyword_write, $.keyword_only)),
    seq(optional($.keyword_not), $.keyword_deferrable),
  ),

  reset_statement: $ => seq(
    $.keyword_reset,
    choice(
      $.object_reference,
      $.keyword_all,
      seq($.keyword_session, $.keyword_authorization),
      $.keyword_role,
    ),
  ),

};
