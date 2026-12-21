const PREC = {
  KEYWORD: 1,
  UNARY: 2,
  CAST: 3,
  ELEMENT_ACCESS: 4,
  EMPTY: 5,
  PARAM: 6,
};

// a dash of an operator or keyword: pwsh also reads an en dash, an em dash and a
// horizontal bar as one (`$a -match $b` typed with an en dash)
const DASH = '[-\\u2013\\u2014\\u2015]';

// Tree-sitter keeps only the first byte of the character a token's lexer stops
// at as that token's lookahead (lexer.c, `current_position + 1`), so an edit to
// the second or third byte of a typographic quote leaves a token whose end it
// decided unchanged in an incremental parse (`‘it’’s’`: is the `’` after `it’`
// a doubled quote?). After such a token, any character followed by U+FFFF (a
// noncharacter, absent from source text) would extend it: the lexer reads that
// character whole, then falls back to the end before it.
const readNextCharacter = (pattern) => choice(pattern, seq(pattern, /[\s\S]/, /\uFFFF/));

export default grammar({
  name: 'powershell',

  externals: ($) => [
    $._statement_terminator,
    $._end_of_parameters,
    $._dot_foreach,
    $._trailing_dot,
  ],

  extras: ($) => [
    $.comment,
    /\s/,
    /`\n/,
    /`\r\n/,
    // a backtick and a blank where a token starts is a blank (pwsh):
    // `if ($a)` {`, `$x = 1 +` 2`
    /`[ \t\u00a0]/,
    /[\uFEFF\u2060\u200B\u00A0]/,
  ],

  conflicts: ($) => [
    [$._literal, $.member_name],
    [$.class_property_definition, $.attribute],
    [$.class_method_definition, $.attribute],
    [$.expandable_string_literal],
    [$._value, $.attribute],
    [$.attribute_list],
  ],

  rules: {
    // A script with no statement still has a child: its param block, its using
    // statements, or its leading comments (`#requires` / help-only files).
    // an empty file is an empty script (pwsh)
    program: ($) =>
      optional(choice(
        seq(
          repeat($.comment),
          repeat($.using_statement),
          optional($.param_block),
          // a script file is a script block: its body is a statement list or
          // begin/process/end blocks (`begin { } process { } end { }`)
          choice($.statement_list, $.named_block_list),
        ),
        seq(repeat($.comment), repeat($.using_statement), $.param_block),
        seq(repeat($.comment), repeat1($.using_statement)),
        repeat1($.comment),
      )),

    // using namespace X / using module X / using assembly X
    using_statement: ($) =>
      seq(
        reservedWord('using'),
        choice(
          reservedWord('namespace'),
          reservedWord('module'),
          reservedWord('assembly'),
        ),
        choice($.string_literal, $.hash_literal_expression, $.generic_token),
        $._statement_terminator,
      ),

    // Comments
    comment: ($) =>
      token(
        choice(
          /#[^\r\n]*/,
          seq('<#', repeat(choice(/[^#`]+/, /#+[^>#]/, /`.{1}|`\r?\n/)), /#+>/),
        ),
      ),

    // Literal
    _literal: ($) =>
      choice($.integer_literal, $.string_literal, $.real_literal),

    // Integer Literals
    integer_literal: ($) =>
      choice(
        $.decimal_integer_literal,
        $.hexadecimal_integer_literal,
        $.binary_integer_literal,
      ),

    decimal_integer_literal: ($) =>
      token(
        seq(
          /[0-9]+/,
          optional(/[uU]?[lL]|[uU][sSyY]?|[yYsSnNdD]/),
          optional(/[kKmMgGtTpP][bB]/),
        ),
      ),

    hexadecimal_integer_literal: ($) =>
      token(
        seq(
          /0[xX]/,
          /[0-9a-fA-F]+/,
          optional(/[uU]?[lL]|[uU][sSyY]?|[yYsSnN]/),
          optional(/[kKmMgGtTpP][bB]/),
        ),
      ),

    // `0b1010` (PowerShell 7)
    binary_integer_literal: ($) =>
      token(
        seq(
          /0[bB]/,
          /[01]+/,
          optional(/[uU]?[lL]|[uU][sSyY]?|[yYsSnN]/),
          optional(/[kKmMgGtTpP][bB]/),
        ),
      ),

    // Real Literals
    real_literal: ($) =>
      token(
        choice(
          seq(
            /[0-9]+\.[0-9]+/,
            optional(token(seq(/[eE]/, optional(choice('+', '-')), /[0-9]+/))),
            optional(/[dD]/),
            optional(/[kKmMgGtTpP][bB]/),
          ),
          seq(
            /\.[0-9]+/,
            optional(token(seq(/[eE]/, optional(choice('+', '-')), /[0-9]+/))),
            optional(/[dD]/),
            optional(/[kKmMgGtTpP][bB]/),
          ),
          seq(
            /[0-9]+/,
            token(seq(/[eE]/, optional(choice('+', '-')), /[0-9]+/)),
            optional(/[dD]/),
            optional(/[kKmMgGtTpP][bB]/),
          ),
        ),
      ),

    // String literal
    string_literal: ($) =>
      choice(
        $.expandable_string_literal,
        $.verbatim_string_characters,
        $.expandable_here_string_literal,
        $.verbatim_here_string_characters,
      ),

    // `"` or a typographic double quote opens and closes it (pwsh)
    expandable_string_literal: ($) =>
      seq(
        /[\"\u201c\u201d\u201e](\s*\#*)*/, // this is a trick to avoid tree-sitter allowing comment between tokens, as string should be tokenize but powershell allow subexpression inside it...
        repeat(
          choice(
            // precedence: text after a variable must not start a `#` comment
            token.immediate(prec(1, /[^\$\"`\u201c\u201d\u201e]+/)),
            $.variable,
            $.sub_expression,
            token.immediate(/\$(`.{1}|`\r?\n|[\s\\])/),
            token.immediate(/`.{1}|`\r?\n/),
            token.immediate('""'),
            alias(token.immediate(/[\u201c\u201d\u201e]["\u201c\u201d\u201e]|"[\u201c\u201d\u201e]/), '""'),
            token.immediate('$'),
          ),
        ),
        repeat(token.immediate('$')),
        token.immediate(readNextCharacter(/(\s*\#*)*[\"\u201c\u201d\u201e]/)),
      ),

    expandable_here_string_literal: ($) =>
      choice(
        // an empty here-string: @"<newline>"@
        /@\" *\r?\n\"@/,
        $._expandable_here_string_body,
      ),

    _expandable_here_string_body: ($) =>
      seq(
        /@\" *\r?\n/,
        repeat(
          choice(
            token.immediate(prec(1, /[^\$\r\n`]+/)),
            $.variable,
            $.sub_expression,
            // a line break never takes the next line's first character: a
            // line may start with `$x`, `$(...)` or a backtick escape
            token.immediate(prec(1, /(\r?\n)+/)),
            token.immediate('$'),
            token.immediate(/`[^\r\n]?/),
          ),
        ),
        token.immediate(prec(2, /(\r?\n)+\"@/)),
      ),

    verbatim_string_characters: ($) =>
      // `'` or a typographic single quote (pwsh)
      token(readNextCharacter(seq(/['\u2018\u2019\u201a\u201b]/, repeat(choice(/[^'\u2018\u2019\u201a\u201b]+/, /['\u2018\u2019\u201a\u201b]['\u2018\u2019\u201a\u201b]/)), /['\u2018\u2019\u201a\u201b]/))),

    verbatim_here_string_characters: ($) =>
      token(
        choice(
          /@\'[ \t]*\r?\n\'@/,
          seq(
            /@\'\s*\r?\n/,
            repeat(choice(/[^\r\n]/, /(\r?\n)+[^\'\r\n]/, /(\r?\n)+\'[^@]/)),
            /(\r?\n)+\'@/,
          ),
        ),
      ),

    // Simple names
    // Identifier characters: ASCII letters, digits and `_`, and every non-ASCII
    // character but the blanks, dashes and quotes pwsh gives a meaning to, so
    // Unicode letters (Lu, Ll, Lt, Lm, Lo, Nd in the spec) are names too.
    simple_name: ($) => /[a-zA-Z\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_][a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]*/,

    // Type names
    type_identifier: ($) =>
      /[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+(``?[0-9]+)?(\+[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+(``?[0-9]+)?)*/,

    type_name: ($) =>
      choice($.type_identifier, seq($.type_name, '.', $.type_identifier)),

    array_type_name: ($) => seq($.type_name, '['),
    generic_type_name: ($) => seq($.type_name, '['),

    // Operators and punctuators
    assignement_operator: ($) =>
      choice('=', '!=', '+=', '*=', '/=', '%=', '-=', '??='),

    file_redirection_operator: ($) =>
      choice(
        '>',
        '>>',
        '1>',
        '1>>',
        '2>',
        '2>>',
        '3>',
        '3>>',
        '4>',
        '4>>',
        '5>',
        '5>>',
        '6>',
        '6>>',
        '*>',
        '*>>',
        '<',
      ),

    merging_redirection_operator: ($) =>
      choice(
        '*>&1',
        '2>&1',
        '3>&1',
        '4>&1',
        '5>&1',
        '6>&1',
        '*>&2',
        '1>&2',
        '3>&2',
        '4>&2',
        '5>&2',
        '6>&2',
      ),

    comparison_operator: ($) =>
      choice(
        reservedWord('-as'),
        reservedWord('-ccontains'),
        reservedWord('-ceq'),
        reservedWord('-cge'),
        reservedWord('-cin'),
        reservedWord('-cgt'),
        reservedWord('-cle'),
        reservedWord('-clike'),
        reservedWord('-clt'),
        reservedWord('-cmatch'),
        reservedWord('-cne'),
        reservedWord('-cnotcontains'),
        reservedWord('-cnotin'),
        reservedWord('-cnotlike'),
        reservedWord('-cnotmatch'),
        reservedWord('-contains'),
        reservedWord('-creplace'),
        reservedWord('-csplit'),
        reservedWord('-eq'),
        reservedWord('-ge'),
        reservedWord('-gt'),
        reservedWord('-icontains'),
        reservedWord('-ieq'),
        reservedWord('-ige'),
        reservedWord('-igt'),
        reservedWord('-iin'),
        reservedWord('-ile'),
        reservedWord('-ilike'),
        reservedWord('-ilt'),
        reservedWord('-imatch'),
        reservedWord('-in'),
        reservedWord('-ine'),
        reservedWord('-inotcontains'),
        reservedWord('-inotin'),
        reservedWord('-inotlike'),
        reservedWord('-inotmatch'),
        reservedWord('-ireplace'),
        reservedWord('-is'),
        reservedWord('-isnot'),
        reservedWord('-isplit'),
        reservedWord('-join'),
        reservedWord('-le'),
        reservedWord('-like'),
        reservedWord('-lt'),
        reservedWord('-match'),
        reservedWord('-ne'),
        reservedWord('-notcontains'),
        reservedWord('-notin'),
        reservedWord('-notlike'),
        reservedWord('-notmatch'),
        reservedWord('-replace'),
        reservedWord('-shl'),
        reservedWord('-shr'),
        reservedWord('-split'),
      ),

    format_operator: ($) => reservedWord('-f'),

    // Variables
    variable: ($) =>
      choice(
        '$$',
        '$^',
        '$?',
        '$_',
        token(
          seq(
            '$',
            // pwsh reads every `name:` before the name as part of the
            // variable: `$global:pshazz:color:fg`, `$a:b:c`
            repeat(
              seq(
                choice(
                  reservedWord('global:'),
                  reservedWord('local:'),
                  reservedWord('private:'),
                  reservedWord('script:'),
                  reservedWord('using:'),
                  reservedWord('workflow:'),
                  /[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+/,
                ),
                ':',
              ),
            ),
            /[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_][a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?]*|\?/,
          ),
        ),
        token(
          seq(
            '@',
            repeat(
              seq(
                choice(
                  reservedWord('global:'),
                  reservedWord('local:'),
                  reservedWord('private:'),
                  reservedWord('script:'),
                  reservedWord('using:'),
                  reservedWord('workflow:'),
                  /[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+/,
                ),
                ':',
              ),
            ),
            /[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+|\?/,
          ),
        ),
        $.braced_variable,
      ),

    braced_variable: ($) => /\$\{[^}]+\}/,

    // Commands
    generic_token: ($) =>
      token(
        choice(
          // a word never starts with a redirection operator: `>out.txt`,
          // `2>$null`, `*>&1` are redirections (pwsh); `a>b`, `7>x` are words
          // (in a word, a backtick escapes the next character, `x`"`, but before
          // a line break it continues the line)
          // (a word may hold `${name}` and `$(...)`: `$dir\$($name)_log.csv`;
          // a brace ends it: `Resource Name{` is a word and a script block)
          /([^,\(\)\$\"\'\-\u2013\u2014\u2015\{\}@\|\[`\&\s\u00a0>1-6*\u201c\u201d\u201e\u2018\u2019\u201a\u201b]([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*|[1-6*](([^\&\s\u00a0\(\)\{\}\|;,"'>`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\})([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*)?)/,
          /([^,\(\)\$\"\'\-\u2013\u2014\u2015\{\}@\|\[`\&\s\u00a0>1-6*\u201c\u201d\u201e\u2018\u2019\u201a\u201b]([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*|[1-6*](([^\&\s\u00a0\(\)\{\}\|;,"'>`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\})([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*)?)["']/,
          // a lone `$` is a word: `cmd -Target $ -Force` (pwsh)
          '$',
          // a dash and a number glued to more text: `-.4em`, `-4kb`, a GUID part
          // `-0000-0000` (pwsh passes the word as is; a negative number stays an
          // expression)
          /[-\u2013\u2014\u2015]\.?[0-9][0-9.]*[a-zA-Z%_\-\u2013\u2014\u2015]([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
          // a dash and a `#` start a bare word, not a comment (pwsh): `makecert -# 12`
          /[-\u2013\u2014\u2015]#([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
          // `--name`, `--name=value`: a bare word, never a parameter (pwsh)
          /--[^\s\u00a0\(\)\{\}\|;&,"'`%<>\u201c\u201d\u201e\u2018\u2019\u201a\u201b]([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
          // a dash word holding a quote or a backtick: `-o"x"`, `-name="a b"`
          /[-\u2013\u2014\u2015][a-zA-Z\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?][^\s\u00a0\(\)\{\}\|;&,:"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]*(["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|`[^\s\u00a0])([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
          // a word led by an escaped character: `"`, `$x
          /`[^\s]([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
          // a bracket word that is no type literal: `[$name]`, `[R]econ` (any
          // `[...]` argument is a bare word in pwsh; `[int]`, `[int]::Max`,
          // `[int]$x` keep their expression trees)
          /\[[^\]\s\u00a0\[\(\)\{\}"'`,;|&\u201c\u201d\u201e\u2018\u2019\u201a\u201b]*(\$[^\]\s\u00a0\[\(\)\{\}"'`,;|&\u201c\u201d\u201e\u2018\u2019\u201a\u201b]*\]|\][^\s\u00a0\(\)\{\}\|;&,:\.\[\$"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b])([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
          // `@` and a name glued to more text: `npm i @scope/pkg@1.0` (a splat is `@name`)
          /@[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+[^\s\u00a0\(\)\{\}\|;&,"'`a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_\u201c\u201d\u201e\u2018\u2019\u201a\u201b]([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b])*/,
          // a wildcard pattern: [a-z]*.txt, [orig-file].txt (never a type name)
          /\[[^\]\s\u00a0\[]*[-*?!][^\]\s\u00a0\[]*\]([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b])*/,
          // a variable glued to more text is one bare word (pwsh):
          // $root\bin\tool.exe, ${dir}/x, $dir'\name', $net"0", $name$($v),
          // $user@$server, ${user}:, $i-1. Not before `.`, `[`, `=`, `<`, `>`
          // (member, index, `$a=b` two words, redirection), nor `:` or `?`
          // after a bare name (`$env:x`, `$a?b` are names)
          /\$([a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+:)*[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]+([\\\/*$@+%~!^#\-\u2013\u2014\u2015]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
          /\$\{[^}]+\}([^\s\u00a0\(\)\{\}\|;&,\.\[\]<>"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b])([^\&\s\u00a0\(\)\{\}\|;,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\{[^}\r\n]*\}|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*/,
        ),
      ),

    _command_token: ($) => token(/[^\(\)\{\}\s\u00a0;\&]+/),

    // a dash and a letter glued to a string is a parameter: `It "name"-Skip`
    // and a `#` starts a comment: `cmd 'a'#note`
    _glued_generic_token: ($) =>
      token.immediate(
        /(([^#\s\u00a0\(\)\{\}\|;&,\.\[\]"'`\-\u2013\u2014\u2015\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\s]|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))([^\s\u00a0\(\)\{\}\|;&,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*|[-\u2013\u2014\u2015]([^\s\u00a0\(\)\{\}\|;&,"'`a-zA-Z\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?\u201c\u201d\u201e\u2018\u2019\u201a\u201b]([^\s\u00a0\(\)\{\}\|;&,"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\r\n]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]|['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|\$\(([^()\r\n]|\(([^()\r\n]|\([^()\r\n]*\))*\))*\))*)?)/,
      ),

    // Parameters
    // One dash (or an en dash, em dash, horizontal bar) and a letter, `_` or
    // `?` (pwsh); a colon or a bracket ends it (`-p:value`, `-o=a:b`), not `$`,
    // `/` or `+` (`-Schema$name` is one parameter). `--name` and a dash
    // word holding a quote or a backtick (`-o"x"`, `-name="a b"`) are bare
    // words: see generic_token. A backtick ending the line after a parameter
    // is a line continuation.
    command_parameter: ($) =>
      token(
        choice(
          /[-\u2013\u2014\u2015][a-zA-Z\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?][^\s\u00a0\(\)\{\}\|;&,:\[\]"'`=>\u201c\u201d\u201e\u2018\u2019\u201a\u201b]*/,
          /[-\u2013\u2014\u2015][a-zA-Z\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?][^\s\u00a0\(\)\{\}\|;&,:\[\]"'`=>\u201c\u201d\u201e\u2018\u2019\u201a\u201b]*=([^\s\u00a0\(\)\{\}\|;&:"'`\u201c\u201d\u201e\u2018\u2019\u201a\u201b]|`[^\s\u00a0])*/,
        ),
      ),

    _verbatim_command_argument_chars: ($) =>
      repeat1(choice(/"[^"]*"/, /&[^&]*/, /[^\|\r\n]+/)),

    // Grammar

    // Statements
    script_block: ($) =>
      choice(
        field('script_block_body', $.script_block_body),
        seq(
          seq($.param_block, $._statement_terminator, repeat(';')),
          field('script_block_body', optional($.script_block_body)),
        ),
      ),

    param_block: ($) =>
      seq(
        optional($.attribute_list),
        reservedWord('param'),
        '(',
        optional($.parameter_list),
        ')',
      ),

    parameter_list: ($) =>
      seq($.script_parameter, repeat(seq(',', $.script_parameter))),

    script_parameter: ($) =>
      seq(
        optional($.attribute_list),
        $.variable,
        optional($.script_parameter_default),
      ),

    script_parameter_default: ($) => seq('=', $._expression),

    script_block_body: ($) =>
      choice(
        field('named_block_list', $.named_block_list),
        field('statement_list', $.statement_list),
      ),

    named_block_list: ($) => repeat1($.named_block),

    named_block: ($) => seq($.block_name, $.statement_block),

    block_name: ($) =>
      choice(
        reservedWord('dynamicparam'),
        reservedWord('begin'),
        reservedWord('process'),
        reservedWord('end'),
        reservedWord('clean'),
      ),

    statement_block: ($) =>
      seq('{', field('statement_list', optional($.statement_list)), '}'),

    statement_list: ($) => repeat1($._statement),

    _statement: ($) =>
      prec.right(
        choice(
          $.if_statement,
          seq(optional($.label), $._labeled_statement),
          $.function_statement,
          $.class_statement,
          $.enum_statement,
          seq($.flow_control_statement, $._statement_terminator),
          $.trap_statement,
          $.try_statement,
          $.data_statement,
          $.inlinescript_statement,
          $.parallel_statement,
          $.sequence_statement,
          seq($.pipeline, $._statement_terminator),
          $.empty_statement,
        ),
      ),

    empty_statement: ($) => prec(PREC.EMPTY, ';'),

    if_statement: ($) =>
      prec.left(
        seq(
          reservedWord('if'),
          '(',
          field('condition', $.pipeline),
          ')',
          $.statement_block,
          field('elseif_clauses', optional($.elseif_clauses)),
          field('else_clause', optional($.else_clause)),
        ),
      ),

    elseif_clauses: ($) => prec.left(repeat1($.elseif_clause)),

    elseif_clause: ($) =>
      seq(
        reservedWord('elseif'),
        '(',
        field('condition', $.pipeline),
        ')',
        $.statement_block,
      ),

    else_clause: ($) => seq(reservedWord('else'), $.statement_block),

    _labeled_statement: ($) =>
      choice(
        $.switch_statement,
        $.foreach_statement,
        $.for_statement,
        $.while_statement,
        $.do_statement,
      ),

    switch_statement: ($) =>
      seq(
        reservedWord('switch'),
        optional($.switch_parameters),
        $.switch_condition,
        $.switch_body,
      ),

    switch_parameters: ($) => repeat1($.switch_parameter),

    switch_parameter: ($) =>
      choice(
        reservedWord('-regex'),
        reservedWord('-wildcard'),
        reservedWord('-exact'),
        reservedWord('-casesensitive'),
        reservedWord('-parallel'),
        // PowerShell accepts any unambiguous prefix: switch -r / -w / -e / -c
        abbreviatedWord('-regex'),
        abbreviatedWord('-wildcard'),
        abbreviatedWord('-exact'),
        abbreviatedWord('-casesensitive'),
      ),

    switch_condition: ($) =>
      choice(
        seq('(', $.pipeline, ')'),
        seq(reservedWord('-file'), $.switch_filename),
      ),

    switch_filename: ($) => choice($._command_token, $._primary_expression),

    switch_body: ($) => seq('{', optional($.switch_clauses), '}'),

    switch_clauses: ($) => repeat1($.switch_clause),

    switch_clause: ($) =>
      seq(
        $.switch_clause_condition,
        $.statement_block,
        optional($._statement_terminator),
        repeat(';'),
      ),

    switch_clause_condition: ($) =>
      choice($._switch_clause_token, $._primary_expression),

    _switch_clause_token: ($) => token(/[^\(\)\{\}\s\u00a0;\&"'\$@\u201c\u201d\u201e\u2018\u2019\u201a\u201b][^\(\)\{\}\s\u00a0;\&]*/),

    foreach_statement: ($) =>
      seq(
        reservedWord('foreach'),
        optional($.foreach_parameter),
        '(',
        $.variable,
        reservedWord('in'),
        $.pipeline,
        ')',
        $.statement_block,
      ),

    // a workflow runs the iterations in parallel, at most N at a time:
    // `foreach -parallel -throttlelimit 5 ($c in $list)` (Windows PowerShell 4+)
    foreach_parameter: ($) =>
      seq(
        reservedWord('-parallel'),
        optional(seq(reservedWord('-throttlelimit'), $._primary_expression)),
      ),

    for_statement: ($) =>
      seq(
        reservedWord('for'),
        '(',
        optional($._for_clauses),
        ')',
        $.statement_block,
      ),

    // A line break separates two clauses only after a clause: right after `(` or
    // a `;` it is a blank (`for (<newline>$i = 0;<newline>$i -lt 3; $i++)`).
    _for_clauses: ($) =>
      choice(
        seq(
          field('for_initializer', $.for_initializer),
          $._statement_terminator,
          optional(seq($._for_separator, optional($._for_condition_clauses))),
        ),
        seq(';', optional($._for_condition_clauses)),
      ),

    _for_condition_clauses: ($) =>
      choice(
        seq(
          field('for_condition', $.for_condition),
          $._statement_terminator,
          optional(seq($._for_separator, optional($._for_iterator_clause))),
        ),
        seq(';', optional($._for_iterator_clause)),
      ),

    _for_iterator_clause: ($) =>
      seq(field('for_iterator', $.for_iterator), $._statement_terminator),

    _for_separator: ($) => choice(';', token.immediate(/\r?\n/)),

    for_initializer: ($) => $.pipeline,

    for_condition: ($) => $.pipeline,

    for_iterator: ($) => $.pipeline,

    while_statement: ($) =>
      seq(
        reservedWord('while'),
        '(',
        field('condition', $.while_condition),
        ')',
        $.statement_block,
      ),

    while_condition: ($) => $.pipeline,

    do_statement: ($) =>
      seq(
        reservedWord('do'),
        $.statement_block,
        choice(reservedWord('while'), reservedWord('until')),
        '(',
        field('condition', $.while_condition),
        ')',
      ),

    function_statement: ($) =>
      seq(
        choice(
          reservedWord('function'),
          reservedWord('filter'),
          reservedWord('workflow'),
        ),
        $.function_name,
        optional($.function_parameter_declaration),
        '{',
        optional(
          choice(
            $.script_block,
            // `function f { param($x) $x }`: statements on the line of param()
            alias($._inline_param_script_block, $.script_block),
          ),
        ),
        '}',
      ),

    _inline_param_script_block: ($) =>
      seq(
        $.param_block,
        repeat(';'),
        field('script_block_body', $.script_block_body),
      ),

    function_name: ($) => $._command_token,

    function_parameter_declaration: ($) =>
      seq('(', optional($.parameter_list), ')'),

    flow_control_statement: ($) =>
      choice(
        seq(reservedWord('break'), optional($.label_expression)),
        seq(reservedWord('continue'), optional($.label_expression)),
        seq(reservedWord('throw'), optional($.pipeline)),
        seq(reservedWord('return'), optional($.pipeline)),
        seq(reservedWord('exit'), optional($.pipeline)),
      ),

    label: ($) => token(seq(':', /[a-zA-Z\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_][a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_]*/)),

    label_expression: ($) => choice($.label, $.simple_name, $.unary_expression),

    trap_statement: ($) =>
      seq(reservedWord('trap'), optional($.type_literal), $.statement_block),

    try_statement: ($) =>
      seq(
        reservedWord('try'),
        $.statement_block,
        choice(
          seq($.catch_clauses, optional($.finally_clause)),
          optional($.finally_clause),
        ),
      ),

    catch_clauses: ($) => repeat1($.catch_clause),

    catch_clause: ($) =>
      seq(
        reservedWord('catch'),
        optional($.catch_type_list),
        $.statement_block,
      ),

    catch_type_list: ($) =>
      seq($.type_literal, repeat(seq(',', $.type_literal))),

    finally_clause: ($) => seq(reservedWord('finally'), $.statement_block),

    data_statement: ($) =>
      seq(
        reservedWord('data'),
        optional($.data_name),
        optional($.data_commands_allowed),
        $.statement_block,
      ),

    data_name: ($) => $.simple_name,

    data_commands_allowed: ($) =>
      seq(reservedWord('-supportedcommand'), $.data_commands_list),

    data_commands_list: ($) =>
      seq($.data_command, repeat(seq(',', $.data_command))),

    data_command: ($) => $.command_name_expr,

    inlinescript_statement: ($) =>
      seq(reservedWord('inlinescript'), $.statement_block),

    parallel_statement: ($) => seq(reservedWord('parallel'), $.statement_block),

    sequence_statement: ($) => seq(reservedWord('sequence'), $.statement_block),

    pipeline: ($) =>
      choice(
        $.assignment_expression,
        seq(
          $.pipeline_chain,
          repeat(seq($.pipeline_chain_tail, $.pipeline_chain)),
          // run as a background job (PowerShell 6+)
          optional('&'),
        ),
      ),

    pipeline_chain: ($) =>
      choice(
        seq(
          $._expression,
          optional($.redirections),
          optional($._pipeline_tail),
        ),
        seq(
          $.command,
          optional($.verbatim_command_argument),
          optional($._pipeline_tail),
        ),
      ),

    pipeline_chain_tail: ($) => choice('&&', '||'),

    // Distinct a normal expression to a left assignement expession
    left_assignment_expression: ($) =>
      choice(
        $._expression,
        seq($.attribute_list, $._expression),
      ),

    assignment_expression: ($) =>
      seq(
        $.left_assignment_expression,
        $.assignement_operator,
        field('value', $._statement),
      ),

    _pipeline_tail: ($) => repeat1(seq('|', $.command)),

    command: ($) =>
      choice(
        seq(
          field('command_name', $.command_name),
          field('command_elements', optional($.command_elements)),
        ),
        // a dash word where a command starts is its name (pwsh): a blank line
        // after a backtick ends the command, and the next line `-Name $v` is a
        // command named `-Name` (an error only when it runs)
        seq(
          field('command_name', alias($._dash_command_name, $.command_name)),
          field('command_elements', optional($.command_elements)),
        ),
        seq(
          $.command_invokation_operator,
          // optional($.command_module),
          field('command_name', $.command_name_expr),
          field('command_elements', optional($.command_elements)),
        ),
      ),

    command_invokation_operator: ($) => choice('.', '&'),

    // This rule is ignored as it does not appear as a rule
    // command_module: $ => $.primary_expression,

    _expandable_string_literal_immediate: ($) =>
      seq(
        repeat(
          choice(
            /[^\$"`]+/,
            $.variable,
            /\$`(.{1}|`\r?\n)/,
            /`.{1}|`\r?\n/,
            '""',
            $.sub_expression,
          ),
        ),
        repeat('$'),
        '"',
      ),

    _string_literal_immediate: ($) =>
      seq(
        /[^']+/,
        '\'',
      ),

    // a command name never starts with a dash, an en dash, an em dash or a
    // horizontal bar: pwsh reads them all as the dash of a parameter or operator
    command_name: ($) =>
      seq(
        choice(
          /[^0-9\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\-\u2013\u2014\u2015\*\/\$@<\!\u201c\u201d\u201e\u2018\u2019\u201a\u201b][^\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\-\*\/\$@<\!]*/,
          // a name led by digits (`7z`, `1.x`), never a number that an operator
          // follows: `1..10`, `0..($n - 1)` and `10%3` are expressions (pwsh)
          /[0-9]+(\.[0-9]*)?[^0-9\.%#=>\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\-\u2013\u2014\u2015\*\/\$@<\!\u201c\u201d\u201e\u2018\u2019\u201a\u201b][^\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\-\*\/\$@<\!]*/,
          /\.\.?[\\\/][^\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\*\/\$@<\!]*/,
          // a name led by `*` (`*Die $_ 5`); `*>` and `*=` are operators
          /\*[^\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\-\*\/\$@<\!>=\u201c\u201d\u201e\u2018\u2019\u201a\u201b][^\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\-\*\/\$@<\!]*/,
          // a name led by an escaped character: `"` in "$(if ($q) { `"x`" })"
          /`[^\s\u00a0]([^\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\-\*\/\$@<\!]|`[^\r\n])*/,
          /\/[a-zA-Z0-9_.~][^\{\}\(\);,\|\&`"'\s\u00a0\r\n\[\]\+\*\/\$@<\!]*/,
          // tree-sitter does not allow to control lexer
          // each start keyword into _statement rule must be present here
          // https://github.com/airbus-cert/tree-sitter-powershell/issues/24
          new RegExp(caseInsensitive('break-')),
          new RegExp(caseInsensitive('continue-')),
          new RegExp(caseInsensitive('throw-')),
          new RegExp(caseInsensitive('return-')),
          new RegExp(caseInsensitive('exit-')),
          new RegExp(caseInsensitive('try-')),
          new RegExp(caseInsensitive('trap-')),
          new RegExp(caseInsensitive('if-')),
          new RegExp(caseInsensitive('function-')),
          new RegExp(caseInsensitive('filter-')),
          new RegExp(caseInsensitive('workflow-')),
          // `class` and `enum` are lexical keywords (below): `Class-Name` and
          // `Enum-AllTokens` need the same lexical precedence to stay commands
          token(prec(PREC.KEYWORD, new RegExp(caseInsensitive('class-')))),
          token(prec(PREC.KEYWORD, new RegExp(caseInsensitive('enum-')))),
          new RegExp(caseInsensitive('switch-')),
          new RegExp(caseInsensitive('for-')),
          new RegExp(caseInsensitive('while-')),
          new RegExp(caseInsensitive('parallel-')),
          new RegExp(caseInsensitive('foreach-')),
          new RegExp(caseInsensitive('do-')),
          new RegExp(caseInsensitive('data-')),
          new RegExp(caseInsensitive('sequence-')),
          new RegExp(caseInsensitive('inlinescript-')),
          new RegExp(caseInsensitive('param-')),
          new RegExp(caseInsensitive('begin-')),
          new RegExp(caseInsensitive('process-')),
          new RegExp(caseInsensitive('end-')),
          new RegExp(caseInsensitive('clean-')),
          new RegExp(caseInsensitive('dynamicparam-')),
          new RegExp(caseInsensitive('using-')),
        ),
        repeat(
          choice(
            // a backtick escapes the next character (`"`, a blank) but before a
            // line break it continues the line
            token.immediate(/([^\{\}\(\);,\|\&"'`\s\u00a0\r\n]|`[^\r\n])+/),
            seq(token.immediate('"'), $._expandable_string_literal_immediate),
            seq(token.immediate('\''), $._string_literal_immediate),
            token.immediate('""'),
            token.immediate('\'\''),
          ),
        ),
      ),

    path_command_name_token: ($) => /[a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?\-\.\\\/]+/,

    // Use to parse command path
    // After a leading variable only a path separator or a quote continues the
    // path (`$root\bin\x.exe`, `$dir'\name'`): `$x.Name`, `$x.M()`, `$x[0]`
    // and `$x::M` are member and element accesses (pwsh).
    path_command_name: ($) =>
      choice(
        seq($.path_command_name_token, repeat($._path_command_name_part)),
        seq(
          $.variable,
          choice(
            alias($._path_command_name_tail, $.path_command_name_token),
            $._quoted_path_command_name_part,
          ),
          repeat($._path_command_name_part),
        ),
      ),

    _path_command_name_part: ($) =>
      choice(
        $.path_command_name_token,
        $.variable,
        $._quoted_path_command_name_part,
      ),

    _quoted_path_command_name_part: ($) =>
      alias(
        token.immediate(/['\u2018\u2019\u201a\u201b][^'\r\n\u2018\u2019\u201a\u201b]*['\u2018\u2019\u201a\u201b]|["\u201c\u201d\u201e][^"\r\n\u201c\u201d\u201e]*["\u201c\u201d\u201e]/),
        $.path_command_name_token,
      ),

    _path_command_name_tail: ($) =>
      token.immediate(/[\\\/][a-zA-Z0-9\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?\-\.\\\/]*/),

    command_name_expr: ($) =>
      choice($.command_name, $.path_command_name, $._primary_expression),

    command_elements: ($) =>
      prec.right(
        choice(
          repeat1($._command_element),
          // `--` ends the parameters of a native command (external: `--` + space);
          // a dash word after it is an argument (pwsh): `cmake --build . -- -m`
          seq(
            repeat($._command_element),
            alias($._end_of_parameters, $.command_parameter),
            repeat(
              choice(
                $._command_argument_element,
                alias($.command_parameter, $.generic_token),
                alias($._end_of_parameters, $.generic_token),
              ),
            ),
          ),
        ),
      ),

    _command_element: ($) =>
      prec.right(choice($.command_parameter, $._command_argument_element)),

    _command_argument_element: ($) =>
      prec.right(
        choice(
          seq($._command_argument, optional($.argument_list)),
          $.redirection,
          $.stop_parsing,
        ),
      ),

    // `cmd a, b, $c`: the elements after a comma of an array led by a bare word
    _generic_token_array_tail: ($) =>
      seq(
        ',',
        optional($.command_argument_sep),
        choice($.generic_token, $.array_literal_expression),
      ),

    // Stop parsing is a token that end the parsing of command line
    stop_parsing: ($) => /--%[^\r\n]*/,

    // Generic token is hard to manage
    // So a definition is that a generic token must have to begin by one or more space char
    // blanks between arguments: spaces, tabs and no-break spaces (pwsh)
    command_argument_sep: ($) =>
      prec.right(choice(repeat1(choice(' ', /[\t\u00a0]/, /`[ \t\u00a0]/)), ':')),

    // Adapt the grammar to have same behavior

    _command_argument: ($) =>
      prec.right(
        PREC.PARAM,
        choice(
          seq($.command_argument_sep, optional($.generic_token)),
          // a string or a subexpression glued to more bare-word text: `cmd "a"+$b`,
          // `cmd "a"`"`, `cmd $(Split-Path $p)/x.psm1` (two arguments in pwsh);
          // a dot before a blank or the line end is a bare word (pwsh):
          // `Write-Host "Done".` passes "Done" and "."
          seq(
            $.command_argument_sep,
            choice($.string_literal, $.sub_expression),
            choice(
              alias($._glued_generic_token, $.generic_token),
              alias($._trailing_dot, $.generic_token),
            ),
          ),
          // a lone dash is a bare-word argument: `cmd -flag -`
          seq($.command_argument_sep, alias(choice('-', '+'), $.generic_token)),
          seq(
            $.command_argument_sep,
            $.generic_token,
            repeat1($._generic_token_array_tail),
          ),
          // `cmd $env:NAME,localhost`: an array that mixes values and bare words
          seq(
            $.command_argument_sep,
            $.unary_expression,
            repeat(seq(',', $.unary_expression)),
            ',',
            $.generic_token,
            repeat($._generic_token_array_tail),
          ),
          seq($.command_argument_sep, $.array_literal_expression),
          // blanks before the comma of an array: `cmd a , b`, `cmd -p $a , 'b'`
          seq(
            $.command_argument_sep,
            ',',
            choice(
              seq(
                $.command_argument_sep,
                choice($.generic_token, $.array_literal_expression),
              ),
              $.generic_token,
            ),
            repeat($._generic_token_array_tail),
          ),
          $.parenthesized_expression,
          alias($._glued_member_access, $.member_access),
          alias($._glued_invokation, $.invokation_expression),
          $.script_block_expression,
          $.empty_script_block,
        ),
      ),

    // a member access on a parenthesized argument glued to the command name:
    // `Get-ADUser(Get-ADUser $_ -Properties Manager).Manager` (after a redirection
    // operator, the target's own member access is preferred)
    _glued_member_access: ($) =>
      prec.left(
        -1,
        seq(
          choice(
            $.parenthesized_expression,
            alias($._glued_member_access, $.member_access),
          ),
          token.immediate('.'),
          alias($._glued_member_name, $.member_name),
        ),
      ),

    _glued_member_name: ($) => $.simple_name,

    // a method call on it: `Get-Date($t).ToUniversalTime() -UFormat %s`
    _glued_invokation: ($) =>
      seq(
        choice(
          $.parenthesized_expression,
          alias($._glued_member_access, $.member_access),
        ),
        token.immediate('.'),
        alias($._glued_member_name, $.member_name),
        $.argument_list,
      ),

    verbatim_command_argument: ($) =>
      seq('--%', $._verbatim_command_argument_chars),

    redirections: ($) => repeat1($.redirection),

    redirection: ($) =>
      choice(
        $.merging_redirection_operator,
        seq($.file_redirection_operator, $.redirected_file_name),
      ),

    redirected_file_name: ($) =>
      choice($._command_argument, $._primary_expression, $.generic_token),

    // Class
    class_attribute: ($) =>
      choice(token(reservedWord('hidden')), token(reservedWord('static'))),

    class_property_definition: ($) =>
      seq(
        repeat(choice($.attribute, $.class_attribute)),
        optional($.type_literal),
        $.variable,
        optional(seq('=', $._expression)),
      ),

    class_method_parameter: ($) =>
      seq(
        optional($.type_literal),
        $.variable,
        // `[bool]$save = $false` (accepted by the pwsh parser)
        optional($.script_parameter_default),
      ),

    class_method_parameter_list: ($) =>
      seq($.class_method_parameter, repeat(seq(',', $.class_method_parameter))),

    class_method_definition: ($) =>
      seq(
        repeat(choice($.attribute, $.class_attribute)),
        optional($.type_literal),
        $.simple_name,
        '(',
        optional($.class_method_parameter_list),
        ')',
        optional($.base_constructor_call),
        '{',
        optional($.script_block),
        '}',
      ),

    // Foo($x) : base($x) { }
    base_constructor_call: ($) =>
      seq(':', reservedWord('base'), $.argument_list),

    class_statement: ($) =>
      seq(
        optional($.attribute_list),
        token(reservedWord('class')),
        $.simple_name,
        optional(
          seq(
            ':',
            $._class_base_name,
            repeat(seq(',', $._class_base_name)),
          ),
        ),
        '{',
        repeat(
          choice(
            seq(
              $.class_property_definition,
              $._statement_terminator,
              repeat(';'),
            ),
            $.class_method_definition,
          ),
        ),
        '}',
      ),

    // Enums
    _class_base_name: ($) =>
      seq(
        $.simple_name,
        repeat(seq(token.immediate('.'), $.simple_name)),
        optional(seq(token.immediate('['), $.generic_type_arguments, ']')),
      ),

    enum_statement: ($) =>
      seq(
        optional($.attribute_list),
        token(reservedWord('enum')),
        $.simple_name,
        optional(seq(':', $.simple_name)),
        '{',
        repeat(seq($.enum_member, $._statement_terminator, repeat(';'))),
        '}',
      ),

    enum_member: ($) =>
      seq(
        $.simple_name,
        optional(
          seq('=', choice(prec(1, $.integer_literal), prec(-1, $._expression))),
        ),
      ),

    // Expressions
    _expression: ($) =>
      choice(
        $.logical_expression,
        $.null_coalescing_expression,
        $.ternary_expression,
      ),

    null_coalescing_expression: ($) =>
      prec.left(
        seq(
          choice($.logical_expression, $.null_coalescing_expression),
          '??',
          $.logical_expression,
        ),
      ),

    ternary_expression: ($) =>
      prec.right(
        seq(
          field(
            'condition',
            choice($.logical_expression, $.null_coalescing_expression),
          ),
          '?',
          field('consequence', $._expression),
          ':',
          field('alternative', $._expression),
        ),
      ),

    logical_expression: ($) =>
      prec.left(
        choice(
          $.bitwise_expression,
          seq(
            $.logical_expression,
            choice(
              reservedWord('-and'),
              reservedWord('-or'),
              reservedWord('-xor'),
            ),
            $.bitwise_expression,
          ),
        ),
      ),

    bitwise_expression: ($) =>
      prec.left(
        choice(
          $.comparison_expression,
          seq(
            $.bitwise_expression,
            choice(
              reservedWord('-band'),
              reservedWord('-bor'),
              reservedWord('-bxor'),
            ),
            $.comparison_expression,
          ),
        ),
      ),

    comparison_expression: ($) =>
      prec.left(
        choice(
          $.additive_expression,
          seq(
            $.comparison_expression,
            $.comparison_operator,
            $.additive_expression,
          ),
        ),
      ),

    additive_expression: ($) =>
      prec.left(
        choice(
          $.multiplicative_expression,
          seq(
            $.additive_expression,
            choice('+', '-'),
            $.multiplicative_expression,
          ),
        ),
      ),

    multiplicative_expression: ($) =>
      prec.left(
        choice(
          $.format_expression,
          seq(
            $.multiplicative_expression,
            choice('/', '\\', '%', '*'),
            $.format_expression,
          ),
        ),
      ),

    format_expression: ($) =>
      prec.left(
        choice(
          $.range_expression,
          seq($.format_expression, $.format_operator, $.range_expression),
        ),
      ),

    range_expression: ($) =>
      prec.left(
        choice(
          $.array_literal_expression,
          seq($.range_expression, '..', $.array_literal_expression),
        ),
      ),

    array_literal_expression: ($) =>
      prec.left(seq($.unary_expression, repeat(seq(',', $.unary_expression)))),

    unary_expression: ($) =>
      prec.right(
        choice($._primary_expression, $.expression_with_unary_operator),
      ),

    expression_with_unary_operator: ($) =>
      choice(
        seq(',', $.unary_expression),
        $._unary_operator_expression,
      ),

    // every unary operator but the comma
    _unary_operator_expression: ($) =>
      choice(
        seq(reservedWord('-not'), $.unary_expression),
        seq('!', $.unary_expression),
        seq(reservedWord('-bnot'), $.unary_expression),
        seq('+', $.unary_expression),
        seq('-', $.unary_expression),
        $.pre_increment_expression,
        $.pre_decrement_expression,
        $.cast_expression,
        seq(reservedWord('-split'), $.unary_expression),
        seq(reservedWord('-join'), $.unary_expression),
      ),

    pre_increment_expression: ($) => seq('++', $.unary_expression),
    pre_decrement_expression: ($) => seq('--', $.unary_expression),

    // a cast never applies to a comma: [OutputType([int], [string])]
    cast_expression: ($) =>
      prec(
        PREC.CAST,
        seq($.type_literal, alias($._cast_operand, $.unary_expression)),
      ),

    _cast_operand: ($) =>
      prec.right(
        choice(
          $._primary_expression,
          alias($._unary_operator_expression, $.expression_with_unary_operator),
        ),
      ),

    attributed_variable: ($) => seq($.type_literal, $.variable),

    _primary_expression: ($) =>
      choice(
        $._value,
        $.member_access,
        $.element_access,
        $.invokation_expression,
        $.post_increment_expression,
        $.post_decrement_expression,
      ),

    _value: ($) =>
      choice(
        $.parenthesized_expression,
        $.sub_expression,
        $.array_expression,
        $.script_block_expression,
        $.empty_script_block,
        $.hash_literal_expression,
        $._literal,
        $.type_literal,
        $.variable,
      ),

    parenthesized_expression: ($) => seq('(', $.pipeline, ')'),

    sub_expression: ($) =>
      seq('$(', field('statements', optional($.statement_list)), ')'),

    array_expression: ($) =>
      seq('@(', field('statements', optional($.statement_list)), ')'),

    script_block_expression: ($) =>
      seq('{', optional($.param_block), $.script_block, '}'),

    // `{}`: a script block with nothing in it
    empty_script_block: ($) => seq('{', '}'),

    _immediate_script_block: ($) =>
      seq(token.immediate('{'), optional($.param_block), $.script_block, '}'),

    hash_literal_expression: ($) =>
      seq('@{', optional($.hash_literal_body), '}'),

    hash_literal_body: ($) => repeat1($.hash_entry),

    hash_entry: ($) =>
      seq(
        $.key_expression,
        '=',
        $._statement,
        $._statement_terminator,
        repeat(';'),
      ),

    key_expression: ($) => choice($.simple_name, $.unary_expression),

    post_increment_expression: ($) =>
      prec(PREC.UNARY, seq($._primary_expression, '++')),

    post_decrement_expression: ($) =>
      prec(PREC.UNARY, seq($._primary_expression, '--')),

    member_access: ($) =>
      prec.left(
        choice(
          seq($._primary_expression, token.immediate('.'), $.member_name),
          seq($._primary_expression, '::', $.member_name),
          // PowerShell 7 null-conditional member access: ${a}?.b
          seq($._primary_expression, token.immediate('?.'), $.member_name),
        ),
      ),

    member_name: ($) =>
      choice(
        $.simple_name,
        $.string_literal,
        $.expression_with_unary_operator,
        $._value,
      ),

    element_access: ($) =>
      prec(
        PREC.ELEMENT_ACCESS,
        choice(
          seq($._primary_expression, '[', $._expression, ']'),
          // PowerShell 7 null-conditional index: ${a}?[0]
          seq($._primary_expression, token.immediate('?['), $._expression, ']'),
        ),
      ),

    invokation_expression: ($) =>
      choice(
        prec(
          1,
          seq(
            $._primary_expression,
            token.immediate('.'),
            $.member_name,
            $.argument_list,
          ),
        ),
        prec(
          1,
          seq($._primary_expression, '::', $.member_name, $.argument_list),
        ),
        prec(
          1,
          seq(
            $._primary_expression,
            token.immediate('?.'),
            $.member_name,
            $.argument_list,
          ),
        ),
        prec(
          1,
          seq(
            $._primary_expression,
            choice(token.immediate('.'), '::'),
            $.member_name,
            // a script block right after the name is the only argument (pwsh):
            // `$a.Where{ $_ }`, `[Comparer[int]]::Create{ param($x, $y) }`
            alias($._immediate_script_block, $.script_block_expression),
          ),
        ),
        $.invokation_foreach_expression,
      ),

    // adding this rule to handle .foreach synthax
    // `.foreach` right before `(` or `{` (external scanner): `$a.ForEach` alone
    // and `$a.ForeachObject` are member accesses
    invokation_foreach_expression: ($) =>
      seq(
        $._primary_expression,
        alias($._dot_foreach, '.foreach'),
        choice($.script_block_expression, $.argument_list),
      ),

    argument_list: ($) =>
      seq(
        '(',
        field('argument_expression_list', optional($.argument_expression_list)),
        ')',
      ),

    argument_expression_list: ($) =>
      prec.left(
        seq($.argument_expression, repeat(seq(',', $.argument_expression))),
      ),

    argument_expression: ($) => $._argument_expression,

    // pwsh 7: `??` and `? :` in a method argument, `[T]::new($a ? $b : $c, $d ?? 1)`
    // (a comma still separates the arguments)
    _argument_expression: ($) =>
      choice(
        $.logical_argument_expression,
        alias($._null_coalescing_argument_expression, $.null_coalescing_expression),
        alias($._ternary_argument_expression, $.ternary_expression),
      ),

    _null_coalescing_argument_expression: ($) =>
      prec.left(
        seq(
          choice(
            $.logical_argument_expression,
            alias($._null_coalescing_argument_expression, $.null_coalescing_expression),
          ),
          '??',
          $.logical_argument_expression,
        ),
      ),

    _ternary_argument_expression: ($) =>
      prec.right(
        seq(
          field(
            'condition',
            choice(
              $.logical_argument_expression,
              alias($._null_coalescing_argument_expression, $.null_coalescing_expression),
            ),
          ),
          '?',
          field('consequence', $._argument_expression),
          ':',
          field('alternative', $._argument_expression),
        ),
      ),

    logical_argument_expression: ($) =>
      prec.left(
        choice(
          $.bitwise_argument_expression,
          seq(
            $.logical_argument_expression,
            choice(
              reservedWord('-and'),
              reservedWord('-or'),
              reservedWord('-xor'),
            ),
            $.bitwise_argument_expression,
          ),
        ),
      ),

    bitwise_argument_expression: ($) =>
      prec.left(
        choice(
          $.comparison_argument_expression,
          seq(
            $.bitwise_argument_expression,
            choice(
              reservedWord('-and'),
              reservedWord('-or'),
              reservedWord('-xor'),
              reservedWord('-band'),
              reservedWord('-bor'),
              reservedWord('-bxor'),
            ),
            $.comparison_argument_expression,
          ),
        ),
      ),

    comparison_argument_expression: ($) =>
      prec.left(
        choice(
          $.additive_argument_expression,
          seq(
            $.comparison_argument_expression,
            $.comparison_operator,
            $.additive_argument_expression,
          ),
        ),
      ),

    additive_argument_expression: ($) =>
      prec.left(
        choice(
          $.multiplicative_argument_expression,
          seq(
            $.additive_argument_expression,
            choice('+', '-'),
            $.multiplicative_argument_expression,
          ),
        ),
      ),

    multiplicative_argument_expression: ($) =>
      prec.left(
        choice(
          $.format_argument_expression,
          seq(
            $.multiplicative_argument_expression,
            choice('/', '\\', '%', '*'),
            $.format_argument_expression,
          ),
        ),
      ),

    format_argument_expression: ($) =>
      prec.left(
        choice(
          $.range_argument_expression,
          seq(
            $.format_argument_expression,
            $.format_operator,
            $.range_argument_expression,
          ),
        ),
      ),

    range_argument_expression: ($) =>
      prec.left(
        choice(
          $.unary_expression,
          seq($.range_argument_expression, '..', $.unary_expression),
        ),
      ),

    type_literal: ($) =>
      seq('[', $.type_spec, optional($._assembly_qualifier), ']'),

    // [Type, Assembly, Version=1.0.0.0]: an assembly-qualified type name
    _assembly_qualifier: ($) => seq(',', $.assembly_name),

    assembly_name: ($) => /[^\[\]\r\n]+/,

    type_spec: ($) =>
      choice(
        seq(
          $.array_type_name,
          optional($.dimension),
          ']',
          repeat($._array_type_suffix),
        ),
        seq(
          $.generic_type_name,
          $.generic_type_arguments,
          ']',
          repeat($._array_type_suffix),
        ),
        $.type_name,
      ),

    dimension: ($) => repeat1(','),

    _array_type_suffix: ($) => seq('[', optional($.dimension), ']'),

    generic_type_arguments: ($) =>
      seq(
        $._generic_type_argument,
        repeat(seq(',', $._generic_type_argument)),
      ),

    _generic_type_argument: ($) =>
      choice(
        $.type_spec,
        seq('[', $.type_spec, optional($._assembly_qualifier), ']'),
      ),

    // Attributes
    attribute_list: ($) => repeat1($.attribute),

    attribute: ($) =>
      choice(
        seq(
          '[',
          $.attribute_name,
          '(',
          optional($.attribute_arguments),
          ')',
          ']',
        ),
        // a bare type used as an attribute loses to a member's type
        prec.dynamic(-1, $.type_literal),
      ),

    attribute_name: ($) => $.type_spec,

    attribute_arguments: ($) =>
      seq($.attribute_argument, repeat(seq(',', $.attribute_argument))),

    attribute_argument: ($) =>
      choice(
        $._expression,
        seq($.simple_name, optional(seq('=', $._expression))),
      ),

    // The name of a command led by a dash (see `command`): the characters of a
    // parameter. Last in the grammar, so that a unary operator of the same
    // length wins (`-not $x`, `-split $s`); a longer word is a name, as pwsh
    // reads it (`-notify`).
    _dash_command_name: (_) =>
      token(/[-\u2013\u2014\u2015][a-zA-Z\u0080-\u009f\u00a1-\u200a\u200c-\u2012\u2016\u2017\u201f-\u205f\u2061-\ufefe\uff00-\uffff_?][^\s\u00a0\(\)\{\}\|;&,:\[\]"'`=>\u201c\u201d\u201e\u2018\u2019\u201a\u201b]*/),
  },
});

// inspired from https://github.com/tree-sitter/tree-sitter/issues/261
/**
 * Creates a rule to match a case insensitive reserved keyword
 *
 * @param {string} word
 */
function reservedWord(word) {
  // return word // when debuging
  return alias(reserved(caseInsensitive(word)), word);
}

/**
 * Matches the strict prefixes of a dash keyword (at least the dash and one
 * letter), case-insensitive, as an alias of the full keyword.
 *
 * @param {string} word
 */
function abbreviatedWord(word) {
  const letters = word.slice(1).split('');
  let pattern = '';
  for (let i = letters.length - 2; i >= 1; i--) {
    pattern = `(${caseInsensitive(letters[i])}${pattern})?`;
  }
  pattern = `${DASH}${caseInsensitive(letters[0])}${pattern}`;
  return alias(reserved(pattern), word);
}

/**
 * Create a reserved regex keyword
 *
 * @param {regex} regex
 */
function reserved(regex) {
  return prec(PREC.KEYWORD, new RegExp(regex));
}

/**
 * Return case insensitive regex for a word
 *
 * @param {string} word
 */
function caseInsensitive(word) {
  return word
    .split('')
    .map((letter) =>
      letter === '-' ? DASH : `[${letter}${letter.toUpperCase()}]`,
    )
    .join('');
}
