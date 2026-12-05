export default {

  transaction: $ => seq(
    $.keyword_begin,
    optional(
      $.keyword_transaction,
    ),
    optional(';'),
    repeat(
      seq(
        $._any_statement,
        ';',
      ),
    ),
    choice(
      $._commit,
      $._rollback,
    ),
  ),

  // a COMMIT / ROLLBACK after BEGIN closes the transaction rather than being
  // a statement inside it
  _commit: $ => prec(1, seq(
    $.keyword_commit,
    optional(
      $.keyword_transaction,
    ),
  )),

  _rollback: $ => prec(1, seq(
    $.keyword_rollback,
    optional(
      $.keyword_transaction,
    ),
  )),

};
