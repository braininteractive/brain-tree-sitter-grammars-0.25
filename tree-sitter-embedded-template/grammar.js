/**
 * @file Embedded Template grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: 'embedded_template',

  extras: _ => [],

  rules: {
    template: $ => repeat(choice(
      $.directive,
      $.output_directive,
      $.comment_directive,
      $.graphql_directive,
      $.content,
    )),

    code: _ => repeat1(choice(/[^%=_-]+|[%=_-]/, '%%>')),

    content: _ => prec.right(repeat1(choice(/[^<]+|</, '<%%'))),

    directive: $ => seq(
      choice('<%', '<%_', '<%|', '<%~'),
      optional($.code),
      choice('%>', '-%>', '_%>'),
    ),

    output_directive: $ => seq(
      // (fork: upstream also listed `xyz` here, so text starting with `xyz`
      // right after a tag, as in `%>xyz</p>`, opened an output directive)
      choice('<%=', '<%==', '<%|=', '<%|==', '<%-'),
      optional($.code),
      choice('%>', '-%>', '=%>'),
    ),

    comment_directive: $ => seq(
      '<%#',
      optional(alias($.code, $.comment)),
      '%>',
    ),

    graphql_directive: $ => seq(
      '<%graphql',
      optional($.code),
      '%>',
    ),
  },
});
