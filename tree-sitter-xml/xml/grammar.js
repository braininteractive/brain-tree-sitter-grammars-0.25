/**
 * @file Tree-sitter grammar definition for XML
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import * as c from '../common/common.mjs';

const O = optional;

export default grammar({
  name: 'xml',

  externals: $ => [
    // DTD
    $.PITarget,
    $._pi_content,
    $.Comment,

    // XML
    $.CharData,
    $._cdata_text,
    $._cdata_bracket,
    'xml-model',
    'xml-stylesheet',
    $._start_tag_name,
    $._end_tag_name,
    $._erroneous_end_name,
    '/>',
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
    document: $ => prec(2, seq(
      O($._bom),
      choice(
        // the XML declaration, if any, comes first: not even white space precedes it
        alias($._prolog_with_decl, $.prolog),
        seq(O($._S), O(alias($._prolog_without_decl, $.prolog))),
      ),
      field('root', $.element),
      repeat($._Misc),
    )),

    // the byte order mark of an UTF-8 or UTF-16 document
    _bom: _ => '\uFEFF',

    _prolog_with_decl: $ => seq(
      $.XMLDecl,
      repeat($._Misc),
      O(seq(
        $.doctypedecl,
        repeat($._Misc),
      )),
    ),

    _prolog_without_decl: $ => choice(
      seq(
        $._Misc_not_space,
        repeat($._Misc),
        O(seq(
          $.doctypedecl,
          repeat($._Misc),
        )),
      ),
      seq(
        $.doctypedecl,
        repeat($._Misc),
      ),
    ),

    _Misc: $ => choice(
      $._Misc_not_space,
      $._S
    ),

    _Misc_not_space: $ => choice(
      $.PI,
      $.StyleSheetPI,
      $.XmlModelPI,
      $.Comment,
    ),

    XMLDecl: $ => seq(
      '<?',
      'xml',
      $._VersionInfo,
      O($._EncodingDecl),
      O($._SDDecl),
      O($._S),
      '?>'
    ),

    _SDDecl: $ => seq(
      $._S,
      'standalone',
      $._Eq,
      c.str(choice('yes', 'no'))
    ),

    doctypedecl: $ => seq(
      '<!',
      'DOCTYPE',
      $._S,
      $.Name,
      O(seq($._S, $.ExternalID)),
      O($._S),
      O(seq(
        '[',
        repeat(choice(
          $._markupdecl,
          $._DeclSep
        )),
        ']',
        O($._S)
      )),
      '>'
    ),

    element: $ => choice(
      $.EmptyElemTag,
      seq($.STag, O($.content), $.ETag)
    ),

    EmptyElemTag: $ => seq(
      '<',
      alias($._start_tag_name, $.Name),
      c.rseq($._S, $.Attribute),
      O($._S),
      '/>'
    ),

    Attribute: $ => seq($.Name, $._Eq, $.AttValue),

    STag: $ => seq(
      '<',
      alias($._start_tag_name, $.Name),
      c.rseq($._S, $.Attribute),
      O($._S),
      '>'
    ),

    ETag: $ => seq('</', alias($._end_tag_name, $.Name), O($._S), '>'),

    _ErroneousETag: $ => seq(
      '</',
      alias($._erroneous_end_name, $.ERROR),
      O($._S),
      '>',
    ),

    content: $ => repeat1(
      choice(
        $.CharData,
        $.element,
        $._Reference,
        $.CDSect,
        $.PI,
        $.Comment
      )
    ),

    CDSect: $ => prec.left(
      seq($.CDStart, optional($.CData), ']]>')
    ),

    // The content is read in pieces (see `scan_cdata` in the scanner), the node is one.
    CData: $ => repeat1(choice($._cdata_text, $._cdata_bracket)),

    CDStart: _ => seq('<![', 'CDATA', '['),

    StyleSheetPI: $ => seq(
      '<?',
      'xml-stylesheet',
      c.rseq($._S, $.PseudoAtt),
      O($._S),
      '?>'
    ),

    XmlModelPI: $ => seq(
      '<?',
      'xml-model',
      c.rseq($._S, $.PseudoAtt),
      O($._S),
      '?>'
    ),

    PseudoAtt: $ => seq($.Name, $._Eq, $.PseudoAttValue),

    PseudoAttValue: $ => choice(
      c.att_value($, '"'),
      c.att_value($, "'")
    ),

    ...c.rules
  }
});
