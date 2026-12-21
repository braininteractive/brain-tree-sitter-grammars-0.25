/**
 * @file C grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// fork: the dynamic precedence of a structural conditional group (see the externals)
const PREC_STRUCTURAL_GROUP = 1000;

const PREC = {
  PAREN_DECLARATOR: -10,
  ASSIGNMENT: -2,
  CONDITIONAL: -1,
  DEFAULT: 0,
  LOGICAL_OR: 1,
  LOGICAL_AND: 2,
  INCLUSIVE_OR: 3,
  EXCLUSIVE_OR: 4,
  BITWISE_AND: 5,
  EQUAL: 6,
  RELATIONAL: 7,
  OFFSETOF: 8,
  SHIFT: 9,
  ADD: 10,
  MULTIPLY: 11,
  CAST: 12,
  SIZEOF: 13,
  UNARY: 14,
  CALL: 15,
  FIELD: 16,
  SUBSCRIPT: 17,
};

module.exports = grammar({
  name: 'c',

  conflicts: $ => [
    [$.declaration, $.storage_class_specifier], // fork: C23 `auto` type inference
    // fork: annotation macros (`macro_modifier`) make these GLR ambiguities
    [$._leading_macro_modifier, $.macro_declarator, $.abstract_macro_declarator],
    [$._macro_modifier_name, $._declarator, $.type_specifier],
    [$._macro_modifier_name, $._declarator, $.type_specifier, $.macro_type_specifier],
    [$.type_specifier, $._macro_type_argument],
    [$.sized_type_specifier, $._macro_sized_type_argument],
    [$._macro_modifier_name, $._field_declarator],
    [$._leading_macro_modifier, $.abstract_macro_declarator],
    [$._macro_modifier_name, $.type_specifier, $.macro_type_specifier],
    [$._macro_name_call, $.type_specifier, $.macro_type_specifier],
    [$._macro_modifier_name, $._type_declarator],
    [$._macro_modifier_name, $._annotated_pointer_declarator],
    [$.declaration, $._macro_modifier_name, $.init_declarator],
    [$._macro_modifier_name, $._declarator],
    [$._macro_invocation_call, $.expression],
    [$._macro_modifier_name, $.sized_type_specifier],
    [$._macro_modifier_name, $.type_specifier],
    [$._macro_invocation, $._top_level_macro_statement],
    [$._macro_invocation, $._top_level_expression_statement],
    [$._macro_declaration, $._declaration_modifiers],
    [$._macro_invocation, $.concatenated_string],
    [$._macro_invocation, $._macro_modifier_name],
    [$._macro_invocation, $._macro_modifier_name, $.sized_type_specifier],
    [$._macro_invocation, $.type_specifier],
    [$._macro_invocation, $.type_specifier, $.expression],
    [$._macro_invocation, $.expression],
    [$._macro_invocation, $.type_specifier, $.expression, $.macro_type_specifier],
    [$._macro_invocation, $._macro_modifier_name, $.type_specifier],
    [$._macro_invocation, $.type_specifier, $._top_level_expression_statement],
    [$.type_specifier, $._declarator],
    [$.type_specifier, $._declarator, $.macro_type_specifier],
    [$.type_specifier, $.expression],
    [$.type_specifier, $.expression, $.macro_type_specifier],
    [$.type_specifier, $.macro_type_specifier],
    [$.type_specifier, $.sized_type_specifier],
    [$.sized_type_specifier],
    [$.attributed_statement],
    [$._declaration_modifiers, $.attributed_statement],
    [$.enum_specifier],
    [$.type_specifier, $._old_style_parameter_list],
    [$.parameter_list, $._old_style_parameter_list],
    [$.function_declarator, $._function_declaration_declarator],
    [$._block_item, $.statement],
    [$._top_level_item, $._top_level_statement],
    [$.type_specifier, $._top_level_expression_statement],
    [$.type_qualifier, $.extension_expression],
  ],

  // fork: whole-line upper-case macros, decided lexically by src/scanner.c (see src/macro_line.h)
  externals: $ => [
    $._macro_line_name,
    $._macro_line_call_name,
    $._macro_line_arguments,
    $._macro_line_statement_name,
    $._macro_line_statement_arguments,
    // fork: a conditional group the grammar cannot take where it stands (`#if X` / `b_(x),` /
    // `#endif` in an initializer, half a parameter list or an expression) is read as the compiler
    // reads it with its first branch active: `preproc_if_directive` (the `#if` line), the code,
    // then `preproc_inactive_branch` (`#elif` / `#else` to the `#endif`) or
    // `preproc_endif_directive`, all extras read by src/scanner.c (see src/preproc.h). Wherever a
    // structural `preproc_if` / `preproc_ifdef` is valid it is lexed and parsed as upstream does:
    // the three markers, never produced, tell the scanner where a structural group may start, is
    // open, or a directive line has yet to end.
    $._preproc_group_start,
    $._preproc_group_open,
    $._preproc_line_end,
    $.preproc_if_directive,
    $.preproc_inactive_branch,
    $.preproc_endif_directive,
    // fork: a well-known annotation macro that takes arguments, `__printf(1, 2)`, `__aligned(8)`,
    // recognised by name by src/scanner.c (see src/known_macros.h)
    $._known_macro_name,
    // fork: a macro that expands to a function head, `SYSCALL_DEFINE1(close, unsigned int, fd) {`
    // (src/known_macros.h)
    $._function_macro_name,
  ],

  extras: $ => [
    /\s|\\\r?\n/,
    $.comment,
    $.preproc_if_directive,
    $.preproc_inactive_branch,
    $.preproc_endif_directive,
  ],

  inline: $ => [
    $._initializer_list_element,
    $._initializer_list_directive,
    $._enumerator_list_directive,
    $._leading_macro_type,
    $._type_identifier,
    $._field_identifier,
    $._statement_identifier,
    $._non_case_statement,
    $._assignment_left_expression,
    $._expression_not_binary,
  ],

  supertypes: $ => [
    $.expression,
    $.statement,
    $.type_specifier,
    $._declarator,
    $._field_declarator,
    $._type_declarator,
    $._abstract_declarator,
  ],

  word: $ => $.identifier,

  rules: {
    translation_unit: $ => repeat($._top_level_item),

    // Top level items are block items with the exception of the expression statement
    _top_level_item: $ => choice(
      $.function_definition,
      alias($._old_style_function_definition, $.function_definition),
      $.linkage_specification,
      $.declaration,
      $._top_level_statement,
      $.attributed_statement,
      $.type_definition,
      $._empty_declaration,
      $.preproc_if,
      $.preproc_ifdef,
      $.preproc_include,
      $.preproc_def,
      $.preproc_function_def,
      $.preproc_call,
      alias($._macro_invocation, $.expression_statement),
      alias($._macro_line, $.expression_statement),
      alias($._macro_line_statement, $.expression_statement),
      alias($._macro_declaration, $.declaration),
      alias($._macro_initialized_declaration, $.declaration),
      alias($._macro_function_definition, $.function_definition),
      alias($._extern_c_open, $.preproc_ifdef),
      alias($._extern_c_close, $.preproc_ifdef),
      alias($._extern_c_open_if, $.preproc_if),
      alias($._extern_c_close_if, $.preproc_if),
    ),

    // fork: storage class + a macro that expands to a definition, `static DEFINE_MUTEX(lock);`,
    // `static const DECLARE_TLV_DB_SCALE(tlv, -4650, 150, 0);`
    _macro_declaration: $ => prec.dynamic(-15, seq(
      repeat1(choice($.storage_class_specifier, $.type_qualifier)),
      field('declarator', choice(
        alias($._macro_name_call, $.call_expression),
        // fork: with an initializer, `static DEFINE_PER_CPU(int, irq) = -1;`
        alias($._macro_init_declarator, $.init_declarator),
      )),
      ';',
    )),
    // fork: a macro that expands to a variable's declarator, with an initializer list and no storage
    // class, `DEFINE_PER_CPU(struct cpu_hw_events, events) = { .enabled = 1 };`,
    // `DECLARE_BITMAP(map, NR) = { 0 };` (with an expression, `F(x) = 1;` stays an assignment)
    _macro_initialized_declaration: $ => prec.dynamic(-15, seq(
      field('declarator', alias($._macro_init_list_declarator, $.init_declarator)),
      ';',
    )),
    _macro_init_declarator: $ => seq(
      field('declarator', alias($._macro_name_call, $.call_expression)),
      repeat($.macro_modifier),
      '=',
      field('value', choice($.initializer_list, $.expression)),
    ),
    _macro_init_list_declarator: $ => seq(
      field('declarator', $.call_expression),
      '=',
      field('value', $.initializer_list),
    ),

    // fork: a function definition headed by a macro that expands to a function's type, name and
    // parameters, `SYSCALL_DEFINE2(stat, const char __user *, filename, struct stat __user *, statbuf) {`,
    // named by src/scanner.c (src/known_macros.h), read as tree-sitter-cpp reads it: the macro's
    // arguments as parameters
    _macro_function_definition: $ => seq(
      field('declarator', alias($._macro_function_declarator, $.function_declarator)),
      field('body', $.compound_statement),
    ),
    _macro_function_declarator: $ => seq(
      field('declarator', alias($._function_macro_name, $.identifier)),
      field('parameters', $.parameter_list),
    ),
    // a plain `NAME(args)`: no template or other expression may follow the storage class
    _macro_name_call: $ => seq(field('function', $.identifier), field('arguments', $.argument_list)),

    // fork: the C++ guard split across two conditionals,
    // `#ifdef __cplusplus` / `extern "C" {` / `#endif` ... `#ifdef __cplusplus` / `}` / `#endif`
    _extern_c_open: $ => seq(
      $._preproc_ifdef_head,
      'extern',
      $.string_literal,
      '{',
      endifDirective($),
    ),
    _extern_c_close: $ => seq(
      $._preproc_ifdef_head,
      '}',
      endifDirective($),
    ),
    _extern_c_open_if: $ => seq(
      $._preproc_if_head,
      'extern',
      $.string_literal,
      '{',
      endifDirective($),
    ),
    _extern_c_close_if: $ => seq(
      $._preproc_if_head,
      '}',
      endifDirective($),
    ),

    // fork: the opening line of a structural conditional group. Its dynamic precedence makes a
    // parse version that takes the group structurally win, from that line on, over one that reads it
    // with the first branch active (see the externals).
    _preproc_if_head: $ => prec.dynamic(PREC_STRUCTURAL_GROUP, seq(
      ifDirective($),
      field('condition', $._preproc_expression),
      conditionEnd($),
    )),
    _preproc_ifdef_head: $ => prec.dynamic(PREC_STRUCTURAL_GROUP, seq(
      choice(preprocessor('ifdef'), preprocessor('ifndef')),
      field('name', $.identifier),
    )),

    // fork: a macro invocation line with no `;` (the macro supplies it, or expands to nothing):
    // `__SC_COMP(nr, sys_x, compat_x)`, `EXPORT_SYMBOL(f)`, `BEGIN_NAMESPACE`. Read as an
    // expression_statement without its `;`, only when nothing else parses.
    // (very low dynamic precedence: any declaration or expression reading wins, even through a
    // parenthesized declarator)
    _macro_invocation: $ => choice(prec.dynamic(-15, $.call_expression), prec.dynamic(-30, $.identifier)),
    _macro_invocation_call: $ => prec.dynamic(-15, seq($.call_expression)),

    // fork: a whole-line upper-case macro, `EXPORT_SYMBOL(f)`, `Q_OBJECT`, `DISALLOW_COPY(Foo)`, read
    // as an expression_statement without `;`. The external scanner emits the name only when the
    // whole line is the macro and the next line starts a new item (see src/macro_line.h), so the
    // reading adds no GLR version. Arguments that cannot all be expressions
    // (`STACK_OF(const SSL_CIPHER)`, `LIST(void *, n)`) are kept as one token.
    _macro_line: $ => choice(
      alias($._macro_line_name, $.identifier),
      alias($._macro_line_call, $.call_expression),
    ),
    _macro_line_call: $ => seq(
      field('function', alias($._macro_line_call_name, $.identifier)),
      field('arguments', choice($.argument_list, alias($._macro_line_arguments, $.argument_list))),
    ),
    // `MOCK_METHOD(int, f, (), (override));`: arguments that cannot all be expressions, then `;`
    // (not in struct bodies, where `NAME(int x);` is a constructor in C++)
    _macro_line_statement: $ => seq(
      alias($._macro_line_statement_call, $.call_expression),
      ';',
    ),
    _macro_line_statement_call: $ => seq(
      field('function', alias($._macro_line_statement_name, $.identifier)),
      field('arguments', alias($._macro_line_statement_arguments, $.argument_list)),
    ),
    // (call form only: a bare name here would make `u16 class;` in a C header read as C++ see `class`)
    _macro_invocation_field: $ => prec.dynamic(-15, seq(alias($._macro_name_call, $.call_expression), optional(';'))),

    _block_item: $ => choice(
      $.function_definition,
      alias($._old_style_function_definition, $.function_definition),
      $.linkage_specification,
      $.declaration,
      $.statement,
      $.attributed_statement,
      $.type_definition,
      $._empty_declaration,
      $.preproc_if,
      $.preproc_ifdef,
      $.preproc_include,
      $.preproc_def,
      $.preproc_function_def,
      $.preproc_call,
      alias($._macro_invocation_call, $.expression_statement), // fork
      alias($._macro_line, $.expression_statement), // fork
      alias($._macro_line_statement, $.expression_statement), // fork
      alias($._macro_declaration, $.declaration), // fork
      alias($._macro_initialized_declaration, $.declaration), // fork
      alias($._macro_function_definition, $.function_definition), // fork: as a top-level item
      // fork: also inside an include guard (whose body is made of block items)
      alias($._extern_c_open, $.preproc_ifdef),
      alias($._extern_c_close, $.preproc_ifdef),
      alias($._extern_c_open_if, $.preproc_if),
      alias($._extern_c_close_if, $.preproc_if),
    ),

    // Preprocesser

    preproc_include: $ => seq(
      preprocessor('include'),
      field('path', choice(
        $.string_literal,
        $.system_lib_string,
        $.identifier,
        alias($.preproc_call_expression, $.call_expression),
      )),
      directiveEnd($),
    ),

    preproc_def: $ => seq(
      preprocessor('define'),
      field('name', $.identifier),
      field('value', optional($.preproc_arg)),
      directiveEnd($),
    ),

    preproc_function_def: $ => seq(
      preprocessor('define'),
      field('name', $.identifier),
      field('parameters', $.preproc_params),
      field('value', optional($.preproc_arg)),
      directiveEnd($),
    ),

    preproc_params: $ => seq(
      // fork: GNU named variadic parameter, `#define dbg(fmt, args...)`
      token.immediate('('), commaSep(choice($.identifier, '...', seq($.identifier, '...'))), ')',
    ),

    preproc_call: $ => seq(
      field('directive', $.preproc_directive),
      field('argument', optional($.preproc_arg)),
      directiveEnd($),
    ),

    ...preprocIf('', $ => $._block_item),
    ...preprocIf('_in_field_declaration_list', $ => $._field_declaration_list_item),
    ...preprocIf('_in_enumerator_list', $ => choice(seq($.enumerator, ','), $._enumerator_list_directive)),
    ...preprocIf('_in_enumerator_list_no_comma', $ => $.enumerator, -1),
    // fork: #if/#ifdef/#ifndef/#elif/#else/#endif between the elements of a brace initializer
    ...preprocIf('_in_initializer_list', $ => choice(
      seq($._initializer_list_element, ','),
      $._initializer_list_directive,
    )),
    // (the last element, without a trailing comma: exactly one element per branch)
    ...preprocIf('_in_initializer_list_no_comma', $ => $._initializer_list_element, -1, false),

    // fork: a block comment inside the value, `#define M ( /* x */ )`, `do { /* nothing */ } while (0)`,
    // belongs to it, as translation phase 3 makes it one space (also over several lines); a comment
    // that ends the line is left to the grammar, as upstream
    preproc_arg: _ => token(prec(-1,
      /\S([^/\n]|\/[^*]|\\\r?\n|\/\*([^*]|\*+[^*/])*\*+\/[ \t]*([^\s/\\]|\\\r?\n))*/,
    )),
    preproc_directive: _ => /#[ \t]*[a-zA-Z0-9]\w*/,

    _preproc_expression: $ => choice(
      $.identifier,
      alias($.preproc_call_expression, $.call_expression),
      $.number_literal,
      $.char_literal,
      $.preproc_defined,
      alias($.preproc_unary_expression, $.unary_expression),
      alias($.preproc_binary_expression, $.binary_expression),
      alias($.preproc_parenthesized_expression, $.parenthesized_expression),
    ),

    preproc_parenthesized_expression: $ => seq(
      '(',
      $._preproc_expression,
      ')',
    ),

    preproc_defined: $ => choice(
      prec(PREC.CALL, seq('defined', '(', $.identifier, ')')),
      seq('defined', $.identifier),
    ),

    preproc_unary_expression: $ => prec.left(PREC.UNARY, seq(
      field('operator', choice('!', '~', '-', '+')),
      field('argument', $._preproc_expression),
    )),

    preproc_call_expression: $ => prec(PREC.CALL, seq(
      field('function', $.identifier),
      field('arguments', alias($.preproc_argument_list, $.argument_list)),
    )),

    preproc_argument_list: $ => seq(
      '(',
      // fork: header-name arguments of __has_include / __has_embed (C23, C++17)
      commaSep(choice(
        $._preproc_expression,
        $.system_lib_string,
        $.string_literal,
        // fork: a scoped attribute name, `__has_c_attribute(gnu::unused)`,
        // `__has_cpp_attribute(clang::fallthrough)`, also through a macro of the user's
        alias($._preproc_scoped_attribute, $.attribute),
      )),
      ')',
    ),
    _preproc_scoped_attribute: $ => seq(field('prefix', $.identifier), '::', field('name', $.identifier)),

    preproc_binary_expression: $ => {
      const table = [
        ['+', PREC.ADD],
        ['-', PREC.ADD],
        ['*', PREC.MULTIPLY],
        ['/', PREC.MULTIPLY],
        ['%', PREC.MULTIPLY],
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        ['|', PREC.INCLUSIVE_OR],
        ['^', PREC.EXCLUSIVE_OR],
        ['&', PREC.BITWISE_AND],
        ['==', PREC.EQUAL],
        ['!=', PREC.EQUAL],
        ['>', PREC.RELATIONAL],
        ['>=', PREC.RELATIONAL],
        ['<=', PREC.RELATIONAL],
        ['<', PREC.RELATIONAL],
        ['<<', PREC.SHIFT],
        ['>>', PREC.SHIFT],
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

    // Main Grammar

    function_definition: $ => seq(
      optional($.ms_call_modifier),
      $._declaration_specifiers,
      optional($.ms_call_modifier),
      field('declarator', $._declarator),
      field('body', $.compound_statement),
    ),

    _old_style_function_definition: $ => seq(
      optional($.ms_call_modifier),
      $._declaration_specifiers,
      field('declarator', alias($._old_style_function_declarator, $.function_declarator)),
      repeat1($.declaration),
      field('body', $.compound_statement),
    ),

    declaration: $ => seq(
      choice(
        $._declaration_specifiers,
        // fork: C23 type inference, `auto x = 1;` / `const auto y = 2.0;` (no type specifier)
        prec.dynamic(-1, seq(
          repeat($._declaration_modifiers),
          alias('auto', $.storage_class_specifier),
        )),
      ),
      commaSep1(choice(
        field('declarator', choice(
          seq(
            optional($.ms_call_modifier),
            $._declaration_declarator,
            optional($.gnu_asm_expression),
          ),
          $.init_declarator,
        )),
        // fork: `int x __read_mostly;`, `u64 tbl[4] __aligned(8);` (only after a plain or array
        // declarator, so `void f(void) ATTR ATTR(1) { ... }` keeps its function declarator)
        prec.dynamic(-2, seq(
          field('declarator', choice($.identifier, $.array_declarator, alias($._annotated_pointer_declarator, $.pointer_declarator))),
          repeat1($.macro_modifier),
        )),
      )),
      ';',
    ),

    type_definition: $ => seq(
      optional('__extension__'),
      'typedef',
      $._type_definition_type,
      $._type_definition_declarators,
      repeat($.attribute_specifier),
      ';',
    ),
    _type_definition_type: $ => seq(repeat($.type_qualifier), field('type', $.type_specifier), repeat($.type_qualifier)),
    _type_definition_declarators: $ => commaSep1(field('declarator', $._type_declarator)),

    _declaration_modifiers: $ => choice(
      $.storage_class_specifier,
      $.type_qualifier,
      $.attribute_specifier,
      $.attribute_declaration,
      $.ms_declspec_modifier,
    ),

    _declaration_specifiers: $ => choice(
      prec.right(seq(
        repeat($._declaration_modifiers),
        field('type', $.type_specifier),
        repeat($._declaration_modifiers),
      )),
      // fork: annotation macros before a keyword type, `static __always_inline int f(void)`,
      // `asmlinkage long sys_x(void)`, `SEC("tc") int prog(struct __sk_buff *skb)`
      prec.dynamic(-2, prec.right(seq(
        repeat($._declaration_modifiers),
        $._leading_macro_modifier,
        repeat(choice($._declaration_modifiers, $._leading_macro_modifier)),
        field('type', $._leading_macro_type),
        repeat($._declaration_modifiers),
      ))),
    ),
    // the types an annotation macro may stand before: those no declarator can be read from
    _leading_macro_type: $ => choice(
      $.primitive_type,
      $.sized_type_specifier,
      $.struct_specifier,
      $.union_specifier,
      $.enum_specifier,
      $.macro_type_specifier, // fork: `__owur STACK_OF(X509_NAME) *names(void);`
    ),

    // fork: an identifier (or `NAME(args)`) that the preprocessor turns into an attribute or into
    // nothing: `__init`, `__iomem`, `__user`, `__read_mostly`, `ZEXPORT`, `SEC("maps")`, `__aligned(8)`
    macro_modifier: $ => seq(
      field('name', $.identifier),
      optional(field('arguments', $.argument_list)),
    ),
    _leading_macro_modifier: $ => alias($._macro_modifier_name, $.macro_modifier),
    _macro_modifier_name: $ => choice(
      field('name', $.identifier),
      // fork: a well-known annotation macro with its arguments, `static __printf(1, 2) void f(...)`,
      // `u8 __aligned(8) buf[16]`, decided by name (see the externals)
      $._known_macro_call,
    ),
    // (a rule of its own: as a second production of `_macro_modifier_name` it would change how
    // ambiguous declarations elsewhere resolve)
    _known_macro_call: $ => seq(
      field('name', alias($._known_macro_name, $.identifier)),
      field('arguments', $.argument_list),
    ),
    // `static struct device *devs[] __initdata = {`: a pointer to a plain or array declarator only
    _annotated_pointer_declarator: $ => seq(
      '*',
      repeat($.type_qualifier),
      field('declarator', choice(
        $.identifier,
        $.array_declarator,
        alias($._annotated_pointer_declarator, $.pointer_declarator),
      )),
    ),



    // fork: annotation macros between the type and the declarator, `void __iomem *p`,
    // `static int __init f(void)`, `struct sk_buff __rcu *skb`, `(void __user *)arg`
    macro_declarator: $ => prec.dynamic(-3, prec.right(seq(
      alias($._macro_modifier_name, $.macro_modifier),
      field('declarator', $._declarator),
    ))),
    macro_field_declarator: $ => prec.dynamic(-3, prec.right(seq(
      alias($._macro_modifier_name, $.macro_modifier),
      field('declarator', $._field_declarator),
    ))),
    macro_type_declarator: $ => prec.dynamic(-3, prec.right(seq(
      alias($._macro_modifier_name, $.macro_modifier),
      field('declarator', $._type_declarator),
    ))),
    abstract_macro_declarator: $ => prec.dynamic(-3, prec.right(seq(
      alias($._macro_modifier_name, $.macro_modifier),
      field('declarator', $._abstract_declarator),
    ))),

    linkage_specification: $ => seq(
      'extern',
      field('value', $.string_literal),
      field('body', choice(
        $.function_definition,
        $.declaration,
        $.declaration_list,
      )),
    ),

    attribute_specifier: $ => seq(
      choice('__attribute__', '__attribute'),
      '(',
      $.argument_list,
      ')',
    ),

    attribute: $ => seq(
      optional(seq(field('prefix', $.identifier), '::')),
      field('name', $.identifier),
      optional($.argument_list),
    ),

    attribute_declaration: $ => seq(
      '[[',
      commaSep1($.attribute),
      ']]',
    ),

    ms_declspec_modifier: $ => seq(
      '__declspec',
      '(',
      // fork: also with arguments, `__declspec(align(16))`, `__declspec(uuid("..."))`
      choice($.identifier, alias($._declspec_call, $.call_expression)),
      ')',
    ),
    _declspec_call: $ => seq(field('function', $.identifier), field('arguments', $.argument_list)),

    ms_based_modifier: $ => seq(
      '__based',
      $.argument_list,
    ),

    ms_call_modifier: _ => choice(
      '__cdecl',
      '__clrcall',
      '__stdcall',
      '__fastcall',
      '__thiscall',
      '__vectorcall',
    ),

    ms_restrict_modifier: _ => '__restrict',

    ms_unsigned_ptr_modifier: _ => '__uptr',

    ms_signed_ptr_modifier: _ => '__sptr',

    ms_unaligned_ptr_modifier: _ => choice('_unaligned', '__unaligned'),

    ms_pointer_modifier: $ => choice(
      $.ms_unaligned_ptr_modifier,
      $.ms_restrict_modifier,
      $.ms_unsigned_ptr_modifier,
      $.ms_signed_ptr_modifier,
    ),

    declaration_list: $ => seq(
      '{',
      repeat($._block_item),
      '}',
    ),

    _declarator: $ => choice(
      $.macro_declarator,
      $.attributed_declarator,
      $.pointer_declarator,
      $.function_declarator,
      $.array_declarator,
      $.parenthesized_declarator,
      $.identifier,
    ),

    _declaration_declarator: $ => choice(
      $.macro_declarator,
      $.attributed_declarator,
      $.pointer_declarator,
      alias($._function_declaration_declarator, $.function_declarator),
      $.array_declarator,
      $.parenthesized_declarator,
      $.identifier,
    ),

    _field_declarator: $ => choice(
      alias($.macro_field_declarator, $.macro_declarator),
      alias($.attributed_field_declarator, $.attributed_declarator),
      alias($.pointer_field_declarator, $.pointer_declarator),
      alias($.function_field_declarator, $.function_declarator),
      alias($.array_field_declarator, $.array_declarator),
      alias($.parenthesized_field_declarator, $.parenthesized_declarator),
      $._field_identifier,
    ),

    _type_declarator: $ => choice(
      alias($.macro_type_declarator, $.macro_declarator),
      alias($.attributed_type_declarator, $.attributed_declarator),
      alias($.pointer_type_declarator, $.pointer_declarator),
      alias($.function_type_declarator, $.function_declarator),
      alias($.array_type_declarator, $.array_declarator),
      alias($.parenthesized_type_declarator, $.parenthesized_declarator),
      $._type_identifier,
      alias(choice('signed', 'unsigned', 'long', 'short'), $.primitive_type),
      $.primitive_type,
    ),

    _abstract_declarator: $ => choice(
      alias($.abstract_macro_declarator, $.macro_declarator),
      $.abstract_pointer_declarator,
      $.abstract_function_declarator,
      $.abstract_array_declarator,
      $.abstract_parenthesized_declarator,
    ),

    parenthesized_declarator: $ => prec.dynamic(PREC.PAREN_DECLARATOR, seq(
      '(',
      optional($.ms_call_modifier),
      $._declarator,
      ')',
    )),
    parenthesized_field_declarator: $ => prec.dynamic(PREC.PAREN_DECLARATOR, seq(
      '(',
      optional($.ms_call_modifier),
      $._field_declarator,
      ')',
    )),
    parenthesized_type_declarator: $ => prec.dynamic(PREC.PAREN_DECLARATOR, seq(
      '(',
      optional($.ms_call_modifier),
      $._type_declarator,
      ')',
    )),
    abstract_parenthesized_declarator: $ => prec(1, seq(
      '(',
      optional($.ms_call_modifier),
      $._abstract_declarator,
      ')',
    )),


    attributed_declarator: $ => prec.right(seq(
      $._declarator,
      repeat1($.attribute_declaration),
    )),
    attributed_field_declarator: $ => prec.right(seq(
      $._field_declarator,
      repeat1($.attribute_declaration),
    )),
    attributed_type_declarator: $ => prec.right(seq(
      $._type_declarator,
      repeat1($.attribute_declaration),
    )),

    pointer_declarator: $ => prec.dynamic(1, prec.right(seq(
      optional($.ms_based_modifier),
      '*',
      repeat($.attribute_declaration), // fork: C23 `* [[attr]]`
      repeat($.ms_pointer_modifier),
      repeat($.type_qualifier),
      field('declarator', $._declarator),
    ))),
    pointer_field_declarator: $ => prec.dynamic(1, prec.right(seq(
      optional($.ms_based_modifier),
      '*',
      repeat($.attribute_declaration), // fork: C23 `* [[attr]]`
      repeat($.ms_pointer_modifier),
      repeat($.type_qualifier),
      field('declarator', $._field_declarator),
    ))),
    pointer_type_declarator: $ => prec.dynamic(1, prec.right(seq(
      optional($.ms_based_modifier),
      '*',
      repeat($.attribute_declaration), // fork: C23 `* [[attr]]`
      repeat($.ms_pointer_modifier),
      repeat($.type_qualifier),
      field('declarator', $._type_declarator),
    ))),
    abstract_pointer_declarator: $ => prec.dynamic(1, prec.right(seq('*',
      repeat($.ms_pointer_modifier),
      repeat($.type_qualifier),
      field('declarator', optional($._abstract_declarator)),
    ))),

    function_declarator: $ => prec.right(1,
      seq(
        field('declarator', $._declarator),
        field('parameters', $.parameter_list),
        optional($.gnu_asm_expression),
        repeat(choice(
          $.attribute_specifier,
          $.identifier,
          alias($._annotation_macro_call, $.call_expression), // fork: expression arguments
        )),
      ),
    ),

    _function_declaration_declarator: $ => prec.right(1,
      seq(
        field('declarator', $._declarator),
        field('parameters', $.parameter_list),
        optional($.gnu_asm_expression),
        repeat($.attribute_specifier),
      )),

    // fork: an annotation macro after a definition's parameters, `__acquires(&cq->lock) {`, whose
    // arguments are expressions (upstream's `preproc_call_expression` takes `#if` operands only);
    // `(` after the name opens them, as there
    _annotation_macro_call: $ => prec(PREC.CALL, seq(
      field('function', $.identifier),
      field('arguments', $.argument_list),
    )),

    function_field_declarator: $ => prec(1, seq(
      field('declarator', $._field_declarator),
      field('parameters', $.parameter_list),
    )),
    function_type_declarator: $ => prec(1, seq(
      field('declarator', $._type_declarator),
      field('parameters', $.parameter_list),
    )),
    abstract_function_declarator: $ => prec(1, seq(
      field('declarator', optional($._abstract_declarator)),
      field('parameters', $.parameter_list),
    )),

    _old_style_function_declarator: $ => seq(
      field('declarator', $._declarator),
      field('parameters', alias($._old_style_parameter_list, $.parameter_list)),
    ),

    array_declarator: $ => prec(1, seq(
      field('declarator', $._declarator),
      '[',
      repeat(choice($.type_qualifier, 'static')),
      field('size', optional(choice($.expression, '*'))),
      ']',
    )),
    array_field_declarator: $ => prec(1, seq(
      field('declarator', $._field_declarator),
      '[',
      repeat(choice($.type_qualifier, 'static')),
      field('size', optional(choice($.expression, '*'))),
      ']',
    )),
    array_type_declarator: $ => prec(1, seq(
      field('declarator', $._type_declarator),
      '[',
      repeat(choice($.type_qualifier, 'static')),
      field('size', optional(choice($.expression, '*'))),
      ']',
    )),
    abstract_array_declarator: $ => prec(1, seq(
      field('declarator', optional($._abstract_declarator)),
      '[',
      repeat(choice($.type_qualifier, 'static')),
      field('size', optional(choice($.expression, '*'))),
      ']',
    )),

    init_declarator: $ => choice(
      seq(
        field('declarator', $._declarator),
        '=',
        field('value', choice($.initializer_list, $.expression)),
      ),
      // fork: `static int x __read_mostly = 1;`, `char license[] SEC("license") = "GPL";`
      prec.dynamic(-2, seq(
        field('declarator', choice($.identifier, $.array_declarator, alias($._annotated_pointer_declarator, $.pointer_declarator))),
        repeat1($.macro_modifier),
        '=',
        field('value', choice($.initializer_list, $.expression)),
      )),
      // fork: a register variable's assembler name, `register long a0 asm("a0") = x;`
      seq(
        field('declarator', $._declaration_declarator),
        $.gnu_asm_expression,
        '=',
        field('value', choice($.initializer_list, $.expression)),
      ),
    ),

    compound_statement: $ => seq(
      '{',
      repeat($._block_item),
      '}',
    ),

    storage_class_specifier: _ => choice(
      'extern',
      'static',
      'auto',
      'register',
      'inline',
      '__inline',
      '__inline__',
      '__forceinline',
      'thread_local',
      '_Thread_local', // fork: C11 spelling
      '__thread',
    ),

    type_qualifier: $ => choice(
      'const',
      'constexpr',
      'volatile',
      'restrict',
      '__restrict__',
      '__extension__',
      '_Atomic',
      '_Noreturn',
      'noreturn',
      '_Nonnull',
      $.alignas_qualifier,
    ),

    alignas_qualifier: $ => seq(
      choice('alignas', '_Alignas'),
      '(',
      choice($.expression, $.type_descriptor),
      ')',
    ),

    type_specifier: $ => choice(
      $.struct_specifier,
      $.union_specifier,
      $.enum_specifier,
      $.macro_type_specifier,
      alias($._typeof_specifier, $.macro_type_specifier),
      $.sized_type_specifier,
      $.primitive_type,
      $.bit_int_specifier,
      $.atomic_specifier,
      $._type_identifier,
    ),

    // fork: C11 atomic type specifier, `_Atomic(int)` (the bare `_Atomic` qualifier is a type_qualifier)
    atomic_specifier: $ => prec(1, seq('_Atomic', '(', field('type', $.type_descriptor), ')')),

    // fork: C23 bit-precise integer types, `_BitInt(N)` / `unsigned _BitInt(N)`
    bit_int_specifier: $ => seq('_BitInt', '(', field('width', $.expression), ')'),

    sized_type_specifier: $ => choice(
      seq(
        repeat(choice(
          'signed',
          'unsigned',
          'long',
          'short',
          '_Complex', // fork: C99 complex types
          '_Imaginary',
        )),
        field('type', optional(choice(
          prec.dynamic(-1, $._type_identifier),
          $.primitive_type,
          $.bit_int_specifier,
        ))),
        repeat1(choice(
          'signed',
          'unsigned',
          'long',
          'short',
          '_Complex', // fork: C99 complex types
          '_Imaginary',
        )),
      ),
      seq(
        repeat1(choice(
          'signed',
          'unsigned',
          'long',
          'short',
          '_Complex', // fork: C99 complex types
          '_Imaginary',
        )),
        repeat($.type_qualifier),
        field('type', optional(choice(
          prec.dynamic(-1, $._type_identifier),
          $.primitive_type,
          $.bit_int_specifier,
        ))),
        repeat(choice(
          'signed',
          'unsigned',
          'long',
          'short',
          '_Complex', // fork: C99 complex types
          '_Imaginary',
        )),
      ),
    ),

    primitive_type: _ => token(choice(
      'bool',
      'char',
      'int',
      'float',
      'double',
      'void',
      'size_t',
      'ssize_t',
      'ptrdiff_t',
      'intptr_t',
      'uintptr_t',
      'charptr_t',
      'nullptr_t',
      'max_align_t',
      ...[8, 16, 32, 64].map(n => `int${n}_t`),
      ...[8, 16, 32, 64].map(n => `uint${n}_t`),
      ...[8, 16, 32, 64].map(n => `char${n}_t`),
    )),

    enum_specifier: $ => seq(
      'enum',
      repeat($.attribute_declaration), // fork: C23 `enum [[attr]] name`
      choice(
        seq(
          field('name', $._type_identifier),
          optional($._enum_underlying_type),
          field('body', optional($.enumerator_list)),
        ),
        seq(
          optional($._enum_underlying_type), // fork: C23 anonymous `enum : T { ... }`
          field('body', $.enumerator_list),
        ),
      ),
      optional($.attribute_specifier),
    ),

    // fork: C23 enum-type-specifier is any integer type, not only a primitive_type
    // (`enum E : unsigned char`, `enum E : long long`, `enum E : my_int_t`)
    _enum_underlying_type: $ => prec.right(seq(':', field('underlying_type', choice(
      $.primitive_type,
      $.sized_type_specifier,
      $._type_identifier,
    )))),

    enumerator_list: $ => seq(
      '{',
      repeat(choice(
        seq($.enumerator, ','),
        alias($.preproc_if_in_enumerator_list, $.preproc_if),
        alias($.preproc_ifdef_in_enumerator_list, $.preproc_ifdef),
        seq($.preproc_call, ','),
        $._enumerator_list_directive,
        // fork: an X-macro that expands to enumerators, `FOR_EACH_STATE(DEFINE_ENUM)`
        prec.dynamic(-5, seq(alias($.preproc_call_expression, $.call_expression), optional(','))),
      )),
      optional(seq(
        choice(
          $.enumerator,
          alias($.preproc_if_in_enumerator_list_no_comma, $.preproc_if),
          alias($.preproc_ifdef_in_enumerator_list_no_comma, $.preproc_ifdef),
        ),
        repeat($._enumerator_list_directive),
      )),
      '}',
    ),

    // fork: a directive line between the enumerators, before or after the last one, as between the
    // members of a struct (`A = 1,` / `#define X 1` / `B = 2`, `#undef X`, `#pragma ...`, `#include`):
    // a directive takes a line of its own wherever it stands (C11 6.10)
    _enumerator_list_directive: $ => choice(
      $.preproc_def,
      $.preproc_function_def,
      $.preproc_include,
      $.preproc_call,
    ),

    struct_specifier: $ => prec.right(seq(
      'struct',
      optional($.attribute_specifier),
      optional($.ms_declspec_modifier),
      repeat($.attribute_declaration), // fork: C23 `struct [[attr]] name`
      choice(
        seq(
          field('name', $._type_identifier),
          field('body', optional($.field_declaration_list)),
        ),
        field('body', $.field_declaration_list),
      ),
      optional($.attribute_specifier),
    )),

    union_specifier: $ => prec.right(seq(
      'union',
      optional($.ms_declspec_modifier),
      repeat($.attribute_declaration), // fork: C23 `union [[attr]] name`
      choice(
        seq(
          field('name', $._type_identifier),
          field('body', optional($.field_declaration_list)),
        ),
        field('body', $.field_declaration_list),
      ),
      optional($.attribute_specifier),
    )),

    field_declaration_list: $ => seq(
      '{',
      repeat($._field_declaration_list_item),
      '}',
    ),

    _field_declaration_list_item: $ => choice(
      $.field_declaration,
      $.preproc_def,
      $.preproc_function_def,
      $.preproc_call,
      alias($.preproc_if_in_field_declaration_list, $.preproc_if),
      alias($.preproc_ifdef_in_field_declaration_list, $.preproc_ifdef),
      // fork: `__uint(type, BPF_MAP_TYPE_HASH);`, `DECLARE_BITMAP_FIELD(x)` in a struct body
      alias($._macro_invocation_field, $.expression_statement),
      alias($._macro_line, $.expression_statement),
    ),

    field_declaration: $ => seq(
      $._declaration_specifiers,
      optional($._field_declaration_declarator),
      optional($.attribute_specifier),
      ';',
    ),
    _field_declaration_declarator: $ => commaSep1(choice(
      seq(
        field('declarator', $._field_declarator),
        optional($.bitfield_clause),
        optional(prec.dynamic(-2, repeat1($.macro_modifier))), // fork: `u8 buf[16] __aligned(8);`
      ),
      $.bitfield_clause, // fork: an unnamed bit-field, `unsigned int :4;` (C11 6.7.2.1)
    )),

    bitfield_clause: $ => seq(':', $.expression),

    enumerator: $ => seq(
      field('name', $.identifier),
      repeat($.attribute_declaration), // fork: C23 `A [[deprecated]] = 1`
      optional(seq('=', field('value', $.expression))),
    ),

    variadic_parameter: _ => '...',

    parameter_list: $ => seq(
      '(',
      choice(
        commaSep(choice($.parameter_declaration, $.variadic_parameter)),
        $.compound_statement,
      ),
      ')',
    ),
    _old_style_parameter_list: $ => seq(
      '(',
      commaSep(choice($.identifier, $.variadic_parameter)),
      ')',
    ),

    parameter_declaration: $ => seq(
      $._declaration_specifiers,
      optional(field('declarator', choice(
        $._declarator,
        $._abstract_declarator,
      ))),
      repeat($.attribute_specifier),
    ),

    // Statements

    attributed_statement: $ => seq(
      repeat1($.attribute_declaration),
      $.statement,
    ),

    statement: $ => choice(
      $.case_statement,
      $._non_case_statement,
    ),

    _non_case_statement: $ => choice(
      $.attributed_statement,
      $.labeled_statement,
      $.compound_statement,
      $.expression_statement,
      $.if_statement,
      $.switch_statement,
      $.do_statement,
      $.while_statement,
      $.for_statement,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.goto_statement,
      $.seh_try_statement,
      $.seh_leave_statement,
      $.macro_statement,
    ),

    // fork: a macro used as a statement head, `list_for_each_entry(pos, head, member) { ... }`,
    // `for_each_cpu(cpu, mask) if (x) y();`, `TEST(suite, name) { ... }`
    // (static precedence -1: `f(x) (y)`, `f(x) * y` still continue the expression)
    macro_statement: $ => prec(-1, prec.dynamic(-1, seq(
      field('macro', $.call_expression),
      field('body', $._non_case_statement),
    ))),

    _top_level_statement: $ => choice(
      $.case_statement,
      $.attributed_statement,
      $.labeled_statement,
      $.compound_statement,
      alias($._top_level_expression_statement, $.expression_statement),
      $.if_statement,
      $.switch_statement,
      $.do_statement,
      $.while_statement,
      $.for_statement,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.goto_statement,
      alias($._top_level_macro_statement, $.macro_statement),
    ),
    // fork: at file level only a block may follow (`TEST(suite, name) { ... }`)
    // (dynamic -20: where `FOO(name) { ... }` also reads as a function definition, as upstream, keep that)
    _top_level_macro_statement: $ => prec.dynamic(-20, seq(
      field('macro', $.call_expression),
      field('body', $.compound_statement),
    )),

    labeled_statement: $ => prec.right(seq(
      field('label', $._statement_identifier),
      ':',
      // fork: C23 lets a label end a compound statement (`done: }`)
      optional(choice($.declaration, $.statement)),
    )),

    // This is missing binary expressions, others were kept so that macro code can be parsed better and code examples
    _top_level_expression_statement: $ => seq(
      optional($._expression_not_binary),
      ';',
    ),

    expression_statement: $ => seq(
      optional(choice(
        $.expression,
        $.comma_expression,
      )),
      ';',
    ),

    if_statement: $ => prec.right(seq(
      'if',
      field('condition', $.parenthesized_expression),
      field('consequence', $.statement),
      optional(field('alternative', $.else_clause)),
    )),

    else_clause: $ => seq('else', $.statement),

    switch_statement: $ => seq(
      'switch',
      field('condition', $.parenthesized_expression),
      field('body', $.compound_statement),
    ),

    case_statement: $ => prec.right(seq(
      choice(
        // fork: GNU case range `case 'a' ... 'z':` (field `end`)
        seq('case', field('value', $.expression), optional(seq('...', field('end', $.expression)))),
        'default',
      ),
      ':',
      repeat(choice(
        $._non_case_statement,
        $.declaration,
        $.type_definition,
      )),
    )),

    while_statement: $ => seq(
      'while',
      field('condition', $.parenthesized_expression),
      field('body', $.statement),
    ),

    do_statement: $ => seq(
      'do',
      field('body', $.statement),
      'while',
      field('condition', $.parenthesized_expression),
      ';',
    ),

    for_statement: $ => seq(
      'for',
      '(',
      $._for_statement_body,
      ')',
      field('body', $.statement),
    ),
    _for_statement_body: $ => seq(
      choice(
        field('initializer', $.declaration),
        seq(field('initializer', optional(choice($.expression, $.comma_expression))), ';'),
      ),
      field('condition', optional(choice($.expression, $.comma_expression))),
      ';',
      field('update', optional(choice($.expression, $.comma_expression))),
    ),

    return_statement: $ => seq(
      'return',
      optional(choice($.expression, $.comma_expression)),
      ';',
    ),

    break_statement: _ => seq(
      'break', ';',
    ),

    continue_statement: _ => seq(
      'continue', ';',
    ),

    goto_statement: $ => seq(
      'goto',
      field('label', $._statement_identifier),
      ';',
    ),

    seh_try_statement: $ => seq(
      '__try',
      field('body', $.compound_statement),
      choice($.seh_except_clause, $.seh_finally_clause),
    ),

    seh_except_clause: $ => seq(
      '__except',
      field('filter', $.parenthesized_expression),
      field('body', $.compound_statement),
    ),

    seh_finally_clause: $ => seq(
      '__finally',
      field('body', $.compound_statement),
    ),

    seh_leave_statement: _ => seq(
      '__leave', ';',
    ),

    // Expressions

    expression: $ => choice(
      $._expression_not_binary,
      $.binary_expression,
    ),

    _expression_not_binary: $ => choice(
      $.conditional_expression,
      $.assignment_expression,
      $.unary_expression,
      $.update_expression,
      $.cast_expression,
      $.pointer_expression,
      $.sizeof_expression,
      $.alignof_expression,
      $.offsetof_expression,
      $.generic_expression,
      $.subscript_expression,
      $.call_expression,
      $.field_expression,
      $.compound_literal_expression,
      $.identifier,
      $.number_literal,
      $._string,
      $.true,
      $.false,
      $.null,
      $.char_literal,
      $.parenthesized_expression,
      $.gnu_asm_expression,
      $.extension_expression,
    ),

    _string: $ => prec.left(choice(
      $.string_literal,
      $.concatenated_string,
    )),

    comma_expression: $ => seq(
      field('left', $.expression),
      ',',
      field('right', choice($.expression, $.comma_expression)),
    ),

    conditional_expression: $ => prec.right(PREC.CONDITIONAL, seq(
      field('condition', $.expression),
      '?',
      optional(field('consequence', choice($.expression, $.comma_expression))),
      ':',
      field('alternative', $.expression),
    )),

    _assignment_left_expression: $ => choice(
      $.identifier,
      $.call_expression,
      $.field_expression,
      $.pointer_expression,
      $.subscript_expression,
      $.parenthesized_expression,
    ),

    assignment_expression: $ => prec.right(PREC.ASSIGNMENT, seq(
      field('left', $._assignment_left_expression),
      field('operator', choice(
        '=',
        '*=',
        '/=',
        '%=',
        '+=',
        '-=',
        '<<=',
        '>>=',
        '&=',
        '^=',
        '|=',
      )),
      field('right', $.expression),
    )),

    pointer_expression: $ => prec.left(PREC.CAST, seq(
      field('operator', choice('*', '&')),
      field('argument', $.expression),
    )),

    unary_expression: $ => prec.left(PREC.UNARY, seq(
      field('operator', choice('!', '~', '-', '+')),
      field('argument', $.expression),
    )),

    binary_expression: $ => {
      const table = [
        ['+', PREC.ADD],
        ['-', PREC.ADD],
        ['*', PREC.MULTIPLY],
        ['/', PREC.MULTIPLY],
        ['%', PREC.MULTIPLY],
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        ['|', PREC.INCLUSIVE_OR],
        ['^', PREC.EXCLUSIVE_OR],
        ['&', PREC.BITWISE_AND],
        ['==', PREC.EQUAL],
        ['!=', PREC.EQUAL],
        ['>', PREC.RELATIONAL],
        ['>=', PREC.RELATIONAL],
        ['<=', PREC.RELATIONAL],
        ['<', PREC.RELATIONAL],
        ['<<', PREC.SHIFT],
        ['>>', PREC.SHIFT],
      ];

      return choice(...table.map(([operator, precedence]) => {
        return prec.left(precedence, seq(
          field('left', $.expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $.expression),
        ));
      }));
    },

    update_expression: $ => {
      const argument = field('argument', $.expression);
      const operator = field('operator', choice('--', '++'));
      return prec.right(PREC.UNARY, choice(
        seq(operator, argument),
        seq(argument, operator),
      ));
    },

    cast_expression: $ => prec(PREC.CAST, seq(
      '(',
      field('type', choice(
        $.type_descriptor,
        // fork: an annotation macro before the type, `(__force __le32)x`
        prec.dynamic(-2, alias($._macro_cast_type, $.type_descriptor)),
      )),
      ')',
      field('value', $.expression),
    )),
    _macro_cast_type: $ => seq(
      alias($._macro_modifier_name, $.macro_modifier),
      repeat($.type_qualifier),
      field('type', $.type_specifier),
      repeat($.type_qualifier),
      field('declarator', optional($._abstract_declarator)),
    ),

    type_descriptor: $ => seq(
      repeat($.type_qualifier),
      field('type', $.type_specifier),
      repeat($.type_qualifier),
      field('declarator', optional($._abstract_declarator)),
    ),

    sizeof_expression: $ => prec(PREC.SIZEOF, seq(
      'sizeof',
      choice(
        field('value', $.expression),
        seq('(', field('type', $.type_descriptor), ')'),
      ),
    )),

    alignof_expression: $ => prec(PREC.SIZEOF, seq(
      choice('__alignof__', '__alignof', '_alignof', 'alignof', '_Alignof'),
      seq('(', field('type', $.type_descriptor), ')'),
    )),

    offsetof_expression: $ => prec(PREC.OFFSETOF, seq(
      'offsetof',
      // fork: also a member designator, `offsetof(struct s, a.b)`, `offsetof(struct s, regs[0])`
      seq('(', field('type', $.type_descriptor), ',', field('member', choice(
        $._field_identifier,
        $.field_expression,
        $.subscript_expression,
      )), ')'),
    )),

    generic_expression: $ => prec(PREC.CALL, seq(
      '_Generic',
      '(',
      $.expression,
      ',',
      commaSep1(seq($.type_descriptor, ':', $.expression)),
      ')',
    )),

    subscript_expression: $ => prec(PREC.SUBSCRIPT, seq(
      field('argument', $.expression),
      '[',
      field('index', $.expression),
      ']',
    )),

    call_expression: $ => prec(PREC.CALL, seq(
      field('function', $.expression),
      field('arguments', $.argument_list),
    )),

    gnu_asm_expression: $ => prec(PREC.CALL, seq(
      choice('asm', '__asm__', '__asm'),
      repeat($.gnu_asm_qualifier),
      '(',
      field('assembly_code', $._string),
      optional(seq(
        field('output_operands', $.gnu_asm_output_operand_list),
        optional(seq(
          field('input_operands', $.gnu_asm_input_operand_list),
          optional(seq(
            field('clobbers', $.gnu_asm_clobber_list),
            optional(field('goto_labels', $.gnu_asm_goto_list)),
          )),
        )),
      )),
      ')',
    )),

    gnu_asm_qualifier: _ => choice(
      'volatile',
      '__volatile__',
      'inline',
      'goto',
    ),

    gnu_asm_output_operand_list: $ => seq(
      ':',
      commaSep(field('operand', $.gnu_asm_output_operand)),
    ),

    gnu_asm_output_operand: $ => seq(
      optional(seq(
        '[',
        field('symbol', $.identifier),
        ']',
      )),
      field('constraint', $.string_literal),
      '(',
      field('value', $.expression),
      ')',
    ),

    gnu_asm_input_operand_list: $ => seq(
      ':',
      commaSep(field('operand', $.gnu_asm_input_operand)),
    ),

    gnu_asm_input_operand: $ => seq(
      optional(seq(
        '[',
        field('symbol', $.identifier),
        ']',
      )),
      field('constraint', $.string_literal),
      '(',
      field('value', $.expression),
      ')',
    ),

    gnu_asm_clobber_list: $ => seq(
      ':',
      commaSep(field('register', $._string)),
    ),

    gnu_asm_goto_list: $ => seq(
      ':',
      commaSep(field('label', $.identifier)),
    ),

    extension_expression: $ => seq('__extension__', $.expression),

    // The compound_statement is added to parse macros taking statements as arguments, e.g. MYFORLOOP(1, 10, i, { foo(i); bar(i); })
    argument_list: $ => seq('(', commaSep(choice(
      $.expression,
      $.compound_statement,
      alias($._macro_type_argument, $.type_descriptor),
    )), ')'),

    // fork: a struct/union/enum or `unsigned`/`long`... type as a macro argument,
    // `container_of(p, struct foo, member)`, `va_arg(ap, unsigned long)`. A bare name or a lone
    // primitive type (`va_arg(ap, int)`) stays an expression, as upstream; no leading qualifier, so
    // `__attribute__((const))` is unchanged.
    _macro_type_argument: $ => seq(
      field('type', choice(
        $.struct_specifier,
        $.union_specifier,
        $.enum_specifier,
        alias($._macro_sized_type_argument, $.sized_type_specifier),
      )),
      repeat($.type_qualifier),
      field('declarator', optional($._abstract_declarator)),
    ),
    // `unsigned long`, `long long`, `unsigned char`: must start with a size/sign keyword, so a lone
    // `int` / `char` argument is still read as before
    _macro_sized_type_argument: $ => prec.right(seq(
      repeat1(choice('signed', 'unsigned', 'long', 'short')),
      optional(seq(
        field('type', $.primitive_type),
        repeat(choice('signed', 'unsigned', 'long', 'short')),
      )),
    )),

    field_expression: $ => seq(
      prec(PREC.FIELD, seq(
        field('argument', $.expression),
        field('operator', choice('.', '->')),
      )),
      field('field', $._field_identifier),
    ),

    compound_literal_expression: $ => seq(
      '(',
      // fork: C23 `(static const int[]){ 1, 2 }`. Only the storage classes C23 allows here: a wider
      // set (`auto`, `inline`, ...) derails error recovery on C++ code read as C.
      repeat(alias(choice('static', 'register', 'thread_local', '_Thread_local'), $.storage_class_specifier)),
      field('type', $.type_descriptor),
      ')',
      field('value', $.initializer_list),
    ),

    parenthesized_expression: $ => seq(
      '(',
      choice($.expression, $.comma_expression, $.compound_statement),
      ')',
    ),

    initializer_list: $ => seq(
      '{',
      repeat($._initializer_list_directive),
      optional(seq(
        $._initializer_list_element,
        repeat(seq(',', repeat($._initializer_list_directive), $._initializer_list_element)),
        optional(seq(
          ',',
          repeat($._initializer_list_directive),
          optional(choice(
            alias($.preproc_if_in_initializer_list_no_comma, $.preproc_if),
            alias($.preproc_ifdef_in_initializer_list_no_comma, $.preproc_ifdef),
          )),
        )),
      )),
      '}',
    ),

    // fork: directive lines between the (comma-separated) elements of an initializer: a conditional
    // block of comma-terminated elements, or an X-macro `#define` / `#include` / `#undef` line
    _initializer_list_directive: $ => choice(
      alias($.preproc_if_in_initializer_list, $.preproc_if),
      alias($.preproc_ifdef_in_initializer_list, $.preproc_ifdef),
      $.preproc_def,
      $.preproc_function_def,
      $.preproc_include,
      alias($._preproc_undef, $.preproc_call),
    ),

    _initializer_list_element: $ => choice(
      $.initializer_pair,
      $.expression,
      $.initializer_list,
      alias($._preproc_embed, $.preproc_call), // fork: C23 `#embed "file"` inside an initializer
      $._initializer_macro_row,
    ),

    // fork: a macro that supplies its own trailing comma, `{ PyVarObject_HEAD_INIT(NULL, 0) "name", ... }`,
    // `{ SET_SYSTEM_SLEEP_PM_OPS(suspend, resume) SET_RUNTIME_PM_OPS(a, b, NULL) }`: the call and the
    // next element are siblings with no comma (static precedence -1: `f(x) (y)`, `f(x) - 1` stay one expression)
    _initializer_macro_row: $ => prec(-1, prec.dynamic(-5, seq(
      $.call_expression,
      choice(
        $.initializer_pair,
        $.expression,
        $.initializer_list,
        $._initializer_macro_row,
      ),
    ))),

    // fork: only `#embed` (not any directive) may stand for elements of an initializer
    _preproc_embed: $ => seq(
      field('directive', alias(token(/#[ \t]*embed/), $.preproc_directive)),
      field('argument', optional($.preproc_arg)),
      directiveEnd($),
    ),
    // fork: `#undef NAME` between initializer elements (no other generic directive is accepted there)
    _preproc_undef: $ => seq(
      field('directive', alias(token(/#[ \t]*undef/), $.preproc_directive)),
      field('argument', optional($.preproc_arg)),
      directiveEnd($),
    ),

    initializer_pair: $ => choice(
      seq(
        // Fork change (fork.24): the field is on each designator, not on the hidden
        // repeat (same tree and node types); a query `designator: (field_designator)`
        // then matches every one (runtimes before tree-sitter#6042 stop at the first).
        repeat1(field('designator', choice(
          $.subscript_designator,
          $.field_designator,
          $.subscript_range_designator,
        ))),
        '=',
        field('value', choice($.expression, $.initializer_list)),
      ),
      seq(
        field('designator', $._field_identifier),
        ':',
        field('value', choice($.expression, $.initializer_list)),
      ),
    ),

    subscript_designator: $ => seq('[', $.expression, ']'),

    subscript_range_designator: $ => seq('[', field('start', $.expression), '...', field('end', $.expression), ']'),

    field_designator: $ => seq('.', $._field_identifier),

    number_literal: _ => {
      const separator = '\'';
      const hex = /[0-9a-fA-F]/;
      const decimal = /[0-9]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));
      return token(seq(
        optional(/[-\+]/),
        optional(choice(/0[xX]/, /0[bB]/)),
        choice(
          seq(
            choice(
              decimalDigits,
              seq(/0[bB]/, decimalDigits),
              seq(/0[xX]/, hexDigits),
            ),
            optional(seq('.', optional(hexDigits))),
          ),
          seq('.', decimalDigits),
        ),
        optional(seq(
          /[eEpP]/,
          optional(seq(
            optional(/[-\+]/),
            hexDigits,
          )),
        )),
        /[uUlLwWfFbBdD]*/,
      ));
    },

    char_literal: $ => seq(
      choice('L\'', 'u\'', 'U\'', 'u8\'', '\''),
      repeat1(choice(
        $.escape_sequence,
        alias(token.immediate(/[^\n']/), $.character),
      )),
      '\'',
    ),

    // Must concatenate at least 2 nodes, one of which must be a string_literal.
    // Identifier is added to parse macros that are strings, like PRIu64.
    concatenated_string: $ => prec.right(seq(
      choice(
        seq($.identifier, $.string_literal),
        seq($.string_literal, $.string_literal),
        seq($.string_literal, $.identifier),
        // fork: a macro call between strings, `"(default=" __MODULE_STRING(1) ")"`
        seq($.string_literal, alias($._string_macro_call, $.call_expression)),
        // fork: names before the first string, `printk(KERN_INFO PFX "bound\n")` (where a
        // declaration may start, `T x` stays one)
        prec(-1, seq($.identifier, repeat1($.identifier), $.string_literal)),
      ),
      repeat(choice($.string_literal, $.identifier, alias($._string_macro_call, $.call_expression))),
    )),
    // (`(` after the name opens its arguments: a string is never called)
    _string_macro_call: $ => prec(PREC.CALL, seq(
      field('function', $.identifier),
      field('arguments', $.argument_list),
    )),

    string_literal: $ => seq(
      choice('L"', 'u"', 'U"', 'u8"', '"'),
      repeat(choice(
        alias(token.immediate(prec(1, /[^\\"\n]+/)), $.string_content),
        $.escape_sequence,
      )),
      '"',
    ),

    escape_sequence: _ => token(prec(1, seq(
      '\\',
      choice(
        // fork: delimited and named escapes (C++23 P2290/P2071; GCC/Clang accept them in C): \x{41} \u{1F600} \o{101} \N{NAME}
        /[xuo]\{[0-9a-fA-F]+\}/,
        /N\{[^}\n]+\}/,
        /[^xuU]/,
        /\d{2,3}/,
        /x[0-9a-fA-F]{1,4}/,
        /u[0-9a-fA-F]{4}/,
        /U[0-9a-fA-F]{8}/,
      ),
    ))),

    system_lib_string: _ => token(seq(
      '<',
      repeat(choice(/[^>\n]/, '\\>')),
      '>',
    )),

    true: _ => token(choice('TRUE', 'true')),
    false: _ => token(choice('FALSE', 'false')),
    null: _ => choice('NULL', 'nullptr'),

    identifier: _ =>
      /(\p{XID_Start}|\$|_|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})(\p{XID_Continue}|\$|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})*/,

    _type_identifier: $ => alias(
      $.identifier,
      $.type_identifier,
    ),
    _field_identifier: $ => alias($.identifier, $.field_identifier),
    _statement_identifier: $ => alias($.identifier, $.statement_identifier),

    _empty_declaration: $ => seq(
      $.type_specifier,
      ';',
    ),

    macro_type_specifier: $ => prec.dynamic(-1, seq(
      field('name', $.identifier),
      '(',
      field('type', $.type_descriptor),
      ')',
    )),

    // fork: `typeof` / `__typeof__` / `typeof_unqual` (GNU, C23) also take an expression operand,
    // `typeof(*p)`, `__typeof__(a + b)`. Same node as any other `NAME(type)` macro; a plain `MACRO(...)`
    // still takes a type_descriptor only.
    _typeof_specifier: $ => prec.dynamic(-1, seq(
      field('name', alias(
        choice('typeof', '__typeof__', '__typeof', 'typeof_unqual', '__typeof_unqual__', '__typeof_unqual'),
        $.identifier,
      )),
      '(',
      field('type', choice($.type_descriptor, $._macro_type_expression)),
      ')',
    )),
    // fork: a bare name stays a type_descriptor; only non-type operands become expressions
    _macro_type_expression: $ => prec.dynamic(-1, $.expression),

    // http://stackoverflow.com/questions/13014947/regex-to-match-a-c-style-multiline-comment/36328890#36328890
    comment: _ => token(choice(
      seq('//', /(\\+(.|\r?\n)|[^\\\n])*/),
      seq(
        '/*',
        /[^*]*\*+([^/*][^*]*\*+)*/,
        '/',
      ),
    )),
  },
});

// fork: beside the structural `#if` and `#endif`, a marker token that src/scanner.c never produces
// (`#ifdef` / `#ifndef` are valid where `#if` is)
function ifDirective($) {
  return choice(preprocessor('if'), $._preproc_group_start);
}

function endifDirective($) {
  return choice(preprocessor('endif'), $._preproc_group_open);
}

// fork: and beside the newline that ends a directive line
function directiveEnd($) {
  return choice(token.immediate(/\r?\n/), $._preproc_line_end);
}

function conditionEnd($) {
  return choice('\n', $._preproc_line_end);
}

/**
 *
 * @param {string} suffix
 *
 * @param {RuleBuilder<string>} content
 *
 * @param {number} precedence
 *
 * @param {boolean} repeated
 *
 * @returns {RuleBuilders<string, string>}
 */
function preprocIf(suffix, content, precedence = 0, repeated = true) {
  // fork: `repeated = false` makes each branch hold exactly one `content` (no repeat)
  const body = ($) => repeated ? repeat(content($)) : content($);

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
      suffix ? alias($['preproc_elifdef' + suffix], $.preproc_elifdef) : $.preproc_elifdef,
    );
  }

  return {
    ['preproc_if' + suffix]: $ => prec(precedence, seq(
      $._preproc_if_head,
      body($),
      field('alternative', optional(alternativeBlock($))),
      endifDirective($),
    )),

    ['preproc_ifdef' + suffix]: $ => prec(precedence, seq(
      $._preproc_ifdef_head,
      body($),
      field('alternative', optional(alternativeBlock($))),
      endifDirective($),
    )),

    ['preproc_else' + suffix]: $ => prec(precedence, seq(
      preprocessor('else'),
      body($),
    )),

    ['preproc_elif' + suffix]: $ => prec(precedence, seq(
      preprocessor('elif'),
      field('condition', $._preproc_expression),
      conditionEnd($),
      body($),
      field('alternative', optional(alternativeBlock($))),
    )),

    ['preproc_elifdef' + suffix]: $ => prec(precedence, seq(
      choice(preprocessor('elifdef'), preprocessor('elifndef')),
      field('name', $.identifier),
      body($),
      field('alternative', optional(alternativeBlock($))),
    )),
  };
}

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
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

module.exports.PREC = PREC;
module.exports.preprocIf = preprocIf;
module.exports.preprocessor = preprocessor;
module.exports.commaSep = commaSep;
module.exports.commaSep1 = commaSep1;
