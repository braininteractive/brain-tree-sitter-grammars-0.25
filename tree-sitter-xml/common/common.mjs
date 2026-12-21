/**
 * @file Reusable constructs
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

/**
 * @see {@link https://www.w3.org/TR/xml/#NT-NameStartChar}
 */
const NAME_START_CHAR = ':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF' +
  '\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF' +
  '\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';

/**
 * @see {@link https://www.w3.org/TR/xml/#NT-NameChar}
 */
const NAME_CHAR = NAME_START_CHAR + '\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040';

/**
 * Characters that are not allowed in a document
 * @see {@link https://www.w3.org/TR/xml/#NT-Char}
 */
const NOT_CHAR = '\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\uFFFE\\uFFFF';

/** The decimal number of a character reference: 1 to 0x10FFFF, but not 0xD800-0xDFFF, 0xFFFE, 0xFFFF */
const CHAR_REF_DECIMAL = new RegExp('0*(?:' + [
  '[1-9][0-9]{0,3}', '[1-4][0-9]{4}', '5[0-4][0-9]{3}', '55[01][0-9]{2}', '552[0-8][0-9]', '5529[0-5]',
  '5734[4-9]', '573[5-9][0-9]', '57[4-9][0-9]{2}', '5[89][0-9]{3}', '6[0-4][0-9]{3}', '65[0-4][0-9]{2}',
  '655[0-2][0-9]', '6553[0-3]', '6553[6-9]', '655[4-9][0-9]', '65[6-9][0-9]{2}', '6[6-9][0-9]{3}', '[7-9][0-9]{4}',
  '[1-9][0-9]{5}', '10[0-9]{5}', '110[0-9]{4}', '111[0-3][0-9]{3}', '11140[0-9]{2}', '111410[0-9]', '111411[01]',
].join('|') + ')');

/** The hexadecimal number of a character reference: same range as above */
const CHAR_REF_HEX = new RegExp('0*(?:' + [
  '[1-9a-fA-F][0-9a-fA-F]{0,2}', '[1-9a-cA-C][0-9a-fA-F]{3}', '[dD][0-7][0-9a-fA-F]{2}', '[eE][0-9a-fA-F]{3}',
  '[fF][0-9a-eA-E][0-9a-fA-F]{2}', '[fF][fF][0-9a-eA-E][0-9a-fA-F]', '[fF][fF][fF][0-9a-dA-D]',
  '[1-9a-fA-F][0-9a-fA-F]{4}', '10[0-9a-fA-F]{4}',
].join('|') + ')');

/**
 * @param {"'" | ''} q
 * @see {@link https://www.w3.org/TR/xml/#NT-PubidChar}
 */
export const pubid_char = (q) =>
  new RegExp(`[ \\r\\na-zA-Z0-9\\-${q}()+,./:=?;!*#@$_%]*`);

/**
 * @param {GrammarSymbols<any>} $
 * @param {'"' | "'"} q
 */
export const att_value = ($, q) =>
  seq(
    q,
    field(
      'content',
      repeat(choice(
        new RegExp(`[^<&${q}${NOT_CHAR}]+`),
        $._Reference
      ))
    ),
    q
  );

/**
 * @param {GrammarSymbols<any>} $
 * @param {'"' | "'"} q
 */
export const entity_value = ($, q) =>
  seq(
    q,
    field(
      'content',
      repeat(choice(
        new RegExp(`[^%&${q}${NOT_CHAR}]+`),
        $.PEReference,
        $._Reference
      ))
    ),
    q
  );


/** @param {RuleOrLiteral[]} choices */
export const str = (...choices) =>
  choice(
    seq("'", ...choices, "'"),
    seq('"', ...choices, '"')
  );

/**
 * @param {GrammarSymbols<any>} $
 * @param {RuleOrLiteral[]} choices
 */
export const ref = ($, ...choices) =>
  choice(...choices, $.PEReference);

/** @param {RuleOrLiteral[]} rules */
export const rseq = (...rules) => repeat(seq(...rules));

/** @param {RuleOrLiteral[]} rules */
export const rseq1 = (...rules) => repeat1(seq(...rules));

