const { commaSep, commaSep1, anySep1 } = require('./common.js');

exports.rules = {
  expression: $ =>
    prec.left(
      choice(
        $.binary_expression,
        seq($.expression, '.', $.expression),
        seq($.expression, '[', $.expression, ']'),
        seq($.expression, '(', commaSep($.arg), optional(','), ')'),
        // Slices: `items[:3]`, `text[1:-1]`, `seq[::2]`.
        seq(
          $.expression,
          '[',
          optional($.expression),
          ':',
          optional($.expression),
          optional(seq(':', optional($.expression))),
          ']',
        ),
        // An operator after a subscript, attribute or call:
        // `a[0] + 1`, `x['k'] | f`, `d.items() | list`, `a[0] is defined`.
        prec.left(
          -1,
          seq(
            $.expression,
            choice(
              $.binary_operator,
              alias('is', $.binary_operator),
              alias(seq(optional('not'), 'in'), $.binary_operator),
            ),
            choice($.expression, $.builtin_test),
          ),
        ),
        // A conditional expression anywhere: `('a' if x else 'b')`, `f(a if b)`.
        prec.left(-2, seq($.expression, $.ternary_expression)),
      ),
    ),
  // Precedence 1: an operator after an operand keeps extending this node
  // (the expression-level operator below only follows a subscript or call).
  binary_expression: $ =>
    prec(1, choice(
      $.unary_expression,
      seq($.binary_expression, $.binary_operator, $.unary_expression),
      seq(
        $.binary_expression,
        alias('is', $.binary_operator),
        choice($.unary_expression, $.builtin_test),
      ),
      seq(
        $.binary_expression,
        alias(seq(optional('not'), 'in'), $.binary_operator),
        $.unary_expression,
      ),
      // `x is not in ['a', 'b']`
      seq(
        $.binary_expression,
        alias(seq('is', 'not', 'in'), $.binary_operator),
        $.unary_expression,
      ),
    )),
  builtin_test: $ =>
    prec.left(
      choice(
        'boolean',
        'callable',
        'defined',
        seq('divisibleby', $.expression),
        seq('eq', $.expression),
        'escaped',
        'even',
        'filter',
        'float',
        seq('ge', $.expression),
        seq('gt', $.expression),
        seq('in', $.expression),
        'integer',
        'iterable',
        seq('le', $.expression),
        'lower',
        seq('lt', $.expression),
        'mapping',
        seq('ne', $.expression),
        'number',
        'odd',
        seq('sameas', $.expression),
        'sequence',
        'string',
        'test',
        'undefined',
        'upper',
      ),
    ),
  assignment_expression: $ =>
    seq(
      anySep1($.identifier, '.'),
      alias('=', $.binary_operator),
      $.expression,
    ),
  in_expression: $ =>
    prec(
      1,
      seq(
        commaSep1($.identifier),
        alias('in', $.binary_operator),
        $.expression,
        // `{% for scope in "kube", "system" %}` (an implicit tuple)
        repeat(seq(',', $.expression)),
      ),
    ),
  binary_operator: _ =>
    choice(
      '+',
      '-',
      '*',
      '/',
      '//',
      '%',
      '**',
      '==',
      '!=',
      '>',
      '>=',
      '<',
      '<=',
      'and',
      'or',
      '|',
      '~',
    ),
  unary_expression: $ =>
    choice($.primary_expression, seq($.unary_operator, $.unary_expression)),
  unary_operator: _ => choice('not', '!'),
  primary_expression: $ =>
    choice(
      $.function_call,
      $.literal,
      $.inline_trans,
      $.identifier,
      // `{% set _ = list.append(x) %}`: `_` alone is a name.
      prec(-1, alias('_', $.identifier)),
      seq('(', $.expression, ')'),
    ),

  function_call: $ =>
    prec(1, seq($.identifier, '(', commaSep($.arg), optional(','), ')')),
  arg: $ =>
    seq(
      optional(
        choice(
          seq($.identifier, alias('=', $.binary_operator)),
          // `f(*args, **kwargs)`
          '*',
          '**',
        ),
      ),
      $.expression,
    ),
  inline_trans: $ => seq('_', '(', $.expression, ')'),
};
