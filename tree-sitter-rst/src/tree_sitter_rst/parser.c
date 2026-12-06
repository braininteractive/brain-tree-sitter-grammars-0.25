#include "parser.h"

#include "chars.h"
#include "tokens.h"
#include <stdio.h>

// Lists
// =====
//
// docutils keeps a list going, across blank lines too, while the next line at
// its indentation is another item of it: a bullet item with the same bullet,
// an enumerated item that follows the last one (same format and sequence, next
// ordinal or `#`), a field, or a definition list item.  Anything else ends the
// list; a new list may start right after it.
// https://docutils.sourceforge.io/docs/ref/rst/restructuredtext.html#bullet-lists
//
// The scanner remembers, for each indentation level, what the last item of
// the list there started with (`list_stack`, one entry per level).

// 3 bits kind, 3 bits marker, 3 bits sequence, 1 bit auto, 4 bits for the
// block itself (LIST_BLOCK_FLAGS), 18 bits ordinal.
//
// The body of a list item with text after its bullet keeps the indentation
// of that text: a line indented less ends the item (docutils
// `get_known_indented`), where other blocks take the smallest indentation
// of their lines.
#define LIST_STRICT_BLOCK (1u << 10)
// A line of a line block or an attribution ends at a blank line (docutils
// `until_blank`).
#define LIST_UNTIL_BLANK (1u << 11)
// The lines of an attribution may be at the indentation of its block quote
// (docutils `check_attribution`).
#define LIST_ATTRIBUTION_BLOCK (1u << 12)
// The block of a `..` alone on its line is a comment: docutils looks for the
// other explicit markup constructs on the line of the `..` only.
#define LIST_COMMENT_BLOCK (1u << 13)
#define LIST_BLOCK_FLAGS (LIST_STRICT_BLOCK | LIST_UNTIL_BLANK | LIST_ATTRIBUTION_BLOCK | LIST_COMMENT_BLOCK)
#define LIST_ORDINAL_SHIFT 14

static uint32_t list_level_pack(ListLevel level)
{
  return (uint32_t)level.kind | ((uint32_t)level.marker << 3) | ((uint32_t)level.sequence << 6)
       | ((uint32_t)level.auto_numbered << 9) | ((uint32_t)level.ordinal << LIST_ORDINAL_SHIFT);
}

static ListLevel list_level(const RSTScanner* scanner)
{
  uint32_t packed = scanner->list_stack[scanner->length];
  ListLevel level;
  level.kind = (enum ListKind)(packed & 7);
  level.marker = (int)((packed >> 3) & 7);
  level.sequence = (enum EnumeratorSequence)((packed >> 6) & 7);
  level.auto_numbered = ((packed >> 9) & 1) != 0;
  level.ordinal = (int32_t)(packed >> LIST_ORDINAL_SHIFT);
  return level;
}

static void set_list_level(RSTScanner* scanner, ListLevel level)
{
  if (level.ordinal > LIST_ORDINAL_MAX) {
    level.ordinal = LIST_ORDINAL_MAX;
  }
  uint32_t* packed = &scanner->list_stack[scanner->length];
  *packed = list_level_pack(level) | (*packed & LIST_BLOCK_FLAGS);
}

/// A flag (LIST_BLOCK_FLAGS) of the innermost block.
static bool block_has(const RSTScanner* scanner, uint32_t flag)
{
  return (scanner->list_stack[scanner->length] & flag) != 0;
}

static void set_list_kind(RSTScanner* scanner, enum ListKind kind)
{
  ListLevel level = { kind, 0, SEQUENCE_NONE, false, 0 };
  set_list_level(scanner, level);
}

static int bullet_index(int32_t c)
{
  switch (c) {
    case '*':
      return 1;
    case '+':
      return 2;
    case '-':
      return 3;
    case 0x2022:
      return 4;
    case 0x2023:
      return 5;
    case 0x2043:
      return 6;
    default:
      return 0;
  }
}

static bool is_roman_text(const char* text, int length, bool upper)
{
  for (int i = 0; i < length; i++) {
    if (upper ? !is_numeric_bullet_roman_upper(text[i]) : !is_numeric_bullet_roman_lower(text[i])) {
      return false;
    }
  }
  return length > 0;
}

/// docutils `enum.sequenceregexps`: `[0-9]+`, `[a-z]`, `[A-Z]`, `[ivxlcdm]+`,
/// `[IVXLCDM]+`.
static bool sequence_matches(enum EnumeratorSequence sequence, const char* text, int length)
{
  switch (sequence) {
    case SEQUENCE_ARABIC:
      for (int i = 0; i < length; i++) {
        if (!is_number(text[i])) {
          return false;
        }
      }
      return length > 0;
    case SEQUENCE_LOWER_ALPHA:
      return length == 1 && is_abc_lower(text[0]);
    case SEQUENCE_UPPER_ALPHA:
      return length == 1 && is_abc_upper(text[0]);
    case SEQUENCE_LOWER_ROMAN:
      return is_roman_text(text, length, false);
    case SEQUENCE_UPPER_ROMAN:
      return is_roman_text(text, length, true);
    default:
      return false;
  }
}

/// The value of a Roman numeral as docutils reads it (well-formed, 1 to 4999),
/// 0 when it is not one (`IIII`, `VX`).
static int32_t roman_value(const char* text, int length)
{
  static const char digits[3][3] = { { 'C', 'D', 'M' }, { 'X', 'L', 'C' }, { 'I', 'V', 'X' } };
  static const int32_t units[3] = { 100, 10, 1 };
  char upper[ENUMERATOR_TEXT_MAX];
  if (length > ENUMERATOR_TEXT_MAX) {
    return 0;
  }
  for (int i = 0; i < length; i++) {
    upper[i] = (char)(is_abc_lower(text[i]) ? text[i] - 'a' + 'A' : text[i]);
  }
  int i = 0;
  int32_t value = 0;
  while (i < length && i < 4 && upper[i] == 'M') {
    value += 1000;
    i++;
  }
  for (int d = 0; d < 3 && i < length; d++) {
    char one = digits[d][0];
    char five = digits[d][1];
    char ten = digits[d][2];
    if (i + 1 < length && upper[i] == one && upper[i + 1] == ten) {
      value += 9 * units[d];
      i += 2;
    } else if (i + 1 < length && upper[i] == one && upper[i + 1] == five) {
      value += 4 * units[d];
      i += 2;
    } else {
      if (upper[i] == five) {
        value += 5 * units[d];
        i++;
      }
      for (int k = 0; k < 3 && i < length && upper[i] == one; k++) {
        value += units[d];
        i++;
      }
    }
  }
  return i == length ? value : 0;
}

/// The enumerator of `text` in `format` (docutils `parse_enumerator`): the
/// expected sequence (the list's) first, then `i`/`I` as Roman numerals, then
/// the sequences in order.  False when no sequence matches.
static bool enumerator_value(const char* text, int length, enum EnumeratorFormat format,
                             enum EnumeratorSequence expected, Enumerator* enumerator)
{
  enumerator->format = format;
  enumerator->ordinal = -1;
  if (length == 1 && text[0] == '#') {
    enumerator->sequence = SEQUENCE_AUTO;
    enumerator->ordinal = 1;
    return true;
  }
  enum EnumeratorSequence sequence = SEQUENCE_NONE;
  if (expected != SEQUENCE_NONE) {
    if (sequence_matches(expected, text, length)) {
      sequence = expected;
    }
  } else if (length == 1 && text[0] == 'i') {
    sequence = SEQUENCE_LOWER_ROMAN;
  } else if (length == 1 && text[0] == 'I') {
    sequence = SEQUENCE_UPPER_ROMAN;
  }
  for (int s = SEQUENCE_ARABIC; sequence == SEQUENCE_NONE && s <= SEQUENCE_UPPER_ROMAN; s++) {
    if (sequence_matches((enum EnumeratorSequence)s, text, length)) {
      sequence = (enum EnumeratorSequence)s;
    }
  }
  if (sequence == SEQUENCE_NONE) {
    return false;
  }
  enumerator->sequence = sequence;
  switch (sequence) {
    case SEQUENCE_ARABIC: {
      int32_t value = 0;
      for (int i = 0; i < length && value <= LIST_ORDINAL_MAX; i++) {
        value = value * 10 + (text[i] - '0');
      }
      enumerator->ordinal = value > LIST_ORDINAL_MAX ? LIST_ORDINAL_MAX : value;
      break;
    }
    case SEQUENCE_LOWER_ALPHA:
      enumerator->ordinal = text[0] - 'a' + 1;
      break;
    case SEQUENCE_UPPER_ALPHA:
      enumerator->ordinal = text[0] - 'A' + 1;
      break;
    default: {
      int32_t value = roman_value(text, length);
      enumerator->ordinal = value > 0 ? value : -1;
      break;
    }
  }
  return true;
}

