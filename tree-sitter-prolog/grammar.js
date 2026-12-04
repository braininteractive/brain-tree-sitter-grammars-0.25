/**
 * @file SWI-Prolog grammar for tree-sitter
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import {
  INFIX_HIGH, INFIX_LOW, PREFIX_HIGH, PREFIX_LOW, NECKS, OPERATOR_NAMES,
  UNKNOWN_INFIX_PRIORITY, UNKNOWN_INFIX_RULES,
} from './grammar/operators.js';
import { LAYOUT } from './grammar/lexical.js';

const precOf = priority => 1200 - priority;

// Quoted forms of the sign operators, which ISO Prolog reads as the
// operators themselves: `integer('-'1)`, `N = -'-'2`.
const QUOTED_SIGNS = { '-': "'-'", '+': "'+'" };

function infix($, [priority, type, ops], operand) {
  const op = field('operator', choice(...ops.map(o => alias(o, $.operator))));
  const body = seq(field('left', operand), op, field('right', operand));
  const p = precOf(priority);
  return type === 'xfy' ? prec.right(p, body) : prec.left(p, body);
}

function prefix($, [priority, type, ops], operand, opRule, dynamic = 1) {
  const op = field('operator', opRule
    ? alias(opRule, $.operator)
    : choice(...ops.map(o => alias(o, $.operator))));
  // When an operator symbol could also be an atom operand, both parses are
  // tried (see `conflicts`); if both succeed, the prefix reading wins.
  const body = prec.dynamic(opRule ? dynamic : 0, seq(op, field('argument', operand)));
  const p = precOf(priority);
  return type === 'fy' ? prec.right(p, body) : prec.left(p, body);
}

// Letters without case (`\p{Lo}`, `\p{Lm}`: CJK, kana, ...) start an atom, as
// in SWI-Prolog.
const LOWER = /[\p{Ll}\p{Lo}\p{Lm}]/u.source;
const UPPER = /[\p{Lu}_]/u.source;
// Combining marks (`\p{M}`) continue a name, as in Devanagari or Thai words.
const ALNUM = /[\p{L}\p{M}\p{N}_]/u.source;

// The body of quoted text delimited by `q` (`'`, `"` or a back quote): plain
// characters, the doubled delimiter, and escape sequences. A hex (`\x41\`) or
// octal (`\101\`) escape takes its closing backslash whenever one follows the
// digits, as SWI-Prolog reads it. Without that, a token could also read the
// digits as an unclosed escape followed by an escaped delimiter (`\'`) and,
// being the longest match, run on to the next delimiter on the line.
function quotedText(q) {
  const plain = new RegExp(`[^${q}\\\\]`);
  const radixEscapes = [['x', '0-9a-fA-F'], ['', '0-7']].map(([lead, digits]) => {
    const body = `\\\\${lead}[${digits}]+`;
    return {
      closed: new RegExp(`${body}\\\\`),
      // An unclosed escape is followed by a character that is neither a
      // digit, a backslash nor the delimiter, or by the doubled delimiter...
      open: new RegExp(`${body}([^${q}\\\\${digits}]|${q}${q})`),
      // ... or ends the text.
      last: new RegExp(body),
    };
  });
  return seq(
    q,
    repeat(choice(
      plain,
      q + q,
      /\\[^x0-7]/,
      ...radixEscapes.flatMap(e => [e.closed, e.open]),
    )),
    optional(choice(...radixEscapes.map(e => e.last))),
    q,
  );
}

// The rules for an argument-like position (`name`) that SWI-Prolog reads up
// to priority 1200: the infix operators of INFIX_HIGH that `keep` accepts,
// the PREFIX_HIGH operators, and the necks. `name_1199` is the same without
// the necks, which are xfx at 1200.
// A prefix operator the file declares, in the band the scanner reports.
function declaredPrefix($, band, operand) {
  const p = precOf({ high: 1150, mid: 900, low: 200 }[band]);
  return prec.right(p, prec.dynamic(1, seq(
    field('operator', alias($[`_declared_prefix_operator_${band}`], $.operator)),
    field('argument', operand),
  )));
}

function argumentRules(name, keep) {
  const r1199 = `${name}_1199`;
  return {
    [name]: $ => choice(
      $[r1199],
      alias($[`_neck_operation${name}`], $.binary_operation),
      alias($[`_prefix_neck_operation${name}`], $.prefix_operation),
    ),
    [r1199]: $ => choice(
      $._arg,
      alias($[`_binary_operation${name}`], $.binary_operation),
      alias($[`_prefix_operation${name}`], $.prefix_operation),
    ),
    [`_binary_operation${name}`]: $ => choice(
      ...INFIX_HIGH.filter(([, , ops]) => keep(ops)).map(op => infix($, op, $[r1199])),
    ),
    [`_prefix_operation${name}`]: $ => choice(
      ...PREFIX_HIGH.map((op, i) => prefix($, op, $[r1199], $[`_prefix_operator_high_${i}`])),
      declaredPrefix($, 'high', $[r1199]),
    ),
    [`_neck_operation${name}`]: $ => prec.left(0, seq(
      field('left', $[r1199]),
      field('operator', choice(...NECKS.map(n => alias(n, $.operator)))),
      field('right', $[r1199]),
    )),
    [`_prefix_neck_operation${name}`]: $ => seq(
      field('operator', alias(choice(':-', '?-'), $.operator)),
      field('argument', $[r1199]),
    ),
  };
}

export default grammar({
  name: 'swi_prolog',

  // Layout is any Unicode White_Space character (grammar/lexical.js).
  extras: $ => [LAYOUT, $.comment],

  // `_declare` is a zero-width token after `:-`: the scanner reads the
  // directive ahead and records the prefix and postfix operators its `op/3`
  // calls declare; later occurrences of those names come from the scanner
  // as the `_declared_*` tokens (see src/scanner.c).
  externals: $ => [
    $.end, $._error_sentinel, $._end_guard,
    $._declare,
    $._declared_prefix_high, $._declared_prefix_mid, $._declared_prefix_low,
    $._declared_postfix,
  ],

  word: $ => $._name,

  // `:- foo bar ...`: `foo` is either an operand (with `bar` an unknown infix
  // operator) or a prefix operator the file declares (`_declaration`).
  conflicts: $ => [
    [$.atom, $._declaration],
    [$.atom, $._symbolic_prefix_operator],
    [$.atom, $._infix_symbol_prefix_operator],
    [$.atom, $._declared_prefix_operator_high],
    [$.atom, $._declared_prefix_operator_mid],
    [$.atom, $._declared_prefix_operator_low],
    // `A op ...` with a name declared both postfix and infix (`@@`).
    [$.postfix_operation, $.binary_operation, $.prefix_operation],
    [$.postfix_operation, $.binary_operation],
    [$._declared_postfix_operator, $._declared_postfix_infix_operator],
    ...PREFIX_LOW.map((_, i) => [$.atom, $[`_prefix_operator_${i}`]]),
    ...PREFIX_HIGH.map((_, i) => [$.atom, $[`_prefix_operator_high_${i}`]]),
  ],


  rules: {
    source_file: $ => seq(optional($.shebang), repeat(choice(
      $.directive,
      $.query,
      $.clause,
    ))),

    shebang: _ => token(prec(2, /#![^\n]*/)),

    directive: $ => seq(':-', optional($._declare), field('body', $._directive_body), $.end),

    // A directive may also apply a prefix operator that a library declares,
    // e.g. `:- attribute dom/1.` after `:- use_module(library(atts)).`: an
    // alphanumeric atom followed by a term. Only in a directive body, and only
    // when no other reading parses: it has the lowest dynamic precedence
    // (`:- user:dynamic(p/1).` is not `user` applied to `:dynamic(p/1)`).
    _directive_body: $ => choice(
      $._term,
      alias($._declaration, $.prefix_operation),
    ),

    _declaration: $ => prec.dynamic(-6, seq(
      field('operator', alias($._name, $.operator)),
      field('argument', $._term),
    )),

    query: $ => seq('?-', field('body', $._term), $.end),

    // A fact, rule, DCG rule or single-sided-unification rule. The head of a
    // rule is any term below 1200, which covers `Head, Guard => Body`.
    clause: $ => seq(
      field('head', $._term),
      optional(seq(
        field('neck', choice(...NECKS.map(n => alias(n, $.operator)))),
        field('body', $._term),
      )),
      $.end,
    ),

    // Priority 1199 and below.
    _term: $ => choice(
      $._arg,
      alias($._binary_operation_high, $.binary_operation),
      alias($._prefix_operation_high, $.prefix_operation),
    ),

    _binary_operation_high: $ => choice(
      ...INFIX_HIGH.map(op => infix($, op, $._term)),
    ),

    _prefix_operation_high: $ => choice(
      ...PREFIX_HIGH.map((op, i) => prefix($, op, $._term, $[`_prefix_operator_high_${i}`])),
      declaredPrefix($, 'high', $._term),
    ),

    // Priority 999 and below: list elements and arguments.
    _arg: $ => choice(
      $._primary,
      $.binary_operation,
      $.prefix_operation,
      $.postfix_operation,
    ),

    // A postfix operator the file declares (`:- op(200, xf, ff).`, then
    // `N ff`). An undeclared name after an operand stays an error.
    postfix_operation: $ => prec.left(precOf(200), prec.dynamic(1, seq(
      field('argument', $._arg),
      field('operator', alias($._declared_postfix_operator, $.operator)),
    ))),

    // A name declared postfix may also be declared infix (`@@`): which one
    // it is follows from what comes next, so the token reduces to a rule of
    // its own in each use.
    _declared_postfix_operator: $ => $._declared_postfix,
    _declared_postfix_infix_operator: $ => $._declared_postfix,

    binary_operation: $ => choice(
      ...INFIX_LOW.map(op => infix($, op, $._arg)),
      // Operators declared with op/3 are not known to the parser. A symbol
      // atom or a plain name between two operands is read as an infix operator
      // at 700: two adjacent operands are never valid Prolog otherwise.
      // It is a fallback: a parse without it wins (`\+ exists_file(F)` is not
      // `\+` <infix exists_file> `(F)`).
      prec.left(precOf(UNKNOWN_INFIX_PRIORITY), prec.dynamic(-4, seq(
        field('left', $._arg),
        // ... or a quoted atom (`1 '' 2` after `op(500, xfy, '')`), or a
        // name the file also declares postfix (`@@` as xf and xfx).
        field('operator', alias(
          choice(
            ...Object.values(UNKNOWN_INFIX_RULES).map(rule => $[rule]),
            $._quoted_atom,
            $._declared_postfix_infix_operator,
          ),
          $.operator,
        )),
        field('right', $._arg),
      ))),
    ),

    prefix_operation: $ => choice(
      ...PREFIX_LOW.map((op, i) => prefix($, op, $._arg, $[`_prefix_operator_${i}`])),
      // Prefix operators a file declares with op/3 are not known to the
      // parser either. A symbol atom directly before an operand (`~A`,
      // `--Stream`), or a symbolic infix operator used that way (`:Goal`,
      // `//Path`, `/Dir`), is read as a prefix operator at 200, fy.
      // Like the unknown infix operator, it is a fallback (dynamic
      // precedence -4); a known infix symbol used this way even more so (-8):
      // `:- user:dynamic(p/1).` keeps its `:` infix, `dynamic(record/3)` its `/`.
      prec.right(precOf(200), prec.dynamic(-4, seq(
        field('operator', alias($._symbolic_prefix_operator, $.operator)),
        field('argument', $._arg),
      ))),
      prec.right(precOf(200), prec.dynamic(-8, seq(
        field('operator', alias($._infix_symbol_prefix_operator, $.operator)),
        field('argument', $._arg),
      ))),
      declaredPrefix($, 'mid', $._arg),
      declaredPrefix($, 'low', $._arg),
    ),

    // The names the scanner reports as declared prefix operators, by the
    // declared priority: 1000 and above, 500 to 999, below 500. Each is also
    // an atom (`foo(not)`); which one is left to the parse that survives.
    _declared_prefix_operator_high: $ => prec(-10, $._declared_prefix_high),
    _declared_prefix_operator_mid: $ => prec(-10, $._declared_prefix_mid),
    _declared_prefix_operator_low: $ => prec(-10, $._declared_prefix_low),

    // The operators of PREFIX_LOW. Each is also an atom (`X = - ; ...`,
    // `Sign = - -> ...`); which one is left to the parse that survives.
    // A quoted `'-'` or `'+'` is the same operator (`integer('-'1)`).
    ...Object.fromEntries(PREFIX_LOW.map(([, , ops], i) => {
      const all = [...ops, ...ops.filter(o => o in QUOTED_SIGNS).map(o => QUOTED_SIGNS[o])];
      return [`_prefix_operator_${i}`, _ => prec(-10, all.length === 1 ? all[0] : choice(...all))];
    })),
    // The same for PREFIX_HIGH (`dynamic`, `table`, `record`, ...), which
    // are also plain atoms (`dynamic(record/3)`).
    ...Object.fromEntries(PREFIX_HIGH.map(([, , ops], i) => [
      `_prefix_operator_high_${i}`, _ => prec(-10, ops.length === 1 ? ops[0] : choice(...ops)),
    ])),

    // Whether such a symbol is a prefix operator or an atom (`... --> ...`,
    // `Op = // -> ...`) is left to the parse that survives (see `conflicts`).
    _symbolic_prefix_operator: $ => $._graphic,
    _infix_symbol_prefix_operator: _ => prec(-10, choice(':', '/', '//')),

    // Scryer and Trealla partial strings: `"abc"||Tail` is `[a,b,c|Tail]`.
    _partial_string: $ => prec.right(precOf(1), seq(
      field('left', $.string),
      // Scryer also reads the two bars apart: `"abc" | | Tail`.
      // Layout or comments may come between them.
      field('operator', alias(token(seq(
        '|',
        /([ \t\r\n]|\/\*([^*]|\*+[^*\/])*\*+\/|%[^\n]*)*/,
        '|',
      )), $.operator)),
      field('right', $._arg),
    )),

    // Full 1200 term, only reachable inside brackets.
    _term_1200: $ => choice(
      $._term,
      alias($._neck_operation, $.binary_operation),
      alias($._prefix_neck_operation, $.prefix_operation),
    ),

    _neck_operation: $ => prec.left(0, seq(
      field('left', $._term),
      field('operator', choice(...NECKS.map(n => alias(n, $.operator)))),
      field('right', $._term),
    )),

    _prefix_neck_operation: $ => seq(
      field('operator', alias(choice(':-', '?-'), $.operator)),
      field('argument', $._directive_body),
    ),

    _primary: $ => choice(
      // Never produced. It makes the scanner run wherever an operand is
      // expected, so a clause terminator there is lexed as `end`, a syntax
      // error, instead of as a `.` atom that swallows the next clauses. The
      // atom after it keeps every field that holds an operand required.
      seq($._end_guard, $.atom),
      $.atom,
      $.variable,
      $.integer,
      $.float,
      $.rational,
      $.char_code,
      $.string,
      $.back_quoted_string,
      $.quasi_quotation,
      alias($._partial_string, $.binary_operation),
      $.compound_term,
      $.zero_arity_compound,
      $.list,
      $.curly_term,
      $.dict,
      $.dict_call,
      $.index_term,
      $.parenthesized_term,
    ),

    // `Expr[Index]`, the postfix `[]` operator of library(wasm).
    index_term: $ => prec.left(precOf(40), seq(
      field('object', choice($.variable, $.dict_call, $.index_term)),
      token.immediate('['),
      field('index', $._arg),
      ']',
    )),

    // `(|)` is the bar as an atom. A prefix operator the file declares may
    // also be applied inside parentheses, as in a directive: `(handler _)`,
    // `(constraints _)` (library(chr)).
    parenthesized_term: $ => seq('(', choice($._term_1200, alias('|', $.atom)), ')'),

    // `foo(...)`: the functor must touch the opening bracket.
    compound_term: $ => seq(
      field('functor', $.atom),
      token.immediate('('),
      field('arguments', $.arguments),
      ')',
    ),

    // SWI-Prolog 7: `foo()`, a compound term with no arguments.
    zero_arity_compound: $ => seq(
      field('functor', $.atom),
      token.immediate('('),
      ')',
    ),

    arguments: $ => seq($._argument, repeat(seq(',', $._argument))),

    // SWI-Prolog reads an argument or a list element up to priority 1200,
    // as long as it holds no comma at the top (and, in a list, no bar):
    // `f(a;b)`, `opt(A|B)`, `f(a:-b)`, `f(:- a)`, `[a;b, c]`.
    ...argumentRules('_argument', ops => !ops.includes(',')),
    ...argumentRules('_list_element', ops => !ops.includes(',') && !ops.includes('|')),

    list: $ => seq(
      '[',
      $._list_element,
      repeat(seq(',', $._list_element)),
      optional(seq('|', field('tail', $._arg))),
      ']',
    ),

    curly_term: $ => seq('{', $._term_1200, '}'),

    // `Tag{Key: Value, ...}`
    dict: $ => seq(
      field('tag', choice($.atom, $.variable)),
      token.immediate('{'),
      optional(seq(
        $.dict_pair,
        repeat(seq(',', $.dict_pair)),
      )),
      '}',
    ),

    dict_pair: $ => seq(
      field('key', choice($.atom, $.integer)),
      ':',
      field('value', $._arg),
    ),

    // `Dict.key` and `Dict.put(...)`: the dot touches both sides.
    dict_call: $ => prec.left(precOf(100), seq(
      field('dict', choice($.variable, $.atom, $.dict, $.dict_call, $.index_term)),
      token.immediate('.'),
      field('function', choice(
        alias($._immediate_name, $.atom),
        alias($._immediate_variable, $.variable),
        alias($._immediate_quoted_atom, $.atom),
        alias($._immediate_compound, $.compound_term),
        alias($._immediate_zero_arity_compound, $.zero_arity_compound),
        alias($._immediate_integer, $.integer),
      )),
    )),

    _immediate_name: _ => token.immediate(new RegExp(`${LOWER}${ALNUM}*`, 'u')),
    _immediate_variable: _ => token.immediate(new RegExp(`${UPPER}${ALNUM}*`, 'u')),
    _immediate_quoted_atom: _ => token.immediate(quotedText('\'')),
    _immediate_integer: _ => token.immediate(/\d+/),
    _immediate_zero_arity_compound: $ => seq(
      field('functor', alias($._immediate_name, $.atom)),
      token.immediate('('),
      ')',
    ),
    _immediate_compound: $ => seq(
      field('functor', alias($._immediate_name, $.atom)),
      token.immediate('('),
      field('arguments', $.arguments),
      ')',
    ),

    atom: $ => choice(
      $._name,
      $._graphic,
      $._quoted_atom,
      seq('[', ']'),
      seq('{', '}'),
      '!',
      ';',
      prec(-10, choice(...OPERATOR_NAMES, ...Object.values(QUOTED_SIGNS))),
      prec(-10, $._declared_prefix_high),
      prec(-10, $._declared_prefix_mid),
      prec(-10, $._declared_prefix_low),
    ),

    _name: _ => new RegExp(`${LOWER}${ALNUM}*`, 'u'),

    // Symbol-character atoms that are not in the default operator table.
    // A dot directly before layout is handled by the external `end` token.
    _graphic: _ => token(/[#$&*+\-./:<=>?@^~\\\u00AC\u00B1\u00D7\u00F7\u2190-\u21FF\u2200-\u23FF\u25A0-\u27BF\u27C0-\u27EF\u2980-\u2AFF]+/),

    _quoted_atom: _ => token(quotedText('\'')),

    variable: _ => new RegExp(`${UPPER}${ALNUM}*`, 'u'),

    integer: _ => token(choice(
      /\d(_?\d)*/,
      /0x[0-9a-fA-F](_?[0-9a-fA-F])*/,
      // SWI-Prolog digit groups: `_` anywhere, and for a radix up to 10 a
      // single space between groups (`0b1111 0000`).
      /0o[0-7](_?[0-7])*( [0-7](_?[0-7])*)*/,
      /0b[01](_?[01])*( [01](_?[01])*)*/,
      /[1-9]\d*'[0-9a-zA-Z]+/,
      // SWI digit groups: 1 000 000
      /\d{1,3}( \d{3})+/,
    )),

    float: _ => token(choice(
      /\d(_?\d)*\.\d+([eE][+-]?\d+)?(Inf|NaN)?/,
      /\d(_?\d)*[eE][+-]?\d+/,
    )),

    rational: _ => token(/\d+r\d+/),

    char_code: _ => token(seq('0\'', choice(/\\(.|x[0-9a-fA-F]+\\?|[0-7]+\\?)/, '\'\'', '\'', /[^\\']/))),

    string: _ => token(quotedText('"')),

    back_quoted_string: _ => token(quotedText('`')),

    // SWI-Prolog quasi-quotation `{|Syntax||Text|}`, one token: the syntax
    // term runs to the first `||` and the text to the first `|}`.
    quasi_quotation: _ => token(seq(
      '{|',
      /([^|]|\|[^|])*/,
      '||',
      /([^|]|\|+[^|}])*\|*/,
      '|}',
    )),

    comment: _ => token(prec(1, choice(
      seq('%', /.*/),
      seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/'),
    ))),
  },
});
