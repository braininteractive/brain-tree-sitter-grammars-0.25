/*-----------------------------------------------------------------------------------------------
    |@|description grammar file for Oracle pl/sql
-----------------------------------------------------------------------------------------------*/

function reservedWord(word) {
     return reserved(caseInsensitive(word.toLowerCase()))

}

function reserved(regex) {
    return token(prec(1, new RegExp(regex)))
}

function caseInsensitive(word) {
    return word.split('')
        .map(letter => `[${letter}${letter.toUpperCase()}]`)
        .join('')
}

// fork: SQL*Plus accepts a command or a SET variable cut anywhere between its shortest
// abbreviation and its full name: abbrev('ACC', 'EPT') is ACC(E(P(T)?)?)? (ACC, ACCE, ACCEP, ACCEPT)
function abbrev(min, rest = '') {
    return min + rest.split('').reduceRight((tail, c) => `(${c}${tail})?`, '')
}

// the rest of a SQL*Plus command line; a line ending in ` -` continues on the next one
const SQLPLUS_REST = '([^\\r\\n]*[ \\t]-[ \\t]*\\r?\\n)*[^\\r\\n]*'

// SQL*Plus User's Guide and Reference, "SQL*Plus Command Reference" (ORADEBUG: SYSDBA tool)
const SQLPLUS_COMMANDS = [
    abbrev('ACC', 'EPT'), abbrev('A', 'PPEND'), 'ARCHIVE[ \\t]+LOG', abbrev('ATTR', 'IBUTE'),
    abbrev('BRE', 'AK'), abbrev('BTI', 'TLE'), abbrev('C', 'HANGE'), abbrev('CL', 'EAR'),
    abbrev('COL', 'UMN'), abbrev('COMP', 'UTE'), abbrev('CONN', 'ECT'), 'COPY', abbrev('DEF', 'INE'),
    'DEL', abbrev('DESC', 'RIBE'), abbrev('DISC', 'ONNECT'), abbrev('ED', 'IT'), abbrev('EXEC', 'UTE'),
    'EXIT', 'QUIT', 'GET', 'HELP', abbrev('HIST', 'ORY'), abbrev('HO', 'ST'), abbrev('I', 'NPUT'),
    abbrev('L', 'IST'), abbrev('PASSW', 'ORD'), abbrev('PAU', 'SE'), abbrev('PRI', 'NT'),
    abbrev('PRO', 'MPT'), 'RECOVER', abbrev('REM', 'ARK'), abbrev('REPF', 'OOTER'),
    abbrev('REPH', 'EADER'), abbrev('R', 'UN'), abbrev('SAV', 'E'), abbrev('SHO', 'W'), 'SHUTDOWN',
    abbrev('SPO', 'OL'), abbrev('STA', 'RT'), 'STARTUP', 'STORE', abbrev('TIMI', 'NG'),
    abbrev('TTI', 'TLE'), abbrev('UNDEF', 'INE'), abbrev('VAR', 'IABLE'), 'WHENEVER', 'XQUERY',
    'ORADEBUG',
].join('|')

// SQL*Plus "SET System Variable Summary", with the obsolete variables it still accepts
// (BUFFER, CLOSECURSOR, DOCUMENT, MAXDATA, SCAN, SPACE, TRUNCATE)
const SQLPLUS_SET_VARIABLES = [
    abbrev('APPI', 'NFO'), abbrev('ARRAY', 'SIZE'), abbrev('AUTO', 'COMMIT'), abbrev('AUTOP', 'RINT'),
    'AUTORECOVERY', abbrev('AUTOT', 'RACE'), abbrev('BLO', 'CKTERMINATOR'), abbrev('CMDS', 'EP'),
    abbrev('COLINVI', 'SIBLE'), 'COLSEP', abbrev('COM', 'PATIBILITY'), abbrev('CON', 'CAT'),
    abbrev('COPYC', 'OMMIT'), 'COPYTYPECHECK', abbrev('DEF', 'INE'), abbrev('DESC', 'RIBE'), 'ECHO',
    abbrev('EDITF', 'ILE'), abbrev('EMB', 'EDDED'), 'ERRORDETAILS', abbrev('ERRORL', 'OGGING'),
    abbrev('ESC', 'APE'), 'ESCCHAR', abbrev('EXITC', 'OMMIT'), abbrev('FEED', 'BACK'), 'FLAGGER',
    abbrev('FLU', 'SH'), abbrev('HEA', 'DING'), abbrev('HEADS', 'EP'), abbrev('HIST', 'ORY'),
    'INSTANCE', 'JSONPRINT', abbrev('LIN', 'ESIZE'), abbrev('LOBOF', 'FSET'), 'LOBPREFETCH',
    'LOGSOURCE', 'LONG', abbrev('LONGC', 'HUNKSIZE'), abbrev('MARK', 'UP'), abbrev('NEWP', 'AGE'),
    'NULL', abbrev('NUMF', 'ORMAT'), abbrev('NUM', 'WIDTH'), abbrev('PAGES', 'IZE'), abbrev('PAU', 'SE'),
    'RECSEP', 'RECSEPCHAR', 'ROWLIMIT', 'ROWPREFETCH', 'SECUREDCOL', 'SECURELITERALS',
    abbrev('SERVEROUT', 'PUT'), abbrev('SHIFT', 'INOUT'), abbrev('SHOW', 'MODE'),
    abbrev('SQLBL', 'ANKLINES'), abbrev('SQLC', 'ASE'), abbrev('SQLCO', 'NTINUE'), abbrev('SQLN', 'UMBER'),
    abbrev('SQLPLUSCOMPAT', 'IBILITY'), abbrev('SQLPRE', 'FIX'), abbrev('SQLP', 'ROMPT'),
    abbrev('SQLT', 'ERMINATOR'), abbrev('STATEMENTC', 'ACHE'), 'STATUSBAR', abbrev('SUF', 'FIX'), 'TAB',
    abbrev('TERM', 'OUT'), abbrev('TI', 'ME'), abbrev('TIMI', 'NG'), abbrev('TRIM', 'OUT'),
    abbrev('TRIMS', 'POOL'), abbrev('UND', 'ERLINE'), abbrev('VER', 'IFY'), abbrev('WRA', 'P'), 'XQUERY',
    'SQLFORMAT', abbrev('BUF', 'FER'), abbrev('CLOSECUR', 'SOR'), abbrev('DOC', 'UMENT'),
    abbrev('MAXD', 'ATA'), 'SCAN', 'SPACE', abbrev('TRU', 'NCATE'),
].join('|')

const ASSIGNMENT = ':='
const ASSOCIATION = '=>'
const CONCAT = '||'
const NOT_EQUAL_1 = '<>'
const NOT_EQUAL_2 = '!='
const NOT_EQUAL_3 = '~='
const NOT_EQUAL_4 = '^='
const LESS_THEN_EQUAL = '<='
const GREATER_THEN_EQUAL = '>='
const EXPONENT= '**'
const LABEL_START= '<<'
const LABEL_END= '>>'
const RANGE= '..'
const SEMICOLON = ';'
const POINT = '.'
const DOUBLE_POINT = ':'
const COMMA = ','
const PLUS = '+'
const MINUS = '-'
const MULTIPLICATION = '*'
const DIVISON= '/'
const EQUAL = '='
const LESS_THEN = '<'
const GREATER_THEN = '>'
const PERCENT = '%'
const BRACKET_LEFT = '('
const BRACKET_RIGHT = ')'
const QUOTE_SINGLE = "'"
const QUOTE_DOUBLE = '"'
const REMOTE = '@'