/// The text of the enumerator for `ordinal` in `sequence` (docutils
/// `make_enumerator`); its length, 0 when the ordinal is out of range.
static int enumerator_text(int32_t ordinal, enum EnumeratorSequence sequence, char* text)
{
  static const char* const roman[3][10] = {
    { "", "C", "CC", "CCC", "CD", "D", "DC", "DCC", "DCCC", "CM" },
    { "", "X", "XX", "XXX", "XL", "L", "LX", "LXX", "LXXX", "XC" },
    { "", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX" },
  };
  int length = 0;
  switch (sequence) {
    case SEQUENCE_AUTO:
      text[length++] = '#';
      return length;
    case SEQUENCE_ARABIC: {
      char digits[12];
      int count = 0;
      do {
        digits[count++] = (char)('0' + ordinal % 10);
        ordinal /= 10;
      } while (ordinal > 0 && count < 12);
      while (count > 0) {
        text[length++] = digits[--count];
      }
      return length;
    }
    case SEQUENCE_LOWER_ALPHA:
    case SEQUENCE_UPPER_ALPHA:
      if (ordinal < 1 || ordinal > 26) {
        return 0;
      }
      text[length++] = (char)((sequence == SEQUENCE_LOWER_ALPHA ? 'a' : 'A') + ordinal - 1);
      return length;
    case SEQUENCE_LOWER_ROMAN:
    case SEQUENCE_UPPER_ROMAN: {
      if (ordinal < 1 || ordinal > 4999) {
        return 0;
      }
      for (int m = ordinal / 1000; m > 0; m--) {
        text[length++] = 'M';
      }
      int32_t rest = ordinal % 1000;
      int32_t parts[3] = { rest / 100, rest / 10 % 10, rest % 10 };
      for (int d = 0; d < 3; d++) {
        for (const char* c = roman[d][parts[d]]; *c; c++) {
          text[length++] = *c;
        }
      }
      if (sequence == SEQUENCE_LOWER_ROMAN) {
        for (int i = 0; i < length; i++) {
          text[i] = (char)(text[i] - 'A' + 'a');
        }
      }
      return length;
    }
    default:
      return 0;
  }
}

/// docutils `is_enumerated_list_item`: the scanner is at the end of the line
/// of an enumerator (with a valid ordinal) at `indent`.  True when the next
/// line is blank, indented (or outside the block), or starts with the next
/// enumerator or `#` in the same format, followed by a space.  Otherwise the
/// line is text: the start of a paragraph (`4. PSF ... "AS IS"` then
/// `basis.`) or a section title.  When it is blank or indented, the scanner
/// stays after its indentation (`*next_indent`, unless NULL).
static bool enumerator_next_line(RSTScanner* scanner, const Enumerator* enumerator, int indent,
                                 int* next_indent)
{
  if (scanner->lookahead == CHAR_EOF) {
    return true;
  }
  scanner->advance(scanner);
  int line_indent = get_indent_level(scanner);
  if (next_indent != NULL) {
    *next_indent = line_indent;
  }
  if (is_newline(scanner->lookahead) || line_indent != indent) {
    return true;
  }
  char next[ENUMERATOR_TEXT_MAX + 3];
  char automatic[4];
  int next_length = 0;
  int automatic_length = 0;
  if (enumerator->format == FORMAT_PARENS) {
    next[next_length++] = '(';
    automatic[automatic_length++] = '(';
  }
  int text_length = enumerator_text(enumerator->ordinal + 1, enumerator->sequence, next + next_length);
  if (text_length == 0) {
    return false;
  }
  next_length += text_length;
  automatic[automatic_length++] = '#';
  char suffix = enumerator->format == FORMAT_PERIOD ? '.' : ')';
  next[next_length++] = suffix;
  automatic[automatic_length++] = suffix;

  bool next_matches = true;
  bool automatic_matches = true;
  for (int i = 0; next_matches || automatic_matches; i++) {
    int32_t c = scanner->lookahead;
    if ((next_matches && i == next_length) || (automatic_matches && i == automatic_length)) {
      return c == ' ' || c == '\t';
    }
    next_matches = next_matches && i < next_length && c == next[i];
    automatic_matches = automatic_matches && i < automatic_length && c == automatic[i];
    scanner->advance(scanner);
  }
  return false;
}

#define LINE_MAX 256

/// A line, read by `read_line` from its first non-blank character to its end.
typedef struct {
  int32_t chars[LINE_MAX];
  // The characters kept (at most LINE_MAX).
  int length;
  // The length of the line without trailing whitespace.
  int end;
  // One 7-bit punctuation character repeated (docutils `line`: a transition
  // or a section adornment).
  bool uniform;
  // `=` and spaces (docutils simple table top), `+-...-+` (grid table top).
  bool simple_table;
  bool grid_table;
} Line;

/// Reads the line at the scanner up to its end (the newline is not consumed).
static void read_line(RSTScanner* scanner, Line* line)
{
  int32_t first = scanner->lookahead;
  line->length = 0;
  line->end = 0;
  line->uniform = is_adornment_char(first);
  line->simple_table = first == '=';
  line->grid_table = first == '+';
  int32_t last = 0;
  int32_t before_last = 0;
  int count = 0;
  while (!is_newline(scanner->lookahead)) {
    int32_t c = scanner->lookahead;
    if (line->length < LINE_MAX) {
      line->chars[line->length++] = c;
    }
    count++;
    if (c != ' ' && c != '\t') {
      line->end = count;
      line->uniform = line->uniform && c == first;
      line->simple_table = line->simple_table && c == '=';
      line->grid_table = line->grid_table && (c == '+' || c == '-');
      before_last = last;
      last = c;
    }
    scanner->advance(scanner);
  }
  line->simple_table = line->simple_table && !line->uniform;
  line->grid_table = line->grid_table && line->end >= 5 && last == '+' && before_last == '-'
      && line->length > 1 && line->chars[1] == '-';
}

/// The character at `index` of the line, 0 past its end.
static int32_t line_at(const Line* line, int index)
{
  return index < line->length && index < line->end ? line->chars[index] : 0;
}

/// True when the line ends at `index` or has a space there.
static bool line_blank_at(const Line* line, int index)
{
  if (index >= line->end) {
    return true;
  }
  return index < line->length && (line->chars[index] == ' ' || line->chars[index] == '\t');
}

/// The enumerator at the start of the line (docutils `enumerator` pattern:
/// `1.`, `(a)`, `iv)`, `#.`, followed by a space or the end of the line).
static bool line_enumerator(const Line* line, enum EnumeratorSequence expected, Enumerator* enumerator)
{
  int i = line_at(line, 0) == '(' ? 1 : 0;
  int start = i;
  int32_t first = line_at(line, i);
  if (first == '#') {
    i++;
  } else if (is_number(first)) {
    while (is_number(line_at(line, i))) {
      i++;
    }
  } else if (is_numeric_bullet_roman_lower(first)) {
    while (is_numeric_bullet_roman_lower(line_at(line, i))) {
      i++;
    }
  } else if (is_numeric_bullet_roman_upper(first)) {
    while (is_numeric_bullet_roman_upper(line_at(line, i))) {
      i++;
    }
  } else if (is_abc(first)) {
    i++;
  } else {
    return false;
  }
  int length = i - start;
  if (length > ENUMERATOR_TEXT_MAX) {
    return false;
  }
  int32_t suffix = line_at(line, i);
  enum EnumeratorFormat format = FORMAT_NONE;
  if (start == 1) {
    format = suffix == ')' ? FORMAT_PARENS : FORMAT_NONE;
  } else if (suffix == '.') {
    format = FORMAT_PERIOD;
  } else if (suffix == ')') {
    format = FORMAT_RPAREN;
  }
  if (format == FORMAT_NONE || !line_blank_at(line, i + 1)) {
    return false;
  }
  char text[ENUMERATOR_TEXT_MAX];
  for (int k = 0; k < length; k++) {
    text[k] = (char)line->chars[start + k];
  }
  return enumerator_value(text, length, format, expected, enumerator);
}

/// True when the line starts with a field marker (docutils
/// ``:(?![: ])([^:\\]|\\.|:(?!([ `]|$)))*(?<! ):( +|$)``).
static bool line_field_marker(const Line* line)
{
  if (line_at(line, 0) != ':' || line_blank_at(line, 1) || line_at(line, 1) == ':') {
    return false;
  }
  int32_t previous = ':';
  for (int i = 1; i < line->length && i < line->end; i++) {
    int32_t c = line->chars[i];
    if (c == '\\') {
      if (i + 1 >= line->end) {
        return false;
      }
      previous = line_at(line, i + 1);
      i++;
      continue;
    }
    if (c == ':' && line_blank_at(line, i + 1)) {
      return previous != ' ' && previous != '\t';
    }
    if (c == ':' && line_at(line, i + 1) == '`') {
      return false;
    }
    previous = c;
  }
  return false;
}

/// True when the line starts a body element other than a paragraph or a
/// definition list item: the docutils body patterns tried before text (a
/// bullet, an enumerator, a field marker, a doctest block, a line block, a
/// table border, explicit markup, an anonymous target, a line of one
/// punctuation character).  Option lists are not parsed: they are text here.
static bool line_starts_body_element(const Line* line)
{
  int32_t first = line_at(line, 0);
  Enumerator enumerator;
  return line->uniform
      || line->simple_table
      || line->grid_table
      || (is_char_bullet(first) && line_blank_at(line, 1))
      || line_enumerator(line, SEQUENCE_NONE, &enumerator)
      || line_field_marker(line)
      || (first == '>' && line_at(line, 1) == '>' && line_at(line, 2) == '>' && line_blank_at(line, 3))
      || (first == '|' && line_blank_at(line, 1))
      || (first == '.' && line_at(line, 1) == '.' && line_blank_at(line, 2))
      || (first == '_' && line_at(line, 1) == '_' && line_blank_at(line, 2));
}

/// The scanner is at the end of a line: true when the next line is not blank
/// and indented more than `indent`.
static bool next_line_indented(RSTScanner* scanner, int indent)
{
  if (scanner->lookahead == CHAR_EOF) {
    return false;
  }
  scanner->advance(scanner);
  int next_indent = get_indent_level(scanner);
  return !is_newline(scanner->lookahead) && next_indent > indent;
}

/// The kind of list whose item has just ended (the parser may go on with
/// another item of it, or end it), from the valid symbols; LIST_NONE elsewhere.
static enum ListKind after_list_item(const RSTScanner* scanner, bool was_dedent)
{
  const bool* valid_symbols = scanner->valid_symbols;
  if (!valid_symbols[T_BLANKLINE]) {
    return LIST_NONE;
  }
  if (valid_symbols[T_CHAR_BULLET]) {
    return LIST_BULLET;
  }
  if (valid_symbols[T_NUMERIC_BULLET]) {
    return LIST_ENUMERATED;
  }
  if (valid_symbols[T_FIELD_MARK] && !valid_symbols[T_TEXT]) {
    return LIST_FIELD;
  }
  // After a definition, which ends with a dedent; a paragraph line, which
  // the same symbols may follow, ends with a newline.
  if (was_dedent && valid_symbols[T_TEXT] && !valid_symbols[T_FIELD_MARK] && !valid_symbols[T_NEWLINE]
      && list_level(scanner).kind == LIST_DEFINITION) {
    return LIST_DEFINITION;
  }
  return LIST_NONE;
}

/// The scanner sits at the first non-blank character of a line at `indent`,
/// after an item of a list of `kind` and `blank` lines.  True when the line
/// is another item of the same list.  Only looks ahead: the caller's token
/// end is already marked.
static bool list_continues(RSTScanner* scanner, enum ListKind kind, int indent, bool blank)
{
  if (indent != scanner->back(scanner) || scanner->lookahead == CHAR_EOF) {
    return false;
  }
  ListLevel list = list_level(scanner);
  Line line;
  read_line(scanner, &line);
  switch (kind) {
    case LIST_BULLET:
      return list.kind == LIST_BULLET && bullet_index(line_at(&line, 0)) == list.marker
          && line_blank_at(&line, 1);
    case LIST_ENUMERATED: {
      Enumerator enumerator;
      if (list.kind != LIST_ENUMERATED || !line_enumerator(&line, list.sequence, &enumerator)
          || enumerator.ordinal < 0 || (int)enumerator.format != list.marker) {
        return false;
      }
      // docutils `EnumeratedList.enumerator`: `#`, or the next ordinal of
      // the same sequence in a list without `#`.
      if (enumerator.sequence != SEQUENCE_AUTO
          && (enumerator.sequence != list.sequence || list.auto_numbered
              || enumerator.ordinal != list.ordinal + 1)) {
        return false;
      }
      return enumerator_next_line(scanner, &enumerator, indent, NULL);
    }
    case LIST_FIELD:
      // The options of a directive end at a blank line.
      if (blank && list.kind != LIST_FIELD) {
        return false;
      }
      return line_field_marker(&line);
    case LIST_DEFINITION:
      return !line_starts_body_element(&line) && next_line_indented(scanner, indent);
    default:
      return false;
  }
}

/// The scanner sits at the first non-blank character of a line at `indent`
/// that follows an element ending at an unindent.  True when that line can
/// continue the element (another item of the same list, line of a line block,
/// explicit markup, doctest line or attribution), so no blank line may be
/// implied.  Only looks ahead: the caller's token end is already marked.
static bool next_line_continues(RSTScanner* scanner, int indent, bool was_dedent)
{
  const bool* valid_symbols = scanner->valid_symbols;
  int32_t c = scanner->lookahead;

  enum ListKind list = after_list_item(scanner, was_dedent);
  if (list != LIST_NONE) {
    return list_continues(scanner, list, indent, false);
  }
  if (valid_symbols[T_LINE_BLOCK_MARK] && c == '|') {
    return true;
  }
  if (valid_symbols[T_EXPLICIT_MARKUP_START] && c == '.') {
    return true;
  }
  if (valid_symbols[T_DOCTEST_BLOCK_MARK] && c == '>') {
    return true;
  }
  if (valid_symbols[T_ATTRIBUTION_MARK] && is_attribution_mark(c)) {
    return true;
  }
  return false;
}

static bool parse_indent(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  lexer->mark_end(lexer);

  bool was_dedent = scanner->after_dedent;
  scanner->after_dedent = false;

  int indent = 0;
  int newlines = 0;
  int line_width = -1;
  // Characters of the whitespace skipped after the last line break.
  int skipped = 0;
  while (true) {
    if (newlines == 0 && line_width < 0 && valid_symbols[T_NEWLINE]
        && (scanner->lookahead == CHAR_NEWLINE || scanner->lookahead == CHAR_CARRIAGE_RETURN)) {
      // The end of the line, before its trailing whitespace.
      line_width = (int)lexer->get_column(lexer) - indent;
    }
    if (scanner->lookahead == CHAR_SPACE
        || scanner->lookahead == CHAR_VERTICAL_TAB
        || scanner->lookahead == CHAR_FORM_FEED
        || scanner->lookahead == CHAR_NBSP) {
      indent += 1;
    } else if (scanner->lookahead == CHAR_TAB) {
      indent = next_tab_stop(indent);
    } else if (scanner->lookahead == CHAR_EOF) {
      indent = 0;
      newlines++;
      break;
    } else if (scanner->lookahead == CHAR_CARRIAGE_RETURN) {
      indent = 0;
      skipped = -1;
    } else if (scanner->lookahead == CHAR_NEWLINE) {
      newlines++;
      indent = 0;
      skipped = -1;
    } else {
      break;
    }
    scanner->skip(scanner);
    skipped++;
  }

  int current_indent = scanner->back(scanner);
  // A line indented less than the block it follows but more than the
  // enclosing one still belongs to the block (docutils takes the smallest
  // indentation of an indented block): the block's indentation becomes the
  // line's instead of closing the block.
  if (newlines && indent < current_indent && scanner->length > 0 && !block_has(scanner, LIST_STRICT_BLOCK)) {
    int outer_indent = scanner->length > 1 ? scanner->indent_stack[scanner->length - 2] : 0;
    // The lines of an attribution, up to a blank line, may also be at the
    // indentation of its block quote (docutils `check_attribution`).
    bool attribution_line = newlines == 1 && indent == outer_indent
        && block_has(scanner, LIST_ATTRIBUTION_BLOCK);
    if ((indent > outer_indent || attribution_line) && scanner->lookahead != CHAR_EOF) {
      scanner->indent_stack[scanner->length - 1] = indent;
      current_indent = indent;
    }
  }
  // A line of a line block, an attribution and the body of an option of a
  // directive end at a blank line, also before a line indented more.
  bool until_blank_ends = newlines > 1 && block_has(scanner, LIST_UNTIL_BLANK) && valid_symbols[T_DEDENT];
  // Whitespace inside a line (`.. [1]  text`) is no indentation.
  if (indent > current_indent && valid_symbols[T_INDENT] && !until_blank_ends
      && (newlines > 0 || (int)lexer->get_column(lexer) == skipped)) {
    scanner->push(scanner, indent);
    lexer->result_symbol = T_INDENT;
    return true;
  }
  if (newlines) {
    // A hyperlink target, after which only its end may come, ends at a
    // blank line (docutils reads its block up to one): an indented block
    // after it is a block quote, not its link.
    bool block_ends = until_blank_ends
        || (newlines > 1 && !valid_symbols[T_BLANKLINE] && !valid_symbols[T_NEWLINE] && !valid_symbols[T_TEXT]);
    if ((indent < current_indent || block_ends) && valid_symbols[T_DEDENT]) {
      scanner->pop(scanner);
      scanner->after_dedent = true;
      lexer->result_symbol = T_DEDENT;
      return true;
    }

    if ((newlines > 1 || scanner->lookahead == CHAR_EOF) && valid_symbols[T_BLANKLINE]) {
      // Blank lines between two items of a list do not end it: they are
      // left to the extras.
      enum ListKind list = after_list_item(scanner, was_dedent);
      if (list != LIST_NONE && list_continues(scanner, list, indent, true)) {
        return false;
      }
      lexer->result_symbol = T_BLANKLINE;
      return true;
    }

    // An element that ends at an unindent without a blank line after it
    // (docutils warns "ends without a blank line" and carries on): right
    // after the dedent, when nothing can continue, the line break stands
    // for the separating blank line.  The line may be indented more than the
    // block it is now in: a list item ends at a line indented less than its
    // text, and that line starts a block quote.
    if (newlines == 1 && was_dedent && valid_symbols[T_BLANKLINE]
        && !valid_symbols[T_NEWLINE] && !valid_symbols[T_NEWLINE_INDENT]
        && (!valid_symbols[T_TEXT] || after_list_item(scanner, was_dedent) == LIST_DEFINITION)
        && !next_line_continues(scanner, indent, was_dedent)) {
      lexer->result_symbol = T_BLANKLINE;
      return true;
    }

    // A line indented more than the paragraph lines before it ends the
    // paragraph and starts a block quote (docutils reports "Unexpected
    // indentation"; after a paragraph's first line, it starts a definition).
    // Only after a paragraph line may a line of just `::` follow.
    if (newlines == 1 && indent > current_indent && valid_symbols[T_BLANKLINE]
        && valid_symbols[T_LITERAL_INDENTED_BLOCK_MARK] && !valid_symbols[T_NEWLINE]) {
      lexer->result_symbol = T_BLANKLINE;
      return true;
    }

    if (newlines == 1 && valid_symbols[T_NEWLINE_INDENT] && indent > current_indent) {
      // A definition list item: its list is at the term's level.
      set_list_kind(scanner, LIST_DEFINITION);
      scanner->push(scanner, indent);
      lexer->result_symbol = T_NEWLINE_INDENT;
      return true;
    }

    if (valid_symbols[T_NEWLINE]) {
      scanner->line_width = line_width < 0 ? 0 : line_width > 255 ? 255 : (uint8_t)line_width;
      lexer->result_symbol = T_NEWLINE;
      return true;
    }
  }
  return false;
}

static bool parse_overline(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;
  int32_t adornment = scanner->lookahead;

  if (!is_adornment_char(scanner->lookahead)
      || (!valid_symbols[T_OVERLINE] && !valid_symbols[T_TRANSITION])) {
    return false;
  }

  scanner->advance(scanner);
  lexer->mark_end(lexer);
  int overline_length = 1;

  while (true) {
    if (scanner->lookahead != adornment) {
      if (adornment == '+' && overline_length == 1 && valid_symbols[T_TABLE]
          && (scanner->lookahead == '-' || scanner->lookahead == '=')) {
        return parse_grid_table(scanner) || parse_text(scanner, false);
      }
      bool ok = fallback_adornment(scanner, adornment, overline_length);
      if (ok) {
        return true;
      }
      if (is_space(scanner->lookahead)) {
        break;
      }
      return parse_text(scanner, false);
    }
    scanner->advance(scanner);
    overline_length++;
  }

  // Mark the transition token
  lexer->mark_end(lexer);

  // Consume all whitespaces.
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    scanner->advance(scanner);
  }

  if (!is_newline(scanner->lookahead)) {
    if (adornment == '=' && scanner->lookahead == '=' && valid_symbols[T_TABLE]
        && parse_simple_table(scanner)) {
      return true;
    }
    return parse_text(scanner, false);
  }

  scanner->advance(scanner);

  bool is_empty = true;
  int column = 0;
  int title_width = 0;
  while (!is_newline(scanner->lookahead)) {
    column = scanner->lookahead == CHAR_TAB ? next_tab_stop(column) : column + 1;
    if (!is_space(scanner->lookahead)) {
      is_empty = false;
      title_width = column;
    }
    scanner->advance(scanner);
  }

  if (is_empty) {
    // Transitions need to be at least 4 chars long
    if (overline_length >= 4 && valid_symbols[T_TRANSITION]) {
      lexer->result_symbol = T_TRANSITION;
      return true;
    }
    return parse_text(scanner, false);
  }

  scanner->advance(scanner);

  int underline_length = 0;

  while (!is_newline(scanner->lookahead)) {
    if (scanner->lookahead != adornment) {
      if (is_space(scanner->lookahead)) {
        break;
      }
      return parse_text(scanner, false);
    }
    scanner->advance(scanner);
    underline_length++;
  }

  // Consume all whitespaces.
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    scanner->advance(scanner);
  }

  if (!is_newline(scanner->lookahead)) {
    return parse_text(scanner, false);
  }

  // The overline_length and the underline_length length must match, and an
  // overline shorter than 4 characters and than the title is text (docutils
  // "Possible incomplete section title").
  if (overline_length >= 1 && overline_length == underline_length
      && (overline_length >= 4 || title_width <= overline_length)) {
    lexer->result_symbol = T_OVERLINE;
    return true;
  }

  return parse_text(scanner, false);
}

