/**
 * @file Freemarker Template grammar for tree-sitter
 * @author Adapted from tree-sitter-embedded-template
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: 'freemarker',

  extras: _ => [],

  // Directive parameters and interpolation expressions are scanned by
  // src/scanner.c, which skips over strings, parentheses, brackets and hash
  // literals (that may contain `>`, `]`, `/` or `}`).
  externals: $ => [
    $.directive_content,
    $._square_directive_content,
    $.expression,
    $._implicit_directive_name,
  ],

  rules: {
    template: $ => repeat(choice(
      $.directive,
      $.interpolation,
      $.comment,
      $.content,
    )),

    // Content: anything that's not a directive, interpolation, or comment
    content: _ => prec.right(repeat1(choice(
      /[^<\[\$]+/,
      '<',
      '[',
      '$',
    ))),

    // Interpolation: ${...}
    interpolation: $ => seq(
      '${',
      optional($.expression),
      '}',
    ),

    // Comments: <#-- ... --> or [#-- ... --]
    comment: $ => choice(
      // (the closing `-->` may follow a run of dashes: `<#------->`)
      seq('<#--', optional($.comment_content), alias(/--+>/, '-->')),
      seq('[#--', optional($.comment_content), alias(/--+\]/, '--]')),
    ),

    // Match the whole comment body in one token, allowing interior hyphens
    // (e.g. "LICENSE-2.0"). A hyphen is only significant when it begins the
    // closing delimiter `-->` or `--]`; everything else — including single and
    // double hyphens followed by other characters — is comment content.
    comment_content: _ => /([^-]|-[^-]|--+[^>\]-])+/,

    // Directives: <#keyword ...> or [#keyword ...]
    directive: $ => choice(
      $.angle_directive,
      $.square_directive,
      $.angle_user_directive,
      $.square_user_directive,
    ),

    // Angle bracket directives: <#keyword>, </#keyword> and the
    // self-closing form <#keyword .../> (e.g. `<#assign x = 1/>`, `<#t/>`)
    angle_directive: $ => seq(
      choice('<#', '</#'),
      $.directive_name,
      optional($.directive_content),
      choice('>', '/>'),
    ),

    // Square bracket directives: [#keyword], [/#keyword] and [#keyword .../]
    square_directive: $ => seq(
      choice('[#', '[/#'),
      $.directive_name,
      optional(alias($._square_directive_content, $.directive_content)),
      choice(']', '/]'),
    ),

    // User directives with @: <@name> and </@name>
    angle_user_directive: $ => seq(
      choice(
        seq('<@', $.directive_name),
        // `</@>` ends the innermost user directive: its name is implicit
        seq('</@', choice($.directive_name, alias($._implicit_directive_name, $.directive_name))),
      ),
      optional($.directive_content),
      choice('>', '/>'),
    ),

    // User directives with @: [@name] and [/@name]
    square_user_directive: $ => seq(
      choice(
        seq('[@', $.directive_name),
        seq('[/@', choice($.directive_name, alias($._implicit_directive_name, $.directive_name))),
      ),
      optional(alias($._square_directive_content, $.directive_content)),
      choice(']', '/]'),
    ),

    // A name, or a namespaced macro name (`<@layout.page>`, `<@s.url>`)
    // (`.main.foo`: a special-variable namespace; names may be non-ASCII)
    directive_name: _ => /\.?[\p{L}_$][\p{L}\p{N}_$]*(\.[\p{L}_$][\p{L}\p{N}_$]*)*/,
  },
});
