/**
 * @file JSP (JavaServer Pages) grammar for tree-sitter
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: 'jsp',

  extras: _ => [],

  externals: $ => [
    $._comment_content,
  ],

  rules: {
    template: $ => repeat(choice(
      $.comment,
      $.directive,
      $.declaration,
      $.expression,
      $.scriptlet,
      $.el_expression,
      $.content,
    )),

    // <%-- JSP comment --%>
    // The comment ends at the first `--%>`; when a run of dashes precedes it
    // (`<%-- note ---%>`), the closing delimiter takes the whole run.
    comment: $ => seq(
      '<%--',
      optional($._comment_content),
      alias(/--+%>/, '--%>'),
    ),

    // <%@ page/taglib/include attributes %>
    directive: $ => seq(
      '<%@',
      optional($.directive_attribute),
      '%>',
    ),

    // Everything between `<%@` and `%>`: the directive's name, then its
    // attributes (`page import="java.util.*" session="false"`). A quoted value
    // may hold `%>`; a backslash escapes the next character.
    directive_attribute: $ => seq(
      optional($._directive_space),
      field('name', $.directive_name),
      repeat(choice($._directive_space, $.attribute)),
    ),

    _directive_space: _ => /[ \t\r\n\f]+/,

    // page, include, taglib; tag, attribute, variable in tag files
    directive_name: _ => /[\p{L}_][\p{L}\p{N}_.:-]*/,

    attribute: $ => seq(
      field('name', $.attribute_name),
      optional($._directive_space),
      '=',
      optional($._directive_space),
      field('value', $.attribute_value),
    ),

    attribute_name: _ => /[\p{L}_:][\p{L}\p{N}_.:-]*/,

    attribute_value: _ => choice(
      /"([^"\\]|\\(.|\n))*"/,
      /'([^'\\]|\\(.|\n))*'/,
    ),

    // <%! variable and method declarations %>
    declaration: $ => seq(
      '<%!',
      optional($.code),
      '%>',
    ),

    // <%= expression to output %>
    expression: $ => seq(
      '<%=',
      optional($.code),
      '%>',
    ),

    // <% scriptlet code %>
    scriptlet: $ => seq(
      '<%',
      optional($.code),
      '%>',
    ),

    // Java code inside <% %>, <%= %>, and <%! %> blocks.
    // Parsed as opaque text here; Java highlighting is provided
    // via language injection (see queries/injections.scm).
    // The code ends at the first `%>` (`x %%>` is the code `x %`).
    code: _ => repeat1(choice(
      /[^%]+/,
      /%/,
    )),

    // ${expr} and #{expr} — Expression Language
    el_expression: $ => seq(
      choice('${', '#{'),
      optional($.el_content),
      '}',
    ),

    // The expression ends at the first `}` outside quotes and nested braces
    // (EL 3.0: `${{1, 2}.stream().count()}`); inside quotes a backslash
    // escapes the next character (`${'it\'s'}`, `${"}"}`). Outside quotes a
    // backslash and the next character stay together: EL has no `\` token, and
    // in a custom action's attribute `\"` is a quote escaped for the attribute
    // (`<c:out value="${m[\"k\"]}"/>`).
    el_content: $ => repeat1(choice(
      /[^{}'"\\]+/,
      /\\(.|\n)/,
      $._el_string,
      $._el_braces,
    )),

    _el_braces: $ => seq(
      '{',
      repeat(choice(/[^{}'"\\]+/, /\\(.|\n)/, $._el_string, $._el_braces)),
      '}',
    ),

    _el_string: _ => choice(
      /'([^'\\]|\\(.|\n))*'/,
      /"([^"\\]|\\(.|\n))*"/,
    ),

    // Template text. `\\$` and `\\#` are escapes (`\\${x}` is text); `${`, `#{`
    // and `<%` start an element even right after a `$`, `#` or `<`.
    content: _ => prec.right(repeat1(choice(
      /[^<$#\\]+/,
      /\\[$#]?/,
      '$',
      '#',
      '<',
    ))),
  },
});
