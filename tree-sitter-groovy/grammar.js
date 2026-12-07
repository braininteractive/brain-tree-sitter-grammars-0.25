/**
 * @file Apache Groovy grammar for tree-sitter
 * @author Elijah Zupancic <elijah@zupancic.name>
 * @license MIT
 *
 * The authoritative design document for this grammar is
 * SPECIFICATION.md at the repository root. Every rule below maps to
 * a section there. Read the spec before making non-trivial changes.
 *
 * The external scanner (src/scanner.c) handles four context-sensitive
 * lexing situations that pure grammar rules cannot disambiguate:
 *   - Slashy-string-start vs. division
 *   - Automatic-semicolon (newline-as-terminator)
 *   - Labelled-statement colon
 *   - Block-comment / Groovydoc single-token emit
 * See SPECIFICATION.md §6.
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

/* eslint-disable no-multi-spaces --
 * The aligned trailing comments make the Apache-mirror precedence
 * ladder readable at a glance.
 */
const PREC = {
  // Higher number = tighter binding in tree-sitter.
  // Mirrors apache/groovy:GroovyParser.g4 `expression` rule.
  // See SPECIFICATION.md §3.1.
  ASSIGN: 1,                  // = += -= *= /= %= **= <<= >>= >>>= &= ^= |= ?=
  CONDITIONAL: 2,             // ?: (Elvis) and ? : (ternary) — same level
  IMPLICATION: 3,             // ==>
  LOGICAL_OR: 4,              // ||
  LOGICAL_AND: 5,             // &&
  BITWISE_OR: 6,              // |
  BITWISE_XOR: 7,             // ^
  BITWISE_AND: 8,             // &
  EQUALITY: 9,                // == != <=> === !== =~ ==~
  RELATIONAL: 10,             // < <= > >= in !in instanceof !instanceof as
  SHIFT_OR_RANGE: 11,         // << >> >>> .. ..< <.. <..<
  ADDITIVE: 12,               // + -
  MULTIPLICATIVE: 13,         // * / %
  UNARY: 14,                  // prefix ++ -- + -          (Apache level 3 UNARY_ADD)
  POWER: 15,                  // **                         (Apache level 2)
  UNARY_NOT: 16,              // ! ~                        (Apache level 1, tighter than POWER)
  POSTFIX: 17,                // postfix ++ --, []
  ACCESS: 18,                 // . ?. ??. *. .& .@ ::
  PRIMARY: 19,                // literals, identifiers, ()
  // Type-context only — never competes with the expression ladder
  // above. Shares CONDITIONAL's numeric value by accident; the two
  // do not collide because `_type` and `_expression` reach the
  // resolver through disjoint parse stacks.
  ARRAY_TYPE: 2,
};
/* eslint-enable no-multi-spaces */

/**
 * GString body segment choice shared between `"..."` and `"""..."""`.
 * The text rule differs (single-quoted bans newlines, triple-quoted
 * allows them) but every other alternative is identical.
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @param {RuleOrLiteral} textRule The flavour-specific literal-text rule.
 * @returns {ChoiceRule} The shared body-segment choice.
 */
function gstringPart($, textRule) {
  return choice(
    alias(textRule, $.string_fragment),
    $.gstring_dollar_interpolation,
    $.gstring_brace_interpolation,
    alias($._gstring_literal_dollar, $.string_fragment),
    $._string_sentinel,
  );
}

/**
 * A non-empty declaration prefix: annotations and/or modifiers.
 * A declaration's type and name are on one line (the `_sameline_ident`
 * marker), except a method's (`returnType nls methodName`).
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @returns {ChoiceRule} The prefix.
 */
function declarationPrefix($) {
  return $._modifiers;
}

/**
 * A statement in a body slot (`while`, `for`, a label): a block or
 * compound statement, or a simple statement with its terminator (`;`
 * or a statement-ending newline).
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @param {string} name Field name of the statement.
 * @returns {ChoiceRule} The body.
 */
function statementBody($, name) {
  return choice(
    field(name, choice($.block, $._compound_statement)),
    seq(field(name, $._simple_statement), $._terminator),
  );
}

/**
 * A loop body. A block or compound statement ends the loop; after a
 * simple statement the loop ends like one, so the statement around it
 * supplies the terminator, or the `else` of an `if`:
 * `if (a) for (x in xs) f(x)` NEWLINE `else g()` (GroovyParser.g4
 * `ifElseStatement: … statement (nls | sep) ELSE …`). The two forms are
 * two rules: `while_statement` and `_simple_while_statement`, …
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @param {boolean} simple Whether the body is a simple statement.
 * @returns {FieldRule} The body.
 */
function loopBody($, simple) {
  return simple ?
    // `for (n = this; n.next != null; n = n.next);`: an empty statement.
    field('body', choice($._simple_statement, ';')) :
    field('body', choice($.block, $._compound_statement));
}

/**
 * The arguments of a call that continues a command, `a(x) b(y) { … }`:
 * an argument list, closures, or both, as in method_invocation
 * (GroovyParser.g4 `commandArgument: commandPrimary pathElement+`).
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @returns {ChoiceRule} The arguments.
 */
function commandCallArguments($) {
  return choice(
    field('arguments', $.argument_list),
    seq(field('arguments', $.argument_list), $._trailing_closures),
    seq(field('arguments', $.closure), optional($._trailing_closures)),
  );
}

/**
 * `while (cond)`.
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @returns {Rule[]} The loop header.
 */
function whileHeader($) {
  return ['while', '(', field('condition', choice($._expression, $._command_value)), ')'];
}

/**
 * §4 — C-style for. init / condition / update slots all optional; bare
 * `for (;;)` is the infinite-loop idiom. The init slot accepts a single
 * expression (`i = 0`) or a variable declaration (`int i = 0`,
 * `def i = 0`, incl. multiple declarators). Apache `GroovyParser.g4`
 * `forInit: localVariableDeclaration | expressionList` also allows a
 * comma-separated expression list (`i = 0, j = 1`); that form is not yet
 * supported.
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @returns {Rule[]} The loop header.
 */
function forHeader($) {
  return [
    'for',
    '(',
    optional(field('init', choice($._expression, $.local_variable_declaration))),
    ';',
    optional(field('condition', $._expression)),
    ';',
    optional(field('update', $._expression)),
    ')',
  ];
}

/**
 * §4 — `for (x in xs)`, `for (String s in xs)`, `for (def x : xs)`,
 * `for (final Map.Entry<K, V> e : map)`. The `in` keyword here is a
 * structural delimiter, not the membership_expression operator — context
 * disambiguates because the for-header is not an expression position.
 *
 * @param {GrammarSymbols<string>} $ Grammar reference symbols.
 * @returns {Rule[]} The loop header.
 */
function forInHeader($) {
  return [
    'for',
    '(',
    optional(choice(
      seq(
        declarationPrefix($),
        optional(choice('def', 'var')),
        optional(seq(field('type', $._type), optional($._sameline_ident))),
      ),
      // `for (var x in xs)`: `var`, like `def`, is a variable modifier
      // (GroovyParser.g4 `enhancedForControl`).
      choice('def', 'var'),
      seq(field('type', $._type), optional($._sameline_ident)),
      seq(choice('def', 'var'), field('type', $._type), optional($._sameline_ident)),
    )),
    field('variable', $._variable_name),
    choice('in', ':'),
    field('value', $._expression),
    ')',
  ];
}

