/**
 * @file Tree-sitter grammar definition
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 * @see {@link https://tree-sitter.github.io/tree-sitter/creating-parsers}
 */

import HTML from 'tree-sitter-html/grammar.js';

export default grammar(HTML, {
  name: 'vue',

  externals: ($, original) => original.concat([
    $._template_start_tag_name,
    $._text_fragment,
    $._interpolation_text,
    $._v_pre,
  ]),

  rules: {
    // The HTML base grammar's node list, without its text alternatives (`&` and
    // `<` as text, RCDATA text): text here is the scanner's `_text_fragment`.
    _node: $ => choice(
      $.doctype,
      $.entity,
      $.text,
      alias($._rcdata_text, $.text),
      $.element,
      $.script_element,
      $.style_element,
      $.erroneous_end_tag,
      $.template_element,
      $.interpolation,
    ),

    template_element: $ => seq(
      alias($.template_start_tag, $.start_tag),
      repeat($._node),
      $.end_tag,
    ),

    start_tag: $ => seq(
      '<',
      alias($._start_tag_name, $.tag_name),
      repeat($._attribute),
      '>',
    ),

    script_start_tag: $ => seq(
      '<',
      alias($._script_start_tag_name, $.tag_name),
      repeat($._attribute),
      '>',
    ),

    style_start_tag: $ => seq(
      '<',
      alias($._style_start_tag_name, $.tag_name),
      repeat($._attribute),
      '>',
    ),

    template_start_tag: $ => seq(
      '<',
      alias($._template_start_tag_name, $.tag_name),
      repeat($._attribute),
      '>',
    ),

    self_closing_tag: $ => seq(
      '<',
      alias(choice(
        $._start_tag_name,
        $._template_start_tag_name,
        // `<style scoped />`, `<script setup />` (empty blocks).
        $._script_start_tag_name,
        $._style_start_tag_name,
      ), $.tag_name),
      repeat($._attribute),
      '/>',
    ),

    // The Vue compiler ignores everything between an end tag's name and `>`:
    // attributes (`</v-container fluid>`), or even a stray `</x` left before it.
    end_tag: $ => seq(
      '</',
      alias($._end_tag_name, $.tag_name),
      repeat(alias($._end_tag_attribute, $.attribute)),
      '>',
    ),

    _end_tag_attribute: $ => seq(
      alias(/[^>"'=\s][^>"'=\s]*/, $.attribute_name),
      optional(seq(
        '=',
        choice($.attribute_value, $.quoted_attribute_value),
      )),
    ),


    text: $ => $._text_fragment,

    interpolation: $ => seq(
      '{{',
      optional(alias($._interpolation_text, $.raw_text)),
      '}}',
    ),

    _attribute: $ => choice(
      $.attribute,
      $.directive_attribute,
    ),

    // The base's attribute name, below every other token: where a directive
    // argument can follow without whitespace, the argument is preferred to an
    // attribute name that would run on (`v-on:update:model-value`). Raising the
    // argument instead would let error recovery read any run of characters, such
    // as `{{{{…`, as one argument (time quadratic in the length of the run).
    attribute_name: (_, original) => token(prec(-1, original)),

    // Vue reads a directive argument up to whitespace, `/`, `>`, `=` or `.`:
    // it may hold `:` (`@update:model-value`), which the tree keeps as a
    // separator, or be empty (`v-bind:="attrs"`, `:="attrs"`, `@.stop="f"`).
    // A slot name keeps its dots (`#item.name`, `v-slot:item.name`).
    directive_attribute: $ => prec.right(choice(
      seq(
        choice(
          seq($.directive_name, repeat(seq(immediateLiterals(1, ':'), optional($._directive_argument)))),
          // Vue compiles nothing inside an element that holds `v-pre`.
          seq(alias(token(prec(1, 'v-pre')), $.directive_name), $._v_pre),
          seq(
            alias(token(prec(1, 'v-slot')), $.directive_name),
            repeat(seq(immediateLiterals(1, ':'), optional($._slot_argument))),
          ),
          seq(
            tokenLiterals(1, ':', '.', '@'),
            choice(alias($._shorthand_argument, $.directive_value), $.dynamic_directive_value),
            repeat(seq(immediateLiterals(1, ':'), optional($._directive_argument))),
          ),
          seq(
            tokenLiterals(1, '#'),
            $._slot_argument,
            repeat(seq(immediateLiterals(1, ':'), optional($._slot_argument))),
          ),
        ),
        optional($.directive_modifiers),
        optional($._directive_attribute_value),
      ),
      // A shorthand without an argument still has modifiers or a value.
      seq(
        tokenLiterals(1, ':', '.', '@', '#'),
        choice(
          seq($.directive_modifiers, optional($._directive_attribute_value)),
          $._directive_attribute_value,
        ),
      ),
    )),

    _directive_attribute_value: $ => seq(
      '=',
      choice($.attribute_value, $.quoted_attribute_value),
    ),

    _directive_argument: $ => choice($.directive_value, $.dynamic_directive_value),

    _slot_argument: $ => choice(alias($._slot_name, $.directive_value), $.dynamic_directive_value),

    directive_name: _ => token(prec(1, /v-[^<>'"=/\s:.]+/)),

    // A leading `[` opens a dynamic argument instead.
    directive_value: _ => token.immediate(/[^<>"'/=\s:.\[][^<>"'/=\s:.]*/),

    // After a shorthand, Vue also reads an argument that starts with `:`
    // (`::foo`, `::`).
    _shorthand_argument: _ => token.immediate(prec(1, choice(/:[^<>"'/=\s.\[]*/, /[^<>"'/=\s:.\[][^<>"'/=\s:.]*/))),

    _slot_name: _ => token.immediate(prec(1, /[^<>"'/=\s:\[][^<>"'/=\s:]*/)),

    dynamic_directive_value: $ => seq(
      token.immediate(prec(1, '[')),
      optional($.dynamic_directive_inner_value),
      token.immediate(']'),
    ),

    dynamic_directive_inner_value: _ => token.immediate(/[^<>"'/=\s\]]+/),

    directive_modifiers: $ => repeat1(seq(token.immediate(prec(1, '.')), $.directive_modifier)),

    directive_modifier: _ => token.immediate(/[^<>"'/=\s.]+/),
  },
});

/**
 *
 * Turns a list of rules into a choice of immediate rule
 *
 * @param {number} precedence
 *
 * @param {(RegExp|String)[]} literals
 *
 * @return {ChoiceRule}
 */
function immediateLiterals(precedence, ...literals) {
  return choice(...literals.map(l => token.immediate(prec(precedence, l))));
}

/**
 *
 * Turns a list of rules into a choice of aliased token rules
 *
 * @param {number} precedence
 *
 * @param {(RegExp|String)[]} literals
 *
 * @return {ChoiceRule}
 */
function tokenLiterals(precedence, ...literals) {
  return choice(...literals.map(l => token(prec(precedence, l))));
}
