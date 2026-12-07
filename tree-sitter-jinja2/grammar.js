const { commaSep, commaSep1 } = require('./common/common.js');
const literal = require('./common/literal.js');
const expression = require('./common/expression.js');

module.exports = {
  externals: $ => [$.raw_start, $._raw_char, $.raw_end],

  rules: {
    ...literal.rules,
    ...expression.rules,
    statement: $ =>
      choice(
        $.do_statement,
        $.include_statement,
        $.import_statement,
        // SaltStack: `{% import_yaml "defaults.yaml" as defaults %}`
        alias($._salt_import_statement, $.import_statement),
        $.set_statement,
        $.extends_statement,
        'continue',
        'break',
        'debug'
      ),
    if_statement: $ => seq('if', $.expression),
    elif_statement: $ => seq('elif', $.expression),
    else_statement: $ => 'else',
    endif_statement: $ => 'endif',

    for_statement: $ =>
      seq(
        'for',
        $.in_expression,
        optional($.ternary_expression),
        optional('recursive'),
      ),
    endfor_statement: $ => 'endfor',

    // `{% block body scoped required %}`
    block_statement: $ =>
      seq('block', $.identifier, repeat(choice('required', 'scoped'))),
    // `{% endblock body %}`
    endblock_statement: $ => seq('endblock', optional($.identifier)),

    // `{% with a = 1, b = 2 %}` (commas optional, as upstream accepted)
    with_statement: $ =>
      seq(
        'with',
        optional(
          seq(
            $.assignment_expression,
            repeat(seq(optional(','), $.assignment_expression)),
          ),
        ),
      ),
    endwith_statement: $ => 'endwith',

    filter_statement: $ => seq('filter', $.expression),
    endfilter_statement: $ => 'endfilter',

    macro_statement: $ => seq('macro', $.function_call),
    endmacro_statement: $ => 'endmacro',

    call_statement: $ =>
      seq(
        'call',
        // `{% call(user, index) %}`
        optional(seq('(', commaSep($.identifier), ')')),
        choice(
          $.function_call,
          // `{% call macros.render(x) %}`
          alias($._dotted_function_call, $.function_call),
        ),
      ),
    _dotted_function_call: $ =>
      seq(
        $.identifier,
        repeat1(seq('.', $.identifier)),
        '(',
        commaSep($.arg),
        optional(','),
        ')',
      ),
    endcall_statement: $ => 'endcall',

    set_statement: $ =>
      seq(
        'set',
        commaSep1($.expression),
        alias('=', $.binary_operator),
        $.expression,
        optional($.ternary_expression),
        // `{% set a, b = 1, 2 %}`
        repeat(seq(',', $.expression)),
      ),
    set_block_statement: $ => seq('set', commaSep1($.expression)),
    endset_statement: $ => 'endset',

    trans_statement: $ =>
      seq(
        'trans',
        // `{% trans "title" count=n %}`: a message context
        optional($.string_literal),
        // `trimmed` / `notrimmed` comes before the first variable, or after a comma
        optional(choice('trimmed', 'notrimmed')),
        optional(
          seq(
            choice($.identifier, $.assignment_expression),
            repeat(
              seq(
                ',',
                choice($.identifier, $.assignment_expression, 'trimmed', 'notrimmed'),
              ),
            ),
          ),
        ),
      ),
    endtrans_statement: $ => 'endtrans',

    autoescape_statement: $ =>
      seq(
        'autoescape',
        optional(
          choice(
            prec(1, $.boolean_literal),
            // `{% autoescape off %}`: any expression (here an undefined name)
            $.expression,
          ),
        ),
      ),
    endautoescape_statement: $ => 'endautoescape',

    pluralize_statement: $ => seq('pluralize', optional($.identifier)),

    do_statement: $ => seq('do', $.expression),
    // Lowest precedence: `x if a.b else c.d` keeps `a.b` and `c.d` whole.
    ternary_expression: $ =>
      prec.right(
        -3,
        seq('if', $.expression, optional(seq('else', $.expression))),
      ),
    extends_statement: $ =>
      choice(
        prec.right(
          1,
          seq(
            'extends',
            choice($.string_literal, $.identifier),
            optional($.ternary_expression),
          ),
        ),
        // `{% extends theme("layout.html") %}`, `{% extends name ~ ".html" %}`
        prec.right(-1, seq('extends', $.expression)),
      ),
    import_statement: $ =>
      seq(
        optional($.import_from),
        'import',
        $._import_source,
        optional($.import_as),
        optional($.import_attribute),
      ),
    _import_source: $ =>
      choice(
        prec(1, commaSep1($.identifier)),
        prec(1, $.string_literal),
        // `{% import "partials/" ~ name ~ ".html" as lang %}`
        prec(-1, $.expression),
      ),
    import_from: $ =>
      choice(
        prec(1, seq('from', $.string_literal)),
        // `{% from tplroot ~ "/macros.jinja" import m %}`
        prec(-1, seq('from', $.expression)),
      ),
    import_as: $ => seq('as', commaSep1($.identifier)),
    _salt_import_statement: $ =>
      seq(
        choice('import_yaml', 'import_json', 'import_text'),
        $.expression,
        $.import_as,
      ),
    import_attribute: $ => $.attribute_context,
    include_statement: $ =>
      choice(
        prec(
          1,
          seq(
            'include',
            choice($.string_literal, $.identifier, $.list_literal, $.tuple_literal),
            repeat($.include_attribute),
          ),
        ),
        // `{% include tplroot ~ "/x.jinja" ignore missing %}`
        prec(-1, seq('include', $.expression, repeat($.include_attribute))),
      ),
    include_attribute: $ => choice($.attribute_ignore, $.attribute_context),
    attribute_ignore: _ => seq('ignore', 'missing'),
    attribute_context: _ => seq(choice('with', 'without'), 'context'),

    content: _ => prec.right(repeat1(choice(/[^{]/, /\{[^#%]/, '#', '# '))),
    identifier: _ => /[a-zA-Z_][\w\d_]*/,
    comment: _ =>
      choice(
        seq('##', /[^\r\n]*/, /\r?\n/),
        seq('{#', repeat(choice(/[^#]+/, '#')), '#}'),
      ),
  },
};
