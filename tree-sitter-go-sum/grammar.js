/**
 * @file gosum grammar for tree-sitter
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 * @see {@link https://go.dev/ref/mod#go-sum-files|official syntax spec}
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: 'gosum',

  rules: {
    // fork: an empty go.sum is valid (a module without dependencies)
    checksum_database: $ => repeat($.checksum),

    checksum: $ => seq(
      $.module_path,
      seq($.version, optional(seq('/', 'go.mod'))),
      $.checksum_value,
    ),

    // fork: `~` is allowed in module paths (`git.sr.ht/~user/repo`)
    module_path: _ => /[a-zA-Z0-9\-_\./~]+/,
    version: $ => seq(
      alias(seq(
        'v',
        field('major', $.number),
        '.',
        field('minor', $.number),
        '.',
        field('patch', $.number)), $.module_version),
      optional(seq(
        '-',
        field(
          'pre_release',
          choice(
            $.number_with_decimal, // YYYYMMDDHHMMSS
            seq(
              choice('alpha', 'beta', 'dev', 'pre', 'rc'),
              optional('.'),
              $.number,
              optional(seq('.', $.number_with_decimal)),
            ),
            // fork: any other SemVer pre-release (`-RC1`, `-preview8`, `-vault-5`,
            // `-ce-rc1.0.<timestamp>-<hash>`, a bare `-beta`)
            seq(
              optional(seq(choice('alpha', 'beta', 'dev', 'pre', 'rc'), optional('.'))),
              $.pre_release_tag,
            ),
            choice('alpha', 'beta', 'dev', 'pre', 'rc'),
            // fork: a pre-release whose first identifier starts with digits and
            // goes on with letters (`-0alpha`, `-1rc.2`), valid SemVer
            alias($._digit_led_tag, $.pre_release_tag),
          ),
        ),
        optional(seq(
          '-',
          field('build', $.hex_number),
          // fork: a pseudo-version followed by more identifiers (`-<time>-<hash>.4`)
          optional(seq('.', $.pre_release_tag)),
        )),
      )),
      optional('+incompatible'),
    ),

    checksum_value: $ => seq(
      $.hash_version,
      ':',
      $.hash,
    ),

    // fork: the hash column is an algorithm name and a base64 hash; only h1
    // exists today, and go.dev/ref/mod names its successors h2 and so on
    hash_version: _ => /h[0-9]+/,

    hash: _ => /[a-zA-Z0-9+/]+={0,2}/,

    number: _ => /\d+/,
    number_with_decimal: _ => /[\d\.]+/,
    hex_number: _ => /[0-9a-fA-F]+/,

    // fork: the rest of a SemVer pre-release: dot-separated identifiers of
    // `[0-9A-Za-z-]`. Lower lexical precedence than the specific tokens above,
    // so versions that parsed before keep their trees.
    pre_release_tag: _ => token(prec(-1, /[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*/)),
    // fork: numeric identifiers, then one that holds a letter (`0alpha`,
    // `0.dev.0.<timestamp>-<hash>`, the pseudo-version of a `-0.dev`
    // pre-release). The letter must come before any `-`, so a pseudo-version
    // timestamp (`0.20200101000000-abcdef`) still lexes as a
    // number_with_decimal and keeps its build field.
    _digit_led_tag: _ => token(prec(1, /[0-9]+(\.[0-9]+)*(\.[0-9]*[A-Za-z]|[A-Za-z])[0-9A-Za-z-]*(\.[0-9A-Za-z-]+)*/)),
  },
});
