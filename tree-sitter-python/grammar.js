/**
 * @file Python grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @license MIT
 * @see {@link https://docs.python.org/2/reference/grammar.html|Python 2 grammar}
 * @see {@link https://docs.python.org/3/reference/grammar.html|Python 3 grammar}
 */


/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  // this resolves a conflict between the usage of ':' in a lambda vs in a
  // typed parameter. In the case of a lambda, we don't allow typed parameters.
  lambda: -2,
  typed_parameter: -1,
  conditional: -1,
  // Fork fix (fork.15): a walrus takes a whole expression, a conditional or a
  // lambda included (`(x := a if b else c)`), and an `as` binds the whole
  // expression before it (`with a if b else c as d`); upstream gave both the
  // default level, above conditionals and lambdas.
  named_expression: -3,
  as_pattern: -4,

  parenthesized_expression: 1,
  parenthesized_list_splat: 1,
  or: 10,
  and: 11,
  not: 12,
  compare: 13,
  // Fork fix (fork.15): `^` binds tighter than `|` and looser than `&`
  // (https://docs.python.org/3/reference/expressions.html#operator-precedence);
  // upstream had `&` and `^` the other way round, so `a ^ b & c` read as
  // `(a ^ b) & c`.
  bitwise_or: 14,
  xor: 15,
  bitwise_and: 16,
  shift: 17,
  plus: 18,
  times: 19,
  unary: 20,
  power: 21,
  // Fork fix (fork.15): `await` binds tighter than `**` (`await x ** 2` is
  // `(await x) ** 2`: `power: await_primary '**' factor`); upstream gave it
  // the unary level, below `**`.
  await: 22,
  call: 23,
};

const SEMICOLON = ';';

