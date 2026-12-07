/* eslint-disable camelcase */
/* eslint-disable-next-line spaced-comment */

// A file name of Jekyll's `include`: any sequence of non-whitespace characters
// that does not contain "{{", "{%", "%}", "-%}" or a comma, nor starts with a
// quote (`{% include a.html%}` ends at `%}`).
const INCLUDE_PATH =
  /(\{[^{%\s]|[^{\s,'"%-]|%[^}\s{,]|-[^%\s{,])([^{\s,%-]|%[^}\s{,]|-[^%\s{,])*(\{[^{%\s]([^{\s,%-]|%[^}\s{,]|-[^%\s{,])*)*/;

// The end of a line of `{% liquid %}`.
const NEWLINE = /(\r\n|\r|\n)/;

module.exports = grammar({
  name: 'liquid',

  word: ($) => $.identifier,

  conflicts: ($) => [
    [$.else_clause],
    [$.elsif_clause],
    [$.when_clause],
    [$._case_conditions],
    [$._literal, $._bracket_property],
    [$._array_element, $._bracket_property],
    [$.custom_unpaired_statement, $._expression],
  ],

  externals: ($) => [
    $._inline_comment_content,
    $._paired_comment_content,
    $._paired_comment_content_liq,
    $.raw_content,
    $.front_matter,
    $.doc_content,
    $.doc_param_name,
    $.doc_example_content,

    // check if scanner is in error recovery mode
    // Fork change (fork.14): hidden (`_error_sentinel`); only the scanner sees
    // it, no rule uses it, so node-types has no entry.
    $._error_sentinel,

    // fork.20: the raw bodies of `schema`, `javascript` and `stylesheet`
    $.json_content,
    $.js_content,
    $.stylesheet_content,
  ],

  // fork: the keywords that close an `else` / `elsif` / `when` block may not
  // name a custom tag. Without this, `{% endif %}` (or `else`, `elsif`, `when`,
  // `endunless`, `endfor`, `endcase`) was also read as a custom tag inside the
  // block it closes; that alternative parse never failed before the end of the
  // input, so parse versions piled up and memory and time grew quadratically
  // with the number of such blocks. (Liquid itself rejects these words as tag
  // names.) The first set is the global one: it reserves nothing.
  reserved: {
    global: (_) => [],
    tag_name: (_) => [
      'else', 'elsif', 'when', 'endif', 'endunless', 'endfor', 'endcase',
    ],
  },

  precedences: (_) => [
    [
      'binary_exp',
      'binary_times',
      'binary_plus',
      'binary_in',
      'binary_compare',
      'binary_relation',
      // fork.20: `not` binds less than a comparison, more than `and` / `or`
      // (LiquidJS)
      'unary_not',
      'clause_connective',
      'contains',
    ],
  ],

  rules: {
    program: ($) => seq(optional($.front_matter), repeat($._node)),

    _node: ($) => choice($._statement, $.template_content, $.comment, $.doc),

    // fork.20: a text run starts with a character that is not whitespace, and
    // a `{` that opens no tag is a token of its own. Whitespace is then always
    // an extra: before a tag it is skipped, not read into the tag's `{%` or
    // `{{` (the one text regex `[^{]+|\{[^{%]` could still be extended with
    // the `{` of the tag, so the tag token started at the whitespace); between
    // tags and at the end of the input it is not a `template_content` (as in
    // tree-sitter-html). Whitespace that a token could start was also an
    // extra, so an incremental reparse could keep it as an extra where a
    // fresh parse made it text (`tree-sitter fuzz`).
    template_content: (_) =>
      prec.right(repeat1(choice(/[^{\s][^{]*/, /\{[^{%]/, '{%%', '{{{'))),

    _statement: ($) =>
      choice(
        $._tagged_unpaired_statement,
        $._tagged_paired_statment,
        $._output_statement,
      ),

    // fork.20: the last statement may end on the line of `%}` (`{% liquid
    // assign a = 1 %}`), as Liquid reads the lines of the tag
    liquid_tag: ($) =>
      seq('liquid', repeat($._liquid_line), optional($._liquid_statement)),

    // A line of `{% liquid %}`: a statement or a comment, also inside the
    // blocks of its `if`, `for`, `case`... (fork.20).
    _liquid_line: ($) =>
      choice($._liquid_node, alias($.comment_liq, $.comment)),

    _liquid_node: ($) => seq($._liquid_statement, NEWLINE),

    _liquid_statement: ($) =>
      choice(
        $._expression,
        $._untagged_unpaired_statement,
        $._untagged_paired_statement,
      ),

    _tagged_unpaired_statement: ($) =>
      tag(choice($._untagged_unpaired_statement, $.liquid_tag)),

    _output_statement: ($) => output($._expression),

    _untagged_unpaired_statement: ($) =>
      choice(
        $.assignment_statement,
        $.render_statement,
        $.include_statement,
        $.link_statement,
        $.section_statement,
        $.sections_statement,
        $.echo_statement,
        $.increment_statement,
        $.decrement_statement,
        $.layout_statement,
        $.cycle_statement,
        $.break_statement,
        $.continue_statement,
        $.custom_unpaired_statement,
      ),

    _tagged_paired_statment: ($) =>
      choice(
        $.if_statement,
        $.unless_statement,
        $.case_statement,
        $.for_loop_statement,
        $.capture_statement,
        $.tablerow_statement,
        $.form_statement,
        $.paginate_statement,
        $.schema_statement,
        $.raw_statement,
        $.style_statement,
        $.stylesheet_statement,
        $.javascript_statement,
      ),

    _untagged_paired_statement: ($) =>
      choice(
        alias($._if_liq, $.if_statement),
        alias($._unless_liq, $.unless_statement),
        alias($._case_liq, $.case_statement),
        alias($._for_loop_liq, $.for_loop_statement),
        alias($._capture_liq, $.capture_statement),
        alias($._tablerow_liq, $.tablerow_statement),
        alias($._form_liq, $.form_statement),
        alias($._paginate_liq, $.paginate_statement),
      ),

    _expression: ($) =>
      choice(
        $._literal,
        $.filter,
        $.identifier,
        $.predicate,
        $.unary_predicate,
        $.access,
        output($._expression),
      ),

    // //////////////
    // Primitives //
    // //////////////

    // fork.20: a name may start with `_` (`_workspace`), as in Liquid; a `-`
    // in it is followed by a name character, so the `-` of `-}}` and `-%}`
    // is not read into the name (`{{-obj-}}`).
    identifier: (_) => /[a-zA-Z_][0-9a-zA-Z_?]*(-+[0-9a-zA-Z_?]+)*/,

    // fork.20: a range is a value wherever an expression is (`{% assign
    // products = (1..4) %}`), not only in `for`
    _literal: ($) => choice($.string, $.number, $.boolean, $.range),

    string: (_) => choice(seq('\'', /[^']*/, '\''), seq('"', /[^"]*/, '"')),

    // fork.20: Liquid's numbers (`-?\d+(\.\d+)?`): no leading `.`, so the
    // `.17` of `PID.17` is a property, not a number
    number: (_) => /-?\d+(\.\d+)?/,

    boolean: (_) => choice('true', 'false'),

    predicate: ($) =>
      choice(
        ...[
          ['+', 'binary_plus'],
          ['-', 'binary_plus'],
          ['*', 'binary_times'],
          ['/', 'binary_times'],
          ['%', 'binary_times'],
          ['^', 'binary_exp'],
          ['==', 'binary_relation'],
          ['<', 'binary_relation'],
          ['<=', 'binary_relation'],
          ['!=', 'binary_relation'],
          // fork.20: Liquid's other spelling of `!=`
          ['<>', 'binary_relation'],
          ['>=', 'binary_relation'],
          ['>', 'binary_relation'],
          ['and', 'clause_connective'],
          ['or', 'clause_connective'],
          // `||` / `&&`: not Liquid operators, but Ruby Liquid's default (lax)
          // parser accepts them, and templates written for it use them.
          ['||', 'clause_connective'],
          ['&&', 'clause_connective'],
          ['contains', 'contains'],
        ].map(([operator, precedence]) =>
          prec.left(
            precedence,
            seq(
              field('left', $._expression),
              field('operator', operator),
              field('right', $._expression),
            ),
          ),
        ),
      ),

    // fork.20: LiquidJS's `not` (`{% if not user.active %}`)
    unary_predicate: ($) =>
      prec.left(
        'unary_not',
        seq(field('operator', 'not'), field('argument', $._expression)),
      ),

    // ///////////////////////
    // Unpaired Statements //
    // ///////////////////////

    break_statement: (_) => 'break',

    continue_statement: (_) => 'continue',

    echo_statement: ($) => seq('echo', $._expression),

    section_statement: ($) => seq('section', $.string),

    sections_statement: ($) => seq('sections', $.string),

    increment_statement: ($) => seq('increment', $.identifier),

    decrement_statement: ($) => seq('decrement', $.identifier),

    // fork.20: the name may be a variable (`{% layout settings.customer_layout
    // %}`, a theme setting in Shopify's older themes)
    layout_statement: ($) =>
      seq('layout', choice($.string, 'none', $.identifier, $.access)),

    // fork.20: the markup of a tag of another platform (Shopify's
    // `content_for`, Jekyll's `include_cached`, Fluid's `partial`) is values
    // and `key: value` / `key=value` arguments, separated by spaces or commas.
    custom_unpaired_statement: ($) =>
      seq(
        reserved('tag_name', alias($.identifier, 'custom_keyword')),
        repeat(
          choice(
            $._expression,
            $.argument,
            alias($._array_argument, $.argument),
            $._include_param,
            ',',
            $._custom_markup,
          ),
        ),
      ),

    // fork.20: an `@` word (`@path` in jekyll-assets' `{% asset logo.png
    // @path %}`): Liquid gives a tag its markup as text, and no Liquid token
    // starts with `@`
    _custom_markup: (_) => /@[^\s,'"{}%]*/,

    // Shopify's `block` takes a list of values (`items: ['a', 'b']`)
    // (`key: [a]` is this array, not the lookup `[a]`)
    _array_argument: ($) =>
      prec.dynamic(
        1,
        seq(field('key', $.identifier), ':', field('value', $.array)),
      ),

    assignment_statement: ($) =>
      seq(
        'assign',
        // fork.20: Liquid reads the name with dots and brackets (`{% assign
        // page.metafield.count = 0 %}` sets the variable of that name)
        field('variable_name', choice($.identifier, $.access)),
        '=',
        field('value', $._expression),
      ),

    cycle_statement: ($) =>
      seq(
        'cycle',
        optional(field('group_name', seq($.string, ':'))),
        field(
          'group_item',
          seq(
            choice($.number, $.string, $.access, $.identifier),
            repeat(
              seq(',', choice($.number, $.string, $.access, $.identifier)),
            ),
          ),
        ),
      ),

    include_statement: ($) =>
      seq(
        choice('include', 'include_relative'),
        $._path,
        // fork.20: Liquid's arguments, or Jekyll's `key=value` parameters
        optional(choice($._partial_arguments, repeat1($._include_param))),
      ),

    // fork.20: Jekyll's links to a page or a post (`{% link _posts/a.md %}`,
    // `{% post_url 2010-07-21-hello %}`), the name written as for `include`
    link_statement: ($) => seq(choice('link', 'post_url'), $._path),

    // the name of an included file or a linked page: a string, or (fork.20)
    // pieces of text and `{{ }}` with no space between them
    // (`{% include analytics/{{ provider }}.html %}`)
    _path: ($) =>
      choice(
        $.string,
        seq(
          choice(output($._expression), alias(INCLUDE_PATH, $.string)),
          repeat(
            choice(
              seq(
                choice(token.immediate('{{'), token.immediate('{{-')),
                $._expression,
                choice('}}', '-}}'),
              ),
              alias(token.immediate(INCLUDE_PATH), $.string),
            ),
          ),
        ),
      ),

    // `name=value`; Jekyll also allows spaces around `=` (`paths = list`)
    // fork.20: a quoted value may hold `\"` (Jekyll's own string syntax; only
    // a string with such an escape is read this way, so a plain one may take
    // filters: `{% graphql r = 'q' | dig: 'a' %}`), and the name may be a
    // lookup (platformOS's `{% hash_assign object['valid'] = true %}`)
    _include_param: ($) =>
      seq(
        choice($.identifier, $.access),
        '=',
        choice(
          $._expression,
          alias(
            /"([^"\\]|\\.)*\\.([^"\\]|\\.)*"|'([^'\\]|\\.)*\\.([^'\\]|\\.)*'/,
            $.string,
          ),
        ),
      ),

    render_statement: ($) =>
      seq(
        'render',
        // a file name, or a variable (`{% render block %}` renders an app block)
        field('file', choice($.string, $.identifier)),
        optional($._partial_arguments),
      ),

    // fork.20: the arguments of `render` and `include`, Liquid's grammar of
    // the tags: (with|for value (as name)?)? (,)? (key: value (,)?)*
    // (`{% render 'x' with todo, index: 1 %}`, `{% render 'x' a: b %}`)
    _partial_arguments: ($) =>
      choice(
        seq(
          choice(
            field('iteration', seq('for', $._render_param)),
            field('with', seq('with', $._render_param)),
          ),
          optional($._partial_argument_list),
        ),
        // `with` and then the arguments, no value (Liquid's regex for the
        // tags reads it: `{% include 'image' with image: x, width: 400 %}`)
        seq(
          'with',
          field(
            'arguments',
            alias($._named_trailing_argument_list, $.argument_list),
          ),
        ),
        $._partial_argument_list,
      ),

    // the commas between the arguments are optional, and the list may end
    // with one (`a: 1 b: 2,\n%}`), as Liquid reads them
    _partial_argument_list: ($) =>
      field(
        'arguments',
        seq(optional(','), alias($._trailing_argument_list, $.argument_list)),
      ),

    _trailing_argument_list: ($) =>
      seq($._argument, repeat(seq(optional(','), $._argument)), optional(',')),

    _named_trailing_argument_list: ($) =>
      seq($.argument, repeat(seq(optional(','), $._argument)), optional(',')),

    // fork.20: any value (`for collection.products as product`)
    _render_param: ($) =>
      seq(
        choice($._literal, $.identifier, $.access),
        optional(seq('as', field('item', $.identifier))),
      ),

    filter: ($) =>
      seq(
        field('body', $._expression),
        '|',
        field('name', $.identifier),
        optional(seq(':', $.argument_list)),
      ),

    access: ($) =>
      choice(
        // `a [b]` is `a[b]`, as in Liquid (fork.20: and not `a` then `[b]`)
        prec(1, seq(
          field('receiver', choice($.access, $.identifier)),
          choice(
            // fork.20: a name may start with a digit after a dot (`PID.17`,
            // `sections.2_16_840`), as Liquid's default lax mode and DotLiquid
            // read it
            seq(
              '.',
              field(
                'property',
                choice(
                  $.identifier,
                  alias(/[0-9][0-9a-zA-Z_?]*(-+[0-9a-zA-Z_?]+)*/, $.identifier),
                ),
              ),
            ),
            $._bracket_property,
          ),
        )),
        // fork.20: a lookup may start with brackets, with no receiver
        // (`[name]`: the variable whose name is the value of `name`), as Liquid
        // reads it
        $._bracket_property,
      ),

    _bracket_property: ($) =>
      seq(
        '[',
        field('property', choice($.number, $.string, $.identifier, $.access)),
        ']',
      ),

    // the parameters of `for` (`limit: 4 offset: continue`, `reversed`):
    // separated by spaces or commas
    _for_parameters: ($) =>
      prec.left(
        seq(
          $._for_parameter,
          repeat(seq(optional(','), $._for_parameter)),
        ),
      ),
    _for_parameter: ($) =>
      choice(
        $._literal,
        $.identifier,
        $.access,
        alias($._for_argument, $.argument),
      ),
    _for_argument: ($) =>
      seq(
        field('key', $.identifier),
        ':',
        field(
          'value',
          choice($._literal, $.identifier, $.access, alias('continue', $.identifier)),
        ),
      ),

    // fork.20: a comma after an argument continues the list (in a custom
    // tag's markup, `{% t x | f: a, b %}` gives the filter both arguments).
    argument_list: ($) => prec.right(sep1($._argument, ',')),

    _argument: ($) =>
      choice($._literal, $.identifier, $.access, $.argument),

    // fork.20: a dotted key (Shopify's
    // `{% content_for 'blocks', closest.product: product %}`)
    argument: ($) =>
      seq(
        field('key', choice($.identifier, $.access)),
        ':',
        field('value', choice($._literal, $.identifier, $.access)),
      ),

    // fork.20: Shopify's list of values, one level deep, in the arguments of
    // `block` (`{% block 'tips', items: ['a', 'b'] %}`)
    array: ($) =>
      seq(
        '[',
        optional(
          seq(
            $._array_element,
            repeat(seq(',', $._array_element)),
            optional(','),
          ),
        ),
        ']',
      ),

    _array_element: ($) => choice($._literal, $.identifier, $.access),

    range: ($) =>
      seq(
        '(',
        field('start', choice($.identifier, $.access, $.number)),
        '..',
        field('end', choice($.identifier, $.access, $.number)),
        ')',
      ),

    // /////////////////////
    // Paired Statements //
    // /////////////////////

    // Because paired statements can appear in both tagged and untagged forms
    // (inside vs. outside a liquid tag), we abstract their rules to constructors
    // which allow for a flexible internal representations of sub-rules and tagging.

    // tagged
    if_statement: ($) => paired($).tagged._if,

    elsif_clause: ($) => paired($).tagged._elsif,

    else_clause: ($) => paired($).tagged._else,

    for_loop_statement: ($) => paired($).tagged._for_loop,

    case_statement: ($) => paired($).tagged._case,

    _case_conditions: ($) => paired($).tagged._case_conditions,

    when_clause: ($) => paired($).tagged._when,

    unless_statement: ($) => paired($).tagged._unless,

    capture_statement: ($) => paired($).tagged._capture,

    form_statement: ($) => paired($).tagged._form,

    tablerow_statement: ($) => paired($).tagged._tablerow,

    paginate_statement: ($) => paired($).tagged._paginate,

    // untagged
    _if_liq: ($) => paired($).untagged._if,

    _elsif_liq: ($) => paired($).untagged._elsif,

    _else_liq: ($) => paired($).untagged._else,

    _for_loop_liq: ($) => paired($).untagged._for_loop,

    _case_liq: ($) => paired($).untagged._case,

    _case_conditions_liq: ($) => paired($).untagged._case_conditions,

    _when_liq: ($) => paired($).untagged._when,

    _unless_liq: ($) => paired($).untagged._unless,

    _capture_liq: ($) => paired($).untagged._capture,

    _form_liq: ($) => paired($).untagged._form,

    _tablerow_liq: ($) => paired($).untagged._tablerow,

    _paginate_liq: ($) => paired($).untagged._paginate,

    // alias untagged clauses
    _else_aliased: ($) => alias($._else_liq, $.else_clause),

    _elsif_aliased: ($) => alias($._elsif_liq, $.elsif_clause),

    _when_aliased: ($) => alias($._when_liq, $.when_clause),

    _iterator: ($) =>
      prec.left(
        1,
        seq(
          field('iterator', choice($.identifier, $.access, $.range)),
          optional(
            field(
              'modifier',
              choice(alias($._for_parameters, $.argument_list), $.identifier),
            ),
          ),
        ),
      ),

    _page_iterator: ($) =>
      prec.left(
        1,
        seq(
          field('iterator', choice($.identifier, $.access, $.number)),
          optional(
            field('modifier', seq(',', choice($.argument_list, $.identifier))),
          ),
        ),
      ),

    // fork.20: the bodies of `schema`, `stylesheet` and `javascript` are raw,
    // up to the first `{% end<name> %}`: Shopify renders no Liquid in them
    // (the JSON, the style sheet and the script are output as written).
    schema_statement: ($) =>
      seq(tag('schema'), optional($.json_content), tag('endschema')),

    style_statement: ($) =>
      seq(
        tag('style'),
        // this is a $._node but with template_content aliased for highlight purposes
        repeat(
          choice(
            $._statement,
            alias($.template_content, $.style_content),
            $.comment,
          ),
        ),
        tag('endstyle'),
      ),

    stylesheet_statement: ($) =>
      seq(tag('stylesheet'), optional($.stylesheet_content), tag('endstylesheet')),

    javascript_statement: ($) =>
      seq(tag('javascript'), optional($.js_content), tag('endjavascript')),

    raw_statement: ($) =>
      seq(tag('raw'), $.raw_content, optional($.raw_statement), tag('endraw')),

    comment: ($) => choice($._inline_comment, $._paired_comment),

    comment_liq: ($) =>
      choice($._inline_comment_content, $._paired_comment_liq),

    doc: ($) =>
      seq(
        tag('doc'),
        repeat(choice(
          $.doc_content,
          $.doc_param_annotation,
          $.doc_description_annotation,
          $.doc_prompt_annotation,
          $.doc_example_annotation,
          $.doc_type,
        )),
        tag('enddoc'),
      ),

    doc_param_annotation: ($) => prec.right(seq(
      '@param',
      optional($.doc_type),
      optional($.doc_param_name),
    )),

    doc_description_annotation: (_) => '@description',

    // fork.20: LiquidDoc's `@prompt` (its text follows, as for `@description`)
    doc_prompt_annotation: (_) => '@prompt',

    doc_example_annotation: ($) => prec.right(seq(
      '@example',
      optional($.doc_example_content),
    )),

    doc_type: (_) => seq('{', /[^}]+/, '}'),

    _inline_comment: ($) => tag(repeat1($._inline_comment_content)),

    // fork.20: an end tag is one rule, shared by every block it closes (its
    // states are not repeated per block), and Liquid ignores what follows its
    // name (`{%- endfor- %}` ends the loop)
    _endif_tag: ($) => end_tag($, 'endif'),
    _endfor_tag: ($) => end_tag($, 'endfor'),
    _endunless_tag: ($) => end_tag($, 'endunless'),
    _endcase_tag: ($) => end_tag($, 'endcase'),
    _endcapture_tag: ($) => end_tag($, 'endcapture'),
    _endtablerow_tag: ($) => end_tag($, 'endtablerow'),
    _endpaginate_tag: ($) => end_tag($, 'endpaginate'),
    _endform_tag: ($) => end_tag($, 'endform'),

    // the text of a tag that Liquid does not read, up to `%}` or `-%}`
    _ignored_markup: (_) => token(prec(-1, /([^%\-\s]|-[^%]|%[^}])([^%\-]|-[^%]|%[^}])*/)),

    // fork.20: text may follow a nested comment, and Liquid ignores the markup
    // of `comment` and `endcomment` (`{% comment note: ... %}`)
    _paired_comment: ($) =>
      seq(
        $._comment_tag,
        $._paired_comment_content,
        repeat(seq($._paired_comment, $._paired_comment_content)),
        $._endcomment_tag,
      ),
    _comment_tag: ($) => concealed_tag('comment', optional($._ignored_markup)),
    _endcomment_tag: ($) =>
      concealed_tag('endcomment', optional($._ignored_markup)),

    _paired_comment_liq: ($) =>
      seq(
        'comment',
        $._paired_comment_content_liq,
        repeat(seq($._paired_comment_liq, $._paired_comment_content_liq)),
        'endcomment',
      ),
  },
});

function seq_or_one(...args) {
  if (args.length === 1) {
    return args[0];
  } else {
    return seq(...args);
  }
}

function paired($) {
  return {
    tagged: statements($, {
      node: $._node,
      else: $.else_clause,
      elsif: $.elsif_clause,
      when: $.when_clause,
      case_conditions: $._case_conditions,
      comment: $.comment,
      wrapper: tag,
      // fork.20: Liquid ignores what follows `else` in its tag (a common
      // mistake, `{% else if x %}`, renders as `else`)
      ignored_markup: [optional($._ignored_markup)],
      end: (name) => $[`_${name}_tag`],
      header_end: [],
    }),

    untagged: statements($, {
      node: $._liquid_line,
      else: $._else_aliased,
      elsif: $._elsif_aliased,
      when: $._when_aliased,
      case_conditions: $._case_conditions_liq,
      comment: alias($.comment_liq, $.comment),
      wrapper: seq_or_one,
      end: (name) => name,
      // fork.20: the line of a `for` / `tablerow` ends its parameters, which
      // the body could otherwise start with (`for p in list limit: 4`)
      header_end: [NEWLINE],
    }),
  };
}

function statements($, rules) {
  return {
    _if: seq(
      rules.wrapper('if', field('condition', $._expression)),

      field('consequence', alias(repeat(rules.node), $.block)),
      // fork.20: Liquid takes `elsif` and `else` in any order and number (the
      // first `else` wins), so `{% else if x %}` may repeat
      repeat(field('alternative', choice(rules.elsif, rules.else))),

      prec.right(rules.end('endif')),
    ),

    _elsif: prec.dynamic(
      1,
      seq(
        rules.wrapper('elsif', field('condition', $._expression)),
        alias(repeat(rules.node), $.block),
      ),
    ),

    _else: prec.dynamic(
      2,
      seq(
        rules.wrapper('else', ...(rules.ignored_markup || [])),
        alias(repeat(rules.node), $.block),
      ),
    ),

    _for_loop: seq(
      rules.wrapper(
        'for',
        field('item', $.identifier),
        'in',
        $._iterator,
        ...rules.header_end,
      ),

      field('body', alias(repeat(rules.node), $.block)),

      optional(field('alternative', rules.else)),

      prec.right(rules.end('endfor')),
    ),

    _unless: seq(
      rules.wrapper('unless', field('condition', $._expression)),

      field('consequence', alias(repeat(rules.node), $.block)),
      repeat(field('alternative', choice(rules.elsif, rules.else))),

      prec.right(rules.end('endunless')),
    ),

    _when: prec.dynamic(
      1,
      seq(
        rules.wrapper(
          'when',
          field('condition', choice($.predicate, $.argument_list)),
        ),

        field('consequence', alias(repeat(rules.node), $.block)),
      ),
    ),

    _case: seq(
      rules.wrapper('case', field('receiver', choice($.identifier, $.access))),

      optional(field('conditions', alias(rules.case_conditions, $.block))),
      // fork.20: `else` may repeat; Liquid renders each `else` block that no
      // `when` before it matched
      repeat(field('alternative', rules.else)),

      prec.right(rules.end('endcase')),
    ),

    // fork.20: comments may precede the first `when`
    _case_conditions: choice(
      seq(repeat1(rules.comment), repeat(rules.when)),
      repeat1(rules.when),
    ),

    _capture: seq(
      // fork.20: the name may be quoted (`{% capture 'data' %}`) or have dots
      // and brackets, as Liquid reads the name out of the markup
      rules.wrapper(
        'capture',
        field('variable', choice($.identifier, $.access, $.string)),
      ),

      field('value', alias(repeat(rules.node), $.block)),

      prec.right(rules.end('endcapture')),
    ),

    _tablerow: seq(
      rules.wrapper(
        'tablerow',
        field('item', $.identifier),
        'in',
        $._iterator,
        ...rules.header_end,
      ),

      field('body', alias(repeat(rules.node), $.block)),

      prec.right(rules.end('endtablerow')),
    ),

    _paginate: seq(
      rules.wrapper(
        'paginate',
        field('item', choice($.identifier, $.access)),
        'by',
        $._page_iterator,
      ),

      field('body', alias(repeat(rules.node), $.block)),

      prec.right(rules.end('endpaginate')),
    ),

    _form: seq(
      rules.wrapper(
        'form',
        field('type', choice($.string, $.identifier, $.access)),
        optional(field('parameters', seq(',', $.argument_list))),
      ),

      repeat(rules.node),

      rules.end('endform'),
    ),
  };
}

function tag(...rules) {
  return seq(choice('{%', '{%-'), ...rules, choice('%}', '-%}'));
}

function end_tag($, name) {
  return tag(name, optional($._ignored_markup));
}

function output(...rules) {
  return seq(choice('{{', '{{-'), ...rules, choice('}}', '-}}'));
}

function concealed_tag(...rules) {
  return seq(
    choice(alias('{%', ''), alias('{%-', '')),
    ...rules,
    choice(alias('%}', ''), alias('-%}', '')),
  );
}

function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}
