import keyword_rules from "./grammar/keywords.js";
import type_rules from "./grammar/types.js";
import column_list_rules from "./grammar/column-lists.js";
import expression_rules from "./grammar/expressions.js";
import transaction_rules from "./grammar/transactions.js";
import statement_rules from "./grammar/statements/index.js";

export default grammar({
  name: 'sql',

  extras: $ => [
    /\s\n/,
    /\s/,
    $.comment,
    $.marginalia,
  ],


  externals: $ => [
    $._dollar_quoted_string_start_tag,
    $._dollar_quoted_string_end_tag,
    $._dollar_quoted_string,
    // `DELIMITER x` (MySQL client) and psql meta-commands (`\connect db`)
    $.client_command,
    // the statement delimiter set by `DELIMITER x` (e.g. `//`, `$$`, `;;`)
    $._custom_delimiter,
    // zero-width: `COPY ... FROM stdin` is followed by `;` and inline data
    $._copy_data_start,
    // the inline data of `COPY ... FROM stdin;`, up to its `\.` line
    $.copy_data,
    // a MySQL `# ...` comment line between statements
    $._hash_comment,
    // a MySQL `/*!NNNNN ... */` version comment between statements, with its `;`
    $._version_comment,
    // the name of a PostgreSQL named argument, when `=>` or `:=` follows it
    $._named_argument,
  ],

  conflicts: $ => [
    [$.object_reference, $._qualified_field],
    [$._inner_default_expression, $._expression],
    [$._column, $._qualified_field],
    [$.object_reference],
    [$.between_expression, $.binary_expression],
    [$.time],
    [$.timestamp],
    // UPDATE t SET (a, b) = ... against SET (a).b = ...: the token after `)` tells
    [$._column, $.object_reference],
  ],

  precedences: $ => [
    [
      // LIMIT ALL ends the clause: `ALL (...)` cannot follow it
      'limit_all',
      'binary_is',
      'unary_not',
      'binary_exp',
      'binary_times',
      'binary_plus',
      'unary_other',
      'binary_other',
      'binary_in',
      'binary_compare',
      'binary_relation',
      'pattern_matching',
      'between',
      'clause_connective',
      'clause_disjunctive',
    ],
  ],

  word: $ => $._identifier,

  // INTO, INTERSECT and NOT are reserved in the SQL standard and in every dialect parsed here
  // (PostgreSQL, MySQL/MariaDB, SQLite), so they never read as names. Declaring them lets the
  // generator merge the states that may see them with those that may see the shorter keywords
  // they extend (`IN` and `INT` are prefixes of `INTO` and `INTERSECT`, `NO` of `NOT`).
  reserved: {
    global: $ => [$.keyword_into, $.keyword_intersect, $.keyword_not],
  },

  rules: {
    program: $ => seq(
      // any number of transactions, statements, or blocks with a terminating ;
      repeat(
        choice(
          seq(
            choice(
              $.transaction,
              $._any_statement,
              $.block,
            ),
            ';',
          ),
          // MySQL dump: `/*!40101 SET NAMES utf8 */;` (a version comment and its `;`)
          alias($._version_comment, $.marginalia),
          // an empty statement (`;;`)
          ';',
          $.client_command,
          alias($._hash_comment, $.comment),
          // MySQL client: after `DELIMITER //`, a stored routine ends with `//`
          seq(
            alias($._delimited_routine, $.statement),
            $._custom_delimiter,
          ),
          $._custom_delimiter,
          // pg_dump: `COPY t (a, b) FROM stdin;` followed by its data
          seq(
            alias($._copy_from_stdin, $.statement),
            $._copy_data_start,
            ';',
            $.copy_data,
          ),
        ),
      ),
      // optionally, a single statement without a terminating ;
      optional(
        $._any_statement,
      ),
    ),

    comment: _ => /--.*/,
    // https://stackoverflow.com/questions/13014947/regex-to-match-a-c-style-multiline-comment
    marginalia: _ => /\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//,

    ...keyword_rules,
    ...type_rules,
    ...column_list_rules,
    ...expression_rules,
    ...transaction_rules,
    ...statement_rules,

  }

});
