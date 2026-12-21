// The instruction names, in the order of their tokens in src/scanner.c. The
// scanner reads them, case-insensitively: as the regexes `/[fF][rR][oO][mM]/`
// etc. they took a third of the states of the generated lexer and pushed it
// over the size above which `tree-sitter generate` compiles the lexer without
// optimizations.
const INSTRUCTION_NAMES = [
  "FROM", "RUN", "CMD", "LABEL", "EXPOSE", "ENV", "ADD", "COPY", "ENTRYPOINT",
  "VOLUME", "USER", "WORKDIR", "ARG", "ONBUILD", "STOPSIGNAL", "HEALTHCHECK",
  "SHELL", "MAINTAINER", "CROSS_BUILD",
];

const instructionNameToken = ($, name) => $[`_${name.toLowerCase()}_keyword`];

// An instruction name, shown in capitals whatever its case.
const instructionName = ($, name) => alias(instructionNameToken($, name), name);

// One token of a shell fragment (see shell_fragment).
const shellFragmentPart = ($) =>
  choice(
    // A shell fragment is broken into the same tokens as other
    // constructs because the lexer prefers the longer tokens
    // when it has a choice. The example below shows the tokenization
    // of the --mount parameter.
    //
    //   RUN --mount=foo=bar,baz=42 ls --all
    //       ^^     ^   ^   ^   ^
    //         ^^^^^ ^^^ ^^^ ^^^ ^^
    //       |--------param-------|
    //                              |--shell_command--|
    //
    seq($.heredoc_marker, /[ \t]*/),
    /[,=-]/,
    // Text, where a quoted string closed on its line is one piece: BuildKit
    // splits a command into words as a shell does, so a `<<` inside quotes
    // starts no heredoc (and a `#` after a quote is still command text).
    /([^\\\[\n#\s,="'-]|"([^"\\\n]|\\[^\n])*"|'[^'\n]*')([^\\\n<`"']|"([^"\\\n]|\\[^\n])*"|'[^'\n]*')*/,
    // a quote that is not closed on its line
    /["']/,
    /\\[^\n,=-]/,
    /\\[,=-]/,
    // a `<` that starts no heredoc; it never takes the line break
    /<[^<\n]/,
    // a here-string (`cat <<< "$x"`) starts no heredoc
    /<<</,
  );

// A token of a shell fragment after its first one: it may also start with
// `[` (`grep -o "\K[0-9]+"`), which only the first token of a command may not.
const shellFragmentTailPart = ($) =>
  choice(
    shellFragmentPart($),
    /\[([^\\\n<`"']|"([^"\\\n]|\\[^\n])*"|'[^'\n]*')*/
  );

// An unquoted piece of the value of a legacy `ENV key value`.
const spacedValuePart = ($) => choice(/[^\s"'\\\$]+/, "\\ ", /\\[^\s]/, $.expansion);

// The value of a `key=value` pair (ENV, LABEL, ARG).
const pairValue = ($) =>
  choice(
    $.double_quoted_string,
    $.single_quoted_string,
    $.unquoted_string,
    // a word made of quoted and unquoted parts: `$PATH:"/opt/bin"`
    alias($._concatenated_value, $.unquoted_string)
  );

// `NAME` or `NAME=default` of an ARG instruction.
const argDeclaration = ($) => [
  field("name", alias(/[a-zA-Z0-9_]+/, $.unquoted_string)),
  optional(
    seq(
      token.immediate("="),
      // `ARG NAME=` sets an empty default
      optional(
        field("default", pairValue($))
      )
    )
  ),
];

// Pairs of ENV / LABEL / ARG separated by blanks. The blanks are tokens, as
// between COPY paths: they end a value even when a line continuation follows
// them, so `A=1 \` + a line `B=2` at the start of the next line holds two pairs
// (Docker joins the lines as `A=1 B=2`), while `A=1\` + `B=2` is one value.
const blankSeparated = ($, rule) =>
  seq(
    rule,
    repeat(seq($._non_newline_whitespace, rule)),
    optional($._non_newline_whitespace)
  );

module.exports = grammar({
  name: "dockerfile",

  extras: ($) => [
    /\s+/,
    $.line_continuation,
    $.comment,
    $._continued_newline,
    $._parser_directives,
  ],
  externals: ($) => [
    $.heredoc_marker,
    $.heredoc_line,
    $.heredoc_end,
    $.heredoc_nl,
    // Fork change (fork.14): hidden (`_error_sentinel`); only the scanner sees
    // it (valid in error recovery only), no rule uses it, so node-types has no entry.
    $._error_sentinel,
    $._eof,
    $._shell_bracket,
    $.comment,
    $._continued_newline,
    // empty token at the start of the file: the scanner reads the parser
    // directives (`# escape=``) there
    $._parser_directives,
    // continuations also come from the scanner when the escape character is
    // a backtick, or at the end of the file
    $.line_continuation,
    $.required_line_continuation,
    // a bare `--` ending the options of an instruction
    $._end_of_options,
    $._single_quote_backslash,
    ...INSTRUCTION_NAMES.map((name) => instructionNameToken($, name)),
  ],

  rules: {
    // The last instruction may end at the end of the file instead of a "\n".
    source_file: ($) => repeat(seq($._instruction, choice("\n", $._eof))),

    _instruction: ($) =>
      choice(
        $.from_instruction,
        $.run_instruction,
        $.cmd_instruction,
        $.label_instruction,
        $.expose_instruction,
        $.env_instruction,
        $.add_instruction,
        $.copy_instruction,
        $.entrypoint_instruction,
        $.volume_instruction,
        $.user_instruction,
        $.workdir_instruction,
        $.arg_instruction,
        $.onbuild_instruction,
        $.stopsignal_instruction,
        $.healthcheck_instruction,
        $.shell_instruction,
        $.maintainer_instruction,
        $.cross_build_instruction,
      ),

    from_instruction: ($) =>
      seq(
        instructionName($, "FROM"),
        optional($.param),
        $.image_spec,
        optional(seq(alias(/[aA][sS]/, "AS"), field("as", $.image_alias)))
      ),

    run_instruction: ($) =>
      seq(
        instructionName($, "RUN"),
        repeat(
          choice(
            $.param,
            $.mount_param,
            $.flag_param
          )
        ),
        choice($.json_string_array, $.shell_command),
        repeat($.heredoc_block)
      ),

    cmd_instruction: ($) =>
      seq(
        instructionName($, "CMD"),
        choice($.json_string_array, $.shell_command)
      ),

    label_instruction: ($) =>
      seq(
        instructionName($, "LABEL"),
        choice(
          blankSeparated($, $.label_pair),
          alias($._spaced_label_pair, $.label_pair)
        )
      ),

    expose_instruction: ($) =>
      seq(
        instructionName($, "EXPOSE"),
        repeat1(choice($.expose_port, $.expansion))
      ),

    env_instruction: ($) =>
      seq(
        instructionName($, "ENV"),
        choice(
          blankSeparated($, $.env_pair),
          alias($._spaced_env_pair, $.env_pair)
        )
      ),

    add_instruction: ($) =>
      seq(
        instructionName($, "ADD"),
        repeat(choice($.param, $.flag_param)),
        $._copy_arguments
      ),

    copy_instruction: ($) =>
      seq(
        instructionName($, "COPY"),
        repeat(choice($.param, $.flag_param)),
        $._copy_arguments
      ),

    // The sources and destination of COPY / ADD: a JSON array of strings
    // (`COPY ["a b", "/dst/"]`), or whitespace-separated paths, as Docker reads
    // them; the first path may start with `[` when the arguments are not a
    // JSON array (the scanner tells the two apart).
    _copy_arguments: ($) =>
      choice(
        $.json_string_array,
        seq(
          choice(
            alias($.path_with_heredoc, $.path),
            alias($._bracket_path, $.path)
          ),
          repeat1(
            seq($._non_newline_whitespace, alias($.path_with_heredoc, $.path))
          ),
          // trailing blanks
          optional($._non_newline_whitespace),
          repeat($.heredoc_block)
        )
      ),

    entrypoint_instruction: ($) =>
      seq(
        instructionName($, "ENTRYPOINT"),
        choice($.json_string_array, $.shell_command)
      ),

    volume_instruction: ($) =>
      seq(
        instructionName($, "VOLUME"),
        choice(
          $.json_string_array,
          seq(
            choice($.path, alias($._bracket_path, $.path)),
            repeat(seq($._non_newline_whitespace, $.path)),
            // trailing blanks
            optional($._non_newline_whitespace)
          )
        )
      ),

    user_instruction: ($) =>
      seq(
        instructionName($, "USER"),
        field("user", choice(
          alias($._user_name_or_group, $.unquoted_string),
          // `USER "$UID"`
          $.double_quoted_string
        )),
        optional(
          seq(
            token.immediate(":"),
            field("group",
                  alias($._immediate_user_name_or_group, $.unquoted_string))
          )
        )
      ),

    _user_name_or_group: ($) =>
      seq(
        choice(/([a-zA-Z][-A-Za-z0-9_]*|[0-9]+)/, $.expansion),
        repeat($._immediate_user_name_or_group_fragment)
      ),

    // same as _user_name_or_group but sticks to previous token
    _immediate_user_name_or_group: ($) =>
      repeat1($._immediate_user_name_or_group_fragment),

    _immediate_user_name_or_group_fragment: ($) =>
      choice(
        token.immediate(/([a-zA-Z][-a-zA-Z0-9_]*|[0-9]+)/),
        $._immediate_expansion
      ),

    workdir_instruction: ($) =>
      seq(instructionName($, "WORKDIR"), $.path),

    arg_instruction: ($) =>
      seq(
        instructionName($, "ARG"),
        ...argDeclaration($),
        // `ARG A B=2` declares several arguments: the first one is held in
        // the `name` / `default` fields above, each further one in an arg_pair.
        repeat(seq($._non_newline_whitespace, $.arg_pair)),
        optional($._non_newline_whitespace)
      ),

    arg_pair: ($) => seq(...argDeclaration($)),

    onbuild_instruction: ($) =>
      seq(instructionName($, "ONBUILD"), $._instruction),

    stopsignal_instruction: ($) =>
      seq(
        instructionName($, "STOPSIGNAL"),
        $._stopsignal_value
      ),

    _stopsignal_value: ($) =>
      seq(
        choice(/[A-Z0-9]+/, $.expansion),
        repeat(choice(token.immediate(/[A-Z0-9]+/), $._immediate_expansion))
      ),

    healthcheck_instruction: ($) =>
      seq(
        instructionName($, "HEALTHCHECK"),
        choice("NONE", seq(repeat($.param), $.cmd_instruction))
      ),

    shell_instruction: ($) =>
      seq(instructionName($, "SHELL"), $.json_string_array),

    maintainer_instruction: ($) =>
      seq(
        instructionName($, "MAINTAINER"),
        /.*/
      ),

    cross_build_instruction: ($) =>
      seq(
        instructionName($, "CROSS_BUILD"),
        /.*/
      ),

    heredoc_block: ($) =>
      seq(
        // A heredoc block starts with a line break after the instruction it
        // belongs to. The herdoc_nl token is a special token that only matches
        // \n if there's at least one open heredoc to avoid conflicts.
        // We also alias this token to hide it from the output like all other
        // whitespace.
        alias($.heredoc_nl, "_heredoc_nl"),
        repeat(seq($.heredoc_line, "\n")),
        $.heredoc_end
      ),

    path: ($) =>
      seq(
        choice(
          /[^-\s\$<]/, // cannot start with a '-' to avoid conflicts with params
          /<[^<]/, // cannot start with a '<<' to avoid conflicts with heredocs (a single < is fine, though)
          $.expansion
        ),
        repeat(choice(token.immediate(/[^\s\$]+/), $._glued_hash, $._immediate_expansion))
      ),

    // A `#` glued to the text before it (`ADD ${REPO}#${REF} /src`) is part of
    // that text: Docker reads a comment only at the start of a line. The
    // contents of strings and values take the same precedence over `comment`.
    _glued_hash: () => token.immediate(prec(1, /#[^\s\$\\]*/)),

    // A path starting with `[` where the arguments are not a JSON array
    // (`VOLUME [ /data ]`); the scanner tells the two apart.
    _bracket_path: ($) =>
      seq(
        $._shell_bracket,
        repeat(choice(token.immediate(/[^\s\$]+/), $._glued_hash, $._immediate_expansion))
      ),

    path_with_heredoc: ($) =>
      choice(
        $.heredoc_marker,
        seq(
          choice(
            /[^-\s\$<]/, // cannot start with a '-' to avoid conflicts with params
            /<[^-\s\$<]/,
            $.expansion
          ),
          repeat(choice(token.immediate(/[^\s\$]+/), $._glued_hash, $._immediate_expansion))
        )
      ),

    expansion: $ =>
      seq("$", $._expansion_body),

    // we have 2 rules b/c aliases don't work as expected on seq() directly
    _immediate_expansion: $ => alias($._imm_expansion, $.expansion),
    _imm_expansion: $ =>
      seq(token.immediate("$"), $._expansion_body),

    _expansion_body: $ =>
      choice(
        $.variable,
        seq(
          token.immediate("{"),
          alias(token.immediate(/[^\}]+/), $.variable),
          token.immediate("}")
        )
      ),

    variable: () => token.immediate(/[a-zA-Z_][a-zA-Z0-9_]*/),

    env_pair: ($) =>
      seq(
        field("name", $._env_key),
        token.immediate("="),
        optional(
          field("value", pairValue($))
        )
      ),

    _spaced_env_pair: ($) =>
      seq(
        field("name", $._env_key),
        // (a continuation right after the key also separates it: `ENV KEY \`)
        choice(token.immediate(/\s+/), $.line_continuation),
        field("value",
              choice(
                $.double_quoted_string,
                $.single_quoted_string,
                alias($._spaced_value, $.unquoted_string)
              ))
      ),

    // Value of the legacy `ENV key value` / `LABEL key value` form: the rest
    // of the instruction, so it may hold spaces and line continuations, e.g.
    //
    //   ENV BUILD_DEPS \
    //       autoconf \
    //       make
    //
    // Its pieces are not immediate tokens, so whitespace and continuations
    // between them are skipped like everywhere else.
    _spaced_value: ($) =>
      seq(
        spacedValuePart($),
        // quoted parts after the first one (`LABEL author A. Name "a@b.c"`)
        repeat(
          choice(spacedValuePart($), $.double_quoted_string, $.single_quoted_string)
        )
      ),

    _env_key: ($) =>
      alias(/[a-zA-Z_][a-zA-Z0-9_]*/, $.unquoted_string),

    expose_port: () => seq(/\d+(-\d+)?/, optional(choice("/tcp", "/udp"))),

    label_pair: ($) =>
      seq(
        field("key", choice(
          alias(/[-a-zA-Z0-9\._]+/, $.unquoted_string),
          $.double_quoted_string,
          $.single_quoted_string
        )),
        token.immediate("="),
        field("value", pairValue($))
      ),

    // Legacy `LABEL key value` form: one pair, the value is the rest of the
    // instruction.
    _spaced_label_pair: ($) =>
      seq(
        field("key", choice(
          alias(/[-a-zA-Z0-9\._]+/, $.unquoted_string),
          $.double_quoted_string,
          $.single_quoted_string
        )),
        // (a continuation right after the key also separates it: `ENV KEY \`)
        choice(token.immediate(/\s+/), $.line_continuation),
        field("value",
              choice(
                $.double_quoted_string,
                $.single_quoted_string,
                alias($._spaced_value, $.unquoted_string)
              ))
      ),

    image_spec: ($) =>
      seq(
        field("name", $.image_name),
        seq(
          field("tag", optional($.image_tag)),
          field("digest", optional($.image_digest))
        )
      ),

    image_name: ($) =>
      seq(
        choice(/[^@:\s\$-]/, $.expansion),
        repeat(choice(token.immediate(/[^@:\s\$]+/), $._immediate_expansion))
      ),

    image_tag: ($) =>
      seq(
        token.immediate(":"),
        repeat1(choice(token.immediate(/[^@\s\$]+/), $._immediate_expansion))
      ),

    image_digest: ($) =>
      seq(
        token.immediate("@"),
        repeat1(choice(token.immediate(/[a-zA-Z0-9:]+/), $._immediate_expansion))
      ),

    // Generic parsing of options passed right after an instruction name.
    param: () =>
      seq(
        "--",
        field("name", token.immediate(/[a-z][-a-z]*/)),
        token.immediate("="),
        field("value", token.immediate(/[^\s]+/))
      ),

    // An option without a value, e.g. `COPY --link` or `COPY --parents`.
    flag_param: ($) =>
      choice(
        seq(
          "--",
          field("name", token.immediate(/[a-z][-a-z]*/))
        ),
        // `COPY -- src dst`
        alias($._end_of_options, "--")
      ),

    // Specific parsing of the --mount option e.g.
    //
    //   --mount=type=cache,target=/root/.cache/go-build
    //
    mount_param: ($) => seq(
      "--",
      field("name", token.immediate("mount")),
      token.immediate("="),
      // Fork change (fork.24): `value` on each option and comma, not on the hidden repeat
      // (same tree and node types); a query `value: (mount_param_param)` then matches
      // every one (runtimes before tree-sitter#6042 stop at the first).
      field("value", $.mount_param_param),
      repeat(
        field("value", seq(token.immediate(","), $.mount_param_param))
      )
    ),

    mount_param_param: () => seq(
      token.immediate(/[^\s=,]+/),
      // options such as `readonly` or `required` have no value
      optional(seq(
        token.immediate("="),
        token.immediate(/[^\s=,]+/)
      ))
    ),

    image_alias: ($) => seq(
      choice(/[-a-zA-Z0-9_.]+/, $.expansion),
      repeat(choice(token.immediate(/[-a-zA-Z0-9_.]+/), $._immediate_expansion))
    ),

    shell_command: ($) =>
      seq(
        choice(
          $.shell_fragment,
          alias($._bracket_shell_fragment_start, $.shell_fragment)
        ),
        repeat(
          seq(
            alias($.required_line_continuation, $.line_continuation),
            choice(
              $.shell_fragment,
              alias($._bracket_shell_fragment, $.shell_fragment)
            )
          )
        ),
        // a continuation on the last line of the file
        optional(alias($.required_line_continuation, $.line_continuation))
      ),

    // A shell command may start with `[` (e.g. `[ -f x ] || exit 1`). On its
    // first line the scanner tells it from a JSON array (`_shell_bracket`);
    // a continued line is never a JSON array.
    _bracket_shell_fragment_start: ($) =>
      seq(
        $._shell_bracket,
        optional(token.immediate(/([^\\\n<`"']|"([^"\\\n]|\\[^\n])*"|'[^'\n]*')+/)),
        repeat(shellFragmentTailPart($))
      ),

    _bracket_shell_fragment: ($) =>
      seq(
        /\[([^\\\n<`"']|"([^"\\\n]|\\[^\n])*"|'[^'\n]*')*/,
        repeat(shellFragmentTailPart($))
      ),

    shell_fragment: ($) =>
      seq(shellFragmentPart($), repeat(shellFragmentTailPart($))),

    line_continuation: () => /\\[ \t]*\r?\n/,
    // beats line_continuation, which matches the same text
    required_line_continuation: () => token(prec(1, /\\\r?\n/)),

    json_string_array: ($) =>
      seq(
        "[",
        optional(
          seq($.json_string, repeat(seq(",", $.json_string)))
        ),
        "]"
      ),

    // Note that JSON strings are different from the other double-quoted
    // strings. They don't support $-expansions.
    // Convenient reference: https://www.json.org/
    json_string: ($) => seq(
      '"',
      repeat(
        choice(
          token.immediate(prec(1, /[^"\\]+/)),
          alias($.json_escape_sequence, $.escape_sequence)
        )
      ),
      '"'
    ),

    json_escape_sequence: () => token.immediate(
      /\\(?:["\\/bfnrt]|u[0-9A-Fa-f]{4})/
    ),

    double_quoted_string: ($) =>
      seq(
        '"',
        repeat(
          choice(
            token.immediate(prec(1, /[^"\n\\\$]+/)),
            alias($.double_quoted_escape_sequence, $.escape_sequence),
            "\\",
            $._immediate_expansion,
            // a `$` that starts no expansion (`"$(date)"`, `"$$"`)
            token.immediate(/\$[^a-zA-Z_{"\n\\]/)
          )
        ),
        '"'
      ),

    // same as double_quoted_string but without $-expansions:
    single_quoted_string: ($) =>
      seq(
        "'",
        repeat(
          choice(
            token.immediate(prec(1, /[^'\n\\]+/)),
            alias($.single_quoted_escape_sequence, $.escape_sequence),
            "\\",
            // a `\` before the closing quote, as Docker reads `'a\'b''`
            // (the scanner picks it when `\'` cannot be an escape)
            alias($._single_quote_backslash, "\\"),
          )
        ),
        "'"
      ),

    unquoted_string: ($) => repeat1($._unquoted_part),

    // A word holding at least one quoted part and at least two parts, e.g.
    // `$PATH:"/opt/bin"`, `"$PREFIX"gcc` or `['a']`.
    _concatenated_value: ($) =>
      choice(
        seq(
          repeat1($._unquoted_part),
          $._immediate_quoted_part,
          repeat(choice($._unquoted_part, $._immediate_quoted_part))
        ),
        seq(
          choice($.double_quoted_string, $.single_quoted_string),
          repeat1(choice($._unquoted_part, $._immediate_quoted_part))
        )
      ),

    _unquoted_part: ($) =>
      choice(
        token.immediate(prec(1, /[^\s\n\"'\\\$]+/)),
        token.immediate("\\ "),
        // other escaped characters (`C:\\dir`, `a\\"b`)
        token.immediate(/\\[^\s]/),
        $._immediate_expansion,
        // a `$` that starts no expansion (`$(cmd)`)
        token.immediate(/\$[^a-zA-Z_{\s"'\\]/)
      ),

    _immediate_quoted_part: ($) =>
      choice(
        alias($._immediate_double_quoted_string, $.double_quoted_string),
        alias($._immediate_single_quoted_string, $.single_quoted_string)
      ),

    _immediate_double_quoted_string: ($) =>
      seq(
        token.immediate('"'),
        repeat(
          choice(
            token.immediate(prec(1, /[^"\n\\\$]+/)),
            alias($.double_quoted_escape_sequence, $.escape_sequence),
            "\\",
            $._immediate_expansion,
            // a `$` that starts no expansion (`"$(date)"`, `"$$"`)
            token.immediate(/\$[^a-zA-Z_{"\n\\]/)
          )
        ),
        '"'
      ),

    _immediate_single_quoted_string: ($) =>
      seq(
        token.immediate("'"),
        repeat(
          choice(
            token.immediate(prec(1, /[^'\n\\]+/)),
            alias($.single_quoted_escape_sequence, $.escape_sequence),
            "\\",
            // a `\` before the closing quote, as Docker reads `'a\'b''`
            // (the scanner picks it when `\'` cannot be an escape)
            alias($._single_quote_backslash, "\\"),
          )
        ),
        "'"
      ),

    double_quoted_escape_sequence: () => token.immediate(
      choice(
        "\\\\",
        "\\\""
      )
    ),

    single_quoted_escape_sequence: () => token.immediate(
      choice(
        "\\\\",
        "\\'"
      )
    ),

    _non_newline_whitespace: () => token.immediate(/[\t ]+/),

    comment: () => /#.*/,
  },
});