static bool parse_underline(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;
  int32_t adornment = scanner->lookahead;

  if (!is_adornment_char(scanner->lookahead)
      || (!valid_symbols[T_UNDERLINE] && !valid_symbols[T_TRANSITION])) {
    return false;
  }

  scanner->advance(scanner);
  lexer->mark_end(lexer);
  int underline_length = 1;

  while (!is_newline(scanner->lookahead)) {
    if (scanner->lookahead != adornment) {
      if (adornment == '+' && underline_length == 1 && valid_symbols[T_TABLE]
          && (scanner->lookahead == '-' || scanner->lookahead == '=')) {
        return parse_grid_table(scanner) || parse_text(scanner, false);
      }
      bool ok = fallback_adornment(scanner, adornment, underline_length);
      if (ok) {
        return true;
      }
      if (is_space(scanner->lookahead)) {
        break;
      }
      return parse_text(scanner, false);
    }
    scanner->advance(scanner);
    underline_length++;
  }

  // Mark the transition token
  lexer->mark_end(lexer);

  // Consume all whitespaces.
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    scanner->advance(scanner);
  }

  if (!is_newline(scanner->lookahead)) {
    if (adornment == '=' && scanner->lookahead == '=' && valid_symbols[T_TABLE]
        && parse_simple_table(scanner)) {
      return true;
    }
    return parse_text(scanner, false);
  }

  // Transitions need to be at least 4 chars long
  if (underline_length >= 4 && valid_symbols[T_TRANSITION]) {
    lexer->result_symbol = T_TRANSITION;
    return true;
  }

  // An underline shorter than its title and than 4 characters is text
  // (docutils "Possible title underline, too short for the title"); a lone
  // `::` then ends the paragraph and starts a literal block.
  if (underline_length < 4 && underline_length < scanner->line_width && valid_symbols[T_TEXT]) {
    if (adornment == ':' && underline_length == 2
        && (valid_symbols[T_LITERAL_INDENTED_BLOCK_MARK] || valid_symbols[T_LITERAL_QUOTED_BLOCK_MARK])) {
      return parse_innner_literal_block_mark(scanner);
    }
    return parse_text(scanner, false);
  }

  if (underline_length >= 1 && valid_symbols[T_UNDERLINE]) {
    lexer->result_symbol = T_UNDERLINE;
    return true;
  }

  return parse_text(scanner, false);
}

/// If the adnorment is not valid, try to parse a different token.
///
/// Lots of adornments are also valid tokens, so we need to check for each one of them.
static bool fallback_adornment(RSTScanner* scanner, int32_t adornment, int adornment_length)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (adornment_length == 1) {
    if (is_space(scanner->lookahead)) {
      if (is_char_bullet(adornment) && valid_symbols[T_CHAR_BULLET]) {
        ListLevel list = { LIST_BULLET, bullet_index(adornment), SEQUENCE_NONE, false, 0 };
        bool ok = parse_inner_list_element(scanner, 1, T_CHAR_BULLET, NULL, list);
        if (ok) {
          return true;
        }
      } else if (adornment == '|' && valid_symbols[T_LINE_BLOCK_MARK]) {
        ListLevel no_list = { LIST_NONE, 0, SEQUENCE_NONE, false, 0 };
        bool ok = parse_inner_list_element(scanner, 1, T_LINE_BLOCK_MARK, NULL, no_list);
        if (ok) {
          return true;
        }
      }
    } else {
      if (adornment == '*' && valid_symbols[T_EMPHASIS]) {
        return parse_inner_inline_markup(scanner, IM_EMPHASIS);
      }
      if (adornment == ':' && (valid_symbols[T_ROLE_NAME_PREFIX] || valid_symbols[T_ROLE_NAME_SUFFIX])) {
        bool ok = parse_inner_role(scanner);
        if (ok) {
          return true;
        }
        return parse_text(scanner, false);
      }
      if (adornment == ':' && valid_symbols[T_FIELD_MARK]) {
        bool ok = parse_inner_field_mark(scanner);
        if (ok) {
          return true;
        }
        return parse_text(scanner, false);
      }
      if (adornment == '`' && (valid_symbols[T_INTERPRETED_TEXT] || valid_symbols[T_INTERPRETED_TEXT_PREFIX] || valid_symbols[T_REFERENCE])) {
        return parse_inner_inline_markup(scanner, IM_INTERPRETED_TEXT | IM_INTERPRETED_TEXT_PREFIX | IM_REFERENCE);
      }
      if (adornment == '|' && scanner->lookahead != '|' && valid_symbols[T_SUBSTITUTION_REFERENCE]) {
        return parse_inner_inline_markup(scanner, IM_SUBSTITUTION_REFERENCE);
      }
      if (adornment == '_' && scanner->lookahead == '`' && valid_symbols[T_INLINE_TARGET]) {
        return parse_inner_inline_markup(scanner, IM_INLINE_TARGET);
      }
      // `_` without a backquote after it, and `||`, start no markup: they are
      // text with the word after them, where no markup starts either.
      if ((adornment == '_' || adornment == '|') && valid_symbols[T_TEXT]) {
        return parse_text(scanner, true);
      }
      if (adornment == '[' && (valid_symbols[T_FOOTNOTE_REFERENCE] || valid_symbols[T_CITATION_REFERENCE])) {
        return parse_inner_inline_markup(scanner, IM_FOOTNOTE_REFERENCE | IM_CITATION_REFERENCE);
      }
      if (adornment == '#'
          && (scanner->lookahead == '.' || scanner->lookahead == ')')
          && valid_symbols[T_NUMERIC_BULLET]) {
        enum EnumeratorFormat format = scanner->lookahead == '.' ? FORMAT_PERIOD : FORMAT_RPAREN;
        scanner->advance(scanner);
        bool ok = parse_enumerated_list_item(scanner, "#", 1, format, 2);
        if (ok) {
          return true;
        }
      }
      if (adornment == '(' && is_numeric_bullet(scanner->lookahead) && valid_symbols[T_NUMERIC_BULLET]) {
        return parse_inner_numeric_bullet(scanner, true);
      }
      if (adornment == '\\' && valid_symbols[T_TEXT]) {
        // An escaped character, text with its backslash (see parse_text).
        int32_t escaped = scanner->lookahead;
        scanner->advance(scanner);
        if (is_start_char(escaped)) {
          lexer->mark_end(lexer);
          lexer->result_symbol = T_TEXT;
          return true;
        }
        return parse_text(scanner, true);
      }
    }
  } else if (adornment_length >= 2) {
    if (is_space(scanner->lookahead)) {
      if (adornment_length == 3
          && adornment == '>'
          && valid_symbols[T_DOCTEST_BLOCK_MARK]) {
        lexer->mark_end(lexer);
        lexer->result_symbol = T_DOCTEST_BLOCK_MARK;
        return true;
      }
      if (adornment_length == 2 && adornment == '.') {
        ListLevel no_list = { LIST_NONE, 0, SEQUENCE_NONE, false, 0 };
        return parse_inner_list_element(scanner, 2, T_EXPLICIT_MARKUP_START, NULL, no_list);
      }
      if (adornment_length == 2
          && adornment == '_'
          && valid_symbols[T_ANONYMOUS_TARGET_MARK]) {
        lexer->mark_end(lexer);
        lexer->result_symbol = T_ANONYMOUS_TARGET_MARK;
        return true;
      }
      if (adornment_length == 2
          && adornment == ':'
          && (valid_symbols[T_LITERAL_INDENTED_BLOCK_MARK] || valid_symbols[T_LITERAL_QUOTED_BLOCK_MARK])) {
        return parse_innner_literal_block_mark(scanner);
      }
    } else {
      if (adornment == '*' && valid_symbols[T_STRONG]) {
        return parse_inner_inline_markup(scanner, IM_STRONG);
      }
      if (adornment == '`' && valid_symbols[T_LITERAL]) {
        return parse_inner_inline_markup(scanner, IM_LITERAL);
      }
      if (adornment == '|' && valid_symbols[T_SUBSTITUTION_REFERENCE]) {
        return parse_inner_inline_markup(scanner, IM_SUBSTITUTION_REFERENCE);
      }
      if (adornment == '[' && (valid_symbols[T_FOOTNOTE_REFERENCE] || valid_symbols[T_CITATION_REFERENCE])) {
        return parse_inner_inline_markup(scanner, IM_FOOTNOTE_REFERENCE | IM_CITATION_REFERENCE);
      }
    }
  }
  return false;
}

