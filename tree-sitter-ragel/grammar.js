/**
 * @file Ragel grammar for tree-sitter
 * @license MIT
 *
 * A `.rl` file is host-language code with Ragel sections: `%%{ ... }%%` and the
 * single-line `%% ...`. The statements of every section are direct children of
 * `specification`; the code between sections is `host_code`.
 */

const immd = (x) => token.immediate(x);

// Prefixes of the keyword forms of the embedding operators (`> to`, `<> eof`, ...).
const STATE_PREFIXES = ['>', '<', '$', '%', '@', '<>'];

// The embedding operators of each action kind (ragel's scanner, rlscan.rl): one
// token, or a prefix followed by a keyword.
const STATE_ACTION_OPERATORS = [
  ['~', 'to'],   // to-state actions
  ['*', 'from'], // from-state actions
  ['/', 'eof'],  // EOF actions
  ['!', 'err'],  // global error actions
];
const LOCAL_ERROR_OPERATOR = ['^', 'lerr'];

const operatorForms = ([suffix, keyword]) => [
  ...STATE_PREFIXES.map((prefix) => prefix + suffix),
  ...STATE_PREFIXES.map((prefix) => seq(prefix, keyword)),
];

module.exports = grammar({
  name: 'ragel',

  word: $ => $.word,

  externals: $ => [
    $.host_code, // code outside the sections
    $._block_code, // host code inside an action block `{ ... }`
    $._expression_code, // host code up to `;` (getkey, access, variable, fexec, fgoto *, ...)
    $._line_end, // the newline that ends a single-line `%%` section
    $._error_sentinel, // valid only in error recovery: the scanner then gives no token
  ],

  extras: $ => [
    $.comment,
    /\\\r?\n/,
    /[\t\n\r ]+/,
  ],

  inline: $ => [
    $._fsm_name,
    $._lhs,
    $._rhs,
    $._escape,
  ],

  conflicts: $ => [
    // In a scanner, `pattern {2};` repeats the pattern and `pattern { code };` gives it an
    // action: the external scanner reads a block that holds only a count as a count.
    [$._factor_aug, $.repeat],
  ],

  supertypes: $ => [
    $._statement,
  ],

  rules: {

    specification: $ => repeat(choice(
      $.host_code,
      seq('%%{', repeat($._statement), '}%%'),
      seq('%%', repeat($._statement), $._line_end),
    )),

    _statement: $ => choice(
      $.machine_decl,
      $.include_spec,
      $.import_spec,
      $.machine_def,
      $.machine_inst,
      $.action_spec,
      $.alphtype_spec,
      $.getkey_spec,
      $.access_spec,
      $.variable_spec,
      $.write_statement,
      $.prepush_spec,
      $.postpop_spec,
      $.export_block,
    ),

    machine_decl: $ => seq(
      'machine',
      field('name', $.word),
      ';'
    ),

    include_spec: $ => choice(
      seq('include', $._fsm_name, optional($.string), ';'),
      seq('include', $.string, ';'),
    ),

    _fsm_name: $ => field('machine', $.word),

    import_spec: $ => seq(
      'import', $.string, ';'
    ),

    machine_def: $ => seq(
      optional('export'),
      field('name', $.word),
      '=',
      field('expr', $._expression),
      ';'
    ),

    machine_inst: $ => seq(
      optional('export'),
      field('name', $.word),
      ':=',
      field('expr', choice($._expression, $.scanner)),
      ';'
    ),

    action_spec: $ => seq(
      'action',
      field('name', $.word),
      field('body', $.action_block),
    ),

    alphtype_spec: $ => seq(
      'alphtype',
      field('type', $.word),
      optional(field('type', $.word)),
      ';',
    ),

    getkey_spec: $ => seq(
      'getkey',
      repeat(field('value', $._inline_expr_item)),
      ';',
    ),

    access_spec: $ => seq(
      'access',
      repeat(field('value', $._inline_expr_item)),
      ';',
    ),

    variable_spec: $ => seq(
      'variable',
      field('name', $.word),
      repeat(field('value', $._inline_expr_item)),
      ';',
    ),

    write_statement: $ => seq(
      'write',
      field('command', $.word),
      repeat(field('option', $.word)),
      ';',
    ),

    prepush_spec: $ => seq('prepush', field('body', $.action_block)),

    postpop_spec: $ => seq('postpop', field('body', $.action_block)),

    export_block: $ => seq('export', '{', repeat($._statement), '}'),

    //
    // Scanner (longest-match machine)
    // ===============================
    //
    scanner: $ => seq(
      '|*',
      repeat(choice(
        $.scanner_rule,
        $.action_spec,
        $.machine_def,
      )),
      '*',
      '|',
    ),

    scanner_rule: $ => seq(
      field('pattern', $._expression),
      optional(choice(
        seq('=>', $._action_ref),
        field('action', $.action_block),
      )),
      ';',
    ),

    //
    // Expression
    // ==========
    //
    _expression: $ => choice(
      $.join,
      $._binary_expression
    ),

    // parse as list (lists in AST are easier for humans to read)
    join: $ => seq(
      repeat1(seq(
        $._binary_expression,
        field('operator',',')
      )),
      $._binary_expression
    ),

    _binary_expression: $ => choice(
      $.combine,
      $.intersect,
      $.subtract,
      $._term,
    ),

    combine: $ => prec.left(seq(
      $._lhs,
      field('operator','|'),
      $._rhs,
    )),

    intersect: $ => prec.left(seq(
      $._lhs,
      field('operator','&'),
      $._rhs,
    )),

    subtract: $ => prec.left(seq(
      $._lhs,
      field('operator',choice('--','-')),
      $._rhs,
    )),

    _lhs: $ => field('lhs', $._binary_expression),
    _rhs: $ => field('rhs', $._binary_expression),

    // Left associative: `-` after a machine is a subtraction, not a negative
    // number concatenated to it (ragel's `term_short`).
    _term: $ => prec.left(choice(
      $.concatenate,
      $._factor_label
    )),

    // parse as list (lists in AST are easier for humans to read). Ragel
    // concatenates two machines written side by side, or joined by `.` or by the
    // guarded concatenation operators `:>`, `:>>` and `<:`.
    concatenate: $ => prec.left(seq(
      $._factor_label,
      repeat1(seq(
        optional(field('operator', choice('.', ':>', ':>>', '<:'))),
        $._factor_label,
      )),
    )),

    _factor_label: $ => choice(
      $.label,
      $._factor_ep
    ),

    label: $ => seq(
      $.word, ':', $._factor_label
    ),

    _factor_ep: $ => choice(
      $.epsilon,
      $._factor_aug
    ),

    // `m -> label`: epsilon transitions to a label.
    epsilon: $ => seq(
      field('operand', $._factor_ep),
      '->',
      field('target', $.state_ref),
    ),

    _factor_aug: $ => choice(
      $.action_embedding,
      $.priority_embedding,
      $.condition_embedding,
      $._factor_rep
    ),

    action_embedding: $ => seq(
      field('operand', $._factor_aug),
      choice(
        seq(
          field('operator', choice(
            '>', '@', '$', '%',
            ...STATE_ACTION_OPERATORS.flatMap(operatorForms),
          )),
          $._action_ref,
        ),
        seq(
          field('operator', choice(...operatorForms(LOCAL_ERROR_OPERATOR))),
          choice(
            $._action_ref,
            seq('(', field('name', $.word), ',', $._action_ref, ')'),
          ),
        ),
      ),
    ),

    priority_embedding: $ => seq(
      field('operand', $._factor_aug),
      field('operator', choice('>', '@', '$', '%')),
      choice(
        field('priority', $._priority),
        seq('(', field('name', $.word), ',', field('priority', $._priority), ')'),
      ),
    ),

    _priority: $ => choice($.uint, $.signed),

    condition_embedding: $ => seq(
      field('operand', $._factor_aug),
      field('operator', choice(
        '>?', '$?', '%?',
        seq(choice('>', '$', '%'), 'when'),
        'when', 'inwhen', 'outwhen',
      )),
      optional('!'),
      $._action_ref,
    ),

    _action_ref: $ => choice(
      field('action', $.word),
      seq('(', field('action', $.word), ')'),
      field('action', $.action_block),
    ),

    _factor_rep: $ => choice(
      $.repeat,
      $._factor_neg
    ),

    repeat: $ => choice(
      seq($._factor_rep, $._rep_op),
      seq($._factor_rep, $.limits),
    ),

    _rep_op: $ => choice(
      '*',  // Star
      '**', // StarStar
      '?',  // Optional
      '+',  // Plus
    ),

    limits: $ => choice(
      seq('{', $._exactly,                  '}'), // ExactRep
      seq('{',             ',', $._maximum, '}'), // MaxRep
      seq('{', $._mininum, ',',             '}'), // MinRep
      seq('{', $._mininum, ',', $._maximum, '}'), // RangeRep
    ),

    _mininum: $ => field('minimum', $.uint),
    _maximum: $ => field('maximum', $.uint),
    _exactly: $ => field('exactly', $.uint),

    _factor_neg: $ => choice(
      $.negate,
      $._factor
    ),

    negate: $ => choice(
      seq('!', $._factor_neg),
      seq('^', $._factor_neg),
    ),

    _factor: $ => choice(
      $._alphabet_num,
      $.word,
      $.string,
      $.char_class,
      $.regex,
      $.group,
      alias($._literal_range, $.range),
    ),

    group: $ => seq(
      '(', $._expression, ')',
    ),

    // `'a'..'z'`, `0x00..0x7f`
    _literal_range: $ => seq(
      field('low', $._range_literal),
      '..',
      field('high', $._range_literal),
    ),

    _range_literal: $ => choice($.string, $._alphabet_num),

    //
    // Literal
    // =======
    //
    // A number may be negative, not signed with `+` (`+1` is a priority only).
    _alphabet_num: $ => choice(
      $.uint,
      alias($._negative, $.signed),
      $.hex,
    ),

    // Ragel ends a concatenation at `-`: `a -1` is a subtraction.
    _negative: $ => prec(-1, seq(field('sign','-'), $.uint)),

    signed: $ => choice(
      seq(field('sign','-'), $.uint),
      seq(field('sign','+'), $.uint),
    ),

    uint:       $ => token(/[0-9]+/),
    hex:        $ => token(/0x[0-9a-fA-F]+/),
    word:       $ => token(/[a-zA-Z_][a-zA-Z_0-9]*/),

    string: $ => choice(
      token(/"([^"\\]|\\(.|\r?\n))*"i?/),
      token(/'([^'\\]|\\(.|\r?\n))*'i?/)
    ),

    //
    // Regex (character class)
    // -----------------------
    regex: $ => seq(
      '/',
      repeat($._re_reg_item),
      '/',
      optional(immd('i'))
    ),

    _re_reg_item: $ => choice(
      alias($.reg_repeat,$.repeat),
      $._reg_item
    ),

    reg_repeat: $ => seq(
      $._reg_item, immd('*')
    ),

    _reg_item: $ => choice(
      $.char_class,
      alias('.',$.any),
      $._codepoint,
      // outside brackets, `-` and `]` are plain characters
      alias(/[\-\]]/, $.literal),
    ),

    char_class: $ => seq(
      '[',
      optional(choice(
        alias($.re_negate, $.negate),
        $._char_cls_expr
      )),
      ']',
    ),

    re_negate: $ => seq(
      immd(prec(99,'^')),
      optional($._char_cls_expr)
    ),

    _char_cls_expr: $ => repeat1(choice(
      $.range,
      $._codepoint
    )),

    range: $ => seq(
      field('low', $._codepoint),
      '-',
      field('high', $._codepoint),
    ),

    _codepoint: $ => choice(
      $.literal,
      $._escape
    ),

    // any other token has preference; `#` is a character here, not a comment
    literal: $ => choice(
      /[^\\\-\]#]/,
      token(prec(1, '#')),
      immd(prec(2,/[ \t]/))
    ),

    //
    // Escape sequence
    // ---------------
    _escape: $ => choice(
      $.ctrl_code,
      $.quote,
      $.escape
    ),

    ctrl_code: $ => immd(seq(
      '\\', choice('a', 'b', 't', 'n', 'v', 'f', 'r')
    )),

    quote: $ => immd(seq(
      '\\', choice('\\', '.', '*', '[', ']', '/', '-')
    )),

    // unknown escape
    escape: $ => immd(seq(
      '\\', /./
    )),

    //
    // Action blocks: host code with Ragel's action statements
    // =======================================================
    //
    action_block: $ => seq(
      '{',
      repeat($._inline_block_item),
      '}',
    ),

    _inline_block_item: $ => choice(
      alias($._block_code, $.host_code),
      $.builtin_value,
      $.entry_expression,
      $.hold_statement,
      $.exec_statement,
      $.goto_statement,
      $.next_statement,
      $.call_statement,
      $.ret_statement,
      $.break_statement,
    ),

    _inline_expr_item: $ => choice(
      alias($._expression_code, $.host_code),
      $.builtin_value,
      $.entry_expression,
    ),

    hold_statement: $ => seq('fhold', ';'),

    exec_statement: $ => seq(
      'fexec',
      repeat(field('expression', $._inline_expr_item)),
      ';',
    ),

    goto_statement: $ => seq('fgoto', $._jump_target, ';'),

    next_statement: $ => seq('fnext', $._jump_target, ';'),

    call_statement: $ => seq('fcall', $._jump_target, ';'),

    _jump_target: $ => choice(
      field('target', $.state_ref),
      seq('*', repeat(field('expression', $._inline_expr_item))),
    ),

    ret_statement: $ => seq('fret', ';'),

    break_statement: $ => seq('fbreak', ';'),

    // `fpc`, `fc`, `fcurs`, `ftargs`
    builtin_value: $ => choice('fpc', 'fc', 'fcurs', 'ftargs'),

    entry_expression: $ => seq('fentry', '(', field('target', $.state_ref), ')'),

    state_ref: $ => seq(
      optional('::'),
      $.word,
      repeat(seq('::', $.word)),
    ),

    //
    // Other tokens
    // ============
    //

    comment: $ => token(/#[^\n]*/),

  }

});
