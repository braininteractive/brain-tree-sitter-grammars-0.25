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

    // fork: as in java.util.Properties, the key ends only at an unescaped
    // space, `=` or `:`, so the value starts after a separator (`a${b}=c`
    // has the key `a${b}`); a line that starts with `=` or `:` has an empty
    // key (`=v` maps "" to "v")
    property: $ => prec.left(1, choice(
      seq(
        $.key,
        optional(seq($._separator, optional($.value)))
      ),
      seq(choice('=', ':'), repeat($._space), $.value)
    )),

    _separator: $ => choice(
      seq(repeat1($._space), optional(seq(choice('=', ':'), repeat($._space)))),
      seq(choice('=', ':'), repeat($._space))
    ),

    key: $ => prec.right(
      repeat1(
        choice(
          '.',
          $._char,
          $.escape,
          $._index,
          '[',
          $._key_linebreak
        )
      )
    ),

    // fork: a key goes on after a line continuation, without the leading
    // white space of the next line (`ke\<newline>  y=v` has the key `key`)
    _key_linebreak: _ => token(seq('\\', choice('\r\n', '\r', '\n'), /[ \t\f]*/)),

    _index: $ => prec.dynamic(1, seq(
      '[', alias(repeat($._char), $.index), ']'
    )),

    value: $ => repeat1(choice(
      $._char,
      $.escape,
      $.substitution,
      $._linebreak,
      '${',
      $._final_backslash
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

    // fork: a backslash that ends the file is dropped (Java ignores it)
    _final_backslash: _ => prec(-1, '\\'),

    escape: _ => choice(
      /\\[^\r\n]/, /\\u[0-9a-fA-F]{4}/
    ),

    // fork: `\r` ends a line too (Java reads CR, LF and CR LF as line
    // terminators), so neither a comment nor a character runs over it
    comment: _ => /[#!][^\r\n]*/,

    _space: _ => /[ \t\f]/,

    _char: _ => prec(-1, /[^\r\n]/),

    _eol: _ => /[\r\n]|\r\n/
  }
});
