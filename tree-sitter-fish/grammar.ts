// TODO(9):     Go through SPECIAL_CARACTERS for `word` and `bracket_word` and ensure they are correct.

function regexChars(characters: string[]): string {
    const regexSpecialCharacters = [
        '$', '\\', '*', '(', ')', '{', '}', '[', ']', '|', '^'
    ];

    return characters
        .map((c) => regexSpecialCharacters.includes(c) ? '\\' + c : c)
        .join('');
}

// https://util.unicode.org/UnicodeJsps/list-unicodeset.jsp?a=%5B%3AWhite_Space%3DYes%3A%5D&g=&i=
const WHITESPACE = /[\u0009-\u000D\u0085\u2028\u2029\u0020\u3000\u1680\u2000-\u2006\u2008-\u200A\u205F\u00A0\u2007\u202F]+/;

// Set of characters that cannot start a word.
const WORD_START_NEG_PATTERN = regexChars([
    '$',
    '*',
    '~',
    '#',
    '(', ')',
    '{', '}',
    '[', ']',
    '<', '>',
    '"', "'",
    '&',
    '|',
    ';',
    '\\',
    '\\s',
]);
// Set of characters that cannot continue a word.
const WORD_CONTINUE_NEG_PATTERN = regexChars([
    '$',
    '*',
    '~',
    '(', ')',
    '{', '}',
    '[', ']',
    '<', '>',
    '"', "'",
    '&',
    '|',
    ';',
    '\\',
    '\\s',
]);

const ESCAPE_SEQUENCE = seq('\\', token.immediate(choice(
    /[^xXuUc]/,
    /[0-7]{1,3}/,
    /x[0-9a-fA-F]{0,2}/,
    /X[0-9a-fA-F]{0,2}/,
    /u[0-9a-fA-F]{0,4}/,
    /U[0-9a-fA-F]{0,8}/,
    /c[a-zA-Z]?/,
)));

// `&` inside a word is a character when a word character follows (fish 3.5,
// `ampersand-nobg-in-token`): `curl https://host/?a=1&b=2`. Before a blank, `;`,
// `|`, `<`, `>`, another `&` or the end, it still sends the job to the background.
const WORD_REST = `([^${WORD_CONTINUE_NEG_PATTERN}]|&[^${WORD_CONTINUE_NEG_PATTERN}])*`;
const WORD_PATTERN = new RegExp(`[^${WORD_START_NEG_PATTERN}]${WORD_REST}`);

