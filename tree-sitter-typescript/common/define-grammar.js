const JavaScript = require('tree-sitter-javascript/grammar');

module.exports = function defineGrammar(dialect) {
  return grammar(JavaScript, {
    name: dialect,

    // Fork change (fork.14): in the typescript dialect, which has no JSX, the
    // JSX text token is hidden (`_jsx_text`, same slot for the scanner). No
    // reachable rule used it, so it was a visible named symbol with no
    // node-types entry; the scanner never produces it there.
    externals: ($, previous) => previous.map((token) =>
      dialect === 'typescript' && token.name === 'jsx_text' ? $._jsx_text : token,
    ).concat([
      $._function_signature_automatic_semicolon,
      $.__error_recovery,
      // Only produced before a second `<` that opens a generic function type
      // (`f<<T>(x: T) => T>()`), which the lexer would otherwise read as `<<`.
      '<',
      // The line break between two members of an object type or an interface. Unlike a
      // statement's semicolon it is never inserted before the closing brace, where the separator
      // is optional, so `{ a }` stays open to the object pattern reading: `({ a }) => T`.
      $._type_member_automatic_semicolon,
      // Zero-width: a line break after a `>` comparison operator (see `binary_expression`).
      $._comparison_line_break,
    ]),

    supertypes: ($, previous) => previous.concat([
      $.type,
      $.primary_type,
    ]),

    precedences: ($, previous) => previous.concat([
      [
        'call',
        'instantiation',
        'unary',
        $.await_expression,
        'binary_relation',
        $.arrow_function,
      ],
      [
        'extends',
        'instantiation',
      ],
      ['new_arguments', 'typed_call', 'new_type_arguments', 'instantiation', 'new'],
      [
        $.readonly_type,
        $._leading_intersection_type,
        $.intersection_type,
        $._leading_union_type,
        $.union_type,
        $.conditional_type,
        $._leading_conditional_type,
        $.function_type,
        $.constructor_type,
        'binary_relation',
        $.type_predicate,
        $.type,
      ],
      [$.mapped_type_clause, $.primary_expression],
      [$.accessibility_modifier, $.primary_expression],
      ['unary_void', $.expression],
      [$.extends_clause, $.primary_expression],
      ['unary', 'assign'],
      ['declaration', $.expression],
      [$.predefined_type, $.unary_expression],
      [$._unprefixed_type, $.flow_maybe_type],
      [$.tuple_type, $.array_type, $.pattern, $._unprefixed_type],
      [$.readonly_type, $.pattern],
      [$.readonly_type, $.primary_expression],
      [$.type_query, $.subscript_expression, $.expression],
      [$.type_query, $._type_query_subscript_expression],
      [$.nested_type_identifier, $.generic_type, $.primary_type, $.lookup_type, $.index_type_query, $._unprefixed_type],
      [$.as_expression, $.satisfies_expression, $.primary_type],
      [$._type_query_member_expression, $.member_expression],
      [$.member_expression, $._type_query_member_expression_in_type_annotation],
      [$._type_query_member_expression, $.primary_expression],
      [$._type_query_subscript_expression, $.subscript_expression],
      [$._type_query_subscript_expression, $.primary_expression],
      [$._type_query_call_expression, $.primary_expression],
      [$._type_query_instantiation_expression, $.primary_expression],
      [$.type_query, $.primary_expression],
      [$.override_modifier, $.primary_expression],
      [$.decorator_call_expression, $.decorator],
      [$.literal_type, $.pattern],
      [$.new_expression, $.primary_expression],
      [$.meta_property, $.primary_expression],
      [$.construct_signature, $._property_name],
    ]),

    conflicts: ($, previous) => previous.concat([
      // `f<typeof import('m')>()` / `f<import('m').T>()`: `import(...)` is reachable both as a
      // call and as a type query; keep both readings (GLR) until `>` decides. These two pairs
      // used to be ordered statically in `precedences`, which dropped the type reading.
      [$.call_expression, $._type_query_call_expression],
      [$.call_expression, $._type_query_call_expression_in_type_annotation],
      [$.expression, $.call_expression, $._typed_template_call, $.instantiation_expression],
      [$.predefined_type, $.pattern],
      [$.primary_expression, $.pattern, $.predefined_type],
      [$.primary_expression, $._type_query_keyword_identifier],

      // This appears to be necessary to parse a parenthesized class expression
      [$.class],

      [$.nested_identifier, $.nested_type_identifier, $.primary_expression],
      [$.nested_identifier, $.nested_type_identifier],

      [$._call_signature, $.function_type],
      [$._call_signature, $.constructor_type],

      [$.primary_expression, $._parameter_name],
      [$.primary_expression, $._parameter_name, $.primary_type],
      [$.primary_expression, $.literal_type],
      [$.primary_expression, $.literal_type, $.rest_pattern],
      [$.primary_expression, $.predefined_type, $.rest_pattern],
      [$.primary_expression, $.primary_type],
      [$.primary_expression, $.generic_type],
      [$.primary_expression, $.predefined_type],
      [$.primary_expression, $.pattern, $.primary_type],
      [$._parameter_name, $.primary_type],
      [$.pattern, $.primary_type],

      [$.optional_tuple_parameter, $.primary_type],
      [$.optional_tuple_parameter, $.predefined_type],
      [$.rest_pattern, $.primary_type, $.primary_expression],

      [$.object, $.object_type],
      [$.object, $.object_pattern, $.object_type],
      [$.object, $.object_pattern, $._property_name],
      [$.object_pattern, $.object_type],
      [$.object_pattern, $.object_type],

      [$.array, $.tuple_type],
      [$.array, $.array_pattern, $.tuple_type],
      [$.array_pattern, $.tuple_type],
      // `[x as T` is an array element or a destructuring target until `=` (fork.30).
      [$.expression, $._assertion_target],

      [$.template_literal_type, $.template_string],
    ]).concat(
      dialect === 'typescript' ? [
        [$.primary_type, $.type_parameter],
      ] : [
        [$.jsx_opening_element, $.type_parameter],
        [$.jsx_namespace_name, $.primary_type],
      ],
    ),

    inline: ($, previous) => previous
      .filter((rule) => ![
        '_formal_parameter',
        '_call_signature',
      ].includes(rule.name))
      .concat([
        $._type_identifier,
        $._jsx_start_opening_element,
        $._union_member_type,
      ]),

    rules: {
      public_field_definition: $ => seq(
        repeat(field('decorator', $.decorator)),
        optional(choice(
          seq('declare', optional($.accessibility_modifier)),
          seq($.accessibility_modifier, optional('declare')),
        )),
        // tsc's order: `static` or `abstract`, then `override`, then `readonly` or `accessor`
        // (`abstract override x: T`).
        choice(
          seq(
            optional(choice('static', 'abstract')),
            optional($.override_modifier),
            optional(choice('readonly', 'accessor')),
          ),
          seq(optional('readonly'), optional('abstract')),
        ),
        field('name', $._property_name),
        optional(choice('?', '!')),
        field('type', optional($.type_annotation)),
        optional($._initializer),
      ),

      // override original catch_clause, add optional type annotation
      catch_clause: $ => seq(
        'catch',
        optional(
          seq(
            '(',
            field(
              'parameter',
              choice($.identifier, $._destructuring_pattern),
            ),
            optional(
              // only types that resolve to 'any' or 'unknown' are supported
              // by the language but it's simpler to accept any type here.
              field('type', $.type_annotation),
            ),
            ')',
          ),
        ),
        field('body', $.statement_block),
      ),

      call_expression: $ => choice(
        prec('call', seq(
          field('function', choice($.expression, $.import)),
          field('arguments', $.arguments),
        )),
        // Type arguments attach to a left-hand-side expression only (TS parseCallExpressionRest):
        // `await f<T>(x)`, `!f<T>(x)`, `a + f<T>(x)` call `f`, never the operator expression.
        prec.dynamic(2, prec('typed_call', seq(
          field('function', choice($.primary_expression, $.new_expression)),
          field('type_arguments', $.type_arguments),
          field('arguments', $.arguments),
        ))),
        prec('template_call', seq(
          field('function', choice($.primary_expression, $.new_expression)),
          field('arguments', $.template_string),
        )),
        $._typed_template_call,
        // `f<T>?.()`: an optional call of an instantiation expression (tsc CallChain). As for the
        // object of a member or subscript expression, any expression may be the function, so that
        // `f<T>?.()`, `f<T>?.p` and `f<T>?.[0]` share the reading of `f<T>` before the `?.`.
        prec('member', seq(
          field('function', choice($.primary_expression, $.expression)),
          alias($.optional_chain, '?.'),
          field('type_arguments', optional($.type_arguments)),
          field('arguments', $.arguments),
        )),
      ),

      // A tagged template with type arguments: sql<Row>`...`, styled.div<Props>`...`.
      // Dynamic precedence prefers it over the comparison reading `(a < b) > tpl`,
      // while an ordinary generic call still outranks it.
      _typed_template_call: $ => prec.dynamic(1, prec('typed_call', seq(
        field('function', choice($.primary_expression, $.new_expression)),
        field('type_arguments', $.type_arguments),
        field('arguments', $.template_string),
      ))),

      // `new C<T>(a)`: the type arguments and arguments belong to `new`, never to a call or an
      // instantiation of `C` (tsc parses the constructor as a member expression).
      new_expression: $ => choice(
        prec.right('new', seq(
          'new',
          field('constructor', $.primary_expression),
        )),
        prec.right('new_type_arguments', seq(
          'new',
          field('constructor', $.primary_expression),
          field('type_arguments', $.type_arguments),
        )),
        prec.right('new_arguments', seq(
          'new',
          field('constructor', $.primary_expression),
          field('type_arguments', optional($.type_arguments)),
          field('arguments', $.arguments),
        )),
      ),

      // As in the JavaScript grammar (fork.21 there), a call may be the target of `=`
      // (`f() = 1`): tsc parses it and reports the target only when checking.
      assignment_expression: $ => prec.right('assign', seq(
        field('left', choice($.parenthesized_expression, $._lhs_expression, $.call_expression)),
        '=',
        field('right', $.expression),
      )),

      _augmented_assignment_lhs: ($, previous) => choice(previous, $.non_null_expression),

      _lhs_expression: ($, previous) => choice(previous, $.non_null_expression),

      // Fork change (fork.30): a destructuring target may carry a type assertion
      // (`[, x as T] = f()`, `({ a: o.b satisfies U } = g())`, `[...r as T[]] = a`, and in
      // typescript `[<T>x] = h()`): tsc parses the left side as an array or object literal and
      // its checkReferenceExpression looks through assertions, as for `(x as T) = 1`. Never
      // before a default: `[x as T = 1]` is a syntax error in tsc, so `assignment_pattern`
      // keeps `pattern` alone.
      _assertion_target: $ => choice(
        $.as_expression,
        $.satisfies_expression,
        ...(dialect === 'typescript' ? [$.type_assertion] : []),
      ),

      array_pattern: $ => seq(
        '[',
        commaSep(optional(choice(
          $.pattern,
          $.assignment_pattern,
          $._assertion_target,
        ))),
        ']',
      ),

      pair_pattern: $ => seq(
        field('key', $._property_name),
        ':',
        field('value', choice($.pattern, $.assignment_pattern, $._assertion_target)),
      ),

      rest_pattern: $ => prec.right(seq(
        '...',
        choice($._assignment_target, $._assertion_target),
      )),

      primary_expression: ($, previous) => choice(
        previous,
        $.non_null_expression,
      ),

      // If the dialect is regular typescript, we exclude JSX expressions and
      // include type assertions. If the dialect is TSX, we do the opposite.
      expression: ($, previous) => {
        const choices = [
          $.as_expression,
          $.satisfies_expression,
          $.instantiation_expression,
          $.internal_module,
        ];

        if (dialect === 'typescript') {
          choices.push($.type_assertion);
          choices.push(...previous.members.filter((member) =>
            member.name !== '_jsx_element',
          ));
        } else if (dialect === 'tsx') {
          choices.push(...previous.members);
        } else {
          throw new Error(`Unknown dialect ${dialect}`);
        }

        return choice(...choices);
      },

      // See `externals`: JSX text is `_jsx_text` in the typescript dialect.
      _jsx_child: ($, previous) => dialect === 'typescript' ?
        choice(...previous.members.map((member) =>
          member.name === 'jsx_text' ? $._jsx_text : member,
        )) :
        previous,

      _jsx_start_opening_element: $ => seq(
        '<',
        optional(
          seq(
            choice(
              field('name', choice(
                $._jsx_identifier,
                $.jsx_namespace_name,
              )),
              seq(
                field('name', choice(
                  $.identifier,
                  alias($.nested_identifier, $.member_expression),
                )),
                field('type_arguments', optional($.type_arguments)),
              ),
            ),
            repeat(field('attribute', $._jsx_attribute)),
          ),
        ),
      ),

      // This rule is only referenced by expression when the dialect is 'tsx'
      jsx_opening_element: $ => prec.dynamic(-1, seq(
        $._jsx_start_opening_element,
        '>',
      )),

      // tsx only. See jsx_opening_element.
      jsx_self_closing_element: $ => prec.dynamic(-1, seq(
        $._jsx_start_opening_element,
        '/>',
      )),

      // `default` in an import/export specifier or `export * as default` is an `identifier`,
      // as in upstream tree-sitter-typescript (whose base grammar had no reserved words).
      // Reserved words are accepted as names (`export { del as delete }`).
      _module_export_name: $ => reserved('properties', choice(
        $.identifier,
        alias('default', $.identifier),
        $.string,
      )),

      // Same as the base rule, except that in `for (await using x of xs)` only `using` is the
      // `kind` (`await` is a plain token, as in `for await`), so `kind` stays a single node as in
      // upstream tree-sitter-typescript.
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
              alias('as', $.identifier),
              $._destructuring_pattern,
            )),
            optional($._initializer),
          ),
          seq(
            field('kind', choice('let', 'const')),
            field('left', choice(
              $.identifier,
              alias('of', $.identifier),
              alias('as', $.identifier),
              $._destructuring_pattern,
            )),
          ),
          // `for (using of of)` is not a declaration (ECMAScript: [lookahead ≠ using of]; tsc:
          // nextTokenIsBindingIdentifierOrStartOfDestructuringOnSameLineDisallowOf): `using` is the
          // left-hand side there. `await using of` declares `of`.
          seq(
            field('kind', 'using'),
            field('left', choice(
              $.identifier,
              alias('as', $.identifier),
              $._destructuring_pattern,
            )),
          ),
          seq(
            'await',
            field('kind', 'using'),
            field('left', choice(
              $.identifier,
              alias('of', $.identifier),
              alias('as', $.identifier),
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

      export_specifier: ($, previous) => choice(
        seq(
          optional(choice('type', 'typeof')),
          previous,
        ),
        // `export { a, type }`, `export { type as t }`: `type` is the exported name.
        seq(
          field('name', alias('type', $.identifier)),
          optional(seq('as', field('alias', $._module_export_name))),
        ),
        // ... and `export { type as }`, `export { type as as t }`: a type-only export of `as`.
        seq(
          'type',
          field('name', alias('as', $.identifier)),
          optional(seq('as', field('alias', $._module_export_name))),
        ),
      ),

      _import_identifier: $ => choice($.identifier, alias('type', $.identifier)),

      import_specifier: $ => seq(
        optional(choice('type', 'typeof')),
        choice(
          field('name', $._import_identifier),
          seq(
            field('name', choice($._module_export_name, alias('type', $.identifier))),
            'as',
            field('alias', $._import_identifier),
          ),
        ),
      ),

      import_attribute: $ => seq(choice('with', 'assert'), $.object),

      import_clause: $ => choice(
        $.namespace_import,
        $.named_imports,
        seq(
          choice($._import_identifier, alias('defer', $.identifier)),
          optional(seq(
            ',',
            choice(
              $.namespace_import,
              $.named_imports,
            ),
          )),
        ),
      ),

      import_statement: $ => seq(
        'import',
        optional(choice('type', 'typeof')),
        choice(
          seq($.import_clause, $._from_clause),
          seq('defer', alias($._deferred_import_clause, $.import_clause), $._from_clause),
          $.import_require_clause,
          field('source', $.string),
        ),
        // As in the JavaScript grammar: `with` attributes may start on the next line (tsc too;
        // `assert` may not, as in tsc).
        optional(choice($.import_attribute, $._import_attribute_follows)),
        // As in the JavaScript grammar: no expression ends an import, so a line starting with a
        // template, a regex or a sign is the next statement.
        $._declaration_semicolon,
      ),

      export_statement: ($, previous) => choice(
        previous,
        seq(
          'export',
          'type',
          $.export_clause,
          optional($._from_clause),
          $._declaration_semicolon,
        ),
        seq(
          'export',
          'type',
          choice('*', $.namespace_export),
          $._from_clause,
          $._declaration_semicolon,
        ),
        seq('export', '=', $.expression, $._semicolon),
        seq('export', 'as', 'namespace', $.identifier, $._semicolon),
        // `export default function (a: string): T;` -- an anonymous default-export overload or
        // ambient declaration (`.d.ts`); a named one is a `function_signature`.
        seq('export', 'default', field('declaration', $.default_function_signature)),
      ),

      // Like a member access, `!` applies to a primary expression before `new` takes its
      // constructor: `new a.b!.C()` constructs `a.b!.C` (tsc parseMemberExpressionRest).
      non_null_expression: $ => prec.left('member', seq(
        choice($.expression, $.primary_expression), '!',
      )),

      variable_declarator: $ => choice(
        seq(
          field('name', choice($.identifier, alias('as', $.identifier), $._destructuring_pattern)),
          field('type', optional($.type_annotation)),
          optional($._initializer),
        ),
        prec('declaration', seq(
          field('name', $.identifier),
          '!',
          field('type', $.type_annotation),
        )),
      ),

      method_signature: $ => seq(
        optional($.accessibility_modifier),
        optional('static'),
        optional($.override_modifier),
        optional('readonly'),
        optional('async'),
        optional(choice('get', 'set', '*')),
        field('name', $._property_name),
        optional('?'),
        $._call_signature,
      ),

      abstract_method_signature: $ => seq(
        optional($.accessibility_modifier),
        'abstract',
        optional($.override_modifier),
        optional(choice('get', 'set', '*')),
        field('name', $._property_name),
        optional('?'),
        $._call_signature,
      ),

      parenthesized_expression: $ => seq(
        '(',
        choice(
          seq($.expression, field('type', optional($.type_annotation))),
          $.sequence_expression,
        ),
        ')',
      ),

      _formal_parameter: $ => choice(
        $.required_parameter,
        $.optional_parameter,
      ),

      function_signature: $ => seq(
        optional('async'),
        'function',
        field('name', $.identifier),
        $._call_signature,
        choice($._semicolon, $._function_signature_automatic_semicolon),
      ),

      default_function_signature: $ => seq(
        optional('async'),
        'function',
        $._call_signature,
        choice($._semicolon, $._function_signature_automatic_semicolon),
      ),

      decorator: $ => seq(
        '@',
        choice(
          $.identifier,
          alias($.decorator_member_expression, $.member_expression),
          alias($.decorator_call_expression, $.call_expression),
          alias($.decorator_parenthesized_expression, $.parenthesized_expression),
        ),
      ),

      decorator_call_expression: $ => prec('call', seq(
        field('function', choice(
          $.identifier,
          alias($.decorator_member_expression, $.member_expression),
        )),
        optional(field('type_arguments', $.type_arguments)),
        field('arguments', $.arguments),
      )),

      // The leading name may be a reserved word (`@(super.decorate)`), as before the base grammar
      // reserved `super`/`this`; `identifier` stays its node kind.
      decorator_parenthesized_expression: $ => seq(
        '(',
        reserved('properties', choice(
          $.identifier,
          alias($.decorator_member_expression, $.member_expression),
          alias($.decorator_call_expression, $.call_expression),
        )),
        ')',
      ),

      class_body: $ => seq(
        '{',
        repeat(choice(
          seq(
            repeat(field('decorator', $.decorator)),
            $.method_definition,
            optional($._semicolon),
          ),
          // As it happens for functions, the semicolon insertion should not
          // happen if a block follows the closing paren, because then it's a
          // *definition*, not a declaration. Example:
          //     public foo()
          //     { <--- this brace made the method signature become a definition
          //     }
          // The same rule applies for functions and that's why we use
          // "_function_signature_automatic_semicolon".
          seq($.method_signature, choice($._function_signature_automatic_semicolon, ',')),
          $.class_static_block,
          seq(
            choice(
              $.abstract_method_signature,
              $.index_signature,
              $.method_signature,
              $.public_field_definition,
            ),
            choice($._semicolon, ','),
          ),
          ';',
        )),
        '}',
      ),

      method_definition: $ => prec.left(seq(
        optional($.accessibility_modifier),
        optional('static'),
        optional($.override_modifier),
        optional('readonly'),
        optional('async'),
        optional(choice('get', 'set', '*')),
        field('name', $._property_name),
        optional('?'),
        $._call_signature,
        field('body', $.statement_block),
      )),

      declaration: ($, previous) => choice(
        previous,
        $.function_signature,
        $.abstract_class_declaration,
        $.module,
        prec('declaration', $.internal_module),
        $.type_alias_declaration,
        $.enum_declaration,
        $.interface_declaration,
        $.import_alias,
        $.ambient_declaration,
      ),

      type_assertion: $ => prec.left('unary', seq(
        $.type_arguments,
        $.expression,
      )),

      as_expression: $ => prec.left('binary_relation', seq(
        $.expression,
        'as',
        choice('const', $.type),
      )),

      satisfies_expression: $ => prec.left('binary_relation', seq(
        $.expression,
        'satisfies',
        $.type,
      )),

      // `f<T>`, `a.b<T>`, `new C()<T>`: type arguments follow a left-hand-side expression (tsc
      // parseMemberExpressionRest), so `a + f<T>` instantiates `f`, never the sum. An expression
      // after the `>` on the same line makes a comparison instead (`a < b > -c`, `a < b > [c]`;
      // tsc canFollowTypeArgumentsInExpression); after a line break, see `binary_expression`.
      instantiation_expression: $ => prec.dynamic(-1, prec('instantiation', seq(
        choice($.primary_expression, $.new_expression),
        field('type_arguments', $.type_arguments),
      ))),

      // `a < b >` + line break + an expression: tsc reads type arguments there (`f<T>`, then the
      // next statement), so this comparison yields to an instantiation expression. The scanner
      // marks the line break after the `>` with the zero-width `_comparison_line_break`.
      binary_expression: ($, previous) => choice(
        previous,
        prec.dynamic(-2, prec.left('binary_relation', seq(
          field('left', $.expression),
          field('operator', '>'),
          $._comparison_line_break,
          field('right', $.expression),
        ))),
      ),

      class_heritage: $ => choice(
        seq($.extends_clause, optional($.implements_clause)),
        $.implements_clause,
      ),

      import_require_clause: $ => seq(
        choice($.identifier, alias('defer', $.identifier)),
        '=',
        'require',
        '(',
        field('source', $.string),
        ')',
      ),

      extends_clause: $ => seq(
        'extends',
        commaSep1($._extends_clause_single),
      ),

      _extends_clause_single: $ => prec('extends', seq(
        field('value', $.expression),
        field('type_arguments', optional($.type_arguments)),
      )),

      implements_clause: $ => seq(
        'implements',
        commaSep1($.type),
      ),

      ambient_declaration: $ => choice(
        seq(
          'declare',
          choice(
            $.declaration,
            seq('module', '.', alias($.identifier, $.property_identifier), ':', $.type, $._semicolon),
          ),
        ),
        prec(1, seq('declare', 'global', $.statement_block)),
        // `global { ... }` augmentation inside an ambient module (`declare module "m" { global { } }`).
        seq('global', $.statement_block),
      ),

      class: $ => prec('literal', seq(
        repeat(field('decorator', $.decorator)),
        'class',
        field('name', optional($._type_identifier)),
        field('type_parameters', optional($.type_parameters)),
        optional($.class_heritage),
        field('body', $.class_body),
      )),

      abstract_class_declaration: $ => prec('declaration', seq(
        repeat(field('decorator', $.decorator)),
        'abstract',
        'class',
        field('name', $._type_identifier),
        field('type_parameters', optional($.type_parameters)),
        optional($.class_heritage),
        field('body', $.class_body),
      )),

      class_declaration: $ => prec.left('declaration', seq(
        repeat(field('decorator', $.decorator)),
        'class',
        field('name', $._type_identifier),
        field('type_parameters', optional($.type_parameters)),
        optional($.class_heritage),
        field('body', $.class_body),
        optional($._automatic_semicolon),
      )),

      module: $ => seq(
        'module',
        $._module,
      ),

      internal_module: $ => seq(
        'namespace',
        $._module,
      ),

      _module: $ => prec.right(seq(
        field('name', choice($.string, $.identifier, $.nested_identifier)),
        // On .d.ts files "declare module foo" desugars to "declare module foo {}", hence why the
        // body is optional; without it, a `;` belongs to the declaration (`declare module "m";`).
        // As in tsc, the body may start on the next line.
        optional(choice(field('body', $.statement_block), ';')),
      )),

      import_alias: $ => seq(
        'import',
        choice($.identifier, alias('defer', $.identifier)),
        '=',
        choice($.identifier, $.nested_identifier),
        $._semicolon,
      ),

      // A qualified name takes every dot (tsc parseEntityName): `x as A.B.C` is never `(x as A.B).C`.
      nested_identifier: ($, previous) => prec.dynamic(1, previous),

      nested_type_identifier: $ => prec('member', seq(
        field('module', choice($.identifier, $.nested_identifier)),
        '.',
        field('name', reserved('properties', $._type_identifier)),
      )),

      interface_declaration: $ => seq(
        'interface',
        field('name', $._type_identifier),
        field('type_parameters', optional($.type_parameters)),
        optional($.extends_type_clause),
        field('body', alias($.object_type, $.interface_body)),
      ),

      // Heritage names are parsed like tsc: `interface A extends this.B {}` is a type error
      // (TS2499), not a syntax error. `identifier` is referenced directly (not through the
      // inlined `_type_identifier`) so that the reserved-word context applies to it.
      extends_type_clause: $ => seq(
        'extends',
        commaSep1(field('type', reserved('properties', choice(
          alias($.identifier, $.type_identifier),
          $.nested_type_identifier,
          $.generic_type,
        )))),
      ),

      enum_declaration: $ => seq(
        optional('const'),
        'enum',
        field('name', $.identifier),
        field('body', $.enum_body),
      ),

      enum_body: $ => seq(
        '{',
        optional(seq(
          sepBy1(',', choice(
            field('name', $._property_name),
            $.enum_assignment,
          )),
          optional(','),
        )),
        '}',
      ),

      enum_assignment: $ => seq(
        field('name', $._property_name),
        $._initializer,
      ),

      type_alias_declaration: $ => seq(
        'type',
        field('name', $._type_identifier),
        field('type_parameters', optional($.type_parameters)),
        '=',
        field('value', $.type),
        $._semicolon,
      ),

      accessibility_modifier: _ => choice(
        'public',
        'private',
        'protected',
      ),

      override_modifier: _ => 'override',

      required_parameter: $ => seq(
        $._parameter_name,
        field('type', optional($.type_annotation)),
        optional($._initializer),
      ),

      optional_parameter: $ => seq(
        $._parameter_name,
        '?',
        field('type', optional($.type_annotation)),
        optional($._initializer),
      ),

      _parameter_name: $ => seq(
        repeat(field('decorator', $.decorator)),
        optional($.accessibility_modifier),
        optional($.override_modifier),
        optional('readonly'),
        field('pattern', choice($.pattern, $.this)),
      ),

      omitting_type_annotation: $ => seq('-?:', $.type),
      adding_type_annotation: $ => seq('+?:', $.type),
      // `[K in T]? : V` -- tsc allows whitespace between `?` and `:`; still one `?:` token.
      // `[K in T]? : V` -- tsc allows whitespace between `?` and `:`.
      opting_type_annotation: $ => seq(choice('?:', seq('?', ':')), $.type),
      type_annotation: $ => seq(
        ':',
        $.type,
      ),

      // Oh boy
      // The issue is these special type queries need a lower relative precedence than the normal ones,
      // since these are used in type annotations whereas the other ones are used where `typeof` is
      // required beforehand. This allows for parsing of annotations such as
      // foo: import('x').y.z;
      // but was a nightmare to get working.
      _type_query_member_expression_in_type_annotation: $ => seq(
        field('object', choice(
          $.import,
          alias($._type_query_member_expression_in_type_annotation, $.member_expression),
          alias($._type_query_call_expression_in_type_annotation, $.call_expression),
        )),
        '.',
        field('property', choice(
          $.private_property_identifier,
          reserved('properties', alias($.identifier, $.property_identifier)),
        )),
      ),
      _type_query_call_expression_in_type_annotation: $ => seq(
        field('function', choice(
          $.import,
          alias($._type_query_member_expression_in_type_annotation, $.member_expression),
        )),
        field('arguments', $.arguments),
      ),

      asserts: $ => seq(
        'asserts',
        choice($.type_predicate, $.identifier, $.this),
      ),

      asserts_annotation: $ => seq(
        seq(':', $.asserts),
      ),

      // A `|` or `&` may lead a whole type only, as in tsc (parseUnionOrIntersectionType):
      // `type T = | A | B`, `& A & B`, `| A extends B ? C : D`, and `A | & B` (an intersection
      // as a member of a union). The operands of `|` and `&` and the checked type of a
      // conditional type start without one, so `a < b ||` + line break + `c > (d)` is no call
      // with the type argument `b | (| c)`: tsc lexes `||` (and `&&`) as one token.
      type: $ => choice(
        $._unprefixed_type,
        alias($._leading_union_type, $.union_type),
        alias($._leading_intersection_type, $.intersection_type),
        alias($._leading_conditional_type, $.conditional_type),
      ),

      _unprefixed_type: $ => choice(
        $.primary_type,
        $.function_type,
        $.readonly_type,
        $.constructor_type,
        $.infer_type,
        prec(-1, alias($._type_query_member_expression_in_type_annotation, $.member_expression)),
        prec(-1, alias($._type_query_call_expression_in_type_annotation, $.call_expression)),
      ),

      // A member name may be a type keyword: `[string: string, radix?: number]`.
      tuple_parameter: $ => seq(
        field('name', choice($.identifier, alias($._reserved_identifier, $.identifier), $.rest_pattern)),
        field('type', $.type_annotation),
      ),

      optional_tuple_parameter: $ => seq(
        field('name', choice($.identifier, alias($._reserved_identifier, $.identifier))),
        '?',
        field('type', $.type_annotation),
      ),

      optional_type: $ => seq($.type, '?'),
      rest_type: $ => seq('...', $.type),

      _tuple_type_member: $ => choice(
        alias($.tuple_parameter, $.required_parameter),
        alias($.optional_tuple_parameter, $.optional_parameter),
        $.optional_type,
        $.rest_type,
        $.type,
      ),

      constructor_type: $ => prec.left(seq(
        optional('abstract'),
        'new',
        field('type_parameters', optional($.type_parameters)),
        field('parameters', $.formal_parameters),
        '=>',
        field('type', $.type),
      )),

      primary_type: $ => choice(
        $.parenthesized_type,
        $.predefined_type,
        $._type_identifier,
        $.nested_type_identifier,
        $.generic_type,
        $.object_type,
        $.array_type,
        $.tuple_type,
        $.flow_maybe_type,
        $.type_query,
        $.index_type_query,
        alias($.this, $.this_type),
        $.existential_type,
        $.literal_type,
        $.lookup_type,
        $.conditional_type,
        $.template_literal_type,
        $.intersection_type,
        $.union_type,
        'const',
      ),

      template_type: $ => seq('${', choice($.primary_type, $.infer_type), '}'),

      template_literal_type: $ => seq(
        '`',
        repeat(choice(
          alias($._template_chars, $.string_fragment),
          // `\r\n${number}`
          $.escape_sequence,
          $.template_type,
        )),
        '`',
      ),

      infer_type: $ => prec.right(seq(
        'infer',
        $._type_identifier,
        optional(seq(
          'extends',
          $.type,
        )),
      )),

      conditional_type: $ => prec.right(seq(
        field('left', $._unprefixed_type),
        'extends',
        field('right', $.type),
        '?',
        field('consequence', $.type),
        ':',
        field('alternative', $.type),
      )),

      _leading_conditional_type: $ => prec.right(seq(
        field('left', choice(
          alias($._leading_union_type, $.union_type),
          alias($._leading_intersection_type, $.intersection_type),
        )),
        'extends',
        field('right', $.type),
        '?',
        field('consequence', $.type),
        ':',
        field('alternative', $.type),
      )),

      generic_type: $ => prec('call', seq(
        field('name', choice(
          $._type_identifier,
          $.nested_type_identifier,
          // `import("./mod").Name<T>`
          alias($._type_query_member_expression_in_type_annotation, $.member_expression),
        )),
        field('type_arguments', $.type_arguments),
      )),

      type_predicate: $ => seq(
        field('name', choice(
          $.identifier,
          $.this,
          // Sometimes tree-sitter contextual lexing is not good enough to know
          // that 'object' in ':object is foo' is really an identifier and not
          // a predefined_type, so we must explicitely list all possibilities.
          // TODO: should we use '_reserved_identifier'? Should all the element in
          // 'predefined_type' be added to '_reserved_identifier'?
          alias($.predefined_type, $.identifier),
        )),
        'is',
        field('type', $.type),
      ),

      type_predicate_annotation: $ => seq(
        seq(':', $.type_predicate),
      ),

      // Type query expressions are more restrictive than regular expressions
      _type_query_member_expression: $ => seq(
        field('object', choice(
          $.identifier,
          alias($._type_query_keyword_identifier, $.identifier),
          $.this,
          alias($._type_query_subscript_expression, $.subscript_expression),
          alias($._type_query_member_expression, $.member_expression),
          alias($._type_query_call_expression, $.call_expression),
        )),
        choice('.', alias($.optional_chain, '?.')),
        field('property', choice(
          $.private_property_identifier,
          reserved('properties', alias($.identifier, $.property_identifier)),
        )),
      ),
      _type_query_subscript_expression: $ => seq(
        field('object', choice(
          $.identifier,
          alias($._type_query_keyword_identifier, $.identifier),
          $.this,
          alias($._type_query_subscript_expression, $.subscript_expression),
          alias($._type_query_member_expression, $.member_expression),
          alias($._type_query_call_expression, $.call_expression),
        )),
        optional(alias($.optional_chain, '?.')),
        '[', field('index', choice($.predefined_type, $.string, $.number)), ']',
      ),
      _type_query_call_expression: $ => seq(
        field('function', choice(
          $.import,
          $.identifier,
          alias($._type_query_keyword_identifier, $.identifier),
          alias($._type_query_member_expression, $.member_expression),
          alias($._type_query_subscript_expression, $.subscript_expression),
        )),
        field('arguments', $.arguments),
      ),
      _type_query_instantiation_expression: $ => seq(
        field('function', choice(
          $.import,
          $.identifier,
          alias($._type_query_keyword_identifier, $.identifier),
          alias($._type_query_member_expression, $.member_expression),
          alias($._type_query_subscript_expression, $.subscript_expression),
        )),
        field('type_arguments', $.type_arguments),
      ),
      // Contextual keywords that are ordinary identifiers in a type query (`typeof type`,
      // `typeof global.fetch`, `typeof module.exports`).
      _type_query_keyword_identifier: _ => choice(
        'type', 'module', 'namespace', 'declare', 'global', 'abstract', 'override', 'readonly',
        'unique',
      ),

      // tsc parses the operand of a type query as an entity name that may start with a
      // reserved word (`typeof var.bar` is a type error, not a syntax error).
      type_query: $ => prec.right(seq(
        'typeof',
        reserved('properties', choice(
          alias($._type_query_subscript_expression, $.subscript_expression),
          alias($._type_query_member_expression, $.member_expression),
          alias($._type_query_call_expression, $.call_expression),
          alias($._type_query_instantiation_expression, $.instantiation_expression),
          $.identifier,
          alias($._type_query_keyword_identifier, $.identifier),
          $.this,
        )),
      )),

      index_type_query: $ => seq(
        'keyof',
        // `keyof readonly string[]`
        choice($.primary_type, $.readonly_type),
      ),

      lookup_type: $ => seq(
        choice(
          $.primary_type,
          // `import("./mod").Name["key"]`
          alias($._type_query_member_expression_in_type_annotation, $.member_expression),
        ),
        '[',
        $.type,
        ']',
      ),

      mapped_type_clause: $ => seq(
        field('name', choice($._type_identifier, alias($._reserved_identifier, $.type_identifier))),
        'in',
        field('type', $.type),
        optional(seq('as', field('alias', $.type))),
      ),

      literal_type: $ => choice(
        alias($._number, $.unary_expression),
        $.number,
        $.string,
        $.true,
        $.false,
        $.null,
        $.undefined,
      ),

      _number: $ => prec.left(1, seq(
        field('operator', choice('-', '+')),
        field('argument', $.number),
      )),

      existential_type: _ => '*',

      flow_maybe_type: $ => prec.right(seq('?', $.primary_type)),

      parenthesized_type: $ => seq('(', $.type, ')'),

      predefined_type: _ => choice(
        'any',
        'number',
        'boolean',
        'string',
        'symbol',
        alias(seq('unique', 'symbol'), 'unique symbol'),
        'void',
        'unknown',
        'string',
        'never',
        'object',
      ),

      type_arguments: $ => seq(
        '<',
        commaSep1($.type),
        optional(','),
        '>',
      ),

      object_type: $ => seq(
        choice('{', '{|'),
        optional(seq(
          optional(choice(',', ';')),
          sepBy1(
            choice(',', ';', $._type_member_automatic_semicolon),
            choice(
              $.export_statement,
              $.property_signature,
              $.call_signature,
              $.construct_signature,
              $.index_signature,
              $.method_signature,
            ),
          ),
          optional(choice(',', ';')),
        )),
        choice('}', '|}'),
      ),

      call_signature: $ => $._call_signature,

      property_signature: $ => seq(
        optional($.accessibility_modifier),
        optional('static'),
        optional($.override_modifier),
        optional('readonly'),
        field('name', $._property_name),
        optional('?'),
        field('type', optional($.type_annotation)),
      ),

      _call_signature: $ => seq(
        field('type_parameters', optional($.type_parameters)),
        field('parameters', $.formal_parameters),
        field('return_type', optional(
          choice($.type_annotation, $.asserts_annotation, $.type_predicate_annotation),
        )),
      ),

      type_parameters: $ => seq(
        '<', commaSep1($.type_parameter), optional(','), '>',
      ),

      type_parameter: $ => seq(
        optional('const'),
        optional('in'),
        optional('out'),
        field('name', choice($._type_identifier, alias('out', $.type_identifier))),
        field('constraint', optional($.constraint)),
        field('value', optional($.default_type)),
      ),

      default_type: $ => seq(
        '=',
        $.type,
      ),

      constraint: $ => seq(
        choice('extends', ':'),
        $.type,
      ),

      construct_signature: $ => seq(
        optional('abstract'),
        'new',
        field('type_parameters', optional($.type_parameters)),
        field('parameters', $.formal_parameters),
        field('type', optional($.type_annotation)),
      ),

      index_signature: $ => seq(
        // `static` only in a class body: `class C { static [key: string]: T }`.
        optional('static'),
        optional(
          seq(
            field('sign', optional(choice('-', '+'))),
            'readonly',
          ),
        ),
        '[',
        choice(
          seq(
            field('name', choice(
              $.identifier,
              alias($._reserved_identifier, $.identifier),
            )),
            ':',
            field('index_type', $.type),
          ),
          $.mapped_type_clause,
        ),
        ']',
        field('type', choice(
          $.type_annotation,
          $.omitting_type_annotation,
          $.adding_type_annotation,
          $.opting_type_annotation,
        )),
      ),

      array_type: $ => seq(
        choice(
          $.primary_type,
          // `import("./mod").Name[]`
          alias($._type_query_member_expression_in_type_annotation, $.member_expression),
        ),
        '[',
        ']',
      ),
      tuple_type: $ => seq(
        '[', commaSep($._tuple_type_member), optional(','), ']',
      ),
      readonly_type: $ => seq('readonly', $._unprefixed_type),

      union_type: $ => prec.left(seq($._unprefixed_type, '|', $._union_member_type)),
      intersection_type: $ => prec.left(seq($._unprefixed_type, '&', $._unprefixed_type)),

      // `| A`, `| A | B`, `& A | B`: the first `|` of a whole type (see `type`).
      _leading_union_type: $ => prec.left(seq(
        optional(choice(
          alias($._leading_union_type, $.union_type),
          alias($._leading_intersection_type, $.intersection_type),
        )),
        '|',
        $._union_member_type,
      )),

      // `& A`, `& A & B`: the first `&` of a whole type or of a member of a union.
      _leading_intersection_type: $ => prec.left(seq(
        optional(alias($._leading_intersection_type, $.intersection_type)),
        '&',
        $._unprefixed_type,
      )),

      _union_member_type: $ => choice(
        $._unprefixed_type,
        alias($._leading_intersection_type, $.intersection_type),
      ),

      function_type: $ => prec.left(seq(
        field('type_parameters', optional($.type_parameters)),
        field('parameters', $.formal_parameters),
        '=>',
        field('return_type', choice($.type, $.asserts, $.type_predicate)),
      )),

      _type_identifier: $ => alias($.identifier, $.type_identifier),

      _reserved_identifier: (_, previous) => choice(
        'declare',
        'unique',
        'abstract',
        'global',
        'namespace',
        'type',
        'public',
        'private',
        'protected',
        'override',
        'readonly',
        'module',
        'any',
        'number',
        'boolean',
        'string',
        'symbol',
        'export',
        'object',
        'new',
        'readonly',
        previous,
      ),
    },
  });
};

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {SeqRule}
 *
 */
function commaSep1(rule) {
  return sepBy1(',', rule);
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {SeqRule}
 *
 */
function commaSep(rule) {
  return sepBy(',', rule);
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a separator
 *
 * @param {RuleOrLiteral} sep
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {ChoiceRule}
 */
function sepBy(sep, rule) {
  return optional(sepBy1(sep, rule));
}

/**
 * Creates a rule to match one or more of the rules separated by a separator
 *
 * @param {RuleOrLiteral} sep
 *
 * @param {RuleOrLiteral} rule
 *
 * @return {SeqRule}
 */
function sepBy1(sep, rule) {
  return seq(rule, repeat(seq(sep, rule)));
}
