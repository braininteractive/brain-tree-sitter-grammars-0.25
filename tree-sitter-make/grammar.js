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
// a backslash keeps the next character in the name (`a\ b`, `a\:b`, and
// `$(TOPDIR)\Make.defs` on Windows); before a line break it continues the line
const WORD_ESCAPES = [/\\[^\t\n\r]/];

const NEWLINE = token.immediate(/[\r\n]+/);
// A line terminator: a newline, or the end of the file when its last line has
// no newline (external zero-width token, see src/scanner.c).
const NL = choice(NEWLINE, sym('_eof'));
const WS = token.immediate(/[\t ]+/);
const SPLIT = alias(token.immediate(seq('\\', /\r?\n|\r/)), '\\');

// 10.5.3 (`$|` is the order-only prerequisites; `$/` is no automatic variable)
const AUTOMATIC_VARS = ['@', '%', '<', '?', '^', '+', '|', '*'];

// 6.5 (`:::=`: the POSIX immediately expanded assignment of GNU make 4.4)
const DEFINE_OPS = ['=', ':=', '::=', ':::=', '?=', '+='];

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

// The most arguments a builtin function takes, when not one (GNU make's
// function table, src/function.c; 0: no limit). make splits the arguments at
// the commas outside nested parentheses (braces), and the last one keeps the
// rest of the text, commas included: `$(info a, b)` has one argument,
// `$(word 2,a,b)` two.
const MAX_ARGUMENTS = {
  'findstring': 2, 'filter': 2, 'filter-out': 2, 'word': 2, 'addsuffix': 2,
  'addprefix': 2, 'join': 2, 'file': 2,
  'subst': 3, 'patsubst': 3, 'wordlist': 3, 'foreach': 3, 'if': 3, 'let': 3,
  'intcmp': 5,
  'call': 0, 'or': 0, 'and': 0,
};

const ARITIES = [1, 2, 3, 5, 0];

