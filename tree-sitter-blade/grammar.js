var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// tree-sitter-html/grammar.js
var require_grammar = __commonJS({
  "tree-sitter-html/grammar.js"(exports, module) {
    module.exports = grammar({
      name: "html",
      extras: ($) => [
        $.comment,
        /\s+/
      ],
      externals: ($) => [
        $._start_tag_name,
        $._script_start_tag_name,
        $._style_start_tag_name,
        $._end_tag_name,
        $.erroneous_end_tag_name,
        "/>",
        $._implicit_end_tag,
        $.raw_text,
        $.comment
      ],
      rules: {
        document: ($) => repeat($._node),
        doctype: ($) => seq(
          "<!",
          alias($._doctype, "doctype"),
          /[^>]+/,
          ">"
        ),
        _doctype: (_) => /[Dd][Oo][Cc][Tt][Yy][Pp][Ee]/,
        _node: ($) => choice(
          $.doctype,
          $.entity,
          $.text,
          $.element,
          $.script_element,
          $.style_element,
          $.erroneous_end_tag
        ),
        element: ($) => choice(
          seq(
            $.start_tag,
            repeat($._node),
            choice($.end_tag, $._implicit_end_tag)
          ),
          $.self_closing_tag
        ),
        script_element: ($) => seq(
          alias($.script_start_tag, $.start_tag),
          optional($.raw_text),
          $.end_tag
        ),
        style_element: ($) => seq(
          alias($.style_start_tag, $.start_tag),
          optional($.raw_text),
          $.end_tag
        ),
        start_tag: ($) => seq(
          "<",
          alias($._start_tag_name, $.tag_name),
          repeat($.attribute),
          ">"
        ),
        script_start_tag: ($) => seq(
          "<",
          alias($._script_start_tag_name, $.tag_name),
          repeat($.attribute),
          ">"
        ),
        style_start_tag: ($) => seq(
          "<",
          alias($._style_start_tag_name, $.tag_name),
          repeat($.attribute),
          ">"
        ),
        self_closing_tag: ($) => seq(
          "<",
          alias($._start_tag_name, $.tag_name),
          repeat($.attribute),
          "/>"
        ),
        end_tag: ($) => seq(
          "</",
          alias($._end_tag_name, $.tag_name),
          ">"
        ),
        erroneous_end_tag: ($) => seq(
          "</",
          $.erroneous_end_tag_name,
          ">"
        ),
        attribute: ($) => seq(
          $.attribute_name,
          optional(seq(
            "=",
            choice(
              $.attribute_value,
              $.quoted_attribute_value
            )
          ))
        ),
        attribute_name: (_) => /[^<>"'/=\s]+/,
        attribute_value: (_) => /[^<>"'=\s]+/,
        // An entity can be named, numeric (decimal), or numeric (hexacecimal). The
        // longest entity name is 29 characters long, and the HTML spec says that
        // no more will ever be added.
        entity: (_) => /&(#([xX][0-9a-fA-F]{1,6}|[0-9]{1,5})|[A-Za-z]{1,30});?/,
        quoted_attribute_value: ($) => choice(
          seq("'", optional(alias(/[^']+/, $.attribute_value)), "'"),
          seq('"', optional(alias(/[^"]+/, $.attribute_value)), '"')
        ),
        text: (_) => /[^<>&\s]([^<>&]*[^<>&\s])?/
      }
    });
  }
});

// main/NodeMap.ts
var NodeMap = class {
  cachedNodes;
  extraNodes;
  constructor() {
    this.cachedNodes = /* @__PURE__ */ new Map();
    this.extraNodes = /* @__PURE__ */ new Set();
  }
  /**
   * The method used to collect, cache and return the entire grammar
   * new nodes needing cached can be added at a later point
   */
  add(...nodes2) {
    if (this.size() != 0) {
      nodes2.forEach((node) => {
        if (!this.has(node)) {
          this.set(node);
        }
      });
      return this.cachedNodes.values();
    }
    nodes2.forEach((node) => this.set(node));
    return this.cachedNodes.values();
  }
  /**
   * Map the node to the cache
   */
  set(node) {
    this.cachedNodes.set(node.name, node);
  }
  /**
   * returns all the cached nodes, including the extra nodes specified
   */
  all() {
    return this.extraNodes.size == 0 ? this.cachedNodes.values() : this.mergedWith(...this.cachedNodes.values());
  }
  /**
   * rule specific nodes to be used temporarily.
   */
  with(...nodes2) {
    nodes2.forEach((node) => this.extraNodes.add(node));
    return this;
  }
  /**
   * Checks if a node already exists
   */
  has(node) {
    return this.cachedNodes.has(node.name);
  }
  /**
   * Return cached nodes without the specified nodes.
   *
   * If extra nodes are provided, it will be merged and returned as well
   */
  without(...nodes2) {
    const temp = new Map(this.cachedNodes);
    nodes2.forEach((node) => temp.delete(node.name));
    return this.extraNodes.size == 0 ? temp.values() : this.mergedWith(...temp.values());
  }
  /**
   * returns the size of the Data Structure
   */
  size() {
    return this.cachedNodes.size;
  }
  /**
   * Return the merged node set and clears the extraNodes.
   */
  mergedWith(...nodes2) {
    const temp = new Set(this.extraNodes);
    this.extraNodes.clear();
    return temp.union(new Set(nodes2));
  }
};

// main/grammar.ts
var import_grammar = __toESM(require_grammar());
var nodes = new NodeMap();

// Blade resolves a built-in directive in any letter case (`@endIf` is
// `@endif`): its token is case-insensitive (`/@endif/i`). A package directive
// keeps its exact name, as Blade looks custom directives up by name.
var grammar_default = grammar(import_grammar.default, {
  name: "blade",
  // Appended to tree-sitter-html's external tokens (see src/scanner.c):
  // `@name(...)` custom directives that have no `@endname`, and `@name` text.
  // `_attribute_value_marker` is never produced: it tells the scanner it is
  // inside a quoted attribute value. Then the body of `@verbatim ... @endverbatim`
  // and the PHP code after `<?php`, the raw text of a script or style element
  // that follows a Blade construct in it (never empty), a Blade directive
  // without arguments in that raw text (`@else`, `@endif`), the pieces of an
  // HTML comment around the Blade constructs in it, the end of an element
  // whose tag name is an echo where its end tag is not, and the pieces of a
  // CDATA section around the Blade constructs in it, and `@php` starting a
  // block although `(` follows it, and the name of a custom block.
  externals: ($, original) => original.concat([
    $._custom_directive,
    $._at_text,
    $._attribute_value_marker,
    $._at_attribute_name,
    $._verbatim_body,
    $._php_body,
    $._raw_text_continuation,
    $._raw_text_directive,
    $._html_comment_start,
    $._html_comment_text,
    $._html_comment_end,
    $._dynamic_implicit_end,
    $._cdata_start,
    $._cdata_text,
    $._cdata_end,
    $._php_block_start,
    $._custom_block_start
  ]),
  rules: {
    // The entire grammar
    _node: ($) => choice(
      ...nodes.add(
        // tree-sitter-html
        $.doctype,
        $.entity,
        $.text,
        $.element,
        $.script_element,
        $.style_element,
        $.erroneous_end_tag,
        $._erroneous_dynamic_end_tag,
        $._lt_text,
        // tree-sitter-blade
        $.keyword,
        $.php_statement,
        $._inline_directive,
        $.comment,
        $._html_comment,
        $.switch,
        $.loop,
        $.envoy,
        $.livewire,
        // nested
        $.fragment,
        $.section,
        $.once,
        $.verbatim,
        $.stack,
        // conditional
        $.conditional
      )
    ),
    // ------------------
    // As in tree-sitter-html: a `<` that does not start a tag is text (`a < b`,
    // `<3`, `x <= 2` in a conditional inside an Alpine attribute). The scanner
    // finds a tag name only right after the `<` and starting with a letter;
    // `<{{ $tag }}>` stays a tag.
    _lt_text: ($) => prec(-1, alias("<", $.text)),
    // `{{--` up to the first `--}}`, as Blade's `{{--(.*?)--}}` (`- -}}` and
    // `-}}` do not end it).
    comment: (_) => token(
      seq(
        "{{--",
        /([^-]|-[^-]|--(-|\}--)*([^-}]|\}[^}-]|\}-[^-]))*--(-|\}--)*\}\}/
      )
    ),
    // !keywords
    keyword: ($) => alias(
      choice(
        /@csrf/i,
        /@viteReactRefresh/i,
        "@livewireStyles",
        "@livewireScripts",
        "@livewireScriptConfig",
        /@parent/i,
        "@inertia",
        "@inertiaHead",
        // log1x/sage-directives #77
        "@routes",
        "@permalink",
        "@title",
        "@content",
        "@excerpt",
        // WireUI
        "@wireUiScripts"
      ),
      $.directive
    ),
    // ! PHP Statements
    php_statement: ($) => choice(
      $._escaped,
      $._triple_escaped,
      $._unescaped,
      $._setup,
      $._raw,
      $._php
    ),
    // From tree-sitter-php
    // The closing `?>` is optional at the end of a file, as in PHP. What comes
    // before it is PHP code, neither Blade nor HTML (`<?php if ($a < 2) { ?>`):
    // the scanner reads it up to `?>`.
    _php: ($) => prec.right(seq(
      $.php_tag,
      optional(alias($._php_body, $.php_only)),
      optional($.php_end_tag)
    )),
    php_tag: (_) => /<\?([pP][hH][pP]|=)?/,
    php_end_tag: (_) => "?>",
    // --------------------
    _escaped: ($) => seq(
      "{{",
      optional(alias($.text, $.php_only)),
      "}}"
    ),
    // `{{{ $a }}}`: Blade's escaped echo, the older spelling of `{{ $a }}`.
    _triple_escaped: ($) => seq(
      "{{{",
      optional(alias($.text, $.php_only)),
      "}}}"
    ),
    _unescaped: ($) => seq(
      "{!!",
      optional(alias($.text, $.php_only)),
      "!!}"
    ),
    // ! raw php
    _raw: ($) => choice($._inline_raw, $._multi_line_raw),
    _inline_raw: ($) => seq(alias("@php", $.directive), $._directive_parameter),
    // `@php (string) $a = f(); @endphp`: Blade takes `@php` up to the next
    // `@endphp` as PHP before anything else, also when `(` follows it.
    _multi_line_raw: ($) => seq(
      alias(choice("@php", $._php_block_start), $.directive_start),
      optional(alias($.text, $.php_only)),
      alias("@endphp", $.directive_end)
    ),
    // tree-sitter-html override: Blade compiles echoes, `{{-- --}}` comments,
    // PHP, `@verbatim` and its inline directives (`@json(...)`) in a script or
    // a style too, so the scanner ends the raw text before them. There, block
    // directives are flat: `@if(...)`, `@else` and `@endif` are each a
    // `directive`, and what lies between them raw text.
    script_element: ($) => seq(
      alias($.script_start_tag, $.start_tag),
      optional($.raw_text),
      repeat(
        seq(
          $._blade_in_raw_text,
          optional(alias($._raw_text_continuation, $.raw_text))
        )
      ),
      $.end_tag
    ),
    style_element: ($) => seq(
      alias($.style_start_tag, $.start_tag),
      optional($.raw_text),
      repeat(
        seq(
          $._blade_in_raw_text,
          optional(alias($._raw_text_continuation, $.raw_text))
        )
      ),
      $.end_tag
    ),
    _blade_in_raw_text: ($) => choice(
      $.php_statement,
      $.comment,
      $._inline_directive,
      $.verbatim,
      alias($._raw_text_directive, $.directive)
    ),
    // An HTML comment holding what Blade compiles in it, as in a script
    // (`<!-- {{ $a }} -->`): a `comment` whose text around them is hidden.
    // A CDATA section is a comment too, as tree-sitter-html keeps it in SVG
    // and MathML, and runs to its `]]>` wherever it is: Blade templates hold
    // CDATA in feeds and sitemaps, which are XML (`<![CDATA[{{ $a->b }}]]>`).
    _html_comment: ($) => choice(
      alias($._html_comment_parts, $.comment),
      alias($._cdata_parts, $.comment)
    ),
    _html_comment_parts: ($) => seq(
      $._html_comment_start,
      repeat1(choice($._blade_in_raw_text, $._html_comment_text)),
      $._html_comment_end
    ),
    _cdata_parts: ($) => seq(
      $._cdata_start,
      repeat1(choice($._blade_in_raw_text, $._cdata_text)),
      $._cdata_end
    ),
    // tree-sitter-html override: attributes on an end tag are ignored by
    // browsers (`</pre class="x">`), and Blade's component compiler takes
    // `</x-slot name="...">`.
    end_tag: ($) => seq("</", alias($._end_tag_name, $.tag_name), repeat($.attribute), ">"),
    // tree-sitter-html override
    attribute: ($) => choice(
      $._blade_attribute,
      $._html_attribute,
      // `{{ $attributes }}`, `{{ $key }}="{{ $value }}"`
      seq(
        $.php_statement,
        optional(
          seq(
            "=",
            choice($.attribute_value, $.quoted_attribute_value, $.php_statement)
          )
        )
      ),
      alias($._attribute_conditional, $.conditional),
      alias($._attribute_loop, $.loop),
      // `<div @yield('attrs')>`
      $._inline_directive
    ),
    // `<div @foreach($attributes as $key => $value) {{ $key }}="{{ $value }}"
    // @endforeach>`: a loop whose body is attributes.
    _attribute_loop: ($) => seq(
      alias(choice(/@foreach/i, /@for/i, /@while/i), $.directive_start),
      $._directive_parameter,
      repeat(choice($.attribute, $._loop_jump)),
      alias(choice(/@endforeach/i, /@endfor/i, /@endwhile/i), $.directive_end)
    ),
    // `<option @if($x) selected @else disabled @endif>`: a conditional whose
    // branches are attributes.
    _attribute_conditional: ($) => seq(
      alias(
        choice(
          /@if/i,
          /@unless/i,
          /@isset/i,
          /@empty/i,
          /@auth/i,
          /@guest/i,
          /@can/i,
          /@cannot/i,
          /@canany/i,
          /@error/i,
          /@env/i,
          "@feature"
        ),
        $.directive_start
      ),
      optional($._directive_parameter),
      // Components sometimes emit markup or loop between attributes (a loop
      // there is an attribute too).
      repeat(choice($.attribute, $.conditional_keyword, $.element)),
      $._conditional_end
    ),
    // Stops before `{{` / `{!!`: `x-on:{{ $event }}="..."` is a name and an echo.
    // As in tree-sitter-html, a stray quote is part of a name (`class="a""`).
    attribute_name: (_) =>
      token(prec(-1, /([^<>/=\s{]|\{[^<>"'/=\s{!])+/)),
    attribute_value: (_) => token(prec(-1, /[^<>"'/=\s]+/)),
    quoted_attribute_value: ($) => choice(
      seq(
        "'",
        optional(
          repeat(
            choice(
              $.php_statement,
              $.conditional,
              $._inline_directive,
              $.comment,
              alias($._singly_quoted_attribute_text, $.attribute_value)
            )
          )
        ),
        "'"
      ),
      seq(
        '"',
        optional(
          repeat(
            choice(
              $.php_statement,
              $.conditional,
              $._inline_directive,
              $.comment,
              alias($._doubly_quoted_attribute_text, $.attribute_value)
            )
          )
        ),
        '"'
      )
    ),
    // utilised from tree-sitter-html
    _html_attribute: ($) => seq(
      choice(
        $.attribute_name,
        // `@click.prevent="..."` (Vue/Alpine), told apart from directives by
        // the scanner: `@cancel` is no `@can`.
        alias($._at_attribute_name, $.attribute_name)
      ),
      // `x-trap{{ $modifier }}="open"`: echoes glued to the name
      repeat(alias($._attribute_name_echo, $.php_statement)),
      optional(
        seq(
          "=",
          // `:required={{ $required ? 'true' : 'false' }}`
          choice($.attribute_value, $.quoted_attribute_value, $.php_statement)
        )
      )
    ),
    _attribute_name_echo: ($) => seq(
      alias(token.immediate(prec(1, "{{")), "{{"),
      optional(alias($.text, $.php_only)),
      "}}"
    ),
    // tree-sitter-html override: also an element whose tag name is an echo,
    // `<{{ $tag }} class="x">...</{{ $tag }}>` (the scanner's tag stack does
    // not see it). A partial may open it and another one close it: without its
    // end tag it ends with the enclosing element, block or file, and an end tag
    // with no such element open is an `erroneous_end_tag`.
    element: ($, original) => choice(
      original,
      seq(
        alias($._dynamic_start_tag, $.start_tag),
        repeat(choice(...nodes.without($._erroneous_dynamic_end_tag))),
        choice(
          alias($._dynamic_end_tag, $.end_tag),
          $._dynamic_implicit_end
        )
      )
    ),
    _dynamic_start_tag: ($) => seq("<", $.php_statement, repeat($.attribute), ">"),
    _dynamic_end_tag: ($) => seq("</", $.php_statement, ">"),
    _erroneous_dynamic_end_tag: ($) => alias($._dynamic_end_tag, $.erroneous_end_tag),
    // ! Conditional Blade Attribute Directives
    _blade_attribute: ($) => seq(
      alias(
        choice(
          /@class/i,
          /@style/i,
          /@checked/i,
          /@selected/i,
          /@disabled/i,
          /@readonly/i,
          /@required/i
        ),
        $.directive
      ),
      $._directive_parameter
    ),
    // !inline directives
    _inline_directive: ($) => seq(
      alias(
        choice(
          /@include/i,
          /@includeIf/i,
          /@includeWhen/i,
          /@includeUnless/i,
          /@includeFirst/i,
          /@extends/i,
          /@yield/i,
          /@method/i,
          /@inject/i,
          /@each/i,
          /@vite/i,
          "@livewire",
          /@aware/i,
          "@servers",
          "@import",
          /@js/i,
          "@svg",
          /@props/i,
          /@use/i,
          /@stack/i,
          // log1x/sage-directives #77
          "@asset",
          /@json/i,
          "@script",
          "@thumbnail",
          "@extract",
          "@set",
          // ACF (Advanced Custom Fields)
          "@field",
          "@options",
          // WireUI
          "@wireUiScripts",
          // any other `@name(...)` the scanner finds no `@endname` for
          $._custom_directive
        ),
        $.directive
      ),
      $._directive_parameter
    ),
    // !nested directives
    fragment: ($) => seq(
      alias(/@fragment/i, $.directive_start),
      $._directive_parameter,
      optional(
        repeat1(
          choice(
            ...nodes.without(
              $.doctype,
              $.envoy,
              $.livewire,
              $.fragment,
              $.section,
              $.stack,
              $.once
            )
          )
        )
      ),
      alias(/@endfragment/i, $.directive_end)
    ),
    // ! section
    section: ($) => choice(
      seq(
        alias(/@section/i, $.directive),
        "(",
        $._section_name,
        ",",
        // `@section('class', 'a ' . (cond() ? 'b' : ''))`
        repeat1($.parameter),
        ")"
      ),
      seq(
        alias(/@section/i, $.directive_start),
        "(",
        $._section_name,
        ")",
        optional(
          repeat1(
            choice(
              ...nodes.without(
                $.doctype,
                $.section,
                $.envoy,
                $.fragment
              )
            )
          )
        ),
        alias(/@(endsection|show|stop|overwrite|append)/i, $.directive_end)
      )
    ),
    // The name is any PHP expression: `@section(Config::get('yields.head'))`.
    _section_name: ($) => repeat1(
      choice(
        alias(/[^,()]+/, $.parameter),
        alias($._nested_parenthases, $.parameter)
      )
    ),
    once: ($) => seq(
      alias(/@once/i, $.directive_start),
      // `@once('id')`
      optional($._directive_parameter),
      optional(
        repeat1(
          choice(...nodes.without($.doctype, $.envoy, $.section))
        )
      ),
      alias(/@endonce/i, $.directive_end)
    ),
    // Blade leaves the body as it is: one `text`, read by the scanner.
    verbatim: ($) => seq(
      alias("@verbatim", $.directive_start),
      optional(alias($._verbatim_body, $.text)),
      alias("@endverbatim", $.directive_end)
    ),
    stack: ($) => choice(
      $._push,
      $._pushOnce,
      $._pushIf,
      $._prepend,
      $._prependOnce
    ),
    _push: ($) => seq(
      alias(/@push/i, $.directive_start),
      $._directive_parameter,
      optional(
        repeat1(
          choice(
            ...nodes.without(
              $.doctype,
              $.envoy,
              $.livewire,
              $._loop_operator,
              $.stack,
              $.once,
              $.fragment,
              $.section
            )
          )
        )
      ),
      alias(/@endpush/i, $.directive_end)
    ),
    _pushOnce: ($) => seq(
      alias(/@pushOnce/i, $.directive_start),
      $._directive_parameter,
      optional(
        repeat1(
          choice(
            ...nodes.without(
              $.doctype,
              $.envoy,
              $.livewire,
              $._loop_operator,
              $.stack,
              $.once,
              $.fragment,
              $.section
            )
          )
        )
      ),
      alias(/@endPushOnce/i, $.directive_end)
    ),
    _pushIf: ($) => seq(
      alias(/@pushIf/i, $.directive_start),
      $._directive_parameter,
      optional(
        repeat1(
          choice(
            ...nodes.without(
              $.doctype,
              $.envoy,
              $.livewire,
              $._loop_operator,
              $.stack,
              $.once,
              $.fragment,
              $.section
            )
          )
        )
      ),
      alias(/@endPushIf/i, $.directive_end)
    ),
    _prepend: ($) => seq(
      alias(/@prepend/i, $.directive_start),
      $._directive_parameter,
      optional(
        repeat1(
          choice(
            ...nodes.without(
              $.doctype,
              $.envoy,
              $.livewire,
              $._loop_operator,
              $.stack,
              $.once,
              $.fragment,
              $.section
            )
          )
        )
      ),
      alias(/@endprepend/i, $.directive_end)
    ),
    _prependOnce: ($) => seq(
      alias(/@prependOnce/i, $.directive_start),
      $._directive_parameter,
      optional(
        repeat1(
          choice(
            ...nodes.without(
              $.doctype,
              $.envoy,
              $.livewire,
              $._loop_operator,
              $.stack,
              $.once,
              $.fragment,
              $.section
            )
          )
        )
      ),
      alias(/@endPrependOnce/i, $.directive_end)
    ),
    // !Conditionals
    conditional: ($) => choice(
      $._if,
      $._unless,
      $._isset,
      $._empty,
      $._auth,
      $._guest,
      $._production,
      $._env,
      $._hasSection,
      $._sectionMissing,
      $._error,
      $._authorization,
      $._feature,
      $._custom
    ),
    // used in the conditional body rules
    conditional_keyword: ($) => choice(
      alias(/@else/i, $.directive),
      seq(
        alias(/@(elseif|else[a-zA-Z]+)/i, $.directive),
        $._directive_parameter
      )
    ),
    _if: ($) => seq(
      alias(/@if/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _unless: ($) => seq(
      alias(/@unless/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _isset: ($) => seq(
      alias(/@isset/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _empty: ($) => seq(
      alias(/@empty/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _auth: ($) => seq(
      alias(/@auth/i, $.directive_start),
      $._conditional_body_with_optional_parameter,
      $._conditional_end
    ),
    _guest: ($) => seq(
      alias(/@guest/i, $.directive_start),
      $._conditional_body_with_optional_parameter,
      $._conditional_end
    ),
    _production: ($) => seq(
      alias(/@production/i, $.directive_start),
      optional($._conditonal_body),
      $._conditional_end
    ),
    _env: ($) => seq(
      alias(/@env/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _hasSection: ($) => seq(
      alias(/@hasSection/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _sectionMissing: ($) => seq(
      alias(/@sectionMissing/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _error: ($) => seq(
      alias(/@error/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    // !Authorisation Directives
    _authorization: ($) => choice($._can, $._canany, $._cannot),
    _can: ($) => seq(
      alias(/@can/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _cannot: ($) => seq(
      alias(/@cannot/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    _canany: ($) => seq(
      alias(/@canany/i, $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    // !Laravel Pennant
    _feature: ($) => seq(
      alias("@feature", $.directive_start),
      $._conditional_directive_body,
      $._conditional_end
    ),
    // !Custom if Statements
    _custom: ($) => seq(
      choice(
        alias(/@unless[a-zA-Z\d]+/, $.directive_start),
        alias(token(prec(-1, /@[a-zA-Z\d]+/)), $.directive_start),
        alias($._custom_block_start, $.directive_start)
      ),
      $._conditional_directive_body,
      alias(token(prec(1, /@end[a-zA-Z\d]+/)), $.directive_end)
    ),
    // !switch
    // `@break` is a statement of the case: also after `@default`, inside it
    // or followed by text (`@break;`), as Blade compiles it.
    switch: ($) => seq(
      alias(/@switch/i, $.directive_start),
      $._directive_parameter,
      repeat($._case),
      optional(seq(alias(/@default/i, $.directive), repeat($._case_body))),
      alias(/@endswitch/i, $.directive_end)
    ),
    _case: ($) => seq(
      alias(/@case/i, $.directive),
      $._directive_parameter,
      repeat($._case_body)
    ),
    _case_body: ($) => choice(
      ...nodes.with($._loop_jump).without(
        $.doctype,
        $.section,
        $.once,
        $.stack,
        $.verbatim,
        $.envoy,
        $.fragment,
        $.switch
      )
    ),
    // !Loops
    loop: ($) => choice($._for, $._foreach, $._forelse, $._while),
    _loop_operator: ($) => choice($._loop_jump, alias(/@empty/i, $.directive)),
    // Also in a conditional inside the loop: `@if($a) @continue @endif`.
    _loop_jump: ($) => seq(
      alias(/@(continue|break)/i, $.directive),
      optional($._directive_parameter)
    ),
    _for: ($) => seq(
      alias(/@for/i, $.directive_start),
      $._loop_directive_body,
      alias(/@endfor/i, $.directive_end)
    ),
    _foreach: ($) => seq(
      alias(/@foreach/i, $.directive_start),
      $._loop_directive_body,
      alias(/@endforeach/i, $.directive_end)
    ),
    _forelse: ($) => seq(
      alias(/@forelse/i, $.directive_start),
      $._loop_directive_body,
      alias(/@endforelse/i, $.directive_end)
    ),
    _while: ($) => seq(
      alias(/@while/i, $.directive_start),
      $._loop_directive_body,
      alias(/@endwhile/i, $.directive_end)
    ),
    // !envoy
    envoy: ($) => choice($._task, $._story, $._hooks),
    _setup: ($) => seq(
      alias("@setup", $.directive_start),
      optional(alias($.text, $.php_only)),
      alias("@endsetup", $.directive_end)
    ),
    _task: ($) => seq(
      alias("@task", $.directive_start),
      $._envoy_directive_body,
      alias("@endtask", $.directive_end)
    ),
    _story: ($) => seq(
      alias("@story", $.directive_start),
      $._envoy_directive_body,
      alias("@endstory", $.directive_end)
    ),
    _hooks: ($) => choice(
      $._before,
      $._after,
      $._envoy_error,
      $._success,
      $._finished
    ),
    _before: ($) => seq(
      alias("@before", $.directive_start),
      optional(repeat($._notification)),
      alias("@endbefore", $.directive_end)
    ),
    _after: ($) => seq(
      alias("@after", $.directive_start),
      optional(repeat($._notification)),
      alias("@endafter", $.directive_end)
    ),
    _envoy_error: ($) => seq(
      alias(/@error/i, $.directive_start),
      optional(repeat($._notification)),
      alias(/@enderror/i, $.directive_end)
    ),
    _success: ($) => seq(
      alias("@success", $.directive_start),
      optional(repeat($._notification)),
      alias("@endsuccess", $.directive_end)
    ),
    _finished: ($) => seq(
      alias("@finished", $.directive_start),
      optional(repeat($._notification)),
      alias("@endfinished", $.directive_end)
    ),
    // !envoy:notification
    _notification: ($) => seq(
      alias(
        /@(slack|discord|telegram|microsoftTeams)/,
        $.directive
      ),
      $._directive_parameter
    ),
    // !livewire 🪼
    livewire: ($) => choice($._persist, $._teleport, $._volt, $._script, $._assets),
    // Livewire keeps what `@persist` wraps across pages: any markup or Blade
    // (`@livewire(...)`, loops), as in `@teleport`.
    _persist: ($) => seq(
      alias("@persist", $.directive_start),
      $._directive_parameter,
      repeat(
        choice(
          ...nodes.without(
            $.doctype,
            $.envoy,
            $.fragment,
            $.section,
            $.once,
            $.verbatim,
            $.stack
          )
        )
      ),
      alias("@endpersist", $.directive_end)
    ),
    _teleport: ($) => seq(
      alias("@teleport", $.directive_start),
      $._directive_parameter,
      repeat1(
        choice(
          ...nodes.without(
            $.doctype,
            $.envoy,
            $.fragment,
            $.section,
            $.once,
            $.verbatim,
            $.stack
          )
        )
      ),
      alias("@endteleport", $.directive_end)
    ),
    _volt: ($) => seq(
      alias("@volt", $.directive_start),
      $._directive_parameter,
      repeat1(
        choice(
          ...nodes.without(
            $.doctype,
            $.envoy,
            $.fragment,
            $.section,
            $.once,
            $.verbatim,
            $.stack
          )
        )
      ),
      alias("@endvolt", $.directive_end)
    ),
    _script: ($) => seq(
      alias("@script", $.directive_start),
      optional(repeat1(
        choice(
          ...nodes.without(
            $.doctype,
            $.envoy,
            $.fragment,
            $.section,
            $.once,
            $.verbatim,
            $.stack
          )
        )
      )),
      alias("@endscript", $.directive_end)
    ),
    _assets: ($) => seq(
      alias("@assets", $.directive_start),
      optional(repeat1(
        choice(
          ...nodes.without(
            $.doctype,
            $.envoy,
            $.fragment,
            $.section,
            $.once,
            $.verbatim,
            $.stack
          )
        )
      )),
      alias("@endassets", $.directive_end)
    ),
    /*-----------------------------------*
    /  Do NOT change below this line
    /  without running tests
    /  This is the engine
    /*----------------------------------*/
    // !conditional helpers
    _conditonal_body: ($) => repeat1(
      choice(...nodes.with($.conditional_keyword, $._loop_jump).all())
    ),
    // Blade compiles each of these to `endif`, so any of them ends any
    // conditional: `@isset($a) ... @endif`, `@can('x') ... @endif`.
    _conditional_end: ($) => alias(
      choice(
        /@endif/i,
        /@endunless/i,
        /@endisset/i,
        /@endempty/i,
        /@endauth/i,
        /@endguest/i,
        /@endproduction/i,
        /@endenv/i,
        /@enderror/i,
        /@endcan/i,
        /@endcannot/i,
        /@endcanany/i,
        "@endfeature"
      ),
      $.directive_end
    ),
    _conditional_directive_body: ($) => seq($._directive_parameter, optional($._conditonal_body)),
    _conditional_body_with_optional_parameter: ($) => seq(optional($._directive_parameter), $._conditonal_body),
    // ! envoy helpers
    _envoy_if: ($) => seq(
      alias(/@if/i, $.directive_start),
      $._directive_parameter,
      choice($.conditional_keyword, $._envoy_body),
      alias(/@endif/i, $.directive_end)
    ),
    _envoy_body: ($) => repeat1(choice($.text, $._envoy_if, $._escaped)),
    _envoy_directive_body: ($) => seq($._directive_parameter, optional($._envoy_body)),
    // !loop helpers
    _loop_body: ($) => repeat1(
      choice(
        ...nodes.with($._loop_operator).without(
          $.doctype,
          $.envoy,
          $.livewire,
          $.section,
          $.fragment,
          $.once,
          $.verbatim,
          $.stack
        )
      )
    ),
    _loop_directive_body: ($) => seq($._directive_parameter, optional($._loop_body)),
    // !directive parameter
    _directive_parameter: ($) => seq(
      "(",
      optional(repeat($.parameter)),
      ")"
    ),
    // !parenthesis balancing - for functions/casts
    parameter: ($) => choice(/[^()]+/, $._nested_parenthases),
    _nested_parenthases: ($) => seq("(", repeat($.parameter), ")"),
    text: ($) => prec.right(repeat1($._text)),
    // hidden to reduce AST noise in php_only #39
    // It is selectively unhidden for other areas
    // escaped blade directives e.g. @@if, @@csrf, and escaped echoes, which
    // Blade prints as they are: `@{{ $a }}`, `@{!! $a !!}`, also `@@{{ $a }}`
    _escaped_directive: (_) => token(prec(1, /@@[a-zA-Z\d]*|@+\{(\{|!!)/)),
    // Create alternative text rep for php_only
    _text: ($) => (
      // custom directive conflict resolution
      choice(
        $._escaped_directive,
        // `@name` that is no directive (`user@host`, `refs="menu@toggle"`)
        $._at_text,
        token(prec(-1, /@[a-zA-Z\d]*[^\(-]/)),
        // orphan tags
        token(prec(-2, /[{}!@()?,-]/)),
        token(
          prec(
            -1,
            /[^\s(){!}@-]([^<>(){!}@,?]*[^<>{!}()@?,-])?/
            // general text
          )
        )
      )
    ),
    _singly_quoted_attribute_text: ($) => prec.right(
      repeat1(
        choice(
          $._escaped_directive,
          $._at_text,
          $._attribute_value_marker,
          // Whitespace is a token of its own, at a higher precedence than the
          // separator the lexer can also read it as: otherwise ` {{ $a }}`
          // and ` @if(...)` start at the whitespace before them.
          token(prec(1, /\s+/)),
          token(prec(-2, /[{}]/)),
          token(prec(-1, /[^'{}\s]/))
        )
      )
    ),
    _doubly_quoted_attribute_text: ($) => prec.right(
      repeat1(
        choice(
          $._escaped_directive,
          $._at_text,
          $._attribute_value_marker,
          // Whitespace is a token of its own, at a higher precedence than the
          // separator the lexer can also read it as: otherwise ` {{ $a }}`
          // and ` @if(...)` start at the whitespace before them.
          token(prec(1, /\s+/)),
          token(prec(-2, /[{}]/)),
          token(prec(-1, /[^"{}\s]/))
        )
      )
    )
  }
});
export {
  grammar_default as default
};
/**
 * @file HTML grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */
/**
 * @file Blade grammar for tree-sitter
 * @author Emran Mashhadi Ramezan <2t5ukanu@duck.com>
 * @license MIT
 */
