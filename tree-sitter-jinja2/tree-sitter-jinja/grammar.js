const gram = require('../grammar.js');
const { defineBlocks } = require('../common/blocks.js');

function directive($, rule) {
  return seq(choice('{%', '{%-', '{%+'), rule, choice('-%}', '%}', '+%}'));
}

module.exports = grammar({
  name: 'jinja',
  extras: _ => [/\s/],
  externals: $ => [$.raw_start, $._raw_char, $.raw_end, $._inline_words],
  conflicts: $ => [
    [$.if_block],
    [$.elif_block],
    [$.else_block],
    [$.for_block],
    [$.block_block],
    [$.with_block],
    [$.filter_block],
    [$.macro_block],
    [$.call_block],
    [$.set_block],
    [$.trans_block],
    [$.pluralize_block],
    [$.autoescape_block],
    [$.number_literal, $.float_literal],
  ],
  rules: {
    source: $ => repeat(choice($._node)),
    _node: $ => choice(
      $.statement,
      $.render_expression,
      $.content,
      $.raw_block,
      $.inline,
      $.comment,
      $.if_block,
      $.for_block,
      $.macro_block,
      $.filter_block,
      $.call_block,
      $.set_block,
      $.block_block,
      $.with_block,
      $.trans_block,
      $.autoescape_block,
      // SaltStack: `{% load_yaml as x %}...{% endload %}` captures like `set`.
      alias($._salt_load_block, $.set_block),
    ),
    ...gram.rules,
    ...defineBlocks(directive, $ => $._node),

    render_expression: $ =>
      seq(
        choice('{{', '{{-', '{{+'),
        optional(seq($.expression, optional($.ternary_expression))),
        choice('}}', '-}}', '+}}'),
      ),
    statement: $ => directive($, gram.rules.statement($)),

    _salt_load_block: $ =>
      seq(
        directive($, alias($._salt_load_statement, $.set_block_statement)),
        repeat($._node),
        directive($, alias($._salt_endload_statement, $.endset_statement)),
      ),
    _salt_load_statement: $ =>
      seq(choice('load_yaml', 'load_json', 'load_text'), 'as', $.identifier),
    _salt_endload_statement: _ => 'endload',
    
    raw_block: $ =>
      seq($.raw_start, alias(repeat($._raw_char), $.raw_body), $.raw_end),
    inline: $ =>
      seq(
        '# ',
        choice(
          'if',
          'endfor',
          'elif',
          'else',
          'endif',
          'endblock',
          'endwith',
          'endfilter',
          'endmacro',
          'endcall',
          'endset',
          'endtrans',
          'continue',
          'break',
          'debug',
          'endautoescape',
          'do',
          'include',
          'import',
          'set',
          'for',
          'with',
          'call',
          'extends',
          'macro',
          'filter',
          'block',
          'pluralize',
          'trans',
          'autoescape',
        ),
        $._inline_words,
        /\r?\n/,
      ),
  },
});
