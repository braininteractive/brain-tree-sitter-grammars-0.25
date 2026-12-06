const IDENTIFIER_CHARS = /[^\x00-\x1F\s:;`"'@$#.,|^&<=>+\-*/\\%?!~()\[\]{}]*/;
const LOWER_ALPHA_CHAR = /[^\x00-\x1F\sA-Z0-9:;`"'@$#.,|^&<=>+\-*/\\%?!~()\[\]{}]/;

module.exports = grammar({
  name: 'rbs',

  extras: $ => [
    $.comment,
    /\s/,
    /\\\r?\n/
  ],

  inline: $ => [
    $._no_parantheses_type,
    $._parantheses_type,
    $._nestable_decls,
    $._attribute_name,
    $.inline_body,
    $.method_type_parameter,
  ],

  conflicts: $ => [
    [$.required_positionals],
    [$.optional_positionals],
    [$.trailing_positionals],
    [$.alias_name, $.identifier_suffix],
    [$.type],
    [$.class_name, $.type_variable],
    [$.inline_class_annotation, $.class_decl, $.class_alias_decl],
    [$.inline_class_annotation, $.module_decl, $.module_alias_decl],
  ],

  word: $ => $.identifier,

  rules: {
    program: $ => choice(
      seq(repeat($.use_directive), repeat($.decl)),
      $.inline_type,
      $.inline_content
    ),

    inline_content: $ => seq($.inline_type, repeat1(seq($.inline_prefix, $.inline_body))),

    inline_type: $ => seq(
      optional($.inline_prefix),
      $.inline_body
    ),

    inline_body: $ => choice(
      prec(6, alias("override", $.inline_override)),
      prec(6, alias("skip", $.inline_skip)),
      prec(6, seq(alias("generic", $.inline_generic), $.module_type_parameter, optional($.inline_doc_comment))),
      prec(5, $.inline_doc),
      prec(4, $.method_type),
      prec(3, $.method_type_body),
      prec(2, seq($.ivar_member, optional($.inline_doc_comment))),
      prec(1, seq(repeat($.inline_class_annotation), $.type))
    ),

    inline_doc: $ => choice(
      seq(seq(alias("&", $.block_operator), optional($.var_name)), ":", optional(alias("?", $.optional_block_operator)), $.inline_block_type, optional($.inline_doc_comment)),
      seq(seq(alias(/\*\*?/, $.rest_operator), optional($.var_name)), ":", $.type, optional($.inline_doc_comment)),
      seq(alias("!return", $.var_name), ":", $.type, optional($.inline_doc_comment)),
      seq($.var_name, ":", $.type, optional($.inline_doc_comment)),
    ),

    inline_block_type: $ => seq(optional($.parameters), "->", $.type),

    inline_doc_comment: $ => seq("--", /.*/),

    inline_class_annotation: $ => choice(
      "inherits",
      "module-self",
      "module",
      "class",
    ),

    inline_prefix: $ => token(choice(
      /#:\s*/,
      /#\s*@rbs\s*/,
      /#\s*\|\s*/
    )),

    constant: $ => /[A-Z]\w*/,
    interface: $ => /_[A-Z]\w*/,

    self: $ => "self",

    _no_parantheses_type: $ => choice(
      $.class_type,
      $.interface_type,
      $.alias_type,
      $.singleton_type,
      $._literal,
      $.union_type,
      $.intersection_type,
      $.optional_type,
      $.record_type,
      $.tuple_type,
      $.builtin_type,
      $.proc,
    ),

    // `((A | B))`: a parenthesised type in parentheses keeps its own `type` node
    _parantheses_type: $ => seq("(", choice($._no_parantheses_type, seq("(", $.type, ")")), ")"),

    type: $ => choice(
      $._no_parantheses_type,
      $._parantheses_type,
    ),

    builtin_type: $ => choice(
      $.self,
      "instance",
      "class",
      "bool",
      "class",
      "untyped",
      "__todo__",
      "nil",
      "top",
      "bot",
      "void",
    ),

    comment: $ => token(prec(-2,
      seq('#', /.*/),
    )),

    class_type: $ => prec.right(seq($.class_name, optional($.type_arguments))),

    interface_type: $ => prec.right(seq($.interface_name, optional($.type_arguments))),

    alias_type: $ => prec.right(seq($.alias_name, optional($.type_arguments))),

    singleton_type: $ => prec.right(seq("singleton", "(", $.class_name, ")", optional($.type_arguments))),

    union_type: $ => prec.left(-1, seq(field("left", $.type), "|", field("right", $.type))),

    intersection_type: $ => prec.left(2, seq(field("left", $.type), "&", field("right", $.type))),

    // `?` may follow a space, as in RBS: `?invalid: :replace ?`
    optional_type: $ => prec(3, seq($.type, choice(token.immediate("?"), "?"))),

    tuple_type: $ => seq("[", optional(seq(commaSep1($.type), optional(","))), "]"),

    _record_type_single: $ => choice(
      seq(optional("?"), field("key", alias(choice($.identifier, $.constant), $.record_key)), ":", field("value", $.type)),
      // A literal key: `{ 'name' => String, :id => Integer }`
      seq(optional("?"), field("key", $._literal), "=>", field("value", $.type)),
    ),
    record_type: $ => seq("{", optional(seq(commaSep1($._record_type_single), optional(","))), "}"),

    class_name: $ => seq(optional($.namespace), $.constant),
    interface_name: $ => seq(optional($.namespace), $.interface),
    alias_name: $ => seq(optional($.namespace), $.identifier),

    type_variable: $ => $.constant,

    _scope: $ => token("::"),
    namespace: $ => prec.right(2, choice(
      $._scope,
      seq(optional($.namespace), $.constant, $._scope),
    )),

    type_arguments: $ => seq("[", commaSep1($.type), "]"),

    _literal: $ => choice(
      $.string_literal,
      $.symbol_literal,
      $.integer_literal,
      "true",
      "false"
    ),

    string_literal: $ => choice(
      seq('"', repeat(choice($.double_quote_string_body, $.escape_sequence)), '"'),
      seq('\'', repeat(choice($.single_quote_string_body, $.escape_sequence)), '\''),
    ),

    double_quote_string_body: $ => token(/[^"\\]+/),
    single_quote_string_body: $ => token(/[^'\\]+/),

    symbol_literal: $ => prec.right(choice(
      seq(":\"", repeat(choice($.double_quote_string_body, $.escape_sequence)), "\""),
      seq(":'", repeat(choice($.single_quote_string_body, $.escape_sequence)), "'"),
      // `:name`, `:_name`, `:@ivar`, `:@@cvar`, `:$global`, and with `?`, `=` or `!`
      /:(@@?|\$)?[a-zA-Z_]\w*/,
      seq(/:(@@?|\$)?[a-zA-Z_]\w*/, token.immediate("?")),
      seq(/:(@@?|\$)?[a-zA-Z_]\w*/, token.immediate("=")),
      seq(/:(@@?|\$)?[a-zA-Z_]\w*/, token.immediate("!")),
      /:((\.\.)|(\|)|(\^)|(&)|(<=>)|(==)|(===)|(=~)|(>)|(>=)|(<)|(<=)|(\+)|(-)|(\*)|(\/)|(%)|(!)|(!=)|(!~)|(\*\*)|(<<)|(>>)|(~)|(\+@)|(-@)|(~@)|(\[\])|(\[\]=)|(`))/,
    )),

    // A sign is part of the literal, as in RBS: `-1 | 0 | 1`
    integer_literal: $ => /[+-]?\d(_?\d)*/,

    // https://ruby-doc.org/core-2.5.0/doc/syntax/literals_rdoc.html#label-Strings
    escape_sequence: $ => token(seq(
      '\\',
      choice(
        /[^ux0-7]/,          // single character
        /x[0-9a-fA-F]{1,2}/, // hex code
        /[0-7]{1,3}/,        // octal
        /u[0-9a-fA-F]{4}/,   // single unicode
        /u\{[0-9a-fA-F ]+\}/,  // multiple unicode
      )
    )),

    proc: $ => seq("^", optional($.parameters), optional($.self_type_binding), optional($.block), "->", $.type),

    use_directive: $ => seq("use", commaSep1($.use_clause)),

    // A clause names a class, an interface or a type alias (`use Foo::_Each`, `use Foo::json as j`)
    use_clause: $ => choice(
      seq(alias(choice($.class_name, $.interface_name, $.alias_name), $.type_name)),
      seq(
        alias(choice($.class_name, $.interface_name, $.alias_name), $.type_name),
        "as",
        alias(choice($.constant, $.interface, $.identifier), $.simple_type_name),
      ),
      seq($.namespace, "*"),
    ),

    _annotation_text_without_brace: $ => /[^\x00}]*/,
    _annotation_text_without_parenthesis: $ => /[^\x00)]*/,
    _annotation_text_without_bracket: $ => /[^\x00\]]*/,
    _annotation_text_without_bar: $ => /[^\x00|]*/,
    _annotation_text_without_angle_bracket: $ => /[^\x00>]*/,

    annotation: $ => choice(
      seq("%a{", alias($._annotation_text_without_brace, $.annotation_text), "}"),
      seq("%a(", alias($._annotation_text_without_parenthesis, $.annotation_text), ")"),
      seq("%a[", alias($._annotation_text_without_bracket, $.annotation_text), "]"),
      seq("%a|", alias($._annotation_text_without_bar, $.annotation_text), "|"),
      seq("%a<", alias($._annotation_text_without_angle_bracket, $.annotation_text), ">"),
    ),

    decl: $ => seq(
      field("annotations", alias(repeat($.annotation), $.annotations)),
      field("body", choice(
        $.class_decl,
        $.module_decl,
        $.class_alias_decl,
        $.module_alias_decl,
        $.interface_decl,
        $.type_alias_decl,
        $.const_decl,
        $.global_decl,
      ))
    ),

    _nestable_decls: $ => choice(
      $.class_decl,
      $.module_decl,
      $.class_alias_decl,
      $.module_alias_decl,
      $.interface_decl,
      $.type_alias_decl,
      $.const_decl,
    ),

    // Nested declarations take annotations too (`%a{annotate:rdoc:skip} class GzipFile`); an annotated
    // one is a `decl`, like a top-level declaration, so the annotations have a place in the tree.
    _annotated_nestable_decl: $ => seq(
      field("annotations", alias(repeat1($.annotation), $.annotations)),
      field("body", $._nestable_decls),
    ),

    class_decl: $ => choice(
      seq(
        "class",
        field("name", $.class_name),
        field("type_parameters", optional($.module_type_parameters)),
        field("superclass", optional($.superclass)),
        field("body", alias(repeat(choice($.member, $._nestable_decls, alias($._annotated_nestable_decl, $.decl))), $.members)),
        "end"
      )
    ),

    superclass: $ => seq("<", field("name", $.class_name), field("type_arguments", optional($.type_arguments))),

    module_decl: $ => choice(
      seq(
        "module",
        field("name", alias($.class_name, $.module_name)),
        field("type_parameters", optional($.module_type_parameters)),
        field("self_type_binds", optional($.module_self_type_binds)),
        field("body", alias(repeat(choice($.member, $._nestable_decls, alias($._annotated_nestable_decl, $.decl))), $.members)),
        "end"
      )
    ),

    module_self_type_binds: $ => seq(":", $.module_self_types),

    class_alias_decl: $ => seq("class", field("name", $.class_name), "=", field("origin_name", $.class_name)),
    module_alias_decl: $ => seq("module", field("name", alias($.class_name, $.module_name)), "=", field("origin_name", alias($.class_name, $.module_name))),

    module_self_types: $ => choice(
      seq($.class_name, optional($.type_arguments), optional(seq(",", $.module_self_types))),
      seq($.interface_name, optional($.type_arguments), optional(seq(",", $.module_self_types))),
    ),

    interface_decl: $ => seq(
      "interface",
      field("name", $.interface_name),
      field("type_parameters", optional($.module_type_parameters)),
      field("body", alias(repeat($.interface_member), $.interface_members)),
      "end"
    ),

    interface_member: $ => seq(
      field("annotations", alias(repeat($.annotation), $.annotations)),
      field("body", choice(
        $.method_member,
        $.include_member,
        $.alias_member,
      ))
    ),

    type_alias_decl: $ => seq("type", $.alias_name, optional($.module_type_parameters), "=", $.type),

    const_decl: $ => seq($.const_name, ":", $.type),

    const_name: $ => seq(optional($.namespace), $.constant),

    global_decl: $ => seq($.global_name, ":", $.type),

    // `$stdout`, `$_`, and the special ones: `$!`, `$~`, `$0`, `$1`, `$-w`
    global_name: $ => /\$([a-zA-Z_]\w*|\d+|-\w|[~*$?!@\\\/;,.=:<>"&'`+])/,

    module_type_parameters: $ => seq(
      "[",
        commaSep1($.module_type_parameter),
      "]"
    ),

    module_type_parameter: $ => seq(
      optional($.generics_unchecked),
      optional($.generics_variance),
      $.type_variable,
      optionalBounds($),
      optional($.default_type),
    ),

    generics_bound: $ => seq("<", $.bound_type),

    // `[T > Integer]`: a lower bound; with an upper bound too, in either order
    generics_lower_bound: $ => seq(">", $.bound_type),

    // A bound is any type (`[T < _Each[String] & _ToS]`)
    bound_type: $ => choice(
      $.class_type,
      $.interface_type,
      $.singleton_type,
      $.alias_type,
      $.union_type,
      $.intersection_type,
      $.optional_type,
      $.record_type,
      $.tuple_type,
      $.builtin_type,
      $.proc,
    ),

    // `[T = untyped]`: a default for a class, module, interface or type alias parameter
    default_type: $ => seq("=", $.type),

    generics_unchecked: $ => "unchecked",

    generics_variance: $ => choice("out", "in"),

    method_type_body: $ => seq(optional($.parameters), optional($.block), "->", $.type),

    proc: $ => seq("^", optional($.parameters), optional($.self_type_binding), optional($.block), "->", $.type),

    // A trailing comma is allowed (`(String name,\n Integer size,\n)`): after a positional list here,
    // and after a keyword list in the keywords themselves, so a comma never needs a second token to read.
    parameters: $ => seq(
      "(",
      optional(choice(
        alias("?", $.unnamed_parameter),
        trailingComma($.required_positionals),
        seq($.required_positionals, ",", choice(trailingComma($.optional_positionals), trailingComma($.rest_positional), $.keywords)),
        seq($.required_positionals, ",", $.optional_positionals, ",", choice(trailingComma($.rest_positional), $.trailing_positionals, $.keywords)),
        seq($.required_positionals, ",", $.optional_positionals, ",", $.rest_positional, ",", choice(trailingComma($.trailing_positionals), $.keywords)),
        seq($.required_positionals, ",", $.optional_positionals, ",", $.rest_positional, ",", $.trailing_positionals, ",", $.keywords),
        seq($.required_positionals, ",", $.optional_positionals, ",", $.trailing_positionals, ",", optional($.keywords)),
        seq($.required_positionals, ",", $.rest_positional, ",", choice(trailingComma($.trailing_positionals), $.keywords)),
        seq($.required_positionals, ",", $.rest_positional, ",", $.trailing_positionals, ",", $.keywords),
        trailingComma($.optional_positionals),
        seq($.optional_positionals, ",", choice(trailingComma($.rest_positional), trailingComma($.trailing_positionals), $.keywords)),
        seq($.optional_positionals, ",", $.rest_positional, ",", choice(trailingComma($.trailing_positionals), $.keywords)),
        seq($.optional_positionals, ",", $.rest_positional, ",", $.trailing_positionals, ",", $.keywords),
        seq($.optional_positionals, ",", $.trailing_positionals, ",", $.keywords),
        trailingComma($.rest_positional),
        seq($.rest_positional, ",", choice(trailingComma($.trailing_positionals), $.keywords)),
        seq($.rest_positional, ",", $.trailing_positionals, ",", $.keywords),
        seq($.keywords),
      )),
      ")"
    ),

    parameter: $ => prec.right(seq($.type, optional($._parameter_name))),

    required_positionals: $ => seq(commaSep1($.parameter)),

    optional_positionals: $ => seq(commaSep1(seq("?", $.parameter))),

    rest_positional: $ => seq("*", $.parameter),

    trailing_positionals: $ => seq(commaSep1($.parameter)),

    keywords: $ => choice(
      $.splat_keyword,
      prec.right($.required_keywords),
      prec.right($.optional_keywords),
    ),

    splat_keyword: $ => seq("**", $.parameter, optional(",")),
    required_keywords: $ => seq(prec.right(1, seq(alias($._keyword_name, $.keyword), ":")), $.type, optional($._parameter_name), optional(seq(",", optional($.keywords)))),
    optional_keywords: $ => seq(prec.right(1, seq("?", alias($._keyword_name, $.keyword), ":")), $.type, optional($._parameter_name), optional(seq(",", optional($.keywords)))),

    // RBS takes any name before the `:` of a keyword: a reserved word that would otherwise start a type
    // here (`self: S`, `singleton: bool`, `class: String`), a capitalised one (`N: Integer`) and one
    // ending in `!` or `?` (`?ignore!: Regexp`, `?log?: bool`). A capitalised one loses to a type when
    // both read (`Methods::instance_type` is not `Methods: :instance_type`).
    _keyword_name: $ => choice(
      $.identifier,
      alias(choice(
        $.self, "instance", "class", "bool", "untyped", "__todo__", "nil", "top", "bot", "void",
        "true", "false", "singleton",
      ), $.identifier),
      prec.dynamic(-1, alias($.constant, $.identifier)),
      $.identifier_bang,
      $.identifier_suffix,
    ),

    // A quoted name is any name: (Integer `private`)
    var_name: $ => choice($.identifier, alias(/`[^`\n]+`/, $.identifier)),

    // A parameter name may also be capitalised: (?untyped? Symbol)
    _parameter_name: $ => choice($.var_name, alias($._capitalised_name, $.var_name)),
    _capitalised_name: $ => alias($.constant, $.identifier),

    self_type_binding: $ => seq("[", $.self, ":", $.type, "]"),

    block: $ => choice(
      seq("{", optional($.parameters), optional($.self_type_binding), "->", $.type, "}"),
      seq("?", "{", optional($.parameters), optional($.self_type_binding), "->", $.type, "}"),
    ),

    member: $ => seq(
      field("annotations", alias(repeat($.annotation), $.annotations)),
      field("body", choice(
        $.ivar_member,
        $.method_member,
        prec.right($.attribute_member),
        $.include_member,
        $.extend_member,
        $.prepend_member,
        $.alias_member,
        prec.left($.visibility_member),
      ))
    ),

    ivar_member: $ => choice(
      seq(field("name", $.ivar_name), ":", $.type),
      seq(field("name", seq($.self, ".", $.ivar_name)), ":", $.type),
      seq(field("name", $.cvar_name), ":", $.type),
    ),

    method_member: $ => choice(
      seq(optional($.visibility), "def", field("name", $.method_name), ":", $.method_types),
      seq(optional($.visibility), "def", field("name", seq($.self, ".", $.method_name)), ":", $.method_types),
      seq("def", field("name", seq($.self, "?.", $.method_name)), ":", $.method_types),
    ),

    method_type: $ => seq(
      field("type_parameters", optional($.method_type_parameters)),
      field("annotations", alias(repeat($.annotation), $.annotations)),
      field("body", $.method_type_body)),

    method_types: $ => choice(
      // `| ...` adds the overloads to the ones defined elsewhere
      seq(sep1($.method_type, "|"), optional(seq("|", "..."))),
      "..."
    ),

    method_type_parameters: $ => seq("[", commaSep1($.method_type_parameter), "]"),

    // Method-level type parameters accept bounds (`T < Numeric`, `T > Integer`),
    // mirroring the class-level `module_type_parameter` rule. Per the RBS
    // grammar, variance (`out`/`in`) and `unchecked` are only valid on
    // declaration-level type parameters, so they are intentionally omitted here.
    method_type_parameter: $ => seq(
      $.type_variable,
      optionalBounds($),
    ),

    attribute_member: $ => choice(
      seq(optional($.visibility), $.attribyte_type, field("name", $._attribute_name), ":", $.type),
      seq(optional($.visibility), $.attribyte_type, field("name", $._attribute_name), "(", $.ivar_name, ")", ":", $.type),
      seq(optional($.visibility), $.attribyte_type, field("name", $._attribute_name), "()", ":", $.type),
    ),

    _attribute_name: $ => seq(optional(seq($.self, ".")), $.method_name),

    visibility_member : $ => seq($.visibility, token.immediate(/\n/)),
    visibility: $ => choice("public", "private"),

    attribyte_type: $ => choice("attr_reader", "attr_writer", "attr_accessor"),

    include_member: $ => seq("include", field("name", choice($.class_name, $.interface_name)), optional($.type_arguments)),

    extend_member: $ => seq("extend", field("name", choice($.class_name, $.interface_name)), optional($.type_arguments)),

    prepend_member: $ => seq("prepend", field("name", choice($.class_name, $.interface_name)), optional($.type_arguments)),

    singleton_method_name: $ => seq($.self, ".", $.method_name),

    alias_member: $ => choice(
      seq("alias", field("name", $.method_name), field("origin_name", $.method_name)),
      seq("alias", field("name", $.singleton_method_name), field("origin_name", $.singleton_method_name)),
    ),

    ivar_name: $ => /@[a-zA-Z_]\w*/,
    cvar_name: $ => /@@[a-zA-Z_]\w*/,

    operator: $ => choice(
      '..', '|', '^', '&', '<=>', '==', '===', '=~', '!=', '>', '>=', '<', '<=', '+',
      '-', '*', '/', '%', '!', '!~', '**', '<<', '>>', '~', '+@', '-@', '~@', '[]', '[]=', '`'
    ),

    setter: $ => seq($.identifier, token.immediate('=')),
    constant_setter: $ => seq($.constant, token.immediate('=')),
    identifier_suffix: $ => seq($.identifier, token.immediate('?')),
    constant_suffix: $ => seq($.constant, token.immediate('?')),
    // Bang (destructive) method names, e.g. `sort!`, `map!`. Mirrors the
    // existing `?`-predicate suffix rule; these are pervasive in Ruby core.
    identifier_bang: $ => seq($.identifier, token.immediate('!')),
    constant_bang: $ => seq($.constant, token.immediate('!')),

    method_name: $ => choice(
      $.identifier,
      $.identifier_suffix,
      $.identifier_bang,
      $.constant_bang,
      $.constant,
      $.constant_suffix,
      $.setter,
      $.constant_setter,
      $.operator,
      // A method named `self` (`def self: () -> untyped`)
      alias($.self, $.identifier),
      // Backtick-quoted method name (single line). Excluding newlines stops
      // this token from greedily consuming across lines when it is really the
      // bare backtick operator method, e.g. `def self?.`: (String) -> String`.
      /`[^`\n]+`/,
    ),

    identifier: $ => token(seq(LOWER_ALPHA_CHAR, IDENTIFIER_CHARS)),
  }
});

// An upper bound, a lower bound, or both in either order
function optionalBounds($) {
  return optional(choice(
    seq($.generics_bound, optional($.generics_lower_bound)),
    seq($.generics_lower_bound, optional($.generics_bound)),
  ));
}

function trailingComma(rule) {
  return seq(rule, optional(","));
}

function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

function commaSep1(rule) {
  return sep1(rule, ',');
}
