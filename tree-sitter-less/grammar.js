/**
 * @file LESS grammar for tree-sitter
 * @author jimliang <769925821@qq.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const CSS = require('tree-sitter-css/grammar');

// Operator precedence, as in Less's own parser: `*` and `/` bind tighter than `+` and
// `-`; comparisons (guards) take sums; `and` binds tighter than `or`; a negation
// applies to the operand that follows it.
const PREC = {
  or: 1,
  and: 2,
  comparison: 3,
  additive: 4,
  multiplicative: 5,
  unary: 6,
};

module.exports = grammar(CSS, {
  name: 'less',

  externals: ($, original) => original.concat([
    $._concat,
    // `url` immediately followed by `(`, and an unquoted URL argument.
    $._url_name,
    $._unquoted_url,
    // A combinator starting a relative selector (`> li`, `+ a`, `~ p`), from
    // the scanner so that error recovery cannot use it.
    $._leading_child_combinator,
    $._leading_sibling_combinator,
    $._leading_adjacent_sibling_combinator,
    // Less reads `+` and `-` as operators when no space precedes them or a space
    // follows them (`@a+1`, `@a + 1`, `10px-5px`); a `-` right before a variable, a
    // property reference or a parenthesis otherwise negates it (`@a -@b` is two values).
    $._binary_plus,
    $._binary_minus,
    $._unary_minus,
  ]),

  conflicts: $ => [
    [$.id_selector, $._mixin_name],
    [$.class_selector, $._mixin_name],
    [$._selector, $._property_name],
    [$.parameter, $._call_argument],
    [$.parameter],
    [$._value, $.rest_parameter],
  ],

  rules: {
    // The last statement of a file may omit its semicolon.
    stylesheet: $ => seq(
      repeat($._top_level_item),
      optional(choice(
        alias($.last_declaration, $.declaration),
        alias($._last_mixin_statement, $.mixin_statement),
      )),
    ),

    _top_level_item: ($, original) => choice(
      original,
      $.container_statement,
      $.plugin_statement,
      $.mixin_definition,
      $.mixin_statement,
      $.each_statement,
      // A stray semicolon: `a { b: c; };`.
      ';',
    ),

    _block_item: $ => choice(
      $.declaration,
      // In a block, a selector may start with a combinator: `> li { … }`.
      alias($._nested_rule_set, $.rule_set),
      $.import_statement,
      $.media_statement,
      $.charset_statement,
      $.namespace_statement,
      $.keyframes_statement,
      $.supports_statement,
      $.postcss_statement,
      $.at_rule,
      $.container_statement,
      $.plugin_statement,
      $.mixin_statement,
      $.mixin_definition,
      $.extend_statement,
      $.each_statement,
      // Inside mixins: `.keyframes(x) { 0% { … } }`.
      $.keyframe_block,
      ';',
    ),

    block: $ => seq(
      '{',
      repeat($._block_item),
      optional(choice(
        alias($.last_declaration, $.declaration),
        alias($._last_mixin_statement, $.mixin_statement),
        alias($._last_extend_statement, $.extend_statement),
      )),
      '}',
    ),

    // Statements

    import_statement: $ => seq(
      '@import',
      optional($._value),
      $._value,
      repeat(seq(',', $._value)),
      sep(',', $._query),
      ';',
    ),

    // `@container [name] <query>, … { … }`, as in tree-sitter-css.
    container_statement: $ => seq(
      '@container',
      sep1(',', seq(
        optional(alias(choice($.identifier, $._concatenated_identifier), $.container_name)),
        $._query,
      )),
      $.block,
    ),

    // `@page :first { … }`: a generic at-rule may take a page pseudo-class.
    at_rule: $ => seq(
      $.at_keyword,
      sep(',', $._at_rule_prelude),
      choice(';', $.block),
    ),

    _at_rule_prelude: $ => choice($._query, alias($._page_pseudo_class, $.pseudo_class_selector), $.string_value),

    _page_pseudo_class: $ => seq(
      alias($._pseudo_class_selector_colon, ':'),
      alias($.identifier, $.class_name),
    ),

    keyframes_statement: $ => seq(
      choice(
        '@keyframes',
        alias(/@[-a-z]+keyframes/, $.at_keyword),
      ),
      alias(choice($.identifier, $._concatenated_identifier, $.variable, $._escaped_string, $.string_value), $.keyframes_name),
      $.keyframe_block_list,
    ),

    keyframe_block_list: $ => seq(
      '{',
      repeat($._block_item),
      optional(choice(
        alias($.last_declaration, $.declaration),
        alias($._last_mixin_statement, $.mixin_statement),
      )),
      '}',
    ),

    keyframe_block: $ => seq(
      sep1(',', choice(
        $.from,
        $.to,
        $.integer_value,
        $.float_value,
      )),
      $.block,
    ),

    // A guard on a rule set: `button when (@mode = huge) { … }`.
    rule_set: $ => seq(
      $.selectors,
      optional($.when_condition),
      $.block,
    ),

    // A trailing combinator: `a > { b {} }`.
    selectors: $ => seq(
      sep1(',', choice(
        $._selector,
        alias($._trailing_child_selector, $.child_selector),
        alias($._trailing_sibling_selector, $.sibling_selector),
        alias($._trailing_adjacent_sibling_selector, $.adjacent_sibling_selector),
      )),
      // Less accepts a trailing comma: `.a, .b, { … }`.
      optional(','),
    ),

    _trailing_child_selector: $ => seq($._selector, '>'),

    _trailing_sibling_selector: $ => seq($._selector, '~'),

    _trailing_adjacent_sibling_selector: $ => seq($._selector, '+'),

    // Selectors

    _selector: ($, original) => choice(
      original,
      prec(-2, alias($._concatenated_identifier, $.tag_name)),
    ),

    // The parent selector, also after a compound selector it belongs to: `a&`, `tr&.in`.
    nesting_selector: $ => prec(1, seq(optional($._selector), '&')),

    // A suffix after a parent selector: `&-item`, `&__title`, `a&-x`.
    class_selector: $ => prec(1, seq(
      choice(seq(optional($._selector), '.'), $.nesting_selector),
      alias(choice($.identifier, $._concatenated_identifier, $._dash_concatenated_identifier), $.class_name),
    )),

    // `-@{x}`, `-1`, as in `&-@{name}`, `&-1`.
    _dash_concatenated_identifier: $ => seq(
      alias(token.immediate('-'), $.identifier),
      repeat1(seq($._concat, $._concat_part)),
    ),

    id_selector: $ => prec(1, seq(
      optional($._selector),
      '#',
      alias(choice($.identifier, $._concatenated_identifier), $.id_name),
    )),

    // A pseudo-class, a pseudo-element or an attribute belongs to the compound
    // selector it follows (`a > b:hover` is `a > (b:hover)`), like a class or an id.
    pseudo_class_selector: $ => prec(1, seq(
      optional($._selector),
      alias($._pseudo_class_selector_colon, ':'),
      alias(choice($.identifier, $._concatenated_identifier), $.class_name),
      optional(alias($.pseudo_class_arguments, $.arguments)),
    )),

    pseudo_element_selector: $ => prec(1, seq(
      optional($._selector),
      '::',
      alias(choice($.identifier, $._concatenated_identifier), $.tag_name),
      optional(alias($.pseudo_element_arguments, $.arguments)),
    )),

    attribute_selector: $ => prec(1, seq(
      optional($._selector),
      '[',
      alias(choice($.identifier, $._concatenated_identifier, $.namespace_selector), $.attribute_name),
      optional(seq(
        choice('=', '~=', '^=', '|=', '*=', '$='),
        $._value,
        optional(alias(/[iIsS]/, $.plain_value)),
      )),
      ']',
    )),

    // A rule set nested in a block, whose selectors may start with a combinator
    // (`> li`, `+ .item`). Only there: a leading combinator at the top level would
    // make error recovery quadratic on some broken input.
    _nested_rule_set: $ => seq(
      alias($._nested_selectors, $.selectors),
      optional($.when_condition),
      $.block,
    ),

    _nested_selectors: $ => seq(
      sep1(',', choice(
        $._selector,
        $._relative_selector,
        alias($._trailing_child_selector, $.child_selector),
        alias($._trailing_sibling_selector, $.sibling_selector),
        alias($._trailing_adjacent_sibling_selector, $.adjacent_sibling_selector),
      )),
      optional(','),
    ),

    // A combinator may start a nested selector: `> li`, `+ .item`, `~ p`. Only at the
    // start of a complex selector (a combinator in every selector position makes
    // error recovery quadratic).
    _relative_selector: $ => choice(
      alias($._leading_child_selector, $.child_selector),
      alias($._leading_sibling_selector, $.sibling_selector),
      alias($._leading_adjacent_sibling_selector, $.adjacent_sibling_selector),
    ),

    _leading_child_selector: $ => seq(alias($._leading_child_combinator, '>'), $._selector),

    _leading_sibling_selector: $ => seq(alias($._leading_sibling_combinator, '~'), $._selector),

    _leading_adjacent_sibling_selector: $ => seq(alias($._leading_adjacent_sibling_combinator, '+'), $._selector),

    pseudo_class_arguments: $ => seq(
      token.immediate('('),
      sep(',', choice($._selector, $._relative_selector, repeat1($._pseudo_class_value))),
      ')',
    ),

    // The values a pseudo-class takes besides selectors. No `plain_value` token
    // and no `[`, so that `:has(input:checked)` and `:has([type])` stay selectors.
    _pseudo_class_value: $ => prec(-1, choice(
      alias($.identifier, $.plain_value),
      $.integer_value,
      $.float_value,
      $.string_value,
      $.variable,
      // An+B with spaces: `:nth-child(2n + 1)`, `:nth-child(-n + 3)`.
      alias(token(prec(1, /[-+]?\d*n\s*[-+]\s*\d+/)), $.plain_value),
    )),

    // Declarations

    declaration: $ => prec(1, seq(
      $._property_name,
      optional($.merge_identifier),
      ':',
      choice(
        seq(optional($._declaration_value), ';'),
        // A detached ruleset or a map: `@detached: { … }`, `@config: { a: b; }`.
        $.block,
      ),
    )),

    last_declaration: $ => prec(1, seq(
      $._property_name,
      optional($.merge_identifier),
      ':',
      $._declaration_value,
    )),

    _mixin_value_call: $ => seq(
      alias($._mixin_name, $.function_name),
      alias($._mixin_arguments, $.arguments),
    ),

    _property_name: $ => alias(
      choice(
        $.identifier,
        $.variable,
        $._concatenated_identifier,
        $.at_keyword,
        // A map key starting with a digit: `@sizes: { 2xs: 0.625em; 0: x; 42-group: y; }`.
        $.integer_value,
        /\d+-[a-zA-Z0-9_-]+/,
        // Legacy IE hack: `*zoom: 1`.
        /\*[a-zA-Z_-][a-zA-Z0-9_-]*/,
      ),
      $.property_name,
    ),

    _declaration_value: $ => choice(
      seq(
        $._value,
        repeat(seq(optional(','), $._value)),
        optional(','),
        optional($.important),
      ),
      $.important,
    ),

    // `!important`, also with whitespace after the `!` and in any letter case.
    important: _ => token(prec(1, seq('!', /\s*/, /[iI][mM][pP][oO][rR][tT][aA][nN][tT]/))),

    // A unit wins over the modulo operator: `5%`.
    unit: _ => token.immediate(prec(1, /[a-zA-Z%]+/)),

    // `\\` ends inside a string: `"\\"`.
    string_value: _ => choice(
      seq('\'', /([^'\\\n]|\\(.|\n))*/, '\''),
      seq('"', /([^"\\\n]|\\(.|\n))*/, '"'),
    ),

    mixin_definition: $ => seq(
      $._mixin_name,
      $.parameters,
      optional($.when_condition),
      $.block,
    ),

    // Media queries

    _query: ($, original) => choice(
      original,
      prec(-1, $.interpolation),
      prec(-1, $.variable),
      alias($._dotted_identifier, $.keyword_query),
      // `@-moz-document url-prefix() { … }`, `@media min-width(@sm) { … }`.
      prec(-2, alias($._query_call, $.call_expression)),
    ),

    _query_call: $ => prec(-2, seq(alias($.identifier, $.function_name), $.arguments)),

    feature_query: $ => seq(
      '(',
      choice(
        seq(
          alias(choice($.identifier, $._concatenated_identifier), $.feature_name),
          ':',
          repeat1($._value),
        ),
        // Range syntax: `(width >= 600px)`, `(400px <= width <= 700px)`.
        seq(
          alias($.identifier, $.feature_name),
          $._range_operator,
          $._value,
        ),
        seq(
          choice($.integer_value, $.float_value),
          $._range_operator,
          alias($.identifier, $.feature_name),
          optional(seq($._range_operator, $._value)),
        ),
      ),
      ')',
    ),

    _range_operator: _ => choice('<', '>', '<=', '>=', '='),

    // Dotted names such as cascade sub-layers: `@layer components.buttons`.
    _dotted_identifier: _ => /-?[a-zA-Z_][a-zA-Z0-9-_]*(\.-?[a-zA-Z_][a-zA-Z0-9-_]*)+/,

    // Property Values

    _value: ($, original) => choice(
      original,
      $.value_value,
      $.property_value,
      prec(-1, choice(
        // A bare parent selector as a value (`:extend(&)`, a guard on `&`).
        alias('&', $.nesting_selector),
        $._concatenated_identifier,
        $.list_value,
      )),
      $.variable,
      $.unary_expression,
      // An escaped string: `~"calc(100% - 10px)"`, `~'…'`.
      alias($._escaped_string, $.string_value),
      // JavaScript evaluation: `` `"a".toUpperCase()` ``.
      alias(/~?`[^`]*`/, $.plain_value),
    ),

    _escaped_string: _ => token(seq(
      '~',
      choice(
        seq('\'', /([^'\\\n]|\\(.|\n))*/, '\''),
        seq('"', /([^"\\\n]|\\(.|\n))*/, '"'),
      ),
    )),

    parenthesized_value: $ => seq(
      '(',
      repeat1($._value),
      ')',
    ),

    // A comma-separated list: `(a, b)`, `(a b, c d)`.
    list_value: $ => seq(
      '(',
      repeat1($._value),
      repeat1(seq(',', repeat1($._value))),
      optional(','),
      ')',
    ),

    grid_value: $ => seq(
      '[',
      sep1(',', repeat1($._value)),
      optional(','),
      ']',
    ),

    unary_expression: $ => choice(
      prec(PREC.unary, seq(alias($._unary_minus, '-'), $._value)),
      seq(choice('-', '+'), $._value),
    ),

    parameters: $ => seq(
      '(',
      optional(seq(
        sep1(choice(',', ';'), choice($.parameter, $.rest_parameter)),
        optional(choice(',', ';')),
      )),
      ')',
    ),

    parameter: $ => choice(
      seq(
        $.variable,
        ':',
        field('default', $._value),
        repeat($._value),
      ),
      $._value,
    ),

    rest_parameter: $ => seq(optional($.variable), '...'),

    // `each(@list, { … })`, `each(a b c, .(@v, @k, @i) { … })`, `each(1px 2px, 3px; { … })`.
    // As after any call, the semicolon is optional.
    each_statement: $ => prec.right(seq(
      'each',
      '(',
      // A list, or a mixin call returning one: `each(.icons(), { … })`.
      choice(
        seq(repeat1($._value), repeat(seq(',', repeat1($._value)))),
        alias($._mixin_value_call, $.call_expression),
      ),
      choice(',', ';'),
      choice($.block, $.anonymous_mixin),
      ')',
      optional(';'),
    )),

    // A mixin with no name, the second argument of `each()`: `.(@value, @key, @index) { … }`.
    anonymous_mixin: $ => seq(choice('.', '#'), $.parameters, $.block),

    // mixin
    mixin_statement: $ => seq($._mixin_call, ';'),

    _last_mixin_statement: $ => $._mixin_call,

    _mixin_call: $ => choice(seq(
      alias(choice($._mixin_name, $.variable), $.function_name),
      optional(alias($._mixin_arguments, $.arguments)),
      optional($.important),
    ),
    // A detached ruleset call: `@detached();`.
    seq(
      alias($.at_keyword, $.function_name),
      alias($._empty_arguments, $.arguments),
    )),

    _empty_arguments: _ => seq('(', ')'),

    extend_statement: $ => seq($._extend, ';'),

    _last_extend_statement: $ => $._extend,

    _extend: $ => seq(
      $._selector,
      ':extend',
      alias(
        $._extend_arguments,
        $.arguments,
      ),
    ),

    plugin_statement: $ => seq('@plugin', $._value, ';'),

    call_expression: $ => choice(
      seq(
        alias(choice($.identifier, $.plain_value, '%'), $.function_name),
        $.arguments,
      ),
      // `url(...)`: an unquoted URL is one `plain_value` (`url(../img/a.png)`).
      seq(
        alias($._url_name, $.function_name),
        alias($._url_arguments, $.arguments),
      ),
      // Legacy IE filters: `progid:DXImageTransform.Microsoft.gradient(...)`.
      seq(
        alias($._progid_name, $.function_name),
        $.arguments,
      ),
    ),

    _progid_name: _ => token(prec(1, /[pP][rR][oO][gG][iI][dD]:\s*[a-zA-Z0-9_.]+/)),

    _url_arguments: $ => prec(1, seq(
      token.immediate('('),
      optional(choice(
        // An unquoted URL, possibly with interpolations: `url(@{path}/bg.png)`,
        // `url(@{path}.woff2)`.
        seq(
          choice(alias($._unquoted_url, $.plain_value), $.interpolation),
          repeat(choice(alias($._unquoted_url, $.plain_value), $.interpolation)),
        ),
        seq($._call_argument, repeat(seq(choice(',', ';'), optional($._call_argument)))),
      )),
      ')',
    )),

    arguments: $ => seq(
      token.immediate('('),
      optional($._call_argument),
      repeat(seq(choice(',', ';'), optional($._call_argument))),
      ')',
    ),

    // Unlike a function call, a mixin call may have a space before its arguments.
    _mixin_arguments: $ => seq(
      '(',
      optional($._call_argument),
      repeat(seq(choice(',', ';'), optional($._call_argument))),
      ')',
    ),

    _call_argument: $ => choice(
      seq(repeat1(choice($._value, '=')), optional('...')),
      // A named argument: `.mixin(@color: red)`.
      seq($.variable, ':', repeat1($._value)),
      // A detached ruleset: `.mixin({ color: red; })`.
      $.block,
    ),

    binary_expression: $ => choice(
      prec.left(PREC.or, seq($._value, 'or', $._value)),
      prec.left(PREC.and, seq($._value, 'and', $._value)),
      prec.left(PREC.comparison, seq($._value, choice('==', '=', '<', '>', '!=', '<=', '>=', '=<'), $._value)),
      prec.left(PREC.additive, seq(
        $._value,
        choice('+', '-', alias($._binary_plus, '+'), alias($._binary_minus, '-')),
        $._value,
      )),
      // `./` divides also where `/` is a separator (Less 4 `math: parens-division`).
      prec.left(PREC.multiplicative, seq($._value, choice('*', '/', './'), $._value)),
    ),

    // `when (@a > 0)`, `when (iscolor(@c)) and (@d)`, `when not (@a), (@b)`.
    when_condition: $ => seq(
      'when',
      sep1(choice(',', 'and', 'or'), seq(
        optional('not'),
        '(',
        $._value,
        repeat($._value),
        ')',
      )),
    ),

    interpolation: $ => seq('@{', $._value, '}'),

    _concatenated_identifier: $ => choice(
      seq(
        $.identifier,
        repeat1(seq($._concat, $._concat_part)),
      ),
      seq(
        $.interpolation,
        repeat(seq($._concat, $._concat_part)),
      ),
    ),

    _concat_part: $ => choice(
      $.interpolation,
      $.identifier,
      alias(token.immediate('-'), $.identifier),
      alias(token.immediate(/[0-9_][a-zA-Z0-9_-]*/), $.identifier),
      alias(token.immediate('%'), $.identifier),
    ),

    _extend_arguments: $ => seq(
      '(',
      sep1(',', seq($._selector, optional('all'))),
      ')',
    ),

    _mixin_name: $ => seq(
      // namespace: `#ns > .mixin`, `#ns.mixin`, `#ns .mixin`, `.ns.mixin`
      repeat(prec(1, seq(
        choice(
          seq('#', alias($.identifier, $.id_name)),
          seq('.', alias($.identifier, $.class_name)),
        ),
        optional(choice('>', $._descendant_operator)),
      ))),
      choice(
        seq('.', alias(choice($.identifier, $._concatenated_identifier), $.class_name)),
        seq('#', alias($.identifier, $.id_name)),
      ),
    ),

    property_value: $ => choice(
      seq('$', alias($.identifier, $.property_name)),
      seq('${', alias($.identifier, $.property_name), '}'),
    ),

    value_value: $ => seq('@@', alias($.identifier, $.property_name)),

    // Escapes: `\:`, `\9`, and hexadecimal ones with their optional trailing space (`\31 0`).
    identifier: _ => /(--|-?([a-zA-Z_]|[^\x00-\x7F]|\\[0-9a-fA-F]{1,6}[ \t]?|\\[^\r\n0-9a-fA-F]))([a-zA-Z0-9-_]|[^\x00-\x7F]|\\[0-9a-fA-F]{1,6}[ \t]?|\\[^\r\n0-9a-fA-F])*/,

    plain_value: _ => token(seq(
      repeat(choice(
        /[-_]/,
        // A slash not followed by a '*' (a comment), nor by a variable, a property
        // reference or a number (a division: `12px/@line-height`, `2em/1em`).
        /\/[^\*\s,;!{}()\[\]@$0-9.+-]/,
      )),
      /[a-zA-Z]/,
      repeat(choice(
        /[^/@\s,;!{}()\[\]'"]/, // Not a slash, an at sign, a quote or a delimiter character
        /@[^{\s,;!{}()\[\]'"]/, // An at sign that does not start an interpolation
        /\/[^\*\s,;!{}()\[\]'"]/, // Slash not followed by a '*' (which would be a comment)
      )),
    )),

    variable: _ => /([a-zA-Z_]+\.)?@[a-zA-Z-_][a-zA-Z0-9-_]*/,

    merge_identifier: _ => choice('+', '+_'),
  },
});

/**
 * Creates a rule to optionally match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} separator
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {ChoiceRule}
 *
 */
function sep(separator, rule) {
  return optional(sep1(separator, rule));
}

/**
 * Creates a rule to match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} separator
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {SeqRule}
 *
 */
function sep1(separator, rule) {
  return seq(rule, repeat(seq(separator, rule)));
}
