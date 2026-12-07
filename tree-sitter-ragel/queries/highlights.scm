[
  "machine"
  "action"
  "alphtype"
  "getkey"
  "access"
  "variable"
  "write"
  "prepush"
  "postpop"
  "export"
  "when"
  "inwhen"
  "outwhen"
  "to"
  "from"
  "eof"
  "err"
  "lerr"
  "fhold"
  "fexec"
  "fgoto"
  "fnext"
  "fcall"
  "fret"
  "fbreak"
  "fentry"
] @keyword

(builtin_value) @variable.builtin

[
  "%%{"
  "}%%"
  "%%"
] @punctuation.special

[
  "include"
  "import"
] @include

[
  "="
  ":="
  ","
  "|"
  "&"
  "-"
  "--"
  "."
  ":>"
  ":>>"
  "<:"
  "->"
  "=>"
  ".."
  "!"
  "^"
] @operator

(action_embedding operator: _ @operator)
(priority_embedding operator: _ @operator)
(condition_embedding operator: _ @operator)

[
  "*"
  "**"
  "?"
  "+"
] @repeat

[
  ":"
  ";"
] @punctuation.delimiter

[
  "{"
  "}"
  "("
  ")"
  "/"
  "["
  "]"
  "|*"
] @punctuation.bracket

(scanner ["*" "|"] @punctuation.bracket)
(state_ref "::" @punctuation.delimiter)

(limits ["{" "}"] @repeat)
(limits "," @punctuation.delimiter)

;;
;; Named words
;; ===========
(label
  (word) @label)

(machine_decl
  name: (word) @type)

(machine_def
  name: (word) @type)

(machine_inst
  name: (word) @type)

(include_spec
  machine: (word) @type)

(action_spec
  name: (word) @function)

[
  (action_embedding action: (word) @function)
  (condition_embedding action: (word) @function)
  (scanner_rule action: (word) @function)
]

(write_statement
  command: (word) @function.builtin)

(state_ref (word) @label)

;;
;; Literals
;; ========
[
  (uint)
  (hex)
] @number

(literal) @character

(string) @string

(regex) @string.regex

[
  (ctrl_code)
  (quote)
  (escape)
] @string.escape

;;
;; Built-ins
;; =========
(any) @constant.macro

((word) @constant.builtin
 (#any-of? @constant.builtin
    "any"
    "ascii"
    "extend"
    "alpha"
    "digit"
    "alnum"
    "lower"
    "upper"
    "cntrl"
    "graph"
    "print"
    "punct"
    "space"
    "xdigit"
    "null"
    "zlen"
    "empty"))

(comment) @comment
