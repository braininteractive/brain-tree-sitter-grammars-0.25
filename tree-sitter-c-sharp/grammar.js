/**
 * @file C# grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Damien Guard <damieng@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  GENERIC: 19,
  DOT: 18,
  INVOCATION: 18,
  POSTFIX: 18,
  PREFIX: 17,
  UNARY: 17,
  CAST: 17,
  RANGE: 16,
  SWITCH: 15,
  WITH: 14,
  MULT: 13,
  ADD: 12,
  SHIFT: 11,
  REL: 10,
  EQUAL: 9,
  AND: 8,
  XOR: 7,
  OR: 6,
  LOGICAL_AND: 5,
  LOGICAL_OR: 4,
  COALESCING: 3,
  CONDITIONAL: 2,
  ASSIGN: 1,
  SELECT: 0,
};

const ASSIGNMENT_OPERATORS = [
  '=', '+=', '-=', '*=', '/=', '%=', '&=', '^=', '|=', '<<=', '>>=', '>>>=', '??=',
];

const decimalDigitSequence = /([0-9][0-9_]*[0-9]|[0-9])/;

const stringEncoding = /(u|U)8/;

export default grammar({
  name: 'c_sharp',

  conflicts: $ => [
    [$._simple_name, $.generic_name],
    [$._simple_name, $.type_parameter],
    [$._simple_name, $.subpattern],

    [$.tuple_element, $.using_variable_declarator],
    [$.tuple_element, $.declaration_expression],

    [$.tuple_pattern, $.parameter],
    [$.tuple_pattern, $._simple_name],

    [$._lvalue_core, $._name],
    [$.parameter, $.lvalue_expression],
    [$.parameter, $._lvalue_core],
    // C# 14 null-conditional assignment: `obj?.x = v` requires
    // `conditional_access_expression` to appear in both lvalue and
    // non-lvalue contexts. Tree-sitter needs GLR for the decision.
    [$._lvalue_core, $.non_lvalue_expression],

    [$.type, $.attribute],
    [$.type, $.nullable_type],
    [$.type, $._array_base_type],
    [$.type, $.array_creation_expression],
    // `new T[n][]`: the second rank extends the array type.
    [$._array_base_type, $.array_creation_expression],
    [$.nullable_type, $.array_creation_expression],
    // `(A<B>)[x]`: a cast of a collection expression or an element access.
    [$._simple_name, $.cast_expression],
    [$.type, $._pointer_base_type],

    [$.qualified_name, $.member_access_expression],
    [$.qualified_name, $.explicit_interface_specifier],

    [$._array_base_type, $.stackalloc_expression],

    // `x is (1)`: a parenthesized pattern or a parenthesized constant.
    [$.expression, $.parenthesized_expression],
    [$.expression, $._parenthesized_lvalue_expression],

    // `x is nameof(Y)` is a constant; a type named `nameof` would be positional.
    [$._name_invocation_pattern, $._reserved_identifier],
    [$.type, $._name_invocation_pattern, $.recursive_pattern],
    [$.attribute, $.type, $._name_invocation_pattern, $.recursive_pattern],

    [$.parenthesized_pattern, $._parenthesized_pattern_with_designation],

    [$.expression_element, $.argument],

    // After a section's statements, `default` opens the next section (`default:`)
    // or a statement (`default(T).M();`): the token after it decides.
    [$.switch_section],
    [$.modifier, $._destructor_modifier],

    [$._reserved_identifier, $.modifier],
    // `union` names a type, or opens a C# 15 union declaration.
    [$._reserved_identifier, $.union_declaration],
    // `nint` and `nuint` name the native integer types, or a variable.
    [$._predefined_type, $._reserved_identifier],
    [$._predefined_type, $._reserved_identifier, $._implicit_parameter],
    // `record` names a type, or opens a record declaration.
    [$._reserved_identifier, $._record_declaration_initializer],
    [$.preproc_if_in_expression, $.preproc_if_in_initializer],
    [$.preproc_if_in_expression, $.preproc_if_in_collection],
    [$.preproc_if_in_expression, $.preproc_if_in_argument_list],
    [$.preproc_if_in_expression, $.preproc_if_in_attribute_argument_list],
    [$.preproc_if_in_expression, $.preproc_if_in_argument_list, $.preproc_if_in_attribute_argument_list],
    [$.preproc_if_in_argument_list, $.preproc_if_in_attribute_argument_list],
    [$._reserved_identifier, $.scoped_type],
    [$._reserved_identifier, $.implicit_type],
    // `x switch { var => …`: the lambda reading already loses on precedence.
    [$._reserved_identifier, $._implicit_parameter, $.implicit_type],
    [$._reserved_identifier, $.from_clause],
    [$._reserved_identifier, $.implicit_type, $.var_pattern],
    [$._reserved_identifier, $.type_parameter_constraint],
    [$._reserved_identifier, $.parameter, $.scoped_type],
    [$._reserved_identifier, $.parameter],
    [$._simple_name, $.parameter],
    [$.tuple_element, $.parameter, $.declaration_expression],
    [$.parameter, $.tuple_element],

    [$.event_declaration, $.variable_declarator],

    [$.base_list],
    [$.using_directive, $.modifier],
    [$.using_directive],

    [$._constructor_declaration_initializer, $._simple_name],

    // For C# 14 extension declarations: `extension(scoped X x)` —
    // `scoped` can be a parameter modifier, a scoped_type, or a
    // reserved identifier (when there's no further type). Keep all
    // three alive until later tokens disambiguate.
    [$.receiver_parameter, $.scoped_type, $._reserved_identifier],

    // An `#if` block can hold several attribute lists, or a declaration whose
    // own attribute lists start the same way; the `#endif` decides.
    [$._attribute_list, $.preproc_if_in_attribute_list],
    [$._attribute_list, $.preproc_else_in_attribute_list],
  ],

  externals: $ => [
    $._optional_semi,
    $.interpolation_regular_start,
    $.interpolation_verbatim_start,
    $.interpolation_raw_start,
    $.interpolation_start_quote,
    $.interpolation_end_quote,
    $.interpolation_open_brace,
    $.interpolation_close_brace,
    $.interpolation_string_content,
    $.raw_string_start,
    $.raw_string_end,
    $.raw_string_content,
    // C# 14: emitted by the scanner at '(' when forward-scanning shows a
    // simple-lambda parameter list (at least one element has a parameter
    // modifier) closed by ')=>'.
    $._lambda_paren_open,
    // `#if` immediately followed (after the condition line) by `else`.
    $._preproc_else_if_start,
    $._conditional_member_question,
    // Conditional directives are lexed by the scanner, which keeps a stack of
    // the open `#if` groups. A group whose branches each hold whole items is
    // structural (`preproc_if`); one that splits a construct (`#if A public
    // #else internal #endif class C`) is read as the compiler reads it with the
    // first branch active: `preproc_if_directive`, the code, then
    // `preproc_inactive_branch` (from `#elif`/`#else` to `#endif`) or
    // `preproc_endif_directive`.
    $._preproc_if_start,
    $._preproc_endif,
    $._preproc_fallback_if,
    $.preproc_endif_directive,
    $.preproc_inactive_branch,
    // A directive line that ends the file without a newline.
    $._preproc_eof,
    // `?` of `a?[i]` when no `:` follows the bracket's expression (the compiler
    // then reads a null-conditional element access, not `c ? [x] : y`).
    $._conditional_element_question,
    $._cast_close_paren,
  ],

  extras: $ => [
    /[\s\u00A0\uFEFF\u3000]+/,
    $.comment,
    $.preproc_region,
    $.preproc_endregion,
    $.preproc_line,
    $.preproc_pragma,
    $.preproc_nullable,
    $.preproc_error,
    $.preproc_warning,
    $.preproc_define,
    $.preproc_undef,
    $.ignored_directive,
    $.preproc_if_directive,
    $.preproc_endif_directive,
    $.preproc_inactive_branch,
  ],

  inline: $ => [
    $._contextual_keyword,
    $._namespace_member_declaration,
    $._object_creation_type,
    $._nullable_base_type,
    $._parameter_type_with_modifiers,
    $._pointer_indirection_operand,
    $._top_level_item_no_statement,
  ],

  precedences: $ => [
    [$._anonymous_object_member_declarator, $._simple_name],
    [$.block, $.initializer_expression],
  ],

  supertypes: $ => [
    $.declaration,
    $.expression,
    $.non_lvalue_expression,
    $.lvalue_expression,
    $.literal,
    $.statement,
    $.type,
    $.type_declaration,
    $.pattern,
  ],

  word: $ => $._identifier_token,

  rules: {
    compilation_unit: $ => seq(
      optional($.shebang_directive),
      repeat($._top_level_item),
    ),

    _top_level_item: $ => prec(2, choice(
      $._top_level_item_no_statement,
      $.global_statement,
    )),

    _top_level_item_no_statement: $ => choice(
      $.extern_alias_directive,
      $.using_directive,
      $.global_attribute,
      alias($.preproc_if_in_top_level, $.preproc_if),
      $._namespace_member_declaration,
      $.file_scoped_namespace_declaration,
    ),

    global_statement: $ => prec(1, $.statement),

    extern_alias_directive: $ => seq('extern', 'alias', field('name', $._identifier), ';'),

    using_directive: $ => seq(
      optional('global'),
      'using',
      choice(
        seq(
          optional('unsafe'),
          field('name', $._identifier),
          '=',
          $.type,
        ),
        seq(
          repeat(choice('static', 'unsafe')),
          $._name,
        ),
      ),
      ';',
    ),

    global_attribute: $ => seq(
      '[',
      choice('assembly', 'module'),
      ':',
      commaSep1($.attribute),
      optional(','),
      ']',
    ),

    attribute: $ => seq(
      field('name', $._name),
      optional($.attribute_argument_list),
    ),

    attribute_argument_list: $ => prec(-1, seq(
      '(',
      optional($._attribute_argument_items),
      ')',
    )),

    // As in `argument_list`: `[A(x, #if X y, #endif z)]`.
    _attribute_argument_items: $ => choice(
      seq(
        repeat1(choice(
          seq($.attribute_argument, ','),
          alias($.preproc_if_in_attribute_argument_list, $.preproc_if),
        )),
        optional($.attribute_argument),
      ),
      $.attribute_argument,
    ),

    attribute_argument: $ => prec(-1, seq(
      optional(prec(1, seq(field('name', $._identifier), choice(':', '=')))),
      $.expression,
    )),

    attribute_list: $ => seq(
      '[',
      optional($.attribute_target_specifier),
      commaSep1($.attribute),
      optional(','),
      ']',
    ),

    _attribute_list: $ => choice($.attribute_list, $.preproc_if_in_attribute_list),

    // Higher precedence than `_reserved_identifier`: when both interpretations
    // are valid (e.g. `[field :` could be `_reserved_identifier` followed by
    // bogus `:`, or `attribute_target_specifier`), prefer the target-specifier
    // reading. `_reserved_identifier` still wins when no `:` follows, so
    // `[field]` continues to parse as collection_expression with identifier.
    // Any identifier or keyword is a target (§23.3); an unknown one is only a
    // warning, and generators read targets such as `[set: A]`.
    attribute_target_specifier: $ => prec(1, seq(
      choice('field', 'event', 'method', 'param', 'property', 'return', 'type', 'typevar',
        alias($._identifier_token, $.identifier)),
      ':',
    )),

    _namespace_member_declaration: $ => choice(
      $.namespace_declaration,
      $.type_declaration,
    ),

    namespace_declaration: $ => seq(
      'namespace',
      field('name', $._name),
      field('body', $.declaration_list),
      $._optional_semi,
    ),

    file_scoped_namespace_declaration: $ => seq(
      'namespace',
      field('name', $._name),
      ';',
    ),

    type_declaration: $ => choice(
      $.class_declaration,
      $.struct_declaration,
      $.enum_declaration,
      $.interface_declaration,
      $.delegate_declaration,
      $.record_declaration,
      $.union_declaration,
    ),

    class_declaration: $ => seq(
      $._class_declaration_initializer,
      $._declaration_list_body,
    ),

    _class_declaration_initializer: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'class',
      field('name', $._identifier),
      repeat(choice($.type_parameter_list, $.parameter_list, $.base_list)),
      repeat($.type_parameter_constraints_clause),
    ),

    struct_declaration: $ => seq(
      $._struct_declaration_initializer,
      $._declaration_list_body,
    ),

    _struct_declaration_initializer: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      // C# requires `partial` to be the LAST modifier before the type keyword,
      // so the legal order is `ref partial struct`. A modifier after `ref` is a
      // `modifier` node, like the ones before it.
      optional(seq('ref', repeat($.modifier))),
      'struct',
      field('name', $._identifier),
      repeat(choice($.type_parameter_list, $.parameter_list, $.base_list)),
      repeat($.type_parameter_constraints_clause),
    ),

    enum_declaration: $ => seq(
      $._enum_declaration_initializer,
      choice(
        seq(field('body', $.enum_member_declaration_list), $._optional_semi),
        ';',
      ),
    ),

    _enum_declaration_initializer: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'enum',
      field('name', $._identifier),
      optional($.base_list),
    ),

    enum_member_declaration_list: $ => seq(
      '{',
      commaSep(choice(
        $.enum_member_declaration,
        alias($.preproc_if_in_enum_member_declaration, $.preproc_if),
      )),
      optional(','),
      '}',
    ),

    enum_member_declaration: $ => seq(
      repeat($._attribute_list),
      field('name', $._identifier),
      optional(seq('=', field('value', $.expression))),
    ),

    interface_declaration: $ => seq(
      $._interface_declaration_initializer,
      $._declaration_list_body,
    ),

    _interface_declaration_initializer: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'interface',
      field('name', $._identifier),
      field('type_parameters', optional($.type_parameter_list)),
      optional($.base_list),
      repeat($.type_parameter_constraints_clause),
    ),

    delegate_declaration: $ => seq(
      $._delegate_declaration_initializer,
      repeat($.type_parameter_constraints_clause),
      ';',
    ),

    _delegate_declaration_initializer: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'delegate',
      field('type', $.type),
      field('name', $._identifier),
      field('type_parameters', optional($.type_parameter_list)),
      field('parameters', $.parameter_list),
    ),

    record_declaration: $ => seq(
      $._record_declaration_initializer,
      $._declaration_list_body,
    ),

    _record_declaration_initializer: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'record',
      optional(choice('class', 'struct')),
      field('name', $._identifier),
      repeat(choice($.type_parameter_list, $.parameter_list)),
      optional(alias($.record_base, $.base_list)),
      repeat($.type_parameter_constraints_clause),
    ),

    record_base: $ => choice(
      seq(':', commaSep1($._name)),
      seq(':', $.primary_constructor_base_type, optional(seq(',', commaSep1($._name)))),
    ),

    // C# 15: `union Pet(Cat, Dog);` lists the case types of the union.
    union_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'union',
      field('name', $._identifier),
      field('type_parameters', optional($.type_parameter_list)),
      field('cases', $.union_case_list),
      optional($.base_list),
      repeat($.type_parameter_constraints_clause),
      $._declaration_list_body,
    ),

    union_case_list: $ => seq('(', commaSep1($.type), ')'),

    _declaration_list_body: $ => choice(
      seq(field('body', $.declaration_list), $._optional_semi),
      ';',
    ),

    primary_constructor_base_type: $ => seq(
      field('type', $._name),
      $.argument_list,
    ),

    modifier: _ => prec.right(choice(
      'abstract',
      'async',
      // C# 15: closed class hierarchies.
      'closed',
      'const',
      'extern',
      'file',
      'fixed',
      'internal',
      'new',
      'override',
      'partial',
      'private',
      'protected',
      'public',
      'readonly',
      'required',
      // C# 15: an extern method or a member that is safe to use from safe code.
      'safe',
      // 'ref',     // `ref` as a modifier can only be used on struct declarations. Other than that it's a ref type or a ref parameter in a declaration.
      // 'scoped',  // `scoped` is either part of a scoped type or a scoped parameter. Both of which are handled outside of `modifier`.
      'sealed',
      'static',
      'unsafe',
      'virtual',
      'volatile',

    )),

    type_parameter_list: $ => seq('<', commaSep1($.type_parameter), '>'),

    type_parameter: $ => seq(
      repeat($._attribute_list),
      optional(choice('in', 'out')),
      field('name', $._identifier),
    ),

    base_list: $ => seq(':', commaSep1(seq($.type, optional($.argument_list)))),

    type_parameter_constraints_clause: $ => seq(
      'where',
      $._identifier,
      ':',
      commaSep1($.type_parameter_constraint),
    ),

    type_parameter_constraint: $ => choice(
      seq('class', optional('?')),
      'struct',
      'notnull',
      'unmanaged',
      // C# 13: the `allows ref struct` anti-constraint.
      seq('allows', 'ref', 'struct'),
      $.constructor_constraint,
      field('type', $.type),
    ),

    constructor_constraint: _ => seq('new', '(', ')'),

    operator_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      field('type', $.type),
      optional($.explicit_interface_specifier),
      'operator',
      optional('checked'),
      field('operator', choice(
        '!',
        '~',
        '++',
        '--',
        'true',
        'false',
        '+', '-',
        '*', '/',
        '%', '^',
        '|', '&',
        '<<', '>>', '>>>',
        '==', '!=',
        '>', '<',
        '>=', '<=',
        // C# 14: user-defined compound assignment operators.
        // https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14#user-defined-compound-assignment-operators
        '+=', '-=',
        '*=', '/=',
        '%=', '^=',
        '|=', '&=',
        '<<=', '>>=', '>>>=',
      )),
      field('parameters', $.parameter_list),
      $._function_body,
    ),

    conversion_operator_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      choice(
        'implicit',
        'explicit',
      ),
      repeat1(choice( // Intentionally structured this way for grammar size
        $.explicit_interface_specifier,
        'operator',
        'checked',
      )),
      field('type', $.type),
      field('parameters', $.parameter_list),
      $._function_body,
    ),

    declaration_list: $ => seq(
      '{',
      repeat($.declaration),
      '}',
    ),

    declaration: $ => choice(
      $.class_declaration,
      $.struct_declaration,
      $.enum_declaration,
      $.delegate_declaration,
      $.field_declaration,
      $.method_declaration,
      $.event_declaration,
      $.event_field_declaration,
      $.record_declaration,
      $.union_declaration,
      $.constructor_declaration,
      $.destructor_declaration,
      $.indexer_declaration,
      $.interface_declaration,
      $.namespace_declaration,
      $.operator_declaration,
      $.conversion_operator_declaration,
      $.property_declaration,
      $.using_directive,
      $.preproc_if,
      $.extension_declaration,
    ),

    // C# 14: extension declarations introduce extension methods, properties,
    // and operators with a shared receiver inside a non-generic static class.
    // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/proposals/csharp-14.0/extensions
    //
    //   extension_declaration:
    //     'extension' type_parameter_list? '(' receiver_parameter ')'
    //         type_parameter_constraints_clause* extension_body
    //   extension_body: '{' extension_member_declaration* '}' ';'?
    //   extension_member_declaration:
    //     method_declaration | property_declaration | operator_declaration
    //   receiver_parameter: attributes? parameter_modifiers? type identifier?
    //
    // `extension` is contextual; it is recognized as the start of an
    // extension declaration when followed by `<` or `(` in declaration
    // position. Use prec.dynamic so an identifier named `extension` in
    // other positions still parses.
    extension_declaration: $ => prec.dynamic(1, seq(
      repeat($._attribute_list),
      'extension',
      optional($.type_parameter_list),
      '(',
      $.receiver_parameter,
      ')',
      repeat($.type_parameter_constraints_clause),
      $.extension_body,
    )),

    receiver_parameter: $ => seq(
      repeat($._attribute_list),
      $._parameter_type_with_modifiers,
      optional(field('name', $._identifier)),
    ),

    extension_body: $ => seq(
      '{',
      repeat($._extension_member_declaration),
      '}',
      optional(';'),
    ),

    _extension_member_declaration: $ => choice(
      $.method_declaration,
      $.property_declaration,
      // C# 15
      $.indexer_declaration,
      $.operator_declaration,
      // `#if`/`#elif`/`#else`/`#endif` around members, as in a declaration_list.
      $.preproc_if,
    ),

    field_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      choice(
        seq($.variable_declaration, ';'),
        // `int x = #if A 1; #else 2; #endif`: the `;` is inside each branch.
        alias($._variable_declaration_in_preproc, $.variable_declaration),
      ),
    ),

    constructor_declaration: $ => seq(
      $._constructor_declaration_initializer,
      $._function_body,
    ),

    _constructor_declaration_initializer: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      field('name', $._identifier),
      field('parameters', $.parameter_list),
      optional($.constructor_initializer),
    ),

    destructor_declaration: $ => seq(
      repeat($._attribute_list),
      // fork.14: `unsafe ~T()` (C# spec: destructor modifiers are `extern` and `unsafe`)
      repeat($._destructor_modifier),
      '~',
      field('name', $._identifier),
      field('parameters', $.parameter_list),
      $._function_body,
    ),

    // A hidden rule, not two anonymous tokens: after `extern` the next token
    // (`unsafe`) does not tell a destructor from a member with modifiers
    // (`extern unsafe ~C()` vs `extern unsafe static void F()`), so both
    // readings continue until `~` or the member type (declared conflict).
    _destructor_modifier: _ => choice('extern', 'unsafe'),

    method_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      field('returns', $.type),
      optional($.explicit_interface_specifier),
      field('name', $._identifier),
      field('type_parameters', optional($.type_parameter_list)),
      field('parameters', $.parameter_list),
      repeat($.type_parameter_constraints_clause),
      $._function_body,
    ),

    event_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'event',
      field('type', $.type),
      optional($.explicit_interface_specifier),
      field('name', $._identifier),
      choice(
        field('accessors', $.accessor_list),
        ';',
      ),
    ),

    event_field_declaration: $ => prec.dynamic(1, seq(
      repeat($._attribute_list),
      repeat($.modifier),
      'event',
      $.variable_declaration,
      ';',
    )),

    accessor_list: $ => seq(
      '{',
      // fork.14: accessors inside `#if`, `{ #if X [A] get => a; #else [A] get => b; #endif }`
      repeat(choice($.accessor_declaration, alias($.preproc_if_in_accessor_list, $.preproc_if))),
      '}',
    ),

    accessor_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      field('name', choice('get', 'set', 'add', 'remove', 'init', $._identifier)),
      $._function_body,
    ),

    indexer_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      field('type', $.type),
      optional($.explicit_interface_specifier),
      'this',
      field('parameters', $.bracketed_parameter_list),
      choice(
        field('accessors', $.accessor_list),
        seq(field('value', $.arrow_expression_clause), ';'),
        field('value', alias($._arrow_expression_clause_in_preproc, $.arrow_expression_clause)),
      ),
    ),

    bracketed_parameter_list: $ => seq(
      '[',
      sep(choice($.parameter, $._parameter_array), ','),
      ']',
    ),

    property_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      field('type', $.type),
      optional($.explicit_interface_specifier),
      field('name', $._identifier),
      choice(
        seq(
          field('accessors', $.accessor_list),
          optional(seq(
            '=',
            choice(
              seq(field('value', $.expression), ';'),
              field('value', alias($.preproc_if_in_statement_tail, $.preproc_if)),
            ),
          )),
        ),
        seq(
          field('value', $.arrow_expression_clause),
          ';',
        ),
        field('value', alias($._arrow_expression_clause_in_preproc, $.arrow_expression_clause)),
      ),
    ),

    explicit_interface_specifier: $ => prec(PREC.DOT, seq(
      $._name,
      '.',
    )),

    parameter_list: $ => seq(
      '(',
      sep(choice($.parameter, $._parameter_array), ','),
      ')',
    ),

    _parameter_type_with_modifiers: $ => seq(
      repeat(choice(
        prec.left(alias(choice('this', 'scoped', 'ref', 'readonly'), $.modifier)),
        // `in`/`out` also start an `argument` (prec 1), which won the shift/reduce
        // against this reduction and sent `(in T x) => ...` to ERROR.
        prec.left(1, alias(choice('out', 'in'), $.modifier)),
      )),
      field('type', $.type),
    ),

    parameter: $ => seq(
      repeat($._attribute_list),
      optional($._parameter_type_with_modifiers),
      // `async` names a parameter too: `(async, ct) => F(async, ct)`.
      field('name', choice($._identifier, $._async_identifier)),
      optional(seq('=', $.expression)),
    ),

    _parameter_array: $ => seq(
      repeat($._attribute_list),
      // fork.15: `scoped params ReadOnlySpan<T> x` (C# 13 params collections)
      optional(alias('scoped', $.modifier)),
      'params',
      field('type', $.type),
      field('name', $._identifier),
    ),

    constructor_initializer: $ => seq(
      ':',
      choice('base', 'this'),
      $.argument_list,
    ),

    argument_list: $ => seq('(', optional($._argument_items), ')'),

    // Same shape as `_collection_items`: `#if` blocks may hold whole
    // comma-terminated arguments, `F(a, #if X b, #endif c)`.
    _argument_items: $ => choice(
      seq(
        repeat1(choice(
          seq($.argument, ','),
          alias($.preproc_if_in_argument_list, $.preproc_if),
        )),
        optional($.argument),
      ),
      $.argument,
    ),

    tuple_pattern: $ => seq(
      '(',
      commaSep1(choice(
        field('name', $._identifier),
        $.discard,
        $.tuple_pattern,
      )),
      ')',
    ),

    // A declaration is only valid after `out`, so `M(t * x)` multiplies and
    // `M(a < b, c > d)` compares. Without `out` it stays available for error
    // tolerance, below every expression, including a `generic_name`.
    argument: $ => argumentRule($, -(PREC.GENERIC + 2)),

    // `(A<B> a, C b) = t` declares variables, so a generic type still wins here,
    // while `(a * b, c)` remains a multiplication.
    _tuple_argument: $ => argumentRule($, -1),

    block: $ => seq('{', repeat($.statement), '}'),

    arrow_expression_clause: $ => seq('=>', $.expression),

    // `=> #if A x; #else y; #endif`: the `;` that ends the member is inside each branch.
    _arrow_expression_clause_in_preproc: $ => seq('=>', alias($.preproc_if_in_statement_tail, $.preproc_if)),

    _function_body: $ => choice(
      $._plain_function_body,
      // `void M() #if A { } #else => x; #endif`: the body differs per branch.
      alias($.preproc_if_in_function_body, $.preproc_if),
    ),

    _plain_function_body: $ => choice(
      field('body', $.block),
      seq(field('body', $.arrow_expression_clause), ';'),
      field('body', alias($._arrow_expression_clause_in_preproc, $.arrow_expression_clause)),
      ';',
    ),

    variable_declaration: $ => seq(
      field('type', $.type),
      commaSep1($.variable_declarator),
    ),

    using_variable_declaration: $ => seq(
      field('type', $.type),
      commaSep1(alias($.using_variable_declarator, $.variable_declarator)),
    ),

    variable_declarator: $ => choice(
      seq(
        field('name', $._identifier),
        optional($.bracketed_argument_list),
        optional(seq('=', $.expression)),
      ),
      // fork.15: a deconstruction has an initializer (`var (a, b) = t;`), so
      // `F(x, async);` calls `F` and declares nothing.
      seq($.tuple_pattern, '=', $.expression),
    ),

    // A declaration whose last initializer is `#if A x; #else y; #endif`.
    _variable_declaration_in_preproc: $ => seq(
      field('type', $.type),
      alias($._variable_declarator_in_preproc, $.variable_declarator),
    ),

    _variable_declarator_in_preproc: $ => seq(
      field('name', $._identifier),
      '=',
      choice(
        alias($.preproc_if_in_statement_tail, $.preproc_if),
        // fork.14: `var t = "net48" + #if X86 "/x86"; #else "/AnyCPU"; #endif`
        alias($._binary_ending_in_preproc, $.binary_expression),
      ),
    ),

    _binary_ending_in_preproc: $ => choice(
      ...[
        ['+', PREC.ADD],
        ['&&', PREC.LOGICAL_AND],
        ['||', PREC.LOGICAL_OR],
        ['??', PREC.COALESCING],
      ].map(([operator, precedence]) => prec.left(precedence, seq(
        field('left', $.expression),
        field('operator', operator),
        field('right', alias($.preproc_if_in_statement_tail, $.preproc_if)),
      ))),
    ),

    using_variable_declarator: $ => seq(
      field('name', $._identifier),
      optional(seq('=', $.expression)),
    ),

    bracketed_argument_list: $ => seq(
      '[',
      commaSep1($.argument),
      optional(','),
      ']',
    ),

    qualified_identifier: $ => sep1($._identifier, '.'),

    _name: $ => choice(
      $.alias_qualified_name,
      $.qualified_name,
      $._simple_name,
    ),

    alias_qualified_name: $ => seq(
      field('alias', $._identifier),
      '::',
      field('name', $._simple_name),
    ),

    _simple_name: $ => choice(
      $._identifier,
      $.generic_name,
    ),

    qualified_name: $ => prec(PREC.DOT, seq(
      field('qualifier', $._name),
      '.',
      field('name', $._simple_name),
    )),

    // A qualified name that ends in type arguments: `A.B<C>`.
    _generic_qualified_name: $ => prec(PREC.DOT, seq(
      field('qualifier', $._name),
      '.',
      field('name', $.generic_name),
    )),

    generic_name: $ => prec.dynamic(PREC.GENERIC, seq($._identifier, $.type_argument_list)),

    type_argument_list: $ => seq(
      '<',
      choice(
        repeat(','),
        commaSep1($.type),
      ),
      '>',
    ),

    type: $ => choice(
      $.implicit_type,
      $.array_type,
      $._name,
      $.nullable_type,
      $.pointer_type,
      $.function_pointer_type,
      $._predefined_type,
      $.tuple_type,
      $.ref_type,
      $.scoped_type,
    ),

    implicit_type: _ => prec.dynamic(1, 'var'),

    array_type: $ => seq(
      field('type', $._array_base_type),
      field('rank', $.array_rank_specifier),
    ),

    _array_base_type: $ => choice(
      $.array_type,
      $._name,
      $.nullable_type,
      $.pointer_type,
      $.function_pointer_type,
      $._predefined_type,
      $.tuple_type,
    ),

    array_rank_specifier: $ => seq(
      '[',
      commaSep(optional($.expression)),
      ']',
    ),

    // The scanner lexes `?[` before an element-access-shaped bracket as the `?` of a
    // conditional access; in `new T?[n]` that `?` makes the element type nullable.
    nullable_type: $ => seq(
      field('type', $._nullable_base_type),
      // `?[` that reads like an element access is still `?` of a type in
      // `new T?[n]` and `new T[]?[n]`, the only places both readings parse.
      choice('?', prec.dynamic(1, alias($._conditional_element_question, '?'))),
    ),

    _nullable_base_type: $ => choice(
      $.array_type,
      $._name,
      $._predefined_type,
      $.tuple_type,
    ),

    pointer_type: $ => seq(field('type', $._pointer_base_type), '*'),

    _pointer_base_type: $ => choice(
      $._name,
      $.nullable_type,
      $.pointer_type,
      $.function_pointer_type,
      $._predefined_type,
      $.tuple_type,
    ),

    function_pointer_type: $ => seq(
      'delegate',
      '*',
      optional($.calling_convention),
      '<',
      repeat(seq($.function_pointer_parameter, ',')),
      field('returns', $.type),
      '>',
    ),

    calling_convention: $ => choice(
      'managed',
      seq(
        'unmanaged',
        optional(seq(
          '[',
          commaSep1(choice(
            'Cdecl',
            'Stdcall',
            'Thiscall',
            'Fastcall',
            $._identifier,
          )),
          ']',
        )),
      ),
    ),

    function_pointer_parameter: $ => seq(
      optional(choice('ref', 'out', 'in')),
      field('type', $._ref_base_type),
    ),

    predefined_type: _ => token(choice(
      'bool',
      'byte',
      'char',
      'decimal',
      'double',
      'float',
      'int',
      'long',
      'object',
      'sbyte',
      'short',
      'string',
      'uint',
      'ulong',
      'ushort',
      'void',
    )),

    // fork.15: to the compiler `nint` and `nuint` are names that mean the native integer
    // types when nothing else of that name is in scope, so they also name a variable
    // (`if (nint < 0)`) or an alias (`using nint = System.Int32;`). Where both parse, the
    // type wins, as before.
    _predefined_type: $ => choice(
      $.predefined_type,
      alias('nint', $.predefined_type),
      alias('nuint', $.predefined_type),
    ),

    ref_type: $ => seq(
      'ref',
      optional('readonly'),
      field('type', $.type),
    ),

    _ref_base_type: $ => choice(
      $.implicit_type,
      $._name,
      $.nullable_type,
      $.array_type,
      $.pointer_type,
      $.function_pointer_type,
      $._predefined_type,
      $.tuple_type,
    ),

    scoped_type: $ => seq(
      'scoped',
      field('type', $._scoped_base_type),
    ),

    _scoped_base_type: $ => choice(
      $._name,
      $.ref_type,
    ),

    tuple_type: $ => seq(
      '(',
      commaSep2($.tuple_element),
      ')',
    ),

    tuple_element: $ => seq(
      field('type', $.type),
      field('name', optional($._identifier)),
    ),

    statement: $ => prec(1, choice(
      $.block,
      $.break_statement,
      $.checked_statement,
      $.continue_statement,
      $.do_statement,
      $.empty_statement,
      $.expression_statement,
      $.fixed_statement,
      $.for_statement,
      $.return_statement,
      $.lock_statement,
      $.yield_statement,
      $.switch_statement,
      $.throw_statement,
      $.try_statement,
      $.unsafe_statement,
      $.using_statement,
      $.foreach_statement,
      $.goto_statement,
      $.labeled_statement,
      $.if_statement,
      $.while_statement,
      $.local_declaration_statement,
      $.local_function_statement,
      alias($.preproc_if_in_top_level, $.preproc_if),
    )),

    // C# 15: `break outer;` leaves the statement labeled `outer`.
    break_statement: $ => seq('break', optional($._identifier), ';'),

    checked_statement: $ => seq(choice('checked', 'unchecked'), $.block),

    continue_statement: $ => seq('continue', optional($._identifier), ';'),

    do_statement: $ => seq(
      'do',
      field('body', $.statement),
      'while',
      '(',
      field('condition', $.expression),
      ')',
      ';',
    ),

    empty_statement: _ => ';',

    expression_statement: $ => choice(
      seq($._expression_statement_expression, ';'),
      alias($._assignment_ending_in_preproc, $.assignment_expression),
    ),

    fixed_statement: $ => seq('fixed', '(', $.variable_declaration, ')', $.statement),

    for_statement: $ => seq(
      'for',
      $._for_statement_conditions,
      field('body', $.statement),
    ),

    _for_statement_conditions: $ => seq(
      '(',
      // Fork change (fork.24): `initializer` and `update` on each expression, not on the
      // hidden repeat (same tree and node types); a query `update: (_) @x` then
      // matches every one (runtimes before tree-sitter#6042 stop at the first).
      optional(
        choice(field('initializer', $.variable_declaration), commaSep1Field('initializer', $.expression)),
      ),
      ';',
      field('condition', optional($.expression)),
      ';',
      optional(commaSep1Field('update', $.expression)),
      ')',
    ),

    return_statement: $ => seq(
      'return',
      choice(
        seq(optional($.expression), ';'),
        // `return c ? a : #if X b; #else d; #endif`: the `;` is inside each branch.
        alias($._conditional_ending_in_preproc, $.conditional_expression),
        // `return #if X b; #else d; #endif`
        alias($.preproc_if_in_statement_tail, $.preproc_if),
        // fork.14: `return a && #if X b; #else d; #endif`
        alias($._binary_ending_in_preproc, $.binary_expression),
      ),
    ),

    _conditional_ending_in_preproc: $ => seq(
      field('condition', $.expression),
      '?',
      field('consequence', $.expression),
      ':',
      field('alternative', alias($.preproc_if_in_statement_tail, $.preproc_if)),
    ),

    lock_statement: $ => seq('lock', '(', $.expression, ')', $.statement),

    yield_statement: $ => seq(
      'yield',
      choice(
        seq('return', $.expression),
        'break',
      ),
      ';',
    ),

    switch_statement: $ => seq(
      'switch',
      choice(
        seq(
          '(',
          field('value', $.expression),
          ')',
        ),
        field('value', $.tuple_expression),
      ),
      field('body', $.switch_body),
    ),

    switch_body: $ => seq('{', repeat($.switch_section), '}'),

    switch_section: $ => seq(
      choice(
        seq(
          'case',
          choice(
            $.expression,
            seq($.pattern, optional($.when_clause)),
          ),
        ),
        'default',
      ),
      ':',
      repeat($.statement),
    ),

    throw_statement: $ => seq('throw', optional($.expression), ';'),

    try_statement: $ => seq(
      'try',
      field('body', $.block),
      repeat($.catch_clause),
      optional($.finally_clause),
    ),

    catch_clause: $ => seq(
      'catch',
      repeat(choice($.catch_declaration, $.catch_filter_clause)),
      field('body', $.block),
    ),

    catch_declaration: $ => seq(
      '(',
      field('type', $.type),
      optional(field('name', $._identifier)),
      ')',
    ),

    catch_filter_clause: $ => seq('when', '(', $.expression, ')'),

    finally_clause: $ => seq('finally', $.block),

    unsafe_statement: $ => seq('unsafe', $.block),

    using_statement: $ => seq(
      optional('await'),
      'using',
      '(',
      choice(
        alias($.using_variable_declaration, $.variable_declaration),
        $.expression,
      ),
      ')',
      field('body', $.statement),
    ),

    foreach_statement: $ => seq(
      $._foreach_statement_initializer,
      field('body', $.statement),
    ),

    _foreach_statement_initializer: $ => seq(
      optional('await'),
      'foreach',
      '(',
      choice(
        seq(
          field('type', $.type),
          field('left', choice($._identifier, $.tuple_pattern)),
        ),
        field('left', $.expression),
      ),
      'in',
      field('right', $.expression),
      ')',
    ),

    goto_statement: $ => seq(
      'goto',
      optional(choice('case', 'default')),
      optional($.expression),
      ';',
    ),

    labeled_statement: $ => seq(
      $._identifier,
      ':',
      $.statement,
    ),

    if_statement: $ => prec.right(seq(
      'if',
      '(',
      field('condition', $.expression),
      ')',
      field('consequence', $.statement),
      optional(choice(
        seq(
          'else',
          field('alternative', $.statement),
        ),
        // `if (a) { } #if X else if (b) { } #endif`: the `else` lives in the block.
        // Several such blocks may follow each other (`#if X else if (b) { }
        // #endif #if Y else if (c) { } #endif`), and a plain `else` may still
        // follow `#endif` and continue the chain.
        seq(
          repeat1(alias($.preproc_if_in_else, $.preproc_if)),
          optional(seq(
            'else',
            field('alternative', $.statement),
          )),
        ),
      )),
    )),

    while_statement: $ => seq(
      'while',
      '(',
      field('condition', $.expression),
      ')',
      field('body', $.statement),
    ),

    local_declaration_statement: $ => seq(
      optional('await'),
      optional('using'),
      repeat($.modifier),
      choice(
        seq($.variable_declaration, ';'),
        alias($._variable_declaration_in_preproc, $.variable_declaration),
      ),
    ),

    local_function_statement: $ => seq(
      $._local_function_declaration,
      repeat($.type_parameter_constraints_clause),
      $._function_body,
    ),

    _local_function_declaration: $ => seq(
      repeat($._attribute_list),
      repeat($.modifier),
      field('type', $.type),
      field('name', $._identifier),
      field('type_parameters', optional($.type_parameter_list)),
      field('parameters', $.parameter_list),
    ),

    pattern: $ => choice(
      $.constant_pattern,
      $.declaration_pattern,
      $.discard,
      $.recursive_pattern,
      $.var_pattern,
      $.negated_pattern,
      // This must come before plain parenthesized_pattern to create GLR conflict
      prec.dynamic(1, alias($._parenthesized_pattern_with_designation, $.recursive_pattern)),
      $.parenthesized_pattern,
      $.relational_pattern,
      $.or_pattern,
      $.and_pattern,
      $.list_pattern,
      $.type_pattern,
    ),

    // Uses '(' pattern ')' to create direct conflict with parenthesized_pattern
    _parenthesized_pattern_with_designation: $ => seq(
      '(',
      $.pattern,
      ')',
      $._variable_designation,
    ),

    // A constant pattern's expression stops before the relational operators, as in
    // the compiler: `x is null || y` is `(x is null) || y`, `x is 1 + 2` keeps the sum.
    // The constant of a pattern is an expression whose operators bind tighter
    // than the relational ones: the compiler parses it at shift precedence, so
    // `x is a + b == c` compares the pattern's result and `x is A.B ? p : q`
    // keeps `A.B` whole. Reducing the constant ends the pattern, so it competes
    // with every longer operator on precedence alone.
    constant_pattern: $ => choice(
      prec.left(PREC.REL, $.expression),
      alias($._name_invocation_pattern, $.invocation_expression),
    ),

    // The only invocation that is a constant: `x is nameof(Y)`. Any other
    // `Name(…)` in a pattern is a positional pattern (`x is Point(0, _)`), so the
    // invocation reading of a name loses wherever the positional one parses.
    _name_invocation_pattern: $ => choice(
      prec.dynamic(2, seq(
        field('function', alias('nameof', $.identifier)),
        field('arguments', $.argument_list),
      )),
      prec.dynamic(-1, seq(
        field('function', $._name),
        field('arguments', $.argument_list),
      )),
    ),

    discard: _ => '_',

    parenthesized_pattern: $ => seq('(', $.pattern, ')'),

    // `p is var (x, y)` deconstructs: a var pattern, not an is-expression `p is var`
    // invoked with `(x, y)` (whose `implicit_type` carries dynamic precedence 1).
    // `var x` keeps upstream's reading, a declaration_pattern typed `implicit_type`.
    var_pattern: $ => choice(
      seq('var', prec(1, choice($.discard, field('name', $._identifier)))),
      prec.dynamic(2, seq('var', $.parenthesized_variable_designation)),
    ),

    // Precedence above _variable_designation so `case int when x:` reduces
    // to a type pattern before `when` instead of using `when` as a name.
    type_pattern: $ => prec.right(2, field('type', $.type)),

    // The designation-less form outranks the one with a designation so that, on
    // `when`, the parser reduces here and lets `when_clause` take it instead of
    // reading `when` as the designation: `[var a] when Is(a) => ...`.
    list_pattern: $ => choice(
      prec.right(2, $._list_pattern_body),
      prec.right(1, seq($._list_pattern_body, $._variable_designation)),
    ),

    // `[` in a pattern always starts a list pattern: `x is []` is never a
    // constant collection expression.
    _list_pattern_body: $ => prec(1, seq(
      '[',
      optional(seq(
        commaSep1(choice($.pattern, $.slice_pattern)),
        optional(','),
      )),
      ']',
    )),

    // C# 11 slice pattern: `..` optionally followed by a subpattern that
    // binds the captured slice. `[a, .. var rest, z]`, `[..]` (bare),
    // `[.. List<int> rest]` (declaration_pattern), etc.
    slice_pattern: $ => choice(
      alias($._element_dotdot, '..'),
      prec.right(seq(alias($._element_dotdot, '..'), $.pattern)),
    ),

    recursive_pattern: $ => prec.left(choice(
      // name followed by positional pattern WITH variable designation
      prec.dynamic(1, seq(
        field('type', $._name),
        $.positional_pattern_clause,
        optional($.property_pattern_clause),
        $._variable_designation,
      )),
      // name followed by positional pattern WITHOUT variable designation
      prec.dynamic(1, seq(
        field('type', $._name),
        $.positional_pattern_clause,
        optional($.property_pattern_clause),
      )),
      // positional pattern with variable designation (no type prefix)
      prec.dynamic(1, seq(
        $.positional_pattern_clause,
        $._variable_designation,
      )),
      // positional pattern without variable designation (no type prefix)
      $.positional_pattern_clause,
      // other type followed by pattern clauses (type is required here to avoid ambiguity)
      seq(
        field('type', $.type),
        choice(
          seq(
            $.positional_pattern_clause,
            optional($.property_pattern_clause),
          ),
          $.property_pattern_clause,
        ),
        optional($._variable_designation),
      ),
      // no type, just pattern clauses (no variable designation to avoid conflict with above)
      seq(
        choice(
          seq(
            $.positional_pattern_clause,
            $.property_pattern_clause,
          ),
          $.property_pattern_clause,
        ),
        optional($._variable_designation),
      ),
    )),

    positional_pattern_clause: $ => prec(1, seq(
      '(',
      optional(commaSep($.subpattern)),
      ')',
    )),

    property_pattern_clause: $ => prec(1, seq(
      '{',
      commaSep($.subpattern),
      optional(','),
      '}',
    )),

    subpattern: $ => prec.right(seq(
      optional(
        choice(
          seq($.expression, ':'),
          seq($._identifier, ':'),
        ),
      ),
      $.pattern,
    )),

    // The operand is a shift-level expression: `x is > 0 && y` ends the pattern at `&&`.
    relational_pattern: $ => prec.left(PREC.REL, choice(
      seq('<', $.expression),
      seq('<=', $.expression),
      seq('>', $.expression),
      seq('>=', $.expression),
    )),

    // `not` binds tighter than `and` and `or`: `not null and not ""` is `(not null) and (not "")`.
    negated_pattern: $ => prec(PREC.UNARY, seq('not', $.pattern)),

    and_pattern: $ => prec.left(PREC.AND, seq(
      field('left', $.pattern),
      field('operator', 'and'),
      field('right', $.pattern),
    )),

    or_pattern: $ => prec.left(PREC.OR, seq(
      field('left', $.pattern),
      field('operator', 'or'),
      field('right', $.pattern),
    )),

    declaration_pattern: $ => seq(
      field('type', $.type),
      $._variable_designation,
    ),

    _variable_designation: $ => prec(1, choice(
      $.discard,
      $.parenthesized_variable_designation,
      field('name', $._identifier),
    )),

    parenthesized_variable_designation: $ => seq(
      '(',
      commaSep($._variable_designation),
      ')',
    ),

    expression: $ => choice(
      $.non_lvalue_expression,
      $.lvalue_expression,
    ),

    non_lvalue_expression: $ => choice(
      'base',
      $.binary_expression,
      $.interpolated_string_expression,
      $.conditional_expression,
      $.conditional_access_expression,
      $.literal,
      $._expression_statement_expression,
      $.is_expression,
      $.is_pattern_expression,
      $.as_expression,
      $.cast_expression,
      $.checked_expression,
      $.unsafe_expression,
      $.collection_expression,
      $.switch_expression,
      $.throw_expression,
      $.default_expression,
      $.lambda_expression,
      $.with_expression,
      $.sizeof_expression,
      $.typeof_expression,
      $.makeref_expression,
      $.ref_expression,
      $.reftype_expression,
      $.refvalue_expression,
      $.stackalloc_expression,
      $.range_expression,
      $.array_creation_expression,
      $.anonymous_method_expression,
      $.anonymous_object_creation_expression,
      $.implicit_array_creation_expression,
      $.implicit_object_creation_expression,
      $.implicit_stackalloc_expression,
      $.initializer_expression,
      $.query_expression,
      alias($.preproc_if_in_expression, $.preproc_if),
    ),

    lvalue_expression: $ => choice(
      'this',
      $._lvalue_core,
      // `*p` is a variable (§24.6.2). Its operand is a whole unary operand: `*p.q`
      // is `*(p.q)`. As an assignment target it is `_pointer_indirection_expression`.
      alias($._dereference_expression, $.prefix_unary_expression),
    ),

    // The variables that are not a dereference: an assignment target, an operand
    // of the dereference of an assignment target.
    _lvalue_core: $ => choice(
      $.member_access_expression,
      $.tuple_expression,
      $._simple_name,
      $.element_access_expression,
      alias($.bracketed_argument_list, $.element_binding_expression),
      alias($._parenthesized_lvalue_expression, $.parenthesized_expression),
      // C# 14 null-conditional assignment: `obj?.x = v`, `obj?[i] = v`.
      // https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14#null-conditional-assignment
      $.conditional_access_expression,
      // A variable named `async` where an expression starts and the keyword
      // could open a lambda: `F(a, async)`, `if (async)`, `await async`. The
      // lambda reading wins where both parse.
      $._async_identifier,
    ),

    _async_identifier: $ => prec(-2, prec.dynamic(-10, alias('async', $.identifier))),
    // Below `_async_identifier`: in a switch arm, `< async =>` ends the pattern.
    _async_implicit_parameter: $ => prec(-3, prec.dynamic(-10, alias('async', $.implicit_parameter))),

    // Covers error CS0201: Only assignment, call, increment, decrement, await, and new object expressions can be used as a statement
    _expression_statement_expression: $ => choice(
      $.assignment_expression,
      $.invocation_expression,
      $.postfix_unary_expression,
      $.prefix_unary_expression,
      $.await_expression,
      $.object_creation_expression,
      $.parenthesized_expression,
    ),

    assignment_expression: $ => seq(
      // A call returning by reference is assignable: `Unsafe.Add(ref p, 1) = v`.
      field('left', choice(
        'this',
        $._lvalue_core,
        $.invocation_expression,
        alias($._pointer_indirection_expression, $.prefix_unary_expression),
      )),
      field('operator', choice(...ASSIGNMENT_OPERATORS)),
      field('right', $.expression),
    ),

    // `x ??= #if A a; #else b; #endif`: the `;` is inside each branch.
    _assignment_ending_in_preproc: $ => seq(
      field('left', choice(
        'this',
        $._lvalue_core,
        $.invocation_expression,
        alias($._pointer_indirection_expression, $.prefix_unary_expression),
      )),
      field('operator', choice(...ASSIGNMENT_OPERATORS)),
      field('right', alias($.preproc_if_in_statement_tail, $.preproc_if)),
    ),

    binary_expression: $ => choice(
      ...[
        ['&&', PREC.LOGICAL_AND],
        ['||', PREC.LOGICAL_OR],
        ['>>', PREC.SHIFT],
        ['>>>', PREC.SHIFT],
        ['<<', PREC.SHIFT],
        ['&', PREC.AND],
        ['^', PREC.XOR],
        ['|', PREC.OR],
        ['+', PREC.ADD],
        ['-', PREC.ADD],
        ['*', PREC.MULT],
        ['/', PREC.MULT],
        ['%', PREC.MULT],
        ['<', PREC.REL],
        ['<=', PREC.REL],
        ['==', PREC.EQUAL],
        ['!=', PREC.EQUAL],
        ['>=', PREC.REL],
        ['>', PREC.REL],
      ].map(([operator, precedence]) =>
        prec.left(precedence, seq(
          field('left', $.expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $.expression),
        )),
      ),
      prec.right(PREC.COALESCING, seq(
        field('left', $.expression),
        field('operator', '??'),
        field('right', $.expression),
      )),
    ),

    postfix_unary_expression: $ => prec(PREC.POSTFIX, seq(
      $.expression,
      choice('++', '--', '!'),
    )),

    prefix_unary_expression: $ => prec(PREC.UNARY, seq(
      choice('++', '--', '+', '-', '!', '~', '^', '&'),
      $.expression,
    )),

    _dereference_expression: $ => prec(PREC.UNARY, seq('*', $.expression)),

    // `*` before an assignment target: `*p = v`, `*s.q = v`, `*p++ = v`, `*(T*)p = v`.
    // Everywhere else `*` is a prefix_unary_expression with a full operand. This
    // operand stops before `=`: `*(T*)p = 1` assigns to the dereference, it does
    // not dereference a cast of `p = 1`.
    _pointer_indirection_expression: $ => prec.right(PREC.UNARY, seq(
      '*',
      $._pointer_indirection_operand,
    )),

    _pointer_indirection_operand: $ => choice(
      $._lvalue_core,
      $.invocation_expression,
      // `*p++ = v`: the increment binds tighter than the dereference.
      $.postfix_unary_expression,
      // `*(p + 1) = v`; below `_parenthesized_lvalue_expression` where both parse.
      prec.dynamic(-2, $.parenthesized_expression),
      prec.dynamic(-2, alias($._pointer_cast_expression, $.cast_expression)),
      alias($._pointer_indirection_expression, $.prefix_unary_expression),
      alias($._address_of_expression, $.prefix_unary_expression),
      alias($._prefix_increment_expression, $.prefix_unary_expression),
    ),

    _pointer_cast_expression: $ => prec(PREC.CAST, seq(
      '(',
      field('type', $.pointer_type),
      choice(')', alias($._cast_close_paren, ')')),
      // fork.14: `*(int*)0 = v` (a null reference), `*(T**)this = null` (a struct
      // whose first field is a pointer)
      field('value', choice($._pointer_indirection_operand, $.integer_literal, 'this')),
    )),

    // `*--p = v`, `*++p = v`: an increment takes a variable.
    _prefix_increment_expression: $ => prec.right(PREC.UNARY, seq(
      choice('++', '--'),
      $._lvalue_core,
    )),

    // In the operand of a pointer cast that is itself dereferenced, `&` takes an
    // lvalue: `*(int*)&f = v` assigns through the cast, it does not take the
    // address of `f = v`. Everywhere else `&` is a prefix_unary_expression.
    _address_of_expression: $ => prec.right(PREC.UNARY, seq(
      '&',
      $._lvalue_core,
    )),

    query_expression: $ => seq($.from_clause, $._query_body),

    from_clause: $ => seq(
      'from',
      optional(field('type', $.type)),
      // fork.14: a range variable named `_`, `from _ in xs select _`
      field('name', choice($._identifier, alias($.discard, $.identifier))),
      'in',
      $.expression,
    ),

    _query_body: $ => prec.right(sep1(
      seq(
        repeat($._query_clause),
        $._select_or_group_clause,
      ),
      seq('into', $._identifier),
    )),

    _query_clause: $ => choice(
      $.from_clause,
      $.join_clause,
      $.let_clause,
      $.order_by_clause,
      $.where_clause,
    ),

    join_clause: $ => seq(
      'join',
      $._join_header,
      $._join_body,
      optional($.join_into_clause),
    ),

    _join_header: $ => seq(optional(field('type', $.type)), $._identifier, 'in', $.expression),

    _join_body: $ => seq('on', $.expression, 'equals', $.expression),

    join_into_clause: $ => seq('into', $._identifier),

    let_clause: $ => seq(
      'let',
      $._identifier,
      '=',
      $.expression,
    ),

    order_by_clause: $ => seq(
      'orderby',
      commaSep1($._ordering),
    ),

    _ordering: $ => seq(
      $.expression,
      optional(choice('ascending', 'descending')),
    ),

    where_clause: $ => seq('where', $.expression),

    _select_or_group_clause: $ => choice(
      $.group_clause,
      $.select_clause,
    ),

    group_clause: $ => seq('group', $.expression, 'by', $.expression),

    select_clause: $ => seq('select', $.expression),

    conditional_expression: $ => prec.right(PREC.CONDITIONAL, seq(
      field('condition', $.expression),
      '?',
      field('consequence', $.expression),
      ':',
      field('alternative', $.expression),
    )),

    conditional_access_expression: $ => choice(
      prec.right(PREC.DOT, seq(
        field('condition', $.expression),
        alias($._conditional_member_question, '?'),
        $.member_binding_expression,
      )),
      // `-a?[0]`, `(T)a?[0]`, `x + a?[0]`: the access binds like `a?.b`.
      prec.right(PREC.DOT, seq(
        field('condition', $.expression),
        alias($._conditional_element_question, '?'),
        alias($.bracketed_argument_list, $.element_binding_expression),
      )),
      prec.right(PREC.CONDITIONAL, seq(
        field('condition', $.expression),
        '?',
        choice(
          $.member_binding_expression,
          alias($.bracketed_argument_list, $.element_binding_expression),
        ),
      )),
    ),

    as_expression: $ => prec(PREC.REL, seq(
      field('left', $.expression),
      field('operator', 'as'),
      field('right', $.type),
    )),

    is_expression: $ => prec(PREC.REL, seq(
      field('left', $.expression),
      field('operator', 'is'),
      field('right', $.type),
    )),

    is_pattern_expression: $ => prec(PREC.REL, seq(
      field('expression', $.expression),
      'is',
      field('pattern', $.pattern),
    )),

    // §12.9.7: `(A)b` and `(A)(b)` are casts, `(A) - b` and `(A)[0]` are not. When
    // the parenthesized type could also be an expression, the cast is taken only
    // before a token that can start its operand and cannot continue an expression;
    // the scanner reads that token and lexes the `)` of such a cast. A type that is
    // never an expression casts whatever follows (`(int)-x`); where a parenthesized
    // expression also reads the text, `(A) - b`, that reading wins.
    cast_expression: $ => prec(PREC.CAST, choice(
      // A pointer type is never an expression, so `(T*)` always casts what follows.
      // Same prefix as the dereferenced cast of an assignment target, `*(T*)p = v`.
      seq(
        '(',
        field('type', $.pointer_type),
        choice(')', alias($._cast_close_paren, ')')),
        field('value', $.expression),
      ),
      prec.dynamic(1, seq(
        '(',
        field('type', $.type),
        alias($._cast_close_paren, ')'),
        field('value', $.expression),
      )),
      prec.dynamic(-1, seq(
        '(',
        field('type', $.type),
        ')',
        field('value', $.expression),
      )),
      // A generic type before a collection expression is a cast, as in Roslyn:
      // `(List<int>)[1, 2]`. Without type arguments, `(A)[0]` stays an element access.
      prec(0, prec.dynamic(1, seq(
        '(',
        field('type', choice($.generic_name, alias($._generic_qualified_name, $.qualified_name))),
        ')',
        field('value', $.collection_expression),
      ))),
    )),

    // C# 15: `unsafe(e)` evaluates `e` in an unsafe context.
    unsafe_expression: $ => seq('unsafe', '(', $.expression, ')'),

    checked_expression: $ => seq(
      choice('checked', 'unchecked'),
      '(',
      $.expression,
      ')',
    ),

    invocation_expression: $ => prec(PREC.INVOCATION, seq(
      field('function', $.expression),
      field('arguments', $.argument_list),
    )),

    switch_expression: $ => prec(PREC.SWITCH, seq(
      $.expression,
      'switch',
      $._switch_expression_body,
    )),
    _switch_expression_body: $ => seq(
      '{',
      commaSep($.switch_expression_arm),
      optional(','),
      '}',
    ),


    switch_expression_arm: $ => seq(
      $.pattern,
      optional($.when_clause),
      '=>',
      $.expression,
    ),

    when_clause: $ => seq('when', $.expression),

    await_expression: $ => prec.right(PREC.UNARY, seq(
      'await',
      $.expression,
    )),

    throw_expression: $ => seq('throw', $.expression),

    element_access_expression: $ => prec(PREC.POSTFIX, seq(
      field('expression', $.expression),
      field('subscript', $.bracketed_argument_list),
    )),

    interpolated_string_expression: $ => choice(
      seq(
        alias($.interpolation_regular_start, $.interpolation_start),
        alias($.interpolation_start_quote, '"'),
        repeat($._interpolated_string_content),
        alias($.interpolation_end_quote, '"'),
      ),
      seq(
        alias($.interpolation_verbatim_start, $.interpolation_start),
        alias($.interpolation_start_quote, '"'),
        repeat($._interpolated_verbatim_string_content),
        alias($.interpolation_end_quote, '"'),
      ),
      seq(
        alias($.interpolation_raw_start, $.interpolation_start),
        alias($.interpolation_start_quote, $.interpolation_quote),
        repeat($._interpolated_raw_string_content),
        alias($.interpolation_end_quote, $.interpolation_quote),
      ),
    ),

    _interpolated_string_content: $ => choice(
      alias($.interpolation_string_content, $.string_content),
      $.escape_sequence,
      $.interpolation,
    ),

    _interpolated_verbatim_string_content: $ => choice(
      alias($.interpolation_string_content, $.string_content),
      $.interpolation,
    ),

    _interpolated_raw_string_content: $ => choice(
      alias($.interpolation_string_content, $.string_content),
      $.interpolation,
    ),

    interpolation: $ => seq(
      alias($.interpolation_open_brace, $.interpolation_brace),
      $.expression,
      optional($.interpolation_alignment_clause),
      optional($.interpolation_format_clause),
      alias($.interpolation_close_brace, $.interpolation_brace),
    ),

    interpolation_alignment_clause: $ => seq(',', $.expression),

    // fork.14: an escaped quote in the format of a regular interpolated string,
    // `$"{d:HH:mm \"UTC\"z}"`.
    interpolation_format_clause: _ => seq(':', /([^}"\\]|\\["\\]?)+/),

    member_access_expression: $ => prec(PREC.DOT, choice(
      seq(
        field('expression', choice($.expression, $._predefined_type, $._name)),
        '.',
        field('name', $._simple_name),
      ),
      // `->` follows a pointer, never a type name: `a.b->c` is `(a.b)->c`.
      seq(
        field('expression', $.expression),
        '->',
        field('name', $._simple_name),
      ),
    )),

    member_binding_expression: $ => seq(
      '.',
      field('name', $._simple_name),
    ),

    // `new T` needs an argument list or an initializer (CS1526).
    object_creation_expression: $ => prec.right(seq(
      'new',
      field('type', $.type),
      choice(
        seq(field('arguments', $.argument_list), field('initializer', optional($.initializer_expression))),
        field('initializer', $.initializer_expression),
      ),
    )),

    // inline
    _object_creation_type: $ => choice(
      $._name,
      $.nullable_type,
      $._predefined_type,
    ),

    parenthesized_expression: $ => seq(
      '(',
      $.non_lvalue_expression,
      ')',
    ),

    _parenthesized_lvalue_expression: $ => seq(
      '(',
      choice(
        $.lvalue_expression,
        // fork.14: a ref conditional is a variable, `(c ? ref a : ref b) = v` (C# 7.2)
        alias($._ref_conditional_expression, $.conditional_expression),
      ),
      ')',
    ),

    _ref_conditional_expression: $ => prec.right(PREC.CONDITIONAL, seq(
      field('condition', $.expression),
      '?',
      field('consequence', $.ref_expression),
      ':',
      field('alternative', $.ref_expression),
    )),

    lambda_expression: $ => prec(-1, seq(
      $._lambda_expression_init,
      '=>',
      field('body', choice($.block, $.expression)),
    )),

    _lambda_expression_init: $ => prec(-1, choice(
      seq(
        repeat($._attribute_list),
        repeat(prec(-1, alias(choice('static', 'async'), $.modifier))),
        optional(field('type', $.type)),
        field('parameters', $._lambda_parameters),
      ),
      // fork.14: a parameter named `async` (no return type), `async async => await Run(async)`
      seq(
        repeat($._attribute_list),
        repeat(prec(-1, alias(choice('static', 'async'), $.modifier))),
        field('parameters', $._async_implicit_parameter),
      ),
    ),
    ),

    _lambda_parameters: $ => prec(-1, choice(
      $.parameter_list,
      $._implicit_parameter,
      // C# 14: `(ref x) => x`, `(out y) => ...`, `(text, out result) => ...`
      // The opening '(' is recognized via the external _lambda_paren_open
      // token, which the scanner only emits when it can confirm a closing
      // ')=>' follows a parameter list containing at least one modifier.
      $._implicit_parameter_list_with_modifiers,
    )),

    // C# 14 simple-lambda parameter list with modifiers. Each element is
    // either a bare identifier or one or more modifiers (scoped/ref/out/in/
    // readonly) followed by an identifier. The opening token is the
    // external _lambda_paren_open; the closing ')' is the regular literal.
    _implicit_parameter_list_with_modifiers: $ => seq(
      $._lambda_paren_open,
      commaSep1(choice(
        seq(
          repeat1(alias(
            choice('scoped', 'ref', 'out', 'in', 'readonly'),
            $.modifier,
          )),
          $._implicit_parameter,
        ),
        $._implicit_parameter,
      )),
      ')',
    ),

    array_creation_expression: $ => prec.dynamic(PREC.UNARY, seq(
      'new',
      field('type', $.array_type),
      optional($.initializer_expression),
    )),

    anonymous_method_expression: $ => seq(
      repeat(prec(-1, alias(choice('static', 'async'), $.modifier))),
      'delegate',
      optional(field('parameters', $.parameter_list)),
      $.block,
    ),

    anonymous_object_creation_expression: $ => seq(
      'new',
      '{',
      commaSep($._anonymous_object_member_declarator),
      optional(','),
      '}',
    ),

    _anonymous_object_member_declarator: $ => choice(
      seq($._identifier, '=', $.expression),
      $.expression,
    ),

    implicit_array_creation_expression: $ => seq(
      'new',
      '[',
      repeat(','),
      ']',
      $.initializer_expression,
    ),

    implicit_object_creation_expression: $ => prec.right(seq(
      'new',
      $.argument_list,
      optional($.initializer_expression),
    )),

    implicit_stackalloc_expression: $ => seq(
      'stackalloc',
      '[',
      ']',
      $.initializer_expression,
    ),

    collection_expression: $ => seq(
      '[',
      optional($._collection_items),
      ']',
    ),

    // A list of elements in which `#if` blocks may hold whole comma-terminated
    // elements: `[ 1, #if X 2, 3, #endif ]`. Roslyn treats a directive as
    // trivia, so the comma inside the block is legal.
    _collection_items: $ => choice(
      seq(
        repeat1(choice(
          seq($.collection_element, ','),
          alias($.preproc_if_in_collection, $.preproc_if),
        )),
        optional($.collection_element),
      ),
      $.collection_element,
    ),

    collection_element: $ => choice(
      $.expression_element,
      $.spread_element,
      $.with_element,
    ),

    // C# 15: `[with(capacity), a, b]` passes arguments to the collection's
    // constructor or factory. At the start of an element `with(` is never a call.
    with_element: $ => prec(1, seq('with', $.argument_list)),

    expression_element: $ => prec(1, $.expression),

    spread_element: $ => seq(alias($._element_dotdot, '..'), $.expression),

    // `..` that opens an element of a collection expression or a list pattern.
    // There it always starts a spread (or slice) whose operand is a whole
    // expression: `[.. a ?? []]` spreads `a ?? []`, it does not hold the range
    // `..a`. A range in that position needs parentheses: `[(..a)]`.
    _element_dotdot: _ => token(prec(1, '..')),

    initializer_expression: $ => seq(
      '{',
      optional($._initializer_items),
      '}',
    ),

    // Same shape as `_collection_items`: `{ a, #if X b, #endif }`.
    _initializer_items: $ => choice(
      seq(
        repeat1(choice(
          seq($.expression, ','),
          alias($.preproc_if_in_initializer, $.preproc_if),
        )),
        optional($.expression),
      ),
      $.expression,
    ),

    declaration_expression: $ => prec.dynamic(1, seq(
      field('type', $.type),
      field('name', $._identifier),
    )),

    default_expression: $ => prec.right(seq(
      'default',
      optional(seq(
        '(',
        field('type', $.type),
        ')',
      )),
    )),

    with_expression: $ => prec.left(PREC.WITH, seq(
      $.expression,
      'with',
      $._with_body,
    )),
    _with_body: $ => seq(
      '{',
      commaSep($.with_initializer),
      optional(','),
      '}',
    ),

    with_initializer: $ => seq($._identifier, '=', $.expression),

    sizeof_expression: $ => seq(
      'sizeof',
      '(',
      field('type', $.type),
      ')',
    ),

    typeof_expression: $ => seq(
      'typeof',
      '(',
      field('type', $.type),
      ')',
    ),

    makeref_expression: $ => seq(
      '__makeref',
      '(',
      $.expression,
      ')',
    ),

    ref_expression: $ => seq('ref', $.expression),

    reftype_expression: $ => seq(
      '__reftype',
      '(',
      $.expression,
      ')',
    ),

    refvalue_expression: $ => seq(
      '__refvalue',
      '(',
      field('value', $.expression),
      ',',
      field('type', $.type),
      ')',
    ),

    stackalloc_expression: $ => prec.left(seq(
      'stackalloc',
      field('type', $.array_type),
      optional($.initializer_expression),
    )),

    range_expression: $ => prec.right(PREC.RANGE, seq(
      optional($.expression),
      '..',
      optional($.expression),
    )),

    tuple_expression: $ => seq(
      '(',
      commaSep2(alias($._tuple_argument, $.argument)),
      ')',
    ),

    literal: $ => choice(
      $.null_literal,
      $.character_literal,
      $.integer_literal,
      $.real_literal,
      $.boolean_literal,
      $.string_literal,
      $.verbatim_string_literal,
      $.raw_string_literal,
    ),

    null_literal: _ => 'null',

    character_literal: $ => seq(
      '\'',
      choice($.character_literal_content, $.escape_sequence),
      '\'',
    ),

    character_literal_content: $ => token.immediate(/[^'\\]/),

    integer_literal: _ => token(seq(
      choice(
        decimalDigitSequence, // Decimal
        (/0[xX][0-9a-fA-F_]*[0-9a-fA-F]+/), // Hex
        (/0[bB][01_]*[01]+/), // Binary
      ),
      optional(/([uU][lL]?|[lL][uU]?)/),
    )),

    real_literal: _ => {
      const suffix = /[fFdDmM]/;
      const exponent = /[eE][+-]?[0-9][0-9_]*/;
      return token(choice(
        seq(
          decimalDigitSequence,
          '.',
          decimalDigitSequence,
          optional(exponent),
          optional(suffix),
        ),
        seq(
          '.',
          decimalDigitSequence,
          optional(exponent),
          optional(suffix),
        ),
        seq(
          decimalDigitSequence,
          exponent,
          optional(suffix),
        ),
        seq(
          decimalDigitSequence,
          suffix,
        ),
      ));
    },

    string_literal: $ => seq(
      '"',
      repeat(choice(
        $.string_literal_content,
        $.escape_sequence,
      )),
      '"',
      optional($.string_literal_encoding),
    ),

    string_literal_content: _ => token.immediate(prec(1, /[^"\\\n]+/)),

    escape_sequence: _ => token(choice(
      /\\x[0-9a-fA-F]{1,4}/,
      /\\u[0-9a-fA-F]{4}/,
      /\\U[0-9a-fA-F]{8}/,
      /\\[abefnrtv'\"\\\?0]/,
    )),

    string_literal_encoding: _ => token.immediate(stringEncoding),

    verbatim_string_literal: _ => token(seq(
      '@"',
      repeat(choice(
        /[^"]/,
        '""',
      )),
      '"',
      optional(stringEncoding),
    )),

    raw_string_literal: $ => seq(
      $.raw_string_start,
      $.raw_string_content,
      $.raw_string_end,
      optional(stringEncoding),
    ),

    boolean_literal: _ => choice('true', 'false'),

    _identifier_token: _ => token(seq(optional('@'), /(\p{XID_Start}|_|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})(\p{XID_Continue}|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})*/)),

    // fork.14: a name. The token itself is aliased to `identifier`, so every
    // `identifier` is a leaf, also a contextual keyword used as a name (`int type`,
    // `var var = 1`). `_identifier` and `_reserved_identifier` keep the parse
    // structure of the former `identifier` rule: the GLR choices that depend on it
    // (`o is R(E.A)`, type or constant pattern) and every other tree are unchanged.
    _identifier: $ => choice(
      alias($._identifier_token, $.identifier),
      $._reserved_identifier,
    ),

    _reserved_identifier: $ => alias($._contextual_keyword, $.identifier),

    // A lambda parameter without parentheses, also a leaf (`type => type.Name`).
    // Below `_identifier`: in a switch arm, `Name =>` ends the pattern.
    _implicit_parameter: $ => prec(-1, alias(
      choice($._identifier_token, $._contextual_keyword),
      $.implicit_parameter,
    )),

    // Contextual keywords that are names outside their construct. Inlined, so
    // each use aliases the keyword token itself.
    _contextual_keyword: _ => choice(
      'alias',
      'nameof',
      'allows',
      'ascending',
      'by',
      prec.dynamic(-1, 'closed'),
      'descending',
      'equals',
      // attribute_target_specifier keywords — contextual only when followed
      // by `:` in `[target: Attr]` position. Anywhere else they're
      // identifiers. Without listing them here the LR table preferred the
      // literal-keyword interpretation, breaking `[type]`, `[field]`, etc.
      // as collection_expression elements. Excludes `'event'` and `'return'`
      // from the attribute_target_specifier choice — those are real C#
      // keywords and must not be accepted as identifiers anywhere else.
      'field',
      'file',
      'from',
      'global',
      'group',
      'into',
      'join',
      'let',
      'method',
      'notnull',
      'on',
      'orderby',
      'param',
      // Contextual keywords that are ordinary names outside their construct:
      // `var with = ...` (with-expressions), `var partial = ...` (partial types)
      // and `required = 0;` (required members). Where both readings parse, as in
      // `public partial C(int x);`, the modifier reading wins.
      prec.dynamic(-1, 'partial'),
      prec.dynamic(-1, 'nint'),
      prec.dynamic(-1, 'nuint'),
      'property',
      // fork.15: `record.SetValue(1, v);` where a record declaration can start (an `#if`
      // group in a method body, a top-level statement). The declaration wins where both parse.
      prec.dynamic(-1, 'record'),
      prec.dynamic(-1, 'required'),
      prec.dynamic(-1, 'safe'),
      'scoped',
      'select',
      'type',
      'typevar',
      prec.dynamic(-1, 'union'),
      'unmanaged',
      'var',
      'when',
      'where',
      'with',
      'yield',
    ),

    // Preprocessor

    ...preprocIf('', $ => $.declaration),
    ...preprocIf('_in_top_level', $ => choice($._top_level_item_no_statement, $.statement)),
    ...preprocIf('_in_expression', $ => $.expression, -2, false),
    ...preprocIf('_in_statement_tail', $ => seq($.expression, ';'), 0, false),
    ...preprocIf('_in_function_body', $ => seq(repeat($.type_parameter_constraints_clause), $._plain_function_body), 0, false),
    // The block opens with an external `#if` that the scanner only emits when the
    // first thing inside is `else`, so a plain `#if` after an if-statement is
    // still a statement-level block.
    ...preprocIf('_in_else', $ => seq('else', $.statement), 0, false, $ => $._preproc_else_if_start),
    ...preprocIf('_in_collection', $ => $._collection_items, -2, false),
    ...preprocIf('_in_argument_list', $ => $._argument_items, -2, false),
    ...preprocIf('_in_attribute_argument_list', $ => $._attribute_argument_items, -2, false),
    ...preprocIf('_in_initializer', $ => $._initializer_items, -2, false),
    // One member as upstream (`A, #if X B #endif, C`), or several with their
    // commas (`A, #if X B, C, #endif }`).
    ...preprocIf('_in_enum_member_declaration', $ => seq(commaSep1($.enum_member_declaration), optional(',')), 0, false),
    ...preprocIf('_in_attribute_list', $ => $.attribute_list, -1),
    ...preprocIf('_in_accessor_list', $ => $.accessor_declaration),

    _preproc_line_end: $ => choice(/\n/, $._preproc_eof),

    // `#if <condition>` of a block read with its first branch active (see externals).
    preproc_if_directive: $ => seq(
      alias($._preproc_fallback_if, '#if'),
      field('condition', $._preproc_expression),
      $._preproc_line_end,
    ),

    preproc_arg: _ => token(prec(-1, /\S([^/\n]|\/[^*]|\\\r?\n)*/)),
    // fork.15: the text of `#region`, `#endregion`, `#error` and `#warning` is a
    // message that runs to the end of the line (C# spec, pp_message): `#region
    // text/*` opens no comment. A comment that starts the text stays a comment.
    _preproc_message: _ => token(prec(-1, /\S[^\n]*/)),
    preproc_directive: _ => /#[ \t]*[a-zA-Z0-9]\w*/,

    _preproc_expression: $ => choice(
      $._identifier,
      $.boolean_literal,
      $.integer_literal,
      $.character_literal,
      alias($.preproc_unary_expression, $.unary_expression),
      alias($.preproc_binary_expression, $.binary_expression),
      alias($.preproc_parenthesized_expression, $.parenthesized_expression),
    ),

    preproc_parenthesized_expression: $ => seq(
      '(',
      $._preproc_expression,
      ')',
    ),

    preproc_unary_expression: $ => prec.left(PREC.UNARY, seq(
      field('operator', '!'),
      field('argument', $._preproc_expression),
    )),

    preproc_binary_expression: $ => {
      const table = [
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        ['==', PREC.EQUAL],
        ['!=', PREC.EQUAL],
      ];

      return choice(...table.map(([operator, precedence]) => {
        return prec.left(precedence, seq(
          field('left', $._preproc_expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $._preproc_expression),
        ));
      }));
    },

    preproc_region: $ => seq(
      preprocessor('region'),
      optional(field('content', alias($._preproc_message, $.preproc_arg))),
      $._preproc_line_end,
    ),

    preproc_endregion: $ => seq(
      preprocessor('endregion'),
      optional(field('content', alias($._preproc_message, $.preproc_arg))),
      $._preproc_line_end,
    ),

    // A file name has no escape sequences: `"C:\dir\"` is complete.
    _preproc_file_name: $ => seq(
      '"',
      optional(alias(token.immediate(prec(1, /[^"\r\n]+/)), $.string_literal_content)),
      token.immediate('"'),
    ),

    preproc_line: $ => seq(
      preprocessor('line'),
      choice(
        'default',
        'hidden',
        seq($.integer_literal, optional(alias($._preproc_file_name, $.string_literal))),
        seq(
          '(', $.integer_literal, ',', $.integer_literal, ')',
          '-',
          '(', $.integer_literal, ',', $.integer_literal, ')',
          optional($.integer_literal),
          alias($._preproc_file_name, $.string_literal),
        ),
      ),
      $._preproc_line_end,
    ),

    preproc_pragma: $ => seq(
      preprocessor('pragma'),
      choice(
        seq('warning',
          choice('disable', 'restore'),
          commaSep(
            choice(
              $._identifier,
              $.integer_literal,
            ))),
        seq('checksum', $.string_literal, $.string_literal, $.string_literal),
        // Other pragma text is implementation-defined (C# spec, pragma
        // directives): a compiler that does not understand it may warn, never
        // fail, e.g. `#pragma warning suppress 56503` (CS1634, a warning).
        // A leading word is lexed as a name (keywords are valid here), the
        // rest of the line is `content`.
        seq(
          optional('warning'),
          optional($._identifier),
          optional(field('content', $.preproc_arg)),
        ),
      ),
      $._preproc_line_end,
    ),

    preproc_nullable: $ => seq(
      preprocessor('nullable'),
      choice('enable', 'disable', 'restore'),
      optional(choice('annotations', 'warnings')),
      $._preproc_line_end,
    ),

    preproc_error: $ => seq(
      preprocessor('error'),
      alias($._preproc_message, $.preproc_arg),
      $._preproc_line_end,
    ),

    preproc_warning: $ => seq(
      preprocessor('warning'),
      alias($._preproc_message, $.preproc_arg),
      $._preproc_line_end,
    ),

    preproc_define: $ => seq(
      preprocessor('define'),
      $.preproc_arg,
      $._preproc_line_end,
    ),

    preproc_undef: $ => seq(
      preprocessor('undef'),
      $.preproc_arg,
      $._preproc_line_end,
    ),

    shebang_directive: _ => token(seq('#!', /.*/)),

    // C# 14 / .NET 10 file-based apps directives. The compiler ignores them;
    // the .NET SDK reads them. Structure follows the SDK spec:
    // https://github.com/dotnet/sdk/blob/main/documentation/general/dotnet-run-file.md
    //
    //   #:package Name@Version     #:sdk Name@Version     #:property Name=Value
    //   #:project path             #:ref path             #:include glob    ...
    //
    // `package`, `sdk` and `property` split into name, separator and value.
    // Any other kind (including unknown ones) takes the rest of the line as
    // its value. Kinds are immediate tokens only valid right after `#:`, so
    // they never reserve these words elsewhere.
    ignored_directive: $ => seq(
      '#:',
      optional(choice(
        seq(
          field('kind', choice(
            alias(token.immediate('package'), $.directive_kind),
            alias(token.immediate('sdk'), $.directive_kind),
            alias(token.immediate('property'), $.directive_kind),
          )),
          optional(seq(
            field('name', $.directive_name),
            optional(field('separator', $.directive_separator)),
            optional(field('value', $.directive_value)),
          )),
        ),
        seq(
          field('kind', alias(token.immediate(/[A-Za-z_][A-Za-z0-9_-]*/), $.directive_kind)),
          optional(field('value', $.directive_value)),
        ),
        // Not a well-formed directive (e.g. `#: package X`): still ignored by
        // the compiler, so keep the rest of the line as an unstructured value.
        field('value', alias(token.immediate(/[ \t]+[^\s]([^\r\n]*[^\s])?/), $.directive_value)),
      )),
      $._preproc_line_end,
    ),

    directive_name: _ => token(choice(
      /[^\s@="]+/,
      /"([^"\\\n]|\\.)*"/,
    )),

    // `@` for package/sdk versions, `=` for property values. A dedicated
    // token (rather than reusing the C# `@`/`=` literals) keeps these
    // directives from perturbing GLR tie-breaks elsewhere in the grammar.
    directive_separator: _ => token(/[@=]/),

    directive_value: _ => token(/[^\s@=]([^\r\n]*[^\s])?/),

    comment: _ => token(choice(
      seq('//', /[^\n\r]*/),
      seq(
        '/*',
        /[^*]*\*+([^/*][^*]*\*+)*/,
        '/',
      ),
    )),
  },
});

/**
 * Creates a preprocessor regex rule
 *
 * @param {RegExp | Rule | string} command
 *
 * @returns {AliasRule}
 */
function preprocessor(command) {
  return alias(new RegExp('#[ \t]*' + command), '#' + command);
}

/**
 *
 * @param {string} suffix
 *
 * @param {RuleBuilder<string>} content
 *
 * @param {number} precedence
 *
 * @param {boolean} rep
 *
 * @param {RuleBuilder<string>|null} ifToken external token opening the block (default `#if`)
 *
 * @returns {RuleBuilders<string, string>}
 */
function preprocIf(suffix, content, precedence = 0, rep = true, ifToken = null) {
  /**
   *
   * @param {GrammarSymbols<string>} $
   *
   * @returns {ChoiceRule}
   */
  function alternativeBlock($) {
    return choice(
      suffix ? alias($['preproc_else' + suffix], $.preproc_else) : $.preproc_else,
      suffix ? alias($['preproc_elif' + suffix], $.preproc_elif) : $.preproc_elif,
    );
  }

  return {
    ['preproc_if' + suffix]: $ => prec(precedence, seq(
      ifToken ? alias(ifToken($), '#if') : alias($._preproc_if_start, '#if'),
      field('condition', $._preproc_expression),
      $._preproc_line_end,
      rep ? repeat(content($)) : optional(content($)),
      field('alternative', optional(alternativeBlock($))),
      alias($._preproc_endif, '#endif'),
    )),

    ['preproc_else' + suffix]: $ => prec(precedence, seq(
      preprocessor('else'),
      rep ? repeat(content($)) : optional(content($)),
    )),

    ['preproc_elif' + suffix]: $ => prec(precedence, seq(
      preprocessor('elif'),
      field('condition', $._preproc_expression),
      $._preproc_line_end,
      rep ? repeat(content($)) : optional(content($)),
      field('alternative', optional(alternativeBlock($))),
    )),
  };
}

/**
 * Creates an argument, which may declare a variable after `out`
 *
 * @param {GrammarSymbols<string>} $
 *
 * @param {number} declarationPrecedence dynamic precedence of a declaration
 * that does not follow `out`
 *
 * @returns {PrecRule}
 */
function argumentRule($, declarationPrecedence) {
  return prec(1, seq(
    // fork.14: a parameter named `async`, `Find(key, async: true)`
    optional(seq(field('name', choice($._identifier, $._async_identifier)), ':')),
    choice(
      seq('out', choice($.expression, $.declaration_expression)),
      seq(
        optional(choice('ref', 'in')),
        choice($.expression, prec.dynamic(declarationPrecedence, $.declaration_expression)),
      ),
    ),
  ));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma, each rule
 * and comma in the field `name`.
 *
 * Fork change (fork.24): replaces `field(name, commaSep1(rule))`, whose field sat on
 * a hidden repeat; same tree and node types.
 *
 * @param {string} name
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep1Field(name, rule) {
  return seq(field(name, rule), repeat(field(name, seq(',', rule))));
}

/**
 * Creates a rule to match two or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep2(rule) {
  return seq(rule, repeat1(seq(',', rule)));
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

/**
 * Creates a rule to match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {SeqRule}
 */
function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

/**
 * Creates a rule to optionally match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {ChoiceRule}
 */
function sep(rule, separator) {
  return optional(sep1(rule, separator));
}
