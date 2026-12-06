[(double_quote_string) (single_quote_string)] @string
(escape_sequence) @string.escape

(comment) @comment

[(integer) (float)] @number

[
  "&&"
  "||"
  "|"
  "&|"
  "2>|"
  "&"
  ".."
  (direction)
  (stream_redirect)
] @operator

(variable_expansion) @constant

(command_substitution "$" @punctuation.special)
(command_substitution ["(" ")"] @punctuation.bracket)
(list_element_access  ["[" "]"] @punctuation.bracket)
(brace_expansion      ["{" "}"] @punctuation.bracket)
(begin_statement      ["{" "}"] @punctuation.bracket)

"," @punctuation.delimiter

(function_definition name: [(word) (concatenation)] @function)
(command name: (word) @function)

; match operators of test and [ commands, after the pattern above: the highlighter
; (tree-sitter-highlight >= 0.23) keeps the last pattern that captures a node and drops
; the earlier matches with all their captures. Every match below captures the command
; name, so one operator per command is highlighted (the last one)
; match operators of test command
(command
  name: (word) @function (#match? @function "^test$")
  argument: (word) @operator (#match? @operator "^(!?=|-[a-zA-Z]+)$"))

; match operators of [ command
(command
  name: (word) @punctuation.bracket (#match? @punctuation.bracket "^\\[$")
  argument: (word) @operator (#match? @operator "^(!?=|-[a-zA-Z]+)$"))

[
 "switch"
 "case"
 "in"
 "begin"
 "function"
 "if"
 "else"
 "end"
 "while"
 "for"
 "not"
 "!"
 "and"
 "or"
 "return"
 (break)
 (continue)
] @keyword
