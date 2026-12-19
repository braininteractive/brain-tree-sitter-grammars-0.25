const precedences = require('./grammar/precedences.js');
const built_in_functions = require('./grammar/builtins.js');
const odbc_scalar_functions = require('./grammar/functions/odbc_scalar_functions.js');
const aggregate_window_functions = require('./grammar/functions/aggregate_functions.js');
const analytic_windowed_functions = require('./grammar/functions/analytic_windowed_functions.js');
const bit_manipulation_functions = require('./grammar/functions/bit_manipulation_functions.js');
const collation_functions = require('./grammar/functions/collation_functions.js');
const configuration_functions = require('./grammar/functions/configuration_functions.js');
const conversion_functions = require('./grammar/functions/conversion_functions.js');
const data_type = require('./grammar/data_types.js');

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

//
// LEXER https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlLexer.g4
//

//TODO doublecheck * and + semantics
const SEMI = token(';');
//FULLWIDTH handling?
//NOTE (fork): upstream required 2+ chars, rejecting single-letter identifiers/aliases like `o`
//NOTE (fork): a regular identifier starts with a Unicode letter, `_` or `#` and goes on with letters, decimal
//digits, `_`, `#`, `$` or `@` (https://learn.microsoft.com/en-us/sql/relational-databases/databases/database-identifiers).
//It is the `word` token: keywords are matched only where the grammar expects them (and lose to nothing
//else: hence its precedence -1). Its letters must cover every case-insensitive keyword match (K → U+212A).
const ID_PATTERN        = /[\p{L}_#][\p{L}\p{Nd}_#$@]*/;
const ID                = token(prec(-1, ID_PATTERN));
//NOTE (fork): upstream only allowed [A-Za-z_#]+; real bracket identifiers may contain digits/spaces/etc.
//NOTE (fork): `]]` stands for a `]` inside the brackets (TSqlLexer SQUARE_BRACKET_ID: '[' (~']' | ']' ']')* ']')
const SQUARE_BRACKET_ID = token(/\[([^\]]|\]\])+\]/);
//NOTE (fork): TSqlLexer DOUBLE_QUOTE_ID: "name" is an identifier under QUOTED_IDENTIFIER ON (the default)
const DOUBLE_QUOTE_ID   = token(/"([^"]|"")*"/);
const LOCAL_ID          = token(/@[A-Za-z_$@#0-9]+/);
const INT               = token(/[0-9]+/);
const DOT               = token(/\./);
const STRING            = token(/N?'([^']|'')*'/);
const DECIMAL           = token(/[0-9]+/);
const DOUBLE_COLON      = token('::');
const DEC_DOT_DEC       = token(/([0-9]+\.[0-9]+|[0-9]+\.|\.?[0-9]+)/);
const COMMA             = token(',');

//
// UTILS
//
const parens = (...rule) => seq('(', ...rule, ')');

//
// PARSER https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4
//

module.exports = grammar({
  name: "tsql",

  extras: $ => [
    /\s/
    ,$.comment
  ],

  //NOTE (fork): `/* ... */` comments nest in T-SQL, so they are scanned by src/scanner.c
  //(https://learn.microsoft.com/en-us/sql/t-sql/language-elements/slash-star-comment-transact-sql)
  externals: $ => [
    $.comment,
  ],

  //keywords are matched against whole words and only where the grammar expects them
  word: $ => $._ID,

  conflicts: $ => [
    //`DECLARE @c CURSOR` (a declare_cursor) or `DECLARE @c CURSOR, @n INT` (a list)
    [$.cursor_name, $.declare_local],
    //`((SELECT 1) <> 2)` or `((SELECT 1) EXCEPT (SELECT 2))`
    [$.query_expression, $._subquery_select],
    //`FROM (SELECT ...).value(...) << 1` (a bit-shift function_call) or a derived table
    [$.select_statement, $._subquery_select],
    //`col.method(@x)` (udt_elem) or `dbo.f(@x)` (a function call)
    [$._udt_method, $.func_proc_name_schema, $.full_column_name],
    [$._udt_method, $.func_proc_name_schema],
    //`SELECT t::m('a')`: a udt_elem (string and variable arguments) or a static_method_call
    [$.execute_var_string, $.primitive_constant],
    [$.execute_var_string, $.primitive_expression],
  ],

  ...precedences,

  rules: {

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L35
    tsql_file: $ => choice(
      repeat($.batch)
      //a procedure call followed by GO is a batch; this is the call alone
      ,prec(-1, seq($.execute_body_batch, optional($.go_statement)))
    ),

    //a batch runs up to the next GO, so its statements and trailing GOs are taken greedily
    batch: $ => prec.right(choice(
      prec(1,$.go_statement)
      ,seq(optional($.execute_body_batch),choice($.go_statement, repeat1($.sql_clauses)), repeat($.go_statement))
      ,//TODO seq($.batch_level_statement, repeat($.go_statement))
       //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L46-L51
    )),

    //https://learn.microsoft.com/en-us/sql/t-sql/language-elements/sql-server-utilities-statements-go?view=sql-server-ver16
    go_statement: $ => seq(token(/GO/i), optional(field("count", $.integer))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3145
    execute_body_batch: $ => prec.left(seq(
      $.func_proc_name_server_database_schema, optional(seq($.execute_statement_arg, repeat(seq(token(','), $.execute_statement_arg)))), optional(SEMI)
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5145
    func_proc_name_server_database_schema: $ => choice(
      seq(optional(field('server', $.id_)), DOT, optional(field('database', $.id_)), DOT, optional(field('schema', $.id_)), DOT, field('procedure', $.id_))
      ,$.func_proc_name_database_schema
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5140
    func_proc_name_database_schema: $ => choice(
      seq(optional(field('database', $.id_)), DOT, optional(field('schema', $.id_)), DOT, field('procedure', $.id_))
      ,$.func_proc_name_schema
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5136
    func_proc_name_schema: $ => prec.right(seq(optional(seq(field('schema',$.id_), DOT)), field('procedure', $.id_))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3158
    execute_statement_arg: $ => choice(
      prec.left(seq($.execute_statement_arg_unnamed, repeat(seq(token(','), $.execute_statement_arg))))   //Unnamed params can continue unnamed
      ,prec.left(seq($.execute_statement_arg_named, repeat(seq(token(','), $.execute_statement_arg_named)))) //Named can only be continued by unnamed
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3163
    execute_statement_arg_named: $ => seq(
      field('name', LOCAL_ID), token('='), field('value', $.execute_parameter)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3167
    execute_statement_arg_unnamed : $ => field('value', $.execute_parameter),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3171
    execute_parameter: $ => choice(
      $.constant
      ,seq($.LOCAL_ID_, optional($.OUTPUT))
      ,$.id_
      ,$.default
      ,$.null_
    ),

    LOCAL_ID_: $ => LOCAL_ID,
    OUTPUT: $ => token(/OUT(PUT)?/i),

    default: $ => token(/DEFAULT/i),
    null_: $ => token(/NULL/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5270
    constant: $ => choice(
      STRING
      ,$.binary
      ,seq(optional(token(/-/)), choice(DECIMAL, $.real_, $.float_))
      ,$.money_
    ),

    //TODO batch_level_statement: $ => 'TODO', //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L46-L51

    sql_clauses: $ => prec.right(choice(
      seq($.dml_clause, optional(SEMI))
      ,seq($.ddl_clause, optional(SEMI))
      ,seq($.cfl_statement, optional(SEMI))
      ,seq($.another_statement, optional(SEMI))
      //an empty statement: `BEGIN;`, `END;;`
      ,alias(SEMI, $.empty_statement)
      //TODO https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L53-L61
    )),

    another_statement: $ => choice(
      $.declare_statement
      ,$.set_statement
      ,$.transaction_statement
      ,$.use_statement
      //TODO https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L350
      ,$.execute_statement
      ,$.cursor_statement
      ,$.security_statement
      ,$.bulk_insert_statement
      ,$.dbcc_statement
      ,$.reconfigure_statement
      ,$.checkpoint_statement
      ,$.kill_statement
      ,$.backup_statement
      ,$.execute_as_statement
      ,$.revert_statement
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1898 (bulk_insert_statement)
    //BULK INSERT dbo.t FROM 'data.csv' WITH (FORMAT = 'CSV', FIRSTROW = 2, TABLOCK)
    bulk_insert_statement: $ => prec.right(seq(
      token(/BULK/i), token(/INSERT/i), field('table', $.full_table_name), $.from_, field('file', $.string_lit)
      ,optional(seq($.WITH, parens($.bulk_option, repeat(seq(COMMA, $.bulk_option)))))
    )),

    bulk_option: $ => seq(field('name', $.id_), optional(seq(token('='), field('value', choice($.constant, $.id_))))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3184 (execute_clause as a statement)
    //EXECUTE AS LOGIN = 'name', EXECUTE AS USER = 'name', EXECUTE AS CALLER
    execute_as_statement: $ => prec.right(seq(
      $.execute, $.AS
      ,choice(seq(choice($.LOGIN, $.USER), token('='), field('name', $.string_lit)), token(/CALLER/i))
      ,optional(seq($.WITH, choice(seq(token(/NO/i), token(/REVERT/i)), token(/COOKIE/i)), optional(seq($.into_, $.LOCAL_ID_))))
    )),

    revert_statement: $ => prec.right(seq(token(/REVERT/i), optional(seq($.WITH, token(/COOKIE/i), token('='), $.LOCAL_ID_)))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2627 (backup_database, backup_log; RESTORE alike, simplified)
    //BACKUP DATABASE db TO DISK = N'f.bak' WITH INIT, COMPRESSION, STATS = 10
    //RESTORE DATABASE db FROM DISK = @f WITH MOVE N'a' TO N'a.mdf', NORECOVERY
    backup_statement: $ => prec.right(seq(
      choice(token(/BACKUP/i), token(/RESTORE/i))
      ,choice($.database_, token(/LOG/i), token(/FILELISTONLY/i), token(/HEADERONLY/i), token(/LABELONLY/i), token(/VERIFYONLY/i))
      ,optional(field('database', choice($.id_, $.LOCAL_ID_)))
      ,optional(seq(choice(token(/TO/i), $.from_), $.backup_device, repeat(seq(COMMA, $.backup_device))))
      ,optional(seq($.WITH, $.backup_option, repeat(seq(COMMA, $.backup_option))))
    )),

    backup_device: $ => choice(
      seq(field('type', choice(token(/DISK/i), token(/TAPE/i), token(/URL/i))), token('='), field('path', choice($.string_lit, $.LOCAL_ID_)))
      ,field('device', $.id_)
    ),

    backup_option: $ => prec.right(choice(
      seq(field('name', $.id_), optional(seq(token('='), field('value', choice($.constant, $.LOCAL_ID_, $.id_)))))
      ,seq(token(/MOVE/i), field('file', choice($.string_lit, $.LOCAL_ID_)), token(/TO/i), field('path', choice($.string_lit, $.LOCAL_ID_)))
      ,seq(token(/ENCRYPTION/i), parens($.index_option, repeat(seq(COMMA, $.index_option))))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2420 (grant_permission / revoke / deny, simplified)
    security_statement: $ => prec.right(seq(
      choice(token(/GRANT/i), token(/DENY/i), token(/REVOKE/i))
      ,$.permission, repeat(seq(COMMA, $.permission))
      ,optional(seq($.on_, optional(seq(field('class', $.id_), DOUBLE_COLON)), field('securable', $.full_table_name)))
      ,choice(token(/TO/i), $.from_), field('principal', $.id_), repeat(seq(COMMA, field('principal', $.id_)))
      ,optional(seq($.WITH, token(/GRANT/i), token(/OPTION/i)))
      ,optional(seq($.as, field('grantor', $.id_)))
    )),

    //SELECT, EXECUTE, VIEW DEFINITION, ALTER ANY LOGIN, CREATE TABLE, ALL PRIVILEGES, UPDATE (c1, c2)
    permission: $ => prec.right(seq(
      repeat1(choice(
        $.id_, $.select, $.execute, $.create_, $.alter_, $.view_, $.table_, $.proc_, $.database_, $.schema_, $.all_
        ,token(/INSERT/i), token(/UPDATE/i), token(/DELETE/i), token(/REFERENCES/i)
      ))
      ,optional(parens($.column_name_list))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3010 (dbcc_clause)
    //DBCC CHECKDB WITH NO_INFOMSGS, DBCC TRACEON(3604, -1), DBCC SHOW_STATISTICS(t, ix)
    dbcc_statement: $ => prec.right(seq(
      token(/DBCC/i), field('command', $.id_)
      ,optional(parens(optional($.expression_list_)))
      ,optional(seq($.WITH, $.id_, repeat(seq(COMMA, $.id_))))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3290
    reconfigure_statement: $ => prec.right(seq(token(/RECONFIGURE/i), optional(seq($.WITH, token(/OVERRIDE/i))))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3002
    checkpoint_statement: $ => prec.right(seq(token(/CHECKPOINT/i), optional($.decimal_))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3258
    kill_statement: $ => prec.right(seq(
      token(/KILL/i), choice($.decimal_, $.LOCAL_ID_, $.string_lit), optional(seq($.WITH, token(/STATUSONLY/i)))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L72
    ddl_clause: $ => choice(
      $.create_table
      ,$.create_procedure
      ,$.create_view
      ,$.create_index
      ,$.alter_table
      ,$.drop_statement
      ,$.create_function
      ,$.create_trigger
      ,$.create_database
      ,$.create_schema
      ,$.create_user
      ,$.create_login
      ,$.alter_role
      ,$.alter_database
      ,$.truncate_table
      ,$.update_statistics
      ,$.alter_index
      ,$.create_type
      ,$.create_role
      ,$.create_assembly
      ,$.alter_assembly
      ,$.create_synonym
      ,$.create_sequence
      ,$.create_partition_function
      ,$.create_partition_scheme
      ,$.create_statistics
      ,$.create_xml_schema_collection
      ,$.create_security_policy
      ,$.event_session
      ,$.create_fulltext_catalog
      ,$.create_fulltext_index
      ,$.alter_fulltext_index
      ,$.create_external_object
      ,$.create_master_key
      ,$.create_database_scoped_credential
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1617 (create_fulltext_catalog)
    //CREATE FULLTEXT CATALOG c [ON FILEGROUP fg] [IN PATH 'p'] [WITH ACCENT_SENSITIVITY = ON] [AS DEFAULT] [AUTHORIZATION o]
    create_fulltext_catalog: $ => prec.right(seq(
      choice($.create_, $.alter_), token(/FULLTEXT/i), token(/CATALOG/i), field('name', $.id_)
      ,repeat(choice(
        seq($.WITH, token(/ACCENT_SENSITIVITY/i), token('='), choice($.on_, $.off_))
        ,seq($.AS, $.default)
        ,seq(token(/AUTHORIZATION/i), field('owner', $.id_))
        ,seq($.on_, token(/FILEGROUP/i), field('filegroup', $.id_))
        ,token(/REBUILD/i), token(/REORGANIZE/i)
      ))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1624 (create_fulltext_index, simplified)
    //CREATE FULLTEXT INDEX ON t (c1 LANGUAGE 1033, c2) KEY INDEX pk [ON catalog] [WITH CHANGE_TRACKING AUTO]
    create_fulltext_index: $ => prec.right(seq(
      $.create_, token(/FULLTEXT/i), $.index_, $.on_, field('table', $.table_name)
      ,parens($.fulltext_column, repeat(seq(COMMA, $.fulltext_column)))
      ,token(/KEY/i), $.index_, field('key_index', $.id_)
      ,optional(seq($.on_, field('catalog', $.id_)))
      ,optional(seq($.WITH, optional(token('(')), $.id_, optional($.id_), optional(token(')'))))
    )),

    alter_fulltext_index: $ => prec.right(seq(
      $.alter_, token(/FULLTEXT/i), $.index_, $.on_, field('table', $.table_name)
      ,choice(
        token(/ENABLE/i), token(/DISABLE/i)
        ,seq(choice(token(/START/i), token(/STOP/i), token(/PAUSE/i), token(/RESUME/i)), optional(choice(token(/FULL/i), token(/INCREMENTAL/i), token(/UPDATE/i))), optional(token(/POPULATION/i)))
        ,seq($.set_, $.id_, optional(token('=')), choice($.id_, $.on_, $.off_))
        ,seq(choice($.add_, $.drop_), parens($.fulltext_column, repeat(seq(COMMA, $.fulltext_column))))
      )
    )),

    //https://learn.microsoft.com/en-us/sql/t-sql/statements/create-external-data-source-transact-sql (and FILE FORMAT,
    //TABLE, MODEL): CREATE EXTERNAL DATA SOURCE s WITH (LOCATION = 'https://x', CREDENTIAL = c)
    create_external_object: $ => seq(
      choice($.create_, $.alter_), token(/EXTERNAL/i)
      ,choice(seq(token(/DATA/i), $.source_), seq(token(/FILE/i), token(/FORMAT/i)), $.table_, token(/MODEL/i))
      ,field('name', $.full_table_name)
      ,optional(parens($.column_def_table_constraints))
      ,$.WITH, parens($.external_option, repeat(seq(COMMA, $.external_option)))
    ),

    //LOCATION = 'x', TYPE = HADOOP, FORMAT_OPTIONS (FIELD_TERMINATOR = '|', STRING_DELIMITER = '"')
    external_option: $ => seq(field('name', $.id_), choice(
      seq(token('='), field('value', choice($.constant, $.id_)))
      ,parens($.external_option, repeat(seq(COMMA, $.external_option)))
    )),

    fulltext_column: $ => seq(field('column', $.id_), optional(seq(token(/TYPE/i), token(/COLUMN/i), $.id_)), optional(seq(token(/LANGUAGE/i), choice($.decimal_, $.string_lit))), optional(token(/STATISTICAL_SEMANTICS/i))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1748 (create_master_key)
    //CREATE MASTER KEY ENCRYPTION BY PASSWORD = 'secret'
    create_master_key: $ => seq(
      $.create_, token(/MASTER/i), token(/KEY/i), token(/ENCRYPTION/i), $.by_, token(/PASSWORD/i), token('='), field('password', $.string_lit)
    ),

    //CREATE DATABASE SCOPED CREDENTIAL c WITH IDENTITY = 'x' [, SECRET = 'y']
    create_database_scoped_credential: $ => seq(
      choice($.create_, $.alter_), $.database_, token(/SCOPED/i), token(/CREDENTIAL/i), field('name', $.id_)
      ,$.WITH, $.index_option, repeat(seq(COMMA, $.index_option))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1586 (create_or_alter_event_session)
    //CREATE EVENT SESSION s ON SERVER ADD EVENT sqlserver.rpc_completed (SET collect_statement = (1)
    //  ACTION (sqlserver.sql_text) WHERE ([duration] > 500)) ADD TARGET package0.event_file (SET filename = N'f')
    //  WITH (MAX_MEMORY = 4096 KB); ALTER EVENT SESSION s ON SERVER STATE = START
    event_session: $ => prec.right(seq(
      choice($.create_, $.alter_), token(/EVENT/i), token(/SESSION/i), field('name', $.id_), $.on_, choice(token(/SERVER/i), $.database_)
      ,repeat(seq(optional(COMMA), $._event_session_clause))
    )),

    _event_session_clause: $ => prec.right(choice(
      seq($.add_, token(/EVENT/i), field('event', $.event_name), optional(parens(repeat($._event_option))))
      ,seq($.add_, token(/TARGET/i), field('target', $.event_name), optional(parens($.set_, $.event_setting, repeat(seq(COMMA, $.event_setting)))))
      ,seq($.drop_, choice(token(/EVENT/i), token(/TARGET/i)), $.event_name)
      ,seq($.WITH, parens($.event_setting, repeat(seq(COMMA, $.event_setting))))
      ,seq(token(/STATE/i), token('='), choice(token(/START/i), token(/STOP/i)))
    )),

    //package.name: sqlserver.rpc_completed, package0.event_file
    event_name: $ => prec.right(seq($.id_, repeat1(seq(DOT, $.id_)))),

    _event_option: $ => choice(
      seq($.set_, $.event_setting, repeat(seq(COMMA, $.event_setting)))
      ,seq(token(/ACTION/i), parens($.event_name, repeat(seq(COMMA, $.event_name))))
      ,seq(token(/WHERE/i), field('predicate', $.event_predicate))
    ),

    //https://learn.microsoft.com/en-us/sql/t-sql/statements/create-event-session-transact-sql (predicate_expression):
    //[sqlserver].[database_id] > (4), [package0].[equal_boolean]([sqlserver].[is_system], (0)), AND / OR / NOT
    event_predicate: $ => choice(
      prec.left(2, seq($.event_predicate, $.and_, $.event_predicate))
      ,prec.left(1, seq($.event_predicate, $.or_, $.event_predicate))
      ,prec(3, seq($.not_, $.event_predicate))
      ,parens($.event_predicate)
      ,prec(4, seq($.expression, $.comparison_operator, $.expression))
      ,prec(4, seq(optional(seq($.id_, DOT)), $.id_, parens($.expression_list_)))
    ),

    //MAX_MEMORY = 4096 KB, filename = N'f.xel', collect_statement = (1), STARTUP_STATE = ON
    event_setting: $ => seq(field('name', $.id_), token('='), field('value', choice($.constant, parens($.constant), $.id_, $.on_, $.off_)), optional(choice(token(/KB/i), token(/MB/i), token(/SECONDS/i)))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2071 (create_partition_function)
    //CREATE PARTITION FUNCTION pf (date) AS RANGE [LEFT | RIGHT] FOR VALUES ('2020-12-31', ...)
    create_partition_function: $ => seq(
      $.create_, token(/PARTITION/i), token(/FUNCTION/i), field('name', $.id_), parens(field('type', $.data_type))
      ,$.AS, token(/RANGE/i), optional(choice(token(/LEFT/i), token(/RIGHT/i))), $.for_, token(/VALUES/i), parens(optional($.expression_list_))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2076 (create_partition_scheme)
    //CREATE PARTITION SCHEME ps AS PARTITION pf [ALL] TO (fg1, fg2, ...)
    create_partition_scheme: $ => seq(
      $.create_, token(/PARTITION/i), token(/SCHEME/i), field('name', $.id_)
      ,$.AS, token(/PARTITION/i), field('function', $.id_), optional($.all_), token(/TO/i), parens($.id_, repeat(seq(COMMA, $.id_)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1063 (create_statistics)
    //CREATE STATISTICS s ON t (c1, c2) [WHERE ...] [WITH FULLSCAN | SAMPLE 50 PERCENT | NORECOMPUTE, ...]
    create_statistics: $ => prec.right(seq(
      $.create_, token(/STATISTICS/i), field('name', $.id_), $.on_, field('table', $.table_name), parens($.column_name_list)
      ,optional($.where_clause)
      ,optional(seq($.WITH, $.update_statistics_option, repeat(seq(COMMA, $.update_statistics_option))))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2192 (create_xml_schema_collection)
    create_xml_schema_collection: $ => seq(
      $.create_, token(/XML/i), token(/SCHEMA/i), token(/COLLECTION/i), field('name', $.full_table_name), $.AS, field('schema', $.expression)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2047 (create_security_policy, simplified)
    //CREATE SECURITY POLICY p ADD FILTER PREDICATE dbo.fn(col) ON dbo.t [, ADD BLOCK PREDICATE ...] [WITH (STATE = ON)]
    create_security_policy: $ => prec.right(seq(
      $.create_, token(/SECURITY/i), token(/POLICY/i), field('name', $.full_table_name)
      ,$.security_predicate, repeat(seq(COMMA, $.security_predicate))
      ,optional($.with_table_options)
      ,optional(seq($.not_, $.for_, token(/REPLICATION/i)))
    )),

    security_predicate: $ => prec.right(seq(
      $.add_, choice(token(/FILTER/i), token(/BLOCK/i)), token(/PREDICATE/i), field('predicate', $.function_call), $.on_, field('table', $.full_table_name)
      ,optional(choice(seq(token(/AFTER/i), choice(token(/INSERT/i), token(/UPDATE/i))), seq(token(/BEFORE/i), choice(token(/UPDATE/i), token(/DELETE/i)))))
    )),

    _signed_decimal: $ => seq(optional(choice(token('-'), token('+'))), $.decimal_),

    //RESTART [WITH n]: the WITH belongs to RESTART, not to a CTE that starts the next statement
    //(outside the repeat, where tree-sitter would end the repetition instead)
    _sequence_restart: $ => prec.right(seq(token(/RESTART/i), optional(seq($.WITH, $._signed_decimal)))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2177 (create_synonym)
    //CREATE SYNONYM s FOR server.db.schema.object
    create_synonym: $ => seq(
      $.create_, token(/SYNONYM/i), field('name', $.full_table_name), $.for_, field('target', $.full_table_name)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2129 (create_sequence / alter_sequence)
    //CREATE SEQUENCE s [AS int] START WITH 1 INCREMENT BY 1 [MINVALUE n | NO MINVALUE] [CYCLE] [CACHE n] ...
    create_sequence: $ => prec.right(seq(
      choice($.create_, $.alter_), token(/SEQUENCE/i), field('name', $.full_table_name)
      ,repeat(choice(
        seq($.AS, field('type', $.data_type))
        ,seq(token(/START/i), $.WITH, $._signed_decimal)
        ,$._sequence_restart
        ,seq(token(/INCREMENT/i), $.by_, $._signed_decimal)
        ,seq(choice(token(/MINVALUE/i), token(/MAXVALUE/i)), $._signed_decimal)
        ,seq(token(/NO/i), choice(token(/MINVALUE/i), token(/MAXVALUE/i), token(/CYCLE/i), token(/CACHE/i)))
        ,token(/CYCLE/i)
        ,seq(token(/CACHE/i), optional($.decimal_))
      ))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2216 (create_type, simplified)
    //CREATE TYPE t FROM varchar(11) NOT NULL, CREATE TYPE t AS TABLE (columns and constraints)
    create_type: $ => prec.right(seq(
      $.create_, token(/TYPE/i), field('name', $.table_name)
      ,choice(
        seq($.from_, field('type', $.data_type), optional(seq(optional($.not_), $.null_)))
        ,seq($.AS, $.table_, parens($.column_def_table_constraints), optional($.with_table_options))
      )
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L548 (create_assembly, simplified)
    //CREATE ASSEMBLY a [AUTHORIZATION o] FROM {'file' | 0x...} [WITH PERMISSION_SET = SAFE]
    create_assembly: $ => prec.right(seq(
      $.create_, token(/ASSEMBLY/i), field('name', $.id_)
      ,optional(seq(token(/AUTHORIZATION/i), field('owner', $.id_)))
      ,$.from_, field('source', choice($.string_lit, $.binary, $.LOCAL_ID_))
      ,optional($.assembly_permission_set)
    )),

    //ALTER ASSEMBLY a WITH PERMISSION_SET = EXTERNAL_ACCESS
    alter_assembly: $ => seq($.alter_, token(/ASSEMBLY/i), field('name', $.id_), $.assembly_permission_set),

    assembly_permission_set: $ => seq($.WITH, token(/PERMISSION_SET/i), token('='), field('value', $.id_)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1937 (alter_index, simplified)
    //ALTER INDEX ix ON t REBUILD WITH (ONLINE = ON), ALTER INDEX ALL ON t REORGANIZE, ALTER INDEX ix ON t DISABLE
    alter_index: $ => prec.right(seq(
      $.alter_, $.index_, field('name', choice($.id_, $.all_)), $.on_, field('table', $.full_table_name)
      ,choice(
        seq(token(/REBUILD/i), optional(seq(token(/PARTITION/i), token('='), choice($.all_, $.decimal_))), optional($.with_table_options))
        ,seq(token(/REORGANIZE/i), optional($.with_table_options))
        ,token(/DISABLE/i)
        ,seq($.set_, parens($.index_option, repeat(seq(COMMA, $.index_option))))
      )
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2296 (simplified options)
    //UPDATE STATISTICS t [ix | (ix1, ix2)] [WITH FULLSCAN | SAMPLE 50 PERCENT | NORECOMPUTE, ...]
    update_statistics: $ => prec.right(seq(
      token(/UPDATE/i), token(/STATISTICS/i), field('table', $.full_table_name)
      ,optional(choice(field('statistics', $.id_), parens(field('statistics', $.id_), repeat(seq(COMMA, field('statistics', $.id_))))))
      ,optional(seq($.WITH, $.update_statistics_option, repeat(seq(COMMA, $.update_statistics_option))))
    )),

    update_statistics_option: $ => prec.right(choice(
      $.all_
      ,seq(field('name', $.id_), optional(choice(
        seq(token('='), field('value', choice($.constant, $.on_, $.off_)))
        ,seq(field('value', $.constant), optional(choice($.percent_, token(/ROWS/i))))
      )))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2935 (simplified: no partitions)
    truncate_table: $ => seq($.truncate_, $.table_, field('name', $.full_table_name)),

    //https://learn.microsoft.com/en-us/sql/t-sql/statements/alter-database-transact-sql-set-options (SET, MODIFY NAME, COLLATE)
    alter_database: $ => prec.right(seq(
      $.alter_, $.database_, field('database', choice($.id_, token(/CURRENT/i)))
      ,choice(
        seq($.set_, $.database_option, repeat(seq(COMMA, $.database_option))
          ,optional(seq($.WITH, choice(seq(token(/ROLLBACK/i), choice(token(/IMMEDIATE/i), seq(token(/AFTER/i), $.decimal_, optional(token(/SECONDS/i))))), token(/NO_WAIT/i)))))
        ,seq(token(/MODIFY/i), token(/NAME/i), token('='), field('new_name', $.id_))
        //Azure SQL: MODIFY (SERVICE_OBJECTIVE = 'DW1000', EDITION = 'Premium', MAXSIZE = 250 GB)
        ,seq(token(/MODIFY/i), parens($.database_option, repeat(seq(COMMA, $.database_option))))
        ,$.collation_
        //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1118 (add_or_modify_files)
        ,seq(token(/MODIFY/i), token(/FILE/i), $.file_spec)
        ,seq(token(/ADD/i), optional(token(/LOG/i)), token(/FILE/i), $.file_spec, repeat(seq(COMMA, $.file_spec))
          ,optional(seq(token(/TO/i), token(/FILEGROUP/i), field('filegroup', $.id_))))
        ,seq(token(/REMOVE/i), token(/FILE/i), field('file', $.id_))
        ,seq(choice(token(/ADD/i), token(/REMOVE/i)), token(/FILEGROUP/i), field('filegroup', $.id_))
        //MODIFY FILEGROUP fg READ_ONLY | DEFAULT | AUTOGROW_ALL_FILES | NAME = fg2
        ,seq(token(/MODIFY/i), token(/FILEGROUP/i), field('filegroup', $.id_), choice($.default, $.id_, seq(token(/NAME/i), token('='), field('new_name', $.id_))))
      )
    )),

    //COMPATIBILITY_LEVEL = 150, READ_COMMITTED_SNAPSHOT OFF, RECOVERY SIMPLE, SINGLE_USER, QUERY_STORE = ON (OPERATION_MODE = READ_WRITE)
    database_option: $ => prec.right(seq(
      field('name', $.id_)
      ,optional(seq(optional(token('=')), field('value', choice($.on_, $.off_, $.id_, $.constant))))
      //TARGET_RECOVERY_TIME = 60 SECONDS
      ,optional(choice(token(/SECONDS/i), token(/MINUTES/i), token(/HOURS/i), token(/DAYS/i)))
      //QUERY_STORE CLEAR ALL
      ,optional($.all_)
      //QUERY_STORE = ON (OPERATION_MODE = READ_WRITE), CLEANUP_POLICY = (STALE_QUERY_THRESHOLD_DAYS = 30)
      ,optional(seq(optional(token('=')), parens($.database_option, repeat(seq(COMMA, $.database_option)))))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L327
    cfl_statement: $ => choice(
      $.block_statement
      ,$.if_statement
      ,$.while_statement
      ,$.break_statement
      ,$.continue_statement
      ,$.return_statement
      ,$.try_catch_statement
      ,$.print_statement
      ,$.throw_statement
      ,$.raiserror_statement
      ,$.goto_statement
      ,$.waitfor_statement
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3349 (simplified: no RECEIVE)
    //WAITFOR DELAY '00:00:05', WAITFOR TIME @at
    waitfor_statement: $ => seq(token(/WAITFOR/i), choice(token(/DELAY/i), $.time_), field('time', $.expression)),

    //
    // CONTROL FLOW
    //

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L339
    block_statement: $ => seq(
      $.begin_
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5040 (natively compiled: BEGIN ATOMIC WITH
      //(TRANSACTION ISOLATION LEVEL = SNAPSHOT, LANGUAGE = N'us_english'))
      ,optional(seq(token(/ATOMIC/i), $.WITH, parens($._atomic_option, repeat(seq(COMMA, $._atomic_option)))))
      ,repeat($.sql_clauses), $.end_
    ),

    _atomic_option: $ => choice(
      seq($.transaction_, token(/ISOLATION/i), token(/LEVEL/i), token('='), field('isolation_level', $.id_))
      ,$.index_option
    ),

    begin_: $ => token(/BEGIN/i),
    end_: $ => token(/END/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L344
    if_statement: $ => prec.right(seq(
      $.if_, $.search_condition, $.sql_clauses, optional(seq($.else_, $.sql_clauses))
    )),

    else_: $ => token(/ELSE/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L365
    while_statement: $ => seq(token(/WHILE/i), $.search_condition, $.sql_clauses),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L349
    goto_statement: $ => choice(
      seq(token(/GOTO/i), field('label', $.id_))
      //a label (`Cleanup:`) is one token, so that an identifier never starts a statement
      ,field('label', alias(token(seq(ID_PATTERN, ':')), $.label))
    ),

    break_statement: $ => token(/BREAK/i),
    continue_statement: $ => token(/CONTINUE/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L355
    //`RETURN (1)`, `RETURN (SELECT ...)`: the parenthesized expression is the value returned
    return_statement: $ => prec.right(seq(token(/RETURN/i), optional($.expression))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L361
    // Fork change (fork.24): the field is on each statement, not on the hidden repeat (same
    // tree and node types); a query `try_block: (_)` then matches every statement (runtimes
    // before tree-sitter#6042 stop at the first). Same for `groupBys` and the `body` of
    // `create_procedure` and `create_trigger`.
    try_catch_statement: $ => seq(
      $.begin_try_, repeat(field('try_block', $.sql_clauses)), $.end_try_
      ,$.begin_catch_, repeat(field('catch_block', $.sql_clauses)), $.end_catch_
    ),

    begin_try_: $ => seq($.begin_, $.try_),
    end_try_: $ => seq($.end_, $.try_),
    begin_catch_: $ => seq($.begin_, $.catch_),
    end_catch_: $ => seq($.end_, $.catch_),
    try_: $ => token(/TRY/i),
    catch_: $ => token(/CATCH/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L351
    print_statement: $ => seq(token(/PRINT/i), $.expression),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L297
    throw_statement: $ => prec.left(seq(
      token(/THROW/i)
      ,optional(seq(
        field('error_number', choice($.decimal_, $.LOCAL_ID_))
        ,COMMA, field('message', choice($.string_lit, $.LOCAL_ID_))
        ,COMMA, field('state', choice($.decimal_, $.LOCAL_ID_))))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L307
    raiserror_statement: $ => prec.right(seq(
      token(/RAISERROR/i)
      ,parens(
        field('msg', choice($.decimal_, $.string_lit, $.LOCAL_ID_))
        ,COMMA, field('severity', $.expression)
        ,COMMA, field('state', $.expression)
        ,repeat(seq(COMMA, $.expression)))
      //WITH LOG, NOWAIT, SETERROR
      ,optional(seq($.WITH, $.id_, repeat(seq(COMMA, $.id_))))
    )),

    //
    // VARIABLES / SESSION
    //

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2493
    declare_statement: $ => choice(
      seq($.declare_, $.declare_local, repeat(seq(COMMA, $.declare_local)))
      ,$.declare_cursor
      ,seq($.declare_, $.LOCAL_ID_, optional($.as), $.table_, parens($.column_def_table_constraints))
    ),

    declare_: $ => token(/DECLARE/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2512
    declare_cursor: $ => seq(
      $.declare_, field('name', $.cursor_name)
      ,optional(choice(token(/INSENSITIVE/i), token(/SEMI_SENSITIVE/i))), optional(token(/SCROLL/i))
      ,$.cursor_
      ,repeat($.cursor_option)
      //DECLARE @c CURSOR declares a cursor variable
      ,optional(seq($.for_, $.select_statement_standalone))
    ),

    cursor_name: $ => choice($.id_, $.LOCAL_ID_),
    cursor_: $ => token(/CURSOR/i),
    for_: $ => token(/FOR/i),

    cursor_option: $ => choice(
      token(/LOCAL/i), token(/GLOBAL/i), token(/FORWARD_ONLY/i), token(/SCROLL/i), token(/STATIC/i), token(/KEYSET/i)
      ,token(/DYNAMIC/i), token(/FAST_FORWARD/i), token(/READ_ONLY/i), token(/SCROLL_LOCKS/i), token(/OPTIMISTIC/i), token(/TYPE_WARNING/i)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2541
    cursor_statement: $ => choice(
      seq(token(/OPEN/i), optional(token(/GLOBAL/i)), field('cursor', $.cursor_name))
      ,seq(token(/CLOSE/i), optional(token(/GLOBAL/i)), field('cursor', $.cursor_name))
      ,seq(token(/DEALLOCATE/i), optional(token(/GLOBAL/i)), optional($.cursor_), field('cursor', $.cursor_name))
      ,$.fetch_cursor
    ),

    fetch_cursor: $ => seq(
      token(/FETCH/i)
      ,optional(seq(optional(choice(token(/NEXT/i), token(/PRIOR/i), token(/FIRST/i), token(/LAST/i), seq(choice(token(/ABSOLUTE/i), token(/RELATIVE/i)), $.expression))), $.from_))
      ,optional(token(/GLOBAL/i)), field('cursor', $.cursor_name)
      ,optional(seq($.into_, $.LOCAL_ID_, repeat(seq(COMMA, $.LOCAL_ID_))))
    ),
    table_: $ => token(/TABLE/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4930
    declare_local: $ => choice(
      seq(
        field('name', $.LOCAL_ID_)
        ,optional($.as)
        ,field('type', $.data_type)
        ,optional(seq(token('='), field('value', $.expression)))
      )
      //DECLARE @c CURSOR, @n INT: a cursor variable in a list (alone, it stays a declare_cursor)
      ,prec.dynamic(-1, seq(field('name', $.LOCAL_ID_), optional($.as), field('type', $.cursor_)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L371
    set_statement: $ => choice(
      seq($.set_, $.LOCAL_ID_, choice(token('='), $.assignment_operator), $.expression)
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4863 (a cursor variable)
      ,seq($.set_, $.LOCAL_ID_, token('='), $.cursor_, repeat($.cursor_option), $.for_, $.select_statement_standalone)
      ,seq($.set_, $.set_special)
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4859: SET @doc.modify('...')
      ,seq($.set_, $.LOCAL_ID_, DOT, field('method', $.id_), parens($.expression_list_))
    ),

    set_: $ => token(/SET/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4869 (simplified)
    set_special: $ => choice(
      seq(field('option', $.id_), repeat(seq(COMMA, $.id_)), choice($.on_, $.off_))
      ,seq($.identity_insert_, field('table', $.table_name), choice($.on_, $.off_))
      //SET STATISTICS { IO | PROFILE | TIME | XML } { ON | OFF }
      ,seq(token(/STATISTICS/i), field('option', $._statistics_option), repeat(seq(COMMA, $._statistics_option)), choice($.on_, $.off_))
      //SET DATEFORMAT dmy, SET LOCK_TIMEOUT 1000, SET DEADLOCK_PRIORITY @p
      ,seq(field('option', $.id_), choice($.id_, $.constant, $.LOCAL_ID_))
      ,seq($.transaction_, token(/ISOLATION/i), token(/LEVEL/i)
        ,choice(
          seq(token(/READ/i), choice(token(/UNCOMMITTED/i), token(/COMMITTED/i)))
          ,seq(token(/REPEATABLE/i), token(/READ/i))
          ,token(/SNAPSHOT/i)
          ,token(/SERIALIZABLE/i)))
    ),

    _statistics_option: $ => choice(token(/IO/i), token(/PROFILE/i), token(/TIME/i), token(/XML/i)),

    on_: $ => token(/ON/i),
    off_: $ => token(/OFF/i),
    identity_insert_: $ => token(prec(1, /IDENTITY_INSERT/i)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L389 (simplified)
    transaction_statement: $ => prec.right(choice(
      seq($.begin_, $.transaction_, optional(field('name', choice($.id_, $.LOCAL_ID_))))
      ,seq($.commit_, optional($.transaction_), optional(field('name', choice($.id_, $.LOCAL_ID_))))
      ,seq($.rollback_, optional($.transaction_), optional(field('name', choice($.id_, $.LOCAL_ID_))))
      ,seq($.save_, $.transaction_, field('name', choice($.id_, $.LOCAL_ID_)))
    )),

    transaction_: $ => token(/TRAN(SACTION)?/i),
    commit_: $ => token(/COMMIT/i),
    rollback_: $ => token(/ROLLBACK/i),
    save_: $ => token(/SAVE/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L406
    use_statement: $ => seq(token(/USE/i), field('database', $.id_)),

    // https://msdn.microsoft.com/en-us/library/ms188332.aspx
    // https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3141
    execute_statement: $ => prec.left(seq($.execute, $.execute_body, optional(SEMI))),

    execute: $ => token(/EXEC(UTE)?/i),

    // https://learn.microsoft.com/en-us/sql/t-sql/language-elements/execute-transact-sql?view=sql-server-ver15
    execute_body: $ => prec.right(choice(
      seq(optional(seq(field('return_status',$.LOCAL_ID_), token(/=/)))
        , choice($.func_proc_name_server_database_schema, $.execute_var_string)
        , optional($.execute_statement_arg)
        , optional(seq($.WITH, $.execute_option, repeat(seq(token(','), $.execute_option)))))
      //TODO execute_option https://learn.microsoft.com/en-us/sql/t-sql/language-elements/execute-transact-sql?view=sql-server-ver15

      ,seq(parens(seq($.execute_var_string, repeat(seq(token(','), $.execute_var_string))))
        ,optional(seq($.AS, choice($.LOGIN,$.USER), token('='), $.string_lit))
        ,optional(seq($.AT_KEYWORD, field('linkedServer', $.id_))))
      //TODO AT_DATA_SOURCE https://learn.microsoft.com/en-us/sql/t-sql/language-elements/execute-transact-sql?view=sql-server-ver16&redirectedfrom=MSDN#:~:text=AT%20DATA_SOURCE%20data_source_name%20Applies%20to%3A%20SQL%20Server%202019%20(15.x)%20and%20later
    )),

    WITH: $ => token(/WITH/i),

    execute_option: $ => choice(
      $.RECOMPILE
      ,seq($.RESULT_SETS, choice($.NONE, $.UNDEFINED))
      //TODO Result Sets Definition
      // https://learn.microsoft.com/en-us/sql/t-sql/language-elements/execute-transact-sql?view=sql-server-ver15
    ),

    RESULT_SETS: $ => seq(token(/RESULT/i), token(/SETS/i)),
    NONE: $ => token(/NONE/i),
    UNDEFINED: $ => token(/UNDEFINED/i),

    RECOMPILE: $ => token(/RECOMPILE/i),

    AS: $ => token(/AS/i),
    LOGIN: $ => token(/LOGIN/i),
    USER: $ => token(/USER/i),
    AT_KEYWORD: $ => token(/AT/i),

    // https://learn.microsoft.com/en-us/sql/t-sql/language-elements/execute-transact-sql?view=sql-server-ver15
    // https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3175-L3178
    execute_var_string: $ => choice(
      seq($.LOCAL_ID_, optional(seq($.PLUS, $.LOCAL_ID_, optional(seq($.PLUS, $.execute_var_string)))))
      ,seq($.string_lit, optional(seq($.PLUS, $.LOCAL_ID_, optional(seq($.PLUS, $.execute_var_string)))))
      //fork: two strings, or a variable and a string, in a row: EXEC('CREATE ' + 'VIEW ...'), EXEC(@a + 'x')
      ,seq($.string_lit, $.PLUS, $.string_lit, optional(seq($.PLUS, $.execute_var_string)))
      ,seq($.LOCAL_ID_, $.PLUS, $.string_lit, optional(seq($.PLUS, $.execute_var_string)))
    ),

    string_lit: $ => token(seq(
      optional('N')
      ,"'" //Opening Single Quote
      ,repeat(choice(
        /[^']/,               // Any character except a single quote
        "''"                  // Escaped single quote (two single quotes)
      ))
      ,"'" //Closing Single Quote

    )),


    PLUS: $ => token(/\+/),

    dml_clause: $ => choice(
      $.select_statement_standalone
      ,$.insert_statement
      ,$.update_statement
      ,$.delete_statement
      ,$.merge_statement
      //TODO https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L63-L70
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2183
    select_statement_standalone: $ => seq(
      optional($.with_expression)
      ,$.select_statement
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3960
    with_expression: $ => seq(
      $.WITH
      ,choice(
        seq($.xml_namespaces, repeat(seq(COMMA, $.common_table_expression)))
        ,seq($.common_table_expression, repeat(seq(COMMA, $.common_table_expression)))
      )
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4000 (XMLNAMESPACES)
    xml_namespaces: $ => seq(token(/XMLNAMESPACES/i), parens($.xml_namespace_declaration, repeat(seq(COMMA, $.xml_namespace_declaration)))),

    xml_namespace_declaration: $ => choice(
      seq(field('uri', $.string_lit), $.AS, field('prefix', $.id_))
      ,seq($.default, field('uri', $.string_lit))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3964
    common_table_expression: $ => seq(
      field('name', $.id_)
      ,optional(parens($.column_name_list))
      ,$.AS
      ,parens($.select_statement)
    ),

    column_name_list: $ => seq($.id_, repeat(seq(COMMA, $.id_))),

    select_statement: $ => prec.right(seq(
      $.query_expression
      ,optional(seq($.order_by_clause, optional($.offset_clause)))
      ,optional($.for_clause)
      ,optional($.option_clause)
      ,optional(SEMI)
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4082
    //PATH ( is the element name, never a following statement
    for_clause: $ => prec.right(seq($.for_, choice(
      token(/BROWSE/i)
      ,seq(token(/XML/i), choice(
        seq(token(/RAW/i), optional(parens($.constant)))
        ,token(/AUTO/i)
        ,token(/EXPLICIT/i)
        ,seq(token(/PATH/i), optional(parens($.constant)))
      ), repeat($.xml_directive))
      ,seq(token(/JSON/i), choice(token(/AUTO/i), token(/PATH/i)), repeat($.json_directive))
      //the select of a cursor: FOR READ ONLY, FOR UPDATE [OF columns]
      ,seq(token(/READ/i), token(/ONLY/i))
      ,seq(token(/UPDATE/i), optional(seq(token(/OF/i), $.column_name_list)))
    ))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4103
    xml_directive: $ => prec.right(seq(COMMA, choice(
      seq(token(/BINARY/i), token(/BASE64/i))
      ,token(/TYPE/i)
      ,seq(token(/ROOT/i), optional(parens($.constant)))
      ,token(/XMLDATA/i)
      ,seq(token(/XMLSCHEMA/i), optional(parens($.constant)))
      ,seq(token(/ELEMENTS/i), optional(choice(token(/XSINIL/i), token(/ABSENT/i))))
    ))),

    json_directive: $ => prec.right(seq(COMMA, choice(
      seq(token(/ROOT/i), optional(parens($.constant)))
      ,token(/INCLUDE_NULL_VALUES/i)
      ,token(/WITHOUT_ARRAY_WRAPPER/i)
    ))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4113
    option_clause: $ => seq(token(/OPTION/i), parens($.query_hint, repeat(seq(COMMA, $.query_hint)))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4118 (`option`)
    query_hint: $ => choice(
      seq(choice(token(/FAST/i), token(/MAXDOP/i), token(/MAXRECURSION/i), token(/QUERYTRACEON/i)), $.decimal_)
      ,seq(choice(token(/HASH/i), token(/ORDER/i)), token(/GROUP/i))
      ,seq(choice(token(/MERGE/i), token(/HASH/i), token(/CONCAT/i)), token(/UNION/i))
      ,seq(choice(token(/LOOP/i), token(/MERGE/i), token(/HASH/i)), token(/JOIN/i))
      ,seq(token(/EXPAND/i), token(/VIEWS/i))
      ,seq(token(/FORCE/i), token(/ORDER/i))
      ,token(/IGNORE_NONCLUSTERED_COLUMNSTORE_INDEX/i)
      ,seq(choice(token(/KEEP/i), token(/KEEPFIXED/i), token(/ROBUST/i)), token(/PLAN/i))
      ,seq(token(/OPTIMIZE/i), $.for_, choice(
        token(/UNKNOWN/i)
        ,parens($.optimize_for_arg, repeat(seq(COMMA, $.optimize_for_arg)))
      ))
      ,seq(token(/PARAMETERIZATION/i), choice(token(/SIMPLE/i), token(/FORCED/i)))
      ,token(/RECOMPILE/i)
      ,seq(token(/USE/i), token(/PLAN/i), $.constant)
      ,seq(token(/USE/i), token(/HINT/i), parens($.constant, repeat(seq(COMMA, $.constant))))
      ,seq(choice(token(/MAX_GRANT_PERCENT/i), token(/MIN_GRANT_PERCENT/i), token(/LABEL/i)), token('='), $.constant)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4140
    optimize_for_arg: $ => seq($.LOCAL_ID_, choice(token(/UNKNOWN/i), seq(token('='), choice($.constant, $.null_)))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3999
    query_expression: $ => prec.right(seq(
      choice($.query_specification, parens($.query_expression))
      ,repeat($.sql_union)
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4004
    sql_union: $ => seq(
      choice(
        seq($.union_, optional($.all_))
        ,$.except_
        ,$.intersect_
      )
      ,choice($.query_specification, parens($.query_expression))
    ),

    union_: $ => token(/UNION/i),
    all_: $ => token(/ALL/i),
    except_: $ => token(/EXCEPT/i),
    intersect_: $ => token(/INTERSECT/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4010-L4023
    query_specification: $ => prec.right(seq(
      $.select
      ,optional(choice($.all_, $.distinct_))
      ,optional($.top_clause)
      ,$.select_list
      ,optional(seq($.into_, field('into_table', $.full_table_name)))
      ,optional(seq($.from_, $.table_sources))
      ,optional($.where_clause)
      ,optional($.groupby)
      ,optional($.having_clause)
    )),

    distinct_: $ => token(/DISTINCT/i),
    into_: $ => token(/INTO/i),
    from_: $ => token(/FROM/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4054
    top_clause: $ => seq(
      token(/TOP/i)
      ,choice(parens($.expression), $.decimal_, $.subquery)
      ,optional($.percent_)
      ,optional(seq($.WITH, $.ties_))
    ),

    percent_: $ => token(/PERCENT/i),
    ties_: $ => token(/TIES/i),

    where_clause: $ => seq(token(/WHERE/i), field('condition', $.search_condition)),

    having_clause: $ => seq(token(/HAVING/i), field('condition', $.search_condition)),

    //
    // INSERT / UPDATE / DELETE / MERGE
    //

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2020
    //WITH common_table_expression [,...n] may precede INSERT, UPDATE, DELETE and MERGE
    //(the statement itself is a hidden rule, so its states are shared with and without a WITH)
    insert_statement: $ => seq(optional($.with_expression), $._insert_statement),

    _insert_statement: $ => seq(
      token(/INSERT/i)
      ,optional($.into_)
      ,field('target', choice($.full_table_name, $.LOCAL_ID_))
      ,optional($.with_table_hints)
      ,optional(parens($.column_name_list))
      ,optional($.output_clause)
      ,$.insert_statement_value
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2032
    insert_statement_value: $ => choice(
      $.table_value_constructor
      ,$.select_statement_standalone
      ,$.execute_statement
      ,seq($.default, token(/VALUES/i))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3993
    table_value_constructor: $ => seq(
      token(/VALUES/i)
      ,parens($.expression_list_)
      ,repeat(seq(COMMA, parens($.expression_list_)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2273
    update_statement: $ => seq(optional($.with_expression), $._update_statement),

    _update_statement: $ => seq(
      token(/UPDATE/i)
      ,optional($.top_clause)
      ,field('target', choice($.full_table_name, $.LOCAL_ID_))
      ,optional($.with_table_hints)
      ,$.set_, $.update_elem, repeat(seq(COMMA, $.update_elem))
      ,optional($.output_clause)
      ,optional(seq($.from_, $.table_sources))
      ,optional(choice($.where_clause, $.where_current_of))
      ,optional($.option_clause)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2288
    update_elem: $ => choice(
      seq(
        field('column', choice($.full_column_name, $.LOCAL_ID_))
        ,choice(token('='), $.assignment_operator)
        ,field('value', $.expression)
      )
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2193: SET doc.modify('...')
      //(the arguments are the value applied to the column)
      ,seq(field('column', $.id_), DOT, field('method', $.id_), parens(field('value', $.expression_list_)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1901
    delete_statement: $ => seq(optional($.with_expression), $._delete_statement),

    //`DELETE t WITH (TABLOCKX)`: the hints, not a CTE that starts the next statement
    _delete_statement: $ => prec.right(seq(
      token(/DELETE/i)
      ,optional($.top_clause)
      ,optional($.from_)
      ,field('target', choice($.full_table_name, $.LOCAL_ID_))
      ,optional($.as_table_alias)
      ,optional($.with_table_hints)
      ,optional($.output_clause)
      ,optional(seq($.from_, $.table_sources))
      ,optional(choice($.where_clause, $.where_current_of))
      ,optional($.option_clause)
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2259 (WHERE CURRENT OF [GLOBAL] cursor)
    where_current_of: $ => seq(token(/WHERE/i), token(/CURRENT/i), token(/OF/i), optional(token(/GLOBAL/i)), field('cursor', $.cursor_name)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2128
    //OUTPUT inserted.id, deleted.* INTO @changes (id, name)
    output_clause: $ => prec.right(seq(
      $.OUTPUT, $.output_dml_list_elem, repeat(seq(COMMA, $.output_dml_list_elem))
      ,optional(seq($.into_, field('into_table', choice($.LOCAL_ID_, $.table_name)), optional(parens($.column_name_list))))
    )),

    //(simplified: columns of inserted/deleted, not arbitrary expressions)
    output_dml_list_elem: $ => choice(
      seq(optional(seq(field('table', $.id_), DOT)), $.asterisk)
      ,prec.right(seq(field('column', $.full_column_name), optional($.as_column_alias)))
      ,prec.right(seq(field('variable', $.LOCAL_ID_), optional($.as_column_alias)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2065 (simplified: no output clause / hints)
    merge_statement: $ => seq(optional($.with_expression), $._merge_statement),

    _merge_statement: $ => seq(
      token(/MERGE/i)
      ,optional($.top_clause)
      ,optional($.into_)
      ,field('target', choice($.full_table_name, $.LOCAL_ID_))
      ,optional($.as_table_alias)
      ,$.using_, field('source', $.table_source)
      ,$.on_, $.search_condition
      ,repeat1($.when_match)
      ,optional($.output_clause)
      ,optional($.option_clause)
    ),

    using_: $ => token(/USING/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2078-L2087
    when_match: $ => choice(
      seq($.when_, $.matched_, optional(seq($.and_, $.search_condition)), $.then_, $.merge_matched)
      ,seq($.when_, $.not_, $.matched_, optional(seq($.by_, $.target_)), optional(seq($.and_, $.search_condition)), $.then_, $.merge_not_matched)
      ,seq($.when_, $.not_, $.matched_, $.by_, $.source_, optional(seq($.and_, $.search_condition)), $.then_, $.merge_matched)
    ),

    when_: $ => token(/WHEN/i),
    matched_: $ => token(/MATCHED/i),
    then_: $ => token(/THEN/i),
    by_: $ => token(/BY/i),
    target_: $ => token(/TARGET/i),
    source_: $ => token(/SOURCE/i),
    and_: $ => token(/AND/i),
    not_: $ => token(/NOT/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2091
    merge_matched: $ => choice(
      seq(token(/UPDATE/i), $.set_, $.update_elem, repeat(seq(COMMA, $.update_elem)))
      ,token(/DELETE/i)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2097
    merge_not_matched: $ => seq(
      token(/INSERT/i)
      ,optional(parens($.column_name_list))
      ,choice($.table_value_constructor, seq($.default, token(/VALUES/i)))
    ),

    select: $ => token(/SELECT/i),
    //https://learn.microsoft.com/en-us/sql/t-sql/queries/select-clause-transact-sql?view=sql-server-ver16&redirectedfrom=MSDN
    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4119
    select_list: $ => seq($.select_list_elem, repeat(seq(token(','), $.select_list_elem))),

    //TODO REDO THIS ONE
    select_list_elem: $ => choice(
      seq(optional(seq(field('table', $.id_), DOT)), $.asterisk)
      ,$.udt_elem
      ,seq($.LOCAL_ID_, choice($.assignment_operator, token('=')), $.expression)
      ,$.expression_elem
      //TODO https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4143-L4148
    ),

    //TODO
    groupby: $ => seq($.groupby_, choice(
      seq(field('groupBys', $.group_by_item), repeat(field('groupBys', seq(token(','), $.group_by_item))))
    )),

    //TODO
    group_by_item: $ => choice(
      $.expression
    ),

    //any whitespace between the words: `GROUP  BY`, `GROUP\n  BY`
    groupby_: $ => token(/GROUP\s+BY/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L6294
    assignment_operator: $ => choice(
       token('+=')
      ,token('-=')
      ,token('*=')
      ,token('/=')
      ,token('%=')
      ,token('&=')
      ,token('^=')
      ,token('|=')
    ),

    asterisk: $ => token(/\*/),

    //https://learn.microsoft.com/en-us/sql/t-sql/queries/select-clause-transact-sql?view=sql-server-ver16
    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4133
    udt_elem: $ => prec.left(choice(
      //NOTE (fork): TSqlParser tries udt_elem first and falls back to expression_elem; both are
      //tried here too, so `dbo.f(1)` and `dbo.f(@a) + 1` are function calls in an expression
      prec.dynamic(1, seq($._udt_method, $.udt_method_arguments, optional($.as_column_alias)))

      ,prec.dynamic(1, prec.right(seq(field('udt_column_name', $.id_), DOUBLE_COLON, field('non_static_attr',$.id_)
        ,optional($.udt_method_arguments)
        ,optional($.as_column_alias))))
    )),

    _udt_method: $ => seq(field('udt_column_name', $.id_), DOT, field('non_static_attr',$.id_)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4123
    udt_method_arguments: $ => seq(
      parens($.execute_var_string, repeat(seq(token(','), $.execute_var_string)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4138
    expression_elem: $ => prec.right(choice(
      seq(field('leftAlias', $.column_alias), token(/=/), field('leftAssignment', $.expression))
      ,seq(field('expressionAs', $.expression), optional($.as_column_alias))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4910
    //like table aliases, never the keyword GO: `SELECT 1` then GO ends the batch
    as_column_alias: $ => seq(optional($.as), alias($._column_alias_name, $.column_alias)),

    _column_alias_name: $ => choice(alias($.table_alias, $.id_), $.string_lit),
    as: $ => token(/AS/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4990
    column_alias: $ => choice(
      $.id_
      ,$.string_lit
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4150-L4153
    table_sources: $ => seq(
      $.table_source, repeat(seq(COMMA, $.table_source))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4160C4-L4163
    table_source: $ => prec.left(seq($.table_source_item, repeat($.join_part))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4180 (simplified)
    table_source_item: $ => choice(
      prec.right(seq($.full_table_name, optional($.as_table_alias), optional($.with_table_hints)))
      ,prec.right(seq($.full_table_name, $.for_system_time, optional($.as_table_alias), optional($.with_table_hints)))
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4199 (deprecated_table_hint: no WITH)
      ,prec.right(seq($.full_table_name, $.as_table_alias, alias($._deprecated_table_hints, $.with_table_hints)))
      ,prec.right(seq($.LOCAL_ID_, optional($.as_table_alias)))
      ,prec.right(seq(field('derived_table', parens($.select_statement)), optional($.as_table_alias), optional(parens($.column_name_list))))
      ,prec.right(seq(field('derived_table', parens($.table_value_constructor)), optional($.as_table_alias), optional(parens($.column_name_list))))
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4276 (freetext_function):
      //FREETEXTTABLE(t, *, @q) AS f, CONTAINSTABLE(t, (c1, c2), 'x', LANGUAGE 1033, 10) AS c
      ,prec.right(seq(choice(token(/CONTAINSTABLE/i), token(/FREETEXTTABLE/i))
        ,parens(field('table', $.table_name), COMMA, $._fulltext_columns, COMMA, field('search', $.expression)
          ,optional(seq(COMMA, token(/LANGUAGE/i), $.expression)), optional(seq(COMMA, field('top_n', $.expression))))
        ,optional($.as_table_alias)))
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4212: FROM ::fn_virtualservernodes()
      ,prec.right(seq(DOUBLE_COLON, field('function', $.function_call), optional($.as_table_alias)))
      //table-valued function: FROM OPENJSON(@j), FROM dbo.fn(1) AS f
      ,prec.right(seq(field('function', $.function_call), optional($.as_table_alias), optional(parens($.column_name_list))))
      //OPENJSON(@j, '$.path') WITH (id int '$.id', doc nvarchar(max) AS JSON) AS j
      ,prec.right(seq(field('function', $.function_call), $.openjson_with, optional($.as_table_alias)))
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4207 (pivot_clause / unpivot_clause)
      ,prec.right(seq(field('source', $.table_source_item), choice($.pivot_clause, $.unpivot_clause), optional($.as_table_alias)))
      //CROSS APPLY @x.nodes('/r/i') AS t(c)
      ,prec.right(seq(field('function', alias($._xml_nodes_call, $.xml_method_call)), optional($.as_table_alias), optional(parens($.column_name_list))))
    ),

    _fulltext_columns: $ => choice($.asterisk, $.full_column_name, parens($.full_column_name, repeat(seq(COMMA, $.full_column_name)))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4236 (FOR SYSTEM_TIME, temporal tables);
    //one token, as FOR XML / FOR JSON may follow a table name too
    for_system_time: $ => seq(
      token(/FOR[ \t\r\n]+SYSTEM_TIME/i)
      ,choice(
        seq($.AS, token(/OF/i), $.expression)
        ,seq($.from_, $.expression, token(/TO/i), $.expression)
        ,seq($.between_, $.expression, $.and_, $.expression)
        ,seq(token(/CONTAINED/i), $.in_, parens($.expression, COMMA, $.expression))
        ,$.all_
      )
    ),

    //PIVOT (SUM(amount) FOR year IN ([2024], [2025]))
    pivot_clause: $ => seq(
      token(/PIVOT/i)
      ,parens(field('aggregate', $.function_call), $.for_, field('column', $.full_column_name), $.in_, parens($.column_name_list))
    ),

    //UNPIVOT (amount FOR year IN ([2024], [2025]))
    unpivot_clause: $ => seq(
      token(/UNPIVOT/i)
      ,parens(field('value', $.id_), $.for_, field('column', $.full_column_name), $.in_, parens($.column_name_list))
    ),

    _xml_nodes_call: $ => prec(1, seq(
      field('object', choice($.LOCAL_ID_, $.function_call)), DOT, field('method', token(/NODES/i)), parens(optional($.expression_list_))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4269 (openjson WITH json_declaration)
    openjson_with: $ => seq($.WITH, parens($.json_column_declaration, repeat(seq(COMMA, $.json_column_declaration)))),

    json_column_declaration: $ => seq(
      field('name', $.id_), field('type', $.data_type), optional(field('path', $.string_lit)), optional(seq($.AS, token(/JSON/i)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4914
    //NOTE: alias deliberately excludes $.keyword (GO) so batch separators are never taken as aliases
    as_table_alias: $ => seq(optional($.as), field('alias', alias($.table_alias, $.id_))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4919 (simplified)
    with_table_hints: $ => seq($.WITH, parens($._table_hint, repeat(seq(COMMA, $._table_hint)))),

    _deprecated_table_hints: $ => parens($._table_hint, repeat(seq(COMMA, $._table_hint))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4930 (simplified: other hints are a plain id_)
    _table_hint: $ => choice($.id_, $.index_hint),

    //WITH (INDEX = ix), WITH (INDEX(ix1, ix2), FORCESEEK)
    index_hint: $ => seq(alias($.index_, 'INDEX'), choice(
      seq(token('='), $._index_value)
      ,parens($._index_value, repeat(seq(COMMA, $._index_value)))
    )),

    _index_value: $ => choice($.id_, $.decimal_),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4227 (simplified: no nested parenthesized joins / APPLY / PIVOT)
    join_part: $ => choice($.join_on, $.cross_join, $.apply_),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4180 (apply_)
    apply_: $ => seq(choice($.cross_, $.outer_), token(/APPLY/i), field('source', $.table_source_item)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4234
    join_on: $ => seq(
      optional(seq(
        choice($.inner_, seq(choice($.left_, $.right_, $.full_), optional($.outer_)))
        //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4232 (join_hint)
        ,optional(field('hint', choice(token(/LOOP/i), token(/HASH/i), token(/MERGE/i), token(/REMOTE/i))))
      ))
      ,$.join_
      ,field('source', $.table_source_item)
      ,$.on_
      ,field('cond', $.search_condition)
    ),

    cross_join: $ => seq($.cross_, $.join_, field('source', $.table_source_item)),

    inner_: $ => token(/INNER/i),
    outer_: $ => token(/OUTER/i),
    full_: $ => token(/FULL/i),
    cross_: $ => token(/CROSS/i),
    join_: $ => token(/JOIN/i),

    //TODO CORPUS
    table_name: $ => prec.right(seq(
      optional(choice(
        //NOTE (fork): the dot before the table was missing (`db.dbo.t` never parsed); `db..t` uses the default schema
        seq(field('database', $.id_), DOT, optional(field('schema', $.id_)), DOT)
        ,seq(field('schema', $.id_), DOT)
      ))
      ,choice(
        field('table', $.id_)
        //TODO blocking_hiearchy
        //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5128
      )
    )),


    full_table_name: $ => prec.right(seq(
      optional(choice(
      //NOTE? whats this dotdot example https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5118
        seq(field('server', $.id_), DOT, field('database', $.id_), DOT, field('schema', $.id_), DOT)
        //`msdb..sysjobs` uses the default schema
        ,seq(field('database', $.id_), DOT, optional(field('schema', $.id_)), DOT)
        ,seq(field('schema', $.id_), DOT)
      ))
      ,field('table', $.id_)
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5155-L5160
    full_column_name: $ => prec.right(choice(
      field('column', $.id_)
      ,seq(field('tablename', $.id_), DOT, field('column', $.id_))
      ,seq(field('schema', $.id_), DOT, field('tablename', $.id_), DOT, field('column', $.id_))
      ,seq(field('database', $.id_), DOT, field('schema', $.id_), DOT, field('tablename', $.id_), DOT, field('column', $.id_))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3900-L3917
    expression: $ => choice(
      $.primitive_expression
      ,$.function_call
      ,$.full_column_name
      ,$.binary_expression
      ,$.unary_expression
      ,$.bracket_expression
      ,$.case_expression
      ,$.subquery
      //expression COLLATE collation_name
      ,$.collate_expression
      ,$.xml_method_call
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3910 (expression time_zone)
      ,prec.left(6, seq($.expression, $.time_zone))
    ),

    //AT TIME ZONE 'UTC'
    time_zone: $ => prec.left(6, seq(alias($.AT_KEYWORD, 'AT'), token(/TIME/i), token(/ZONE/i), $.expression)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3897 (expression '.' value_call | query_call | exist_call | modify_call)
    //`column.value(...)` is already a function_call with a qualified name; the dot after a
    //variable is its method call, never a following statement that starts with a dot
    xml_method_call: $ => prec(1, seq(
      field('object', choice($.LOCAL_ID_, $.function_call, $.subquery, $.bracket_expression))
      ,DOT
      ,field('method', choice(token(/VALUE/i), token(/QUERY/i), token(/EXIST/i), token(/MODIFY/i), token(/NODES/i)))
      ,parens(optional($.expression_list_))
    )),

    collate_expression: $ => prec.left(6, seq(field('expression', $.expression), $.collation_)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3906-L3909
    binary_expression: $ => choice(
      prec.left(4, seq(field('left', $.expression), field('op', choice(token('*'), token('/'), token('%'))), field('right', $.expression)))
      ,prec.left(3, seq(field('left', $.expression), field('op', choice(token('+'), token('-'), token('&'), token('^'), token('|'))), field('right', $.expression)))
    ),

    unary_expression: $ => prec(5, seq(field('op', choice(token('-'), token('+'), token('~'))), $.expression)),

    bracket_expression: $ => parens($.expression),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3942
    //`((SELECT 1) <> 2)` (a subquery operand) and `((SELECT 1) EXCEPT (SELECT 2))` (a parenthesized
    //query) start alike: both are tried, the token after the inner `)` decides
    subquery: $ => parens(alias($._subquery_select, $.select_statement)),

    _subquery_select: $ => seq(
      $.query_expression
      ,optional(seq($.order_by_clause, optional($.offset_clause)))
      ,optional($.for_clause)
      ,optional($.option_clause)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3947-L3956
    case_expression: $ => choice(
      seq($.case_, field('input', $.expression), repeat1($.switch_section), optional(seq($.else_, field('else', $.expression))), $.end_)
      ,seq($.case_, repeat1($.switch_search_condition_section), optional(seq($.else_, field('else', $.expression))), $.end_)
    ),

    case_: $ => token(/CASE/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4941
    switch_section: $ => seq($.when_, field('when', $.expression), $.then_, field('then', $.expression)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4945
    switch_search_condition_section: $ => seq($.when_, field('when', $.search_condition), $.then_, field('then', $.expression)),

    //
    // SEARCH CONDITIONS / PREDICATES
    //

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4025
    search_condition: $ => choice(
      prec.left(1, seq(field('left', $.search_condition), $.and_, field('right', $.search_condition)))
      ,prec.left(0, seq(field('left', $.search_condition), $.or_, field('right', $.search_condition)))
      ,prec.right(2, seq($.not_, $.search_condition))
      ,$.predicate
    ),

    or_: $ => token(/OR/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4032 (simplified: no freetext)
    predicate: $ => choice(
      seq($.exists_, parens($.select_statement))
      ,prec.left(3, seq($.expression, $.comparison_operator, $.expression))
      //Price > ALL (SELECT ...), x = ANY (SELECT ...)
      ,prec.left(3, seq($.expression, $.comparison_operator, choice($.all_, token(/SOME/i), token(/ANY/i)), parens($.select_statement)))
      ,prec.left(3, seq($.expression, optional($.not_), $.between_, $.expression, $.and_, $.expression))
      ,prec.left(3, seq($.expression, optional($.not_), $.in_, parens(choice($.select_statement, $.expression_list_))))
      ,prec.left(3, seq($.expression, optional($.not_), $.like_, $.expression, optional(seq($.escape_, $.expression))))
      ,prec.left(3, seq($.expression, $.is_, optional($.not_), $.null_))
      ,parens($.search_condition)
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4024 (freetext_predicate):
      //CONTAINS(col, 'x'), CONTAINS((c1, c2), 'x'), FREETEXT(*, @q, LANGUAGE 1033)
      ,seq(choice(token(/CONTAINS/i), token(/FREETEXT/i)), parens($._fulltext_columns, COMMA, field('search', $.expression), optional(seq(COMMA, token(/LANGUAGE/i), $.expression))))
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4041 (UPDATE '(' full_column_name ')' in a trigger)
      ,seq(token(/UPDATE/i), parens($.full_column_name))
    ),

    exists_: $ => token(/EXISTS/i),
    between_: $ => token(/BETWEEN/i),
    in_: $ => token(/IN/i),
    like_: $ => token(/LIKE/i),
    escape_: $ => token(/ESCAPE/i),
    is_: $ => token(/IS/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5310
    comparison_operator: $ => choice(
      token('='), token('>'), token('<'), token('<='), token('>=')
      ,token('<>'), token('!='), token('!<'), token('!>')
    ),

    //TODO CORPUS
    function_call: $ => choice(
      $.ranking_windowed_function
      ,$.aggregate_functions
      ,$.analytic_windowed_functions

      ,$.built_in_functions
      //TODO built_in_function ~~200 rules https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4291

      ,choice(
        seq($.scalar_function_name, parens(optional($.expression_list_)))
        ,seq(choice($.binary_checksum_, $.checksum_), parens(choice($.asterisk, $.expression_list_))) //TODO MOVE TO BUILTINS
      )

      ,$.partition_function
      //TODO https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4287
      ,$.hierarchyid_static_method
      ,$.static_method_call
      //TODO freetext_function
      ,$.odbc_scalar_functions
      ,$.bit_manipulation_functions
      ,$.collation_functions
      ,$.configuration_functions
      ,$.conversion_functions
    ),

    ...built_in_functions,
    ...odbc_scalar_functions,
    ...aggregate_window_functions,
    ...analytic_windowed_functions,
    ...bit_manipulation_functions,
    ...collation_functions,
    ...configuration_functions,
    ...conversion_functions,
    ...data_type,

    //https://learn.microsoft.com/en-us/sql/t-sql/data-types/hierarchyid-data-type-method-reference?view=sql-server-ver16
    hierarchyid_static_method: $ => choice(
      seq($.hierachyid_, DOUBLE_COLON, choice(
        seq($.getroot_, parens())
        ,seq($.parse_, parens(field('input',$.expression)))
        )
      )
      ,seq($.id_, DOT, choice(
        $.getlevel_
        ,$.tostring_
      ), parens())

      ,seq($.id_, DOT, choice(
        $.getancestor_
        ,$.is_descendant_of_
      ), parens($.expression))

      ,seq($.id_, DOT, choice(
        $.get_reparented_value_
        ,$.get_descendant_
      ), parens(seq($.expression, token(','), $.expression)))


    ),

    hierachyid_: $ => token(/HIERARCHYID/i),

    //fork: a static method of a CLR type: geography::Point(1, 2, 4326), dbo.RegEx::IsMatch(@s, @p)
    static_method_call: $ => seq(
      optional(seq(field('schema', $.id_), DOT)), field('type', $.id_)
      ,DOUBLE_COLON, field('method', $.id_), parens(optional($.expression_list_))
    ),

    get_descendant_: $ => token(/GetDescendant/i),
    get_reparented_value_: $ => token(/GetReparentedValue/i),
    getancestor_: $ => token(/GETANCESTOR/i),
    is_descendant_of_: $ => token(/IsDescendantOf/i),
    getlevel_: $ => token(/GETLEVEL/i),
    getroot_: $ => token(/GETROOT/i),
    tostring_: $ => token(/ToString/i),


    parse_: $ => token(/PARSE/i),

    // https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4298-L4300
    partition_function: $ => seq(
      optional(seq(field('database', $.id_), DOT)), $.dollar_partition_, DOT, field('func_name', $.id_), parens($.expression)
    ),

    dollar_partition_: $ => token(/\$PARTITION/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5198
    scalar_function_name: $ => choice(
      $.func_proc_name_database_schema
      ,$.right_
      ,$.left_
    ),

    right_: $ => token(/RIGHT/i),
    left_: $ => token(/LEFT/i),
    binary_checksum_: $ => token(/BINARY_CHECKSUM/i),
    checksum_: $ => token(/CHECKSUM/i),

    local_id_: $ => LOCAL_ID,
    seperator: $ => choice(
      $.local_id_
      ,$.string_lit
    ),
    //https://msdn.microsoft.com/en-us/library/ms189798.aspx
    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5004
    ranking_windowed_function: $ => choice(
      seq(choice($.rank_, $.dense_rank_, $.row_number_)
        ,token('('), token(')'), $.over_clause)
      ,seq($.ntile_, parens($.expression), $.over_clause)
    ),

    ntile_: $ => token(/NTILE/i),
    rank_: $ => token(/RANK/i),
    dense_rank_: $ => token(/DENSE_RANK/i),
    row_number_: $ => token(/ROW_NUMBER/i),

    //https://msdn.microsoft.com/en-us/library/ms189461.aspx
    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5033
    over_clause: $ => seq(
      token(/OVER/i)
      ,token('(')
        ,optional($.partition_by_clause)
        ,optional($.order_by_clause)
        ,optional($.row_or_range_clause)
      ,token(')')
    ),

    partition_by_clause: $ => seq(token(/PARTITION/i), token(/BY/i), $.expression_list_),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4999
    expression_list_: $ => prec.left(seq($.expression, repeat(seq(token(','), $.expression)))),

    //https://docs.microsoft.com/en-us/sql/t-sql/queries/select-over-clause-transact-sql?view=sql-server-ver16
    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4041
    order_by_clause: $ => seq(
      token(/ORDER/i), token(/BY/i), $.order_by_expression, repeat(seq(token(','), $.order_by_expression))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4062 (select_order_by_clause)
    //ORDER BY ... OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY
    offset_clause: $ => prec.right(seq(
      token(/OFFSET/i), field('offset', $.expression), choice(token(/ROW/i), token(/ROWS/i))
      ,optional(seq(
        token(/FETCH/i), choice(token(/FIRST/i), token(/NEXT/i)), field('fetch', $.expression)
        ,choice(token(/ROW/i), token(/ROWS/i)), token(/ONLY/i)
      ))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L4071
    //its COLLATE belongs to the ORDER BY item, not to a collate_expression
    order_by_expression: $ => prec(7, seq(
      field('order_by', $.expression)
      ,optional($.collation_)
      ,optional(choice(
        field('ascending', $.asc_)
        ,field('descending', $.desc_)
      )),
    )),

    collation_: $ => seq(
      token(/COLLATE/i)
      ,field('collation_name', $.id_)
    ),

    asc_: $ => token(/ASC/i),
    desc_: $ => token(/DESC/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5041
    window_frame_extent: $ => choice(
      $.window_frame_preceding
      ,seq(token(/BETWEEN/i), $.window_frame_bound, token(/AND/i), $.window_frame_bound)
    ),

    window_frame_bound: $ => choice(
      $.window_frame_preceding
      ,$.window_frame_following
    ),

    window_frame_following: $ => choice(
      seq(token(/UNBOUNDED/i), token(/FOLLOWING/i))
      ,seq(DECIMAL, token(/FOLLOWING/i))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5051
    window_frame_preceding: $ => choice(
      seq(token(/UNBOUNDED/i), token(/PRECEDING/i))
      ,seq(DECIMAL, token(/PRECEDING/i))
      ,seq(token(/CURRENT/i), token(/ROW/i))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5037
    row_or_range_clause: $ => seq(
      choice(token(/ROWS/i), token(/RANGE/i)),
      $.window_frame_extent
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3927
    primitive_expression: $ => choice(
      $.default
      ,$.null_
      ,$.LOCAL_ID_
      ,$.primitive_constant
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5278
    primitive_constant: $ => choice(
      $.string_lit
      ,$.binary
      ,$.real_
      ,$.decimal_
      ,$.float_
      ,$.money_
      ,$.parameter_
    ),

    binary: $ => token(/0[xX][0-9A-Fa-f]*/),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5283
    money_: $ => seq(field('dollar', token('$')), optional(choice(token('-'),token('+'))), choice($.decimal_, $.real_, $.float_)),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L3919-L3921
    parameter_: $ => token('?'),


    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlLexer.g4#L1231
    real_: $ => seq(
      choice(DECIMAL,DEC_DOT_DEC)
      ,token(/E/i)
      ,optional(choice(token('+'),token('-')))
      ,token(/[0-9]+/)),

    float_: $ => DEC_DOT_DEC,
    decimal_: $ => DECIMAL,

    //
    // DDL
    //

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1250 (simplified: no filegroup/partition options)
    create_table: $ => prec.right(seq(
      $.create_, $.table_, field('name', $.table_name)
      ,choice(
        seq(
          parens($.column_def_table_constraints)
          ,optional($.with_table_options)
          ,optional($.on_filegroup)
          ,optional(seq(token(/TEXTIMAGE_ON/i), field('textimage_filegroup', $.id_)))
        )
        //https://learn.microsoft.com/en-us/sql/t-sql/statements/create-table-as-select-azure-sql-data-warehouse
        //CREATE TABLE t [(c1, c2)] WITH (DISTRIBUTION = HASH(c)) AS SELECT ...
        ,seq(optional(parens($.column_name_list)), $.with_table_options, $.AS, field('query', $.select_statement_standalone))
      )
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1270 (table_options, simplified)
    with_table_options: $ => seq($.WITH, parens($._table_option, repeat(seq(COMMA, $._table_option)))),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1270 (table_option): also
    //Azure Synapse (DISTRIBUTION = HASH(c), HEAP, CLUSTERED COLUMNSTORE INDEX, PARTITION (...)) and
    //temporal tables (SYSTEM_VERSIONING = ON (HISTORY_TABLE = dbo.t_history))
    _table_option: $ => choice(
      $.index_option
      ,seq(token(/DISTRIBUTION/i), token('='), choice(seq(token(/HASH/i), parens($.column_name_list)), $.id_))
      ,token(/HEAP/i)
      ,seq($.clustered_, token(/COLUMNSTORE/i), $.index_, optional(seq(token(/ORDER/i), parens($.column_name_list))))
      ,seq($.clustered_, $.index_, parens($.column_name_list_with_order))
      ,seq(token(/PARTITION/i), parens(field('partition_column', $.id_), token(/RANGE/i), optional(choice(token(/LEFT/i), token(/RIGHT/i)))
        ,$.for_, token(/VALUES/i), parens(optional($.expression_list_))))
      ,seq(token(/SYSTEM_VERSIONING/i), token('='), choice($.on_, $.off_)
        ,optional(parens(seq(token(/HISTORY_TABLE/i), token('='), field('history_table', $.full_table_name)), repeat(seq(COMMA, $.index_option)))))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1905 (index_option)
    index_option: $ => seq(
      field('name', $.id_), token('=')
      ,field('value', choice($.id_, $.on_, $.off_, $.decimal_, $.string_lit, $.table_))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1325 (storage_partition_clause, simplified)
    on_filegroup: $ => prec.right(seq(
      $.on_
      ,choice(
        seq(field('filegroup', $.id_), optional(parens(field('partition_column', $.id_))))
        ,$.default
      )
    )),

    create_: $ => token(/CREATE/i),

    //NOTE (fork): SQL Server accepts a trailing comma (TSqlParser: `','? ')'`); a
    //trailing comma ends the list (`GO` after it is the batch separator)
    //ALTER TABLE ... ADD a INT, b INT: the list without a trailing comma (the next column is not a new batch)
    _column_def_table_constraints_list: $ => seq($.column_def_table_constraint, repeat(seq(COMMA, $.column_def_table_constraint))),

    column_def_table_constraints: $ => prec.left(seq(
      $.column_def_table_constraint
      ,repeat(seq(COMMA, $.column_def_table_constraint))
      ,optional(COMMA)
    )),

    column_def_table_constraint: $ => choice(
      $.column_definition
      ,$.computed_column_definition
      ,$.table_constraint
      ,$.table_index
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1248 (period_for_system_time)
      ,$.period_for_system_time
    ),

    period_for_system_time: $ => seq(
      token(/PERIOD/i), $.for_, token(/SYSTEM_TIME/i), parens(field('start', $.id_), COMMA, field('end', $.id_))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1258 (table_indices, simplified)
    table_index: $ => prec.right(seq(
      $.index_, field('name', $.id_), optional($.unique_), optional(choice($.clustered_, $.nonclustered_))
      ,choice(
        seq(optional(token(/HASH/i)), parens($.column_name_list_with_order))
        ,seq(token(/COLUMNSTORE/i), optional(parens($.column_name_list_with_order)))
      )
      ,optional($.with_table_options)
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2551 (simplified)
    column_definition: $ => seq(
      field('name', $.id_)
      ,field('type', $.data_type)
      ,repeat($.column_definition_element)
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2551 (computed column)
    //name AS expression [PERSISTED] [NOT NULL]
    computed_column_definition: $ => seq(
      field('name', $.id_)
      ,$.AS, field('expression', $.expression), optional(token(/PERSISTED/i))
      ,repeat($.column_definition_element)
    ),

    column_definition_element: $ => prec.right(choice(
      seq($.not_, $.null_)
      ,$.null_
      //temporal table period columns: GENERATED ALWAYS AS ROW START [HIDDEN]
      ,seq(token(/GENERATED/i), token(/ALWAYS/i), $.AS, token(/ROW/i), choice(token(/START/i), token(/END/i)), optional(token(/HIDDEN/i)))
      //dynamic data masking: MASKED WITH (FUNCTION = 'partial(1, "x", 0)')
      ,seq(token(/MASKED/i), $.WITH, parens(token(/FUNCTION/i), token('='), field('mask', $.string_lit)))
      ,seq($.identity_, optional(parens(field('seed', choice($.decimal_, $.signed_decimal_)), COMMA, field('increment', choice($.decimal_, $.signed_decimal_)))))
      ,$.not_for_replication
      ,seq(optional(seq($.constraint_, field('constraint_name', $.id_))), $.default, field('default_value', $.expression))
      ,seq(optional(seq($.constraint_, field('constraint_name', $.id_))), $.primary_, $.key_, optional(choice($.clustered_, $.nonclustered_)), optional(token(/HASH/i)), optional(parens($.column_name_list_with_order)), optional($.with_table_options), optional($.on_filegroup))
      ,seq(optional(seq($.constraint_, field('constraint_name', $.id_))), $.unique_, optional(choice($.clustered_, $.nonclustered_)), optional($.with_table_options), optional($.on_filegroup))
      //NOT FOR REPLICATION after REFERENCES is the next element, as NOT NULL may follow too
      ,seq(optional(seq($.constraint_, field('constraint_name', $.id_))), optional(seq($.foreign_, $.key_)), $.references_, field('ref_table', $.table_name), optional(parens($.column_name_list)), repeat($.referential_action))
      ,seq(optional(seq($.constraint_, field('constraint_name', $.id_))), $.check_, optional($.not_for_replication), parens($.search_condition))
      ,$.collation_
      ,$.rowguidcol_
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2573 (column_index): c int INDEX ix [NONCLUSTERED]
      ,seq($.index_, field('index_name', $.id_), optional(choice($.clustered_, $.nonclustered_)), optional(parens($.column_name_list_with_order)))
    )),

    identity_: $ => token(/IDENTITY/i),
    constraint_: $ => token(/CONSTRAINT/i),
    primary_: $ => token(/PRIMARY/i),
    key_: $ => token(/KEY/i),
    unique_: $ => token(/UNIQUE/i),
    references_: $ => token(/REFERENCES/i),
    check_: $ => token(/CHECK/i),
    clustered_: $ => token(/CLUSTERED/i),
    nonclustered_: $ => token(/NONCLUSTERED/i),
    rowguidcol_: $ => token(/ROWGUIDCOL/i),

    not_for_replication: $ => seq($.not_, $.for_, token(/REPLICATION/i)),

    signed_decimal_: $ => seq(token('-'), $.decimal_),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2757 (on_delete / on_update)
    referential_action: $ => seq(
      $.on_, choice(token(/DELETE/i), token(/UPDATE/i))
      ,choice(seq(token(/NO/i), token(/ACTION/i)), token(/CASCADE/i), seq($.set_, $.null_), seq($.set_, $.default))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2721 (simplified)
    table_constraint: $ => prec.right(seq(
      optional(seq($.constraint_, field('name', $.id_)))
      ,choice(
        seq(choice(seq($.primary_, $.key_), $.unique_), optional(choice($.clustered_, $.nonclustered_)), optional(token(/HASH/i)), parens($.column_name_list_with_order)
          ,optional($.with_table_options), optional($.on_filegroup))
        ,seq($.foreign_, $.key_, parens($.column_name_list), $.references_, field('ref_table', $.table_name), optional(parens($.column_name_list))
          ,repeat(seq($.on_, choice(token(/DELETE/i), token(/UPDATE/i)), choice(seq(token(/NO/i), token(/ACTION/i)), token(/CASCADE/i), seq($.set_, $.null_), seq($.set_, $.default))))
          ,optional($.not_for_replication))
        ,seq($.check_, optional($.not_for_replication), parens($.search_condition))
        //DEFAULT value FOR column (ALTER TABLE ... ADD CONSTRAINT)
        ,seq($.default, field('default_value', $.expression), $.for_, field('column', $.id_), optional(seq($.WITH, token(/VALUES/i))))
      )
    )),

    foreign_: $ => token(/FOREIGN/i),

    column_name_list_with_order: $ => seq(
      seq($.id_, optional(choice($.asc_, $.desc_)))
      ,repeat(seq(COMMA, $.id_, optional(choice($.asc_, $.desc_))))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L843 (simplified: no CLR/external, no WITH options body variants)
    create_procedure: $ => prec.right(seq(
      choice(
        seq($.create_, optional(seq($.or_, $.alter_)))
        ,$.alter_
      )
      ,$.proc_
      ,field('name', $.func_proc_name_schema)
      ,optional($.procedure_params)
      ,optional(seq($.WITH, $.procedure_option, repeat(seq(COMMA, $.procedure_option))))
      ,$.AS
      ,repeat1(field('body', $.sql_clauses))
    )),

    alter_: $ => token(/ALTER/i),
    proc_: $ => token(/PROC(EDURE)?/i),

    procedure_params: $ => choice(
      seq($.procedure_param, repeat(seq(COMMA, $.procedure_param)))
      ,parens($.procedure_param, repeat(seq(COMMA, $.procedure_param)))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L910
    procedure_param: $ => seq(
      field('name', $.LOCAL_ID_)
      ,optional($.as)
      ,field('type', $.data_type)
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L910 (VARYING, [NOT] NULL)
      ,optional(token(/VARYING/i))
      ,optional(seq(optional($.not_), $.null_))
      ,optional(seq(token('='), field('default_val', choice($.constant, $.null_, $.LOCAL_ID_))))
      ,optional(choice($.OUTPUT, $.readonly_))
    ),

    readonly_: $ => token(/READONLY/i),

    procedure_option: $ => choice(
      $.RECOMPILE
      ,token(/ENCRYPTION/i)
      ,token(/NATIVE_COMPILATION/i)
      ,token(/SCHEMABINDING/i)
      ,seq(alias($.execute, 'EXECUTE'), $.AS, choice(token(/CALLER/i), token(/SELF/i), token(/OWNER/i), $.string_lit))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2426 (simplified: no attributes/check option)
    create_view: $ => seq(
      choice(
        seq($.create_, optional(seq($.or_, $.alter_)))
        ,$.alter_
      )
      ,$.view_
      ,field('name', $.table_name)
      ,optional(parens($.column_name_list))
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L2167 (view_attribute)
      ,optional(seq($.WITH, $.view_attribute, repeat(seq(COMMA, $.view_attribute))))
      ,$.AS
      ,$.select_statement_standalone
    ),

    view_attribute: $ => choice(token(/ENCRYPTION/i), token(/SCHEMABINDING/i), token(/VIEW_METADATA/i)),

    view_: $ => token(/VIEW/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1036 (create_or_alter_function)
    create_function: $ => prec.right(seq(
      choice(seq($.create_, optional(seq($.or_, $.alter_))), $.alter_)
      ,token(/FUNCTION/i)
      ,field('name', $.func_proc_name_schema)
      ,choice(parens($.procedure_param, repeat(seq(COMMA, $.procedure_param))), seq('(', ')'))
      ,$.returns_
      ,choice(
        //inline table-valued: RETURNS TABLE AS RETURN select
        seq($.table_, optional($.function_options), optional($.AS), token(/RETURN/i)
          ,field('body', choice(parens($.select_statement_standalone), $.select_statement_standalone)))
        //multi-statement table-valued: RETURNS @t TABLE (...) AS BEGIN ... END
        ,seq(field('table_variable', $.LOCAL_ID_), $.table_, parens($.column_def_table_constraints)
          ,optional($.function_options), optional($.AS), field('body', $.block_statement))
        //scalar: RETURNS type AS BEGIN ... RETURN expr END
        ,seq(field('type', $.data_type), optional($.function_options), optional($.AS), field('body', $.block_statement))
      )
    )),

    returns_: $ => token(/RETURNS/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1062
    function_options: $ => seq($.WITH, $.function_option, repeat(seq(COMMA, $.function_option))),

    function_option: $ => choice(
      token(/ENCRYPTION/i)
      ,token(/SCHEMABINDING/i)
      ,seq($.returns_, $.null_, $.on_, $.null_, token(/INPUT/i))
      ,seq(token(/CALLED/i), $.on_, $.null_, token(/INPUT/i))
      ,seq(alias($.execute, 'EXECUTE'), $.AS, choice(token(/CALLER/i), token(/SELF/i), token(/OWNER/i), $.string_lit))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L999 (create_or_alter_dml_trigger)
    create_trigger: $ => prec.right(seq(
      choice(seq($.create_, optional(seq($.or_, $.alter_))), $.alter_)
      ,$.trigger_
      ,field('name', $.func_proc_name_schema)
      ,$.on_, field('table', choice($.table_name, seq($.all_, token(/SERVER/i)), $.database_))
      ,optional(seq($.WITH, $._trigger_option, repeat(seq(COMMA, $._trigger_option))))
      ,choice($.for_, token(/AFTER/i), seq(token(/INSTEAD/i), token(/OF/i)))
      ,$.trigger_event, repeat(seq(COMMA, $.trigger_event))
      ,optional(seq($.WITH, token(/APPEND/i)))
      ,optional($.not_for_replication)
      ,$.AS
      ,repeat1(field('body', $.sql_clauses))
    )),

    _trigger_option: $ => choice(
      token(/ENCRYPTION/i)
      ,seq(alias($.execute, 'EXECUTE'), $.AS, choice(token(/CALLER/i), token(/SELF/i), token(/OWNER/i), $.string_lit))
      ,token(/NATIVE_COMPILATION/i)
      ,token(/SCHEMABINDING/i)
    ),

    trigger_event: $ => choice(token(/INSERT/i), token(/UPDATE/i), token(/DELETE/i), $.id_),

    trigger_: $ => token(/TRIGGER/i),
    database_: $ => token(/DATABASE/i),
    schema_: $ => token(/SCHEMA/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1611 (create_database, simplified)
    create_database: $ => prec.right(seq(
      $.create_, $.database_, field('name', $.id_)
      ,optional(seq(token(/CONTAINMENT/i), token('='), choice(token(/NONE/i), token(/PARTIAL/i))))
      ,optional(seq($.on_, optional(token(/PRIMARY/i)), $._database_file_spec, repeat(seq(COMMA, $._database_file_spec))))
      ,optional(seq(token(/LOG/i), $.on_, $._database_file_spec, repeat(seq(COMMA, $._database_file_spec))))
      ,optional($.collation_)
      ,optional(seq($.WITH, $.index_option, repeat(seq(COMMA, $.index_option))))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1714 (database_file_spec)
    _database_file_spec: $ => choice(
      $.file_spec
      //the files after a FILEGROUP belong to it
      ,prec.right(seq(token(/FILEGROUP/i), field('filegroup', $.id_), optional(seq(token(/CONTAINS/i), token(/FILESTREAM/i))), optional($.default), $.file_spec, repeat(seq(COMMA, $.file_spec))))
    ),

    //( NAME = N'db', FILENAME = N'C:\db.mdf', SIZE = 8192KB, MAXSIZE = UNLIMITED, FILEGROWTH = 10% )
    file_spec: $ => parens($.file_option, repeat(seq(COMMA, $.file_option))),

    file_option: $ => seq(
      field('name', $.id_), token('=')
      ,field('value', choice($.string_lit, $.id_, seq(choice($.decimal_, $.float_), optional(choice($.id_, token('%'))))))
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1784
    create_schema: $ => prec.right(seq(
      $.create_, $.schema_, field('name', $.id_)
      ,optional(seq(token(/AUTHORIZATION/i), field('owner', $.id_)))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1861 (create_user, simplified)
    create_user: $ => prec.right(seq(
      $.create_, token(/USER/i), field('name', $.id_)
      ,optional(choice(
        seq(choice($.for_, $.from_), token(/LOGIN/i), field('login', $.id_))
        ,seq(token(/WITHOUT/i), token(/LOGIN/i))
      ))
      ,optional(seq($.WITH, $.index_option, repeat(seq(COMMA, $.index_option))))
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1731 (create_login_sql_server, simplified)
    create_login: $ => prec.right(seq(
      $.create_, token(/LOGIN/i), field('name', $.id_)
      ,choice(
        seq($.WITH, $.login_option, repeat(seq(COMMA, $.login_option)))
        ,seq($.from_, token(/WINDOWS/i), optional(seq($.WITH, $.index_option, repeat(seq(COMMA, $.index_option)))))
      )
    )),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L679 (alter_database_role)
    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1158 (create_db_role)
    //CREATE ROLE r [AUTHORIZATION owner]
    create_role: $ => prec.right(seq(
      $.create_, token(/ROLE/i), field('name', $.id_)
      ,optional(seq(token(/AUTHORIZATION/i), field('owner', $.id_)))
    )),

    alter_role: $ => seq(
      $.alter_, token(/ROLE/i), field('name', $.id_)
      ,choice(
        seq(choice($.add_, $.drop_), token(/MEMBER/i), field('member', $.id_))
        ,seq($.WITH, token(/NAME/i), token('='), field('new_name', $.id_))
      )
    ),

    login_option: $ => choice(
      seq(token(prec(1, /PASSWORD/i)), token('='), choice($.string_lit, $.binary), optional(token(/HASHED/i)), optional(token(/MUST_CHANGE/i)))
      ,$.index_option
    ),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L440 (simplified: no filegroup/options)
    create_index: $ => prec.right(seq(
      $.create_
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1034 (create_xml_index)
      ,optional(seq(optional(token(/PRIMARY/i)), token(/XML/i)))
      ,optional($.unique_)
      ,optional(choice($.clustered_, $.nonclustered_))
      //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1023 (create_columnstore_index)
      ,optional(token(/COLUMNSTORE/i))
      ,$.index_
      ,field('name', $.id_)
      ,$.on_
      ,field('table', $.table_name)
      ,optional(parens($.column_name_list_with_order))
      ,optional(seq($.include_, parens($.column_name_list)))
      //USING XML INDEX p [FOR PATH | VALUE | PROPERTY]
      ,optional(seq(token(/USING/i), token(/XML/i), $.index_, field('primary_index', $.id_), optional(seq($.for_, choice(token(/PATH/i), token(/VALUE/i), token(/PROPERTY/i))))))
      ,optional($.where_clause)
      ,optional($.with_table_options)
      ,optional($.on_filegroup)
    )),

    index_: $ => token(/INDEX/i),
    include_: $ => token(/INCLUDE/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L1181 (simplified: ADD/DROP COLUMN + ADD constraint only)
    alter_table: $ => seq(
      $.alter_, $.table_, field('name', $.table_name)
      ,choice(
        seq(optional(seq($.WITH, choice($.check_, $.nocheck_))), $.add_, alias($._column_def_table_constraints_list, $.column_def_table_constraints))
        ,seq($.drop_, $.column_, optional(seq($.if_, $.exists_)), $.id_, repeat(seq(COMMA, $.id_)))
        ,seq($.drop_, optional($.constraint_), optional(seq($.if_, $.exists_)), $.id_)
        //ALTER COLUMN name type [COLLATE x] [NULL | NOT NULL]
        ,seq($.alter_, $.column_, field('column', $.id_)
          ,choice(
            seq(field('type', $.data_type), optional($.collation_), optional(choice($.null_, seq($.not_, $.null_))))
            ,seq(choice($.add_, $.drop_), choice($.rowguidcol_, token(/PERSISTED/i), $.not_for_replication, token(/SPARSE/i)))
          ))
        //WITH CHECK CHECK CONSTRAINT x / NOCHECK CONSTRAINT ALL
        ,seq(optional(seq($.WITH, choice($.check_, $.nocheck_))), choice($.check_, $.nocheck_), $.constraint_, choice($.all_, $.id_))
        //SET (LOCK_ESCALATION = TABLE)
        ,seq($.set_, parens($._table_option, repeat(seq(COMMA, $._table_option))))
        ,seq($.drop_, token(/PERIOD/i), $.for_, token(/SYSTEM_TIME/i))
        ,seq(choice(token(/ENABLE/i), token(/DISABLE/i)), token(/TRIGGER/i), choice($.all_, $.id_))
        ,prec.right(seq(choice(token(/ENABLE/i), token(/DISABLE/i)), token(/CHANGE_TRACKING/i), optional($.with_table_options)))
      )
    ),

    nocheck_: $ => token(/NOCHECK/i),

    add_: $ => token(/ADD/i),
    drop_: $ => token(/DROP/i),
    column_: $ => token(/COLUMN/i),

    //https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4 (drop rules, simplified)
    drop_statement: $ => seq(
      $.drop_
      ,choice($.table_, $.proc_, $.view_, $.index_, token(/FUNCTION/i), $.trigger_, $.database_, $.schema_, token(/USER/i)
        ,token(/LOGIN/i), token(/TYPE/i), token(/SEQUENCE/i), token(/SYNONYM/i), token(/ROLE/i), token(/ASSEMBLY/i)
        ,$.default, token(/STATISTICS/i), token(/SERVICE/i), token(/QUEUE/i), token(/CONTRACT/i), token(/CERTIFICATE/i)
        ,token(/RULE/i), seq(token(/MESSAGE/i), token(/TYPE/i))
        ,seq($.column_, choice(token(/ENCRYPTION/i), token(/MASTER/i)), token(/KEY/i))
        ,seq(token(/MASTER/i), token(/KEY/i)), seq($.database_, token(/SCOPED/i), token(/CREDENTIAL/i))
        ,seq(token(/EXTERNAL/i), choice(token(/MODEL/i), token(/TABLE/i), seq(token(/DATA/i), $.source_), seq(token(/FILE/i), token(/FORMAT/i))))
        ,seq(choice(token(/PARTITION/i), token(/SECURITY/i)), choice(token(/SCHEME/i), token(/FUNCTION/i), token(/POLICY/i)))
        ,seq(token(/XML/i), token(/SCHEMA/i), token(/COLLECTION/i))
        ,seq(choice(token(/EVENT/i), token(/FULLTEXT/i)), choice(token(/SESSION/i), token(/NOTIFICATION/i), token(/CATALOG/i), $.index_)))
      ,optional(seq($.if_, $.exists_))
      ,$.table_name, repeat(seq(COMMA, $.table_name))
      //DROP INDEX ix ON t, DROP TRIGGER tr ON ALL SERVER | DATABASE
      ,optional(seq($.on_, choice(field('table', $.table_name), seq($.all_, token(/SERVER/i)), token(/SERVER/i), $.database_)))
    ),

    if_: $ => token(/IF/i),

    //
    // HELPERS
    //

    //https://msdn.microsoft.com/en-us/library/ms175874.aspx
    id_: $ => choice(
      $._ID
      ,SQUARE_BRACKET_ID
      ,DOUBLE_QUOTE_ID
      ,$.keyword
      //TODO https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L6261
    ),

    //TODO https://github.com/antlr/grammars-v4/blob/master/sql/tsql/TSqlParser.g4#L5287
    keyword: $ => choice(
      token(/GO/i)
      //built-in function names are not reserved: `WHERE object_id = OBJECT_ID(N'dbo.t')`, `SELECT min, max`
      //(before `(` they stay the built-in function)
      ,prec(-1, choice(
        $.app_name_, $.applock_mode_, $.applock_test_, $.assemblyproperty_, $.col_length_, $.col_name_
        ,$.columnproperty_, $.databasepropertyex_, $.db_id_, $.db_name_, $.file_id_, $.file_idex_, $.file_name_
        ,$.filegroup_id_, $.filegroup_name_, $.filegroupproperty_, $.fileproperty_, $.filepropertyex_
        ,$.fulltextcatalogproperty_, $.fulltextserviceproperty_, $.indexcol_, $.indexkey_property_, $.indexproperty_
        ,$.object_definition_, $.object_id_, $.object_name_, $.object_schema_name_, $.objectproperty_
        ,$.objectpropertyex_, $.original_db_name_, $.parsename_
        ,$.count_, $.count_big_, $.avg_, $.max_, $.min_, $.sum_, $.grouping_
        ,$.rank_, $.dense_rank_, $.row_number_, $.ntile_, $.trim_
      ))
    ),

    //id_ minus $.keyword — used for table aliases (see as_table_alias)
    table_alias: $ => choice($._ID, SQUARE_BRACKET_ID, DOUBLE_QUOTE_ID),

    _ID: _ => ID,

    integer: $ => INT,

    placeholder: $ => alias('TODO', $.dummy),

  }
});
