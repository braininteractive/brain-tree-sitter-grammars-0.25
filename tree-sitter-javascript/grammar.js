/**
 * @file JavaScript grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// Binary operators with their precedence and, for `**`, associativity.
const BINARY_OPERATORS = [
  ['&&', 'logical_and'],
  ['||', 'logical_or'],
  ['>>', 'binary_shift'],
  ['>>>', 'binary_shift'],
  ['<<', 'binary_shift'],
  ['&', 'bitwise_and'],
  ['^', 'bitwise_xor'],
  ['|', 'bitwise_or'],
  ['+', 'binary_plus'],
  ['-', 'binary_plus'],
  ['*', 'binary_times'],
  ['/', 'binary_times'],
  ['%', 'binary_times'],
  ['**', 'binary_exp', 'right'],
  ['<', 'binary_relation'],
  ['<=', 'binary_relation'],
  ['==', 'binary_equality'],
  ['===', 'binary_equality'],
  ['!=', 'binary_equality'],
  ['!==', 'binary_equality'],
  ['>=', 'binary_relation'],
  ['>', 'binary_relation'],
  ['??', 'ternary'],
  ['instanceof', 'binary_relation'],
  ['in', 'binary_relation'],
];

module.exports = grammar({
  name: 'javascript',

  externals: $ => [
    $._automatic_semicolon,
    $._template_chars,
    $._ternary_qmark,
    $.html_comment,
    '||',
    // We use escape sequence and regex pattern to tell the scanner if we're currently inside a string or template string, in which case
    // it should NOT parse html comments.
    $.escape_sequence,
    $.regex_pattern,
    $.jsx_text,
    $._automatic_semicolon_before_bracket,
    // Its validity tells the scanner that the operand of `await` may start here, so a line break
    // after `await` inserts no semicolon (`await\n  f()` awaits `f()`). Produced (empty) only before
    // `/=`, which then starts a regex operand (`await /=/g`) rather than `await` as a name and `/=`.
    $._await_operand,
    // String contents are scanned externally: the generated lexer never matches a NUL character in
    // a negated set, and a NUL is valid string content (`"a\0b"` with a real NUL byte).
    $.unescaped_double_string_fragment,
    $.unescaped_single_string_fragment,
    // Never produced: valid where import attributes may follow a module specifier, so a line break
    // there inserts no semicolon before `with` (`import x from "./a.json"` + line break + `with {...}`).
    $._import_attribute_follows,
    // Never produced: valid right after the `let` of a declaration, which a name or a pattern
    // follows: a line break there inserts no semicolon before it (`let` + line break + `{ a } = o`).
    $._let_binding,
    // Never produced: valid right after the name of a class field, where its initializer may
    // start. A line break there, then `*` (a generator method) or `[` (a computed name), ends the
    // field (`p` + line break + `*a() {}`), unless a property name may also start there
    // (`_property_name_follows`).
    $._field_name_end,
    // Never produced: valid where a property name may start, as after a class member's `static`,
    // `get` or `set`, which a name may follow on the next line (`static` + line break + `*a() {}`).
    $._property_name_follows,
    // Produced (empty) right after the block body of an arrow function, when a line break and a
    // token that cannot continue it follow: the scanner then inserts the semicolon that ends the
    // statement (`() => {}` + line break + `/=+/.test(s)` starts a regex, not `/=`).
    $._arrow_body_end,
    // An `&` in a JSX string that starts no complete character reference (`title="R&D"`), with
    // the letters, digits and `#` after it: one token per quote, so the scanner knows which quote
    // ends the string (`"ends with &"`). A lexer token there, overlapping `html_character_reference`,
    // took 44 lexer states (see `_jsx_string`).
    $._unescaped_double_jsx_ampersand_fragment,
    $._unescaped_single_jsx_ampersand_fragment,
  ],

  extras: $ => [
    $.comment,
    $.html_comment,
    /[\s\p{Zs}\uFEFF\u2028\u2029\u2060\u200B]/,
  ],

  reserved: {
    // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#reserved_words
    global: $ => [
      'break',
      'case',
      'catch',
      'class',
      'const',
      'continue',
      'debugger',
      'default',
      'delete',
      'do',
      'else',
      'export',
      'extends',
      'false',
      'finally',
      'for',
      'function',
      'if',
      'import',
      'in',
      'instanceof',
      'new',
      'null',
      'return',
      'super',
      'switch',
      'this',
      'throw',
      'true',
      'try',
      'typeof',
      'var',
      'void',
      'while',
      'with',
    ],
    properties: $ => [],
  },

  supertypes: $ => [
    $.statement,
    $.declaration,
    $.expression,
    $.primary_expression,
    $.pattern,
  ],

  inline: $ => [
    $._call_signature,
    $._formal_parameter,
    $._expressions,
    $._semicolon,
    $._identifier,
    $._reserved_identifier,
    $._jsx_attribute,
    $._jsx_element_name,
    $._jsx_child,
    $._jsx_element,
    $._jsx_attribute_name,
    $._jsx_attribute_value,
    $._jsx_identifier,
    $._lhs_expression,
    $._assignment_target,
  ],

  precedences: $ => [
    [
      'member',
      'template_call',
      'call',
      $.update_expression,
      'unary_void',
      'binary_exp',
      'binary_times',
      'binary_plus',
      'binary_shift',
      'binary_compare',
      'binary_relation',
      'binary_equality',
      'bitwise_and',
      'bitwise_xor',
      'bitwise_or',
      'logical_and',
      'logical_or',
      'ternary',
      $.sequence_expression,
      $.arrow_function,
      'arrow_no_in',
    ],
    ['assign', $.primary_expression],
    ['member', 'template_call', 'new', 'call', $.expression],
    ['declaration', 'literal'],
    [$.primary_expression, $.statement_block, 'object'],
    [$.meta_property, $.import],
    [$.import_statement, $.import],
    [$.export_statement, $.primary_expression],
    [$.lexical_declaration, $.primary_expression],
    [$._for_lexical_declaration, $.primary_expression],
  ],

  conflicts: $ => [
    [$.primary_expression, $._property_name],
    [$.primary_expression, $.await_expression],
    [$.primary_expression, $.await_expression, $._property_name],
    [$.primary_expression, $.arrow_function],
    [$.primary_expression, $.arrow_function, $._property_name],
    [$.primary_expression, $.method_definition],
    [$.primary_expression, $.rest_pattern],
    [$.primary_expression, $.pattern],
    [$.primary_expression, $._for_header],
    [$.expression, $._expression_no_in],
    // `for (var x = async of …`: an arrow function's parameter, or `of` heading a (wrong) for-of
    [$.primary_expression, $.arrow_function, $._arrow_function_no_in],
    [$.array, $.array_pattern],
    [$.object, $.object_pattern],
    [$.assignment_expression, $.pattern],
    [$.assignment_expression, $.object_assignment_pattern],
    [$.labeled_statement, $._property_name],
    [$.computed_property_name, $.array],
    [$.binary_expression, $._initializer],
    [$.class_static_block, $._property_name],
    [$.primary_expression, $.using_declaration],
    [$.yield_expression, $.rest_pattern],
    [$.yield_expression, $.pattern],
  ],

  word: $ => $.identifier,

  rules: {
    program: $ => seq(
      optional($.hash_bang_line),
      repeat($.statement),
    ),

    hash_bang_line: _ => /#!.*/,

    //
    // Export declarations
    //

    export_statement: $ => choice(
      seq(
        'export',
        choice(
          seq('*', $._from_clause, optional(choice($.import_attribute, $._import_attribute_follows))),
          seq($.namespace_export, $._from_clause, optional(choice($.import_attribute, $._import_attribute_follows))),
          seq($.export_clause, $._from_clause, optional(choice($.import_attribute, $._import_attribute_follows))),
          $.export_clause,
        ),
        $._declaration_semicolon,
      ),
      seq(
        repeat(field('decorator', $.decorator)),
        'export',
        choice(
          field('declaration', $.declaration),
          seq(
            'default',
            choice(
              field('declaration', $.declaration),
              // `export default function () {}` / `class {}` is a declaration whose name may be
              // left out (HoistableDeclaration[+Default], ClassDeclaration[+Default]): it ends at
              // its `}` like a named one, so another statement may follow on the same line.
              // Nameless, it keeps the expression kinds.
              field('value', choice($.function_expression, $.generator_function, $.class)),
              seq(
                field('value', $.expression),
                $._semicolon,
              ),
            ),
          ),
        ),
      ),
    ),

    namespace_export: $ => seq(
      '*', 'as', $._module_export_name,
    ),

    export_clause: $ => seq(
      '{',
      commaSep($.export_specifier),
      optional(','),
      '}',
    ),

    export_specifier: $ => seq(
      field('name', $._module_export_name),
      optional(seq(
        'as',
        field('alias', $._module_export_name),
      )),
    ),

    // ModuleExportName is any IdentifierName (reserved words included) or a string:
    // `export { del as delete }`, `import { super as _super } from "x"`.
    // Only the local binding of an import must be a non-reserved identifier.
    _module_export_name: $ => reserved('properties', choice(
      $.identifier,
      $.string,
      'default',
    )),

    declaration: $ => choice(
      $.function_declaration,
      $.generator_function_declaration,
      $.class_declaration,
      $.lexical_declaration,
      $.variable_declaration,
      $.using_declaration,
    ),

    //
    // Import declarations
    //

    import: _ => token('import'),

    import_statement: $ => seq(
      'import',
      choice(
        seq($.import_clause, $._from_clause),
        seq('defer', alias($._deferred_import_clause, $.import_clause), $._from_clause),
        field('source', $.string),
      ),
      optional(choice($.import_attribute, $._import_attribute_follows)),
      $._declaration_semicolon,
    ),

    // `import defer * as ns from "mod"` only allows a namespace import.
    _deferred_import_clause: $ => $.namespace_import,

    import_clause: $ => choice(
      $.namespace_import,
      $.named_imports,
      seq(
        choice($.identifier, alias('defer', $.identifier)),
        optional(seq(
          ',',
          choice(
            $.namespace_import,
            $.named_imports,
          ),
        )),
      ),
    ),

    _from_clause: $ => seq(
      'from', field('source', $.string),
    ),

    namespace_import: $ => seq(
      '*', 'as', $.identifier,
    ),

    named_imports: $ => seq(
      '{',
      commaSep($.import_specifier),
      optional(','),
      '}',
    ),

    import_specifier: $ => choice(
      field('name', $.identifier),
      seq(
        field('name', $._module_export_name),
        'as',
        field('alias', $.identifier),
      ),
    ),

    // `assert { ... }` is the earlier (ES2023-era) spelling of import attributes, still found in code.
    import_attribute: $ => seq(choice('with', 'assert'), $.object),

    //
    // Statements
    //

    statement: $ => choice(
      $.export_statement,
      $.import_statement,
      $.debugger_statement,
      $.expression_statement,
      $.declaration,
      $.statement_block,

      $.if_statement,
      $.switch_statement,
      $.for_statement,
      $.for_in_statement,
      $.while_statement,
      $.do_statement,
      $.try_statement,
      $.with_statement,

      $.break_statement,
      $.continue_statement,
      $.return_statement,
      $.throw_statement,
      $.empty_statement,
      $.labeled_statement,
    ),

    expression_statement: $ => seq(
      $._expressions,
      $._semicolon,
    ),

    variable_declaration: $ => seq(
      'var',
      commaSep1($.variable_declarator),
      $._declaration_semicolon,
    ),

    lexical_declaration: $ => seq(
      choice(
        seq(field('kind', 'let'), optional($._let_binding)),
        field('kind', 'const'),
      ),
      commaSep1($.variable_declarator),
      $._declaration_semicolon,
    ),

    // The declarations of a for statement's header (see `for_statement`).
    _for_variable_declaration: $ => seq(
      'var',
      commaSep1($.variable_declarator),
      ';',
    ),

    _for_lexical_declaration: $ => seq(
      field('kind', choice('let', 'const')),
      commaSep1($.variable_declarator),
      ';',
    ),

    using_declaration: $ => seq(
      field('kind', choice(
        'using',
        seq('await', 'using'),
      )),
      commaSep1($.variable_declarator),
      $._declaration_semicolon,
    ),

    variable_declarator: $ => seq(
      field('name', choice(
        $.identifier,
        alias('of', $.identifier),
        $._destructuring_pattern,
      )),
      optional($._initializer),
    ),

    statement_block: $ => prec.right(seq(
      '{',
      repeat($.statement),
      '}',
      optional($._automatic_semicolon),
    )),

    else_clause: $ => seq('else', $.statement),

    if_statement: $ => prec.right(seq(
      'if',
      field('condition', $.parenthesized_expression),
      field('consequence', $.statement),
      optional(field('alternative', $.else_clause)),
    )),

    switch_statement: $ => seq(
      'switch',
      field('value', $.parenthesized_expression),
      field('body', $.switch_body),
    ),

    for_statement: $ => seq(
      'for',
      '(',
      choice(
        // ECMAScript never inserts a semicolon in a for statement's header: a declaration there
        // ends at its `;`, and the head of a for-in statement (`_for_header`) takes none either.
        // With automatic semicolons, `for (let x` + line break + `of y)` was a declaration and a
        // for-in head at once up to the `of`, and an incremental reparse could keep the wrong one
        // (`for (var x` + line break + `of y)` failed outright).
        field('initializer', choice(
          alias($._for_lexical_declaration, $.lexical_declaration),
          alias($._for_variable_declaration, $.variable_declaration),
        )),
        seq(field('initializer', $._expressions), ';'),
        field('initializer', $.empty_statement),
      ),
      field('condition', choice(
        seq($._expressions, ';'),
        $.empty_statement,
      )),
      field('increment', optional($._expressions)),
      ')',
      field('body', $.statement),
    ),

    for_in_statement: $ => seq(
      'for',
      optional('await'),
      $._for_header,
      field('body', $.statement),
    ),

    _for_header: $ => seq(
      '(',
      choice(
        field('left', choice(
          $._lhs_expression,
          $.parenthesized_expression,
          $.call_expression,
        )),
        seq(
          field('kind', 'var'),
          field('left', choice(
            $.identifier,
            alias('of', $.identifier),
            $._destructuring_pattern,
          )),
          optional($._initializer_no_in),
        ),
        seq(
          field('kind', choice('let', 'const')),
          field('left', choice(
            $.identifier,
            alias('of', $.identifier),
            $._destructuring_pattern,
          )),
        ),
        // `for (using of of)` is not a declaration (ECMAScript: [lookahead ≠ using of]): `using` is
        // the left-hand side there. `await using of` declares `of`.
        seq(
          field('kind', 'using'),
          field('left', choice(
            $.identifier,
            $._destructuring_pattern,
          )),
        ),
        seq(
          field('kind', seq('await', 'using')),
          field('left', choice(
            $.identifier,
            alias('of', $.identifier),
            $._destructuring_pattern,
          )),
        ),
      ),
      // `for (x in a, b)` takes an expression, `for (x of a)` an assignment expression only.
      choice(
        seq(field('operator', 'in'), field('right', $._expressions)),
        seq(field('operator', 'of'), field('right', $.expression)),
      ),
      ')',
    ),

    while_statement: $ => seq(
      'while',
      field('condition', $.parenthesized_expression),
      field('body', $.statement),
    ),

    do_statement: $ => prec.right(seq(
      'do',
      field('body', $.statement),
      'while',
      field('condition', $.parenthesized_expression),
      optional($._semicolon),
    )),

    try_statement: $ => seq(
      'try',
      field('body', $.statement_block),
      optional(field('handler', $.catch_clause)),
      optional(field('finalizer', $.finally_clause)),
    ),

    with_statement: $ => seq(
      'with',
      field('object', $.parenthesized_expression),
      field('body', $.statement),
    ),

    break_statement: $ => seq(
      'break',
      field('label', optional(alias($.identifier, $.statement_identifier))),
      $._declaration_semicolon,
    ),

    continue_statement: $ => seq(
      'continue',
      field('label', optional(alias($.identifier, $.statement_identifier))),
      $._declaration_semicolon,
    ),

    debugger_statement: $ => seq(
      'debugger',
      $._semicolon,
    ),

    return_statement: $ => seq(
      'return',
      optional($._expressions),
      $._declaration_semicolon,
    ),

    throw_statement: $ => seq(
      'throw',
      $._expressions,
      $._semicolon,
    ),

    empty_statement: _ => ';',

    labeled_statement: $ => prec.dynamic(-1, seq(
      field('label', alias(choice($.identifier, $._reserved_identifier, 'yield'), $.statement_identifier)),
      ':',
      field('body', $.statement),
    )),

    //
    // Statement components
    //

    switch_body: $ => seq(
      '{',
      repeat(choice($.switch_case, $.switch_default)),
      '}',
    ),

    switch_case: $ => seq(
      'case',
      field('value', $._expressions),
      ':',
      // Fork change (fork.24): `body` on each statement, not on the hidden repeat (same
      // tree and node types); a query `body: (_)` then matches every statement (runtimes
      // before tree-sitter#6042 stop at the first). Same in `switch_default`.
      repeat(field('body', $.statement)),
    ),

    switch_default: $ => seq(
      'default',
      ':',
      repeat(field('body', $.statement)),
    ),

    catch_clause: $ => seq(
      'catch',
      optional(seq('(', field('parameter', choice($.identifier, $._destructuring_pattern)), ')')),
      field('body', $.statement_block),
    ),

    finally_clause: $ => seq(
      'finally',
      field('body', $.statement_block),
    ),

    parenthesized_expression: $ => seq(
      '(',
      $._expressions,
      ')',
    ),

    //
    // Expressions
    //
    _expressions: $ => choice(
      $.expression,
      $.sequence_expression,
    ),

    expression: $ => choice(
      $.primary_expression,
      $._jsx_element,
      $.assignment_expression,
      $.augmented_assignment_expression,
      $.await_expression,
      $.unary_expression,
      $.binary_expression,
      $.ternary_expression,
      $.update_expression,
      $.new_expression,
      $.yield_expression,
    ),

    primary_expression: $ => choice(
      $.subscript_expression,
      $.member_expression,
      $.parenthesized_expression,
      $._identifier,
      alias($._reserved_identifier, $.identifier),
      $.this,
      $.super,
      $.number,
      $.string,
      $.template_string,
      $.regex,
      $.true,
      $.false,
      $.null,
      $.object,
      $.array,
      $.function_expression,
      $.arrow_function,
      $.generator_function,
      $.class,
      $.meta_property,
      $.call_expression,
    ),

    yield_expression: $ => prec.right(seq(
      'yield',
      choice(
        seq('*', $.expression),
        optional($.expression),
      ))),

    object: $ => prec('object', seq(
      '{',
      commaSep(optional(choice(
        $.pair,
        $.spread_element,
        $.method_definition,
        alias(
          choice($.identifier, $._reserved_identifier),
          $.shorthand_property_identifier,
        ),
      ))),
      '}',
    )),

    object_pattern: $ => prec('object', seq(
      '{',
      commaSep(optional(choice(
        $.pair_pattern,
        $.rest_pattern,
        $.object_assignment_pattern,
        alias(
          choice($.identifier, $._reserved_identifier),
          $.shorthand_property_identifier_pattern,
        ),
      ))),
      '}',
    )),

    assignment_pattern: $ => seq(
      field('left', $.pattern),
      '=',
      field('right', $.expression),
    ),

    object_assignment_pattern: $ => seq(
      field('left', choice(
        alias(choice($._reserved_identifier, $.identifier), $.shorthand_property_identifier_pattern),
        $._destructuring_pattern,
      )),
      '=',
      field('right', $.expression),
    ),

    array: $ => seq(
      '[',
      commaSep(optional(choice(
        $.expression,
        $.spread_element,
      ))),
      ']',
    ),

    array_pattern: $ => seq(
      '[',
      commaSep(optional(choice(
        $.pattern,
        $.assignment_pattern,
      ))),
      ']',
    ),

    _jsx_element: $ => choice($.jsx_element, $.jsx_self_closing_element),

    jsx_element: $ => seq(
      field('open_tag', $.jsx_opening_element),
      repeat($._jsx_child),
      field('close_tag', $.jsx_closing_element),
    ),

    // An entity can be named, numeric (decimal), or numeric (hexadecimal). The
    // longest entity name is 29 characters long, and the HTML spec says that
    // no more will ever be added.
    html_character_reference: _ => /&(#([xX][0-9a-fA-F]{1,6}|[0-9]{1,5})|[A-Za-z]{1,30});/,

    jsx_expression: $ => seq(
      '{',
      optional(choice(
        $.expression,
        $.sequence_expression,
        $.spread_element,
      )),
      '}',
    ),

    _jsx_child: $ => choice(
      $.jsx_text,
      $.html_character_reference,
      $._jsx_element,
      $.jsx_expression,
    ),

    jsx_opening_element: $ => prec.dynamic(-1, seq(
      '<',
      optional(seq(
        field('name', $._jsx_element_name),
        repeat(field('attribute', $._jsx_attribute)),
      )),
      '>',
    )),

    jsx_identifier: _ => /[a-zA-Z_$][a-zA-Z\d_$]*-[a-zA-Z\d_$\-]*/,

    _jsx_identifier: $ => choice(
      alias($.jsx_identifier, $.identifier),
      $.identifier,
    ),

    nested_identifier: $ => prec('member', seq(
      field('object', choice($.identifier, alias($.nested_identifier, $.member_expression))),
      '.',
      field('property', reserved('properties', alias($.identifier, $.property_identifier))),
    )),

    jsx_namespace_name: $ => reserved('properties', seq(
      choice(alias($.jsx_identifier, $.identifier), $.identifier),
      ':',
      choice(alias($.jsx_identifier, $.identifier), $.identifier),
    )),

    _jsx_element_name: $ => choice(
      $._jsx_identifier,
      alias($.nested_identifier, $.member_expression),
      $.jsx_namespace_name,
    ),

    jsx_closing_element: $ => seq(
      '</',
      optional(field('name', $._jsx_element_name)),
      '>',
    ),

    jsx_self_closing_element: $ => seq(
      '<',
      field('name', $._jsx_element_name),
      repeat(field('attribute', $._jsx_attribute)),
      '/>',
    ),

    _jsx_attribute: $ => choice($.jsx_attribute, $.jsx_expression),

    // Attribute names are not identifiers in the ECMAScript sense: `<Fade in>`, `<div class="x">`.
    // The identifier tokens are referenced directly (not through the inlined `_jsx_identifier`)
    // so that the `properties` reserved-word context applies to them.
    _jsx_attribute_name: $ => reserved('properties', choice(
      alias($.jsx_identifier, $.property_identifier),
      alias($.identifier, $.property_identifier),
      $.jsx_namespace_name,
    )),

    jsx_attribute: $ => seq(
      $._jsx_attribute_name,
      optional(seq(
        '=',
        $._jsx_attribute_value,
      )),
    ),

    _jsx_string: $ => choice(
      seq(
        '"',
        repeat(choice(
          alias($.unescaped_double_jsx_string_fragment, $.string_fragment),
          alias($._unescaped_double_jsx_ampersand_fragment, $.string_fragment),
          $.html_character_reference,
        )),
        '"',
      ),
      seq(
        '\'',
        repeat(choice(
          alias($.unescaped_single_jsx_string_fragment, $.string_fragment),
          alias($._unescaped_single_jsx_ampersand_fragment, $.string_fragment),
          $.html_character_reference,
        )),
        '\'',
      ),
    ),

    // Workaround to https://github.com/tree-sitter/tree-sitter/issues/1156
    // We give names to the token() constructs containing a regexp
    // so as to obtain a node in the CST.
    //
    unescaped_double_jsx_string_fragment: _ => token.immediate(prec(1, /([^"&]|&[^#A-Za-z"])+/)),

    // same here
    unescaped_single_jsx_string_fragment: _ => token.immediate(prec(1, /([^'&]|&[^#A-Za-z'])+/)),

    _jsx_attribute_value: $ => choice(
      alias($._jsx_string, $.string),
      $.jsx_expression,
      $._jsx_element,
    ),

    class: $ => prec('literal', seq(
      repeat(field('decorator', $.decorator)),
      'class',
      field('name', optional($.identifier)),
      optional($.class_heritage),
      field('body', $.class_body),
    )),

    class_declaration: $ => prec('declaration', seq(
      repeat(field('decorator', $.decorator)),
      'class',
      field('name', $.identifier),
      optional($.class_heritage),
      field('body', $.class_body),
      optional($._automatic_semicolon),
    )),

    class_heritage: $ => seq('extends', $.expression),

    function_expression: $ => prec('literal', seq(
      optional('async'),
      'function',
      field('name', optional($.identifier)),
      $._call_signature,
      field('body', $.statement_block),
    )),

    function_declaration: $ => prec.right('declaration', seq(
      optional('async'),
      'function',
      field('name', $.identifier),
      $._call_signature,
      field('body', $.statement_block),
      optional($._automatic_semicolon),
    )),

    generator_function: $ => prec('literal', seq(
      optional('async'),
      'function',
      '*',
      field('name', optional($.identifier)),
      $._call_signature,
      field('body', $.statement_block),
    )),

    generator_function_declaration: $ => prec.right('declaration', seq(
      optional('async'),
      'function',
      '*',
      field('name', $.identifier),
      $._call_signature,
      field('body', $.statement_block),
      optional($._automatic_semicolon),
    )),

    arrow_function: $ => seq(
      arrowParameters($),
      '=>',
      choice(
        field('body', $.expression),
        // Fork change (fork.26): see `_arrow_body_end`.
        seq(field('body', $.statement_block), optional($._arrow_body_end)),
      ),
    ),

    // Override
    _call_signature: $ => field('parameters', $.formal_parameters),
    _formal_parameter: $ => choice($.pattern, $.assignment_pattern),

    optional_chain: _ => '?.',

    call_expression: $ => choice(
      prec('call', seq(
        field('function', choice($.expression, $.import)),
        field('arguments', $.arguments),
      )),
      prec('template_call', seq(
        field('function', choice($.primary_expression, $.new_expression)),
        field('arguments', $.template_string),
      )),
      prec('member', seq(
        field('function', $.primary_expression),
        field('optional_chain', $.optional_chain),
        field('arguments', $.arguments),
      )),
    ),

    new_expression: $ => prec.right('new', seq(
      'new',
      field('constructor', choice($.primary_expression, $.new_expression)),
      field('arguments', optional(prec.dynamic(1, $.arguments))),
    )),

    // `await` is a keyword in modules and async functions, an identifier only in sloppy scripts
    // outside them; where both readings parse (`await (x).y`, `await [a]`), prefer the operator.
    await_expression: $ => prec.dynamic(1, prec('unary_void', seq(
      'await',
      optional($._await_operand),
      $.expression,
    ))),

    member_expression: $ => prec('member', seq(
      field('object', choice($.expression, $.primary_expression, $.import)),
      choice('.', field('optional_chain', $.optional_chain)),
      field('property', choice(
        $.private_property_identifier,
        reserved('properties', alias($.identifier, $.property_identifier)),
      )),
    )),

    subscript_expression: $ => prec.right('member', seq(
      field('object', choice($.expression, $.primary_expression)),
      optional(field('optional_chain', $.optional_chain)),
      '[', field('index', $._expressions), ']',
    )),

    _lhs_expression: $ => choice(
      $.member_expression,
      $.subscript_expression,
      $._identifier,
      alias($._reserved_identifier, $.identifier),
      alias('yield', $.identifier),
      $._destructuring_pattern,
    ),

    // A target in a destructuring assignment may be parenthesized (`[(a)] = t`, `[...(o.b)] = t`,
    // `({ a: (o.b) } = x)`): ECMAScript's DestructuringAssignmentTarget is a LeftHandSideExpression.
    _assignment_target: $ => choice(
      $._lhs_expression,
      $.parenthesized_expression,
    ),

    // A call as the target of `=`, a compound assignment or a for-in/of head is a run-time error
    // only in a script (ECMAScript: AssignmentTargetType web-compat): `f() = 1` parses.
    assignment_expression: $ => prec.right('assign', seq(
      field('left', choice($.parenthesized_expression, $._lhs_expression, $.call_expression)),
      '=',
      field('right', $.expression),
    )),

    _augmented_assignment_lhs: $ => choice(
      $.member_expression,
      $.subscript_expression,
      alias($._reserved_identifier, $.identifier),
      $.identifier,
      $.parenthesized_expression,
      $.call_expression,
    ),

    augmented_assignment_expression: $ => prec.right('assign', seq(
      field('left', $._augmented_assignment_lhs),
      field('operator', choice('+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=', '>>=', '>>>=',
        '<<=', '**=', '&&=', '||=', '??=')),
      field('right', $.expression),
    )),

    _initializer: $ => seq(
      '=',
      field('value', $.expression),
    ),

    // Fork addition (fork.26): the initializer of `for (var x = … in o)` (Annex B.3.5) is an
    // AssignmentExpression[~In]: an `in` at its top level ends it and starts the for-in, so
    // `for (var x = y = z in q)` initializes `x` with `y = z`, and `a || b` or `a ? b : c` may stand
    // there too. These rules are the expression forms that can hold an `in` at their top level,
    // without it; trees name them as usual.
    _initializer_no_in: $ => seq(
      '=',
      field('value', $._expression_no_in),
    ),

    // `for (var x = a - 1;` and `for (var x = a - 1 in` share their start: both readings are kept
    // (see `conflicts`) until the `;` or the `in`.
    _expression_no_in: $ => choice(
      $.primary_expression,
      $._jsx_element,
      alias($._assignment_expression_no_in, $.assignment_expression),
      alias($._augmented_assignment_expression_no_in, $.augmented_assignment_expression),
      $.await_expression,
      $.unary_expression,
      alias($._binary_expression_no_in, $.binary_expression),
      alias($._ternary_expression_no_in, $.ternary_expression),
      alias($._arrow_function_no_in, $.arrow_function),
      $.update_expression,
      $.new_expression,
      $.yield_expression,
    ),

    _assignment_expression_no_in: $ => prec.right('assign', seq(
      field('left', choice($.parenthesized_expression, $._lhs_expression, $.call_expression)),
      '=',
      field('right', $._expression_no_in),
    )),

    _augmented_assignment_expression_no_in: $ => prec.right('assign', seq(
      field('left', $._augmented_assignment_lhs),
      field('operator', choice('+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=', '>>=', '>>>=',
        '<<=', '**=', '&&=', '||=', '??=')),
      field('right', $._expression_no_in),
    )),

    _ternary_expression_no_in: $ => prec.right('ternary', seq(
      field('condition', $._expression_no_in),
      alias($._ternary_qmark, '?'),
      field('consequence', $.expression),
      ':',
      field('alternative', $._expression_no_in),
    )),

    // `for (var f = x => x in q)`: a concise body is in-free too, so the `in` ends the initializer.
    // (a named precedence, ordered as `arrow_function`: TypeScript, which does not use this rule,
    // extends the precedence list)
    _arrow_function_no_in: $ => prec('arrow_no_in', seq(
      arrowParameters($),
      '=>',
      choice(
        field('body', $._expression_no_in),
        seq(field('body', $.statement_block), optional($._arrow_body_end)),
      ),
    )),

    _binary_expression_no_in: $ => choice(
      ...BINARY_OPERATORS.filter(([operator]) => operator !== 'in').map(([operator, precedence, associativity]) =>
        (associativity === 'right' ? prec.right : prec.left)(precedence, seq(
          field('left', $._expression_no_in),
          field('operator', operator),
          field('right', $._expression_no_in),
        )),
      ),
    ),

    _destructuring_pattern: $ => choice(
      $.object_pattern,
      $.array_pattern,
    ),

    spread_element: $ => seq('...', $.expression),

    ternary_expression: $ => prec.right('ternary', seq(
      field('condition', $.expression),
      alias($._ternary_qmark, '?'),
      field('consequence', $.expression),
      ':',
      field('alternative', $.expression),
    )),

    binary_expression: $ => choice(
      ...BINARY_OPERATORS.map(([operator, precedence, associativity]) =>
        (associativity === 'right' ? prec.right : prec.left)(precedence, seq(
          field('left', operator === 'in' ? choice($.expression, $.private_property_identifier) : $.expression),
          field('operator', operator),
          field('right', $.expression),
        )),
      ),
    ),

    unary_expression: $ => prec.left('unary_void', seq(
      field('operator', choice('!', '~', '-', '+', 'typeof', 'void', 'delete')),
      field('argument', $.expression),
    )),

    update_expression: $ => prec.left(choice(
      seq(
        field('argument', $.expression),
        field('operator', choice('++', '--')),
      ),
      seq(
        field('operator', choice('++', '--')),
        field('argument', $.expression),
      ),
    )),

    sequence_expression: $ => prec.right(commaSep1($.expression)),

    //
    // Primitives
    //

    string: $ => choice(
      seq(
        '"',
        repeat(choice(
          alias($.unescaped_double_string_fragment, $.string_fragment),
          $.escape_sequence,
        )),
        '"',
      ),
      seq(
        '\'',
        repeat(choice(
          alias($.unescaped_single_string_fragment, $.string_fragment),
          $.escape_sequence,
        )),
        '\'',
      ),
    ),

    // Workaround to https://github.com/tree-sitter/tree-sitter/issues/1156
    // We give names to the token() constructs containing a regexp
    // so as to obtain a node in the CST.
    //
    unescaped_double_string_fragment: _ => token.immediate(prec(1, /[^"\\\r\n]+/)),

    // same here
    unescaped_single_string_fragment: _ => token.immediate(prec(1, /[^'\\\r\n]+/)),

    escape_sequence: _ => token.immediate(seq(
      '\\',
      choice(
        /[^xu0-7]/,
        /[0-7]{1,3}/,
        /x[0-9a-fA-F]{2}/,
        /u[0-9a-fA-F]{4}/,
        /u\{[0-9a-fA-F]+\}/,
        /[\r?][\n\u2028\u2029]/,
        // A malformed `\x` / `\u` escape: allowed in tagged templates since ES2018
        // (String.raw`C:\users`), a syntax error elsewhere. A complete escape is always the
        // longer match.
        /[xu]/,
      ),
    )),

    // http://stackoverflow.com/questions/13014947/regex-to-match-a-c-style-multiline-comment/36328890#36328890
    comment: _ => token(choice(
      seq('//', /[^\r\n\u2028\u2029]*/),
      seq(
        '/*',
        /[^*]*\*+([^/*][^*]*\*+)*/,
        '/',
      ),
    )),

    template_string: $ => seq(
      '`',
      repeat(choice(
        alias($._template_chars, $.string_fragment),
        $.escape_sequence,
        $.template_substitution,
      )),
      '`',
    ),

    template_substitution: $ => seq(
      '${',
      $._expressions,
      '}',
    ),

    regex: $ => seq(
      '/',
      field('pattern', $.regex_pattern),
      token.immediate(prec(1, '/')),
      optional(field('flags', $.regex_flags)),
    ),

    regex_pattern: _ => token.immediate(prec(-1,
      repeat1(choice(
        seq(
          '[',
          repeat(choice(
            seq('\\', /./), // escaped character
            /[^\]\n\\]/, // any character besides ']' or '\n'
          )),
          ']',
        ), // square-bracket-delimited character class
        seq('\\', /./), // escaped character
        /[^/\\\[\n]/, // any character besides '[', '\', '/', '\n'
      )),
    )),

    regex_flags: _ => token.immediate(/[a-z]+/),

    number: _ => {
      const hexLiteral = seq(
        choice('0x', '0X'),
        /[\da-fA-F](_?[\da-fA-F])*/,
      );

      const decimalDigits = /\d(_?\d)*/;
      const signedInteger = seq(optional(choice('-', '+')), decimalDigits);
      const exponentPart = seq(choice('e', 'E'), signedInteger);

      const binaryLiteral = seq(choice('0b', '0B'), /[0-1](_?[0-1])*/);

      const octalLiteral = seq(choice('0o', '0O'), /[0-7](_?[0-7])*/);

      const bigintLiteral = seq(choice(hexLiteral, binaryLiteral, octalLiteral, decimalDigits), 'n');

      // A leading zero followed only by octal digits (`07`) is a legacy octal integer (Annex B):
      // no fraction or exponent, so `07.x` is a member access. With an `8` or a `9` (`08`, `019`)
      // it is a NonOctalDecimalIntegerLiteral, which takes them (`08.5`). `decimalDigits` below
      // reads the integer forms.
      const decimalIntegerLiteral = choice(
        '0',
        seq(/[1-9]/, optional(seq(optional('_'), decimalDigits))),
        /0[0-7]*[89]\d*/,
      );

      const decimalLiteral = choice(
        seq(decimalIntegerLiteral, '.', optional(decimalDigits), optional(exponentPart)),
        seq('.', decimalDigits, optional(exponentPart)),
        seq(decimalIntegerLiteral, exponentPart),
        decimalDigits,
      );

      return token(choice(
        hexLiteral,
        decimalLiteral,
        binaryLiteral,
        octalLiteral,
        bigintLiteral,
      ));
    },

    // 'undefined' is syntactically a regular identifier in JavaScript.
    // However, its main use is as the read-only global variable whose
    // value is [undefined], for which there's no literal representation
    // unlike 'null'. We gave it its own rule so it's easy to
    // highlight in text editors and other applications.
    _identifier: $ => choice(
      $.undefined,
      $.identifier,
    ),

    identifier: _ => {
      const alpha = /[^\x00-\x1F\s\p{Zs}0-9:;`"'@#.,|^&<=>+\-*/\\%?!~()\[\]{}\uFEFF\u2060\u200B\u2028\u2029]|\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/;

      const alphanumeric = /[^\x00-\x1F\s\p{Zs}:;`"'@#.,|^&<=>+\-*/\\%?!~()\[\]{}\uFEFF\u2060\u200B\u2028\u2029]|\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/;
      return token(seq(alpha, repeat(alphanumeric)));
    },

    private_property_identifier: _ => {
      const alpha = /[^\x00-\x1F\s\p{Zs}0-9:;`"'@#.,|^&<=>+\-*/\\%?!~()\[\]{}\uFEFF\u2060\u200B\u2028\u2029]|\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/;

      const alphanumeric = /[^\x00-\x1F\s\p{Zs}:;`"'@#.,|^&<=>+\-*/\\%?!~()\[\]{}\uFEFF\u2060\u200B\u2028\u2029]|\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/;
      return token(seq('#', alpha, repeat(alphanumeric)));
    },

    // `import.defer(...)` is the dynamic form of `import defer` (deferred module evaluation).
    meta_property: _ => choice(seq('new', '.', 'target'), seq('import', '.', choice('meta', 'defer'))),

    this: _ => 'this',
    super: _ => 'super',
    true: _ => 'true',
    false: _ => 'false',
    null: _ => 'null',
    undefined: _ => 'undefined',

    //
    // Expression components
    //

    arguments: $ => seq(
      '(',
      commaSep(optional(choice($.expression, $.spread_element))),
      ')',
    ),

    decorator: $ => seq(
      '@',
      choice(
        $.identifier,
        alias($.decorator_member_expression, $.member_expression),
        alias($.decorator_call_expression, $.call_expression),
        $.parenthesized_expression,
      ),
    ),

    decorator_member_expression: $ => prec('member', seq(
      field('object', choice(
        $.identifier,
        alias($.decorator_member_expression, $.member_expression),
      )),
      '.',
      field('property', reserved('properties', alias($.identifier, $.property_identifier))),
    )),

    decorator_call_expression: $ => prec('call', seq(
      field('function', choice(
        $.identifier,
        alias($.decorator_member_expression, $.member_expression),
      )),
      field('arguments', $.arguments),
    )),

    class_body: $ => seq(
      '{',
      repeat(choice(
        seq(field('member', $.method_definition), optional(';')),
        seq(field('member', $.field_definition), $._semicolon),
        field('member', $.class_static_block),
        ';',
      )),
      '}',
    ),

    field_definition: $ => seq(
      repeat(field('decorator', $.decorator)),
      optional('static'),
      optional('accessor'),
      field('property', $._property_name),
      optional(choice($._initializer, $._field_name_end)),
    ),

    formal_parameters: $ => seq(
      '(',
      optional(seq(
        commaSep1($._formal_parameter),
        optional(','),
      )),
      ')',
    ),

    class_static_block: $ => seq(
      'static',
      optional($._automatic_semicolon),
      field('body', $.statement_block),
    ),

    // This negative dynamic precedence ensures that during error recovery,
    // unfinished constructs are generally treated as literal expressions,
    // not patterns.
    pattern: $ => prec.dynamic(-1, choice(
      $._assignment_target,
      $.rest_pattern,
    )),

    rest_pattern: $ => prec.right(seq(
      '...',
      $._assignment_target,
    )),

    method_definition: $ => seq(
      repeat(field('decorator', $.decorator)),
      optional(choice(
        'static',
        alias(token(seq('static', /\s+/, 'get', /\s*\n/)), 'static get'),
      )),
      optional('async'),
      optional(choice('get', 'set', '*')),
      field('name', $._property_name),
      field('parameters', $.formal_parameters),
      field('body', $.statement_block),
    ),

    pair: $ => seq(
      field('key', $._property_name),
      ':',
      field('value', $.expression),
    ),

    pair_pattern: $ => seq(
      field('key', $._property_name),
      ':',
      field('value', choice($.pattern, $.assignment_pattern)),
    ),

    _property_name: $ => reserved('properties', choice(
      alias(
        choice($.identifier, $._reserved_identifier),
        $.property_identifier,
      ),
      $.private_property_identifier,
      $.string,
      $.number,
      $.computed_property_name,
      alias($._property_name_follows, $.property_identifier),
    )),

    computed_property_name: $ => seq(
      '[',
      $.expression,
      ']',
    ),

    _reserved_identifier: _ => choice(
      'get',
      'set',
      'async',
      'await',
      'static',
      'export',
      'let',
      'accessor',
      'using',
    ),

    _semicolon: $ => choice($._automatic_semicolon, ';'),

    // The end of an import, an export clause, a declaration or a `return` / `break` / `continue`:
    // when no expression ends there (`import a from "a"`, `var x`, `return`), a line starting with
    // `(`, `[`, a template, a regex, `<` or a sign is the next statement.
    _declaration_semicolon: $ => choice($._automatic_semicolon, $._automatic_semicolon_before_bracket, ';'),
  },
});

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
 *
 * @param {Rule} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

/**
 * The parameters of an arrow function, up to the `=>`.
 *
 * @param {GrammarSymbols<string>} $
 *
 * @returns {ChoiceRule}
 */
function arrowParameters($) {
  return choice(
    seq(
      optional('async'),
      choice(
        field('parameter', choice(
          alias($._reserved_identifier, $.identifier),
          alias('yield', $.identifier),
          $.identifier,
        )),
        $._call_signature,
      ),
    ),
    // After `async` at the start of a for statement's header, `of` is read as the keyword (it
    // may continue a for-of head); `for (async of => 1;;)` is an arrow function, as a for-of
    // head never starts with `async of`.
    seq('async', field('parameter', alias('of', $.identifier))),
  );
}
