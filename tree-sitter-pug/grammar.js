// TODO: support `tag(attr='hello' + goodbye)`
// TODO: support multiple levels of function calls in pug js attrs: `tag(attr=true.call(false.toString()))`
//       I think something a bit like:
//         value = ($) => seq(/.*/, optional(seq('(', $.value, ')')))
//       where the content of brackets is another instance of the same node. Does treesitter even support this?
//       The entire node will have to be aliased as $.javascript, this will just make sure no pug is matched too.
// TODO: don't break if there are singular { or # in content
// TODO: support #[p(prop)] nested pug syntax
// TODO: support Angular's weird `let x as first; let y of items` template directive syntax.
//       documentation here: https://angular.io/guide/structural-directives#structural-directive-syntax-reference
//       Currently, it is just parsed as $.javascript, but this is not valid javascript, so parsing is broken,
//       but doesn't break any of the pug syntax tree.
// TODO: rework regexes. There are too many different regexes that all handle different special cases.
module.exports = grammar({
  name: "pug",
  externals: ($) => [
    $._newline,
    $._indent,
    $._dedent,
    // JavaScript expressions, scanned by src/scanner.c (strings, template
    // literals and brackets are skipped over)
    $._attribute_javascript,
    $._argument_javascript,
    $._interpolation_javascript,
    $._pipe_whitespace,
  ],
  rules: {
    source_file: ($) => repeat(
      choice(
        $.conditional,
        $.comment,
        $.script_block,
        $.tag,
        $.doctype,
        $.unbuffered_code,
        $.buffered_code,
        $.unescaped_buffered_code,
        $.case,
        $.pipe,
        $.filter,
        $.block_definition,
        $.block_append,
        $.block_prepend,
        $.extends,
        $.mixin_definition,
        $.mixin_use,
        $.each,
        $.while,
        $.include,
        alias($._html_text, $.pipe),
        alias($._dot_block, $.pipe),
      ),
    ),

    // `.` alone on its line: a text block
    _dot_block: ($) =>
      seq(
        ".",
        $._newline,
        optional(
          seq(
            $._indent,
            alias(
              repeat1(seq(optional($._content_or_javascript), $._newline)),
              $.children
            ),
            $._dedent,
          ),
        ),
      ),

    // A line starting with `<` is literal HTML text (it may have an indented
    // block, as in pug).
    _html_text: ($) =>
      prec.right(
        seq(
          alias(/<[^\n]*/, $.content),
          $._newline,
          optional($.children),
        ),
      ),

    // `doctype html`, `doctype 5`, `doctype html PUBLIC "..."`
    doctype: ($) =>
      seq(
        "doctype",
        alias(/[^\n]+/, $.doctype_name),
      ),
    pipe: ($) =>
      seq(
        "|",
        optional(
          choice(
            $._content_or_javascript,
            // `| ` with only whitespace: the whitespace is the text
            alias($._pipe_whitespace, $.content),
          ),
        ),
        $._newline,
      ),

    include: ($) =>
      seq(
        alias('include', $.keyword),
        optional($.filter),
        alias(/[^\n]+/, $.filename),
      ),

    while: ($) =>
      seq(
        alias('while', $.keyword),
        $.iteration_iterator,
        $._newline,
        $.children,
      ),

    _each_js: ($) =>
      alias(/[\w$]+|\[[^\]\n]*\]/, $.javascript),

    iteration_variable: ($) =>
      seq(
        $._each_js,
        optional(
          seq(
            ',',
            $._each_js,
          ),
        ),
      ),

    iteration_iterator: ($) =>
      alias(/[^\n]+/, $.javascript),

    _each_else: ($) =>
      seq(
        alias('else', $.keyword),
        $._newline,
        $.children,
      ),

    each: ($) =>
      prec.right(
        seq(
          alias(choice('each', 'for'), $.keyword),
          $.iteration_variable,
          alias(choice('in', 'of'), $.keyword),
          $.iteration_iterator,
          $._newline,
          $.children,
          alias(
            optional(
              $._each_else
            ),
            $.else
          ),
        ),
      ),

    mixin_use: ($) =>
      seq(
        '+',
        choice(
          alias($.tag_name, $.mixin_name),
          alias($._interpolated_name, $.mixin_name),
        ),
        choice(
          seq(
            '(',
            optional(
              seq(
                repeat(
                  seq(
                    alias($._mixin_argument, $.attribute),
                    ',',
                  )
                ),
                alias($._mixin_argument, $.attribute),
                optional(','),
              )
            ),
            ')',
            // then classes, ids and attributes, as on a tag
            repeat(
              choice(
                $.id,
                $.class,
                $.attributes,
                alias($._and_attributes, $.attributes),
              ),
            ),
          ),
          optional(
            seq(
              choice(
                $.id,
                $.class,
                alias($._and_attributes, $.attributes),
              ),
              repeat(
                choice(
                  $.id,
                  $.class,
                  $.attributes,
                  alias($._and_attributes, $.attributes),
                ),
              ),
            ),
          ),
        ),
        $._tag_tail,
      ),
    _mixin_argument: ($) =>
      choice(
        $._string_attribute_value,
        alias($._argument_javascript, $.javascript),
      ),
    mixin_definition: ($) =>
      seq(
        alias('mixin', $.keyword),
        alias($.tag_name, $.mixin_name),
        optional($.mixin_attributes),
        $._newline,
        $.children,
      ),
    _mixin_parameter_with_default: ($) =>
      seq(
        alias($._mixin_parameter, $.attribute_name),
        optional(seq('=', alias(/[^,)\n]+/, $.javascript))),
      ),
    // `name`, or a rest parameter `...name`
    _mixin_parameter: () => /(\.\.\.)?[\w$]+/,
    mixin_attributes: ($) =>
      seq(
        '(',
        optional(
          seq(
            repeat(
              seq(
                $._mixin_parameter_with_default,
                ',',
              )
            ),
            $._mixin_parameter_with_default,
          )
        ),
        ')',
      ),

    _block_content: ($) =>
      prec.left(
        seq(
          alias($.tag_name, $.block_name),
          optional(
            seq(
              $._newline,
              optional($.children),
            )
          ),
        ),
      ),
    block_definition: ($) =>
      seq(
        alias('block', $.keyword),
        // a bare `block` inside a mixin stands for the block passed to it
        choice($._block_content, $._newline),
      ),
    block_append: ($) =>
      seq(
        alias(optional('block'), $.keyword),
        alias('append', $.keyword),
        $._block_content,
      ),
    block_prepend: ($) =>
      seq(
        alias(optional('block'), $.keyword),
        alias('prepend', $.keyword),
        $._block_content,
      ),
    extends: ($) =>
      seq(
        alias('extends', $.keyword),
        alias(/[^\n]+/, $.filename),
      ),

    filter: ($) =>
      prec.right(
        seq(
          ':',
          $.filter_name,
          optional($.attributes),
          optional(
            alias($.filter_content, $.content),
          ),
      ),
    ),
    filter_name: () => /[\w-]+/,
    filter_content: ($) =>
      choice(
        $.filter,
        seq(
          /( |\t)+/,
          /[^\n]*/,
        ),
        seq(
          $._newline,
          // an empty filter (`:cdata` with no block) has no indented lines
          optional(
            seq(
              $._indent,
              repeat(
                seq(
                  /[^\n]+/,
                  $._newline,
                ),
              ),
              $._dedent,
            ),
          ),
        )
      ),

    conditional: ($) =>
      seq(
        choice(
          seq(
            alias(
              choice(
                'unless',
                'if',
                'else if',
              ),
              $.keyword,
            ),
            alias($._un_delimited_javascript, $.javascript),
          ),
          alias('else', $.keyword),
        ),
        $._newline,
        optional($.children),
      ),
    case: ($) =>
      prec.right(
        seq(
          alias('case', $.keyword),
          alias($._un_delimited_javascript_line, $.javascript),
          $._newline,
          $._indent,
          repeat1(
            choice($.when, $.comment),
          ),
          optional($._dedent),
        ),
      ),
    _when_content: ($) =>
      seq(
        choice(
          // Where the content is on the next line
          seq(
            $._newline,
            $.children,
          ),
          // Where the content follows a : on the same line
          seq(
            ':',
            alias($._dummy_tag, $.children),
          ),
        ),
      ),
    _dummy_tag: ($) =>
      choice(
        $.tag,
        $.pipe,
        $.mixin_use,
        $.buffered_code,
        $.unescaped_buffered_code,
      ),
    _when_keyword: ($) =>
      choice(
        seq(
          alias('when', $.keyword),
          // `when`s don't work with properly with objects, so removing : from regex is fine.
          alias(/([^:\n'"{]|'([^'\\\n]|\\.)*'|"([^"\\\n]|\\.)*"|\{[^}\n]*\})+/, $.javascript),
        ),
        alias('default', $.keyword),
      ),
    when: ($) =>
      prec.left(
        seq(
          $._when_keyword,
          choice(
            $._when_content,
            // There are newlines between each when case, but not the last when
            $._newline,
          ),
        ),
      ),
    unescaped_buffered_code: ($) =>
      seq(
        '!=',
        $._single_line_buf_code,
      ),
    buffered_code: ($) =>
      seq(
        '=',
        $._single_line_buf_code,
      ),
    script_block: ($) =>
      seq(
        alias(/script\.[ \t]*\r?\n/, 'script.'),
        $._indent,
        alias(
          repeat1(
            seq(
              optional(/[^\n]+/),
              $._newline,
            )
          ),
          $.javascript
        ),
        $._dedent,
      ),
    tag: ($) =>
      seq(
        choice(
          $.tag_name,
          $.id,
          $.class,
          alias($._interpolated_name, $.tag_name),
        ),
        // classes, ids, attribute lists and `&attributes(...)` in any order
        // (`a.btn(href='#').big&attributes(attrs)`)
        repeat(
          choice(
            $.id,
            $.class,
            $.attributes,
            alias($._and_attributes, $.attributes),
          ),
        ),
        optional(alias('/', $.self_close_slash)),
        $._tag_tail,
      ),

    // What follows a tag (or a mixin call): block expansion `: tag`, a text
    // block `.`, buffered code `= expr`, or inline text and an indented block.
    _tag_tail: ($) =>
      choice(
        seq(":", choice($.tag, alias($._html_text, $.pipe))),
        $._content_after_dot,
        seq(
          optional(
            seq(
              $._newline,
              $._indent,
            ),
          ),
          choice($.buffered_code, $.unescaped_buffered_code),
        ),
        seq(
          optional(seq(" ", optional($._content_or_javascript))),
          $._newline,
          optional($.children)
        )
      ),
    _content_after_dot: ($) =>
      prec(1, seq(
        optional(
          seq(
            $._newline,
            $._indent,
          )
        ),
        ".",
        $._newline,
        optional(
          seq(
            $._indent,
            alias(
              repeat1(seq(optional($._content_or_javascript), $._newline)),
              $.children
            ),
            $._dedent,
          ),
        ),
      )),

    // `&attributes(object)`: attributes taken from an object
    _and_attributes: ($) =>
      seq(
        '&attributes',
        '(',
        alias($._argument_javascript, $.javascript),
        ')',
      ),

    attributes: ($) =>
      seq(
        "(",
        repeat(choice($.attribute, ",")),
        ")"
      ),
    attribute: ($) =>
      choice(
        $._attribute,
        $._angular_attribute,
      ),
    _ternary_attribute_value: ($) =>
      seq(
        alias(
          token(
            seq(
              /[^'"`{\[][^?]+?/,
              '?',
              /[^)?]+?/,
              choice(
                /[^ )]*?/,
                choice(
                  /'(?:[^'\\]|\\.)*'/,
                  /"(?:[^"\\]|\\.)*"/,
                  /`(?:[^`\\]|\\.)*`/,
                ),
              ),
            )
          ),
          $.javascript
        ),
      ),
    _string_attribute_value: ($) =>
      $.quoted_attribute_value,
    _variable_attribute_value: ($) =>
      seq(
        alias(
          // No function calls, nor spaces allowed in javascript attributes
          /[^'"`{\[][^ ,()]+(\([^)]*?\))?/,
          $.javascript
        ),
      ),
    _object_attribute_value: ($) =>
      seq(
        alias(
          token(
            seq(
              "{",
              /([^\[\]()]*?(, ?)?)*?/,
              "}",
            ),
          ),
          $.javascript,
        ),
      ),
    _template_attribute_value: ($) =>
      seq(
        alias(
          token(
            seq(
              "`",
              /(?:[^`\\]|\\.)*/,
              "`",
            ),
          ),
          $.javascript,
        ),
      ),
    _array_attribute_value: ($) =>
      seq(
        alias(
          token(
            seq(
              "[",
              /[^\[\]()]*?/,
              "]",
            ),
          ),
          $.javascript,
        ),
      ),
      // A quoted string, or any other JavaScript expression (scanned by
      // src/scanner.c: `'/u/' + id`, `{a: 1}`, `cond ? 'a' : 'b'`, `f(x)`)
      _pug_attributes: ($) =>
        choice(
          $._string_attribute_value,
          alias($._attribute_javascript, $.javascript),
        ),
    _attribute: ($) =>
      seq(
        $.attribute_name,
        optional(repeat1(seq(".", alias(/[\w@\-:]+/, $.attribute_modifier)))),
        optional(
          seq(
            // `!=`: the value is not escaped
            choice('=', '!='),
            $._pug_attributes
          )
        ),
      ),
    _angular_attribute: ($) =>
      seq(
        alias($.angular_attribute_name, $.attribute_name),
        optional(seq("=", $.quoted_javascript))
      ),

    children: ($) => prec.right(
      seq(
        $._indent,
        repeat1($._children_choice),
        optional($._dedent),
      ),
    ),
    // TODO: add all other types of element in here too
    _children_choice: ($) =>
      prec(1,
        choice(
          $.buffered_code,
          $.case,
          $.comment,
          $.conditional,
          $.doctype,
          $.pipe,
          $.script_block,
          $.tag,
          $.unbuffered_code,
          $.unescaped_buffered_code,
          $.filter,
          $.block_definition,
          $.block_append,
          $.block_prepend,
          $.extends,
          $.each,
          $.while,
          $.include,
          $.mixin_definition,
          $.mixin_use,
          alias($._html_text, $.pipe),
          alias($._dot_block, $.pipe),
          $._newline,
        ),
      ),

    comment: ($) => $._comment,
    // `//` or `//-`, the rest of the line, and an optional indented block (a
    // comment may also be empty, or start on the next line)
    _comment: ($) =>
      prec.left(
        seq(
          choice("//", "//-"),
          optional($._comment_content),
          $._newline,
          optional(
            seq(
              $._indent,
              repeat1(
                seq(
                  optional($._comment_content),
                  $._newline,
                ),
              ),
              $._dedent,
            ),
          ),
        ),
      ),

    tag_name: () => /\w(?:[-\w]*\w)?/,
    class: () => /\.[_a-z0-9\-]*[_a-zA-Z][_a-zA-Z0-9\-]*/i,
    id: () => /#[\w-]+/,

    angular_attribute_name: () =>
      choice(
        /\[[\w@\-:\.]+\]/, // [input]
        /\([\w@\-:\.]+\)/, // (output)
        /\[\([\w@\-:\.]+\)\]/, // [(both)]
        /\*[\w@\-:\.]+/, // *directive
      ),
    // also quoted names (`"data-x"="1"`) and spread (`...attrs`)
    attribute_name: () => /#?[\w@\-:]+|"[^"\n]*"|'[^'\n]*'|\.\.\.[\w$.]+/,

    quoted_javascript: ($) =>
      choice(
        seq("'", optional(alias(/(?:[^'\\]|\\.)+/, $.javascript)), "'"),
        seq('"', optional(alias(/(?:[^"\\]|\\.)+/, $.javascript)), '"'),
      ),
    quoted_attribute_value: ($) =>
      choice(
        seq("'", optional(alias(/(?:[^'\\]|\\.)+/, $.attribute_value)), "'"),
        seq('"', optional(alias(/(?:[^"\\]|\\.)+/, $.attribute_value)), '"'),
      ),

    content: () =>
      prec.right(
        repeat1(
          choice(
            /([^\n{#\\]|\\[^#!\n])+/,
            '#',
            '{',
            // `\#[`, `\#{`: an escaped interpolation is text
            /\\[#!]?[\[{]?/,
          ),
        ),
      ),
    _comment_content: () => /[^\n]+/,
    _content_or_javascript: ($) =>
      repeat1(
        choice(
          seq(
            choice("#{", "!{"),
            alias($._interpolation_javascript, $.javascript),
            "}"
          ),
          seq(
            "#[",
            $._interpolation,
            "]"
          ),
          seq(
            "{{",
            alias($._interpolation_javascript, $.javascript),
            "}}"
          ),
          $.content
        ),
      ),

    // `#{expr}` as a tag or mixin name
    _interpolated_name: ($) =>
      seq('#{', alias($._interpolation_javascript, $.javascript), '}'),

    // `#[...]` inside text: a tag (`#[a(href='#') link]`, `#[strong= expr]`),
    // a mixin call, piped text or a filter
    _interpolation: ($) =>
      choice(
        alias($._interpolated_tag, $.tag),
        alias($._interpolated_mixin, $.mixin_use),
        alias($._interpolated_pipe, $.pipe),
        alias($._interpolated_filter, $.filter),
        alias($._interpolated_unbuffered_code, $.unbuffered_code),
      ),
    _interpolated_unbuffered_code: ($) =>
      seq('-', alias($._interpolated_code, $.javascript)),
    _interpolated_tag: ($) =>
      seq(
        choice($.tag_name, $.id, $.class),
        repeat(
          choice(
            $.id,
            $.class,
            $.attributes,
            alias($._and_attributes, $.attributes),
          ),
        ),
        optional($._interpolated_body),
      ),
    _interpolated_mixin: ($) =>
      seq(
        '+',
        alias($.tag_name, $.mixin_name),
        optional(
          seq(
            '(',
            repeat(choice(alias($._mixin_argument, $.attribute), ',')),
            ')',
            repeat(
              choice(
                $.id,
                $.class,
                $.attributes,
                alias($._and_attributes, $.attributes),
              ),
            ),
          ),
        ),
        optional($._interpolated_body),
      ),
    _interpolated_pipe: ($) => seq('|', optional($._interpolated_text)),
    _interpolated_filter: ($) =>
      seq(
        ':',
        $.filter_name,
        optional($.attributes),
        optional(alias($._interpolated_text, $.content)),
      ),
    _interpolated_body: ($) =>
      choice(
        seq(" ", optional($._interpolated_text)),
        alias($._interpolated_buffered_code, $.buffered_code),
        alias($._interpolated_unescaped_buffered_code, $.unescaped_buffered_code),
      ),
    _interpolated_buffered_code: ($) =>
      seq('=', alias($._interpolated_code, $.javascript)),
    _interpolated_unescaped_buffered_code: ($) =>
      seq('!=', alias($._interpolated_code, $.javascript)),
    // code up to the `]` (strings may contain brackets)
    _interpolated_code: () =>
      /([^\]\n'"`]|'([^'\\\n]|\\.)*'|"([^"\\\n]|\\.)*"|`[^`]*`)+/,
    _interpolated_text: ($) =>
      repeat1(
        choice(
          seq(
            choice("#{", "!{"),
            alias($._interpolation_javascript, $.javascript),
            "}"
          ),
          seq("#[", $._interpolation, "]"),
          alias($._interpolated_tag_text, $.content),
        ),
      ),
    _interpolated_tag_text: () => /([^\n\]#!{]|#[^\[{\n]|![^{\n]|\{)+/,

    // TODO: can _delimited_javascript and _un_delimited_javascript be merged?
    _delimited_javascript: () => /[^\n}]+/,
    // I only want this node to be exposed sometimes
    _un_delimited_javascript: ($) => $._un_delimited_javascript_line,
    _un_delimited_javascript_line: ($) => /(.)+?/,
    // the lines of an indented code block (`-` alone, then the code), up to
    // the end of the block
    _un_delimited_javascript_multiline: ($) =>
      prec.right(
        seq(
          $._un_delimited_javascript_line,
          repeat(choice($._un_delimited_javascript_line, $._newline)),
        ),
      ),
    _single_line_buf_code: ($) =>
      prec.left(
        seq(
          alias($._un_delimited_javascript, $.javascript),
          choice(
            seq(
              $._newline,
              $._indent,
              repeat1($._children_choice),
              $._dedent,
            ),
            $._newline,
          ),
        ),
      ),
    _multi_line_buf_code: ($) =>
      alias(seq(
        $._un_delimited_javascript_multiline,
      ), $.javascript),
    unbuffered_code: ($) =>
      prec.right(
        seq(
          '-',
          token.immediate(/( |\t)*/),
          choice(
            seq(
              $._single_line_buf_code,
            ),
            seq(
              $._newline,
              $._indent,
              $._multi_line_buf_code,
              $._dedent,
            ),
          ),
        )
      )
  },
});
