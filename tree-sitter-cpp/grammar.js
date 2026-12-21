/**
 * @file C++ grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @author John Drouhard <john@drouhard.dev>
 * @author Pablo Hugen <pabloashugen@protonmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const C = require('tree-sitter-c/grammar');

const PREC = Object.assign(C.PREC, {
  DEFAULTED: 10, // fork: dynamic precedence of `= default;` / `= delete;` definitions
  LAMBDA: 18,
  NEW: C.PREC.CALL + 1,
  STRUCTURED_BINDING: -1,
  THREE_WAY: C.PREC.RELATIONAL + 1,
});

const FOLD_OPERATORS = [
  '+', '-', '*', '/', '%',
  '^', '&', '|',
  '=', '<', '>',
  '<<', '>>',
  '+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=',
  '>>=', '<<=',
  '==', '!=', '<=', '>=',
  '&&', '||',
  ',',
  '.*', '->*',
  'or', 'and', 'bitor', 'xor', 'bitand', 'not_eq',
];

const ASSIGNMENT_OPERATORS = [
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
  'and_eq',
  'or_eq',
  'xor_eq',
];

const commaSep = C.commaSep;
const commaSep1 = C.commaSep1;
const preprocIf = C.preprocIf;

module.exports = grammar(C, {
  name: 'cpp',

  externals: $ => [
    $.raw_string_delimiter,
    $.raw_string_content,
    // fork: the C grammar's whole-line macro tokens (src/macro_line.h)
    $._macro_line_name,
    $._macro_line_call_name,
    $._macro_line_arguments,
    $._macro_line_statement_name,
    $._macro_line_statement_arguments,
    // fork: the C grammar's conditional groups read with their first branch active (src/preproc.h)
    $._preproc_group_start,
    $._preproc_group_open,
    $._preproc_line_end,
    $.preproc_if_directive,
    $.preproc_inactive_branch,
    $.preproc_endif_directive,
    // fork: the C grammar's well-known annotation macros (src/known_macros.h, not read in C++, see
    // `_macro_modifier_name`), Qt's `signals:` / `public slots:` and gMock's `MOCK_METHOD`
    $._known_macro_name,
    $._qt_access_word,
    $._mock_method_name,
    // fork: OpenSSL's `STACK_OF(T)` / `LHASH_OF(T)`, where a type may start (src/known_macros.h)
    $._type_macro_name,
    // fork: the C grammar's `SYSCALL_DEFINE1(...)` function head (not read in C++, see `_top_level_item`)
    $._function_macro_name,
  ],

  conflicts: $ => [
    // fork: `typedef int C::*p;`
    [$._type_declarator, $.template_type],
    // fork: `const EW(Sym) *p` (a macro type) or `const T (*p)(int)`
    [$.type_specifier, $._macro_type_name],
    // C
    [$.type_specifier, $._declarator],
    [$.type_specifier, $.expression],
    [$.sized_type_specifier],
    [$.attributed_statement],
    [$._declaration_modifiers, $.attributed_statement],
    [$._declaration_modifiers, $.using_declaration],
    [$._declaration_modifiers, $.attributed_statement, $.using_declaration],
    [$._top_level_item, $._top_level_statement],
    [$._block_item, $.statement],
    [$.type_qualifier, $.extension_expression],

    // C++
    [$.template_function, $.template_type],
    [$.template_function, $.template_type, $.expression],
    [$.template_function, $.template_type, $.qualified_identifier],
    [$.template_function, $.template_type, $.qualified_identifier, $.qualified_type_identifier],
    [$.template_type, $.qualified_type_identifier],
    [$.qualified_type_identifier, $.qualified_identifier],
    [$.comma_expression, $.initializer_list],
    [$.expression, $._declarator],
    [$.expression, $.structured_binding_declarator],
    [$.expression, $._declarator, $.type_specifier],
    [$.expression, $.identifier_parameter_pack_expansion],
    [$.expression, $._lambda_capture_identifier],
    [$.expression, $._lambda_capture],
    [$.expression, $.structured_binding_declarator, $._lambda_capture_identifier],
    [$.structured_binding_declarator, $._lambda_capture_identifier],
    [$.parameter_list, $.argument_list],
    [$.type_specifier, $.call_expression],
    [$._declaration_specifiers, $._constructor_specifiers],
    [$._binary_fold_operator, $._fold_operator],
    [$._function_declarator_seq],
    [$.type_specifier, $.sized_type_specifier],
    [$.initializer_pair, $.comma_expression],
    [$.expression_statement, $._for_statement_body],
    [$.init_statement, $._for_statement_body],
    [$.field_expression, $.template_method, $.template_type],
    [$.field_expression, $.template_method],
    [$.qualified_field_identifier, $.template_method, $.template_type],
    [$.type_specifier, $.template_type, $.template_function, $.expression],
    [$.splice_type_specifier, $.splice_expression],
    // fork: macro annotations, invocations and rows (from the C grammar) make these GLR ambiguities
    [$._leading_macro_modifier, $.macro_type_declarator, $.abstract_macro_declarator],
    [$._leading_macro_modifier, $.macro_type_declarator],
    [$._macro_modifier_name, $._type_declarator, $.type_specifier],
    [$._type_declarator, $.type_specifier],
    [$._type_declarator, $.sized_type_specifier],
    [$._leading_macro_modifier, $.macro_declarator, $.abstract_macro_declarator],
    [$.type_specifier, $._struct_type_argument],
    [$._macro_modifier_name, $._field_declarator],
    [$._leading_macro_modifier, $.abstract_macro_declarator],
    [$._macro_modifier_name, $._annotated_pointer_declarator],
    [$._macro_modifier_name, $._namespace_macro_line],
    [$._macro_modifier_name, $.sized_type_specifier, $._namespace_macro_line],
    [$.type_specifier, $._namespace_macro_line],
    [$._macro_modifier_name, $._declarator, $.type_specifier, $._namespace_macro_line],
    [$._macro_modifier_name, $.type_specifier, $._namespace_macro_line],
    [$._macro_member_line],
    [$._macro_modifier_name, $._declarator, $.type_specifier, $._macro_member_call],
    [$._macro_modifier_name, $._type_declarator],
    [$.type_specifier, $._macro_pointer_type_descriptor],
    [$.type_specifier, $.call_expression, $._macro_pointer_type_descriptor],
    [$._macro_modifier_name, $.init_declarator],
    [$._macro_modifier_name, $._class_name],
    [$._macro_modifier_name, $._declarator],
    [$._macro_modifier_name, $.expression],
    [$._macro_modifier_name, $._declarator, $.expression],
    [$._macro_modifier_name, $.sized_type_specifier],
    [$._macro_modifier_name, $._declarator, $.type_specifier],
    [$._macro_modifier_name, $.type_specifier, $.expression],
    [$._macro_modifier_name, $._declarator, $.type_specifier, $.expression],
    [$._macro_modifier_name, $.type_specifier],
    [$._macro_invocation, $._top_level_macro_statement],
    [$._macro_invocation, $._top_level_expression_statement],
    [$._macro_declaration, $._declaration_modifiers],
    [$._leading_macro_modifier, $.macro_declarator],
    [$._macro_invocation, $.concatenated_string],
    [$._macro_invocation, $._macro_modifier_name],
    [$._macro_invocation, $._macro_modifier_name, $.sized_type_specifier],
    [$._macro_invocation, $.type_specifier],
    [$._macro_invocation, $._macro_modifier_name, $._declarator, $.type_specifier],
    [$._macro_invocation, $._macro_modifier_name, $.type_specifier, $.expression],
    [$._macro_invocation, $.expression],
    [$._macro_invocation, $._macro_modifier_name, $._declarator, $.type_specifier, $.expression],
    [$._macro_invocation, $._class_name],
    [$._macro_invocation, $._macro_modifier_name, $.type_specifier],
    [$._macro_invocation, $.type_specifier, $._top_level_expression_statement],
  ],

  inline: ($, original) => original.concat([
    $._namespace_identifier,
  ]),

  precedences: $ => [
    [$.argument_list, $.type_qualifier],
    [$._expression_not_binary, $._class_name],
  ],

  rules: {
    _top_level_item: ($, original) => choice(
      ...original.members.filter((member) =>
        member.content?.name != '_old_style_function_definition' &&
        // fork: `SYSCALL_DEFINE1(close, unsigned int, fd) {` is a `constructor_or_destructor_definition`
        member.content?.name != '_macro_function_definition',
      ),
      $.namespace_definition,
      $.concept_definition,
      $.namespace_alias_definition,
      $.using_declaration,
      $.alias_declaration,
      $.static_assert_declaration,
      $.consteval_block_declaration,
      $.template_declaration,
      $.template_instantiation,
      $.module_declaration,
      $.export_declaration,
      $.import_declaration,
      $.global_module_fragment_declaration,
      $.private_module_fragment_declaration,
      alias($.constructor_or_destructor_definition, $.function_definition),
      alias($.operator_cast_definition, $.function_definition),
      alias($.operator_cast_declaration, $.declaration),
    ),

    _block_item: ($, original) => choice(
      ...original.members.filter((member) =>
        member.content?.name != '_old_style_function_definition' &&
        // fork: not the C grammar's `MACRO(args)` statement line without `;`: on long template-heavy
        // calls its extra GLR versions crowd out the right parse
        member.content?.name != '_macro_invocation_call' &&
        // fork: nor its macro declarator with an initializer list: in C++, `range.dim(0) = {0, n, 1};`
        // and `at(i) = {a, b};` assign a braced list
        member.content?.name != '_macro_initialized_declaration' &&
        member.content?.name != '_macro_function_definition' &&
        !(member.name || '').startsWith('preproc_if'), // fork: aliased members have no name
      ),
      $.namespace_definition,
      $.concept_definition,
      $.namespace_alias_definition,
      $.using_declaration,
      $.alias_declaration,
      $.static_assert_declaration,
      $.consteval_block_declaration,
      $.template_declaration,
      $.template_instantiation,
      $.export_declaration,
      $.import_declaration,
      alias($.preproc_if_in_block, $.preproc_if),
      alias($.preproc_ifdef_in_block, $.preproc_ifdef),
      alias($.constructor_or_destructor_definition, $.function_definition),
      alias($.operator_cast_definition, $.function_definition),
      alias($.operator_cast_declaration, $.declaration),
    ),

    ...preprocIf('', $ => $._top_level_item),
    ...preprocIf('_in_block', $ => $._block_item),

    // fork: the C fork also accepts conditionals and `#define`/`#include`/`#undef` lines between the
    // elements of a brace initializer. Not in C++: `{` opens blocks and braced initializers almost
    // everywhere, and the extra directive states derail error recovery on real code. `#embed` stays.
    initializer_list: $ => seq(
      '{',
      commaSep($._initializer_list_element),
      optional(','),
      '}',
    ),

    // Types

    placeholder_type_specifier: $ => prec(1, seq(
      field('constraint', optional(choice(
        alias($.qualified_type_identifier, $.qualified_identifier),
        $.template_type,
        $._type_identifier,
      ))),
      choice($.auto, alias($.decltype_auto, $.decltype)),
    )),

    auto: _ => 'auto',
    decltype_auto: $ => seq(
      'decltype',
      '(',
      $.auto,
      ')',
    ),
    decltype: $ => seq(
      'decltype',
      '(',
      $.expression,
      ')',
    ),

    type_specifier: $ => choice(
      $.struct_specifier,
      $.union_specifier,
      $.enum_specifier,
      $.class_specifier,
      $.sized_type_specifier,
      $.primitive_type,
      $.template_type,
      $.dependent_type,
      $.splice_type_specifier,
      $.placeholder_type_specifier,
      $.decltype,
      alias($._known_type_macro, $.macro_type_specifier), // fork
      prec.right(choice(
        alias($.qualified_type_identifier, $.qualified_identifier),
        $._type_identifier,
      )),
    ),

    // fork: OpenSSL's macros that expand to a type, wherever a type may stand, `STACK_OF(X509) *chain`,
    // `typedef LHASH_OF(CONF_VALUE) CONF_VALUES;`, `(STACK_OF(GENERAL_NAME) *)names`: the C grammar's
    // `macro_type_specifier`, named by src/scanner.c, as C++ reads any other `F(T) *x` first as a call
    // or a declarator
    _known_type_macro: $ => seq(
      field('name', alias($._type_macro_name, $.identifier)),
      '(',
      field('type', $.type_descriptor),
      ')',
    ),

    type_qualifier: (_, original) => choice(
      original,
      'mutable',
      'constinit',
      'consteval',
    ),

    type_descriptor: (_, original) => prec.right(original),

    // Fork addition (fork.26): in an alias declaration and a template argument, where only a type can
    // stand, an annotation macro may end a pointer (`using p = const int* NN;`,
    // `using f = int (*NN)(int);`, `box<const int* NN>`), as clang reads such a macro: nothing there
    // can be a name. Not in casts, `sizeof` or compound literals: there a parenthesized type competes
    // with a parameter list (`f(T* x) {`), and the extra readings crowd the right one out of long
    // declarations. Parameters and members keep the name reading (`void f(int *p)`).
    _type_only_descriptor: $ => prec.right(seq(
      repeat($.type_qualifier),
      field('type', $.type_specifier),
      repeat($.type_qualifier),
      field('declarator', optional($._type_descriptor_declarator)),
    )),

    // fork (fork.27): a type whose declarator ends in such a macro, offered beside `type_descriptor`
    // in casts, `sizeof` and `alignof` (`(const char* NN)p`, `sizeof(int* NN)`) when the text in
    // parentheses cannot be an expression: the type has a qualifier or is a built-in type. With a
    // plain name, `(T * NN)` is also a product, and the extra reading of every such parenthesis
    // crowds the right reading of a long declaration out (`U_CAPI UDate U_EXPORT2 f(ZTrans* t);`).
    // Not in compound literals: `(T* x) {` there would also read a parameter list and a body.
    _macro_pointer_type_descriptor: $ => prec.right(seq(
      choice(
        seq(repeat1($.type_qualifier), field('type', $.type_specifier), repeat($.type_qualifier)),
        seq(field('type', $.type_specifier), repeat1($.type_qualifier)),
        field('type', choice($.primitive_type, $.sized_type_specifier)),
      ),
      field('declarator', choice(
        alias($._abstract_macro_pointer_declarator, $.abstract_pointer_declarator),
        alias($._abstract_macro_parenthesized_declarator, $.abstract_parenthesized_declarator),
        alias($._abstract_macro_function_declarator, $.abstract_function_declarator),
        alias($._abstract_macro_array_declarator, $.abstract_array_declarator),
      )),
    )),

    _type_descriptor_declarator: $ => prec.right(choice(
      $._abstract_declarator,
      alias($._abstract_macro_pointer_declarator, $.abstract_pointer_declarator),
      alias($._abstract_macro_parenthesized_declarator, $.abstract_parenthesized_declarator),
      alias($._abstract_macro_function_declarator, $.abstract_function_declarator),
      alias($._abstract_macro_array_declarator, $.abstract_array_declarator),
    )),

    // `* NN` ending the declarator: the macro stands where a qualifier does, and any other reading
    // wins over it. A declarator after the macro is an `abstract_macro_declarator` (`* NN (*)[2]`).
    _abstract_macro_pointer_declarator: $ => prec.dynamic(-3, prec.right(seq(
      '*',
      repeat($.ms_pointer_modifier),
      repeat($.type_qualifier),
      alias($._macro_modifier_name, $.macro_modifier),
      repeat($.type_qualifier),
    ))),

    _abstract_macro_parenthesized_declarator: $ => prec(1, seq(
      '(',
      optional($.ms_call_modifier),
      alias($._abstract_macro_pointer_declarator, $.abstract_pointer_declarator),
      ')',
    )),

    _abstract_macro_function_declarator: $ => seq(
      field('declarator', alias($._abstract_macro_parenthesized_declarator, $.abstract_parenthesized_declarator)),
      $._function_declarator_seq,
    ),

    _abstract_macro_array_declarator: $ => prec(1, seq(
      field('declarator', alias($._abstract_macro_parenthesized_declarator, $.abstract_parenthesized_declarator)),
      '[',
      repeat(choice($.type_qualifier, 'static')),
      field('size', optional(choice($.expression, '*'))),
      ']',
    )),

    attribute: ($, original) => seq(
      optional(seq('using', field('namespace', $.identifier), ':')),
      ...original.members,
    ),

    annotation: $ => seq('=', $.expression),

    attribute_declaration: ($, original) => choice(
      original,
      seq('[[', commaSep1($.annotation), ']]'),
    ),

    // When used in a trailing return type, these specifiers can now occur immediately before
    // a compound statement. This introduces a shift/reduce conflict that needs to be resolved
    // with an associativity.
    _class_declaration: $ => seq(
      repeat(choice($.attribute_specifier, $.alignas_qualifier)),
      optional($.ms_declspec_modifier),
      repeat($.attribute_declaration),
      $._class_declaration_item,
    ),
    // fork: a struct/union/enum type as a macro argument; not `unsigned`/`long` (C++ casts
    // `unsigned(x)`, `long(x)` keep their reading)
    _struct_type_argument: $ => choice(
      seq(
        field('type', choice($.struct_specifier, $.union_specifier, $.enum_specifier)),
        repeat($.type_qualifier),
        field('declarator', optional($._abstract_declarator)),
      ),
      // fork: a keyword type, `BENCH(f, int)->Range(0, 1)`, `CHECK(char*, p)`, only where nothing
      // else parses (`int (A::*f)(int);` stays a declaration; `int(x)` stays a functional cast: no
      // function declarator here)
      prec.dynamic(-20, seq(
        field('type', $.primitive_type),
        repeat($.type_qualifier),
        field('declarator', optional(choice($.abstract_pointer_declarator, $.abstract_reference_declarator))),
      )),
    ),

    // fork: a namespace body may hold bare macro lines, `ABSL_NAMESPACE_BEGIN`, `U_NAMESPACE_USE`
    // (read as an expression_statement without `;`, only when nothing else parses). A macro line is
    // followed only by a declaration-like member or the closing brace, never by `(`, so a call-like
    // `DEFINE_X(A, B<C<D>>)` keeps its upstream reading.
    // fork: not the C grammar's well-known annotation macros with arguments (`__printf(1, 2)`):
    // in C++ that form would change how ambiguous template arguments resolve elsewhere
    _macro_modifier_name: $ => field('name', $.identifier),
    // (after a function's parameters, `(` after the name opens its arguments)
    macro_modifier: (_, original) => prec.right(original),
    // fork: an annotation macro before a declaration whose type is a qualified name,
    // `EXPORT ns::T x;` (after a type `EXPORT`, the qualified name would be a declarator that
    // another name cannot follow)
    // fork: and a macro type only when the scanner names it, `__owur STACK_OF(X509_NAME) *f(void);`
    // (any `NAME(` there may also open a declarator or the annotation's arguments)
    _leading_macro_type: ($, original) => choice(
      ...original.members.filter((member) => member.name != 'macro_type_specifier'),
      alias($._known_type_macro, $.macro_type_specifier),
      alias($.qualified_type_identifier, $.qualified_identifier),
    ),

    _namespace_body: $ => seq(
      '{',
      repeat(choice($._block_item, $._namespace_macro_prefix)),
      optional(alias($._namespace_macro_line, $.expression_statement)),
      '}',
    ),
    _namespace_macro_line: $ => prec.dynamic(-30, $.identifier),
    _namespace_macro_prefix: $ => seq(
      alias($._namespace_macro_line, $.expression_statement),
      choice(
        $.function_definition,
        $.declaration,
        $.type_definition,
        $.template_declaration,
        $.namespace_definition,
        $.using_declaration,
        $.alias_declaration,
        $.static_assert_declaration,
        $.concept_definition,
        $._empty_declaration,
        $.preproc_include,
        $.preproc_def,
        $.preproc_function_def,
        $.preproc_call,
        alias($.preproc_if_in_block, $.preproc_if),
        alias($.preproc_ifdef_in_block, $.preproc_ifdef),
        $._namespace_macro_prefix,
      ),
    ),

    _macro_member_line: $ => prec.dynamic(-15, seq(
      alias($._macro_member_call, $.call_expression),
      optional(';'),
    )),
    // `NAME(arg, ...)`: at least one argument, each a preprocessor-style expression, so `S()` and
    // `S(int x)` stay constructors
    _macro_member_call: $ => seq(
      field('function', $.identifier),
      field('arguments', alias($._macro_member_arguments, $.argument_list)),
    ),
    _macro_member_arguments: $ => seq(
      '(',
      commaSep1(choice($._preproc_expression, $.string_literal)),
      ')',
    ),

    _class_declaration_item: $ => prec.right(seq(
      choice(
        field('name', $._class_name),
        seq(
          optional(field('name', $._class_name)),
          optional($.virtual_specifier),
          optional($.base_class_clause),
          field('body', $.field_declaration_list),
        ),
        // fork: an export/visibility macro before the class name, `class V8_EXPORT Isolate {`,
        // `class U_I18N_API Notation : public UMemory {` (only with a body)
        prec.dynamic(-2, seq(
          alias($._macro_modifier_name, $.macro_modifier),
          field('name', $._class_name),
          optional($.virtual_specifier),
          optional($.base_class_clause),
          field('body', $.field_declaration_list),
        )),
      ),
      optional($.attribute_specifier),
    )),

    class_specifier: $ => seq(
      'class',
      $._class_declaration,
    ),

    union_specifier: $ => seq(
      'union',
      $._class_declaration,
    ),

    struct_specifier: $ => seq(
      'struct',
      $._class_declaration,
    ),

    _class_name: $ => prec.right(choice(
      $._type_identifier,
      $.template_type,
      $.splice_type_specifier,
      alias($.qualified_type_identifier, $.qualified_identifier),
    )),

    function_definition: ($, original) => ({
      ...original,
      members: original.members.map(
        (e) => e.name !== 'body' ?
          e :
          choice(
            field('body', choice(e.content, $.try_statement)),
            // fork: `void X::f() = delete;`, `bool X::operator==(const X&) const = default;` outside a
            // class body. Upstream read these as a declaration initialised by an identifier `default`
            // (or a MISSING node for `delete`); `= default` / `= delete` is never an initialiser.
            prec.dynamic(PREC.DEFAULTED, $.default_method_clause),
            prec.dynamic(PREC.DEFAULTED, $.delete_method_clause),
          )),
    }),

    declaration: $ => seq(
      $._declaration_specifiers,
      commaSep1(field('declarator', choice(
        seq(
          // C uses _declaration_declarator here for some nice macro parsing in function declarators,
          // but this causes a world of pain for C++ so we'll just stick to the normal _declarator here.
          optional($.ms_call_modifier),
          $._declarator,
          optional($.gnu_asm_expression),
        ),
        $.init_declarator,
      ))),
      ';',
    ),

    virtual_specifier: _ => choice(
      'final', // the only legal value here for classes
      'override', // legal for functions in addition to final, plus permutations.
    ),

    _declaration_modifiers: ($, original) => choice(
      original,
      'virtual',
    ),

    // fork: the C grammar's macro that expands to a type, after a qualifier or a storage class,
    // `const EW(Sym) *symbol`, `static ElfW(Addr) base;` (first in a declaration, `F(T) *x` is also
    // a call). Its name is reduced on its own, so that `static T (*fp)(int);` keeps both readings
    // until one fails (the right-associative `type_specifier` would otherwise always take `(`).
    _declaration_specifiers: ($, original) => choice(
      original,
      prec.dynamic(-1, prec.right(seq(
        repeat1($._declaration_modifiers),
        field('type', alias($._macro_type_call, $.macro_type_specifier)),
        repeat($._declaration_modifiers),
      ))),
    ),
    _macro_type_call: $ => prec.dynamic(-1, seq(
      field('name', $._macro_type_name),
      '(',
      field('type', $.type_descriptor),
      ')',
    )),
    _macro_type_name: $ => $.identifier,

    explicit_function_specifier: $ => choice(
      'explicit',
      prec(PREC.CALL, seq(
        'explicit',
        '(',
        $.expression,
        ')',
      )),
    ),

    base_class_clause: $ => seq(
      ':',
      commaSep1(seq(
        repeat($.attribute_declaration),
        optional(choice(
          $.access_specifier,
          seq($.access_specifier, optional('virtual')),
          seq('virtual', optional($.access_specifier)),
        )),
        $._class_name,
        optional('...'),
      )),
    ),

    enum_specifier: $ => prec.right(seq(
      'enum',
      optional(choice('class', 'struct')),
      repeat($.attribute_declaration), // fork: `enum class [[nodiscard]] E`
      choice(
        seq(
          field('name', $._class_name),
          optional($._enum_base_clause),
          optional(field('body', $.enumerator_list)),
        ),
        field('body', $.enumerator_list),
        seq($._enum_base_clause, field('body', $.enumerator_list)), // fork: `enum : uint8_t { ... }`
      ),
      optional($.attribute_specifier),
    )),

    _enum_base_clause: $ => prec.left(seq(
      ':',
      field('base', choice(
        alias($.qualified_type_identifier, $.qualified_identifier),
        $._type_identifier,
        $.primitive_type,
        $.sized_type_specifier,
      )),
    )),

    // The `auto` storage class is removed in C++0x in order to allow for the `auto` type.
    storage_class_specifier: (_, original) => choice(
      ...original.members.filter((member) => member.value !== 'auto'),
      'thread_local',
    ),

    dependent_type: $ => prec.dynamic(-1, prec.right(seq(
      'typename',
      $.type_specifier,
    ))),
    // (in a requirement body, `typename T::x` starts a type requirement)
    _dependent_class_type: $ => prec(-1, seq('typename', alias($.qualified_type_identifier, $.qualified_identifier))),

    // Declarations

    module_name: $ => seq(
      $.identifier,
      repeat(seq('.', $.identifier),
      ),
    ),

    module_partition: $ => seq(
      ':',
      $.module_name,
    ),

    module_declaration: $ => seq(
      optional('export'),
      'module',
      field('name', $.module_name),
      field('partition', optional($.module_partition)),
      optional($.attribute_declaration),
      ';',
    ),

    export_declaration: $ => prec(1, seq(
      'export',
      choice($._block_item, $.declaration_list),
    )),

    import_declaration: $ => seq(
      'import',
      choice(
        field('name', $.module_name),
        field('partition', $.module_partition),
        field('header', choice(
          $.string_literal,
          $.system_lib_string,
        )),
      ),
      optional($.attribute_declaration),
      ';',
    ),

    global_module_fragment_declaration: _ => seq('module', ';'),
    private_module_fragment_declaration: _ => seq('module', ':', 'private', ';'),

    template_declaration: $ => seq(
      'template',
      field('parameters', $.template_parameter_list),
      optional($.requires_clause),
      choice(
        $._empty_declaration,
        $.alias_declaration,
        $.declaration,
        $.template_declaration,
        $.function_definition,
        $.concept_definition,
        $.friend_declaration,
        alias($.constructor_or_destructor_declaration, $.declaration),
        alias($.constructor_or_destructor_definition, $.function_definition),
        alias($.operator_cast_declaration, $.declaration),
        alias($.operator_cast_definition, $.function_definition),
      ),
    ),

    template_instantiation: $ => prec(1, seq(
      optional('extern'),
      'template',
      choice(
        seq(
          optional($._declaration_specifiers),
          field('declarator', $._declarator),
        ),
        // fork: `extern template class std::vector<int>;` declares no declarator
        $._declaration_specifiers,
      ),
      ';',
    )),

    template_parameter_list: $ => seq(
      '<',
      commaSep(choice(
        $.parameter_declaration,
        $.optional_parameter_declaration,
        $.type_parameter_declaration,
        $.variadic_parameter_declaration,
        $.variadic_type_parameter_declaration,
        $.optional_type_parameter_declaration,
        $.template_template_parameter_declaration,
        // fork: a macro that expands to a parameter, `ENABLE_IF(std::is_integral_v<T>)`, read as
        // the call it is written as, where nothing else parses
        prec.dynamic(-15, $.call_expression),
      )),
      alias(token(prec(1, '>')), '>'),
    ),

    type_parameter_declaration: $ => prec(1, seq(
      choice('typename', 'class'),
      optional($._type_identifier),
    )),

    variadic_type_parameter_declaration: $ => prec(1, seq(
      choice('typename', 'class'),
      '...',
      optional($._type_identifier),
    )),

    optional_type_parameter_declaration: $ => seq(
      choice('typename', 'class'),
      optional(field('name', $._type_identifier)),
      '=',
      field('default_type', $.type_specifier),
    ),

    template_template_parameter_declaration: $ => seq(
      'template',
      field('parameters', $.template_parameter_list),
      choice(
        $.type_parameter_declaration,
        $.variadic_type_parameter_declaration,
        $.optional_type_parameter_declaration,
      ),
    ),

    parameter_list: $ => seq(
      '(',
      commaSep(choice(
        $.parameter_declaration,
        $.explicit_object_parameter_declaration,
        $.optional_parameter_declaration,
        $.variadic_parameter_declaration,
        '...',
      )),
      ')',
    ),

    explicit_object_parameter_declaration: $ => seq(
      $.this,
      $.parameter_declaration,
    ),

    optional_parameter_declaration: $ => seq(
      $._declaration_specifiers,
      // fork: also an unnamed pointer, `std::enable_if_t<C, int>* = nullptr`, `void f(int* = 0)`
      field('declarator', optional(choice(
        $._declarator,
        $.abstract_reference_declarator,
        $.abstract_pointer_declarator,
      ))),
      '=',
      // fork: `const T &x = {}` takes a braced default
      field('default_value', choice($.expression, $.initializer_list)),
    ),

    variadic_parameter_declaration: $ => seq(
      $._declaration_specifiers,
      field('declarator', choice(
        $.variadic_declarator,
        alias($.variadic_reference_declarator, $.reference_declarator),
      )),
    ),

    variadic_declarator: $ => seq(
      '...',
      optional($.identifier),
    ),

    variadic_reference_declarator: $ => seq(
      choice('&&', '&'),
      $.variadic_declarator,
    ),

    init_declarator: ($, original) => choice(
      // fork: not the C grammar's `register long a0 asm("a0") = x;` (it conflicts with C++ declarators)
      ...original.members.filter((member) => !JSON.stringify(member).includes('gnu_asm_expression')),
      seq(
        field('declarator', $._declarator),
        field('value', choice(
          $.argument_list,
          $.initializer_list,
        )),
      ),
    ),

    operator_cast: $ => prec.right(1, seq(
      'operator',
      $._declaration_specifiers,
      field('declarator', $._abstract_declarator),
    )),

    // Avoid ambiguity between compound statement and initializer list in a construct like:
    //   A b {};
    compound_statement: (_, original) => prec(-1, original),

    field_initializer_list: $ => seq(
      ':',
      commaSep1($.field_initializer),
    ),

    field_initializer: $ => prec(1, seq(
      choice(
        $._field_identifier,
        $.template_method,
        alias($.qualified_field_identifier, $.qualified_identifier),
      ),
      choice($.initializer_list, $.argument_list),
      optional('...'),
    )),

    _field_declaration_list_item: ($, original) => choice(
      // fork: not the C grammar's `MACRO(args)` member line (in a class body that is a constructor);
      // a member macro with preprocessor-style arguments only, `EIGEN_DENSE_PUBLIC_INTERFACE(Matrix)`
      ...original.members.filter((member) => member.content?.name != '_macro_invocation_field'),
      alias($._macro_member_line, $.expression_statement),
      $.template_declaration,
      alias($.inline_method_definition, $.function_definition),
      alias($.constructor_or_destructor_definition, $.function_definition),
      alias($.constructor_or_destructor_declaration, $.declaration),
      alias($.operator_cast_definition, $.function_definition),
      alias($.operator_cast_declaration, $.declaration),
      alias($._macro_constructor_definition, $.function_definition), // fork
      $.friend_declaration,
      seq($.access_specifier, ':'),
      // fork: Qt's `signals:`, `public slots:`, `Q_SIGNALS:`, `private Q_SLOTS:`
      seq(alias($._qt_access_specifier, $.access_specifier), ':'),
      // fork: gMock's `MOCK_METHOD(int, F, (int a, int b), (const, override));`, whose arguments are
      // a type, a name, a parameter list and qualifiers (named by src/scanner.c, see src/known_macros.h)
      alias($._mock_method_line, $.expression_statement),
      $.alias_declaration,
      $.using_declaration,
      $.type_definition,
      $.static_assert_declaration,
      $.consteval_block_declaration,
      ';',
    ),

    field_declaration: $ => seq(
      $._declaration_specifiers,
      commaSep(choice(
        seq(
          field('declarator', $._field_declarator),
          optional(choice(
            $.bitfield_clause,
            field('default_value', $.initializer_list),
            seq('=', field('default_value', choice($.expression, $.initializer_list))),
            // fork: `struct entry items[] __counted_by(count);`, `u8 buf[16] __aligned(8);`
            prec.dynamic(-2, repeat1($.macro_modifier)),
          )),
        ),
        $.bitfield_clause, // fork: an unnamed bit-field, `unsigned :4;`
      )),
      optional($.attribute_specifier),
      ';',
    ),

    inline_method_definition: $ => seq(
      $._declaration_specifiers,
      field('declarator', $._field_declarator),
      choice(
        field('body', choice($.compound_statement, $.try_statement)),
        $.default_method_clause,
        $.delete_method_clause,
        $.pure_virtual_clause,
      ),
    ),

    _constructor_specifiers: $ => choice(
      $._declaration_modifiers,
      $.explicit_function_specifier,
    ),

    operator_cast_definition: $ => seq(
      repeat($._constructor_specifiers),
      field('declarator', choice(
        $.operator_cast,
        alias($.qualified_operator_cast_identifier, $.qualified_identifier),
      )),
      field('body', choice($.compound_statement, $.try_statement)),
    ),

    operator_cast_declaration: $ => prec(1, seq(
      repeat($._constructor_specifiers),
      field('declarator', choice(
        $.operator_cast,
        alias($.qualified_operator_cast_identifier, $.qualified_identifier),
      )),
      optional(seq('=', field('default_value', $.expression))),
      ';',
    )),

    constructor_try_statement: $ => seq(
      'try',
      optional($.field_initializer_list),
      field('body', $.compound_statement),
      repeat1($.catch_clause),
    ),

    constructor_or_destructor_definition: $ => seq(
      repeat($._constructor_specifiers),
      field('declarator', $.function_declarator),
      choice(
        seq(
          optional($.field_initializer_list),
          field('body', $.compound_statement),
        ),
        alias($.constructor_try_statement, $.try_statement),
        // fork: outrank `X::~X() = default;` read as an assignment to a destructor call
        // (an upstream HEAD regression since explicit operator/destructor calls parse as calls)
        prec.dynamic(PREC.DEFAULTED, $.default_method_clause),
        prec.dynamic(PREC.DEFAULTED, $.delete_method_clause),
        $.pure_virtual_clause,
      ),
    ),

    // fork: an annotation macro before a constructor or a conversion function defined in a class
    // body, `CONSTEXPR node(int a) : v(a) {}`, `EXPORT operator const char*() const { ... }`, only
    // where nothing else parses (`T f(int) {` keeps its return type)
    _macro_constructor_definition: $ => prec.dynamic(-20, seq(
      repeat($._constructor_specifiers),
      $._leading_macro_modifier,
      repeat($._constructor_specifiers),
      choice(
        seq(
          field('declarator', $.function_declarator),
          optional($.field_initializer_list),
          field('body', $.compound_statement),
        ),
        seq(
          field('declarator', $.operator_cast),
          field('body', $.compound_statement),
        ),
      ),
    )),

    constructor_or_destructor_declaration: $ => seq(
      repeat($._constructor_specifiers),
      field('declarator', $.function_declarator),
      ';',
    ),

    default_method_clause: _ => seq('=', 'default', ';'),
    delete_method_clause: _ => seq('=', 'delete', ';'),
    pure_virtual_clause: _ => seq('=', /0/, ';'),

    friend_declaration: $ => seq(
      optional('constexpr'),
      'friend',
      choice(
        $.declaration,
        $.function_definition,
        seq(
          optional(choice(
            'class',
            'struct',
            'union',
          )),
          $._class_name, ';',
        ),
      ),
    ),

    _mock_method_line: $ => seq(
      alias($._mock_method_call, $.call_expression),
      ';',
    ),
    _mock_method_call: $ => seq(
      field('function', alias($._mock_method_name, $.identifier)),
      field('arguments', alias($._mock_method_arguments, $.argument_list)),
    ),
    // `(int, F, (int a, int b), (const, override))`: the return type (in parentheses when it holds a
    // comma), the method name, its parameters and its qualifiers
    _mock_method_arguments: $ => seq(
      '(',
      choice($.type_descriptor, seq('(', $.type_descriptor, ')')),
      ',',
      $.identifier,
      ',',
      $.parameter_list,
      optional(seq(',', alias($._mock_method_qualifiers, $.argument_list))),
      ')',
    ),
    // `(const, override)`, `(const override)`, `(noexcept)`, `(Calltype(STDMETHODCALLTYPE))`, `(ref(&))`
    _mock_method_qualifiers: $ => seq('(', commaSep(choice(
      $.call_expression,
      repeat1(choice(
        $.type_qualifier,
        $.virtual_specifier,
        $.noexcept,
        seq('ref', '(', $.ref_qualifier, ')'),
      )),
    )), ')'),

    _qt_access_specifier: $ => seq(
      optional(choice('public', 'private', 'protected')),
      alias($._qt_access_word, $.identifier),
    ),

    access_specifier: _ => choice(
      'public',
      'private',
      'protected',
    ),

    _declarator: ($, original) => choice(
      original,
      $.reference_declarator,
      $.qualified_identifier,
      $.template_function,
      $.operator_name,
      $.destructor_name,
      $.structured_binding_declarator,
    ),

    _field_declarator: ($, original) => choice(
      original,
      alias($.reference_field_declarator, $.reference_declarator),
      $.template_method,
      $.operator_name,
    ),

    _type_declarator: ($, original) => choice(
      original,
      alias($.reference_type_declarator, $.reference_declarator),
      // fork: `typedef int C::*p;`, shaped like the declaration `int C::*p;`
      alias($._type_member_pointer_declarator, $.qualified_identifier),
    ),

    _type_member_pointer_declarator: $ => seq(
      $._scope_resolution,
      field('name', choice(
        alias($._type_member_pointer_declarator, $.qualified_identifier),
        $.pointer_type_declarator,
      )),
    ),

    _abstract_declarator: ($, original) => choice(
      original,
      $.abstract_reference_declarator,
    ),

    // fork: `R (C::*)(Args...)`, an unnamed pointer to member in parentheses
    abstract_parenthesized_declarator: ($, original) => choice(
      original,
      prec(1, seq('(', alias($._abstract_member_pointer_declarator, $.qualified_identifier), ')')),
    ),

    // shaped like the named `R (C::*p)(Args...)`
    _abstract_member_pointer_declarator: $ => seq(
      $._scope_resolution,
      field('name', choice(
        alias($._abstract_member_pointer_declarator, $.qualified_identifier),
        $.abstract_pointer_declarator,
      )),
    ),

    reference_declarator: $ => prec.dynamic(1, prec.right(seq(choice('&', '&&'), $._declarator))),
    reference_field_declarator: $ => prec.dynamic(1, prec.right(seq(choice('&', '&&'), $._field_declarator))),
    reference_type_declarator: $ => prec.dynamic(1, prec.right(seq(choice('&', '&&'), $._type_declarator))),
    abstract_reference_declarator: $ => prec.right(seq(choice('&', '&&'), optional($._abstract_declarator))),

    structured_binding_declarator: $ => prec.dynamic(PREC.STRUCTURED_BINDING, seq(
      '[', commaSep1($.identifier), ']',
    )),

    ref_qualifier: _ => choice('&', '&&'),

    _function_declarator_seq: $ => seq(
      field('parameters', $.parameter_list),
      optional($._function_attributes_start),
      optional($.ref_qualifier),
      optional($._function_exception_specification),
      optional($._function_attributes_end),
      optional($.trailing_return_type),
      optional($._function_postfix),
    ),

    _function_attributes_start: $ => prec(1, choice(
      seq(repeat1($.attribute_specifier), repeat($.type_qualifier)),
      seq(repeat($.attribute_specifier), repeat1($.type_qualifier)),
    )),

    _function_exception_specification: $ => choice(
      $.noexcept,
      $.throw_specifier,
    ),

    _function_attributes_end: $ => prec.right(seq(
      optional($.gnu_asm_expression),
      choice(
        seq(repeat1($.attribute_specifier), repeat($.attribute_declaration)),
        seq(repeat($.attribute_specifier), repeat1($.attribute_declaration)),
        // fork: annotation macros after the parameters, which the preprocessor turns into
        // attributes or into nothing, `void f(int n) LOCKS_EXCLUDED(mu);`, `int g() const NOEXCEPT {`
        // (one, only where nothing else parses: `DECLARE(Matrix)` / `Matrix() = default;`,
        // `SET_NAME(A)` / `SET_SIZE(A)` / `bool f() const;` keep their member macro lines)
        prec.dynamic(-40, seq(
          repeat($.attribute_specifier),
          $.macro_modifier,
          repeat($.attribute_specifier),
          repeat($.attribute_declaration),
        )),
      ),
    )),

    _function_postfix: $ => prec.right(choice(
      repeat1($.virtual_specifier),
      $.requires_clause,
    )),

    function_declarator: $ => prec.dynamic(1, seq(
      field('declarator', $._declarator),
      $._function_declarator_seq,
    )),

    function_field_declarator: $ => prec.dynamic(1, seq(
      field('declarator', $._field_declarator),
      $._function_declarator_seq,
    )),

    abstract_function_declarator: $ => seq(
      field('declarator', optional($._abstract_declarator)),
      $._function_declarator_seq,
    ),

    trailing_return_type: $ => seq('->', $.type_descriptor),

    noexcept: $ => prec.right(seq(
      'noexcept',
      optional(
        seq(
          '(',
          optional($.expression),
          ')',
        ),
      ),
    )),

    throw_specifier: $ => seq(
      'throw',
      seq(
        '(',
        commaSep($.type_descriptor),
        ')',
      ),
    ),

    template_type: $ => seq(
      field('name', $._type_identifier),
      field('arguments', $.template_argument_list),
    ),

    template_method: $ => seq(
      field('name', choice($._field_identifier, $.operator_name)),
      field('arguments', $.template_argument_list),
    ),

    template_function: $ => seq(
      field('name', $.identifier),
      field('arguments', $.template_argument_list),
    ),

    template_argument_list: $ => seq(
      '<',
      commaSep(choice(
        prec.dynamic(3, alias($._type_only_descriptor, $.type_descriptor)),
        prec.dynamic(2, alias($.type_parameter_pack_expansion, $.parameter_pack_expansion)),
        prec.dynamic(1, $.expression),
      )),
      alias(token(prec(1, '>')), '>'),
    ),

    namespace_definition: $ => seq(
      optional('inline'),
      'namespace',
      optional($.attribute_declaration),
      field('name', optional(
        choice(
          $._namespace_identifier,
          $.nested_namespace_specifier,
        ))),
      field('body', alias($._namespace_body, $.declaration_list)),
    ),

    namespace_alias_definition: $ => seq(
      'namespace',
      field('name', $._namespace_identifier),
      '=',
      choice(
        $._namespace_identifier,
        $.nested_namespace_specifier,
        $.splice_specifier,
      ),
      ';',
    ),

    _namespace_specifier: $ => seq(
      optional('inline'),
      $._namespace_identifier,
    ),

    nested_namespace_specifier: $ => prec(1, seq(
      optional($._namespace_specifier),
      '::',
      choice(
        $.nested_namespace_specifier,
        $._namespace_specifier,
      ),
    )),

    using_declaration: $ => seq(
      repeat($.attribute_declaration),
      'using',
      optional(choice('namespace', 'enum')),
      // fork: C++17 `using A::f, B::g;` and `using Ts::operator()...;`, and a dependent type
      // named in a class, `using typename B::value_type;`
      commaSep1(seq(
        optional('typename'),
        choice(
          $.identifier,
          $.qualified_identifier,
          $.splice_type_specifier,
        ),
        optional('...'),
      )),
      ';',
    ),

    alias_declaration: $ => seq(
      'using',
      field('name', $._type_identifier),
      // fork: also annotation macros, `using T ABSL_DEPRECATED("x") = int;`
      repeat(choice($.attribute_declaration, $.macro_modifier)),
      '=',
      field('type', alias($._type_only_descriptor, $.type_descriptor)),
      ';',
    ),

    static_assert_declaration: $ => seq(
      'static_assert',
      '(',
      field('condition', $.expression),
      optional(seq(
        ',',
        field('message', $._string),
      )),
      ')',
      ';',
    ),

    consteval_block_declaration: $ => seq(
      'consteval',
      field('body', $.compound_statement),
    ),

    concept_definition: $ => seq(
      'concept',
      field('name', $.identifier),
      '=',
      $.expression,
      ';',
    ),

    // Statements

    // fork: keep upstream's labeled_statement. The C fork lets a label end a block (C23); in C++ that
    // also lets `public:` in a class body misread as a function body (`class MACRO Name { ... }`)
    // end a statement, so the next `explicit` / `virtual` lexes as a keyword and errors.
    labeled_statement: $ => seq(
      field('label', $._statement_identifier),
      ':',
      choice($.declaration, $.statement),
    ),

    _top_level_statement: ($, original) => choice(
      original,
      $.co_return_statement,
      $.co_yield_statement,
      $.for_range_loop,
      $.expansion_statement,
      $.try_statement,
      $.throw_statement,
    ),

    _non_case_statement: ($, original) => choice(
      original,
      $.co_return_statement,
      $.co_yield_statement,
      $.for_range_loop,
      $.expansion_statement,
      $.try_statement,
      $.throw_statement,
    ),

    switch_statement: $ => seq(
      'switch',
      field('condition', $.condition_clause),
      field('body', $.compound_statement),
    ),

    while_statement: $ => seq(
      'while',
      field('condition', $.condition_clause),
      field('body', $.statement),
    ),

    if_statement: $ => prec.right(seq(
      'if',
      choice(
        seq(
          // fork: or a macro that stands for `constexpr` or for nothing, `if CONSTEXPR (x)`
          optional(choice('constexpr', alias($._macro_modifier_name, $.macro_modifier))),
          field('condition', $.condition_clause),
          field('consequence', $.statement),
        ),
        // fork: C++23 `if consteval { ... }` / `if !consteval { ... }` (no condition)
        seq(
          optional(choice('!', 'not')),
          'consteval',
          field('consequence', $.compound_statement),
        ),
      ),
      optional(field('alternative', $.else_clause)),
    )),

    // Using prec(1) instead of prec.dynamic(1) causes issues with the
    // range loop's declaration specifiers if `int` is passed in, it'll
    // always prefer the standard for loop and give us a parse error.
    _for_statement_body: ($, original) => prec.dynamic(1, original),
    for_range_loop: $ => seq(
      'for',
      '(',
      $._for_range_loop_body,
      ')',
      field('body', $.statement),
    ),
    _for_range_loop_body: $ => seq(
      field('initializer', optional($.init_statement)),
      $._declaration_specifiers,
      field('declarator', $._declarator),
      ':',
      field('right', choice(
        $.expression,
        $.initializer_list,
      )),
    ),

    init_statement: $ => choice(
      $.alias_declaration,
      $.type_definition,
      $.declaration,
      $.expression_statement,
    ),

    condition_clause: $ => seq(
      '(',
      field('initializer', optional($.init_statement)),
      field('value', choice(
        $.expression,
        $.comma_expression,
        alias($.condition_declaration, $.declaration),
      )),
      ')',
    ),

    condition_declaration: $ => seq(
      $._declaration_specifiers,
      field('declarator', $._declarator),
      choice(
        seq(
          '=',
          field('value', $.expression),
        ),
        field('value', $.initializer_list),
      ),
    ),

    return_statement: ($, original) => seq(
      choice(
        original,
        seq('return', $.initializer_list, ';'),
      ),
    ),

    co_return_statement: $ => seq(
      'co_return',
      optional($.expression),
      ';',
    ),

    co_yield_statement: $ => seq(
      'co_yield',
      $.expression,
      ';',
    ),

    throw_statement: $ => seq(
      'throw',
      optional($.expression),
      ';',
    ),

    try_statement: $ => seq(
      'try',
      field('body', $.compound_statement),
      repeat1($.catch_clause),
    ),

    catch_clause: $ => seq(
      'catch',
      field('parameters', $.parameter_list),
      field('body', $.compound_statement),
    ),

    // Expressions

    _expression_not_binary: ($, original) => choice(
      original,
      $.co_await_expression,
      $.requires_expression,
      $.requires_clause,
      $.template_function,
      $.qualified_identifier,
      $.new_expression,
      $.delete_expression,
      $.lambda_expression,
      $.parameter_pack_expansion,
      $.this,
      $.user_defined_literal,
      $.fold_expression,
      $.reflect_expression,
      // fork: an operator function named by itself, `operator++();`, `operator()(x)` in a member
      $.operator_name,
      $.splice_expression,
    ),

    _string: $ => choice(
      $.string_literal,
      $.raw_string_literal,
      $.concatenated_string,
    ),

    raw_string_literal: $ => seq(
      choice('R"', 'LR"', 'uR"', 'UR"', 'u8R"'),
      choice(
        seq(
          field('delimiter', $.raw_string_delimiter),
          '(',
          $.raw_string_content,
          ')',
          $.raw_string_delimiter,
        ),
        seq('(', $.raw_string_content, ')'),
      ),
      '"',
    ),

    subscript_expression: $ => prec(PREC.SUBSCRIPT, seq(
      field('argument', $.expression),
      field('indices', $.subscript_argument_list),
    )),

    subscript_argument_list: $ => seq(
      '[',
      commaSep(choice($.expression, $.initializer_list)),
      ']',
    ),

    call_expression: ($, original) => prec.dynamic(1, choice(original, seq(
      field('function', choice($.primitive_type, seq(
        optional('typename'),
        $.splice_type_specifier,
      ))),
      field('arguments', $.argument_list),
    ))),

    co_await_expression: $ => prec.left(PREC.UNARY, seq(
      field('operator', 'co_await'),
      field('argument', $.expression),
    )),

    new_expression: $ => prec.right(PREC.NEW, seq(
      optional('::'),
      'new',
      field('placement', optional($.argument_list)),
      field('type', $.type_specifier),
      // fork: `new char*[n]`, `new Node*` (a pointer type to allocate)
      field('declarator', optional(choice($.new_declarator, alias($._new_pointer_declarator, $.abstract_pointer_declarator)))),
      field('arguments', optional(choice(
        $.argument_list,
        $.initializer_list,
      ))),
    )),

    _new_pointer_declarator: $ => prec.right(seq(
      '*',
      repeat($.type_qualifier),
      field('declarator', optional(choice(
        alias($._new_pointer_declarator, $.abstract_pointer_declarator),
        $.new_declarator,
      ))),
    )),

    new_declarator: $ => prec.right(seq(
      '[',
      field('length', $.expression),
      ']',
      optional($.new_declarator),
    )),

    delete_expression: $ => seq(
      optional('::'),
      'delete',
      optional(seq('[', ']')),
      $.expression,
    ),

    field_expression: $ => seq(
      prec(PREC.FIELD, seq(
        field('argument', $.expression),
        field('operator', choice('.', '.*', '->', '->*')), // fork: `->*`
      )),
      field('field', choice(
        prec.dynamic(1, $._field_identifier),
        alias($.qualified_field_identifier, $.qualified_identifier),
        $.destructor_name,
        $.template_method,
        alias($.dependent_field_identifier, $.dependent_name),
        $.operator_name,
        alias($._conversion_function_name, $.operator_name), // fork
        $.splice_expression,
      )),
    ),

    // fork: a conversion function named in a member access, `a.operator int()`,
    // `p->operator const char*()`: a type and pointer or reference operators ([class.conv.fct]),
    // never a parameter list of its own
    _conversion_function_name: $ => prec.right(seq(
      'operator',
      repeat($.type_qualifier),
      field('type', $.type_specifier),
      repeat($.type_qualifier),
      repeat(choice('*', '&', '&&')),
    )),

    type_requirement: $ => seq('typename', $._class_name),

    compound_requirement: $ => seq(
      '{', $.expression, '}',
      optional('noexcept'),
      optional($.trailing_return_type),
      ';',
    ),

    _requirement: $ => choice(
      alias($.expression_statement, $.simple_requirement),
      $.type_requirement,
      $.compound_requirement,
    ),

    requirement_seq: $ => seq('{', repeat($._requirement), '}'),

    constraint_conjunction: $ => prec.left(PREC.LOGICAL_AND, seq(
      field('left', $._requirement_clause_constraint),
      field('operator', choice('&&', 'and')),
      field('right', $._requirement_clause_constraint)),
    ),

    constraint_disjunction: $ => prec.left(PREC.LOGICAL_OR, seq(
      field('left', $._requirement_clause_constraint),
      field('operator', choice('||', 'or')),
      field('right', $._requirement_clause_constraint)),
    ),

    _requirement_clause_constraint: $ => choice(
      // Primary expressions"
      $.true,
      $.false,
      $._class_name,
      $.fold_expression,
      $.lambda_expression,
      $.requires_expression,

      // Parenthesized expressions
      seq('(', $.expression, ')'),

      // conjunction or disjunction of the above
      $.constraint_conjunction,
      $.constraint_disjunction,
    ),

    requires_clause: $ => seq(
      'requires',
      field('constraint', $._requirement_clause_constraint),
    ),

    requires_parameter_list: $ => seq(
      '(',
      commaSep(choice(
        $.parameter_declaration,
        $.optional_parameter_declaration,
        $.variadic_parameter_declaration,
      )),
      ')',
    ),

    requires_expression: $ => seq(
      'requires',
      field('parameters', optional(alias($.requires_parameter_list, $.parameter_list))),
      field('requirements', $.requirement_seq),
    ),

    lambda_specifier: $ => choice(
      'static',
      'constexpr',
      'consteval',
      'mutable',
    ),

    lambda_declarator: $ => choice(
      // main declarator form, includes parameter list
      seq(
        repeat($.attribute_declaration),
        field('parameters', $.parameter_list),
        repeat($.lambda_specifier),
        optional($._function_exception_specification),
        repeat($.attribute_declaration),
        optional($.trailing_return_type),
        optional($.requires_clause),
      ),

      // forms supporting omitted parameter list
      repeat1($.attribute_declaration),
      seq(
        repeat($.attribute_declaration),
        $.trailing_return_type,
      ),
      seq(
        repeat($.attribute_declaration),
        $._function_exception_specification,
        repeat($.attribute_declaration),
        optional($.trailing_return_type),
      ),
      seq(
        repeat($.attribute_declaration),
        repeat1($.lambda_specifier),
        optional($._function_exception_specification),
        repeat($.attribute_declaration),
        optional($.trailing_return_type),
      ),
    ),

    lambda_expression: $ => seq(
      field('captures', $.lambda_capture_specifier),
      optional(seq(
        field('template_parameters', $.template_parameter_list),
        optional(field('constraint', $.requires_clause)),
      )),
      optional(field('declarator', $.lambda_declarator)),
      field('body', $.compound_statement),
    ),

    lambda_capture_specifier: $ => prec(PREC.LAMBDA, seq(
      '[',
      choice(
        $.lambda_default_capture,
        commaSep($._lambda_capture),
        seq(
          $.lambda_default_capture,
          ',', commaSep1($._lambda_capture),
        ),
      ),
      ']',
    )),

    lambda_default_capture: _ => choice('=', '&'),

    _lambda_capture_identifier: $ => seq(
      optional('&'),
      choice(
        $.identifier,
        $.qualified_identifier,
        alias($.identifier_parameter_pack_expansion, $.parameter_pack_expansion),
      ),
    ),

    lambda_capture_initializer: $ => seq(
      optional('&'),
      optional('...'),
      field('left', $.identifier),
      '=',
      field('right', $.expression),
    ),

    _lambda_capture: $ => choice(
      seq(optional('*'), $.this),
      $._lambda_capture_identifier,
      $.lambda_capture_initializer,
    ),

    _fold_operator: _ => choice(...FOLD_OPERATORS),
    _binary_fold_operator: _ => choice(...FOLD_OPERATORS.map((operator) => seq(field('operator', operator), '...', operator))),

    _unary_left_fold: $ => seq(
      field('left', '...'),
      field('operator', $._fold_operator),
      field('right', $.expression),
    ),
    _unary_right_fold: $ => seq(
      field('left', $.expression),
      field('operator', $._fold_operator),
      field('right', '...'),
    ),
    _binary_fold: $ => seq(
      field('left', $.expression),
      $._binary_fold_operator,
      field('right', $.expression),
    ),

    fold_expression: $ => seq(
      '(',
      choice(
        $._unary_right_fold,
        $._unary_left_fold,
        $._binary_fold,
      ),
      ')',
    ),

    parameter_pack_expansion: $ => prec(-1, seq(
      field('pattern', $.expression),
      '...',
    )),

    type_parameter_pack_expansion: $ => seq(
      field('pattern', $.type_descriptor),
      '...',
    ),

    identifier_parameter_pack_expansion: $ => seq(
      field('pattern', $.identifier),
      '...',
    ),

    // fork (fork.27): the type of a cast, `sizeof` and `alignof` takes an annotation macro after `*`
    // as well (`(const char* NN)p`, `sizeof(int* NN)`); see `_type_only_descriptor`
    cast_expression: $ => prec(PREC.CAST, seq(
      '(',
      field('type', choice(
        $.type_descriptor,
        alias($._macro_pointer_type_descriptor, $.type_descriptor),
        prec.dynamic(-2, alias($._macro_cast_type, $.type_descriptor)),
      )),
      ')',
      field('value', $.expression),
    )),

    alignof_expression: $ => prec(PREC.SIZEOF, seq(
      choice('__alignof__', '__alignof', '_alignof', 'alignof', '_Alignof'),
      seq('(', field('type', choice(
        $.type_descriptor,
        alias($._macro_pointer_type_descriptor, $.type_descriptor),
      )), ')'),
    )),

    sizeof_expression: $ => prec.right(PREC.SIZEOF, choice(
      prec(PREC.SIZEOF, seq(
        'sizeof',
        choice(
          field('value', $.expression),
          seq('(', field('type', choice(
            $.type_descriptor,
            alias($._macro_pointer_type_descriptor, $.type_descriptor),
          )), ')'),
        ),
      )),
      seq(
        'sizeof', '...',
        '(',
        field('value', $.identifier),
        ')',
      ),
    )),

    unary_expression: ($, original) => choice(
      original,
      prec.left(PREC.UNARY, seq(
        field('operator', choice('not', 'compl')),
        field('argument', $.expression),
      )),
    ),

    binary_expression: ($, original) => {
      const table = [
        ['<=>', PREC.THREE_WAY],
        ['or', PREC.LOGICAL_OR],
        ['and', PREC.LOGICAL_AND],
        ['bitor', PREC.INCLUSIVE_OR],
        ['xor', PREC.EXCLUSIVE_OR],
        ['bitand', PREC.BITWISE_AND],
        ['not_eq', PREC.EQUAL],
      ];

      return choice(
        original,
        ...table.map(([operator, precedence]) => {
          return prec.left(precedence, seq(
            field('left', $.expression),
            // @ts-ignore
            field('operator', operator),
            field('right', $.expression),
          ));
        }));
    },

    // The compound_statement is added to parse macros taking statements as arguments, e.g. MYFORLOOP(1, 10, i, { foo(i); bar(i); })
    argument_list: $ => seq(
      '(',
      commaSep(choice(
        $.expression,
        $.initializer_list,
        $.compound_statement,
        alias($._struct_type_argument, $.type_descriptor), // fork: `container_of(p, struct foo, member)`
      )),
      ')',
    ),

    destructor_name: $ => prec(1, seq('~', $.identifier)),

    compound_literal_expression: ($, original) => choice(
      original,
      seq(
        field('type', choice(
          $._class_name,
          $.primitive_type,
          seq(optional('typename'), $.splice_type_specifier),
          // fork: a dependent class type, `typename T::tag{}`
          alias($._dependent_class_type, $.dependent_type),
        )),
        field('value', $.initializer_list),
      ),
    ),

    dependent_identifier: $ => seq('template', $.template_function),
    dependent_field_identifier: $ => seq('template', $.template_method),
    dependent_type_identifier: $ => seq('template', $.template_type),

    _scope_resolution: $ => prec(1, seq(
      field('scope', optional(choice(
        $._namespace_identifier,
        $.template_type,
        $.decltype,
        $.splice_expression,
        $.splice_type_specifier,
        alias($.dependent_type_identifier, $.dependent_name),
      ))),
      '::',
    )),

    qualified_field_identifier: $ => seq(
      $._scope_resolution,
      field('name', choice(
        alias($.dependent_field_identifier, $.dependent_name),
        alias($.qualified_field_identifier, $.qualified_identifier),
        $.template_method,
        prec.dynamic(2, $._field_identifier),
        $.destructor_name, // fork: an explicit destructor call, `p->A::~A()`
      )),
    ),

    qualified_identifier: $ => seq(
      $._scope_resolution,
      field('name', choice(
        alias($.dependent_identifier, $.dependent_name),
        $.qualified_identifier,
        $.template_function,
        // fork: a plain name gets no dynamic precedence, as in crates.io 0.23.4. Upstream's
        // `prec.dynamic(1, ...)` on every qualified name (from the reflection change) made
        // `std::f<std::g<K, std::h<V>>>()` read `std::h < V` as a comparison; `::template name` keeps it.
        $.identifier,
        prec.dynamic(1, seq('template', $.identifier)),
        $.operator_name,
        $.destructor_name,
        $.pointer_type_declarator,
      )),
    ),

    qualified_type_identifier: $ => seq(
      $._scope_resolution,
      field('name', choice(
        alias($.dependent_type_identifier, $.dependent_name),
        alias($.qualified_type_identifier, $.qualified_identifier),
        $.template_type,
        prec.dynamic(1, $._type_identifier),
      )),
    ),

    qualified_operator_cast_identifier: $ => seq(
      $._scope_resolution,
      field('name', choice(
        alias($.qualified_operator_cast_identifier, $.qualified_identifier),
        $.operator_cast,
      )),
    ),

    _assignment_left_expression: ($, original) => choice(
      original,
      $.qualified_identifier,
      $.user_defined_literal,
    ),

    assignment_expression: $ => prec.right(PREC.ASSIGNMENT, seq(
      field('left', $._assignment_left_expression),
      field('operator', choice(...ASSIGNMENT_OPERATORS)),
      field('right', choice($.expression, $.initializer_list)),
    )),

    _assignment_expression_lhs: $ => seq(
      field('left', $.expression),
      field('operator', choice(...ASSIGNMENT_OPERATORS)),
      field('right', choice($.expression, $.initializer_list)),
    ),

    // This prevents an ambiguity between fold expressions
    // and assignment expressions within parentheses.
    parenthesized_expression: ($, original) => choice(
      original,
      seq('(', alias($._assignment_expression_lhs, $.assignment_expression), ')'),
    ),

    reflect_expression: $ => prec.right(seq(
      '^^',
      choice(
        '::',
        $.expression,
        $.type_descriptor,
      ),
    )),

    splice_specifier: $ => seq( '[:', $.expression, ':]'),
    _splice_specialization_specifier: $ => seq($.splice_specifier, $.template_argument_list),

    splice_type_specifier: $ => prec.right(choice(
      $.splice_specifier,
      $._splice_specialization_specifier,
    )),

    splice_expression: $ => prec.right(choice(
      $.splice_specifier,
      seq('template', $._splice_specialization_specifier),
    )),

    expansion_statement: $ => seq(
      'template', 'for',
      '(',
      $._for_range_loop_body,
      ')',
      field('body', $.statement),
    ),

    operator_name: $ => prec(1, seq(
      'operator',
      choice(
        'co_await',
        '+', '-', '*', '/', '%',
        '^', '&', '|', '~',
        '!', '=', '<', '>',
        '+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=',
        '<<', '>>', '>>=', '<<=',
        '==', '!=', '<=', '>=',
        '<=>',
        '&&', '||',
        '++', '--',
        ',',
        '->*',
        '->',
        '()', '[]',
        'xor', 'bitand', 'bitor', 'compl',
        'not', 'xor_eq', 'and_eq', 'or_eq', 'not_eq',
        'and', 'or',
        seq(choice('new', 'delete'), optional('[]')),
        seq('""', $.identifier),
      ),
    )),

    this: _ => 'this',

    concatenated_string: $ => prec.right(seq(
      choice($.identifier, $.string_literal, $.raw_string_literal),
      choice($.string_literal, $.raw_string_literal),
      repeat(choice($.identifier, $.string_literal, $.raw_string_literal)),
    )),

    number_literal: $ => {
      const sign = /[-\+]/;
      const separator = '\'';
      const binary = /[01]/;
      const binaryDigits = seq(repeat1(binary), repeat(seq(separator, repeat1(binary))));
      const decimal = /[0-9]/;
      const firstDecimal = /[1-9]/;
      const intDecimalDigits = seq(firstDecimal, repeat(decimal), repeat(seq(separator, repeat1(decimal))));
      const floatDecimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));
      const hex = /[0-9a-fA-F]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const octal = /[0-7]/;
      const octalDigits = seq('0', repeat(octal), repeat(seq(separator, repeat1(octal))));
      const hexExponent = seq(/[pP]/, optional(sign), floatDecimalDigits);
      const decimalExponent = seq(/[eE]/, optional(sign), floatDecimalDigits);
      const intSuffix = /(ll|LL)[uU]?|[uU](ll|LL)?|[uU][lL]?|[uU][zZ]?|[lL][uU]?|[zZ][uU]?/;
      const floatSuffix = /([fF](16|32|64|128)?)|[lL]|(bf16|BF16)/;

      return token(seq(
        optional(sign),
        choice(
          seq(
            choice(
              seq(choice('0b', '0B'), binaryDigits),
              intDecimalDigits,
              seq(choice('0x', '0X'), hexDigits),
              octalDigits,
            ),
            optional(intSuffix),
          ),
          seq(
            choice(
              seq(floatDecimalDigits, decimalExponent),
              seq(floatDecimalDigits, '.', optional(floatDecimalDigits), optional(decimalExponent)),
              seq('.', floatDecimalDigits, optional(decimalExponent)),
              seq(
                choice('0x', '0X'),
                choice(
                  hexDigits,
                  seq(hexDigits, '.', optional(hexDigits)),
                  seq('.', hexDigits)),
                hexExponent,
              ),
            ),
            optional(floatSuffix),
          ),
        ),
      ));
    },

    literal_suffix: _ => token.immediate(/[a-zA-Z_]\w*/),

    user_defined_literal: $ => seq(
      choice(
        $.number_literal,
        $.char_literal,
        $._string,
      ),
      $.literal_suffix,
    ),

    _namespace_identifier: $ => alias($.identifier, $.namespace_identifier),
  },
});
