/**
 * @file Blade grammar for tree-sitter
 * @author Emran Mashhadi Ramezan <2t5ukanu@duck.com>
 * @license MIT
 */

import NodeMap from "./NodeMap.ts";
import html from "../tree-sitter-html/grammar.js";

const nodes = new NodeMap();

/// <reference types="tree-sitter-cli/dsl" />

export default grammar(html, {
  name: "blade",
  // Appended to tree-sitter-html's external tokens (see src/scanner.c):
  // `@name(...)` custom directives that have no `@endname`, and `@name` text.
  // `_attribute_value_marker` is never produced: it tells the scanner it is
  // inside a quoted attribute value.
  externals: ($, original) =>
    original.concat([
      $._custom_directive,
      $._at_text,
      $._attribute_value_marker,
      $._at_attribute_name,
    ]),

  rules: {
    // The entire grammar
    _node: ($) =>
      choice(
        ...nodes.add(
          // tree-sitter-html
          $.doctype,
          $.entity,
          $.text,
          $.element,
          $.script_element,
          $.style_element,
          $.erroneous_end_tag,
          // tree-sitter-blade
          $.keyword,
          $.php_statement,
          $._inline_directive,
          $.comment,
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
          $.conditional,
        ),
      ),
    // ------------------

    // https://stackoverflow.com/questions/13014947/regex-to-match-a-c-style-multiline-comment/36328890#36328890
    comment: (_) => token(seq("{{--", /[^-]*-+([^}-][^-]*-+)*/, "}}")),

    // !keywords
    keyword: ($) =>
      alias(
        choice(
          "@csrf",
          "@viteReactRefresh",
          "@livewireStyles",
          "@livewireScripts",
          "@livewireScriptConfig",
          "@parent",
          "@inertia",
          "@inertiaHead",
          // log1x/sage-directives #77
          "@routes",
          "@permalink",
          "@title",
          "@content",
          "@excerpt",
          // WireUI
          "@wireUiScripts",
        ),
        $.directive,
      ),
    // ! PHP Statements
    php_statement: ($) =>
      choice($._escaped, $._unescaped, $._setup, $._raw, $._php),

    // From tree-sitter-php
    // The closing `?>` is optional at the end of a file, as in PHP.
    _php: ($) =>
      prec.right(
        seq(
          $.php_tag,
          optional(alias($.text, $.php_only)),
          optional($.php_end_tag),
        ),
      ),

    php_tag: (_) => /<\?([pP][hH][pP]|=)?/,
    php_end_tag: (_) => "?>",
    // --------------------

    _escaped: ($) =>
      seq(
        "{{",
        optional(alias($.text, $.php_only)),
        "}}",
      ),
    _unescaped: ($) =>
      seq(
        "{!!",
        optional(alias($.text, $.php_only)),
        "!!}",
      ),

    // ! raw php
    _raw: ($) => choice($._inline_raw, $._multi_line_raw),

    _inline_raw: ($) => seq(alias("@php", $.directive), $._directive_parameter),

    _multi_line_raw: ($) =>
      seq(
        alias("@php", $.directive_start),
        optional(alias($.text, $.php_only)),
        alias("@endphp", $.directive_end),
      ),

    // tree-sitter-html override
    attribute: ($) =>
      choice(
        $._blade_attribute,
        $._html_attribute,
        $.php_statement,
        alias($._attribute_conditional, $.conditional),
        // `<div @yield('attrs')>`
        $._inline_directive,
      ),
    // `<option @if($x) selected @else disabled @endif>`: a conditional whose
    // branches are attributes.
    _attribute_conditional: ($) =>
      seq(
        alias(
          choice(
            "@if",
            "@unless",
            "@isset",
            "@empty",
            "@auth",
            "@guest",
            "@can",
            "@cannot",
            "@canany",
            "@error",
            "@env",
            "@feature",
          ),
          $.directive_start,
        ),
        optional($._directive_parameter),
        // Components sometimes emit markup or loop between attributes.
        repeat(choice($.attribute, $.conditional_keyword, $.element, $.loop)),
        alias(
          choice(
            "@endif",
            "@endunless",
            "@endisset",
            "@endempty",
            "@endauth",
            "@endguest",
            "@endcan",
            "@endcannot",
            "@endcanany",
            "@enderror",
            "@endenv",
            "@endfeature",
          ),
          $.directive_end,
        ),
      ),
    // Stops before `{{` / `{!!`: `x-on:{{ $event }}="..."` is a name and an echo.
    attribute_name: (_) =>
      token(prec(-1, /([^<>"'/=\s{]|\{[^<>"'/=\s{!])+/)),

    attribute_value: (_) => token(prec(-1, /[^<>"'/=\s]+/)),
    quoted_attribute_value: ($) =>
      choice(
        seq(
          "'",
          optional(
            repeat(
              choice(
                $.php_statement,
                $.conditional,
                $._inline_directive,
                $.comment,
                alias($._singly_quoted_attribute_text, $.attribute_value),
              ),
            ),
          ),
          "'",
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
                alias($._doubly_quoted_attribute_text, $.attribute_value),
              ),
            ),
          ),
          '"',
        ),
      ),

    // utilised from tree-sitter-html
    _html_attribute: ($) =>
      seq(
        choice(
          $.attribute_name,
          // `@click.prevent="..."` (Vue/Alpine), told apart from directives by
          // the scanner: `@cancel` is no `@can`.
          alias($._at_attribute_name, $.attribute_name),
        ),
        // `x-trap{{ $modifier }}="open"`: echoes glued to the name
        repeat(alias($._attribute_name_echo, $.php_statement)),
        optional(
          seq(
            "=",
            // `:required={{ $required ? 'true' : 'false' }}`
            choice(
              $.attribute_value,
              $.quoted_attribute_value,
              $.php_statement,
            ),
          ),
        ),
      ),

    _attribute_name_echo: ($) =>
      seq(
        alias(token.immediate(prec(1, "{{")), "{{"),
        optional(alias($.text, $.php_only)),
        "}}",
      ),

    // tree-sitter-html override: also an element whose tag name is an echo,
    // `<{{ $tag }} class="x">...</{{ $tag }}>` (the scanner's tag stack does
    // not see it).
    element: ($, original) =>
      choice(
        original,
        seq(
          alias($._dynamic_start_tag, $.start_tag),
          repeat($._node),
          alias($._dynamic_end_tag, $.end_tag),
        ),
      ),
    _dynamic_start_tag: ($) =>
      seq("<", $.php_statement, repeat($.attribute), ">"),
    _dynamic_end_tag: ($) => seq("</", $.php_statement, ">"),

    // ! Conditional Blade Attribute Directives
    _blade_attribute: ($) =>
      seq(
        alias(
          choice(
            "@class",
            "@style",
            "@checked",
            "@selected",
            "@disabled",
            "@readonly",
            "@required",
          ),
          $.directive,
        ),
        $._directive_parameter,
      ),

    // !inline directives
    _inline_directive: ($) =>
      seq(
        alias(
          choice(
            "@include",
            "@includeIf",
            "@includeWhen",
            "@includeUnless",
            "@includeFirst",
            "@extends",
            "@yield",
            "@method",
            "@inject",
            "@each",
            "@vite",
            "@livewire",
            "@aware",
            "@servers",
            "@import",
            "@js",
            "@svg",
            "@props",
            "@use",
            "@stack",
            // log1x/sage-directives #77
            "@asset",
            "@json",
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
            $._custom_directive,
          ),
          $.directive,
        ),
        $._directive_parameter,
      ),

    // !nested directives

    fragment: ($) =>
      seq(
        alias("@fragment", $.directive_start),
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
                $.once,
              ),
            ),
          ),
        ),
        alias("@endfragment", $.directive_end),
      ),

    // ! section
    section: ($) =>
      choice(
        seq(
          alias("@section", $.directive),
          "(",
          alias(/[^,()]+/, $.parameter),
          ",",
          // `@section('class', 'a ' . (cond() ? 'b' : ''))`
          repeat1($.parameter),
          ")",
        ),
        seq(
          alias("@section", $.directive_start),
          "(",
          alias(/[^,()]+/, $.parameter),
          ")",
          optional(
            repeat1(
              choice(
                ...nodes.without(
                  $.doctype,
                  $.section,
                  $.once,
                  $.envoy,
                  $.fragment,
                ),
              ),
            ),
          ),
          alias(/@(end[sS]ection|show|stop|overwrite|append)/, $.directive_end),
        ),
      ),

    once: ($) =>
      seq(
        alias("@once", $.directive_start),
        optional(
          repeat1(
            choice(...nodes.without($.doctype, $.envoy, $.section)),
          ),
        ),
        alias("@endonce", $.directive_end),
      ),

    verbatim: ($) =>
      seq(
        alias("@verbatim", $.directive_start),
        optional(
          repeat1(
            choice(...nodes.without($.doctype, $.livewire, $.envoy)),
          ),
        ),
        alias("@endverbatim", $.directive_end),
      ),

    stack: ($) =>
      choice(
        $._push,
        $._pushOnce,
        $._pushIf,
        $._prepend,
        $._prependOnce,
      ),

    _push: ($) =>
      seq(
        alias("@push", $.directive_start),
        $._directive_parameter,
        optional(
          repeat1(
            choice(
              ...nodes.without(
                $.doctype,
                $.envoy,
                $.livewire,
                $.loop,
                $._loop_operator,
                $.conditional,
                $.stack,
                $.once,
                $.fragment,
                $.section,
                $.verbatim,
              ),
            ),
          ),
        ),
        alias(choice("@endpush", /@end[pP]ush/), $.directive_end),
      ),

    _pushOnce: ($) =>
      seq(
        alias(choice("@pushOnce", /@[pP]ush[oO]nce/), $.directive_start),
        $._directive_parameter,
        optional(
          repeat1(
            choice(
              ...nodes.without(
                $.doctype,
                $.envoy,
                $.livewire,
                $.loop,
                $._loop_operator,
                $.conditional,
                $.stack,
                $.once,
                $.fragment,
                $.section,
                $.verbatim,
              ),
            ),
          ),
        ),
        alias(choice("@endPushOnce", /@end[pP]ush[oO]nce/), $.directive_end),
      ),

    _pushIf: ($) =>
      seq(
        alias(choice("@pushIf", /@[pP]ush[iI]f/), $.directive_start),
        $._directive_parameter,
        optional(
          repeat1(
            choice(
              ...nodes.without(
                $.doctype,
                $.envoy,
                $.livewire,
                $.loop,
                $._loop_operator,
                $.conditional,
                $.stack,
                $.once,
                $.fragment,
                $.section,
                $.verbatim,
              ),
            ),
          ),
        ),
        alias(choice("@endPushIf", /@end[pP]ush[iI]f/), $.directive_end),
      ),

    _prepend: ($) =>
      seq(
        alias("@prepend", $.directive_start),
        $._directive_parameter,
        optional(
          repeat1(
            choice(
              ...nodes.without(
                $.doctype,
                $.envoy,
                $.livewire,
                $.loop,
                $._loop_operator,
                $.conditional,
                $.stack,
                $.once,
                $.fragment,
                $.section,
                $.verbatim,
              ),
            ),
          ),
        ),
        alias(choice("@endprepend", /@end[pP]repend/), $.directive_end),
      ),

    _prependOnce: ($) =>
      seq(
        alias(choice("@prependOnce", /@[pP]repend[oO]nce/), $.directive_start),
        $._directive_parameter,
        optional(
          repeat1(
            choice(
              ...nodes.without(
                $.doctype,
                $.envoy,
                $.livewire,
                $.loop,
                $._loop_operator,
                $.conditional,
                $.stack,
                $.once,
                $.fragment,
                $.section,
                $.verbatim,
              ),
            ),
          ),
        ),
        alias(choice("@endPrependOnce", /@end[pP]repend[oO]nce/), $.directive_end),
      ),

    // !Conditionals
    conditional: ($) =>
      choice(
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
        $._custom,
      ),

    // used in the conditional body rules
    conditional_keyword: ($) =>
      choice(
        alias("@else", $.directive),
        seq(
          alias(/@(elseif|else[a-zA-Z]+)/, $.directive),
          $._directive_parameter,
        ),
      ),

    _if: ($) =>
      seq(
        alias("@if", $.directive_start),
        $._conditional_directive_body,
        alias("@endif", $.directive_end),
      ),

    _unless: ($) =>
      seq(
        alias("@unless", $.directive_start),
        $._conditional_directive_body,
        alias("@endunless", $.directive_end),
      ),

    _isset: ($) =>
      seq(
        alias("@isset", $.directive_start),
        $._conditional_directive_body,
        alias("@endisset", $.directive_end),
      ),

    _empty: ($) =>
      seq(
        alias("@empty", $.directive_start),
        $._conditional_directive_body,
        alias("@endempty", $.directive_end),
      ),

    _auth: ($) =>
      seq(
        alias("@auth", $.directive_start),
        $._conditional_body_with_optional_parameter,
        alias("@endauth", $.directive_end),
      ),

    _guest: ($) =>
      seq(
        alias("@guest", $.directive_start),
        $._conditional_body_with_optional_parameter,
        alias("@endguest", $.directive_end),
      ),

    _production: ($) =>
      seq(
        alias("@production", $.directive_start),
        optional($._conditonal_body),
        alias("@endproduction", $.directive_end),
      ),

    _env: ($) =>
      seq(
        alias("@env", $.directive_start),
        $._conditional_directive_body,
        alias("@endenv", $.directive_end),
      ),

    _hasSection: ($) =>
      seq(
        alias("@hasSection", $.directive_start),
        $._conditional_directive_body,
        alias("@endif", $.directive_end),
      ),

    _sectionMissing: ($) =>
      seq(
        alias("@sectionMissing", $.directive_start),
        $._conditional_directive_body,
        alias("@endif", $.directive_end),
      ),

    _error: ($) =>
      seq(
        alias("@error", $.directive_start),
        $._conditional_directive_body,
        alias("@enderror", $.directive_end),
      ),

    // !Authorisation Directives
    _authorization: ($) => choice($._can, $._canany, $._cannot),

    _can: ($) =>
      seq(
        alias("@can", $.directive_start),
        $._conditional_directive_body,
        alias("@endcan", $.directive_end),
      ),

    _cannot: ($) =>
      seq(
        alias("@cannot", $.directive_start),
        $._conditional_directive_body,
        alias("@endcannot", $.directive_end),
      ),
    _canany: ($) =>
      seq(
        alias("@canany", $.directive_start),
        $._conditional_directive_body,
        alias("@endcanany", $.directive_end),
      ),
    // !Laravel Pennant
    _feature: ($) =>
      seq(
        alias("@feature", $.directive_start),
        $._conditional_directive_body,
        alias("@endfeature", $.directive_end),
      ),

    // !Custom if Statements
    _custom: ($) =>
      seq(
        choice(
          alias(/@unless[a-zA-Z\d]+/, $.directive_start),
          alias(token(prec(-1, /@[a-zA-Z\d]+/)), $.directive_start),
        ),
        $._conditional_directive_body,
        alias(token(prec(1, /@end[a-zA-Z\d]+/)), $.directive_end),
      ),

    // !switch
    switch: ($) =>
      seq(
        alias("@switch", $.directive_start),
        $._directive_parameter,
        repeat($._case),
        optional(
          seq(
            alias("@default", $.directive),
            repeat1(
              choice(
                ...nodes.without(
                  $.doctype,
                  $.section,
                  $.once,
                  $.stack,
                  $.verbatim,
                  $.envoy,
                  $.fragment,
                  $.switch,
                ),
              ),
            ),
          ),
        ),
        alias("@endswitch", $.directive_end),
      ),
    _case: ($) =>
      seq(
        alias("@case", $.directive),
        $._directive_parameter,
        optional(
          repeat1(
            choice(
              ...nodes.without(
                $.doctype,
                $.section,
                $.once,
                $.stack,
                $.verbatim,
                $.envoy,
                $.fragment,
                $.switch,
              ),
            ),
          ),
        ),
        optional(alias("@break", $.directive)),
      ),

    // !Loops
    loop: ($) => choice($._for, $._foreach, $._forelse, $._while),

    _loop_operator: ($) =>
      choice(
        seq(
          alias(/@(continue|break)/, $.directive),
          optional($._directive_parameter),
        ),
        alias("@empty", $.directive),
      ),

    _for: ($) =>
      seq(
        alias("@for", $.directive_start),
        $._loop_directive_body,
        alias("@endfor", $.directive_end),
      ),

    _foreach: ($) =>
      seq(
        alias("@foreach", $.directive_start),
        $._loop_directive_body,
        alias("@endforeach", $.directive_end),
      ),

    _forelse: ($) =>
      seq(
        alias("@forelse", $.directive_start),
        $._loop_directive_body,
        alias("@endforelse", $.directive_end),
      ),

    _while: ($) =>
      seq(
        alias("@while", $.directive_start),
        $._loop_directive_body,
        alias("@endwhile", $.directive_end),
      ),

    // !envoy
    envoy: ($) => choice($._task, $._story, $._hooks),

    _setup: ($) =>
      seq(
        alias("@setup", $.directive_start),
        optional(alias($.text, $.php_only)),
        alias("@endsetup", $.directive_end),
      ),

    _task: ($) =>
      seq(
        alias("@task", $.directive_start),
        $._envoy_directive_body,
        alias("@endtask", $.directive_end),
      ),

    _story: ($) =>
      seq(
        alias("@story", $.directive_start),
        $._envoy_directive_body,
        alias("@endstory", $.directive_end),
      ),

    _hooks: ($) =>
      choice(
        $._before,
        $._after,
        $._envoy_error,
        $._success,
        $._finished,
      ),

    _before: ($) =>
      seq(
        alias("@before", $.directive_start),
        optional(repeat($._notification)),
        alias("@endbefore", $.directive_end),
      ),
    _after: ($) =>
      seq(
        alias("@after", $.directive_start),
        optional(repeat($._notification)),
        alias("@endafter", $.directive_end),
      ),
    _envoy_error: ($) =>
      seq(
        alias("@error", $.directive_start),
        optional(repeat($._notification)),
        alias("@enderror", $.directive_end),
      ),
    _success: ($) =>
      seq(
        alias("@success", $.directive_start),
        optional(repeat($._notification)),
        alias("@endsuccess", $.directive_end),
      ),
    _finished: ($) =>
      seq(
        alias("@finished", $.directive_start),
        optional(repeat($._notification)),
        alias("@endfinished", $.directive_end),
      ),

    // !envoy:notification
    _notification: ($) =>
      seq(
        alias(
          /@(slack|discord|telegram|microsoftTeams)/,
          $.directive,
        ),
        $._directive_parameter,
      ),
    // !livewire 🪼
    livewire: ($) =>
      choice($._persist, $._teleport, $._volt, $._script, $._assets),
    _persist: ($) =>
      seq(
        alias("@persist", $.directive_start),
        $._directive_parameter,
        repeat1(
          choice(
            $.entity,
            $.text,
            $.element,
            $.php_statement,
            $.conditional,
          ),
        ),
        alias("@endpersist", $.directive_end),
      ),
    _teleport: ($) =>
      seq(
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
              $.stack,
            ),
          ),
        ),
        alias("@endteleport", $.directive_end),
      ),
    _volt: ($) =>
      seq(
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
              $.stack,
            ),
          ),
        ),
        alias("@endvolt", $.directive_end),
      ),
    _script: ($) =>
      seq(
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
              $.stack,
            ),
          ),
        )),
        alias("@endscript", $.directive_end),
      ),
    _assets: ($) =>
      seq(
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
              $.stack,
            ),
          ),
        )),
        alias("@endassets", $.directive_end),
      ),

    /*-----------------------------------*
    /  Do NOT change below this line
    /  without running tests
    /  This is the engine
    /*----------------------------------*/

    // !conditional helpers

    _conditonal_body: ($) =>
      repeat1(choice(...nodes.with($.conditional_keyword).all())),

    _conditional_directive_body: ($) =>
      seq($._directive_parameter, optional($._conditonal_body)),

    _conditional_body_with_optional_parameter: ($) =>
      seq(optional($._directive_parameter), $._conditonal_body),

    // ! envoy helpers
    _envoy_if: ($) =>
      seq(
        alias("@if", $.directive_start),
        $._directive_parameter,
        choice($.conditional_keyword, $._envoy_body),
        alias("@endif", $.directive_end),
      ),

    _envoy_body: ($) => repeat1(choice($.text, $._envoy_if, $._escaped)),
    _envoy_directive_body: ($) =>
      seq($._directive_parameter, optional($._envoy_body)),

    // !loop helpers
    _loop_body: ($) =>
      repeat1(
        choice(
          ...nodes
            .with($._loop_operator)
            .without(
              $.doctype,
              $.envoy,
              $.livewire,
              $.section,
              $.fragment,
              $.once,
              $.verbatim,
              $.stack,
            ),
        ),
      ),

    _loop_directive_body: ($) =>
      seq($._directive_parameter, optional($._loop_body)),

    // !directive parameter
    _directive_parameter: ($) =>
      seq(
        "(",
        optional(repeat($.parameter)),
        ")",
      ),

    // !parenthesis balancing - for functions/casts
    parameter: ($) => choice(/[^()]+/, $._nested_parenthases),
    _nested_parenthases: ($) => seq("(", repeat($.parameter), ")"),

    text: ($) => prec.right(repeat1($._text)),
    // hidden to reduce AST noise in php_only #39
    // It is selectively unhidden for other areas

    // escaped blade directives e.g. @@if, @@csrf
    _escaped_directive: (_) => token(prec(1, /@@[a-zA-Z\d]*/)),

    // Create alternative text rep for php_only
    _text: ($) =>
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
            /[^\s(){!}@-]([^<>(){!}@,?]*[^<>{!}()@?,-])?/, // general text
          ),
        ),
      ),

    _singly_quoted_attribute_text: ($) =>
      prec.right(
        repeat1(
          choice(
            $._escaped_directive,
            $._at_text,
            $._attribute_value_marker,
            token(prec(-2, /[{}]/)),
            token(prec(-1, /[^'{}]/)),
          ),
        ),
      ),
    _doubly_quoted_attribute_text: ($) =>
      prec.right(
        repeat1(
          choice(
            $._escaped_directive,
            $._at_text,
            $._attribute_value_marker,
            token(prec(-2, /[{}]/)),
            token(prec(-1, /[^"{}]/)),
          ),
        ),
      ),
  },
});
