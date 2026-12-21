import { comma_list, paren_list, wrapped_in_parenthesis } from "../helpers.js";

// Statements of the PostgreSQL, MySQL/MariaDB and SQLite dialects that are
// not DDL nor DML: transaction control, session and access control, prepared
// statements, and the control flow of stored programs.
export default {

  _misc_statement: $ => choice(
    $.transaction_statement,
    $.use_statement,
    $.pragma_statement,
    $.lock_statement,
    $.grant_statement,
    $.revoke_statement,
    $.do_statement,
    $.call_statement,
    $.prepare_statement,
    $.execute_statement,
    $.deallocate_statement,
    $.flush_statement,
    $.analyze_statement,
  ),

  // PostgreSQL / SQLite: ANALYZE [VERBOSE] [table [(columns)] [, ...]]
  analyze_statement: $ => prec.right(seq(
    $.keyword_analyze,
    optional($.keyword_verbose),
    optional(comma_list(seq($.object_reference, optional(paren_list($.identifier, true))), true)),
  )),

  // MySQL: FLUSH PRIVILEGES / FLUSH TABLES t
  flush_statement: $ => prec.right(seq(
    $.keyword_flush,
    optional(choice($.keyword_local, $.keyword_no_write_to_binlog)),
    repeat1(
      choice(
        $.keyword_privileges,
        $.keyword_tables,
        $.keyword_with,
        $.keyword_read,
        $.keyword_lock,
        $.identifier,
        ',',
      ),
    ),
  )),

  // COMMIT / ROLLBACK / START TRANSACTION / SAVEPOINT outside a
  // BEGIN ... COMMIT `transaction`
  transaction_statement: $ => prec.right(choice(
    seq(
      $.keyword_start,
      $.keyword_transaction,
      optional(comma_list(
        choice(
          seq($.keyword_read, choice($.keyword_only, $.keyword_write)),
          seq($.keyword_with, $.keyword_consistent, $.keyword_snapshot),
          seq($.keyword_isolation, $.keyword_level, $._isolation_level),
          seq(optional($.keyword_not), $.keyword_deferrable),
        ),
        true,
      )),
    ),
    seq(
      choice($.keyword_commit, $.keyword_rollback),
      optional(choice($.keyword_work, $.keyword_transaction)),
      optional(seq($.keyword_and, optional($.keyword_no), $.keyword_chain)),
      optional(seq($.keyword_to, optional($.keyword_savepoint), $.identifier)),
    ),
    seq($.keyword_savepoint, $.identifier),
    seq($.keyword_release, optional($.keyword_savepoint), $.identifier),
  )),

  _isolation_level: $ => choice(
    $.keyword_serializable,
    seq($.keyword_repeatable, $.keyword_read),
    seq($.keyword_read, $.keyword_committed),
    seq($.keyword_read, $.keyword_uncommitted),
  ),

  // MySQL: USE db
  use_statement: $ => seq(
    $.keyword_use,
    $.identifier,
  ),

  // SQLite: PRAGMA [schema.]name [= value | (value)]
  pragma_statement: $ => prec.right(seq(
    $.keyword_pragma,
    $.object_reference,
    optional(
      choice(
        seq('=', $._pragma_value),
        wrapped_in_parenthesis($._pragma_value),
      ),
    ),
  )),

  _pragma_value: $ => choice(
    $.literal,
    $.identifier,
    $.keyword_on,
    $.keyword_off,
  ),

  // MySQL: LOCK TABLES t WRITE, u READ / UNLOCK TABLES
  // PostgreSQL: LOCK [TABLE] t IN ACCESS EXCLUSIVE MODE
  lock_statement: $ => prec.right(choice(
    seq(
      $.keyword_lock,
      optional(choice($.keyword_table, $.keyword_tables)),
      comma_list(
        seq(
          $.object_reference,
          optional(
            choice(
              seq($.keyword_read, optional($.keyword_local)),
              seq(optional($.keyword_low_priority), $.keyword_write),
            ),
          ),
        ),
        true,
      ),
      optional(
        seq(
          $.keyword_in,
          repeat1(
            choice(
              $.keyword_access,
              $.keyword_row,
              $.keyword_share,
              $.keyword_update,
              $.keyword_exclusive,
            ),
          ),
          $.keyword_mode,
        ),
      ),
      optional($.keyword_nowait),
    ),
    seq($.keyword_unlock, choice($.keyword_tables, $.keyword_table)),
  )),

  // GRANT privileges ON objects TO roles / GRANT role TO role
  grant_statement: $ => prec.right(seq(
    optional($._default_privileges),
    $.keyword_grant,
    $._privileges,
    optional($._privilege_target),
    $.keyword_to,
    comma_list($._grantee, true),
    repeat(
      choice(
        seq($.keyword_with, choice($.keyword_grant, $.keyword_admin), $.keyword_option),
        seq($.keyword_granted, $.keyword_by, $._grantee),
        seq($.keyword_identified, $.keyword_by, alias($._literal_string, $.literal)),
      ),
    ),
  )),

  revoke_statement: $ => prec.right(seq(
    optional($._default_privileges),
    $.keyword_revoke,
    $._privileges,
    optional($._privilege_target),
    $.keyword_from,
    comma_list($._grantee, true),
    optional(seq($.keyword_granted, $.keyword_by, $._grantee)),
    optional(choice($.keyword_cascade, $.keyword_restrict)),
  )),

  // PostgreSQL: ALTER DEFAULT PRIVILEGES [FOR ROLE r] [IN SCHEMA s] GRANT ...
  _default_privileges: $ => seq(
    $.keyword_alter,
    $.keyword_default,
    $.keyword_privileges,
    repeat(
      choice(
        seq($.keyword_for, choice($.keyword_role, $.keyword_user), comma_list($.identifier, true)),
        seq($.keyword_in, $.keyword_schema, comma_list($.identifier, true)),
      ),
    ),
  ),

  _privileges: $ => comma_list(
    seq(
      repeat1(
        choice(
          $.identifier,
          $.keyword_all,
          $.keyword_privileges,
          $.keyword_select,
          $.keyword_insert,
          $.keyword_update,
          $.keyword_delete,
          $.keyword_truncate,
          $.keyword_references,
          $.keyword_trigger,
          $.keyword_create,
          $.keyword_temporary,
          $.keyword_temp,
          $.keyword_execute,
          $.keyword_alter,
          $.keyword_drop,
          $.keyword_index,
          $.keyword_show,
          $.keyword_view,
          $.keyword_lock,
          $.keyword_tables,
          $.keyword_grant,
          $.keyword_option,
          $.keyword_user,
          $.keyword_role,
          $.keyword_replication,
          $.keyword_database,
          $.keyword_procedure,
          $.keyword_function,
          $.keyword_event,
        ),
      ),
      optional(paren_list($.identifier, true)),
    ),
    true,
  ),

  _privilege_target: $ => seq(
    $.keyword_on,
    choice(
      seq(
        optional(
          choice(
            $.keyword_table,
            $.keyword_sequence,
            $.keyword_database,
            $.keyword_schema,
            $.keyword_function,
            $.keyword_procedure,
            $.keyword_routine,
            $.keyword_type,
            $.keyword_domain,
            $.keyword_language,
            $.keyword_tablespace,
            seq($.keyword_foreign, $.keyword_data, $.keyword_wrapper),
            seq($.keyword_foreign, $.keyword_server),
          ),
        ),
        comma_list(
          choice(
            seq($.object_reference, optional($.function_arguments)),
            $.all_fields,
            seq('*', '.', '*'),
          ),
          true,
        ),
      ),
      seq(
        $.keyword_all,
        choice(
          $.keyword_tables,
          $.keyword_sequences,
          $.keyword_functions,
          $.keyword_procedures,
          $.keyword_routines,
        ),
        $.keyword_in,
        $.keyword_schema,
        comma_list($.identifier, true),
      ),
    ),
  ),

  _grantee: $ => choice(
    seq(optional(choice($.keyword_group, $.keyword_role, $.keyword_user)), $._account),
    $.keyword_public,
    $.keyword_current_user,
    $.keyword_session_user,
    $.keyword_current_role,
  ),

  // a role, or a MySQL account: 'user'@'host'
  _account: $ => prec.right(choice(
    seq(
      $.identifier,
      optional(seq('@', choice($.identifier, alias($._literal_string, $.literal)))),
    ),
    seq(
      alias($._literal_string, $.literal),
      optional(seq('@', choice($.identifier, alias($._literal_string, $.literal)))),
    ),
  )),

  // PostgreSQL: DO [LANGUAGE l] $$ ... $$
  do_statement: $ => seq(
    $.keyword_do,
    optional($.function_language),
    alias($._literal_string, $.literal),
    optional($.function_language),
  ),

  call_statement: $ => seq(
    $.keyword_call,
    $.object_reference,
    optional($.list),
  ),

  // MySQL: PREPARE s FROM @sql / PostgreSQL: PREPARE s [(types)] AS statement
  prepare_statement: $ => seq(
    $.keyword_prepare,
    field('name', $.identifier),
    // PostgreSQL: PREPARE s (int, text) AS ...
    optional(paren_list($._type, true)),
    choice(
      seq(
        $.keyword_from,
        choice(
          alias($._literal_string, $.literal),
          $.identifier,
        ),
      ),
      seq(
        $.keyword_as,
        $.statement,
      ),
    ),
  ),

  execute_statement: $ => prec.right(seq(
    $.keyword_execute,
    field('name', $.identifier),
    optional(
      choice(
        seq($.keyword_using, comma_list($.identifier, true)),
        $.list,
      ),
    ),
  )),

  deallocate_statement: $ => seq(
    $.keyword_deallocate,
    optional($.keyword_prepare),
    choice(
      field('name', $.identifier),
      $.keyword_all,
    ),
  ),

  // MySQL client scripts after `DELIMITER //`: a stored routine with a
  // BEGIN ... END body, or a DROP of one, is ended by the custom delimiter
  // instead of `;`. Only these statements take it, so that every other
  // statement keeps sharing its parse states with nested statement lists.
  _delimited_routine: $ => choice(
    alias($._delimited_procedure, $.create_procedure),
    alias($._delimited_function, $.create_function),
    alias($._delimited_trigger, $.create_trigger),
    alias($._delimited_drop_procedure, $.drop_procedure),
    alias($._delimited_drop_function, $.drop_function),
    alias($._delimited_drop_trigger, $.drop_trigger),
  ),

  _delimited_procedure: $ => seq(
    $._create_procedure_head,
    $.object_reference,
    optional($.function_arguments),
    repeat($._function_characteristic),
    alias($._compound_body, $.procedure_body),
  ),

  _delimited_function: $ => seq(
    $._create_function_head,
    $.object_reference,
    $.function_arguments,
    $.keyword_returns,
    $._type,
    repeat($._function_characteristic),
    alias($._compound_body, $.function_body),
  ),

  _delimited_trigger: $ => seq(
    $._create_trigger_head,
    $.compound_statement,
  ),

  _compound_body: $ => $.compound_statement,

  _delimited_drop_procedure: $ => seq(
    $.keyword_drop,
    $.keyword_procedure,
    optional($._if_exists),
    $.object_reference,
  ),

  _delimited_drop_function: $ => seq(
    $.keyword_drop,
    $.keyword_function,
    optional($._if_exists),
    $.object_reference,
  ),

  _delimited_drop_trigger: $ => seq(
    $.keyword_drop,
    $.keyword_trigger,
    optional($._if_exists),
    $.object_reference,
  ),

};
