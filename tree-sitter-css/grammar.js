/**
 * @file CSS grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <contact@amaanq.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// Pieces of the `_utility_class` token (Tailwind arbitrary values and variants).
const UTILITY_CHAR = String.raw`[^\s;{}\[\]]`;
const UTILITY_ELEMENT = String.raw`(${UTILITY_CHAR}|\[(${UTILITY_CHAR}|\[${UTILITY_CHAR}*\])*\])`;
const UTILITY_GROUP = String.raw`\[${UTILITY_ELEMENT}*\]`;
// A bracket no `grid_value` reads: a selector, a condition, a call or a nested bracket.
const UTILITY_SPECIAL_GROUP = String.raw`\[${UTILITY_ELEMENT}*` +
  String.raw`([=()&>:*@,+~^$|<]|\[(${UTILITY_CHAR}|\[${UTILITY_CHAR}*\])*\])${UTILITY_ELEMENT}*\]`;
const UTILITY_PREFIX = String.raw`[^\s;{}()\[\]'",!]*`;
const UTILITY_SUFFIX = String.raw`[^\s;{}\[\]'",!]`;

const PREC = {
  additive: 1,
  multiplicative: 2,
};

// What a value may be besides a `binary_expression` and a `parenthesized_value`, which differ
// inside a math function (see `_math_value`).
const valueTerms = $ => [
  alias($.identifier, $.plain_value),
  $.plain_value,
  $.color_value,
  $.integer_value,
  $.float_value,
  $.string_value,
  $.grid_value,
  $.call_expression,
  $.if_expression,
  $.important,
];

// Values side by side. Fork change (fork.23): outside a math function a `/` separates two of them
// (CSS Values 4, "Component Value Combinators"; `font: 12px/1.5`, `grid-area: 1 / 2 / 3 / 4`,
// `rgb(0 0 0 / 50%)`): it is an anonymous `/` between them, no longer a `binary_expression`.
//
// With `name`, that field is on each value and separator instead of on the whole list
// (`field(name, valueList($))`). Fork change (fork.24): a field on a hidden repeat makes
// a query pattern match only the first child in runtimes before tree-sitter#6042; the
// tree and node types are the same.
const valueList = ($, separator, name) => {
  const item = seq(optional(separator ? choice(separator, $._slash) : $._slash), $._value);
  return name
    ? seq(field(name, $._value), repeat(field(name, item)))
    : seq($._value, repeat(item));
};

// An at-rule name, in any letter case (`@MEDIA` is `@media`), as the anonymous `@name` node.
function keyword(word) {
  const pattern = word.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);
  return alias(token(new RegExp(pattern)), word);
}

export default grammar({
  name: 'css',

  extras: $ => [
    /\s/,
    $.comment,
    $.js_comment,
  ],

  externals: $ => [
    $._descendant_operator,
    $._pseudo_class_selector_colon,
    $.__error_recovery,
    // `url` / `expression` immediately followed by `(`, and their raw arguments.
    $._url_name,
    $._unquoted_url,
    $._expression_name,
    $._expression_body,
    // Legacy IE7 hack `#zoom: 1`: a property name starting with `#`.
    $._hash_hack_property_name,
    // `if` immediately followed by `(` (CSS Values 5 inline conditional).
    $._if_name,
    // A name directly followed by `*` in an at-rule prelude: `@utility tab-* { … }`. Scanned only
    // there, so that the lexer (also in error recovery) keeps no token overlapping `identifier`.
    $._wildcard_identifier,
    // Never produced: an alternative to a declaration's colon, so that it is valid exactly where a
    // declaration may continue with `:`. The scanner looks ahead for `{` (pseudo-class) or `;`/`}`
    // (declaration) only there; anywhere else a `:` can only start a pseudo-class.
    $._ambiguous_colon,
    // A unit directly after a number: `12px`, `50%`, `1\/2` (an escape). From the scanner, so
    // that it wins over a longer `plain_value` (`12px/1.5` is `12px`, `/`, `1.5`; `120px\9` is
    // `120px`, `\9`) and takes no part in error recovery, where a lone name is no unit.
    $.unit,
    // Fork addition (fork.23): the name of a math function (CSS Values 4: `calc`, `min`, `max`,
    // `clamp`, `round`, `mod`, `rem`, trigonometric and exponential functions, `abs`, `sign`; also
    // `-webkit-calc` / `-moz-calc`) in any letter case, immediately followed by `(`.
    $._math_function_name,
  ],

  inline: $ => [
    $._top_level_item,
    $._block_item,
  ],

  rules: {
    stylesheet: $ => repeat($._top_level_item),

    _top_level_item: $ => choice(
      $.declaration,
      $.rule_set,
      $.import_statement,
      $.media_statement,
      $.charset_statement,
      $.namespace_statement,
      $.keyframes_statement,
      $.supports_statement,
      $.scope_statement,
      $.container_statement,
      $.function_statement,
      alias($._top_level_at_rule, $.at_rule),
      // `<!--` and `-->` are allowed (and ignored) at the top level.
      '<!--',
      '-->',
      // A stray semicolon between rules: `a { color: red };`.
      ';',
    ),

    // Statements

    import_statement: $ => seq(
      keyword('@import'),
      $._value,
      sep(',', repeat1($._query)),
      ';',
    ),

    media_statement: $ => seq(
      keyword('@media'),
      sep1(',', $._query),
      $.block,
    ),

    charset_statement: $ => seq(
      // Case-sensitive: only `@charset "` declares an encoding (CSS Syntax 3).
      '@charset',
      $._value,
      ';',
    ),

    namespace_statement: $ => seq(
      keyword('@namespace'),
      optional(alias($.identifier, $.namespace_name)),
      choice($.string_value, $.call_expression),
      ';',
    ),

    keyframes_statement: $ => seq(
      choice(
        keyword('@keyframes'),
        alias(/@[-a-z]+keyframes/, $.at_keyword),
      ),
      alias($.identifier, $.keyframes_name),
      $.keyframe_block_list,
    ),

    keyframe_block_list: $ => seq(
      '{',
      repeat($.keyframe_block),
      '}',
    ),

    keyframe_block: $ => seq(
      sep1(',', choice(
        $.from,
        $.to,
        $.integer_value,
        $.float_value,
        // A timeline range name: `entry 0%`, `exit 100%`.
        seq(alias($.identifier, $.plain_value), choice($.integer_value, $.float_value)),
      )),
      $.block,
    ),

    from: _ => 'from',
    to: _ => 'to',

    supports_statement: $ => seq(
      keyword('@supports'),
      $._query,
      $.block,
    ),

    container_statement: $ => seq(
      keyword('@container'),
      sep1(',', seq(
        optional(alias($.identifier, $.container_name)),
        $._query,
      )),
      $.block,
    ),

    // CSS Functions and Mixins: `@function --name(--a <length>: 1px) returns <length> { ... }`.
    // A call site is an ordinary `call_expression`: `--name(1px)`.
    function_statement: $ => seq(
      keyword('@function'),
      field('name', alias($.identifier, $.function_name)),
      field('parameters', $.function_parameters),
      optional(seq('returns', field('return_type', $._css_type))),
      field('body', $.block),
    ),

    function_parameters: $ => seq(
      token.immediate('('),
      sep(',', $.function_parameter),
      ')',
    ),

    function_parameter: $ => seq(
      field('name', alias($.identifier, $.parameter_name)),
      optional(field('type', $._css_type)),
      optional(seq(':', valueList($, undefined, 'value'))),
    ),

    _css_type: $ => choice($.syntax_type, $.type_function),

    // A syntax component: `<length>`, `<color>#`, `<number>+`.
    syntax_type: _ => token(seq('<', /[a-zA-Z][a-zA-Z0-9-]*/, '>', optional(/[+#]/))),

    // `type(<number> | <percentage>)`, `type(*)`.
    type_function: $ => seq(
      alias('type', $.function_name),
      token.immediate('('),
      choice(
        '*',
        sep1('|', choice($.syntax_type, alias($.identifier, $.plain_value))),
      ),
      ')',
    ),

    // Both the root and the limit are optional (CSS Cascade 6): `@scope to (.content) { … }`.
    scope_statement: $ => seq(
      keyword('@scope'),
      optional(seq('(', $._selector, ')')),
      optional(seq('to', '(', $._selector, ')')),
      $.block,
    ),

    // Any values, also separated by commas (CSS Syntax 3: an unknown at-rule's prelude is any
    // component values): `@apply px-4 py-2;`, `@mixin focus-ring base, 0;` (postcss-mixins).
    postcss_statement: $ => prec(-1, seq(
      $.at_keyword,
      repeat(choice($._value, $.important_value, alias($._utility_class, $.plain_value), ',', $._slash)),
      ';',
    )),

    last_postcss_statement: $ => prec(-1, seq(
      $.at_keyword,
      repeat(choice($._value, $.important_value, alias($._utility_class, $.plain_value), ',', $._slash)),
    )),

    // Utility classes in `@apply` that no other value matches: arbitrary values and variants
    // (`w-[calc(100%-1px)]`, `data-[disabled]:opacity-50`, `[&>svg]:size-4`) and dotted class
    // names (`@apply .btn .rounded;`). Only longer matches than a `plain_value` win; a plain
    // bracket with nothing after it (`left-[11%]`) stays a `plain_value` and a `grid_value`.
    _utility_class: _ => token(choice(
      new RegExp(`(${UTILITY_PREFIX}${UTILITY_GROUP})*${UTILITY_PREFIX}${UTILITY_SPECIAL_GROUP}` +
        `(${UTILITY_PREFIX}${UTILITY_GROUP})*${UTILITY_SUFFIX}*!?`),
      new RegExp(`(${UTILITY_PREFIX}${UTILITY_GROUP})+(${UTILITY_SUFFIX}+!?|!)`),
      /\.[a-zA-Z_-][^\s;{}()\[\]'",!]*/,
      // Tailwind 4's trailing important modifier: `rounded-full!` (not `hover:!x`, Tailwind 3's
      // leading one, which stays a `plain_value` and an `important_value`).
      /[a-zA-Z0-9_*-]([^\s;{}()\[\]'",!]*[^\s;{}()\[\]'",!:])?!/,
      // Tailwind 3's leading important modifier before an opacity or fraction modifier, which an
      // `important_value` cannot hold: `!bg-black/50`, `hover:!w-1/2`.
      /![a-zA-Z0-9_-]+\/[^\s;{}()\[\]'",!]+/,
      // Tailwind 4's container-query variants: `@md:flex`, `@xl/sidebar:hidden`.
      /@[a-zA-Z0-9_-]*(\/[a-zA-Z0-9_-]+)?:[^\s;{}()\[\]'",]+/,
    )),

    at_rule: $ => seq(
      $.at_keyword,
      sep(',', $._at_rule_prelude),
      choice(';', $.block),
    ),

    // At the top level, where no `postcss_statement` competes, the prelude of an
    // unknown at-rule may be a sequence: `@custom-media --narrow (width < 30em);`,
    // `@font-feature-values Font One { ... }`, `@page wide:first { ... }`.
    _top_level_at_rule: $ => seq(
      $.at_keyword,
      sep(',', repeat1(choice(
        $._at_rule_prelude,
        // A parenthesized selector starting with `&`:
        // `@custom-variant dark (&:where(.dark, .dark *));`.
        seq('(', alias($._nested_selectors, $.selectors), ')'),
      ))),
      choice(';', $.block),
    ),

    _nested_selectors: $ => sep1(',', $._nesting_selector_compound),

    _nesting_selector_compound: $ => choice(
      alias('&', $.nesting_selector),
      alias($._nested_pseudo_class_selector, $.pseudo_class_selector),
      alias($._nested_attribute_selector, $.attribute_selector),
    ),

    // `@custom-variant focus (&:focus-visible, &[data-state~="focus"]);`
    _nested_attribute_selector: $ => seq(
      $._nesting_selector_compound,
      token(prec(1, '[')),
      alias(choice($.identifier, $._escaped_name), $.attribute_name),
      optional(seq(
        choice('=', '~=', '^=', '|=', '*=', '$='),
        $._value,
        optional($.attribute_modifier),
      )),
      ']',
    ),

    _nested_pseudo_class_selector: $ => seq(
      $._nesting_selector_compound,
      ':',
      $.class_name,
      optional(alias($.pseudo_class_arguments, $.arguments)),
    ),

    _at_rule_prelude: $ => choice(
      $._query,
      // A name pattern: Tailwind 4's functional utilities (`@utility tab-* { … }`).
      alias($._wildcard_identifier, $.keyword_query),
      // Page selectors: `@page :first`, `@page :left`.
      alias($._page_pseudo_class, $.pseudo_class_selector),
      $.string_value,
    ),

    _page_pseudo_class: $ => seq(
      alias($._pseudo_class_selector_colon, ':'),
      $.class_name,
    ),

    // Rule sets

    rule_set: $ => seq(
      $.selectors,
      $.block,
    ),

    selectors: $ => sep1(',', $._selector),

    block: $ => seq(
      '{',
      repeat($._block_item),
      optional(choice(
        alias($.last_declaration, $.declaration),
        // A last at-rule may end at the closing brace: `{ @apply relative }`.
        alias($.last_postcss_statement, $.postcss_statement),
      )),
      '}',
    ),

    _block_item: $ => choice(
      $.declaration,
      $.rule_set,
      $.import_statement,
      $.media_statement,
      $.charset_statement,
      $.namespace_statement,
      $.keyframes_statement,
      $.supports_statement,
      $.scope_statement,
      $.container_statement,
      $.function_statement,
      $.postcss_statement,
      $.at_rule,
      // An empty declaration: `a { color: red;; }`.
      ';',
    ),

    // Selectors

    _selector: $ => choice(
      $.universal_selector,
      alias($.identifier, $.tag_name),
      // A type selector with escapes: `ng\:form`.
      alias($._escaped_name, $.tag_name),
      $.class_selector,
      alias('&', $.nesting_selector),
      $.nesting_selector,
      $.pseudo_class_selector,
      $.pseudo_element_selector,
      $.id_selector,
      $.attribute_selector,
      $.string_value,
      $.child_selector,
      $.descendant_selector,
      $.sibling_selector,
      $.adjacent_sibling_selector,
      $.namespace_selector,
    ),

    // `&` may also end a compound selector: `div&`, `.a&` (CSS Nesting; `&div` is invalid). Alone,
    // it stays a leaf, as upstream.
    nesting_selector: $ => prec(1, seq($._selector, '&')),

    universal_selector: _ => '*',

    class_selector: $ => prec(1, seq(
      optional($._selector),
      '.',
      $.class_name,
    )),

    // A simple selector binds tighter than a combinator: `a b:hover` is `a` and `b:hover`.
    pseudo_class_selector: $ => prec(1, seq(
      optional($._selector),
      alias($._pseudo_class_selector_colon, ':'),
      choice(
        // Either a specific pseudo-class that can only accept a selector…
        seq(
          alias(
            // `global` / `local`: CSS Modules scoping (`:global(body:not(.dark))`).
            choice('has', 'not', 'is', 'where', 'host', 'host-context', $._css_modules_scope),
            $.class_name,
          ),
          alias($.pseudo_class_with_selector_arguments, $.arguments),
        ),

        // …or an `nth-child` or `nth-last-child` selector (which can
        // optionally accept a selector)…
        $._nth_child_pseudo_class_selector,

        // …or any other pseudo-class (for which we'll allow a more diverse set
        // of arguments).
        seq(
          $.class_name,
          optional(alias($.pseudo_class_arguments, $.arguments)),
        ),

        // …or a standalone `host` pseudo-class (as `:host` doesn't require arguments), and
        // CSS Modules' `:global` / `:local` before a selector (`:global .dark a`).
        alias(choice('host', $._css_modules_scope), $.class_name),
      ),
    )),

    // Kept as an `identifier` inside `class_name`, as any other named pseudo-class.
    _css_modules_scope: $ => alias(choice('global', 'local'), $.identifier),

    // Only `nth-child`/`nth-last-child`, not `nth-of-type`/`nth-last-of-type`,
    // allows an optional filtering selector as a parameter.
    _nth_child_pseudo_class_selector: $ => seq(
      alias(
        choice('nth-child', 'nth-last-child'),
        $.class_name,
      ),
      alias($.pseudo_class_nth_child_arguments, $.arguments),
    ),

    pseudo_element_selector: $ => prec(1, seq(
      optional($._selector),
      '::',
      choice(
        // `::slotted()` and `::cue()` take a selector, as `:not()` does: `::slotted(a:not(.b))`.
        seq(alias('slotted', $.tag_name), alias($.pseudo_class_with_selector_arguments, $.arguments)),
        seq(alias('cue', $.tag_name), optional(alias($.pseudo_class_with_selector_arguments, $.arguments))),
        seq(
          alias($.identifier, $.tag_name),
          optional(alias($.pseudo_element_arguments, $.arguments)),
        ),
      ),
    )),

    id_selector: $ => prec(1, seq(
      optional($._selector),
      '#',
      alias(choice($.identifier, $._escaped_name), $.id_name),
    )),

    attribute_selector: $ => prec(1, seq(
      optional($._selector),
      token(prec(1, '[')),
      alias(choice($.identifier, $.namespace_selector, $._escaped_name), $.attribute_name),
      optional(seq(
        choice('=', '~=', '^=', '|=', '*=', '$='),
        $._value,
        optional($.attribute_modifier),
      )),
      ']',
    )),

    // A name with escape sequences: `[ng\:cloak]`.
    _escaped_name: $ => seq(
      optional($.identifier),
      $.escape_sequence,
      repeat(choice(
        alias(token.immediate(/([a-zA-Z0-9-_]|[^\x00-\x7F])+/), $.identifier),
        $.escape_sequence,
      )),
    ),

    // Case-sensitivity modifier: `[type="a" i]`, `[type="a" s]`.
    attribute_modifier: _ => /[iIsS]/,

    child_selector: $ => prec.left(seq(optional($._selector), '>', $._selector)),

    descendant_selector: $ => prec.left(seq($._selector, $._descendant_operator, $._selector)),

    sibling_selector: $ => prec.left(seq(optional($._selector), '~', $._selector)),

    adjacent_sibling_selector: $ => prec.left(seq(optional($._selector), '+', $._selector)),

    // Binds tighter than any combinator or simple selector: `a ns|b.c` is `a` and `(ns|b).c`.
    namespace_selector: $ => prec.left(2, seq(optional($._selector), '|', $._selector)),

    pseudo_class_arguments: $ => seq(
      token.immediate('('),
      sep(',', choice($._selector, repeat1($._value))),
      ')',
    ),

    pseudo_class_with_selector_arguments: $ => seq(
      token.immediate('('),
      sep(',', $._selector),
      ')',
    ),

    pseudo_class_nth_child_arguments: $ => prec(-1, seq(
      token.immediate('('),
      choice(
        alias('even', $.plain_value),
        alias('odd', $.plain_value),
        $.integer_value,
        alias($._nth_functional_notation, $.plain_value),
      ),
      optional(
        seq(
          'of',
          sep1(',', $._selector),
        ),
      ),
      ')',
    )),

    // An+B notation for `nth-child`/`nth-last-child`.
    _nth_functional_notation: _ => /-?(\d)*n\s*([+-]\s*\d+)?/,

    pseudo_element_arguments: $ => seq(
      token.immediate('('),
      sep(',', choice($._selector, repeat1($._value))),
      ')',
    ),

    // Declarations

    declaration: $ => seq(
      $._property_name,
      choice(':', alias($._ambiguous_colon, ':')),
      // The value may be empty, as custom properties allow: `--empty:;`, `--x: ;`.
      optional(valueList($, ',')),
      optional($.important),
      ';',
    ),

    last_declaration: $ => prec(1, seq(
      $._property_name,
      choice(':', alias($._ambiguous_colon, ':')),
      optional(valueList($, ',')),
      optional($.important),
    )),

    _property_name: $ => choice(
      alias($.identifier, $.property_name),
      // Legacy IE hacks: `*zoom: 1`, `*display: inline`, `#zoom: 1`.
      alias($._star_hack_property_name, $.property_name),
      alias($._hash_hack_property_name, $.property_name),
      // Escapes: `wid\th: 6px`.
      alias($._escaped_name, $.property_name),
    ),

    _star_hack_property_name: _ => /\*[a-zA-Z_-][a-zA-Z0-9_-]*/,

    // `!important`, also with whitespace after the `!` and in any letter case.
    important: _ => token(prec(1, seq('!', /\s*/, /[iI][mM][pP][oO][rR][tT][aA][nN][tT]/))),

    // Media queries

    _query: $ => choice(
      alias($.identifier, $.keyword_query),
      alias($._dotted_identifier, $.keyword_query),
      $.feature_query,
      $.function_query,
      $.binary_query,
      $.unary_query,
      $.selector_query,
      $.parenthesized_query,
    ),

    feature_query: $ => seq(
      '(',
      choice(
        seq(
          alias($.identifier, $.feature_name),
          ':',
          valueList($, ','),
        ),
        // Range syntax: `(width >= 600px)`, `(400px <= width <= 700px)`.
        seq(
          alias($.identifier, $.feature_name),
          $._range_operator,
          $._range_value,
        ),
        seq(
          choice($.integer_value, $.float_value),
          $._range_operator,
          alias($.identifier, $.feature_name),
          optional(seq($._range_operator, $._range_value)),
        ),
      ),
      ')',
    ),

    _range_operator: _ => choice('<', '>', '<=', '>=', '='),

    // Fork addition (fork.23): a value compared in a range, also a `<ratio>` (`aspect-ratio > 16/9`).
    _range_value: $ => seq($._value, optional(seq($._slash, $._value))),

    // Functional conditions: `style(--theme: dark)`, `supports(display: grid)`,
    // `layer(base)`, `font-tech(color-COLRv1)`, `scroll-state(stuck: top)`.
    function_query: $ => seq(
      alias($.identifier, $.function_name),
      token.immediate('('),
      choice(
        seq(
          alias($.identifier, $.feature_name),
          ':',
          valueList($),
          ')',
        ),
        // A range test without parentheses: `media(width >= 600px)`.
        seq(
          alias($.identifier, $.feature_name),
          $._range_operator,
          $._range_value,
          ')',
        ),
        seq(
          choice($.integer_value, $.float_value),
          $._range_operator,
          alias($.identifier, $.feature_name),
          optional(seq($._range_operator, $._range_value)),
          ')',
        ),
        // A bare keyword argument yields to `call_expression` where both are
        // possible, so `@apply foo(bar);` keeps parsing as a `postcss_statement`.
        prec(-2, seq(alias($.identifier, $.keyword_query), ')')),
        // A string argument: `@source inline("…")`.
        prec(-2, seq($.string_value, ')')),
        // No argument: `@-moz-document url-prefix() { ... }` (yields to
        // `call_expression` like a bare keyword argument).
        prec(-2, ')'),
        seq(
          choice(
            alias($._dotted_identifier, $.keyword_query),
            $.feature_query,
            $.function_query,
            $.binary_query,
            $.unary_query,
            $.selector_query,
            $.parenthesized_query,
          ),
          ')',
        ),
      ),
    ),

    // Dotted names such as cascade sub-layers: `@layer components.buttons`.

    _dotted_identifier: _ => /(--|-?([a-zA-Z_]|[^\x00-\x7F]))([a-zA-Z0-9-_]|[^\x00-\x7F])*(\.(--|-?([a-zA-Z_]|[^\x00-\x7F]))([a-zA-Z0-9-_]|[^\x00-\x7F])*)+/,

    parenthesized_query: $ => seq(
      '(',
      $._query,
      ')',
    ),

    binary_query: $ => prec.left(seq(
      $._query,
      choice('and', 'or'),
      $._query,
    )),

    // `not` and `only` cover the whole query: `not screen and (color)` is
    // `not (screen and (color))` (Media Queries 4, `<media-query>`).
    unary_query: $ => prec(-1, seq(
      choice('not', 'only'),
      $._query,
    )),

    selector_query: $ => seq(
      'selector',
      '(',
      $._selector,
      ')',
    ),

    // Property Values

    _value: $ => prec(-1, choice(
      ...valueTerms($),
      $.binary_expression,
      $.parenthesized_value,
    )),

    // Fork addition (fork.23): a value inside a math function, where `/` divides (CSS Values 4,
    // "Mathematical Expressions"): `calc(100% / 3)`, `clamp(1rem, 2vw / 3, 3rem)`, also in
    // parentheses there (`calc((100% - 1em) / 2)`). A call to another function reads its own
    // arguments: in `rgb(calc(255 / 2) 0 0 / .5)` the first `/` divides, the second separates.
    _math_value: $ => prec(-1, choice(
      ...valueTerms($),
      alias($._math_binary_expression, $.binary_expression),
      alias($._math_parenthesized_value, $.parenthesized_value),
    )),

    parenthesized_value: $ => seq(
      '(',
      // A list, as custom properties allow: `--rgb: (255, 0, 0)`.
      valueList($, ','),
      ')',
    ),

    _math_parenthesized_value: $ => seq(
      '(',
      $._math_value,
      repeat(seq(optional(','), $._math_value)),
      ')',
    ),

    color_value: _ => seq('#', token.immediate(/[0-9a-fA-F]{3,8}/)),

    // The content is above a comment, which may not start inside a string: `content: "/* "`.
    string_value: $ => choice(
      seq(
        '\'',
        repeat(choice(
          alias(token.immediate(prec(1, /[^\\'\n]+/)), $.string_content),
          $.escape_sequence,
        )),
        '\'',
      ),
      seq(
        '"',
        repeat(choice(
          alias(token.immediate(prec(1, /[^\\"\n]+/)), $.string_content),
          $.escape_sequence,
        )),
        '"',
      ),
    ),

    escape_sequence: _ => token(seq(
      '\\',
      choice(
        /[0-9a-fA-F]{1,6}\s?/,
        /[^0-9a-fA-F\n\r]/,
        /\r?\n|\r/, // line continuation inside a string
      ),
    )),

    integer_value: $ => seq(
      token(seq(
        optional(choice('+', '-')),
        /\d+/,
      )),
      optional($.unit),
    ),

    float_value: $ => seq(
      token(seq(
        optional(choice('+', '-')),
        /\d*/,
        choice(
          seq('.', /\d+/),
          seq(/[eE]/, optional('-'), /\d+/),
          seq('.', /\d+/, /[eE]/, optional('-'), /\d+/),
        ),
      )),
      optional($.unit),
    ),

    // A line-name list may hold several names: `[main-end aside-start]`.
    grid_value: $ => seq(
      '[',
      sep1(',', repeat1($._value)),
      ']',
    ),

    call_expression: $ => choice(
      seq(
        alias($.identifier, $.function_name),
        $.arguments,
      ),
      // Fork addition (fork.23): a math function, whose arguments divide with `/`.
      seq(
        alias($._math_function_name, $.function_name),
        alias($._math_arguments, $.arguments),
      ),
      // `url(...)`: an unquoted URL is one `plain_value` (`url(../img/a.png)`).
      seq(
        alias($._url_name, $.function_name),
        alias($._url_arguments, $.arguments),
      ),
      // Legacy IE `expression(...)`: the script is one `plain_value`.
      seq(
        alias($._expression_name, $.function_name),
        alias($._expression_arguments, $.arguments),
      ),
      // Legacy IE filters: `progid:DXImageTransform.Microsoft.gradient(...)`.
      seq(
        alias($._progid_name, $.function_name),
        $.arguments,
      ),
    ),

    // CSS Values 5 `if()`: `if(media(width >= 600px): 1px; supports(display: grid): 2px;
    // style(--x: y): 3px; else: 4px)`. Each condition reuses the query nodes (`function_query`
    // for `media()`/`supports()`/`style()`, `binary_query`, `unary_query`, `parenthesized_query`;
    // `else` is a `keyword_query`).
    if_expression: $ => seq(
      alias($._if_name, $.function_name),
      token.immediate('('),
      sep1(';', $.if_branch),
      optional(';'),
      ')',
    ),

    if_branch: $ => seq(
      field('condition', $._query),
      ':',
      optional(seq(
        field('value', $._value),
        repeat(seq(optional(choice(',', $._slash)), field('value', $._value))),
        optional(','),
      )),
    ),

    _url_arguments: $ => seq(
      token.immediate('('),
      optional(choice(
        seq($.string_value, repeat($._value)),
        alias($._unquoted_url, $.plain_value),
      )),
      ')',
    ),

    _expression_arguments: $ => seq(
      token.immediate('('),
      optional(alias($._expression_body, $.plain_value)),
      ')',
    ),

    // Division inside a math function, a separator of values elsewhere (fork.23). A line comment
    // wins over it (`10px // note`); it shares the comment's precedence, which loses to a token that
    // may contain `//` (`url("//cdn")`). Fork change (fork.23): a `/` before a call (`175/var(--a)`)
    // needs no token of the scanner since a `plain_value` cannot start with `/`.
    _slash: _ => alias(token(prec(-1, '/')), '/'),


    _progid_name: _ => token(prec(1, /[pP][rR][oO][gG][iI][dD]:\s*[a-zA-Z0-9_.]+/)),

    // `*` and `/` bind tighter than `+` and `-`: `1px + 2px * 3` is `1px + (2px * 3)`.
    // Fork change (fork.23): `/` divides only inside a math function (`_math_binary_expression`).
    binary_expression: $ => choice(
      prec.left(PREC.additive, seq($._value, choice('+', '-'), $._value)),
      prec.left(PREC.multiplicative, seq($._value, '*', $._value)),
    ),

    _math_binary_expression: $ => choice(
      prec.left(PREC.additive, seq($._math_value, choice('+', '-'), $._math_value)),
      prec.left(PREC.multiplicative, seq($._math_value, choice('*', $._slash), $._math_value)),
    ),

    arguments: $ => seq(
      token.immediate('('),
      // Arguments may be empty (`var(--x,)`); `=` appears in legacy IE filter
      // arguments (`alpha(opacity = 50)`).
      optional($._argument),
      repeat(seq(choice(',', ';'), optional($._argument))),
      ')',
    ),

    // A data type in `type()` and the `%` unit in `attr()`: `attr(data-size type(<length>), 0px)`,
    // `type(<number>+)`, `attr(data-left %)`.
    // Fork change (fork.23): a `/` separates values here (`rgb(0 0 0 / 50%)`).
    _argument: $ => repeat1(choice($._value, '=', alias($._syntax_component, $.plain_value), $._slash)),

    // Fork addition (fork.23): the arguments of a math function.
    _math_arguments: $ => seq(
      token.immediate('('),
      optional($._math_argument),
      repeat(seq(choice(',', ';'), optional($._math_argument))),
      ')',
    ),

    _math_argument: $ => repeat1(choice($._math_value, '=', alias($._syntax_component, $.plain_value))),

    _syntax_component: _ => /<[a-zA-Z][a-zA-Z0-9-]*>[+#]?|%/,

    class_name: $ => seq(
      choice($.identifier, $.escape_sequence),
      repeat(choice(
        alias(/([a-zA-Z0-9-_]|[^\x00-\x7F])+/, $.identifier),
        $.escape_sequence,
      )),
    ),

    identifier: _ => /(--|-?([a-zA-Z_]|[^\x00-\x7F]))([a-zA-Z0-9-_]|[^\x00-\x7F])*/,

    at_keyword: _ => /@[a-zA-Z-_]+/,

    js_comment: _ => token(prec(-1, seq('//', /.*/))),

    comment: _ => token(seq(
      '/*',
      /[^*]*\*+([^/*][^*]*\*+)*/,
      '/',
    )),

    // A value never starts with a slash: `12px/normal` is `12px`, `/`, `normal`.
    plain_value: _ => token(seq(
      choice(
        seq(
          repeat(/[-_]/),
          /[a-zA-Z]/,
        ),
        // An escape: `\.SFNSDisplay-Regular`, or the legacy IE hacks `1px \9`
        // and `0 \0/`.
        /\\[^\r\n]/,
        '\\0/',
      ),
      repeat(choice(
        /[^/\s,;!{}()\[\]'"]/, // Not a slash, a quote or a delimiter character
        /\/[^\*\s,;!{}()\[\]'"]/, // Slash not followed by a '*' (which would be a comment)
        /\\[^\r\n]/, // An escape, also of a space: `Font Awesome\ 5`
      )),
    )),

    important_value: _ => token(seq(
      '!',
      /[a-zA-Z]/,
      repeat(/[a-zA-Z0-9-_]/),
    )),
  },
});

/**
 * Creates a rule to optionally match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} separator
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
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
 * @returns {SeqRule}
 */
function sep1(separator, rule) {
  return seq(rule, repeat(seq(separator, rule)));
}
