/**
 * @file Java properties grammar for tree-sitter
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: 'properties',

  extras: _ => [],

  externals: $ => [
    $._eof
  ],

  // fork: a `[` without its `]` in a key and a `${` without its `}` in a value
  // are plain text (Java reads them literally); the parser tries both readings
  conflicts: $ => [
    [$.key, $._index],
    [$.value, $.substitution],
  ],

  rules: {
    file: $ => repeat(seq(
      repeat($._space),
      optional(choice(
        $.property,
        $.comment
      )),
      choice($._eol, $._eof)
    )),

    property: $ => prec.left(1, seq(
      $.key,
      repeat($._space),
      optional(choice('=', ':')),
      repeat($._space),
      optional($.value)
    )),

    key: $ => prec.right(
      repeat1(
        choice(
          '.',
          $._char,
          $.escape,
          $._index,
          '['
        )
      )
    ),

    _index: $ => prec.dynamic(1, seq(
      '[', alias(repeat($._char), $.index), ']'
    )),

    value: $ => repeat1(choice(
      $._char,
      $.escape,
      $.substitution,
      $._linebreak,
      '${'
    )),

    substitution: $ => prec.dynamic(1, seq(
      '${',
      repeat1(choice(
        $.key,
        $.substitution
      )),
      optional(choice(
        $._default,
        $._secret
      )),
      '}'
    )),

    _default: $ => seq(':', optional(field('default', $._content))),

    _secret: $ => seq('::', alias($._content, $.secret)),

    _content: $ => repeat1(
      choice($._char, $.escape, $.substitution)
    ),

    _linebreak: $ => seq('\\', $._eol),

    escape: _ => choice(
      /\\[^\r\n]/, /\\u[0-9a-fA-F]{4}/
    ),

    comment: _ => /[#!].*/,

    _space: _ => /[ \t\f]/,

    _char: _ => prec(-1, /./),

    _eol: _ => /[\r\n]|\r\n/
  }
});
