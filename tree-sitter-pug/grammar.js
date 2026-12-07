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
// The text of a line. A CR is never part of it: pug reads `\r\n` (and `\r`) as
// a line break.
const LINE = /[^\r\n]+/;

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
    // The empty code of a `-` alone on its line with no code block below it
    // (zero width).
    $._empty_javascript,
    // A destructuring parameter of a mixin: `mixin card({title, body})`.
    $._parameter_pattern,
    // `{{` of a `{{ … }}` interpolation (Vue, Angular): only where `}}` closes
    // it on the same line, otherwise it is text, as pug reads it.
    $._mustache_start,
    // The default value of a mixin parameter: `x = {a: 1, b: 2}`.
    $._parameter_default,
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
        $.yield,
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
          alias(/<[^\r\n]*/, $.content),
          $._newline,
          optional($.children),
        ),
      ),

    // `doctype html`, `doctype 5`, `doctype html PUBLIC "..."`; `doctype` alone
    // is the html doctype. The name is on the same line.
    doctype: ($) =>
      seq(
        "doctype",
        optional(alias(/[^\s]([^\r\n]*[^\s])?/, $.doctype_name)),
        $._newline,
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
      prec.right(
        seq(
          alias('include', $.keyword),
          optional($.filter),
          alias(LINE, $.filename),
          // The block below an include goes where the included file has
          // `yield` (or at its end).
          optional(seq($._newline, optional($.children))),
        ),
      ),

    // Where the block given to an include goes, in the included file.
    yield: ($) => alias('yield', $.keyword),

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
      alias(LINE, $.javascript),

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
          alias($._name, $.mixin_name),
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
        alias($._name, $.mixin_name),
        optional($.mixin_attributes),
        $._newline,
        $.children,
      ),
    _mixin_parameter_with_default: ($) =>
      choice(
        seq(
          alias($._mixin_parameter, $.attribute_name),
          // A JavaScript default: `x = {a: 1, b: 2}`, `label = 'a, b'`.
          optional(seq('=', alias($._parameter_default, $.javascript))),
        ),
        // `{title, body}`, `[first, second] = []`
        alias($._parameter_pattern, $.javascript),
      ),
    // `name`, or a rest parameter `...name`
    _mixin_parameter: () => /(\.\.\.)?([\w$]|[^\x00-\x7F])+/,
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

    // The line break and the indented block below belong to the block (a line
    // break is also a statement of its own in a block of children).
    _block_content: ($) =>
      prec.right(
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
        // `extend` is pug's other spelling.
        alias(choice('extends', 'extend'), $.keyword),
        alias(LINE, $.filename),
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
          /[^\r\n]*/,
        ),
        seq(
          $._newline,
          // an empty filter (`:cdata` with no block) has no indented lines
          optional(
            seq(
              $._indent,
              repeat(
                seq(
                  LINE,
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
          alias(/([^:\r\n'"{]|'([^'\\\n]|\\.)*'|"([^"\\\n]|\\.)*"|\{[^}\n]*\})+/, $.javascript),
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
    _tag_buffered_code: ($) =>
      seq('=', alias($._un_delimited_javascript, $.javascript), $._newline),
    _tag_unescaped_buffered_code: ($) =>
      seq('!=', alias($._un_delimited_javascript, $.javascript), $._newline),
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
        // Block expansion.
        seq(":", $._block_expansion),
        $._content_after_dot,
        // `= expr` after a tag: the indented block below belongs to the tag,
        // not to its code (as pug-parser reads it).
        seq(
          choice(
            alias($._tag_buffered_code, $.buffered_code),
            alias($._tag_unescaped_buffered_code, $.unescaped_buffered_code),
          ),
          optional($.children),
        ),
        seq(
          optional(seq(" ", optional($._content_or_javascript))),
          $._newline,
          optional($.children)
        )
      ),
    // What follows `tag:` (block expansion). pug-parser reads any statement
    // there; these are taken: `li: a Home`, `ul: each x in xs`, `li: +item(x)`,
    // `div: if ok`, `a: block extra`, `p: = x`, `p: include:code a.js`,
    // `script: :minify`, `div: yield`.
    _block_expansion: ($) =>
      choice(
        $.tag,
        alias($._html_text, $.pipe),
        $.pipe,
        $.mixin_use,
        $.each,
        $.conditional,
        $.block_definition,
        $.buffered_code,
        $.unescaped_buffered_code,
        $.include,
        $.filter,
        $.yield,
      ),
    _content_after_dot: ($) =>
      prec(1, seq(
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
        optional(seq("=", choice(
          $.quoted_javascript,
          // a template literal or any other expression: `[href]=`/u/${id}``
          alias($._attribute_javascript, $.javascript),
        ))),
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
          $.yield,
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

    // `fb:user:role`: a name may hold `:` (block expansion is `: ` with a
    // blank). What follows the first `:` is a token of its own, so that a
    // keyword keeps its `:filter` (`include:markdown file.md`).
    tag_name: ($) => seq($._name, optional($._name_namespace)),
    // A tag or mixin name (pug's mixin names have no `:`).
    _name: () => /\w(?:[-\w]*\w)?/,
    _name_namespace: () => token.immediate(/(:\w(?:[-\w]*\w)?)+/),

    class: () => /\.[_a-z0-9\-]*[_a-zA-Z][_a-zA-Z0-9\-]*/i,
    id: () => /#[\w-]+/,

    angular_attribute_name: () =>
      choice(
        /\[[\w@\-:\.]+\]/, // [input]
        /\([\w@\-:\.]+\)/, // (output)
        /\[\([\w@\-:\.]+\)\]/, // [(both)]
        /\*[\w@\-:\.]+/, // *directive
      ),
    // also quoted names (`"data-x"="1"`), spread (`...attrs`) and names with
    // letters beyond ASCII (`déjà="1"`)
    attribute_name: () => /#?([\w@\-:]|[^\x00-\x7F])+|"[^"\n]*"|'[^'\n]*'|\.\.\.[\w$.]+/,

    quoted_javascript: ($) =>
      choice(
        seq("'", optional(alias(/(?:[^'\\]|\\(?:.|\r?\n))+/, $.javascript)), "'"),
        seq('"', optional(alias(/(?:[^"\\]|\\(?:.|\r?\n))+/, $.javascript)), '"'),
      ),
    quoted_attribute_value: ($) =>
      choice(
        // A backslash before a line break continues the string (JavaScript).
        seq("'", optional(alias(/(?:[^'\\]|\\(?:.|\r?\n))+/, $.attribute_value)), "'"),
        seq('"', optional(alias(/(?:[^"\\]|\\(?:.|\r?\n))+/, $.attribute_value)), '"'),
      ),

    content: () =>
      prec.right(
        repeat1(
          choice(
            // A backslash escapes the `#[`, `#{` or `!{` right after it, even
            // after another backslash (`\\#[b]` is text, as pug reads it).
            /([^\r\n{#\\]|\\[^#!\\\r\n])+/,
            '#',
            '{',
            // `\#[`, `\#{`: an escaped interpolation is text
            /\\[#!]?[\[{]?/,
          ),
        ),
      ),
    _comment_content: () => LINE,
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
            alias($._mustache_start, "{{"),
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
        // `#[= expr]`, `#[!= expr]`: code alone.
        alias($._interpolated_buffered_code, $.buffered_code),
        alias($._interpolated_unescaped_buffered_code, $.unescaped_buffered_code),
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
        alias($._name, $.mixin_name),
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
        // Block expansion: `#[li: a(href='#') Home]`.
        seq(":", alias($._interpolated_tag, $.tag)),
        alias($._interpolated_buffered_code, $.buffered_code),
        alias($._interpolated_unescaped_buffered_code, $.unescaped_buffered_code),
      ),
    _interpolated_buffered_code: ($) =>
      seq('=', alias($._interpolated_code, $.javascript)),
    _interpolated_unescaped_buffered_code: ($) =>
      seq('!=', alias($._interpolated_code, $.javascript)),
    // code up to the `]` (strings may contain brackets)
    _interpolated_code: () =>
      /([^\]\r\n'"`]|'([^'\\\n]|\\.)*'|"([^"\\\n]|\\.)*"|`[^`]*`)+/,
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
    // The text of a tag interpolation, up to its `]`: a `#` or `!` that starts
    // no interpolation is text, also right before the `]` (`#[q ¡Hola!]`).
    _interpolated_tag_text: () =>
      prec.right(repeat1(choice(
        /([^\r\n\]#!{]|#[^\[{\]\r\n]|![^{\]\r\n]|\{)+/,
        '#',
        '!',
      ))),

    // TODO: can _delimited_javascript and _un_delimited_javascript be merged?
    _delimited_javascript: () => /[^\n}]+/,
    // I only want this node to be exposed sometimes
    _un_delimited_javascript: ($) => $._un_delimited_javascript_line,
    _un_delimited_javascript_line: ($) => LINE,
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
              choice(
                seq(
                  $._indent,
                  $._multi_line_buf_code,
                  $._dedent,
                ),
                // `-` alone with no code block below: empty code.
                alias($._empty_javascript, $.javascript),
              ),
            ),
          ),
        )
      )
  },
});
