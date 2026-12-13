/**
 * @file Rust grammar for tree-sitter
 * @author Maxim Sokolov <maxim0xff@gmail.com>
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// https://doc.rust-lang.org/reference/expressions.html#expression-precedence
const PREC = {
  call: 15,
  field: 14,
  try: 13,
  unary: 12,
  cast: 11,
  multiplicative: 10,
  additive: 9,
  shift: 8,
  bitand: 7,
  bitxor: 6,
  bitor: 5,
  comparative: 4,
  and: 3,
  or: 2,
  range: 1,
  assign: 0,
  closure: -1,
};

const numericTypes = [
  'u8',
  'i8',
  'u16',
  'i16',
  'u32',
  'i32',
  'u64',
  'i64',
  'u128',
  'i128',
  'isize',
  'usize',
  'f32',
  'f64',
];

// https://doc.rust-lang.org/reference/tokens.html#punctuation
const TOKEN_TREE_NON_SPECIAL_PUNCTUATION = [
  '+', '-', '*', '/', '%', '^', '!', '&', '|', '&&', '||', '<<',
  '>>', '+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=', '<<=',
  '>>=', '=', '==', '!=', '>', '<', '>=', '<=', '@', '_', '.',
  '..', '...', '..=', ',', ';', ':', '::', '->', '=>', '#', '?',
  // `~` is still a token of the Rust lexer, so macros may use it.
  '~',
];

const primitiveTypes = numericTypes.concat(['bool', 'str', 'char']);

module.exports = grammar({
  name: 'rust',

  extras: $ => [
    // Rust's whitespace (Pattern_White_Space): ASCII whitespace, NEL, the LRM/RLM marks and the
    // line/paragraph separators.
    /[\s\u0085\u200E\u200F\u2028\u2029]/,
    $.line_comment,
    $.block_comment,
  ],

  externals: $ => [
    $.string_content,
    $.string_close,
    $._raw_string_literal_start,
    $.raw_string_literal_content,
    $._raw_string_literal_end,
    $.float_literal,
    $._outer_block_doc_comment_marker,
    $._inner_block_doc_comment_marker,
    $._block_comment_content,
    $._line_doc_content,
    $._frontmatter_start,
    $.frontmatter_info_string,
    $.frontmatter_content,
    $._frontmatter_end,
    $._error_sentinel,
  ],

  supertypes: $ => [
    $._expression,
    $._type,
    $._literal,
    $._literal_pattern,
    $._declaration_statement,
    $._pattern,
  ],

  inline: $ => [
    $._path,
    $._type_identifier,
    $._tokens,
    $._field_identifier,
    $._non_special_token,
    $._declaration_statement,
    $._reserved_identifier,
    $._expression_ending_with_block,
    $._macro_name,
  ],

  conflicts: $ => [
    // Local ambiguity due to anonymous types:
    // See https://internals.rust-lang.org/t/pre-rfc-deprecating-anonymous-parameters/3710
    [$._type, $._pattern],
    [$.unit_type, $.tuple_pattern],
    [$.scoped_identifier, $.scoped_type_identifier],
    [$.parameters, $._pattern],
    [$.parameters, $.tuple_struct_pattern],
    [$.array_expression],
    [$.visibility_modifier],
    [$.visibility_modifier, $.scoped_identifier, $.scoped_type_identifier],
    [$.foreign_mod_item, $.function_modifiers],
    [$.range_expression],
    [$.break_expression],
    // Modifiers that also start a function: `default const C` / `default const fn`,
    // `const async || {}` / `const async fn`, `default unsafe impl` / `default unsafe fn`.
    [$._const_keyword, $.function_modifiers],
    [$._closure_qualifiers, $.function_modifiers],
    [$._impl_qualifiers, $.function_modifiers],
    // `const unsafe impl` / `const unsafe trait` / `const unsafe fn`.
    [$.function_modifiers, $._impl_qualifiers, $._trait_head],
    [$.function_modifiers, $._trait_head],
  ],

  word: $ => $.identifier,

  rules: {
    source_file: $ => seq(
      optional($.shebang),
      optional($.frontmatter),
      repeat($._statement),
    ),

    _statement: $ => choice(
      $.expression_statement,
      $._declaration_statement,
    ),

    empty_statement: _ => ';',

    expression_statement: $ => choice(
      seq($._expression, ';'),
      prec(1, $._expression_ending_with_block),
      prec(1, seq(alias($._braced_macro_invocation, $.macro_invocation), ';')),
    ),

    _declaration_statement: $ => choice(
      $.const_item,
      $.macro_invocation,
      alias($._braced_macro_invocation, $.macro_invocation),
      $.macro_definition,
      $.empty_statement,
      $.attribute_item,
      $.inner_attribute_item,
      $.mod_item,
      $.foreign_mod_item,
      $.struct_item,
      $.union_item,
      $.enum_item,
      $.type_item,
      $.function_item,
      $.function_signature_item,
      $.impl_item,
      $.trait_item,
      $.trait_alias_item,
      $.associated_type,
      $.let_declaration,
      $.use_declaration,
      $.extern_crate_declaration,
      $.static_item,
    ),

    // Section - Macro definitions

    macro_definition: $ => {
      // Rules end with `;` in `macro_rules!` and with `,` in a `macro` item.
      const rules = seq(
        repeat(seq($.macro_rule, choice(';', ','))),
        optional($.macro_rule),
      );

      return choice(
        seq(
          // Generated code may separate the two tokens: `macro_rules ! name {`.
          choice('macro_rules!', seq('macro_rules', '!')),
          field('name', choice(
            $.identifier,
            $._reserved_identifier,
          )),
          choice(
            seq('(', rules, ')', ';'),
            seq('[', rules, ']', ';'),
            seq('{', rules, '}'),
          ),
        ),
        // A `macro` item (declarative macros 2.0, unstable `decl_macro`): `macro m($e:expr) { ... }`
        // is a single rule; `macro m { (...) => { ... }, ... }` separates its rules with commas.
        seq(
          optional($.visibility_modifier),
          'macro',
          field('name', choice(
            $.identifier,
            $._reserved_identifier,
          )),
          choice(
            alias($._single_macro_rule, $.macro_rule),
            seq('{', rules, '}'),
          ),
        ),
      );
    },

    macro_rule: $ => seq(
      field('left', $.token_tree_pattern),
      '=>',
      field('right', $.token_tree),
    ),

    // The one rule of `macro m($e:expr) { ... }`: parenthesized parameters, then the body.
    _single_macro_rule: $ => seq(
      field('left', alias($._parenthesized_token_tree_pattern, $.token_tree_pattern)),
      field('right', $.token_tree),
    ),

    _token_pattern: $ => choice(
      $.token_tree_pattern,
      $.token_repetition_pattern,
      $.token_binding_pattern,
      $.metavariable,
      $._non_special_token,
      // A `$` that starts no metavariable or repetition, e.g. `[$] => ...`.
      prec(-1, '$'),
    ),

    token_tree_pattern: $ => choice(
      $._parenthesized_token_tree_pattern,
      seq('[', repeat($._token_pattern), ']'),
      seq('{', repeat($._token_pattern), '}'),
    ),

    _parenthesized_token_tree_pattern: $ => seq('(', repeat($._token_pattern), ')'),

    token_binding_pattern: $ => prec(1, seq(
      field('name', $.metavariable),
      ':',
      field('type', $.fragment_specifier),
    )),

    token_repetition_pattern: $ => seq(
      '$', '(', repeat($._token_pattern), ')', optional(/[^+*?]+/), choice('+', '*', '?'),
    ),

    fragment_specifier: _ => choice(
      'block', 'expr', 'expr_2021', 'ident', 'item', 'lifetime', 'literal', 'meta', 'pat',
      'pat_param', 'path', 'stmt', 'tt', 'ty', 'vis',
    ),

    _tokens: $ => choice(
      $.token_tree,
      $.token_repetition,
      $.metavariable,
      $._non_special_token,
      // A `$` that starts no metavariable or repetition, e.g. `$ crate`.
      prec(-1, '$'),
    ),

    token_tree: $ => choice(
      seq('(', repeat($._tokens), ')'),
      seq('[', repeat($._tokens), ']'),
      seq('{', repeat($._tokens), '}'),
    ),

    token_repetition: $ => seq(
      '$', '(', repeat($._tokens), ')', optional(/[^+*?]+/), choice('+', '*', '?'),
    ),

    // Matches non-delimiter tokens common to both macro invocations and
    // definitions. This is everything except $ and metavariables (which begin
    // with $).
    _non_special_token: $ => choice(
      $._literal, $.identifier, $.mutable_specifier, $.self, $.super, $.crate,
      alias(choice(...primitiveTypes), $.primitive_type),
      prec.right(repeat1(choice(...TOKEN_TREE_NON_SPECIAL_PUNCTUATION))),
      '\'',
      'as', 'async', 'await', 'break', 'const', 'continue', 'default', 'enum', 'fn', 'for', 'gen',
      'if', 'impl', 'let', 'loop', 'match', 'mod', 'pub', 'return', 'static', 'struct', 'trait',
      'type', 'union', 'unsafe', 'use', 'where', 'while',
    ),

    // Section - Declarations

    attribute_item: $ => seq(
      '#',
      '[',
      $.attribute,
      ']',
    ),

    inner_attribute_item: $ => seq(
      '#',
      '!',
      '[',
      $.attribute,
      ']',
    ),

    attribute: $ => seq(
      $._path,
      optional(choice(
        seq('=', field('value', $._expression)),
        field('arguments', alias($.delim_token_tree, $.token_tree)),
      )),
    ),

    mod_item: $ => seq(
      optional($.visibility_modifier),
      'mod',
      field('name', $.identifier),
      choice(
        ';',
        field('body', $.declaration_list),
      ),
    ),

    foreign_mod_item: $ => seq(
      optional('unsafe'),
      $.extern_modifier,
      choice(
        ';',
        field('body', $.declaration_list),
      ),
    ),

    declaration_list: $ => seq(
      '{',
      repeat($._declaration_statement),
      '}',
    ),

    struct_item: $ => seq(
      optional($.visibility_modifier),
      'struct',
      field('name', $._type_identifier),
      optional($._item_type_parameters),
      choice(
        seq(
          optional($.where_clause),
          field('body', $.field_declaration_list),
        ),
        seq(
          field('body', $.ordered_field_declaration_list),
          optional($.where_clause),
          ';',
        ),
        seq(optional($.where_clause), ';'),
      ),
    ),

    union_item: $ => seq(
      optional($.visibility_modifier),
      'union',
      field('name', $._type_identifier),
      optional($._item_type_parameters),
      optional($.where_clause),
      field('body', $.field_declaration_list),
    ),

    enum_item: $ => seq(
      optional($.visibility_modifier),
      'enum',
      field('name', $._type_identifier),
      optional($._item_type_parameters),
      optional($.where_clause),
      field('body', $.enum_variant_list),
    ),

    enum_variant_list: $ => seq(
      '{',
      sepBy(',', seq(repeat($.attribute_item), $.enum_variant)),
      optional(','),
      '}',
    ),

    enum_variant: $ => seq(
      optional($.visibility_modifier),
      field('name', $.identifier),
      field('body', optional(choice(
        $.field_declaration_list,
        $.ordered_field_declaration_list,
      ))),
      optional(seq(
        '=',
        field('value', $._expression),
      )),
    ),

    field_declaration_list: $ => seq(
      '{',
      sepBy(',', seq(repeat($.attribute_item), $.field_declaration)),
      optional(','),
      '}',
    ),

    field_declaration: $ => seq(
      optional($.visibility_modifier),
      field('name', $._field_identifier),
      ':',
      field('type', $._type),
      // `a: u8 = 1` (unstable `default_field_values`).
      optional(seq('=', field('default_value', $._expression))),
    ),

    ordered_field_declaration_list: $ => seq(
      '(',
      sepBy(',', seq(
        repeat($.attribute_item),
        optional($.visibility_modifier),
        field('type', $._type),
      )),
      optional(','),
      ')',
    ),

    extern_crate_declaration: $ => seq(
      optional($.visibility_modifier),
      'extern',
      $.crate,
      field('name', $.identifier),
      optional(seq(
        'as',
        field('alias', $.identifier),
      )),
      ';',
    ),

    // `const`; `default const` in a specializing impl (unstable `specialization`).
    _const_keyword: _ => choice('const', seq('default', 'const')),

    const_item: $ => seq(
      optional($.visibility_modifier),
      $._const_keyword,
      $._const_name,
      ':',
      field('type', $._type),
      optional(
        seq(
          '=',
          field('value', $._expression),
        ),
      ),
      optional($.where_clause),
      ';',
    ),

    // `const C<T>: u32 = 0 where T: Tr;` (unstable `generic_const_items`).
    _const_name: $ => seq(field('name', $.identifier), optional($._item_type_parameters)),

    static_item: $ => seq(
      optional($.visibility_modifier),
      // Item safety qualifiers inside `unsafe extern` blocks (Rust 2024).
      optional(choice('safe', 'unsafe')),
      'static',

      // Not actual rust syntax, but made popular by the lazy_static crate.
      optional('ref'),

      optional($.mutable_specifier),
      field('name', $.identifier),
      ':',
      field('type', $._type),
      optional(seq(
        '=',
        field('value', $._expression),
      )),
      ';',
    ),

    // `trait A = B + C;` (unstable `trait_alias`).
    trait_alias_item: $ => seq(
      $._trait_head,
      '=',
      field('bounds', $._type),
      optional($.where_clause),
      ';',
    ),

    // `type`; `default type` in a specializing impl (unstable `specialization`).
    _type_keyword: _ => choice('type', seq('default', 'type')),

    type_item: $ => seq(
      $._type_head,
      '=',
      field('type', $._type),
      optional($.where_clause),
      ';',
    ),

    // Shared by `type_item` and `associated_type`; an associated type default may also have
    // bounds (`type Output: Clone = u8;`).
    _type_head: $ => seq(
      optional($.visibility_modifier),
      $._type_keyword,
      field('name', $._type_identifier),
      optional($._item_type_parameters),
      optional($._bounds),
      optional($.where_clause),
    ),

    function_item: $ => seq(
      optional($.visibility_modifier),
      optional($.function_modifiers),
      'fn',
      field('name', choice($.identifier, $.metavariable)),
      optional($._item_type_parameters),
      field('parameters', $.parameters),
      optional(seq('->', field('return_type', $._type))),
      optional($.where_clause),
      field('body', $.block),
    ),

    function_signature_item: $ => seq(
      optional($.visibility_modifier),
      optional($.function_modifiers),
      'fn',
      field('name', choice($.identifier, $.metavariable)),
      optional($._item_type_parameters),
      field('parameters', $.parameters),
      optional(seq('->', field('return_type', $._type))),
      optional($.where_clause),
      ';',
    ),

    function_modifiers: $ => repeat1(choice(
      'async',
      'default',
      // `final fn` in a trait (unstable `final_associated_functions`).
      'final',
      'const',
      'unsafe',
      // Item safety qualifier inside `unsafe extern` blocks (Rust 2024).
      'safe',
      $.extern_modifier,
    )),

    where_clause: $ => prec.right(seq(
      'where',
      optional(seq(
        sepBy1(',', $.where_predicate),
        optional(','),
      )),
    )),

    where_predicate: $ => seq(
      field('left', choice(
        $.lifetime,
        $._type,
        $.higher_ranked_trait_bound,
      )),
      field('bounds', choice($.trait_bounds, alias($._empty_trait_bounds, $.empty_trait_bounds))),
    ),

    impl_item: $ => seq(
      optional($._impl_qualifiers),
      'impl',
      optional($._item_type_parameters),
      optional($._impl_trait),
      field('type', $._type),
      optional($.where_clause),
      choice(field('body', $.declaration_list), ';'),
    ),

    // `unsafe impl`; `default impl`, `default unsafe impl` (unstable `specialization`);
    // `const impl`, `const unsafe impl` (unstable `const_trait_impl`).
    _impl_qualifiers: _ => choice(
      'unsafe',
      seq(choice('default', 'const'), optional('unsafe')),
    ),

    // `Trait for` in `impl Trait for Type`. A rule of its own, so that the rest of the impl is
    // parsed by the same states whichever form of trait (and of generic parameters) precedes it.
    _impl_trait: $ => prec(1, seq(
      // `impl const Trait for T` (unstable `const_trait_impl`).
      optional(choice('!', 'const')),
      field('trait', choice(
        $._type_identifier,
        $.scoped_type_identifier,
        $.generic_type,
      )),
      'for',
    )),

    trait_item: $ => seq(
      $._trait_head,
      optional($._bounds),
      optional($.where_clause),
      field('body', $.declaration_list),
    ),

    // The head shared by `trait_item` and `trait_alias_item`.
    _trait_head: $ => seq(
      optional($.visibility_modifier),
      // `impl(crate) trait` (unstable `impl_restriction`).
      optional($.impl_restriction),
      // `const trait`, `const unsafe trait` (unstable `const_trait_impl`).
      optional(choice('unsafe', seq('const', optional('unsafe')))),
      // `auto trait` (unstable `auto_traits`).
      optional('auto'),
      'trait',
      field('name', $._type_identifier),
      optional($._item_type_parameters),
    ),

    // `pub type T;` in an extern block is one too (foreign types, e.g. under wasm-bindgen).
    associated_type: $ => seq($._type_head, ';'),

    trait_bounds: $ => seq(
      ':',
      sepBy1('+', choice(
        $._type,
        seq($._bound_modifiers, $._type),
        $.lifetime,
        $.higher_ranked_trait_bound,
      )),
      // A trailing `+` (`T: Clone +`), only where no further bound follows.
      optional(prec(-1, '+')),
    ),

    // `T:` bounds by nothing. Where the bounds are optional it stays as a plain `:` token, without a
    // `bounds` field; a where predicate's required bounds hold it as `empty_trait_bounds`. Bounds
    // are read greedily, as in rustc: a `:` followed by anything that can start a bound begins
    // `trait_bounds`.
    _empty_trait_bounds: _ => prec(-1, ':'),

    _bounds: $ => choice(field('bounds', $.trait_bounds), $._empty_trait_bounds),

    higher_ranked_trait_bound: $ => seq(
      'for',
      field('type_parameters', choice(
        $.type_parameters,
        alias($._empty_type_parameters, $.empty_type_parameters),
      )),
      field('type', $._type),
    ),

    // Modifiers of a trait bound (unstable): `[const] Destruct`, `~const Default`, `const Clone`
    // (`const_trait_impl`), `async Fn()` (`async_trait_bounds`). Before `fn`, `const` and `async`
    // are the qualifiers of a function pointer type instead (`impl const fn()`).
    _bound_modifiers: _ => prec.right(-1, choice(
      seq(choice(seq('[', 'const', ']'), seq('~', 'const'), 'const'), optional('async')),
      'async',
    )),

    removed_trait_bound: $ => seq(
      '?',
      $._type,
    ),

    // `<>`: an empty generic parameter list (`struct S<>;`, `fn f<>() {}`, `for<> Fn()`). Where
    // the parameters are optional it stays as plain `<` `>` tokens, without a `type_parameters`
    // field; a bound's required parameters hold it as `empty_type_parameters`. Like
    // `type_parameters`, it belongs to the item or bound, not to a function type (`dyn for<> Fn()`).
    _empty_type_parameters: _ => prec(1, seq('<', '>')),

    _item_type_parameters: $ => choice(
      field('type_parameters', $.type_parameters),
      $._empty_type_parameters,
    ),

    type_parameters: $ => prec(1, seq(
      '<',
      sepBy1(',', seq(
        repeat($.attribute_item),
        choice(
          $.metavariable,
          $.type_parameter,
          $.lifetime_parameter,
          $.const_parameter,
        ),
      )),
      optional(','),
      '>',
    )),

    const_parameter: $ => seq(
      'const',
      field('name', $.identifier),
      ':',
      field('type', $._type),
      optional(
        seq(
          '=',
          field('value',
            choice(
              $.block,
              $.identifier,
              $._literal,
              $.negative_literal,
            ),
          ),
        ),
      ),
    ),

    type_parameter: $ => prec(1, seq(
      field('name', $._type_identifier),
      optional($._bounds),
      optional(
        seq(
          '=',
          field('default_type', $._type),
        ),
      ),
    )),

    lifetime_parameter: $ => prec(1, seq(
      field('name', $.lifetime),
      optional($._bounds),
    )),

    let_declaration: $ => seq(
      $._let_keyword,
      optional($.mutable_specifier),
      field('pattern', $._pattern),
      optional(seq(
        ':',
        field('type', $._type),
      )),
      optional(seq(
        '=',
        field('value', $._expression),
      )),
      optional(seq(
        'else',
        field('alternative', $.block),
      )),
      ';',
    ),

    // `let`, or `super let` (unstable `super_let`).
    _let_keyword: $ => seq(optional(alias($.super, 'super')), 'let'),

    use_declaration: $ => seq(
      optional($.visibility_modifier),
      'use',
      field('argument', $._use_clause),
      ';',
    ),

    _use_clause: $ => choice(
      $._path,
      $.use_as_clause,
      $.use_list,
      $.scoped_use_list,
      $.use_wildcard,
    ),

    scoped_use_list: $ => seq(
      field('path', optional($._path)),
      '::',
      field('list', $.use_list),
    ),

    use_list: $ => seq(
      '{',
      sepBy(',', choice(
        $._use_clause,
      )),
      optional(','),
      '}',
    ),

    use_as_clause: $ => seq(
      field('path', $._path),
      'as',
      field('alias', $.identifier),
    ),

    use_wildcard: $ => seq(
      optional(seq(optional($._path), '::')),
      '*',
    ),

    parameters: $ => seq(
      '(',
      sepBy(',', seq(
        repeat($.attribute_item),
        choice(
          $.parameter,
          $.self_parameter,
          $.variadic_parameter,
          '_',
          $._type,
        ))),
      optional(','),
      ')',
    ),

    self_parameter: $ => seq(
      optional('&'),
      optional($.lifetime),
      optional($.mutable_specifier),
      $.self,
    ),

    variadic_parameter: $ => seq(
      optional($.mutable_specifier),
      optional(seq(
        field('pattern', $._pattern),
        ':',
      )),
      '...',
    ),

    parameter: $ => seq(
      optional($.mutable_specifier),
      field('pattern', choice(
        $._pattern,
        $.self,
      )),
      ':',
      field('type', $._type),
    ),

    extern_modifier: $ => seq(
      'extern',
      optional(choice($.string_literal, $.raw_string_literal)),
    ),

    visibility_modifier: $ => choice(
      $.crate,
      seq(
        'pub',
        optional(seq(
          '(',
          choice(
            $.self,
            $.super,
            $.crate,
            seq('in', $._path),
          ),
          ')',
        )),
      ),
    ),

    // `impl(crate)`: where a trait may be implemented (unstable `impl_restriction`).
    impl_restriction: $ => seq(
      'impl',
      '(',
      choice(
        $.self,
        $.super,
        $.crate,
        seq('in', $._path),
      ),
      ')',
    ),

    // Section - Types

    _type: $ => choice(
      $.abstract_type,
      $.reference_type,
      $.metavariable,
      $.pointer_type,
      $.generic_type,
      $.scoped_type_identifier,
      $.tuple_type,
      $.unit_type,
      $.array_type,
      $.function_type,
      $._type_identifier,
      // A type named like a contextual keyword: `struct S { u: union }`, `impl default {}`.
      alias($._reserved_identifier, $.type_identifier),
      $.macro_invocation,
      $.never_type,
      $.dynamic_type,
      $.bounded_type,
      $.removed_trait_bound,
      alias(choice(...primitiveTypes), $.primitive_type),
    ),

    bracketed_type: $ => seq(
      '<',
      choice(
        $._type,
        $.qualified_type,
      ),
      '>',
    ),

    qualified_type: $ => seq(
      field('type', $._type),
      'as',
      field('alias', $._type),
    ),

    lifetime: $ => prec(1, seq('\'', $.identifier)),

    array_type: $ => seq(
      '[',
      field('element', $._type),
      optional(seq(
        ';',
        field('length', $._expression),
      )),
      ']',
    ),

    for_lifetimes: $ => seq(
      'for',
      '<',
      sepBy1(',', $.lifetime),
      optional(','),
      '>',
    ),

    // `for<> fn()`: no lifetimes, kept as plain tokens.
    _empty_for_lifetimes: _ => seq('for', '<', '>'),

    function_type: $ => seq(
      optional(choice($.for_lifetimes, $._empty_for_lifetimes)),
      prec(PREC.call, seq(
        choice(
          field('trait', choice(
            $._type_identifier,
            $.scoped_type_identifier,
          )),
          seq(
            optional($.function_modifiers),
            'fn',
          ),
        ),
        field('parameters', $.parameters),
      )),
      optional(seq('->', field('return_type', $._type))),
    ),

    tuple_type: $ => seq(
      '(',
      sepBy1(',', $._type),
      optional(','),
      ')',
    ),

    unit_type: _ => seq('(', ')'),

    generic_function: $ => prec(1, seq(
      field('function', choice(
        $.identifier,
        // `gen::<T>()`: a function named like a contextual keyword (`gen` before 2024).
        $._reserved_identifier,
        $.scoped_identifier,
        $.field_expression,
      )),
      '::',
      field('type_arguments', choice($.type_arguments, $.empty_type_arguments)),
    )),

    generic_type: $ => prec(1, seq(
      field('type', choice(
        $._type_identifier,
        $._reserved_identifier,
        $.scoped_type_identifier,
      )),
      field('type_arguments', choice($.type_arguments, $.empty_type_arguments)),
    )),

    generic_type_with_turbofish: $ => seq(
      field('type', choice(
        $._type_identifier,
        $.scoped_identifier,
      )),
      '::',
      field('type_arguments', choice($.type_arguments, $.empty_type_arguments)),
    ),

    bounded_type: $ => choice(
      prec.left(-1, seq(
        choice($.lifetime, $._type, $.use_bounds),
        '+',
        choice($.lifetime, $._type, $.use_bounds, seq($._bound_modifiers, $._type)),
      )),
      // A trailing `+` (`dyn Send +`), only where no further bound follows.
      prec(-2, seq(choice($.lifetime, $._type, $.use_bounds), '+')),
    ),

    use_bounds: $ => seq(
      'use',
      token(prec(1, '<')),
      sepBy(
        ',',
        choice(
          $.lifetime,
          $._type_identifier,
        ),
      ),
      optional(','),
      '>',
    ),

    type_arguments: $ => seq(
      token(prec(1, '<')),
      sepBy1(',', seq(
        choice(
          $._type,
          $.type_binding,
          $.lifetime,
          $._literal,
          // A negative literal const argument: `S<-1>`.
          $.negative_literal,
          $.block,
        ),
        optional(choice($.trait_bounds, $._empty_trait_bounds)),
      )),
      optional(','),
      '>',
    ),

    // `<>`: an empty list of generic arguments, e.g. `Vec<>`, `f::<>()`.
    empty_type_arguments: _ => seq(token(prec(1, '<')), '>'),

    type_binding: $ => seq(
      field('name', $._type_identifier),
      optional(choice(field('type_arguments', $.type_arguments), seq(token(prec(1, '<')), '>'))),
      '=',
      // `Tr<N = 3>` (unstable `associated_const_equality`).
      field('type', choice($._type, $._literal, $.negative_literal, $.block)),
    ),

    reference_type: $ => seq(
      '&',
      optional($.lifetime),
      optional($.mutable_specifier),
      field('type', $._type),
    ),

    pointer_type: $ => seq(
      '*',
      choice('const', $.mutable_specifier),
      field('type', $._type),
    ),

    never_type: _ => '!',

    abstract_type: $ => seq(
      'impl',
      optional(seq('for', choice($.type_parameters, $._empty_type_parameters))),
      optional($._bound_modifiers),
      field('trait', prec(1, choice(
        $._type_identifier,
        $.scoped_type_identifier,
        $.removed_trait_bound,
        $.generic_type,
        $.function_type,
        $.tuple_type,
        $.bounded_type,
      ))),
    ),

    dynamic_type: $ => seq(
      'dyn',
      field('trait', choice(
        $.higher_ranked_trait_bound,
        // `dyn 'a + Trait`: the bound list may start with a lifetime.
        $.lifetime,
        $._type_identifier,
        $.scoped_type_identifier,
        $.generic_type,
        $.function_type,
        $.tuple_type,
      )),
    ),

    mutable_specifier: _ => 'mut',

    // Section - Expressions

    _expression_except_range: $ => choice(
      $.unary_expression,
      $.reference_expression,
      $.try_expression,
      $.binary_expression,
      $.assignment_expression,
      $.compound_assignment_expr,
      $.type_cast_expression,
      $.call_expression,
      $.return_expression,
      $.become_expression,
      $.yield_expression,
      $.yeet_expression,
      $._literal,
      prec.left($.identifier),
      alias(choice(...primitiveTypes), $.identifier),
      prec.left($._reserved_identifier),
      // `_` in an expression is the left side of a destructuring assignment: `_ = f()`,
      // also as a closure body (`|x| _ = f(x)`).
      prec.left(alias('_', $.identifier)),
      $.self,
      $.scoped_identifier,
      $.generic_function,
      $.await_expression,
      $.field_expression,
      $.array_expression,
      $.tuple_expression,
      prec(1, $.macro_invocation),
      prec(1, alias($._try_macro_invocation, $.macro_invocation)),
      // 2015 edition: `try` was an identifier (`match try() {}`); `try {` stays a try block.
      prec.left(alias('try', $.identifier)),
      $.unit_expression,
      $.break_expression,
      $.continue_expression,
      $.index_expression,
      $.metavariable,
      $.closure_expression,
      $.parenthesized_expression,
      $.struct_expression,
      $._expression_ending_with_block,
    ),

    _expression: $ => choice(
      $._expression_except_range,
      $.range_expression,
    ),

    _expression_ending_with_block: $ => choice(
      $.unsafe_block,
      $.async_block,
      $.gen_block,
      $.try_block,
      $.block,
      $.if_expression,
      $.match_expression,
      $.while_expression,
      $.loop_expression,
      $.for_expression,
      $.const_block,
    ),

    macro_invocation: $ => seq(
      field('macro', $._macro_name),
      '!',
      alias($.delim_token_tree, $.token_tree),
    ),

    _macro_name: $ => choice(
      $.scoped_identifier,
      $.identifier,
      $._reserved_identifier,
      // A macro may be named like a primitive type, e.g. `str![...]`.
      alias(choice(...primitiveTypes), $.identifier),
    ),

    // `try!(e)` from 2015-edition code (`try` is a keyword since 2018, spelled `r#try!` there).
    // Only in expression position, so that a 2015 binding named `try` stays an identifier.
    _try_macro_invocation: $ => seq(
      field('macro', alias('try', $.identifier)),
      '!',
      alias($.delim_token_tree, $.token_tree),
    ),

    // A brace-delimited macro invocation that starts a statement is a whole statement, like a
    // block-like expression: `m! {} - 1` is the statement `m! {}` then `-1`, and `m! {} (a, b)`
    // is not a call. Only `.` and `?` continue it as an expression (`m! {}.len()`), as in rustc.
    _braced_macro_invocation: $ => seq(
      field('macro', $._macro_name),
      '!',
      alias($._braced_token_tree, $.token_tree),
    ),

    _braced_token_tree: $ => prec(1, seq('{', repeat($._delim_tokens), '}')),

    delim_token_tree: $ => choice(
      seq('(', repeat($._delim_tokens), ')'),
      seq('[', repeat($._delim_tokens), ']'),
      seq('{', repeat($._delim_tokens), '}'),
    ),

    _delim_tokens: $ => choice(
      $._non_delim_token,
      alias($.delim_token_tree, $.token_tree),
    ),

    // Should match any token other than a delimiter.
    _non_delim_token: $ => choice(
      $._non_special_token,
      '$',
    ),

    scoped_identifier: $ => seq(
      field('path', optional(choice(
        $._path,
        $.bracketed_type,
        alias($.generic_type_with_turbofish, $.generic_type),
      ))),
      '::',
      field('name', choice($.identifier, $.super)),
    ),

    scoped_type_identifier_in_expression_position: $ => prec(-2, seq(
      field('path', optional(choice(
        $._path,
        alias($.generic_type_with_turbofish, $.generic_type),
        // `<S as T>::A { x: 1 }` (unstable `more_qualified_paths`).
        $.bracketed_type,
      ))),
      '::',
      field('name', $._type_identifier),
    )),

    scoped_type_identifier: $ => seq(
      field('path', optional(choice(
        $._path,
        alias($.generic_type_with_turbofish, $.generic_type),
        $.bracketed_type,
        $.generic_type,
      ))),
      '::',
      field('name', $._type_identifier),
    ),

    range_expression: $ => choice(
      prec.left(PREC.range, seq($._expression, choice('..', '...', '..='), $._expression)),
      // `a..` (and `..`) is open only when no expression follows: `a..-b`, `a..*b`, `a..(b)` take the
      // operand (rustc parses the operand whenever the next token can begin an expression).
      // The open reading survives only where the operand cannot, e.g. `for i in 0.. {}`.
      prec.dynamic(-1, prec(PREC.range, seq($._expression, '..'))),
      prec.left(PREC.range, seq(choice('..', '..='), $._expression)),
      prec.dynamic(-1, prec(PREC.range, '..')),
    ),

    unary_expression: $ => prec(PREC.unary, seq(
      choice('-', '*', '!'),
      $._expression,
    )),

    try_expression: $ => prec(PREC.try, seq(
      $._expression,
      '?',
    )),

    reference_expression: $ => prec(PREC.unary, seq(
      '&',
      choice(
        seq('raw', choice('const', $.mutable_specifier)),
        optional($.mutable_specifier),
      ),
      field('value', $._expression),
    )),

    binary_expression: $ => {
      const table = [
        [PREC.and, '&&'],
        [PREC.or, '||'],
        [PREC.bitand, '&'],
        [PREC.bitor, '|'],
        [PREC.bitxor, '^'],
        [PREC.comparative, choice('==', '!=', '<', '<=', '>', '>=')],
        [PREC.shift, choice('<<', '>>')],
        [PREC.additive, choice('+', '-')],
        [PREC.multiplicative, choice('*', '/', '%')],
      ];

      // @ts-ignore
      return choice(...table.map(([precedence, operator]) => prec.left(precedence, seq(
        field('left', $._expression),
        // @ts-ignore
        field('operator', operator),
        field('right', $._expression),
      ))));
    },

    assignment_expression: $ => prec.right(PREC.assign, seq(
      field('left', $._expression),
      '=',
      field('right', $._expression),
    )),

    compound_assignment_expr: $ => prec.right(PREC.assign, seq(
      field('left', $._expression),
      field('operator', choice('+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=')),
      field('right', $._expression),
    )),

    type_cast_expression: $ => prec.left(PREC.cast, seq(
      field('value', $._expression),
      'as',
      field('type', choice(
        $._type,
        // Turbofish is also accepted in a type: `x as Box::<dyn Trait>`.
        alias($._generic_type_with_colons, $.generic_type),
      )),
    )),

    _generic_type_with_colons: $ => seq(
      field('type', choice(
        $._type_identifier,
        $.scoped_type_identifier,
      )),
      '::',
      field('type_arguments', choice($.type_arguments, $.empty_type_arguments)),
    ),

    // `become f()` (unstable `explicit_tail_calls`).
    become_expression: $ => prec.left(seq('become', $._expression)),

    return_expression: $ => choice(
      prec.left(seq('return', $._expression)),
      prec(-1, 'return'),
    ),

    yield_expression: $ => choice(
      prec.left(seq('yield', $._expression)),
      prec(-1, 'yield'),
    ),

    // `do yeet` (unstable `yeet_expr`).
    yeet_expression: $ => choice(
      prec.left(seq('do', 'yeet', $._expression)),
      prec(-1, seq('do', 'yeet')),
    ),

    call_expression: $ => prec(PREC.call, seq(
      field('function', $._expression_except_range),
      field('arguments', $.arguments),
    )),

    arguments: $ => seq(
      '(',
      sepBy(',', seq(repeat($.attribute_item), $._expression)),
      optional(','),
      ')',
    ),

    array_expression: $ => seq(
      '[',
      repeat($.attribute_item),
      choice(
        seq(
          $._expression,
          ';',
          field('length', $._expression),
        ),
        seq(
          sepBy(',', seq(repeat($.attribute_item), $._expression)),
          optional(','),
        ),
      ),
      ']',
    ),

    parenthesized_expression: $ => seq(
      '(',
      $._expression,
      ')',
    ),

    tuple_expression: $ => seq(
      '(',
      repeat($.attribute_item),
      seq($._expression, ','),
      // Any element may carry attributes, e.g. `(a, #[cfg(x)] b)`.
      repeat(seq(repeat($.attribute_item), $._expression, ',')),
      optional(seq(repeat($.attribute_item), $._expression)),
      ')',
    ),

    unit_expression: _ => seq('(', ')'),

    struct_expression: $ => seq(
      field('name', choice(
        $._type_identifier,
        alias($.scoped_type_identifier_in_expression_position, $.scoped_type_identifier),
        $.generic_type_with_turbofish,
      )),
      field('body', $.field_initializer_list),
    ),

    field_initializer_list: $ => seq(
      '{',
      sepBy(',', choice(
        $.shorthand_field_initializer,
        $.field_initializer,
        $.base_field_initializer,
        // `S { .. } = value` (destructuring assignment): a rest with no base.
        alias('..', $.remaining_field_pattern),
      )),
      optional(','),
      '}',
    ),

    shorthand_field_initializer: $ => seq(
      repeat($.attribute_item),
      $.identifier,
    ),

    field_initializer: $ => seq(
      repeat($.attribute_item),
      field('field', choice($._field_identifier, $.integer_literal)),
      ':',
      field('value', $._expression),
    ),

    base_field_initializer: $ => seq(
      '..',
      $._expression,
    ),

    if_expression: $ => prec.right(seq(
      'if',
      field('condition', $._condition),
      field('consequence', $.block),
      optional(field('alternative', $.else_clause)),
    )),

    let_condition: $ => seq(
      'let',
      field('pattern', $._pattern),
      '=',
      field('value', prec.left(PREC.and, $._expression)),
    ),

    _let_chain: $ => prec.left(PREC.and, choice(
      seq($._let_chain, '&&', $.let_condition),
      seq($._let_chain, '&&', $._expression),
      seq($.let_condition, '&&', $._expression),
      seq($.let_condition, '&&', $.let_condition),
      seq($._expression, '&&', $.let_condition),
    )),

    _condition: $ => choice(
      $._expression,
      $.let_condition,
      alias($._let_chain, $.let_chain),
    ),

    else_clause: $ => seq(
      'else',
      choice(
        $.block,
        $.if_expression,
      ),
    ),

    match_expression: $ => seq(
      'match',
      field('value', $._expression),
      field('body', $.match_block),
    ),

    match_block: $ => seq(
      '{',
      optional(seq(
        repeat($.match_arm),
        alias($.last_match_arm, $.match_arm),
      )),
      '}',
    ),

    match_arm: $ => prec.right(seq(
      repeat(choice($.attribute_item, $.inner_attribute_item)),
      field('pattern', $.match_pattern),
      '=>',
      choice(
        seq(field('value', $._expression), ','),
        field('value', prec(1, $._expression_ending_with_block)),
      ),
    )),

    last_match_arm: $ => seq(
      repeat(choice($.attribute_item, $.inner_attribute_item)),
      field('pattern', $.match_pattern),
      '=>',
      field('value', $._expression),
      optional(','),
    ),

    match_pattern: $ => seq(
      $._pattern,
      optional(seq('if', field('condition', $._condition))),
    ),

    while_expression: $ => seq(
      optional(seq($.label, ':')),
      'while',
      field('condition', $._condition),
      field('body', $.block),
    ),

    loop_expression: $ => seq(
      optional(seq($.label, ':')),
      'loop',
      field('body', $.block),
    ),

    for_expression: $ => seq(
      optional(seq($.label, ':')),
      'for',
      field('pattern', $._pattern),
      'in',
      field('value', $._expression),
      field('body', $.block),
    ),

    const_block: $ => seq(
      'const',
      field('body', $.block),
    ),

    closure_expression: $ => prec(PREC.closure, seq(
      // Attributes on the closure itself, e.g. `let g = #[coroutine] || {}` (unstable
      // `stmt_expr_attributes`). Where a statement, an argument or an element may carry them, they
      // stay there.
      repeat(prec(-1, $.attribute_item)),
      optional($._closure_qualifiers),
      field('parameters', $.closure_parameters),
      choice(
        seq(
          optional(seq('->', field('return_type', $._type))),
          field('body', $.block),
        ),
        field('body', choice($._expression, '_')),
      ),
    )),

    // What precedes a closure's parameters, in rustc's order: a `for<'a>` binder (unstable
    // `closure_lifetime_binder`), `const` (unstable `const_closures`), `static`, `async`, `move`.
    // A rule of its own, so that the rest of the closure is parsed by the same states.
    _closure_qualifiers: $ => choice(
      seq($.for_lifetimes, optional('const'), optional('static'), optional('async'), optional('move')),
      seq('const', optional('static'), optional('async'), optional('move')),
      seq('static', optional('async'), optional('move')),
      seq('async', optional('move')),
      'move',
    ),

    closure_parameters: $ => seq(
      '|',
      sepBy(',', seq(
        repeat($.attribute_item),
        choice(
          $._pattern,
          $.parameter,
        ),
      )),
      optional(','),
      '|',
    ),

    label: $ => seq('\'', $.identifier),

    // Fork change: like `return`, a `break` with no value has the lowest
    // precedence, so a token that can begin an expression starts its value
    // (`break (x)`, `break [1]`, `break -1`, `break |x| x`) instead of making
    // the bare `break` the callee or left operand of a postfix/binary operator.
    break_expression: $ => choice(
      prec.left(seq('break', optional($.label), $._expression)),
      // A `break` takes a value whenever an expression follows, except a block in a condition,
      // which is the body: `if break {}` (rustc's `NO_STRUCT_LITERAL` check). Both readings are
      // tried; the one without the value survives only where the value cannot.
      prec.dynamic(-1, seq('break', optional($.label))),
    ),

    continue_expression: $ => prec.left(seq('continue', optional($.label))),

    index_expression: $ => prec(PREC.call, seq($._expression, '[', $._expression, ']')),

    await_expression: $ => prec(PREC.field, seq(
      $._expression,
      '.',
      'await',
    )),

    field_expression: $ => prec(PREC.field, seq(
      field('value', $._expression),
      '.',
      field('field', choice(
        $._field_identifier,
        $.integer_literal,
      )),
    )),

    unsafe_block: $ => seq(
      'unsafe',
      $.block,
    ),

    async_block: $ => seq(
      'async',
      optional('move'),
      $.block,
    ),

    gen_block: $ => seq(
      'gen',
      optional('move'),
      $.block,
    ),

    try_block: $ => seq(
      'try',
      $.block,
    ),

    block: $ => seq(
      optional(seq($.label, ':')),
      '{',
      repeat($._statement),
      optional($._expression),
      '}',
    ),

    // Section - Patterns

    _pattern: $ => choice(
      $._literal_pattern,
      alias(choice(...primitiveTypes), $.identifier),
      $.identifier,
      $.scoped_identifier,
      $.generic_pattern,
      $.tuple_pattern,
      $.tuple_struct_pattern,
      $.struct_pattern,
      $._reserved_identifier,
      $.ref_pattern,
      $.slice_pattern,
      $.captured_pattern,
      $.reference_pattern,
      $.remaining_field_pattern,
      $.mut_pattern,
      $.range_pattern,
      $.or_pattern,
      $.const_block,
      $.macro_invocation,
      $.box_pattern,
      '_',
    ),

    generic_pattern: $ => seq(
      choice(
        $.identifier,
        $.scoped_identifier,
      ),
      '::',
      field('type_arguments', choice($.type_arguments, $.empty_type_arguments)),
    ),

    tuple_pattern: $ => seq(
      '(',
      // A closure is never a pattern: `(|x| x)` is an or-pattern with a leading `|`.
      sepBy(',', $._pattern),
      optional(','),
      ')',
    ),

    slice_pattern: $ => seq(
      '[',
      sepBy(',', $._pattern),
      optional(','),
      ']',
    ),

    tuple_struct_pattern: $ => seq(
      field('type', choice(
        $.identifier,
        $.scoped_identifier,
        alias($.generic_type_with_turbofish, $.generic_type),
      )),
      '(',
      sepBy(',', $._pattern),
      optional(','),
      ')',
    ),

    struct_pattern: $ => seq(
      field('type', choice(
        $._type_identifier,
        $.scoped_type_identifier,
        alias($.generic_type_with_turbofish, $.generic_type),
      )),
      '{',
      sepBy(',', choice($.field_pattern, $.remaining_field_pattern)),
      optional(','),
      '}',
    ),

    field_pattern: $ => seq(
      // `S { a, #[cfg(x)] b }`, like attributes on field initializers.
      repeat($.attribute_item),
      optional('ref'),
      optional($.mutable_specifier),
      choice(
        field('name', alias($.identifier, $.shorthand_field_identifier)),
        seq(
          // Tuple struct fields by index: `S { 0: x }`.
          field('name', choice($._field_identifier, $.integer_literal)),
          ':',
          field('pattern', $._pattern),
        ),
      ),
    ),

    remaining_field_pattern: _ => '..',

    mut_pattern: $ => prec(-1, seq(
      $.mutable_specifier,
      $._pattern,
    )),

    range_pattern: $ => choice(
      seq(
        field('left', choice(
          $._literal_pattern,
          $._path,
        )),
        choice(
          seq(
            choice('...', '..=', '..'),
            field('right', choice(
              $._literal_pattern,
              $._path,
            )),
          ),
          '..',
        ),
      ),
      seq(
        choice('..=', '..'),
        field('right', choice(
          $._literal_pattern,
          $._path,
        )),
      ),
    ),

    ref_pattern: $ => seq(
      'ref',
      $._pattern,
    ),

    captured_pattern: $ => seq(
      // A binding may be named like a primitive type or a contextual keyword, e.g. `bool @ Some(_)`,
      // `raw @ (A | B)`.
      choice($.identifier, $._reserved_identifier, alias(choice(...primitiveTypes), $.identifier)),
      '@',
      $._pattern,
    ),

    reference_pattern: $ => seq(
      '&',
      optional($.mutable_specifier),
      $._pattern,
    ),

    or_pattern: $ => prec.left(-2, choice(
      seq($._pattern, '|', $._pattern),
      seq('|', $._pattern),
    )),

    // `box p` (unstable `box_patterns`).
    box_pattern: $ => seq('box', $._pattern),

    // Section - Literals

    _literal: $ => choice(
      $.string_literal,
      $.raw_string_literal,
      $.char_literal,
      $.boolean_literal,
      $.integer_literal,
      $.float_literal,
    ),

    _literal_pattern: $ => choice(
      $.string_literal,
      $.raw_string_literal,
      $.char_literal,
      $.boolean_literal,
      $.integer_literal,
      $.float_literal,
      $.negative_literal,
    ),

    negative_literal: $ => seq('-', choice($.integer_literal, $.float_literal)),

    integer_literal: _ => token(seq(
      choice(
        /[0-9][0-9_]*/,
        /0x[0-9a-fA-F_]+/,
        /0b[01_]+/,
        /0o[0-7_]+/,
      ),
      // `f16` and `f128` are float types too: `1f16`, `[0_f128; 4]`.
      optional(choice(...numericTypes, 'f16', 'f128')),
    )),

    string_literal: $ => seq(
      alias(/[bc]?"/, '"'),
      repeat(choice(
        $.escape_sequence,
        $.string_content,
      )),
      alias($.string_close, '"'),
    ),

    raw_string_literal: $ => seq(
      $._raw_string_literal_start,
      alias($.raw_string_literal_content, $.string_content),
      $._raw_string_literal_end,
    ),

    char_literal: _ => token(seq(
      optional('b'),
      '\'',
      optional(choice(
        seq('\\', choice(
          /[^xu]/,
          /u[0-9a-fA-F]{4}/,
          /u\{[0-9a-fA-F]+\}/,
          /x[0-9a-fA-F]{2}/,
        )),
        /[^\\']/,
      )),
      '\'',
    )),

    escape_sequence: _ => token.immediate(
      seq('\\',
        choice(
          /[^xu]/,
          /u[0-9a-fA-F]{4}/,
          /u\{[0-9a-fA-F]+\}/,
          /x[0-9a-fA-F]{2}/,
        ),
      )),

    boolean_literal: _ => choice('true', 'false'),

    comment: $ => choice(
      $.line_comment,
      $.block_comment,
    ),

    line_comment: $ => seq(
      // All line comments start with two //
      '//',
      // Then are followed by:
      // - 2 or more slashes making it a regular comment
      // - 1 slash or 1 or more bang operators making it a doc comment
      // - or just content for the comment
      choice(
        // A tricky edge case where what looks like a doc comment is not
        seq(token.immediate(prec(2, /\/\//)), /.*/),
        // A regular doc comment
        seq($._line_doc_comment_marker, field('doc', alias($._line_doc_content, $.doc_comment))),
        token.immediate(prec(1, /.*/)),
      ),
    ),

    _line_doc_comment_marker: $ => choice(
      // An outer line doc comment applies to the element that it is outside of
      field('outer', alias($._outer_line_doc_comment_marker, $.outer_doc_comment_marker)),
      // An inner line doc comment applies to the element it is inside of
      field('inner', alias($._inner_line_doc_comment_marker, $.inner_doc_comment_marker)),
    ),

    _inner_line_doc_comment_marker: _ => token.immediate(prec(2, '!')),
    _outer_line_doc_comment_marker: _ => token.immediate(prec(2, '/')),

    block_comment: $ => seq(
      '/*',
      optional(
        choice(
          // Documentation block comments: /** docs */ or /*! docs */
          seq(
            $._block_doc_comment_marker,
            optional(field('doc', alias($._block_comment_content, $.doc_comment))),
          ),
          // Non-doc block comments
          $._block_comment_content,
        ),
      ),
      '*/',
    ),

    _block_doc_comment_marker: $ => choice(
      field('outer', alias($._outer_block_doc_comment_marker, $.outer_doc_comment_marker)),
      field('inner', alias($._inner_block_doc_comment_marker, $.inner_doc_comment_marker)),
    ),

    _path: $ => choice(
      $.self,
      alias(choice(...primitiveTypes), $.identifier),
      $.metavariable,
      $.super,
      $.crate,
      $.identifier,
      $.scoped_identifier,
      $._reserved_identifier,
    ),

    identifier: _ => /(r#)?[_\p{XID_Start}][_\p{XID_Continue}]*/,

    // The newline is optional: a file may end right after the shebang.
    shebang: _ => /#![\r\f\t\v ]*([^\[\n].*\n?|\n)/,

    // A frontmatter block (RFC 3503; cargo-script manifests), at the head of the file after the
    // shebang line: a line of three or more dashes with an optional infostring, the content, and a
    // line of the same number of dashes. The scanner lexes it with rustc's rules.
    frontmatter: $ => seq(
      $._frontmatter_start,
      optional($.frontmatter_info_string),
      $.frontmatter_content,
      $._frontmatter_end,
    ),

    _reserved_identifier: $ => alias(choice(
      'default',
      'union',
      'auto',
      'gen',
      'raw',
      'safe',
      'macro_rules',
    ), $.identifier),

    _type_identifier: $ => alias($.identifier, $.type_identifier),
    _field_identifier: $ => alias($.identifier, $.field_identifier),

    self: _ => 'self',
    super: _ => 'super',
    crate: _ => 'crate',

    metavariable: _ => /\$[a-zA-Z_]\w*/,
  },
});

/**
 * Creates a rule to match one or more of the rules separated by the separator.
 *
 * @param {RuleOrLiteral} sep - The separator to use.
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function sepBy1(sep, rule) {
  return seq(rule, repeat(seq(sep, rule)));
}


/**
 * Creates a rule to optionally match one or more of the rules separated by the separator.
 *
 * @param {RuleOrLiteral} sep - The separator to use.
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function sepBy(sep, rule) {
  return optional(sepBy1(sep, rule));
}