bool parse_char_bullet(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (!is_char_bullet(scanner->lookahead) || !valid_symbols[T_CHAR_BULLET]) {
    return false;
  }

  int32_t bullet = scanner->lookahead;
  scanner->advance(scanner);
  if (bullet == '+' && valid_symbols[T_TABLE]
      && (scanner->lookahead == '-' || scanner->lookahead == '=')) {
    scanner->lexer->mark_end(scanner->lexer);
    return parse_grid_table(scanner) || parse_text(scanner, true);
  }
  ListLevel list = { LIST_BULLET, bullet_index(bullet), SEQUENCE_NONE, false, 0 };
  bool ok = parse_inner_list_element(scanner, 1, T_CHAR_BULLET, NULL, list);
  if (ok) {
    return true;
  }

  return parse_text(scanner, true);
}

static bool parse_numeric_bullet(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (!valid_symbols[T_NUMERIC_BULLET]) {
    return false;
  }

  bool parenthesized = false;
  if (scanner->lookahead == '(') {
    scanner->advance(scanner);
    parenthesized = true;
  }

  if (is_numeric_bullet(scanner->lookahead)) {
    return parse_inner_numeric_bullet(scanner, parenthesized);
  }

  return false;
}

/// The scanner is right after an enumerator (`text` in `format`, the
/// enumerator `consumed_chars` long): the bullet of an enumerated list item
/// when the enumerator is followed by a space and the item is valid, text when
/// the enumerator is not one (`#1.`) or has no valid ordinal (`IIII.`).
static bool parse_enumerated_list_item(RSTScanner* scanner, const char* text, int length,
                                       enum EnumeratorFormat format, int consumed_chars)
{
  // After an item of an enumerated list, the next one continues it (the
  // blank lines and line breaks before it have checked that): it is read in
  // the list's sequence (`i` after `h` is a letter), and the list keeps its
  // sequence and takes the item's ordinal.  Otherwise a new list starts.
  ListLevel list = list_level(scanner);
  bool continues = scanner->valid_symbols[T_BLANKLINE] && list.kind == LIST_ENUMERATED;
  Enumerator enumerator;
  if (!enumerator_value(text, length, format, continues ? list.sequence : SEQUENCE_NONE, &enumerator)
      || enumerator.ordinal < 0) {
    return parse_text(scanner, true);
  }
  if (continues) {
    list.ordinal = enumerator.ordinal;
    list.auto_numbered = list.auto_numbered || enumerator.sequence == SEQUENCE_AUTO;
  } else {
    list.kind = LIST_ENUMERATED;
    list.marker = format;
    list.sequence = enumerator.sequence == SEQUENCE_AUTO ? SEQUENCE_ARABIC : enumerator.sequence;
    list.auto_numbered = enumerator.sequence == SEQUENCE_AUTO;
    list.ordinal = enumerator.ordinal;
  }
  return parse_inner_list_element(scanner, consumed_chars, T_NUMERIC_BULLET, &enumerator, list);
}

static bool parse_inner_numeric_bullet(RSTScanner* scanner, bool parenthesized)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (!is_numeric_bullet(scanner->lookahead) || !valid_symbols[T_NUMERIC_BULLET]) {
    return false;
  }

  char text[ENUMERATOR_TEXT_MAX];
  int length = 0;
  text[length++] = (char)scanner->lookahead;
  scanner->advance(scanner);
  int consumed_chars = 1;

  if (is_numeric_bullet_simple(scanner->previous)) {
    while (is_numeric_bullet_simple(scanner->lookahead) && scanner->lookahead != '#') {
      if (length < ENUMERATOR_TEXT_MAX) {
        text[length] = (char)scanner->lookahead;
      }
      length++;
      scanner->advance(scanner);
      consumed_chars++;
    }
  } else if (is_numeric_bullet_abc_lower(scanner->previous)) {
    if (is_numeric_bullet_roman_lower(scanner->previous)) {
      while (is_numeric_bullet_roman_lower(scanner->lookahead)) {
        if (length < ENUMERATOR_TEXT_MAX) {
          text[length] = (char)scanner->lookahead;
        }
        length++;
        scanner->advance(scanner);
        consumed_chars++;
      }
    }
  } else if (is_numeric_bullet_abc_upper(scanner->previous)) {
    if (is_numeric_bullet_roman_upper(scanner->previous)) {
      while (is_numeric_bullet_roman_upper(scanner->lookahead)) {
        if (length < ENUMERATOR_TEXT_MAX) {
          text[length] = (char)scanner->lookahead;
        }
        length++;
        scanner->advance(scanner);
        consumed_chars++;
      }
    }
  } else {
    return false;
  }

  if ((parenthesized && scanner->lookahead == ')')
      || (!parenthesized && (scanner->lookahead == '.' || scanner->lookahead == ')'))) {
    enum EnumeratorFormat format = parenthesized ? FORMAT_PARENS
        : scanner->lookahead == '.' ? FORMAT_PERIOD : FORMAT_RPAREN;
    scanner->advance(scanner);
    consumed_chars++;
    consumed_chars += parenthesized ? 1 : 0;
    if (length > ENUMERATOR_TEXT_MAX) {
      return parse_text(scanner, true);
    }
    bool ok = parse_enumerated_list_item(scanner, text, length, format, consumed_chars);
    if (ok) {
      return true;
    }
    // `a.b_` is a reference name and `a.b@example.org` an email address.
    if (format == FORMAT_PERIOD && is_alphanumeric(scanner->lookahead) && valid_symbols[T_REFERENCE]) {
      return parse_inner_reference(scanner);
    }
  } else {
    if (is_abc(scanner->lookahead) && valid_symbols[T_STANDALONE_HYPERLINK]) {
      return parse_inner_standalone_hyperlink(scanner);
    }
    if (is_alphanumeric(scanner->lookahead) && valid_symbols[T_REFERENCE]) {
      return parse_reference(scanner);
    }
    // A word that starts like an enumerator goes on after it: a reference
    // name (`lxml_`, `42_`), an email address, or text where markup cannot
    // start (`x[1]`, `F**T`).
    if (!is_space(scanner->lookahead)
        && (!is_end_char(scanner->lookahead) || is_internal_reference_char(scanner->lookahead))
        && valid_symbols[T_REFERENCE]) {
      return parse_inner_reference(scanner);
    }
    if (valid_symbols[T_TEXT]) {
      lexer->mark_end(lexer);
      lexer->result_symbol = T_TEXT;
      return true;
    }
    return false;
  }
  return parse_text(scanner, true);
}

static bool parse_explict_markup_start(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (scanner->lookahead != '.' || !valid_symbols[T_EXPLICIT_MARKUP_START]) {
    return false;
  }

  scanner->advance(scanner);

  if (scanner->lookahead != '.') {
    return false;
  }

  scanner->advance(scanner);

  ListLevel no_list = { LIST_NONE, 0, SEQUENCE_NONE, false, 0 };
  bool ok = parse_inner_list_element(scanner, 2, T_EXPLICIT_MARKUP_START, NULL, no_list);
  if (ok) {
    return true;
  }

  return false;
}

/// docutils `get_first_known_indented` for a list item with no text after
/// its marker: the first non-blank line after it sets the indentation of its
/// body, when it is indented more than the list.  The scanner is after the
/// indentation (`line_indent`) of the line after the marker's line.
static int first_known_indent(RSTScanner* scanner, int line_indent, int indent)
{
  while (is_newline(scanner->lookahead) && scanner->lookahead != CHAR_EOF) {
    scanner->advance(scanner);
    line_indent = get_indent_level(scanner);
  }
  if (scanner->lookahead != CHAR_EOF && line_indent > scanner->back(scanner)) {
    return line_indent;
  }
  return indent;
}

static bool parse_inner_list_element(RSTScanner* scanner, int consumed_chars, enum TokenType token_type,
                                     const Enumerator* enumerator, ListLevel list)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (!valid_symbols[token_type]) {
    return false;
  }

  if (is_space(scanner->lookahead)) {
    lexer->mark_end(lexer);
    lexer->result_symbol = token_type;

    // Set indent level to the first non-whitespace char
    int indent = get_indent_level_from(scanner, scanner->back(scanner) + consumed_chars);
    bool text_after_bullet = !is_newline(scanner->lookahead);

    // If it's an empty line and T_EXPLICIT_MARKUP_START, then it's an empty comment.
    // Empty comments don't consume any following indented text.
    if (is_newline(scanner->lookahead) && token_type == T_EXPLICIT_MARKUP_START) {
      bool is_empty = true;
      scanner->advance(scanner);
      while (!is_newline(scanner->lookahead)) {
        if (!is_space(scanner->lookahead)) {
          is_empty = false;
          break;
        }
        scanner->advance(scanner);
      }
      if (is_empty && valid_symbols[T_EMPTY_COMMENT]) {
        lexer->result_symbol = T_EMPTY_COMMENT;
        return true;
      }
    } else if (token_type == T_EXPLICIT_MARKUP_START) {
      // Go to the next line.
      while (!is_newline(scanner->lookahead)) {
        scanner->advance(scanner);
      }
      scanner->advance(scanner);

      // The first non-empty line after the marker
      // determines the indentation of the body.
      while (true) {
        indent = get_indent_level(scanner);
        if (!is_newline(scanner->lookahead) || scanner->lookahead == CHAR_EOF) {
          break;
        }
        scanner->advance(scanner);
      }
      if (indent <= scanner->back(scanner)) {
        indent = scanner->back(scanner) + 1;
      }
    } else if (token_type == T_NUMERIC_BULLET && enumerator != NULL) {
      // docutils takes the line for an enumerated list item only when the
      // next line is blank, indented, or starts with the next enumerator.
      // Otherwise it is text: the first line of a paragraph, or a section
      // title (https://github.com/stsewd/tree-sitter-rst/issues/30).
      int block_indent = scanner->back(scanner);
      while (!is_newline(scanner->lookahead)) {
        scanner->advance(scanner);
      }
      int next_indent = block_indent;
      if (!enumerator_next_line(scanner, enumerator, block_indent, &next_indent)) {
        return parse_text(scanner, false);
      }
      if (!text_after_bullet) {
        indent = first_known_indent(scanner, next_indent, indent);
      }
    } else if (token_type == T_CHAR_BULLET && !text_after_bullet && scanner->lookahead != CHAR_EOF) {
      scanner->advance(scanner);
      indent = first_known_indent(scanner, get_indent_level(scanner), indent);
    }

    if (list.kind != LIST_NONE) {
      set_list_level(scanner, list);
    }
    unsigned length = scanner->length;
    scanner->push(scanner, indent);
    if (scanner->length > length) {
      if ((list.kind == LIST_BULLET || list.kind == LIST_ENUMERATED) && text_after_bullet) {
        scanner->list_stack[scanner->length] |= LIST_STRICT_BLOCK;
      } else if (token_type == T_LINE_BLOCK_MARK) {
        scanner->list_stack[scanner->length] |= LIST_UNTIL_BLANK;
      } else if (token_type == T_ATTRIBUTION_MARK) {
        scanner->list_stack[scanner->length] |= LIST_UNTIL_BLANK | LIST_ATTRIBUTION_BLOCK;
      } else if (token_type == T_EXPLICIT_MARKUP_START && !text_after_bullet) {
        scanner->list_stack[scanner->length] |= LIST_COMMENT_BLOCK;
      }
    }
    return true;
  }

  return false;
}

/// Emits the start of a field: of a field list, or an option of the
/// directive whose block this is.
static bool field_mark(RSTScanner* scanner)
{
  if (list_level(scanner).kind != LIST_DIRECTIVE) {
    set_list_kind(scanner, LIST_FIELD);
  }
  scanner->lexer->result_symbol = T_FIELD_MARK;
  return true;
}

static bool parse_field_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != ':' || !valid_symbols[T_FIELD_MARK]) {
    return false;
  }

  scanner->advance(scanner);
  lexer->mark_end(lexer);

  if (is_space(scanner->lookahead)) {
    return parse_text(scanner, true);
  }

  bool ok = parse_inner_field_mark(scanner);
  if (ok) {
    return true;
  }
  return parse_text(scanner, false);
}

