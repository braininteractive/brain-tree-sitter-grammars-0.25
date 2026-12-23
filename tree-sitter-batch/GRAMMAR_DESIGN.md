# Syntax tree reference

This grammar parses Windows batch source for static analysis. It preserves
source spelling and byte ranges without executing commands or expanding
variables. [src/node-types.json](src/node-types.json) defines the available
nodes, fields, and their cardinality.

## Commands and control flow

`program` contains statements, labels, and comments. Ordinary commands have a
`command_name` and repeated `argument` and `redirect` fields. Adjacent text,
quotes, escapes, and expansions form one word. Whitespace separates words.

Keywords are case-insensitive and use named `keyword` nodes. Longer names such
as `setlocal` remain commands. Internal-command delimiters permit forms such
as `goto:eof` and `set/a`. Explicit paths and dotted names such as `if.exe`
remain command names.

The command operators bind in this order, from lowest to highest:

| Operator | Node | Fields |
| --- | --- | --- |
| `&` | `seq_list` | `left`, optional `right` |
| `\|\|` | `or_list` | `left`, `right` |
| `&&` | `and_list` | `left`, `right` |
| `\|` | `pipeline` | `left`, `right` |

Binary nodes are left-associative. `quiet_statement` wraps the complete
statement after `@`, including its operators. Repeated prefixes nest.

A `(` starts a `block` where a command is expected. In argument text it is
literal. Within a block, an unquoted, unescaped `)` closes the block, even if
an earlier argument contains a literal `(`. It does so in every command, also
after a redirection: `(goto x >nul) else (goto y)`. Outside a block, `)` can be
text. Blocks can have leading and trailing redirections.

### Command names

A `command_name` that is one plain word is a leaf. The name of a program can
hold signs and still be one word, as in `run.cmd`, `C:\x\y.cmd`, and
`tools/run`. In any other name each part is a child, in source order. A plain
part is a `text` node beside the `string`, `escape_sequence`, and expansion
nodes. A parenthesis in a name is a `text` node of its own.

| Source | Children of `command_name` |
| --- | --- |
| `tool%x%` | `text`, `variable` |
| `bin\run_%1.exe` | `text`, `parameter`, `text` |
| `"a b"\c` | `string`, `text` |

