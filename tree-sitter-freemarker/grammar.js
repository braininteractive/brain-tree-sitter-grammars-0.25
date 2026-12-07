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
    $._noparse_text,
    $._comment_text,
    $._noparse_empty,
  ],

  word: $ => $.directive_name,

  rules: {
    template: $ => repeat(choice(
      $.directive,
      $.interpolation,
      $.comment,
      $.content,
      $._noparse,
    )),

    // `<#noparse>`: the text up to the end tag (`</#noparse>`, `</noparse>`) is
    // not parsed, so `${x}` and `<#if>` there are text. The end tag is an
    // ordinary directive. (An empty body is a zero-width hidden token.)
    _noparse: $ => seq(
      alias($._noparse_start, $.directive),
      choice(alias($._noparse_text, $.content), $._noparse_empty),
    ),

    _noparse_start: $ => choice(
      alias($._angle_noparse, $.angle_directive),
      alias($._square_noparse, $.square_directive),
    ),

    _angle_noparse: $ => seq(
      '<#',
      $._noparse_name,
      optional($.directive_content),
      '>',
    ),

    _square_noparse: $ => seq(
      '[#',
      $._noparse_name,
      optional(alias($._square_directive_content, $.directive_content)),
      ']',
    ),

    _noparse_name: $ => choice(
      alias('noparse', $.directive_name),
      alias('noParse', $.directive_name),
    ),

    // Content: anything that's not a directive, interpolation, or comment.
    // A `#` is text unless it opens `#{`. `<#`, `</#`, `[#` and `[/#` open a
    // tag only before a name (or `<#--`): FreeMarker reads `<# x` and `<#1` as
    // text (taken here with the character after them).
    content: _ => prec.right(repeat1(choice(
      /[^<\[\$#]+/,
      /#[^{<\[\$#][^<\[\$#]*/,
      /#/,
      '<',
      '[',
      '$',
      /[<\[]\/?#([^A-Za-z_<\[\$#{-]|-[^<\[\$#{-])/,
    ))),

    // Interpolation: ${...}, and the legacy numerical interpolation #{...}
    // (`#{n; m2M5}`), which FreeMarker 2.3 still reads by default
    interpolation: $ => seq(
      choice('${', '#{'),
      optional($.expression),
      '}',
    ),

    // Comments: <#-- ... --> or [#-- ... --]
    comment: $ => choice(
      // (the closing `-->` may follow a run of dashes: `<#------->`)
      seq('<#--', optional($.comment_content), alias(/--+>/, '-->')),
      seq('[#--', optional(alias($._square_comment_content, $.comment_content)), alias(/--+\]/, '--]')),
      // the legacy `<#comment>...</#comment>` (deprecated): its body is not
      // parsed; the end tag may be `</#comment>`, `</comment>` or `[/#comment]`
      seq(
        choice(
          alias(/<#comment[ \t\r\n]*[>\]]/, '<#comment>'),
          alias(/\[#comment[ \t\r\n]*[>\]]/, '[#comment]'),
        ),
        optional(alias($._comment_text, $.comment_content)),
        choice(
          alias(/<\/#?comment[ \t\r\n]*[>\]]/, '</#comment>'),
          alias(/\[\/#?comment[ \t\r\n]*[>\]]/, '[/#comment]'),
        ),
      ),
    ),

    // Match the whole comment body in one token, allowing interior hyphens
    // (e.g. "LICENSE-2.0"). A hyphen is only significant when it begins the
    // closing delimiter: `-->` ends `<#--`, `--]` ends `[#--` (each may appear
    // in the other kind of comment); everything else — including single and
    // double hyphens followed by other characters — is comment content.
    comment_content: _ => /([^-]|-[^-]|--+[^>-])+/,

    _square_comment_content: _ => /([^-]|-[^-]|--+[^\]-])+/,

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

    // User directives with @: <@name> and </@name>. The called value may also
    // be an expression that does not start with a name (`<@"…"?interpret/>`).
    angle_user_directive: $ => seq(
      choice(
        seq('<@', $.directive_name, optional($.directive_content)),
        seq('<@', $.directive_content),
        // `</@>` ends the innermost user directive: its name is implicit
        seq(
          '</@',
          choice($.directive_name, alias($._implicit_directive_name, $.directive_name)),
          optional($.directive_content),
        ),
      ),
      choice('>', '/>'),
    ),

    // User directives with @: [@name] and [/@name]
    square_user_directive: $ => seq(
      choice(
        seq('[@', $.directive_name, optional(alias($._square_directive_content, $.directive_content))),
        seq('[@', alias($._square_directive_content, $.directive_content)),
        seq(
          '[/@',
          choice($.directive_name, alias($._implicit_directive_name, $.directive_name)),
          optional(alias($._square_directive_content, $.directive_content)),
        ),
      ),
      choice(']', '/]'),
    ),

    // A name, or a namespaced macro name (`<@layout.page>`, `<@s.url>`)
    // (`.main.foo`: a special-variable namespace; names may be non-ASCII, hold
    // `@` and the escapes `\-`, `\.`, `\:`, `\#`: `<@my\-macro>`)
    directive_name: _ => /\.?([\p{L}_$@]|\\[-.:#])([\p{L}\p{N}_$@]|\\[-.:#])*(\.([\p{L}_$@]|\\[-.:#])([\p{L}\p{N}_$@]|\\[-.:#])*)*/,
  },
});
