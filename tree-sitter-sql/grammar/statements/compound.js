import { comma_list } from "../helpers.js";

// MySQL/MariaDB stored programs: the BEGIN ... END body of a procedure,
// function, trigger or event, with its declarations and flow control.
// https://dev.mysql.com/doc/refman/8.4/en/sql-compound-statements.html
// A SQLite trigger body (BEGIN stmt; ... END) has the same shape.
export default {

  // An empty `BEGIN END` body is a MySQL compound statement, not a T-SQL block
  // (T-SQL requires a statement between BEGIN and END).
  compound_statement: $ => prec(1, seq(
    optional($._begin_label),
    $.keyword_begin,
    // MariaDB: BEGIN NOT ATOMIC
    optional(seq($.keyword_not, $.keyword_atomic)),
    repeat($._compound_statement_item),
    $.keyword_end,
    optional(field('end_label', $.identifier)),
  )),

  _begin_label: $ => seq(field('label', $.identifier), ':'),

  // statement_list: each statement ends with `;`
  _compound_statement_item: $ => seq(
    $._compound_statement_element,
    ';',
  ),

  _compound_statement_element: $ => choice(
    $._any_statement,
    $.variable_declaration,
    $.condition_declaration,
    $.cursor_declaration,
    $.handler_declaration,
    $.compound_statement,
    $.if_statement,
    $.case_statement,
    $.loop_statement,
    $.repeat_statement,
    alias($._while_do_statement, $.while_statement),
    $.leave_statement,
    $.iterate_statement,
    $.return_statement,
    $.open_statement,
    $.fetch_statement,
    $.close_statement,
    $.signal_statement,
  ),

  // DECLARE a, b INT DEFAULT 0
  variable_declaration: $ => seq(
    $.keyword_declare,
    comma_list(field('name', $.identifier), true),
    field('type', choice($._type, $._parametric_custom_type)),
    optional(seq($.keyword_default, field('default', $._expression))),
  ),

  // DECLARE not_found CONDITION FOR SQLSTATE '02000'
  condition_declaration: $ => seq(
    $.keyword_declare,
    field('name', $.identifier),
    $.keyword_condition,
    $.keyword_for,
    $._condition_value,
  ),

  _condition_value: $ => choice(
    // a MySQL error number
    alias($._natural_number, $.literal),
    seq($.keyword_sqlstate, optional($.keyword_value), alias($._literal_string, $.literal)),
  ),

  // DECLARE cur CURSOR FOR SELECT ...
  cursor_declaration: $ => seq(
    $.keyword_declare,
    field('name', $.identifier),
    $.keyword_cursor,
    $.keyword_for,
    $.statement,
  ),

  // DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE
  handler_declaration: $ => seq(
    $.keyword_declare,
    choice($.keyword_continue, $.keyword_exit, $.keyword_undo),
    $.keyword_handler,
    $.keyword_for,
    comma_list(
      choice(
        $._condition_value,
        $.keyword_sqlwarning,
        $.keyword_sqlexception,
        seq($.keyword_not, $.keyword_found),
        field('condition', $.identifier),
      ),
      true,
    ),
    $._compound_statement_element,
  ),

  _compound_statement_list: $ => repeat1($._compound_statement_item),

  if_statement: $ => seq(
    $.keyword_if,
    field('condition', $._expression),
    $.keyword_then,
    $._compound_statement_list,
    repeat($.elseif_clause),
    optional($.else_clause),
    $.keyword_end,
    $.keyword_if,
  ),

  elseif_clause: $ => seq(
    $.keyword_elseif,
    field('condition', $._expression),
    $.keyword_then,
    $._compound_statement_list,
  ),

  else_clause: $ => seq(
    $.keyword_else,
    $._compound_statement_list,
  ),

  // CASE [value] WHEN ... THEN statements ... [ELSE statements] END CASE
  case_statement: $ => seq(
    $.keyword_case,
    optional(field('value', $._expression)),
    repeat1(alias($._case_statement_when, $.when_clause)),
    optional($.else_clause),
    $.keyword_end,
    $.keyword_case,
  ),

  _case_statement_when: $ => seq(
    $.keyword_when,
    field('condition', $._expression),
    $.keyword_then,
    $._compound_statement_list,
  ),

  loop_statement: $ => seq(
    optional($._begin_label),
    $.keyword_loop,
    $._compound_statement_list,
    $.keyword_end,
    $.keyword_loop,
    optional(field('end_label', $.identifier)),
  ),

  repeat_statement: $ => seq(
    optional($._begin_label),
    $.keyword_repeat,
    $._compound_statement_list,
    $.keyword_until,
    field('condition', $._expression),
    $.keyword_end,
    $.keyword_repeat,
    optional(field('end_label', $.identifier)),
  ),

  // MySQL: WHILE condition DO statements END WHILE
  _while_do_statement: $ => seq(
    optional($._begin_label),
    $.keyword_while,
    field('condition', $._expression),
    $.keyword_do,
    $._compound_statement_list,
    $.keyword_end,
    $.keyword_while,
    optional(field('end_label', $.identifier)),
  ),

  leave_statement: $ => seq($.keyword_leave, field('label', $.identifier)),

  iterate_statement: $ => seq($.keyword_iterate, field('label', $.identifier)),

  return_statement: $ => seq($.keyword_return, $._expression),

  open_statement: $ => seq($.keyword_open, field('cursor', $.identifier)),

  close_statement: $ => seq($.keyword_close, field('cursor', $.identifier)),

  // FETCH [[NEXT] FROM] cursor INTO var [, var] ...
  fetch_statement: $ => seq(
    $.keyword_fetch,
    optional(seq(optional($.keyword_next), $.keyword_from)),
    field('cursor', $.identifier),
    $.keyword_into,
    comma_list($.identifier, true),
  ),

  // SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '...' / RESIGNAL
  signal_statement: $ => prec.right(seq(
    choice($.keyword_signal, $.keyword_resignal),
    optional(choice($._condition_value, field('condition', $.identifier))),
    optional(seq(
      $.keyword_set,
      comma_list(seq($.identifier, '=', $._expression), true),
    )),
  )),

};