module.exports = grammar({
  name: 'groovy',

  // Placeholder for the real implementation. SPECIFICATION.md §3-§7
  // is the contract this rule set will fulfil.
  word: $ => $.identifier,

  // Reserved words: none in general, so that keywords keep naming
  // properties where the grammar allows it; after a command, `as`, `in`
  // and `instanceof` are the operators, never the name of a chained call
  // (`macro { … } as Statement` is a cast, as in Groovy).
  reserved: {
    global: _ => [],
    command_name: _ => ['as', 'in', 'instanceof'],
    // A declared method is never named by a statement or value keyword
    // (GroovyParser.g4 `methodName`), so `a.b` NEWLINE `while (x) { }` is
    // never a method `while` returning `a.b`.
    method_name: _ => [
      'assert', 'break', 'case', 'catch', 'class', 'continue', 'default', 'do', 'else', 'enum',
      'false', 'finally', 'for', 'if', 'import', 'instanceof', 'interface', 'new', 'null',
      'package', 'return', 'super', 'switch', 'synchronized', 'throw', 'true', 'try',
      'while',
    ],
  },

  extras: $ => [
    /\s/,
    // `\` at end of line joins the next line.
    /\\\r?\n/,
    $.line_comment,
    $.block_comment,
    $.groovydoc_comment,
  ],

  // Externals listed here must have a matching branch in
  // `src/scanner.c` AND be referenced by at least one rule below.
  // Tokens the spec §6 proposes as external scanner branches but
  // that this grammar implements in-grammar (GString interpolation
  // via regex tokens, slashy body via in-grammar `_slashy_text`,
  // and label colon via grammar precedence) are intentionally NOT
  // listed (statement boundaries are the `_automatic_separator` below,
  // §6.4): listing an unwired external token
  // would let dormant scanner branches mis-fire in error-recovery
  // states.
  externals: $ => [
    $._slashy_string_start,
    $.line_comment,
    $.block_comment,
    $.groovydoc_comment,
    // Zero-width "next token is on the same line" markers (see
    // src/scanner.c): they restore Groovy's newline-ends-a-statement
    // rule only where a juxtaposed statement would be misread.
    $._sameline_ident,
    $._sameline_bracket,
    // Never used by a rule: it is valid only during error recovery,
    // which lets the scanner refuse to emit the zero-width markers.
    $._error_sentinel,
    // The `/` division operator: external so that the scanner can tell
    // an operator position from an operand position (where `/` opens a
    // slashy string).
    $._division_operator,
    // Never matched: listed inside GString / slashy bodies so that the
    // scanner knows `//` and `/*` there are text, not comments.
    $._string_sentinel,
    // Zero-width: the next token is on the same line and is not `;`,
    // `}` or `)` (the value of `return`).
    $._sameline_any,
    // The `<` that opens type arguments (`List<String>`): emitted only
    // when it directly follows the name and a balanced, type-shaped
    // `<…>` follows, so `i<n && …` and `val<min ? a : b` stay
    // comparisons.
    $._type_arguments_open,
    // Zero-width statement separator: a newline that ends the statement
    // (GroovyParser.g4 `sep`), emitted only where a statement may end and
    // the next line does not continue it (`.`, `?:`, `&&`, a closure, ...).
    // Also emitted before `}` and at end of input. SPECIFICATION.md §6.4.
    $._automatic_separator,
    // Zero-width: a command expression starts here (`println it`,
    // `implementation project(':a')`); the second form when its receiver
    // is a path (`log.info msg`). See src/scanner.c.
    $._command_start,
    $._command_path_start,
    // Zero-width: a declaration with modifiers and no return type is a
    // method, not a constructor (`protected initAnt() { … }`).
    $._typeless_method_start,
    // Zero-width: a command's first argument starts here (not `(`/`[`).
    $._command_argument_start,
    // Zero-width: in a script, a declaration with modifiers, no return
    // type and a capitalised name is a method (`private BOUND(x) { … }`);
    // only a class has constructors.
    $._script_method_start,
    // Never matched, like `_string_sentinel`: valid right after a
    // declarator without initializer, where a `{` on the next line opens
    // the next statement or member (see `continues_statement`).
    $._declarator_sentinel,
    // Zero-width: before the `.name` of a command receiver that follows
    // a call spanning lines (`}` NEWLINE `.collect toList()`).
    $._late_path_start,
  ],

  conflicts: $ => [
    // `def Point(x)`: a constructor in a class body, a method elsewhere.
    [$.constructor_declaration, $._method_name],
    // See SPECIFICATION.md §7. Populated as rules accumulate.
    // (list_literal vs map_literal — tree-sitter resolves without
    //  an explicit conflict because `:` after the first element
    //  always disambiguates within one token of lookahead.)
    //
    // §5.15 — inside `( … )` an identifier could be either an
    // _expression (parenthesized_expression) or a _type
    // (parenthesized_type_cast). Tree-sitter explores both via
    // this conflict; the `)` plus the next token disambiguates.
    [$._expression, $._type],

    // §4 — `a.b.c` could be a field_access chain (expression
    // context) or a qualified_type (type context). Same family
    // as the _expression / _type conflict above but the implicit
    // qualified_type_repeat1 aux symbol forces a separate
    // declaration.
    [$._expression, $.qualified_type],

    // §5.5 — `times { x }` is a command with a closure argument or a
    // call with a trailing closure; GLR keeps both.
    [$.command_chain, $._expression],

    // §3.2.2 — `_cast_type` overlaps `_type` on identifier / array /
    // generic alternatives; only the dotted path diverges. The
    // companion three-way conflict pulls in `_dotted_type` so the
    // dotted shape can win the trailing `.identifier` from the
    // surrounding `field_access` reduction.
    [$._cast_type, $._type],
    [$._cast_type, $._dotted_type, $.qualified_type],

    // §4 — `for ( identifier …` could continue as a for_statement
    // (identifier is part of the init expression) or as a
    // for_in_statement (identifier is the loop variable). The
    // token after the identifier (`;` / operator vs `in`)
    // disambiguates.

    // §5.2 — `def identifier` could either be a
    // local_variable_declaration (variable_declarator with no
    // initializer) or the start of a method_declaration
    // (_property_name + parameters). The `(` after the name
    // decides; the conflict keeps both alternatives alive until
    // then.
    [$.command_named_argument, $._expression],
    [$.command_chain],
    [$.object_creation_expression],
    [$._lambda_parameter, $._expression, $._type],
    // `(x = 1)` is an assignment unless `->` follows (`(x = 1) -> x`).
    [$._lambda_parameter, $._expression],
    [$._single_argument_command],
    [$._expression, $._array_class_literal, $._type],
    [$._expression, $._array_class_literal],
    [$.enum_constant, $._type],
    [$.formal_parameters, $.argument_list],
    [$._variable_name, $._expression],
    [$._lambda_parameter, $.tuple_expression],
    [$._cast_type, $._dotted_array_type],
    [$._expression, $.closure_parameter],
    [$._variable_name, $.closure_parameter],
    [$._declarator, $.closure_parameter],
    [$._expression, $.lambda_expression],
    [$.qualified_name],
    [$.annotation],
    [$.enum_constant, $._variable_name],
  ],

  rules: {
    // Top-level. Real rule set lands incrementally per
    // SPECIFICATION.md §4 (statement and declaration coverage).
    source_file: $ => seq(
      optional($.shebang),
      repeat($._statement_item),
    ),

    // §4 — `#!/usr/bin/env groovy` line at file start. Single
    // token consumed by the in-grammar lexer.
    shebang: _ => token(seq('#!', /[^\n]*/)),

    // §4 — statement-level alternatives. Declarations and the rest
    // of control flow fill out this choice in subsequent iterations.
    // `block` is intentionally NOT here — a top-level `{ ... }`
    // continues to parse as an expression_statement-wrapped closure
    // (the historically intended form for Groovy scripts). Blocks
    // appear explicitly in the body slot of `if` / `while` / etc.
    // GroovyParser.g4 `sep`: statements are separated by `;` or a
    // newline. A simple statement takes its terminator; a compound one
    // ends with its own `}` (or `)`).
    // A compound statement accepts the separator too, so that the
    // separator never decides between a block and a closure (`{ … }`
    // ending a statement could be either until the `}`).
    _statement_item: $ => choice(
      ';',
      seq($._compound_statement, optional($._automatic_separator)),
      // `{ … }` opening a statement is a code block (GroovyParser
      // `statement` tries `block` first); `{ x -> … }`, `{ … }.call()`
      // and `{ … }()` stay closures.
      seq($.block, optional($._automatic_separator)),
      seq($._simple_statement, $._terminator),
    ),

    _terminator: $ => choice(';', $._automatic_separator),

    _simple_statement: $ => choice(
      $.expression_statement,
      alias($._simple_while_statement, $.while_statement),
      alias($._simple_for_statement, $.for_statement),
      alias($._simple_for_in_statement, $.for_in_statement),
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.throw_statement,
      $.assert_statement,
      $.yield_statement,
      alias($._yield_command, $.command_chain),
      $.package_declaration,
      $.import_declaration,
      $.local_variable_declaration,
      $.multi_assignment_declaration,
      $.command_chain,
    ),

    _compound_statement: $ => choice(
      $.if_statement,
      $.while_statement,
      $.do_while_statement,
      $.for_statement,
      $.for_in_statement,
      $.try_statement,
      $.class_declaration,
      $.trait_declaration,
      $.interface_declaration,
      $.annotation_type_declaration,
      $.enum_declaration,
      $.record_declaration,
      $.pipeline_statement,
      $.method_declaration,
      alias($._script_method_declaration, $.method_declaration),
      $.labeled_statement,
      $.synchronized_statement,
    ),

    // `synchronized (lock) { … }`.
    synchronized_statement: $ => seq(
      'synchronized',
      '(',
      field('lock', $._expression),
      ')',
      field('body', $.block),
    ),

    // §5.5 — command_chain is the parenthesis-free method-call
    // form (`println 'hello'`, `events 'a', 'b', 'c'`,
    // `implementation project(':a')`, `log.info msg`), GroovyParser.g4
    // `commandExpression`. The scanner decides where one starts, with
    // Groovy's rule for `Type name` declarations versus `foo bar`
    // commands. Closes murtaza64 #5.
    command_chain: $ => choice(
      // A receiver (a name or a path) and its arguments without
      // parentheses, after the scanner's `_command_start` marker.
      seq(
        choice(
          // `'project.build.sourceEncoding' 'UTF-8'`: a string may name
          // the method.
          // `new A(x) b` is `new A(x).call(b)` (AstBuilder
          // visitCommandExpression).
          // `42 equalTo(x)` is `42.call(equalTo(x))`.
          seq($._command_start, field('receiver', choice(
            $.identifier,
            $.string_literal,
            $.object_creation_expression,
            $.number_literal,
            $.parenthesized_expression,
          ))),
          seq($._command_path_start, field('receiver', choice(
            alias($._command_receiver_path, $.field_access),
            alias($._command_receiver_after_call, $.field_access),
            alias($._command_receiver_safe_path, $.safe_navigation_expression),
            alias($._command_receiver_spread_path, $.spread_dot_expression),
            alias($._command_receiver_field_path, $.direct_field_access_expression),
            // `project.tasks['check'] dependsOn('test')` is
            // `project.tasks['check'].call(dependsOn('test'))`.
            alias($._command_receiver_subscript, $.subscript_expression),
          ))),
          field('receiver', alias($._command_receiver_after_invocation, $.field_access)),
        ),
        $._command_argument_start,
        field('argument', $._command_tail_argument),
        repeat(seq(',', field('argument', $._command_tail_argument))),
      ),
      // A command chain, `id 'x' version 'y'`, is `id('x').version('y')`:
      // the receiver of the next call is the name applied to the result.
      prec.left(seq(
        field('receiver', alias($._command_chain_call, $.field_access)),
        $._command_argument_start,
        field('argument', $._command_tail_argument),
        repeat(seq(',', field('argument', $._command_tail_argument))),
      )),
      // `times { x }`, `dependencies { … }`: a name and a closure.
      seq(
        field('receiver', $.identifier),
        field('argument', $.closure),
        repeat(seq(',', field('argument', $._command_tail_argument))),
      ),
    ),

    // `prec`: a name after a command continues the innermost chain.
    _command_chain_call: $ => prec(1, seq(
      // `a b c() d e` is `a(b).c().d(e)`.
      field('object', choice($.command_chain, alias($._command_chain_invocation, $.method_invocation))),
      field('field', $._command_chain_name),
    )),

    // A rule of its own so that the reserved words also apply where the
    // name is the look-ahead that ends the previous command.
    _command_chain_name: $ => reserved('command_name', $.identifier),

    // `System.setProperty k, v`: a dotted receiver, built apart from
    // the expression-level field_access so that it never competes with
    // `x as java.util.Map` and friends.
    _command_receiver_path: $ => seq(
      field('object', $._command_receiver_object),
      '.',
      field('field', $._command_path_name),
    ),

    // `log."$type" text`: a string names the method too
    // (GroovyParser.g4 `namePart`).
    _command_path_name: $ => choice(
      $.identifier,
      alias($.string_literal, $.quoted_identifier),
    ),

    _command_receiver_object: $ => choice(
      $.identifier,
      alias($._command_receiver_path, $.field_access),
      alias($._command_receiver_safe_path, $.safe_navigation_expression),
      alias($._command_receiver_spread_path, $.spread_dot_expression),
      alias($._command_receiver_field_path, $.direct_field_access_expression),
      // `a.getB().c x, y`, `new File(f).withWriter 'UTF-8', { … }`
      alias($._command_receiver_call, $.method_invocation),
      // `result[name].addAll xs`
      alias($._command_receiver_subscript, $.subscript_expression),
      $.object_creation_expression,
      // `((Validator) v).validate target, errors`
      $.parenthesized_expression,
      // `[a, b].collect { it.v } every { it }`, `1.upto 9, { }`,
      // `"abc".contains x`
      $.list_literal,
      $.map_literal,
      $.number_literal,
      $.string_literal,
    ),

    // `session?.setAttribute k, v`, `configurations.all*.exclude group: 'g'`
    _command_receiver_safe_path: $ => seq(
      field('object', $._command_receiver_object),
      '?.',
      field('property', $._command_path_name),
    ),

    _command_receiver_spread_path: $ => seq(
      field('object', $._command_receiver_object),
      '*.',
      field('property', $._command_path_name),
    ),

    // `result.@aces.addAll xs`: a field read past its getter.
    _command_receiver_field_path: $ => seq(
      field('object', $._command_receiver_object),
      choice('.@', '?.@', '*.@'),
      field('field', $._command_path_name),
    ),

    _command_receiver_subscript: $ => seq(
      field('object', choice(
        $.identifier,
        alias($._command_receiver_path, $.field_access),
        // `match[0][1].replace '/', '.'`
        alias($._command_receiver_subscript, $.subscript_expression),
      )),
      $._sameline_bracket,
      '[',
      field('index', $._expression),
      repeat(seq(',', $._expression)),
      ']',
    ),

    // `object.get(k) is NULL`: a name after a call applies to its
    // result, `object.get(k).is(NULL)`.
    _command_receiver_after_call: $ => seq(
      field('object', alias($._command_receiver_call, $.method_invocation)),
      field('field', $.identifier),
    ),

    // `wopr(1, 2) withIngress([a, b])` is `wopr(1, 2).withIngress([a, b])`
    // (GroovyParser.g4 `commandArgument: commandPrimary pathElement+`).
    _command_call_after_call: $ => prec.right(seq(
      $._command_path_start,
      field('function', alias($._command_receiver_after_call, $.field_access)),
      commandCallArguments($),
    )),

    // `Blocking.get {` NEWLINE `…` NEWLINE `} then { … }`: a name after
    // a call, on the line where the call ends, is called on its result,
    // `Blocking.get({ … }).then({ … })` (GroovyParser.g4
    // `commandArgument`). The scanner sees a call on one line ahead
    // (`_command_receiver_after_call`); this continues one that spans
    // lines, after the parser has read it. `prec`: as in
    // `_command_chain_call`, the name continues the innermost call.
    _command_receiver_after_invocation: $ => prec(1, seq(
      field('object', choice(
        $.method_invocation,
        alias($._command_call_after_call, $.method_invocation),
        alias($._command_call_after_invocation, $.method_invocation),
      )),
      // `xs.stream()` … `.filter {` NEWLINE `}` NEWLINE `.collect toList()`:
      // or a path, then a command argument (GroovyParser.g4
      // `commandExpression`), which the scanner checks before the dot as
      // it does at statement start.
      optional(seq($._late_path_start, '.')),
      field('field', $._command_chain_name),
    )),

    // `flux(a,` NEWLINE `b) map(f) subscribe{ … }`, `} onError(E) { … }`:
    // arguments and closures as in method_invocation.
    _command_call_after_invocation: $ => prec.right(seq(
      field('function', alias($._command_receiver_after_invocation, $.field_access)),
      commandCallArguments($),
    )),

    // `queue.chainWith {it * 2} chainWith {it + 1}`: closures as in
    // method_invocation.
    _command_receiver_call: $ => seq(
      field('function', choice(
        $.identifier,
        alias($._command_receiver_path, $.field_access),
        alias($._command_receiver_safe_path, $.safe_navigation_expression),
        alias($._command_receiver_spread_path, $.spread_dot_expression),
      )),
      choice(
        field('arguments', $.argument_list),
        seq(field('arguments', $.argument_list), $.closure),
        field('arguments', $.closure),
      ),
    ),

    // `select all build()`, `from n in xs select (n + 1)`: a name with
    // arguments after a command is called on its result
    // (GroovyParser.g4 `commandArgument: commandPrimary pathElement+`).
    _command_chain_invocation: $ => prec.right(1, seq(
      field('function', alias($._command_chain_call, $.field_access)),
      commandCallArguments($),
    )),

    // Command expression as a value: `def r = getService "Fred", Runnable`,
    // `env.X = sh script: 'ls', returnStdout: true`, `def m = Mock Foo`.
    _command_value: $ => choice(
      $.command_chain,
      alias($._single_argument_command, $.command_chain),
      // `def d = drink more milk`
      alias($._command_chain_call, $.field_access),
      alias($._command_chain_invocation, $.method_invocation),
      alias($._command_call_after_call, $.method_invocation),
      alias($._command_call_after_invocation, $.method_invocation),
    ),

    _single_argument_command: $ => seq(
      field('receiver', $.identifier),
      $._sameline_ident,
      field('argument', $._command_tail_argument),
      repeat(seq(',', field('argument', $._command_tail_argument))),
    ),

    _command_tail_argument: $ => choice(
      $._expression,
      alias($.command_named_argument, $.named_argument),
      // `bridgedClasses *supportClasses, x`
      $.spread_arguments,
    ),

    command_named_argument: $ => prec.dynamic(1, seq(
      field('key', choice($.identifier, $.string_literal, $._keyword_map_key)),
      ':',
      field('value', $._expression),
    )),

    // §5.3 — `label: stmt`. Required only at statement-start
    // position; map_entries (which share `:`) are inside `[…]`
    // and don't collide here. `prec(1, ...)` keeps both
    // labeled_statement and expression_statement alive after
    // `identifier`; the `:` decides. A scanner-token form
    // (`_label_colon`) was attempted but interacted with
    // not-yet-implemented named-argument command chains
    // (`archiveArtifacts artifacts: 'x'`); see divergence #5.
    labeled_statement: $ => prec(1, seq(
      field('label', $.identifier),
      ':',
      statementBody($, 'statement'),
    )),

    // §4 — block of statements, used in control-flow bodies and
    // (eventually) method bodies. Shares `{ ... }` syntax with
    // closure (§5.8). A `prec(1, …)` keeps block preferred at use
    // sites where both `block` and a closure-bearing `_statement`
    // are valid alternatives (e.g. the body slot of `if` / `while`).
    block: $ => prec(1, seq(
      '{',
      repeat($._statement_item),
      '}',
    )),

    // §4 — if / else. `prec.right` resolves the dangling-else
    // ambiguity in favour of the closest `if`. Body accepts either
    // an explicit block (preferred) or a single statement. The
    // `optional(';')` after the consequence keeps the else attached
    // when a braceless consequence is terminated by a semicolon
    // (`if (x) a(); else b()`); without it the `;` is claimed by the
    // enclosing statement list (§5.10) and the `else` is severed. It
    // sits outside the else clause so the no-else form (`if (x) a();
    // b()`) does not require an `else` after eating the `;`.
    if_statement: $ => prec.right(seq(
      'if',
      '(',
      // `if (msg.contains "x")`: GroovyParser.g4 `expressionInPar` holds
      // a statement expression, a command included.
      field('condition', choice($._expression, $._command_value)),
      ')',
      choice(
        seq(
          field('consequence', choice($.block, $._compound_statement)),
          optional(';'),
          optional($._else_clause),
        ),
        seq(field('consequence', $._simple_statement), $._terminator, optional($._else_clause)),
        // `if (x) a() else b()`: `else` may follow on the same line.
        seq(field('consequence', $._simple_statement), $._else_clause),
      ),
    )),

    _else_clause: $ => seq('else', statementBody($, 'alternative')),

    // §4 — while loop. do-while lands separately. The loops come in two
    // rules each, by the kind of body (see loopBody).
    while_statement: $ => seq(...whileHeader($), loopBody($, false)),
    _simple_while_statement: $ => seq(...whileHeader($), loopBody($, true)),

    for_statement: $ => seq(...forHeader($), loopBody($, false)),
    _simple_for_statement: $ => seq(...forHeader($), loopBody($, true)),

    // §4 — do-while. Body is required; condition follows the body.
    // The optional terminator lets a body be ended before `while`
    // (`do a(); while (c)`, the Java/Groovy `do S while (e);` form,
    // and `while` on the next line: `DO nls statement nls WHILE`).
    do_while_statement: $ => seq(
      'do',
      choice(
        seq(field('body', choice($.block, $._compound_statement)), optional($._terminator)),
        // `do a() while (c)`: `while` may follow on the same line.
        seq(field('body', $._simple_statement), optional($._terminator)),
      ),
      'while',
      '(',
      field('condition', $._expression),
      ')',
    ),

    // §4 — return / break / continue / throw / assert. Until
    // AUTOMATIC_SEMICOLON lands the parser will greedily consume
    // a trailing expression onto `return` / `throw` / `assert`;
    // explicit `;` or statement boundary is recommended in source.
    // The value must start on the `return` line: `return` NEWLINE
    // `foo()` returns nothing and then calls foo.
    return_statement: $ => prec.right(seq(
      'return',
      optional(seq($._sameline_any, $._expression)),
    )),

    // The label must be on the keyword's line: `continue` NEWLINE
    // `count++` is two statements.
    break_statement: $ => prec.right(seq(
      'break',
      optional(seq($._sameline_ident, field('label', $.identifier))),
    )),

    continue_statement: $ => prec.right(seq(
      'continue',
      optional(seq($._sameline_ident, field('label', $.identifier))),
    )),

    throw_statement: $ => seq('throw', $._expression),

    // §4 — `yield expr` in a Groovy 4 switch expression's case
    // body. `yield` is a contextual keyword (§5.2) so it remains
    // a usable identifier elsewhere — tree-sitter's word:
    // directive resolves the ambiguity.
    // GroovyParser.g4 `{ inSwitchExpressionLevel > 0 }? yieldStatement`:
    // `yield` starts a statement in a case body (`_case_yield`) only;
    // elsewhere it names a method, `yield 'text'` in a markup template is
    // `yield('text')` (`_yield_command`). The precedences rank the three
    // readings of `yield x`: `_case_yield`, then `_yield_command`, then
    // this rule, which no input reaches any more.
    yield_statement: $ => prec.right(-2, seq(
      'yield',
      $._expression,
    )),

    _case_yield: $ => prec.right(0, seq(
      'yield',
      $._expression,
    )),

    _yield_command: $ => prec.right(-1, seq(
      field('receiver', alias('yield', $.identifier)),
      field('argument', $._expression),
    )),

    // A statement of a case body, where `yield` is a statement. `prec`:
    // as for `block`, `case 1 -> { … }` is a block, not a closure.
    _case_statement_item: $ => prec(1, choice(
      $._statement_item,
      seq(alias($._case_yield, $.yield_statement), $._terminator),
    )),

    // `case 1 -> { log(); yield 2 }`
    _case_block: $ => prec(1, seq(
      '{',
      repeat($._case_statement_item),
      '}',
    )),

    // §4 — power-assert: `assert e` or `assert e : msg`. The colon
    // separator may collide with map_entry in later iterations, but
    // assert is a statement-only construct so the context resolves
    // it.
    assert_statement: $ => prec.right(seq(
      'assert',
      $._expression,
      optional(seq(choice(':', ','), field('message', $._expression))),
    )),

    // §4 — try / catch / finally. At least one of catch/finally is
    // required per Java/Groovy semantics; the grammar relaxes that
    // to allow a bare `try { … }` and lets downstream tooling
    // surface the error if needed. Try-with-resources lands later
    // with local variable declarations.
    try_statement: $ => seq(
      'try',
      optional(field('resources', $.resource_specification)),
      field('body', $.block),
      repeat($.catch_clause),
      optional($.finally_clause),
    ),

    // §4 — `try (Foo f = expr; Bar b = expr) { … }`. Resources
    // are typed or `def`-style declarators with required `=`
    // initializer (per Java-style try-with-resources). Multiple
    // resources separated by `;`.
    // Resources are separated by `;` or a newline (GroovyParser.g4
    // `resourceList: resource (sep resource)*`).
    // `try (reader) { … }`: a resource may be an existing variable
    // (GroovyParser.g4 `resource: … | expression`, a variable access).
    resource_specification: $ => seq(
      '(',
      choice($.resource, $.identifier),
      repeat(seq(choice(';', $._automatic_separator), choice($.resource, $.identifier))),
      optional(';'),
      ')',
    ),

    resource: $ => seq(
      optional($._modifiers),
      optional('def'),
      optional(field('type', $._type)),
      field('name', $.identifier),
      '=',
      field('value', $._expression),
    ),

    catch_clause: $ => seq(
      'catch',
      '(',
      // `catch (e)` — an untyped catch parameter is the bare name, which
      // may carry modifiers (`catch (final e)`, GroovyParser.g4
      // `catchClause: CATCH LPAREN variableModifiersOpt catchType? identifier`).
      choice(
        field('parameter', $.catch_formal_parameter),
        seq(optional($._modifiers), field('parameter', $.identifier)),
      ),
      ')',
      field('body', $.block),
    ),

    // §4 — `catch_formal_parameter` accepts either a single _type
    // or a multi_type for Java 7+ / Groovy multi-catch. Closes
    // murtaza64 #39.
    catch_formal_parameter: $ => seq(
      optional($._modifiers),
      field('type', choice($._type, $.multi_type)),
      field('name', $.identifier),
    ),

    multi_type: $ => seq(
      $._type,
      repeat1(seq('|', $._type)),
    ),

    finally_clause: $ => seq(
      'finally',
      field('body', $.block),
    ),

    // §4 — class / trait / interface declarations. v1 supports the
    // shape `[keyword] Name { body }`. extends, implements, generics,
    // modifiers, and sealed / permits clauses land in later
    // iterations. trait closes the dekobon #247 trait row.
    // §4 — class declaration with optional Groovy 4 sealed modifier
    // and `permits` clause. The `non-sealed` form is a single
    // anonymous token (token('non-sealed')) so the dash doesn't
    // get lexed as subtraction.
    class_declaration: $ => seq(
      optional($._modifiers),
      optional(choice('sealed', token('non-sealed'))),
      'class',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameters)),
      optional($.superclass),
      optional($.super_interfaces),
      optional($.permits_clause),
      field('body', $.class_body),
    ),

    trait_declaration: $ => seq(
      optional($._modifiers),
      optional(choice('sealed', token('non-sealed'))),
      'trait',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameters)),
      optional($.extends_interfaces),
      optional($.super_interfaces),
      optional($.permits_clause),
      field('body', $.class_body),
    ),

    interface_declaration: $ => seq(
      optional($._modifiers),
      optional(choice('sealed', token('non-sealed'))),
      'interface',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameters)),
      optional($.extends_interfaces),
      optional($.permits_clause),
      field('body', $.class_body),
    ),

    // §4 / §5.14 — generic type parameter list on a class /
    // interface / trait / method declaration. The `<` is
    // `token.immediate` so the parser only treats it as a type
    // parameter opener when it follows the declaration name with
    // no intervening whitespace.
    // `class Box <T>`: after a declared name `<` can only open type
    // parameters, so whitespace before it is allowed.
    type_parameters: $ => seq(
      choice(token.immediate('<'), '<'),
      $.type_parameter,
      repeat(seq(',', $.type_parameter)),
      '>',
    ),

    type_parameter: $ => seq(
      repeat($.annotation),
      field('name', alias($.identifier, $.type_identifier)),
      // `<T extends @Ann Book>`: where only a type can follow, it may be
      // annotated (GroovyParser.g4 `type: annotationsOpt …`), as in
      // supertypes and wildcard bounds.
      optional(seq(
        'extends',
        repeat($.annotation),
        $._type,
        repeat(seq('&', repeat($.annotation), $._type)),
      )),
    ),

    // §4 — class has a single super and zero-or-more interfaces.
    superclass: $ => seq('extends', repeat($.annotation), $._type),

    super_interfaces: $ => seq(
      'implements',
      repeat($.annotation),
      $._type,
      repeat(seq(',', repeat($.annotation), $._type)),
    ),

    // §4 — trait / interface extend multiple interfaces (no
    // `implements` keyword in that position).
    extends_interfaces: $ => seq(
      'extends',
      repeat($.annotation),
      $._type,
      repeat(seq(',', repeat($.annotation), $._type)),
    ),

    // §4 — Java-style modifiers. Each one is a hard reserved
    // keyword (§5.2) so the `word: $.identifier` directive keeps
    // them from accidentally being treated as identifiers.
    // Annotations and modifiers, in any order (`static @Rule Foo f`).
    _modifiers: $ => repeat1(choice($.annotation, $._modifier)),

    _modifier: _ => choice(
      'public',
      'private',
      'protected',
      'static',
      'final',
      'abstract',
      'synchronized',
      'native',
      'transient',
      'volatile',
      'strictfp',
    ),

    permits_clause: $ => seq(
      'permits',
      $._type,
      repeat(seq(',', $._type)),
    ),

    // §4 — `@interface Foo { … }` declares an annotation type.
    // `@` followed by the `interface` keyword is unambiguous —
    // `interface` is a hard reserved keyword (§5.2) so the
    // alternative parse `annotation` (which needs identifier)
    // cannot fire here.
    annotation_type_declaration: $ => seq(
      optional($._modifiers),
      '@',
      'interface',
      field('name', $.identifier),
      field('body', alias($._annotation_type_body, $.class_body)),
    ),

    // An annotation type's body: its elements may carry a default value
    // (`String[] value() default []`). Kept apart from class bodies so
    // that an interface's `default` method is never read as one.
    _annotation_type_body: $ => seq(
      '{',
      repeat(choice(
        $._class_member_item,
        alias($._annotation_element, $.method_declaration),
      )),
      '}',
    ),

    // prec(3): after `value()`, `default` belongs to this element (a
    // method_declaration, prec 2, would otherwise end there). As in
    // method_declaration, the same-line marker may precede the name.
    _annotation_element: $ => {
      const tail = [
        field('name', $._method_name),
        field('parameters', $.formal_parameters),
        'default',
        // `Net net() default @Net` (GroovyParser.g4 `elementValue`)
        field('default', choice($._expression, $.annotation)),
      ];
      return prec(3, choice(
        seq(choice('def', seq(field('return_type', $._type), optional($._sameline_ident))), ...tail),
        seq(
          $._modifiers,
          choice('def', seq(field('return_type', $._type), optional($._sameline_ident))),
          ...tail,
        ),
      ));
    },

    // §4 — `{ method* }` for v1. Field declarations, static
    // initialisers, and inner classes land later.
    // The body accepts `;` as an empty member / terminator the same
    // way statement lists do (§5.10): a field or abstract method is
    // commonly written `int x = 1;` / `void f();`, and a stray `;` is
    // a no-op member. `;` is anonymous, so it never appears in the AST.
    class_body: $ => seq(
      '{',
      repeat($._class_member_item),
      '}',
    ),

    // A field declaration ends at `;` or a newline, like a statement
    // (`def x` NEWLINE `node() { }` is a field and a method).
    _class_member_item: $ => choice(
      ';',
      seq($.field_declaration, $._terminator),
      seq($._class_member, optional($._automatic_separator)),
    ),

    _class_member: $ => choice(
      $.method_declaration,
      $.constructor_declaration,
      $.static_initializer,
      // Instance initializer (`new HashMap() {{ put(k, v) }}`).
      $.block,
      // Interface default method: `default String name() { … }`.
      alias($._default_method_declaration, $.method_declaration),
      // Nested and inner types.
      $.class_declaration,
      $.interface_declaration,
      $.trait_declaration,
      $.enum_declaration,
      $.annotation_type_declaration,
      $.record_declaration,
    ),

    // §4 — constructors share the method_declaration shape but have
    // no return type and the name matches the enclosing class. We
    // don't enforce the name match (downstream tooling can), but we
    // emit a distinct node kind so IDE features (rename, jump) can
    // tell constructors apart from methods. `prec(3, …)` wins over
    // both field and method when the identifier is followed by `(`
    // and no return type precedes it.
    // Dynamic, not static, precedence: `abstract parse(String s)` has
    // no body, so it can only be a typeless method; GLR keeps both
    // readings until the body (or its absence) decides.
    constructor_declaration: $ => prec.dynamic(1, prec.right(seq(
      optional($._modifiers),
      // `def Point(x, y) { … }`: `def` is a modifier (GroovyParser.g4
      // `modifier`); a capitalised name is the constructor, a lowercase
      // one a method (see the scanner's TYPELESS_METHOD_START).
      optional('def'),
      field('name', $.identifier),
      field('parameters', $.formal_parameters),
      optional($.throws_clause),
      field('body', $.block),
    ))),

    // §4 — `static { … }` class-body initializer block. Runs once
    // when the class is loaded. Distinct node kind so downstream
    // tools can index it.
    static_initializer: $ => seq(
      'static',
      field('body', $.block),
    ),

    // §4 — class / interface / trait field. Java-style shape: optional
    // annotations, optional modifiers, `def` or a `_type`, then one or
    // more declarators (each with optional initializer). Method
    // declarations share the same prefix; `prec(2, …)` on
    // `method_declaration` and the trailing `(` discriminate.
    field_declaration: $ => choice(
      seq(
        choice(
          'def',
          seq(field('type', $._type), $._sameline_ident),
          seq('def', field('type', $._type), $._sameline_ident),
        ),
        $.variable_declarator,
        repeat(seq(',', $.variable_declarator)),
      ),
      // `static final ANSWER = 42`, `private def x`, `@Inject Foo foo`:
      // after annotations or modifiers, `def` and the type are optional.
      // Groovy counts `def` among the modifiers (GroovyParser.g4
      // `modifier`), so it may also come first: `def public String name`.
      seq(
        choice(seq('def', declarationPrefix($)), seq(declarationPrefix($), optional('def'))),
        optional(seq(field('type', $._type), $._sameline_ident)),
        $.variable_declarator,
        repeat(seq(',', $.variable_declarator)),
      ),
    ),

    // §4 — `def name(params) body`. Typed return type (`String foo()
    // { … }`) lands once we can disambiguate from local variable
    // declaration. Modifiers and throws clause similarly defer.
    // prec(1) wins over local_variable_declaration when `(` follows
    // the name, so `def f() { … }` at script-top-level parses as a
    // method rather than a `def f` variable followed by `(…) { … }`.
    method_declaration: $ => {
      const tail = [
        field('name', $._method_name),
        field('parameters', $.formal_parameters),
        optional($.throws_clause),
        optional(field('body', $.block)),
      ];
      return prec.right(2, choice(
        seq(
          optional(field('type_parameters', $.method_type_parameters)),
          choice(
            'def',
            seq('def', $._typeless_method_start),
            seq(field('return_type', $._type), $._sameline_ident),
            // `String` NEWLINE `name() { }` (`returnType nls methodName`)
            // declares only outside a block, where Groovy allows no
            // method: `then: a.b` NEWLINE `c()` is two statements.
            prec.dynamic(-1, field('return_type', $._type)),
            seq('def', field('return_type', $._type), optional($._sameline_ident)),
            // `def static next()`: `def` is a modifier too (see field_declaration).
            seq('def', $._modifiers, choice(
              seq(field('return_type', $._type), optional($._sameline_ident)),
              $._typeless_method_start,
            )),
          ),
          ...tail,
        ),
        // `def <T> T pick(List<T> xs)`
        seq(
          'def',
          field('type_parameters', $.method_type_parameters),
          optional(seq(field('return_type', $._type), optional($._sameline_ident))),
          ...tail,
        ),
        seq(
          declarationPrefix($),
          optional(field('type_parameters', $.method_type_parameters)),
          choice(
            'def',
            seq('def', $._typeless_method_start),
            seq(field('return_type', $._type), optional($._sameline_ident)),
            seq('def', field('return_type', $._type), optional($._sameline_ident)),
            // `protected initAnt() { … }`: no return type. A capitalised
            // name is a constructor (see the scanner).
            $._typeless_method_start,
          ),
          ...tail,
        ),
        seq(
          declarationPrefix($),
          'def',
          field('type_parameters', $.method_type_parameters),
          optional(seq(field('return_type', $._type), optional($._sameline_ident))),
          ...tail,
        ),
      ));
    },

    // `private BOUND(x) { … }` outside a class: AstBuilder
    // visitMethodDeclaration makes a declaration a constructor only in a
    // class whose name it has, so in a script a capitalised name with
    // modifiers and no return type is a method too.
    _script_method_declaration: $ => prec.right(2, seq(
      declarationPrefix($),
      optional(field('type_parameters', $.method_type_parameters)),
      $._script_method_start,
      field('name', $.identifier),
      field('parameters', $.formal_parameters),
      optional($.throws_clause),
      optional(field('body', $.block)),
    )),

    _default_method_declaration: $ => prec.right(seq(
      optional($._modifiers),
      'default',
      optional($._modifiers),
      optional(field('type_parameters', $.method_type_parameters)),
      choice(
        field('return_type', $._type),
        // `default configurationFor(String s) { … }`: `default` is a
        // modifier (GroovyParser.g4 `classOrInterfaceModifier`), so the
        // return type may be left out.
        $._typeless_method_start,
      ),
      field('name', $._method_name),
      field('parameters', $.formal_parameters),
      optional($.throws_clause),
      optional(field('body', $.block)),
    )),

    // §4 / §5.14 — method-level generic type parameters
    // (`<T> T identity(T x) { x }`). Distinct from `type_parameters`
    // (used on class/trait/interface) because here the `<` cannot be
    // `token.immediate` — it appears at the start of the declaration
    // with optional whitespace from preceding modifiers / annotations.
    method_type_parameters: $ => seq(
      '<',
      $.type_parameter,
      repeat(seq(',', $.type_parameter)),
      '>',
    ),

    // §4 — `throws E1, E2, …` after a method signature.
    throws_clause: $ => prec.left(seq(
      'throws',
      $._type,
      repeat(seq(',', $._type)),
    )),

    formal_parameters: $ => seq(
      '(',
      optional(seq(
        $.formal_parameter,
        repeat(seq(',', $.formal_parameter)),
      )),
      ')',
    ),

    // §5.13 — formal parameter with optional type, optional
    // varargs marker (`Type... name`), and optional default value
    // (`name = expr`).
    formal_parameter: $ => seq(
      optional($._modifiers),
      // `def` and `var` are variable modifiers (GroovyParser.g4 `variableModifier`).
      optional(choice('def', 'var')),
      // `newParser(... args)`: varargs need no type.
      optional(choice(field('type', choice($._type, $.varargs_type)), '...')),
      field('name', $._variable_name),
      optional(seq('=', field('default', $._expression))),
    ),

    varargs_type: $ => seq($._type, '...'),

    // §4 — enum. Closes murtaza64 #36 first half. Constants list
    // (optionally trailing-comma) optionally followed by `;` and
    // further class members. Constants may carry constructor
    // arguments (`RED(0xff0000)`); v1 supports that via the
    // optional argument_list.
    enum_declaration: $ => seq(
      optional($._modifiers),
      'enum',
      field('name', $.identifier),
      optional($.super_interfaces),
      field('body', $.enum_body),
    ),

    enum_body: $ => seq(
      '{',
      optional(seq(
        $.enum_constant,
        repeat(seq(',', $.enum_constant)),
        // A newline may end the constants, like a field declaration
        // (never right after a `,`: the list goes on).
        optional(choice(',', $._automatic_separator)),
      )),
      // Groovy allows the `;` after the constants to be left out.
      repeat($._class_member_item),
      '}',
    ),

    // `prec.dynamic`: the constants come first in an enum body, so
    // `@Deprecated OLD, NEW` there is constants, not an annotated field,
    // and after a `,` `B(x, y) { … }` is a constant, not a constructor
    // (GroovyParser.g4 `enumConstants` is greedy).
    enum_constant: $ => prec.dynamic(2, prec.right(seq(
      // `@Deprecated OLD,` (modifiers are accepted, as in a member
      // prefix, to keep one parse path for the two)
      optional($._modifiers),
      field('name', $.identifier),
      optional(field('arguments', $.argument_list)),
      // `RED { String toString() { 'r' } }`: a constant's own class body
      // (`prec.right`: the `{` opens it, not an initializer block).
      optional(field('body', $.class_body)),
    ))),

    // §4 — record (Groovy 4+). `record Name(Type a, Type b) [{ body }]`.
    // `record` is a contextual keyword — tree-sitter's word: directive
    // keeps `record` usable as a plain identifier elsewhere.
    record_declaration: $ => prec.right(seq(
      optional($._modifiers),
      'record',
      field('name', $.identifier),
      // `record Point(double x) implements Serializable { }`
      // (GroovyParser.g4 `classDeclaration`).
      field('components', $.record_components),
      optional($.super_interfaces),
      optional(field('body', $.class_body)),
    )),

    record_components: $ => seq(
      '(',
      optional(seq(
        $.record_component,
        repeat(seq(',', $.record_component)),
      )),
      ')',
    ),

    // `@Nullable String href`, `String name = 'x'`: annotations,
    // modifiers and a default, as on a parameter (GroovyParser.g4
    // `formalParameter`).
    record_component: $ => seq(
      optional($._modifiers),
      field('type', $._type),
      field('name', $.identifier),
      optional(seq('=', field('default', $._expression))),
    ),

    // §4 — package and import. Trailing `;` is optional in Groovy;
    // we accept both forms by not requiring it.
    package_declaration: $ => seq(
      // `@Configuration package a.b` (package-info.groovy), as on an import
      optional($._modifiers),
      'package',
      field('name', $.qualified_name),
    ),

    // §4 — `import [static] qualified.Name [.*] [as Alias]`.
    // `.*` is a single anonymous token so it lexes distinctly from
    // a continuation of qualified_name (`.identifier`). Wildcard
    // imports only appear in this position, so the lexer-wide
    // longest-match is safe.
    import_declaration: $ => seq(
      // `@Grab(...)` / `@GrabResolver(...)` annotate an import.
      optional($._modifiers),
      'import',
      optional('static'),
      field('name', $.qualified_name),
      optional(token('.*')),
      optional(seq('as', field('alias', $.identifier))),
    ),

    qualified_name: $ => seq(
      $.identifier,
      repeat(seq('.', $.identifier)),
    ),

    // §4 / §5.12 — `def x = …`, `var x = …`, and `Type x = …`.
    // The typed form requires every declarator to carry an
    // `= value` initializer; bare `Type x` without initializer
    // would conflict with method_invocation `Type(x)` and is
    // disallowed in v1. Multiple declarators per statement
    // (`def a = 1, b = 2`) are supported in all three forms.
    local_variable_declaration: $ => prec.right(choice(
      seq(
        choice('def', 'var'),
        // `def Type name` — the name must be on the type's line, so
        // `def x` NEWLINE `x = 1` stays two statements.
        optional(seq(field('type', $._type), $._sameline_ident)),
        $.variable_declarator,
        repeat(seq(',', $.variable_declarator)),
      ),
      // `String s = x`, `int start, end = 0`, `List<String> names`:
      // the scanner has already told `Type name` from a `foo bar`
      // command (Groovy's isInvalidLocalVariableDeclaration). As in
      // the forms above, the name is on the type's line: `a.b` NEWLINE
      // `c = 1` is two statements.
      seq(
        field('type', $._type),
        $._sameline_ident,
        $._declarator,
        repeat(seq(',', $._declarator)),
      ),
      // `final x = 1`, `final String s`, `@Field def x`,
      // `@Library('lib') _`: modifiers and annotations make the
      // declaration explicit, so the type and initializer are optional.
      // `def final x = 1`: `def` and `var` are modifiers too, so they may
      // come first (as in field_declaration).
      seq(
        choice(
          seq(choice('def', 'var'), declarationPrefix($)),
          seq(declarationPrefix($), optional(choice('def', 'var'))),
        ),
        optional(seq(field('type', $._type), $._sameline_ident)),
        $.variable_declarator,
        repeat(seq(',', $.variable_declarator)),
      ),
    )),

    _declarator: $ => choice(
      $._initialized_declarator,
      // A typed closure parameter's precedence: `{ int w, h` stays
      // open until `->` or the end of the statement decides.
      prec(PREC.ASSIGN + 1, field('name', $.identifier)),
      // `Record record`: contextual keywords as names, as in `_variable_name`.
      prec.dynamic(1, prec(-1, field('name', alias(choice('record', 'pipeline', 'var', 'trait'), $.identifier)))),
    ),

    _initialized_declarator: $ => seq(
      field('name', $._variable_name),
      '=',
      field('value', choice($._expression, $._command_value)),
    ),

    variable_declarator: $ => seq(
      field('name', $._variable_name),
      optional(choice(
        seq('=', field('value', choice($._expression, $._command_value))),
        $._declarator_sentinel,
      )),
    ),

    // `def (String a, int b) = list`: a multiple-assignment target may
    // carry a type.
    _typed_variable_declarator: $ => seq(
      field('type', $._type),
      field('name', $._variable_name),
    ),

    // Contextual keywords that are ordinary names outside their own
    // construct: `MapRecord record = …`, `return record`,
    // `pipeline = load 'x.groovy'`.
    _variable_name: $ => choice(
      $.identifier,
      // prec.dynamic: `MapRecord record = r` is one declaration, not
      // `MapRecord` followed by `record = r`.
      prec.dynamic(1, prec(-1, alias(choice('record', 'pipeline', 'var', 'trait'), $.identifier))),
    ),

    // §4 — `def (a, b) = expr`. Closes murtaza64 #22. v1 requires
    // the leading `def`; the no-`def` form `(a, b) = expr` lands
    // later (it shares a prefix with parenthesized_expression and
    // needs a conflict declaration).
    multi_assignment_declaration: $ => seq(
      // `final def (Utils u, Map m) = make()`
      optional($._modifiers),
      'def',
      '(',
      choice($.variable_declarator, alias($._typed_variable_declarator, $.variable_declarator)),
      repeat(seq(',', choice($.variable_declarator, alias($._typed_variable_declarator, $.variable_declarator)))),
      ')',
      '=',
      field('value', choice($._expression, $._command_value)),
    ),

    // §4 / §10 row #37 — Jenkins-style `pipeline { … }` block.
    // Closes murtaza64 #37 (pipeline as a regular statement, not
    // a file-trailer-only construct). The body is a closure, since
    // that's how Jenkins's DSL is shaped — `pipeline` is followed
    // by a closure literal with nested stages, steps, etc.
    pipeline_statement: $ => seq(
      'pipeline',
      field('body', $.closure),
    ),

    // §5.9 — annotation usage. Lands on its own here; class /
    // method / record / enum declarations gain an optional
    // leading `repeat($.annotation)` so a `@Foo @Bar class X { }`
    // attaches the annotations to the class node.
    annotation: $ => seq(
      '@',
      field('name', $.qualified_name),
      optional(field('arguments', $.argument_list)),
    ),

    for_in_statement: $ => seq(...forInHeader($), loopBody($, false)),
    _simple_for_in_statement: $ => seq(...forInHeader($), loopBody($, true)),

    // `take 2 pills`: an odd-length command chain ends with a property
    // read, `take(2).pills`.
    expression_statement: $ => choice(
      $._expression,
      alias($._command_chain_call, $.field_access),
      alias($._command_chain_invocation, $.method_invocation),
      alias($._command_call_after_call, $.method_invocation),
      alias($._command_call_after_invocation, $.method_invocation),
    ),

    // §3.2 PRIMARY — minimal alternative set for now. Every primary
    // expression form from §3.2 / §5 will land in this choice over
    // subsequent iterations.
    _expression: $ => choice(
      $.identifier,
      prec(-1, alias(choice('record', 'pipeline', 'var', 'trait'), $.identifier)),
      $.number_literal,
      $.string_literal,
      $.boolean_literal,
      $.null_literal,
      $.parenthesized_expression,
      $.unary_expression,
      $.list_literal,
      $.map_literal,
      $.closure,
      $.binary_expression,
      $.range_expression,
      $.identity_expression,
      $.spaceship_expression,
      $.regex_find_expression,
      $.regex_match_expression,
      $.ternary_expression,
      $.elvis_expression,
      $.logical_implication_expression,
      $.assignment_expression,
      $.power_expression,
      $.subscript_expression,
      $.safe_subscript_expression,
      $.method_invocation,
      $.update_expression,
      $.unary_update_expression,
      $.field_access,
      $.safe_navigation_expression,
      $.safe_chain_dot_expression,
      $.spread_dot_expression,
      $.method_pointer_expression,
      $.direct_field_access_expression,
      $.method_reference_expression,
      $.object_creation_expression,
      $.array_creation_expression,
      // `String[]` as a class literal: `[1] as Object[]` in a Spock
      // table, `Foo[].class`. Built without `_type`, so that `i<42`
      // never reads as the start of a generic type.
      // prec.dynamic(-1): `byte[] b = …` stays a declaration.
      prec.dynamic(-1, prec(-1, alias($._array_class_literal, $.array_type))),
      // A generic class literal: `@Scaffold(RestfulController<Book>)`,
      // `Map<String, String>.of()`. Only reachable through a type-shaped
      // `<…>` (see `_type_arguments_open`).
      prec.dynamic(-1, $.generic_type),
      $.lambda_expression,
      $.parenthesized_type_cast,
      $.cast_expression,
      $.membership_expression,
      $.instanceof_expression,
      $.switch_expression,
    ),

    // §4 — Groovy 4 switch-expression. Single rule for both classic
    // `case … :` and arrow `case … -> …` branches; arrow form
    // closes murtaza64 #36 (second half). Used as a statement via
    // expression_statement, or as an expression directly per the
    // §8.2 #36 regression.
    switch_expression: $ => seq(
      'switch',
      '(',
      field('value', $._expression),
      ')',
      field('body', $.switch_block),
    ),

    switch_block: $ => seq(
      '{',
      repeat(choice(
        $.switch_case,
        $.switch_arrow_case,
        $.switch_default,
      )),
      '}',
    ),

    switch_case: $ => seq(
      'case',
      field('value', $._expression),
      // `case 'a', 'b':` (Groovy 4)
      repeat(seq(',', $._expression)),
      ':',
      repeat($._case_statement_item),
    ),

    // The arrow body may be terminated by `;` (`case 1 -> foo();`),
    // matching the Java/Groovy `case L -> expr;` arrow form. The `;`
    // is anonymous and absorbed here rather than by the switch block,
    // which has no statement-list of its own.
    switch_arrow_case: $ => seq(
      'case',
      field('value', $._expression),
      repeat(seq(',', $._expression)),
      '->',
      $._arrow_case_body,
    ),

    // `case 1 -> a default -> b`: the next label may follow on the same
    // line (GroovyParser.g4 `switchBlockStatementExpressionGroup`).
    _arrow_case_body: $ => choice(
      seq(field('body', choice(alias($._case_block, $.block), $._compound_statement)), optional($._terminator)),
      seq(field('body', choice($._simple_statement, alias($._case_yield, $.yield_statement))), optional($._terminator)),
    ),

    switch_default: $ => seq(
      'default',
      choice(
        seq(':', repeat($._case_statement_item)),
        seq('->', $._arrow_case_body),
      ),
    ),

    // §3.2 — `x as Type`. RELATIONAL level (10), left-associative.
    // RHS is `_cast_type`, a `_type`-shaped sibling that swaps in
    // `_dotted_type` for `qualified_type` so the trailing
    // `.identifier` of `x as java.util.Map` extends the type
    // through every dot segment (instead of being claimed by
    // `field_access` at higher precedence than `cast_expression`).
    cast_expression: $ => prec.left(PREC.RELATIONAL, seq(
      field('value', $._expression),
      'as',
      field('type', $._cast_type),
    )),

    // §3.2.2 — RHS type of `as`, `instanceof`, and `!instanceof`.
    // Same alternatives as `_type` except `qualified_type` is
    // replaced by `_dotted_type`, whose tail shifts each dot at a
    // precedence tighter than `field_access`.
    _cast_type: $ => choice(
      alias($.identifier, $.type_identifier),
      $.array_type,
      alias($._dotted_type, $.qualified_type),
      $.generic_type,
      // `xs as java.io.File[]`
      alias($._dotted_array_type, $.array_type),
      // `x as java.util.concurrent.Callable<T>`
      alias($._dotted_generic_type, $.generic_type),
    ),

    _dotted_generic_type: $ => seq(
      field('base', alias($._dotted_type, $.qualified_type)),
      field('arguments', $.type_arguments),
    ),

    _dotted_array_type: $ => seq(
      choice(
        alias($._dotted_type, $.qualified_type),
        alias($._dotted_array_type, $.array_type),
      ),
      optional($._sameline_bracket),
      '[',
      ']',
    ),

    _dotted_type: $ => seq(
      alias($.identifier, $.type_identifier),
      $._dotted_type_tail,
    ),

    _dotted_type_tail: $ => prec.right(PREC.ACCESS + 1, seq(
      '.',
      alias($.identifier, $.type_identifier),
      optional($._dotted_type_tail),
    )),

    // §3.2 — `x in xs` and `x !in xs`. RELATIONAL level. Both
    // operators share one node kind; the `operator` field
    // distinguishes them. `!in` is wrapped in `token(prec(1, …))`
    // so it lexes as a single token despite the embedded space
    // requirement implied by §3.2.2's trailing-context rule —
    // Apache's `NOT_IN` predicate is approximated by requiring at
    // least one trailing whitespace, `[`, `(`, or `{` after `!in`.
    // §3.2 / §3.2.2 — `x in xs` and `x !in xs`. `!in` is a single
    // token whose match requires a trailing whitespace / bracket
    // character (Apache `NOT_IN` predicate) so `a !inXs` does not
    // mis-tokenise as `!in` followed by `Xs`.
    membership_expression: $ => {
      const ops = [
        'in',
        token(prec(1, seq('!in', /[ \t\r\n\[({]/))),
      ];
      return choice(...ops.map(op => prec.left(PREC.RELATIONAL, seq(
        field('element', $._expression),
        field('operator', op),
        field('collection', $._expression),
      ))));
    },

    // §3.2 / §3.2.2 — `x instanceof T` and `x !instanceof T`.
    // `!instanceof` is a single token whose match requires a
    // trailing whitespace (Apache `NOT_INSTANCEOF` predicate) so
    // `a !instanceofX` does not mis-tokenise as `!instanceof`
    // followed by identifier `X`.
    instanceof_expression: $ => {
      const ops = [
        'instanceof',
        token(prec(1, seq('!instanceof', /[ \t\r\n]/))),
      ];
      return choice(...ops.map(op => prec.left(PREC.RELATIONAL, seq(
        field('value', $._expression),
        field('operator', op),
        field('type', $._cast_type),
        // Pattern binding (Groovy 4): `x instanceof Foo foo`.
        optional(seq($._sameline_ident, field('name', $.identifier))),
      ))));
    },

    // §3.2 / §5.15 — `new Foo(args)`. We only handle the plain
    // constructor-call form here; array creation `new Foo[10]`,
    // generic types, and array initialisers land later. PREC.PRIMARY
    // so it composes with the access tier from the left
    // (`new Foo().bar`).
    // No associativity: `new Foo(x) { … }` forks (declared conflict)
    // between an anonymous class body and a trailing closure argument,
    // and the class body wins (prec.dynamic) whenever it parses.
    object_creation_expression: $ => prec(PREC.PRIMARY, seq(
      'new',
      // `new @Ann Foo<@Ann T>()`: type annotations (GroovyParser.g4 `createdName`)
      repeat($.annotation),
      field('type', $._type),
      field('arguments', $.argument_list),
      // Anonymous inner class: `new Runnable() { void run() { … } }`.
      optional(prec.dynamic(1, field('body', $.class_body))),
    )),

    // `new byte[16]`, `new int[n][m]`, `new String[] { 'a', 'b' }`,
    // `new int[0][]`.
    array_creation_expression: $ => prec.right(PREC.PRIMARY, seq(
      'new',
      field('type', choice(
        alias($.identifier, $.type_identifier),
        $.qualified_type,
        $.generic_type,
      )),
      choice(
        seq(
          repeat1(field('dimensions', $.dimensions_expr)),
          repeat(seq(optional($._sameline_bracket), '[', ']')),
        ),
        seq(
          repeat1(seq(optional($._sameline_bracket), '[', ']')),
          field('value', $.array_initializer),
        ),
      ),
    )),

    _array_class_literal: $ => seq(
      choice(
        alias($.identifier, $.type_identifier),
        alias($._array_class_literal, $.array_type),
      ),
      $._sameline_bracket,
      '[',
      ']',
    ),

    dimensions_expr: $ => seq(optional($._sameline_bracket), '[', $._expression, ']'),

    // prec(2): nested `{ }` in an initializer is an initializer, not a
    // block or closure statement.
    array_initializer: $ => prec(2, seq(
      '{',
      optional(seq(
        choice($._expression, $.array_initializer),
        repeat(seq(',', choice($._expression, $.array_initializer))),
        optional(','),
      )),
      '}',
    )),

    // §5.15 — C-style cast `(Foo) x`. Distinct from
    // `parenthesized_expression` followed by something (resolved
    // by tree-sitter's GLR; declared as a conflict if needed).
    // PREC.UNARY right-associative so `(Foo) -x` parses as
    // `(Foo)(-x)` and the type binds to the rightward expression.
    // prec.dynamic: as in Groovy (GroovyParser.g4 `castExprAlt` comes
    // before `postfixExprAlt`), `(int) (a / b)` is a cast, not a call
    // on a parenthesised expression.
    // The value is on the line of the `)` (GroovyParser.g4 `castExprAlt`
    // has no `nls`): `xs << (closure)` NEWLINE `xs << y` is no cast.
    parenthesized_type_cast: $ => prec.dynamic(1, prec.right(PREC.UNARY, seq(
      '(',
      field('type', $._type),
      ')',
      $._sameline_any,
      field('value', $._expression),
    ))),

    // §4 — `_type`. Supports unqualified type identifiers,
    // qualified types (`java.util.List`), array types
    // (`int[]`, `String[][]`), and generic types (`List<String>`,
    // `Map<String, Integer>`). `generic_type` always carries explicit
    // angle brackets, so it never competes with comparison operators
    // in expression context (which only reach `_type` through a
    // separate parse stack).
    _type: $ => choice(
      alias($.identifier, $.type_identifier),
      $.array_type,
      $.qualified_type,
      $.generic_type,
    ),

    // Near-twin of `_dotted_type` below; the two cannot be merged
    // without breaking either field-access (which needs
    // `qualified_type` to NOT outrank `field_access`) or
    // cast / instanceof RHS (which needs `_dotted_type` to outrank
    // `field_access`). Edits here should be mirrored in
    // `_dotted_type` / `_dotted_type_tail`.
    qualified_type: $ => prec.left(seq(
      alias($.identifier, $.type_identifier),
      repeat1(seq('.', alias($.identifier, $.type_identifier))),
    )),

    array_type: $ => prec(PREC.ARRAY_TYPE, seq(
      $._type,
      // `String @NonNull []`: an annotated dimension (GroovyParser.g4 `emptyDims`)
      optional(choice($._sameline_bracket, repeat1($.annotation))),
      '[',
      ']',
    )),

    // §4 / §5.14 — Java-style generic type arguments. Allows nested
    // generics (`Map<String, List<Integer>>`) and bounded wildcards
    // (`? extends Foo`, `? super Bar`). The `<` is `token.immediate`
    // so it only matches when the angle bracket directly follows the
    // base name with no intervening whitespace — `a < b` still parses
    // as a binary expression because of the space before `<`.
    generic_type: $ => prec.right(PREC.ARRAY_TYPE, seq(
      field('base', choice(
        alias($.identifier, $.type_identifier),
        $.qualified_type,
      )),
      // `<>` is the diamond of `new ArrayList<>()`.
      field('arguments', choice($.type_arguments, $.diamond)),
    )),

    diamond: _ => token.immediate('<>'),

    type_arguments: $ => seq(
      alias($._type_arguments_open, '<'),
      $._type_argument,
      repeat(seq(',', $._type_argument)),
      '>',
    ),

    // `Map<String, @Nullable String>` (GroovyParser.g4 `typeArgument:
    // annotationsOpt type`).
    _type_argument: $ => seq(
      repeat($.annotation),
      choice($._type, $.wildcard),
    ),

    wildcard: $ => seq(
      '?',
      optional(seq(
        choice('extends', 'super'),
        repeat($.annotation),
        $._type,
      )),
    ),

    // §3.1 ACCESS tier / §3.2 — seven distinct node kinds for the
    // dot family. All at PREC.ACCESS left-associative so chains like
    // `a.b.c` parse `(a.b).c`. Right operand is the property /
    // field / method name (an identifier; method_reference also
    // accepts the `new` keyword per §5.14). Each operator emits a
    // unique node kind so downstream tooling (`get_op_type()`) can
    // discriminate without tree-shape heuristics.

    field_access: $ => prec.left(PREC.ACCESS, seq(
      field('object', $._expression),
      '.',
      // `Collections.<String>emptyList()`: explicit method type arguments.
      optional($.type_arguments),
      field('field', $._property_name),
    )),

    safe_navigation_expression: $ => prec.left(PREC.ACCESS, seq(
      field('object', $._expression),
      '?.',
      field('property', $._property_name),
    )),

    // Groovy 4+ — see SPECIFICATION.md §3.2. Unlike `?.`, which only
    // short-circuits when the immediate receiver is null, `??.`
    // propagates null through the whole chain.
    safe_chain_dot_expression: $ => prec.left(PREC.ACCESS, seq(
      field('object', $._expression),
      '??.',
      field('property', $._property_name),
    )),

    spread_dot_expression: $ => prec.left(PREC.ACCESS, seq(
      field('object', $._expression),
      '*.',
      field('property', $._property_name),
    )),

    method_pointer_expression: $ => prec.left(PREC.ACCESS, seq(
      field('object', $._expression),
      '.&',
      field('method', $._property_name),
    )),

    direct_field_access_expression: $ => prec.left(PREC.ACCESS, seq(
      field('object', $._expression),
      // `a.@f`, null-safe `a?.@f`, spread `list*.@f`.
      choice('.@', '?.@', '*.@'),
      field('field', $._property_name),
    )),

    // §5.2 — property / method names after a dot operator (or as a
    // method declaration name) can be either an identifier or a
    // *quoted identifier*: a string literal that escapes spaces,
    // keywords, or special chars. `map."key with spaces"` and
    // `def "abstract"() { … }` both rely on this.
    _method_name: $ => choice(
      reserved('method_name', $.identifier),
      alias($.string_literal, $.quoted_identifier),
      // `def record(String s)`.
      prec(-1, alias(choice('record', 'pipeline', 'var', 'trait'), $.identifier)),
    ),

    _property_name: $ => choice(
      $.identifier,
      alias($.string_literal, $.quoted_identifier),
      // `map.(key) = v`, `p?.(name)`: a computed name (GroovyParser.g4
      // `dynamicMemberName: parExpression | gstring`).
      $.parenthesized_expression,
      // `Foo.class` (class literal).
      alias('class', $.identifier),
      // `def record(String s)`, `x.pipeline`.
      prec(-1, alias(choice('record', 'pipeline', 'var', 'trait'), $.identifier)),
    ),

    // §5.14 — method reference. Groovy 3+. The RHS is either an
    // identifier (`String::length`) or the `new` keyword
    // (`Foo::new`).
    method_reference_expression: $ => prec.left(PREC.ACCESS, seq(
      field('target', $._expression),
      '::',
      field('name', choice(
        $.identifier,
        'new',
        alias($.string_literal, $.quoted_identifier),
      )),
    )),

    // §3.2 — postfix `++` / `--`. Distinct node kind from the
    // prefix form (`unary_update_expression`) per the spec table.
    // PREC.POSTFIX, left-associative.
    update_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('operand', $._expression),
      field('operator', choice('++', '--')),
    )),

    // §3.2 — prefix `++` / `--`. Apache groups these with UNARY_ADD
    // (level 3); we use PREC.UNARY to match.
    unary_update_expression: $ => prec.right(PREC.UNARY, seq(
      field('operator', choice('++', '--')),
      field('operand', $._expression),
    )),

    // §3.2 POSTFIX / §3.2.1 — `f(args)` and the subscript-yielding-
    // callable composition `arr[i](args)`. The callee slot is any
    // expression so subscript / future field_access / future
    // safe_navigation chains compose naturally. PREC.POSTFIX
    // matches subscript so chains like `obj[i](x)[j]` work.
    method_invocation: $ => choice(
      prec.left(PREC.POSTFIX, seq(
        field('function', $._expression),
        field('arguments', $.argument_list),
      )),
      // Trailing closure: `stage('x') { … }`, `xs.each { … }`,
      // `list.collect { it * 2 }.sum()`. A bare `name { … }` at
      // statement start stays a command_chain (pinned by the corpus).
      // Every closure that follows is an argument of the same call,
      // `and { a } { b }` is `and({ a }, { b })` (AstBuilder
      // visitPathElement), hence `prec.right`.
      prec.right(PREC.POSTFIX + 1, seq(
        field('function', $._expression),
        field('arguments', $.argument_list),
        $._trailing_closures,
      )),
      prec.dynamic(-1, prec.right(PREC.POSTFIX + 1, seq(
        field('function', $._expression),
        field('arguments', $.closure),
        optional($._trailing_closures),
      ))),
    ),

    // The closures that follow a call, `and { a } { b } { c }`. Right
    // recursion rather than `repeat`, so that `prec.right` keeps every
    // closure in the same call (the left-recursive repeat rule has no
    // precedence of its own, and `{ c }` started a call on the result).
    _trailing_closures: $ => prec.right(PREC.POSTFIX + 1, seq(
      $.closure,
      optional($._trailing_closures),
    )),

    // Java-style lambda (Groovy 3+): `x -> x * 2`, `(a, b) -> a + b`,
    // `() -> { … }`.
    // At the start of a closure body `{ x -> … }` is the closure's
    // parameter list, never a lambda statement: hence prec.dynamic(-1).
    // Static precedence 0: where `->` may also follow a plain expression
    // (`case FOO -> …`, a closure parameter default) GLR keeps both and
    // the non-lambda reading wins.
    lambda_expression: $ => prec.dynamic(-1, prec.right(0, seq(
      field('parameters', choice(
        $.identifier,
        alias($._lambda_parameters, $.formal_parameters),
      )),
      '->',
      field('body', choice($.block, $._expression)),
    ))),

    _lambda_parameters: $ => seq(
      '(',
      optional(seq(
        alias($._lambda_parameter, $.formal_parameter),
        repeat(seq(',', alias($._lambda_parameter, $.formal_parameter))),
      )),
      ')',
    ),

    _lambda_parameter: $ => seq(
      optional($._modifiers),
      optional(choice('def', 'var')),
      optional(field('type', $._type)),
      field('name', $.identifier),
      // `(Foo a, Bar b = null) -> …` (GroovyParser.g4 `formalParameter`)
      optional(seq('=', field('default', $._expression))),
    ),

    // §3.2 / §5.11 — argument list. Positional args are `_expression`;
    // named args (Groovy's `k: v` in call position) are `map_entry`
    // aliased to `named_argument` so downstream tools can tell them
    // apart from positional values. Spread (`*expr`) lands later.
    argument_list: $ => seq(
      '(',
      optional(choice(
        seq(
          $._argument,
          repeat(seq(',', $._argument)),
          optional(','),
        ),
        // `or(b(e) or(c(e)))`: one command expression is a parenthesised
        // argument (GroovyParser.g4 `argumentList` -> `parExpression`).
        $._parenthesized_command,
      )),
      ')',
    ),

    _parenthesized_command: $ => choice(
      $.command_chain,
      alias($._command_call_after_call, $.method_invocation),
      alias($._command_call_after_invocation, $.method_invocation),
    ),

    _argument: $ => choice(
      $._expression,
      // `@Outer(@Inner)`: an annotation as an annotation value.
      $.annotation,
      // `f(*: options)`: spread a map into named arguments.
      $.spread_map_entry,
      alias($.map_entry, $.named_argument),
      $.spread_arguments,
    ),

    // §5.11 — `*expr` only inside argument list / list literal.
    // Distinct from a binary `*` because the LHS is absent.
    spread_arguments: $ => seq(
      '*',
      field('value', $._expression),
    ),

    // §3.1 POSTFIX / §3.2 — subscript and safe-subscript. The
    // distinction `arr?[k]` (safe) vs `arr[k]` (regular) is the
    // explicit ask of dekobon #247 for the `?[]` row. Both at
    // PREC.POSTFIX, left-associative — `a[b][c]` parses as
    // `(a[b])[c]`.
    // The `[` must be on the object's line: `f()` NEWLINE `[1, 2].each
    // { … }` is a call followed by a list, as in Groovy.
    subscript_expression: $ => choice(
      prec.left(PREC.POSTFIX, seq(
        field('object', $._expression),
        $._sameline_bracket,
        '[',
        field('index', $._expression),
        // `bean.properties['a', 'b']`: further indices.
        repeat(seq(',', $._expression)),
        ']',
      )),
      // `[][]`: an empty index is a `getAt([])` call (GroovyParser.g4
      // `indexPropertyArgs`), the index an empty list; after a type name,
      // `Foo[]` is an array type.
      prec.dynamic(-1, prec.left(PREC.POSTFIX, seq(
        field('object', $._expression),
        $._sameline_bracket,
        field('index', alias($._empty_index, $.list_literal)),
      ))),
    ),

    _empty_index: _ => seq('[', ']'),

    // `?[` is one token. `a ? [b] : c` (with space) still parses
    // as ternary plus list because tree-sitter's lexer never
    // crosses a whitespace boundary to extend a multi-char token.
    safe_subscript_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('object', $._expression),
      '?[',
      field('index', $._expression),
      ']',
    )),

    // §3.1 level 2 / §3.2 — `**`. Distinct node kind so metric tools
    // count power separately from multiplicative ops. Right-assoc
    // per Apache: `1 ** 2 ** 3` parses as `1 ** (2 ** 3)`. POWER
    // binds tighter than UNARY (+ -) but looser than UNARY_NOT
    // (! ~) — see PREC table comments.
    power_expression: $ => prec.right(PREC.POWER, seq(
      field('left', $._expression),
      '**',
      field('right', $._expression),
    )),

    // §3.1 level 13.5 / §3.2 — `==>`. Right-associative per Apache
    // (`<assoc=right>`), distinct node kind so downstream tools can
    // discriminate from `=>` (lambda arrow, not yet wired).
    logical_implication_expression: $ => prec.right(PREC.IMPLICATION, seq(
      field('left', $._expression),
      '==>',
      field('right', $._expression),
    )),

    // §3.1 level 15 / §3.2 — single `assignment_expression` node
    // covers every augmented form (`+=`, `-=`, `*=`, `/=`, `%=`,
    // `**=`, `<<=`, `>>=`, `>>>=`, `&=`, `^=`, `|=`) plus plain `=`
    // and Elvis-assign `?=`. The operator field distinguishes them.
    // Right-associative per Apache. ASSIGN is the loosest precedence
    // tier and binds looser than CONDITIONAL above it.
    assignment_expression: $ => {
      const ops = [
        '=',
        '+=', '-=', '*=', '/=', '%=', '**=',
        '<<=', '>>=', '>>>=',
        '&=', '^=', '|=',
        '?=',
      ];
      return choice(
        ...ops.map(op => prec.right(PREC.ASSIGN, seq(
          field('left', $._expression),
          field('operator', op),
          field('right', choice($._expression, $._command_value)),
        ))),
        // Multiple assignment: `(a, b) = [1, 2]`.
        // `@ApiResponse(content = @Content(…))`: annotation value.
        prec.right(PREC.ASSIGN, seq(
          field('left', $._expression),
          field('operator', '='),
          field('right', $.annotation),
        )),
        prec.right(PREC.ASSIGN, seq(
          field('left', $.tuple_expression),
          field('operator', '='),
          field('right', choice($._expression, $._command_value)),
        )),
      );
    },

    // §3.1 level 14 / §3.2 — ternary and Elvis share the CONDITIONAL
    // precedence level and are both right-associative. Apache groups
    // them in one `conditionalExprAlt` so `a ? b ?: c : d` parses as
    // `a ? (b ?: c) : d` because the middle slot recursively re-enters
    // the same precedence level. We replicate this with two distinct
    // rules at PREC.CONDITIONAL; right-associativity + recursion via
    // `$._expression` give the same result.
    //
    // elvis_expression is the headline ask of
    // dekobon/big-code-analysis #246: downstream tools need to
    // discriminate elvis from ternary by node kind alone.
    ternary_expression: $ => prec.right(PREC.CONDITIONAL, seq(
      field('condition', $._expression),
      '?',
      field('consequence', $._expression),
      ':',
      field('alternative', $._expression),
    )),

    elvis_expression: $ => prec.right(PREC.CONDITIONAL, seq(
      field('value', $._expression),
      '?:',
      field('default', $._expression),
    )),

    // §3.2 — distinct-node ops that share precedence with existing
    // binary_expression tiers but emit unique node kinds per the
    // operator-coverage matrix. The integration target (`get_op_type()`
    // in dekobon/big-code-analysis) needs to discriminate these by
    // node kind alone, not by tree-shape heuristics.

    // §3.2 range_expression — inclusive `..`, exclusive `..<` (right),
    // exclusive `<..` (left), exclusive `<..<` (both). SHIFT_OR_RANGE
    // precedence level, left-associative.
    range_expression: $ => {
      const ranges = ['..', '..<', '<..', '<..<'];
      return choice(...ranges.map(op => prec.left(PREC.SHIFT_OR_RANGE, seq(
        field('start', $._expression),
        field('operator', op),
        field('end', $._expression),
      ))));
    },

    // §3.2 identity_expression — `===` (identity) and `!==`
    // (non-identity), EQUALITY level. Per Apache, these live in
    // the equality alternative.
    identity_expression: $ => {
      const ops = ['===', '!=='];
      return choice(...ops.map(op => prec.left(PREC.EQUALITY, seq(
        field('left', $._expression),
        field('operator', op),
        field('right', $._expression),
      ))));
    },

    // §3.2 spaceship_expression — `<=>`, EQUALITY level. Three-way
    // comparison; no `operator` field since there is only one form.
    spaceship_expression: $ => prec.left(PREC.EQUALITY, seq(
      field('left', $._expression),
      '<=>',
      field('right', $._expression),
    )),

    // §3.2 regex_find_expression — `=~`, EQUALITY level. Matches a
    // pattern at any position. Fields are `subject` / `pattern` so
    // downstream tools can tell the regex-bearing operand from the
    // input expression.
    regex_find_expression: $ => prec.left(PREC.EQUALITY, seq(
      field('subject', $._expression),
      '=~',
      field('pattern', $._expression),
    )),

    // §3.2 regex_match_expression — `==~`, EQUALITY level. Anchored
    // whole-string match. Same field shape as regex_find_expression.
    regex_match_expression: $ => prec.left(PREC.EQUALITY, seq(
      field('subject', $._expression),
      '==~',
      field('pattern', $._expression),
    )),

    // §3.2 — single binary_expression node with an `operator` field
    // for every Java-shaped binary operator (per §3.2 table row 1).
    // Apache groups arithmetic operators across two precedence
    // levels (MUL: * / %, ADD: + -); we keep them on one rule with
    // distinct precedence numbers so the *node kind* stays uniform
    // while the precedence ladder matches Apache exactly.
    //
    // Currently covers ADDITIVE and MULTIPLICATIVE. Shift/range,
    // relational, equality, bitwise, and logical levels join this
    // rule in later iterations — each is a single line addition.
    binary_expression: $ => {
      /* eslint-disable no-multi-spaces --
       * Aligned columns make the precedence ladder readable.
       */
      const ops = [
        // ADDITIVE — §3.1 level 5
        ['+',   PREC.ADDITIVE],
        ['-',   PREC.ADDITIVE],
        // MULTIPLICATIVE — §3.1 level 4
        ['*',   PREC.MULTIPLICATIVE],
        [alias($._division_operator, '/'), PREC.MULTIPLICATIVE],
        ['%',   PREC.MULTIPLICATIVE],
        // SHIFT — §3.1 level 6. Ranges (`..`, `..<`, etc.) share
        // this precedence level but use distinct node kinds, so
        // they live in their own rule (lands later).
        ['<<',  PREC.SHIFT_OR_RANGE],
        ['>>',  PREC.SHIFT_OR_RANGE],
        ['>>>', PREC.SHIFT_OR_RANGE],
        // RELATIONAL — §3.1 level 7. `in`, `!in`, `instanceof`,
        // `!instanceof`, and `as` share this level but emit
        // distinct node kinds (`membership_expression`,
        // `instanceof_expression`, `cast_expression`), so they
        // land in their own rules later.
        ['<',   PREC.RELATIONAL],
        ['<=',  PREC.RELATIONAL],
        ['>',   PREC.RELATIONAL],
        ['>=',  PREC.RELATIONAL],
        // EQUALITY — §3.1 level 8. `===`, `!==`, `<=>`, `=~`,
        // `==~` share this level but emit distinct node kinds.
        ['==',  PREC.EQUALITY],
        ['!=',  PREC.EQUALITY],
        // BITWISE — §3.1 levels 9, 10, 11 (each tighter than the
        // next: & < ^ < | by precedence).
        ['&',   PREC.BITWISE_AND],
        ['^',   PREC.BITWISE_XOR],
        ['|',   PREC.BITWISE_OR],
        // LOGICAL — §3.1 levels 12, 13 (&& tighter than ||).
        ['&&',  PREC.LOGICAL_AND],
        ['||',  PREC.LOGICAL_OR],
      ];
      /* eslint-enable no-multi-spaces */
      return choice(...ops.map(([op, p]) => prec.left(p, seq(
        field('left', $._expression),
        field('operator', op),
        field('right', $._expression),
      ))));
    },

    // §5.8 — closure expression. `{ -> }` is the explicit no-parameter
    // form; `{ a, b -> body }` has identifier parameters;
    // `{ String a, int b -> body }` has typed parameters; `{ body }`
    // has no `->` and an implicit `it` parameter (we do NOT emit a
    // synthetic `it` per §5.8). Default values and varargs land later.
    closure: $ => seq(
      '{',
      optional($.closure_parameters),
      repeat($._statement_item),
      '}',
    ),

    closure_parameters: $ => seq(
      optional(seq(
        $.closure_parameter,
        repeat(seq(',', $.closure_parameter)),
      )),
      '->',
    ),

    // prec(PREC.ASSIGN + 1): `{ x -> … }` opens with a closure
    // parameter, not with a lambda expression statement. `{ ... values -> }`:
    // varargs need no type.
    closure_parameter: $ => {
      const type = field('type', choice($._type, $.varargs_type));
      const name = choice(
        $.identifier,
        prec(-1, alias(choice('record', 'pipeline', 'var', 'trait'), $.identifier)),
      );
      // A local declaration may have produced the same-line marker
      // before the name; accept it.
      const typed = seq(type, optional($._sameline_ident));
      const declared = choice(
        seq($._modifiers, optional(choice('def', 'var'))),
        choice('def', 'var'),
        seq($._modifiers, optional(choice('def', 'var')), typed),
        seq(choice('def', 'var'), typed),
      );
      return choice(
        // Inlined name (not `_variable_name`) so that this rule's
        // precedence decides `{ x -> …}` at the name itself.
        prec(PREC.ASSIGN + 1, seq(optional(choice(typed, '...')), field('name', name))),
        // `{ def a, b -> … }` reads as the declaration `def a, b` until
        // `->` or the end of the line: no static precedence, GLR decides.
        seq(declared, field('name', name)),
        // `{ String a, String b = 'x' -> … }`: no static precedence, so
        // GLR keeps `{ x = 1 }` (an assignment) alive next to it.
        seq(optional(choice(typed, '...', declared)), field('name', $.identifier), '=', field('default', $._expression)),
      );
    },

    // §3.2 PRIMARY / §5.13 — list literal with trailing-comma support.
    // Empty list is `[]`; the empty map literal is the distinct `[:]`
    // form (see map_literal). Tree-sitter splits the parse between
    // list_literal and map_literal until a `:` or `]` disambiguates;
    // the conflict declaration above keeps both alternatives alive.
    list_literal: $ => seq(
      '[',
      optional(seq(
        choice($._expression, $.spread_arguments, $.annotation),
        repeat(seq(',', choice($._expression, $.spread_arguments, $.annotation))),
        optional(','),
      )),
      ']',
    ),

    // §3.2 PRIMARY / §5.3 — map literal. `[:]` is the empty map;
    // anything else is one-or-more `key: value` entries. The
    // distinction between map_entry and a labelled statement is
    // contextual — labels are statement-start-only (see §5.3 and
    // the LABEL_COLON scanner branch), so inside `[ … ]` a `:` after
    // an identifier is always a map key separator.
    map_literal: $ => {
      const entry = choice($.map_entry, $.spread_map_entry);
      return seq(
        '[',
        choice(
          ':',
          seq(
            entry,
            repeat(seq(',', entry)),
            optional(','),
          ),
        ),
        ']',
      );
    },

    map_entry: $ => seq(
      field('key', choice($._expression, $._keyword_map_key)),
      ':',
      field('value', $._expression),
    ),

    // `[switch: 'on']`, `f(new: x)`: a keyword names the key
    // (GroovyParser.g4 `mapEntryLabel: keywords | primary`). The other
    // keywords cannot start an expression, so they are lexed as names
    // there already.
    _keyword_map_key: $ => alias(choice('switch', 'new'), $.identifier),

    // §5.11 — `*: expr` only inside a map literal. `*:` is a single
    // anonymous token (longest-match keeps it intact); a bare `*`
    // followed by a `:` colon outside this context would have to be
    // syntactically impossible by the surrounding rules.
    spread_map_entry: $ => seq(
      // `[*  : m]`: two tokens in Groovy (`MUL COLON`), spaces allowed.
      choice('*:', seq('*', ':')),
      field('value', $._expression),
    ),

    tuple_expression: $ => seq(
      '(',
      $.identifier,
      repeat1(seq(',', $.identifier)),
      ')',
    ),

    // §3.2 PRIMARY — `( expr )`. Distinct from `parenthesized_type_cast`
    // (§5.15), which lands once we have `_type`. The parser disambiguates
    // by what's inside the parens.
    // `return (run service: 'x', with: m)`: a command too (GroovyParser.g4
    // `parExpression: LPAREN enhancedStatementExpression rparen`), as the
    // scanner tells it at statement start; never a bare `Type name`, which
    // is a lambda parameter here (`(String s) -> s`).
    parenthesized_expression: $ => seq('(', choice($._expression, $._parenthesized_command), ')'),

    // §3.2 — single `unary_expression` node kind but two precedence
    // alternatives, matching Apache §3.1:
    //   UNARY_NOT (`!` `~`)  — level 16, tighter than POWER (15),
    //                          so `~2 ** 3` parses as `(~2) ** 3`.
    //   UNARY     (`+` `-`)  — level 14, looser than POWER (15),
    //                          so `-2 ** 3` parses as `-(2 ** 3)`.
    // Both alternatives produce the same node kind, so downstream
    // tools see one consistent shape and discriminate by operator.
    unary_expression: $ => choice(
      prec.right(PREC.UNARY_NOT, seq(
        field('operator', choice('!', '~')),
        field('operand', $._expression),
      )),
      prec.right(PREC.UNARY, seq(
        field('operator', choice('+', '-')),
        field('operand', $._expression),
      )),
    ),

    // §3.2 PRIMARY — boolean and null are keywords in Groovy. The
    // `word: $.identifier` directive above lets tree-sitter resolve
    // the keyword-vs-identifier ambiguity automatically: a literal
    // 'true' / 'false' / 'null' that matches the identifier regex
    // is reclassified as the keyword token when one of these rules
    // is the only legal next reduction.
    boolean_literal: _ => choice('true', 'false'),

    null_literal: _ => 'null',

    // §5.7 — string flavours. Single and triple-single never
    // interpolate. Double-quoted and triple-double interpolate
    // `$identifier(.identifier)*` and `${expression}` as structured
    // children, so consumers can walk into the GString's expression
    // segments. Slashy bodies and dollar-slashy bodies remain flat
    // tokens (their internal `$` is rare in practice and the
    // scanner cannot interrupt a slashy mid-body without per-flavor
    // state).
    string_literal: $ => choice(
      $._single_quoted_string,
      $._triple_single_quoted_string,
      $._double_quoted_string,
      $._triple_double_quoted_string,
      $._dollar_slashy_string,
      $._slashy_string,
    ),

    // §5.7 — slashy regex `/.../`. The opening `/` is emitted by
    // the external scanner (after the context guard from §5.4 / §6.2
    // and a lookahead that confirms a closing `/` exists on the same
    // line). The body is parsed as `gstringPart` so `$identifier` and
    // `${expr}` segments expose the same structured children as
    // double-quoted GStrings. The closing `/` is `token.immediate`
    // so it cannot skip whitespace between the body and the closer.
    _slashy_string: $ => seq(
      $._slashy_string_start,
      repeat(gstringPart($, $._slashy_text)),
      token.immediate('/'),
    ),

    // Newlines are allowed: the scanner only opens a slashy string
    // across lines where an operator cannot appear (`f(/a
    // b/)`), so the body always has a closing `/`.
    // Only `\/` is an escape in a slashy string; any other backslash is
    // literal, so `\\/` is a backslash followed by an escaped slash.
    _slashy_text: _ => token.immediate(repeat1(choice(
      /[^\/\\$]/,
      /\\\//,
      /\\/,
    ))),

    _single_quoted_string: _ => token(seq(
      '\'',
      repeat(choice(
        /[^'\\\n\r]/,
        /\\[\s\S]/,
      )),
      '\'',
    )),

    _triple_single_quoted_string: _ => token(seq(
      '\'\'\'',
      repeat(choice(
        /[^'\\]/,
        /\\[\s\S]/,
        /'[^']/,
        /''[^']/,
      )),
      '\'\'\'',
    )),

    // §5.7 / §6.3 — double-quoted GString. The opening `"` is
    // tokenised separately from the body so that `$identifier` and
    // `${expr}` segments parse as proper child nodes. The text
    // fragment stops before any `$`, so `$identifier` and `${expr}`
    // get a chance to match; literal `$` (followed by `"` or a
    // digit etc.) is recovered as `$` plus the fallback shape.
    _double_quoted_string: $ => seq(
      '"',
      repeat(gstringPart($, $._gstring_text)),
      token.immediate('"'),
    ),

    _gstring_text: _ => token.immediate(repeat1(choice(
      /[^"\\$\n\r]/,
      /\\[\s\S]/,
    ))),

    // Bare `$` inside a GString body that does not start a valid
    // interpolation (`$"`, `$5`, `$$`, `$ `) is matched as a one-
    // char literal fragment. This rule must have lower precedence
    // than `_gstring_dollar_path` so `$name` still wins.
    _gstring_literal_dollar: _ => token.immediate(prec(-1, /\$/)),

    // §5.7 — triple-double GString. Like `_double_quoted_string`
    // but newlines and embedded `"` / `""` are part of the body.
    _triple_double_quoted_string: $ => seq(
      '"""',
      repeat(choice(
        gstringPart($, $._triple_gstring_text),
        alias($._triple_gstring_quote, $.string_fragment),
      )),
      token.immediate('"""'),
    ),

    _triple_gstring_text: _ => token.immediate(repeat1(choice(
      /[^"\\$]/,
      /\\[\s\S]/,
      /"[^"\\$]/,
      /""[^"\\$]/,
    ))),

    // One or two quotes before `\` or `$` (`"\${x}"`, `"$y"` inside a
    // triple-quoted GString): kept apart so the escape or interpolation
    // that follows is still recognised. Longest match keeps the closing
    // `"""` ahead of it.
    _triple_gstring_quote: _ => token.immediate(prec(-1, /""?/)),

    // §5.7 — `$identifier(.identifier)*` interpolation. The whole
    // `$identifier...` shape is matched as a single immediate token
    // so the `$` only consumes when followed by an identifier start;
    // `_gstring_literal_dollar` handles the lone-`$` fallback above.
    gstring_dollar_interpolation: $ => seq(
      field('value', alias(
        $._gstring_dollar_path,
        $.identifier,
      )),
    ),

    _gstring_dollar_path: _ => token.immediate(
      /\$[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*/,
    ),

    // §5.7 / §6.3 — `${expression}` interpolation.
    gstring_brace_interpolation: $ => seq(
      token.immediate('${'),
      // `"${-> x}"` is a lazily evaluated interpolation.
      optional('->'),
      // `"${ tool 'jdk17' }"`: a command expression is allowed too.
      field('value', choice($._expression, $._command_value)),
      '}',
    ),

    // §5.7 — `$/...$/` dollar-slashy strings. The body is parsed
    // through `gstringPart` so `$identifier` and `${expr}` segments
    // expose structured children. `_dollar_slashy_text` consumes
    // every literal-text alternative: `/X` where X is not `$`,
    // `$$` (literal `$`), `$/` (literal `/`), and any other
    // non-`/` non-`$` char. The closer `/$` is `token.immediate`
    // so it always wins over text when `/` is followed by `$`.
    _dollar_slashy_string: $ => seq(
      '$/',
      repeat(gstringPart($, $._dollar_slashy_text)),
      token.immediate('/$'),
    ),

    _dollar_slashy_text: _ => token.immediate(repeat1(choice(
      /[^/$]/,
      /\/[^$]/,
      /\$\$/,
      /\$\//,
    ))),

    // §5.1 — hex (0x…), binary (0b…), decimal int / float / scientific,
    // each with optional type suffix from { G g L l I i D d F f }.
    // Underscores between digits are accepted permissively (the spec
    // forbids leading/trailing `_`, but that is a semantic check,
    // not a grammar one — see §1.2).
    number_literal: _ => token(choice(
      /0[xX][0-9a-fA-F_]+[GgLlIi]?/,
      /0[bB][01_]+[GgLlIi]?/,
      /[0-9][0-9_]*\.[0-9][0-9_]*([eE][+-]?[0-9][0-9_]*)?[GgFfDd]?/,
      /[0-9][0-9_]*[eE][+-]?[0-9][0-9_]*[GgFfDd]?/,
      /[0-9][0-9_]*[GgLlIiDdFf]?/,
      // `.5`, `.05D`
      /\.[0-9][0-9_]*([eE][+-]?[0-9][0-9_]*)?[GgFfDd]?/,
    )),

    identifier: _ => /[\p{L}_$][\p{L}\p{Nd}_$]*/,
  },
});