static bool parse_inner_field_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (!valid_symbols[T_FIELD_MARK]) {
    return false;
  }

  bool is_escaped = false;
  while (!is_newline(scanner->lookahead)) {
    if (scanner->lookahead == '/') {
      scanner->advance(scanner);
      is_escaped = true;
    } else {
      is_escaped = false;
    }

    if (scanner->lookahead == ':' && !is_space(scanner->previous) && !is_escaped) {
      scanner->advance(scanner);
      if (is_space(scanner->lookahead)) {
        break;
      }
    }

    scanner->advance(scanner);
  }

  if (scanner->previous == ':' && is_space(scanner->lookahead)) {
    return field_mark(scanner);
  }
  return false;
}

/// Pushes the block of a field body; the scanner is after the `:` ending the
/// field name and the whitespace after it.  The first non-empty line after
/// the field marker determines the indentation of the body.  The body of an
/// option of a directive ends at a blank line: docutils reads the options up
/// to the first blank line, and the content of the directive after it.
static void push_field_body(RSTScanner* scanner)
{
  bool option = list_level(scanner).kind == LIST_DIRECTIVE;
  // Go to the next line.
  while (!is_newline(scanner->lookahead)) {
    scanner->advance(scanner);
  }
  scanner->advance(scanner);

  int indent = 0;
  while (true) {
    indent = get_indent_level(scanner);
    if (!is_newline(scanner->lookahead) || scanner->lookahead == CHAR_EOF) {
      break;
    }
    if (option) {
      indent = 0;
      break;
    }
    scanner->advance(scanner);
  }
  unsigned length = scanner->length;
  if (indent > scanner->back(scanner)) {
    scanner->push(scanner, indent);
  } else {
    scanner->push(scanner, scanner->back(scanner) + 1);
  }
  if (option && scanner->length > length) {
    scanner->list_stack[scanner->length] |= LIST_UNTIL_BLANK;
  }
}

static bool parse_field_mark_end(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != ':' || !valid_symbols[T_FIELD_MARK_END]) {
    return false;
  }

  scanner->advance(scanner);
  lexer->mark_end(lexer);

  if (is_space(scanner->lookahead)) {
    // Consume all whitespaces.
    get_indent_level(scanner);
    push_field_body(scanner);
    lexer->result_symbol = T_FIELD_MARK_END;
    return true;
  }

  return parse_text(scanner, false);
}

static bool parse_label(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != '['
      || !(valid_symbols[T_FOOTNOTE_LABEL] || valid_symbols[T_CITATION_LABEL])) {
    return false;
  }
  scanner->advance(scanner);
  int type = parse_inner_label_name(scanner);
  if ((type == IM_CITATION_REFERENCE && valid_symbols[T_CITATION_LABEL])
      || (type == IM_FOOTNOTE_REFERENCE && valid_symbols[T_FOOTNOTE_LABEL])) {
    scanner->advance(scanner);
    if (is_space(scanner->lookahead)) {
      lexer->mark_end(lexer);
      if (type == IM_CITATION_REFERENCE) {
        lexer->result_symbol = T_CITATION_LABEL;
      } else if (type == IM_FOOTNOTE_REFERENCE) {
        lexer->result_symbol = T_FOOTNOTE_LABEL;
      }
      return true;
    }
  }

  return false;
}

static int parse_inner_label_name(RSTScanner* scanner)
{
  int type = -1;
  if (is_number(scanner->lookahead)) {
    while (is_number(scanner->lookahead)) {
      scanner->advance(scanner);
    }
    if (scanner->lookahead == ']') {
      type = IM_FOOTNOTE_REFERENCE;
    } else {
      if (parse_inner_alphanumeric_label(scanner)) {
        type = IM_CITATION_REFERENCE;
      }
    }
  } else if (scanner->lookahead == '*') {
    type = IM_FOOTNOTE_REFERENCE;
    scanner->advance(scanner);
  } else if (scanner->lookahead == '#') {
    scanner->advance(scanner);
    if (scanner->lookahead == ']') {
      type = IM_FOOTNOTE_REFERENCE;
    } else if (is_alphanumeric(scanner->lookahead)) {
      if (parse_inner_alphanumeric_label(scanner)) {
        type = IM_FOOTNOTE_REFERENCE;
      }
    }
  } else if (is_alphanumeric(scanner->lookahead)) {
    if (parse_inner_alphanumeric_label(scanner)) {
      type = IM_CITATION_REFERENCE;
    }
  } else {
    return -1;
  }

  if (scanner->lookahead == ']') {
    return type;
  }

  return -1;
}

static bool parse_inner_alphanumeric_label(RSTScanner* scanner)
{
  if (!(is_alphanumeric(scanner->lookahead)
          || is_internal_reference_char(scanner->lookahead))) {
    return false;
  }

  bool internal_symbol = false;
  while (is_alphanumeric(scanner->lookahead) || is_internal_reference_char(scanner->lookahead)) {
    if (is_internal_reference_char(scanner->lookahead)) {
      if (internal_symbol) {
        return false;
      }
      internal_symbol = true;
    } else {
      internal_symbol = false;
    }
    scanner->advance(scanner);
  }

  if (scanner->lookahead == ']') {
    return true;
  }

  return false;
}

static bool parse_target_name(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != '_' || !valid_symbols[T_TARGET_NAME]) {
    return false;
  }

  scanner->advance(scanner);

  // A target name does not start with whitespace (`.. _ name:` is a comment).
  if (is_space(scanner->lookahead)) {
    return parse_text(scanner, true);
  }

  if (scanner->lookahead == '_') {
    scanner->advance(scanner);
  } else if (scanner->lookahead == '`') {
    // Find ending "`:", or "` :" (docutils allows one space before the colon).
    while (true) {
      if (scanner->lookahead == '`') {
        scanner->advance(scanner);
        if (scanner->lookahead == ' ') {
          scanner->advance(scanner);
        }
        if (scanner->lookahead == ':') {
          break;
        }
      }

      if (is_newline(scanner->lookahead)) {
        break;
      }

      scanner->advance(scanner);
    }
  } else {
    // The name ends at a colon followed by whitespace; it may hold other
    // colons (`.. _https://example.org: ...`), but not end with one.
    bool is_escaped = false;
    bool after_colon = false;
    while (true) {
      if (scanner->lookahead == '\\') {
        scanner->advance(scanner);
        is_escaped = true;
      } else {
        is_escaped = false;
      }

      if (is_newline(scanner->lookahead)) {
        break;
      }

      if (scanner->lookahead == ':' && !is_escaped) {
        scanner->advance(scanner);
        if (is_space(scanner->lookahead) && !after_colon) {
          lexer->mark_end(lexer);
          lexer->result_symbol = T_TARGET_NAME;
          return true;
        }
        after_colon = true;
        continue;
      }
      after_colon = false;
      scanner->advance(scanner);
    }
    return false;
  }

  // check for ': '
  if (scanner->lookahead != ':') {
    return false;
  }

  scanner->advance(scanner);

  if (is_space(scanner->lookahead)) {
    lexer->mark_end(lexer);
    lexer->result_symbol = T_TARGET_NAME;
    return true;
  }

  return false;
}

/// The link of a hyperlink target: the rest of the line, and the lines after
/// it, up to a blank line, indented more than the target (docutils joins
/// them).  A named target (`.. _name: link`) is in its own block, ended by a
/// dedent; an anonymous one (`__ link`) is not.
static bool parse_link(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (!valid_symbols[T_LINK] || is_space(scanner->lookahead)) {
    return false;
  }
  int target_indent = scanner->back(scanner);
  if (valid_symbols[T_DEDENT]) {
    target_indent = scanner->length > 1 ? scanner->indent_stack[scanner->length - 2] : 0;
  }
  lexer->result_symbol = T_LINK;
  while (true) {
    while (!is_newline(scanner->lookahead)) {
      bool space = is_space(scanner->lookahead);
      scanner->advance(scanner);
      if (!space) {
        lexer->mark_end(lexer);
      }
    }
    if (scanner->lookahead == CHAR_EOF) {
      return true;
    }
    if (scanner->lookahead == CHAR_CARRIAGE_RETURN) {
      scanner->advance(scanner);
    }
    if (scanner->lookahead == CHAR_NEWLINE) {
      scanner->advance(scanner);
    }
    int indent = get_indent_level(scanner);
    if (is_newline(scanner->lookahead) || indent <= target_indent) {
      return true;
    }
  }
}

static bool parse_anonymous_target_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != '_' || !valid_symbols[T_ANONYMOUS_TARGET_MARK]) {
    return false;
  }

  scanner->advance(scanner);

  if (scanner->lookahead != '_') {
    // A paragraph that starts with `_`: an inline target, or text (`_a_`).
    lexer->mark_end(lexer);
    return parse_inline_markup_start(scanner);
  }

  scanner->advance(scanner);

  if (is_space(scanner->lookahead)) {
    lexer->mark_end(lexer);
    lexer->result_symbol = T_ANONYMOUS_TARGET_MARK;
    return true;
  }

  return parse_text(scanner, true);
}

static bool parse_directive_name(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (!is_alphanumeric(scanner->lookahead) || !valid_symbols[T_DIRECTIVE_NAME]) {
    return false;
  }

  scanner->advance(scanner);

  bool internal_symbol = false;
  bool keep_parsing = true;
  while (is_alphanumeric(scanner->lookahead)
      || is_internal_reference_char(scanner->lookahead)
      || (is_space(scanner->lookahead) && !is_newline(scanner->lookahead))) {
    // Directive names can have one (and only one) space before `::`.
    if (is_space(scanner->lookahead)) {
      lexer->mark_end(lexer);
      scanner->advance(scanner);
      scanner->advance(scanner);
      keep_parsing = false;
      break;
    }
    if (is_internal_reference_char(scanner->lookahead)) {
      if (internal_symbol) {
        break;
      }
      internal_symbol = true;
      lexer->mark_end(lexer);
    } else {
      internal_symbol = false;
    }
    scanner->advance(scanner);
  }

  if (scanner->lookahead != ':' || scanner->previous != ':') {
    return parse_text(scanner, keep_parsing);
  }
  scanner->advance(scanner);

  if (is_space(scanner->lookahead)) {
    // Fields at the start of the directive's block are its options.
    set_list_kind(scanner, LIST_DIRECTIVE);
    lexer->result_symbol = T_DIRECTIVE_NAME;
    return true;
  }

  return false;
}

static bool parse_substitution_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != '|' || !valid_symbols[T_SUBSTITUTION_MARK]) {
    return false;
  }

  scanner->advance(scanner);

  if (!is_space(scanner->lookahead)) {
    bool ok = parse_inner_inline_markup(scanner, IM_SUBSTITUTION_REFERENCE);
    if (ok
        && lexer->result_symbol == T_SUBSTITUTION_REFERENCE
        && is_space(scanner->lookahead)
        && !is_newline(scanner->lookahead)) {
      lexer->result_symbol = T_SUBSTITUTION_MARK;
      return true;
    }
  }
  return false;
}

static bool parse_literal_block_mark(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  const bool* valid_symbols = scanner->valid_symbols;

  if (scanner->lookahead != ':'
      || !(valid_symbols[T_LITERAL_INDENTED_BLOCK_MARK] || valid_symbols[T_LITERAL_QUOTED_BLOCK_MARK])) {
    return false;
  }

  scanner->advance(scanner);

  if (scanner->lookahead != ':') {
    if (valid_symbols[T_ROLE_NAME_PREFIX] || valid_symbols[T_ROLE_NAME_SUFFIX]) {
      return parse_inner_role(scanner);
    }
    return false;
  }

  // In a run of colons before whitespace, the last two are the mark and the
  // others are text (`a:::` is the text `a:` and the mark, as docutils reads it).
  lexer->mark_end(lexer);
  scanner->advance(scanner);
  if (scanner->lookahead == ':' && valid_symbols[T_TEXT]) {
    while (scanner->lookahead == ':') {
      scanner->advance(scanner);
    }
    if (!is_space(scanner->lookahead)) {
      lexer->mark_end(lexer);
    }
    lexer->result_symbol = T_TEXT;
    return true;
  }

  // `::` inside a word (`"::"`, `a::b`) is text, and markup may start after
  // it (`::`x``): the colon is a delimiter.  Before a name, the second colon
  // may start a role (`::func:`x``).
  if (!is_space(scanner->lookahead) && scanner->lookahead != CHAR_EOF) {
    if (!valid_symbols[T_TEXT]) {
      return false;
    }
    if (!is_alphanumeric(scanner->lookahead)) {
      lexer->mark_end(lexer);
    }
    lexer->result_symbol = T_TEXT;
    return true;
  }

  return parse_innner_literal_block_mark(scanner);
}

/// A `::` (already marked) that does not open a literal block (no blank
/// line or no indented block after it) is ordinary text, as docutils reads it.
static bool literal_mark_as_text(RSTScanner* scanner)
{
  if (!scanner->valid_symbols[T_TEXT]) {
    return false;
  }
  scanner->lexer->result_symbol = T_TEXT;
  return true;
}

