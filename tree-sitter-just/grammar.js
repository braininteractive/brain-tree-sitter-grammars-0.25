/**
 * @file Justfile grammar for tree-sitter
 * @author Anshuman Medhi <amedhi@connect.ust.uk>
 * @author Trevor Gross <tmgross@umich.edu>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license Apache-2.0
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// Fork change (fork.15): `\u{…}`, up to six hex digits (just 1.36)
const ESCAPE_SEQUENCE = token(/\\([nrt"\\]|u\{[0-9A-Fa-f]{1,6}\}|(\r?\n))/);
// Flags to `/usr/bin/env`, anything that starts with a dash
const SHEBANG_ENV_FLAG = token(/-\S*/);

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {SeqRule}
 */
function comma_sep1(rule) {
  return seq(rule, repeat(seq(",", rule)));
}

/**
 * Creates a rule to match an array-like structure filled with `item`
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {Rule}
 */
function array(rule) {
  const item = field("element", rule);
  return field(
    "array",
    seq(
      "[",
      // Fork change (fork.15): a comma may end the list (`string_list` in
      // GRAMMAR.md); `optional(item)` took a last item without a comma instead
      optional(field("content", seq(comma_sep1(item), optional(",")))),
      "]",
    ),
  );
}

export default grammar({
  name: "just",

  externals: ($) => [
    $._indent,
    $._dedent,
    $._newline,
    $.text,
    // Fork change (fork.14): hidden (`_error_recovery`); only the scanner sees
    // it (valid in error recovery only), no rule uses it, so node-types has no entry.
    $._error_recovery,
  ],

  // Allow comments, backslash-escaped newlines (with optional trailing whitespace),
  // and whitespace anywhere
  extras: ($) => [$.comment, /\\(\n|\r\n)\s*/, /\s/],

  inline: ($) => [
    $._string,
    $._string_indented,
    $._raw_string_indented,
    $._expression_recurse,
  ],
  word: ($) => $.identifier,

  rules: {
    // justfile      : item* EOF
    source_file: ($) =>
      seq(optional(seq($.shebang, $._newline)), repeat($._item)),

    // item          : recipe
    //               | alias
    //               | assignment
    //               | export
    //               | import
    //               | module
    //               | setting
    //               | unexport
    _item: ($) =>
      choice(
        $.recipe,
        $.alias,
        $.assignment,
        $.export,
        $.import,
        $.module,
        $.setting,
        $.unexport,
      ),

    // Fork change (fork.15): attributes may come before any item (just 1.56:
    // the conditional ones, `[windows]`, `[unix]`...; `[doc]` and `[group]` on
    // `mod` since 1.27), not only recipes and aliases; one rule for all, so the
    // item is told by what follows them; they are children of the item
    _attributes: ($) => repeat1($.attribute),

    // alias         : 'alias' NAME ':=' NAME
    alias: ($) =>
      seq(
        optional($._attributes),
        "alias",
        field("left", $.identifier),
        ":=",
        field("right", choice($.identifier, $.target)),
      ),

    // Fork change (fork.15): a recipe in a submodule, `foo::bar`, as a
    // dependency or the target of an alias (a name alone stays an identifier)
    // target        : NAME ('::' NAME)*
    target: ($) => seq($.identifier, repeat1(seq("::", $.identifier))),

    // assignment    : NAME ':=' expression _eol
    assignment: ($) =>
      seq(
        optional($._attributes),
        field("left", $.identifier),
        ":=",
        field("right", $.expression),
        $._newline,
      ),

    // export        : 'export' assignment
    export: ($) => seq(optional($._attributes), "export", $.assignment),

    // Fork change (fork.15): `unexport` (just 1.29)
    // unexport      : 'unexport' NAME eol
    unexport: ($) =>
      seq(
        optional($._attributes),
        "unexport",
        field("name", $.identifier),
        $._newline,
      ),

    // import        : 'import' '?'? string?
    import: ($) =>
      seq(optional($._attributes), "import", optional("?"), $.string),

    // module        : 'mod' '?'? string?
    module: ($) =>
      seq(
        optional($._attributes),
        "mod",
        optional("?"),
        field("name", $.identifier),
        optional($.string),
      ),

    // setting       : 'set' 'dotenv-load' boolean?
    //               | 'set' 'export' boolean?
    //               | 'set' 'positional-arguments' boolean?
    //               | 'set' 'shell' ':=' '[' string (',' string)* ','? ']'
    // Fork change (fork.15): attributes, then the setting, a rule of its own so
    // that its states are built once, with or without attributes
    setting: ($) => seq(optional($._attributes), $._setting),

    _setting: ($) =>
      choice(
        seq(
          "set",
          field("left", $.identifier),
          field(
            "right",
            optional(seq(":=", choice($.boolean, $.string, array($.string)))),
          ),
          $._newline,
        ),
        seq(
          "set",
          "shell",
          ":=",
          field("right", array($.string)),
          $._newline,
        ),
      ),

    // boolean       : ':=' ('true' | 'false')
    boolean: (_) => choice("true", "false"),

    // expression    : 'if' condition '{' expression '}' 'else' '{' expression '}'
    //               | value '/' expression
    //               | value '+' expression
    //               | value
    expression: ($) => seq(optional("/"), $._expression_inner),

    _expression_inner: ($) =>
      choice(
        $.if_expression,
        // Fork change (fork.15): the logical operators (just 1.37, with `set
        // lists`), below the others, `||` lowest
        //   expression : disjunct '||' expression
        //   disjunct   : comparison '&&' disjunct
        prec.right(-2, seq($._expression_recurse, "||", $._expression_recurse)),
        prec.right(-1, seq($._expression_recurse, "&&", $._expression_recurse)),
        prec.left(2, seq($._expression_recurse, "+", $._expression_recurse)),
        prec.left(1, seq($._expression_recurse, "/", $._expression_recurse)),
        $.value,
      ),

    // We can't mark `_expression_inner` inline because it causes an infinite
    // loop at generation, so we just alias it.
    _expression_recurse: ($) => alias($._expression_inner, "expression"),

    if_expression: ($) =>
      seq(
        "if",
        $.condition,
        field("consequence", $._braced_expr),
        repeat(field("alternative", $.else_if_clause)),
        optional(field("alternative", $.else_clause)),
      ),

    else_if_clause: ($) => seq("else", "if", $.condition, $._braced_expr),

    else_clause: ($) => seq("else", $._braced_expr),

    _braced_expr: ($) => seq("{", field("body", $.expression), "}"),

    // condition     : expression '==' expression
    //               | expression '!=' expression
    //               | expression '=~' expression
    //               | expression '!~' expression
    condition: ($) =>
      choice(
        $._comparison,
        // verify whether this is valid
        $.expression,
      ),

    // Fork change (fork.15): `!~` (regex mismatch); a comparison is also an
    // argument, as in `assert(os() == "linux", "Linux only")` (just 1.27)
    _comparison: ($) =>
      choice(
        seq($.expression, "==", $.expression),
        seq($.expression, "!=", $.expression),
        seq($.expression, "=~", choice($.regex_literal, $.expression)),
        seq($.expression, "!~", choice($.regex_literal, $.expression)),
      ),

    // Capture this special for injections
    regex_literal: ($) => prec(1, $.string),

    // value         : NAME '(' sequence? ')'
    //               | BACKTICK
    //               | INDENTED_BACKTICK
    //               | NAME
    //               | string
    //               | '(' expression ')'
    value: ($) =>
      prec.left(
        choice(
          $.function_call,
          $.external_command,
          $.identifier,
          $.string,
          $.numeric_error,
          seq("(", $.expression, ")"),
        ),
      ),

    function_call: ($) =>
      seq(
        field("name", $.identifier),
        "(",
        optional(field("arguments", $.sequence)),
        ")",
      ),

    external_command: ($) =>
      choice(seq($._backticked), seq($._indented_backticked)),

    // sequence      : expression ',' sequence
    //               | expression ','?
    // Fork change (fork.15): the last comma, and comparisons (`assert`)
    sequence: ($) =>
      seq(
        comma_sep1(choice($.expression, alias($._comparison, $.condition))),
        optional(","),
      ),

    // Key=value argument for attributes like [arg("x", pattern='\d+')]
    attribute_kv_argument: ($) =>
      seq(field("key", $.identifier), "=", field("value", $._attribute_value)),

    attribute: ($) =>
      seq(
        "[",
        comma_sep1(
          choice(
            $.identifier,
            seq(
              $.identifier,
              "(",
              field(
                "argument",
                comma_sep1(
                  choice($._attribute_argument, $.attribute_kv_argument),
                ),
              ),
              ")",
            ),
            seq($.identifier, ":", field("argument", $._attribute_value)),
          ),
        ),
        "]",
        $._newline,
      ),

    // Fork change (fork.15): an argument may be an expression (just 1.49:
    // `[confirm("Deploy " + env + "?")]`); a lone string or name stays a
    // `string` or an `identifier` (higher precedence than a `value`)
    _attribute_argument: ($) =>
      choice(prec(1, $.identifier), $._attribute_value),

    _attribute_value: ($) => choice(prec(1, $.string), $.expression),

    // A complete recipe
    // recipe        : attribute? '@'? NAME parameter* variadic_parameters? ':' dependency* body?
    recipe: ($) =>
      seq(
        optional($._attributes),
        $.recipe_header,
        $._newline,
        optional($.recipe_body),
      ),

    recipe_header: ($) =>
      seq(
        optional("@"),
        // Fork change (fork.15): recipes named `alias`, `export` and `set`, as
        // `import` (keywords only where an item starts)
        field(
          "name",
          choice(
            $.identifier,
            alias("alias", $.identifier),
            alias("export", $.identifier),
            alias("import", $.identifier),
            alias("set", $.identifier),
          ),
        ),
        optional($.parameters),
        ":",
        optional($.dependencies),
      ),

    parameters: ($) =>
      seq(repeat($.parameter), choice($.parameter, $.variadic_parameter)),

    // FIXME: do we really have leading `$`s here?`
    // parameter     : '$'? NAME
    //               | '$'? NAME '=' value
    parameter: ($) =>
      seq(
        optional("$"),
        field("name", $.identifier),
        optional(seq("=", field("default", $.value))),
      ),

    // variadic_parameters      : '*' parameter
    //               | '+' parameter
    variadic_parameter: ($) =>
      seq(field("kleene", choice("*", "+")), $.parameter),

    dependencies: ($) => repeat1(seq(optional("&&"), $.dependency)),

    // dependency    : target
    //               | '(' target expression* ')'
    dependency: ($) =>
      choice(
        field("name", choice($.identifier, $.target)),
        $.dependency_expression,
      ),

    // contents of `(recipe expression)`
    dependency_expression: ($) =>
      seq(
        "(",
        field("name", choice($.identifier, $.target)),
        repeat($.expression),
        ")",
      ),

    // body          : INDENT line+ DEDENT
    recipe_body: ($) =>
      seq(
        $._indent,
        optional(seq(field("shebang", $.shebang), $._newline)),
        repeat(choice(seq($.recipe_line, $._newline), $._newline)),
        $._dedent,
      ),

    recipe_line: ($) =>
      seq(
        optional($.recipe_line_prefix),
        repeat1(choice($.text, $.interpolation)),
      ),

    recipe_line_prefix: (_) => choice("@-", "-@", "@", "-"),

    // Any shebang. Needs a named field to apply injection queries correctly.
    shebang: ($) =>
      seq(/#![ \t]*/, choice($._shebang_with_lang, $._opaque_shebang)),

    // Shebang with a nested `language` token that we can extract
    _shebang_with_lang: ($) =>
      seq(
        /\S*\//,
        optional(seq("env", repeat(SHEBANG_ENV_FLAG))),
        alias($.identifier, $.language),
        /.*/,
      ),

    // Fallback shebang, any string
    _opaque_shebang: (_) => /[^/\n]+/,

    // string        : STRING
    //               | INDENTED_STRING
    //               | RAW_STRING
    //               | INDENTED_RAW_STRING
    string: ($) =>
      choice(
        $._string_indented,
        $._raw_string_indented,
        $._string,
        // _raw_string, can't be written as a separate inline for osm reason
        /[xf]?'[^']*'/,
      ),

    // Fork change (fork.15): an `x` (shell-expanded, just 1.27) or `f` (format,
    // just 1.44) prefix is part of the opening quote
    _raw_string_indented: (_) =>
      seq(choice("'''", alias(/[xf]'''/, "'''")), repeat(/./), "'''"),
    _string: ($) =>
      seq(
        choice('"', alias(/[xf]"/, '"')),
        repeat(choice($.escape_sequence, /[^\\"]+/)),
        '"',
      ),
    // We need try two separate munches so neither escape sequences nor
    // potential closing quotes get eaten.
    _string_indented: ($) =>
      seq(
        choice('"""', alias(/[xf]"""/, '"""')),
        repeat(choice($.escape_sequence, /[^\\]?[^\\"]+/)),
        '"""',
      ),

    escape_sequence: (_) => ESCAPE_SEQUENCE,

    _backticked: ($) => seq("`", optional($.command_body), "`"),
    _indented_backticked: ($) => seq("```", optional($.command_body), "```"),

    command_body: ($) => repeat1(choice($.interpolation, /./)),

    // interpolation : '{{' expression '}}'
    interpolation: ($) => seq("{{", $.expression, "}}"),

    identifier: (_) => /[a-zA-Z_][a-zA-Z0-9_-]*/,

    // Numbers aren't allowed as values, but we capture them anyway as errors so
    // they don't mess up the whole syntax
    numeric_error: (_) => /(\d+\.\d*|\d+)/,

    // `# ...` comment
    comment: (_) => token(prec(-1, /#.*/)),
  },
});
