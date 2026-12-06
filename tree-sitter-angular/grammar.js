/**
 * @file Angular Grammar for tree-sitter
 * @author Dennis van den Berg <dennis@vdberg.dev>
 * @license MIT
 */

/* eslint-disable-next-line spaced-comment */
/// <reference types="tree-sitter-cli/dsl" />

const HTML = require('tree-sitter-html/grammar');

const PREC = {
  ARROW: 0,
  CALL: 1,
  ALIAS: 2,
};

// The levels of Angular's expression parser, from the loosest. The ternary
// sits below the pipe because its branches take pipes.
const NG = {
  ASSIGN: 1,
  TERNARY: 2,
  PIPE: 3,
  OR: 4,
  AND: 5,
  NULLISH: 6,
  EQUALITY: 7,
  RELATIONAL: 8,
  ADDITIVE: 9,
  MULTIPLICATIVE: 10,
  EXPONENT: 11,
};

module.exports = grammar(HTML, {
  name: 'angular',

  // Angular also skips U+00A0 as whitespace (`a |\u00a0pipe`).
  extras: ($) => [$.comment, /[\s\u00a0]+/],

  conflicts: ($) => [
    [$.arrow_function_parameters, $._primitive],
    [$.concatenation_expression, $.expression],
    [$.for_reference],
    [$._key_binding, $._context_expression],
    // A quote after a bare key may close the attribute or start a string value.
    [$._key_binding],
  ],


  externals: ($, original) =>
    original.concat([
      $._interpolation_start,
      $._interpolation_end,
      $._control_flow_start,
      $._empty_quoted_string,
      $._non_null_assertion,
      $._loose_lt,
      $._loose_at,
    ]),

  rules: {
    // ---------- Root ---------
    _node: ($, original) =>
      choice(
        prec(1, $.icu_expression),
        prec(1, $.interpolation),
        prec(1, $._any_statement),
        original,
        // A `<` that starts no tag, a `&` that starts no character reference
        // and an `@` that starts no block are text, as Angular reads them
        // (`<span><</span>`, `Tom & Jerry`, `@angular/core`).
        alias($._loose_lt, $.text),
        alias($._loose_at, $.text),
        alias('&', $.text),
      ),

    // ---------- Overrides ----------
    // A dot may follow the first character (`attr.aria-label="{{ x }}"`,
    // `animate.enter="fade-in"`); a slash ends the name (`<input required/>`).
    attribute_name: (_) => /[^<>\*\[\]\(\)"'=\s\/][^<>\*\[\]\(\)"'=\s\/]*/,
    // `>` is text (`a -> b`).
    text: (_) => /[^<@{}&\s]([^<@{}&]*[^<@{}&\s])?/,

    // ----------- Statement block --------
    statement_block: ($) => prec.right(seq('{', repeat($._node), '}')),

    // ---------- Statements ----------
    _any_statement: ($) =>
      choice(
        $.if_statement,
        $.for_statement,
        $.defer_statement,
        $.switch_statement,
        $.let_statement,
        $._alternative_statement,
      ),

    _alternative_statement: ($) =>
      choice(
        field('alternative', $.else_statement),
        field('alternative_condition', $.else_if_statement),
        field('empty', $.empty_statement),
        field('placeholder', $.placeholder_statement),
        field('loading', $.loading_statement),
        field('error', $.error_statement),
      ),

    // ---------- Let Statement ----------

    let_statement: ($) =>
      prec.right(
        seq(
          alias($._control_flow_start, '@'),
          alias('let', $.control_keyword),
          $.assignment_expression,
          ';',
        ),
      ),

    // ---------- Switch Statement ----------
    //
    switch_statement: ($) =>
      prec.right(seq($._switch_start_expression, $._switch_body_expression)),

    _switch_start_expression: ($) =>
      seq(alias($._control_flow_start, '@'), alias('switch', $.control_keyword)),

    _switch_body_expression: ($) =>
      prec.left(
        seq('(', field('value', $._any_expression), ')', field('body', $.switch_body)),
      ),

    switch_body: ($) =>
      seq('{', repeat1(choice($.case_statement, $.default_statement)), '}'),

    case_statement: ($) =>
      seq(
        alias($._control_flow_start, '@'),
        alias('case', $.control_keyword),
        '(',
        field('value', $._any_expression),
        ')',
        optional(field('body', $.statement_block)),
      ),

    default_statement: ($) =>
      seq(
        alias($._control_flow_start, '@'),
        alias('default', $.control_keyword),
        field('body', $.statement_block),
      ),

    // ---------- Defer Statement ----------

    defer_statement: ($) =>
      prec.right(
        seq(
          alias($._control_flow_start, '@'),
          alias('defer', $.control_keyword),
          optional($.defer_trigger),
          field('body', $.statement_block),
        ),
      ),

    placeholder_statement: ($) =>
      prec.right(
        seq(
          alias($._control_flow_start, '@'),
          alias('placeholder', $.control_keyword),
          optional($.placeholder_minimum),
          field('body', $.statement_block),
        ),
      ),

    loading_statement: ($) =>
      prec.right(
        seq(
          alias($._control_flow_start, '@'),
          alias('loading', $.control_keyword),
          optional($.loading_condition),
          field('body', $.statement_block),
        ),
      ),

    error_statement: ($) =>
      seq(
        alias($._control_flow_start, '@'),
        alias('error', $.control_keyword),
        field('body', $.statement_block),
      ),

    defer_trigger: ($) =>
      seq(
        '(',
        field('condition', $.defer_trigger_condition),
        optional(repeat(seq(';', field('condition', $.defer_trigger_condition)))),
        ')',
      ),

    placeholder_minimum: ($) => seq('(', field('minimum', $.timed_expression), ')'),

    loading_condition: ($) =>
      seq(
        '(',
        field('condition', $.timed_expression),
        optional(seq(';', field('condition', $.timed_expression))),
        ')',
      ),

    defer_trigger_condition: ($) =>
      seq(
        optional(alias('prefetch', $.prefetch_keyword)),
        choice(
          seq(alias('when', $.special_keyword), field('trigger', $._any_expression)),
          seq(alias('on', $.special_keyword), field('trigger', $._primitive)),
        ),
      ),

    timed_expression: ($) =>
      seq(
        alias(choice('after', 'minimum'), $.special_keyword),
        field('value', $.number),
        // The unit is optional (milliseconds): `@placeholder (minimum 300)`.
        optional($.unit),
      ),

    // ---------- For Statement ----------
    for_statement: ($) =>
      prec.right(seq($._for_start_expression, $._for_body_expression)),

    _for_start_expression: ($) =>
      seq(alias($._control_flow_start, '@'), alias('for', $.control_keyword)),

    _for_body_expression: ($) =>
      prec.left(
        seq(
          '(',
          field('declaration', $.for_declaration),
          // `@for (item of items; track item;)`, `@for (...; let i = $index;)`
          optional(field('reference', $.for_reference)),
          optional(';'),
          ')',
          field('body', $.statement_block),
        ),
      ),

    empty_statement: ($) =>
      seq(
        alias($._control_flow_start, '@'),
        alias('empty', $.control_keyword),
        field('body', $.statement_block),
      ),

    for_declaration: ($) =>
      seq(
        field('name', $.identifier),
        alias('of', $.special_keyword),
        field('value', $._any_expression),
        // `let` bindings may also come before `track`.
        optional(field('reference', $.for_reference)),
        ';',
        alias('track', $.special_keyword),
        field('track', $._any_expression),
      ),

    for_reference: ($) =>
      seq(
        ';',
        alias('let', $.special_keyword),
        field('alias', $.assignment_expression),
        repeat(seq(
          choice(';', ','),
          optional(alias('let', $.special_keyword)),
          field('alias', $.assignment_expression),
        )),
      ),

    // ---------- If Statement ----------
    if_statement: ($) => prec.right(seq($._if_start_expression, $._if_body_expression)),

    else_if_statement: ($) =>
      prec.right(seq($._else_if_start_expression, $._if_body_expression)),

    else_statement: ($) =>
      prec.right(
        seq(
          alias($._control_flow_start, '@'),
          alias('else', $.control_keyword),
          $.statement_block,
        ),
      ),

    _if_start_expression: ($) =>
      seq(alias($._control_flow_start, '@'), alias('if', $.control_keyword)),

    _else_if_start_expression: ($) =>
      seq(
        alias($._control_flow_start, '@'),
        alias('else', $.control_keyword),
        alias('if', $.control_keyword),
      ),

    _if_body_expression: ($) =>
      prec.left(
        seq(
          '(',
          field('condition', $.if_condition),
          // Angular skips empty parameters: `@if (a;)`, `@if (a; as b;)`.
          optional(choice(field('reference', $.if_reference), ';')),
          ')',
          field('consequence', $.statement_block),
        ),
      ),

    if_condition: ($) => prec.right(PREC.CALL, $._any_expression),
    if_reference: ($) => seq(';', alias('as', $.special_keyword), $.identifier, optional(';')),

    // ---------- Expressions -----------
    _any_expression: ($) =>
      choice(
        $.arrow_function,
        $.regular_expression,
        $.expression,
        alias($._piped_expression, $.expression),
        $._operator_expression,
      ),

    arrow_function: ($) =>
      prec.right(
        PREC.ARROW,
        seq(
          field('parameters', choice(
            $.identifier,
            $.arrow_function_parameters,
          )),
          '=>',
          field('body', $._any_expression),
        ),
      ),

    arrow_function_parameters: ($) =>
      seq(
        '(',
        optional(seq(
          $.identifier,
          repeat(seq(',', $.identifier)),
        )),
        ')',
      ),

    regular_expression: ($) =>
      seq(
        '/',
        field('pattern', $.regular_expression_pattern),
        token.immediate(prec(1, '/')),
        optional(field('flags', $.regular_expression_flags)),
        optional(seq('.', alias($._identifier_call, $.call_expression))),
      ),

    regular_expression_pattern: (_) =>
      token.immediate(
        prec(
          -1,
          repeat1(
            choice(
              seq(
                '[',
                repeat(
                  choice(
                    /\\./, // escaped character
                    /[^\]\n\\]/, // any character besides ']', '\' or '\n'
                  ),
                ),
                ']',
              ),
              /\\./, // escaped character
              /[^/\\\[\n]/, // any character besides '[', '\', '/', '\n'
            ),
          ),
        ),
      ),

    regular_expression_flags: () => token.immediate(/[dgimsuvy]+/),

    // An assignment as an operand of `&&` or `||` (`ok && open = !open`): its
    // value is an operand too, as far as it reaches (`ok && x = a || b`).
    _operand_assignment: ($) =>
      prec(-1, seq(
        field('name', choice($.member_expression, $.identifier, $.bracket_expression)),
        '=',
        field('value', $._logical_operand),
      )),

    assignment_expression: ($) =>
      seq(
        field('name', choice($.member_expression, $.identifier, $.bracket_expression)),
        '=',
        field('value', $._any_expression),
      ),

    // -------- ICU expressions ---------
    icu_expression: ($) =>
      seq(
        '{',
        choice($._any_expression, $.concatenation_expression),
        ',',
        $.icu_clause,
        ',',
        repeat1($.icu_case),
        '}',
      ),

    icu_clause: () => choice('plural', 'select'),

    // A case may be empty: `=0 {}`.
    icu_case: ($) => seq($.icu_category, '{', repeat($._node), '}'),

    // `=1`, `other`: the case value without the spaces around it.
    icu_category: () => /[^{}\s]([^{}]*[^{}\s])?/,

    // ---------- Interpolation ---------
    interpolation: ($) =>
      seq(
        alias($._interpolation_start, '{{'),
        choice($._any_expression, $.concatenation_expression),
        alias($._interpolation_end, '}}'),
      ),

    // `'Hello ' + name + '!'`, the whole interpolation; any other `+` is a
    // `binary_expression`.

    concatenation_expression: ($) =>
      prec.dynamic(
        1,
        seq($._primitive, '+', $.expression, optional(repeat(seq('+', $._primitive)))),
      ),

    // ---------- Property Binding ---------
    attribute: ($) =>
      choice(
        prec(1, $.property_binding),
        prec(1, $.two_way_binding),
        prec(1, $.animation_binding),
        prec(1, $.event_binding),
        prec(1, $.structural_directive),
        $._normal_attribute, // <-- This needs to be hidden from syntax tree
      ),

    // ---------- Structural Directives ---------
    structural_directive: ($) =>
      seq(
        '*',
        alias($.attribute_name, $.identifier),
        optional(
          choice(
            seq(
              '=',
              choice($._double_quote, $._single_quote),
              choice($.structural_expression, $.structural_declaration),
              choice($._double_quote, $._single_quote),
            ),
            // An unquoted value (`*ngTemplateOutlet=content`) stays text, as
            // in a property binding.
            seq('=', $.attribute_value),
          ),
        ),
      ),

    structural_expression: ($) =>
      seq(
        $._any_expression,
        optional($._alias),
        // `then` and `else` templates and `let` bindings, in any order, each
        // led by `;` or `,` (optional before `then` and `else`); a `key:
        // value` pair; a trailing `;` or `,`.
        repeat(choice(
          $._then_template_expression,
          $._else_template_expression,
          seq(choice(';', ','), alias('let', $.special_keyword), $.structural_assignment),
          // `row as file`
          seq(choice(';', ','), alias($._key_binding, $.structural_assignment)),
        )),
        optional($._context_expression),
        optional(choice(';', ',')),
      ),

    structural_declaration: ($) =>
      seq(
        alias('let', $.special_keyword),
        seq(
          $.structural_assignment,
          repeat(seq(choice(';', ','), $.structural_assignment)),
        ),
        optional(choice(';', ',')),
      ),

    structural_assignment: ($) =>
      choice(
        prec(1, seq(field('name', $.identifier), ':', field('value', $.identifier))),
        // `columns: displayedColumns()`, `templateCacheSize: 0`
        seq(field('name', $.identifier), ':', field('value', $._any_expression)),
        prec.left(
          PREC.ALIAS,
          seq(
            optional(alias('let', $.special_keyword)),
            field('name', $.identifier),
            field('operator', choice($.identifier, '=')),
            field('value', $._any_expression),
            optional($._alias),
          ),
        ),
        seq(optional(alias('let', $.special_keyword)), field('name', $.identifier), optional($._alias)),
      ),

    // `row as file`, `committeeId: committee.id` (the last `key: value` pair
    // stays a `named` expression of the directive, as before).
    _key_binding: ($) =>
      seq(
        field('name', $.identifier),
        // The colon is optional: `at position`.
        optional(choice($._alias, seq(optional(':'), field('value', $._any_expression)))),
      ),

    _alias: ($) => seq(alias('as', $.special_keyword), field('alias', $.identifier)),
    // `then` and `else` may take a colon: `else: loading`.
    _then_template_expression: ($) =>
      seq(optional(';'), alias('then', $.special_keyword), optional(':'), $.identifier),
    _else_template_expression: ($) =>
      seq(optional(';'), alias('else', $.special_keyword), optional(':'), $.identifier),
    _context_expression: ($) =>
      prec.dynamic(1, seq(
        ';',
        // The colon is optional after `context`: `context { $implicit: node }`.
        choice(seq(alias('context', $.special_keyword), optional(':')), seq(field('named', $.identifier), ':')),
        $._any_expression,
      )),

    // ---------- Bindings ----------
    // `[disabled]` alone binds an empty value.
    property_binding: ($) =>
      seq('[', choice($.binding_name, $.class_binding), ']', optional($._binding_assignment)),
    // `(@trigger.done)`: an animation callback.
    event_binding: ($) => seq(choice('(', '(@'), $.binding_name, ')', $._binding_assignment),
    two_way_binding: ($) => seq('[(', $.binding_name, ')]', $._binding_assignment),
    animation_binding: ($) =>
      // `[@.disabled]` turns animations off.
      seq(choice('[@', '[@.'), $.binding_name, ']', optional(field('trigger', $._binding_assignment))),

    _binding_assignment: ($) =>
      choice(
        seq('=', alias($._empty_quoted_string, '""')),
        // An unquoted value (`[linkType]=linkTypes.None`) stays text.
        seq('=', $.attribute_value),
        seq(
          '=',
          $._double_quote,
          optional(choice($._any_expression, $.assignment_expression)),
          repeat(seq(';', optional(choice($._any_expression, $.assignment_expression)))),
          $._double_quote,
        ),
        seq(
          '=',
          $._single_quote,
          optional(choice($._any_expression, $.assignment_expression)),
          repeat(seq(';', optional(choice($._any_expression, $.assignment_expression)))),
          $._single_quote,
        ),
      ),

    // `[attr.xlink:href]`
    // `(:gv-link:click)`: a leading colon keeps the event name whole.
    binding_identifier: () => /[-a-zA-Z_\$:][-a-zA-Z0-9_\$:]*/,
    binding_name: ($) => $._binding_primitive,
    _binding_primitive: ($) =>
      choice(
        alias($.binding_identifier, $.identifier),
        alias($.binding_member_expression, $.member_expression),
      ),
    binding_member_expression: ($) =>
      seq(
        field('object', $._binding_primitive),
        '.',
        choice(
          field('property', alias($.binding_identifier, $.identifier)),
          field('unit', $.style_unit),
        ),
      ),

    class_binding: ($) =>
      seq(alias('class', $.identifier), optional(seq('.', $.class_name))),

    class_name: () =>
      token(
        repeat1(
          choice(
            // Angular reads a bracketed name to its closing bracket
            // (`[class.max-w-33%]`, `[class.@lg:flex]`).
            /[^\s\[\]\\<>]+/, // regular characters (no brackets)
            /\[[^\]]+\]/, // bracket pairs for arbitrary variants like [size='large']
            /\\./, // an escaped character (`max-w-\[600px\]`)
          ),
        ),
      ),

    _normal_attribute: ($) =>
      seq(
        $.attribute_name,
        optional(seq('=', choice($.attribute_value, $.quoted_attribute_value))),
      ),

    // ---------- Expressions ---------
    // untagged template literal
    template_string: ($) =>
      seq(
        $._backtick,
        // A `$` that starts no substitution is a character (`$${price}`).
        repeat(choice($.template_chars, alias(token.immediate('$'), $.template_chars), $.template_substitution)),
        $._backtick,
      ),

    template_chars: (_) => token.immediate(prec(1, /(?:[^$`\\]+|\\.)+/)),

    template_substitution: ($) => seq('${', $._any_expression, '}'),

    // Angular's expression grammar (`@angular/compiler`, `expression_parser`),
    // one hierarchy for interpolations, bindings, blocks and microsyntax. The
    // levels, from the loosest: pipes, then the ternary, `||`, `&&`, `??`,
    // equality, relational, additive, multiplicative, `**`, prefix operators,
    // and the call chain. A ternary's branches are pipe-level expressions
    // (`a ? b : c | uppercase` pipes `c`), and so are the contents of
    // parentheses, arrays, object values, keys and call arguments; pipe
    // arguments are not (`a | p:b | q`). A primitive is an `expression` node in
    // the operands of `binary_expression` and `unary_expression`, in a
    // ternary's condition and alternative and in a `??`'s condition, and a bare
    // node in the other places, as before.

    // A primitive as a node: `a` in `a + b`, `{{ a }}`.
    expression: ($) => $._primitive,

    // `value | pipe:arg | pipe`: pipes take the whole expression before them
    // (`a || b | async` pipes `a || b`).
    _piped_expression: ($) =>
      prec(
        NG.PIPE,
        seq(
          choice(
            $._primitive,
            $.binary_expression,
            $.unary_expression,
            $.conditional_expression,
            $.nullish_coalescing_expression,
          ),
          field('pipes', $.pipe_sequence),
        ),
      ),

    // The expressions built with operators.
    _operator_expression: ($) =>
      choice(
        $.binary_expression,
        $.unary_expression,
        $.ternary_expression,
        $.nullish_coalescing_expression,
        $.conditional_expression,
      ),

    // Unary expression: `!a`, `-a`, `+a`, `typeof a`, `void a`.
    unary_expression: ($) =>
      seq(
        field('operator', alias(choice('!', '-', '+', 'typeof', 'void'), $.unary_operator)),
        field('value', choice($.expression, $.unary_expression)),
      ),

    // Binary expression
    binary_expression: ($) =>
      choice(
        ...[
          [NG.EQUALITY, choice('==', '===', '!=', '!==')],
          [NG.RELATIONAL, choice('<', '<=', '>', '>=', 'in')],
          [NG.ADDITIVE, choice('+', '-')],
          [NG.MULTIPLICATIVE, choice('*', '/', '%')],
        ].map(([p, operator]) =>
          prec.left(
            p,
            seq(
              field('left', $._binary_operand),
              field('operator', operator),
              field('right', $._binary_operand),
            ),
          ),
        ),
        // `&&` and `||` make a `conditional_expression`.
        prec.left(
          -1,
          seq(
            field('left', $.expression),
            field('operator', choice('&&', '||')),
            field('right', $.expression),
          ),
        ),
        prec.right(
          NG.EXPONENT,
          seq(
            field('left', $._binary_operand),
            field('operator', '**'),
            field('right', $._binary_operand),
          ),
        ),
        // `count += 1` (event bindings)
        prec.right(
          NG.ASSIGN,
          seq(
            field('left', $._binary_operand),
            field('operator', $._assignment_operator),
            field('right', $._binary_operand),
          ),
        ),
      ),

    _binary_operand: ($) => choice($.expression, $.binary_expression, $.unary_expression),

    // Ternary expression
    ternary_expression: ($) =>
      prec.right(
        NG.TERNARY,
        seq(
          field(
            'condition',
            choice(
              $.expression,
              $.binary_expression,
              $.unary_expression,
              $.nullish_coalescing_expression,
              $.conditional_expression,
              $.regular_expression,
            ),
          ),
          alias('?', $.ternary_operator),
          // An action may assign in a branch: `a ? b = 1 : c = 2`.
          field('consequence', choice($._primitive, $._operator_expression, $.assignment_expression)),
          alias(':', $.ternary_operator),
          field('alternative', choice($._any_expression, $.assignment_expression)),
        ),
      ),

    // Nullish coalescing expression
    nullish_coalescing_expression: ($) =>
      prec.left(
        NG.NULLISH,
        seq(
          field(
            'condition',
            choice(
              $.expression,
              $.binary_expression,
              $.unary_expression,
              $.nullish_coalescing_expression,
              $.regular_expression,
            ),
          ),
          alias('??', $.coalescing_operator),
          field('default', choice($._primitive, $.binary_expression, $.unary_expression)),
        ),
      ),

    // Conditional expression: `a || b`, `a && b`.
    conditional_expression: ($) =>
      choice(
        ...[
          [NG.OR, '||'],
          [NG.AND, '&&'],
        ].map(([p, operator]) =>
          prec.left(
            p,
            seq(
              field('left', $._logical_operand),
              alias(operator, $.conditional_operator),
              // An action may assign in the right operand: `ok && open = true`.
              field('right', choice($._logical_operand, alias($._operand_assignment, $.assignment_expression))),
            ),
          ),
        ),
      ),

    // An operand before `&&` or `||` stays one (`ok && open = !open && x`
    // assigns `!open && x`, as Angular reads it).
    _logical_operand: ($) =>
      choice(
        prec(1, $._primitive),
        $.binary_expression,
        $.unary_expression,
        $.nullish_coalescing_expression,
        $.conditional_expression,
      ),

    // ---------- Pipes ---------
    pipe_sequence: ($) => prec.right(repeat1(seq(alias('|', $.pipe_operator), $.pipe_call))),

    // A pipe takes all the arguments that follow (`a | p:b:c`).
    pipe_call: ($) =>
      prec.right(
        seq(field('name', $.identifier), optional(field('arguments', $.pipe_arguments))),
      ),

    pipe_arguments: ($) => prec.right(repeat1($._pipe_argument)),
    _pipe_argument: ($) => seq(':', choice($._primitive, $._operator_expression)),

    // ---------- Primitives ----------
    _primitive: ($) =>
      choice(
        $.object,
        $.array,
        $.identifier,
        $.string,
        $.template_string,
        $.number,
        $.group,
        $.call_expression,
        $.member_expression,
        $.bracket_expression,
        $.non_null_expression,
      ),

    // `value!`: a non-null assertion. The `!` comes from the scanner, which
    // leaves `!=`, `!==` and `!.` to the lexer.
    non_null_expression: ($) =>
      prec.left(PREC.CALL, seq($._primitive, alias($._non_null_assertion, '!'))),

    // Object
    object: ($) => seq('{', repeat(choice($.pair, $._shorthand, seq($.spread, optional(',')))), '}'),

    pair: ($) =>
      seq(
        field('key', choice($.identifier, $.string)),
        ':',
        field('value', $._any_expression),
        optional(','),
      ),

    _shorthand: ($) => seq($.identifier, optional(',')),
    spread: ($) => seq('...', $._primitive),

    // Array
    array: ($) =>
      seq(
        '[',
        optional(seq(
          choice($._any_expression, $.spread),
          repeat(seq(',', choice($._any_expression, $.spread))),
          optional(','),
        )),
        ']',
      ),

    // Identifier
    identifier: () => /[a-zA-Z_\$][a-zA-Z0-9_\$]*/,

    // String
    // Angular decodes character references before it parses an expression:
    // `&apos;` and `&quot;` are quotes (`truncate: 6: &apos;...&apos;`).
    string: ($) =>
      choice(
        seq(
          choice($._double_quote, '&quot;'),
          repeat(choice(token.immediate(/[^"]/), $._escape_sequence)),
          choice($._double_quote, '&quot;'),
        ),
        seq(
          choice($._single_quote, '&apos;'),
          repeat(choice(token.immediate(/[^']/), $._escape_sequence)),
          choice($._single_quote, '&apos;'),
        ),
      ),

    _escape_sequence: (_) =>
      token.immediate(
        seq(
          '\\',
          choice(
            /[^xu0-7]/,
            /[0-7]{1,3}/,
            /x[0-9a-fA-F]{2}/,
            /u[0-9a-fA-F]{4}/,
            /u\{[0-9a-fA-F]+\}/,
            /[\r?][\n\u2028\u2029]/,
          ),
        ),
      ),

    // Number
    number: () => /[0-9]+\.?[0-9]*/,

    // Group
    // An assignment in parentheses (`(open = !open)`) in an event binding.
    group: ($) => seq('(', choice($._any_expression, $.assignment_expression), ')'),

    // Call expression
    call_expression: ($) =>
      choice(
        // A call of anything (`fn()()`, `(label | translate)()`,
        // `item.action?.()`); a method call is a member's `call`.
        prec.left(
          PREC.CALL,
          seq(
            field('function', $._primitive),
            choice('(', '?.('),
            optional(field('arguments', $.arguments)),
            ')',
          ),
        ),
      ),

    _identifier_call: ($) =>
      prec.left(
        PREC.ALIAS,
        seq(
          field('function', $.identifier),
          '(',
          optional(field('arguments', $.arguments)),
          ')',
        ),
      ),

    // Call arguments are pipe-level expressions (`$any(row | async)`).
    arguments: ($) =>
      seq(
        choice($._argument, $._timed_argument),
        repeat(seq(',', $._argument)),
      ),

    _argument: ($) =>
      choice(
        $._primitive,
        alias($._piped_expression, $.expression),
        $._operator_expression,
        $.spread,
        $.arrow_function,
        // `name.replace(/\s+/g, '-')`
        $.regular_expression,
      ),

    _timed_argument: ($) => seq($.number, $.unit),

    // Member expression
    member_expression: ($) =>
      seq(
        field('object', $._primitive),
        choice(
          seq(
            choice('.', '?.', '!.'),
            choice(
              field('property', $.identifier),
              field('call', alias($._identifier_call, $.call_expression)),
            ),
          ),
        ),
      ),

    style_unit: () => choice('px', '%'),

    // Bracket expression: `a[k]`, `a?.[k]`.
    bracket_expression: ($) =>
      prec.left(
        PREC.CALL,
        seq(
          field('object', $._primitive),
          choice('[', '?.['),
          field('property', $._any_expression),
          ']',
        ),
      ),

    // ---------- Base ----------
    unit: () => choice('ms', 's'),

    _closing_bracket: (_) => token(prec(-1, '}')),
    _backtick: () => '`',
    // eslint-disable-next-line quotes
    _single_quote: () => "'",
    _double_quote: () => '"',
    _assignment_operator: () =>
      choice(
        '+=',
        '-=',
        '*=',
        '/=',
        '%=',
        '**=',
        '<<=',
        '>>=',
        '>>>=',
        '&=',
        '^=',
        '|=',
        '&&=',
        '||=',
        '??=',
      ),
  },
});