static bool parse_innner_literal_block_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (!is_space(scanner->lookahead)
      || !(valid_symbols[T_LITERAL_INDENTED_BLOCK_MARK] || valid_symbols[T_LITERAL_QUOTED_BLOCK_MARK])) {
    return false;
  }

  lexer->mark_end(lexer);

  // Consume all whitespaces.
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    scanner->advance(scanner);
  }

  if (!is_newline(scanner->lookahead)) {
    return parse_text(scanner, false);
  }

  scanner->advance(scanner);

  // Make sure there is blank line
  while (!is_newline(scanner->lookahead)) {
    if (!is_space(scanner->lookahead)) {
      return literal_mark_as_text(scanner);
    }
    scanner->advance(scanner);
  }
  scanner->advance(scanner);

  // Skip all whitespaces and newlines and
  // get the indentation level of the first non-empty line.
  int indent = -1;
  while (scanner->lookahead != CHAR_EOF) {
    int local_indent = get_indent_level(scanner);
    if (!is_newline(scanner->lookahead)) {
      indent = local_indent;
      break;
    }
    scanner->advance(scanner);
  }

  // Literal blocks need to be indented, and quoted literal blocks
  // need to start with an adornment at the same indentation level.
  if (indent > scanner->back(scanner)) {
    scanner->push(scanner, scanner->back(scanner) + 1);
    lexer->result_symbol = T_LITERAL_INDENTED_BLOCK_MARK;
  } else if (indent == scanner->back(scanner) && is_adornment_char(scanner->lookahead)) {
    lexer->result_symbol = T_LITERAL_QUOTED_BLOCK_MARK;
  } else {
    return literal_mark_as_text(scanner);
  }
  if (!valid_symbols[lexer->result_symbol]) {
    return literal_mark_as_text(scanner);
  }
  return true;
}

static bool parse_quoted_literal_block(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (!is_adornment_char(scanner->lookahead) || !valid_symbols[T_QUOTED_LITERAL_BLOCK]) {
    return false;
  }

  int32_t adornment = scanner->lookahead;
  int current_indent = scanner->back(scanner);

  while (true) {
    while (!is_newline(scanner->lookahead)) {
      scanner->advance(scanner);
    }
    lexer->mark_end(lexer);

    scanner->advance(scanner);

    // Check if it's an empty line or if the indentation was broken.
    int indent = get_indent_level(scanner);
    if (indent != current_indent || scanner->lookahead != adornment) {
      break;
    }

    if (scanner->lookahead != adornment) {
      return parse_text(scanner, false);
    }
  }
  lexer->result_symbol = T_QUOTED_LITERAL_BLOCK;
  return true;
}

static bool parse_line_block_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (scanner->lookahead != '|' || !valid_symbols[T_LINE_BLOCK_MARK]) {
    return false;
  }

  scanner->advance(scanner);

  if (is_space(scanner->lookahead)) {
    ListLevel no_list = { LIST_NONE, 0, SEQUENCE_NONE, false, 0 };
    return parse_inner_list_element(scanner, 1, T_LINE_BLOCK_MARK, NULL, no_list);
  }

  // A paragraph that starts with a substitution reference (`|release|`).
  if (scanner->valid_symbols[T_SUBSTITUTION_REFERENCE]) {
    return parse_inner_inline_markup(scanner, IM_SUBSTITUTION_REFERENCE);
  }

  return false;
}

static bool parse_attribution_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (!is_attribution_mark(scanner->lookahead) || !valid_symbols[T_ATTRIBUTION_MARK]) {
    return false;
  }

  int consumed_chars = 0;
  if (scanner->lookahead == '-') {
    while (scanner->lookahead == '-') {
      consumed_chars++;
      scanner->advance(scanner);
    }

    if (consumed_chars == 1 && valid_symbols[T_CHAR_BULLET]) {
      // A block quote that starts with a bullet list.
      ListLevel list = { LIST_BULLET, bullet_index('-'), SEQUENCE_NONE, false, 0 };
      return parse_inner_list_element(scanner, 1, T_CHAR_BULLET, NULL, list);
    }
    if (consumed_chars < 2 || consumed_chars > 3) {
      return false;
    }
  } else {
    scanner->advance(scanner);
    consumed_chars++;
  }

  ListLevel no_list = { LIST_NONE, 0, SEQUENCE_NONE, false, 0 };
  return parse_inner_list_element(scanner, consumed_chars, T_ATTRIBUTION_MARK, NULL, no_list);
}

static bool parse_doctest_block_mark(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != '>' || !valid_symbols[T_DOCTEST_BLOCK_MARK]) {
    return false;
  }

  int consumed_chars = 0;
  while (scanner->lookahead == '>') {
    consumed_chars++;
    scanner->advance(scanner);
  }

  if (consumed_chars == 3 && is_space(scanner->lookahead)) {
    lexer->mark_end(lexer);
    lexer->result_symbol = T_DOCTEST_BLOCK_MARK;
    return true;
  }
  return false;
}

static bool parse_inline_markup(RSTScanner* scanner)
{
  scanner->advance(scanner);
  scanner->lexer->mark_end(scanner->lexer);
  return parse_inline_markup_start(scanner);
}

/// After the first character of a start-string (marked).
static bool parse_inline_markup_start(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  unsigned type = 0;

  if (scanner->previous == '*' && scanner->lookahead == '*' && valid_symbols[T_STRONG]) {
    type = IM_STRONG;
  } else if (scanner->previous == '*' && valid_symbols[T_EMPHASIS]) {
    type = IM_EMPHASIS;
  } else if (scanner->previous == '`' && scanner->lookahead == '`' && valid_symbols[T_LITERAL]) {
    type = IM_LITERAL;
  } else if (scanner->previous == '`' && (valid_symbols[T_INTERPRETED_TEXT] || valid_symbols[T_INTERPRETED_TEXT_PREFIX] || valid_symbols[T_REFERENCE])) {
    type = IM_INTERPRETED_TEXT | IM_INTERPRETED_TEXT_PREFIX | IM_REFERENCE;
  } else if (scanner->previous == '|' && scanner->lookahead != '|' && valid_symbols[T_SUBSTITUTION_REFERENCE]) {
    // `||` starts no substitution reference.
    type = IM_SUBSTITUTION_REFERENCE;
  } else if (scanner->previous == '_' && scanner->lookahead == '`' && valid_symbols[T_INLINE_TARGET]) {
    type = IM_INLINE_TARGET;
  } else if (scanner->previous == '[' && (valid_symbols[T_FOOTNOTE_REFERENCE] || valid_symbols[T_CITATION_REFERENCE])) {
    type = IM_FOOTNOTE_REFERENCE | IM_CITATION_REFERENCE;
  }

  // No markup starts here (`_word_`, `||`): the character and the word after
  // it are text, as no markup starts after those characters either.
  if (type == 0 && scanner->previous != '[' && valid_symbols[T_TEXT]) {
    return parse_text(scanner, true);
  }

  // Skip one char for tokens that start with a double char
  if (type & (IM_STRONG | IM_LITERAL | IM_INLINE_TARGET)) {
    scanner->advance(scanner);
  }

  // The next character can't be a white space
  if (is_space(scanner->lookahead)) {
    if (type & IM_EMPHASIS) {
      ListLevel list = { LIST_BULLET, bullet_index('*'), SEQUENCE_NONE, false, 0 };
      bool ok = parse_inner_list_element(scanner, 1, T_CHAR_BULLET, NULL, list);
      if (ok) {
        return true;
      }
    }
    if (valid_symbols[T_TEXT]) {
      lexer->mark_end(lexer);
      lexer->result_symbol = T_TEXT;
      return true;
    }
    return false;
  }

  return parse_inner_inline_markup(scanner, type);
}

static bool parse_inner_inline_markup(RSTScanner* scanner, unsigned type)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  int consumed_chars = 0;
  bool word_found = false;
  bool is_escaped = false;

  if (type & IM_FOOTNOTE_REFERENCE || type & IM_CITATION_REFERENCE) {
    // A start-string between the brackets is text (`[|]`, `[*]`; see
    // quoted_start_string).
    if (scanner->lookahead != '*' && is_inline_markup_start_char(scanner->lookahead)) {
      if (!valid_symbols[T_TEXT]) {
        return false;
      }
      quoted_start_string(scanner, '[');
      lexer->result_symbol = T_TEXT;
      return true;
    }
    bool auto_symbol = scanner->lookahead == '*';
    int final_type = parse_inner_label_name(scanner);
    if ((final_type == IM_FOOTNOTE_REFERENCE && type & IM_FOOTNOTE_REFERENCE)
        || (final_type == IM_CITATION_REFERENCE && type & IM_CITATION_REFERENCE)) {
      scanner->advance(scanner);
      if (auto_symbol) {
        lexer->mark_end(lexer);
      }
      if (scanner->lookahead == '_') {
        scanner->advance(scanner);
        if (is_space(scanner->lookahead) || is_end_char(scanner->lookahead)) {
          lexer->mark_end(lexer);
          if (final_type == IM_CITATION_REFERENCE) {
            lexer->result_symbol = T_CITATION_REFERENCE;
          } else if (final_type == IM_FOOTNOTE_REFERENCE) {
            lexer->result_symbol = T_FOOTNOTE_REFERENCE;
          }
          return true;
        }
      }
    }
    return parse_text(scanner, false);
  }

  while (scanner->lookahead != CHAR_EOF) {
    // Skip indentation
    if (is_newline(scanner->lookahead)) {
      if (!word_found) {
        word_found = true;
        lexer->mark_end(lexer);
      }
      scanner->advance(scanner);
      int indent = get_indent_level(scanner);
      if (indent != scanner->back(scanner) || is_newline(scanner->lookahead)) {
        break;
      }
    }

    // Skip escaped chars (a backslash in an inline literal is itself)
    if (scanner->lookahead == '\\' && type != IM_LITERAL) {
      is_escaped = true;
      scanner->advance(scanner);
      if (is_newline(scanner->lookahead)) {
        break;
      }
    } else {
      is_escaped = false;
    }

    // Mark the end of the word if a space was found
    if (!word_found && is_space(scanner->lookahead)) {
      word_found = true;
      lexer->mark_end(lexer);
    }

    // Mark the end of the word if a start char was found
    if (!word_found && is_start_char(scanner->lookahead)) {
      word_found = true;
      lexer->mark_end(lexer);
    }

    // Check if it's a terminal character
    if (consumed_chars > 0 && !is_space(scanner->previous) && is_inline_markup_end_char(scanner->lookahead)
        // Literal is the only inline markup that doesn't care if the previous
        // char is '\'
        && (!is_escaped || (type & IM_LITERAL))) {
      scanner->advance(scanner);

      bool is_valid = true;
      bool advance = false;

      if ((type & IM_STRONG) && scanner->previous == '*' && scanner->lookahead == '*') {
        lexer->result_symbol = T_STRONG;
        while (scanner->lookahead == '*') {
          scanner->advance(scanner);
          consumed_chars++;
        }
      } else if ((type & IM_EMPHASIS) && scanner->previous == '*') {
        lexer->result_symbol = T_EMPHASIS;
      } else if ((type & IM_LITERAL) && scanner->previous == '`' && scanner->lookahead == '`') {
        lexer->result_symbol = T_LITERAL;
        while (scanner->lookahead == '`') {
          scanner->advance(scanner);
          consumed_chars++;
        }
      } else if ((type & IM_INLINE_TARGET) && scanner->previous == '`') {
        lexer->result_symbol = T_INLINE_TARGET;
      } else if ((type & IM_REFERENCE) && scanner->previous == '`' && scanner->lookahead == '_') {
        lexer->result_symbol = T_REFERENCE;

        // Check for annonymous references
        scanner->advance(scanner);
        consumed_chars++;
        if (scanner->lookahead == '_') {
          advance = true;
        }
      } else if ((type & IM_INTERPRETED_TEXT || type & IM_INTERPRETED_TEXT_PREFIX) && scanner->previous == '`') {
        if (scanner->lookahead == ':' && type & IM_INTERPRETED_TEXT_PREFIX && valid_symbols[T_INTERPRETED_TEXT_PREFIX]) {
          lexer->mark_end(lexer);
          scanner->advance(scanner);
          bool ok = parse_role_name(scanner);
          if (ok) {
            lexer->result_symbol = T_INTERPRETED_TEXT_PREFIX;
            return true;
          }
          if (valid_symbols[T_INTERPRETED_TEXT]) {
            lexer->result_symbol = T_INTERPRETED_TEXT;
            return true;
          }
          is_valid = false;
        } else {
          lexer->result_symbol = T_INTERPRETED_TEXT;
        }
      } else if ((type & IM_SUBSTITUTION_REFERENCE) && scanner->previous == '|') {
        lexer->result_symbol = T_SUBSTITUTION_REFERENCE;
        // Substitution references can end with '__'.
        if (scanner->lookahead == '_') {
          scanner->advance(scanner);
          if (scanner->lookahead == '_') {
            advance = true;
          }
        }
      } else {
        is_valid = false;
      }

      if (advance) {
        scanner->advance(scanner);
        consumed_chars++;
      }

      // The next char should be a whitespace or an end char
      if (is_valid && (is_space(scanner->lookahead) || is_end_char(scanner->lookahead))) {
        lexer->mark_end(lexer);
        return true;
      }
    } else {
      scanner->advance(scanner);
    }

    consumed_chars++;
  }

  if (!word_found && is_newline(scanner->lookahead)) {
    return parse_text(scanner, true);
  }
  return parse_text(scanner, false);
}