module.exports = grammar({
  name: 'python',

  extras: $ => [
    $.comment,
    /[\s\f\uFEFF\u2060\u200B]|\r?\n/,
    $.line_continuation,
  ],

  conflicts: $ => [
    [$.primary_expression, $.pattern],
    [$.primary_expression, $.list_splat_pattern],
    [$.tuple, $.tuple_pattern],
    [$.list, $.list_pattern],
    [$._with_item_value, $.expression],
    [$.print_statement, $.primary_expression],
    [$.exec_statement, $.primary_expression],
    [$.match_statement, $.primary_expression],
    [$.primary_expression, $.generic_type],
  ],

  supertypes: $ => [
    $._simple_statement,
    $._compound_statement,
    $.expression,
    $.primary_expression,
    $.pattern,
    $.parameter,
  ],

  externals: $ => [
    $._newline,
    $._indent,
    $._dedent,
    $.string_start,
    $._string_content,
    $.escape_interpolation,
    $.string_end,

    // Mark comments as external tokens so that the external scanner is always
    // invoked, even if no external token is expected. This allows for better
    // error recovery, because the external scanner can maintain the overall
    // structure by returning dedent tokens whenever a dedent occurs, even
    // if no dedent is expected.
    $.comment,

    // Allow the external scanner to check for the validity of closing brackets
    // so that it can avoid returning dedent tokens between brackets.
    ']',
    ')',
    '}',
    'except',

    // Fork addition: returned by the external scanner for a dedent to a column
    // that matches no enclosing indentation level; no rule accepts it, so the
    // line gets an ERROR node (CPython: IndentationError).
    $._dedent_mismatch,

    // Fork addition: never returned by the external scanner (see `slice`).
    $._node_types_compat,

    // Fork addition (fork.15): the `:` that starts a format specifier. At the
    // top level of a replacement field a `:` starts the specifier even before
    // `=` (`f"{x:=10}"` is `x` formatted with `=10`), which the internal
    // lexer would read as the longer token `:=`.
    $._format_spec_colon,

    // Fork addition (fork.15): the external scanner returns the brackets so
    // that it knows when it is between brackets (CPython's tokenizer keeps the
    // same nesting level), where a line break never closes a block.
    '(',
    '[',
    '{',
  ],

  inline: $ => [
    $._simple_statement,
    $._compound_statement,
    $._suite,
    $._expressions,
    $._left_hand_side,
    $.keyword_identifier,
  ],

  reserved: {
    global: _ => [
      // https://docs.python.org/3/reference/lexical_analysis.html#keywords
      'False', 'else', 'import', 'pass',
      'None', 'break', 'except', 'in', 'raise',
      'True', 'class', 'finally', 'is', 'return',
      'and', 'continue', 'for', 'lambda', 'try',
      'as', 'def', 'from', 'nonlocal', 'while',
      'assert', 'del', 'global', 'not', 'with',
      'elif', 'if', 'or', 'yield',
      // Fork change (fork.14): `async` and `await` are not reserved, like
      // `print` and `exec`: they were identifiers up to Python 3.6
      // (`asyncio.async(f)`, `def f(async=False)`, `from x.async import y`).
    ],
  },

  word: $ => $.identifier,

  rules: {
    module: $ => repeat($._statement),

    _statement: $ => choice(
      $._simple_statements,
      $._compound_statement,
    ),

    // Simple statements

    _simple_statements: $ => seq(
      sep1($._simple_statement, SEMICOLON),
      optional(SEMICOLON),
      $._newline,
    ),

    _simple_statement: $ => choice(
      $.future_import_statement,
      $.import_statement,
      $.import_from_statement,
      $.print_statement,
      $.assert_statement,
      $.expression_statement,
      $.return_statement,
      $.delete_statement,
      $.raise_statement,
      $.pass_statement,
      $.break_statement,
      $.continue_statement,
      $.global_statement,
      $.nonlocal_statement,
      $.exec_statement,
      $.type_alias_statement,
    ),

    import_statement: $ => seq(
      // Fork addition (fork.14): `lazy import a` (Python 3.15, PEP 810).
      optional('lazy'),
      'import',
      $._import_list,
    ),

    import_prefix: _ => repeat1('.'),

    relative_import: $ => seq(
      $.import_prefix,
      optional($.dotted_name),
    ),

    future_import_statement: $ => seq(
      'from',
      '__future__',
      'import',
      choice(
        $._import_list,
        seq('(', $._import_list, ')'),
      ),
    ),

    import_from_statement: $ => seq(
      // Fork addition (fork.14): `lazy from a import b` (Python 3.15, PEP 810).
      optional('lazy'),
      'from',
      field('module_name', choice(
        $.relative_import,
        $.dotted_name,
      )),
      'import',
      choice(
        $.wildcard_import,
        $._import_list,
        seq('(', $._import_list, ')'),
      ),
    ),

    _import_list: $ => seq(
      commaSep1(field('name', choice(
        $.dotted_name,
        $.aliased_import,
      ))),
      optional(','),
    ),

    aliased_import: $ => seq(
      field('name', $.dotted_name),
      'as',
      field('alias', $.identifier),
    ),

    wildcard_import: _ => '*',

    print_statement: $ => choice(
      prec(1, seq(
        'print',
        $.chevron,
        repeat(seq(',', field('argument', $.expression))),
        optional(',')),
      ),
      prec(-3, prec.dynamic(-1, seq(
        'print',
        commaSep1(field('argument', $.expression)),
        optional(','),
      ))),
    ),

    chevron: $ => seq(
      '>>',
      $.expression,
    ),

    assert_statement: $ => seq(
      'assert',
      commaSep1($.expression),
    ),

    expression_statement: $ => choice(
      $.expression,
      seq(commaSep1(choice($.expression, $.list_splat)), optional(',')),
      $.assignment,
      $.augmented_assignment,
      $.yield,
    ),

    named_expression: $ => prec.right(PREC.named_expression, seq(
      field('name', $._named_expression_lhs),
      ':=',
      field('value', $.expression),
    )),

    _named_expression_lhs: $ => choice(
      $.identifier,
      $.keyword_identifier,
    ),

    return_statement: $ => seq(
      'return',
      optional($._expressions),
    ),

    delete_statement: $ => seq(
      'del',
      $._expressions,
    ),

    _expressions: $ => choice(
      $.expression,
      $.list_splat,
      $.expression_list,
    ),

    raise_statement: $ => seq(
      'raise',
      optional($._expressions),
      optional(seq('from', field('cause', $.expression))),
    ),

    pass_statement: _ => prec.left('pass'),
    break_statement: _ => prec.left('break'),
    continue_statement: _ => prec.left('continue'),

    // Compound statements

    _compound_statement: $ => choice(
      $.if_statement,
      $.for_statement,
      $.while_statement,
      $.try_statement,
      $.with_statement,
      $.function_definition,
      $.class_definition,
      $.decorated_definition,
      $.match_statement,
    ),

    if_statement: $ => seq(
      'if',
      field('condition', $.expression),
      ':',
      field('consequence', $._suite),
      repeat(field('alternative', $.elif_clause)),
      optional(field('alternative', $.else_clause)),
    ),

    elif_clause: $ => seq(
      'elif',
      field('condition', $.expression),
      ':',
      field('consequence', $._suite),
    ),

    else_clause: $ => seq(
      'else',
      ':',
      field('body', $._suite),
    ),

    match_statement: $ => seq(
      'match',
      commaSep1(field('subject', choice($.expression, $.list_splat))),
      optional(','),
      ':',
      field('body', alias($._match_block, $.block)),
    ),

    _match_block: $ => choice(
      seq(
        $._indent,
        repeat(field('alternative', $.case_clause)),
        $._dedent,
      ),
      $._newline,
    ),

    case_clause: $ => seq(
      'case',
      commaSep1($.case_pattern),
      optional(','),
      optional(field('guard', $.if_clause)),
      ':',
      field('consequence', $._suite),
    ),

    for_statement: $ => seq(
      optional('async'),
      'for',
      field('left', $._left_hand_side),
      'in',
      field('right', $._expressions),
      ':',
      field('body', $._suite),
      field('alternative', optional($.else_clause)),
    ),

    while_statement: $ => seq(
      'while',
      field('condition', $.expression),
      ':',
      field('body', $._suite),
      optional(field('alternative', $.else_clause)),
    ),

    try_statement: $ => seq(
      'try',
      ':',
      field('body', $._suite),
      repeat($.except_clause),
      optional($.else_clause),
      optional($.finally_clause),
    ),

    // Fork fix (fork.15): `except*` needs an exception type (`except*:` is a
    // syntax error in every Python version).
    except_clause: $ => {
      const value = choice(
        seq(
          field('value', $.expression),
          optional(seq('as', field('alias', $.expression))),
        ),
        commaSep1(field('value', $.expression)),
      );
      return seq(
        'except',
        choice(seq(token(prec(1, '*')), value), optional(value)),
        ':',
        $._suite,
      );
    },

    finally_clause: $ => seq(
      'finally',
      ':',
      $._suite,
    ),

    with_statement: $ => seq(
      optional('async'),
      'with',
      $.with_clause,
      ':',
      field('body', $._suite),
    ),

    with_clause: $ => choice(
      seq(commaSep1($.with_item), optional(',')),
      // Fork fix (fork.15): when both readings succeed, parentheses hold the
      // items, as in CPython, which tries this form first: `with (a as b,):`
      // has one item `a as b`, not a tuple item.
      prec.dynamic(1, seq('(', commaSep1($.with_item), optional(','), ')')),
    ),

    with_item: $ => prec.dynamic(1, choice(
      field('value', $._with_item_value),
      // Compatibility shim, never produced (see `slice`): keeps `expression`
      // among the types of `with_item.value` in node-types.json.
      seq($._node_types_compat, field('value', $.expression)),
    )),

    // Fork fix (fork.15): an item is an expression without an unparenthesized
    // walrus (`with_item: expression ['as' star_target]`), so
    // `with (a := 1, b):` has one item, a tuple, while `with (a, b):` has two.
    _with_item_value: $ => choice(
      $.comparison_operator,
      $.not_operator,
      $.boolean_operator,
      $.lambda,
      $.primary_expression,
      $.conditional_expression,
      $.as_pattern,
    ),

    function_definition: $ => seq(
      optional('async'),
      'def',
      field('name', $.identifier),
      field('type_parameters', optional($.type_parameter)),
      field('parameters', $.parameters),
      optional(
        seq(
          '->',
          field('return_type', $.type),
        ),
      ),
      ':',
      field('body', $._suite),
    ),

    parameters: $ => seq(
      '(',
      optional($._parameters),
      ')',
    ),

    lambda_parameters: $ => $._parameters,

    list_splat: $ => seq(
      '*',
      $.expression,
    ),

    dictionary_splat: $ => seq(
      '**',
      $.expression,
    ),

    global_statement: $ => seq(
      'global',
      commaSep1($.identifier),
    ),

    nonlocal_statement: $ => seq(
      'nonlocal',
      commaSep1($.identifier),
    ),

    exec_statement: $ => choice(
      seq(
        'exec',
        field('code', choice($.string, $.identifier)),
        optional(
          seq(
            'in',
            commaSep1($.expression),
          ),
        ),
      ),
      // Fork addition (fork.14): Python 2 took any expression
      // (`exec open(f).read()`); `exec(...)` stays a call.
      prec(-3, prec.dynamic(-1, seq(
        'exec',
        field('code', choice($.call, $.attribute, $.subscript)),
        optional(
          seq(
            'in',
            commaSep1($.expression),
          ),
        ),
      ))),
    ),

    type_alias_statement: $ => prec.dynamic(1, seq(
      'type',
      field('left', alias($._type_alias_name, $.type)),
      '=',
      field('right', $.type),
    )),

    // Fork fix (fork.15): the alias name is a NAME with optional type
    // parameters (`type_alias: "type" NAME [type_params] '=' expression`);
    // upstream took any type, so `type(obj).attr = value` read as an alias.
    _type_alias_name: $ => choice(
      $.identifier,
      $.keyword_identifier,
      $.generic_type,
    ),

    class_definition: $ => seq(
      'class',
      field('name', $.identifier),
      field('type_parameters', optional($.type_parameter)),
      field('superclasses', optional($.argument_list)),
      ':',
      field('body', $._suite),
    ),
    type_parameter: $ => seq(
      '[',
      commaSep1(choice($.type, $.default_type)),
      optional(','),
      ']',
    ),

    // PEP 696 type parameter default: `T = int`, `T: str = str`,
    // `*Ts = *tuple[int]`, `**P = [int, str]`.
    default_type: $ => seq(
      field('name', $.type),
      '=',
      field('value', choice($.type, $.list_splat)),
    ),

    parenthesized_list_splat: $ => prec(PREC.parenthesized_list_splat, seq(
      '(',
      choice(
        alias($.parenthesized_list_splat, $.parenthesized_expression),
        $.list_splat,
      ),
      ')',
    )),

    argument_list: $ => seq(
      '(',
      optional(commaSep1(
        choice(
          $.expression,
          $.list_splat,
          $.dictionary_splat,
          alias($.parenthesized_list_splat, $.parenthesized_expression),
          $.keyword_argument,
        ),
      )),
      optional(','),
      ')',
    ),

    decorated_definition: $ => seq(
      repeat1($.decorator),
      field('definition', choice(
        $.class_definition,
        $.function_definition,
      )),
    ),

    decorator: $ => seq(
      '@',
      $.expression,
      $._newline,
    ),

    _suite: $ => choice(
      alias($._simple_statements, $.block),
      seq($._indent, $.block),
      alias($._newline, $.block),
    ),

    block: $ => seq(
      repeat($._statement),
      $._dedent,
    ),

    // Fork change (fork.14): an item may be any starred expression
    // (`x = 1, *"ab"`, `yield a, *[b]`); upstream only took `*name`, `*a.b`
    // and `*a[i]` there.
    expression_list: $ => prec.right(seq(
      choice($.expression, $.list_splat),
      choice(
        ',',
        seq(
          repeat1(seq(
            ',',
            choice($.expression, $.list_splat),
          )),
          optional(','),
        ),
      ),
    )),

    dotted_name: $ => prec(1, sep1($.identifier, '.')),

    // Match cases

    case_pattern: $ => prec(1, choice(
      alias($._as_pattern, $.as_pattern),
      $.keyword_pattern,
      $._simple_pattern,
      $._group_pattern,
    )),

    _simple_pattern: $ => prec(1, choice(
      $.class_pattern,
      $.splat_pattern,
      $.union_pattern,
      alias($._list_pattern, $.list_pattern),
      alias($._tuple_pattern, $.tuple_pattern),
      $.dict_pattern,
      $.string,
      $.concatenated_string,
      $.true,
      $.false,
      $.none,
      seq(optional('-'), choice($.integer, $.float)),
      $.complex_pattern,
      $.dotted_name,
      '_',
    )),

    // Fork fix (fork.15): a parenthesized pattern is a group, not a one-item
    // sequence (`group_pattern: '(' pattern ')'`): `case (1 | 2):`,
    // `case (x) as y:`. A sequence needs a comma (`case (x,):`); the
    // precedence makes `(x)` a group rather than a tuple pattern.
    _group_pattern: $ => prec(1, seq('(', $.case_pattern, ')')),

    _as_pattern: $ => seq($.case_pattern, 'as', $.identifier),

    union_pattern: $ => prec.right(seq(
      choice($._simple_pattern, $._group_pattern),
      repeat1(prec.left(seq('|', choice($._simple_pattern, $._group_pattern)))),
    )),

    _list_pattern: $ => seq(
      '[',
      optional(seq(
        commaSep1($.case_pattern),
        optional(','),
      )),
      ']',
    ),

    _tuple_pattern: $ => seq(
      '(',
      optional(seq(
        commaSep1($.case_pattern),
        optional(','),
      )),
      ')',
    ),

    dict_pattern: $ => seq(
      '{',
      optional(seq(
        commaSep1(choice($._key_value_pattern, $.splat_pattern)),
        optional(','),
      )),
      '}',
    ),

    _key_value_pattern: $ => seq(
      field('key', $._simple_pattern),
      ':',
      field('value', $.case_pattern),
    ),

    // Fork fix (fork.15): the value of a keyword pattern is any pattern,
    // an `as` pattern included (`keyword_pattern: NAME '=' pattern`):
    // `C(k=D() as d)` read as `(k=D()) as d`.
    keyword_pattern: $ => seq(
      $.identifier,
      '=',
      choice(alias($._as_pattern, $.as_pattern), $._simple_pattern, $._group_pattern),
    ),

    splat_pattern: $ => prec(1, seq(choice('*', '**'), choice($.identifier, '_'))),

    class_pattern: $ => seq(
      $.dotted_name,
      '(',
      optional(seq(
        commaSep1($.case_pattern),
        optional(','),
      )),
      ')',
    ),

    complex_pattern: $ => prec(1, seq(
      optional('-'),
      choice($.integer, $.float),
      choice('+', '-'),
      choice($.integer, $.float),
    )),

    // Patterns

    _parameters: $ => seq(
      commaSep1($.parameter),
      optional(','),
    ),

    _patterns: $ => seq(
      commaSep1($.pattern),
      optional(','),
    ),

    parameter: $ => choice(
      $.identifier,
      $.typed_parameter,
      $.default_parameter,
      $.typed_default_parameter,
      $.list_splat_pattern,
      $.tuple_pattern,
      $.keyword_separator,
      $.positional_separator,
      $.dictionary_splat_pattern,
    ),

    pattern: $ => choice(
      $.identifier,
      $.keyword_identifier,
      $.subscript,
      $.attribute,
      $.list_splat_pattern,
      $.tuple_pattern,
      $.list_pattern,
      alias($._parenthesized_pattern, $.parenthesized_expression),
    ),

    // Fork fix (fork.15): a parenthesized target is the target itself
    // (`(a) = b`, `for (k) in d`), as the parenthesized expression it is
    // on the right-hand side; upstream read it as a one-item `tuple_pattern`.
    // A tuple needs a comma (`(a,) = b`).
    _parenthesized_pattern: $ => prec(PREC.parenthesized_expression, seq(
      '(',
      $.pattern,
      ')',
    )),

    tuple_pattern: $ => seq(
      '(',
      optional($._patterns),
      ')',
    ),

    list_pattern: $ => seq(
      '[',
      optional($._patterns),
      ']',
    ),

    default_parameter: $ => seq(
      field('name', choice($.identifier, $.tuple_pattern)),
      '=',
      field('value', $.expression),
    ),

    typed_default_parameter: $ => prec(PREC.typed_parameter, seq(
      field('name', $.identifier),
      ':',
      field('type', $.type),
      '=',
      field('value', $.expression),
    )),

    list_splat_pattern: $ => seq(
      '*',
      choice($.identifier, $.keyword_identifier, $.subscript, $.attribute),
    ),

    dictionary_splat_pattern: $ => seq(
      '**',
      choice($.identifier, $.keyword_identifier, $.subscript, $.attribute),
    ),

    // Extended patterns (patterns allowed in match statement are far more flexible than simple patterns though still a subset of "expression")

    as_pattern: $ => prec.left(PREC.as_pattern, seq(
      $.expression,
      'as',
      field('alias', $.as_pattern_target),
    )),

    // Fork change (fork.14): a rule of its own instead of
    // `alias($.expression, $.as_pattern_target)`. The generator writes no
    // node-types entry for an alias of a supertype, so `as_pattern_target`
    // appeared in trees with no entry; the tree is unchanged. Same precedence
    // and associativity as `as_pattern`, which the alias used to share.
    as_pattern_target: $ => prec.left($.expression),

    // Expressions

    _expression_within_for_in_clause: $ => choice(
      $.expression,
      alias($.lambda_within_for_in_clause, $.lambda),
    ),

    expression: $ => choice(
      $.comparison_operator,
      $.not_operator,
      $.boolean_operator,
      $.lambda,
      $.primary_expression,
      $.conditional_expression,
      $.named_expression,
      $.as_pattern,
    ),

    primary_expression: $ => choice(
      $.await,
      $.binary_operator,
      $.identifier,
      $.keyword_identifier,
      $.string,
      $.concatenated_string,
      $.integer,
      $.float,
      $.true,
      $.false,
      $.none,
      $.unary_operator,
      $.attribute,
      $.subscript,
      $.call,
      $.list,
      $.list_comprehension,
      $.dictionary,
      $.dictionary_comprehension,
      $.set,
      $.set_comprehension,
      $.tuple,
      $.parenthesized_expression,
      $.generator_expression,
      $.ellipsis,
      // Fork change (fork.15): compatibility shim, never produced (see
      // `slice`); it keeps `list_splat` among the subtypes of
      // `primary_expression` in node-types.json. A starred item is not a
      // primary (upstream read `[*f()]` as a call of `*f`, `*a.b` as an
      // attribute of `*a`): it is taken where Python takes one, as an item
      // of an expression list, display, argument list or subscript, a match
      // subject, a comprehension body (PEP 798) and a type.
      alias($._list_splat_compat, $.list_splat),
    ),

    _list_splat_compat: $ => seq($._node_types_compat, '*', $.identifier),

    not_operator: $ => prec(PREC.not, seq(
      'not',
      field('argument', $.expression),
    )),

    boolean_operator: $ => choice(
      prec.left(PREC.and, seq(
        field('left', $.expression),
        field('operator', 'and'),
        field('right', $.expression),
      )),
      prec.left(PREC.or, seq(
        field('left', $.expression),
        field('operator', 'or'),
        field('right', $.expression),
      )),
    ),

    binary_operator: $ => {
      const table = [
        [prec.left, '+', PREC.plus],
        [prec.left, '-', PREC.plus],
        [prec.left, '*', PREC.times],
        [prec.left, '@', PREC.times],
        [prec.left, '/', PREC.times],
        [prec.left, '%', PREC.times],
        [prec.left, '//', PREC.times],
        [prec.right, '**', PREC.power],
        [prec.left, '|', PREC.bitwise_or],
        [prec.left, '&', PREC.bitwise_and],
        [prec.left, '^', PREC.xor],
        [prec.left, '<<', PREC.shift],
        [prec.left, '>>', PREC.shift],
      ];

      // @ts-ignore
      return choice(...table.map(([fn, operator, precedence]) => fn(precedence, seq(
        field('left', $.primary_expression),
        // @ts-ignore
        field('operator', operator),
        field('right', $.primary_expression),
      ))));
    },

    unary_operator: $ => prec(PREC.unary, seq(
      field('operator', choice('+', '-', '~')),
      field('argument', $.primary_expression),
    )),

    _not_in: _ => seq('not', 'in'),

    _is_not: _ => seq('is', 'not'),

    comparison_operator: $ => prec.left(PREC.compare, seq(
      $.primary_expression,
      repeat1(seq(
        field('operators',
          choice(
            '<',
            '<=',
            '==',
            '!=',
            '>=',
            '>',
            '<>',
            'in',
            alias($._not_in, 'not in'),
            'is',
            alias($._is_not, 'is not'),
          )),
        $.primary_expression,
      )),
    )),

    lambda: $ => prec(PREC.lambda, seq(
      'lambda',
      field('parameters', optional($.lambda_parameters)),
      ':',
      field('body', $.expression),
    )),

    lambda_within_for_in_clause: $ => seq(
      'lambda',
      field('parameters', optional($.lambda_parameters)),
      ':',
      field('body', $._expression_within_for_in_clause),
    ),

    assignment: $ => seq(
      field('left', $._left_hand_side),
      choice(
        seq('=', field('right', $._right_hand_side)),
        seq(':', field('type', $.type)),
        seq(':', field('type', $.type), '=', field('right', $._right_hand_side)),
      ),
    ),

    augmented_assignment: $ => seq(
      field('left', $._left_hand_side),
      field('operator', choice(
        '+=', '-=', '*=', '/=', '@=', '//=', '%=', '**=',
        '>>=', '<<=', '&=', '^=', '|=',
      )),
      field('right', $._right_hand_side),
    ),

    _left_hand_side: $ => choice(
      $.pattern,
      $.pattern_list,
    ),

    pattern_list: $ => seq(
      $.pattern,
      choice(
        ',',
        seq(
          repeat1(seq(
            ',',
            $.pattern,
          )),
          optional(','),
        ),
      ),
    ),

    _right_hand_side: $ => choice(
      $.expression,
      $.list_splat,
      $.expression_list,
      $.assignment,
      $.augmented_assignment,
      // Fork change (fork.14): when both readings succeed (`a = b, *c`), the
      // expression list wins, as it did before starred items were widened.
      prec.dynamic(-1, $.pattern_list),
      $.yield,
    ),

    yield: $ => prec.right(seq(
      'yield',
      choice(
        seq(
          'from',
          $.expression,
        ),
        optional($._expressions),
      ),
    )),

    attribute: $ => prec(PREC.call, seq(
      field('object', $.primary_expression),
      '.',
      field('attribute', $.identifier),
    )),

    subscript: $ => prec(PREC.call, seq(
      field('value', $.primary_expression),
      '[',
      commaSep1(field('subscript', choice($.expression, $.slice, $.list_splat))),
      optional(','),
      ']',
    )),

    // Fork change: the bounds of a slice carry the fields `start`, `stop` and
    // `step` (`a[1:]`, `a[:1]`, `a[::2]`, `a[1:2:3]`).
    slice: $ => choice(
      seq(
        optional(field('start', $.expression)),
        ':',
        optional(field('stop', $.expression)),
        optional(seq(':', optional(field('step', $.expression)))),
      ),
      // Fork compatibility shim, never produced: the external scanner never
      // returns `_node_types_compat`. This is the slice rule as it was before
      // the fields were added; it keeps `expression` among the unnamed
      // children of `slice` in node-types.json, so the change is additive for
      // tables generated from node-types.json.
      seq(
        $._node_types_compat,
        optional($.expression),
        ':',
        optional($.expression),
        optional(seq(':', optional($.expression))),
      ),
    ),

    ellipsis: _ => '...',

    call: $ => prec(PREC.call, seq(
      field('function', $.primary_expression),
      field('arguments', choice(
        $.generator_expression,
        $.argument_list,
      )),
    )),

    typed_parameter: $ => prec(PREC.typed_parameter, seq(
      choice(
        $.identifier,
        $.list_splat_pattern,
        $.dictionary_splat_pattern,
      ),
      ':',
      field('type', $.type),
    )),

    type: $ => choice(
      prec(1, $.expression),
      // Fork change (fork.15): a starred type (`*args: *tuple[int, ...]`,
      // `tuple[*tuple[int, ...]]`, PEP 646); below the `list_splat` value of
      // a `default_type`.
      prec(-1, $.list_splat),
      $.splat_type,
      $.generic_type,
      $.union_type,
      $.constrained_type,
      $.member_type,
    ),
    splat_type: $ => prec(1, seq(choice('*', '**'), $.identifier)),
    generic_type: $ => choice(
      // Resolved at runtime against `subscript`, so that an annotation such as
      // `list[int] or None` (an arbitrary expression) still parses; when both
      // readings succeed, the dynamic precedence keeps `generic_type`.
      prec.dynamic(1, seq($.identifier, $.type_parameter)),
      prec(1, seq(alias('type', $.identifier), $.type_parameter)),
    ),
    // Fork fix (fork.15): `|` is left-associative. The right operand of a
    // union binds tighter than `|`; upstream let it take a whole expression,
    // so `list[str] | str | None` read as `list[str] | (str | None)`.
    union_type: $ => prec.left(seq(alias($._type_operand, $.type), '|', alias($._union_operand, $.type))),

    _union_operand: $ => choice(
      prec.left(PREC.bitwise_or, $.primary_expression),
      $.generic_type,
    ),
    // Fork fix (fork.15): a bound (`T: int`) exists only in a type-parameter
    // declaration; in an annotation `a[b:c]` is a subscript with a slice,
    // which the dynamic precedence of `generic_type` used to override.
    constrained_type: $ => prec.right(prec.dynamic(-2, seq($.type, ':', $.type))),
    member_type: $ => seq(alias($._type_operand, $.type), '.', $.identifier),

    // Fork fix (fork.15): a starred type is never the left operand of `|` or
    // `.`; the star applies to the whole operand (`*a | b` is `*(a | b)`,
    // `*a.b` is `*(a.b)`), as in CPython's `star_expression`.
    _type_operand: $ => choice(
      prec(1, $.expression),
      $.generic_type,
      $.union_type,
      $.member_type,
    ),

    keyword_argument: $ => seq(
      field('name', choice($.identifier, $.keyword_identifier)),
      '=',
      field('value', $.expression),
    ),

    // Literals

    list: $ => seq(
      '[',
      optional($._collection_elements),
      ']',
    ),

    set: $ => seq(
      '{',
      $._collection_elements,
      '}',
    ),

    tuple: $ => seq(
      '(',
      optional($._collection_elements),
      ')',
    ),

    dictionary: $ => seq(
      '{',
      optional(commaSep1(choice($.pair, $.dictionary_splat))),
      optional(','),
      '}',
    ),

    pair: $ => seq(
      field('key', $.expression),
      ':',
      field('value', $.expression),
    ),

    list_comprehension: $ => seq(
      '[',
      field('body', choice($.expression, $.list_splat)),
      $._comprehension_clauses,
      ']',
    ),

    dictionary_comprehension: $ => seq(
      '{',
      // Fork change (fork.14): `{**m for m in ms}` (Python 3.15, PEP 798).
      field('body', choice($.pair, $.dictionary_splat)),
      $._comprehension_clauses,
      '}',
    ),

    set_comprehension: $ => seq(
      '{',
      field('body', choice($.expression, $.list_splat)),
      $._comprehension_clauses,
      '}',
    ),

    generator_expression: $ => seq(
      '(',
      field('body', choice($.expression, $.list_splat)),
      $._comprehension_clauses,
      ')',
    ),

    _comprehension_clauses: $ => seq(
      $.for_in_clause,
      repeat(choice(
        $.for_in_clause,
        $.if_clause,
      )),
    ),

    parenthesized_expression: $ => prec(PREC.parenthesized_expression, seq(
      '(',
      choice($.expression, $.yield),
      ')',
    )),

    _collection_elements: $ => seq(
      commaSep1(choice(
        $.expression, $.yield, $.list_splat, $.parenthesized_list_splat,
      )),
      optional(','),
    ),

    for_in_clause: $ => prec.left(seq(
      optional('async'),
      'for',
      field('left', $._left_hand_side),
      'in',
      // Fork change (fork.24): `right` on each expression and comma, not on the hidden repeat
      // (same tree and node types); a query `right: (_)` then matches every one (runtimes before
      // tree-sitter#6042 stop at the first).
      seq(
        field('right', $._expression_within_for_in_clause),
        repeat(field('right', seq(',', $._expression_within_for_in_clause))),
      ),
      optional(','),
    )),

    if_clause: $ => seq(
      'if',
      $.expression,
    ),

    conditional_expression: $ => prec.right(PREC.conditional, seq(
      $.expression,
      'if',
      $.expression,
      'else',
      $.expression,
    )),

    concatenated_string: $ => seq(
      $.string,
      repeat1($.string),
    ),

    string: $ => seq(
      $.string_start,
      repeat(choice($.interpolation, $.string_content)),
      $.string_end,
    ),

    string_content: $ => prec.right(repeat1(
      choice(
        $.escape_interpolation,
        $.escape_sequence,
        $._not_escape_sequence,
        $._string_content,
      ))),

    interpolation: $ => seq(
      '{',
      field('expression', $._f_expression),
      optional('='),
      optional(field('type_conversion', $.type_conversion)),
      optional(field('format_specifier', $.format_specifier)),
      '}',
    ),

    _f_expression: $ => choice(
      $.expression,
      $.expression_list,
      $.pattern_list,
      $.yield,
    ),

    escape_sequence: _ => token.immediate(prec(1, seq(
      '\\',
      choice(
        /u[a-fA-F\d]{4}/,
        /U[a-fA-F\d]{8}/,
        /x[a-fA-F\d]{2}/,
        /\d{1,3}/,
        /\r?\n/,
        /['"abfrntv\\]/,
        /N\{[^}]+\}/,
      ),
    ))),

    _not_escape_sequence: _ => token.immediate('\\'),

    format_specifier: $ => seq(
      // Fork fix (fork.15): returned by the external scanner, see there.
      alias($._format_spec_colon, ':'),
      repeat(choice(
        token(prec(1, /[^{}\n]+/)),
        alias($.interpolation, $.format_expression),
      )),
    ),

    type_conversion: _ => /![a-z]/,

    integer: _ => token(choice(
      seq(
        choice('0x', '0X'),
        repeat1(/_?[A-Fa-f0-9]+/),
        optional(/[Ll]/),
      ),
      seq(
        choice('0o', '0O'),
        repeat1(/_?[0-7]+/),
        optional(/[Ll]/),
      ),
      seq(
        choice('0b', '0B'),
        repeat1(/_?[0-1]+/),
        optional(/[Ll]/),
      ),
      seq(
        repeat1(/[0-9]+_?/),
        choice(
          optional(/[Ll]/), // long numbers
          optional(/[jJ]/), // complex numbers
        ),
      ),
    )),

    float: _ => {
      const digits = repeat1(/[0-9]+_?/);
      const exponent = seq(/[eE][\+-]?/, digits);

      return token(seq(
        choice(
          seq(digits, '.', optional(digits), optional(exponent)),
          seq(optional(digits), '.', digits, optional(exponent)),
          seq(digits, exponent),
        ),
        optional(/[jJ]/),
      ));
    },

    identifier: _ => /[_\p{XID_Start}][_\p{XID_Continue}]*/,

    keyword_identifier: $ => choice(
      prec(-3, alias(
        choice(
          'print',
          'exec',
          'async',
          'await',
        ),
        $.identifier,
      )),
      alias(
        // Fork change (fork.14): `lazy` is a soft keyword (Python 3.15).
        choice('type', 'match', 'lazy'),
        $.identifier,
      ),
    ),

    true: _ => 'True',
    false: _ => 'False',
    none: _ => 'None',

    await: $ => prec(PREC.await, seq(
      'await',
      $.primary_expression,
    )),

    comment: _ => token(seq('#', /.*/)),

    line_continuation: _ => token(seq('\\', choice(seq(optional('\r'), '\n'), '\0'))),

    positional_separator: _ => '/',
    keyword_separator: _ => '*',
  },
});

module.exports.PREC = PREC;

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return sep1(rule, ',');
}

/**
 * Creates a rule to match one or more occurrences of `rule` separated by `sep`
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
