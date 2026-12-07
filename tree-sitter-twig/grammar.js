// Twig's lexer works on bytes: `\x7f-\xff` takes in every non-ASCII character.
const REGEX_NAME = /([a-zA-Z_]|[^\x00-\x7e])([a-zA-Z0-9_]|[^\x00-\x7e])*/;
const REGEX_STRING_SIMPLE_QUOTED = /'([^'\\]|\\(.|\r?\n))*'/;
// Text of a double-quoted string: anything but `"`, `\` and the `#{` that opens
// an interpolation (a lone `#` is text: `"##{x}"`, `"#anchor"`). Two tokens, a
// run of plain text and a `#` that opens nothing: as one, the space before an
// interpolation (`"#{a} #{b}"`) went into the `#{` token.
const REGEX_STRING_TEXT = /[^#"\\]+/;
const REGEX_STRING_HASH = /#+[^#{"\\]|#/;
// `1_000`, `1.5e3`, `2E-1`: Twig's REGEX_NUMBER.
const REGEX_NUMBER = /[0-9]+(_[0-9]+)*(\.[0-9]+(_[0-9]+)*)?([Ee][\+\-]?[0-9]+(_[0-9]+)*)?/;
// Twig's operators of two words take any whitespace between the words.
const words = (text) => alias(new RegExp(text.split(' ').join('\\s+')), text);

module.exports = grammar({
  name: 'twig',
  // `inline_comment`: `# ...` to the end of the line inside `{{ }}` / `{% %}`
  // (Twig 3.15+), e.g. between the arguments of `{% props %}`.
  extras: ($) => [/\s/, $.inline_comment],
  externals: ($) => [
    $._verbatim_text,
    $._raw_text,
    $._arrow_parameters_start,
    $.inline_comment,
    // Never produced: marks the states (template text, string and `{# #}`
    // bodies) where a `#` is text, not the start of an inline comment.
    $._no_inline_comment,
  ],
  rules: {
    template: ($) =>
      repeat(
        choice(
          $.statement_directive,
          $.output_directive,
          $.comment,
          $.content,
          $._verbatim_block
        )
      ),

    // `{% verbatim %}...{% endverbatim %}` (and Twig 1's `{% raw %}`): the body is
    // literal text, even when it holds `{{ }}` or `{% %}` of another template
    // language. The closing tag is an ordinary `statement_directive`.
    _verbatim_block: ($) =>
      choice(
        seq(
          alias($._verbatim_open, $.statement_directive),
          optional(alias($._verbatim_text, $.content))
        ),
        seq(
          alias($._raw_open, $.statement_directive),
          optional(alias($._raw_text, $.content))
        )
      ),

    _verbatim_open: ($) =>
      seq(
        choice('{%', '{%-', '{%~'),
        alias($._verbatim_tag, $.tag_statement),
        choice('%}', '-%}', '~%}')
      ),
    _verbatim_tag: ($) => alias('verbatim', $.tag),

    _raw_open: ($) =>
      seq(
        choice('{%', '{%-', '{%~'),
        alias($._raw_tag, $.tag_statement),
        choice('%}', '-%}', '~%}')
      ),
    _raw_tag: ($) => alias('raw', $.tag),

    // A text run and a lone `{` are two tokens: as one (`[^{]+|\{`), the
    // whitespace before a tag (`%}\n{%`) went into the tag's opening token,
    // because the lexer could still extend the text token with that `{`.
    content: ($) =>
      prec.right(repeat1(choice(/[^\{]+/, /\{/, $._no_inline_comment))),

    comment: ($) =>
      seq(
        '{#',
        choice(/[^#]*\#+([^\}#][^#]*\#+)*/, $._no_inline_comment),
        '}'
      ),

    statement_directive: ($) =>
      seq(choice('{%', '{%-', '{%~'), $._statement, choice('%}', '-%}', '~%}')),

    _statement: ($) =>
      choice(
        $.assignment_statement,
        $.for_statement,
        $.if_statement,
        $.macro_statement,
        $.import_statement,
        $.from_statement,

        alias($.include_statement, $.tag_statement),
        alias($.with_statement, $.tag_statement),
        $.tag_statement
      ),

    assignment_statement: ($) =>
      seq(
        alias('set', $.keyword),
        alias($.identifier, $.variable),
        repeat(seq(',', alias($.identifier, $.variable))),
        optional(seq('=', $._expression, repeat(seq(',', $._expression))))
      ),

    for_statement: ($) =>
      seq(
        alias('for', $.repeat),
        seq(
          alias($._name, $.variable),
          repeat(seq(',', alias($._name, $.variable)))
        ),
        alias('in', $.keyword),
        $._expression,
        // Twig 1.x/2.x loop filter: `{% for x in items if x.active %}`.
        optional(seq(alias('if', $.conditional), $._expression))
      ),

    if_statement: ($) =>
      choice(
        seq(alias(choice('if', 'elseif'), $.conditional), $._expression),
        alias('else', $.conditional)
      ),

    tag_statement: ($) =>
      seq(
        choice(
          alias('endif', $.conditional),
          alias('endfor', $.repeat),
          alias($._name, $.tag)
        ),
        // Custom tags take free-form arguments: `{% paginate q as info, items %}`,
        // `{% deprecated 'x' package='y' %}`.
        // `{% foreach list as key => value %}`.
        repeat(choice(prec.left($._expression), ',', '=', '=>'))
      ),

    include_statement: ($) =>
      seq(
        alias(choice('include', 'embed'), $.tag),
        $._expression,
        repeat(
          choice(
            seq(alias('with', $.attribute), $._expression),
            alias('only', $.attribute),
            alias(/ignore\s+missing/, $.attribute)
          )
        )
      ),

    with_statement: ($) =>
      seq(
        alias('with', $.tag),
        $._expression,
        optional(alias('only', $.attribute))
      ),

    macro_statement: ($) =>
      seq(
        alias('macro', $.tag),
        alias($._name, $.method),
        optional($.parameters)
      ),

    // `(a, b = -1,)`: a trailing comma, as in a call.
    parameters: ($) =>
      seq(
        '(',
        optional(
          seq($.parameter, repeat(seq(',', $.parameter)), optional(','))
        ),
        ')'
      ),

    // A default is a constant for Twig (`-1`, `none`, `[]`), a variadic
    // parameter takes the rest (`...args`).
    parameter: ($) =>
      seq(optional('...'), $._name, optional(seq('=', $._expression))),

    import_statement: ($) =>
      seq(
        alias('import', $.tag),
        $._expression,
        alias('as', $.keyword),
        alias($._name, $.name)
      ),

    from_statement: ($) =>
      seq(
        alias('from', $.tag),
        $._expression,
        alias('import', $.keyword),
        $._imported_name,
        repeat(seq(',', $._imported_name))
      ),

    _imported_name: ($) =>
      seq(
        alias($._name, $.name),
        optional(seq(alias('as', $.keyword), alias($._name, $.name)))
      ),

    output_directive: ($) =>
      seq(
        choice('{{', '{{-', '{{~'),
        $._expression,
        choice('}}', '-}}', '~}}')
      ),

    _expression: ($) =>
      prec.right(
        seq(
          choice(
            alias($.identifier, $.variable),
            $._literal,
            $.function_call,
            $._parenthesized_expression,
            $.member_expression,
            $.unary_expression,
            $.binary_expression,
            $.test_expression,
            $.ternary_expression
          ),
          optional($._filters)
        )
      ),

    _filters: ($) => prec.right(repeat1(seq('|', $.filter))),

    // A filtered value used as the object of a member access or method call:
    // `attrs|without('a').addClass('b')` (Twig's postfix chain mixes both).
    _filtered_member_object: ($) =>
      prec(
        1,
        seq(
        choice(
          alias($.identifier, $.variable),
          $._literal,
          $.function_call,
          $._parenthesized_expression,
          $.member_expression
        ),
        $._filters
        )
      ),

    // A dotted path, with subscripts anywhere along it: `a.b`, `a.0`,
    // `a['k'].b[0][1]`, `a[1:2]`, and the null-safe `a?.b` (Twig 3.23).
    identifier: ($) =>
      prec.left(
        seq(
          $._name,
          repeat(
            choice(seq(choice('.', '?.'), choice($._name, /[0-9]+/)), $._subscript)
          )
        )
      ),
    _name: () => REGEX_NAME,

    _subscript: ($) =>
      seq(
        '[',
        choice(
          $._expression,
          seq(optional($._expression), ':', optional($._expression))
        ),
        ']'
      ),

    _parenthesized_expression: ($) => seq('(', $._expression, ')'),

    // What a member access or method call can follow, besides a plain path
    // (which `identifier` already covers): a call, a parenthesized expression,
    // a literal, another member access.
    _member_object: ($) =>
      prec(
        2,
        choice(
          $.function_call,
          $.member_expression,
          $._parenthesized_expression,
          $.array,
          $.hash,
          $._string,
          $._filtered_member_object
        )
      ),

    // `a.b().c`, `(x ?? y).z`, `f()[0]`, `{a: 1}[key]`.
    member_expression: ($) =>
      prec.left(
        1,
        seq(
          $._member_object,
          choice(seq('.', alias($.identifier, $.variable)), $._subscript)
        )
      ),

    _literal: ($) =>
      choice($._string, $.number, $.array, $.hash, $.boolean, $.null),

    boolean: () => choice('true', 'false'),
    null: () => 'null',
    _string: ($) =>
      choice(
        alias(REGEX_STRING_SIMPLE_QUOTED, $.string),
        $.interpolated_string
      ),

    interpolated_string: ($) =>
      seq(
        '"',
        repeat(
          choice(
            '\\"',
            '\\#',
            '\\\\',
            /\\[^"#\\]/,
            REGEX_STRING_TEXT,
            REGEX_STRING_HASH,
            $._no_inline_comment,
            seq('#{', $._expression, '}')
          )
        ),
        '"'
      ),

    number: () => REGEX_NUMBER,
    array: ($) =>
      seq(
        '[',
        optional(
          seq($._expression, repeat(seq(',', $._expression)), optional(','))
        ),
        ']'
      ),
    hash: ($) =>
      seq(
        '{',
        optional(seq($._hash_entry, repeat(seq(',', $._hash_entry)))),
        optional(','),
        '}'
      ),
    _hash_entry: ($) =>
      seq(
        optional($.hash_key),
        choice(
          alias($._expression, $.hash_value),
          alias($._hash_arrow_function, $.hash_value)
        )
      ),

    _hash_arrow_function: ($) => $.arrow_function,

    hash_key: ($) =>
      seq(
        choice(
          seq('(', $._expression, ')'),
          $._string,
          $.number,
          alias($._name, $.name),
          // A name key is a string: `{true: 'on', null: '-'}`. One token of its
          // own, so that `true` / `null` stay leaves elsewhere.
          alias(token(prec(1, choice('true', 'false', 'null', 'none'))), $.name)
        ),
        ':'
      ),

    function_call: ($) =>
      prec.left(
        2,
        seq(
          optional(seq($._member_object, '.')),
          alias($.identifier, $.function_identifier),
          $.arguments
        )
      ),

    arguments: ($) =>
      seq(
        '(',
        optional(seq($.argument, repeat(seq(',', $.argument)), optional(','))),
        ')'
      ),

    // Above a parenthesized expression: `x is same as (y)` passes `y` in
    // parentheses, as for any test.
    argument: ($) =>
      prec(
        1,
        seq(
          optional($.argument_name),
          choice($.arrow_function, alias($._expression, $.argument_value))
        )
      ),

    // `name=value`, and (Twig 3.12+) `name: value`.
    argument_name: () => seq(REGEX_NAME, choice('=', ':')),

    // Right-associative: in a custom tag's free-form arguments, `x|f(a, b)` keeps
    // `(a, b)` as the filter's arguments.
    filter: ($) =>
      prec.right(
        seq(
          alias($.identifier, $.filter_identifier),
          optional(alias($.filter_arguments, $.arguments))
        )
      ),

    filter_arguments: ($) =>
      seq(
        '(',
        optional(
          seq(
            alias($.filter_argument, $.argument),
            repeat(seq(',', alias($.filter_argument, $.argument))),
            optional(',')
          )
        ),
        ')'
      ),

    filter_argument: ($) =>
      seq(
        optional($.argument_name),
        choice($.arrow_function, alias($._expression, $.argument_value))
      ),

    arrow_function: ($) =>
      prec(
        100,
        seq(
          choice(
            alias($._name, $.name),
            seq(
              // A `(` the scanner has seen to open `(a, b) =>`: keeps `(a)` in
              // `{(a): 1}` or `f((a))` an ordinary parenthesized expression.
              alias($._arrow_parameters_start, '('),
              optional(
                seq(
                  alias($._name, $.name),
                  repeat(seq(',', alias($._name, $.name)))
                )
              ),
              ')'
            )
          ),
          '=>',
          $._expression
        )
      ),

    binary_expression: ($) =>
      prec.right(
        seq(
          $._expression,
          seq(alias($.binary_operator, $.operator), $._expression)
        )
      ),

    test_expression: ($) =>
      prec.right(
        seq(
          $._expression,
          alias($.test_operator, $.operator),
          choice(
            seq(alias(repeat1(REGEX_NAME), $.test), optional($.arguments)),
            seq(
              alias(repeat1(REGEX_NAME), $.test),
              optional($.arguments),
              seq($.binary_operator, $._expression)
            ),
            // `x is same as ''`, `n is divisible by 3`: Twig's tests of one
            // argument take it without parentheses, bound tighter than any
            // binary operator (`a is same as b and c` tests `b`). In
            // parentheses, the argument is parsed as for the other tests.
            seq(
              alias(/same\s+as|divisible\s+by/, $.test),
              choice(
                seq(
                  $.arguments,
                  optional(seq($.binary_operator, $._expression))
                ),
                prec.left(1, $._expression)
              )
            )
          )
        )
      ),

    binary_operator: () =>
      choice(
        'or',
        'xor',
        'and',
        'b-or',
        'b-xor',
        'b-and',
        '==',
        '!=',
        '===',
        '!==',
        '<=>',
        '<',
        '>',
        '>=',
        '<=',
        words('not in'),
        'in',
        'matches',
        words('starts with'),
        words('ends with'),
        '..',
        '+',
        '-',
        '~',
        '*',
        '/',
        '//',
        '%',
        '**',
        '??',
        // `a ?: b`, also written `a ? : b`
        alias(/\?\s*:/, '?:'),
      ),

    unary_expression: ($) =>
      prec.left(seq(alias($.unary_operator, $.operator), $._expression)),

    // `...` is the spread operator (`[...a, ...b]`, `{...a}`, `f(...args)`).
    unary_operator: () => choice('-', '+', 'not', '...'),

    // Below every binary operator: `a ? b ?? c : d` is `a ? (b ?? c) : d`.
    ternary_expression: ($) =>
      prec.right(
        -1,
        seq(
          $._expression,
          '?',
          $._expression,
          optional(seq(':', $._expression))
        )
      ),

    test_operator: () => choice('is', words('is not')),
  },
});
