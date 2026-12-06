#ifndef TREE_SITTER_RST_PARSER_H_
#define TREE_SITTER_RST_PARSER_H_

#include "scanner.h"
#include "tokens.h"

#define IM_EMPHASIS 1u << 0u
#define IM_STRONG 1u << 1u
#define IM_INTERPRETED_TEXT 1u << 2u
#define IM_INTERPRETED_TEXT_PREFIX 1u << 3u
#define IM_LITERAL 1u << 4u
#define IM_SUBSTITUTION_REFERENCE 1u << 5u
#define IM_INLINE_TARGET 1u << 6u
#define IM_FOOTNOTE_REFERENCE 1u << 7u
#define IM_CITATION_REFERENCE 1u << 8u
#define IM_REFERENCE 1u << 9u

enum ListKind {
  LIST_NONE,
  LIST_BULLET,
  LIST_ENUMERATED,
  LIST_FIELD,
  LIST_DEFINITION,
  // The options of a directive, a field list that ends at a blank line.
  LIST_DIRECTIVE,
};

enum EnumeratorFormat {
  FORMAT_NONE,
  FORMAT_PERIOD,  // 1.
  FORMAT_PARENS,  // (1)
  FORMAT_RPAREN,  // 1)
};

enum EnumeratorSequence {
  SEQUENCE_NONE,
  SEQUENCE_ARABIC,
  SEQUENCE_LOWER_ALPHA,
  SEQUENCE_UPPER_ALPHA,
  SEQUENCE_LOWER_ROMAN,
  SEQUENCE_UPPER_ROMAN,
  SEQUENCE_AUTO,  // #
};

#define LIST_ORDINAL_MAX 0x3FFFF
#define ENUMERATOR_TEXT_MAX 20

typedef struct {
  enum ListKind kind;
  // The bullet (1-6, see `bullet_index`) or the enumerator format.
  int marker;
  // The enumerator sequence of the list (never SEQUENCE_AUTO: a list of `#`
  // items is arabic) and whether it has `#` items.
  enum EnumeratorSequence sequence;
  bool auto_numbered;
  // The ordinal of the last enumerated item.
  int32_t ordinal;
} ListLevel;

typedef struct {
  enum EnumeratorFormat format;
  enum EnumeratorSequence sequence;
  // -1 when the text is no valid ordinal (`IIII`); `0.` is ordinal 0.
  int32_t ordinal;
} Enumerator;

static bool parse_indent(RSTScanner* scanner);
static bool parse_overline(RSTScanner* scanner);
static bool parse_underline(RSTScanner* scanner);
static bool fallback_adornment(RSTScanner* scanner, int32_t adornment, int adornment_length);

static bool parse_char_bullet(RSTScanner* scanner);
static bool parse_numeric_bullet(RSTScanner* scanner);
static bool parse_inner_numeric_bullet(RSTScanner* scanner, bool parenthesized);
static bool parse_enumerated_list_item(RSTScanner* scanner, const char* text, int length,
                                       enum EnumeratorFormat format, int consumed_chars);
static bool parse_explict_markup_start(RSTScanner* scanner);
static int first_known_indent(RSTScanner* scanner, int line_indent, int indent);
static void push_field_body(RSTScanner* scanner);
static bool parse_inner_list_element(RSTScanner* scanner, int consumed_chars, enum TokenType token_type,
                                     const Enumerator* enumerator, ListLevel list);
static bool field_mark(RSTScanner* scanner);
static bool parse_field_mark(RSTScanner* scanner);
static bool parse_field_mark_end(RSTScanner* scanner);
static bool parse_inner_field_mark(RSTScanner* scanner);

static bool parse_literal_block_mark(RSTScanner* scanner);
static bool parse_innner_literal_block_mark(RSTScanner* scanner);
static bool parse_quoted_literal_block(RSTScanner* scanner);

static bool parse_line_block_mark(RSTScanner* scanner);

static bool parse_attribution_mark(RSTScanner* scanner);

static bool parse_doctest_block_mark(RSTScanner* scanner);

static bool parse_label(RSTScanner* scanner);
static int parse_inner_label_name(RSTScanner* scanner);
static bool parse_inner_alphanumeric_label(RSTScanner* scanner);
static bool parse_target_name(RSTScanner* scanner);
static bool parse_anonymous_target_mark(RSTScanner* scanner);
static bool parse_directive_name(RSTScanner* scanner);
static bool parse_substitution_mark(RSTScanner* scanner);

static bool parse_inline_markup(RSTScanner* scanner);
static bool parse_inline_markup_start(RSTScanner* scanner);
static bool parse_inner_inline_markup(RSTScanner* scanner, unsigned type);
static bool parse_reference(RSTScanner* scanner);
static bool is_email_char(int32_t c);
static bool parse_email_host(RSTScanner* scanner);
static bool parse_inner_reference(RSTScanner* scanner);
static bool parse_standalone_hyperlink(RSTScanner* scanner);
static bool parse_unknown_scheme_uri(RSTScanner* scanner);
static bool parse_inner_standalone_hyperlink(RSTScanner* scanner);
static bool parse_role(RSTScanner* scanner);
static bool parse_role_name(RSTScanner* scanner);
static bool parse_inner_role(RSTScanner* scanner);
static bool interpreted_text_follows(RSTScanner* scanner);
static void role_after_word(RSTScanner* scanner);
static bool block_has(const RSTScanner* scanner, uint32_t flag);
static bool parse_link(RSTScanner* scanner);
static void quoted_start_string(RSTScanner* scanner, int32_t opener);
static bool parse_text(RSTScanner* scanner, bool mark_end);
static bool parse_simple_table(RSTScanner* scanner);
static bool parse_grid_table(RSTScanner* scanner);
static bool parse_simple_table_start(RSTScanner* scanner);
static bool parse_classifier_mark(RSTScanner* scanner);

#endif /* TREE_SITTER_RST_PARSER_H_ */
