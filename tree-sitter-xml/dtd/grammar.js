/**
 * @file Tree-sitter grammar definition for DTD
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import * as c from '../common/common.mjs';

const O = optional;

export default grammar({
  name: 'dtd',

  externals: $ => [
    $.PITarget,
    $._pi_content,
    $.Comment,
    $.ignoreSectContents,
  ],

  extras: _ => [],

  supertypes: $ => [
    $._markupdecl,
    $._AttType,
    $._EnumeratedType,
    $._EntityDecl,
    $._Reference,
  ],

  conflicts: $ => [
    [$.AttlistDecl, $.AttDef],
    // a parameter entity reference may stand for the whole rest of a definition: white space after it
    // either leads to a default declaration or to the next definition
    [$.AttDef, $._AttType],
    // after `PUBLIC "id"`, white space may end a NotationDecl or lead to the system literal
    [$.PublicID, $.ExternalID],
  ],

  word: $ => $.Name,

  rules: {
    extSubset: $ => seq(
      O($._bom),
      O($.TextDecl),
      repeat($._extSubsetDecl)
    ),

    // the byte order mark of an UTF-8 or UTF-16 file
    _bom: _ => '\uFEFF',

    TextDecl: $ => seq(
      '<?',
      'xml',
      O($._VersionInfo),
      $._EncodingDecl,
      O($._S),
      '?>'
    ),

    _extSubsetDecl: $ => choice(
      $._markupdecl,
      $.conditionalSect,
      $._DeclSep
    ),

    conditionalSect: $ => seq(
      '<![',
      O($._S),
      choice(
        seq(
          c.ref($, 'INCLUDE'),
          O($._S),
          '[',
          repeat($._extSubsetDecl),
        ),
        seq(
          'IGNORE',
          O($._S),
          '[',
          O($.ignoreSectContents),
        ),
      ),
      ']]>'
    ),

    ...c.rules
  }
});
