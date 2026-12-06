"use strict";
/*
 * MIT License
 *
 * Copyright (c) 2021 alex-pinkus
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const PRECS = {
  // The binary operators, in Swift's order (its standard library's precedence groups):
  disjunction: 3, // ||
  conjunction: 4, // &&
  equality: 5, // == (ComparisonPrecedence, as are the next two)
  comparison: 6, // <
  // An operator the scanner lexes as `custom_operator`: the comparisons it takes from
  // the standard library (`!=`, `<=`, `>=`, `===`, `~=`) as well as user-defined ones.
  infix_operations: 6,
  nil_coalescing: 8, // ??
  check: 9, // is (CastingPrecedence, with `as`)
  as: 9,
  // RangeFormationPrecedence (`..<`, `...`) sits between casting and addition.
  range: 10,
  addition: 11, // + - | ^
  multiplication: 12, // * / % &
  bitwise_shift: 13, // << >>
  // Prefix operators bind tighter than any binary operator (`-a * b` is `(-a) * b`,
  // `~a & b` is `(~a) & b`) and looser than calls (`!f()` is `!(f())`).
  prefix_operations: 14,
  // Above every binary and prefix operator: see `call_expression`.
  call_with_arguments: 15,
  // `x!`, `x++`
  postfix_operations: 16,
  // `!a.b` keeps the navigation inside the prefix.
  navigation: 17,
  // Highest: an implicit member (`.foo`) is complete before anything applies to it, as in Swift's
  // tree: `.foo(x)` calls `.foo`, `.a.b` is the member `b` of `.a`.
  implicit_member: 18,
  block: 2,
  loop: 1,
  keypath: 1,
  parameter_pack: 1,
  control_transfer: 0,
  tuple: -1,
  if: -1,
  switch: -1,
  do: -1,
  fully_open_range: -1,
  // `a...` with nothing after it: below a closed range, so `0...(n / 2)` and `.min ... .max` are ranges, not a call
  // or a member of `0...`; above the operators that a range binds tighter than, so `a == b...` and `a == b...c`
  // compare `a` with a range.
  open_end_range: 9,
  expr: -1,
  ty: -1,
  call: -2,
  // One notch above the `if_false` operand's reduction (`ternary_binary_suffix`), so the `?` of
  // `a ? b : c ? d : e` nests to the right as Swift's TernaryPrecedence does, while a `{` after `c`
  // still ends the ternary (`if a ? b : c { }`).
  ternary: -1,
  try: -2,
  call_suffix: -2,
  range_suffix: -2,
  ternary_binary_suffix: -2,
  await: -2,
  consume: -2,
  unsafe: -2,
  assignment: -3,
  comment: -3,
  lambda: -3,
  regex: -4,
};

const DYNAMIC_PRECS = {
  call: 1,
};

const DEC_DIGITS = token(sep1(/[0-9]+/, /_+/));
const HEX_DIGITS = token(sep1(/[0-9a-fA-F]+/, /_+/));
const OCT_DIGITS = token(sep1(/[0-7]+/, /_+/));
const BIN_DIGITS = token(sep1(/[01]+/, /_+/));
const REAL_EXPONENT = token(seq(/[eE]/, optional(/[+-]/), DEC_DIGITS));
const HEX_REAL_EXPONENT = token(seq(/[pP]/, optional(/[+-]/), DEC_DIGITS));

// fork.15: Swift's own identifier characters, beyond the Unicode properties below (`identifier-head` in The Swift
// Programming Language, Lexical Structure, as Swift's lexer has them): `y²`, `x₁`, `①`. After the first character,
// the combining marks too (`identifier-character`). A `\u` escape holds four hex digits, a `\U` one eight.
const SWIFT_IDENTIFIER_HEAD = [
  "\\u00A8\\u00AA\\u00AD\\u00AF\\u00B2-\\u00B5\\u00B7-\\u00BA\\u00BC-\\u00BE\\u00C0-\\u00D6\\u00D8-\\u00F6",
  "\\u00F8-\\u02FF\\u0370-\\u167F\\u1681-\\u180D\\u180F-\\u1DBF\\u1E00-\\u1FFF\\u200B-\\u200D",
  "\\u202A-\\u202E\\u203F-\\u2040\\u2054\\u2060-\\u20CF\\u2100-\\u218F\\u2460-\\u24FF\\u2776-\\u2793",
  "\\u2C00-\\u2DFF\\u2E80-\\u2FFF\\u3004-\\u3007\\u3021-\\u302F\\u3031-\\u303F\\u3040-\\uD7FF",
  "\\uF900-\\uFD3D\\uFD40-\\uFDCF\\uFDF0-\\uFE1F\\uFE30-\\uFE44\\uFE47-\\uFFF8\\U00010000-\\U0001FFFD",
  "\\U00020000-\\U0002FFFD\\U00030000-\\U0003FFFD\\U00040000-\\U0004FFFD\\U00050000-\\U0005FFFD",
  "\\U00060000-\\U0006FFFD\\U00070000-\\U0007FFFD\\U00080000-\\U0008FFFD\\U00090000-\\U0009FFFD",
  "\\U000A0000-\\U000AFFFD\\U000B0000-\\U000BFFFD\\U000C0000-\\U000CFFFD\\U000D0000-\\U000DFFFD",
  "\\U000E0000-\\U000EFFFD",
].join("");
const SWIFT_IDENTIFIER_CHARACTER = SWIFT_IDENTIFIER_HEAD + "\\u0300-\\u036F\\u1DC0-\\u1DFF\\u20D0-\\u20FF\\uFE20-\\uFE2F";

var LEXICAL_IDENTIFIER;

if (tree_sitter_version_supports_emoji()) {
  // After its first character an identifier may also hold `$`, as Swift's lexer allows: the
  // `_$observationRegistrar` that the `@Observable` macro generates.
  LEXICAL_IDENTIFIER = new RegExp(
    `[_\\p{XID_Start}\\p{Emoji}${SWIFT_IDENTIFIER_HEAD}&&[^0-9#*]](\\p{EMod}|\\x{FE0F}\\x{20E3}?)?` +
      `([_$\\p{XID_Continue}\\p{Emoji}\\x{200D}${SWIFT_IDENTIFIER_CHARACTER}&&[^#*]](\\p{EMod}|\\x{FE0F}\\x{20E3}?)?)*`
  );
} else {
  LEXICAL_IDENTIFIER = new RegExp(
    `[_\\p{XID_Start}${SWIFT_IDENTIFIER_HEAD}][_$\\p{XID_Continue}${SWIFT_IDENTIFIER_CHARACTER}]*`
  );
}

module.exports = grammar({
  name: "swift",
  conflicts: ($) => [
    // @Type(... could either be an annotation constructor invocation or an annotated expression
    [$.attribute],
    // `{ (@A(x) ...`: a closure parameter's attribute, or a type's in a parenthesized type
    // (`(@convention(c) (Int) -> Int).self`).
    [$.attribute, $._type_attribute],
    [$._attribute_argument],
    // Is `foo { ... }` a constructor invocation or function invocation?
    [$._simple_user_type, $._expression],
    // fork.15: `Pointer<`, a generic type, a comparison, or an optional generic type (`Pointer<Int8>?.self`, see
    // `_optional_generic_type`)
    [$._simple_user_type, $._expression, $._generic_type_name],
    [$._simple_user_type, $._generic_type_name],
    // To support nested types A.B not being interpreted as `(navigation_expression ... (type_identifier)) (navigation_suffix)`
    [$._navigable_user_type],
    // `.make<Int>()`: a generic member, or a comparison of `.make`.
    [$._simple_user_type, $._implicit_member_name],
    // `[A.B` starts an array type (`[A.B]()`) or an array literal (`[A.B.c]`).
    [$.user_type, $._navigable_user_type],
    // How to tell the difference between Foo.bar(with:and:), and Foo.bar(with: smth, and: other)? You need GLR
    [$.value_argument],
    // { (foo, bar) ...
    [$._expression, $.lambda_parameter],
    [$._primary_expression, $.lambda_parameter],
    // (start: start, end: end)
    [$._tuple_type_item_identifier, $.tuple_expression],
    // After a `{` in a function or switch context, it's ambigous whether we're starting a set of local statements or
    // applying some modifiers to a capture or pattern.
    [$.modifiers],
    // Inside a switch case, an attribute or modifier after a statement could start either the next statement or the
    // next case's modifiers (`@unknown default:`).
    [$.statements],
    // `+(...)` is ambigously either "call the function produced by a reference to the operator `+`" or "use the unary
    // operator `+` on the result of the parenthetical expression."
    [$._additive_operator, $._prefix_unary_operator],
    [$._referenceable_operator, $._prefix_unary_operator],
    // `{ [self, b, c] ...` could be a capture list or an array literal depending on what else happens.
    [$.capture_list_item, $._expression],
    [$.capture_list_item, $._expression, $._simple_user_type],
    [$._primary_expression, $.capture_list_item],
    // a ? b : c () could be calling c(), or it could be calling a function that's produced by the result of
    // `(a ? b : c)`. We have a small hack to force it to be the former of these by intentionally introducing a
    // conflict.
    [$._call_suffix_with_arguments, $.expr_hack_at_ternary_binary_call_suffix],
    // `foo() { }` is one call with a trailing closure, or a call followed by something else that opens with `{`
    // (an `if` body, say). The same choice `call_suffix` leaves to the parser.
    [$._call_suffix_with_arguments],
    // In a computed property, when you see an @attribute, it's not yet clear if that's going to be for a
    // locally-declared class or a getter / setter specifier.
    [
      $._local_property_declaration,
      $._local_typealias_declaration,
      $._local_function_declaration,
      $._local_class_declaration,
      $.computed_getter,
      $.computed_modify,
      $.computed_setter,
    ],
    // The `class` modifier is legal in many of the same positions that a class declaration itself would be.
    [$._bodyless_function_declaration, $.property_modifier],
    [$.init_declaration, $.property_modifier],
    // Patterns, man
    [$._navigable_type_expression, $._case_pattern],
    // `case .min ..< 0:` is an expression pattern, `case .some(let x):` an enum case pattern: both start with an
    // implicit member, and only what follows it tells them apart. Where both read, the case pattern wins (see its
    // dynamic precedence).
    [$._implicit_member_dot, $._case_pattern],
    // fork.15: `case f(`, a case by its name alone, a call, or a type's initializer (see `_case_pattern`).
    [$._simple_user_type, $._expression, $._case_pattern],
    [$._no_expr_pattern_already_bound, $._binding_pattern_no_expr],
    // fork.14: `case (a)...b:`, `(a)` is a tuple pattern or a parenthesized expression.
    [$._binding_pattern_with_expr, $.tuple_expression],
    // fork.15: `case ():`, an empty tuple pattern or an empty tuple expression (see `_preferred_tuple_pattern`).
    [$.empty_tuple_expression, $._preferred_tuple_pattern],
    // fork.15: `((()))`, an empty tuple expression or an empty tuple type (`((()) -> Void).self`); in a case
    // pattern (`case ((())):`), an empty tuple pattern too.
    [$.empty_tuple_expression, $.tuple_type],
    [$.empty_tuple_expression, $._preferred_tuple_pattern, $.tuple_type],
    // fork.15: `where A.B` starts a dotted name or a member type (`where A.B<T>: P`, `where A.B? == C`).
    [$.identifier, $._member_type_name],

    // On encountering a closure starting with `{ @Foo ...`, we don't yet know if that attribute applies to the closure
    // type or to a declaration within the closure. What a mess! We just have to hope that if we keep going, only one of
    // those will parse (because there will be an `in` or a `let`).
    [
      $._lambda_type_declaration,
      $._local_property_declaration,
      $._local_typealias_declaration,
      $._local_function_declaration,
      $._local_class_declaration,
    ],

    // We want `foo() { }` to be treated as one function call, but we _also_ want `if foo() { ... }` to be treated as a
    // full if-statement. This means we have to treat it as a conflict rather than purely a left or right associative
    // construct, and let the parser realize that the second expression won't parse properly with the `{ ... }` as a
    // lambda.
    [$.constructor_suffix],

    // `actor` is allowed to be an identifier, even though it is also a locally permitted declaration. If we encounter
    // it, the only way to know what it's meant to be is to keep going.
    [$._modifierless_class_declaration, $.property_modifier],
    [$._fn_call_lambda_arguments],

    // `borrowing` and `consuming` are legal as identifiers, but are also legal modifiers
    [$.parameter_modifiers],

    // These are keywords sometimes, but simple identifiers other times, and it just depends on the rest of their usage.
    [$._contextual_simple_identifier, $._modifierless_class_declaration],
    [$._contextual_simple_identifier, $.property_behavior_modifier],
    [$._contextual_simple_identifier, $.parameter_modifier],
    [$._contextual_simple_identifier, $.type_parameter_pack],
    [$._contextual_simple_identifier, $.type_pack_expansion],
    [$._contextual_simple_identifier, $.visibility_modifier],
    [$._contextual_simple_identifier, $.inheritance_modifier],
    [$._contextual_simple_identifier, $._nonisolated_modifier],
    [$._contextual_simple_identifier, $._nonisolated_type_specifier],
    // fork.15: `(any (x))`: a call of `any` or a type (see `_any_or_some_name`)
    [$._contextual_simple_identifier, $._any_or_some_name, $.existential_type],
    [$._contextual_simple_identifier, $._any_or_some_name, $.opaque_type],
    // `((Int) -> Void).self`: the function type of a metatype expression, or one inside a tuple type.
    [$.function_type, $._metatype_function_type],
    // `introduced: 10.12.1`: a version (see `_attribute_argument`), or a number's member.
    [$._basic_literal, $._attribute_argument],
  ],
  extras: ($) => [
    $.comment,
    $.multiline_comment,
    /\s+/, // Whitespace
  ],
  externals: ($) => [
    // Comments and raw strings are parsed in a custom scanner because they require us to carry forward state to
    // maintain symmetry. For instance, parsing a multiline comment requires us to increment a counter whenever we see
    // `/*`, and decrement it whenever we see `*/`. A standard grammar would only be able to exit the comment at the
    // first `*/` (like C does). Similarly, when you start a string with `##"`, you're required to include the same
    // number of `#` symbols to end it.
    $.multiline_comment,
    $.raw_str_part,
    $.raw_str_continuing_indicator,
    $.raw_str_end_part,
    // Because Swift doesn't have explicit semicolons, we also do some whitespace handling in a custom scanner. Line
    // breaks are _sometimes_ meaningful as the end of a statement: try to write `let foo: Foo let bar: Bar`, for
    // instance and the compiler will complain, but add either a newline or a semicolon and it's fine. We borrow the
    // idea from the Kotlin grammar that a newline is sometimes a "semicolon". By including `\n` in both `_semi` and
    // an anonymous `whitespace` extras, we _should_ be able to let the parser decide if a newline is meaningful. If the
    // parser sees something like `foo.bar(1\n)`, it knows that a "semicolon" would not be valid there, so it parses
    // that as whitespace. On the other hand, `let foo: Foo\n let bar: Bar` has a meaningful newline.
    // Unfortunately, we can't simply stop at that. There are some expressions and statements that remain valid if you
    // end them early, but are expected to be parsed across multiple lines. One particular nefarious example is a
    // function declaration, where you might have something like `func foo<A>(args: A) -> Foo throws where A: Hashable`.
    // This would still be a valid declaration even if it ended after the `)`, the `Foo`, or the `throws`, so a grammar
    // that simply interprets a newline as "sometimes a semi" would parse those incorrectly.
    // To solve that case, our custom scanner must do a bit of extra lookahead itself. If we're about to generate a
    // `_semi`, we advance a bit further to see if the next non-whitespace token would be one of these other operators.
    // If so, we ignore the `_semi` and just produce the operator; if not, we produce the `_semi` and let the rest of
    // the grammar sort it out. This isn't perfect, but it works well enough most of the time.
    $._implicit_semi,
    $._explicit_semi,
    // Every one of the below operators will suppress a `_semi` if we encounter it after a newline.
    $._arrow_operator_custom,
    $._dot_custom,
    $._conjunction_operator_custom,
    $._disjunction_operator_custom,
    $._nil_coalescing_operator_custom,
    $._double_optional_custom,
    $._eq_custom,
    $._eq_eq_custom,
    $._plus_then_ws,
    $._minus_then_ws,
    $._bang_custom,
    $._throws_keyword,
    $._rethrows_keyword,
    $.default_keyword,
    $.where_keyword,
    $["else"],
    $.catch_keyword,
    $._as_custom,
    $._as_quest_custom,
    $._as_bang_custom,
    $._async_keyword_custom,
    $._custom_operator,
    $._hash_symbol_custom,
    $._directive_if,
    $._directive_elseif,
    $._directive_else,
    $._directive_endif,

    // Fake operator that will never get triggered, but follows the sequence of characters for `try!`. Tracked by the
    // custom scanner so that it can avoid triggering `$.bang` for that case.
    $._fake_try_bang,
    // Zero-width, before the block of an `if`, `while`, `for`, `switch` or `catch`: the scanner emits it at a `{`
    // that does not start a trailing closure by Swift's rule for conditions (see the scanner), so that such a `{`
    // never ends up as a closure passed to the expression before it, nor a trailing closure as the block.
    $._condition_body,
    // `copy`, `consume` and `unsafe` are contextual keywords: an operator only when what follows on the same line
    // can be its operand (`copy x`), an identifier otherwise (`copy.x`, `copy(x)`, `copy = y`, `copy + 1`). The
    // scanner looks past the word to decide, as Swift's parser does.
    $._copy_keyword,
    $._consume_keyword,
    $._unsafe_keyword,
    // Fake string text that will never get triggered, but is valid wherever a string literal's text may follow, so
    // that the custom scanner knows it stands inside one: there a space or a `/*` is text, not trivia or a comment
    // (`" /* \(x) */"`).
    $._fake_str_text,
    // Where a variable's observers may follow its initial value, an empty token before a `{` that opens with `willSet`
    // or `didSet`: as in Swift, such a block is never a trailing closure (`var x = a * b { didSet { } }`).
    $._observers_start,
    // A key path's `.` before an optional-chaining or force-unwrap component: `\.?.count`, `\S.!.x`.
    $._key_path_dot,
    // An operator right after an operand and not before one (`fa^`, `x^.y`): postfix, as Swift's lexer reads it.
    $._custom_postfix_operator,
    // `each` before a value pack's operand (`repeat f(each x)`): a contextual keyword by the rule of `copy` (see
    // above), an identifier otherwise (`each + iso`, `each(x)`, `each.x`).
    $._each_keyword,
    // An operator function's name that ends before the `<` of its generic parameters: `func ==<T>`, `func <<T>`.
    $._operator_name_before_generics,
    // `yield` before its value (`yield &x`, `yield x`): a statement by the rule of `copy` (see above), a function's
    // name otherwise (`yield(x)`, `yield (x)`, `yield { }`, `yield - x`, `yield` at the end of its line), as in Swift.
    $._yield_keyword,
    // fork.15: an extended regex literal with more than one `#` (`##/a/#b/##`): its end needs as many, which the
    // scanner counts, as for a raw string.
    $._extended_regex_with_hashes,
  ],
  inline: ($) => [$._locally_permitted_modifiers],
  rules: {
    ////////////////////////////////
    // File Structure
    ////////////////////////////////
    source_file: ($) =>
      seq(
        optional($.shebang_line),
        optional(
          seq(
            $._top_level_statement,
            repeat(seq($._semi, $._top_level_statement)),
            optional($._semi)
          )
        )
      ),
    _semi: ($) => choice($._implicit_semi, $._explicit_semi),
    shebang_line: ($) => seq($._hash_symbol, "!", /[^\r\n]*/),
    ////////////////////////////////
    // Lexical Structure - https://docs.swift.org/swift-book/ReferenceManual/LexicalStructure.html
    ////////////////////////////////
    comment: ($) => token(prec(PRECS.comment, seq("//", /.*/))),
    // Identifiers
    simple_identifier: ($) =>
      choice(
        LEXICAL_IDENTIFIER,
        /`[^\r\n`]+`/,
        /\$[0-9]+/,
        token(seq("$", LEXICAL_IDENTIFIER)),
        $._contextual_simple_identifier
      ),
    // Keywords that were added after they were already legal as identifiers. `tree-sitter` will prefer exact matches
    // when parsing so unless we explicitly say that these are legal, the parser will interpret them as their keyword.
    _contextual_simple_identifier: ($) =>
      choice(
        "actor",
        "async",
        "discard",
        "each",
        "lazy",
        "open",
        // `prefix = name` on a later statement in a switch case
        "prefix",
        // `final = last` in a function body
        "final",
        // accessor keywords: `var x: T { borrow(y) }` still calls `borrow`
        "borrow",
        "_read",
        "mutate",
        "unsafeAddress",
        "unsafeMutableAddress",
        "infix",
        "postfix",
        "repeat",
        "package",
        // fork.15: where a type's `nonisolated(nonsending)` may start, as in a call's argument (`f(nonisolated)`,
        // `"\(nonisolated)"`)
        "nonisolated",
        // fork.15: a name too where the keyword may start a type (`f(any: x)`, `{ some in }`), but below the keyword:
        // a type's `any (` is the existential (`x as! any (P & Q).Type`), as in Swift. An expression's `any` is a
        // name before what does not start a type (`!(any.isEmpty)`, `[some, other]`, `(any (x))`): see `_expression`.
        prec(-1, "any"),
        prec(-1, "some"),
        $._parameter_ownership_modifier
      ),
    identifier: ($) => sep1($.simple_identifier, $._dot),
    // Literals
    _basic_literal: ($) =>
      choice(
        $.integer_literal,
        $.hex_literal,
        $.oct_literal,
        $.bin_literal,
        $.real_literal,
        $.boolean_literal,
        $._string_literal,
        $.regex_literal,
        $.nil_literal
      ),
    real_literal: ($) =>
      token(
        choice(
          seq(DEC_DIGITS, REAL_EXPONENT),
          seq(optional(DEC_DIGITS), ".", DEC_DIGITS, optional(REAL_EXPONENT)),
          seq(
            "0x",
            HEX_DIGITS,
            optional(seq(".", HEX_DIGITS)),
            HEX_REAL_EXPONENT
          )
        )
      ),
    integer_literal: ($) => token(seq(optional(/[1-9]/), DEC_DIGITS)),
    hex_literal: ($) => token(seq("0", /[xX]/, HEX_DIGITS)),
    oct_literal: ($) => token(seq("0", /[oO]/, OCT_DIGITS)),
    bin_literal: ($) => token(seq("0", /[bB]/, BIN_DIGITS)),
    boolean_literal: ($) => choice("true", "false"),
    nil_literal: ($) => "nil",
    // String literals
    _string_literal: ($) =>
      choice(
        $.line_string_literal,
        $.multi_line_string_literal,
        $.raw_string_literal
      ),
    line_string_literal: ($) =>
      seq(
        '"',
        repeat(
          choice(
            field("text", $._line_string_content),
            $._interpolation,
            $._fake_str_text
          )
        ),
        '"'
      ),
    _line_string_content: ($) => choice($.line_str_text, $.str_escaped_char),
    line_str_text: ($) => /[^\\"]+/,
    str_escaped_char: ($) =>
      choice($._escaped_identifier, $._uni_character_literal),
    _uni_character_literal: ($) => seq("\\", "u", /\{[0-9a-fA-F]+\}/),
    multi_line_string_literal: ($) =>
      seq(
        '"""',
        repeat(
          choice(
            field("text", $._multi_line_string_content),
            $._interpolation,
            $._fake_str_text
          )
        ),
        '"""'
      ),
    raw_string_literal: ($) =>
      seq(
        repeat(
          seq(
            field("text", $.raw_str_part),
            field("interpolation", $.raw_str_interpolation),
            optional($.raw_str_continuing_indicator)
          )
        ),
        field("text", $.raw_str_end_part)
      ),
    raw_str_interpolation: ($) =>
      seq($.raw_str_interpolation_start, $._interpolation_contents, ")"),
    raw_str_interpolation_start: ($) => /\\#*\(/,
    _multi_line_string_content: ($) =>
      choice($.multi_line_str_text, $.str_escaped_char, '"'),
    _interpolation: ($) => seq("\\(", $._interpolation_contents, ")"),
    _interpolation_contents: ($) =>
      sep1Opt(
        field(
          "interpolation",
          alias($.value_argument, $.interpolated_expression)
        ),
        ","
      ),
    _escaped_identifier: ($) => /\\[0\\tnr"'\n]/,
    multi_line_str_text: ($) => /[^\\"]+/,
    // Based on https://gitlab.com/woolsweater/tree-sitter-swifter/-/blob/3d47c85bd47ce54cdf2023a9c0e01eb90adfcc1d/grammar.js#L1019
    // But required modifications to hit all of the cases in SE-354
    regex_literal: ($) =>
      choice(
        $._extended_regex_literal,
        $._multiline_regex_literal,
        $._oneline_regex_literal,
        $._extended_regex_with_hashes
      ),

    // fork.15: the first `/#` that no `\` escapes ends it, as in Swift, whatever follows on the line (`#//usr/#)`
    // is no line comment); a `/` may start or end what it holds (`#//[a-z]+//#`).
    _extended_regex_literal: ($) =>
      seq($._hash_symbol, /\/(\\[^\n]|[^\\\/\n]|\/+(\\[^\n]|[^\\\/#\n]))*\/+#/),

    _multiline_regex_literal: ($) =>
      // The closing `/#` may be indented, as it is in practice.
      seq($._hash_symbol, /\/\n/, /(\/[^#]|[^/])*?\n[ \t]*\/#/),

    _oneline_regex_literal: ($) =>
      token(
        prec(
          PRECS.regex,
          seq(
            "/",
            // fork.15: `\` escapes the next character, a `/` too (`/a\/b/`); the first and the last character are not
            // a space or a tab (but escaped ones), as in Swift.
            token.immediate(/(\\[^\n]|[^ \t\n\\/])((\\[^\n]|[^\\/\n])*(\\[^\n]|[^ \t\n\\/]))?/),
            token.immediate("/")
          )
        )
      ),
    ////////////////////////////////
    // Types - https://docs.swift.org/swift-book/ReferenceManual/Types.html
    ////////////////////////////////
    type_annotation: ($) =>
      seq(":", field("type", $._possibly_implicitly_unwrapped_type)),
    _possibly_implicitly_unwrapped_type: ($) =>
      seq($._type, optional(token.immediate("!"))),
    _type: ($) =>
      prec.right(
        PRECS.ty,
        seq(optional($.type_modifiers), field("name", $._unannotated_type))
      ),
    _unannotated_type: ($) =>
      prec.right(
        PRECS.ty,
        choice(
          $.user_type,
          $.tuple_type,
          $.function_type,
          $.array_type,
          $.dictionary_type,
          $.optional_type,
          $.metatype,
          $.bracket_qualified_type,
          $.opaque_type,
          $.existential_type,
          $.protocol_composition_type,
          $.type_parameter_pack,
          $.type_pack_expansion,
          $.suppressed_constraint
        )
      ),
    // The grammar just calls this whole thing a `type-identifier` but that's a bit confusing.
    // Where a type is expected, a `.` after it always continues it, as in Swift: `x as? A.B` casts to `A.B`, so
    // `(x as? A.B)?.c` and `!(x is A.B)` never read as a member `B` of the cast.
    user_type: ($) => prec.right(sep1($._simple_user_type, $._dot)),
    // Where a type starts an expression or a case pattern (`A.B.c`, `A<T>.B.c`, `A.B(x)`, `case A.B.c:`), a `.`
    // may instead be a member access of it, so this copy keeps both readings open.
    _navigable_user_type: ($) => sep1($._simple_user_type, $._dot),
    _simple_user_type: ($) =>
      prec.right(
        PRECS.ty,
        seq(
          // fork.15: `Swift::Int`
          optional($.module_selector),
          alias($.simple_identifier, $.type_identifier),
          optional($.type_arguments)
        )
      ),
    // fork.15: a module selector before a name (SE-0491): `Swift::Int`, `Swift::print(x)`, `x.Swift::max`. One token,
    // as a statement label is (`outer:`): the longer match, so that `Swift::print(x)` starts no labeled statement.
    module_selector: ($) => token(seq(LEXICAL_IDENTIFIER, "::")),
    tuple_type: ($) =>
      choice(
        seq("(", sep1Opt(field("element", $.tuple_type_item), ","), ")"),
        // fork.15: at an empty tuple expression's precedence, where both may be read (`((()) -> Void).self` or
        // `((()))`), both readings go on.
        prec(PRECS.tuple, seq("(", ")")),
        alias($._parenthesized_type, $.tuple_type_item)
      ),
    tuple_type_item: ($) =>
      prec(
        PRECS.expr,
        seq(
          optional($._tuple_type_item_identifier),
          optional($.parameter_modifiers),
          field("type", choice($._type, $._placeholder_type)),
          // A variadic parameter of a function type: `(Int...) -> Void`
          optional($._three_dot_operator)
        )
      ),
    // fork.15: a placeholder type (`(Int, _)`, `(_) -> Int`), which the element's name lexes as a wildcard here
    // (`(_ x: Int)`); elsewhere (`[_]`, `_?`), `_` is a type's name. Where a pattern may start too (`case ((_)):`),
    // the wildcard pattern wins.
    _placeholder_type: ($) =>
      field(
        "name",
        choice(
          alias($._placeholder_type_name, $.user_type),
          // fork.15: `(_?, Int)`
          alias($._optional_placeholder_type, $.optional_type)
        )
      ),
    _optional_placeholder_type: ($) =>
      seq(
        field("wrapped", alias($._placeholder_type_name, $.user_type)),
        repeat1(alias($._immediate_quest, "?"))
      ),
    _placeholder_type_name: ($) => prec(PRECS.ty, alias($.wildcard_pattern, $.type_identifier)),
    _tuple_type_item_identifier: ($) =>
      prec(
        PRECS.expr,
        seq(
          optional($.wildcard_pattern),
          field("name", $.simple_identifier),
          ":"
        )
      ),
    function_type: ($) =>
      seq(
        field("params", choice($.tuple_type, $._unannotated_type)),
        optional($._async_keyword),
        optional(choice($.throws_clause, $.throws)),
        $._arrow_operator,
        // `() async throws -> sending R`
        optional($.parameter_modifiers),
        field("return_type", $._type)
      ),
    array_type: ($) =>
      choice(
        seq("[", field("element", $._type), "]"),
        seq(
          "[",
          field("count", choice($.integer_literal, $.simple_identifier)),
          "of",
          field("element", $._type),
          "]"
        )
      ),
    dictionary_type: ($) =>
      seq("[", field("key", $._type), ":", field("value", $._type), "]"),
    optional_type: ($) =>
      prec.left(
        seq(
          field(
            "wrapped",
            choice(
              $.user_type,
              $.tuple_type,
              $.array_type,
              $.dictionary_type,
              $.bracket_qualified_type
            )
          ),
          repeat1(
            choice(
              alias($._immediate_quest, "?"),
              // The scanner keeps an immediate `??` type suffix distinct from a
              // nil-coalescing operator that follows whitespace.
              alias($._double_optional, "??")
            )
          )
        )
      ),
    // A type's dots are the scanner's `.` (as in `user_type`, `bracket_qualified_type` and `_constrained_type`), so
    // that a cast's metatype (`x as? (A & B).Type`) is not read as a member `Type` of the cast.
    metatype: ($) =>
      choice(
        seq($._unannotated_type, $._dot, choice("Type", "Protocol")),
        // fork.15: where a parenthesized or optional type's member may follow too (`bracket_qualified_type`), `Type`
        // and `Protocol` still make the metatype: `(any P).Type`, `T?.Type`.
        seq(choice($.tuple_type, $.optional_type), $._dot, choice("Type", "Protocol"))
      ),
    // `[Element].Index` and `[Key: Value].Index` are equivalent to
    // `Array<Element>.Index` and `Dictionary<Key, Value>.Index`. The grammar
    // already models `Array<T>.Index` via `user_type` (nested identifiers via
    // `_dot`), but the bracket-literal form needs its own rule. Narrow the
    // left-hand side to just the two bracket forms to avoid conflicts with
    // tuple types, parameter packs, and other constructs.
    // fork.15: also a parenthesized or an optional type's member, as in Swift: `repeat (each T).Element`, `T?.Wrapped`.
    bracket_qualified_type: ($) =>
      prec.left(
        PRECS.ty,
        seq(
          choice($.array_type, $.dictionary_type, $.tuple_type, $.optional_type),
          repeat1(seq($._dot, alias($.simple_identifier, $.type_identifier)))
        )
      ),
    _quest: ($) => "?",
    _immediate_quest: ($) => token.immediate("?"),
    opaque_type: ($) => prec.right(seq("some", $._unannotated_type)),
    existential_type: ($) => prec.right(seq("any", $._unannotated_type)),
    // Also the scanner's `each`, where an expression may start as well (`Wrapper<repeat each T>()`).
    type_parameter_pack: ($) =>
      prec.left(
        seq(choice("each", alias($._each_keyword, "each")), $._unannotated_type)
      ),
    type_pack_expansion: ($) => prec.left(seq("repeat", $._unannotated_type)),
    protocol_composition_type: ($) =>
      prec.left(
        seq(
          $._unannotated_type,
          repeat1(seq("&", prec.right($._unannotated_type)))
        )
      ),
    // Below a prefix operator: where an expression and a type both may start (`[~v, b]` is an array literal or an
    // array type's start), `~` is the operator, as in Swift, which reads a type there only after it reads `[~v]`
    // as an expression.
    suppressed_constraint: ($) =>
      prec.right(
        -1,
        seq(
          "~",
          field("suppressed", alias($.simple_identifier, $.type_identifier))
        )
      ),
    ////////////////////////////////
    // Expressions - https://docs.swift.org/swift-book/ReferenceManual/Expressions.html
    ////////////////////////////////
    _expression: ($) =>
      prec(
        PRECS.expr,
        choice(
          $.simple_identifier,
          // fork.15: a name after its module's selector (`Swift::print(x)`)
          seq($.module_selector, $.simple_identifier),
          // fork.15: `unsafe` before a condition's block (`if unsafe { }`, `while a && unsafe { }`) is a name, as in
          // Swift. The scanner, which cannot tell a condition, reads it as the operator before any `{` (see
          // `unsafe_expression`); then only the block's `_condition_body` follows this reading.
          alias($._unsafe_keyword, $.simple_identifier),
          // fork.15: `any` and `some` as a name where a type may start too (`(any.isEmpty)`, `[some, other]`); before a
          // `(` or a `[`, both readings go on, and the call or the subscript wins (`(any (x))`, `[some [i]]`), as in
          // Swift, which reads them as types only before a name (`(any P).self`).
          alias($._any_or_some_name, $.simple_identifier),
          $._unary_expression,
          $._binary_expression,
          $.ternary_expression,
          $._primary_expression,
          $.if_statement,
          $.switch_statement,
          $.assignment,
          $.value_parameter_pack,
          $.value_pack_expansion,
          // Optional chaining (`a?.b`) binds as tightly as the navigation it starts.
          prec(
            PRECS.navigation,
            seq($._expression, alias($._immediate_quest, "?"))
          )
        )
      ),
    _any_or_some_name: ($) => choice("any", "some"),
    // Unary expressions
    _unary_expression: ($) =>
      choice(
        $.postfix_expression,
        $.call_expression,
        $.macro_invocation,
        $.constructor_expression,
        $.navigation_expression,
        $.prefix_expression,
        alias($._operator_prefix_expression, $.prefix_expression),
        $.as_expression,
        $.selector_expression,
        $.open_start_range_expression,
        $.open_end_range_expression,
        $.directive,
        $.diagnostic
      ),
    postfix_expression: ($) =>
      prec.left(
        PRECS.postfix_operations,
        seq(
          field("target", $._expression),
          field("operation", $._postfix_unary_operator)
        )
      ),
    constructor_expression: ($) =>
      prec(
        PRECS.call,
        seq(
          field(
            "constructed_type",
            choice(
              $.array_type,
              $.dictionary_type,
              alias($._navigable_user_type, $.user_type)
            )
          ),
          $.constructor_suffix
        )
      ),
    _parenthesized_type: ($) =>
      seq(
        "(",
        field(
          "element",
          choice($.opaque_type, $.existential_type, $.dictionary_type)
        ),
        ")"
      ),
    // Only a function type whose parameters are parenthesized: `(~x)` stays an expression.
    _parenthesized_function_type: ($) =>
      seq(
        "(",
        optional($.type_modifiers),
        alias($._metatype_function_type, $.function_type),
        ")"
      ),
    _metatype_function_type: ($) =>
      seq(
        field("params", $.tuple_type),
        optional($._async_keyword),
        optional(choice($.throws_clause, $.throws)),
        $._arrow_operator,
        optional($.parameter_modifiers),
        field("return_type", $._type)
      ),
    navigation_expression: ($) =>
      prec.left(
        PRECS.navigation,
        seq(
          field(
            "target",
            choice(
              $._navigable_type_expression,
              $._expression,
              $._parenthesized_type,
              // `(() -> Void).self`, `(@convention(c) (Int) -> Int).self`
              $._parenthesized_function_type
            )
          ),
          field("suffix", $.navigation_suffix)
        )
      ),
    _navigable_type_expression: ($) =>
      choice(
        alias($._navigable_user_type, $.user_type),
        $.array_type,
        $.dictionary_type,
        // fork.15: an optional generic type before its member (`UnsafeMutablePointer<Int8>?.self`,
        // `Optional<Int>?.none`), which Swift reads as a type, as `T?` is one; only the generic arguments tell it
        // from an expression's optional chaining (`x?.y`).
        alias($._optional_generic_type, $.optional_type)
      ),
    _optional_generic_type: ($) =>
      seq(
        field("wrapped", alias($._generic_type_name, $.user_type)),
        repeat1(choice(alias($._immediate_quest, "?"), alias($._double_optional, "??")))
      ),
    // At a type's precedence, as `_simple_user_type`: where a type may start too, both readings go on
    // (`[Pointer<Int8>?]()`, `[Pointer<Int8>?.self]`).
    _generic_type_name: ($) =>
      prec(PRECS.ty, seq(alias($.simple_identifier, $.type_identifier), $.type_arguments)),
    open_start_range_expression: ($) =>
      prec.right(
        PRECS.range,
        seq(
          $._range_operator,
          prec.right(PRECS.range_suffix, field("end", $._expression))
        )
      ),
    // A `...` followed by what can start an expression closes a range (`0...(n / 2)`, `.min ... .max`), rather than
    // ending an open-ended one (`open_end_range`).
    _range_operator: ($) =>
      prec(PRECS.range, choice($._open_ended_range_operator, $._three_dot_operator)),
    open_end_range_expression: ($) =>
      prec.right(
        PRECS.open_end_range,
        seq(field("start", $._expression), $._three_dot_operator)
      ),
    prefix_expression: ($) =>
      prec.left(
        PRECS.implicit_member,
        seq(
          field("operation", $._implicit_member_dot),
          field("target", $._implicit_member_name)
        )
      ),
    // fork.15: a member's name, never an expression: after the dot Swift reads a keyword as a name too
    // (`.repeat(p, atLeast: 1)`, `.keyword(.await)`, `case .if(let c):`), so no keyword-led expression may follow it.
    // `.make<Int>()` names a generic member.
    _implicit_member_name: ($) =>
      choice(
        // As a type's name, so that `.make<Int>()` keeps its generic reading (see `_simple_user_type`).
        prec(PRECS.ty, $.simple_identifier),
        $.self_expression,
        $.constructor_expression,
        // As before fork.15, where these words read as `_expression`s.
        prec(1, alias(choice("async", "if", "switch"), $._expression))
      ),
    // `!x`, `-x`, `&x`: a `prefix_expression` too, but a rule of its own so that `try`, `await`,
    // `consume` and `unsafe` can prefer it directly (`if try !f(x) { ... }`) without also
    // preferring `try .success` over `try .success(x)`.
    _operator_prefix_expression: ($) =>
      prec.left(
        PRECS.prefix_operations,
        // An operator with an operand right after it is a prefix operator (`-(x + 1)`, `!(a && b)`, `!.x`), not a
        // reference to the operator function called, subscripted or navigated: this reading outscores that one
        // (see `_referenceable_operator`, whose own penalty is lost where its reduction is a unit one).
        prec.dynamic(
          2,
          seq(
            field("operation", $._prefix_unary_operator),
            field("target", prefix_target($))
          )
        )
      ),
    as_expression: ($) =>
      prec.left(
        PRECS.as,
        seq(field("expr", $._expression), $.as_operator, field("type", $._type))
      ),
    selector_expression: ($) =>
      seq(
        $._hash_symbol,
        "selector",
        "(",
        optional(choice("getter:", "setter:")),
        $._expression,
        ")"
      ),
    // Binary expressions
    _binary_expression: ($) =>
      choice(
        $.multiplicative_expression,
        $.additive_expression,
        $.range_expression,
        $.infix_expression,
        $.nil_coalescing_expression,
        $.check_expression,
        $.equality_expression,
        $.comparison_expression,
        $.conjunction_expression,
        $.disjunction_expression,
        $.bitwise_operation
      ),
    multiplicative_expression: ($) =>
      prec.left(
        PRECS.multiplication,
        seq(
          field("lhs", $._expression),
          field("op", $._multiplicative_operator),
          field("rhs", $._expression)
        )
      ),
    additive_expression: ($) =>
      prec.left(
        PRECS.addition,
        seq(
          field("lhs", $._expression),
          field("op", $._additive_operator),
          field("rhs", $._expression)
        )
      ),
    range_expression: ($) =>
      prec.right(
        PRECS.range,
        seq(
          field("start", $._expression),
          field("op", $._range_operator),
          field("end", $._expression)
        )
      ),
    infix_expression: ($) =>
      prec.left(
        PRECS.infix_operations,
        seq(
          field("lhs", $._expression),
          field("op", $.custom_operator),
          field("rhs", $._expression)
        )
      ),
    nil_coalescing_expression: ($) =>
      prec.right(
        PRECS.nil_coalescing,
        seq(
          field("value", $._expression),
          $._nil_coalescing_operator,
          field("if_nil", $._expression)
        )
      ),
    check_expression: ($) =>
      prec.left(
        PRECS.check,
        seq(
          field("target", $._expression),
          field("op", $._is_operator),
          field("type", $._type)
        )
      ),
    comparison_expression: ($) =>
      prec.left(
        PRECS.comparison,
        seq(
          field("lhs", $._expression),
          field("op", $._comparison_operator),
          field("rhs", $._expression)
        )
      ),
    equality_expression: ($) =>
      prec.left(
        PRECS.equality,
        seq(
          field("lhs", $._expression),
          field("op", $._equality_operator),
          field("rhs", $._expression)
        )
      ),
    conjunction_expression: ($) =>
      prec.left(
        PRECS.conjunction,
        seq(
          field("lhs", $._expression),
          field("op", $._conjunction_operator),
          field("rhs", $._expression)
        )
      ),
    disjunction_expression: ($) =>
      prec.left(
        PRECS.disjunction,
        seq(
          field("lhs", $._expression),
          field("op", $._disjunction_operator),
          field("rhs", $._expression)
        )
      ),
    // One node, three of Swift's precedence groups: `&` multiplies, `|` and `^` add, and `<<`,
    // `>>`, `&<<` and `&>>` shift, above both.
    bitwise_operation: ($) =>
      choice(
        bitwise_production($, PRECS.bitwise_shift, choice("<<", ">>", "&<<", "&>>")),
        bitwise_production($, PRECS.multiplication, "&"),
        bitwise_production($, PRECS.addition, choice("|", "^"))
      ),
    custom_operator: ($) => choice(token(/[\/]+[*]+/), $._custom_operator),
    // Suffixes
    navigation_suffix: ($) =>
      seq(
        $._dot,
        // fork.15: `x.Swift::max`
        optional($.module_selector),
        field("suffix", choice($.simple_identifier, $.integer_literal))
      ),
    // A macro expansion's arguments and trailing closures, scored as a call's (see `call_expression`):
    // `let e = #expect(throws: E.self) { }` is one expansion, not the expansion called again by its closure.
    call_suffix: ($) =>
      choice($._call_suffix_with_arguments, $._call_suffix_closures_only),
    constructor_suffix: ($) =>
      prec(
        PRECS.call_suffix,
        choice(
          alias($._constructor_value_arguments, $.value_arguments),
          prec.dynamic(-1, $._fn_call_lambda_arguments), // As above
          seq(
            alias($._constructor_value_arguments, $.value_arguments),
            $._fn_call_lambda_arguments
          )
        )
      ),
    _constructor_value_arguments: ($) =>
      seq("(", optional(sep1Opt($.value_argument, ",")), ")"),
    _fn_call_lambda_arguments: ($) =>
      sep1(
        $.lambda_literal,
        seq(
          field(
            "name",
            // A keyword may label a trailing closure: `} is: { ... }`
            choice($.simple_identifier, alias("is", $.simple_identifier))
          ),
          ":"
        )
      ),
    type_arguments: ($) =>
      // Where `<` ... `>` reads both as generic arguments and as two comparisons
      // (`MemoryLayout<T>.size`, `AsyncStream<E>.makeStream()`), the generic reading wins, as it
      // does in Swift itself. fork.15: also with a trailing closure after it (`-Box<Int> { 1 }`), whose
      // closures-only suffix scores -1 (see `constructor_suffix`).
      prec.left(
        prec.dynamic(
          2,
          seq(
            "<",
            // A value generic argument (`InlineArray<3, Int>`) takes the `name` field, as a type
            // argument does.
            sep1Opt(choice($._type, field("name", $.integer_literal)), ","),
            ">"
          )
        )
      ),
    value_arguments: ($) =>
      seq(
        choice(
          seq("(", optional(sep1Opt($.value_argument, ",")), ")"),
          seq("[", optional(sep1Opt($.value_argument, ",")), "]")
        )
      ),
    value_argument_label: ($) =>
      prec.left(
        choice(
          $.simple_identifier,
          // We don't rely on $._contextual_simple_identifier here because
          // these don't usually fall into that category.
          alias("if", $.simple_identifier),
          alias("switch", $.simple_identifier),
          // fork.15: as in Swift, also the words an expression may start with (`f(self: x)`, `f(true: x)`). Not
          // `nil`: a label too, it would be a token apart from the literal, and each `nil_literal` a node with a
          // child (aliased instead, the literal triples the compile time of the tags and textobjects queries).
          alias(choice("self", "super", "true", "false", "try", "await"), $.simple_identifier)
        )
      ),
    value_argument: ($) =>
      prec.left(
        seq(
          optional($.type_modifiers),
          choice(
            repeat1(
              seq(field("reference_specifier", $.value_argument_label), ":")
            ),
            seq(
              optional(seq(field("name", $.value_argument_label), ":")),
              field("value", $._expression)
            )
          )
        )
      ),
    try_expression: ($) =>
      prec.right(
        PRECS["try"],
        // Covers the whole expression to its right (`try a == b && c`), as in Swift; where a condition's block may
        // start, the scanner keeps its `{` out (`_condition_body`).
        seq($.try_operator, field("expr", $._expression))
      ),
    await_expression: ($) =>
      prec.right(
        PRECS.await,
        // Covers the whole expression to its right (`try a == b && c`), as in Swift; where a condition's block may
        // start, the scanner keeps its `{` out (`_condition_body`).
        seq($._await_operator, field("expr", $._expression))
      ),
    _await_operator: ($) => alias("await", "await"),
    consume_expression: ($) =>
      prec.left(
        // Its operand is one unary expression, as a prefix operator's (`consume a == b` is `(consume a) == b`),
        // unlike `try`, `await` and `unsafe`, which cover the whole expression to their right.
        PRECS.prefix_operations,
        seq($._consume_operator, field("expr", $._expression))
      ),
    _consume_operator: ($) =>
      choice(
        alias($._consume_keyword, "consume"),
        alias($._copy_keyword, "copy")
      ),
    // `unsafe` marks an expression as containing unsafe constructs, e.g. `unsafe someBuffer[i]`. Composes with `try`
    // and `await` in either order, exactly like a Swift 6.2 strict-memory-safety `unsafe` expression: `try unsafe
    // f()`, `unsafe try f()`, `await unsafe f()`, and `try await unsafe f()` all keep the real callee intact.
    unsafe_expression: ($) =>
      prec.right(
        PRECS.unsafe,
        // Covers the whole expression to its right (`try a == b && c`), as in Swift; where a condition's block may
        // start, the scanner keeps its `{` out (`_condition_body`).
        seq($._unsafe_operator, field("expr", $._expression))
      ),
    _unsafe_operator: ($) => alias($._unsafe_keyword, "unsafe"),
    ternary_expression: ($) =>
      prec.right(
        PRECS.ternary,
        seq(
          field("condition", $._expression),
          $._quest,
          field("if_true", $._expression),
          ":",
          field("if_false", $._expr_hack_at_ternary_binary_suffix)
        )
      ),
    _expr_hack_at_ternary_binary_suffix: ($) =>
      prec.left(
        PRECS.ternary_binary_suffix,
        choice(
          $._expression,
          alias($.expr_hack_at_ternary_binary_call, $.call_expression)
        )
      ),
    expr_hack_at_ternary_binary_call: ($) =>
      seq(
        $._expression,
        alias($.expr_hack_at_ternary_binary_call_suffix, $.call_suffix)
      ),
    expr_hack_at_ternary_binary_call_suffix: ($) =>
      prec(PRECS.call_suffix, $.value_arguments),
    call_expression: ($) =>
      choice(
        // A call with parenthesised (or subscript) arguments binds tighter than any binary
        // operator: `a && b()` calls `b`, never `a && b`. The `(`/`[` decides that on its
        // own, so this production carries a precedence above every operator.
        prec(
          PRECS.call_with_arguments,
          prec.dynamic(
            DYNAMIC_PRECS.call,
            seq(
              $._expression,
              alias($._call_suffix_with_arguments, $.call_suffix)
            )
          )
        ),
        // A call made of trailing closures alone binds as tightly as one with arguments (`a && b.f { }` calls `b.f`):
        // where a condition's block may start, the scanner tells such a `{` apart (`_condition_body`).
        prec(
          PRECS.call_with_arguments,
          prec.dynamic(
            DYNAMIC_PRECS.call,
            seq(
              $._expression,
              alias($._call_suffix_closures_only, $.call_suffix)
            )
          )
        )
      ),
    _call_suffix_with_arguments: ($) =>
      prec(
        PRECS.call_suffix,
        choice(
          $.value_arguments,
          // `f(x) { }` is one call: it must outscore `f(x)` called again by a closures-only
          // suffix (+1 for the second call, -1 for that suffix), which reads the same tokens.
          prec.dynamic(1, seq($.value_arguments, $._fn_call_lambda_arguments))
        )
      ),
    _call_suffix_closures_only: ($) =>
      prec(
        PRECS.call_suffix,
        prec.dynamic(-1, $._fn_call_lambda_arguments) // Prefer to treat `foo() { }` as one call not two
      ),
    macro_invocation: ($) =>
      prec.right(
        PRECS.call,
        prec.dynamic(
          DYNAMIC_PRECS.call,
          seq(
            $._hash_symbol,
            $.simple_identifier,
            optional($.type_parameters),
            // A freestanding macro may take no arguments at all: `#isolation`
            optional($.call_suffix)
          )
        )
      ),
    _primary_expression: ($) =>
      choice(
        $.tuple_expression,
        $.empty_tuple_expression,
        $._basic_literal,
        $.lambda_literal,
        $.special_literal,
        $.playground_literal,
        $.array_literal,
        $.dictionary_literal,
        $.self_expression,
        $.super_expression,
        $.try_expression,
        $.await_expression,
        $.consume_expression,
        $.unsafe_expression,
        $.discard_statement,
        $._referenceable_operator,
        $.key_path_expression,
        $.key_path_string_expression,
        prec.right(
          PRECS.fully_open_range,
          alias($._three_dot_operator, $.fully_open_range)
        )
      ),
    tuple_expression: ($) =>
      prec.right(
        PRECS.tuple,
        seq(
          "(",
          sep1Opt(
            seq(
              optional(seq(field("name", $.simple_identifier), ":")),
              field("value", $._expression)
            ),
            ","
          ),
          ")"
        )
      ),
    // `()`, the empty tuple (Swift's unit value): `completion(.success(()))`, `return ()`. A kind
    // of its own, so that `tuple_expression` keeps a required `value`.
    empty_tuple_expression: ($) => prec.right(PRECS.tuple, seq("(", ")")),
    array_literal: ($) =>
      seq("[", optional(sep1Opt(field("element", $._expression), ",")), "]"),
    dictionary_literal: ($) =>
      seq(
        "[",
        choice(":", sep1Opt($._dictionary_literal_item, ",")),
        optional(","),
        "]"
      ),
    _dictionary_literal_item: ($) =>
      seq(field("key", $._expression), ":", field("value", $._expression)),
    special_literal: ($) =>
      seq(
        $._hash_symbol,
        choice(
          "file",
          "fileID",
          "filePath",
          "line",
          "column",
          "function",
          "dsohandle"
        )
      ),
    playground_literal: ($) =>
      seq(
        $._hash_symbol,
        choice("colorLiteral", "fileLiteral", "imageLiteral"),
        "(",
        sep1Opt(seq($.simple_identifier, ":", $._expression), ","),
        ")"
      ),
    lambda_literal: ($) =>
      prec.left(
        PRECS.lambda,
        seq(
          choice("{", "^{"),
          optional($._lambda_type_declaration),
          optional($.statements),
          "}"
        )
      ),
    _lambda_type_declaration: ($) =>
      seq(
        repeat($.attribute),
        prec(PRECS.expr, optional(field("captures", $.capture_list))),
        optional(field("type", $.lambda_function_type)),
        "in"
      ),
    capture_list: ($) => seq("[", sep1Opt($.capture_list_item, ","), "]"),
    capture_list_item: ($) =>
      choice(
        field("name", $.self_expression),
        prec(
          PRECS.expr,
          seq(
            optional($.ownership_modifier),
            field("name", $.simple_identifier),
            optional(seq($._equal_sign, field("value", $._expression)))
          )
        )
      ),
    lambda_function_type: ($) =>
      prec(
        PRECS.expr,
        seq(
          choice(
            $.lambda_function_type_parameters,
            seq(
              "(",
              optional(
                alias(
                  $._parenthesized_lambda_parameters,
                  $.lambda_function_type_parameters
                )
              ),
              ")"
            )
          ),
          optional($._async_keyword),
          optional(choice($.throws_clause, $.throws)),
          optional(
            seq(
              $._arrow_operator,
              optional($.parameter_modifiers),
              field("return_type", $._possibly_implicitly_unwrapped_type)
            )
          )
        )
      ),
    lambda_function_type_parameters: ($) => sep1Opt($.lambda_parameter, ","),
    // In parentheses a closure parameter takes attributes, as a function's does: `{ (@Sendable x: Int) in }`
    _parenthesized_lambda_parameters: ($) =>
      sep1Opt(seq(repeat($.attribute), $.lambda_parameter), ","),
    lambda_parameter: ($) =>
      seq(
        choice(
          $.self_expression,
          prec(PRECS.expr, field("name", $.simple_identifier)),
          prec(
            PRECS.expr,
            seq(
              choice(
                seq(
                  optional(field("external_name", $.simple_identifier)),
                  field("name", $.simple_identifier)
                ),
                // `{ (self: Self, previous: UITraitCollection) in }` rebinds `self`, as the bare `(self)` does.
                field("name", $.self_expression)
              ),
              ":",
              optional($.parameter_modifiers),
              field("type", $._possibly_implicitly_unwrapped_type),
              // A variadic closure parameter: `{ (first: Int, rest: Int...) in }`
              optional($._three_dot_operator)
            )
          )
        )
      ),
    self_expression: ($) => "self",
    super_expression: ($) => seq("super"),
    _else_options: ($) => choice($._block, $.if_statement),
    if_statement: ($) =>
      prec.right(
        PRECS["if"],
        seq(
          "if",
          sep1(field("condition", $._if_condition_sequence_item), ","),
          $._condition_body,
          $._block,
          optional(seq($["else"], $._else_options))
        )
      ),
    _if_condition_sequence_item: ($) =>
      choice($._if_let_binding, $._condition_value, $.availability_condition),
    _if_let_binding: ($) =>
      seq(
        $._direct_or_indirect_binding,
        optional(seq($._equal_sign, $._expression)),
        optional($.where_clause)
      ),
    _condition_value: ($) => $._expression,
    _plain_condition_sequence_item: ($) =>
      choice($._plain_if_let_binding, $._expression, $.availability_condition),
    _plain_if_let_binding: ($) =>
      seq(
        $._direct_or_indirect_binding,
        optional(seq($._equal_sign, $._expression)),
        optional($.where_clause)
      ),
    guard_statement: ($) =>
      prec.right(
        PRECS["if"],
        seq(
          "guard",
          sep1(field("condition", $._plain_condition_sequence_item), ","),
          $["else"],
          $._block
        )
      ),
    switch_statement: ($) =>
      prec.right(
        PRECS["switch"],
        seq(
          "switch",
          field("expr", $._expression),
          $._condition_body,
          "{",
          // `#if` before the first case; later ones end the previous case's statements.
          repeat(seq($.directive, optional($._semi))),
          repeat($.switch_entry),
          "}"
        )
      ),
    switch_entry: ($) =>
      seq(
        // Only an attribute may come before a case (`@unknown default:`), never a declaration modifier: in
        // `return required` NEWLINE `case .b:`, `required` is the value returned.
        optional(alias($._switch_entry_attribute, $.modifiers)),
        choice(
          seq(
            "case",
            sep1(
              seq(
                $.switch_pattern,
                optional(seq($.where_keyword, $._expression))
              ),
              ","
            )
          ),
          $.default_keyword
        ),
        ":",
        $.statements
      ),
    _switch_entry_attribute: ($) => $.attribute,
    switch_pattern: ($) => alias($._binding_pattern_with_expr, $.pattern),
    // `defer { ... }`: `defer` is a reserved word, so the block is the statement's own, never a
    // trailing closure passed to something named `defer`.
    defer_statement: ($) => seq("defer", $._block),
    do_statement: ($) =>
      prec.right(
        PRECS["do"],
        seq(
          "do",
          optional(choice($.throws_clause, $.throws)),
          $._block,
          repeat($.catch_block)
        )
      ),
    catch_block: ($) =>
      seq(
        $.catch_keyword,
        optional(
          seq(
            choice(
              seq(
                field("error", alias($._binding_pattern_no_expr, $.pattern)),
                optional($.where_clause)
              ),
              // `catch where cond` binds the implicit `error`
              $.where_clause
            ),
            // `catch .a, .b { }`: the patterns after the first are unnamed children, so that `error`
            // stays a single field.
            repeat(
              seq(
                ",",
                choice(
                  seq(
                    alias($._binding_pattern_no_expr, $.pattern),
                    optional($.where_clause)
                  ),
                  $.where_clause
                )
              )
            )
          )
        ),
        $._condition_body,
        $._block
      ),
    where_clause: ($) => prec.left(seq($.where_keyword, $._expression)),
    key_path_expression: ($) =>
      prec.right(
        PRECS.keypath,
        seq(
          "\\",
          optional(
            choice($._simple_user_type, $.array_type, $.dictionary_type)
          ),
          // The scanner's `.` before a `?` or `!` component (`\.?.count`), which would otherwise start a `.?.`
          // operator.
          repeat(
            seq(choice(".", alias($._key_path_dot, ".")), $._key_path_component)
          )
        )
      ),
    key_path_string_expression: ($) =>
      prec.left(seq($._hash_symbol, "keyPath", "(", $._expression, ")")),
    _key_path_component: ($) =>
      prec.left(
        choice(
          seq($.simple_identifier, repeat($._key_path_postfixes)),
          repeat1($._key_path_postfixes)
        )
      ),
    _key_path_postfixes: ($) =>
      choice(
        "?",
        $.bang,
        "self",
        seq("[", optional(sep1($.value_argument, ",")), "]")
      ),
    try_operator: ($) =>
      prec.right(
        seq("try", choice(optional($._try_operator_type), $._fake_try_bang))
      ),
    _try_operator_type: ($) =>
      choice(token.immediate("!"), token.immediate("?")),
    // With the standard library's other compound assignments (overflow, shift and bitwise ones).
    _assignment_and_operator: ($) =>
      choice(
        "+=",
        "-=",
        "*=",
        "/=",
        "%=",
        "&+=",
        "&-=",
        "&*=",
        "<<=",
        ">>=",
        "&<<=",
        "&>>=",
        "&=",
        "|=",
        "^=",
        $._equal_sign
      ),
    _equality_operator: ($) => choice("!=", "!==", $._eq_eq, "==="),
    _comparison_operator: ($) => choice("<", ">", "<=", ">="),
    _three_dot_operator: ($) => alias("...", "..."), // Weird alias to satisfy highlight queries
    _open_ended_range_operator: ($) => alias("..<", "..<"),
    _is_operator: ($) => "is",
    _additive_operator: ($) =>
      choice(
        alias($._plus_then_ws, "+"),
        alias($._minus_then_ws, "-"),
        "+",
        "-",
        // Overflow addition and subtraction (AdditionPrecedence)
        "&+",
        "&-"
      ),
    // The `/` operator conflicts with a regex literal (which itself appears to conflict with a
    // comment, for some reason), so we must give it equivalent token precedence.
    _multiplicative_operator: ($) =>
      choice("*", alias(token(prec(PRECS.regex, "/")), "/"), "%", "&*"),
    as_operator: ($) => choice($._as, $._as_quest, $._as_bang),
    _prefix_unary_operator: ($) =>
      prec.right(
        choice("++", "--", "-", "+", $.bang, "&", "~", $.custom_operator)
      ),
    // A rule of its own, as when it was one of `_prefix_unary_operator`'s choices: the reduction is
    // where a `case` pattern (`.repeat(let x)`) and an expression (`.repeat(3)`) part ways.
    _implicit_member_dot: ($) => $._dot,
    _postfix_unary_operator: ($) =>
      choice(
        "++",
        "--",
        $.bang,
        alias($._custom_postfix_operator, $.custom_operator)
      ),
    directly_assignable_expression: ($) => $._expression,

    ////////////////////////////////
    // Statements - https://docs.swift.org/swift-book/ReferenceManual/Statements.html
    ////////////////////////////////
    statements: ($) =>
      seq(
        $._local_statement,
        repeat(seq($._semi, $._local_statement)),
        optional($._semi)
      ),
    _local_statement: ($) =>
      choice(
        $._expression,
        $._local_declaration,
        $._labeled_statement,
        $.control_transfer_statement,
        $.defer_statement
      ),
    _top_level_statement: ($) =>
      choice(
        $._expression,
        $._global_declaration,
        $._labeled_statement,
        $._throw_statement,
        $.defer_statement
      ),
    _block: ($) => prec(PRECS.block, seq("{", optional($.statements), "}")),
    _labeled_statement: ($) =>
      seq(
        optional($.statement_label),
        choice(
          $.for_statement,
          $.while_statement,
          $.repeat_while_statement,
          $.do_statement,
          $.if_statement,
          $.guard_statement,
          $.switch_statement
        )
      ),
    statement_label: ($) => token(/[a-zA-Z_][a-zA-Z_0-9]*:/),
    for_statement: ($) =>
      prec(
        PRECS.loop,
        seq(
          "for",
          optional($.try_operator),
          optional($._await_operator),
          optional($._unsafe_operator),
          field("item", alias($._binding_pattern_no_expr, $.pattern)),
          optional($.type_annotation),
          "in",
          field("collection", $._for_statement_collection),
          optional($.where_clause),
          $._condition_body,
          $._block
        )
      ),
    _for_statement_collection: ($) =>
      // If this expression has "await" or "unsafe", this triggers some special-cased logic to prefer function calls.
      // We prefer the opposite, though, since function calls may contain trailing code blocks, which are undesirable
      // here.
      //
      // To fix that, we simply undo the special casing by defining our own `await_expression`/`unsafe_expression`.
      choice(
        $._expression,
        alias($.for_statement_await, $.await_expression),
        alias($.for_statement_unsafe, $.unsafe_expression),
        // `for try await line in try handle.bytes.lines { ... }`: the same for `try`.
        alias($._for_statement_try, $.try_expression)
      ),
    _for_statement_try: ($) =>
      seq(
        $.try_operator,
        field(
          "expr",
          choice(
            $._expression,
            alias($.for_statement_await, $.await_expression)
          )
        )
      ),
    // fork.15: the operand in the `expr` field, as elsewhere (`await_expression`, `unsafe_expression`)
    for_statement_await: ($) => seq($._await_operator, field("expr", $._expression)),
    for_statement_unsafe: ($) => seq($._unsafe_operator, field("expr", $._expression)),

    while_statement: ($) =>
      prec(
        PRECS.loop,
        seq(
          "while",
          sep1(field("condition", $._if_condition_sequence_item), ","),
          $._condition_body,
          "{",
          optional($.statements),
          "}"
        )
      ),
    repeat_while_statement: ($) =>
      prec(
        PRECS.loop,
        seq(
          "repeat",
          "{",
          optional($.statements),
          "}",
          // Make sure we make it to the `while` before assuming this is a parameter pack.
          repeat($._implicit_semi),
          "while",
          sep1(field("condition", $._plain_condition_sequence_item), ",")
        )
      ),
    control_transfer_statement: ($) =>
      choice(
        prec.right(PRECS.control_transfer, $._throw_statement),
        "fallthrough",
        prec.right(
          PRECS.control_transfer,
          seq(
            $._optionally_valueful_control_keyword,
            field("result", optional($._expression))
          )
        )
      ),
    _throw_statement: ($) => seq($.throw_keyword, $._expression),
    throw_keyword: ($) => "throw",
    // `fallthrough` takes no value; it is a statement of its own wherever a case's statements are,
    // not only as the last one (`#if os(Windows)` NEWLINE `fallthrough` NEWLINE `#else`).
    _optionally_valueful_control_keyword: ($) =>
      choice("return", "continue", "break", alias($._yield_keyword, "yield")),
    discard_statement: ($) =>
      prec.right(PRECS.consume, seq($._discard_operator, $.self_expression)),
    _discard_operator: ($) => alias("discard", "discard"),
    assignment: ($) =>
      prec.left(
        PRECS.assignment,
        seq(
          field("target", $.directly_assignable_expression),
          field("operator", $._assignment_and_operator),
          field("result", $._expression)
        )
      ),
    // `each` takes one operand, as a prefix operator does (`repeat 2 * each arg + 3` multiplies by `each arg`), while
    // `repeat` covers the whole expression to its right.
    value_parameter_pack: ($) =>
      prec.left(
        PRECS.prefix_operations,
        seq(alias($._each_keyword, "each"), $._expression)
      ),
    value_pack_expansion: ($) =>
      prec.left(PRECS.parameter_pack, seq("repeat", $._expression)),
    availability_condition: ($) =>
      seq(
        $._hash_symbol,
        choice("available", "unavailable"),
        "(",
        sep1Opt($._availability_argument, ","),
        ")"
      ),
    _availability_argument: ($) =>
      choice(seq($.identifier, sep1($.integer_literal, ".")), "*"),
    ////////////////////////////////
    // Declarations - https://docs.swift.org/swift-book/ReferenceManual/Declarations.html
    ////////////////////////////////
    _global_declaration: ($) =>
      choice(
        $.import_declaration,
        $.property_declaration,
        $.typealias_declaration,
        $.function_declaration,
        $.init_declaration,
        $.class_declaration,
        $.protocol_declaration,
        $.operator_declaration,
        $.precedence_group_declaration,
        $.associatedtype_declaration,
        $.macro_declaration,
        // `@available(macOS 14, *)` NEWLINE `#Preview { ... }`
        alias($._attributed_macro_invocation, $.macro_invocation),
        // A function declared without a body, implemented elsewhere: `@_silgen_name("f") func f() -> Int`,
        // `@_extern(c) func g()`
        alias($._bodyless_function_declaration, $.protocol_function_declaration)
      ),
    _attributed_macro_invocation: ($) =>
      prec.right(
        seq(
          $.modifiers,
          $._hash_symbol,
          $.simple_identifier,
          optional($.type_parameters),
          optional($.call_suffix)
        )
      ),
    _type_level_declaration: ($) =>
      choice(
        $.import_declaration,
        $.property_declaration,
        $.typealias_declaration,
        $.function_declaration,
        $.init_declaration,
        $.class_declaration,
        $.protocol_declaration,
        $.deinit_declaration,
        $.subscript_declaration,
        $.operator_declaration,
        $.precedence_group_declaration,
        $.associatedtype_declaration,
        // A function whose body a macro provides (SE-0415): `@JavaMethod public func f() -> Int32`
        alias($._bodyless_function_declaration, $.protocol_function_declaration)
      ),
    _local_declaration: ($) =>
      choice(
        alias($._local_property_declaration, $.property_declaration),
        alias($._local_typealias_declaration, $.typealias_declaration),
        alias($._local_function_declaration, $.function_declaration),
        alias($._local_class_declaration, $.class_declaration)
      ),
    _local_property_declaration: ($) =>
      seq(
        optional(
          choice(
            $._locally_permitted_modifiers,
            // `nonisolated(unsafe) var x = 1` in a function body
            seq(
              optional($._locally_permitted_modifiers),
              alias($._nonisolated_modifier, $.member_modifier),
              optional($._locally_permitted_modifiers)
            )
          )
        ),
        $._modifierless_property_declaration
      ),
    _local_typealias_declaration: ($) =>
      seq(
        optional($._locally_permitted_modifiers),
        $._modifierless_typealias_declaration
      ),
    _local_function_declaration: ($) =>
      seq(
        optional($._locally_permitted_modifiers),
        $._modifierless_function_declaration
      ),
    _local_class_declaration: ($) =>
      seq(
        optional($._locally_permitted_modifiers),
        $._modifierless_class_declaration
      ),
    import_declaration: ($) =>
      seq(
        optional($.modifiers),
        "import",
        optional($._import_kind),
        $.identifier
      ),
    _import_kind: ($) =>
      choice(
        "typealias",
        "struct",
        "class",
        "enum",
        "protocol",
        "let",
        "var",
        "func"
      ),
    protocol_property_declaration: ($) =>
      prec.right(
        seq(
          optional($.modifiers),
          field("name", alias($._binding_kind_and_pattern, $.pattern)),
          optional($.type_annotation),
          optional($.type_constraints),
          $.protocol_property_requirements
        )
      ),
    protocol_property_requirements: ($) =>
      seq(
        "{",
        repeat(
          choice($.getter_specifier, $.setter_specifier, $.modify_specifier)
        ),
        "}"
      ),
    property_declaration: ($) =>
      seq(optional($.modifiers), $._modifierless_property_declaration),
    _modifierless_property_declaration: ($) =>
      prec.right(
        seq(
          $._possibly_async_binding_pattern_kind,
          sep1($._single_modifierless_property_declaration, ",")
        )
      ),
    _single_modifierless_property_declaration: ($) =>
      prec.left(
        seq(
          field("name", alias($._no_expr_pattern_already_bound, $.pattern)),
          optional($.type_annotation),
          optional($.type_constraints),
          optional(
            choice(
              $._expression_with_willset_didset,
              $._expression_without_willset_didset,
              $.willset_didset_block,
              field("computed_value", $.computed_property)
            )
          )
        )
      ),
    _expression_with_willset_didset: ($) =>
      prec.dynamic(
        1,
        seq(
          $._equal_sign,
          field("value", $._expression),
          $._observers_start,
          $.willset_didset_block
        )
      ),
    _expression_without_willset_didset: ($) =>
      seq($._equal_sign, field("value", $._expression)),
    willset_didset_block: ($) =>
      choice(
        seq("{", $.willset_clause, optional($.didset_clause), "}"),
        seq("{", $.didset_clause, optional($.willset_clause), "}")
      ),
    // An observer takes attributes and `mutating`/`nonmutating` (Swift's accessor modifiers), not a declaration's
    // modifiers: `final class` at the start of a computed property's body is a local class (`final class R {}`), not
    // the modifiers of an observer. The attributes go through the local declarations' rule, which reads the other
    // modifiers a local declaration may take too (`final`, `weak`, `lazy`), so the two readings share one prefix.
    _accessor_modifiers: ($) =>
      repeat1(prec.left(choice($._locally_permitted_modifiers, $.mutation_modifier))),
    willset_clause: ($) =>
      seq(
        optional(alias($._accessor_modifiers, $.modifiers)),
        "willSet",
        optional(seq("(", $.simple_identifier, ")")),
        $._block
      ),
    didset_clause: ($) =>
      seq(
        optional(alias($._accessor_modifiers, $.modifiers)),
        "didSet",
        optional(seq("(", $.simple_identifier, ")")),
        $._block
      ),
    typealias_declaration: ($) =>
      seq(optional($.modifiers), $._modifierless_typealias_declaration),
    _modifierless_typealias_declaration: ($) =>
      seq(
        "typealias",
        field("name", alias($.simple_identifier, $.type_identifier)),
        optional($.type_parameters),
        $._equal_sign,
        field("value", $._type),
        // `typealias A<T> = B<T> where T: P`
        optional($.type_constraints)
      ),
    function_declaration: ($) =>
      prec.right(
        seq($._bodyless_function_declaration, field("body", $.function_body))
      ),
    _modifierless_function_declaration: ($) =>
      prec.right(
        seq(
          $._modifierless_function_declaration_no_body,
          field("body", $.function_body)
        )
      ),
    _bodyless_function_declaration: ($) =>
      seq(
        optional($.modifiers),
        optional("class"), // XXX: This should be possible in non-last position, but that creates parsing ambiguity
        $._modifierless_function_declaration_no_body
      ),
    _modifierless_function_declaration_no_body: ($) =>
      prec.right(
        seq(
          $._non_constructor_function_decl,
          optional($.type_parameters),
          $._function_value_parameters,
          optional($._async_keyword),
          optional(choice($.throws_clause, $.throws)),
          optional(
            seq(
              $._arrow_operator,
              optional($.parameter_modifiers),
              field("return_type", $._possibly_implicitly_unwrapped_type)
            )
          ),
          optional($.type_constraints)
        )
      ),
    function_body: ($) => $._block,
    macro_declaration: ($) =>
      seq(
        $._macro_head,
        $.simple_identifier,
        optional($.type_parameters),
        $._macro_signature,
        optional(field("definition", $.macro_definition)),
        optional($.type_constraints)
      ),
    _macro_head: ($) => seq(optional($.modifiers), "macro"),
    _macro_signature: ($) =>
      seq(
        $._function_value_parameters,
        optional(seq($._arrow_operator, $._unannotated_type))
      ),
    macro_definition: ($) =>
      seq(
        $._equal_sign,
        field("body", choice($._expression, $.external_macro_definition))
      ),

    external_macro_definition: ($) =>
      seq($._hash_symbol, "externalMacro", $.value_arguments),

    class_declaration: ($) =>
      seq(optional($.modifiers), $._modifierless_class_declaration),
    _modifierless_class_declaration: ($) =>
      prec.right(
        choice(
          seq(
            field("declaration_kind", choice("class", "struct", "actor")),
            field("name", alias($.simple_identifier, $.type_identifier)),
            optional($.type_parameters),
            optional(seq(":", $._inheritance_specifiers)),
            optional($.type_constraints),
            field("body", $.class_body)
          ),
          seq(
            field("declaration_kind", "extension"),
            field("name", $._unannotated_type),
            optional($.type_parameters),
            optional(seq(":", $._inheritance_specifiers)),
            optional($.type_constraints),
            field("body", $.class_body)
          ),
          seq(
            optional("indirect"),
            field("declaration_kind", "enum"),
            field("name", alias($.simple_identifier, $.type_identifier)),
            optional($.type_parameters),
            optional(seq(":", $._inheritance_specifiers)),
            optional($.type_constraints),
            field("body", $.enum_class_body)
          )
        )
      ),
    class_body: ($) => seq("{", optional($._class_member_declarations), "}"),
    _inheritance_specifiers: ($) =>
      prec.left(sep1($._annotated_inheritance_specifier, choice(",", "&"))),
    inheritance_specifier: ($) =>
      prec.left(
        field(
          "inherits_from",
          choice($.user_type, $.function_type, $.suppressed_constraint)
        )
      ),
    _annotated_inheritance_specifier: ($) =>
      seq(repeat($.attribute), $.inheritance_specifier),
    type_parameters: ($) =>
      seq(
        "<",
        sep1Opt($.type_parameter, ","),
        optional($.type_constraints),
        ">"
      ),
    type_parameter: ($) =>
      seq(
        optional($.type_parameter_modifiers),
        optional("let"),
        $._type_parameter_possibly_packed,
        optional(seq(":", $._type))
      ),
    _type_parameter_possibly_packed: ($) =>
      choice(
        alias($.simple_identifier, $.type_identifier),
        $.type_parameter_pack
      ),

    type_constraints: ($) =>
      // No trailing comma (Swift allows none in a `where` clause): after `A == B,` and a newline, the clause goes on,
      // even in a declaration that may end there (`associatedtype`, an `init` in a protocol).
      prec.right(seq($.where_keyword, sep1($.type_constraint, ","))),
    type_constraint: ($) =>
      choice($.inheritance_constraint, $.equality_constraint),
    inheritance_constraint: ($) =>
      seq(
        repeat($.attribute),
        field("constrained_type", $._constrained_type),
        ":",
        field("inherits_from", $._possibly_implicitly_unwrapped_type)
      ),
    equality_constraint: ($) =>
      seq(
        repeat($.attribute),
        field("constrained_type", $._constrained_type),
        choice($._equal_sign, $._eq_eq),
        field("must_equal", $._type)
      ),
    _constrained_type: ($) =>
      choice(
        $.identifier,
        // fork.15: a member type that `identifier` cannot hold: with generic arguments (`Rules.IsSmall<T>: P`), or
        // optional (`A.Value? == B.Value`)
        alias($._generic_member_type, $.user_type),
        alias($._optional_member_type, $.optional_type),
        seq(
          $._unannotated_type,
          optional(seq($._dot, sep1($.simple_identifier, $._dot)))
        )
      ),
    // A dotted name, as `identifier` (a type's `.` loses to its `.`), until what only a type may hold; then the tree
    // of the same type elsewhere.
    _member_type_name: ($) =>
      seq(
        alias($.simple_identifier, $.type_identifier),
        repeat1(seq($._dot, alias($.simple_identifier, $.type_identifier)))
      ),
    _generic_member_type: ($) =>
      seq($._member_type_name, $.type_arguments, repeat(seq($._dot, $._simple_user_type))),
    _optional_member_type: ($) =>
      seq(
        field("wrapped", alias(choice($._member_type_name, $._generic_member_type), $.user_type)),
        repeat1(choice(alias($._immediate_quest, "?"), alias($._double_optional, "??")))
      ),
    // A block comment is trivia, also at the start of a line: the scanner ends the member before it on the line break
    // (`var a = 1` NEWLINE `/* c */ var b = 2`), so it never separates members itself (`var s/* c */: T { 1 }`).
    _class_member_separator: ($) => $._semi,
    _class_member_declarations: ($) =>
      seq(
        sep1(
          choice(
            $._type_level_declaration,
            $.directive,
            $.diagnostic,
            // A freestanding declaration macro: `#Middleware(using: auth) { ... }`
            $.macro_invocation
          ),
          $._class_member_separator
        ),
        optional($._class_member_separator)
      ),
    _function_value_parameters: ($) =>
      repeat1(
        seq("(", optional(sep1Opt($._function_value_parameter, ",")), ")")
      ),
    _function_value_parameter: ($) =>
      seq(
        // `@ViewBuilder content: () -> V`, `@_inheritActorContext @_implicitSelfCapture operation: ...`
        repeat($.attribute),
        $.parameter,
        optional(seq($._equal_sign, field("default_value", $._expression)))
      ),
    parameter: ($) =>
      seq(
        optional(field("external_name", $.simple_identifier)),
        field("name", $.simple_identifier),
        ":",
        optional($.parameter_modifiers),
        field("type", $._possibly_implicitly_unwrapped_type),
        optional($._three_dot_operator)
      ),
    _non_constructor_function_decl: ($) =>
      seq(
        "func",
        field(
          "name",
          // A range operator names a function too: `static func ..< (minimum: Self, maximum: Self)`, `prefix func
          // ... (maximum: Self)`. As a value it stays the range it reads as (`a[...]`).
          choice(
            $.simple_identifier,
            $._referenceable_operator,
            $._range_operator,
            // fork.15: Swift splits the `<` that opens generic parameters off an operator's name (`func ==<T>`, the
            // `==` operator; `func <<T>`, the `<` one).
            alias($._operator_name_before_generics, $.custom_operator)
          )
        )
      ),
    // As a value (`reduce(0, +)`, `sorted(by: <)`), an operator is the reading of last resort: one with an operand
    // after it is a prefix operator (`!(a && b)`, `-(x + 1)`, `!.x`), never a reference to the operator function
    // called with arguments or a member of it.
    _referenceable_operator: ($) =>
      prec.dynamic(
        -2,
        choice(
          $.custom_operator,
          $._comparison_operator,
          $._additive_operator,
          $._multiplicative_operator,
          $._equality_operator,
          $._comparison_operator,
          $._assignment_and_operator,
          "++",
          "--",
          $.bang,
          "~",
          "|",
          "^",
          "<<",
          ">>",
          "&<<",
          "&>>",
          "&"
        )
      ),
    // Hide the fact that certain symbols come from the custom scanner by aliasing them to their
    // string variants. This keeps us from having to see them in the syntax tree (which would be
    // noisy) but allows callers to refer to them as nodes by their text form like with any
    // operator.
    _equal_sign: ($) => alias($._eq_custom, "="),
    _eq_eq: ($) => alias($._eq_eq_custom, "=="),
    _dot: ($) => alias($._dot_custom, "."),
    _arrow_operator: ($) => alias($._arrow_operator_custom, "->"),
    _conjunction_operator: ($) => alias($._conjunction_operator_custom, "&&"),
    _disjunction_operator: ($) => alias($._disjunction_operator_custom, "||"),
    _nil_coalescing_operator: ($) =>
      alias($._nil_coalescing_operator_custom, "??"),
    _double_optional: ($) => alias($._double_optional_custom, "??"),
    _as: ($) => alias($._as_custom, "as"),
    _as_quest: ($) => alias($._as_quest_custom, "as?"),
    _as_bang: ($) => alias($._as_bang_custom, "as!"),
    _hash_symbol: ($) => alias($._hash_symbol_custom, "#"),
    bang: ($) => choice($._bang_custom, "!"),
    _async_keyword: ($) => alias($._async_keyword_custom, "async"),
    _async_modifier: ($) => token("async"),
    throws: ($) => choice($._throws_keyword, $._rethrows_keyword),
    throws_clause: ($) =>
      seq($._throws_keyword, "(", field("type", $._unannotated_type), ")"),
    enum_class_body: ($) =>
      seq(
        "{",
        repeat(
          choice(
            $.enum_entry,
            $._type_level_declaration,
            $.directive,
            $.diagnostic,
            $.macro_invocation
          )
        ),
        "}"
      ),
    enum_entry: ($) =>
      seq(
        optional($.modifiers),
        optional("indirect"),
        "case",
        sep1(
          seq(
            field("name", $.simple_identifier),
            optional($._enum_entry_suffix)
          ),
          ","
        ),
        optional(";")
      ),
    _enum_entry_suffix: ($) =>
      choice(
        field("data_contents", $.enum_type_parameters),
        seq($._equal_sign, field("raw_value", $._expression))
      ),
    enum_type_parameters: ($) =>
      seq(
        "(",
        optional(
          sep1(
            seq(
              optional(
                seq(
                  choice(
                    seq(optional($.wildcard_pattern), $.simple_identifier),
                    // `case vsock(_: Address)`
                    $.wildcard_pattern
                  ),
                  ":"
                )
              ),
              $._type,
              optional(seq($._equal_sign, $._expression))
            ),
            ","
          )
        ),
        ")"
      ),
    protocol_declaration: ($) =>
      prec.right(
        seq(
          optional($.modifiers),
          field("declaration_kind", "protocol"),
          field("name", alias($.simple_identifier, $.type_identifier)),
          optional($.type_parameters),
          optional(seq(":", $._inheritance_specifiers)),
          optional($.type_constraints),
          field("body", $.protocol_body)
        )
      ),
    protocol_body: ($) =>
      seq("{", optional($._protocol_member_declarations), "}"),
    _protocol_member_declarations: ($) =>
      seq(
        sep1(
          choice($._protocol_member_declaration, $.directive, $.diagnostic),
          $._semi
        ),
        optional($._semi)
      ),
    _protocol_member_declaration: ($) =>
      choice(
        alias(
          seq(
            $._bodyless_function_declaration,
            optional(field("body", $.function_body))
          ),
          $.protocol_function_declaration
        ),
        $.init_declaration,
        $.deinit_declaration,
        $.protocol_property_declaration,
        $.typealias_declaration,
        $.associatedtype_declaration,
        $.subscript_declaration
      ),
    init_declaration: ($) =>
      prec.right(
        seq(
          optional($.modifiers),
          optional("class"),
          field("name", "init"),
          optional(choice($._quest, $.bang)),
          optional($.type_parameters),
          $._function_value_parameters,
          optional($._async_keyword),
          optional(choice($.throws_clause, $.throws)),
          optional($.type_constraints),
          optional(field("body", $.function_body))
        )
      ),
    deinit_declaration: ($) =>
      prec.right(
        seq(optional($.modifiers), "deinit", field("body", $.function_body))
      ),
    subscript_declaration: ($) =>
      prec.right(
        seq(
          optional($.modifiers),
          "subscript",
          optional($.type_parameters),
          $._function_value_parameters,
          optional(
            seq(
              $._arrow_operator,
              optional($.parameter_modifiers),
              field("return_type", $._possibly_implicitly_unwrapped_type)
            )
          ),
          optional($.type_constraints),
          $.computed_property
        )
      ),
    computed_property: ($) =>
      seq(
        "{",
        choice(
          optional($.statements),
          repeat(
            choice($.computed_getter, $.computed_setter, $.computed_modify)
          )
        ),
        "}"
      ),
    computed_getter: ($) =>
      seq(repeat($.attribute), $.getter_specifier, optional($._block)),
    computed_modify: ($) =>
      seq(repeat($.attribute), $.modify_specifier, optional($._block)),
    computed_setter: ($) =>
      seq(
        repeat($.attribute),
        $.setter_specifier,
        optional(seq("(", $.simple_identifier, ")")),
        optional($._block)
      ),
    // An accessor's keyword that is also an identifier (`borrow`, `_read`) is the accessor wherever that reading can go
    // on, as in Swift, whose accessor block is one when it opens with an accessor's keyword: `_read { yield x }` and
    // `borrow { x }` are accessors, not calls with a closure; `{ borrow(other) }` still calls `borrow`.
    getter_specifier: ($) =>
      prec(1, seq(
        // `borrowing get` (a getter of a `~Escapable` value). Swift reads the same modifiers before any accessor
        // (`mutating`, `nonmutating`, `borrowing`, `consuming`, `__consuming`): `consuming set`, `borrowing _modify`.
        optional(choice($.mutation_modifier, $.parameter_modifier)),
        // `borrow`, the `unsafeAddress` addressor and the `_read` coroutine read the value in place.
        choice("get", "borrow", "unsafeAddress", "_read"),
        optional($._getter_effects)
      )),
    // `init(newValue) { ... }`: an init accessor (SE-0400) takes its value as a setter does.
    setter_specifier: ($) =>
      seq(
        optional(choice($.mutation_modifier, $.parameter_modifier)),
        choice("set", "init")
      ),
    // `mutate` and the `unsafeMutableAddress` addressor give in-place access, as `_modify` does. Only `mutate` does not
    // open an accessor block in Swift, where it follows another accessor: `{ mutate { x } }` calls `mutate`.
    modify_specifier: ($) =>
      choice(
        prec(1, seq(
          optional(choice($.mutation_modifier, $.parameter_modifier)),
          choice("_modify", "unsafeMutableAddress")
        )),
        prec(-1, seq(optional(choice($.mutation_modifier, $.parameter_modifier)), "mutate"))
      ),
    _getter_effects: ($) =>
      repeat1(choice($._async_keyword, $.throws_clause, $.throws)),
    operator_declaration: ($) =>
      seq(
        choice("prefix", "infix", "postfix"),
        "operator",
        $._referenceable_operator,
        optional(seq(":", $.simple_identifier)),
        optional($.deprecated_operator_declaration_body)
      ),
    // The Swift compiler no longer accepts these, but some very old code still uses it.
    deprecated_operator_declaration_body: ($) =>
      seq("{", repeat(choice($.simple_identifier, $._basic_literal)), "}"),
    precedence_group_declaration: ($) =>
      seq(
        "precedencegroup",
        $.simple_identifier,
        "{",
        optional($.precedence_group_attributes),
        "}"
      ),
    precedence_group_attributes: ($) => repeat1($.precedence_group_attribute),
    precedence_group_attribute: ($) =>
      seq(
        $.simple_identifier,
        ":",
        choice($.simple_identifier, $.boolean_literal)
      ),
    associatedtype_declaration: ($) =>
      seq(
        optional($.modifiers),
        "associatedtype",
        field("name", alias($.simple_identifier, $.type_identifier)),
        // `associatedtype Index: Equatable, Hashable`
        optional(seq(":", sep1(field("must_inherit", $._type), ","))),
        // The default comes before the `where` clause: `associatedtype A: Q = Double where A.X: R`
        optional(seq($._equal_sign, field("default_value", $._type))),
        optional($.type_constraints)
      ),
    ////////////////////////////////
    // Attributes - https://docs.swift.org/swift-book/ReferenceManual/Attributes.html
    ////////////////////////////////
    attribute: ($) =>
      seq(
        "@",
        // fork.15: also the names of Swift's argument-less type attributes (see `_type_attribute`), which are
        // keywords right after an `@`
        alias(choice($._attribute_name, $._simple_type_attribute_name), $.user_type),
        // attribute arguments are a mess of special cases, maybe this is good enough?
        optional(seq("(", optional(sep1Opt($._attribute_argument, ",")), ")"))
      ),
    // An attribute's name is a `user_type` whose dots are plain, immediate `.` tokens rather than the scanner's
    // `_dot`. After a name the scanner may then tell an attribute apart from a dotted name read as a type, which it
    // ends at a newline before a bracketed group that starts a statement: after an attribute, a function type,
    // closure parameters or a capture list may follow on the next line (`{ @MainActor` NEWLINE `[weak self] in`).
    _attribute_name: ($) => sep1($._simple_user_type, token.immediate(".")),
    // A keyword as a label, as a call argument's may be (`value_argument_label`): `@Wrap(where: x)`, `@Wrap(if: x)`,
    // `@Attr(where:)`.
    _attribute_argument_keyword_label: ($) =>
      choice(
        alias("if", $.simple_identifier),
        alias("switch", $.simple_identifier),
        alias($.where_keyword, $.simple_identifier)
      ),
    _attribute_argument: ($) =>
      choice(
        // labeled function parameters, used in custom property wrappers; `self:` in `@_lifetime(self: copy self)`
        seq(
          choice(
            $.simple_identifier,
            $._attribute_argument_keyword_label,
            $.self_expression
          ),
          ":",
          $._expression
        ),
        // `@_specialize(where T == Int)`, `@_specialize(exported: true, where T == Int)`
        $.type_constraints,
        // Lifetime dependences: `@_lifetime(borrow self)`, `@_lifetime(borrow x)`
        prec(
          1,
          seq(
            optional(seq($.simple_identifier, ":")),
            alias("borrow", $.simple_identifier),
            choice($.simple_identifier, $.self_expression)
          )
        ),
        // Unlabeled function parameters, simple identifiers, or `*`
        $._expression,
        // fork.15: a function's declaration without its body, as `@abi` takes (SE-0476): `@abi(func f(_: Int))`.
        alias($._modifierless_function_declaration_no_body, $.protocol_function_declaration),
        // fork.15: a generic `where` clause right after a differentiability argument, with no comma, as in Swift:
        // `@differentiable(reverse where T: P)`, `@differentiable(reverse, wrt: (x, y) where T: P)`
        seq(
          optional(seq($.simple_identifier, ":")),
          choice($.simple_identifier, $.self_expression, $.integer_literal, $.tuple_expression),
          $.type_constraints
        ),
        // References to param names (used in `@objc(foo:bar:)`)
        repeat1(
          seq(
            choice($.simple_identifier, $._attribute_argument_keyword_label),
            ":"
          )
        ),
        // Version restrictions (iOS 3.4.5, Swift 5.0.0)
        seq(repeat1($.simple_identifier), sep1($.integer_literal, ".")),
        // Labeled version restrictions (`@backDeployed(before: macOS 14)`)
        seq(
          $.simple_identifier,
          ":",
          repeat1($.simple_identifier),
          sep1($.integer_literal, ".")
        ),
        // A labeled version of three numbers or more (`@available(macOS, introduced: 10.12.1)`), not a member of a
        // number: its first two numbers are one literal, as Swift's lexer reads them too.
        prec.dynamic(
          1,
          seq(
            $.simple_identifier,
            ":",
            $.real_literal,
            repeat1(seq($._dot, $.integer_literal))
          )
        )
      ),
    ////////////////////////////////
    // Patterns - https://docs.swift.org/swift-book/ReferenceManual/Patterns.html
    ////////////////////////////////
    _universally_allowed_pattern: ($) =>
      choice(
        $.wildcard_pattern,
        $._preferred_tuple_pattern,
        $._type_casting_pattern,
        $._case_pattern
      ),
    _bound_identifier: ($) => field("bound_identifier", $.simple_identifier),

    _binding_pattern_no_expr: ($) =>
      seq(
        choice(
          $._universally_allowed_pattern,
          $._binding_pattern,
          $._bound_identifier,
          // `for case (let x, let y) in pairs`, `for case (let x as B) in items`: `case` may precede any pattern of a
          // `for` loop, a tuple of bindings too (`case let` and `case .some(...)` are read by their own rules).
          seq("case", $._preferred_tuple_pattern)
        ),
        optional($._quest)
      ),
    _no_expr_pattern_already_bound: ($) =>
      seq(
        choice($._universally_allowed_pattern, $._bound_identifier),
        optional($._quest)
      ),
    // fork.14: precedence -1, as `tuple_expression`, so that `case (a)...b:` keeps both readings of `(a)`
    // (a tuple pattern, or a parenthesized operand) until what follows it decides.
    _binding_pattern_with_expr: ($) =>
      prec(
        -1,
        seq(
          choice(
            $._universally_allowed_pattern,
            $._binding_pattern,
            $._expression
          ),
          optional($._quest)
        )
      ),
    _non_binding_pattern_with_expr: ($) =>
      seq(
        choice($._universally_allowed_pattern, $._expression),
        optional($._quest)
      ),
    _direct_or_indirect_binding: ($) =>
      seq(
        choice(
          $._binding_kind_and_pattern,
          // `if case 200..<300 = code`, `guard case "x"? = s`: as in a `switch` case, any pattern, an expression too.
          seq("case", choice($._binding_pattern_no_expr, $._expression_pattern))
        ),
        optional($.type_annotation)
      ),
    // fork.15: never an assignment's target (`if case 401 = r?.code` matches `r?.code`); a `?` before the `=` is an
    // optional pattern's (`case x? = y`), not a ternary's.
    _expression_pattern: ($) =>
      prec.left(1, seq($._expression, optional($._quest))),
    value_binding_pattern: ($) => field("mutability", choice("var", "let")),
    _possibly_async_binding_pattern_kind: ($) =>
      seq(optional($._async_modifier), $.value_binding_pattern),
    _binding_kind_and_pattern: ($) =>
      seq(
        $._possibly_async_binding_pattern_kind,
        $._no_expr_pattern_already_bound
      ),
    wildcard_pattern: ($) => "_",
    _tuple_pattern_item: ($) =>
      choice(
        seq(
          $.simple_identifier,
          seq(":", alias($._binding_pattern_with_expr, $.pattern))
        ),
        alias($._binding_pattern_with_expr, $.pattern)
      ),
    _tuple_pattern: ($) =>
      seq(
        "(",
        sep1Opt(
          choice(
            $._tuple_pattern_item,
            // fork.15: an argument's label that a pattern's start lexes otherwise, as a call's may be: `_`, the
            // wildcard here (`case .e(_: let x)`), and the words a pattern may start with (`case .e(true: let a)`,
            // `case .e(is: let b)`; not `nil`, see `value_argument_label`).
            seq(
              choice(
                alias($.wildcard_pattern, $.simple_identifier),
                alias(
                  choice("true", "false", "self", "super", "try", "await", "if", "switch", "is", "case", "let", "var"),
                  $.simple_identifier
                )
              ),
              ":",
              alias($._binding_pattern_with_expr, $.pattern)
            )
          ),
          ","
        ),
        ")"
      ),
    // fork.14: where a whole pattern `(a)` reads both as a tuple pattern and as a parenthesized
    // expression, the tuple pattern wins.
    _preferred_tuple_pattern: ($) =>
      choice(
        prec.dynamic(1, seq("(", sep1Opt($._tuple_pattern_item, ","), ")")),
        // fork.15: an empty one, as in Swift (`let () = f()`, `for () in`). Where it reads as an empty tuple
        // expression too (`case ():`), the expression wins, as before.
        prec.dynamic(-1, prec(PRECS.tuple, seq("(", ")")))
      ),
    _case_pattern: ($) =>
      choice(
        prec.dynamic(
          1,
          seq(
            optional("case"),
            // XXX this should just be _type but that creates ambiguity
            optional(alias($._navigable_user_type, $.user_type)),
            $._dot,
            // A keyword names a case too (`case .if(let c):`, fork.15: `case .self(let s):`); `async` already reads
            // as an identifier.
            choice($.simple_identifier, alias(choice("if", "switch", "self"), $.simple_identifier)),
            optional($._tuple_pattern)
          )
        ),
        // fork.15: a case by its name alone, which Swift looks up (`case close(let p):` in the enum's own code). The
        // same text reads as a call too (`case max(a, b):`, `case f(a)...f(b):`): at the precedence of a name's
        // expression, both readings go on, and the call wins where both end.
        prec(PRECS.expr, prec.dynamic(-1, seq(optional("case"), $.simple_identifier, $._tuple_pattern)))
      ),
    _type_casting_pattern: ($) =>
      choice(
        seq("is", $._type),
        seq(alias($._binding_pattern_no_expr, $.pattern), $._as, $._type)
      ),
    _binding_pattern: ($) =>
      seq(
        seq(optional("case"), $.value_binding_pattern),
        $._no_expr_pattern_already_bound
      ),

    // ==========
    // Modifiers
    // ==========
    modifiers: ($) =>
      repeat1(
        prec.left(
          choice(
            $._non_local_scope_modifier,
            $._locally_permitted_modifiers,
            // A compiler directive may follow an attribute (SE-0367): `@available(*, deprecated)` NEWLINE
            // `#if compiler(>=6)` NEWLINE `@preconcurrency` NEWLINE `#endif`. Never first: a directive on the line
            // before a declaration is a statement or member of its own.
            seq($.attribute, repeat1($.directive))
          )
        )
      ),
    _locally_permitted_modifiers: ($) =>
      repeat1(choice($.attribute, $._locally_permitted_modifier)),
    parameter_modifiers: ($) => repeat1($.parameter_modifier),
    _modifier: ($) =>
      choice($._non_local_scope_modifier, $._locally_permitted_modifier),
    _non_local_scope_modifier: ($) =>
      choice(
        $.member_modifier,
        $.visibility_modifier,
        $.function_modifier,
        $.mutation_modifier,
        $.property_modifier,
        $.parameter_modifier
      ),
    _locally_permitted_modifier: ($) =>
      choice(
        $.ownership_modifier,
        $.inheritance_modifier,
        $.property_behavior_modifier
      ),
    property_behavior_modifier: ($) => "lazy",
    type_modifiers: ($) =>
      // As many as follow: after one, `nonisolated` is the next one, not the type's name.
      prec.right(
        repeat1(
          choice(
            alias($._type_attribute, $.attribute),
            // SE-0461: a function type that runs on its caller's actor, `nonisolated(nonsending) () async -> Void`;
            // the modifier a declaration takes for the same (see `_nonisolated_modifier`).
            alias($._nonisolated_type_specifier, $.member_modifier)
          )
        )
      ),
    _nonisolated_type_specifier: ($) =>
      seq("nonisolated", "(", "nonsending", ")"),
    // In a type, an attribute's arguments follow its name directly, as Swift requires there: `@Sendable (A.B) async
    // throws -> C` is a function type whose parameters are `(A.B)`, while `@convention(c) (Int) -> Void` passes `c`.
    _type_attribute: ($) =>
      seq(
        "@",
        choice(
          // fork.15: Swift's type attributes that take no arguments, after which a `(` starts the function type even
          // with no space (`@Sendable(any Database) -> T`)
          alias($._simple_type_attribute_name, $.user_type),
          seq(
            alias($._attribute_name, $.user_type),
            optional(seq(token.immediate("("), optional(sep1Opt($._attribute_argument, ",")), ")"))
          )
        )
      ),
    _simple_type_attribute_name: ($) =>
      alias(
        choice(
          "Sendable",
          "escaping",
          "autoclosure",
          "noescape",
          "unchecked",
          "preconcurrency",
          "retroactive",
          "noDerivative",
          "_local",
          "_noMetadata"
        ),
        $.type_identifier
      ),
    member_modifier: ($) =>
      choice(
        "override",
        "convenience",
        "required",
        // `nonisolated` may optionally take a parenthesized argument: `nonisolated(unsafe)`
        // (SE-0414-style escape hatch) or `nonisolated(nonsending)` (SE-0461).
        $._nonisolated_modifier
      ),
    _nonisolated_modifier: ($) =>
      seq(
        "nonisolated",
        optional(seq("(", choice("unsafe", "nonsending"), ")"))
      ),
    visibility_modifier: ($) =>
      seq(
        choice(
          "public",
          "private",
          "internal",
          "fileprivate",
          "open",
          "package"
        ),
        optional(seq("(", "set", ")"))
      ),
    type_parameter_modifiers: ($) => repeat1($.attribute),
    function_modifier: ($) => choice("infix", "postfix", "prefix"),
    mutation_modifier: ($) => choice("mutating", "nonmutating"),
    property_modifier: ($) =>
      choice("static", "dynamic", "optional", "class", "distributed"),
    inheritance_modifier: ($) => choice("final"),
    parameter_modifier: ($) =>
      choice(
        "inout",
        "@escaping",
        "@autoclosure",
        // The underscored ownership modifiers that predate `borrowing` and `consuming`, still used in the standard
        // library's style: `_ x: __owned Element`, `__consuming func`.
        "__owned",
        "__shared",
        "__consuming",
        $._parameter_ownership_modifier
      ),
    ownership_modifier: ($) =>
      choice("weak", "unowned", "unowned(safe)", "unowned(unsafe)"),
    _parameter_ownership_modifier: ($) =>
      choice("borrowing", "consuming", "sending", "isolated"),
    use_site_target: ($) =>
      seq(
        choice(
          "property",
          "get",
          "set",
          "receiver",
          "param",
          "setparam",
          "delegate"
        ),
        ":"
      ),
    directive: ($) =>
      prec.right(
        PRECS.comment,
        choice(
          seq(alias($._directive_if, "#if"), $._compilation_condition),
          seq(alias($._directive_elseif, "#elseif"), $._compilation_condition),
          seq(alias($._directive_else, "#else")),
          seq(alias($._directive_endif, "#endif"))
        )
      ),
    _compilation_condition: ($) =>
      prec.right(
        choice(
          seq("os", "(", $.simple_identifier, ")"),
          seq("arch", "(", $.simple_identifier, ")"),
          seq(
            "swift",
            "(",
            $._comparison_operator,
            sep1($.integer_literal, "."),
            ")"
          ),
          seq(
            "compiler",
            "(",
            $._comparison_operator,
            sep1($.integer_literal, "."),
            ")"
          ),
          seq(
            "canImport",
            "(",
            sep1($.simple_identifier, "."),
            // `canImport(Module, _version: 2.1)`
            optional(
              seq(
                ",",
                $.simple_identifier,
                ":",
                choice(sep1($.integer_literal, "."), $.line_string_literal)
              )
            ),
            ")"
          ),
          // Any other platform condition: `hasFeature(X)`, `hasAttribute(x)`, `_runtime(_ObjC)`,
          // `_endian(little)`, `_pointerBitWidth(_64)`.
          seq(
            $.simple_identifier,
            token.immediate("("),
            sep1($.simple_identifier, "."),
            ")"
          ),
          seq("targetEnvironment", "(", $.simple_identifier, ")"),
          $.boolean_literal,
          $.simple_identifier,
          seq("(", $._compilation_condition, ")"),
          seq("!", $._compilation_condition),
          seq(
            $._compilation_condition,
            $._conjunction_operator,
            $._compilation_condition
          ),
          seq(
            $._compilation_condition,
            $._disjunction_operator,
            $._compilation_condition
          )
        )
      ),
    diagnostic: ($) =>
      prec(
        PRECS.comment,
        seq(
          $._hash_symbol,
          choice(
            // Using regexes here, rather than actually validating the string literal, because complex string literals
            // cannot be used inside `token()` and we need that to ensure we get the right precedence.
            /error([^\r\n]*)/,
            /warning([^\r\n]*)/,
            /sourceLocation([^\r\n]*)/,
            // The message on the lines after the parenthesis: `#warning(` NEWLINE `"..."` NEWLINE `)`
            seq(
              /(error|warning)\([ \t]*\r?\n/,
              choice($.line_string_literal, $.multi_line_string_literal),
              ")"
            )
          )
        )
      ),
    // Dumping ground for any nodes that used to exist in the grammar, but have since been removed for whatever
    // reason.
    // Neovim applies updates non-atomically to the parser and the queries. Meanwhile, `tree-sitter` rejects any query
    // that contains any unrecognized nodes. Putting those two facts together, we see that we must never remove nodes
    // that once existed.
    unused_for_backward_compatibility: ($) =>
      choice(alias("unused1", "try?"), alias("unused2", "try!")),
  },
});
function bitwise_production($, precedence, operator) {
  return prec.left(
    precedence,
    seq(
      field("lhs", $._expression),
      field("op", operator),
      field("rhs", $._expression)
    )
  );
}

// What a prefix operator applies to. Inlined (not a rule of its own) so that it adds no reduction.
function prefix_target($) {
  return choice(
    $._expression,
    alias(choice("async", "if", "switch"), $._expression)
  );
}

function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}
function sep1Opt(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)), optional(separator));
}

function tree_sitter_version_supports_emoji() {
  try {
    return (
      TREE_SITTER_CLI_VERSION_MAJOR > 0 ||
      TREE_SITTER_CLI_VERSION_MINOR > 20 ||
      TREE_SITTER_CLI_VERSION_PATCH >= 5
    );
  } catch (err) {
    if (err instanceof ReferenceError) {
      return false;
    } else {
      throw err;
    }
  }
}