static bool parse_reference(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (is_space(scanner->lookahead) || is_internal_reference_char(scanner->lookahead) || !valid_symbols[T_REFERENCE]) {
    return false;
  }
  scanner->advance(scanner);
  return parse_inner_reference(scanner);
}

/// A character of an email address (docutils `emailc`, without the inline
/// markup characters `` ` ``, `|`, `*`, `{` and `}`).
static bool is_email_char(int32_t c)
{
  switch (c) {
    case '-':
    case '_':
    case '!':
    case '~':
    case '\'':
    case '/':
    case '#':
    case '?':
    case '^':
    case '&':
    case '=':
    case '+':
    case '$':
    case '%':
      return true;
    default:
      return is_alphanumeric(c);
  }
}

/// After the `@` of an email address: its host (docutils `email_pattern`,
/// ``emailc+(\.emailc*)*`` then a letter, a digit or one of `_~/=+`).
static bool parse_email_host(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  bool valid = false;
  if (!is_email_char(scanner->lookahead)) {
    return false;
  }
  // At least two characters: one or more, then the final one, which is
  // followed by the end of the inline markup (`a@bc.d@` is the address `a@bc`).
  int length = 0;
  while (is_email_char(scanner->lookahead) || scanner->lookahead == '.') {
    int32_t c = scanner->lookahead;
    scanner->advance(scanner);
    length++;
    if (length >= 2 && (is_alphanumeric(c) || c == '_' || c == '~' || c == '/' || c == '=' || c == '+')
        && (is_space(scanner->lookahead) || is_end_char(scanner->lookahead))) {
      lexer->mark_end(lexer);
      valid = true;
    }
  }
  if (valid) {
    lexer->result_symbol = T_STANDALONE_HYPERLINK;
  }
  return valid;
}

static bool parse_inner_reference(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  const bool* valid_symbols = scanner->valid_symbols;

  bool internal_symbol = is_internal_reference_char(scanner->previous);
  bool is_word = false;
  // The word so far ends at a `:` (see role_after_word).
  bool word_ends_at_colon = false;
  // The word so far is the name of an email address (docutils
  // ``emailc+(\.emailc+)*``).
  bool email_name = is_email_char(scanner->previous) || scanner->previous == '.';
  // The word so far is a reference name: word characters, and single
  // `-._+:` between them (docutils `simplename`; `` x`y`_ `` is text).
  bool simple_name = is_name_char(scanner->previous) || is_internal_reference_char(scanner->previous);
  while ((!is_space(scanner->lookahead) && !is_end_char(scanner->lookahead)) || is_internal_reference_char(scanner->lookahead)) {
    if (scanner->lookahead == '@' && email_name && scanner->previous != '.'
        && valid_symbols[T_STANDALONE_HYPERLINK] && !scanner->after_unknown_uri) {
      scanner->advance(scanner);
      if (parse_email_host(scanner)) {
        return true;
      }
      return parse_text(scanner, !is_word);
    }
    email_name = email_name
        && (is_email_char(scanner->lookahead) || (scanner->lookahead == '.' && scanner->previous != '.'));
    simple_name = simple_name
        && (is_name_char(scanner->lookahead) || is_internal_reference_char(scanner->lookahead));
    // Mark the end of the worl?d.
    if (is_start_char(scanner->lookahead) && !is_word) {
      is_word = true;
      word_ends_at_colon = scanner->lookahead == ':';
      if (scanner->lookahead == '[') {
        // A `[` after a word starts no footnote or citation reference
        // (`pg[pgp]_`): it is text, and markup may start after it.
        scanner->advance(scanner);
        lexer->mark_end(lexer);
        internal_symbol = false;
        simple_name = false;
        email_name = false;
        continue;
      }
      lexer->mark_end(lexer);
    }
    // A role name after a word character (`word:ref:`) is text.
    if (scanner->lookahead == '`' && scanner->previous == ':' && word_ends_at_colon
        && valid_symbols[T_TEXT]) {
      lexer->mark_end(lexer);
      lexer->result_symbol = T_TEXT;
      return true;
    }
    if (is_internal_reference_char(scanner->lookahead)) {
      if (internal_symbol) {
        // A role after `.` or `+` (`x.:ref:`, no delimiters) is text.
        if (scanner->lookahead == ':' && (scanner->previous == '.' || scanner->previous == '+')
            && valid_symbols[T_TEXT]) {
          role_after_word(scanner);
          lexer->result_symbol = T_TEXT;
          return true;
        }
        break;
      }
      internal_symbol = true;
    } else {
      internal_symbol = false;
    }
    scanner->advance(scanner);
  }

  // Only an anonymous reference can contain
  // and end with two consecutive '_'.
  if (scanner->lookahead == '_' && scanner->previous == '_') {
    scanner->advance(scanner);
  }

  if (scanner->previous == '_' && simple_name && (is_space(scanner->lookahead) || is_end_char(scanner->lookahead))) {
    lexer->mark_end(lexer);
    lexer->result_symbol = T_REFERENCE;
    return true;
  }

  return parse_text(scanner, !is_word);
}

static bool parse_standalone_hyperlink(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;

  if (!is_abc(scanner->lookahead) || !valid_symbols[T_STANDALONE_HYPERLINK]) {
    return false;
  }
  scanner->advance(scanner);
  return parse_inner_standalone_hyperlink(scanner);
}

/// After `scheme:` of a scheme docutils does not know (`haproxy:tcp:8765`,
/// marked before the colon): docutils takes the URI for one and leaves it as
/// text, so what looks like a URI or an email address in it is text too.  A
/// reference name with a colon (`a:b_`) is still a reference: docutils looks
/// for inline markup before URIs.
static bool parse_unknown_scheme_uri(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  // The word so far ends a reference name; it is one so far.
  bool name_end = false;
  bool simple_name = true;
  // 0 in the path, 1 in the query, 2 in the fragment.
  int part = 0;
  while (true) {
    int32_t c = scanner->lookahead;
    if (c == '?' && part < 1) {
      part = 1;
    } else if (c == '#' && part < 2) {
      part = 2;
    } else if (c == '\\') {
      scanner->advance(scanner);
      if (is_space(scanner->lookahead)) {
        break;
      }
      c = scanner->lookahead;
      simple_name = false;
    } else if (!is_uri_char(c)) {
      break;
    }
    bool after_name = simple_name && name_end;
    if (is_internal_reference_char(c)) {
      simple_name = simple_name && name_end;
      name_end = false;
    } else {
      simple_name = simple_name && is_name_char(c);
      name_end = true;
    }
    scanner->advance(scanner);
    if (c == '_' && after_name && scanner->valid_symbols[T_REFERENCE]) {
      if (scanner->lookahead == '_') {
        scanner->advance(scanner);
      }
      if (is_space(scanner->lookahead) || is_end_char(scanner->lookahead)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = T_REFERENCE;
        return true;
      }
    }
    if ((is_uri_last_char(c) || scanner->lookahead == '>')
        && (is_space(scanner->lookahead) || is_end_char(scanner->lookahead) || scanner->lookahead == '|')) {
      lexer->mark_end(lexer);
      // docutils then leaves the rest of the text up to the next inline
      // markup as text, with the URIs in it (`TX:GPIO27 and RX:GPIO26`).
      scanner->after_unknown_uri = true;
    }
  }
  lexer->result_symbol = T_TEXT;
  return true;
}

static bool parse_inner_standalone_hyperlink(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;

  const unsigned MAX_SCHEMA_LEN = 20;
  char* schema = malloc(sizeof(char) * MAX_SCHEMA_LEN);
  unsigned consumed_chars = 0;

  // TODO: cast this more safely
  schema[consumed_chars++] = (char)scanner->previous;
  while (consumed_chars < MAX_SCHEMA_LEN) {
    if (!is_alphanumeric(scanner->lookahead)) {
      break;
    }
    // TODO: cast this more safely
    schema[consumed_chars++] = (char)scanner->lookahead;
    scanner->advance(scanner);
  }

  bool is_word = false;
  if (is_start_char(scanner->lookahead)) {
    lexer->mark_end(lexer);
  }

  bool is_valid = false;
  if (scanner->lookahead == ':') {
    is_valid = is_known_schema(schema, consumed_chars);
  }

  // Clean up
  free(schema);
  schema = NULL;

  // A URI after one of an unknown scheme is text (see parse_unknown_scheme_uri).
  if (scanner->lookahead == ':' && is_valid && scanner->after_unknown_uri && scanner->valid_symbols[T_TEXT]) {
    scanner->advance(scanner);
    if (is_alphanumeric(scanner->lookahead) || scanner->lookahead == '/') {
      return parse_unknown_scheme_uri(scanner);
    }
    lexer->result_symbol = T_TEXT;
    return true;
  }

  // An email address.
  if (scanner->lookahead == '@' && !scanner->after_unknown_uri) {
    scanner->advance(scanner);
    if (parse_email_host(scanner)) {
      return true;
    }
    return parse_text(scanner, !is_word);
  }

  if (!is_valid) {
    // A colon after a scheme docutils does not know (marked before it), and
    // URI characters, but no inline markup (`a:*b*`) and no second colon
    // (`a::b_` holds the reference `b_`).
    if (scanner->lookahead == ':' && scanner->valid_symbols[T_TEXT]) {
      scanner->advance(scanner);
      if (is_uri_char(scanner->lookahead) && scanner->lookahead != '*' && scanner->lookahead != '['
          && scanner->lookahead != ':') {
        return parse_unknown_scheme_uri(scanner);
      }
      lexer->result_symbol = T_TEXT;
      return true;
    }
    if ((!is_space(scanner->lookahead) && !is_end_char(scanner->lookahead)) || is_internal_reference_char(scanner->lookahead)) {
      return parse_inner_reference(scanner);
    }

    return parse_text(scanner, !is_word);
  }

  // Without a URI after the scheme, the word is text up to its colon, and
  // a `::` after it stays a literal block mark (`file::`).
  lexer->mark_end(lexer);
  scanner->advance(scanner);

  if (scanner->lookahead == '/') {
    scanner->advance(scanner);
  } else if (!is_alphanumeric(scanner->lookahead)) {
    return parse_text(scanner, false);
  }

  // docutils: ``(//?)?uric*uri_end(\?uric*uri_end)?(\#uric*uri_end)?``.
  // The URI ends at its last character that may end it and that is followed
  // by whitespace, a delimiter or a closer (`http://a.org/b.`), or by the
  // `|` of a substitution reference (`http://a.org/|x|/b`): docutils looks
  // for URIs in the text between inline markup.
  bool found = false;
  // 0 in the path, 1 in the query, 2 in the fragment.
  int part = 0;
  while (true) {
    int32_t c = scanner->lookahead;
    if (c == '?' && part < 1) {
      part = 1;
    } else if (c == '#' && part < 2) {
      part = 2;
    } else if (c == '\\') {
      // A backslash escapes the character after it.
      scanner->advance(scanner);
      if (is_space(scanner->lookahead)) {
        break;
      }
      c = scanner->lookahead;
    } else if (!is_uri_char(c)) {
      break;
    }
    scanner->advance(scanner);
    if ((is_uri_last_char(c) || scanner->lookahead == '>')
        && (is_space(scanner->lookahead) || is_end_char(scanner->lookahead) || scanner->lookahead == '|')) {
      lexer->mark_end(lexer);
      found = true;
    }
  }

  if (found) {
    lexer->result_symbol = T_STANDALONE_HYPERLINK;
    return true;
  }

  return parse_text(scanner, false);
}

static bool parse_role(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (scanner->lookahead != ':'
      || (!valid_symbols[T_ROLE_NAME_SUFFIX] && !valid_symbols[T_ROLE_NAME_PREFIX])) {
    return false;
  }

  scanner->advance(scanner);

  // Mark the end of the word before going deeper.
  lexer->mark_end(lexer);

  if (is_space(scanner->lookahead) && valid_symbols[T_FIELD_MARK_END]) {
    // Consume all whitespaces.
    get_indent_level(scanner);
    lexer->mark_end(lexer);
    push_field_body(scanner);
    lexer->result_symbol = T_FIELD_MARK_END;
    return true;
  }

  bool ok = parse_inner_role(scanner);
  if (ok) {
    return true;
  }

  return parse_text(scanner, false);
}

