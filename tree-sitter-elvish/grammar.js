// SPDX-License-Identifier: 0BSD
// SPDX-FileCopyrightText: 2022 Tobias Frilling

// Fork (fork.15): character classes and immediate parts follow Elvish 0.21
// (src.elv.sh/pkg/parse). A printable non-ASCII character may appear in a
// variable name and in a bareword.
const NON_ASCII = '[^\\x00-\\x7F\\s]';
const IDENTIFIER = `([\\p{L}\\p{N}_:~-]|${NON_ASCII})+`;
const BAREWORD = `([\\p{L}\\p{N}!%+,./:@\\\\_~=-]|${NON_ASCII})+`;
// The key of `&key=value` stops at `=`.
const KEY_BAREWORD = `([\\p{L}\\p{N}!%+,./:@\\\\_~-]|${NON_ASCII})+`;
const STRING = () => choice(
  seq("'", /([^']|'')*/, "'"),
  seq('"', /([^"\\]|\\.)*/, '"'),
);

// The kinds `_expression` stands for, through the inlined `_literal` and
// `_string_like` (keep in step with those three rules).
const expressionKinds = $ => [
  $.number, $.string, $.bareword, $.list, $.map, $.empty_map,
  $.variable, $.output_capture, $.exception_capture, $.braced_list,
  $.indexing, $.lambda, $.wildcard, $.compound_expression,
];

// `[index ...]` right after an indexable expression.
const indices = $ => repeat1($._index);

// The body of `if`, `while`, `for`, `try` and their clauses: a lambda in
// Elvish, so a blank follows `{` (`{}` is an empty braced list). An empty body
// still holds that blank (`{ }`).
const body = $ => [$._body];

module.exports = grammar({
  name: 'elvish',

  extras: $ => [
    /\s/,
    // `^` before a line break continues the line.
    /\^\r?\n/,
    $.comment
  ],

  word: $ => $.identifier,

  inline: $ => [
    $._statement,
    $._expression,
    $._literal,
    $._string_like,
    $._terminator,
  ],

  rules: {
    source_file: $ => optional($._statements),

    comment: $ => token(seq('#', /.*/)),

    _statements: $ => prec(1, seq(
      repeat(seq(
        $._statement,
        $._terminator
      )),
      $._statement,
      optional($._terminator)
    )),

    _statement: $ => choice(
      $.command,
      $.if,
      $.while,
      $.for,
      $.try,
      $.import,
      $.function_definition,
      $.variable_declaration,
      $.variable_assignment,
      $.temporary_assignment,
      $.variable_deletion,
      $.lambda,
      $.pipeline,
    ),

    _expression: $ => choice(
      $._literal,
      $.variable,
      $.output_capture,
      $.exception_capture,
      $.braced_list,
      $.indexing,
      $.lambda,
      $.wildcard,
      $.compound_expression,
    ),

    _literal: $ => choice(
      $.number,
      $._string_like,
      $.list,
      $.map,
      $.empty_map,
    ),

    _terminator: $ => choice(";", "\n"),

    identifier: $ => new RegExp(IDENTIFIER),

    _blank: $ => /\s+/,

    _body: $ => seq(
      "{",
      choice(
        seq($._blank, alias($._statements, $.chunk)),
        alias($._blank, $.empty_chunk),
      ),
      "}",
    ),


    // ==========
    // Statements
    // ==========
    //

    import: $ => seq(
      "use",
      $._string_like,
      optional($._string_like)
    ),

    command: $ => choice(seq(
      field("head", choice(
        $.identifier,
        $.variable,
        $.output_capture,
        // Fork: a path (`./x.sh`, `/bin/sh`), a quoted name or an expression
        // built of parts can name the command too.
        $.bareword,
        $.string,
        $.indexing,
        $.compound_expression,
        "+", "-", "*", "/", "%", "<", "<=","==", "!=",
        ">", ">=", "<s", "<=s", "==s", "!=s", ">s", ">=s",
        // a function named like a redirection (`fn '>>' {|t f| }`)
        ">>",
      )),
      // Fork: redirections may come between arguments, several of them.
      repeat($._command_element),
      optional("&"),
    ),
      // Fork: a lambda called with arguments (`{|a| put $a } x`).
      seq(
        field("head", $.lambda),
        repeat1($._command_element),
        optional("&"),
      ),
    ),

    _command_element: $ => choice(
      field("argument", choice($._expression, $.option)),
      $.redirection,
    ),

    // Fork: any form can be a pipeline element: `{ ... } | slurp`,
    // `set _ = ?(cmd) | drop 1 | if ...`.
    pipeline: $ => seq(
      $._pipeline_form,
      repeat1(seq("|", $._pipeline_form)),
    ),

    _pipeline_form: $ => choice(
      $.command,
      $.if,
      $.while,
      $.for,
      $.try,
      $.function_definition,
      $.variable_declaration,
      $.variable_assignment,
      $.temporary_assignment,
      $.variable_deletion,
      $.lambda,
    ),

    redirection: $ => {
      const port = token(
        choice(/\d+/, "-", "stdin", "stdout", "stderr")
      )
      return seq(
        choice(
          ">", "<", ">>", "<>",
          // Why do I have to wrap this in a token?
          alias(token(
            seq(port, token.immediate(">"))
          ), $.io_port),
        ),
        choice(
          alias($.bareword, $.file),
          alias(token(seq(optional("&"), port)), $.io_port),
          // Fork: any other expression names the file (`> $out`, `< $f.json`).
          $.string,
          $.variable,
          $.indexing,
          $.output_capture,
          $.compound_expression,
        )
      )
    },

    variable_declaration: $ => seq("var", $._assignment),

    variable_assignment: $ => seq("set", $._assignment),

    temporary_assignment: $ => seq("tmp", $._assignment),

    // Fork: an element of a list or map can be deleted (`del m[k]`).
    variable_deletion: $ => seq("del", repeat1(seq(
      $.identifier,
      repeat($._index),
    ))),

    _assignment: $ => seq(
      alias(repeat1(seq(
          optional("@"),
          // Fork: a quoted name (`var '>>~' = ...`)
          choice($.identifier, $.string),
          repeat($._index),
        )),
        $.lhs
      ),
      optional(seq(
        "=",
        alias(repeat1($._expression), $.rhs)
      ))
    ),

    // Fork: the name may be quoted (`fn '<' {|@n| }`).
    function_definition: $ => seq(
      "fn", choice($.identifier, $.string), $.lambda
    ),

    if: $ => seq(
      "if", field("condition", $._expression),
      ...body($),
      repeat($.elif),
      optional($.else),
    ),

    elif: $ => seq(
      "elif", field("condition", $._expression),
      ...body($),
    ),

    else: $ => seq("else", ...body($)),

    while: $ => seq(
      "while", field("condition", $._expression),
      ...body($),
      optional($.else),
    ),

    for: $ => seq(
      "for",
      field("var", $.identifier),
      field("container", $._expression),
      ...body($),
      optional($.else),
    ),

    // Fork: the `catch` clause may omit the variable (`bare_catch`); `except`
    // is the older spelling of `catch`.
    try: $ => seq(
      "try", ...body($),
      optional(choice($.catch, $.bare_catch)),
      optional($.else),
      optional($.finally),
    ),

    catch: $ => seq(
      choice("catch", "except"), field("exception", $.identifier),
      ...body($),
    ),

    bare_catch: $ => seq(choice("catch", "except"), ...body($)),

    finally: $ => seq("finally", ...body($)),


    // ===========
    // Expressions
    // ===========

    // A lambda starts with a blank or a parameter list (`{|a| ...}`), which a
    // blank may precede (`{ |a| ...}`); `{a b}` is a braced list.
    lambda: $ => seq("{", $._lambda_body, "}"),

    _lambda_body: $ => choice(
      seq($._blank, alias($._statements, $.chunk)),
      seq(
        optional($._blank),
        $.parameter_list,
        optional(alias($._statements, $.chunk)),
      ),
      // `{|| ...}`: an empty signature
      seq(optional($._blank), "||", optional(alias($._statements, $.chunk))),
      alias($._blank, $.empty_chunk),
    ),

    parameter_list: $ => seq(
      "|",
      repeat1(field(
        "parameter",
        choice(
          $.option,
          // `name?` is an optional parameter.
          seq(
            optional("@"),
            alias($._parameter_name, $.identifier),
            optional(token.immediate("?")),
          ),
        )
      )),
      "|"
    ),

    // A parameter name loses to a value token, so that after `&opt=` a word is
    // the default value (`{|&mode=fast x|}`), not the next parameter.
    _parameter_name: $ => token(prec(-1, new RegExp(IDENTIFIER))),

    // Fork: `&key` stands for `&key=$true`; the value may be empty (`&key=`);
    // the key may be quoted or built of parts.
    option: $ => prec.right(seq(
      "&", $._key, optional(seq(
        // right after the key, `=` is no bareword (`&o=0`)
        alias(token.immediate(prec(1, "=")), "="),
        optional($._expression),
      ))
    )),

    indexing: $ => seq(
      choice(
        $.variable,
        $.list,
        $.map,
        $.output_capture,
        // Fork: a string can be indexed too (`'abc'[0]`, `ab[0]`).
        $.string,
        $.bareword,
      ),
      indices($),
    ),

    braced_list: $ => seq("{", $._braced_rest),

    _braced_rest: $ => seq(repeat($._expression), "}"),

    output_capture: $ => seq("(", $._capture_rest),

    exception_capture: $ => seq("?(", $._capture_rest),

    _capture_rest: $ => seq(alias($._statements, $.chunk), ")"),

    // Fork: the name follows `$` right away; it may be quoted (`$'a b'`).
    variable: $ => seq("$", $._variable_name),

    _variable_name: $ => seq(
      optional(alias(token.immediate("@"), "@")),
      choice(
        alias($._immediate_identifier, $.identifier),
        alias($._immediate_string, $.string),
      ),
    ),

    _immediate_identifier: $ => token.immediate(new RegExp(IDENTIFIER)),

    _index: $ => seq(
      token.immediate("["),
      alias(repeat1($._expression), $.indices),
      "]"
    ),

    number: $ => {
      const decimal = /\d(_?\d)*/
      const integer = choice(
        decimal,
        seq(choice("0x", "0X"), /[\da-fA-F](_?[\da-fA-F])*/),
        seq(choice("0o", "0O"), /[0-7](_?[0-7])*/),
        seq(choice('0b', '0B'), /[0-1](_?[0-1])*/),
      )
      return token(seq(
        optional(choice("+", "-")),
        choice(
          integer,
          seq(integer, "/", integer),
          seq(
            choice(
              seq(decimal, optional("."), optional(decimal)),
              seq(".", decimal)
            ),
            optional(seq(/[eE][+-]?/, decimal))
          ),
          "Inf",
          "NaN"
        )
      ))
    },

    _string_like: $ => choice($.string, $.bareword),

    string: $ => token(STRING()),

    bareword: $ => new RegExp(BAREWORD),

    wildcard: $ => seq(
      choice("*", "**", "?"),
      repeat($._wildcard_modifier),
    ),

    _wildcard_modifier: $ => seq(
        token.immediate("["),
        // Fork change (fork.14): each kind `_expression` stands for is aliased
        // to `modifier` on its own, instead of `alias($._expression,
        // $.modifier)`. `_expression` is inlined, so that alias already fell on
        // the expression node itself (same tree), but the generator writes no
        // node-types entry for an alias of an inlined rule.
        choice(...expressionKinds($).map(kind => alias(kind, $.modifier))),
        "]"
    ),

    list: $ => seq("[", repeat($._expression), "]"),

    // Fork: `&key` alone stands for `&key=$true` (an `option`).
    map: $ => seq("[", repeat1(choice(
      $.pair,
      alias($._key_only, $.option),
    )), "]"),

    _key_only: $ => seq("&", $._key),

    // Fork: `[&]` is the empty map.
    empty_map: $ => seq("[", "&", "]"),

    pair: $ => seq(
      "&",
      field("key", $._key),
      "=",
      field("value", $._expression)
    ),

    // Fork: a map or option key: a name, a bareword without `=`, a string, a
    // variable, a capture, a list or map, or parts written together
    // (`&Ctrl-'['=`).
    _key: $ => choice(
      $.identifier,
      alias($._key_bareword, $.bareword),
      $.string,
      $.variable,
      $.output_capture,
      $.list,
      $.map,
      $.empty_map,
      alias($._key_compound, $.compound_expression),
    ),

    _key_bareword: $ => new RegExp(KEY_BAREWORD),

    _key_compound: $ => prec.left(seq(
      choice(
        $.identifier,
        alias($._key_bareword, $.bareword),
        $.string,
        $.variable,
      ),
      repeat1(choice(
        alias($._immediate_key_bareword, $.bareword),
        alias($._immediate_string, $.string),
        alias($._immediate_variable, $.variable),
      )),
    )),

    _immediate_key_bareword: $ => token.immediate(new RegExp(KEY_BAREWORD)),

    // Fork: expressions written together without a blank form one compound
    // expression: `$name.txt`, `"* "$x`, `(f)/sub`, `Ctrl-'['`, `*.go`.
    compound_expression: $ => prec.left(seq(
      choice(
        $.number,
        $.bareword,
        $.string,
        $.variable,
        $.indexing,
        $.output_capture,
        $.exception_capture,
        $.braced_list,
        $.wildcard,
      ),
      repeat1(choice(
        alias($._immediate_bareword, $.bareword),
        alias($._immediate_string, $.string),
        alias($._immediate_variable, $.variable),
        alias($._immediate_indexing, $.indexing),
        alias($._immediate_output_capture, $.output_capture),
        alias($._immediate_exception_capture, $.exception_capture),
        alias($._immediate_braced_list, $.braced_list),
        alias($._immediate_lambda, $.lambda),
        alias($._immediate_wildcard, $.wildcard),
      )),
    )),

    _immediate_bareword: $ => token.immediate(new RegExp(BAREWORD)),

    _immediate_string: $ => token.immediate(STRING()),

    _immediate_variable: $ => seq(
      alias(token.immediate("$"), "$"), $._variable_name,
    ),

    _immediate_output_capture: $ => seq(
      alias(token.immediate("("), "("), $._capture_rest
    ),

    _immediate_exception_capture: $ => seq(
      alias(token.immediate("?("), "?("), $._capture_rest
    ),

    _immediate_indexing: $ => seq(
      choice(
        alias($._immediate_variable, $.variable),
        alias($._immediate_output_capture, $.output_capture),
      ),
      indices($),
    ),

    _immediate_braced_list: $ => seq(
      alias(token.immediate("{"), "{"), $._braced_rest
    ),

    _immediate_lambda: $ => seq(
      alias(token.immediate("{"), "{"), $._lambda_body, "}"
    ),

    _immediate_wildcard: $ => seq(
      choice(
        alias(token.immediate("*"), "*"),
        alias(token.immediate("**"), "**"),
        alias(token.immediate("?"), "?"),
      ),
      repeat($._wildcard_modifier),
    ),
  }
});