const O = optional;

/** @type {Record<string, ($: GrammarSymbols<any>) => RuleOrLiteral>} */
export const rules = {
    _markupdecl: $ => choice(
      $.elementdecl,
      $.AttlistDecl,
      $._EntityDecl,
      $.NotationDecl,
      $.PI,
      $.Comment
    ),

    _DeclSep: $ => choice($.PEReference, $._S),

    elementdecl: $ => seq(
      '<!',
      'ELEMENT',
      $._S,
      ref($, $.Name),
      $._S,
      $.contentspec,
      O($._S),
      '>'
    ),

    contentspec: $ => choice(
      'EMPTY',
      'ANY',
      $.Mixed,
      $.children,
      $.PEReference
    ),

    Mixed: $ => choice(
      seq(
        '(',
        O($._S),
        ref($, '#PCDATA'),
        rseq(
          O($._S),
          '|',
          O($._S),
          ref($, $.Name),
        ),
        O($._S),
        rseq(
          $.PEReference,
          O($._S)
        ),
        ')',
        '*'
      ),
      prec(-1, seq(
        '(',
        O($._S),
        ref($, '#PCDATA'),
        O($._S),
        rseq(
          $.PEReference,
          O($._S)
        ),
        ')'
      ))
    ),

    children: $ => prec(1, seq(
      $._choice,
      O(choice('?', '*', '+'))
    )),

    _cp: $ => prec.left(seq(
      ref($, $.Name, $._choice),
      O(choice('?', '*', '+'))
    )),

    // a parenthesised group: a sequence (`,`) or a choice (`|`), never both
    _choice: $ => choice(
      seq(
        '(',
        O($._S),
        $._cp,
        repeat1(seq(
          O($._S),
          '|',
          O($._S),
          $._cp
        )),
        rseq(
          O($._S),
          $.PEReference,
        ),
        O($._S),
        ')'
      ),
      seq(
        '(',
        O($._S),
        $._cp,
        rseq(
          O($._S),
          ',',
          O($._S),
          $._cp
        ),
        rseq(
          O($._S),
          $.PEReference,
        ),
        O($._S),
        ')'
      )
    ),

    AttlistDecl: $ => seq(
      '<!',
      'ATTLIST',
      $._S,
      ref($, $.Name),
      repeat(choice(
        $.AttDef,
        seq(O($._S), $.PEReference)
      )),
      O($._S),
      '>'
    ),

    // The default declaration is required, except where a parameter entity reference stands for
    // the whole rest of the definition: its replacement text is padded with white space and may
    // hold the type and the default (`x %atts;`), or just the default (`x CDATA%default;`).
    AttDef: $ => seq(
      $._S,
      ref($, $.Name),
      choice(
        seq(
          $._S,
          $._AttType,
          choice(
            seq($._S, $.DefaultDecl),
            alias($._PEDefault, $.DefaultDecl)
          )
        ),
        // a reference as the type, directly followed by the default (`%type;#IMPLIED`)
        seq(
          O($._S),
          $.PEReference,
          alias($._DefaultDeclNoPE, $.DefaultDecl)
        ),
        // the reference alone is the type and default of the definition, unless it can instead
        // be an item of the list or the default of the definition before
        prec.dynamic(-1, seq(O($._S), $.PEReference))
      )
    ),

    _PEDefault: $ => $.PEReference,

    _AttType: $ => choice(
      $.StringType,
      $.TokenizedType,
      $._EnumeratedType,
      $.PEReference
    ),

    StringType: _ => 'CDATA',

    TokenizedType: _ => token(choice(
      'ID',
      'IDREF',
      'IDREFS',
      'ENTITY',
      'ENTITIES',
      'NMTOKEN',
      'NMTOKENS',
    )),

    _EnumeratedType: $ => choice(
      $.NotationType,
      $.Enumeration
    ),

    NotationType: $ => seq(
      'NOTATION',
      $._S,
      '(',
      O($._S),
      ref($, $.Name),
      rseq(
        O($._S),
        '|',
        O($._S),
        ref($, $.Name)
      ),
      O($._S),
      ')'
    ),

    Enumeration: $ => seq(
      '(',
      O($._S),
      ref($, $.Nmtoken),
      rseq(
        O($._S),
        '|',
        O($._S),
        ref($, $.Nmtoken)
      ),
      O($._S),
      ')'
    ),

    DefaultDecl: $ => choice(
      $._DefaultDeclNoPE,
      $.PEReference
    ),

    _DefaultDeclNoPE: $ => choice(
      '#REQUIRED',
      '#IMPLIED',
      seq(
        O(seq('#FIXED', $._S)),
        $.AttValue
      )
    ),

    _EntityDecl: $ => choice(
      $.GEDecl,
      $.PEDecl
    ),

    GEDecl: $ => seq(
      '<!',
      'ENTITY',
      $._S,
      ref($, $.Name),
      $._S,
      choice(
        $.EntityValue,
        seq(
          ref($, $.ExternalID),
          O($.NDataDecl)
        )
      ),
      O($._S),
      '>'
    ),

    PEDecl: $ => seq(
      '<!',
      'ENTITY',
      $._S,
      '%',
      $._S,
      $.Name,
      $._S,
      // in the external subset a parameter entity reference may stand for the definition
      // (`<!ENTITY % m.mod %m.decl;>`, the XHTML and SVG modularization drivers)
      ref($, $.EntityValue, $.ExternalID),
      O($._S),
      '>'
    ),

    EntityValue: $ => choice(
      entity_value($, '"'),
      entity_value($, "'")
    ),

    NDataDecl: $ => seq($._S, 'NDATA', $._S, ref($, $.Name)),

    NotationDecl: $ => seq(
      '<!',
      'NOTATION',
      $._S,
      ref($, $.Name),
      $._S,
      choice($.ExternalID, $.PublicID),
      O($._S),
      '>'
    ),

    PEReference: $ => seq('%', $.Name, ';'),

    _S: _ => /[ \t\r\n]+/,

    Name: _ => new RegExp(`[${NAME_START_CHAR}][${NAME_CHAR}]*`, 'u'),

    Nmtoken: _ => new RegExp(`[${NAME_CHAR}]+`, 'u'),

    _Reference: $ => choice($.EntityRef, $.CharRef),

    EntityRef: $ => seq('&', $.Name, ';'),

    // The number must not name a character that is illegal in every version of XML
    // (NUL, surrogates, U+FFFE, U+FFFF, above U+10FFFF).
    // @see {@link https://www.w3.org/TR/xml/#NT-CharRef}
    CharRef: _ => choice(
      seq('&#', CHAR_REF_DECIMAL, ';'),
      seq('&#x', CHAR_REF_HEX, ';')
    ),

    AttValue: $ => choice(
      att_value($, '"'),
      att_value($, "'")
    ),

    ExternalID: $ => choice(
      seq('SYSTEM', $._S, $.SystemLiteral),
      seq('PUBLIC', $._S, $.PubidLiteral, $._S, $.SystemLiteral)
    ),

    PublicID: $ => seq(ref($, 'PUBLIC'), $._S, $.PubidLiteral),

    SystemLiteral: $ => choice(
      seq('"', alias(/[^"]*/, $.URI), '"'),
      seq("'", alias(/[^']*/, $.URI), "'")
    ),

    PubidLiteral: _ => choice(
      seq('"', pubid_char("'"), '"'),
      seq("'", pubid_char(''), "'")
    ),

    _VersionInfo: $ => seq(
      $._S,
      'version',
      $._Eq,
      str($.VersionNum)
    ),

    VersionNum: _ => /1\.[0-9]+/,

    _EncodingDecl: $ => seq(
      $._S,
      'encoding',
      $._Eq,
      str($.EncName)
    ),

    EncName: _ => /[A-Za-z][A-Za-z0-9._\-]*/,

    PI: $ => seq(
      '<?',
      $.PITarget,
      O(seq($._S, O($._pi_content))),
      '?>'
    ),

    _Eq: $ => seq(O($._S), '=', O($._S))
}