/** @param {number} max */
const functionsTaking = max => FUNCTIONS.filter(f => (MAX_ARGUMENTS[f] ?? 1) === max);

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
    $._empty_argument,
    $._empty_target,
    $._automatic_name,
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
    $._list_item,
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
      choice(':', '&:', '::', '&::'),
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
      // `: a.o` / `&: ;`, a rule with no target, which make reads and ignores
      // (src/read.c, for SunOS 4 make): a zero-width word
      alias($._no_targets, $.targets),
    ),

    _no_targets: $ => alias($._empty_target, $.word),

    _keyword_target: $ => alias(
      choice('include', 'sinclude', 'load', 'export', 'unexport', 'vpath'),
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

    recipe_line: $ => {
      const prefix = choice(...['@', '-', '+'].map(c => token(prec(1, c))));
      return choice(
        seq(optional(prefix), alias($._line_text, $.shell_text)),
        // `@` alone: a silent empty command (an empty shell_text)
        seq(prefix, alias($._empty_line, $.shell_text)),
      );
    },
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
      repeat(choice('export', 'unexport', 'override', 'private')),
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
      $.load_directive,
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

    // 12.2.1: loads dynamic objects (`load ext.so(init_ext)`)
    load_directive: $ => seq(
      choice('load', '-load'),
      field('filenames', $.list),
      NL,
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
      seq('export', $._modified_assignment),
    ),

    // 5.7.2
    unexport_directive: $ => choice(
      seq('unexport', NL),
      seq('unexport', field('variables', $.list), NL),
      seq('unexport', $._modified_assignment),
    ),

    // 6.7
    override_directive: $ => choice(
      seq('override', $.define_directive),
      seq('override', $._modified_assignment),
      seq('override', $.undefine_directive),
    ),

    // the modifiers of an assignment come in any order (src/read.c,
    // parse_var_assignment): `override export X = 1`, `private export X = 1`
    _modified_assignment: $ => choice(
      $.variable_assignment,
      $.export_directive,
      $.unexport_directive,
      $.override_directive,
      $.private_directive,
    ),

    // 6.9
    undefine_directive: $ => seq(
      'undefine',
      // a computed name, as for `define`: `undefine $(1)_FLAGS`
      field('variable', choice(
        $.word,
        $.concatenation,
        $._variable,
        $._function,
      )),
      optional(WS),
      NL,
    ),

    // 6.13
    private_directive: $ => seq(
      'private', $._modified_assignment,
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
      alias($._conditional_punctuation, $.word), // `ifeq ($(X),:)`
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

    variable_reference: $ => choice(
      // `one$\` at the end of a line: make reads the line break and the
      // blanks after it as one blank, so the lines join with no blank between
      // them (the variable named ` ` is empty; manual 3.1.1)
      // (precedence: the line break would otherwise end the reference here)
      seq('$', alias(token.immediate(prec(1, /\\(\r?\n|\r)[\t ]*/)), $.word)),
      seq(choice('$', '$$'), choice(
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
      )),
    ),

    // `$(@D)`, `$(<:.c=.o)`: the character (with `D` or `F`) is the whole
    // name (scanner); `$(%-objs)` and `$(@x)` name other variables
    _automatic_character: $ => seq(
      $._automatic_name,
      choice(...AUTOMATIC_VARS.map(c => token(prec(1, c)))),
    ),

    // 6.3.1
    substitution_reference: $ => seq(
      choice('$', '$$'),
      delimitedVariable(seq(
        field('text', choice(
          $._primary,
          $._automatic_character,
          // the variable named `/`: no automatic variable, so the name
          // `/etc/x` of `$(/etc/x:a=b)` stays a word
          '/',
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
    automatic_variable: $ => choice(
      // `$|`; `$$|` stays an escaped dollar before text, as in the shell
      // pattern `grep -E 'a$$|b'`
      seq('$', token.immediate(prec(1, '|'))),
      seq(
        choice('$', '$$'),
        choice(
          choice(
            ...AUTOMATIC_VARS
              .filter(c => c !== '|')
              .map(c => token.immediate(prec(1, c))),
          ),
          delimitedVariable(seq(
            $._automatic_character,
            optional(choice(
              token.immediate('D'),
              token.immediate('F'),
            )),
          )),
        ),
      ),
    ),
    // }}}
    // Functions {{{
    _function: $ => choice(
      $.function_call,
      $.shell_function,
    ),

    // 8.1: the arguments of each function as make splits them (see
    // MAX_ARGUMENTS); an empty argument is a zero-width text (`$(info )`,
    // `$(if $(X),,y)`)
    function_call: $ => choice(
      seq(choice('$', '$$'), token.immediate('('), $._call, ')'),
      seq(choice('$', '$$'), token.immediate('{'), $._brace_call, '}'),
    ),

    // the name and the arguments, apart from the delimiters: one set of
    // parse states wherever a call is. A blank follows the name (src/function.c,
    // lookup_function): `$(dir)` names a variable.
    _call: $ => choice(...ARITIES.map(max => seq(
      field('function', choice(
        ...functionsTaking(max).map(f => token.immediate(f)),
      )),
      $._function_blank,
      max === 0 ? $.arguments : alias($[`_arguments_${max}`], $.arguments),
    ))),

    _brace_call: $ => choice(...ARITIES.map(max => seq(
      field('function', choice(
        ...functionsTaking(max).map(f => token.immediate(f)),
      )),
      $._function_blank,
      alias($[`_brace_arguments_${max}`], $.arguments),
    ))),

    // not part of the first argument (8.1: its leading blanks are no text)
    _function_blank: _ => token.immediate(prec(1, /[\t ]+/)),

    arguments: $ => argumentList($, 0, false),
    _arguments_1: $ => argumentList($, 1, false),
    _arguments_2: $ => argumentList($, 2, false),
    _arguments_3: $ => argumentList($, 3, false),
    _arguments_5: $ => argumentList($, 5, false),

    _brace_arguments_0: $ => argumentList($, 0, true),
    _brace_arguments_1: $ => argumentList($, 1, true),
    _brace_arguments_2: $ => argumentList($, 2, true),
    _brace_arguments_3: $ => argumentList($, 3, true),
    _brace_arguments_5: $ => argumentList($, 5, true),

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
      $._list_item,
      repeat(seq(
        repeat1(choice(WS, SPLIT)),
        $._list_item,
      )),
      repeat(choice(WS, SPLIT)),
    )),

    _list_item: $ => choice($._primary, alias($._comma_name, $.concatenation)),

    // Outside function arguments a comma is an ordinary character: make splits
    // a list at blanks only, so `.PHONY: a, b` names `a,` and `b`. Not part of
    // `word` (a second word token would push the lexer past 300 states).
    _comma_name: $ => seq(
      optional($._primary),
      repeat1(seq(alias(',', $.word), optional($._primary))),
    ),

    paths: $ => seq(
      // `VPATH = :src`: an empty first directory
      optional(choice(':', ';')),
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

    word: _ => token(seq(
      // `!` only starts a name (`$(!CONFIG_X)`): `a!=b` is a shell assignment
      choice(new RegExp('[' + START_CHARSET + '!]'), ...WORD_ESCAPES),
      repeat(choice(
        new RegExp('[' + CHARSET + ']'),
        // a negated glob bracket: `a.[!o]*`, `*.[^ch]`
        /\[[!^]/,
        ...WORD_ESCAPES,
      )),
    )),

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

    // `,` is a token of its own: the text of an argument (below) ends there
    _brace_text: $ => makeText($, {
      disallow: ['\\$', '\\{', '\\}', '\\n', '\\r', '\\', ','],
      allowSplit: true,
      separator: ',{}',
      extraFenced: [$._brace_group, ','],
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
      disallow: ['\\$', '\\(', '\\)', '\\n', '\\r', '\\', ','],
      allowSplit: true,
      separator: ',()',
      extraFenced: [$._paren_group, ','],
    }),

    // an argument before a function's last one: it ends at a comma outside
    // nested parentheses (`\` before a comma or a parenthesis is text:
    // `$(subst \,/,$(P))`, `$(strip \)`)
    _argument_text: $ => makeText($, {
      disallow: ['\\$', '\\(', '\\)', '\\n', '\\r', '\\', ','],
      allowSplit: true,
      separator: ',()',
      extraFenced: [$._paren_group],
    }),

    _brace_argument_text: $ => makeText($, {
      disallow: ['\\$', '\\{', '\\}', '\\n', '\\r', '\\', ','],
      allowSplit: true,
      separator: ',{}',
      extraFenced: [$._brace_group],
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
 * @param {{ disallow: string[], allowSplit?: boolean, separator?: string, extraFenced?: RuleOrLiteral[] }} opts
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

  return text(rawText, fencedVars, opts.separator);
}

/**
 *
 * @param {RuleOrLiteral} text
 * @param {RuleOrLiteral} fenced_vars
 * @param {string} [separator] characters that end the text, even after `\`
 *   (make counts parentheses with no regard to backslashes)
 */
function text(text, fenced_vars, separator) {
  const escapes = separator ?
    [
      // make has no escape before a separator: `\` stays text there
      '\\',
      new RegExp('\\\\[^\n\r' + separator + ']'),
    ] :
    [
      new RegExp('\\\\[' + ESCAPE_SET + ']'),
      new RegExp('\\\\[0-9]{3}'),
      new RegExp('\\\\[^\n\r]'), // used in cmd like sed \1
    ];
  const raw_text = token(repeat1(choice(text, ...escapes)));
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

/**
 * The arguments of a builtin function that takes at most `max` of them (0: no
 * limit): make splits them at the commas outside nested parentheses (braces)
 * and the last one keeps its commas (src/function.c). An empty argument is a
 * zero-width text.
 *
 * @param {GrammarSymbols<string>} $
 * @param {number} max
 * @param {boolean} brace
 */
function argumentList($, max, brace) {
  const empty = alias($._empty_value, $.text); // before `)` / `}`
  const last = field('argument', choice(
    brace ? alias($._brace_text, $.text) : $.text,
    empty,
  ));
  if (max === 1) {
    return last;
  }
  const middle = field('argument', choice(
    alias(brace ? $._brace_argument_text : $._argument_text, $.text),
    alias($._empty_argument, $.text), // before `,`
    empty,
  ));
  if (max === 0) {
    return seq(middle, repeat(seq(',', middle)));
  }
  let rest = seq(',', last);
  for (let i = 2; i < max; i++) {
    rest = seq(',', middle, optional(rest));
  }
  return seq(middle, optional(rest));
}