static bool parse_inner_role(RSTScanner* scanner)
{
  const bool* valid_symbols = scanner->valid_symbols;
  TSLexer* lexer = scanner->lexer;

  if (!valid_symbols[T_ROLE_NAME_SUFFIX] && !valid_symbols[T_ROLE_NAME_PREFIX]) {
    return false;
  }
  if (!is_alphanumeric(scanner->lookahead)) {
    // A role name is alphanumeric; a field name may hold any character
    // (`:作者: ...`). The field mark is the `:` before it.
    if (is_space(scanner->lookahead) || !valid_symbols[T_FIELD_MARK]) {
      return false;
    }
    lexer->mark_end(lexer);
    return parse_inner_field_mark(scanner);
  }
  // Mark the end at the previous character (`:`),
  // so that the role name is not included in the T_FIELD_MARK token.
  lexer->mark_end(lexer);
  bool ok = parse_role_name(scanner);
  if (ok) {
    if (scanner->lookahead == '`' && valid_symbols[T_ROLE_NAME_PREFIX]) {
      lexer->mark_end(lexer);
      if (interpreted_text_follows(scanner)) {
        lexer->result_symbol = T_ROLE_NAME_PREFIX;
        return true;
      }
      // Without interpreted text after it, the role is text.
      if (valid_symbols[T_TEXT]) {
        lexer->result_symbol = T_TEXT;
        return true;
      }
      return false;
    }

    if (is_space(scanner->lookahead) && valid_symbols[T_FIELD_MARK]) {
      return field_mark(scanner);
    }

    if ((is_space(scanner->lookahead) || is_end_char(scanner->lookahead))
        && valid_symbols[T_ROLE_NAME_SUFFIX]) {
      lexer->mark_end(lexer);
      lexer->result_symbol = T_ROLE_NAME_SUFFIX;
      return true;
    }
  }
  if (valid_symbols[T_FIELD_MARK]) {
    ok = parse_inner_field_mark(scanner);
    if (ok) {
      return true;
    }
  }
  return false;
}

/// The scanner is at the backquote after a role (`:role:`): true when
/// interpreted text follows (docutils: the start-string is followed by
/// neither whitespace nor another backquote, and an end-string closes it in
/// the same paragraph, as in `parse_inner_inline_markup`).  Only looks ahead.
static bool interpreted_text_follows(RSTScanner* scanner)
{
  scanner->advance(scanner);
  if (is_space(scanner->lookahead) || scanner->lookahead == '`') {
    return false;
  }
  int consumed_chars = 0;
  bool is_escaped = false;
  while (scanner->lookahead != CHAR_EOF) {
    if (is_newline(scanner->lookahead)) {
      scanner->advance(scanner);
      int indent = get_indent_level(scanner);
      if (indent != scanner->back(scanner) || is_newline(scanner->lookahead)) {
        return false;
      }
    }
    if (scanner->lookahead == '\\') {
      is_escaped = true;
      scanner->advance(scanner);
      if (is_newline(scanner->lookahead)) {
        return false;
      }
    } else {
      is_escaped = false;
    }
    if (consumed_chars > 0 && !is_space(scanner->previous) && scanner->lookahead == '`' && !is_escaped) {
      // An end-string is followed by whitespace or an end char; when this
      // backquote is not one, a later one may be (`a``: ends at the second).
      scanner->advance(scanner);
      if (is_space(scanner->lookahead) || is_end_char(scanner->lookahead)) {
        return true;
      }
    } else {
      scanner->advance(scanner);
    }
    consumed_chars++;
  }
  return false;
}

/// The scanner is at a `:` right after a word character, where the token end
/// is marked: docutils starts no role there (a role comes after whitespace,
/// an opener or a delimiter: `a,:gh:`1``).  A role name after it is text
/// too, and the interpreted text after that has no role.
static void role_after_word(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  scanner->advance(scanner);
  if (parse_role_name(scanner) && scanner->lookahead == '`') {
    lexer->mark_end(lexer);
  }
}

/// This function assumes the previous token was `:` and it's already consumed.
static bool parse_role_name(RSTScanner* scanner)
{
  if (!is_alphanumeric(scanner->lookahead)) {
    return false;
  }

  bool internal_symbol = true;
  while (is_alphanumeric(scanner->lookahead) || is_internal_reference_char(scanner->lookahead)) {
    if (is_internal_reference_char(scanner->lookahead)) {
      if (internal_symbol) {
        return false;
      }
      internal_symbol = true;
    } else {
      internal_symbol = false;
    }
    scanner->advance(scanner);
  }

  if (scanner->previous == ':') {
    return true;
  }

  return false;
}

/// A start-string of inline markup between an opener and its matching closer
/// (`'*'`, `(**)`, `"``"`) starts no markup: its text is marked after the
/// opener, as docutils reads "quoted" start-strings.
static void quoted_start_string(RSTScanner* scanner, int32_t opener)
{
  TSLexer* lexer = scanner->lexer;
  int32_t start = scanner->lookahead;
  if (start != '*' && start != '`' && start != '_' && start != '|') {
    return;
  }
  scanner->advance(scanner);
  if (start == '_') {
    // Only `_` + backquote starts an inline target.
    if (scanner->lookahead != '`') {
      return;
    }
    scanner->advance(scanner);
  } else if ((start == '*' || start == '`') && scanner->lookahead == start) {
    scanner->advance(scanner);
  }
  if (is_matching_pair(opener, scanner->lookahead)) {
    scanner->advance(scanner);
    lexer->mark_end(lexer);
  }
}

/// Parse normal text.
///
/// Text nodes are separated by white spaces or a start char like `(`
static bool parse_text(RSTScanner* scanner, bool mark_end)
{
  TSLexer* lexer = scanner->lexer;
  const bool* valid_symbols = scanner->valid_symbols;
  if (!valid_symbols[T_TEXT]) {
    return false;
  }

  if (is_start_char(scanner->lookahead) && scanner->lookahead != '\\') {
    int32_t opener = scanner->lookahead;
    scanner->advance(scanner);
    if (mark_end) {
      lexer->mark_end(lexer);
      quoted_start_string(scanner, opener);
      lexer->result_symbol = T_TEXT;
      return true;
    }
  } else {
    int consumed_chars = 0;
    while (!is_space(scanner->lookahead)) {
      if (scanner->lookahead == '\\') {
        // A backslash escapes the character after it: both are text, and
        // that character starts no markup (``\*not emphasis*``).  Escaped
        // whitespace, or an escaped opener or delimiter, may still come
        // before markup (``\ |name|``, ``\[*x*]``).
        scanner->advance(scanner);
        if (is_space(scanner->lookahead)) {
          break;
        }
        int32_t escaped = scanner->lookahead;
        scanner->advance(scanner);
        consumed_chars += 2;
        if (is_start_char(escaped)) {
          break;
        }
        continue;
      }
      if (is_start_char(scanner->lookahead)) {
        if (scanner->lookahead == ':' && consumed_chars > 0 && mark_end) {
          lexer->mark_end(lexer);
          role_after_word(scanner);
          lexer->result_symbol = T_TEXT;
          return true;
        }
        if (scanner->lookahead == '[' && consumed_chars > 0 && mark_end) {
          // A `[` after a word starts no footnote or citation reference.
          scanner->advance(scanner);
          lexer->mark_end(lexer);
          quoted_start_string(scanner, '[');
          lexer->result_symbol = T_TEXT;
          return true;
        }
        break;
      }
      scanner->advance(scanner);
      consumed_chars++;
    }
  }

  if (mark_end) {
    lexer->mark_end(lexer);
  }
  lexer->result_symbol = T_TEXT;
  return true;
}

// Tables
// ======
//
// A table is one opaque token, from its first border to its last.

/// Width of the indentation at the start of a line (tabs go to the next
/// tab stop, as in parse_indent), consuming it.
static int table_line_indent(RSTScanner* scanner)
{
  int indent = 0;
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    indent = scanner->lookahead == CHAR_TAB ? next_tab_stop(indent) : indent + 1;
    scanner->advance(scanner);
  }
  return indent;
}

/// Consumes the rest of the line; true when it holds only `chars` and blanks
/// (and, when `last` is not 0, its last non-blank character is `last`).
static bool table_line_only(RSTScanner* scanner, const char* chars, int32_t last)
{
  bool ok = true;
  int32_t last_seen = 0;
  while (!is_newline(scanner->lookahead) && scanner->lookahead != CHAR_EOF) {
    int32_t c = scanner->lookahead;
    if (!is_space(c)) {
      if (c > 127 || strchr(chars, (int)c) == NULL) {
        ok = false;
      }
      last_seen = c;
    }
    scanner->advance(scanner);
  }
  return ok && (last == 0 || last_seen == last);
}

/// Skips the line break at the end of a line; false at the end of input.
static bool table_next_line(RSTScanner* scanner)
{
  if (scanner->lookahead == CHAR_EOF) {
    return false;
  }
  scanner->advance(scanner);
  return scanner->lookahead != CHAR_EOF;
}

/// A simple table (`=====  =====` borders).  The scanner sits on the `=` of
/// the second column of the top border; the first column and the blanks are
/// consumed and the token start is the start of the border.  The table runs
/// to the first border that is followed by a blank line (or the end of the
/// block).  False when the top border is not a border; nothing is marked.
static bool parse_simple_table(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  int table_indent = scanner->back(scanner);

  if (!table_line_only(scanner, "=", 0)) {
    return false;
  }
  lexer->mark_end(lexer);
  int borders = 1;
  bool last_was_border = true;

  while (table_next_line(scanner)) {
    int indent = table_line_indent(scanner);
    if (is_newline(scanner->lookahead) || scanner->lookahead == CHAR_EOF) {
      if (last_was_border && borders >= 2) {
        break;
      }
      last_was_border = false;
      continue;
    }
    if (indent < table_indent) {
      break;
    }
    bool starts_border = indent == table_indent && scanner->lookahead == '=';
    bool border = table_line_only(scanner, "=", 0) && starts_border;
    if (border) {
      borders++;
      lexer->mark_end(lexer);
    }
    last_was_border = border;
  }

  lexer->result_symbol = T_TABLE;
  return true;
}

/// A grid table (`+----+----+` borders, `|` rows).  The scanner sits after
/// the leading `+` of the top border.  The table runs to the last full border
/// of the consecutive `+`/`|` lines at its indentation.  False when the top
/// border is not a border; nothing is marked.
static bool parse_grid_table(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  int table_indent = scanner->back(scanner);

  if (!table_line_only(scanner, "+-=", '+')) {
    return false;
  }
  lexer->mark_end(lexer);

  while (table_next_line(scanner)) {
    int indent = table_line_indent(scanner);
    if (indent != table_indent) {
      break;
    }
    if (scanner->lookahead == '+') {
      // A full border may end the table; a partial one (a row spanning
      // cells) or a malformed row starting with `+` does not.
      if (table_line_only(scanner, "+-=", '+')) {
        lexer->mark_end(lexer);
      }
    } else if (scanner->lookahead == '|') {
      while (!is_newline(scanner->lookahead) && scanner->lookahead != CHAR_EOF) {
        scanner->advance(scanner);
      }
    } else {
      break;
    }
  }

  lexer->result_symbol = T_TABLE;
  return true;
}

/// A `=` at the start of a body element where no section adornment or
/// transition can start: a simple table, or else text.
static bool parse_simple_table_start(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  while (scanner->lookahead == '=') {
    scanner->advance(scanner);
  }
  lexer->mark_end(lexer);
  bool blanks = false;
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    blanks = true;
    scanner->advance(scanner);
  }
  if (blanks && scanner->lookahead == '=' && parse_simple_table(scanner)) {
    return true;
  }
  return parse_text(scanner, false);
}

#define CLASSIFIER_LINE_MAX 1024

/// ` : ` after a definition-list term, before a classifier.  The scanner sits
/// on the blank before the colon.  Only a line followed by a line indented
/// past the current block (the definition) is a term; on any other line the
/// colon is ordinary text, so nothing is emitted.
static bool parse_classifier_mark(RSTScanner* scanner)
{
  TSLexer* lexer = scanner->lexer;
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    scanner->advance(scanner);
  }
  if (scanner->lookahead != ':') {
    return false;
  }
  scanner->advance(scanner);
  if (!is_space(scanner->lookahead) || is_newline(scanner->lookahead)) {
    return false;
  }
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    scanner->advance(scanner);
  }
  if (is_newline(scanner->lookahead) || scanner->lookahead == CHAR_EOF) {
    return false;
  }
  lexer->mark_end(lexer);

  // A term is one short line; giving up on very long lines keeps a line
  // with many ` : ` linear to scan.
  int length = 0;
  while (!is_newline(scanner->lookahead) && scanner->lookahead != CHAR_EOF) {
    if (++length > CLASSIFIER_LINE_MAX) {
      return false;
    }
    scanner->advance(scanner);
  }
  if (scanner->lookahead == CHAR_EOF) {
    return false;
  }
  scanner->advance(scanner);
  int indent = 0;
  while (is_space(scanner->lookahead) && !is_newline(scanner->lookahead)) {
    indent = scanner->lookahead == CHAR_TAB ? next_tab_stop(indent) : indent + 1;
    scanner->advance(scanner);
  }
  if (is_newline(scanner->lookahead) || scanner->lookahead == CHAR_EOF || indent <= scanner->back(scanner)) {
    return false;
  }
  lexer->result_symbol = T_CLASSIFIER_MARK;
  return true;
}