CMD ends the name of an internal command at a sign as well as at a blank. The
signs are `.`, `:`, `/`, `\`, `+`, `(`, `[`, and `]`.

- ECHO skips the sign and prints the rest. The sign is an anonymous node between
  the name and the arguments. `echo.` has no argument, and `echo:usage` has the
  argument `usage`. A digit right after the sign is text, so `echo.2>out` prints
  `2` and redirects stdout. After `(` it is a handle, because CMD ends a word
  there: `echo(2>out`. `echo/?` asks for the help of ECHO, so `/?` is its
  argument.
- After any other internal command the sign starts the first argument. `cd..`
  has the argument `..`, and `dir/w` has the argument `/w`.
- A backslash ends the name of ECHO and of the commands that take a path: `cd`,
  `chdir`, `copy`, `del`, `dir`, `erase`, `md`, `mkdir`, `mklink`, `move`,
  `pushd`, `rd`, `ren`, `rename`, `rmdir`, and `type`. After any other name it
  belongs to a path, so `start\run.cmd` is the name of a program.
- The name of an internal command with the extension `.exe`, `.com`, `.bat`, or
  `.cmd` is the name of a program, such as `echo.exe` and `time.exe/t`. An
  expansion or an escape can follow it, as in `echo.exe%x%`.
- GOTO, CALL, and SET have statements of their own. A sign ends their keyword
  too: `goto:eof`, `set/a`, `call.\x.cmd`.

The standard separators `,`, `;`, and `=` end every command name. They stay the
first characters of the argument that follows, also after ECHO.

### IF

`if_statement` has a `condition`, a `consequence`, and an optional `alternative`.
The condition is a `comparison` or `unary_condition`. `/I`, `NOT`, unary
condition keywords, and textual comparison operators require complete tokens.

Each branch includes the command-operator expression that follows it. Both
commands in `if 1==1 echo a & echo b` belong to the consequence. ELSE follows a
completed block on the same physical line, including a block at the end of an
operator expression. ELSE inside an ordinary command tail remains text.

An operand attached to `==` retains further equals signs: the right operand
of `if a===b=c echo yes` is `=b=c`. With a separator after `==`, standard token
separators are skipped instead.

### FOR

`for_statement` has a `variable` field containing a `loop_variable_declaration`,
an optional `option`, an optional `set`, and a `body`. The body includes its
following command-operator expression.

The grammar uses batch declarations such as `%%a`. A variable name is one
character: a letter, a digit, or punctuation such as `*`, `~`, `#`, `$`, `@`, and
`_`. A blank, an operator, a parenthesis, a quote of any kind, and `%` `,` `;`
`=` `^` `:` `/` `\` `!` `[` `]` are not names. Before one of these `%%` is a
`percent_literal`: `%%ROOT%%\bin` ends in a `percent_literal` and the text
`\bin`, and `%%!counter!` is a `percent_literal` and a `delayed_variable`.

Right after FOR there is nothing else to read, so a declaration also takes `:`,
`/`, `\`, `!`, `[`, `]`, a single quote, and a backquote: `for %%[ in (a b) do`.
A reference to such a variable stays a `percent_literal` and text.

Modified references such as `%%~n*` are `loop_variable` nodes too. A letter, a
digit, `#`, `@`, or `*` after the modifier letters is the name. Before any other
character the last of the letters is the name: `%%~nf.out` is `%%~nf` and the
text `.out`, and `%%~fa+%%~fb` is two variables with the text `+` between them.

It accepts the structural switches `/D`, `/R`, `/L`, and `/F`. `/R` can take a root path. `/F` can take an
opaque option argument. Other option contents remain text.

The supported `/D` and `/R` combinations are `/D /R [path]`, `/R /D`, and
`/R path /D`. An explicit path cannot follow `/R /D`. Switches, the declaration,
IN, and DO require their actual token boundaries.

FOR sets allow newlines and standard separators. The first unquoted,
unescaped `)` closes the set. In a plain FOR, apostrophes and backticks are
ordinary set text. They do not protect operators or imply a nested command
language.

### FOR /F sets

`/F` reads its set by the options. The scanner reads the option text for the word
`usebackq` or `useback`, which cmd takes too (any case, in the quoted string or
the caret-escaped word), and starts one of two grammar statements, so the choice
is made in the scanner and the grammar carries it without any state. The quote forms apply only when the quotes
hold the whole set. Only blanks and line breaks can stand between the quotes and
the parentheses:

| Set | Without `usebackq` | With `usebackq` |
| --- | --- | --- |
| `('...')` | `for_command` | `for_string` |
| `` (`...`) `` | arguments | `for_command` |
| `("...")` | `for_string` | `for_file_name` |
| anything else | arguments | arguments |

The quotes can stand on any line of the set. A line break between them separates
two words, as a blank does. These three sets have the same tree:

```bat
for /f %%a in ('dir /b') do echo %%a
for /f %%a in (
  'dir /b'
) do echo %%a
for /f %%a in ('
  dir /b
') do echo %%a
```

A double quote in the command protects text up to the end of its line. A caret at
the end of a line takes the line break away. Between two words the two only
separate the words. Inside a word the caret, the line break, and the next
character are one `escape_sequence`, as outside a set. A caret at a line end can
also stand before the first quote. A set of more than 8191 characters, cmd's
limit for a command line, is read as arguments.

cmd expands `%name%` before it looks for the end of the set. A quote or a
parenthesis inside such a reference does not count, as in `%x:"=%` and
`%ProgramFiles(x86)%`.

`for_command` has a `command` field holding the command cmd runs: a `command`
or a `pipeline`, `seq_list`, `and_list` or `or_list` of them, with the
precedence of the main ladder. cmd has taken the carets off the set text when
it runs the command, so the operators and redirections are the escaped
spellings: `^|`, `^&`, `^&^&`, `^|^|`, `^>`, `^>^>`, `^<`, a digit before them
(`2^>nul`) and `^>^&` (`2^>^&1`). They are anonymous operator tokens, or
`redirect_operator`, `redirect_dup_operator` and `file_descriptor` nodes whose
text includes the carets. An unescaped operator is an error. `^^^|` leaves `^|`
for the command, where the bar is text. It is one `escape_sequence`, like
`^^^&`, `^^^<`, `^^^>`, and any other escape. So is `^^^^`, which leaves one
literal caret, and the bar in `^^^^^|` is an operator again.

`^"` is a quote for the command and ordinary text for the set. An operator
between two of them is an `escape_sequence`, because the command has it inside
quotes: `powershell -c ^"1..3 ^| select 1^"`. Blanks between them still separate
words. When the command starts with `^"`, cmd takes off its first and its last
quote before it runs it. These two protect nothing: in `^"dir ^| more^"` the bar
is an operator.

The command is read as plain `command` nodes. `if`, `for`, `set`, `call`, `goto`,
and `rem` are names of internal commands there, and end at a sign like the
others. An at sign before a command makes it a `quiet_statement`, as outside a
set. A `command_name` in the set has a `text` node for each plain part, also
when that part is the whole name. The command ends at the last quote before the
parenthesis. Any other quote character in it is an ordinary character of its
word. The scanner stores the line and the column of the closing quote when it
opens the set. `('')` is a `for_command` with no `command`.

`for_string` holds a `string` for `"..."`. For `'...'` it holds one `text` for
each line, which keeps its spaces, with the expansions between them.
`for_file_name` holds a `string`. File names, the default, stay `argument`s.

### Labels, GOTO, and CALL

`label` defines a jump target. The target of GOTO is a `label_reference`, and so
is a CALL target that starts with a colon. Any other CALL target is an
`argument`, because it names a file or a command. Both commands can contain
redirections before or after the target. GOTO and CALL without a target are
`bare_goto` and `bare_call`. CMD accepts both.

A label name is one word. A blank, a colon, a plus sign, or a standard separator
ends it, in the definition and in the target. The operators `&`, `|`, `<`, and
`>` end it in a definition too. CMD ignores the text after the name, which is
`label_text`: `:sub  what it does` defines `sub`, and `goto sub now` jumps to
`sub`. After `call :sub` the next words are arguments of the subroutine, so only
the rest of the first word is `label_text`, as in `call :sub:x a` and
`call :sub:"x y" a`.

GOTO skips one plus sign before the name like a colon, as in `goto +sub`. CMD
removes carets before it reads the target, so an escaped blank or separator ends
the name too: `goto sub^ now` jumps to `sub`.

The name in a definition is literal text and always a leaf. It can hold a
parenthesis after its first character. The name in a target follows the rule for
command names. One plain word is a leaf, and otherwise each plain part is a
`text` node: the name in `call :h_%x%` holds `text` and `variable`.

CMD expands the references in the text after a target, so they keep their nodes
inside `label_text`. The text after a definition is opaque. Quotes protect outer
operators even when a delimiter ends the name inside them. The name then holds
the start of the quoted span as a `string`, and the rest is `label_text`.

CMD removes redirections before it reads the target. They are siblings of the
name and of each piece of ignored text, so no node covers removed source.
The tree does not resolve labels or account for CALL's runtime reparsing.

## SET

`set_statement` distinguishes assignment, prompt, arithmetic, quoted, and
display forms. Names retain expansion children. Values and prompts retain
source fragments in repeated fields when redirections interrupt them. Unquoted
values and prompts retain source spaces and tabs in each contiguous `argument`,
including leading, trailing, and whitespace-only payloads. These ranges describe
source spelling. SET `/P` trims leading prompt whitespace when it executes.

In `set "name=value"` and `set /p "name=prompt"`, the final surviving quote
closes the wrapper. Earlier quotes remain payload text and still affect outer
operator protection. Quotes in removed redirection targets do not close the
wrapper. Text after the final wrapper quote is `set_ignored_suffix`.
Initial spaces and tabs after the opening wrapper quote are trimmed before
the name. They remain in the wrapper's source range, outside the name field.

Parentheses in an unquoted name follow the surrounding block context. Balanced
quoted fragments inside an unquoted name protect operators and remain part of
the name, including their quotes. A quote that opens in an unquoted name and
closes in its value is not supported.

A caret-escaped opening quote does not protect later operators. Such SET
payloads use source fragments without inferred binding fields.

A `%\n%` at the end of a line continues an unquoted value on the next line.
Macros use this variable, which holds a line feed. It is a `variable` with the
name `\n`.

An active caret escape can expose the binding delimiter in `set name^=value`.
The delimiter remains an `escape_sequence` sibling of the name and value.
Carets inside protected quotes remain literal name text.

A binding name split by redirections has repeated `name: (variable_name)`
fields with `redirect` siblings. No name node spans removed redirection text.
Names retain surviving spaces and tabs after each redirection. Display forms
keep the same name segments without binding fields.
SET `/A` requires a payload but does not parse the arithmetic language.

## Redirections

`redirect_file` and `redirect_dup` share the `_redirection` supertype. Both have
`operator` and `target` fields and an optional `source` file descriptor.

A descriptor is one digit immediately before `<` or `>` at a CMD token
boundary. For example, `echo a,2>out` redirects descriptor `2`, while
`echo a2>out` retains `a2` as text and redirects stdout. Closing quotes can also
establish a descriptor boundary. A spaced digit remains an argument.

File targets use standard separators: spaces, tabs, commas, semicolons, and
equals signs. Handle duplication skips these before its target. A duplication
target is a digit or a percent expansion evaluated before redirection parsing.
Delayed references, FOR references, and literal `%%` cannot supply this target.
Missing and invalid targets retain error state.

Redirections can occur before and within command tails. IF and FOR reject
leading redirections. The CST records source order without modeling stream
effects or the result of repeated redirects.

## Quotes, escapes, and expansions

Double quotes group source text and remain in its range. `string` nodes contain
expansion children. Open quotes run to the line ending or end of input.

Outside double quotes, a caret makes the following character literal. A
caret-newline discards the newline and makes the next character literal. An
`escape_sequence` retains the full source spelling, including the newline.
Inside double quotes, a caret is ordinary text and does not protect a closing
quote. LF and CRLF are supported. A standalone carriage return is not a newline.

Percent variables, positional parameters, `%*`, modified parameters, FOR
references, and literal `%%` have distinct nodes under `_expansion`. References
can appear outside the runtime scope where they would be meaningful.

A `variable` (`%x%`) and a `delayed_variable` (`!x!`) have a `name` field, a
`variable_name` (the kind of a SET binding name, so a read and its set meet by
the name's text; test the parent to tell them apart). The name runs to the first
colon after its first character, else to the closing sign, and may hold spaces and
parentheses. The `operation` field is a `variable_substitution` (`:pattern=text`:
fields `pattern`, `replacement`, each optional, the pattern may start with `*`;
a colon with no `=` after it, as in `%a:b%`, gives a pattern alone, as cmd's first
phase splits the name there) or a `variable_substring` (`:~offset,length`: fields
`offset`, `length`, each optional, negative values included). In a delayed
reference cmd has taken off every unquoted caret; one that `^^` leaves escapes the
next character, so `!x^^:a=b!` is one name and `!x^:a=b!` has a replacement. A
`parameter` (`%1`) and a `parameter_tilde` (`%~dp0`, `%~$PATH:1`) have a `number`
field, a `parameter_number`; `parameter_tilde` also has `modifiers`
(`parameter_modifiers`: the tilde and its letters) and, for a path search,
`search` (`parameter_search`: `$PATH:`). `%*`, loop variables and `%%` have no
children. The scanner reads the whole reference before it starts it, so a lone
percent sign is text, and hands out the parts. Percent expansion runs before
delayed expansion, so a delayed reference can hold percent references (`!s:~%i%,1!`,
`!%name%!`): each is a `variable`, `parameter` or `parameter_tilde` child of the part
that holds it (`variable_name`, `substitution_pattern`, `substitution_replacement`,
`substring_offset`, `substring_length`). The plain text of that part is a `text` node
beside it, so the name in `!arr_%i%!` holds `text` and `variable`, as it does in
`set arr_%i%=1`. A part without a reference inside is a leaf. The reference is opaque to
the delayed one's own colon, equals sign and comma. At most six are nested. With more,
the delayed reference has no children.

Outside a quoted SET value, a double quote is not part of a name. The bangs in
`if exist "!a" md "!a"` are literal text, not one reference around `a" md "`. The
words between them are read as usual, so `echo Done! See "a.txt" now!` has four
arguments. A quote after the colon belongs to the operation. In a quoted SET value the
reference still has its parts: `set "x=!x:"=!"` reads `x` and has the pattern
`"`. Elsewhere it depends on the quotes. Two of them, as in `!x:"a"=b!`, give a
`delayed_variable` without children. One of them changes the state of the quotes
after it, and the reference is split as described next.

Delayed references cannot hide active outer operators. A reference that would
change an ordinary word's quote state is split into literal and string
fragments. Its closing bang remains literal, so it cannot pair with a later
reference. Some SET and filename contexts conservatively retain the whole
quote-changing span as text.

## Comments

`rem_comment` has an opaque body through the end of the physical line.
Expansion-shaped text and operators in that body are not executable nodes.
REM requires an internal-command delimiter. `rem-tool` remains a command.

A colon at the start of a physical line defines a label when a valid name
follows. Double-colon comments and parser-level colon comments use
`colon_comment`. They can start a line or follow `&` or `@`. They cannot
directly satisfy an IF/FOR body or the right side of `&&`, `||`, or `|`.
Colon comments inside blocks are accepted, although CMD's runtime behavior
there is unreliable. PowerShell comment markers have no special meaning.

A colon comment may start with redirections, as in the `<# : …` and
`<!-- : …` headers of hybrid scripts. With no block open, a line whose
command starts with `)` followed by text is a `paren_comment`. A `)` alone on
such a line is an `empty_paren_comment`.

## Unreachable text

A top-level line always jumps when one of its `&` segments starts with
`exit` or `goto <label>` outside a pipeline. The lines after it, up to the
next label line, may be parsed as one opaque `foreign_code` node. The parser
reads them as batch when that reading has no error, so `foreign_code` only
appears when the text is not valid batch, such as the PowerShell or JScript
part of a hybrid script. `::` comments, `:#` comments, and `:name:` marker
lines do not end the region. A later jump line before the next label does
not start a second region.

## Errors and analysis limits

Malformed input retains Tree-sitter `ERROR` or missing nodes. A missing IF,
ELSE, FOR, or quiet-statement body stays on its line. An empty command block
contains a missing command name.

Full child traversal also exposes anonymous, zero-width `_body_boundary`
terminals during missing-body and empty-block recovery. They are implementation
markers, not CMD syntax. Named traversal omits them. They accompany genuine
error state and should not be interpreted as executable content.

The tree represents unexpanded source. Expansions can change runtime syntax,
and a clean tree does not establish that a command will run successfully.
The grammar does not track environment values, delayed-expansion enablement,
SETLOCAL state, SHIFT numbering, FOR scope, command lookup, or filesystem state.

Other limits:

- Caret-spelled keywords are not decoded into control-flow nodes.
- FOR modifier spellings can depend on runtime variable scope. In a loop that
  declares `%%_` or `%%$`, cmd reads `%%~nx_` as the variable `_`. The grammar
  reads `%%~nx` and the text `_`.
- FOR `/F` option languages are not interpreted beyond `usebackq`. A `usebackq`
  inside an expansion in the option text is not seen.
- Variable names containing literal newlines are unsupported.
- Caret handling does not model the conditional delayed-expansion pass inside
  quotes.

Callers must select or decode the input encoding. Byte ranges refer to the
buffer given to Tree-sitter. Transcoding requires an offset map when original
file offsets matter. The grammar does not detect OEM code pages or mixed
encodings. Tree-sitter handles a leading byte-order mark.
