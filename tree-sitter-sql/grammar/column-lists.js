import { comma_list, optional_parenthesis, paren_list, wrapped_in_parenthesis } from "./helpers.js";

export default {

  _column_list: $ => paren_list(alias($._column, $.column), true),

  _column: $ => choice(
    $.identifier,
    alias($._literal_string, $.literal),
  ),

  _key_value_pair: $ => seq(
    field('key',$.identifier),
    '=',
    field('value', alias($._literal_string, $.literal)),
  ),

  column_definitions: $ => seq(
    '(',
    comma_list($.column_definition, true),
    optional($.constraints),
    ')',
  ),

  column_definition: $ => prec.left(seq(
    field('name', choice(
      $._column,
      // PostgreSQL / SQLite: a column named `key` or `index`
      alias($.keyword_key, $.identifier),
      alias($.keyword_index, $.identifier),
    )),
    field('type', choice($._type, $._parametric_custom_type, $._string_custom_type)),
    repeat($._column_constraint),
  )),

  // SQLite reads a single-quoted string as a name where only a name may stand:
  // CREATE TABLE 'logs' ('id' is still a string there), INSERT INTO 'logs', a type 'text'
  _string_name: $ => field('name', alias($._single_quote_string, $.identifier)),
  // one hidden rule, so the rest of CREATE TABLE and INSERT follows a single symbol
  _table_name: $ => choice($.object_reference, alias($._string_name, $.object_reference)),
  _string_custom_type: $ => field('custom_type', alias($._string_name, $.object_reference)),

  _column_comment: $ => seq(
    $.keyword_comment,
    alias($._literal_string, $.literal)
  ),

  _column_constraint: $ => prec.left(choice(
    choice(
      $.keyword_null,
      $._not_null,
    ),
    prec.right(seq(
      $.keyword_references,
      $.object_reference,
      optional(paren_list($.identifier, true)),
      repeat($._referential_action),
    )),
    $._default_expression,
    $._primary_key,
    $.keyword_auto_increment,
    // T-SQL, Sybase: IDENTITY [(seed, increment)]; HSQLDB, H2: IDENTITY
    prec.right(seq(
      $.keyword_identity,
      optional(wrapped_in_parenthesis(seq(alias($._integer, $.literal), ',', alias($._integer, $.literal)))),
    )),
    // MySQL: varchar(10) BINARY (binary collation), TEXT ASCII (latin1)
    $.keyword_binary,
    $.keyword_ascii,
    $.direction,
    $._column_comment,
    $._check_constraint,
    seq(
      optional(seq($.keyword_generated, $.keyword_always)),
      $.keyword_as,
      $._expression,
    ),
    choice(
      $.keyword_stored,
      $.keyword_virtual,
    ),
    $.keyword_unique,
    // MySQL: UNIQUE KEY, KEY (column-level)
    seq(optional($.keyword_unique), $.keyword_key),
    // GENERATED { ALWAYS | BY DEFAULT } AS IDENTITY [ ( sequence options ) ]
    // (GENERATED ALWAYS AS IDENTITY keeps its upstream reading: `AS` expression)
    prec.right(seq(
      $.keyword_generated,
      $.keyword_by,
      $.keyword_default,
      $.keyword_as,
      $.keyword_identity,
      optional(wrapped_in_parenthesis(repeat1(seq($._sequence_option, optional(','))))),
    )),
    // MySQL: ON UPDATE CURRENT_TIMESTAMP
    seq(
      $.keyword_on,
      $.keyword_update,
      prec.right(seq($.keyword_current_timestamp, optional(wrapped_in_parenthesis(optional(alias($._natural_number, $.literal)))))),
    ),
    // MySQL: CHARACTER SET utf8mb4
    seq(
      choice(seq($.keyword_character, $.keyword_set), $.keyword_charset),
      $.identifier,
    ),
    seq($.keyword_collate, optional(seq($.identifier, '.')), $.identifier),
    // CONSTRAINT name, naming the constraint that follows
    seq($.keyword_constraint, $.identifier),
    seq(optional($.keyword_not), $.keyword_deferrable),
    seq($.keyword_initially, choice($.keyword_deferred, $.keyword_immediate)),
  )),

  _referential_action: $ => prec.right(choice(
    seq(
      $.keyword_on,
      choice($.keyword_delete, $.keyword_update),
      choice(
        seq($.keyword_no, $.keyword_action),
        $.keyword_restrict,
        $.keyword_cascade,
        seq(
          $.keyword_set,
          choice($.keyword_null, $.keyword_default),
            optional(paren_list($.identifier, true))
        ),
      ),
    ),
    seq($.keyword_match, choice($.keyword_full, $.keyword_partial, $.keyword_simple)),
  )),

  _sequence_option: $ => choice(
    seq($.keyword_increment, optional($.keyword_by), alias($._integer, $.literal)),
    seq($.keyword_minvalue, alias($._integer, $.literal)),
    seq($.keyword_maxvalue, alias($._integer, $.literal)),
    seq($.keyword_no, choice($.keyword_minvalue, $.keyword_maxvalue, $.keyword_cycle)),
    seq($.keyword_start, optional($.keyword_with), alias($._integer, $.literal)),
    seq($.keyword_restart, optional($.keyword_with), alias($._integer, $.literal)),
    seq($.keyword_cache, alias($._integer, $.literal)),
    $.keyword_cycle,
    seq($.keyword_sequence, $.keyword_name, $.object_reference),
  ),

  _check_constraint: $ => seq(
    optional(
      seq(
        $.keyword_constraint,
        $.literal
      )
    ),
    $.keyword_check,
    // any predicate; pg_dump writes CHECK ((expr))
    wrapped_in_parenthesis($._expression),
    optional(seq($.keyword_no, $.keyword_inherit)),
  ),

  _default_expression: $ => seq(
    $.keyword_default,
    optional_parenthesis($._inner_default_expression),
  ),
  // Same precedence as `_expression`, with a declared conflict: after
  // `DEFAULT false` a `NOT` may start `NOT NULL` or `NOT LIKE ...`, so both
  // readings are kept until the next token.
  _inner_default_expression: $ => prec(1, choice(
      $.literal,
      $.list,
      $.cast,
      $.binary_expression,
      $.unary_expression,
      $.array,
      $.invocation,
      prec.right(seq($.keyword_current_timestamp, optional(wrapped_in_parenthesis(optional(alias($._natural_number, $.literal)))))),
      alias($.implicit_cast, $.cast),
      // CURRENT_DATE, CURRENT_USER, LOCALTIMESTAMP, an enum value...
      // CURRENT_DATE, CURRENT_TIME, LOCALTIMESTAMP, LOCALTIME
      $.keyword_current_date,
      $.keyword_current_time,
      $.keyword_localtimestamp,
      $.keyword_localtime,
      $.keyword_current_user,
      $.keyword_session_user,
      $.interval,
  )),

  constraints: $ => seq(
    ',',
    $.constraint,
    repeat(
      seq(',', $.constraint),
    ),
  ),

  _unnamed_constraint: $ => choice(
    $._key_constraint,
    $._primary_key_constraint,
    $._check_constraint,
  ),

  constraint: $ => choice(
    $._constraint_literal,
    $._key_constraint,
    $._primary_key_constraint,
    $._check_constraint
  ),

  _constraint_literal: $ => prec.right(seq(
    $.keyword_constraint,
    field('name', $.identifier),
    choice(
      seq(
        $._primary_key,
        $.ordered_columns,
        repeat($._index_option),
      ),
      // PostgreSQL: ADD CONSTRAINT c PRIMARY KEY USING INDEX i
      seq(
        choice($._primary_key, $.keyword_unique),
        $.keyword_using,
        $.keyword_index,
        $.identifier,
        repeat($._index_option),
      ),
      seq(
        $._check_constraint
      ),
      $._named_key_constraint,
    )
  )),

  _primary_key_constraint: $ => prec.right(seq(
    $._primary_key,
    optional(seq($.keyword_using, $._index_method)),
    $.ordered_columns,
    repeat($._index_option),
  )),

  // MySQL index options, PostgreSQL index parameters and deferrability
  _index_option: $ => choice(
    seq($.keyword_using, $._index_method),
    seq($.keyword_comment, alias($._literal_string, $.literal)),
    seq(optional($.keyword_not), $.keyword_deferrable),
    seq($.keyword_initially, choice($.keyword_deferred, $.keyword_immediate)),
    seq($.keyword_not, $.keyword_valid),
  ),

  _index_method: $ => choice(
    $.keyword_btree,
    $.keyword_hash,
    $.keyword_gist,
    $.keyword_spgist,
    $.keyword_gin,
    $.keyword_brin,
  ),

  // `KEY k (a)` is an index even where a column named `key` of the custom
  // type `k(a)` could be read
  _key_constraint: $ => prec.right(1, seq(
    choice(
      seq(
        $.keyword_unique,
        optional(
          choice(
            $.keyword_index,
            $.keyword_key,
            seq($.keyword_nulls, optional($.keyword_not), $.keyword_distinct),
          ),
        ),
      ),
      seq(optional($.keyword_foreign), $.keyword_key, optional($._if_not_exists)),
      $.keyword_index,
      // MySQL: FULLTEXT KEY / SPATIAL INDEX
      seq(choice($.keyword_fulltext, $.keyword_spatial), optional(choice($.keyword_index, $.keyword_key))),
    ),
    optional(field('name', $.identifier)),
    optional(seq($.keyword_using, $._index_method)),
    $.ordered_columns,
    optional(
      seq(
        $.keyword_references,
        $.object_reference,
        optional(paren_list($.identifier, true)),
        repeat($._referential_action),
      ),
    ),
    repeat($._index_option),
  )),

  // after `CONSTRAINT name`: the same, without a second name
  _named_key_constraint: $ => prec.right(seq(
    choice(
      seq(
        $.keyword_unique,
        optional(
          choice(
            $.keyword_index,
            $.keyword_key,
            seq($.keyword_nulls, optional($.keyword_not), $.keyword_distinct),
          ),
        ),
      ),
      seq(optional($.keyword_foreign), $.keyword_key, optional($._if_not_exists)),
      $.keyword_index,
      // MySQL: FULLTEXT KEY / SPATIAL INDEX
      seq(choice($.keyword_fulltext, $.keyword_spatial), optional(choice($.keyword_index, $.keyword_key))),
    ),
    optional(seq($.keyword_using, $._index_method)),
    $.ordered_columns,
    optional(
      seq(
        $.keyword_references,
        $.object_reference,
        optional(paren_list($.identifier, true)),
        repeat($._referential_action),
      ),
    ),
    repeat($._index_option),
  )),

  ordered_columns: $ => paren_list(alias($.ordered_column, $.column), true),

  ordered_column: $ => seq(
    field('name', $._column),
    // MySQL index prefix length: KEY k (name(10))
    optional(wrapped_in_parenthesis(alias($._natural_number, $.literal))),
    optional($.direction),
  ),

};
