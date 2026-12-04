/**
 * @file Make grammar for tree-sitter
 * @author Alexandre Muller
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const START_CHARSET = 'a-zA-Z0-9%\\+\\-\\.@_\\*\\?\\/~\\u0080-\\uFFFF';
// glob brackets (`*.[ch]`) inside a word, not at its start
const CHARSET = START_CHARSET + '\\[\\]';
const ESCAPE_SET = 'abtnvfrE!"#\\$&\'\\(\\)\\*,;<>\\?\\[\\\\\\]^`{\\|}~';

const NEWLINE = token.immediate(/[\r\n]+/);
// A line terminator: a newline, or the end of the file when its last line has
// no newline (external zero-width token, see src/scanner.c).
const NL = choice(NEWLINE, sym('_eof'));
const WS = token.immediate(/[\t ]+/);
const SPLIT = alias(token.immediate(seq('\\', /\r?\n|\r/)), '\\');

const AUTOMATIC_VARS = ['@', '%', '<', '?', '^', '+', '/', '*'];

const DEFINE_OPS = ['=', ':=', '::=', '?=', '+='];

const FUNCTIONS = [
  'subst',
  'patsubst',
  'strip',
  'findstring',
  'filter',
  'filter-out',
  'sort',
  'word',
  'words',
  'wordlist',
  'firstword',
  'lastword',
  'dir',
  'notdir',
  'suffix',
  'basename',
  'addsuffix',
  'addprefix',
  'join',
  'wildcard',
  'realpath',
  'abspath',
  'error',
  'warning',
  'info',
  'origin',
  'flavor',
  'foreach',
  'if',
  'or',
  'and',
  'intcmp',
  'let',
  'call',
  'eval',
  'file',
  'value',
  'guile',
];

export default grammar({
  name: 'make',

  word: $ => $.word,

  externals: $ => [
    $._eof,
    $._empty_pattern,
    $._empty_value,
    $._dollar_eol,
    $._empty_line,
    $._define_body,
  ],

  conflicts: $ => [
    [$.variable_reference, $.substitution_reference, $.automatic_variable,
      $.function_call, $.shell_function, $._escaped_dollar],
  ],

  inline: $ => [
    $._targets,
    $._target_pattern,
    $._prerequisites_pattern,
    $._prerequisites,
    $._order_only_prerequisites,
    $._target_or_pattern_assignment,

    $._primary,
    $._name,
    $._string,
  ],

  extras: $ => [
    /\s/,
    alias(token(seq('\\', /\r?\n|\r/)), '\\'),
    $.comment,
  ],

  rules: {
    // 3.1
    makefile: $ => repeat($._thing),

    _thing: $ => choice(
      $.rule,
      $._variable_definition,
      $._directive,
      seq($._function, optional(WS), NL),
      // `$(recurse)`: a variable whose value is expanded into makefile text
      seq($._variable, optional(WS), NL),
    ),

    // Rules {{{
    // 2.1
    rule: $ => choice(
      $._ordinary_rule,
      $._static_pattern_rule,
    ),

    _ordinary_rule: $ => prec.right(seq(
      $._targets,
      choice(':', '&:', '::'),
      optional(WS),
      optional($._prerequisites),
      choice(
        $.recipe,
        NL,
      ),
    )),

    // 4.12.1
    _static_pattern_rule: $ => prec.right(seq(
      $._targets,
      choice(':', '::'),
      optional(WS),
      $._target_pattern,
      ':',
      optional(WS),
      optional($._prerequisites_pattern),
      optional(seq(
        '|',
        optional(WS),
        optional($._order_only_prerequisites),
      )),
      choice(
        $.recipe,
        NL,
      ),
    )),

    _targets: $ => choice(
      alias($.list, $.targets),
      // a directive name used as a target: `include: a.h b.h`
      alias($._keyword_target, $.targets),
    ),

    _keyword_target: $ => alias(
      choice('include', 'sinclude', 'export', 'unexport', 'vpath'),
      $.word,
    ),

    // LINT: List shall have length one
    _target_pattern: $ => field(
      'target',
      alias($.list, $.pattern_list),
    ),

    // 4.3
    _prerequisites: $ => choice(
      $._normal_prerequisites,
      seq(
        optional($._normal_prerequisites),
        '|',
        optional(WS),
        optional($._order_only_prerequisites),
      ),
    ),

    _normal_prerequisites: $ => field(
      'normal',
      alias($.list, $.prerequisites),
    ),

    _order_only_prerequisites: $ => field(
      'order_only',
      alias($.list, $.prerequisites),
    ),

    _prerequisites_pattern: $ => field(
      'prerequisite',
      alias($.list, $.pattern_list),
    ),

    recipe: $ => prec.right(choice(
      // the first recipe line may be attached to the
      // target-and-prerequisites line with a semicolon
      // in between
      seq(
        $._attached_recipe_line,
        NL,
        repeat(choice(
          $.conditional,
          $._prefixed_recipe_line,
        )),
      ),
      seq(
        NL,
        repeat1(choice(
          $.conditional,
          $._prefixed_recipe_line,
        )),
      ),
    )),

    _attached_recipe_line: $ => seq(
      ';',
      optional($.recipe_line),
    ),

    _prefixed_recipe_line: $ => seq(
      $._recipeprefix,
      optional($.recipe_line),
      NL,
    ),

    recipe_line: $ => seq(
      optional(choice(
        ...['@', '-', '+'].map(c => token(prec(1, c))),
      )),
      alias($._line_text, $.shell_text),
    ),
    // }}}
    // Variables {{{
    _variable_definition: $ => choice(
      $.VPATH_assignment,
      $.RECIPEPREFIX_assignment,
      $.variable_assignment,
      $.shell_assignment,
      $.define_directive,
    ),

    // 4.5.1
    VPATH_assignment: $ => seq(
      field('name', 'VPATH'),
      optional(WS),
      field('operator', choice(...DEFINE_OPS)),
      // `VPATH :=` clears the search path (a zero-width value)
      field('value', choice($.paths, alias($._empty_paths, $.paths))),
      NL,
    ),

    RECIPEPREFIX_assignment: $ => seq(
      field('name', '.RECIPEPREFIX'),
      optional(WS),
      field('operator', choice(...DEFINE_OPS)),
      field('value', choice(
        alias($._assignment_text, $.text),
        alias($._empty_line, $.text),
      )),
      NL,
    ),

    // 6.5
    variable_assignment: $ => seq(
      optional($._target_or_pattern_assignment),
      $._name,
      repeat(choice(WS, SPLIT)),
      field('operator', choice(...DEFINE_OPS)),
      optional(WS),
      optional(field('value', alias($._assignment_text, $.text))),
      NL,
    ),

    _target_or_pattern_assignment: $ => seq(
      field('target_or_pattern', $.list),
      choice(':', '::'),
      optional(WS),
      repeat(choice('export', 'override', 'private')),
    ),

    shell_assignment: $ => seq(
      field('name', $.word),
      optional(WS),
      field('operator', '!='),
      optional(WS),
      field('value', alias($._line_text, $.shell_command)),
      NL,
    ),

    define_directive: $ => seq(
      'define',
      field('name', choice(
        $.word,
        $.concatenation,
        $._variable,
        $._function,
      )),
      optional(WS),
      optional(field('operator', choice(...DEFINE_OPS))),
      optional(WS),
      NL,
      // the body runs to the matching `endef`; nested define/endef pairs are
      // counted as make counts them (src/scanner.c)
      optional(field('value',
        alias($._define_body, $.raw_text),
      )),
      token(prec(1, 'endef')),
      optional(WS),
      NL,
    ),
    // }}}
    // Directives {{{
    _directive: $ => choice(
      $.include_directive,
      $.vpath_directive,
      $.export_directive,
      $.unexport_directive,
      $.override_directive,
      $.undefine_directive,
      $.private_directive,
      $.conditional,
    ),

    // 3.3
    include_directive: $ => choice(
      seq('include', field('filenames', $.list), NL),
      seq('sinclude', field('filenames', $.list), NL),
      seq('-include', field('filenames', $.list), NL),
    ),

    // 4.5.2
    vpath_directive: $ => choice(
      seq('vpath', NL),
      seq('vpath', field('pattern', $.word), NL),
      seq('vpath', field('pattern', $.word), field('directories', $.paths), NL),
    ),

    // 5.7.2
    export_directive: $ => choice(
      seq('export', NL),
      seq('export', field('variables', $.list), NL),
      seq('export', $.variable_assignment),
    ),

    // 5.7.2
    unexport_directive: $ => choice(
      seq('unexport', NL),
      seq('unexport', field('variables', $.list), NL),
    ),

    // 6.7
    override_directive: $ => choice(
      seq('override', $.define_directive),
      seq('override', $.variable_assignment),
      seq('override', $.undefine_directive),
    ),

    // 6.9
    undefine_directive: $ => seq(
      'undefine', field('variable', $.word), optional(WS), NL,
    ),

    // 6.13
    private_directive: $ => seq(
      'private', $.variable_assignment,
    ),
    // }}}
    // Conditionals {{{
    // 7
    conditional: $ => seq(
      field('condition', $._conditional_directives),
      optional(field('consequence', $._conditional_consequence)),
      repeat($.elsif_directive),
      optional($.else_directive),
      'endif',
      optional(WS),
      NL,
    ),

    elsif_directive: $ => seq(
      'else',
      optional(WS),
      field('condition', $._conditional_directives),
      optional(field('consequence', $._conditional_consequence)),
    ),

    else_directive: $ => seq(
      'else',
      optional(WS),
      NL,
      optional(field('consequence', $._conditional_consequence)),
    ),

    _conditional_directives: $ => choice(
      $.ifeq_directive,
      $.ifneq_directive,
      $.ifdef_directive,
      $.ifndef_directive,
    ),

    _conditional_consequence: $ => repeat1(choice(
      $._thing,
      $._prefixed_recipe_line,
    )),

    ifeq_directive: $ => seq(
      'ifeq', $._conditional_args_cmp, optional(WS), NL,
    ),

    ifneq_directive: $ => seq(
      'ifneq', $._conditional_args_cmp, optional(WS), NL,
    ),

    ifdef_directive: $ => seq(
      'ifdef', field('variable', $._primary), optional(WS), NL,
    ),

    ifndef_directive: $ => seq(
      'ifndef', field('variable', $._primary), optional(WS), NL,
    ),

    _conditional_args_cmp: $ => choice(
      seq(
        '(',
        optional(field('arg0', $._conditional_arg)),
        ',',
        optional(field('arg1', $._conditional_arg)),
        ')',
      ),
      seq(
        field('arg0', $._primary),
        field('arg1', $._primary),
      ),
    ),

    // `ifeq ($(A):$(B),y:)`: an argument is any text up to `,` or `)`
    _conditional_arg: $ => choice(
      $._primary,
      alias($._conditional_text, $.concatenation),
    ),

    _conditional_text: $ => choice(
      seq(
        $._primary,
        $._conditional_punctuation,
        repeat(choice(
          $.word, $.string, $._variable, $._function, $._conditional_punctuation,
        )),
      ),
      seq(
        repeat1($._conditional_punctuation),
        choice($.word, $.string, $._variable, $._function),
        repeat(choice(
          $.word, $.string, $._variable, $._function, $._conditional_punctuation,
        )),
      ),
    ),

    _conditional_punctuation: _ => token(prec(-1, /[:=|;&<>!]+/)),

    _replacement_text: $ => choice(
      seq(
        $._primary,
        $._replacement_punctuation,
        repeat(choice(
          $.word, $.string, $._variable, $._function, $._replacement_punctuation,
        )),
      ),
      seq(
        repeat1($._replacement_punctuation),
        choice($.word, $.string, $._variable, $._function),
        repeat(choice(
          $.word, $.string, $._variable, $._function, $._replacement_punctuation,
        )),
      ),
    ),

    _replacement_punctuation: _ => token(prec(-1, /[,=:]+/)),

    // }}}
    // Variables {{{
    _variable: $ => choice(
      $.variable_reference,
      $.substitution_reference,
      $.automatic_variable,
    ),

    variable_reference: $ => seq(
      choice('$', '$$'),
      choice(
        delimitedVariable(choice(
          $._primary,
          // a function name not followed by arguments names a variable
          alias(choice(...FUNCTIONS.map(f => token.immediate(f))), $.word),
          // `$()`: the empty variable (a zero-width word), as in `space := $() $()`
          alias($._empty_value, $.word),
          // `$(name:)`: a colon without `=` belongs to the variable name
          seq($._primary, ':', optional($._primary)),
          // `$(go list ./... | grep x)`: not a function, so make reads the
          // whole text as the name of an (undefined) variable
          seq($._primary, $._name_punctuation, repeat(choice(
            $.word, $.string, $._variable, $._function, $._name_punctuation,
          ))),
        )),
        // TODO are those legal? $) $$$
        alias(token.immediate(/./), $.word), // match any single digit
        // alias(token.immediate('\\\n'), $.word)
      ),
    ),

    // 6.3.1
    substitution_reference: $ => seq(
      choice('$', '$$'),
      delimitedVariable(seq(
        field('text', choice(
          $._primary,
          ...AUTOMATIC_VARS.map(c => token(prec(1, c))),
        )),
        ':',
        field('pattern', choice($._primary, alias($._empty_pattern, $.word))),
        '=',
        field('replacement', choice(
          $._primary,
          alias($._empty_value, $.word),
          alias($._replacement_text, $.concatenation),
        )),
      )),
    ),

    // 10.5.3
    automatic_variable: _ => seq(
      choice('$', '$$'),
      choice(
        choice(
          ...AUTOMATIC_VARS
            .map(c => token.immediate(prec(1, c))),
        ),
        delimitedVariable(seq(
          choice(
            ...AUTOMATIC_VARS
              .map(c => token(prec(1, c))),
          ),
          optional(choice(
            token.immediate('D'),
            token.immediate('F'),
          )),
        )),
      ),
    ),
    // }}}
    // Functions {{{
    _function: $ => choice(
      $.function_call,
      $.shell_function,
    ),

    function_call: $ => choice(
      seq(
        choice('$', '$$'),
        token.immediate('('),
        field('function', choice(
          ...FUNCTIONS.map(f => token.immediate(f)),
        )),
        optional(WS),
        $.arguments,
        ')',
      ),
      seq(
        choice('$', '$$'),
        token.immediate('{'),
        field('function', choice(
          ...FUNCTIONS.map(f => token.immediate(f)),
        )),
        optional(WS),
        alias($._brace_arguments, $.arguments),
        '}',
      ),
    ),

    arguments: $ => seq(
      // `$(info )`: an empty sole argument (a zero-width text)
      field('argument', choice($.text, alias($._empty_value, $.text))),
      repeat(seq(
        ',',
        optional(field('argument', $.text)),
      )),
    ),

    _brace_arguments: $ => seq(
      field('argument', choice(alias($._brace_text, $.text), alias($._empty_value, $.text))),
      repeat(seq(
        ',',
        optional(field('argument', alias($._brace_text, $.text))),
      )),
    ),

    // 8.13
    shell_function: $ => choice(
      seq(
        choice('$', '$$'),
        token.immediate('('),
        field('function', 'shell'),
        optional(WS),
        alias($._paren_text, $.shell_command),
        ')',
      ),
      seq(
        choice('$', '$$'),
        token.immediate('{'),
        field('function', 'shell'),
        optional(WS),
        alias($._brace_text, $.shell_command),
        '}',
      ),
    ),
    // }}}
    // Primary and lists {{{
    list: $ => prec(1, seq(
      $._primary,
      repeat(seq(
        repeat1(choice(WS, SPLIT)),
        $._primary,
      )),
      repeat(choice(WS, SPLIT)),
    )),

    paths: $ => seq(
      $._primary,
      repeat(seq(
        choice(...[':', ';'].map(c => token.immediate(c))),
        $._primary,
      )),
    ),

    _primary: $ => choice(
      $.word,
      $.archive,
      $._variable,
      $._function,
      $.concatenation,
      $.string,
    ),

    concatenation: $ => prec.right(seq(
      $._primary,
      repeat1(prec.left($._primary)),
    )),
    // }}}
    // Names {{{
    _name: $ => field('name', choice(
      $.word,
      $.concatenation,
      $._variable,
      $._function,
    )),

    string: $ => field('string', choice(
      seq('"', optional($._string), '"'),
      seq('\'', optional($._string), '\''),
    )),

    _string: $ => repeat1(choice(
      $._variable,
      $._function,
      token(prec(-1, /([^'"$\r\n\\]|\\\\|\\[^\r\n])+/)),
    )),

    word: _ => {
      const escapes = [
        new RegExp('\\\\[' + ESCAPE_SET + ']'),
        new RegExp('\\\\[0-9]{3}'),
        /\\[ :=%]/, // escaped space, colon, equals sign, percent
      ];
      return token(seq(
        choice(new RegExp('[' + START_CHARSET + ']'), ...escapes),
        repeat(choice(new RegExp('[' + CHARSET + ']'), ...escapes)),
      ));
    },

    // 11.1
    archive: $ => seq(
      field('archive', choice($.word, $._variable)),
      token.immediate('('),
      field('members', $.list),
      token.immediate(')'),
    ),
    // }}}
    // Tokens {{{
    // TODO external parser for .RECIPEPREFIX
    _recipeprefix: _ => '\t',


    // `$$(cmd | filter)`: an escaped dollar before a shell command
    // substitution. `$$(name)` stays a (deferred) variable reference when it
    // is one; this reading is only kept when that one fails.
    _shell_substitution: $ => prec.dynamic(-1, seq(
      $._escaped_dollar,
      token.immediate('('),
      optional($._paren_text),
      ')',
    )),

    _escaped_dollar: $ => alias('$$', $.escape),

    _empty_paths: $ => alias($._empty_line, $.word),

    _name_punctuation: _ => token(prec(-1, /[|=,;&<>!]+/)),

    _paren_group: $ => seq(
      '(',
      optional($._paren_text),
      ')',
    ),

    _brace_group: $ => seq(
      '{',
      optional($._brace_text),
      '}',
    ),

    _brace_text: $ => makeText($, {
      disallow: ['\\$', '\\{', '\\}', '\\n', '\\r', '\\'],
      allowSplit: true,
      extraFenced: [$._brace_group],
    }),

    _line_text: $ => makeText($, {
      disallow: ['\\$', '\\n', '\\r', '\\'],
      allowSplit: true,
    }),

    // Disallow unescaped # so trailing comments tokenize correctly in assignments.
    _assignment_text: $ => makeText($, {
      disallow: ['\\$', '\\n', '\\r', '\\', '#'],
      allowSplit: true,
    }),

    _paren_text: $ => makeText($, {
      disallow: ['\\$', '\\(', '\\)', '\\n', '\\r', '\\'],
      allowSplit: true,
      extraFenced: [$._paren_group],
    }),

    text: $ => $._paren_text,
    // }}}

    comment: _ => token(prec(-1, /#([^\\\r\n]|\\\r?\n|\\[^\r\n])*\\?/)),
  },
});

/**
 *
 * @param {...any} characters
 */
