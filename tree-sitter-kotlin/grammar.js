/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  SPREAD: 1,
  LOGICAL_OR: 2,
  LOGICAL_AND: 3,
  EQUAL: 4,
  RELATIONAL: 5,
  IN: 6,
  ELVIS: 7,
  INFIX: 8,
  RANGE: 9,
  ADD: 10,
  MULTIPLY: 11,
  AS: 12,
  PREFIX: 13,
  POSTFIX: 14,
  CALL: 14,
};

// Soft keywords that are also names (`val value = 1`, `enum class Mode { inner, value }`)
const SOFT_KEYWORD_NAMES = [
  'actual', 'annotation', 'const', 'data', 'enum', 'expect', 'inner', 'get', 'set', 'operator', 'value',
];

// Multi-dollar string prefixes (`$$"..."`, `$$$"""..."""`) supported.
const MULTI_DOLLAR = [2, 3, 4];

/**
 * A piece of text of a one-line string literal.
 *
 * @param {GrammarSymbols<string>} $
 *
 * @returns {AliasRule}
 */
function stringContent($) {
  return alias(choice(
    token.immediate(prec(2, seq('\\', /[^bnrt'\"\\\$]/))),
    token.immediate(prec(1, /[^"\\\$]+/)),
    '$',
  ),
  $.string_content,
  );
}

/**
 * The end of a raw string: three quotes, or more when its text ends with quotes.
 *
 * @returns {ChoiceRule}
 */
function multilineStringEnd() {
  return choice('"""', '""""', alias(token(/"{5,}/), '"""'));
}

module.exports = grammar({
  name: 'kotlin_ng',

  conflicts: $ => [
    [$.class_body, $.enum_class_body],

    // `a < b` or `a<T>(x)`: after a name or a postfix expression, the `<` of a comparison or
    // of type arguments, also in a delegate (`by lazyOf<T>(x)`)
    [$.primary_expression, $.call_expression],
    [$.expression, $.call_expression],
    [$._simple_user_type, $.primary_expression, $.call_expression],
    [$._delegate_call, $.primary_expression, $.call_expression],
    [$._delegate_call, $.expression, $.call_expression],
    [$._delegate_call, $._simple_user_type, $.primary_expression, $.call_expression],

    [$.user_type],
    [$.user_type, $._unannotated_user_type],
    [$._simple_user_type, $.primary_expression],
    [$.type, $._receiver_type],


    [$.delegation_specifier, $.type_modifiers],
    [$.annotated_expression, $.type_modifiers],
    [$.annotated_expression, $.when_subject],
    // the annotations of a statement: of a loop, a declaration or an expression
    [$.variable_declaration, $._annotated_statement, $.modifiers, $.annotated_expression],
    [$.variable_declaration, $._annotated_statement, $.annotated_expression],
    [$._annotated_statement, $.modifiers, $.annotated_expression],
    [$._annotated_statement, $.modifiers, $.annotated_expression, $._annotated_block],
    [$.parameter_modifiers, $.type_modifiers],
    [$.function_modifier, $._reserved_identifier],
    [$.variable_declaration, $.type_modifiers],
    [$.variable_declaration],

    [$.function_value_parameters, $.function_type_parameters],
    [$.parenthesized_type, $.function_type_parameters],
    [$.parenthesized_type],
    [$.parenthesized_type, $._unannotated_parenthesized_type],
    [$.primary_expression, $._lambda_destructured_variable],
    [$.type_modifiers, $.annotated_expression, $._lambda_destructured_variable],
    [$.annotated_expression, $._lambda_destructured_variable],
    [$._simple_user_type, $.primary_expression, $._lambda_destructured_variable],
    [$.type, $._receiver_type, $._modifier_identifier],
    [$.type, $._modifier_identifier],
    [$._receiver_type, $._modifier_identifier],

    [$.class_modifier, $._reserved_identifier],
    [$.class_modifier, $._modifier_identifier],
    [$.inheritance_modifier, $._modifier_identifier],
    [$.parameter_modifier, $._modifier_identifier],
    [$.parameter_modifiers],
    [$.member_modifier, $._modifier_identifier],
    [$.visibility_modifier, $._modifier_identifier],
    [$.type_modifiers, $._modifier_identifier],
    [$.function_modifier, $._modifier_identifier],
    [$.context_parameters, $._modifier_identifier],
    [$.platform_modifier, $._reserved_identifier],
    [$.property_modifier, $._reserved_identifier],

    [$.qualified_identifier],
    [$.constructor_invocation, $.annotation],
    [$.nullable_type],
    [$.non_nullable_type],
    [$.function_type],
    [$._receiver_type],
  ],

  extras: $ => [
    /\s/,
    $.line_comment,
    $.block_comment,
  ],

  externals: $ => [
    $._semi,
    $._class_member_semi,
    $.block_comment,
    $._not_is,
    $._in,
    $._q_dot,
    $._multiline_string_content,
    // used to check if a preceding annoation should not have an automatic _semi inserted
    'constructor',
    'get',
    'set',
    // used to check if an explicit backing field (`field = ...`) can start
    'field',
    // used to check if we can parse a comment
    '$',
    // a token the scanner puts before a property accessor: empty on a new line, so the line
    // break cannot be read as a continuation of the initializer or getter body before it
    // (`@Synchronized set(value) {`), or a `;` before it (`var x = 0; private set`)
    $._accessor_semi,
    // content of a multi-dollar raw string (`$$"""..."""`): stops at every `$`
    $._multiline_dollar_string_content,
    // the `?` of a nullable receiver type in a callable reference (`String?::length`)
    $._q_before_colons,
    // `$` signs that open no interpolation in a multi-dollar string, `$$"5$$"`: text
    $._string_dollars,
    // `!in`, not the start of `!inside`
    $._not_in,
    // an empty token the scanner puts at the line break after a modifier that could also be a
    // name, when a declaration starts the next line: `sealed` then `class A`
    $._modifier_line_break,
    // used to check if a `catch` or `finally` on the next line continues a `try`
    'catch',
    'finally',
    // an empty token the scanner puts before a lambda right after the callee (`f { }`) where no line
    // break comes first: Kotlin ends the call at a line break there (`x = y` then `{ }` on the next
    // line is a lambda of its own)
    $._lambda_after_callee,
    // never scanned: valid where a `{` goes on by itself, also on the next line: the trailing lambda
    // after value or type arguments (`f(x)` then `{ }`), the class body after a delegate, the body
    // of an anonymous function
    $._brace_continues,
  ],

  inline: $ => [
    $._generic_callee,
    // inlined into `annotation`, so that the dynamic precedence of an annotation with arguments
    // lands on a real reduction: a hidden unit reduction is dropped from the parse table
    $._unescaped_annotation,
    $._statements,
    $._identifier,
    $._branch,
    $._loop_branch,
  ],

  precedences: $ => [
    [$.block, $.lambda_literal],
    [$.function_type, $.nullable_type],
    [$.function_type, $.non_nullable_type],
  ],

  supertypes: $ => [
    $.class_member_declaration,
    $.declaration,
    $.expression,
    $.primary_expression,
    $.type,
    $.statement,
  ],

  word: $ => $.identifier,

  // fork.14: hard keywords (Kotlin spec, "Keywords and operators"; fork.15: the loop keywords
  // too, now that loops stand wherever Kotlin accepts them) are never names, so that a
  // keyword is not read as an identifier where it is not valid: without this, after
  // `@Ann data` the parser kept `class` as the name of an infix call and could prefer it to
  // the declaration `@Ann data class T(@A(x) @B(y) val a: Int)`.
  reserved: {
    global: _ => [
      'as', 'break', 'class', 'continue', 'do', 'else', 'for', 'fun', 'if', 'in', 'interface', 'is',
      'object', 'package', 'return', 'super', 'this', 'throw', 'try', 'typealias', 'val', 'var', 'when',
      'while',
    ],
    // after `.`, `?.` and `::` every word is a name, as before (`Type::class` keeps its tree)
    properties: _ => [],
  },

  rules: {
    source_file: $ => seq(
      optional($.shebang),
      repeat($.file_annotation),
      optional($.package_header),
      repeat($.import),
      repeat(seq(choice($.statement, alias($._property_with_accessors, $.property_declaration)), $._semi)),
    ),

    file_annotation: $ => seq(
      '@',
      'file',
      ':',
      choice(
        seq('[', repeat1($._unescaped_annotation), ']'),
        $._unescaped_annotation,
      ),
      $._semi,

    ),

    package_header: $ => seq(
      'package',
      $.qualified_identifier,
      optional(';'),
    ),

    import: $ => seq(
      'import',
      $.qualified_identifier,
      optional(choice(
        seq('.', '*'),
        seq('as', $.identifier),
      )),
      optional(';'),
    ),

    declaration: $ => choice(
      $.class_declaration,
      $.object_declaration,
      $.function_declaration,
      $.property_declaration,
      $.type_alias,
    ),

    class_declaration: $ => prec.right(seq(
      optional($.modifiers),
      choice('class', seq(optional('fun'), 'interface')),
      field('name', $.identifier),
      optional($.type_parameters),
      optional($.primary_constructor),
      optional(seq(':', $.delegation_specifiers)),
      optional($.type_constraints),
      optional(choice($.class_body, $.enum_class_body)),
    )),

    object_declaration: $ => prec.right(seq(
      optional($.modifiers),
      'object',
      field('name', $.identifier),
      optional(seq(':', $.delegation_specifiers)),
      optional($.class_body),
    )),

    property_declaration: $ => choice(
      $._property_declaration,
      seq(alias($._full_destructuring, $.multi_variable_declaration), '=', $.expression),
    ),

    // fork.15: a property, local in a block or a lambda: no accessors, so `set` on the line after
    // `val set = s` is the variable
    _property_declaration: $ => prec.right(seq(
      $._property_head,
      optional(choice(
        seq('=', $.expression),
        $.property_delegate,
      )),
    )),

    // A member or top-level property with accessors or an explicit backing field
    _property_with_accessors: $ => prec.right(seq(
      $._property_head,
      choice(
        seq(
          optional(choice(
            seq('=', $.expression),
            $.property_delegate,
          )),
          optional(';'),
          $._accessors,
        ),
        // an explicit backing field, in place of an initializer
        seq(optional($._accessor_semi), $.backing_field, optional($._accessors)),
      ),
    )),

    _property_head: $ => seq(
      optional($.modifiers),
      choice('val', 'var'),
      optional($.type_parameters),
      optional(seq($._receiver_type, optional('.'))),
      choice($.variable_declaration, $.multi_variable_declaration),
      optional($.type_constraints),
    ),

    _accessors: $ => prec.right(choice(
      seq(optional($._accessor_semi), $.getter, optional(seq(optional($._accessor_semi), $.setter))),
      seq(optional($._accessor_semi), $.setter, optional(seq(optional($._accessor_semi), $.getter))),
    )),

    // `val state: StateFlow<State>` followed by `field = MutableStateFlow(State())`; also with
    // modifiers (`@Anno field = x`, `lateinit field: T`) or only a type (`field: MutableList<T>`)
    backing_field: $ => seq(
      optional($.modifiers),
      'field',
      choice(
        seq(':', $.type, optional(seq('=', $.expression))),
        seq('=', $.expression),
      ),
    ),

    type_alias: $ => prec.right(seq(
      optional($.modifiers),
      'typealias',
      field('type', $.identifier),
      optional($.type_parameters),
      '=',
      $.type,
    )),

    companion_object: $ => seq(
      optional($.modifiers),
      'companion',
      'object',
      optional(field('name', $.identifier)),
      optional(seq(':', $.delegation_specifiers)),
      optional($.class_body),
    ),

    anonymous_initializer: $ => seq('init', $.block),

    secondary_constructor: $ => seq(
      optional($.modifiers),
      'constructor',
      $.function_value_parameters,
      optional(seq(':', $.constructor_delegation_call)),
      optional($.block),
    ),

    constructor_delegation_call: $ => seq(choice('this', 'super'), $.value_arguments),

    type_parameters: $ => seq('<', commaSep1($.type_parameter), optional(','), '>'),

    type_parameter: $ => seq(
      optional($.type_parameter_modifiers),
      $.identifier,
      optional(seq(':', $.type)),
    ),

    primary_constructor: $ => seq(
      optional(seq(
        optional($.modifiers),
        'constructor',
      )),
      $.class_parameters,
    ),

    class_parameters: $ => seq(
      '(',
      optionalCommaSep1($.class_parameter),
      ')',
    ),

    class_parameter: $ => seq(
      optional(alias($._class_parameter_modifiers, $.modifiers)),
      optional(choice('val', 'var')),
      $._identifier,
      ':', $.type,
      optional(seq('=', $.expression)),
    ),

    type_constraints: $ => prec.right(seq(
      'where',
      commaSep1($.type_constraint),
    )),

    type_constraint: $ => prec.right(seq(
      $.identifier,
      ':',
      $.type,
    )),

    constructor_invocation: $ => seq($.type, $.value_arguments),

    function_declaration: $ => prec.right(1, seq(
      optional($.modifiers),
      'fun',
      optional($.type_parameters),
      optional(seq($._receiver_type, optional('.'))),
      field('name', $._identifier),
      $.function_value_parameters,
      optional(seq(':', $.type)),
      optional($.type_constraints),
      optional($.function_body),
    )),

    function_value_parameters: $ => seq(
      '(',
      optionalCommaSep1(seq(
        optional($.parameter_modifiers),
        $.parameter,
        optional(seq('=', $.expression)),
      )),
      ')',
    ),

    parameter: $ => seq($._identifier, ':', $.type),

    delegation_specifiers: $ => commaSep1($.delegation_specifier),

    delegation_specifier: $ => prec.right(seq(
      repeat($.annotation),
      choice(
        $.constructor_invocation,
        $.explicit_delegation,
        $.type,
      ),
    )),

    variable_declaration: $ => prec(1, seq(
      repeat($.annotation),
      $._identifier,
      optional(seq(':', $.type)),
    )),

    multi_variable_declaration: $ => choice(
      seq('(', optionalCommaSep1(alias($._destructuring_entry, $.variable_declaration)), ')'),
      // positional destructuring in brackets (Kotlin 2.x): `val [first, second] = list`
      seq('[', optionalCommaSep1($.variable_declaration), ']'),
    ),

    // An entry of a destructuring in parentheses may take another property than its name
    // (name-based destructuring, Kotlin 2.x): `val (n = name, age) = person`
    _destructuring_entry: $ => prec(1, seq(
      repeat($.annotation),
      $._identifier,
      optional(seq(':', $.type)),
      optional(seq('=', $._identifier)),
    )),

    // The full form of a name-based destructuring (Kotlin 2.x): `(val n = name, var age) = person`
    _full_destructuring: $ => seq(
      '(',
      commaSep1(alias($._full_destructuring_entry, $.variable_declaration)),
      optional(','),
      ')',
    ),

    _full_destructuring_entry: $ => seq(choice('val', 'var'), $._destructuring_entry),

    property_delegate: $ => seq(
      'by',
      $.expression,
    ),

    // The `{` after a delegate opens the class body (`class A : I by d { }`, `object : I by f() { }`,
    // `I by (d as I) { }`): in Kotlin a delegate takes no trailing lambda, so it ends there. The
    // usual forms take the body on the next line too (`class A : I by d` then `{`).
    explicit_delegation: $ => seq(
      $.type,
      'by',
      choice(
        prec(2, seq(
          choice(
            $._identifier,
            $.navigation_expression,
            $.parenthesized_expression,
            $.this_expression,
            $.as_expression,
          ),
          optional($._brace_continues),
        )),
        prec(1, seq($.primary_expression, optional($._lambda_after_callee))),
        alias($._delegate_call, $.call_expression),
      ),
    ),

    // a call as a delegate: its arguments end it
    _delegate_call: $ => choice(
      prec.right(PREC.CALL + 1, seq($.expression, $.value_arguments)),
      seq($._generic_callee, prec.dynamic(1, $.type_arguments), prec.right(PREC.CALL + 1, $.value_arguments)),
    ),

    getter: $ => prec.right(seq(
      optional($.modifiers),
      'get',
      optional(seq(
        '(',
        ')',
        optional(seq(':', $.type)),
        $.function_body,
      )),
    )),

    setter: $ => prec.right(seq(
      optional($.modifiers),
      'set',
      optional(seq(
        '(',
        optional($.parameter_modifiers),
        $.identifier,
        optional(seq(':', $.type)),
        optional(seq('=', $.expression)),
        ')',
        optional(seq(':', $.type)),
        $.function_body,
      )),
    )),

    function_body: $ => choice(
      $.block,
      seq('=', $.expression),
    ),

    block: $ => seq(
      '{',
      optional($._statements),
      '}',
    ),

    for_statement: $ => prec.right(seq(
      optional($.label),
      'for',
      '(',
      repeat($.annotation),
      choice(
        $.variable_declaration,
        $.multi_variable_declaration,
        // the full form of a name-based destructuring: `for ((val k = key, val v = value) in map)`
        alias($._full_destructuring, $.multi_variable_declaration),
      ),
      'in',
      $.expression,
      ')',
      // a loop has a body, possibly on the next line, as in Kotlin
      choice($.block, alias($._annotated_block, $.annotated_expression), $.statement, ';'),
    )),

    while_statement: $ => prec.right(seq(
      optional($.label),
      'while',
      '(',
      field('condition', $.expression),
      ')',
      choice($.block, alias($._annotated_block, $.annotated_expression), $.statement, ';'),
    )),

    do_while_statement: $ => prec.right(seq(
      optional($.label),
      'do',
      optional(choice($.block, alias($._annotated_block, $.annotated_expression), $.statement, ';')),
      'while',
      '(',
      field('condition', $.expression),
      ')',
    )),

    class_body: $ => seq(
      '{',
      repeat(seq($.class_member_declaration, $._class_member_semi)),
      '}',
    ),

    class_member_declaration: $ => choice(
      $.declaration,
      alias($._property_with_accessors, $.property_declaration),
      $.companion_object,
      $.anonymous_initializer,
      $.secondary_constructor,
    ),

    enum_class_body: $ => seq(
      '{',
      optionalCommaSep1($.enum_entry),
      optional(seq(
        ';',
        repeat(seq($.class_member_declaration, $._class_member_semi)),
      )),
      '}',
    ),

    enum_entry: $ => seq(
      optional($.modifiers),
      // any name but `constructor`, which starts a member there (`enum class E { ; constructor() }`)
      choice(
        $.identifier,
        alias(choice(...SOFT_KEYWORD_NAMES, 'companion'), $.identifier),
        $._modifier_identifier,
      ),
      optional($.value_arguments),
      optional($.class_body),
    ),

    value_arguments: $ => seq(
      '(',
      optionalCommaSep1($.value_argument),
      ')',
    ),

    value_argument: $ => seq(
      optional(seq($._identifier, '=')),
      optional('*'),
      $.expression,
    ),

    _statements: $ => seq(
      $.statement,
      repeat(seq($._semi, $.statement)),
      optional($._semi),
    ),

    statement: $ => choice(
      $.declaration,
      $.assignment,
      $.for_statement,
      $.while_statement,
      $.do_while_statement,
      alias($._if_with_loop, $.if_expression),
      alias($._annotated_statement, $.annotated_expression),
      $.expression,
    ),

    // An `if` with a loop as a branch, `if (x) for (i in l) f(i) else g()`. A loop is a statement
    // (Kotlin's controlStructureBody), so such an `if` stands where a statement does.
    _if_with_loop: $ => prec.right(seq(
      'if',
      '(',
      field('condition', $.expression),
      ')',
      choice(
        $._loop_branch,
        seq($._loop_branch, optional(';'), 'else', choice($._loop_branch, $._branch, ';')),
        seq(optional($._branch), optional(';'), 'else', $._loop_branch),
      ),
    )),

    _loop_branch: $ => choice(
      $.for_statement,
      $.while_statement,
      $.do_while_statement,
      alias($._if_with_loop, $.if_expression),
      alias($._annotated_statement, $.annotated_expression),
    ),

    // `@Suppress("x") for (...) { }`, `@Suppress("x")` before `a = b`: annotations prefix any
    // statement in Kotlin, a loop, an `if` with a loop branch or an assignment too, and apply to all
    // of it
    _annotated_statement: $ => seq(
      $.annotation,
      choice(
        $.for_statement,
        $.while_statement,
        $.do_while_statement,
        alias($._if_with_loop, $.if_expression),
        $.assignment,
        $._annotated_statement,
      ),
    ),

    // fork.14: the modifiers of a class parameter. Unlike `modifiers`, the last soft keyword may
    // turn out to be the parameter's name, `class A(vararg value: Int)`, `class B(@Ann data: T)`.
    _class_parameter_modifiers: $ => repeat1(choice(
      $.annotation,
      $.class_modifier,
      $.member_modifier,
      $.function_modifier,
      $.property_modifier,
      $.visibility_modifier,
      $.inheritance_modifier,
      $.parameter_modifier,
      $.platform_modifier,
    )),

    modifiers: $ => prec.right(repeat1(choice(
      $.annotation,
      $.context_parameters,
      seq(
        choice(
          $.class_modifier,
          $.member_modifier,
          $.function_modifier,
          $.property_modifier,
          $.visibility_modifier,
          $.inheritance_modifier,
          $.parameter_modifier,
          $.platform_modifier,
        ),
        // a modifier alone on its line, which a statement could also end with as a name:
        // `sealed` then `class A`
        optional($._modifier_line_break),
      ),
    ))),

    // `context(logger: Logger, _: Scope)`, or the older `context(Logger)`
    context_parameters: $ => seq(
      'context',
      '(',
      commaSep1(choice(seq(optional($.parameter_modifiers), $.parameter), $.type)),
      optional(','),
      ')',
    ),

    class_modifier: _ => choice(
      'enum',
      'sealed',
      'annotation',
      'data',
      'inner',
      'value',
    ),

    function_modifier: _ => prec.right(choice(
      'tailrec',
      'operator',
      'infix',
      'inline',
      'external',
      'suspend',
    )),

    property_modifier: _ => 'const',

    visibility_modifier: _ => choice(
      'public',
      'private',
      'protected',
      'internal',
    ),

    inheritance_modifier: _ => choice(
      'abstract',
      'final',
      'open',
    ),

    member_modifier: _ => choice(
      'override',
      'lateinit',
    ),

    parameter_modifiers: $ => repeat1(choice($.annotation, $.parameter_modifier)),

    parameter_modifier: _ => choice(
      'vararg',
      'noinline',
      'crossinline',
    ),

    reification_modifier: _ => 'reified',

    platform_modifier: _ => choice(
      'expect',
      'actual',
    ),

    type_modifiers: $ => prec.right(
      repeat1(choice($.annotation, 'suspend')),
    ),

    annotation: $ => choice(
      seq(
        '@',
        optional($.use_site_target),
        $._unescaped_annotation,
      ),
      seq(
        '@',
        optional($.use_site_target),
        '[',
        repeat1($._unescaped_annotation),
        ']',
      ),
    ),

    use_site_target: _ => seq(
      choice('all', 'field', 'property', 'get', 'set', 'receiver', 'param', 'setparam', 'delegate'),
      ':',
    ),

    _unescaped_annotation: $ => choice(
      // `@Suppress("x")` on the line before an expression is one annotation with its arguments,
      // not `@Suppress` applied to the parenthesized expression `("x")`
      prec.dynamic(1, $.constructor_invocation),
      $.type,
    ),

    type: $ => choice(
      $.user_type,
      $.nullable_type,
      $.function_type,
      $.non_nullable_type,
      $.parenthesized_type,
      'dynamic',
    ),

    user_type: $ => seq(
      optional($.type_modifiers),
      $._simple_user_type,
      repeat(seq('.', $._qualified_user_type)),
    ),

    _simple_user_type: $ => prec.right(seq($._identifier, optional(prec.dynamic(1, $.type_arguments)))),

    // after a `.` every word is a name, as in a member access: `io.realm.internal.Impl`
    _qualified_user_type: $ => prec.right(seq(
      reserved('properties', $.identifier),
      optional(prec.dynamic(1, $.type_arguments)),
    )),

    nullable_type: $ => seq(
      optional($.type_modifiers),
      $.type,
      // `String?::length`: the scanner splits `?::`, which would lex as `?:` `:`
      choice('?', alias($._q_before_colons, '?')),
    ),

    non_nullable_type: $ => prec.right(seq(
      optional($.type_modifiers),
      $.type,
      '&',
      optional($.type_modifiers),
      $.type,
    )),

    _receiver_type: $ => seq(
      optional($.type_modifiers),
      choice(
        $.user_type,
        'dynamic',
        $.parenthesized_type,
        $.nullable_type,
      ),
    ),

    type_arguments: $ => seq('<', commaSep1($.type_projection), optional(','), '>'),

    type_projection: $ => choice(
      seq(repeat($.variance_modifier), $.type),
      '*',
    ),

    function_type: $ => seq(
      optional($.type_modifiers),
      optional($.context_parameters),
      optional(seq($._receiver_type, '.')),
      $.function_type_parameters,
      '->',
      $.type,
    ),

    function_type_parameters: $ => seq(
      '(',
      optionalCommaSep1(choice($.parameter, $.type)),
      ')',
    ),

    parenthesized_type: $ => seq(
      // `@Composable (RowScope.() -> Unit)`
      optional($.type_modifiers),
      '(',
      $.type,
      ')',
    ),

    assignment: $ => seq(
      field('left', $.expression),
      field('operator', choice(
        '=',
        '+=',
        '-=',
        '*=',
        '/=',
        '%=',
      )),
      field('right', $.expression),
    ),

    expression: $ => choice(
      $.primary_expression,
      $.index_expression,
      $.return_expression,
      $.throw_expression,
      // fork.15: `break`, `continue@outer` are jumps (Kotlin's jumpExpression), not names
      $.break_expression,
      $.continue_expression,
    ),

    primary_expression: $ => choice(
      $._identifier,
      $.string_literal,
      $.multiline_string_literal,
      $.character_literal,
      $.number_literal,
      $.float_literal,
      $.object_literal,
      $.collection_literal,
      $.empty_collection_literal,
      $.navigation_expression,
      $.binary_expression,
      $.unary_expression,
      $.annotated_expression,
      $.labeled_expression,
      $.call_expression,
      $.in_expression,
      $.is_expression,
      $.as_expression,
      $.spread_expression,
      $.infix_expression,
      $.range_expression,
      $.if_expression,
      $.parenthesized_expression,
      $.this_expression,
      $.super_expression,
      $.when_expression,
      $.try_expression,
      $.callable_reference,
      $.lambda_literal,
      $.anonymous_function,
    ),

    // Postfix operators bind tighter than prefix ones: `-a.b` is `-(a.b)`, `!x!!` is `!(x!!)`.
    unary_expression: $ => choice(
      prec.right(PREC.PREFIX, seq(
        field('operator', choice('++', '--', '+', '-', '!')),
        field('argument', $.expression),
      )),
      prec.left(PREC.POSTFIX, seq(
        field('argument', $.expression),
        field('operator', choice('++', '--', '!!')),
      )),
    ),

    annotated_expression: $ => prec.right(seq($.annotation, $.expression)),

    labeled_expression: $ => seq($.label, $.expression),

    binary_expression: $ => {
      const table = [
        ['+', PREC.ADD],
        ['-', PREC.ADD],
        ['*', PREC.MULTIPLY],
        ['/', PREC.MULTIPLY],
        ['%', PREC.MULTIPLY],
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        ['!=', PREC.EQUAL],
        ['!==', PREC.EQUAL],
        ['==', PREC.EQUAL],
        ['===', PREC.EQUAL],
        ['>', PREC.RELATIONAL],
        ['>=', PREC.RELATIONAL],
        ['<=', PREC.RELATIONAL],
        ['<', PREC.RELATIONAL],
        ['?:', PREC.ELVIS],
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

    in_expression: $ => prec.left(PREC.IN, seq(
      field('left', $.expression),
      choice('in', alias($._not_in, '!in')),
      field('right', $.expression),
    )),

    is_expression: $ => prec.left(PREC.IN, seq(
      field('left', $.expression),
      choice('is', alias($._not_is, '!is')),
      field('right', $.type),
    )),

    as_expression: $ => prec.left(PREC.AS, seq(
      field('left', $.expression),
      choice('as', 'as?'),
      field('right', $.type),
    )),

    spread_expression: $ => prec(PREC.SPREAD, seq('*', $.expression)),

    range_expression: $ => prec.left(PREC.RANGE, seq(
      $.expression,
      choice('..', '..<'),
      $.expression,
    )),

    infix_expression: $ => prec.left(PREC.INFIX, seq(
      $.expression,
      // `insert { ... } get table.id`
      choice($.identifier, alias('get', $.identifier)),
      $.expression,
    )),

    // Right-associative, so that a lambda after the arguments is the trailing lambda of the same
    // call (`f(x) { }`, also on the next line), not a call of the result of `f(x)`. A lambda right
    // after the callee (`f { }`) is one only on the same line, as in Kotlin.
    call_expression: $ => choice(
      prec.right(PREC.CALL, seq(
        $.expression,
        choice(
          $.value_arguments,
          seq($.value_arguments, optional($._brace_continues), $.annotated_lambda),
          seq($._lambda_after_callee, $.annotated_lambda),
        ),
      )),
      // `f<T>(x)` and `f<T> { }` are calls, as in Kotlin, not the comparisons `f < T > (x)`.
      // The `<` is a comparison or type arguments until what follows the `>` decides: it takes
      // no precedence, and type arguments win where both readings parse.
      seq(
        $._generic_callee,
        prec.dynamic(1, $.type_arguments),
        prec.right(PREC.CALL, choice(
          $.value_arguments,
          seq(optional($.value_arguments), optional($._brace_continues), $.annotated_lambda),
        )),
      ),
    ),

    // What type arguments follow in a call: a name or a postfix expression, as in Kotlin;
    // `a ?: b<T>()` and `a + b<T>()` call `b`, never `a ?: b` or `a + b`
    _generic_callee: $ => choice(
      $._identifier,
      $.navigation_expression,
      $.call_expression,
      $.index_expression,
      $.string_literal,
      $.multiline_string_literal,
      $.parenthesized_expression,
      $.this_expression,
    ),

    annotated_lambda: $ => seq(
      repeat($.annotation),
      optional($.label),
      $.lambda_literal,
    ),

    lambda_literal: $ => seq(
      '{',
      optional(seq(optional($.lambda_parameters), '->')),
      optionalSep1($.statement, $._semi),
      '}',
    ),

    lambda_parameters: $ => seq(commaSep1($._lambda_parameter), optional(',')),

    _lambda_parameter: $ => choice(
      $.variable_declaration,
      alias($._lambda_destructuring, $.multi_variable_declaration),
    ),

    // `{ (a, b) -> ... }`; without the precedence of variable_declaration, so
    // that `{ (f)(x) }` and `{ (x) { ... } }` can still be expressions
    _lambda_destructuring: $ => seq(
      choice(
        seq('(', optionalCommaSep1(alias($._lambda_destructured_variable, $.variable_declaration)), ')'),
        // positional destructuring in brackets (Kotlin 2.x): `{ [first, second] -> }`
        seq('[', optionalCommaSep1(alias($._lambda_destructured_variable, $.variable_declaration)), ']'),
        // the full form of a name-based destructuring: `{ (val n = name, val age) -> }`
        $._full_destructuring,
      ),
      optional(seq(':', $.type)),
    ),

    _lambda_destructured_variable: $ => seq(
      repeat($.annotation),
      $._identifier,
      optional(seq(':', $.type)),
      // name-based destructuring (Kotlin 2.x): `{ (n = name, age) -> }`
      optional(seq('=', $._identifier)),
    ),

    anonymous_function: $ => prec.right(seq(
      'fun',
      optional(seq($.type, '.')),
      $.function_value_parameters,
      optional(seq(':', $.type)),
      optional($.type_constraints),
      // the body, also on the next line: `fun(x: Int)` then `{`
      optional($._brace_continues),
      optional($.function_body),
    )),

    index_expression: $ => prec(PREC.CALL, seq(
      $.expression,
      '[',
      optional(seq(commaSep1($.expression), optional(','))),
      ']',
    )),

    this_expression: $ => seq(
      choice(
        'this',
        seq('this@', $.identifier),
      ),
    ),

    super_expression: $ => prec.right(choice(
      'super',
      seq('super', '<', $.type, '>'),
      seq('super@', $.identifier),
      seq('super', '<', $.type, '>', token.immediate('@'), $.identifier),
    )),

    if_expression: $ => prec.right(seq(
      'if',
      '(',
      field('condition', $.expression),
      ')',
      choice(
        $._branch,
        ';',
        seq(
          optional($._branch),
          optional(';'),
          'else',
          choice($._branch, ';'),
        ),
      ),
    )),

    _branch: $ => choice(
      $.block,
      alias($._annotated_block, $.annotated_expression),
      $.expression,
      $.assignment,
    ),

    // annotations before the braces of a control structure body: a block there, as in Kotlin
    // (`else @Suppress("x") { ... }`), not a lambda
    _annotated_block: $ => seq(
      $.annotation,
      choice($.block, alias($._annotated_block, $.annotated_expression)),
    ),

    parenthesized_expression: $ => seq('(', $.expression, ')'),

    collection_literal: $ => seq('[', commaSep1($.expression), optional(','), ']'),

    // `val binds: Array<KClass<*>> = []` in an annotation class
    empty_collection_literal: _ => seq('[', ']'),

    when_expression: $ => seq(
      'when',
      optional($.when_subject),
      '{',
      repeat($.when_entry),
      '}',
    ),

    when_subject: $ => seq(
      '(',
      optional(seq(
        repeat($.annotation),
        'val',
        $.variable_declaration,
        '=',
      )),
      $.expression,
      ')',
    ),

    when_entry: $ => seq(
      choice(
        seq(
          commaSep1(field('condition', $._when_condition)),
          optional(','),
        ),
        // a guard follows a single condition
        seq(field('condition', $._when_condition), $.when_guard),
        seq('else', optional($.when_guard)),
      ),
      '->',
      choice($.block, alias($._annotated_block, $.annotated_expression), $.statement),
      optional($._semi),
    ),

    // `is String if x.isEmpty() ->`, `else if x > 0 ->`
    when_guard: $ => seq('if', $.expression),

    _when_condition: $ => choice(
      $.expression,
      $.range_test,
      $.type_test,
    ),

    range_test: $ => seq(
      choice(alias($._in, 'in'), alias($._not_in, '!in')),
      $.expression,
    ),

    type_test: $ => seq(
      choice('is', alias($._not_is, '!is')),
      $.type,
    ),

    try_expression: $ => seq(
      'try',
      $.block,
      choice(
        seq(repeat1($.catch_block), optional($.finally_block)),
        $.finally_block,
      ),
    ),

    catch_block: $ => seq(
      'catch',
      '(',
      repeat($.annotation),
      $.identifier,
      ':',
      $.type,
      optional(','),
      ')',
      $.block,
    ),

    finally_block: $ => seq('finally', $.block),

    // The value starts on the same line, as in Kotlin: `return` then `{ }` on the next line is a
    // lambda of its own; `return { }` returns the lambda.
    return_expression: $ => prec.right(seq(
      choice(
        'return',
        seq('return@', field('label', $.identifier)),
      ),
      optional(seq(optional($._lambda_after_callee), $.expression)),
    )),

    throw_expression: $ => seq(
      'throw',
      $.expression,
    ),

    continue_expression: $ => choice(
      'continue',
      seq('continue@', field('label', $.identifier)),
    ),

    break_expression: $ => choice(
      'break',
      seq('break@', field('label', $.identifier)),
    ),

    callable_reference: $ => seq(
      // the receiver type takes no annotations: `@A x::y` annotates the expression, as in Kotlin
      optional(choice(
        alias($._unannotated_user_type, $.user_type),
        alias($._unannotated_nullable_type, $.nullable_type),
        alias($._unannotated_parenthesized_type, $.parenthesized_type),
      )),
      '::',
      choice($.identifier, 'class'),
    ),

    _unannotated_user_type: $ => seq($._simple_user_type, repeat(seq('.', $._qualified_user_type))),

    _unannotated_nullable_type: $ => seq(
      choice(
        alias($._unannotated_user_type, $.user_type),
        alias($._unannotated_parenthesized_type, $.parenthesized_type),
      ),
      // `String?::length`: the scanner splits `?::`, which would lex as `?:` `:`
      choice('?', alias($._q_before_colons, '?')),
    ),

    _unannotated_parenthesized_type: $ => seq('(', $.type, ')'),

    navigation_expression: $ => prec(PREC.CALL, seq(
      $.expression,
      choice('.', alias($._q_dot, '?.'), '::'),
      choice(reserved('properties', $.identifier), $.parenthesized_expression),
    )),

    object_literal: $ => seq(
      'object',
      optional(seq(':', $.delegation_specifiers)),
      $.class_body,
    ),

    string_literal: $ => choice(
      seq(
        // `$"a $b"`: an interpolation prefix of one `$` is the plain string
        choice('"', '$"'),
        repeat(choice(
          stringContent($),
          $.escape_sequence,
          $.interpolation,
        )),
        '"',
      ),
      // multi-dollar interpolation: `$$"{ "id": $$id, "raw": ${not_interpolated} }"`
      ...MULTI_DOLLAR.map(n => seq(
        '$'.repeat(n) + '"',
        repeat(choice(
          stringContent($),
          alias($._string_dollars, $.string_content),
          $.escape_sequence,
          alias($[`_interpolation_${n}`], $.interpolation),
        )),
        '"',
      )),
    ),

    multiline_string_literal: $ => choice(
      seq(
        choice('"""', '$"""'),
        repeat(choice(
          alias($._multiline_string_content, $.string_content),
          $.interpolation,
        )),
        multilineStringEnd(),
      ),
      ...MULTI_DOLLAR.map(n => seq(
        '$'.repeat(n) + '"""',
        repeat(choice(
          alias($._multiline_dollar_string_content, $.string_content),
          alias($._string_dollars, $.string_content),
          alias('$', $.string_content),
          alias($[`_interpolation_${n}`], $.interpolation),
        )),
        multilineStringEnd(),
      )),
    ),

    interpolation: $ => choice(
      seq('$', $._interpolated_name),
      seq('${', $.expression, '}'),
    ),

    // The name after `$` in a string (`"$name"`, `"$this"`, ``"$`a b`"``): it follows the `$`
    // immediately and takes precedence over string text, which could also match it.
    _interpolated_name: $ => choice(
      alias(token.immediate(prec(2, /[\p{L}_][\p{L}_\p{Nd}]*|`[^\r\n`]+`/u)), $.identifier),
      alias(token.immediate(prec(2, 'this')), $.this_expression),
    ),

    ...Object.fromEntries(MULTI_DOLLAR.map(n => [
      `_interpolation_${n}`,
      // fork.14: extra leading dollars are text, `$$"$$a$$$b"` is a, `$`, b: they are kept in the
      // opening token (still the anonymous `$$` / `$${`).
      $ => choice(
        seq(alias(token(new RegExp('\\$'.repeat(n) + '\\$*')), '$'.repeat(n)), $._interpolated_name),
        seq(alias(token(new RegExp('\\$'.repeat(n) + '\\$*\\{')), '$'.repeat(n) + '{'), $.expression, '}'),
      ),
    ])),

    character_literal: $ => seq(
      '\'',
      choice(
        token.immediate(prec(1, /[^'\\\r\n]/)),
        $.escape_sequence,
      ),
      '\'',
    ),

    escape_sequence: _ => token.immediate(prec(1, seq(
      '\\',
      choice(
        /[^xu0-7]/,
        /u[0-9a-fA-F]{4}/,
      ),
    ))),

    number_literal: _ => {
      const separator = /_+/;
      const decimal = /[0-9]+/;
      const hex = /[0-9a-fA-F]/;
      const bin = /[01]/;
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const binDigits = seq(repeat1(bin), repeat(seq(separator, repeat1(bin))));

      return token(seq(
        choice(
          decimalDigits,
          seq(/0[xX]/, hexDigits),
          seq(/0[bB]/, binDigits),
        ),
        // kotlinc also takes underscores before an unsigned suffix: `0b0_0001_u`
        optional(choice(/[lL]/, seq(optional(separator), /[uU][lL]?/))),
      ));
    },

    float_literal: _ => {
      const separator = /_+/;
      const decimal = /[0-9]+/;
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));
      const exponent = seq(/[eE][+-]?/, decimalDigits);

      return token(seq(
        choice(
          seq(decimalDigits, exponent, optional(/[fF]/)),
          seq(optional(decimalDigits), '.', repeat1(decimalDigits), optional(exponent), optional(/[fF]/)),
          seq(decimalDigits, /[fF]/),
        ),
      ));
    },

    variance_modifier: _ => choice(
      'in',
      'out',
    ),

    type_parameter_modifiers: $ => repeat1(choice(
      $.reification_modifier,
      $.variance_modifier,
      $.annotation,
    )),

    qualified_identifier: $ => seq(
      $.identifier,
      repeat(seq('.', $.identifier)),
    ),

    label: _ => token(/[a-zA-Z_][a-zA-Z_0-9]*@/),

    _identifier: $ => choice($.identifier, $._reserved_identifier, $._modifier_identifier),

    identifier: _ => token(choice(
      /[\p{L}_][\p{L}_\p{Nd}]*/u,
      /`[^\r\n`]+`/,
    )),

    _reserved_identifier: $ => prec.dynamic(1, alias(
      choice('constructor', ...SOFT_KEYWORD_NAMES),
      $.identifier,
    )),

    // Modifier keywords used as names (`open = true`, `private`, `override()`,
    // `suspend { ... }`): only where they cannot be read as modifiers.
    _modifier_identifier: $ => prec.dynamic(-1, alias(
      choice(
        'open',
        'final',
        'abstract',
        'override',
        'private',
        'protected',
        'public',
        'internal',
        'suspend',
        'context',
        'dynamic',
        'sealed',
        'lateinit',
        'tailrec',
        'infix',
        'inline',
        'external',
        'vararg',
        'noinline',
        'crossinline',
      ),
      $.identifier,
    )),

    shebang: _ => /#!.*/,

    line_comment: _ => token(seq('//', /.*/)),
  },
});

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
 * and optionally ending with `separator`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {ChoiceRule}
 */
function optionalSep1(rule, separator) {
  return optional(seq(rule, repeat(seq(separator, rule)), optional(separator)));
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

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 * and optionally ending with a comma
 *
 * @param {Rule} rule
 *
 * @returns {ChoiceRule}
 */
function optionalCommaSep1(rule) {
  return optional(seq(rule, repeat(seq(',', rule)), optional(',')));
}
