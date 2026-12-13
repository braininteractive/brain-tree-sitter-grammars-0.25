import { comma_list } from "../helpers.js";

export default {

  _delete_statement: $ => seq(
    $.delete,
    alias($._delete_from, $.from),
    optional($.returning),
  ),

  _delete_from: $ => seq(
    $._delete_target,
    optional($.where),
    optional($.order_by),
    optional($.limit),
  ),

  // FROM [ONLY] t [alias] [USING ...]: one hidden rule, so its optional parts do not
  // multiply the states of the WHERE / ORDER BY / LIMIT that follow
  _delete_target: $ => seq(
    $.keyword_from,
    optional(
      $.keyword_only,
    ),
    $.object_reference,
    optional($._alias),
    // PostgreSQL: DELETE FROM t USING u, v WHERE ...
    optional(seq($.keyword_using, comma_list($.relation, true))),
  ),

  delete: $ => seq(
    $.keyword_delete,
    optional($.index_hint),
  ),

};