function noneOf(...characters) {
  const negatedString = characters.map(c => c == '\\' ? '\\\\' : c).join('');
  return new RegExp('[^' + negatedString + ']');
}

/**
 *
 * @param {RuleOrLiteral} rule
 */
function delimitedVariable(rule) {
  return choice(
    seq(token.immediate('('), rule, ')'),
    seq(token.immediate('{'), rule, '}'),
  );
}

/**
 *
 * @param {GrammarSymbols<string>} $
 * @param {{ disallow: string[], allowSplit?: boolean, extraFenced?: RuleOrLiteral[] }} opts
 */
function makeText($, opts) {
  const rawText = opts.allowSplit ?
    choice(noneOf(...opts.disallow), SPLIT) :
    noneOf(...opts.disallow);

  const fencedVars = choice(
    $._variable,
    $._function,
    alias('$$', $.escape),
    $._shell_substitution,
    $._dollar_eol,
    alias('//', $.escape),
    ...(opts.extraFenced ?? []),
  );

  return text(rawText, fencedVars);
}

/**
 *
 * @param {RuleOrLiteral} text
 * @param {RuleOrLiteral} fenced_vars
 */
function text(text, fenced_vars) {
  const raw_text = token(repeat1(choice(
    text,
    new RegExp('\\\\[' + ESCAPE_SET + ']'),
    new RegExp('\\\\[0-9]{3}'),
    new RegExp('\\\\[^\n\r]'), // used in cmd like sed \1
  )));
  return choice(
    seq(
      raw_text,
      repeat(seq(
        fenced_vars,
        optional(raw_text),
      )),
    ),
    seq(
      fenced_vars,
      repeat(seq(
        optional(raw_text),
        fenced_vars,
      )),
      optional(raw_text),
    ),
  );
}