module.exports = grammar({
    name: 'fish',

    externals: $ => [
        $._concat,
        $._brace_concat,
        $._concat_list,
        $._begin_brace,
        $._variable_assignment_name,
        // blanks, `\` and a line break outside quotes (`cmd \<newline>arg`): the
        // scanner notes it, so that a word at the start of the next line is a new word
        $._blank_line_continuation,
        // never produced: valid inside quotes only, where blanks and `\` are text
        // (the scanner leaves them to the string rules)
        $._inside_quotes,
    ],

    inline: $ => [
        $._terminator,
        $._statement,
        $._base_expression,
    ],

    extras: $ => [
        $.comment,
        WHITESPACE,
        $._line_continuation,
        $._blank_line_continuation,
    ],

    word: ($) => $.word,

    rules: {
        // The last statement may end the file without a terminator.
        program: $ => seq(
            repeat(seq(
                optional($._statement),
                $._terminator,
            )),
            optional($._statement),
        ),

        conditional_execution: $ => choice(
            prec.right(-1, seq(choice('and', 'or'), $._statement)),
            prec.right(-1, seq($._statement, choice('||', '&&'), $._statement)),
        ),

        // `|&` is another spelling of `&|` (fish 4.6): both pipe stdout and stderr;
        // any file descriptor can be piped (fish): `cmd 3>| cat`
        pipe: $ => prec.left(seq(
            $._statement,
            choice('&|', '|&', '2>|', /\d+>\|/, '|'),
            $._statement,
        )),

        redirect_statement: $ => seq(
            $._statement,
            choice($.file_redirect, $.stream_redirect),
        ),

        _terminator: () => choice(
            ';',
            '&',
            '\n',
            '\r',
            '\r\n',
        ),

        _statement: $ => choice(
            $.prefixed_statement,
            $.conditional_execution,
            $.pipe,
            $.command,
            $.redirect_statement,
            $.begin_statement,
            $.if_statement,
            $.while_statement,
            $.for_statement,
            $.empty_for_statement,
            $.switch_statement,
            $.function_definition,
            $.break,
            $.continue,
            $.return,
            $.negated_statement,
        ),

        // `NAME=value` before a statement sets NAME for that statement only
        // (fish 3.1): `PATH= command ls`, `LC_ALL=C sort`, `x=1 for i in $x; end`
        prefixed_statement: $ => prec(1, seq(
            repeat1($.variable_assignment),
            choice(
                $.command,
                $.begin_statement,
                $.if_statement,
                $.while_statement,
                $.for_statement,
            $.empty_for_statement,
                $.switch_statement,
                $.function_definition,
                $.break,
                $.continue,
                $.return,
                $.negated_statement,
            ),
        )),

        variable_assignment: $ => seq(
            field('name', alias($._variable_assignment_name, $.variable_name)),
            alias(token.immediate(/=/), '='),
            optional(seq($._concat, field('value', $._expression))),
        ),

        _terminated_statement: $ => seq(
            $._statement,
            $._terminator,
        ),

        _terminated_opt_statement: $ => seq(
            optional($._statement),
            $._terminator,
        ),

        negated_statement: $ => prec.left(-1, seq(
            choice('!', 'not'),
            $._statement,
        )),

        /* Syntax `$(cmd)` added in 3.4.0. */
        _command_substitution_dollar: $ => seq(
            '$',
            $._command_substitution_inner,
        ),
        _command_substitution_inner: $ => seq(
            '(',
            repeat(seq(
                optional($._statement),
                $._terminator,
            )),
            optional($._statement),
            ')',
        ),
        command_substitution: $ => choice(
            $._command_substitution_dollar,
            $._command_substitution_inner,
        ),

        function_definition: $ => seq(
            'function',
            field('name', $._expression),
            repeat(field('option', $._expression)),
            $._terminator,
            repeat($._terminated_statement),
            'end',
        ),

        integer: () => /(-|\+)?\d+/,

        float: () => /(-|\+)?\d+\.\d+/,

        return: $ => prec.left(seq(
            'return',
            optional($._expression),
        )),

        switch_statement: $ => seq(
            'switch',
            field('value', $._expression),
            $._terminator,
            optional(repeat1($.case_clause)),
            'end',
        ),

        case_clause: $ => seq(
            'case',
            repeat1($._expression),
            $._terminator,
            optional(repeat1($._terminated_statement)),
        ),

        // `-h` or `--help` prints the help, also outside a loop (fish): `break -h`
        break: $ => prec.left(seq('break', optional($._expression))),
        continue: $ => prec.left(seq('continue', optional($._expression))),

        // the name may come from a variable (fish): `for $name in 1 2`
        for_statement: $ => seq(
            'for',
            field('variable', choice($.variable_name, $.variable_expansion)),
            'in',
            repeat1(field('value', $._expression)),
            $._terminator,
            optional(repeat1($._terminated_statement)),
            'end',
        ),

        // `for x in` with no value, which fish accepts (the body never runs):
        // `for x in; end`. A kind of its own, so that `value` stays required in
        // for_statement.
        empty_for_statement: $ => seq(
            'for',
            field('variable', choice($.variable_name, $.variable_expansion)),
            'in',
            $._terminator,
            optional(repeat1($._terminated_statement)),
            'end',
        ),

        while_statement: $ => seq(
            'while',
            field('condition', $._terminated_statement),
            optional(repeat1($._terminated_opt_statement)),
            'end',
        ),

        if_statement: $ => seq(
            'if',
            field('condition', $._terminated_statement),
            optional(repeat1($._terminated_opt_statement)),
            repeat($.else_if_clause),
            optional($.else_clause),
            'end'
        ),

        else_if_clause: $ => seq(
            seq('else', 'if'),
            field('condition', $._terminated_statement),
            optional(repeat1($._terminated_opt_statement)),
        ),

        else_clause: $ => seq(
            'else',
            $._terminator,
            optional(repeat1($._terminated_opt_statement)),
        ),

        /* Syntax `{ [COMMANDS ...] }` added in 4.1.0 */
        begin_statement: $ => choice(
            seq(
                'begin',
                optional(repeat1($._terminated_opt_statement)),
                'end',
            ),
            seq(
                alias($._begin_brace, '{'),
                repeat($._terminated_opt_statement),
                optional($._statement),
                '}',
            ),
        ),

        // A backslash before a line break continues the command on the next line,
        // past comment lines (`cmd \<newline> # note<newline> --flag`). Outside
        // quotes only: in quotes the escape sequences below take precedence. A
        // token, not a separator: the external scanner runs again after it.
        _line_continuation: () => token(prec(1, /\\\r?\n([ \t]*#[^\r\n]*\r?\n)*/)),

        comment: () => token(prec(-11, /#.*/)),

        variable_name: () => /[a-zA-Z0-9_]+/,

        variable_expansion: $ => prec.left(seq(
            '$',
            choice(
                $.variable_name,
                $.variable_expansion,
            ),
            repeat(seq(
                $._concat_list,
                $.list_element_access,
            )),
        )),

        index: $ => choice(
            $.integer,
            $.single_quote_string,
            $.variable_expansion,
            $.double_quote_string,
            $.command_substitution,
        ),

        range: $ => prec.right(2, seq(
            optional($.index), '..', optional($.index)
        )),

        list_element_access: $ => seq(
            '[',
            repeat(choice(
                $.index,
                $.range,
            )),
            ']',
        ),

        brace_expansion: $ => prec.right(seq(
            '{',
            seq(
                optional($._brace_expression),
                repeat(seq(',', optional($._brace_expression))),
            ),
            '}',
        )),

        double_quote_string: $ => seq(
            '"',
            repeat(choice(
                /[^\$\\"]+/,
                $.variable_expansion,
                alias($._quoted_escape_sequence, $.escape_sequence),
                alias($._command_substitution_dollar, $.command_substitution),
                $._inside_quotes,
            )),
            '"',
        ),

        single_quote_string: $ => seq(
            '\'',
            repeat(choice(
                /[^'\\]+/,
                alias($._quoted_escape_sequence, $.escape_sequence),
                $._inside_quotes,
            )),
            '\'',
        ),

        escape_sequence: () => token(ESCAPE_SEQUENCE),

        // in quotes, a backslash before a line break is an escape sequence, not a
        // line continuation
        _quoted_escape_sequence: () => token(prec(2, ESCAPE_SEQUENCE)),

        command: $ => prec.right(seq(
            field('name', $._expression),
            repeat(choice(
                field('redirect', choice($.file_redirect, $.stream_redirect)),
                field('argument', $._expression),
            )),
        )),

        // any file descriptor (fish): `>&3`, `2>&10`; `>&` before a blank or an
        // expansion takes the next word as the descriptor: `>& 3`, `>&$fd`
        stream_redirect: () => /\d*(>>|>|<)&(\d+|-)/,
        direction: () => /(\d*|&)(>>?\??|<)&?/,

        file_redirect: $ => seq(
            field('operator', $.direction),
            field('destination', $._expression),
        ),

        _special_character: () => choice('[', ']'),

        concatenation: $ => seq(
            choice($._base_expression, $._special_character),
            repeat1(
                seq(
                    $._concat,
                    choice($._base_expression, $._special_character, '#', alias($._ampersand_word, $.word)),
                ),
            ),
        ),

        // the part of a word after a quote, a variable or a substitution that starts
        // with `&` (fish 3.5): `$a&b`, `"x"&"y"`; the scanner checks what follows the `&`
        _ampersand_word: () => new RegExp(`&${WORD_REST}`),

        _expression: $ => choice(
            $._base_expression,
            $.concatenation,
            alias($._special_character, $.word),
        ),

        _base_expression: $ => choice(
            $.command_substitution,
            $.single_quote_string,
            $.double_quote_string,
            $.variable_expansion,
            $.word,
            $.integer,
            $.float,
            $.brace_expansion,
            $.escape_sequence,
            $.glob,
            $.home_dir_expansion,
        ),

        brace_concatenation: $ => seq(
            choice($._base_brace_expression, $.brace_expansion),
            repeat1(seq(
                $._brace_concat,
                choice($._base_brace_expression, $.brace_expansion),
            )),
        ),

        _brace_expression: $ => choice(
            alias($.brace_concatenation, $.concatenation),
            $._base_brace_expression,
            $.brace_expansion,
        ),

        _base_brace_expression: $ => choice(
            $.command_substitution,
            $.single_quote_string,
            $.double_quote_string,
            $.variable_expansion,
            alias($.brace_word, $.word),
            $.integer,
            $.float,
            $.escape_sequence,
            $.glob,
        ),

        home_dir_expansion: () => '~',

        glob: () => token(repeat1('*')),

        word: () => WORD_PATTERN,

        brace_word: () => new RegExp(`[^${
            regexChars(['$', '\'', '*', '"', ',', '\\', '{', '}', '(', ')'])
        }]+`),
    },
});