module.exports = grammar({
    name: 'plsql',
    // Keywords are matched against whole words: `if_x`, `loop_count` and
    // `end_date` are identifiers, not a keyword followed by `_x`.
    word: $ => $._unquoted_identifier,
    // fork: SQL*Plus runs its buffer on a line that holds only `/` and stores it on a line
    // that holds only `.`; after a statement without its `;` such a line ends the statement
    // (src/scanner.c checks the line)
    externals: $ => [
        $._slash_line,
        $._period_line,
    ],
    conflicts: $ => [
        [$._query_partiion_clause],
        [$._outer_join_clause],
        [$._query_table_expression_ref_element],
        // `PRIMARY KEY NOT NULL` / `PRIMARY KEY NOT DEFERRABLE`
        [$.inline_constraint],
    ],
    extras: $ => [
        $.comment_sl,
        $.comment_ml,
        // fork: conditional compilation ($IF ... $THEN, $ELSIF ... $THEN, $ELSE, $END,
        // $ERROR ... $END); the code of every branch is parsed
        $.selection_directive,
        $.error_directive,
        /[\s\f\uFEFF\u2060\u200B]|\\\r?\n/,
    ],
    rules: {
        // A script; its last SQL statement may omit the `;` (SQL*Plus and
        // JDBC script runners accept it).
        source_file: $ => seq(
            repeat($._element),
            optional(choice(
                $._sql_ddl_statement,
                alias($._unterminated_statement, $.statement),
            )),
        ),
        _element: $ => choice(
            $._ddl_statement,
            seq($._sql_ddl_statement, $._sql_terminator),
            // SQL*Plus runs the block or statement again on a `/` line
            seq($.statement, optional(DIVISON)),

            // fork: `/` runs the SQL*Plus buffer after a command line too (PAUSE, `.`)
            seq($.sqlplus_command, optional(DIVISON)),
        ),
        _unterminated_statement: $ => seq(
            optional($.label),
            $._statement_element,
        ),
        _ddl_statement: $ => choice(
             $._alter_statement,
             $._create_statement,
             $._drop_statement,
        ),
        // Oracle SQL DDL and DCL (fork)
        _sql_ddl_statement: $ => choice(
            // fork: ANALYZE, ALTER INDEX, materialized views (and their logs), tablespaces
            $.analyze_statement,
            $.alter_index,
            $.create_materialized_view,
            $.create_materialized_view_log,
            $.drop_materialized_view,
            $.create_tablespace,
            $.drop_tablespace,
            $.create_table,
            $.create_sequence,
            $.create_index,
            $.create_view,
            $.create_synonym,
            $.create_directory,
            $.create_user,
            $.alter_table,
            $.alter_sequence,
            $.alter_session,
            $.alter_system,
            $.explain_plan,
            $.drop_table,
            $.drop_sequence,
            $.drop_index,
            $.drop_view,
            $.drop_synonym,
            $.drop_directory,
            $.drop_user,
            $.truncate_table,
            $.comment_on,
            $.grant_statement,
            $.revoke_statement,
        ),
        // ---------------------------------------------------------------------
        // Oracle SQL DDL, DCL and SQL*Plus commands (fork; rule names follow
        // grammars-v4 PlSqlParser.g4). A SQL statement ends with `;`; a `/` line
        // after it (SQL*Plus: run the buffer) belongs to the statement.
        // ---------------------------------------------------------------------
        _sql_terminator: $ => choice(
            seq(SEMICOLON, optional(DIVISON)),
            alias($._slash_line, DIVISON),
            alias($._period_line, POINT),
        ),
        _column_list: $ => seq(
            BRACKET_LEFT,
            $.identifier,
            repeat(seq(COMMA, $.identifier)),
            BRACKET_RIGHT,
        ),
        _signed_number: $ => seq(optional(MINUS), $.number),
        // CREATE [GLOBAL TEMPORARY] TABLE t (columns, constraints) [attributes] [AS select]
        create_table: $ => seq(
            $.kw_create,
            optional(seq(choice($.kw_global, $.kw_private), $.kw_temporary)),
            $.kw_table,
            optional($._schema),
            field("table_name", $.identifier),
            optional($.relational_properties),
            optional(seq($.kw_on, $.kw_commit, choice($.kw_delete, $.kw_preserve), $.kw_rows)),
            repeat($._table_attribute),
            optional(seq($.kw_as, $.sql_statement_select)),
        ),
        relational_properties: $ => seq(
            BRACKET_LEFT,
            choice($.column_definition, $.out_of_line_constraint),
            repeat(seq(COMMA, choice($.column_definition, $.out_of_line_constraint))),
            BRACKET_RIGHT,
        ),
        column_definition: $ => prec.right(seq(
            field("column_name", $.identifier),
            optional(field("datatype", $.datatype)),
            optional($.kw_sort),
            optional(choice($.kw_visible, $.kw_invisible)),
            optional(seq($.kw_default, optional(seq($.kw_on, $.kw_null)), field("default", $.expression))),
            optional($.identity_clause),
            optional($.virtual_column_clause),
            repeat($.inline_constraint),
        )),
        // GENERATED {ALWAYS | BY DEFAULT [ON NULL]} AS IDENTITY [(options)]
        identity_clause: $ => seq(
            $.kw_generated,
            optional(choice($.kw_always, seq($.kw_by, $.kw_default, optional(seq($.kw_on, $.kw_null))))),
            $.kw_as,
            $.kw_identity,
            optional(seq(BRACKET_LEFT, repeat1($._sequence_option), BRACKET_RIGHT)),
        ),
        // [GENERATED ALWAYS] AS (expression) [VIRTUAL]
        virtual_column_clause: $ => seq(
            optional(seq($.kw_generated, $.kw_always)),
            $.kw_as,
            BRACKET_LEFT,
            $.expression,
            BRACKET_RIGHT,
            optional($.kw_virtual),
        ),
        inline_constraint: $ => prec.dynamic(1, seq(
            optional(seq($.kw_constraint, field("constraint_name", $.identifier))),
            choice(
                seq(optional($.kw_not), $.kw_null),
                $.kw_unique,
                seq($.kw_primary, $.kw_key),
                $.references_clause,
                seq($.kw_check, BRACKET_LEFT, $._condition, BRACKET_RIGHT),
            ),
            repeat($._constraint_state),
        )),
        out_of_line_constraint: $ => prec.right(seq(
            optional(seq($.kw_constraint, field("constraint_name", $.identifier))),
            choice(
                seq($.kw_unique, $._column_list),
                seq($.kw_primary, $.kw_key, $._column_list),
                seq($.kw_foreign, $.kw_key, $._column_list, $.references_clause),
                seq($.kw_check, BRACKET_LEFT, $._condition, BRACKET_RIGHT),
            ),
            repeat($._constraint_state),
        )),
        references_clause: $ => prec.right(seq(
            $.kw_references,
            optional($._schema),
            field("table_name", $.identifier),
            optional($._column_list),
            optional(seq($.kw_on, $.kw_delete, choice($.kw_cascade, seq($.kw_set, $.kw_null)))),
        )),
        _constraint_state: $ => choice(
            seq(optional($.kw_not), $.kw_deferrable),
            seq($.kw_initially, choice($.kw_immediate, $.kw_deferred)),
            $.kw_rely,
            $.kw_norely,
            $.kw_enable,
            $.kw_disable,
            $.kw_validate,
            $.kw_novalidate,
            $.using_index_clause,
        ),
        using_index_clause: $ => prec.right(seq(
            $.kw_using,
            $.kw_index,
            optional(choice(
                seq(optional($._schema), field("index_name", $.identifier)),
                seq(BRACKET_LEFT, $.create_index_body, BRACKET_RIGHT),
            )),
            repeat($._table_attribute),
        )),
        // physical attributes, storage and other table / index properties
        _table_attribute: $ => choice(
            seq($.kw_tablespace, field("tablespace", $.identifier)),
            seq(choice($.kw_pctfree, $.kw_pctused, $.kw_initrans, $.kw_maxtrans), $.number),
            $.storage_clause,
            $.kw_logging,
            $.kw_nologging,
            prec.right(seq($.kw_compress, optional($.number))),
            $.kw_nocompress,
            $.kw_cache,
            $.kw_nocache,
            prec.right(seq($.kw_parallel, optional($.number))),
            $.kw_noparallel,
            $.kw_monitoring,
            $.kw_nomonitoring,
            seq($.kw_organization, choice($.kw_heap, $.kw_index)),
            seq(choice($.kw_enable, $.kw_disable), $.kw_row, $.kw_movement),
            seq($.kw_segment, $.kw_creation, choice($.kw_immediate, $.kw_deferred)),
            seq($.kw_compute, $.kw_statistics),
            $.kw_online,
            $.kw_reverse,
            $.kw_nosort,
            $.kw_local,
            $.kw_visible,
            $.kw_invisible,
        ),
        // STORAGE (INITIAL 64K NEXT 1M MAXEXTENTS UNLIMITED FREELIST GROUPS 1 BUFFER_POOL DEFAULT)
        storage_clause: $ => seq(
            $.kw_storage,
            BRACKET_LEFT,
            repeat1($.storage_option),
            BRACKET_RIGHT,
        ),
        // an option name, then a word (UNLIMITED, KEEP, DEFAULT), a size (64K) or both (FREELIST GROUPS 1)
        storage_option: $ => prec.right(seq(
            field("name", $.identifier),
            optional(field("value", choice($.identifier, $.kw_default, $.kw_null))),
            optional(field("size", $.size_clause)),
        )),
        // integer [K | M | G | T | P | E]
        size_clause: $ => prec.right(seq($.number, optional($.size_unit))),
        size_unit: _ => token(prec(1, /[kKmMgGtTpPeE]/)),
        drop_table: $ => seq(
            $.kw_drop,
            $.kw_table,
            optional($._schema),
            field("table_name", $.identifier),
            optional(seq($.kw_cascade, $.kw_constraints)),
            optional($.kw_purge),
        ),
        truncate_table: $ => seq(
            $.kw_truncate,
            $.kw_table,
            optional($._schema),
            field("table_name", $.identifier),
            optional(seq(choice($.kw_drop, $.kw_reuse), $.kw_storage)),
            optional($.kw_cascade),
        ),
        alter_table: $ => seq(
            $.kw_alter,
            $.kw_table,
            optional($._schema),
            field("table_name", $.identifier),
            choice(
                seq($.kw_add, choice(
                    $.column_definition,
                    $.out_of_line_constraint,
                    seq(BRACKET_LEFT, choice($.column_definition, $.out_of_line_constraint),
                        repeat(seq(COMMA, choice($.column_definition, $.out_of_line_constraint))), BRACKET_RIGHT),
                )),
                seq($.kw_modify, choice(
                    $.column_definition,
                    seq(BRACKET_LEFT, $.column_definition, repeat(seq(COMMA, $.column_definition)), BRACKET_RIGHT),
                    seq($.kw_constraint, field("constraint_name", $.identifier), repeat1($._constraint_state)),
                    seq($.kw_primary, $.kw_key, repeat1($._constraint_state)),
                )),
                seq($.kw_drop, choice(
                    seq($.kw_column, $.identifier),
                    $._column_list,
                    seq($.kw_constraint, field("constraint_name", $.identifier)),
                    seq($.kw_primary, $.kw_key),
                    seq($.kw_unique, $._column_list),
                ), optional(seq($.kw_cascade, optional($.kw_constraints)))),
                seq($.kw_rename, choice(
                    seq(choice($.kw_column, $.kw_constraint), $.identifier, $.kw_to, $.identifier),
                    seq($.kw_to, $.identifier),
                )),
                seq(choice($.kw_enable, $.kw_disable), repeat($._constraint_state),
                    choice(seq($.kw_constraint, field("constraint_name", $.identifier)), seq($.kw_primary, $.kw_key), seq($.kw_all, $.kw_triggers))),
                repeat1($._table_attribute),
            ),
        ),
        // ANALYZE {TABLE | INDEX | CLUSTER} name [PARTITION (p)]
        //   {COMPUTE | ESTIMATE | DELETE} [SYSTEM] STATISTICS [FOR ...] [SAMPLE n {ROWS | PERCENT}]
        //   | VALIDATE {STRUCTURE [CASCADE] [ONLINE | OFFLINE] | REF UPDATE [SET DANGLING TO NULL]} [INTO t]
        //   | LIST CHAINED ROWS [INTO t]
        analyze_statement: $ => seq(
            $.kw_analyze,
            choice($.kw_table, $.kw_index, $.kw_cluster),
            $.referenced_element,
            optional($._partition_extension_clause),
            choice(
                seq(
                    choice($.kw_compute, $.kw_estimate, $.kw_delete),
                    optional($.kw_system),
                    $.kw_statistics,
                    repeat(choice(
                        // FOR TABLE, FOR ALL [INDEXED | LOCAL] COLUMNS | INDEXES [SIZE n], FOR COLUMNS c [SIZE n], ...
                        seq($.kw_for, repeat1(choice($.kw_table, $.kw_all, $.identifier, seq($.kw_size, $.number), COMMA))),
                        seq($.kw_sample, $.number, choice($.kw_rows, $.kw_percent)),
                    )),
                ),
                seq($.kw_validate, repeat1(choice($.kw_update, $.kw_set, $.kw_to, $.kw_null, $.identifier))),
                seq($.kw_list, $.identifier, $.kw_rows),
            ),
            optional(seq($.kw_into, $.referenced_element)),
        ),
        // ALTER INDEX i {REBUILD [PARTITION p] [attributes] | RENAME TO j | UNUSABLE | COALESCE | COMPILE
        //   | ENABLE | DISABLE | {MONITORING | NOMONITORING} USAGE | attributes (VISIBLE, PARALLEL 4, ...)}
        alter_index: $ => seq(
            $.kw_alter,
            $.kw_index,
            optional($._schema),
            field("index_name", $.identifier),
            choice(
                seq($.kw_rebuild, optional(seq(choice($.kw_partition, $.kw_subpartition), $.identifier)),
                    repeat($._table_attribute)),
                seq($.kw_rename, $.kw_to, $.identifier),
                $.kw_unusable,
                $.kw_coalesce,
                $.kw_compile,
                $.kw_enable,
                $.kw_disable,
                seq(choice($.kw_monitoring, $.kw_nomonitoring), $.kw_usage),
                repeat1($._table_attribute),
            ),
        ),
        // CREATE MATERIALIZED VIEW mv [(columns)] [attributes] [BUILD ...] [REFRESH ... | NEVER REFRESH]
        //   [{ENABLE | DISABLE} QUERY REWRITE] AS subquery
        create_materialized_view: $ => seq(
            $.kw_create,
            $.kw_materialized,
            $.kw_view,
            optional($._schema),
            field("view_name", $.identifier),
            optional($._column_list),
            repeat(choice(
                $._table_attribute,
                seq($.kw_build, choice($.kw_immediate, $.kw_deferred)),
                seq($.kw_on, $.kw_prebuilt, $.kw_table),
                $.using_index_clause,
                $._mview_refresh_clause,
                seq(choice($.kw_enable, $.kw_disable), $.kw_query, $.kw_rewrite),
            )),
            $.kw_as,
            $.sql_statement_select,
        ),
        // REFRESH [FAST | COMPLETE | FORCE] [ON {DEMAND | COMMIT}] [START WITH d] [NEXT d] [WITH {PRIMARY KEY | ROWID}]
        _mview_refresh_clause: $ => prec.right(choice(
            seq($.kw_never, $.kw_refresh),
            seq($.kw_refresh, repeat(choice(
                $.kw_fast,
                $.kw_complete,
                $.kw_force,
                seq($.kw_on, choice($.kw_demand, $.kw_commit)),
                seq($.kw_with, choice(seq($.kw_primary, $.kw_key), $.kw_rowid)),
            ))),
        )),
        // CREATE MATERIALIZED VIEW LOG ON t [attributes] [WITH {PRIMARY KEY | ROWID | SEQUENCE | (columns)}, ...]
        //   [{INCLUDING | EXCLUDING} NEW VALUES]
        create_materialized_view_log: $ => seq(
            $.kw_create,
            $.kw_materialized,
            $.kw_view,
            $.kw_log,
            $.kw_on,
            optional($._schema),
            field("table_name", $.identifier),
            repeat(choice(
                $._table_attribute,
                // WITH {OBJECT ID | PRIMARY KEY | ROWID | SEQUENCE | COMMIT SCN}, ... [(columns)] | WITH (columns)
                seq($.kw_with, choice(
                    seq($._mview_log_with_item, repeat(seq(COMMA, $._mview_log_with_item)), optional($._column_list)),
                    $._column_list,
                )),
                seq(choice($.kw_including, $.kw_excluding), $.kw_new, $.kw_values),
            )),
        ),
        _mview_log_with_item: $ => choice(
            seq($.kw_object, $.kw_id),
            seq($.kw_primary, $.kw_key),
            $.kw_rowid,
            $.kw_sequence,
            seq($.kw_commit, $.kw_scn),
        ),
        drop_materialized_view: $ => seq(
            $.kw_drop,
            $.kw_materialized,
            $.kw_view,
            optional($.kw_log),
            optional($.kw_on),
            optional($._schema),
            field("view_name", $.identifier),
            optional(seq($.kw_preserve, $.kw_table)),
        ),
        // CREATE [BIGFILE | SMALLFILE] [TEMPORARY | UNDO] TABLESPACE ts {DATAFILE | TEMPFILE} 'f' [SIZE n] [REUSE]
        //   [AUTOEXTEND {OFF | ON [NEXT n] [MAXSIZE {UNLIMITED | n}]}], ... [attributes]
        create_tablespace: $ => seq(
            $.kw_create,
            optional(choice($.kw_bigfile, $.kw_smallfile)),
            optional(choice($.kw_temporary, $.kw_undo)),
            $.kw_tablespace,
            field("tablespace_name", $.identifier),
            optional(seq(
                choice($.kw_datafile, $.kw_tempfile),
                $.file_specification,
                repeat(seq(COMMA, $.file_specification)),
            )),
            // LOGGING, ONLINE, EXTENT MANAGEMENT LOCAL UNIFORM SIZE 1M, SEGMENT SPACE MANAGEMENT AUTO, BLOCKSIZE 8K, ...
            repeat(choice($.identifier, $.size_clause, $.storage_clause, $.kw_default, $.kw_online, $.kw_logging, $.kw_nologging)),
        ),
        file_specification: $ => prec.right(seq(
            $.literal_string,
            repeat(choice(
                seq($.kw_size, $.size_clause),
                $.kw_reuse,
                seq($.kw_autoextend, choice(
                    $.kw_off,
                    seq($.kw_on, optional(seq($.kw_next, $.size_clause)),
                        optional(seq($.kw_maxsize, choice($.kw_unlimited, $.size_clause)))),
                )),
            )),
        )),
        drop_tablespace: $ => seq(
            $.kw_drop,
            $.kw_tablespace,
            field("tablespace_name", $.identifier),
            optional(seq($.kw_including, $.kw_contents, optional(seq(choice($.kw_and, $.kw_keep), $.kw_datafiles)),
                optional(seq($.kw_cascade, $.kw_constraints)))),
        ),
        // CREATE SEQUENCE s [INCREMENT BY n] [START WITH n] [MAXVALUE n | NOMAXVALUE] ...
        create_sequence: $ => seq(
            $.kw_create,
            $.kw_sequence,
            optional($._schema),
            field("sequence_name", $.identifier),
            repeat($._sequence_option),
        ),
        alter_sequence: $ => seq(
            $.kw_alter,
            $.kw_sequence,
            optional($._schema),
            field("sequence_name", $.identifier),
            repeat1($._sequence_option),
        ),
        drop_sequence: $ => seq(
            $.kw_drop,
            $.kw_sequence,
            optional($._schema),
            field("sequence_name", $.identifier),
        ),
        _sequence_option: $ => choice(
            seq($.kw_increment, $.kw_by, $._signed_number),
            seq($.kw_start, $.kw_with, $._signed_number),
            seq(choice($.kw_maxvalue, $.kw_minvalue, $.kw_cache), $._signed_number),
            $.kw_nomaxvalue,
            $.kw_nominvalue,
            $.kw_cycle,
            $.kw_nocycle,
            $.kw_nocache,
            $.kw_order,
            $.kw_noorder,
            $.kw_keep,
            $.kw_nokeep,
        ),
        // CREATE [UNIQUE | BITMAP] INDEX i ON t (expr [ASC | DESC], ...) [attributes]
        create_index: $ => seq(
            $.kw_create,
            $.create_index_body,
        ),
        create_index_body: $ => prec.right(seq(
            optional(choice($.kw_unique, $.kw_bitmap)),
            $.kw_index,
            optional($._schema),
            field("index_name", $.identifier),
            $.kw_on,
            optional($._schema),
            field("table_name", $.identifier),
            BRACKET_LEFT,
            $._index_expression,
            repeat(seq(COMMA, $._index_expression)),
            BRACKET_RIGHT,
            repeat($._table_attribute),
        )),
        _index_expression: $ => seq($.expression, optional(choice($.kw_asc, $.kw_desc))),
        drop_index: $ => seq(
            $.kw_drop,
            $.kw_index,
            optional($._schema),
            field("index_name", $.identifier),
            optional($.kw_force),
            optional($.kw_online),
        ),
        // CREATE [OR REPLACE] [[NO] FORCE] VIEW v [(columns)] AS select [WITH READ ONLY | WITH CHECK OPTION]
        create_view: $ => seq(
            $.create_obj,
            optional(seq(optional($.kw_no), $.kw_force)),
            optional($._editionable_noneditionable),
            $.kw_view,
            optional($._schema),
            field("view_name", $.identifier),
            optional($._column_list),
            $.kw_as,
            $.sql_statement_select,
            optional(seq($.kw_with, choice(seq($.kw_read, $.kw_only), seq($.kw_check, $.kw_option)),
                optional(seq($.kw_constraint, $.identifier)))),
        ),
        drop_view: $ => seq(
            $.kw_drop,
            $.kw_view,
            optional($._schema),
            field("view_name", $.identifier),
            optional(seq($.kw_cascade, $.kw_constraints)),
        ),
        // CREATE [OR REPLACE] [PUBLIC] SYNONYM s FOR [schema.]object[@dblink]
        create_synonym: $ => seq(
            $.create_obj,
            optional($.kw_public),
            $.kw_synonym,
            optional($._schema),
            field("synonym_name", $.identifier),
            $.kw_for,
            $.referenced_element,
        ),
        // CREATE [OR REPLACE] DIRECTORY d AS 'path'
        create_directory: $ => seq(
            $.create_obj,
            $.kw_directory,
            field("directory_name", $.identifier),
            $.kw_as,
            $.literal_string,
        ),
        drop_directory: $ => seq(
            $.kw_drop,
            $.kw_directory,
            field("directory_name", $.identifier),
        ),
        drop_synonym: $ => seq(
            $.kw_drop,
            optional($.kw_public),
            $.kw_synonym,
            optional($._schema),
            field("synonym_name", $.identifier),
            optional($.kw_force),
        ),
        // COMMENT ON {TABLE t | COLUMN t.c | MATERIALIZED VIEW v} IS 'text'
        comment_on: $ => seq(
            $.kw_comment,
            $.kw_on,
            choice(
                seq($.kw_table, $.referenced_element),
                seq($.kw_column, $.referenced_element),
                seq($.kw_materialized, $.kw_view, $.referenced_element),
            ),
            $.kw_is,
            $.literal_string,
        ),
        // GRANT privilege, ... [ON object] TO grantee, ... [WITH {GRANT | ADMIN} OPTION]
        grant_statement: $ => seq(
            $.kw_grant,
            $.privilege,
            repeat(seq(COMMA, $.privilege)),
            optional(seq($.kw_on, $.referenced_element)),
            $.kw_to,
            $.identifier,
            repeat(seq(COMMA, $.identifier)),
            optional(seq($.kw_with, choice($.kw_grant, $.kw_admin), $.kw_option)),
        ),
        revoke_statement: $ => seq(
            $.kw_revoke,
            $.privilege,
            repeat(seq(COMMA, $.privilege)),
            optional(seq($.kw_on, $.referenced_element)),
            $.kw_from,
            $.identifier,
            repeat(seq(COMMA, $.identifier)),
        ),
        // a system privilege, object privilege or role: one or more words
        privilege: $ => repeat1($.identifier),
        // ALTER SESSION SET parameter = value ...; ALTER SESSION ENABLE PARALLEL DML,
        // FORCE PARALLEL QUERY PARALLEL 4, CLOSE DATABASE LINK l, ... (words)
        alter_session: $ => seq(
            $.kw_alter,
            $.kw_session,
            choice(
                seq(
                    $.kw_set,
                    repeat1(choice(
                        seq($.identifier, EQUAL, choice($.identifier, $.literal_string, $._signed_number)),
                        // EVENTS 'trace name ...'
                        seq($.identifier, $.literal_string),
                    )),
                ),
                repeat1(choice($.identifier, $.number)),
            ),
        ),
        // ALTER SYSTEM SET p = v [, v] [SCOPE = SPFILE] [SID = '*'], FLUSH SHARED_POOL, CHECKPOINT,
        // KILL SESSION 'sid,serial#' IMMEDIATE, ARCHIVE LOG CURRENT, ... (words, values, `=` and `,`)
        alter_system: $ => seq(
            $.kw_alter,
            $.kw_system,
            repeat1(choice($.identifier, $.literal_string, $._signed_number, EQUAL, COMMA)),
        ),
        // EXPLAIN PLAN [SET STATEMENT_ID = 'x'] [INTO t] FOR statement
        explain_plan: $ => seq(
            $.kw_explain,
            $.kw_plan,
            optional(seq($.kw_set, $.identifier, EQUAL, $.literal_string)),
            optional(seq($.kw_into, $.referenced_element)),
            $.kw_for,
            choice(
                $.sql_statement_select,
                $.sql_statement_insert,
                $.sql_statement_update,
                $.sql_statement_delete,
                $.sql_statement_merge,
            ),
        ),
        // CREATE USER u IDENTIFIED BY password [DEFAULT TABLESPACE t] [QUOTA ...] ...
        create_user: $ => seq(
            choice($.kw_create, $.kw_alter),
            $.kw_user,
            field("user_name", $.identifier),
            repeat1($._user_attribute),
        ),
        _user_attribute: $ => choice(
            seq($.kw_identified, $.kw_by, $.identifier),
            seq($.kw_identified, choice($.kw_externally, $.kw_globally)),
            seq(optional(choice($.kw_default, $.kw_temporary)), $.kw_tablespace, $.identifier),
            seq($.kw_quota, choice(seq($.number, optional($.identifier)), $.kw_unlimited), $.kw_on, $.identifier),
            seq($.kw_profile, $.identifier),
            seq($.kw_account, choice($.kw_lock, $.kw_unlock)),
            seq($.kw_password, $.kw_expire),
            seq($.kw_default, $.kw_role, choice(
                seq($.identifier, repeat(seq(COMMA, $.identifier))),
                seq($.kw_all, optional(seq($.kw_except, $.identifier, repeat(seq(COMMA, $.identifier))))),
                $.kw_none,
            )),
        ),
        drop_user: $ => seq(
            $.kw_drop,
            $.kw_user,
            field("user_name", $.identifier),
            optional($.kw_cascade),
        ),
        // SQL*Plus: one line, no terminator (SET SERVEROUTPUT ON, PROMPT text,
        // SPOOL file, @script, EXIT, WHENEVER SQLERROR EXIT, DEFINE x = y, ...)
        sqlplus_command: $ => token(choice(
            /@@?[^\s@][^\r\n]*/,
            // fork: every command of the SQL*Plus reference, abbreviated down to its
            // shortest form (SPO, SHO, TIMI); a line ending in ` -` continues on the next one.
            // No precedence over names: `SAVEPOINT` and `REMOVE_x` are not SAV[E] and REM[ARK]
            new RegExp(`(${SQLPLUS_COMMANDS})(;|[ \\t]${SQLPLUS_REST})?`, 'i'),
            // SET takes a variable and a value: SET CONSTRAINTS and SET ROLE stay SQL statements
            new RegExp(`SET[ \\t]+(${SQLPLUS_SET_VARIABLES})[ \\t;]${SQLPLUS_REST}`, 'i'),
            // HOST shorthand (`!ls`); a `.` line ends a block in the buffer without running it
            /![^\r\n]*/,
            /\.[ \t]*/,
        )),
        _drop_statement: $ => choice(
            $.drop_function,
            $.drop_procedure,
            $.drop_package,
            $.drop_type,
            $.drop_type_body,
            $.drop_trigger,
            $.drop_library,
        ),
        drop_procedure: $ => seq(
            $.kw_drop,
            $.kw_procedure,
            $.referenced_element,
            SEMICOLON,
        ),
        drop_function: $ => seq(
            $.kw_drop,
            $.kw_function,
            $.referenced_element,
            SEMICOLON,
        ),
        drop_library: $ => seq(
            $.kw_drop,
            $.kw_library,
            $.identifier,
            SEMICOLON,
        ),
        drop_trigger: $ => seq(
            $.kw_drop,
            $.kw_trigger,
            $.referenced_element,
            SEMICOLON,
        ),
        drop_type: $ => seq(
            $.kw_drop,
            $.kw_type,
            $.referenced_element,
            optional(choice($.kw_force,$.kw_validate)),
            SEMICOLON,
        ),
        drop_type_body: $ => seq(
            $.kw_drop,
            $.kw_type,
            $.kw_body,
            $.referenced_element,
            SEMICOLON,
        ),
        drop_package: $ => seq(
            $.kw_drop,
            $.kw_package,
            optional($.kw_body),
            $.referenced_element,
            SEMICOLON,
        ),
        _create_statement: $ => choice(
            $.create_package,
            $.create_package_body,
            $.create_procedure,
            $.create_function,
            $.create_trigger,
            $.create_type,
            $.create_type_body,
        ),
        create_trigger: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_trigger,
            optional($._schema),
            field("trigger_name", $.identifier),
            optional($.sharing_clause),
            repeat($.default_collation_clause),
            choice(
                $._simple_dml_trigger,
                $._instead_of_dml_trigger,
                $._compound_dml_trigger,
                $._system_trigger,
            ),
            optional(DIVISON),
        ),
        create_library: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_library,
            optional($._schema),
            field("library_name", $.identifier),
            optional($.sharing_clause),
            $._is_as,
            choice(
                seq($.literal_string),
                seq($.literal_string,$.kw_in,$.identifier),
            ),
            optional(seq($.kw_agent,$.literal_string)),
            optional(seq($.kw_credential,$.referenced_element)),
            SEMICOLON,
            optional(DIVISON),
        ),
        create_type: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_type,
            optional($._schema),
            field("type_name", $.identifier),
            optional($.kw_force),
            optional(seq($.kw_oid,$.literal_string)),
            optional($.sharing_clause),
            optional($.default_collation_clause),
            repeat(choice($.invoker_rights_clause,$.accessible_by_clause)),
            choice(
                $._object_base_type_def,
                $._object_subtype_def,
            ),
            // fork: a type specification ends with `;` and/or a `/` line (not END)
            choice(
                $.end_obj_named,
                seq(SEMICOLON, optional(DIVISON)),
                DIVISON,
            ),
        ),
        create_type_body: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_type,
            $.kw_body,
            optional($._schema),
            field("type_name", $.identifier),
            optional($.sharing_clause),
            $._is_as,
            choice($._subprog_decl_in_type, $.element_spec_map_order_function_spec),
            // fork: members follow each other (each ends with its own END;)
            repeat(seq(optional(COMMA),choice($._subprog_decl_in_type, $.element_spec_map_order_function_spec))),
            $.end_obj_named,
            optional(DIVISON),
        ),
        create_function: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_function,
            optional($._schema),
            field("fnc_name", $.identifier),
            optional($.parameter_declaration),
            $.return_declaration,
            optional($.sharing_clause),
            repeat($._function_properties),
            choice(
                seq(
                    $._is_as,
                    choice(
                        seq($.call_spec_ext, $.end_obj_named),
                        seq(repeat($._declare_section_element),$.body),
                    ),
                ),
                // fork: a user-defined aggregate has no body (... AGGREGATE USING impl_type;)
                seq($.aggregate_clause, SEMICOLON),
            ),
            optional(DIVISON),
        ),
        create_procedure: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_procedure,
            optional($._schema),
            field("prc_name", $.identifier),
            optional($.parameter_declaration),
            optional($.sharing_clause),
            repeat($._procedure_properties),
            $._is_as,
            choice(
                seq($.call_spec_ext, $.end_obj_named),
                seq(repeat($._declare_section_element),$.body),
            ),
            optional(DIVISON),
        ),
        create_package: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_package,
            optional($._schema),
            field("package_name", $.identifier),
            optional($.sharing_clause),
            repeat($._package_property_element),
            $._is_as,
            repeat1($._item_list_1),
            $.end_obj_named,
            optional(DIVISON),
        ),
        create_package_body: $ => seq(
            $.create_obj,
            optional($._editionable_noneditionable),
            $.kw_package,
            $.kw_body,
            optional($._schema),
            field("package_name", $.identifier),
            optional($.sharing_clause),
            $._is_as,
            repeat1($._declare_section_element),
            choice(
                $.end_obj_named,
                // fork: the initialization part (BEGIN ... [EXCEPTION ...] END name;)
                $.body,
            ),
            optional(DIVISON),
        ),
        _package_property_element: $ => choice(
            $.default_collation_clause,
            $.invoker_rights_clause,
            $.accessible_by_clause,
        ),
        _alter_statement: $ => seq(
            choice(
                $.alter_trigger,
                $.alter_package,
                $.alter_function,
                $.alter_procedure,
                $.alter_library,
                $.alter_type,
            ),
        ),
        alter_package: $ => seq(
            $.kw_alter,
            $.kw_package,
            optional($._schema),
            field("obj_name", $.identifier),
            choice(
                $._compile_clause,
                $._editionable_noneditionable,
            ),
            SEMICOLON,
        ),
        alter_procedure: $ => seq(
            $.kw_alter,
            $.kw_procedure,
            optional($._schema),
            field("obj_name", $.identifier),
            choice(
                $._compile_clause,
                $._editionable_noneditionable,
            ),
            SEMICOLON,
        ),
        alter_function: $ => seq(
            $.kw_alter,
            $.kw_function,
            optional($._schema),
            field("obj_name", $.identifier),
            choice(
                $._compile_clause,
                $._editionable_noneditionable,
            ),
            SEMICOLON,
        ),
        alter_trigger: $ => seq(
            $.kw_alter,
            $.kw_trigger,
            optional($._schema),
            field("trigger_name", $.identifier),
            choice(
                $._compile_clause,
                $._editionable_noneditionable,
                $._enable_disable,
                $._rename_to,
            ),
            SEMICOLON,
        ),
        alter_library: $ => seq(
            $.kw_alter,
            $.kw_library,
            optional($._schema),
            field("obj_name", $.identifier),
            choice(
                $._compile_clause,
                $._editionable_noneditionable,
            ),
            SEMICOLON,
        ),
        alter_type: $ => seq(
            $.kw_alter,
            $.kw_type,
            optional($._schema),
            field("type_name", $.identifier),
            choice(
                $._compile_clause,
                $._editionable_noneditionable,
                $.kw_reset,
                $._final_instantiable,
                $.alter_type_replace,
                $._alter_type_alter_x,
            ),
            optional($.dependent_handling_clause),
            SEMICOLON,
        ),
        _alter_type_alter_x: $ => seq(
            choice(
                $.alter_method_spec,
                $.alter_attribute_definition,
                $.alter_collection_clause,
            ),
        ),
        alter_method_spec: $ => seq(
            $.alter_method_spec_element,
            repeat(seq(COMMA, $.alter_method_spec_element)),
        ),
        alter_method_spec_element: $ => seq(
            choice(
                $.kw_add,
                $.kw_drop,
            ),
            choice(
                $.element_spec_map_order_function_spec,
                $.element_spec_subprogram_spec,
            ),
        ),
        alter_collection_clause: $ => seq(
          $.kw_modify,
          choice(
            seq($.kw_limit, $._literal_number),
            seq($.kw_element, $.kw_type, $.datatype),
          ),
        ),
        alter_attribute_definition: $ => choice(
          $.alter_attribute_definition_add_modify,
          $.alter_attribute_definition_drop,
        ),
        alter_attribute_definition_drop: $ => seq(
          $.kw_drop,
          $.kw_attribute,
          $.alter_attribute_definition_attribute,
        ),
        alter_attribute_definition_add_modify: $ => seq(
            choice(
                $.kw_add,
                $.kw_modify,
            ),
            $.kw_attribute,
            $.alter_attribute_definition_attribute_datatype,
        ),
        alter_attribute_definition_attribute: $ => choice(
            $.identifier,
            seq(
                BRACKET_LEFT,
                $.identifier,
                repeat(seq(COMMA, $.identifier)),
                BRACKET_RIGHT,
            ),
        ),
        alter_attribute_definition_attribute_datatype: $ => choice(
            $.alter_attribute_definition_attribute_datatype_element,
            seq(
                BRACKET_LEFT,
                $.alter_attribute_definition_attribute_datatype_element,
                repeat(seq(COMMA, $.alter_attribute_definition_attribute_datatype_element)),
                BRACKET_RIGHT,
            ),
        ),
        alter_attribute_definition_attribute_datatype_element: $ => seq(
            $.identifier,
            $.datatype,
        ),
        alter_type_replace: $ => seq(
            $.kw_replace,
            repeat(choice($.invoker_rights_clause, $.accessible_by_clause)),
            $.kw_as,
            $.kw_object,
            $.type_attribute_datatype_element_spec,
        ),
        type_attribute_datatype_element_spec: $ => seq(
            BRACKET_LEFT,
            $.identifier,
            $.datatype,
            repeat(
                seq(COMMA, $.identifier, $.datatype),
            ),
            repeat(
                seq(COMMA, $.element_spec),
            ),
            BRACKET_RIGHT,
        ),
        _subprog_decl_in_type: $ => choice(
            $.func_decl_in_type,
            $.proc_decl_in_type,
            $.element_spec_constructor_spec,
        ),
        proc_decl_in_type: $ => seq(
            optional($._method_kind),
            $.kw_procedure,
            field("prc_name", $.identifier),
            optional($.parameter_declaration),
            $._is_as,
            choice(
                $.call_spec_ext,
                seq(repeat($._declare_section_element),$.body),
            ),
        ),
        func_decl_in_type: $ => seq(
            optional($._method_kind),
            $.kw_function,
            field("fnc_name", $.identifier),
            optional($.parameter_declaration),
            $.return_declaration,
            repeat(
                choice(
                    $.invoker_rights_clause,
                    $.accessible_by_clause,
                    $.parallel_enable_clause,
                    $.result_cache_clause,
                    $.kw_deterministic,
                ),
            ),
            optional($.kw_pipelined),
            $._is_as,
            choice(
                $.call_spec_ext,
                seq(repeat($._declare_section_element),$.body),
            ),
        ),
        // fork: [OVERRIDING] [NOT] FINAL ... MEMBER | STATIC, before a method of a type body
        _method_kind: $ => seq(
            repeat($.inheritance_clause),
            choice($.kw_member, $.kw_static),
        ),
        element_spec: $ => seq(
            // fork: OVERRIDING FINAL MEMBER ...
            repeat($.inheritance_clause),
            repeat1(
                choice(
                    $.element_spec_subprogram_spec,
                    $.element_spec_map_order_function_spec,
                    $.element_spec_constructor_spec,
                ),
            ),
        ),
        element_spec_constructor_spec: $ => seq(
            optional($.kw_final),
            optional($.kw_instantiable),
            $.kw_constructor,
            $.kw_function,
            field("name",$.identifier),
            optional(
                seq(
                    BRACKET_LEFT,
                    choice(
                        seq(
                            $.kw_self,
                            $.kw_in,
                            $.kw_out,
                            optional($.kw_nocopy),
                            $.identifier,
                            repeat(
                                seq(
                                    COMMA,
                                    $.parameter_declaration_element,
                                ),
                            ),
                        ),
                        seq(
                            $.parameter_declaration_element,
                            repeat(
                                seq(
                                    COMMA,
                                    $.parameter_declaration_element,
                                ),
                            ),
                        ),
                    ),
                    BRACKET_RIGHT,
                ),
            ),
            $.kw_return,
            $.kw_self,
            $.kw_as,
            $.kw_result,
            optional(
                choice(
                    $.element_spec_is_as_call_spec,
                    // fork: the constructor of a type body
                    seq($._is_as, repeat($._declare_section_element), $.body),
                ),
            )
        ),
        element_spec_map_order_function_spec: $ => seq(
            choice(
                $.kw_map,
                $.kw_order,
            ),
            $.kw_member,
            $.element_spec_function_spec,
        ),
        element_spec_subprogram_spec: $ => seq(
            choice(
                $.kw_member,
                $.kw_static,
            ),
            choice(
                $.element_spec_procedure_spec,
                $.element_spec_function_spec,
            ),
        ),
        element_spec_procedure_spec: $ => seq(
            $.kw_procedure,
            field("prc_name", $.identifier),
            optional($.parameter_declaration),
            optional($.element_spec_is_as_call_spec),
        ),
        element_spec_function_spec: $ => seq(
            $.kw_function,
            field("fnc_name", $.identifier),
            optional($.parameter_declaration),
            $.return_declaration,
            repeat($._function_properties),
            optional(
                choice(
                    $.element_spec_is_as_call_spec,
                    // fork: MAP / ORDER MEMBER FUNCTION of a type body
                    seq($._is_as, repeat($._declare_section_element), $.body),
                ),
            ),
        ),
        element_spec_is_as_call_spec: $ => seq(
            $._is_as,
            $.call_spec_ext,
        ),
        dependent_handling_clause: $ => choice(
            $.kw_invalidate,
            $._dependent_handling_clause_cascade,

        ),
        _dependent_handling_clause_cascade: $ => seq(
            $.kw_cascade,
            optional(
                choice(
                    $._dependent_handling_clause_convert,
                    $._dependent_handling_clause_including,
                ),
            ),
            optional(
                seq(
                    optional($.kw_force),
                    $.exceptions_clause,
                ),
            )
        ),
        _dependent_handling_clause_including: $ => seq(
            optional($.kw_not),
            $.kw_including,
            $.kw_table,
            $.kw_data,
        ),
        _dependent_handling_clause_convert: $ => seq(
            $.kw_convert,
            $.kw_to,
            $.kw_substitutable,
        ),
        exceptions_clause: $ => seq(
            $.kw_exceptions,
            $.kw_into,
            $.referenced_element,
        ),
        exception_handler: $ => seq(
            $.kw_when,
            choice(
                $.kw_others,
                seq($.referenced_element, repeat(seq($.kw_or,$.referenced_element))),
            ),
            $.kw_then,
            repeat1($.statement),
        ),
        inheritance_clause: $ => seq(
            optional($.kw_not),
            prec(2,choice(
                $.kw_instantiable,
                $.kw_final,
                $.kw_overriding,
                $.kw_persistable,
            )),
        ),
        _final_instantiable: $ => seq(
            optional($.kw_not),
            choice(
                $.kw_instantiable,
                $.kw_final,
            ),
        ),
        call_spec_ext:$ => choice(
            $.java_declaration,
            $.c_declaration,
        ),
        java_declaration:$ => seq(
            $.kw_language,
            $.kw_java,
            $.kw_name,
            field("name",$.literal_string),
        ),
        c_declaration:$ => seq(
            choice(
                seq($.kw_language, $.kw_c),
                $.kw_external,
            ),
            choice(
                seq($.library_name, optional($.name_name)),
                seq($.name_name, optional($.library_name)),
            ),
            optional($.agent_in),
            optional($.with_context),
            optional($.external_parameters),
        ),
        library_name: $ => seq(
            $.kw_library,
            field("library",$.identifier),
        ),
        name_name: $ => seq(
            $.kw_name,
            $._quoted_identifier,
        ),
        with_context: $ => seq(
            $.kw_with,
            $.kw_context,
        ),
        agent_in: $ => seq(
            $.kw_agent,
            $.kw_in,
            BRACKET_LEFT,
            field("argument",$.identifier),
            repeat(
                seq(COMMA, field("argument",$.identifier))
            ),
            BRACKET_RIGHT,
        ),
        external_parameters: $ => seq(
            $.kw_parameters,
            BRACKET_LEFT,
            $.external_parameter,
            repeat(
                seq(COMMA, $.external_parameter)
            ),
            BRACKET_RIGHT,
        ),
        external_parameter: $ => choice(
            $.kw_context,
            $.external_parameter_self,
            $.external_parameter_param,
        ),
        external_parameter_self: $ => seq(
            $.kw_self,
            choice(
                $.kw_tdo,
                $.external_parameter_property,
            ),
        ),
        external_parameter_param: $ => seq(
            choice(
                $.kw_return,
                $.identifier,
            ),
            optional($.external_parameter_property),
            optional($.by_reference),
            optional($.identifier),
        ),
        external_parameter_property: $ => choice(
            $.kw_length,
            $.kw_duration,
            $.kw_maxlen,
            $.kw_charsetid,
            $.kw_charsetfrom,
            seq($.kw_indicator,optional(choice($.kw_struct,$.kw_tdo))),
        ),
        by_reference: $ => seq(
            $.kw_by,
            $.kw_reference,
        ),
        _compile_clause: $ => seq(
            $.kw_compile,
            optional($.kw_debug),
            optional(
                choice(
                    $.kw_package,
                    $.kw_specification,
                    $.kw_body,
                ),
            ),
            repeat($.compiler_parameter_clause),
            optional($.reuse_settings),
        ),
        compiler_parameter_clause: $ => seq(
            field("compile_parameter_name", $.identifier),
            EQUAL,
            field("compile_parameter_value", $._literal),
        ),
        _editionable_noneditionable: $ => choice(
            $.kw_editionable,
            $.kw_noneditionable,
        ),
        sharing_clause: $ => choice(
            $.kw_metadata,
            $.kw_none,
        ),
        _compound_dml_trigger: $ => seq(
            $.kw_for,
            $.dml_event_clause,
            optional($._referencing_clause),
            optional($._trigger_edition_clause),
            optional($._trigger_ordering_clause),
            optional($._enable_disable),
            optional(seq($.kw_when,$._condition_bracket)),
            $._compound_trigger_body,
        ),
        _system_trigger: $ => seq(
            $._before_after_instead_of,
            choice(
                $._database_event_list_or,
                $._ddl_event_list_or,
            ),
            $.kw_on,
            choice(
                // fork: ON SCHEMA is the trigger owner's schema; ON s.SCHEMA names it
                seq(optional(seq($.identifier,POINT)),$.kw_schema),
                seq(optional($.kw_pluggable),$.kw_database),
            ),
            optional($._trigger_ordering_clause),
            optional($._enable_disable),
            $._trigger_body,
        ),
        _database_event_list_or: $ => seq(
            $._database_event,
            repeat(seq($.kw_or,$._database_event)),
        ),
        // fork: the timing (BEFORE / AFTER) precedes the event list, once (AFTER LOGON ON DATABASE)
        _database_event: $ => choice(
            $.kw_startup,
            $.kw_shutdown,
            $.kw_db_role_change,
            $.kw_servererror,
            $.kw_logon,
            $.kw_logoff,
            $.kw_suspend,
            $.kw_clone,
            $.kw_unplug,
            seq($.kw_set,$.kw_container),
        ),
        _ddl_event_list_or: $ => seq(
            $._ddl_event,
            repeat(seq($.kw_or,$._ddl_event)),
        ),
        _ddl_event: $ => choice(
            $.kw_alter,
            $.kw_analyze,
            seq($.kw_associate,$.kw_statistics),
            $.kw_audit,
            $.kw_comment,
            $.kw_create,
            seq($.kw_disassociate,$.kw_statistics),
            $.kw_drop,
            $.kw_grant,
            $.kw_noaudit,
            $.kw_rename,
            $.kw_revoke,
            $.kw_truncate,
            $.kw_ddl,
        ),
        _instead_of_dml_trigger: $ => seq(
            $.kw_instead,
            $.kw_of,
            choice($.kw_delete, $.kw_insert, $.kw_update),
            repeat(seq($.kw_or, choice($.kw_delete, $.kw_insert, $.kw_update))),
            $.kw_on,
            optional($._nested_table),
            $.referenced_element,
            optional($._referencing_clause),
            optional($._for_each_row),
            optional($._trigger_edition_clause),
            optional($._trigger_ordering_clause),
            optional($._enable_disable),
            $._trigger_body,
        ),
        _simple_dml_trigger: $ => seq(
            choice($.kw_before, $.kw_after),
            $.dml_event_clause,
            optional($._referencing_clause),
            optional($._for_each_row),
            optional($._trigger_edition_clause),
            optional($._trigger_ordering_clause),
            optional($._enable_disable),
            optional(seq($.kw_when,$._condition_bracket)),
            $._trigger_body,
        ),
        _compound_trigger_body: $ => seq(
            $.kw_compound,
            $.kw_trigger,
            repeat($._declare_section_element),
            $._timing_point_section,
        ),
        _timing_point_section: $ => seq(
            $._timing_point,
            $.kw_is,
            $.kw_begin,
            repeat1($.statement),
            optional($.exception_block),
            $.end_obj_named,
        ),
        _timing_point: $ => seq(
            $._before_after_instead_of,
            choice($.kw_statement,seq($.kw_each,$.kw_row)),
        ),
        _trigger_body: $ => choice(
            // BEGIN ... END [name];
            seq($.plsql_block, SEMICOLON),
            // TODO CALL
        ),
        _before_after_instead_of: $ => choice(
            $.kw_before,
            $.kw_after,
            seq($.kw_instead,$.kw_of),
        ),
        _nested_table: $ => seq(
            $.kw_nested,
            $.kw_table,
            $.referenced_element,
            $.kw_of,
        ),
        _for_each_row: $ => seq(
            $.kw_for,
            $.kw_each,
            $.kw_row,
        ),
        _trigger_ordering_clause: $ => seq(
            choice($.kw_follows,$.kw_precedes),
            $.referenced_element_repeat,
        ),
        _trigger_edition_clause: $ => seq(
            optional(choice($.kw_forward,$.kw_reverse)),
            $.kw_crossedition,
        ),
        _referencing_clause: $ => seq(
            $.kw_referencing,
            repeat1(
                seq(
                    choice($.kw_old,$.kw_new,$.kw_parent),
                    $.kw_as,
                    $.identifier,
                ),
            ),
        ),
        _condition_bracket: $ => seq(
            BRACKET_LEFT,
            $._condition,
            BRACKET_RIGHT,
        ),
        _condition: $ => seq(
            $.expression,
        ),
        dml_event_clause: $ => seq(
            choice($.kw_delete, $.kw_insert, $.kw_update),
            // fork: UPDATE OF a, b (the columns have no parentheses)
            optional(seq($.kw_of,$.identifier_list_repeat)),
            // fork: BEFORE INSERT OR UPDATE OF a, b OR DELETE ON t
            repeat(seq($.kw_or, choice($.kw_delete, $.kw_insert, $.kw_update), optional(seq($.kw_of,$.identifier_list_repeat)))),
            $.kw_on,
            $.referenced_element,
        ),
        default_collation_clause: $ => seq(
            $.kw_default,
            $.kw_collation,
            choice(
                $.kw_using_nls_comp,
            )
        ),
        invoker_rights_clause: $ => seq(
            $.kw_authid,
            choice(
                $.kw_current_user,
                $.kw_definer,
            )
        ),
        _object_base_type_def: $ => seq(
            $._is_as,
            choice(
                $._object_type_def,
                $.type_definition_varray,
                $.type_definition_nested_table,
            ),
        ),
        _object_subtype_def: $ => seq(
            $.kw_under,
            $.referenced_element,
            optional($.type_attribute_datatype_element_spec),
            // fork: NOT FINAL NOT INSTANTIABLE
            repeat($.inheritance_clause),

        ),
        _object_type_def: $ => seq(
            $.kw_object,
            optional($.type_attribute_datatype_element_spec),
            // fork: NOT FINAL NOT INSTANTIABLE
            repeat($.inheritance_clause),

        ),
        result_cache_clause: $ => seq(
            $.kw_result_cache,
            optional(
                seq(
                    $.kw_relies_on,
                    BRACKET_LEFT,
                    $.identifier_list_repeat,
                    BRACKET_RIGHT,
                ),
            ),
        ),
        parallel_enable_clause: $ => seq(
            $.kw_parallel_enable,
            optional(
                seq(
                    BRACKET_LEFT,
                    $.kw_partition,
                    $.identifier,
                    $.kw_by,
                    choice(
                        $.kw_any,
                        seq($.kw_value,BRACKET_LEFT, $.identifier,BRACKET_RIGHT,),
                        seq(choice($.kw_hash,$.kw_range),BRACKET_LEFT, $.identifier,BRACKET_RIGHT,optional($.streaming_clause)),
                    ),
                    BRACKET_RIGHT,
                ),
            ),
        ),
        streaming_clause: $ => seq(
            choice($.kw_order,$.kw_cluster),
            $.expression,
            $.kw_by,
            BRACKET_LEFT,
            repeat1($.identifier_list_repeat),
            BRACKET_RIGHT,
        ),
        accessible_by_clause: $ => seq(
            $.kw_accessible,
            $.kw_by,
            BRACKET_LEFT,
            $.accessor,
            repeat(
                seq(COMMA, $.accessor),
            ),
            BRACKET_RIGHT,
        ),
        accessor: $ => seq(
            optional($._unit_kind),
            $.referenced_element,
        ),
        _unit_kind: $ => choice(
            $.kw_function,
            $.kw_procedure,
            $.kw_package,
            $.kw_trigger,
            $.kw_type,
        ),
        reuse_settings: $ => seq(
            $.kw_reuse,
            $.kw_settings,
        ),
        _schema: $ => seq(
            field("schema_name",$.identifier),
            POINT,
        ),
        _remote: $ => seq(
            REMOTE,
            field("remote_name",$.identifier),
        ),
        referenced_element: $ => seq(
            optional($._schema),
            choice(
                $._referenced_element_parent,
                $._referenced_element_name,
                $._referenced_element_multi,
            ),
            optional($._remote),
        ),
        _referenced_element_multi: $ => prec(3,
            seq( field("ref_name_parent",$.identifier),
                POINT,
                field("ref_name",$.identifier),
                repeat1(seq(POINT,$.identifier)),
            ),
        ),
        _referenced_element_parent: $ => prec(2,
            seq( field("ref_name_parent",$.identifier),
                POINT,
                field("ref_name",$.identifier),
            ),
        ),
        _referenced_element_subname: $ => seq(
            field("ref_name_sub",$.identifier),
        ),
        _referenced_element_name: $ => seq(
            field("ref_name",$.identifier),
        ),
        byte_char: $ => choice(
            $.kw_byte,
            $.kw_char,
        ),
        _is_as: $ => choice(
            $.kw_is,
            $.kw_as,
        ),
        end_obj: $ => seq(
            $.kw_end,
            // END label; (a labeled or named block)
            optional(field("label", $.identifier)),
        ),
        end_obj_named: $ => seq(
            $.kw_end,
            optional($.identifier),
            SEMICOLON,
        ),
        _declare_section_element: $ => choice(
            $._item_list_1,
            $._item_list_ext,
        ),
        _item_list_1: $ => choice(
            $.function_declaration,
            $.procedure_declaration,
            $._type_definition,
            $.cursor_declaration,
            $.item_declaration,
            $.exception_declaration,
            $.pragma_declaration,
        ),
        // PRAGMA AUTONOMOUS_TRANSACTION; PRAGMA EXCEPTION_INIT(e, -1418); ...
        pragma_declaration: $ => seq(
            $.kw_pragma,
            field("pragma_name", $.identifier),
            optional($.parameter),
            SEMICOLON,
        ),
        _item_list_ext: $ => choice(
            $.function_definition,
            $.procedure_definition,
            $.cursor_definition,
        ),
        create_obj: $ => seq(
            $.kw_create,
            optional(
                seq(
                    $.kw_or,
                    $.kw_replace,
                ),
            ),
        ),
        procedure_definition: $ => seq(
            $.kw_procedure,
            field("prc_name", $.identifier),
            optional($.parameter_declaration),
            repeat($._procedure_properties),
            $._is_as,
            choice(
                $.call_spec_ext,
                seq(repeat($._declare_section_element),$.body),
            ),
        ),
        procedure_declaration: $ => seq(
            $.kw_procedure,
            field("prc_name", $.identifier),
            optional($.parameter_declaration),
            repeat($._procedure_properties),
            SEMICOLON,
        ),
        _procedure_properties: $ => choice(
            $.default_collation_clause,
            $.invoker_rights_clause,
            $.accessible_by_clause,
        ),
        function_definition: $ => seq(
            $.kw_function,
            field("fnc_name", $.identifier),
            optional($.parameter_declaration),
            $.return_declaration,
            repeat($._function_properties),
            $._is_as,
            choice(
                $.call_spec_ext,
                seq(repeat($._declare_section_element),$.body),
            ),
        ),
        function_declaration: $ => seq(
            $.kw_function,
            field("fnc_name", $.identifier),
            optional($.parameter_declaration),
            $.return_declaration,
            repeat($._function_properties),
            SEMICOLON,
        ),
        _function_properties: $ => choice(
            $.kw_deterministic,
            $.kw_pipelined,
            $.kw_parallel_enable,
            $.kw_result_cache,
            // fork: the other function properties (CREATE FUNCTION, 19c): AUTHID, ACCESSIBLE BY,
            // DEFAULT COLLATION, PARALLEL_ENABLE (PARTITION ...), RESULT_CACHE RELIES_ON (...),
            // SQL_MACRO (AGGREGATE USING type ends a standalone CREATE FUNCTION instead of a body)
            $.invoker_rights_clause,
            $.accessible_by_clause,
            $.default_collation_clause,
            alias($._parallel_enable_partition, $.parallel_enable_clause),
            alias($._result_cache_relies_on, $.result_cache_clause),
            $.sql_macro_clause,
        ),
        _parallel_enable_partition: $ => seq(
            $.kw_parallel_enable,
            BRACKET_LEFT,
            $.kw_partition,
            $.identifier,
            $.kw_by,
            choice(
                $.kw_any,
                seq($.kw_value, BRACKET_LEFT, $.identifier, BRACKET_RIGHT),
                seq(choice($.kw_hash, $.kw_range), BRACKET_LEFT, $.identifier_list_repeat, BRACKET_RIGHT,
                    optional($.streaming_clause)),
            ),
            BRACKET_RIGHT,
        ),
        _result_cache_relies_on: $ => seq(
            $.kw_result_cache,
            $.kw_relies_on,
            BRACKET_LEFT,
            optional($.identifier_list_repeat),
            BRACKET_RIGHT,
        ),
        // AGGREGATE USING [schema.]implementation_type
        aggregate_clause: $ => seq(
            $.kw_aggregate,
            $.kw_using,
            optional($._schema),
            field("implementation_type", $.identifier),
        ),
        // SQL_MACRO [( [TYPE =>] {SCALAR | TABLE} )]
        sql_macro_clause: $ => seq(
            $.kw_sql_macro,
            optional(seq(
                BRACKET_LEFT,
                optional(seq($.kw_type, ASSOCIATION)),
                choice($.kw_scalar, $.kw_table),
                BRACKET_RIGHT,
            )),
        ),
        exception_declaration: $ => seq(
            $.identifier,
            $.kw_exception,
            SEMICOLON,
        ),
        item_declaration: $ => seq(
            $.identifier,
            optional($.kw_constant),
            $.datatype,
            optional($._not_null),
            optional($.default_expression),
            SEMICOLON,
        ),
        plsql_block: $ => seq(
            optional(seq($.kw_declare,repeat1($._declare_section_element))),
            $.kw_begin,
            repeat1($.statement),
            optional($.exception_block),
            $.end_obj,
        ),
        body: $ => seq(
            $.kw_begin,
            repeat1($.statement),
            optional($.exception_block),
            $.end_obj_named,
        ),
        exception_block: $ => seq(
            $.kw_exception,
            repeat1($.exception_handler),
        ),
        statement: $ => seq(
            optional($.label),
            $._statement_element,
            // fork: or a SQL*Plus `/` line (SELECT ... then `/`) or `.` line
            choice(SEMICOLON, alias($._slash_line, DIVISON), alias($._period_line, POINT)),
        ),
        _statement_element: $ => choice(
            prec(8,$.assignment_statement),
            $.if_statement,
            $.basic_loop_statement,
            $.case_statement,
            $.close_statement,
            $.referenced_element_point_method_call,
            $.continue_statement,
            $.execute_immediate,
            $.exit_statement,
            $.fetch_statement,
            $.for_loop_statement,
            $.forall_statement,
            $.goto_statement,
            $.null_statement,
            $.open_statement,
            $.open_for_statement,
            $.pipe_row_statement,
            $.plsql_block,
            $.ref_call,
            $.referenced_element,
            $.raise_statement,
            $.return_statement,
            $._sql_statements,
            $.while_loop_statement,
        ),
        assignment_statement: $ => seq(
            $._assignment_statement_target,
            ASSIGNMENT,
            $.expression,
        ),
        _assignment_statement_target: $ => choice(
            $.referenced_element,
            $.host_variable,
            $.collection_variable,
            // fork: l(i) := x; r.h(0) := 1; a(i).name := x;
            $.ref_call,
        ),
        collection_variable: $ => seq(
            $.referenced_element,
            choice(
                $._index,
                seq(BRACKET_LEFT,$.referenced_element,BRACKET_RIGHT),
            ),
        ),
        label: $ => seq(
            LABEL_START,
            $.identifier,
            LABEL_END
        ),
        basic_loop_statement: $ => seq(
            $.kw_loop,
            repeat1($.statement),
            $.kw_end,
            $.kw_loop,
            // fork: END LOOP outer (the label name without << >>)
            optional(choice($.label, $.identifier)),
        ),
        case_statement: $ => choice(
           $._simple_case_statement,
           $._searched_case_statement,
        ),
        _searched_case_statement: $ => seq(
            $.kw_case,
            repeat1(
                seq($.kw_when, $.expression, $.kw_then, repeat1($.statement)),
            ),
            optional(
                seq($.kw_else, repeat1($.statement)),
            ),
            $.kw_end,
            $.kw_case,
            optional($.label),
        ),
        _simple_case_statement: $ => seq(
            $.kw_case,
            // fork: the selector is any expression (CASE f(x) WHEN ...); a name keeps its upstream shape
            choice(prec(10, $.referenced_element), $.expression),
            repeat1(
                seq($.kw_when, $.expression, $.kw_then, repeat1($.statement)),
            ),
            optional(
                seq($.kw_else, repeat1($.statement)),
            ),
            $.kw_end,
            $.kw_case,
            optional($.label),
        ),
        close_statement: $ => seq(
            $.kw_close,
            choice(
                $.referenced_element,
                $.host_variable,
            ),
        ),
        continue_statement: $ => seq(
            $.kw_continue,
            optional($.label),
            optional(seq($.kw_when,$.expression)),
        ),
        fetch_statement: $ => seq(
            $.kw_fetch,
            $._assignment_statement_target,
            $._into_and_bulk_clause,
        ),
        exit_statement: $ => seq(
            $.kw_exit,
            optional($.label),
            optional(seq($.kw_when,$.expression)),
        ),
        return_statement: $ => seq(
            $.kw_return,
            optional($.expression),
        ),
        raise_statement: $ => seq(
            $.kw_raise,
            // RAISE; re-raises the current exception (in a handler)
            optional($.referenced_element),
        ),
        pipe_row_statement: $ => seq(
            $.kw_pipe,
            $.kw_row,
            BRACKET_LEFT,
            // fork: any expression (PIPE ROW (l_tab(i)), PIPE ROW (t_row(a, b))); a name keeps its upstream shape
            choice(prec(10, $.referenced_element), $.expression),
            BRACKET_RIGHT,
        ),
        null_statement: $ => seq(
            $.kw_null,
        ),
        _sql_statements: $ => choice(
            // fork: CALL routine(args) [INTO :x]
            $.call_statement,
            $.sql_statement_commit,
            $.sql_statement_rollback,
            $.sql_statement_savepoint,
            $.sql_statement_set_transaction,
            $.sql_statement_lock_table,
            $.sql_statement_select,
            $.sql_statement_delete,
            $.sql_statement_update,
            $.sql_statement_insert,
            $.sql_statement_merge,
        ),
        sql_statement_lock_table: $ => seq(
            $.kw_lock,
            $.kw_table,
            $.referenced_element,
            optional($._partition_extension_clause),
            $.kw_in,
            repeat1($.identifier),
            $.kw_mode,
            optional(choice(
                $.kw_nowait,
                seq($.kw_wait,$.number),
            )),
        ),
        call_statement: $ => seq(
            $.kw_call,
            $.ref_call,
            optional(seq($.kw_into, $.placeholder)),
        ),
        sql_statement_rollback: $ => seq(
            $.kw_rollback,
            optional($.kw_work),
            optional(
                choice(
                    seq($.kw_to,optional($.kw_savepoint),$.identifier),
                    seq($.kw_comment,$.literal_string),
                    // fork: ROLLBACK FORCE 'local_tran_id' (an in-doubt distributed transaction)
                    seq($.kw_force,$.literal_string),
                ),
            ),
        ),
        sql_statement_commit: $ => seq(
            $.kw_commit,
            optional($.kw_work),
            optional(
                choice(
                    seq($.kw_force,$.literal_string,optional(seq(COMMA,$.number))),
                    seq($.kw_comment,$.literal_string,
                        optional(seq($.kw_write,optional(choice($.kw_wait,$.kw_nowait)),
                            optional(choice($.kw_immediate,$.kw_batch))),
                        ),
                    ),
                    // fork: COMMIT WRITE [WAIT | NOWAIT] [IMMEDIATE | BATCH] without a COMMENT
                    seq($.kw_write,optional(choice($.kw_wait,$.kw_nowait)),
                        optional(choice($.kw_immediate,$.kw_batch))),
                ),
            ),
        ),
        sql_statement_savepoint: $ => seq(
            $.kw_savepoint,
            $.identifier,
        ),
        sql_statement_set_transaction: $ => seq(
            $.kw_set,
            $.kw_transaction,
            repeat(
                choice(
                    seq($.kw_read,choice($.kw_only,$.kw_write)),
                    seq($.kw_isolation,$.kw_level,choice($.kw_serializable,seq($.kw_read,$.kw_commtted))),
                    seq($.kw_use,$.kw_rollback,$.kw_segment,$.identifier),
                ),
            ),
            optional(seq($.kw_name,$.identifier)),
        ),
        while_loop_statement: $ => seq(
            $.kw_while,
            $.expression,
            $.kw_loop,
            repeat1($.statement),
            $.kw_end,
            $.kw_loop,
            // fork: END LOOP outer (the label name without << >>)
            optional(choice($.label, $.identifier)),
        ),
        // FORALL i IN 1 .. n | INDICES OF c [BETWEEN a AND b] | VALUES OF c [SAVE EXCEPTIONS] dml
        forall_statement: $ => seq(
            $.kw_forall,
            $.identifier,
            $.kw_in,
            choice(
                $._iteration_stepped_control,
                seq($.kw_indices, $.kw_of, $.referenced_element,
                    optional(seq($.kw_between, $._comparison_operand, $.kw_and, $._comparison_operand))),
                seq($.kw_values, $.kw_of, $.referenced_element),
            ),
            optional(seq($.kw_save, $.kw_exceptions)),
            choice(
                $.sql_statement_insert,
                $.sql_statement_update,
                $.sql_statement_delete,
                $.sql_statement_merge,
                $.execute_immediate,
            ),
        ),
        for_loop_statement: $ => seq(
            $.kw_for,
            $.iterator,
            $.kw_loop,
            repeat1($.statement),
            $.kw_end,
            $.kw_loop,
            // fork: END LOOP outer (the label name without << >>)
            optional(choice($.label, $.identifier)),
        ),
        iterator: $ => seq(
            $._iterand_decl,
            optional(seq(COMMA,$._iterand_decl)),
            $.kw_in,
            $._iterator_ctl_seq,
        ),
        _iterand_decl: $ => seq(
            $.identifier,
            optional(choice($.kw_mutable,$.kw_immutable)),
        ),
        _iterator_ctl_seq: $ => seq(
            $._qual_iteration_ctl,
            optional(seq(COMMA, $._qual_iteration_ctl)),
        ),
        _qual_iteration_ctl: $ => seq(
            optional($.kw_reverse),
            $._iteration_control,
            optional($._pred_clause_seq),
        ),
        _iteration_control: $ => choice(
            // TODO
            $._iteration_stepped_control,
            $._single_expression_control,
            $._xy_of_control,
        ),
        _iteration_stepped_control: $ => seq(
            $._iteration_bound,
            RANGE,
            $._iteration_bound,
            optional(seq($.kw_by,$._literal_number)),
        ),
        // fork: a bound is any expression (f(x), n - 1); a number or a name keeps its upstream shape
        _iteration_bound: $ => choice(prec(10, $.number), prec(10, $.referenced_element), $.expression),
        _xy_of_control: $ => seq(
            choice($.kw_indices,$.kw_values,$.kw_pairs),
            $.kw_of,
            $.expression,
        ),
        _single_expression_control: $ => seq(
            optional($.kw_repeat),
            $.expression,
        ),
        _pred_clause_seq: $ => choice(
            seq($.kw_while,$.expression),
            seq($.kw_when,$.expression),
            seq($.kw_while,$.expression,$.kw_when,$.expression),
        ),
        if_statement: $ => seq(
            $.kw_if,
            $.expression,
            $.kw_then,
            repeat1($.statement),
            repeat(seq($.kw_elsif, $.expression, $.kw_then, repeat1($.statement))),
            optional(seq($.kw_else, repeat1($.statement))),
            prec(4,$.end_if),
        ),
        end_if: $ => seq(
            $.kw_end,
            $.kw_if,
        ),
        goto_statement: $ => seq(
            $.kw_goto,
            // fork: GOTO takes the label's name (GOTO done; ... <<done>>)
            choice($.label, $.identifier),
        ),
        open_statement: $ => seq(
            $.kw_open,
            $.referenced_element,
            optional($.parameter),
        ),
        open_for_statement: $ => seq(
            $.kw_open,
            $._assignment_statement_target,
            $.kw_for,
            // fork: OPEN c FOR l_sql (a dynamic query string)
            choice($.sql_statement_select, $.expression),
            optional($._using_clause),
        ),
        execute_immediate: $ => seq(
            $.kw_execute,
            $.kw_immediate,
            $.expression,
            optional(
                choice(
                    seq($._using_clause, optional($._dynamic_returning_clause)),
                    $._dynamic_returning_clause,
                    seq($._into_and_bulk_clause, optional($._using_clause)),
                ),
            ),
        ),
        _error_logging_clause: $ => seq(
            $.kw_log,
            $.kw_errors,
            optional(seq($.kw_into,$.referenced_element)),
            optional(seq(BRACKET_LEFT,$.expression,BRACKET_RIGHT)),
            optional($._modified_external_table_properties_reject),
        ),
        _returning_clause: $ => seq(
            choice(
                $.kw_return,
                $.kw_returning,
            ),
            $.expression,
            repeat(seq(COMMA,$.expression)),
            $.kw_into,
            $.referenced_element,
            repeat(seq(COMMA,$.referenced_element)),
        ),
        _dynamic_returning_clause: $ => seq(
            choice(
                $.kw_return,
                $.kw_returning,
            ),
            $._into_and_bulk_clause,
        ),
        _using_clause: $ => seq(
            $.kw_using,
            $._using_clause_element,
            repeat(
                seq(COMMA, $._using_clause_element),
            ),
        ),
        _using_clause_element: $ => seq(
            // fork: the mode is optional (IN by default) and a bind argument is any expression
            optional(choice(
                $.kw_in,
                $.kw_out,
                seq($.kw_in,$.kw_out),
            )),
            choice(prec(10, $.referenced_element), $.expression),
        ),
        // cursor_for_loop_statement: $ => seq(
        //     $.kw_for,
        //     $.identifier,
        //     $.kw_in,
        //     choice(
        //         seq($.referenced_element, $.parameter),
        //         seq(BRACKET_LEFT, $.sql_statement_select, BRACKET_RIGHT),
        //     ),
        //     $.kw_loop,
        //     repeat1($.statement),
        //     $.kw_end,
        //     $.kw_loop,
        //     optional($.label),
        // ),
        cursor_definition: $ => seq(
            $.kw_cursor,
            $.identifier,
            optional($.cursor_declaration_parameters),
            optional(seq($.kw_return, $._cursor_declaration_return_datatype)),
            $.kw_is,
            $.sql_statement_select,
            SEMICOLON
        ),
        cursor_declaration: $ => seq(
            $.kw_cursor,
            $.identifier,
            optional($.cursor_declaration_parameters),
            $.kw_return,
            $._cursor_declaration_return_datatype,
            SEMICOLON
        ),
        _cursor_declaration_return_datatype: $ => choice(
            $._referenced_datatypes,
            $.identifier,
        ),
        cursor_declaration_parameters: $ => seq(
            BRACKET_LEFT,
            $.cursor_declaration_parameter,
            repeat(seq(COMMA, $.cursor_declaration_parameter)),
            BRACKET_RIGHT,
        ),
        cursor_declaration_parameter: $ => seq(
            $.identifier,
            optional($.kw_in),
            $.datatype,
            optional($.default_expression),
        ),
        _type_definition: $ => choice(
            $.type_definition_sub,
            // fork: TYPE c IS REF CURSOR [RETURN t%ROWTYPE] (upstream named only its RETURN part)
            $.type_definition_ref_cursor,
            $.type_definition_ref_cursor_return,
            $.type_definition_record,
            $.type_definition_collection,
        ),
        type_definition_collection: $ => seq(
            $.kw_type,
            field("type_collection_name", $.identifier),
            $.kw_is,
            choice(
                $.type_definition_assoc_array,
                $.type_definition_nested_table,
                $.type_definition_varray,
            ),
            SEMICOLON,
        ),
        type_definition_varray: $ => seq(
            choice(
                $.kw_varray,
                seq(
                    optional($.kw_varying),
                    $.kw_array,
                ),
            ),
            $._size,
            $.kw_of,
            choice(
                seq($.datatype, optional($._not_null)),
                seq(BRACKET_LEFT,$.datatype, optional($._not_null),BRACKET_RIGHT),
            ),
            optional(seq($.kw_not,$.kw_persistable)),
        ),
        type_definition_nested_table: $ => seq(
            $.kw_table,
            $.kw_of,
            choice(
                seq($.datatype, optional($._not_null)),
                seq(BRACKET_LEFT,$.datatype, optional($._not_null),BRACKET_RIGHT),
            ),
            optional(seq($.kw_not,$.kw_persistable)),
        ),
        type_definition_assoc_array: $ => seq(
          $.kw_table,
          $.kw_of,
          $.datatype,
          optional($._not_null),
          $.kw_index,
          $.kw_by,
          $.type_definition_assoc_array_datatypes,
        ),
        type_definition_assoc_array_datatypes: $ => choice(
          $.kw_pls_integer,
          $.kw_binary_integer,
          $.kw_long,
          $._referenced_datatypes,
          // fork: a subtype of one of those: INDEX BY t_key
          $.referenced_element,
          seq(
            choice(
              $.kw_varchar2,
              $.kw_varchar,
              $.kw_string,
            ),
            $._size_byte_char,
          ),
        ),
        type_definition_record: $ => seq(
            $.kw_type,
            field("type_rec_name", $.identifier),
            $.kw_is,
            $.kw_record,
            BRACKET_LEFT,
            $.field_definition,
            repeat(seq(COMMA,$.field_definition)),
            BRACKET_RIGHT,
            SEMICOLON,
        ),
        field_definition: $ => seq(
            $.identifier,
            $.datatype,
            optional($._not_null),
            optional($.default_expression),
        ),
        type_definition_ref_cursor: $ => seq(
            $.kw_type,
            field("ref_cursor_name", $.identifier),
            $.kw_is,
            $.kw_ref,
            $.kw_cursor,
            optional($.type_definition_ref_cursor_return),
            SEMICOLON,
        ),
        type_definition_ref_cursor_return: $ => seq(
            $.kw_return,
            choice(
                $._referenced_datatypes,
                $.referenced_element,
            ),
        ),
        type_definition_sub: $ => seq(
            $.kw_subtype,
            field("subtype_name", $.identifier),
            $.kw_is,
            $.datatype,
            repeat(
                choice(
                    $.type_range,
                    $.character_set,
                ),
            ),
            optional($._not_null),
            SEMICOLON,
        ),
        character_set: $ => seq(
            $.kw_character,
            $.kw_set,
            $.literal_string,
        ),
        type_range: $ => seq(
            $.kw_range,
            $._literal_number,
            RANGE,
            $._literal_number,
        ),
        _is_null_or_is_not_null: $ => choice(
            $._is_null,
            $._is_not_null,
            // fork: IS [NOT] JSON [STRICT | LAX] [WITH | WITHOUT UNIQUE KEYS]
            prec.right(seq(
                $.kw_is,
                optional($.kw_not),
                $.kw_json,
                optional(choice($.kw_strict, $.kw_lax)),
                optional(seq(choice($.kw_with, $.kw_without), $.kw_unique, $.kw_keys)),
            )),
        ),
        _is_null: $ => seq(
            $.kw_is,
            $.kw_null,
        ),
        _is_not_null: $ => seq(
            $.kw_is,
            $.kw_not,
            $.kw_null,
        ),
        _not_null: $ => seq(
            $.kw_not,
            $.kw_null,
        ),
        expression: $ => choice(
            prec(4,$._expression_element),
            prec(1,seq(BRACKET_LEFT, $.expression, BRACKET_RIGHT)),
        ),
        _expression_element: $ => choice(
            prec(4,$._expression_base_elements),
            prec(3,$._expression_base_operator_not_boolean),
            prec(2,$._expression_base_boolean),
        ),
        _expression_base_elements: $ => choice(
            prec(8,$.ref_call),
            prec(7,$.referenced_element_point_method_call),
            prec(6,$._referenced_element_percent_method_call),
            prec(5,$.referenced_element),
            prec(4,$._literal),
            prec(3,$._literal_list_multi),
            prec(2,$.placeholder),
            $.subquery_expression,
            // fork: $$PLSQL_UNIT, $$PLSQL_LINE, ...
            $.inquiry_directive,
            // fork: NEW t(...), TREAT(x AS t), EXTRACT(DAY FROM x)
            $.new_expression,
            $.treat_expression,
            $.extract_expression,
            // fork: a CASE expression is an operand ('a' || CASE ... END); CAST(x AS t);
            // a sign before any operand (-x, -(a * b)); a number keeps its signed-literal shape
            $._expression_base_case,
            $.cast_expression,
            $.unary_expression,
            // fork: f(x) OVER (...), LISTAGG(x) WITHIN GROUP (ORDER BY x), MAX(x) KEEP (...)
            $.analytic_function,
            // fork: Oracle outer join operator: WHERE a.id = b.id(+)
            seq(prec(5,$.referenced_element), $.outer_join_sign),
            // fork: TIMESTAMP and INTERVAL are not reserved words: they name columns too
            // (dba_objects.timestamp, dba_jobs.interval); a trigger's WHEN condition names the
            // new row without a colon (WHEN (new.status = 'X'))
            alias($._keyword_column, $.referenced_element),
        ),
        _keyword_column: $ => choice(
            field("ref_name", choice(
                alias($.kw_timestamp, $.identifier),
                alias($.kw_interval, $.identifier),
            )),
            seq(
                field("ref_name_parent", alias($.kw_new, $.identifier)),
                POINT,
                field("ref_name", $.identifier),
            ),
        ),
        // fork: analytic and ordered-set aggregate calls (rule names follow grammars-v4 PlSqlParser.g4)
        analytic_function: $ => seq(
            $.ref_call,
            choice(
                $.over_clause,
                seq(choice($.within_group_clause, $.keep_clause), optional($.over_clause)),
            ),
        ),
        over_clause: $ => seq(
            $.kw_over,
            choice(
                // a window named in a WINDOW clause
                $.identifier,
                seq(
                    BRACKET_LEFT,
                    optional(alias($._query_partiion_clause, $.query_partition_clause)),
                    optional(seq($.order_by_clause, optional($.windowing_clause))),
                    BRACKET_RIGHT,
                ),
            ),
        ),
        // ROWS | RANGE | GROUPS {BETWEEN bound AND bound | bound} [EXCLUDE ...]
        windowing_clause: $ => seq(
            choice($.kw_rows, $.kw_range, $.kw_groups),
            choice(
                seq($.kw_between, $._window_bound, $.kw_and, $._window_bound),
                $._window_bound,
            ),
            optional(seq(
                $.kw_exclude,
                choice(seq($.kw_current, $.kw_row), $.kw_group, $.kw_ties, seq($.kw_no, $.kw_others)),
            )),
        ),
        _window_bound: $ => choice(
            seq($.kw_unbounded, choice($.kw_preceding, $.kw_following)),
            seq($.kw_current, $.kw_row),
            seq($._comparison_operand, choice($.kw_preceding, $.kw_following)),
        ),
        within_group_clause: $ => seq(
            $.kw_within,
            $.kw_group,
            BRACKET_LEFT,
            $.order_by_clause,
            BRACKET_RIGHT,
        ),
        keep_clause: $ => seq(
            $.kw_keep,
            BRACKET_LEFT,
            $.kw_dense_rank,
            choice($.kw_first, $.kw_last),
            $.order_by_clause,
            BRACKET_RIGHT,
        ),
        outer_join_sign: _ => token(seq('(', /\s*/, '+', /\s*/, ')')),
        cast_expression: $ => seq(
            $.kw_cast,
            BRACKET_LEFT,
            choice(
                $.expression,
                seq($.kw_multiset, BRACKET_LEFT, $._subquery, BRACKET_RIGHT),
            ),
            $.kw_as,
            $.datatype,
            optional($._default_on_conversion_error),
            BRACKET_RIGHT,
        ),
        // fork: hierarchical queries: CONNECT BY PRIOR id = parent_id, CONNECT_BY_ROOT name
        unary_expression: $ => prec(-1, seq(
            field("operator", choice(PLUS, MINUS, $.kw_prior, $.kw_connect_by_root)),
            field("operand", $._expression_operand),
        )),
        new_expression: $ => seq($.kw_new, $.ref_call),
        treat_expression: $ => seq(
            $.kw_treat,
            BRACKET_LEFT,
            $.expression,
            $.kw_as,
            optional($.kw_ref),
            $.datatype,
            BRACKET_RIGHT,
        ),
        extract_expression: $ => seq(
            $.kw_extract,
            BRACKET_LEFT,
            choice(
                seq(field("unit", choice($.identifier, $.kw_day)), $.kw_from, $.expression),
                // fork: EXTRACT(xmltype, xpath [, namespaces]), the XML function
                seq($.expression, repeat1(seq(COMMA, $.expression))),
            ),
            BRACKET_RIGHT,
        ),
        inquiry_directive: _ => token(seq('$$', /[A-Za-z_][A-Za-z0-9_$#]*/)),
        // `((SELECT ...))`: the inner parentheses belong to the query
        subquery_expression: $ => prec(-1, seq(
            BRACKET_LEFT,
            $._subquery,
            BRACKET_RIGHT,
        )),
        _expression_base_operator_not_boolean: $ => seq(
            $._expression_operand,
            repeat1(
                seq(
                    $._expression_operator_not_boolean,
                    $._expression_operand,
                ),
            ),
        ),
        // fork: an operand may be parenthesized: 1 + (2 / 10), (a) - 2
        _expression_operand: $ => choice(
            $._expression_base_elements,
            alias($._parenthesized_expression, $.expression),
        ),
        _parenthesized_expression: $ => seq(BRACKET_LEFT, $.expression, BRACKET_RIGHT),
        // fork: a comparison operand may be an operator chain: a + 1 > b * 2
        _comparison_operand: $ => choice(
            $._expression_operand,
            $._expression_base_operator_not_boolean,
        ),
        _expression_base_case: $ => choice(
           $.expression_base_case_search,
           $.expression_base_case_simple,
        ),
        expression_base_case_search: $ => seq(
            $.kw_case,
            repeat1(
                seq($.kw_when, $.expression, $.kw_then, $.expression),
            ),
            optional(
                seq($.kw_else, $.expression),
            ),
            $.kw_end,
        ),
        expression_base_case_simple: $ => seq(
            $.kw_case,
            // fork: the selector is any expression (CASE f(x) WHEN ...); a name keeps its upstream shape
            choice(prec(10, $.referenced_element), $.expression),
            repeat1(
                seq($.kw_when, $.expression, $.kw_then, $.expression),
            ),
            optional(
                seq($.kw_else, $.expression),
            ),
            $.kw_end,
        ),
        _expression_base_boolean: $ => prec.left(
            seq(
                optional($.kw_not),
                $._expression_base_boolean_elements,
                repeat($._expression_base_boolean_repeat),
            ),
        ),
        _expression_base_boolean_elements: $ => choice(
            seq(
                $._comparison_operand,
                choice(
                    $._expression_base_boolean_operator,
                    $._expression_base_boolean_between,
                    $._expression_base_boolean_in,
                    $._expression_base_boolean_like,
                    $._is_null_or_is_not_null,
                ),
            ),
            $._conditional_predicate,
            $.ref_call,
            $.referenced_element,
            // fork: [NOT] EXISTS (SELECT ...)
            seq($.kw_exists, $.subquery_expression),
            // fork: (a = 1) AND (b = 2), NOT (a = 1); `(a) NOT IN (...)` keeps `(a)` an operand
            prec(-1, alias($._parenthesized_expression, $.expression)),
        ),
        _expression_base_boolean_repeat: $ => seq(
            choice(
                $.kw_and,
                $.kw_or,
            ),
            $._expression_base_boolean,
        ),
        _expression_base_boolean_operator: $ => seq(
            $._expression_operator_boolean,
            choice(
                $._comparison_operand,
                // fork: a quantified comparison: x > ALL (SELECT ...), x = ANY (1, 2), x <> SOME (...)
                seq(choice($.kw_any, $.kw_some, $.kw_all), $.expression),
            ),
        ),
        _expression_base_boolean_in: $ => seq(
            optional($.kw_not),
            $.kw_in,
            $.expression,
        ),
        // fork: the pattern is any operand (LIKE UPPER(p), LIKE p || '%'), with an ESCAPE
        // character; a lone name or string keeps its upstream shape
        _expression_base_boolean_like: $ => prec(10, seq(
            optional($.kw_not),
            $.kw_like,
            choice(
                $.identifier,
                $.literal_string,
                $._comparison_operand,
            ),
            optional(seq($.kw_escape, $.literal_string)),
        )),
        _expression_base_boolean_between: $ => seq(
            optional($.kw_not),
            $.kw_between,
            $.expression,
            $.kw_and,
            $.expression,
        ),
        _referenced_element_percent_method_call: $ => seq(
            $.referenced_element,
            PERCENT,
            choice(
                $.kw_rowcount,
                $.kw_found,
                $.kw_isopen,
                $.kw_notfound,
            ),
        ),
        referenced_element_point_method_call: $ => seq(
            $.referenced_element,
            POINT,
            choice(
                $.kw_count,
                $.kw_delete,
                $.kw_first,
                $.kw_last,
                $.kw_limit,
                $.kw_next,
                $.kw_prior,
                $.kw_exists,
                $.kw_extend,
                $.kw_trim,
            ),
            optional($._index),
        ),
        _conditional_predicate: $ => choice(
            $.kw_inserting,
            $.kw_deleting,
            seq(
                $.kw_updating,
                optional(
                    seq(
                        BRACKET_LEFT,
                        $.literal_string,
                        BRACKET_RIGHT,
                    ),
                ),
            ),
        ),
        return_declaration: $ => seq(
            $.kw_return,
            $.datatype,
        ),
        datatype: $ => choice(
            $._character_datatypes,
            $._number_datatypes,
            $._long_and_raw_datatypes,
            $._datetime_datatypes,
            $._large_object_datatypes,
            $._rowid_datatypes,
            $._logical_datatypes,
            $._referenced_datatypes,
            $._supplied_datatypes_any_types,
            $._supplied_datatypes_xml_types,
            $._supplied_datatypes_spatial_types,
            $._object_datatypes,
            $._other_datatypes,
            $.referenced_element,
            // TODO user_defined_types
        ),
        _character_datatypes: $ => choice(
            $._character_datatypes_char,
            $._character_datatypes_varchar2,
            $._character_datatypes_nchar,
            $._character_datatypes_nvarchar2,
            $._ansi_supported_datatypes_character,
            $._ansi_supported_datatypes_char_nchar,
            $._ansi_supported_datatypes_varchar,
            $._ansi_supported_datatypes_national,
        ),
        _character_datatypes_char: $ => seq(
            $.kw_char,
            optional($._size_byte_char),
        ),
        _character_datatypes_varchar2: $ => seq(
            $.kw_varchar2,
            optional($._size_byte_char),
        ),
        _character_datatypes_nchar: $ => seq(
            $.kw_nchar,
            optional($._size),
        ),
        _character_datatypes_nvarchar2: $ => seq(
            $.kw_nvarchar2,
            optional($._size),
        ),
        _number_datatypes: $ => choice(
            $._number_datatypes_number,
            $._number_datatypes_float,
            $._number_datatypes_keyword,
            $._ansi_supported_datatypes_numeric_decimal_dec,
            $._ansi_supported_datatypes_double_precision,
        ),
        _number_datatypes_keyword: $ => choice(
            $.kw_int,
            $.kw_smallint,
            $.kw_real,
            $.kw_binary_float,
            $.kw_binary_double,
            $.kw_simple_float,
            $.kw_simple_double,
            $.kw_binary_integer,
            $.kw_pls_integer,
            $.kw_natural,
            $.kw_naturaln,
            $.kw_positive,
            $.kw_positiven,
            $.kw_signtype,
            $.kw_simple_integer,
            $.kw_integer,
        ),
        _number_datatypes_number: $ => seq(
            $.kw_number,
            optional($._size_precision_scale),
        ),
        _number_datatypes_float: $ => seq(
            $.kw_float,
            optional($._size),
        ),
        _long_and_raw_datatypes: $ => choice(
            $._long_and_raw_datatypes_long_raw,
            $._long_and_raw_datatypes_raw,
        ),
        _long_and_raw_datatypes_long_raw: $ => seq(
            $.kw_long,
            optional($.kw_raw),
        ),
        _long_and_raw_datatypes_raw: $ => seq(
            $.kw_raw,
            // fork: a PL/SQL parameter or return type has no size
            optional($._size),
        ),
        _datetime_datatypes: $ => choice(
            $._datetime_datatypes_keyword,
            $._datetime_datatypes_date_timestamp,
            $._datetime_datatypes_date_interval_year,
            $._datetime_datatypes_date_interval_day,
        ),
        _datetime_datatypes_keyword: $ => choice(
            $.kw_date,
        ),
        _datetime_datatypes_date_timestamp: $ => seq(
            $.kw_timestamp,
            optional($._size),
            optional(
                seq(
                    $.kw_with,
                    optional(
                        $.kw_local,
                    ),
                    $.kw_time,
                    $.kw_zone,
                ),
            ),
        ),
        _datetime_datatypes_date_interval_year: $ => seq(
            $.kw_interval,
            $.kw_year,
            optional($._size),
            $.kw_to,
            $.kw_month,
        ),
        _datetime_datatypes_date_interval_day: $ => seq(
            $.kw_interval,
            $.kw_day,
            optional($._size),
            $.kw_to,
            $.kw_second,
            optional($._size),
        ),
        _large_object_datatypes: $ => choice(
            $.kw_blob,
            $.kw_clob,
            $.kw_nclob,
            $.kw_bfile,
        ),
        _rowid_datatypes: $ => choice(
            $.kw_rowid,
            $._rowid_datatypes_urowid,
        ),
        _referenced_datatypes: $ => choice(
            $._referenced_datatypes_type,
            $._referenced_datatypes_rowtype,
        ),
        _referenced_datatypes_type: $ => seq(
            $.referenced_element,
            $.kw_datatype_type,
        ),
        _referenced_datatypes_rowtype: $ => seq(
            $.referenced_element,
            $.kw_datatype_rowtype,
        ),
        _logical_datatypes: $ => choice(
            $.kw_boolean,
        ),
        _rowid_datatypes_urowid: $ => seq(
            $.kw_urowid,
            optional($._size),
        ),
        _ansi_supported_datatypes_character: $ => seq(
            $.kw_character,
            optional($.kw_varying),
            $._size,
        ),
        _ansi_supported_datatypes_char_nchar: $ => seq(
            choice(
                $.kw_char,
                $.kw_nchar,
            ),
            $.kw_varying,
            $._size,
        ),
        _ansi_supported_datatypes_varchar: $ => seq(
            $.kw_varchar,
            $._size,
        ),
        _ansi_supported_datatypes_national: $ => seq(
            $.kw_varchar,
            choice(
                $.kw_char,
                $.kw_character,
            ),
            optional($.kw_varying),
            $._size,
        ),
        _ansi_supported_datatypes_numeric_decimal_dec: $ => seq(
            choice(
                $.kw_numeric,
                $.kw_decimal,
                $.kw_dec,
            ),
            optional($._size_precision_scale),
        ),
        _ansi_supported_datatypes_float: $ => seq(
            $.kw_float,
            optional($._size),
        ),
        _ansi_supported_datatypes_double_precision: $ => seq(
            $.kw_double,
            $.kw_precision,
        ),
        _supplied_datatypes_any_types: $ => seq(
            $.kw_sys,
            POINT,
            choice(
                $.kw_anydata,
                $.kw_anytype,
                $.kw_anydataset,
                // fork: any type of the SYS schema (sys.odcivarchar2list, sys.owa.vc_arr),
                // or the type of one of its columns (sys.v_$mystat.sid%TYPE)
                seq($.referenced_element, optional(choice($.kw_datatype_type, $.kw_datatype_rowtype))),
            ),
        ),
        _supplied_datatypes_xml_types: $ => choice(
            $.kw_xmltype,
            $.kw_uritype,
        ),
        _supplied_datatypes_spatial_types: $ => choice(
            $.kw_sdo_geometry,
            $.kw_sdo_topo_geometry,
            $.kw_sdo_georaster,
        ),
        _object_datatypes: $ => choice(
            $.kw_json_element_t,
            $.kw_json_array_t,
            $.kw_json_object_t,
            $.kw_json_scalar_t,
            $.kw_json_key_list,
        ),
        _other_datatypes: $ => choice(
            $.exception_declaration,
        ),
        // fork: right-associative: a `(` after a call continues it (g(i)(j))
        ref_call: $ => prec.right(seq(
            prec(5,$.referenced_element),
            $._arguments,
            repeat(seq(POINT,$.referenced_element,optional($._arguments))),
        )),
        // fork: f() takes no argument; g(i)(j) is an element of a nested collection
        _arguments: $ => prec.right(repeat1(choice($.parameter, $._empty_parameter))),
        _empty_parameter: _ => seq(BRACKET_LEFT, BRACKET_RIGHT),
        parameter_declaration: $ => seq(
            BRACKET_LEFT,
            choice(
                $.parameter_declaration_element,
                // fork: an object type method's SELF parameter (SELF IN OUT NOCOPY t)
                alias($._self_parameter_declaration, $.parameter_declaration_element),
            ),
            repeat(seq(COMMA,$.parameter_declaration_element)),
            BRACKET_RIGHT,
        ),
        _self_parameter_declaration: $ => seq(
            $.kw_self,
            choice(
                $._parameter_declaration_element_in,
                $._parameter_declaration_element_in_out_or_out,
            ),
        ),
        parameter_declaration_element: $ => seq(
            $.identifier,
            choice(
                $._parameter_declaration_element_in,
                $._parameter_declaration_element_in_out_or_out,
            ),
        ),
        _parameter_declaration_element_in: $ => seq(
            optional($.kw_in),
            $.datatype,
            optional($.default_expression),
        ),
        _parameter_declaration_element_in_out_or_out: $ => seq(
            optional($.kw_in),
            $.kw_out,
            optional($.kw_nocopy),
            $.datatype,
        ),
        default_expression: $ => seq(
            choice(
                $.kw_default,
                ASSIGNMENT,
            ),
            $.expression,
        ),
        parameter: $ => seq(
            BRACKET_LEFT,
            // fork: an aggregate's set quantifier: COUNT(DISTINCT x), SUM(ALL x), LISTAGG(DISTINCT x, ',')
            optional(choice($.kw_distinct, $.kw_unique, $.kw_all)),
            $.parameter_element,
            repeat(seq(COMMA, $.parameter_element)),
            BRACKET_RIGHT,
        ),
        parameter_element: $ => seq(
            choice(
                $._parameter_element_positional,
                $._parameter_element_named,
                $._parameter_element_from,
                // fork: TO_NUMBER(x DEFAULT 0 ON CONVERSION ERROR, 'fmt') (12.2)
                seq($.parameter_value, $._default_on_conversion_error),
            ),
        ),
        _default_on_conversion_error: $ => seq(
            $.kw_default,
            $.expression,
            $.kw_on,
            $.kw_conversion,
            $.kw_error,
        ),
        // fork: TRIM([LEADING | TRAILING | BOTH] [c] FROM s)
        _parameter_element_from: $ => seq(
            optional(choice($.kw_leading, $.kw_trailing, $.kw_both)),
            optional($.parameter_value),
            $.kw_from,
            $.parameter_value,
        ),
        _parameter_element_positional: $ => seq(
            $.parameter_value,
        ),
        _parameter_element_named: $ => seq(
            $.parameter_name,
            ASSOCIATION,
            $.parameter_value,
        ),
        parameter_name: $ => choice(
            $.identifier,
        ),
        parameter_value: $ => choice(
            prec(4,$.referenced_element),
            prec(3,$._literal),
            $.expression,
            // COUNT(*)
            $.kw_asterisk,
        ),
        _index: $ => prec(1,seq(
            BRACKET_LEFT,
            $._literal_number,
            BRACKET_RIGHT,
        )),
        _size: $ => seq(
            BRACKET_LEFT,
            $._literal_number,
            BRACKET_RIGHT,
        ),
        _size_byte_char: $ => seq(
            BRACKET_LEFT,
            $._literal_number,
            optional($.byte_char),
            BRACKET_RIGHT,
        ),
        _size_precision_scale: $ => seq(
            BRACKET_LEFT,
            $._precision,
            optional(seq(COMMA,$._scale)),
            BRACKET_RIGHT,
        ),
        _precision: $ => seq(
            $._literal_number,
        ),
        _scale: $ => choice(
            $._literal_number,
        ),
        _sign_pos_neg: $ => choice(
            PLUS,
            MINUS,
        ),
        _enable_disable: $ => choice(
            $.kw_enable,
            $.kw_disable,
        ),
        _rename_to: $ => seq(
            $.kw_rename,
            $.kw_to,
            $.identifier,
        ),
        _expression_operator_boolean: $ => choice(
            NOT_EQUAL_1,
            NOT_EQUAL_2,
            NOT_EQUAL_3,
            NOT_EQUAL_4,
            LESS_THEN_EQUAL,
            GREATER_THEN_EQUAL,
            LESS_THEN,
            GREATER_THEN,
            EQUAL,
        ),
        _expression_operator_not_boolean: $ => choice(
            CONCAT,
            EXPONENT,
            PLUS,
            MINUS,
            MULTIPLICATION,
            DIVISON,
        ),
        placeholder: $ => prec.right(
            seq(
                $.host_variable,
                optional($.indicator_variable),
            ),
        ),
        indicator_variable: $ => seq(
            DOUBLE_POINT,
            $.identifier,
        ),
        host_variable: $ => prec.right(seq(
            DOUBLE_POINT,
            $.identifier,
            // trigger row fields: :NEW.col, :OLD."col"
            repeat(seq(POINT, field("field", $.identifier))),
        )),
        identifier: $ => choice(
            $._unquoted_identifier,
            $._quoted_identifier
        ),
        _unquoted_identifier: $ => /[a-zA-Z][a-zA-Z0-9_$#]*/,
        _quoted_identifier: $ => choice(
            seq('"', field("name", /(""|[^"])*/), '"'), // ANSI QUOTES
        ),
        _referenced_element_list: $ => seq(
            BRACKET_LEFT,
            $.referenced_element_repeat,
            BRACKET_RIGHT,
        ),
        referenced_element_repeat: $ => seq(
            $.referenced_element,
            repeat(seq(COMMA, $.referenced_element)),
        ),
        _identifier_list: $ => seq(
            BRACKET_LEFT,
            $.identifier_list_repeat,
            BRACKET_RIGHT,
        ),
        identifier_list_repeat: $ => seq(
            $.identifier,
            repeat(seq(COMMA, $.identifier)),
        ),
        _literal_list: $ => seq(
            BRACKET_LEFT,
            $.literal_list_repeat,
            BRACKET_RIGHT,
        ),
        _literal_list_multi: $ => seq(
            BRACKET_LEFT,
            $.literal_list_repeat_min,
            BRACKET_RIGHT,
        ),
        literal_list_repeat: $ => seq(
            $._literal,
            repeat(
                seq(COMMA, $._literal),
            ),
        ),
        literal_list_repeat_min: $ => seq(
            $._list_element,
            repeat1(
                seq(COMMA, $._list_element),
            ),
        ),
        // fork: a list element may be any expression; a literal keeps its upstream shape
        _list_element: $ => choice(prec(10, $._literal), $.expression),
        _literal: $ => prec(2,choice(
            $._literal_number,
            $.literal_string,
            $._literal_boolean,
            // fork: DATE '2009-08-08', TIMESTAMP '2009-08-08 10:00:00'
            $.datetime_literal,
            $.interval_literal,
        )),
        // fork: INTERVAL '1' DAY, INTERVAL '1-6' YEAR TO MONTH, INTERVAL '90' MINUTE(3)
        interval_literal: $ => seq(
            $.kw_interval,
            $.literal_string,
            $._interval_unit,
            optional(seq($.kw_to, $._interval_unit)),
        ),
        _interval_unit: $ => seq(
            choice($.kw_year, $.kw_month, $.kw_day, $.kw_hour, $.kw_minute, $.kw_second),
            optional(seq(BRACKET_LEFT, $.number, optional(seq(COMMA, $.number)), BRACKET_RIGHT)),
        ),
        datetime_literal: $ => seq(choice($.kw_date, $.kw_timestamp), $.literal_string),
        _literal_boolean: $ => choice(
            $.kw_true,
            $.kw_false,
            $.kw_null,
        ),
        _literal_number: $ => seq(
            optional($._sign_pos_neg),
            choice(
                prec(1,$.float),
                $.number,
            ),
        ),
        literal_string: $ => choice(
            $._single_quote_string,
            // fork: alternative quoting q'[...]', q'{...}', q'(...)', q'<...>', q'!...!', ... and N'...'
            $._q_quote_string,
            $._national_string,
        ),
        _q_quote_string: _ => token(seq(
            /[nN]?[qQ]'/,
            choice(
                /\[([^\]]|\][^'])*\]/,
                /\{([^}]|\}[^'])*\}/,
                /\(([^)]|\)[^'])*\)/,
                /<([^>]|>[^'])*>/,
                /!([^!]|![^'])*!/,
                /#([^#]|#[^'])*#/,
                /\|([^|]|\|[^'])*\|/,
                /~([^~]|~[^'])*~/,
                /\^([^^]|\^[^'])*\^/,
                // fork: any other delimiter character closes the string too (q'\...\', q'/.../')
                /\\([^\\]|\\[^'])*\\/,
                /\/([^\/]|\/[^'])*\//,
                /"([^"]|"[^'])*"/,
                /@([^@]|@[^'])*@/,
                /%([^%]|%[^'])*%/,
                /\*([^*]|\*[^'])*\*/,
                /\+([^+]|\+[^'])*\+/,
                /=([^=]|=[^'])*=/,
                /:([^:]|:[^'])*:/,
                /\$([^$]|\$[^'])*\$/,
                /\?([^?]|\?[^'])*\?/,
                /`([^`]|`[^'])*`/,
            ),
            "'",
        )),
        _national_string: _ => /[nN]'([^']|'')*'/,
        // fork: '' is an escaped quote ('it''s', '''', '\''')
        _single_quote_string: $ => /'([^']|'')*'/,
        number: $ => /\d+/,
        // fork: 1.5E-10, 2e3, 2.5d, 1f
        float: $ => /\d*[.]\d+([eE][+-]?\d+)?[dDfF]?|\d+[eE][+-]?\d+[dDfF]?|\d+[dDfF]/,
        comment_ml: $ => token(
            seq("/*", /[^*]*\*+([^/*][^*]*\*+)*/, "/")
        ),
        comment_sl: $ => token(
            seq("--", /.*/)
        ),
        sql_statement_merge: $ => seq(
            $.kw_merge,
            $.kw_into,
            $.referenced_element,
            // fork: MERGE INTO t a USING (SELECT ...) b ON (...)
            optional(field("alias", $.identifier)),
            $.kw_using,
            choice(
                seq($.referenced_element, optional(field("source_alias", $.identifier))),
                $._subquery,
                // fork: USING (SELECT ...) s
                seq(BRACKET_LEFT, $._subquery, BRACKET_RIGHT, field("source_alias", $.identifier)),
            ),
            $.kw_on,
            BRACKET_LEFT,
            $.expression,
            BRACKET_RIGHT,
            repeat1(choice($.merge_update_clause,$.merge_insert_clause)),
            optional($._error_logging_clause),
        ),
        sql_statement_insert: $ => seq(
            $.kw_insert,
            choice(
                $.single_table_insert,
                $.multi_table_insert,
            ),
        ),
        single_table_insert: $ => seq(
            $.kw_into,
            $._query_table_expression,
            optional($.identifier),
            optional($._identifier_list),
            choice(
                $._subquery,
                seq($.values_clause, optional($._returning_clause)),
            ),
            optional($._error_logging_clause),
        ),
        // INSERT ALL INTO t1 ... INTO t2 ... subquery;
        // INSERT {ALL | FIRST} WHEN c THEN INTO ... [ELSE INTO ...] subquery
        multi_table_insert: $ => seq(
            choice(
                seq($.kw_all, repeat1($.multi_table_element)),
                seq(
                    optional(choice($.kw_all, $.kw_first)),
                    repeat1(seq($.kw_when, $.expression, $.kw_then, repeat1($.multi_table_element))),
                    optional(seq($.kw_else, repeat1($.multi_table_element))),
                ),
            ),
            $._subquery,
        ),
        multi_table_element: $ => prec.right(seq(
            $.kw_into,
            $._query_table_expression,
            optional($.identifier),
            optional($._identifier_list),
            optional($.values_clause),
        )),
        sql_statement_update: $ => seq(
            $.kw_update,
            choice(
                $._table_reference,
                seq(BRACKET_LEFT,$._table_reference,BRACKET_RIGHT),
            ),
            optional($.update_set_clause),
            optional($.where_clause),
            optional($._returning_clause),
            optional($._error_logging_clause),
        ),
        update_set_clause: $ => seq(
            $.kw_set,
            $.update_set_clause_elements,
            repeat(seq(COMMA,$.update_set_clause_elements)),
        ),
        update_set_clause_elements: $ => choice(
            $._update_set_clause_value,
            $._update_set_clause_column,
            $._update_set_clause_select,
        ),
        _update_set_clause_column: $ => seq(
            // fork: a qualified column: SET t.v = 1
            choice($.identifier, alias($._qualified_column, $.referenced_element)),
            EQUAL,
            choice($.expression,$.kw_default),
        ),
        // the fields of a referenced_element (t.v, s.t.v)
        _qualified_column: $ => seq(
            field("ref_name_parent", $.identifier),
            POINT,
            field("ref_name", $.identifier),
            repeat(seq(POINT, $.identifier)),
        ),
        _update_set_clause_select: $ => seq(
            $._identifier_list,
            EQUAL,
            BRACKET_LEFT,
            $.sql_statement_select,
            BRACKET_RIGHT,
        ),
        _update_set_clause_value: $ => seq(
            $.kw_value,
            BRACKET_LEFT,
            $.identifier,
            BRACKET_RIGHT,
            EQUAL,
            $.expression,
        ),
        sql_statement_delete: $ => seq(
            $.kw_delete,
            optional($.kw_from),
            choice(
                $._table_reference,
                seq(BRACKET_LEFT,$._table_reference,BRACKET_RIGHT),
            ),
            optional($.where_clause),
            optional($._returning_clause),
            optional($._error_logging_clause),
        ),
        sql_statement_select: $ => seq(
            $._subquery,
            optional($.for_update_clause),
        ),
        _subquery: $ => seq(
            choice(
                $._subquery_element,
            ),
            optional($.order_by_clause),
            optional($.row_limiting_clause),
        ),
        _subquery_element: $ => choice(
            // prec(4,seq($._query_block,SEMICOLON)),
            prec(3,seq($._query_block)),
            // fork: q1 UNION [ALL] q2 MINUS q3 ... (the operator list had no first query)
            prec.left(seq($._subquery_element, $._subquery_element_union_intersect_minus)),
            seq(BRACKET_LEFT, $._subquery, BRACKET_RIGHT),
        ),
        _query_block: $ => seq(
            optional($.with_clause),
            $.kw_select,
            optional(choice($.kw_distinct,$.kw_unique,$.kw_all)),
            $.select_list,
            optional($._into_and_bulk_clause),
            $.kw_from,
            $.table_list,
            optional($.where_clause),
            optional($.hierachical_query_clause),
            optional($.group_by_clause),
            optional($.having_clause),
        ),
        _into_and_bulk_clause: $ => choice(
            $.into_clause,
            $.bulk_collect_into,
        ),
        bulk_collect_into: $ => seq(
            $.kw_bulk,
            $.kw_collect,
            $.kw_into,
            $.referenced_element_repeat,
            optional(seq($.kw_limit,$.expression)),
        ),
        into_clause: $ => seq(
            $.kw_into,
            choice(
                $.referenced_element_repeat,
                // trigger row fields and bind variables: INTO :NEW.id
                seq($.placeholder, repeat(seq(COMMA, $.placeholder))),
            ),
        ),
        select_list: $ => seq(
            $.select_list_element,
            repeat(seq(COMMA, $.select_list_element)),
        ),
        select_list_element: $ => choice(
            $.kw_asterisk,
            // t.* (one token, so that `t` ends the reference before it)
            seq($.referenced_element,alias(token(seq(POINT,MULTIPLICATION)),$.kw_asterisk)),
            seq($.expression, optional($.kw_as),optional($.identifier)),
        ),
        where_clause: $ => seq(
            $.kw_where,
            $.expression,
        ),
        group_by_clause: $ => seq(
            $.kw_group,
            $.kw_by,
            $.expression,
            repeat(seq(COMMA,$.expression)),
        ),
        having_clause: $ => seq(
            $.kw_having,
            $.expression,
        ),
        hierachical_query_clause: $ => choice(
            $._hierachical_query_clause_connect_by,
            $._hierachical_query_clause_start_with,
        ),
        _hierachical_query_clause_start_with: $ => seq(
            $.kw_start,
            $.kw_with,
            $.expression,
            $.kw_connect,
            $.kw_by,
            optional($.kw_nocycle),
            $.expression,
        ),
        _hierachical_query_clause_connect_by: $ => seq(
            $.kw_connect,
            $.kw_by,
            optional($.kw_nocycle),
            $.expression,
            optional(seq($.kw_start,$.kw_with, $.expression)),
        ),
        table_list: $ => seq(
            $.table_list_element,
            repeat(seq(COMMA, $.table_list_element)),
        ),
        table_list_element: $ => choice(
            $._table_reference,
            $._inline_analytic_view,
            $.join_clause,
            seq(BRACKET_LEFT,$.join_clause,BRACKET_RIGHT),
        ),
        join_clause: $ => seq(
            $._table_reference,
            repeat1(
                choice(
                    $._inner_cross_join_clause,
                    $._outer_join_clause,
                    $._cross_outer_apply_clause,
                ),
            ),
        ),
        _cross_outer_apply_clause: $ => seq(
            choice($.kw_cross, $.kw_outer),
            $.kw_apply,
            $.kw_join,
            choice(
                $._table_reference,
                // $._collection_expression,
            ),
        ),
        _outer_join_clause: $ => seq(
            optional($._query_partiion_clause),
            optional($.kw_natural),
            $.outer_join_type,
            $.kw_join,
            $._table_reference,
            optional($._query_partiion_clause),
            optional($._join_on_using),
        ),
        outer_join_type: $ => seq(
            choice(
                $.kw_full,
                $.kw_left,
                $.kw_right,
            ),
            optional($.kw_outer),
        ),
        _query_partiion_clause: $ => seq(
            $.kw_partition,
            $.kw_by,
            seq($.expression, repeat(seq(COMMA, $.expression))),
        ),
        _table_reference: $ => seq(
            choice(
                $._query_table_expression,
                // fork: a table function without TABLE() (Oracle 12.2+): FROM dbms_xplan.display()
                $.ref_call,
                $._container_clause,
                $._shards_clause,
            ),
            // fork: AS OF / VERSIONS BETWEEN (flashback query), then PIVOT or UNPIVOT
            optional($.flashback_query_clause),
            optional(choice($.pivot_clause, $.unpivot_clause)),
            optional(field("alias",$.identifier)),
        ),
        // AS OF {SCN | TIMESTAMP} expr | VERSIONS BETWEEN {SCN | TIMESTAMP} {expr | MINVALUE} AND {expr | MAXVALUE}
        flashback_query_clause: $ => choice(
            seq($.kw_as, $.kw_of, choice($.kw_scn, $.kw_timestamp), $.expression),
            seq(
                $.kw_versions, $.kw_between, choice($.kw_scn, $.kw_timestamp),
                choice($.kw_minvalue, $.expression), $.kw_and, choice($.kw_maxvalue, $.expression),
            ),
        ),
        // PIVOT [XML] (aggregate [[AS] alias], ... FOR {column | (columns)} IN ({expr [[AS] alias], ... | subquery | ANY}))
        pivot_clause: $ => seq(
            $.kw_pivot,
            optional($.kw_xml),
            BRACKET_LEFT,
            $._pivot_element,
            repeat(seq(COMMA, $._pivot_element)),
            $._pivot_for_clause,
            $.kw_in,
            BRACKET_LEFT,
            choice(
                seq($._pivot_element, repeat(seq(COMMA, $._pivot_element))),
                $._subquery,
                seq($.kw_any, repeat(seq(COMMA, $.kw_any))),
            ),
            BRACKET_RIGHT,
            BRACKET_RIGHT,
        ),
        _pivot_element: $ => seq(
            $.expression,
            optional(seq(optional($.kw_as), field("alias", $.identifier))),
        ),
        _pivot_for_clause: $ => seq(
            $.kw_for,
            choice($.identifier, $._identifier_list),
        ),
        // UNPIVOT [{INCLUDE | EXCLUDE} NULLS] ({column | (columns)} FOR ... IN ({column | (columns)} [AS literal], ...))
        unpivot_clause: $ => seq(
            $.kw_unpivot,
            optional(seq(choice($.kw_include, $.kw_exclude), $.kw_nulls)),
            BRACKET_LEFT,
            choice($.identifier, $._identifier_list),
            $._pivot_for_clause,
            $.kw_in,
            BRACKET_LEFT,
            $._unpivot_in_element,
            repeat(seq(COMMA, $._unpivot_in_element)),
            BRACKET_RIGHT,
            BRACKET_RIGHT,
        ),
        _unpivot_in_element: $ => seq(
            choice($.identifier, $._identifier_list),
            optional(seq($.kw_as, choice($._literal, $._literal_list))),
        ),
        _query_table_expression: $ => choice(
            $._query_table_expression_ref_element,
            $._query_table_expression_lateral,
            // inline view: FROM (SELECT ...) alias
            $.subquery_expression,
            // fork: FROM TABLE(f(x)) t
            $.table_collection_expression,
        ),
        table_collection_expression: $ => seq(
            $.kw_table,
            BRACKET_LEFT,
            // fork: TABLE(SELECT ...) unnests the collection a subquery returns
            choice($.expression, $._subquery),
            BRACKET_RIGHT,
        ),
        _query_table_expression_ref_element: $ => seq(
            $.referenced_element,
            optional(
                choice(
                    $._partition_extension_clause,
                    $._modified_external_table,
                    $._hierachies_clause,
                ),
            ),
            optional($._sample_clause)
        ),
        _query_table_expression_lateral: $ => seq(
            $.kw_lateral,
            BRACKET_LEFT,
            $._subquery,
            optional($._subquery_restriction_clause),
            BRACKET_RIGHT,
        ),
        _partition_extension_clause: $ => seq(
            choice($.kw_partition,$.kw_subpartition),
            choice(
                seq(BRACKET_LEFT, $.identifier, BRACKET_RIGHT),
                seq($.kw_for, $._identifier_list),
            ),
        ),
        _modified_external_table: $ => seq(
            $.kw_external,
            $.kw_modify,
            optional($._modified_external_table_properties_default_directory),
            optional($._modified_external_table_properties_location),
            optional($._modified_external_table_properties_access),
            optional($._modified_external_table_properties_reject),
        ),
        _modified_external_table_properties_reject: $ => seq(
            $.kw_reject,
            $.kw_limit,
            choice(
                $.kw_unlimited,
                $._literal_number,
            ),
        ),
        _modified_external_table_properties_default_directory: $ => seq(
            $.kw_default,
            $.kw_directory,
            $.identifier,
        ),
        _modified_external_table_properties_location: $ => seq(
            $.kw_location,
            BRACKET_LEFT,
            $._modified_external_table_properties_location_element,
            repeat(seq(COMMA,$._modified_external_table_properties_location_element)),
            BRACKET_RIGHT,
        ),
        _modified_external_table_properties_access: $ => seq(
            $.kw_access,
            $.kw_parameters,
            repeat1(
                seq(
                    choice(
                        $.kw_badfile,
                        $.kw_logfile,
                        $.kw_discardfile,
                    ),
                    $.literal_string,
                ),
            ),
        ),
        _modified_external_table_properties_location_element: $ => seq(
            optional(seq($.identifier, DOUBLE_POINT)),
            $.literal_string,
        ),
        _sample_clause: $ => seq(
            $.kw_sample,
            optional($.kw_block),
            BRACKET_LEFT,
            $._literal_number,
            BRACKET_RIGHT,
            optional(seq($.kw_seed,BRACKET_LEFT, $._literal_number, BRACKET_RIGHT)),
        ),
        _container_clause: $ => seq(
            $.kw_containers,
            BRACKET_LEFT,
            $.referenced_element,
            BRACKET_RIGHT,
        ),
        _shards_clause: $ => seq(
            $.kw_shards,
            BRACKET_LEFT,
            $.referenced_element,
            BRACKET_RIGHT,
        ),
        _inner_cross_join_clause: $ => choice(
            $._inner_cross_join_clause_cross_natural,
            $._inner_cross_join_clause_inner,
        ),
        _inner_cross_join_clause_inner: $ => seq(
            optional($.kw_inner),
            $.kw_join,
            $._table_reference,
            $._join_on_using,
        ),
        _inner_cross_join_clause_cross_natural: $ => seq(
            choice(
                $.kw_cross,
                seq($.kw_natural,optional($.kw_inner)),
            ),
            $.kw_join,
            $._table_reference,
        ),
        _join_on_using: $ => choice(
            seq($.kw_on,$.expression),
            seq($.kw_using,$._identifier_list),
        ),
        _inline_analytic_view: $ => seq(
            $.kw_analytic,
            $.kw_view,
            $._sub_av_clause,
            optional($.kw_as),
            optional($.identifier),
        ),
        with_clause: $ => seq(
            $.kw_with,
            repeat(
                choice(
                    $.function_declaration,
                    $.procedure_declaration,
                    // fork: 12c PL/SQL declarations (WITH FUNCTION f(x) RETURN t IS BEGIN ... END; SELECT ...)
                    $.function_definition,
                    $.procedure_definition,
                ),
            ),
            // fork: the factoring clauses are separated by commas (WITH a AS (...), b AS (...))
            optional(seq(
                $._factoring_clause,
                repeat(seq(COMMA, $._factoring_clause)),
            )),
        ),
        _factoring_clause: $ => choice(
            $._subquery_factoring_clause,
            $._subav_factoring_clause,
        ),
        _subquery_restriction_clause: $ => seq(
            $.kw_with,
            choice(
                seq($.kw_read,$.kw_only),
                seq($.kw_check,$.kw_option),
            ),
            optional(
                seq($.kw_constraint,$.identifier),
            ),
        ),
        _subquery_factoring_clause: $ => seq(
            field("query_name",$.identifier),
            optional($._referenced_element_list),
            $.kw_as,
            BRACKET_LEFT,
            $._subquery,
            BRACKET_RIGHT,
            optional($._search_clause),
            optional($._cycle_clause),
        ),
        _subav_factoring_clause: $ => seq(
            field("subav_name",$.identifier),
            $.kw_analytic,
            $.kw_view,
            $.kw_as,
            BRACKET_LEFT,
            $._sub_av_clause,
            BRACKET_RIGHT,
            optional($._search_clause),
            optional($._cycle_clause),
        ),
        _sub_av_clause: $ => seq(
            $.kw_using,
            $.referenced_element,
            optional($._hierachies_clause),
            optional($._filter_clauses),
            optional($._add_meas_clause),

        ),
        _hierachies_clause: $ => seq(
            $.kw_hierarchies,
            BRACKET_LEFT,
            optional($.referenced_element_repeat),
            BRACKET_RIGHT,
        ),
        _filter_clauses: $ => seq(
            $.kw_filter,
            $.kw_fact,
            BRACKET_LEFT,
            optional($._filter_clause),
            BRACKET_RIGHT,
        ),
        _filter_clause: $ => seq(
            $._hier_ids,
            $.kw_to,
            $.expression,
        ),
        _hier_ids: $ => seq(
            $._hier_id,
            repeat(
                seq(COMMA, $._hier_id),
            ),
        ),
        _hier_id: $ => choice(
            $.kw_measures,
            $.referenced_element,
        ),
        _add_meas_clause: $ => seq(
            $.kw_add,
            $.kw_measures,
            $._cube_meas_list,
        ),
        _cube_meas_list: $ => seq(
            BRACKET_LEFT,
            $._cube_meas,
            optional(seq(COMMA, $._cube_meas)),
            BRACKET_RIGHT,
        ),
        _cube_meas: $ => seq(
            $.identifier,
            choice(
                $._base_meas_clause,
                $._calc_meas_clause,
            ),
        ),
        _calc_meas_clause: $ => seq(
            $.identifier,
            $.kw_as,
            BRACKET_LEFT,
            $.expression,
            BRACKET_RIGHT,
        ),
        _base_meas_clause: $ => seq(
            $.kw_fact,
            $.kw_for,
            $.kw_measure,
            $.identifier,
            $._meas_aggrecate_clause,
        ),
        _meas_aggrecate_clause: $ => seq(
            $.kw_aggregate,
            $.kw_by,
            $.identifier,
        ),
        _cycle_clause: $ => seq(
            $.kw_cycle,
            $.referenced_element_repeat,
            $.kw_set,
            $.referenced_element,
            $.kw_to,
            $.literal_string,
            $.kw_default,
            $.literal_string,
        ),
        _search_clause: $ => seq(
            $.kw_search,
            choice($.kw_depth, $.kw_breadth),
            $.kw_first,
            $.kw_by,
            repeat1($._search_clause_alias),
            $.kw_set,
            $.identifier,
        ),
        _search_clause_alias: $ => seq(
          $.identifier,
          optional(
            choice($.kw_asc, $.kw_desc),
          ),
          optional(
            seq(
              $.kw_nulls,
              choice($.kw_first, $.kw_last),
            ),
          ),
        ),
        _subquery_element_union_intersect_minus: $ => prec.left(seq(
          choice(
            seq($.kw_union,optional($.kw_all)),
            $.kw_intersect,
            $.kw_minus,
          ),
          $._subquery_element,
        )),
        order_by_clause: $ => seq(
          $.kw_order,
          optional($.kw_siblings),
          $.kw_by,
          $.order_by_clause_element,
          repeat(seq(COMMA,$.order_by_clause_element)),
        ),
        order_by_clause_element: $ => seq(
          $.expression,
          optional(
            choice($.kw_asc, $.kw_desc),
          ),
          optional(seq( $.kw_nulls, choice($.kw_first, $.kw_last)))),
        row_limiting_clause: $ => choice(
            seq($.row_limiting_clause_offset, $.row_limiting_clause_fetch),
            seq($.row_limiting_clause_offset),
            seq($.row_limiting_clause_fetch),
        ),
        row_limiting_clause_fetch: $ => seq(
            $.kw_fetch,
            choice($.kw_first, $.kw_next),
            optional(
                seq(
                    $.expression,
                    optional($.kw_percent),
                ),
            ),
            choice($.kw_row, $.kw_rows),
            choice($.kw_only, seq($.kw_with, $.kw_ties)),
        ),
        row_limiting_clause_offset: $ => seq(
          $.kw_offset,
          $.expression,
          choice($.kw_row, $.kw_rows),
        ),
        values_clause: $ => seq(
          $.kw_values,
          choice(
            seq(
            BRACKET_LEFT,
            $.expression,
            repeat(seq(COMMA,$.expression)),
            BRACKET_RIGHT,
            // fork: several rows (Oracle 23ai): VALUES (1, 'a'), (2, 'b')
            repeat(seq(
                COMMA,
                BRACKET_LEFT,
                $.expression,
                repeat(seq(COMMA,$.expression)),
                BRACKET_RIGHT,
            )),
            ),
            // fork: a PL/SQL record: INSERT INTO t VALUES r, VALUES l(i)
            prec.right(choice($.referenced_element, $.ref_call)),
          ),
        ),
        merge_update_clause: $ => seq(
          $.kw_when,
          $.kw_matched,
          $.kw_then,
          $.kw_update,
          $.update_set_clause,
          optional($.where_clause),
          optional(seq($.kw_delete,$.where_clause)),
        ),
        merge_insert_clause: $ => seq(
          $.kw_when,
          $.kw_not,
          $.kw_matched,
          $.kw_then,
          $.kw_insert,
          $._identifier_list,
          $.kw_values,
          BRACKET_LEFT,
          $.expression,
          repeat(seq(COMMA,$.expression)),
          BRACKET_RIGHT,
          optional($.where_clause),
        ),
        for_update_clause: $ => seq(
          $.kw_for,
          $.kw_update,
          optional(
            $.for_update_clause_of,
          ),
          optional($.for_update_clause_extension),
        ),
        for_update_clause_of: $ => seq(
          $.kw_of,
          $.referenced_element,
          repeat(seq(COMMA, $.referenced_element)),
        ),
        for_update_clause_extension: $ => choice(
          $.kw_nowait,
          seq($.kw_wait,$.number),
          seq($.kw_skip,$.kw_locked),
        ),
        // KW
        kw_relies_on: _ => reservedWord("relies_on"),
        kw_cluster: _ => reservedWord("cluster"),
        kw_hash: _ => reservedWord("hash"),
        kw_range: _ => reservedWord("range"),
        kw_any: _ => reservedWord("any"),
        kw_credential: _ => reservedWord("credential"),
        kw_under: _ => reservedWord("under"),
        kw_persistable: _ => reservedWord("persistable"),
        kw_oid: _ => reservedWord("oid"),
        kw_database: _ => reservedWord("database"),
        kw_pluggable: _ => reservedWord("pluggable"),
        kw_schema: _ => reservedWord("schema"),
        kw_container: _ => reservedWord("container"),
        kw_unplug: _ => reservedWord("unplug"),
        kw_clone: _ => reservedWord("clone"),
        kw_suspend: _ => reservedWord("suspend"),
        kw_logon: _ => reservedWord("logon"),
        kw_logoff: _ => reservedWord("logoff"),
        kw_servererror: _ => reservedWord("servererror"),
        kw_db_role_change: _ => reservedWord("db_role_change"),
        kw_shutdown: _ => reservedWord("shutdown"),
        kw_startup: _ => reservedWord("startup"),
        kw_ddl: _ => reservedWord("ddl"),
        kw_truncate: _ => reservedWord("truncate"),
        kw_revoke: _ => reservedWord("revoke"),
        kw_grant: _ => reservedWord("grant"),
        kw_disassociate: _ => reservedWord("disassociate"),
        kw_noaudit: _ => reservedWord("noaudit"),
        kw_audit: _ => reservedWord("audit"),
        kw_statistics: _ => reservedWord("statistics"),
        kw_associate: _ => reservedWord("associate"),
        kw_analyze: _ => reservedWord("analyze"),
        kw_statement: _ => reservedWord("statement"),
        kw_timing: _ => reservedWord("timing"),
        kw_compound: _ => reservedWord("compound"),
        kw_nested: _ => reservedWord("nested"),
        kw_instead: _ => reservedWord("instead"),
        kw_precedes: _ => reservedWord("precedes"),
        kw_follows: _ => reservedWord("follows"),
        kw_crossedition: _ => reservedWord("crossedition"),
        kw_forward: _ => reservedWord("forward"),
        kw_each: _ => reservedWord("each"),
        kw_parent: _ => reservedWord("parent"),
        kw_new: _ => reservedWord("new"),
        kw_old: _ => reservedWord("old"),
        kw_referencing: _ => reservedWord("referencing"),
        kw_before: _ => reservedWord("before"),
        kw_after: _ => reservedWord("after"),
        kw_insert: _ => reservedWord("insert"),
        kw_matched: _ => reservedWord("matched"),
        kw_merge: _ => reservedWord("merge"),
        kw_pairs: _ => reservedWord("pairs"),
        kw_indices: _ => reservedWord("indices"),
        kw_values: _ => reservedWord("values"),
        kw_value: _ => reservedWord("value"),
        kw_repeat: _ => reservedWord("repeat"),
        kw_while: _ => reservedWord("while"),
        kw_reverse: _ => reservedWord("reverse"),
        kw_mutable: _ => reservedWord("mutable"),
        kw_immutable: _ => reservedWord("immutable"),
        kw_returning: _ => reservedWord("returning"),
        kw_execute: _ => reservedWord("execute"),
        kw_immediate: _ => reservedWord("immediate"),
        kw_open: _ => reservedWord("open"),
        kw_goto: _ => reservedWord("goto"),
        kw_pipe: _ => reservedWord("pipe"),
        kw_raise: _ => reservedWord("raise"),
        kw_exit: _ => reservedWord("exit"),
        kw_others: _ => reservedWord("others"),
        kw_continue: _ => reservedWord("continue"),
        kw_trim: _ => reservedWord("trim"),
        kw_close: _ => reservedWord("close"),
        kw_loop: _ => reservedWord("loop"),
        kw_group: _ => reservedWord("group"),
        kw_having: _ => reservedWord("having"),
        kw_connect: _ => reservedWord("connect"),
        kw_nocycle: _ => reservedWord("nocycle"),
        kw_start: _ => reservedWord("start"),
        kw_bulk: _ => reservedWord("bulk"),
        kw_collect: _ => reservedWord("collect"),
        kw_where: _ => reservedWord("where"),
        kw_read: _ => reservedWord("read"),
        kw_check: _ => reservedWord("check"),
        kw_option: _ => reservedWord("option"),
        kw_constraint: _ => reservedWord("constraint"),
        kw_lateral: _ => reservedWord("lateral"),
        kw_sample: _ => reservedWord("sample"),
        kw_block: _ => reservedWord("block"),
        kw_seed: _ => reservedWord("seed"),
        kw_shards: _ => reservedWord("shards"),
        kw_badfile: _ => reservedWord("badfile"),
        kw_logfile: _ => reservedWord("logfile"),
        kw_discardfile: _ => reservedWord("discardfile"),
        kw_reject: _ => reservedWord("reject"),
        kw_unlimited: _ => reservedWord("unlimited"),
        kw_access: _ => reservedWord("access"),
        kw_location: _ => reservedWord("location"),
        kw_directory: _ => reservedWord("directory"),
        kw_shard: _ => reservedWord("shard"),
        kw_containers: _ => reservedWord("containers"),
        kw_apply: _ => reservedWord("apply"),
        kw_full: _ => reservedWord("full"),
        kw_left: _ => reservedWord("left"),
        kw_right: _ => reservedWord("right"),
        kw_outer: _ => reservedWord("outer"),
        kw_partition: _ => reservedWord("partition"),
        kw_subpartition: _ => reservedWord("subpartition"),
        kw_on: _ => reservedWord("on"),
        kw_select: _ => reservedWord("select"),
        kw_from: _ => reservedWord("from"),
        kw_distinct: _ => reservedWord("distinct"),
        kw_unique: _ => reservedWord("unique"),
        kw_view: _ => reservedWord("view"),
        kw_aggregate: _ => reservedWord("aggregate"),
        kw_measure: _ => reservedWord("measure"),
        kw_measures: _ => reservedWord("measures"),
        kw_fact: _ => reservedWord("fact"),
        kw_filter: _ => reservedWord("filter"),
        kw_hierarchies: _ => reservedWord("hierarchies"),
        kw_using: _ => reservedWord("using"),
        kw_analytic: _ => reservedWord("analytic"),
        kw_cycle: _ => reservedWord("cycle"),
        kw_search: _ => reservedWord("search"),
        kw_depth: _ => reservedWord("depth"),
        kw_breadth: _ => reservedWord("breadth"),
        kw_minus: _ => reservedWord("minus"),
        kw_union: _ => reservedWord("union"),
        kw_intersect: _ => reservedWord("intersect"),
        kw_all: _ => reservedWord("all"),
        kw_offset: _ => reservedWord("offset"),
        kw_rows: _ => reservedWord("rows"),
        kw_fetch: _ => reservedWord("fetch"),
        kw_percent: _ => reservedWord("percent"),
        kw_only: _ => reservedWord("only"),
        kw_ties: _ => reservedWord("ties"),
        kw_asc: _ => reservedWord("asc"),
        kw_nulls: _ => reservedWord("nulls"),
        kw_desc: _ => reservedWord("desc"),
        kw_siblings: _ => reservedWord("siblings"),
        kw_nowait: _ => reservedWord("nowait"),
        kw_wait: _ => reservedWord("wait"),
        kw_skip: _ => reservedWord("skip"),
        kw_locked: _ => reservedWord("locked"),
        kw_lock: _ => reservedWord("lock"),
        kw_for: _ => reservedWord("for"),
        kw_update: _ => reservedWord("update"),
        kw_delete: _ => reservedWord("delete"),
        kw_create: _ => reservedWord("create"),
        kw_alter: _ => reservedWord("alter"),
        kw_package: _ => reservedWord("package"),
        kw_function: _ => reservedWord("function"),
        kw_procedure: _ => reservedWord("procedure"),
        kw_trigger: _ => reservedWord("trigger"),
        kw_type: _ => reservedWord("type"),
        kw_subtype: _ => reservedWord("subtype"),
        kw_datatype_type: _ => reservedWord("%type"),
        kw_datatype_rowtype: _ => reservedWord("%rowtype"),
        kw_library: _ => reservedWord("library"),
        kw_true: _ => reservedWord("true"),
        kw_false: _ => reservedWord("false"),
        kw_null: _ => reservedWord("null"),
        kw_not: _ => reservedWord("not"),
        kw_case: _ => reservedWord("case"),
        kw_when: _ => reservedWord("when"),
        kw_then: _ => reservedWord("then"),
        kw_if: _ => reservedWord("if"),
        kw_elsif: _ => reservedWord("elsif"),
        kw_else: _ => reservedWord("else"),
        kw_row: _ => reservedWord("row"),
        kw_count: _ => reservedWord("count"),
        kw_first: _ => reservedWord("first"),
        kw_last: _ => reservedWord("last"),
        kw_limit: _ => reservedWord("limit"),
        kw_next: _ => reservedWord("next"),
        kw_prior: _ => reservedWord("prior"),
        kw_rowcount: _ => reservedWord("rowcount"),
        kw_bulk_rowcount: _ => reservedWord("bulk_rowcount"),
        kw_compile: _ => reservedWord("compile"),
        kw_debug: _ => reservedWord("debug"),
        kw_specification: _ => reservedWord("specification"),
        kw_body: _ => reservedWord("body"),
        kw_declare: _ => reservedWord("declare"),
        kw_begin: _ => reservedWord("begin"),
        kw_exception: _ => reservedWord("exception"),
        kw_exceptions: _ => reservedWord("exceptions"),
        kw_end: _ => reservedWord("end"),
        kw_order: _ => reservedWord("order"),
        kw_or: _ => reservedWord("or"),
        kw_and: _ => reservedWord("and"),
        kw_replace: _ => reservedWord("replace"),
        kw_editionable: _ => reservedWord("editionable"),
        kw_noneditionable: _ => reservedWord("noneditionable"),
        kw_metadata: _ => reservedWord("metadata"),
        kw_none: _ => reservedWord("none"),
        kw_default: _ => reservedWord("default"),
        kw_collation: _ => reservedWord("collation"),
        kw_using_nls_comp: _ => reservedWord("using_nls_comp"),
        kw_authid: _ => reservedWord("authid"),
        kw_current_user: _ => reservedWord("current_user"),
        kw_definer: _ => reservedWord("definer"),
        kw_accessible: _ => reservedWord("accessible"),
        kw_by: _ => reservedWord("by"),
        kw_reuse: _ => reservedWord("reuse"),
        kw_reset: _ => reservedWord("reset"),
        kw_final: _ => reservedWord("final"),
        kw_overriding: _ => reservedWord("overriding"),
        kw_instantiable: _ => reservedWord("instantiable"),
        kw_member: _ => reservedWord("member"),
        kw_static: _ => reservedWord("static"),
        kw_settings: _ => reservedWord("settings"),
        kw_byte: _ => reservedWord("byte"),
        kw_char: _ => reservedWord("char"),
        kw_is: _ => reservedWord("is"),
        kw_as: _ => reservedWord("as"),
        kw_ref: _ => reservedWord("ref"),
        kw_table: _ => reservedWord("table"),
        kw_of: _ => reservedWord("of"),
        kw_index: _ => reservedWord("index"),
        kw_varray: _ => reservedWord("varray"),
        kw_array: _ => reservedWord("array"),
        kw_cursor: _ => reservedWord("cursor"),
        kw_record: _ => reservedWord("record"),
        kw_deterministic: _ => reservedWord("deterministic"),
        kw_pipelined: _ => reservedWord("pipelined"),
        kw_parallel_enable: _ => reservedWord("parallel_enable"),
        kw_enable: _ => reservedWord("enable"),
        kw_disable: _ => reservedWord("disable"),
        kw_rename: _ => reservedWord("rename"),
        kw_result_cache: _ => reservedWord("result_cache"),
        kw_exists: _ => reservedWord("exists"),
        kw_extend: _ => reservedWord("extend"),
        kw_between: _ => reservedWord("between"),
        kw_found: _ => reservedWord("found"),
        kw_isopen: _ => reservedWord("isopen"),
        kw_notfound: _ => reservedWord("notfound"),
        kw_in: _ => reservedWord("in"),
        kw_out: _ => reservedWord("out"),
        kw_nocopy: _ => reservedWord("nocopy"),
        kw_like: _ => reservedWord("like"),
        kw_range: _ => reservedWord("range"),
        kw_inserting: _ => reservedWord("inserting"),
        kw_deleting: _ => reservedWord("deleting"),
        kw_updating: _ => reservedWord("updating"),
        kw_return: _ => reservedWord("return"),
        kw_string: _ => reservedWord("string"),
        kw_varchar2: _ => reservedWord("varchar2"),
        kw_varchar: _ => reservedWord("varchar"),
        kw_nvarchar2: _ => reservedWord("nvarchar2"),
        kw_nchar: _ => reservedWord("nchar"),
        kw_int: _ => reservedWord("int"),
        kw_smallint: _ => reservedWord("smallint"),
        kw_real: _ => reservedWord("real"),
        kw_binary_float: _ => reservedWord("binary_float"),
        kw_binary_double: _ => reservedWord("binary_double"),
        kw_simple_float: _ => reservedWord("simple_float"),
        kw_simple_double: _ => reservedWord("simple_double"),
        kw_binary_integer: _ => reservedWord("binary_integer"),
        kw_pls_integer: _ => reservedWord("pls_integer"),
        kw_natural: _ => reservedWord("natural"),
        kw_naturaln: _ => reservedWord("naturaln"),
        kw_positive: _ => reservedWord("positive"),
        kw_positiven: _ => reservedWord("positiven"),
        kw_signtype: _ => reservedWord("signtype"),
        kw_simple_integer: _ => reservedWord("simple_integer"),
        kw_integer: _ => reservedWord("integer"),
        kw_number: _ => reservedWord("number"),
        kw_float: _ => reservedWord("float"),
        kw_long: _ => reservedWord("long"),
        kw_raw: _ => reservedWord("raw"),
        kw_date: _ => reservedWord("date"),
        kw_timestamp: _ => reservedWord("timestamp"),
        kw_join: _ => reservedWord("join"),
        kw_cross: _ => reservedWord("cross"),
        kw_inner: _ => reservedWord("inner"),
        kw_with: _ => reservedWord("with"),
        kw_context: _ => reservedWord("context"),
        kw_self: _ => reservedWord("self"),
        kw_local: _ => reservedWord("local"),
        kw_time: _ => reservedWord("time"),
        kw_zone: _ => reservedWord("zone"),
        kw_interval: _ => reservedWord("interval"),
        kw_year: _ => reservedWord("year"),
        kw_month: _ => reservedWord("month"),
        kw_day: _ => reservedWord("day"),
        kw_minute: _ => reservedWord("minute"),
        kw_second: _ => reservedWord("second"),
        kw_to: _ => reservedWord("to"),
        kw_blob: _ => reservedWord("blob"),
        kw_clob: _ => reservedWord("clob"),
        kw_nclob: _ => reservedWord("nclob"),
        kw_bfile: _ => reservedWord("bfile"),
        kw_rowid: _ => reservedWord("rowid"),
        kw_urowid: _ => reservedWord("urowid"),
        kw_boolean: _ => reservedWord("boolean"),
        kw_character: _ => reservedWord("character"),
        kw_set: _ => reservedWord("set"),
        kw_varying: _ => reservedWord("varying"),
        kw_numeric: _ => reservedWord("numeric"),
        kw_decimal: _ => reservedWord("decimal"),
        kw_dec: _ => reservedWord("dec"),
        kw_double: _ => reservedWord("double"),
        kw_precision: _ => reservedWord("precision"),
        kw_sys: _ => reservedWord("sys"),
        kw_anydata: _ => reservedWord("anydata"),
        kw_anytype: _ => reservedWord("anytype"),
        kw_anydataset: _ => reservedWord("anydataset"),
        kw_xmltype: _ => reservedWord("xmltype"),
        kw_uritype: _ => reservedWord("uritype"),
        kw_sdo_geometry: _ => reservedWord("sdo_geometry"),
        kw_sdo_topo_geometry: _ => reservedWord("sdo_topo_geometry"),
        kw_sdo_georaster: _ => reservedWord("sdo_georaster"),
        kw_constant: _ => reservedWord("constant"),
        kw_json_element_t: _ => reservedWord("json_element_t"),
        kw_json_array_t: _ => reservedWord("json_array_t"),
        kw_json_object_t: _ => reservedWord("json_object_t"),
        kw_json_scalar_t: _ => reservedWord("json_scalar_t"),
        kw_json_key_list: _ => reservedWord("json_key_list"),
        kw_language: _ => reservedWord("language"),
        kw_java: _ => reservedWord("java"),
        kw_name: _ => reservedWord("name"),
        kw_c: _ => reservedWord("c"),
        kw_external: _ => reservedWord("external"),
        kw_agent: _ => reservedWord("agent"),
        kw_parameters: _ => reservedWord("parameters"),
        kw_tdo: _ => reservedWord("tdo"),
        kw_indicator: _ => reservedWord("indicator"),
        kw_length: _ => reservedWord("length"),
        kw_duration: _ => reservedWord("duration"),
        kw_maxlen: _ => reservedWord("maxlen"),
        kw_charsetid: _ => reservedWord("charsetid"),
        kw_charsetfrom: _ => reservedWord("charsetfrom"),
        kw_struct: _ => reservedWord("struct"),
        kw_reference: _ => reservedWord("reference"),
        kw_object: _ => reservedWord("object"),
        kw_map: _ => reservedWord("map"),
        kw_constructor: _ => reservedWord("constructor"),
        kw_result: _ => reservedWord("result"),
        kw_invalidate: _ => reservedWord("invalidate"),
        kw_cascade: _ => reservedWord("cascade"),
        kw_convert: _ => reservedWord("convert"),
        kw_substitutable: _ => reservedWord("substitutable"),
        kw_including: _ => reservedWord("including"),
        kw_data: _ => reservedWord("data"),
        kw_force: _ => reservedWord("force"),
        kw_comment: _ => reservedWord("comment"),
        kw_write: _ => reservedWord("write"),
        kw_batch: _ => reservedWord("batch"),
        kw_into: _ => reservedWord("into"),
        kw_add: _ => reservedWord("add"),
        kw_drop: _ => reservedWord("drop"),
        kw_modify: _ => reservedWord("modify"),
        kw_attribute: _ => reservedWord("attribute"),
        kw_element: _ => reservedWord("element"),
        kw_validate: _ => reservedWord("validate"),
        kw_pragma: _ => reservedWord("pragma"),
        kw_asterisk: _ => reservedWord("*"),
        // fork: Oracle DDL / DCL keywords
        kw_treat: _ => reservedWord("treat"),
        kw_extract: _ => reservedWord("extract"),
        kw_cast: _ => reservedWord("cast"),
        kw_escape: _ => reservedWord("escape"),
        kw_multiset: _ => reservedWord("multiset"),
        kw_leading: _ => reservedWord("leading"),
        kw_trailing: _ => reservedWord("trailing"),
        kw_both: _ => reservedWord("both"),
        // $IF condition $THEN, $ELSIF condition $THEN, $ELSE, $END
        selection_directive: _ => token(choice(
            seq(new RegExp('\\$' + caseInsensitive('if')), /([^$]|\$\$)*/, new RegExp('\\$' + caseInsensitive('then'))),
            seq(new RegExp('\\$' + caseInsensitive('elsif')), /([^$]|\$\$)*/, new RegExp('\\$' + caseInsensitive('then'))),
            new RegExp('\\$' + caseInsensitive('else')),
            new RegExp('\\$' + caseInsensitive('end')),
        )),
        // $ERROR message $END
        error_directive: _ => token(seq(
            new RegExp('\\$' + caseInsensitive('error')),
            /([^$]|\$\$)*/,
            new RegExp('\\$' + caseInsensitive('end')),
        )),
        kw_except: _ => reservedWord("except"),
        kw_role: _ => reservedWord("role"),
        kw_account: _ => reservedWord("account"),
        kw_admin: _ => reservedWord("admin"),
        kw_always: _ => reservedWord("always"),
        kw_bitmap: _ => reservedWord("bitmap"),
        kw_cache: _ => reservedWord("cache"),
        kw_column: _ => reservedWord("column"),
        kw_compress: _ => reservedWord("compress"),
        kw_constraints: _ => reservedWord("constraints"),
        kw_creation: _ => reservedWord("creation"),
        kw_deferrable: _ => reservedWord("deferrable"),
        kw_deferred: _ => reservedWord("deferred"),
        kw_expire: _ => reservedWord("expire"),
        kw_externally: _ => reservedWord("externally"),
        kw_foreign: _ => reservedWord("foreign"),
        kw_generated: _ => reservedWord("generated"),
        kw_global: _ => reservedWord("global"),
        kw_globally: _ => reservedWord("globally"),
        kw_heap: _ => reservedWord("heap"),
        kw_identified: _ => reservedWord("identified"),
        kw_identity: _ => reservedWord("identity"),
        kw_increment: _ => reservedWord("increment"),
        kw_initially: _ => reservedWord("initially"),
        kw_initrans: _ => reservedWord("initrans"),
        kw_invisible: _ => reservedWord("invisible"),
        kw_keep: _ => reservedWord("keep"),
        kw_conversion: _ => reservedWord("conversion"),
        kw_error: _ => reservedWord("error"),
        kw_over: _ => reservedWord("over"),
        kw_within: _ => reservedWord("within"),
        kw_groups: _ => reservedWord("groups"),
        kw_exclude: _ => reservedWord("exclude"),
        kw_current: _ => reservedWord("current"),
        kw_unbounded: _ => reservedWord("unbounded"),
        kw_preceding: _ => reservedWord("preceding"),
        kw_following: _ => reservedWord("following"),
        kw_dense_rank: _ => reservedWord("dense_rank"),
        kw_connect_by_root: _ => reservedWord("connect_by_root"),
        kw_hour: _ => reservedWord("hour"),
        kw_forall: _ => reservedWord("forall"),
        kw_save: _ => reservedWord("save"),
        kw_system: _ => reservedWord("system"),
        kw_explain: _ => reservedWord("explain"),
        kw_plan: _ => reservedWord("plan"),
        kw_json: _ => reservedWord("json"),
        kw_strict: _ => reservedWord("strict"),
        kw_lax: _ => reservedWord("lax"),
        kw_without: _ => reservedWord("without"),
        kw_keys: _ => reservedWord("keys"),
        kw_key: _ => reservedWord("key"),
        kw_logging: _ => reservedWord("logging"),
        kw_materialized: _ => reservedWord("materialized"),
        kw_maxtrans: _ => reservedWord("maxtrans"),
        kw_maxvalue: _ => reservedWord("maxvalue"),
        kw_minvalue: _ => reservedWord("minvalue"),
        kw_monitoring: _ => reservedWord("monitoring"),
        kw_movement: _ => reservedWord("movement"),
        kw_no: _ => reservedWord("no"),
        kw_nocache: _ => reservedWord("nocache"),
        kw_nocompress: _ => reservedWord("nocompress"),
        kw_nokeep: _ => reservedWord("nokeep"),
        kw_nologging: _ => reservedWord("nologging"),
        kw_nomaxvalue: _ => reservedWord("nomaxvalue"),
        kw_nominvalue: _ => reservedWord("nominvalue"),
        kw_nomonitoring: _ => reservedWord("nomonitoring"),
        kw_noorder: _ => reservedWord("noorder"),
        kw_noparallel: _ => reservedWord("noparallel"),
        kw_norely: _ => reservedWord("norely"),
        kw_nosort: _ => reservedWord("nosort"),
        kw_novalidate: _ => reservedWord("novalidate"),
        kw_online: _ => reservedWord("online"),
        kw_organization: _ => reservedWord("organization"),
        kw_parallel: _ => reservedWord("parallel"),
        kw_password: _ => reservedWord("password"),
        kw_pctfree: _ => reservedWord("pctfree"),
        kw_pctused: _ => reservedWord("pctused"),
        kw_preserve: _ => reservedWord("preserve"),
        kw_primary: _ => reservedWord("primary"),
        kw_private: _ => reservedWord("private"),
        kw_profile: _ => reservedWord("profile"),
        kw_public: _ => reservedWord("public"),
        kw_purge: _ => reservedWord("purge"),
        kw_quota: _ => reservedWord("quota"),
        kw_references: _ => reservedWord("references"),
        kw_rely: _ => reservedWord("rely"),
        kw_sequence: _ => reservedWord("sequence"),
        kw_session: _ => reservedWord("session"),
        kw_sort: _ => reservedWord("sort"),
        kw_storage: _ => reservedWord("storage"),
        kw_synonym: _ => reservedWord("synonym"),
        kw_tablespace: _ => reservedWord("tablespace"),
        kw_temporary: _ => reservedWord("temporary"),
        kw_triggers: _ => reservedWord("triggers"),
        kw_unlock: _ => reservedWord("unlock"),
        kw_user: _ => reservedWord("user"),
        kw_virtual: _ => reservedWord("virtual"),
        kw_visible: _ => reservedWord("visible"),
        kw_compute: _ => reservedWord("compute"),
        kw_pivot: _ => reservedWord("pivot"),
        kw_xml: _ => reservedWord("xml"),
        kw_commit: _ => reservedWord("commit"),
        kw_rollback: _ => reservedWord("rollback"),
        kw_work: _ => reservedWord("work"),
        kw_savepoint: _ => reservedWord("savepoint"),
        kw_transaction: _ => reservedWord("transaction"),
        kw_isolation: _ => reservedWord("isolation"),
        kw_level: _ => reservedWord("level"),
        kw_serializable: _ => reservedWord("serializable"),
        kw_commtted: _ => reservedWord("committed"),
        kw_segment: _ => reservedWord("segment"),
        kw_use: _ => reservedWord("use"),
        kw_mode: _ => reservedWord("mode"),
        kw_errors: _ => reservedWord("errors"),
        kw_log: _ => reservedWord("log"),
        kw_some: _ => reservedWord("some"),
        kw_sql_macro: _ => reservedWord("sql_macro"),
        kw_scalar: _ => reservedWord("scalar"),
        kw_estimate: _ => reservedWord("estimate"),
        kw_size: _ => reservedWord("size"),
        kw_list: _ => reservedWord("list"),
        kw_rebuild: _ => reservedWord("rebuild"),
        kw_unusable: _ => reservedWord("unusable"),
        kw_coalesce: _ => reservedWord("coalesce"),
        kw_usage: _ => reservedWord("usage"),
        kw_build: _ => reservedWord("build"),
        kw_prebuilt: _ => reservedWord("prebuilt"),
        kw_query: _ => reservedWord("query"),
        kw_rewrite: _ => reservedWord("rewrite"),
        kw_never: _ => reservedWord("never"),
        kw_refresh: _ => reservedWord("refresh"),
        kw_fast: _ => reservedWord("fast"),
        kw_complete: _ => reservedWord("complete"),
        kw_demand: _ => reservedWord("demand"),
        kw_excluding: _ => reservedWord("excluding"),
        kw_bigfile: _ => reservedWord("bigfile"),
        kw_smallfile: _ => reservedWord("smallfile"),
        kw_undo: _ => reservedWord("undo"),
        kw_datafile: _ => reservedWord("datafile"),
        kw_tempfile: _ => reservedWord("tempfile"),
        kw_autoextend: _ => reservedWord("autoextend"),
        kw_off: _ => reservedWord("off"),
        kw_maxsize: _ => reservedWord("maxsize"),
        kw_contents: _ => reservedWord("contents"),
        kw_datafiles: _ => reservedWord("datafiles"),
        kw_call: _ => reservedWord("call"),
        kw_scn: _ => reservedWord("scn"),
        kw_id: _ => reservedWord("id"),
        kw_versions: _ => reservedWord("versions"),
        kw_unpivot: _ => reservedWord("unpivot"),
        kw_include: _ => reservedWord("include"),
    },
});

