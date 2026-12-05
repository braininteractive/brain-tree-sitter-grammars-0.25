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
    // a MySQL/MariaDB stored-program body, BEGIN ... END, kept as one token
    $.compound_statement,
    // a MySQL `# ...` comment line between statements
    $._hash_comment,
    // a MySQL `/*!NNNNN ... */` version comment between statements, with its `;`
    $._version_comment,
  ],

  conflicts: $ => [
    [$.object_reference, $._qualified_field],
    [$.field, $._qualified_field],
    [$._inner_default_expression, $._expression],
    [$._column, $._qualified_field],
    [$.object_reference],
    [$.between_expression, $.binary_expression],
    [$.time],
    [$.timestamp],
  ],

  precedences: $ => [
    [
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
        $.statement,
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
