export default grammar({
  name: "glimmer",

  externals: ($) => [
    $.comment,
    $.raw_text,
    $._start_tag_name,
    $._void_start_tag_name,
    $._end_tag_name,
    $._erroneous_end_tag_name,
    $._implicit_end_tag,
    $._self_closing_delimiter,
    $._open_block,
    $._close_block,
    $._inverse_block_start,
  ],

  rules: {
    // Entire file
    template: ($) => repeat($._declaration),

    // Each individual "thing" in the file
    _declaration: ($) =>
      choice(
        alias($.comment, $.comment_statement),
        $.doctype,
        $.mustache_statement,
        $.block_statement,
        prec(2, $.style_element),
        prec(2, $.script_element),
        $.element_node,
        prec(-1, $.text_node),
        alias($._escaped_mustache, $.text_node),
        prec(-2, alias($._loose_brace, $.text_node)),
        prec(-2, alias($._loose_lt, $.text_node)),
      ),

    //
    // Text
    //

    // Match anything that doesn't start with
    // - An HTML tag delimiter: `<` followed by a tag name, `/`, `!`, `@` or `:`
    // - An open/close Mustache delimiter ({, })
    // A `>` and a `<` that cannot start a tag (`a < b`, `a <= b`, `x => y`)
    // are plain text, as in HTML. A `\` before `{` ends it: `\{{` escapes a
    // mustache.
    text_node: () => token(/([^<{}\\]|\\[^<{}])+/),

    // `\{{name}}` is the text `{{name}}`, as Handlebars escapes it.
    _escaped_mustache: () => token(seq("\\{{", /[^}]*/, "}}")),

    // A `<` that cannot start a tag (followed by a space, a digit, `=`...).
    // Kept apart from `text_node`'s regexp so that the whitespace before a
    // real tag is still lexed as text.
    _loose_lt: () => token(/<[^a-zA-Z/!@:{}]/),

    // `<!DOCTYPE html>` (any case), as in HTML.
    doctype: () =>
      token(seq("<!", /[dD][oO][cC][tT][yY][pP][eE]/, /[^>]*/, ">")),

    // A lone `{` or `}` that isn't part of a `{{ ... }}` delimiter is rendered
    // by Glimmer as literal text (e.g. the trailing `}}` left over when a
    // single-line comment like `{{! ... {{#if}} ... }}` terminates early at the
    // inner `}}`). The low precedence ensures real `{{`/`}}` delimiters, which
    // are longer matches, always win. So is a `\` that escapes nothing.
    _loose_brace: () => token(prec(-1, /[{}\\]/)),

    //
    // Primitives
    //

    string_literal: ($) =>
      choice($._single_quote_string_literal, $._double_quote_string_literal),
    // https://github.com/tree-sitter/tree-sitter-javascript/blob/37af80d372ae9e2f5adc2c6321d5a34294dc348b/grammar.js#L826
    _single_quote_string_literal: () => seq("'", /([^'\\]|\\.)*/, "'"),
    // https://github.com/tree-sitter/tree-sitter-javascript/blob/37af80d372ae9e2f5adc2c6321d5a34294dc348b/grammar.js#L818
    _double_quote_string_literal: () => seq('"', /([^"\\]|\\.)*/, '"'),

    // Matches the Handlebars NUMBER token: an integer with an optional
    // decimal part (e.g. `12`, `1.5`)
    number_literal: () => /-?[0-9]+(\.[0-9]+)?/,

    boolean_literal: () => choice("true", "false"),

    //
    // HTML Elements
    //

    // Match a sequence of letters, plus
    // - @ (for arguments, so they can only appear first)
    // - Hyphens (for web components)
    // - Period (for contextual Glimmer components)
    // - Colon (for component namespacing and named blocks)
    tag_name: () => /(@?[a-zA-Z0-9]|-|:|\.)+/,

    // "Normal" elements with separate opening and closing tags. Tag names are
    // read by the external scanner, which keeps the stack of open elements.
    element_node_start: ($) =>
      seq(
        "<",
        alias($._start_tag_name, $.tag_name),
        repeat(
          choice(
            $.attribute_node,
            $.mustache_statement,
            alias($.comment, $.comment_statement),
            alias($._tag_block_statement, $.block_statement),
          ),
        ),
        optional($.block_params),
        ">",
      ),
    element_node_end: ($) =>
      seq("</", alias($._end_tag_name, $.tag_name), ">"),

    // An end tag that closes no open element of the current block (the
    // element was opened in another block or partial).
    _erroneous_end_tag: ($) =>
      seq("</", alias($._erroneous_end_tag_name, $.tag_name), ">"),

    // The standard HTML void elements (`area`, `base`, `br`, `col`, `embed`,
    // `hr`, `img`, `input`, `link`, `meta`, `param`, `source`, `track`, `wbr`)
    // never have a closing tag and may appear WITHOUT a self-closing slash
    // (e.g. `<br>`, `<input type="text">`): the external scanner reads their
    // name as a `_void_start_tag_name`.

    // "Void" elements have no closing tag. Two forms are accepted:
    //   1. Any element may be self-closed:            `<div />`, `<Foo />`, `<img />`
    //   2. A standard HTML void element may be closed with a bare `>` (or a
    //      self-closing slash):                        `<br>`, `<input type="text">`
    element_node_void: ($) =>
      choice(
        seq(
          "<",
          alias($._start_tag_name, $.tag_name),
          repeat(
            choice(
              $.attribute_node,
              $.mustache_statement,
              alias($.comment, $.comment_statement),
              alias($._tag_block_statement, $.block_statement),
            ),
          ),
          alias($._self_closing_delimiter, "/>"),
        ),
        seq(
          "<",
          alias($._void_start_tag_name, $.tag_name),
          repeat(
            choice(
              $.attribute_node,
              $.mustache_statement,
              alias($.comment, $.comment_statement),
              alias($._tag_block_statement, $.block_statement),
            ),
          ),
          choice(">", "/>"),
        ),
      ),

    // An "Element" is either a "normal" or "void" element
    //
    // A Handlebars template is text to the Handlebars compiler, so its HTML
    // need not be balanced: a tag may be opened in one block or partial and
    // closed in another (`{{#if a}}<b>{{/if}}...{{#if a}}</b>{{/if}}`). An
    // element still open when its block closes, when an end tag closes an
    // element further out, or at the end of the file has no end tag (the
    // scanner emits a zero-width implicit end); an end tag that closes no
    // open element is an element of its own.
    element_node: ($) =>
      choice(
        seq(
          $.element_node_start,
          repeat($._declaration),
          choice($.element_node_end, $._implicit_end_tag),
        ),
        $.element_node_void,
        alias($._erroneous_end_tag, $.element_node_end),
      ),

    // Mirror tree-sitter-html's special handling of <style> elements:
    // treat the contents as a single RAW_TEXT token up to the closing tag.
    //
    // NOTE: We only special-case <style> here (not <script>) because that is
    // what the new corpus test asserts.
    style_element: ($) =>
      prec.right(
        2,
        seq(
          optional($._style_element_whitespace),
          alias($.style_start_tag, $.start_tag),
          repeat($._raw_text_content),
          alias($.style_end_tag, $.end_tag),
          optional($._style_element_whitespace),
        ),
      ),

    _style_element_whitespace: () => token(/\s+/),

    // Mustaches are read before the HTML (`<style>{{#if x}}…{{/if}}</style>`).
    _raw_text_content: ($) =>
      choice($.raw_text, $.mustache_statement, $.block_statement),


    // These are only used as alias targets so the parse tree matches the
    // upstream HTML grammar's node names.
    start_tag: ($) =>
      seq(
        "<",
        $.tag_name,
        repeat(
          choice(
            $.attribute_node,
            $.mustache_statement,
            alias($.comment, $.comment_statement),
            alias($._tag_block_statement, $.block_statement),
          ),
        ),
        optional($.block_params),
        ">",
      ),

    end_tag: ($) => seq("</", $.tag_name, ">"),

    style_start_tag: ($) =>
      seq(
        "<",
        alias("style", $.tag_name),
        repeat(
          choice(
            $.attribute_node,
            $.mustache_statement,
            alias($.comment, $.comment_statement),
            alias($._tag_block_statement, $.block_statement),
          ),
        ),
        optional($.block_params),
        ">",
      ),

  style_end_tag: ($) => seq("</", alias("style", $.tag_name), ">"),

    // Mirror tree-sitter-html's special handling of <script> elements as well,
    // so JS braces don't explode the Glimmer grammar.
    script_element: ($) =>
      prec.right(
        2,
        seq(
          optional($._style_element_whitespace),
          alias($.script_start_tag, $.start_tag),
          repeat($._raw_text_content),
          alias($.script_end_tag, $.end_tag),
          optional($._style_element_whitespace),
        ),
      ),

    script_start_tag: ($) =>
      seq(
        "<",
        alias("script", $.tag_name),
        repeat(
          choice(
            $.attribute_node,
            $.mustache_statement,
            alias($.comment, $.comment_statement),
            alias($._tag_block_statement, $.block_statement),
          ),
        ),
        optional($.block_params),
        ">",
      ),

    script_end_tag: ($) => seq("</", alias("script", $.tag_name), ">"),

    attribute_name: () => /[^<>"'/={}()\s\.,!?|]+/,

    _splattributes: () => "...attributes",

    attribute_node: ($) =>
      choice(
        seq(
          $.attribute_name,
          optional(
            seq(
              "=",
              choice(
                $.concat_statement,
                $.number_literal,
                $.mustache_statement,
                alias($._unquoted_attribute_value, $.concat_statement),
              ),
            ),
          ),
        ),
        alias($._splattributes, $.attribute_name),
      ),

    // An unquoted HTML attribute value (`target=_blank`, `width=100%`), or a
    // JSX-style `{value}` in a Handlebars template that generates JSX.
    _unquoted_attribute_value: () =>
      /([^\s"'=<>`{}/]|\/[^\s>]|\{[^\s{}]|\})+/,

    // Special attribute-value strings that can embed a mustache statement
    concat_statement: ($) =>
      choice(
        $._single_quote_concat_statement,
        $._double_quote_concat_statement,
      ),

    _single_quote_concat_statement: ($) =>
      seq(
        "'",
        repeat(
          choice(
            $._mustache_safe_single_quote_string_literal_content,
            $.mustache_statement,
            alias($._single_quote_block_statement, $.block_statement),
          ),
        ),
        "'",
      ),
    _double_quote_concat_statement: ($) =>
      seq(
        '"',
        repeat(
          choice(
            $._mustache_safe_double_quote_string_literal_content,
            $.mustache_statement,
            alias($._double_quote_block_statement, $.block_statement),
          ),
        ),
        '"',
      ),

    // Handlebars blocks inside a quoted attribute value
    // (`class="card {{#if x}}is-x{{else}}is-y{{/if}}"`): the program is more
    // attribute-value text.
    _single_quote_block_statement: ($) =>
      seq(
        $.block_statement_start,
        repeat(
          choice(
            $._mustache_safe_single_quote_string_literal_content,
            field("program", $.mustache_statement),
            field(
              "program",
              alias($._single_quote_block_statement, $.block_statement),
            ),
          ),
        ),
        $.block_statement_end,
      ),
    _double_quote_block_statement: ($) =>
      seq(
        $.block_statement_start,
        repeat(
          choice(
            $._mustache_safe_double_quote_string_literal_content,
            field("program", $.mustache_statement),
            field(
              "program",
              alias($._double_quote_block_statement, $.block_statement),
            ),
          ),
        ),
        $.block_statement_end,
      ),

    // Handlebars blocks among the attributes of a start tag
    // (`<input {{#if on}}checked{{/if}}>`): the program is more attributes.
    _tag_block_statement: ($) =>
      seq(
        $.block_statement_start,
        repeat(
          choice(
            field("program", $.attribute_node),
            field("program", $.mustache_statement),
            alias($.comment, $.comment_statement),
            field(
              "program",
              alias($._tag_block_statement, $.block_statement),
            ),
          ),
        ),
        $.block_statement_end,
      ),

    _mustache_safe_string_literal: ($) =>
      choice(
        $._mustache_safe_single_quote_string_literal,
        $._mustache_safe_double_quote_string_literal,
      ),
    // The text of a quoted attribute value. It never starts with whitespace:
    // whitespace before a mustache is skipped, not lexed into its `{{`.
    _mustache_safe_single_quote_string_literal_content: () =>
      /([^'{\s]|\{[^'{])([^'{]|\{[^'{])*/,
    _mustache_safe_single_quote_string_literal: ($) =>
      seq("'", $._mustache_safe_single_quote_string_literal_content, "'"),
    _mustache_safe_double_quote_string_literal_content: () =>
      /([^"{\s]|\{[^"{])([^"{]|\{[^"{])*/,
    _mustache_safe_double_quote_string_literal: ($) =>
      seq('"', $._mustache_safe_double_quote_string_literal_content, '"'),

    block_params: ($) => seq("as", "|", repeat($.identifier), "|"),

    // A path segment. Handlebars also allows `/` as a separator inside a name
    // (`policy/typeof`, legacy `{{my/helper}}`), parent-context prefixes
    // (`../name`, `../../name`, `./name`) and the bare context references
    // `.` and `..`.
    identifier: () =>
      token(
        choice(
          /(\.\.?\/)*[^<>"'/={}()\s\.,!|~]+(\/[^<>"'/={}()\s\.,!|~]+)*/,
          /\.\.?/,
        ),
      ),
    path_expression: ($) => seq($.identifier, repeat1(seq(".", $.identifier))),

    // Represents anything that can be a "value"; things like
    // - Strings
    // - Numbers
    // - Variables
    // - Handlebars sub-expressions
    _expression: ($) =>
      choice(
        prec(1, $.number_literal),
        $.string_literal,
        $.boolean_literal,
        $.sub_expression,
        $.path_expression,
        $.identifier,
      ),

    hash_pair: ($) =>
      seq(field("key", $.identifier), "=", field("value", $._expression)),

    mustache_statement: ($) =>
      choice(
        seq(
          choice("{{", "{{~"),
          choice($._expression, $.helper_invocation),
          choice("}}", "~}}"),
        ),
        // Triple-stash (unescaped output): `{{{html}}}`, `{{~{html}~}}`
        seq(
          choice("{{{", "{{~{"),
          choice($._expression, $.helper_invocation),
          choice("}}}", "}~}}"),
        ),
        // Handlebars partials: `{{> name}}`, `{{> "name" ctx key=value}}`,
        // `{{> (lookup . "name")}}`
        seq(
          choice("{{>", "{{~>"),
          choice(
            $._expression,
            $.helper_invocation,
            alias($._partial_invocation, $.helper_invocation),
          ),
          choice("}}", "~}}"),
        ),
      ),

    // A partial whose name is a string literal or a sub-expression, followed
    // by a context argument and/or hash pairs.
    _partial_invocation: ($) =>
      seq(
        field("helper", choice($.string_literal, $.sub_expression)),
        $._arguments,
      ),

    sub_expression: ($) =>
      seq("(", choice($._expression, $.helper_invocation), ")"),

    // There *must* be either:
    // - 1 or more positional argument and 0 or more hash pairs
    // - 0 or more positional arguments and 1 or more hash pairs
    _arguments: ($) =>
      choice(
        seq(repeat1(field("argument", $._expression)), repeat($.hash_pair)),
        seq(repeat(field("argument", $._expression)), repeat1($.hash_pair)),
      ),

    helper_invocation: ($) =>
      seq(
        field("helper", choice($.identifier, $.path_expression)),
        $._arguments,
      ),

    //
    // Block Expression
    //

    // `{{#name args}}`; also Handlebars partial blocks (`{{#> layout}}`),
    // decorator blocks (`{{#*inline "name"}}`), inverse blocks
    // (`{{^items}}...{{/items}}`) and context blocks without arguments
    // (`{{#post}}`, `{{#items.list}}`).
    block_statement_start: ($) =>
      seq(
        choice(
          "{{#",
          "{{~#",
          "{{#>",
          "{{~#>",
          "{{#*",
          "{{~#*",
          // `{{^name}}` (lexed by the scanner, so that the inverse-else
          // `{{^}}` keeps lexing as `{{` `^` `}}`)
          alias($._inverse_block_start, "{{^"),
        ),
        $._open_block,
        // (a partial block may name its partial with a string or a
        // sub-expression: `{{#> (concat "icons/" type)}}`)
        field(
          "path",
          choice($.identifier, $.path_expression, $.string_literal, $.sub_expression),
        ),
        optional($._arguments),
        optional($.block_params),
        choice("}}", "~}}"),
      ),

    block_statement_end: ($) =>
      seq(
        choice("{{/", "{{~/"),
        $._close_block,
        field("path", choice($.identifier, $.path_expression)),
        choice("}}", "~}}"),
      ),

    block_statement: ($) =>
      seq(
        $.block_statement_start,
        field("program", repeat($._declaration)),
        $.block_statement_end,
      ),
  },
});
