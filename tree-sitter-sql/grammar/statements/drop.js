import { comma_list } from "../helpers.js";

export default {

  _drop_statement: $ => seq(
    choice(
      $.drop_table,
      $.drop_view,
      $.drop_materialized_view,
      $.drop_index,
      $.drop_type,
      $.drop_schema,
      $.drop_database,
      $.drop_role,
      $.drop_sequence,
      $.drop_extension,
      $.drop_function,
      $.drop_procedure,
      $.drop_trigger,
      $.drop_policy,
      $.drop_domain,
      $.drop_publication,
    ),
  ),

  drop_domain: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_domain,
    optional($._if_exists),
    comma_list($.object_reference, true),
    optional($._drop_behavior),
  )),

  drop_publication: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_publication,
    optional($._if_exists),
    comma_list($.identifier, true),
    optional($._drop_behavior),
  )),

  drop_policy: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_policy,
    optional($._if_exists),
    $.identifier,
    $.keyword_on,
    $.object_reference,
    optional($._drop_behavior),
  )),

  drop_table: $ => prec.right(seq(
    $.keyword_drop,
    optional($._temporary),
    $.keyword_table,
    optional($._if_exists),
    comma_list($.object_reference, true),
    // H2/HSQLDB: DROP TABLE t IF EXISTS
    optional($._if_exists),
    optional($._drop_behavior),
  )),

  drop_view: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_view,
    optional($._if_exists),
    comma_list($.object_reference, true),
    optional($._if_exists),
    optional($._drop_behavior),
  )),

  drop_materialized_view: $ => seq(
    $.keyword_drop,
    $.keyword_materialized,
    $.keyword_view,
    optional($._if_exists),
    comma_list($.object_reference, true),
    optional($._drop_behavior),
  ),

  drop_schema: $ => seq(
    $.keyword_drop,
    $.keyword_schema,
    optional($._if_exists),
    $.identifier,
    optional($._drop_behavior)
  ),

  drop_database: $ => prec.left(seq(
    $.keyword_drop,
    $.keyword_database,
    optional($._if_exists),
    $.identifier,
    optional($.keyword_with),
    optional($.keyword_force),
  )),

  drop_role: $ => prec.right(seq(
    $.keyword_drop,
    choice(
      $.keyword_group,
      $.keyword_role,
      $.keyword_user,
    ),
    optional($._if_exists),
    $._account,
    repeat(seq(',', $._account)),
  )),

  drop_type: $ => seq(
    $.keyword_drop,
    $.keyword_type,
    optional($._if_exists),
    $.object_reference,
    optional($._drop_behavior),
  ),

  drop_sequence: $ => seq(
    $.keyword_drop,
    $.keyword_sequence,
    optional($._if_exists),
    comma_list($.object_reference, true),
    optional($._drop_behavior),
  ),

  drop_index: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_index,
    optional($.keyword_concurrently),
    optional($._if_exists),
    optional(seq($.identifier, '.')),
    field("name", $.identifier),
    optional($._drop_behavior),
    optional(
      seq(
          $.keyword_on,
          $.object_reference,
      ),
    ),
  )),

  drop_extension: $ => seq(
    $.keyword_drop,
    $.keyword_extension,
    optional($._if_exists),
    comma_list($.identifier, true),
    optional(choice($.keyword_cascade, $.keyword_restrict)),
  ),

  drop_function: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_function,
    optional($._if_exists),
    $.object_reference,
    optional($.function_arguments),
    repeat(seq(',', $.object_reference, optional($.function_arguments))),
    optional($._drop_behavior),
  )),

  drop_procedure: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_procedure,
    optional($._if_exists),
    $.object_reference,
    optional($.function_arguments),
    repeat(seq(',', $.object_reference, optional($.function_arguments))),
    optional($._drop_behavior),
  )),

  drop_trigger: $ => prec.right(seq(
    $.keyword_drop,
    $.keyword_trigger,
    optional($._if_exists),
    $.object_reference,
    optional(seq($.keyword_on, $.object_reference)),
    optional($._drop_behavior),
  )),

};
