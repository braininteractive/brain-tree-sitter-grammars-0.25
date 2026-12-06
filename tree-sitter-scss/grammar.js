/**
 * @file SCSS grammar for tree-sitter
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const CSS = require('tree-sitter-css/grammar');

const PREC = {
  or: 1,
  and: 2,
  equality: 3,
  relational: 4,
  additive: 5,
  multiplicative: 6,
  unary: 7,
};

module.exports = grammar(CSS, {
  name: 'scss',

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
    // A map key directly followed by its colon (`(key:value)`), which a
    // `plain_value` would otherwise swallow with the value (`key:value`).
    $._map_key,
    // A name directly followed by `*` in an at-rule prelude: `@utility tab-* { … }`. Scanned only
    // there, so that the lexer (also in error recovery) keeps no token overlapping `identifier`.
    $._wildcard_identifier,
    // Never produced: an alternative to the colon of a declaration and of `@extend :focus`, so
    // that it is valid exactly where such a colon may come next. The scanner looks ahead for `{`
    // (pseudo-class) or `;`/`}` only there; anywhere else a `:` can only start a pseudo-class.
    $._ambiguous_colon,
  ]),

  rules: {
    // The last statement of a file may omit its semicolon.
    stylesheet: $ => seq(
      repeat($._top_level_item),
      optional(choice(
        alias($.last_declaration, $.declaration),
        alias($._last_include_statement, $.include_statement),
        alias($._last_import_statement, $.import_statement),
        alias($._last_use_statement, $.use_statement),
        alias($._last_forward_statement, $.forward_statement),
      )),
    ),

    _top_level_item: ($, original) => choice(
      original,
      $.container_statement,
      $.postcss_statement,
      $.use_statement,
      $.forward_statement,
      $.mixin_statement,
      $.include_statement,
      $.function_statement,
      $.return_statement,
      $.extend_statement,
      $.error_statement,
      $.warn_statement,
      $.debug_statement,
      $.at_root_statement,
      $.if_statement,
      $.each_statement,
      $.for_statement,
      $.while_statement,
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
      // Also inside mixins and content blocks: `@include keyframes(x) { 0% { … } }`.
      $.keyframe_block,
      $.use_statement,
      $.forward_statement,
      $.mixin_statement,
      $.include_statement,
      $.function_statement,
      $.return_statement,
      $.extend_statement,
      $.error_statement,
      $.warn_statement,
      $.debug_statement,
      $.at_root_statement,
      $.if_statement,
      $.each_statement,
      $.for_statement,
      $.while_statement,
      ';',
    ),

    // Statements

    // Several URLs in one rule: `@import 'a', 'b';`.
    import_statement: $ => seq($._import, ';'),

    _last_import_statement: $ => $._import,

    _import: $ => seq(
      '@import',
      $._value,
      repeat(seq(',', $._value)),
      sep(',', $._query),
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

    _at_rule_prelude: $ => choice(
      $._query,
      // A name built with interpolation: `@layer theme-#{$name}`, `@layer #{$prefix}-base`.
      alias($._interpolated_name, $.keyword_query),
      // A name pattern: Tailwind 4's functional utilities (`@utility tab-* { … }`).
      alias($._wildcard_identifier, $.keyword_query),
      alias($._page_pseudo_class, $.pseudo_class_selector),
    ),

    // As `_concatenated_identifier`, without a lone interpolation, which stays an `interpolation`.
    // Below it, so that a name alone before `;` stays a value: `@apply bg-#{$color};`.
    _interpolated_name: $ => prec(-1, seq(
      choice($.identifier, $.interpolation),
      repeat1(seq($._concat, $._concat_part)),
    )),

    _page_pseudo_class: $ => seq(
      alias($._pseudo_class_selector_colon, ':'),
      alias($.identifier, $.class_name),
    ),

    keyframes_statement: $ => seq(
      choice(
        '@keyframes',
        alias(/@[-a-z]+keyframes/, $.at_keyword),
      ),
      alias(choice($.identifier, $._concatenated_identifier, $.variable), $.keyframes_name),
      $.keyframe_block_list,
    ),

    keyframe_block_list: $ => seq(
      '{',
      repeat($._block_item),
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

    block: $ => seq(
      '{',
      repeat($._block_item),
      optional(choice(
        alias($.last_declaration, $.declaration),
        alias($._last_include_statement, $.include_statement),
        alias($._last_extend_statement, $.extend_statement),
        alias($._last_return_statement, $.return_statement),
        alias($._last_at_rule, $.at_rule),
        alias($._last_error_statement, $.error_statement),
        alias($._last_warn_statement, $.warn_statement),
        alias($._last_debug_statement, $.debug_statement),
      )),
      '}',
    ),

    // Selectors

    _selector: ($, original) => choice(
      original,
      prec(-2, alias($._concatenated_identifier, $.tag_name)),
      $.placeholder,
      // An interpolation right after a compound selector: `select[multiple]#{$x}`.
      prec.left(1, seq($._selector, alias($._immediate_interpolation, $.interpolation))),
    ),

    class_selector: $ => prec(1, choice(
      seq(
        optional($._selector),
        choice('.', $.nesting_selector),
        alias(choice($.identifier, $._concatenated_identifier, $._dash_concatenated_identifier), $.class_name),
      ),
      // A suffix starting with a digit: `&1`, `&2x`.
      seq(
        optional($._selector),
        $.nesting_selector,
        alias(token.immediate(/[0-9][a-zA-Z0-9_-]*/), $.class_name),
      ),
      // A lone dash suffix: `&-` (`.a-`).
      seq(
        optional($._selector),
        $.nesting_selector,
        alias(token.immediate('-'), $.class_name),
      ),
    )),

    // `-#{$x}`, as in `&-#{$name}`.
    _dash_concatenated_identifier: $ => seq(
      alias(token.immediate('-'), $.identifier),
      repeat1(seq($._concat, $._concat_part)),
    ),

    // A simple selector binds tighter than a combinator: `a b:hover` is `a` and `b:hover`.
    id_selector: $ => prec(1, seq(
      optional($._selector),
      '#',
      alias(choice($.identifier, $._concatenated_identifier), $.id_name),
    )),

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

    // As for a pseudo-class, no `plain_value` token: `::slotted(a:not(.b))` is a selector.
    pseudo_element_arguments: $ => seq(
      token.immediate('('),
      sep(',', choice($._selector, repeat1($._pseudo_class_value))),
      ')',
    ),

    attribute_selector: $ => prec(1, seq(
      optional($._selector),
      // Wins over the `[` of a bracketed list where both are possible.
      token(prec(1, '[')),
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
    _nested_rule_set: $ => seq(alias($._nested_selectors, $.selectors), $.block),

    // A trailing comma ends the list (dart-sass accepts it): `a, b, { … }`.
    _nested_selectors: $ => seq(sep1(',', choice(
      $._selector,
      $._relative_selector,
      alias($._trailing_child_selector, $.child_selector),
      alias($._trailing_sibling_selector, $.sibling_selector),
      alias($._trailing_adjacent_sibling_selector, $.adjacent_sibling_selector),
    )), optional(',')),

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

    // A trailing combinator: `a > { b {} }`.
    selectors: $ => seq(sep1(',', choice(
      $._selector,
      alias($._trailing_child_selector, $.child_selector),
      alias($._trailing_sibling_selector, $.sibling_selector),
      alias($._trailing_adjacent_sibling_selector, $.adjacent_sibling_selector),
    )), optional(',')),

    // The shadow-piercing combinators `>>>` and `/deep/` (Angular, Vue), which Sass passes
    // through: `:host >>> .item`.
    descendant_selector: ($, original) => choice(
      original,
      prec.left(seq($._selector, choice('>>>', '/deep/'), $._selector)),
    ),

    _trailing_child_selector: $ => seq($._selector, '>'),

    _trailing_sibling_selector: $ => seq($._selector, '~'),

    _trailing_adjacent_sibling_selector: $ => seq($._selector, '+'),


    pseudo_class_arguments: $ => seq(
      token.immediate('('),
      sep(',', choice(
        $._selector,
        $._relative_selector,
        seq(
          repeat1(choice(
            $._pseudo_class_value,
            // Interpolated An+B: `:nth-child(#{$q}+1)`, `:nth-child(#{$i}n + 1)`. Below a
            // selector, so that a lone interpolation stays one: `:not(#{$sel})`.
            prec(-1, $.interpolation),
            prec(-1, seq(
              $.interpolation,
              $._concat,
              alias(token.immediate(prec(1, /n\s*[-+]\s*\d+/)), $.plain_value),
            )),
          )),
          // `:nth-child(2n+1 of .item)`: the selectors the An+B counts among (Selectors 4).
          optional(seq('of', $._selector)),
        ),
      )),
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

    declaration: $ => seq(
      $._property_name,
      choice(':', alias($._ambiguous_colon, ':')),
      choice(
        seq(optional($._declaration_value), ';'),
        // Nested properties: `font: { family: x; }`, `margin: 0 { left: 1px; }`.
        seq(optional($._declaration_value), $.block),
      ),
    ),

    last_declaration: $ => prec(1, seq(
      $._property_name,
      choice(':', alias($._ambiguous_colon, ':')),
      $._declaration_value,
    )),

    _property_name: $ => alias(
      choice(
        $.identifier,
        $.variable,
        $._concatenated_identifier,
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
        repeat($._flag),
      ),
      repeat1($._flag),
    ),

    _flag: $ => choice($.important, $.default, $.global),

    // A unit wins over the modulo operator: `5%`; it may contain digits: `9x16`.
    // Also a unit starting with an escape: `1\/2` (not an IE hack such as `120px\9`).
    unit: _ => token.immediate(prec(1, /[a-zA-Z%]+[a-zA-Z0-9_]*|\\[^\r\n0-9a-fA-F][a-zA-Z0-9_]*/)),

    // `\\` ends inside a string: `"\\"`; an interpolation may span lines: `"a #{
    // $b} c"`.
    // The content is above a comment, which may not start inside a string: `content: "/* "`.
    string_value: _ => choice(
      seq('\'', optional(token.immediate(prec(1, /([^'\\\n#]|\\(.|\n)|#\{[^}]*\}|#)+/))), '\''),
      seq('"', optional(token.immediate(prec(1, /([^"\\\n#]|\\(.|\n)|#\{[^}]*\}|#)+/))), '"'),
    ),

    // `!important`, also with whitespace after the `!` and in any letter case.
    important: _ => token(prec(1, seq('!', /\s*/, /[iI][mM][pP][oO][rR][tT][aA][nN][tT]/))),

    default: _ => token(prec(1, seq('!', /\s*/, 'default'))),

    global: _ => token(prec(1, seq('!', /\s*/, 'global'))),

    // Media queries

    _query: ($, original) => choice(
      original,
      prec(-1, $.interpolation),
      prec(-1, $.variable),
      alias($._dotted_identifier, $.keyword_query),
      // `@-moz-document url-prefix() { … }`.
      alias($._query_call, $.call_expression),
    ),

    // `not` and `only` cover the whole query: `not screen and (color)` is
    // `not (screen and (color))` (Media Queries 4, `<media-query>`).
    unary_query: $ => prec(-1, seq(
      choice('not', 'only'),
      $._query,
    )),

    _query_call: $ => prec(-2, seq(alias($.identifier, $.function_name), $.arguments)),

    feature_query: $ => seq(
      '(',
      choice(
        seq(
          alias(choice($.identifier, $._concatenated_identifier), $.feature_name),
          ':',
          repeat1($._value),
        ),
        // A name held in a variable, above a map in an unknown at-rule's prelude:
        // `@media ($feature: 30em)`.
        prec(1, seq($.variable, ':', repeat1($._value))),
        // Range syntax: `(width >= 600px)`, `(400px <= width <= 700px)`.
        seq(
          alias($.identifier, $.feature_name),
          $._range_operator,
          $._value,
        ),
        // Above a parenthesized value in an unknown at-rule's prelude: `(#{$min} <= width < #{$max})`,
        // `($min <= width)`.
        prec(1, seq(
          choice($.integer_value, $.float_value, $.interpolation, $.variable),
          $._range_operator,
          alias($.identifier, $.feature_name),
          optional(seq($._range_operator, $._value)),
        )),
      ),
      ')',
    ),

    _range_operator: _ => choice('<', '>', '<=', '>=', '='),

    // Dotted names such as cascade sub-layers: `@layer components.buttons`. Above `plain_value`,
    // which also matches it, so that `@layer md.sys { … }` is an `at_rule`.
    _dotted_identifier: _ => token(prec(1, /-?[a-zA-Z_][a-zA-Z0-9-_]*(\.-?[a-zA-Z_][a-zA-Z0-9-_]*)+/)),

    // Property Values

    _value: ($, original) => choice(
      original,
      prec(-1, choice(
        $.nesting_selector,
        $._concatenated_identifier,
        $.list_value,
        $.map_value,
        alias($._empty_list, $.plain_value),
      )),
      $.variable,
      $.unary_expression,
      // A lone `%` is an unquoted string: `e(%("…"))`.
      prec(-1, alias('%', $.plain_value)),
    ),

    parenthesized_value: $ => seq(
      '(',
      repeat1($._value),
      ')',
    ),

    // A comma-separated list: `(a, b)`, `(a b, c d)`, `(a,)`.
    list_value: $ => seq(
      '(',
      repeat1($._value),
      ',',
      sep(',', repeat1($._value)),
      optional(','),
      ')',
    ),

    // An empty list, `()` or `[]`.
    _empty_list: _ => choice(seq('(', ')'), seq('[', ']')),

    // A map: `(key: value, 'other': (1px 2px), nested: (a: b))`.
    map_value: $ => seq(
      '(',
      sep1(',', $.map_pair),
      optional(','),
      ')',
    ),

    map_pair: $ => seq(
      field('key', choice($._value, alias($._map_key, $.plain_value))),
      ':',
      field('value', $._value),
      repeat($._value),
      repeat($._flag),
    ),

    grid_value: $ => seq(
      '[',
      sep1(',', repeat1($._value)),
      optional(','),
      ']',
    ),

    // A unary operator binds tighter than any binary one: `-$a + 1` is `(-$a) + 1`, `not $a and
    // $b` is `(not $a) and $b`. After a value, `-` and `+` are binary operators, as in Sass
    // (`1 -$a` is `1 - $a`): the unary ones lose to them wherever both are possible.
    unary_expression: $ => prec(PREC.unary, seq(
      choice(alias(token(prec(-1, '-')), '-'), alias(token(prec(-1, '+')), '+'), 'not'),
      $._value,
    )),

    call_expression: $ => choice(
      seq(
        alias(choice($.identifier, $.plain_value), $.function_name),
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
        // An unquoted URL, possibly with interpolations: `url(/img/bg#{$type}.png)`,
        // `url(#{$path}.woff2)`.
        seq(
          choice(alias($._unquoted_url, $.plain_value), $.interpolation),
          repeat(choice(alias($._unquoted_url, $.plain_value), $.interpolation)),
        ),
        seq($._call_argument, repeat(seq(',', optional($._call_argument)))),
      )),
      ')',
    )),

    arguments: $ => seq(
      token.immediate('('),
      optional($._call_argument),
      repeat(seq(choice(',', ';'), optional($._call_argument))),
      ')',
    ),

    _call_argument: $ => choice(
      seq(repeat1(choice($._value, '=')), optional('...')),
      alias($._keyword_argument, $.argument),
      // A condition of `if()`: `if(sass($a): x; else: y)`, `if(media(…): x)`.
      seq(choice($.call_expression, $.unary_expression, alias($.identifier, $.plain_value)), ':', repeat($._value)),
    ),

    _keyword_argument: $ => seq(
      field('name', $.variable),
      ':',
      field('value', $._value),
      repeat($._value),
    ),

    // Sass operator precedence, loosest first: `or`, `and`, `==` `!=`, `<` `>` `<=` `>=`, `+` `-`,
    // `*` `/` `%`; all left-associative.
    binary_expression: $ => choice(...[
      ['or', PREC.or],
      ['and', PREC.and],
      [choice('==', '!='), PREC.equality],
      [choice('<', '>', '<=', '>='), PREC.relational],
      // After a value, `+` is an operator even before a digit: `$a+1` and `1px +2px` are sums.
      [choice(alias(token(prec(1, '+')), '+'), '-'), PREC.additive],
      // A line comment wins over a division (`$a // note`): the `/` shares its precedence.
      [choice('*', alias(token(prec(-1, '/')), '/'), '%'), PREC.multiplicative],
    ].map(([op, p]) => prec.left(p, seq($._value, op, $._value)))),

    interpolation: $ => seq('#{', $._value, repeat(seq(optional(','), $._value)), '}'),

    _immediate_interpolation: $ => seq(token.immediate('#{'), $._value, repeat(seq(optional(','), $._value)), '}'),

    placeholder: $ => prec(1, seq(
      optional($._selector),
      '%',
      choice($.identifier, $._concatenated_identifier),
    )),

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

    // Escapes: `\:`, `\/`, and hexadecimal ones with their optional trailing space (`\31 0`).
    identifier: _ => /(--|-?([a-zA-Z_]|[^\x00-\x7F]|\\[0-9a-fA-F]{1,6}[ \t]?|\\[^\r\n0-9a-fA-F]))([a-zA-Z0-9-_]|[^\x00-\x7F]|\\[0-9a-fA-F]{1,6}[ \t]?|\\[^\r\n0-9a-fA-F])*/,

    // A value never starts with a slash: `$a/$b` and `10px/2px` are divisions.
    plain_value: _ => token(seq(
      repeat(/[-_]/),
      /[a-zA-Z]/,
      repeat(choice(
        /[^/#:\s,;!{}()\[\]'"]/, // Not a slash, a hash, a colon, a quote or a delimiter character
        /#[^{\s,;!{}()\[\]'"]/, // A hash that does not start an interpolation
        /\/[^\*\s,;!{}()\[\]'"]/, // Slash not followed by a '*' (which would be a comment)
        // A colon only before a letter, `-` or `/` (`http://x`, `dark:bg-x`): a map
        // key such as `(a: 1)` or `(a:1)` ends before its colon.
        /:[a-zA-Z_\/-]/,
        /\\[^\r\n]/, // An escape, also of a space: `Font Awesome\ 5`
      )),
    )),

    // Statements

    use_statement: $ => seq($._use, ';'),

    _last_use_statement: $ => $._use,

    _use: $ => seq(
      '@use',
      $._value,
      optional($.as_clause),
      optional($.with_clause),
    ),

    forward_statement: $ => seq($._forward, ';'),

    _last_forward_statement: $ => $._forward,

    _forward: $ => seq(
      '@forward',
      $._value,
      optional($.as_clause),
      optional($.visibility_clause),
      optional($.with_clause),
    ),

    // `as name`, `as *`, `as prefix-*`.
    as_clause: $ => seq('as', choice('*', seq($.identifier, optional(token.immediate('*'))))),

    with_clause: $ => seq('with', $.map_value),

    // `show a, $b` / `hide a, $b`.
    visibility_clause: $ => seq(
      choice('show', 'hide'),
      sep1(',', choice($.identifier, $.variable)),
    ),

    mixin_statement: $ => seq(
      '@mixin',
      field('name', $.identifier),
      optional(choice($.parameters, $._empty_parameters)),
      $.block,
    ),

    include_statement: $ => seq(
      $._include,
      choice($.block, ';'),
    ),

    _last_include_statement: $ => $._include,

    _include: $ => seq(
      '@include',
      choice($.identifier, alias($._dotted_identifier, $.identifier)),
      optional(alias($._include_arguments, $.arguments)),
      optional(seq('using', $.parameters)),
    ),

    _include_arguments: $ => seq(
      '(',
      optional(seq(
        sep1(',', alias($._include_argument, $.argument)),
        optional(','),
      )),
      ')',
    ),

    _include_argument: $ => choice(
      seq(
        field('name', $.variable),
        ':',
        field('value', $._value),
        repeat($._value),
      ),
      seq(
        field('value', $._value),
        repeat($._value),
        optional('...'),
      ),
    ),

    function_statement: $ => seq(
      '@function',
      field('name', $.identifier),
      optional(choice($.parameters, $._empty_parameters)),
      $.block,
    ),

    parameters: $ => seq(
      '(',
      sep1(',', $.parameter),
      optional(','),
      ')',
    ),

    // `@mixin a() { … }`: empty parentheses, without a `parameters` node.
    _empty_parameters: _ => seq('(', ')'),

    parameter: $ => seq(
      $.variable,
      optional(choice(
        seq(
          ':',
          field('default', $._value),
          repeat($._value),
        ),
        '...',
      )),
    ),

    return_statement: $ => seq($._return, ';'),

    _last_return_statement: $ => $._return,

    _return: $ => seq('@return', $._value, repeat(seq(optional(','), $._value))),

    extend_statement: $ => seq($._extend, ';'),

    _last_extend_statement: $ => $._extend,

    _extend_pseudo_class: $ => seq(
      choice(':', alias($._ambiguous_colon, ':')),
      alias(choice($.identifier, $._concatenated_identifier), $.class_name),
      optional(alias($.pseudo_class_arguments, $.arguments)),
    ),

    // Tailwind 4's container-query variants in `@apply`: `@md:flex`, `@xl/sidebar:hidden`.
    postcss_statement: $ => prec(-1, seq(
      $.at_keyword,
      repeat(choice($._value, alias($._container_variant_utility, $.plain_value))),
      ';',
    )),

    _container_variant_utility: _ => /@[a-zA-Z0-9_-]*(\/[a-zA-Z0-9_-]+)?:[^\s;{}()\[\]'",]+/,

    _extend: $ => seq(
      '@extend',
      sep1(',', choice(
        $._value,
        // A lone pseudo-class, whose colon the scanner reads as a declaration's before `;`:
        // `@extend :hover;`, `@extend .btn, :focus;`.
        alias($._extend_pseudo_class, $.pseudo_class_selector),
        // Any selector but a bare name, which stays a `plain_value`.
        $.universal_selector,
        $.class_selector,
        $.pseudo_class_selector,
        $.pseudo_element_selector,
        $.id_selector,
        $.attribute_selector,
        $.child_selector,
        $.descendant_selector,
        $.sibling_selector,
        $.adjacent_sibling_selector,
        $.namespace_selector,
        $.placeholder,
        $._relative_selector,
      )),
      optional('!optional'),
    ),

    _last_at_rule: $ => seq(
      $.at_keyword,
      sep(',', $._at_rule_prelude),
    ),

    error_statement: $ => seq($._last_error_statement, ';'),

    _last_error_statement: $ => seq('@error', $._value, repeat(seq(optional(','), $._value))),

    warn_statement: $ => seq($._last_warn_statement, ';'),

    _last_warn_statement: $ => seq('@warn', $._value, repeat(seq(optional(','), $._value))),

    debug_statement: $ => seq($._last_debug_statement, ';'),

    _last_debug_statement: $ => seq('@debug', $._value, repeat(seq(optional(','), $._value))),

    at_root_statement: $ => prec(1, seq(
      '@at-root',
      optional(choice($.interpolation, $.selectors, $._value)),
      $.block,
    )),

    if_statement: $ => seq(
      '@if',
      field('condition', $._value),
      $.block,
      repeat($.else_if_clause),
      optional($.else_clause),
    ),

    else_if_clause: $ => seq(
      choice(seq('@else', 'if'), '@elseif'),
      field('condition', $._value),
      $.block,
    ),

    else_clause: $ => seq('@else', $.block),

    each_statement: $ => seq(
      '@each',
      optional(seq(field('key', $.variable), ',', repeat(seq($.variable, ',')))),
      field('value', $.variable),
      'in',
      $._value,
      repeat(seq(optional(','), $._value)),
      $.block,
    ),

    for_statement: $ => seq(
      '@for',
      $.variable,
      'from',
      field('from', $._value),
      choice('through', 'to'),
      field('through', $._value),
      $.block,
    ),

    while_statement: $ => seq('@while', $._value, $.block),

    variable: _ => /([a-zA-Z_][a-zA-Z0-9_-]*\.)?\$[a-zA-Z-_][a-zA-Z0-9-_]*/,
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
