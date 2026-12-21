/**
 * @file Razor grammar for tree-sitter
 * @author Tristan Knight <admin@snappeh.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const CSHARP = require("tree-sitter-c-sharp/grammar").default;

module.exports = grammar(CSHARP, {
  name: "razor",

  // U+FEFF: a byte-order mark at the start of a file. `razor_comment` is no
  // extra: as one (while also a node) it broke any element or block holding
  // it; it is a node wherever markup or statements go.
  extras: ($) => [$.comment, /[\s\uFEFF]+/],

  conflicts: ($, o) => [

    [
      $.preproc_if,
      $.preproc_if_in_top_level,
      $.preproc_if_in_expression,
      $.preproc_if_in_attribute_list,
    ],
    [$.preproc_if, $.preproc_if_in_top_level],
    [$.preproc_if, $.preproc_if_in_top_level, $.preproc_if_in_expression],
    [$.preproc_if, $.preproc_if_in_top_level, $.preproc_if_in_attribute_list],
    [
      $.preproc_else,
      $.preproc_else_in_top_level,
      $.preproc_else_in_expression,
      $.preproc_else_in_attribute_list,
    ],
    [$.declaration, $.preproc_if_in_top_level],
    [$.type_declaration, $.declaration],
    [$.method_declaration, $._local_function_declaration],
    [$.declaration, $.preproc_else_in_top_level],
    [
      $.preproc_elif,
      $.preproc_elif_in_top_level,
      $.preproc_elif_in_expression,
      $.preproc_elif_in_attribute_list,
    ],

    [$.destructor_declaration, $._simple_name],

    [$.field_declaration, $.local_declaration_statement],
    // `@Method<int>()` against `@name<br>`: decided by what follows the `>`.
    [$.generic_name, $._razor_implicit_chain],
    ...o,
  ],

  externals: ($, original) =>
    original.concat([
      $._razor_implicit_dot,
      $._razor_attribute_dot,
      $._razor_comment_text,
      // also lexed by the scanner inside `@* *@`, where it stops before `*@`
      $.comment,
      // attribute value text, lexed by the scanner so that `//` in
      // `src="//cdn.example.com/x.js"` is no C# comment
      $._double_quoted_attribute_text,
      $._single_quoted_attribute_text,
      // the `?` of `@a?.b` / `@a?[0]` (not `@name?` at the end of a sentence)
      $._razor_implicit_question,
      // never produced; see `_razor_implicit_body`
      $._razor_never,
      // `code` right after `@` when no `{` follows (see `_razor_implicit_chain`)
      $._razor_code_name,
    ]),

  rules: {
    // Directives may follow markup or code (`@{ ... }` then `@inject ...`).
    compilation_unit: ($) =>
      repeat(
        choice(
          $._node,
          $.razor_block,
          alias($._html_text, $.text),
          $._razor_escape_in_text,
          $.shebang_directive, // this is to make sharing highlights easier
          $.razor_page_directive,
          $.razor_using_directive,
          $.razor_model_directive,
          $.razor_rendermode_directive,
          $.razor_inject_directive,
          $.razor_implements_directive,
          $.razor_layout_directive,
          $.razor_inherits_directive,
          $.razor_attribute_directive,
          $.razor_typeparam_directive,
          $.razor_namespace_directive,
          $.razor_preservewhitespace_directive,
          $.razor_addtaghelper_directive,
          $.razor_removetaghelper_directive,
          $.razor_taghelperprefix_directive,
        ),
      ),

    _identifier_token: (_) =>
      token(
        // @ts-ignore
        /(\p{XID_Start}|_|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})(\p{XID_Continue}|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})*/,
      ),
    identifier: ($) =>
      choice(
        $._identifier_token,
        $._reserved_identifier,
        $._verbatim_identifier_token,
      ),
    // A C# verbatim identifier. Precedence -1: where a Razor transition may
    // start, `@` is the transition (`@if`, `@Model.Name`).
    _verbatim_identifier_token: (_) =>
      token(
        prec(
          -1,
          // @ts-ignore
          /@(\p{XID_Start}|_|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})(\p{XID_Continue}|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})*/,
        ),
      ),

    _csharp_nodes: ($) =>
      choice(
        $.statement,
        $._node,

        $.preproc_region,
        $.preproc_endregion,
        $.preproc_line,
        $.preproc_pragma,
        $.preproc_nullable,
        $.preproc_error,
        $.preproc_warning,
        $.preproc_define,
        $.preproc_undef,
      ),

    block: ($) => seq("{", repeat($._csharp_nodes), "}"),

    _node: ($) =>
      prec.right(
        choice(
          $.razor_comment,
          $.razor_escape,
          $.razor_if,
          $.razor_switch,
          $.razor_for,
          $.razor_foreach,
          $.razor_while,
          $.razor_do_while,
          $.razor_try,
          $.explicit_line_transition,
          $.razor_implicit_expression,
          $.razor_explicit_expression,
          $.razor_section,
          $.razor_compound_using,
          $.razor_lock,
          $.element,
          $.html_comment,
          $.doctype,
        ),
      ),

    // `<!DOCTYPE html>`
    doctype: (_) =>
      seq("<!", alias(/[Dd][Oo][Cc][Tt][Yy][Pp][Ee]/, "doctype"), /[^>]*/, ">"),

    _razor_marker: (_) => token("@"),

    // A templated Razor delegate in C# code:
    // `RenderFragment item = @<li>@context.Name</li>;`
    non_lvalue_expression: ($, original) => choice(original, $.razor_template),
    // Its `@` loses to a verbatim identifier: `@onclick="@Handler"`.
    razor_template: ($) =>
      prec.right(seq(alias(token(prec(-2, "@")), "at_template"), $.element)),

    razor_escape: ($) =>
      prec(1, seq(alias(/@{2}/, "at_at_escape"), alias($._html_text, $.element))),

    // `@page` takes an optional route template.
    razor_page_directive: ($) =>
      prec.right(
        seq(
          alias(seq($._razor_marker, "page"), "at_page"),
          optional($.string_literal),
        ),
      ),
    razor_using_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "using"), "at_using"),
        choice(
          seq(optional("unsafe"), field("name", $.identifier), "=", $.type),
          seq(optional("static"), optional("unsafe"), $._name),
        ),
        optional(";"),
      ),
    razor_model_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "model"), "at_model"),
        // `@model (string Title, int Count)`
        field("name", choice($._name, $.tuple_type)),
      ),
    razor_preservewhitespace_directive: ($) =>
      seq(
        alias(
          seq($._razor_marker, "preservewhitespace"),
          "at_preservewhitespace",
        ),
        $.boolean_literal,
      ),
    razor_attribute_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "attribute"), "at_attribute"),
        $.attribute_list,
      ),
    razor_implements_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "implements"), "at_implements"),
        field("name", $._name),
      ),
    razor_layout_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "layout"), "at_layout"),
        field("name", $._name),
      ),
    razor_inherits_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "inherits"), "at_inherits"),
        field("name", $._name),
      ),
    razor_typeparam_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "typeparam"), "at_typeparam"),
        field("name", $._name),
      ),
    razor_inject_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "inject"), "at_inject"),
        $.variable_declaration,
        optional(";"),
      ),
    razor_namespace_directive: ($) =>
      prec.left(
        seq(
          alias(seq($._razor_marker, "namespace"), "at_namespace"),
          // `@namespace MudBlazor` (one name) too
          choice($.qualified_name, $.identifier),
        ),
      ),
    razor_rendermode_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "rendermode"), "at_rendermode"),
        // `@rendermode RenderMode.InteractiveServer`,
        // `@rendermode @(new InteractiveServerRenderMode(prerender: false))`
        choice($.razor_rendermode, $.qualified_name, $.razor_explicit_expression),
      ),
    razor_rendermode: (_) =>
      choice("InteractiveServer", "InteractiveWebAssembly", "InteractiveAuto"),

    _taghelper_target: ($) =>
      seq(
        // `@addTagHelper Company.Web.MyTagHelper, Company.Web`
        choice($._name, alias("*", $.taghelper_wildcard)),
        ",",
        field("assembly", $._name),
      ),
    razor_addtaghelper_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "addTagHelper"), "at_addtaghelper"),
        choice($.string_literal, $._taghelper_target),
      ),
    razor_removetaghelper_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "removeTagHelper"), "at_removetaghelper"),
        choice($.string_literal, $._taghelper_target),
      ),
    razor_taghelperprefix_directive: ($) =>
      seq(
        alias(seq($._razor_marker, "tagHelperPrefix"), "at_taghelperprefix"),
        choice($.string_literal, $.identifier),
      ),

    razor_block: ($) =>
      prec.left(
        seq(
          alias(
            seq($._razor_marker, optional(choice("code", "functions"))),
            "at_block",
          ),
          "{",
          repeat(
            choice(
              $.declaration,
              seq($.statement),
              $._node,
              // `#pragma warning disable 1998`, `#nullable enable` in `@code { }`
              $.preproc_pragma,
              $.preproc_nullable,
              $.preproc_region,
              $.preproc_endregion,
              $.preproc_define,
              $.preproc_undef,
              $.preproc_warning,
              $.preproc_error,
            ),
          ),
          "}",
        ),
      ),

    razor_explicit_expression: ($) =>
      prec.right(
        seq(
          alias($._razor_marker, "at_explicit"),
          // `@(name, model)` passes a tuple
          prec.right(choice($.parenthesized_expression, $.tuple_expression)),
        ),
      ),

    // Razor ends an implicit expression at whitespace and takes no operators:
    // `@count items`, `@price%`, `@name <br>` are an expression and text. Its
    // `.` (a scanner token: only before a name), `(` and `[` must touch what
    // precedes them, so `@Model.Name.` ends before the final `.`.
    razor_implicit_expression: ($) =>
      seq(alias($._razor_marker, "at_implicit"), $._razor_implicit_body),

    _razor_implicit_body: ($) =>
      choice(
        // Never produced (the scanner has no such token): keeps every C#
        // expression a possible child, as upstream's node-types lists them.
        seq($._razor_never, prec.left($.expression)),
        $._razor_implicit_chain,
        alias($._razor_implicit_await, $.await_expression),
        // `@(joe.Age)`: a name in parentheses (as upstream parses it; other
        // expressions in parentheses are a razor_explicit_expression)
        alias($._parenthesized_lvalue_expression, $.parenthesized_expression),
      ),
    // In an attribute value an implicit expression is a name, a literal or a
    // call of a name: `src="@firstAuthor.ImageUrl"` keeps `.ImageUrl` as text,
    // as upstream parses it, and `style="width:@pct%"` ends before the `%`.
    _razor_attribute_implicit_expression: ($) =>
      seq(
        alias($._razor_marker, "at_implicit"),
        choice(
          $._razor_attribute_implicit_chain,
          // `href="@await Url.RouteAsync("x")"`
          alias($._razor_attribute_implicit_await, $.await_expression),
          alias($._parenthesized_lvalue_expression, $.parenthesized_expression),
        ),
      ),
    _razor_attribute_implicit_await: ($) =>
      seq("await", $._razor_attribute_implicit_chain),
    _razor_attribute_implicit_chain: ($) =>
      choice(
        $.identifier,
        // `T="@string"`
        $.predefined_type,
        $.boolean_literal,
        $.null_literal,
        // `href="@Url.Action("Index")"`: a `.` the scanner lets in only on
        // the way to a call or subscript.
        alias(
          $._razor_attribute_implicit_member_access,
          $.member_access_expression,
        ),
        // `max="@int.MaxValue"`
        alias(
          $._razor_attribute_predefined_member_access,
          $.member_access_expression,
        ),
        alias($._razor_attribute_implicit_invocation, $.invocation_expression),
        alias(
          $._razor_attribute_implicit_element_access,
          $.element_access_expression,
        ),
      ),
    _razor_attribute_implicit_member_access: ($) =>
      prec.left(
        seq(
          field("expression", $._razor_attribute_implicit_chain),
          alias($._razor_attribute_dot, "."),
          field("name", $.identifier),
        ),
      ),
    _razor_attribute_predefined_member_access: ($) =>
      seq(
        field("expression", $.predefined_type),
        alias($._razor_implicit_dot, "."),
        field("name", $.identifier),
      ),
    _razor_attribute_implicit_invocation: ($) =>
      prec.left(
        seq(
          field("function", $._razor_attribute_implicit_chain),
          field("arguments", alias($._razor_implicit_arguments, $.argument_list)),
        ),
      ),
    _razor_attribute_implicit_element_access: ($) =>
      prec.left(
        seq(
          field("expression", $._razor_attribute_implicit_chain),
          field(
            "subscript",
            alias($._razor_implicit_subscript, $.bracketed_argument_list),
          ),
        ),
      ),
    _razor_implicit_await: ($) => seq("await", $._razor_implicit_chain),
    _razor_implicit_chain: ($) =>
      choice(
        $.identifier,
        // `<h1>Error @code</h1>`: in an MVC view `code` is a name (`var code =
        // ...`); before `{` it stays the `@code { }` block of a component
        alias($._razor_code_name, $.identifier),
        // `@Parent?.Title`
        alias($._razor_implicit_conditional_access, $.conditional_access_expression),
        $.boolean_literal,
        $.null_literal,
        alias($._razor_implicit_member_access, $.member_access_expression),
        alias($._razor_implicit_invocation, $.invocation_expression),
        alias($._razor_implicit_element_access, $.element_access_expression),
      ),
    _razor_implicit_conditional_access: ($) =>
      prec.left(
        seq(
          field("condition", $._razor_implicit_chain),
          alias($._razor_implicit_question, "?"),
          choice(
            alias($._razor_implicit_member_binding, $.member_binding_expression),
            // `@args?["key"]`
            alias($._razor_implicit_subscript, $.element_binding_expression),
          ),
        ),
      ),
    _razor_implicit_member_binding: ($) =>
      seq(alias(token.immediate("."), "."), field("name", $.identifier)),
    _razor_implicit_member_access: ($) =>
      prec.left(
        seq(
          // `@string.Join(", ", names)`
          field("expression", choice($._razor_implicit_chain, $.predefined_type)),
          alias($._razor_implicit_dot, "."),
          field("name", $.identifier),
        ),
      ),
    _razor_implicit_invocation: ($) =>
      prec.left(
        seq(
          field(
            "function",
            choice(
              $._razor_implicit_chain,
              // `@GenericMethod<int>()`, `@Html.Display<T>(x)`
              $.generic_name,
              alias($._razor_implicit_generic_member, $.member_access_expression),
            ),
          ),
          field("arguments", alias($._razor_implicit_arguments, $.argument_list)),
        ),
      ),
    _razor_implicit_generic_member: ($) =>
      seq(
        field("expression", $._razor_implicit_chain),
        alias($._razor_implicit_dot, "."),
        field("name", $.generic_name),
      ),
    _razor_implicit_arguments: ($) =>
      seq(
        alias(token.immediate(prec(1, "(")), "("),
        optional(seq($.argument, repeat(seq(",", $.argument)))),
        ")",
      ),
    _razor_implicit_element_access: ($) =>
      prec.left(
        seq(
          field("expression", $._razor_implicit_chain),
          field(
            "subscript",
            alias($._razor_implicit_subscript, $.bracketed_argument_list),
          ),
        ),
      ),
    _razor_implicit_subscript: ($) =>
      seq(
        // Precedence 1: before markup text such as `["key"]`.
        alias(token.immediate(prec(1, "[")), "["),
        $.argument,
        repeat(seq(",", $.argument)),
        optional(","),
        "]",
      ),

    razor_lock: ($) =>
      seq(
        alias(seq($._razor_marker, "lock"), "at_lock"),
        "(",
        $.expression,
        ")",
        "{",
        $._blended_content,
        "}",
      ),

    razor_compound_using: ($) =>
      seq(
        alias(seq($._razor_marker, "using"), "at_using"),
        "(",
        choice(
          alias($.using_variable_declaration, $.variable_declaration),
          $.expression,
        ),
        ")",
        "{",
        $._blended_content,
        "}",
      ),

    razor_if: ($) =>
      choice(
        seq(
          alias(seq($._razor_marker, "if"), "at_if"),
          $.razor_condition,
          seq("{", $._blended_content, "}"),
          repeat(choice($.razor_else_if, $.razor_else)),
        ),
        // In a code block `@if` is C#'s `if`: `@if (x) total += 1;`
        prec.right(
          seq(
            alias(seq($._razor_marker, "if"), "at_if"),
            $.razor_condition,
            $.expression_statement,
          ),
        ),
      ),

    razor_try: ($) =>
      prec.right(
        seq(
          alias(seq($._razor_marker, "try"), "at_try"),
          "{",
          $._blended_content,
          "}",
          repeat(choice($.razor_catch, $.razor_finally)),
        ),
      ),

    razor_catch: ($) =>
      seq(
        token(prec(10, "catch")),
        repeat(choice($.catch_declaration, $.catch_filter_clause)),
        "{",
        $._blended_content,
        "}",
      ),

    razor_finally: ($) =>
      seq(
        token(prec(10, "finally")),
        "{",
        $._blended_content,
        "}"
      ),

    razor_else_if: ($) =>
      seq(
        token(prec(10, "else")),
        "if",
        $.razor_condition,
        "{",
        $._blended_content,
        "}"
      ),

    razor_else: ($) =>
      seq(
        token(prec(10, "else")),
        "{",
        $._blended_content,
        "}"
      ),

    razor_switch: ($) =>
      seq(
        alias(seq($._razor_marker, "switch"), "at_switch"),
        $.razor_condition,
        "{",
        repeat(
          choice(
            $.razor_switch_case,
            $.razor_switch_default,
            // `default: break;` with no content
            $._razor_switch_default_empty,
          ),
        ),
        "}",
      ),

    razor_condition: ($) => prec(10, seq("(", $.expression, ")")),

    razor_switch_case: ($) =>
      prec.left(
        seq(
          "case",
          $.razor_case_condition,
          ":",
          // empty for a label that falls through: `case A: case B: ...`
          optional($._blended_content),
          optional("break;"),
        ),
      ),

    razor_switch_default: ($) =>
      prec.right(seq("default", ":", $._blended_content, optional("break;"))),
    _razor_switch_default_empty: (_) =>
      prec.right(seq("default", ":", optional("break;"))),

    razor_case_condition: (_) => /[^:]+/,

    _razor_for_initializer: ($) =>
      seq(
        alias(seq($._razor_marker, "for"), "at_for"),
        "(",
        field(
          "initializer",
          optional(choice($.variable_declaration, $.expression)),
        ),
        ";",
        field("condition", optional($.expression)),
        ";",
        field("update", optional($.expression)),
        ")",
      ),

    razor_for: ($) =>
      seq(
        $._razor_for_initializer,
        "{",
        field("body", $._blended_content),
        "}",
      ),

    _blended_content: ($) =>
      repeat1(
        prec(
          10,
          choice($._node, $.explicit_line_transition, $.statement, $.comment),
        ),
      ),

    _razor_foreach_initializer: ($) =>
      seq(
        alias(seq($._razor_marker, "foreach"), "at_foreach"),
        "(",
        choice(
          seq(
            field("type", $.type),
            field("left", choice($.identifier, $.tuple_pattern)),
          ),
          field("left", $.expression),
        ),
        "in",
        field("right", $.expression),
        ")",
      ),

    razor_foreach: ($) =>
      seq(
        $._razor_foreach_initializer,
        "{",
        field("body", $._blended_content),
        "}",
      ),

    razor_while: ($) =>
      seq(
        alias(seq($._razor_marker, "while"), "at_while"),
        $.razor_condition,
        "{",
        $._blended_content,
        "}",
      ),

    _razor_while_condition: ($) => seq("while", $.razor_condition),

    razor_do_while: ($) =>
      seq(
        alias(seq($._razor_marker, "do"), "at_do"),
        "{",
        $._blended_content,
        "}",
        $._razor_while_condition,
        ";",
      ),

    // A section holds markup: text and `@{ }` too (`Value is @Model.Value`).
    razor_section: ($) =>
      seq(
        alias(seq($._razor_marker, "section"), "at_section"),
        $.identifier,
        "{",
        repeat1(
          prec(
            10,
            choice(
              $._node,
              $.explicit_line_transition,
              $.statement,
              $.comment,
              $._section_text,
              $.razor_block,
            ),
          ),
        ),
        "}",
      ),
    // Markup text in a section: braces stay the section's (`}` ends it).
    _section_text: (_) =>
      choice(
        /[^<>@.("\s{}]([^<@{}]*[^<@\s{}])?/,
        token(prec(-1, /[.(">]([^<@{}]*[^<@\s{}])?/)),
      ),

    explicit_line_transition: ($) =>
      prec.left(
        seq(
          alias("@:", "at_colon_transition"),
          alias(token(prec(1, /[^\n\r]+/)), $.element),
        ),
      ),

    // The text between C# comments is one scanner token; a C# comment inside
    // (an extra, as upstream parses it) ends before `*@` (`@* see http://x *@`).
    razor_comment: ($) => seq("@*", repeat($._razor_comment_text), "*@"),
    _html_comment_body: (_) => repeat1(/.|\n|\r/),
    razor_attribute_name: ($) =>
      seq(
        $._razor_marker,
        seq(
          choice(
            "attributes",
            "bind",
            // `@bind-Value`, `@bind-Text`
            token(prec(10, /bind-[A-Za-z0-9_]+/)),
            "formname",
            token(prec(10, /on[a-z]+/i)),
            "key",
            "ref",
            "rendermode",
          ),
          optional($.razor_attribute_modifier),
        ),
      ),

    razor_attribute_modifier: (_) =>
      choice(
        ":culture",
        ":preventDefault",
        ":stopPropagation",
        ":event",
        ":format",
        ":get",
        ":set",
        ":after",
      ),

    html_comment: ($) => seq("<!--", optional($._html_comment_body), "-->"),
    _html_comment_text: (_) => repeat1(/.|\n|\r/),

    // HTML Base Definitions
    // `<Grid.Column>`, `<SelectWrapper_FruitSelect>`
    _tag_name: (_) => /[a-zA-Z0-9_.:-]+/,
    _end_tag: ($) => seq("</", $._tag_name, ">"),
    // `asp-route-id`, `xml:lang`, `data-bs-toggle`, `v-on:click.prevent`
    _html_attribute_name: (_) => /[^\s"'<>\/=@]+/,
    // Precedence -1: before `=` the name is an attribute's (`id="x"`).
    _boolean_html_attribute: (_) => prec(-1, /[^\s"'<>\/=@]+/),
    _html_attribute_value: ($) =>
      choice(
        seq(
          '"',
          repeat(
            choice(
              $.razor_explicit_expression,
              alias(
                $._razor_attribute_implicit_expression,
                $.razor_implicit_expression,
              ),
              $._razor_escape_in_text,
              $._double_quoted_attribute_text,
              /[^"@]+/,
              /@[0-9\-\/.]/,
            ),
          ),
          '"',
        ),
        seq(
          "'",
          repeat(
            choice(
              $.razor_explicit_expression,
              alias(
                $._razor_attribute_implicit_expression,
                $.razor_implicit_expression,
              ),
              $._razor_escape_in_text,
              $._single_quoted_attribute_text,
              /[^'@]+/,
              /@[0-9\-\/.]/,
            ),
          ),
          "'",
        ),
        // `<input type=text>`, `<td colspan=@span>`
        $.razor_explicit_expression,
        alias($._razor_attribute_implicit_expression, $.razor_implicit_expression),
        // a `/` may not end it: `Editable=false/>` is self-closing
        /[^\s"'=<>`@]*[^\s"'=<>`@\/]/,
      ),
    // `@@` in attribute values and script text: a literal `@`.
    _razor_escape_in_text: (_) => /@{2}/,
    // Text may hold `&` (entities); text starting with `.` or `(` gives way to
    // a C# token where an implicit expression could go on (`@Html.Raw(x)`).
    _html_text: (_) =>
      choice(
        /[^<>@.("\s]([^<@]*[^<@\s])?/,
        // starting with `.`, `(`, `"` or `>`: a C# token wins (`@Html.Raw(x)`,
        // `@page "/route"`)
        token(prec(-1, /[.(">]([^<@]*[^<@\s])?/)),
        // `@` before no name: `redoc@2.5`, `@ 3pm`
        /@[0-9\-\/.\s]/,
        // A `<` that opens no tag: `a < b`, `<-`, `<=` (not `<_` or `<(`,
        // which may continue C# type arguments)
        /<[^a-zA-Z_\/!?@(\[]/,
      ),

    razor_attribute_value: ($) =>
      choice(
        seq(
          '"',
          optional($.modifier),
          choice(
            $.expression,
            // `@onclick="@(() => Save())"`
            alias($._razor_attribute_explicit, $.razor_explicit_expression),
          ),
          '"',
        ),
        // `@onclick='() => Send("hi")'`
        seq(
          "'",
          optional($.modifier),
          choice(
            $.expression,
            alias($._razor_attribute_explicit, $.razor_explicit_expression),
          ),
          "'",
        ),
      ),
    _razor_attribute_explicit: ($) =>
      seq(
        alias(token(prec(-2, "@")), "at_explicit"),
        choice(
          $.parenthesized_expression,
          alias($._parenthesized_lvalue_expression, $.parenthesized_expression),
        ),
      ),

    _html_attribute: ($) =>
      seq($._html_attribute_name, "=", $._html_attribute_value),
    // `id = "x"`: the attribute list's `" "` separator takes the space before
    // the `=`, so the value may follow a separator.
    _detached_html_attribute_value: ($) => seq("=", $._html_attribute_value),

    razor_html_attribute: ($) =>
      prec.right(
        seq(
          $.razor_attribute_name,
          optional(
            seq(
              "=",
              choice(
                $.razor_attribute_value,
                // `@onclick=ToggleNavMenu`, `@ref=@_input`, `@bind-Value=@(x)`
                $.identifier,
                alias($._razor_attribute_explicit, $.razor_explicit_expression),
              ),
            ),
          ),
        ),
      ),

    _html_attributes: ($) =>
      repeat1(
        prec.left(
          seq(
            choice(
              $._html_attribute,
              $._boolean_html_attribute,
              $.razor_html_attribute,
              // `<label for="x" @(required ? "data-required" : "")>`
              $.razor_explicit_expression,
              // `<div @RenderAttributes(row)>`
              alias(
                $._razor_attribute_implicit_expression,
                $.razor_implicit_expression,
              ),
              // `<input @if (required) { <text>required</text> }>`
              $.razor_if,
              $._detached_html_attribute_value,
            ),
            optional(" "),
          ),
        ),
      ),

    element: ($) =>
      choice(
        seq(
          "<",
          $._tag_name,
          optional($._html_attributes),
          choice(
            "/>",
            // `@{ ... }` may sit inside an element too
            seq(
              ">",
              repeat(
                choice(
                  $._node,
                  $._html_text,
                  $.razor_block,
                  // `@@` right before a transition: `@@@Model.Host`
                  $._razor_escape_in_text,
                ),
              ),
              $._end_tag,
            ),
          ),
        ),
        // Void elements: `<br>`, `<img src="x">`, `<input type="text" />`
        seq(
          "<",
          $._void_tag_name,
          optional($._html_attributes),
          choice(
            "/>",
            // `<input ...></input>` (an end tag a browser ignores)
            seq(">", optional(alias($._void_end_tag, "</>"))),
          ),
        ),
        // `<script>`/`<style>`: text up to the end tag, with Razor transitions.
        seq(
          "<",
          $._script_tag_name,
          optional($._html_attributes),
          choice(
            "/>",
            seq(
              ">",
              repeat(choice($._raw_text_node, $._script_text)),
              "</",
              $._script_tag_name,
              ">",
            ),
          ),
        ),
        seq(
          "<",
          $._style_tag_name,
          optional($._html_attributes),
          ">",
          repeat(choice($._raw_text_node, $._style_text)),
          "</",
          $._style_tag_name,
          ">",
        ),
      ),

    _void_end_tag: (_) =>
      /<\/(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|BR|HR|IMG|INPUT|LINK|META)\s*>/,
    _void_tag_name: (_) =>
      choice(
        "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
        "meta", "param", "source", "track", "wbr",
        "BR", "HR", "IMG", "INPUT", "LINK", "META",
      ),
    _script_tag_name: (_) => choice("script", "SCRIPT"),
    _style_tag_name: (_) => choice("style", "STYLE"),

    // Razor constructs that can sit in script or style text.
    _raw_text_node: ($) =>
      choice(
        $.razor_comment,
        $.razor_if,
        $.razor_switch,
        $.razor_for,
        $.razor_foreach,
        $.razor_while,
        $.razor_do_while,
        $.razor_try,
        $.razor_implicit_expression,
        $.razor_explicit_expression,
        $.razor_block,
        $.razor_compound_using,
        $.razor_lock,
      ),
    // Anything but `@` and `</script` (an end tag of another element is text).
    // Precedence -1: after `@Safe.Json(vm)` a C# token wins over the text.
    _script_text: ($) =>
      choice(
        token(prec(-1, /[^@<]+/)),
        // two characters: beats a C# `<` (`@T <span>` is no generic)
        /<[^\/@]?/,
        /<\/([^sS@]|[sS]([^cC@]|[cC]([^rR@]|[rR]([^iI@]|[iI]([^pP@]|[pP][^tT@])))))/,
        $._razor_escape_in_text,
      ),
    _style_text: ($) =>
      choice(
        token(prec(-1, /[^@<]+/)),
        // two characters: beats a C# `<` (`@T <span>` is no generic)
        /<[^\/@]?/,
        /<\/([^sS@]|[sS]([^tT@]|[tT]([^yY@]|[yY]([^lL@]|[lL][^eE@]))))/,
        $._razor_escape_in_text,
      ),
  },
});
