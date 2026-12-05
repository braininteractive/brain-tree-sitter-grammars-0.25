import { wrapped_in_parenthesis } from "../helpers.js";

export default {

  _copy_statement: $ => prec.right(seq(
    $.keyword_copy,
    choice(
      seq(
        $.object_reference,
        optional($._column_list),
      ),
      // COPY (SELECT ...) TO ...
      wrapped_in_parenthesis($._dml_read),
    ),
    choice(
      seq(
        $.keyword_from,
        choice(
          $.keyword_stdin,
          alias($._literal_string, "filename"),
          seq($.keyword_program, alias($._literal_string, "command")),
        ),
      ),
      seq(
        $.keyword_to,
        choice(
          $.keyword_stdout,
          alias($._literal_string, "filename"),
          seq($.keyword_program, alias($._literal_string, "command")),
        ),
      ),
    ),
    optional($._copy_options),
    optional($.where),
  )),

  // pg_dump: COPY t (a, b) FROM stdin; followed by inline data
  _copy_from_stdin: $ => seq(
    $.keyword_copy,
    $.object_reference,
    optional($._column_list),
    $.keyword_from,
    $.keyword_stdin,
    optional($._copy_options),
  ),

  _copy_options: $ => prec.right(choice(
    seq(
      optional($.keyword_with),
      wrapped_in_parenthesis(
        repeat1(
          seq(
            $._copy_option,
            optional(','),
          ),
        ),
      ),
    ),
    // pre-9.0 syntax: WITH CSV HEADER DELIMITER ','
    seq(
      optional($.keyword_with),
      repeat1(
        choice(
          $.keyword_csv,
          $.keyword_binary,
          $.keyword_header,
          seq(
            choice(
              $.keyword_delimiter,
              $.keyword_null,
              $.keyword_escape,
              $.keyword_quote,
              $.keyword_encoding,
            ),
            optional($.keyword_as),
            alias($._literal_string, $.identifier),
          ),
        ),
      ),
    ),
  )),

  _copy_option: $ => choice(
    seq(
      $.keyword_format,
      choice(
        $.keyword_csv,
        $.keyword_binary,
        $.keyword_text,
      ),
    ),
    seq(
      $.keyword_freeze,
      choice(
        $.keyword_true,
        $.keyword_false
      )
    ),
    seq(
      $.keyword_header,
      choice(
        $.keyword_true,
        $.keyword_false,
        $.keyword_match
      ),
    ),
    seq(
      choice(
        $.keyword_delimiter,
        $.keyword_null,
        $.keyword_default,
        $.keyword_escape,
        $.keyword_quote,
        $.keyword_encoding,
      ),
      alias($._literal_string, $.identifier)
    ),
    seq(
      choice(
        $.keyword_force_null,
        $.keyword_force_not_null,
        $.keyword_force_quote,
      ),
      $._column_list
    ),
  ),

};
