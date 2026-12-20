# tree-sitter-bash (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-bash>
> (commit `a06c2e4415e9bc0346c6b86d401879ffb44058f7`, 2025-12-02; upstream crate 0.25.1).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (upstream already ships 0.25.10 / ABI 15
> output; the shipped files are regenerated from the fork's `grammar.js`).
> **Changes vs upstream:**
> - `src/parser.c`, `src/grammar.json`, `src/node-types.json` regenerated.
> - Grammar fixes in `grammar.js`; **purely additive to `src/node-types.json`** (one new node kind,
>   one new `_statement` subtype, three new anonymous tokens; nothing renamed or removed):
>   1. New `coproc_statement` (fields `name`: `word`, optional; `body`): `coproc [NAME]
>      compound-command` and `coproc simple-command`. Upstream had no coproc rule — `coproc NAME
>      { … }` became a `command` named `coproc` with stray word arguments, and `coproc NAME ( … )`
>      produced an ERROR. Added to the `_statement` supertype; new keyword token `coproc` (still a
>      plain word in argument position and usable as a variable name); one declared conflict
>      `[coproc_statement, command_name]`, settled by dynamic precedence.
>   2. Bash 5.3 command substitution in the current shell, `${ command; }`, and its `REPLY` form,
>      `${| command; }`: parsed as `command_substitution` (existing kind; the `${ ` opener is
>      aliased to `${`, `${|` is a new anonymous token). Upstream produced ERROR/MISSING nodes.
>   3. Read-write redirection `[n]<> file` (`exec 3<>/dev/tcp/host/80`): new `<>` operator in
>      `file_redirect`. Upstream produced an ERROR.
>   New corpus cases: `test/corpus/fork_additions.txt` (3 cases). Regression check (not
>   committed): upstream vs fork over 6,035 public real-world scripts (bash-it, oilshell
>   wild-corpus) — no file newly fails, 5 more parse cleanly, and every file that parses cleanly
>   under both has an identical tree.
> - fork.13 fixes for real code (grammar and scanner; node-types additive only — new allowed types
>   in existing fields, `comment` added to `_primary_expression`, new anonymous tokens `;`/`$` in
>   fields; no kind or field renamed or removed):
>   1. Several here-documents opened on one line (`cat <<A <<B`, `cat <<A; cat <<B`,
>      `cat <<A && cat <<B`, `<<EOF cmd >out`): bodies are read in the order the
>      here-documents were opened (upstream: last-opened first, so the first body was matched
>      against the wrong delimiter), except one opened inside a body in progress, which is read
>      first. The here-document is pushed when its delimiter is scanned (upstream pushed one for
>      every `<<`, including the arithmetic shift, leaving stale entries). A delimiter word ends at
>      `; & | < > ( )`. A further here-document nests in the first one's `redirect` field and
>      `;` joins `&&`/`||` as `operator`; with nesting, the innermost node holds the first body.
>   2. Extglob groups inside words (`ls @(a|b)`, `rm !(*.txt)`, `*.@(jpg|png)`, `cpu+([0-9])`),
>      quoted parts inside extglob groups (`@("-e"|"--event")`), and case patterns alternating glob
>      and quoted parts any number of times (`*"(c) "*" Inc."`, `?*' '?*`).
>   3. Expansion operands: `< > ; | & ( )` and escaped characters are literal inside `${...}`
>      (`${v:-mem<250Mi}`, `${a:+$a;}`, `${2:+ (from $2)}`, `${v:-$h\:80}`); backtick
>      substitutions in operands; single-quoted pattern parts (`${url//'https://a/'/b}`);
>      unmatched `]`/`)` in removal/replacement patterns (`${v%%]*}`, `${v/)*}`); a variable as
>      substring offset (`${s:$i:1}`, `${@:$#}`); `${a[$i,$j]}`.
>   4. A compound command closed by a keyword may be followed directly by the next keyword
>      (`{ if a; then b; fi }`, `case … esac done`, `if ( a ) then`).
>   5. `for name do …` without `in` or `;`; array elements in `for ((…))` (`i <= a[0]`, `i += n`);
>      `16#$h` and `0x$h` in arithmetic.
>   6. `[[ x = pattern || … ]]` / `&&` (upstream only accepted the pattern comparison alone), and
>      `[` with a quoted or variable operator (`[ "$a" "!=" "$b" ]`, `[ $x $op 0 ]`).
>   7. Words: a line continuation just before the end of input (new hidden extra token);
>      `name::rest` after an assignment is a word (`V=2 kube::log::status`); an escaped character
>      continues a word (`$a\,$b`); a literal `$` before anything that cannot start an expansion
>      (`IFS=$)`, `sed /^$/d`, `name=^/x$`), also as an assignment value; a scanned `$` that is not
>      literal no longer turns `$$` into a lone `$`; a backtick substitution holding only a comment
>      (`` `# note` ``) is a `comment`.
>   New corpus cases: `test/corpus/fork_additions.txt` (21 more cases).
> - fork.14: a `}` that closes nothing in command position (`f() { a; }` then a lone `}` line) was
>   accepted as a command named `}`; bash reports "syntax error near unexpected token `}'". It is
>   now an ERROR. `}` became its own hidden token (`_special_close_brace`, lower precedence than a
>   group's closing `}`), and a command name made of special characters may not start with it.
>   `echo }`, `}x`, `] ]` and every closing brace parse as before. Two constructs whose closing
>   brace used to come out as a command now parse: `time { a; b; }` (`time` is a reserved word in
>   command position; `time cmd`, `time ( a )` and a function named `time` keep their trees) and
>   `! { a && b; }` / `! (( x ))` (`negated_command` takes a `compound_statement`; upstream read
>   `! ((x))` as two nested subshells). node-types additive: `command` and `negated_command`
>   gain `compound_statement` among their unnamed children. Corpus:
>   `test/corpus/fork_additions.txt` (3 cases).
> - fork.14 (valid Bash that upstream and fork.13 read with an ERROR or MISSING node):
>   1. Assignments with redirections and no command (`if v=$(cmd) >/dev/null; then`) end at
>      the end of the line (new `redirected_statement` alternative, one destination word per
>      redirection); `! a=1` is a `negated_command`.
>   2. Arithmetic: an operator expanded from a variable (`((pct $cond))`, `(( $a $op 2 ))`, a
>      `binary_expression` whose operator is the expansion), a number glued to an expansion
>      (`$((0${a} + 0${b}))`) and `$"…"` operands.
>   3. `$((cmd) | x)` and `((a) | b)` are a substitution / subshell that starts with a subshell
>      when the inner `)` is not followed by `)` (two new hidden external tokens); `$()` and an
>      empty backtick pair are empty substitutions.
>   4. Here-documents: the body comes before the right side of a `|`, `||` or `&&` that ends the
>      opening line; the delimiter must match the whole line (`EOF2` does not close `EOF`); a body
>      left open, or whose last line has no newline, ends at the end of the input; a body whose
>      first line starts with `\` or a backtick is no longer read as command arguments.
>   5. Patterns: `[^]]` / `[]a]` in regexes; a `=`/`=~` pattern with double-quoted parts
>      (`*"a b"*`, `"v "([0-9.]+)`); `=~ \` + newline; a command argument after `==`/`=~` ends at
>      a blank (`{ test $c == 1; }`); `[ "$a" \< "$b" ]`; a `]` after a quoted part of a case
>      pattern (`["$chars"])`); blanks inside an extglob group and escaped characters in
>      patterns; inside `${…}` only `${` nests, so `${v#*{\"k\":}` closes at the first `}`.
>   6. Function bodies may be `for`, `while`, `case` or `for ((…))`; `eval` takes compound array
>      assignments (`eval local a=($b)`, the `eval` command keeps its `command` tree, and a
>      function may be named `eval`).
>   7. Words and redirections: an escaped backtick inside a backtick word (`` a`echo \`b\`` ``),
>      `@DIFF@ -u`, `v=1 @SH@ -c` (command words; `$user@host` keeps its expansion), the case-toggle expansions
>      `${v~}` / `${v~~}`, a here-string after another redirection (`cat >out <<<"x"`) or after
>      any compound command (`( a ) <<< "$x"`).
>   node-types additive only: `binary_expression` operator `\<`/`\>`, `command` argument
>   `variable_assignment`, `expansion` operator `~`/`~~`, `function_definition` body
>   `for`/`while`/`case`/`c_style_for_statement`, `arithmetic_expansion` and `compound_statement`
>   `translated_string`, `negated_command` `variable_assignments`. The six snippets parked in
>   `test/corpus_gaps/` parse and the folder is removed. Corpus: `test/corpus/fork_additions.txt`
>   (9 cases).
> - fork.15, cross-checked against `shfmt` and `bash -n`. Method: each file is parsed by the fork,
>   by `shfmt --to-json` (mvdan/sh v3.15.0) and by `bash -n` (bash 5.3.0); where shfmt and the
>   fork both parse a file, its commands, pipelines, lists, redirections, expansions and
>   substitutions and their nesting are compared. Each class of disagreement was reduced to a
>   synthetic case, checked against the bash manual and fixed in `grammar.js` or `src/scanner.c`.
>   Inputs: the local corpus (29,017 files) and 64 downloaded projects in 15 rounds (5,674 files,
>   deleted after use: version managers, test frameworks, shell frameworks and prompts, security
>   audits, Docker images and installers, distro build scripts, git, Kubernetes and tmux tools,
>   VPN installers, ACME clients, game servers, mail stacks); the last two rounds found no new
>   class. Fixes (cases in `test/corpus/fork_additions.txt` and `test/corpus/crlf.txt`):
>   1. Statements (SHELL GRAMMAR): `!` negates a whole pipeline (`! a | b`, `! cmd 2>&1`); a
>      pipeline holds no `&&`/`||` list (`a | b || c`); a redirection belongs to the command
>      before it, never to a list or a pipeline (`a && b >x`, `a | b 2>&1`); redirections
>      between the arguments are the command's (`echo >&2 "msg"`, `redirect` children of
>      `command`; upstream made the arguments more destinations); every redirection after a
>      function body is the function's; redirections or assignments alone end at the end of the
>      line (a newline token with lexical precedence); `time` before any compound command;
>      `if a && { b; } then`.
>   2. Redirections: `{fd}>file` and `{a[i]}<&-` (`file_descriptor`), `0</dev/null`, `2>&-` takes
>      no word, a destination is one word, `cat - <<EOF` keeps its `-` (the scanner skipped it).
>   3. Here-documents: the here-document is the last redirection; the rest of its line, its body
>      and the statement continued by a line-ending `&&`/`||`/`|` are inside it
>      (`cat <<EOF | sort &&`), also `cat <<EOF &`; in an unquoted body, expansions after the
>      blanks that start a line (`  $a`), backtick substitutions and `$((…))`; a `$` that starts
>      no expansion is text; an empty CRLF line no longer hides the delimiter.
>   4. `[ ]` and `[[ ]]` (CONDITIONAL EXPRESSIONS): `!` negates a whole comparison; `=` and `=~`
>      have the precedence of `==`; the right side of `==`, `=` and `!=` is a pattern, with
>      quoted and expanded parts and text glued after them (`a${v}-b*`), and only `=~` takes a
>      regex; operands are words, without arithmetic operators (`~/f`, `=~ --x`); escaped
>      grouping parentheses in `[ ]` (`[ \( -f a \) -o \( -f b \) ]`); a word of `[` or `]` ends
>      at a blank (`echo [ a ] ]`).
>   5. Strings and words: the text of a double-quoted string is one `string_content` up to `"`, a
>      backtick or `$`, blanks and newlines included (upstream dropped the blank of `" $x"`); `$`
>      before a blank is text, `$1z` is `$1` and `z`, `$"…"` is a `translated_string` wherever a
>      word stands; a backslash escapes any character, a blank included (`tr -d \ `); a line
>      continuation is removed before the next token is read: inside a word it joins the halves
>      (`--opt=a,\` newline `b`), and after it the scanner still reads its own tokens (a
>      backtick, a name before `=`, a file descriptor, `<<`); `$d/$a-x`, `export GIT_$1_NAME`
>      and `--file=<(cmd)` are one word each; `0x7f` is a number.
>   6. Backtick substitutions are scanned (the open substitution is kept in the scanner state) in
>      words, strings and here-document bodies. bash removes one level of backslashes first, so
>      `\\(` is an escaped `(`, `\"` in a substitution inside a string is a quote, and of a run of
>      N backslashes before `$` the string sees N/2 (`` `echo "\\$x"` `` is text). A backtick
>      pair holding only a comment is a `command_substitution` with a `comment` (fork.13 aliased
>      it to `comment`).
>   7. `${…}` operands: the pattern of `${v#p}`, `${v%p}`, `${v/p/s}` and `${v^p}` is a word whose
>      quoted and expanded parts are parsed; offsets `$n`, `a[0]`, `(…)`, `~0`; `$((…))`,
>      `<(cmd)`, `$@` and `$_x` in operands; a `(` that no `)` closes is text (`${v-(}`).
>   8. Arithmetic: `$((…))` is an `arithmetic_expansion` in words, strings, operands and
>      here-documents, nested ones too (upstream: a command substitution holding a subshell); an
>      index inside arithmetic is arithmetic; assignment operators share one level and, like `**`,
>      group to the right; `a ? b : c ? d : e` nests in the alternative; unary operators bind
>      tighter than binary ones; `for ((i = -n; !done; i++))`, `c <= '30'`, `0x$h`.
>   9. `case`: the last item's `;;` is its `termination`, and it may end with `;&` or `;;&`; a
>      pattern ends at its `)` (`*)cmd;;`) and may hold `$name`, `$((…))` or `$'…'`.
>      `unset arr[$i]` is a `subscript`.
>   10. Long invalid input: in error recovery the scanner no longer reads an expansion word
>      ahead, like its other read-ahead branches; each position read on to the next `}` or
>      quote, which was quadratic. A 1 MB run of NUL bytes and 50,000 nested `<a>` tags took more
>      than a minute; now 0.06 s and 1.6 s (runtime 0.25.10; 0.06 s and 0.37 s on 0.27.1).
> - fork.15 node-types (`tools/node_types_diff.py` against fork.14), four breaking changes:
>   (a) `comment` leaves the `_primary_expression` supertype, and so every field and unnamed
>   child list that took it (a backtick comment is a `command_substitution` now);
>   (b) `function_definition.redirect` is multiple (`f() { …; } >log 2>&1`);
>   (c) `redirected_statement.body` no longer takes `list`, `negated_command`, `pipeline` or
>   `redirected_statement` (a redirection binds to the command before it);
>   (d) `test_command` no longer takes `postfix_expression` or `ternary_expression` children.
>   Additive: `command` takes the compound commands and `test_command` after `time`;
>   `negated_command` a pipeline and any statement; `test_command` a `negated_command`;
>   `unset_command` a `subscript`; `heredoc_redirect` the operator `&`; arithmetic nodes,
>   `heredoc_body` and `compound_statement` an `arithmetic_expansion`; C-style `for` operands,
>   subscripts and assignment values a `ternary_expression`; two anonymous tokens.
> - fork.15 corrected expectations: the old tree contradicted `bash -n`, shfmt and the rule cited
>   (bash manual sections; POSIX where named). Test names and inputs are kept.
>   - Commands with arguments: `echo $sing\` newline `levar` is `$singlevar` (QUOTING, Escape
>     Character: a backslash-newline is removed before the word is read; POSIX 2.2.1).
>   - File redirects: `{fd}<&-` is a redirection (REDIRECTION: `{varname}` may stand for the file
>     descriptor); `cmd 2>/dev/null -q x` keeps `-q x` as arguments (redirections may appear
>     anywhere in a simple command); `! cmd >x` negates the redirected command (Pipelines).
>   - Variable expansions with operators: the quoted `'N'` of `${M/'N'*/O}` is a `raw_string`
>     (Parameter Expansion: the pattern is expanded like a word, and its quoted characters match
>     themselves).
>   - Variable Expansions: Regex: the same rule for `'-roff2html'` in `${f/'-roff2html'*/'-ref'}`.
>   - Variable Expansions: Bizarre Cases: blanks inside double quotes are text (Double Quotes).
>   - Escaped whitespace: `echo 1 \ 2 \ 3` passes `1`, ` 2` and ` 3` (Escape Character: the
>     backslash keeps the next character, a blank included).
>   - C-style for statements: in `((i%9)) || printf " " >&2` the redirection is `printf`'s
>     (SHELL GRAMMAR, Simple Commands and Lists).
>   - Test commands with regexes: `[[ ! a =~ b ]]` negates the comparison, and the right side of
>     `[[ $b = foo* ]]` is a pattern (`[[`: `=` is `==`, whose right side is a pattern).
>   - Literal dollar (fork13): `$" "` keeps its blank (Locale-Specific Translation, Double Quotes).
>   - Quoted pattern parts in a replacement (fork13): the quoted part is a `raw_string`
>     (Parameter Expansion, as above).
>   - Pattern comparison combined with && / || (fork13): `=` takes a pattern and `! $1 =~ x`
>     negates the comparison (`[[`, as above).
>   - Backtick comment between arguments (fork13): `` `# note` `` is a command substitution
>     holding a comment (Command Substitution; Comments).
>   - Escaped characters inside a word (fork13): `$dir/$a\,$b,*` is one word (Escape Character;
>     Definitions: only a metacharacter ends a word).
>   - Closing braces that are words or close a group (fork): `] ]` is two words (Definitions).
>   - Substitutions and subshells that start with a subshell (fork.14): ``` y=$() z=`` ``` ends
>     at the newline (Simple Commands: a newline is a control operator).
>   - Patterns and regular expressions with brackets, quotes and continuations (fork.14):
>     `[[ $s = *"a b"* ]]` is a pattern; the `1` of `test $c == 1` is a plain argument, not a
>     `regex` (outside `[[ ]]` an operator is a word; only `[[ … =~ … ]]` takes a regex).
>   - Here-document bodies starting with an escape, braces in patterns, here-strings after groups
>     (fork.14): `` `c` `` in an unquoted body is a command substitution (Here Documents: an
>     unquoted body undergoes command substitution).
> - Rust crate: version 0.25.1 kept, `links = "tree_sitter_bash"`, `cc` 1.1 → 1.2;
>   `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`, `NODE_TYPES`, `HIGHLIGHT_QUERY`) —
>   its doc example now parses Bash 5.3 code; `bindings/rust/build.rs` unchanged (C11, `parser.c`
>   + `scanner.c`). Only `tree_sitter_bash` and `tree_sitter_bash_external_scanner_*` are exported.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 100/100, eight expectations corrected in fork.15 and two in fork.20
> (217/217 with the fork cases).
> **Real code (fork.13):** a local corpus of 29,171 `.sh`/`.bash` files: 28,404 → 28,983 clean
> (97.37 % → 99.36 % of all files), 0 regressions and 608 fixed against crates.io 0.25.1; clean
> trees that changed are fixes (`-$$`, backticks in operands, escaped characters, `$$`). Of the
> 188 files that still fail, 120 are not Bash: 98 templates (Maven `${a.b}`, Helm/Go `{{ }}`,
> autoconf `@X@`), 21 files in other languages (PHP, Tcl, Ruby, Scala) and a placeholder file —
> 99.77 % of the valid files parse cleanly. The other 68: arithmetic commands whose operator
> comes from a variable (7), an assignment with redirections and no command (8), a here-document
> left open at the end of the file (6), copies of one vendored build script with here-documents
> whose failing construct was not isolated (9), and 38 one-off constructs. Downloaded checks (deleted after use): neofetch + bats-core + ohmyzsh + acme.sh,
> 651 files, 637 clean (failures: 8 zsh-only or bats-DSL files, 1 bats fixture and 5 Bash files —
> `${v%%]*}` and `${v/)*}` were fixed after this run, a here-document inside `$( )`, a zsh-guarded
> `${(M)…}` and one unisolated case remain) and asdf + docker-install + Homebrew install + pyenv,
> 119 files, 111 clean (6 here-strings after a redirection in `.bats` tests and 2 pattern
> comparisons, parked).
> **Real code (fork.14):** the same corpus as listed today, 29,017 files: 28,829 → 28,890 clean
> (99.35 % → 99.56 %), 0 regressions and 61 fixed against fork.13; 235 clean trees changed, all
> fixes (here-document bodies no longer read as arguments, assignments with redirections, `==`
> arguments that swallowed a group). Of the 127 files that still fail, 119 are not Bash (64
> Maven-filtered `${a.b}`, 34 Helm/Go/Jinja `{{ }}`, 20 PHP/Tcl/Ruby/Python/Scala files, a
> `name=<value>` placeholder), one is a zsh-only branch (`${(M)${(k)…}}`) and four are rejected
> by bash at run time (`[ … ] ]`, `[ -n $x ] y=…`, `${v:%.*}`); 3 are the known gap above (escape
> levels of a backtick inside double quotes): 28,890 of 28,893 valid files clean (99.99 %).
> Downloaded checks (deleted after use): neofetch + Bash-it + acme.sh, 651 files: fork.13 4
> failing, fork.14 0.
> **Real code (fork.15):** the same 29,017 files: 28,890 → 28,889 clean (99.56 %). Against
> fork.14, 4 fixed (the 3 files of the fork.14 backtick-escape gap and one on the invalid list) and
> 5 newly failing: five copies of one script whose unquoted here-document holds
> `` `docs/<name>/<version>` ``, which bash runs as a command substitution and rejects (a `>`
> with no word), as does shfmt; fork.14 read those backticks as text. 9,896 files changed their
> tree, every change traced to a fix above (the most files: the text of a string kept whole,
> 3,553; the last `;;` of a `case`, 3,169; a redirection bound to the command before it, 2,755;
> `!` over a whole pipeline, 1,953; redirections between arguments, 791). AddressSanitizer: 0
> findings; 0 timeouts, 0 crashes. Of the 128 failing files, 43 are rejected by `bash -n` (20 Helm
> templates, 15 PHP, 4 Tcl, Ruby, Scala, a Symfony template, a placeholder) and 85 pass it but
> fail when run or are not Bash: 63 Maven-filtered `${a.b}`, 12 Helm/Go `{{ }}`, the 5
> here-documents above, 2 `${v:%.*}`, 2 words after the closing `]` of a test, one zsh-only
> branch. Agreement with shfmt on the files both parse (the same commands, pipelines, lists,
> redirections, expansions, substitutions and nesting): fork.14 21,549 of 28,846 (74.70 %),
> fork.15 28,807 of 28,850 (99.85 %). The 43 that differ: a shfmt precedence bug with `&&`/`||`
> inside `[[ ]]` (18), here-documents whose line goes on after the operator (7, the fork's
> here-document design), `!(…)` and `![` (5), `[["$x"` without a blank (4; bash runs a command
> whose name starts with `[[`), `time` pipelines (3) and 6 single cases. Cost against fork.14:
> 14,363 → 13,011 parse states (the here-document pipeline takes 1,252 of them), 1,858 → 1,408
> large states, `src/parser.c` 23.7 → 19.0 MB, corpus parse time 5.71 → 5.61 s.
> `tree-sitter fuzz` with seeds 1, 2 and 3: 0 failures.
> **fork.20 (reported cases; `bash -n` accepts each input):**
> 1. Arithmetic: an expansion followed by digits is one operand, a `concatenation` of the
>    expansion and a `number` (`(( n = $#1 - 1 ))`, `$(( $11 ))`, `${n}0`, also in C-style `for`
>    heads and `${s:offset:length}`): bash expands the text of an arithmetic expression before it
>    evaluates it, so `$#1` is `$#` then `1`. fork.19 gave an ERROR.
> 2. New `opaque_expansion_body`: a `${…}` whose first character starts no parameter expansion
>    (zsh `${(M)x}`, `${${x}%y}`, `${~x}`; `${:-x}`) is an `expansion` holding one
>    `opaque_expansion_body` token, **whose text is not analysed**. bash reads such a body without
>    complaint and fails only when it expands it ("bad substitution"), which a script may avoid
>    (a zsh-only branch). The scanner ends the body where bash's reader does: at the first `}`
>    outside quotes and nested `${…}`, `$(…)`, `$[…]` (a bare `{` does not nest; a backslash escapes);
>    a body with no such `}` stays an ERROR. Every known form keeps its tree (the decision is taken
>    on the first character, `$` only before `{`); `${a.b}` or `${v:%.*}`, which start like a
>    parameter expansion, stay ERRORs.
> 3. New `asynchronous_command` (field `body`): a statement that the control operator `&` ends is
>    run in the background (bash manual, Lists of Commands: "asynchronous commands"); the node holds
>    what `&` ends — a simple command, pipeline, whole `&&`/`||` list (`a && b &`), negation,
>    compound command or subshell — at top level, in bodies, `{ … }`, `( … )`, substitutions and
>    conditions (`while a & do`), before another statement (`a & b`) and at the end of the input.
>    `;`, `;;` and newline terminators, and `&&`, `|&`, `&>`, `>&`, `2>&1`, are unchanged. Not a
>    `_statement`: it ends a statement list, so `a && b &` cannot nest it. Gap: a here-document's
>    line ending in `&` (`cat <<EOF &`) keeps the `&` inside `heredoc_redirect` (none in the corpus).
>    Upstream tests corrected: "Variable assignments immediately followed by a terminator"
>    (`variables=&`) and "Subshells" (`( … ) &`).
> node-types: kinds `asynchronous_command` and `opaque_expansion_body`; parents gain them, arithmetic
> nodes gain `concatenation`. Not additive: the anonymous `&` leaves the `condition` field of
> `if_statement` / `while_statement` (it is inside the `asynchronous_command` the field now takes).
> Cases: `test/corpus/fork_additions.txt` (5). Real code, the same 29,017 files against fork.19:
> 28,889 → 28,890 clean, 0 regressions, 1 fixed (a zsh-only `${(M)…}` branch); 1,423 clean trees
> changed, every one only by `asynchronous_command` nodes (3,660 statements that end in `&`: each
> tree equals fork.19's once the node is replaced by its body); 9 PHP files named `.sh` (rejected by
> `bash -n`) have 2 more error nodes. AddressSanitizer: 0 findings.
> Parse states 13,011 → 13,052 (+0.3 %), large states 1,408 → 1,419; parse CPU on the 29,017 files
> against fork.19, six alternating runs: +0.8 % (median; runs from −1.1 % to +1.8 %).
> `tree-sitter fuzz` with seeds 1, 2 and 3: 0 failures.
> **fork.21 (reported cases; `bash -n` accepts each input):**
> 1. Arithmetic: the text glued to an expansion may also hold letters and `_`; it is a `word` in
>    the `concatenation` (`${p:2+$#n+7}`, `${p:$#n:$#_x}`, `$(( ${x}n ))`, `(( n = $#n - 1 ))`, C-style
>    `for` heads): bash expands, then evaluates, so `$#n` is `$#` then `n`. fork.20 closed the
>    expansion after `$#` (a missing `}`) or gave an ERROR; `${p:1:$#n}` read `n` as a variable.
> 2. `asynchronous_command` also when the `&` ends the line of a here-document (`cat <<EOF &`,
>    `cmd <<EOF | sort &`, `a && cat <<EOF &`, `! cat <<EOF &`): bash reads the body before the
>    statement ends, so the `&` stays in the `heredoc_redirect` (as `&&`, `||` and `|` there) and the
>    node closes after the body; the scanner gives a hidden zero-width token at that point. Not
>    wrapped: two here-documents on the line (`cat <<A <<B &`, `cat <<A; cat <<B &`) and a `&` that
>    is not the last thing on the line (`cat <<EOF & b`).
> 3. New `tilde_expansion`: an unquoted tilde-prefix that starts a word (`~`, `~user`, `~+`, `~-`,
>    `~+1`), up to a `/`, the end of the word or, at the start of an assignment value, a `:` (bash
>    manual, Tilde Expansion): `x=~/b` is `(concatenation (tilde_expansion) (word))`. `"~/d"`, `a~b`,
>    `~$u`, `~"x"` and `~*` keep their trees. Not yet: a `~` after a `:` inside a value (`x=a:~/b`),
>    in a `case` pattern, in `${v:-~}`, or after `=` in an argument (`echo a=~/b`).
> node-types: kind `tilde_expansion` (in `_expression` and the parents of a word); additive.
> Cases: `test/corpus/fork_additions.txt` (3); two fork expectations updated (`cat <<EOF &` and
> `[[ ~/f == x ]]`). Real code, the same 29,017 files against fork.20 (AddressSanitizer: 0 findings):
> 28,890 clean, 0 regressions; 342 clean trees changed, only by `tilde_expansion` nodes; 12 files
> with errors have fewer error nodes (950 → 926). Parse states 13,052 → 13,311 (+2.0 %), large states
> 1,419 → 1,452. `tree-sitter fuzz` with seeds 1, 2 and 3: 0 failures.
> **fork.23 (reported case; `/bin/bash` expands each as shown):** a tilde-prefix after a `:` in
> the value of an assignment is a `tilde_expansion` (bash manual, Tilde Expansion: "immediately
> following a `:` or the first `=`"): `x=a:~/b` is `(concatenation (word) (tilde_expansion)
> (word))`, `PATH=~/bin:~/x` has two, `a=b:~` ends with one; also after an expansion or a string
> (`c=$d:~u/e`, `P="a":~`), in `export` / `local` / `declare` and in `b[1]=a:~/i`. The value of
> an assignment has its own concatenation (aliased `concatenation`): the scanner gives a hidden
> word up to a `:` that a valid tilde-prefix follows, then the prefix. Unchanged: `echo a:~/b`,
> `"a:~/b"`, `a\:~/b`, `a:\~/b`, `a:~"x"`, and array elements (`(a:~/b)`, which bash leaves).
> Not yet: `[1]=a:~/b` inside `( … )` (an element, not an assignment, in this grammar), a value
> continued by a backslash-newline before the `:`, and `echo a=b:~/c` (bash's non-POSIX expansion
> of assignment-like arguments). node-types: unchanged. Case: `test/corpus/fork_additions.txt`.
> Real code against fork.22: 3,000 files, 0 regressions, 0 changed; the 5 local files with such a
> value: 4 trees changed, only by more `tilde_expansion` and `word` nodes. `tree-sitter fuzz`
> (seed 1): 0 failures. Parse states 13,311 → 13,523 (+1.6 %), large states 1,452 → 1,452.
> **fork.24 (reported cases):**
> 1. A here-document body that holds an expansion is covered by its children: every stretch of text
>    is a `heredoc_content` with its real range. Upstream kept the text before the first expansion in
>    the hidden beginning token (no node), skipped a line break that came first (after `hello $x` the
>    line break had no node, and an empty `heredoc_content` sat on the delimiter's line), and skipped
>    an empty first line and the blanks (or `<<-` tabs) that start the first line. The scanner now
>    returns that first text as `heredoc_content` and gives the hidden beginning only to a body that
>    starts with an expansion, zero-width; a body without expansions stays one `heredoc_body` leaf.
>    Also: the delimiter is a whole line (`${x}EOF` is text; with `<<-` a delimiter after an expansion
>    on the same line still ends the body), and a `$` that starts no expansion no longer marks the
>    body's parts as started.
> 2. Fields on each child, not on a hidden repeat: `value` of `for`/`select` (`for x in a b c`),
>    `redirect` of commands and statements, and `initializer` / `condition` / `update` of `for ((…))`.
>    Trees and node types are the same; a query such as `(for_statement value: (word) @w)` now
>    matches every word (runtimes up to 0.27 stop at the first child under a field on a hidden rule;
>    tree-sitter#6042 fixes it on master). Not moved: the `redirect` of the here-document rules,
>    which would cost +18.7 % parse states.
> node-types: unchanged. Cases: `test/corpus/fork_additions.txt` (8 here-document, 1 field); 9
> upstream/fork here-document expectations gain the first `heredoc_content`. Real code against
> fork.23: 3,000 files, 0 regressions, 232 trees changed, only by more `heredoc_content` nodes (760);
> 2 files with errors have fewer error nodes. `tree-sitter fuzz` with seeds 1, 2 and 3: 0 failures.
> Parse states 13,523 → 13,636 (+0.8 %).
> **fork.25:**
> 1. A single-quoted part of a `=~` regex is literal text up to its closing quote: its brackets and
>    parentheses no longer open or close a group (`[[ $l =~ '^  ([^ ]+) \(([^)]+)\)' ]]`). Upstream
>    counted the `)` of `[^)]`, ended the regex inside the quotes and gave a MISSING `]]`.
> 2. Redirections with no command may end with a here-document (`>&2 <<-EOF`, `2>&1 <<EOF`), as bash
>    accepts; upstream read `<<` as two `<` redirections and took the body for commands.
> node-types: unchanged. Cases: `test/corpus/fork_additions.txt`. Real code against fork.24: 3,000
> files, 0 regressions, 0 changed; ASan: 0 findings. `tree-sitter fuzz` with seeds 1, 2 and 3:
> 0 failures. Parse states 13,636 → 12,927 (−5.2 %).
> **Smoke set:** Bash 5.3, 17 synthetic files — indexed/associative arrays, `[[ ]]` with `=~`,
> `(( ))`/`$(( ))`/`let`, process substitution, heredocs (`<<EOF`, `<<-EOF`, `<<'EOF'`,
> `<<"EOF"`, piped, inside `$( )`), here-strings, parameter expansions (`${v:-d}`, `${v//a/b}`,
> `${v^^}`, `${v@Q}`/`@E`/`@P`/`@A`/`@a`/`@U`/`@u`/`@L`/`@K`/`@k`, `${!ref}`, `${!pre*}`,
> `${#arr[@]}`, `${arr[@]:1:2}`), `case` with `;&`/`;;&` and extglob patterns, both function
> syntaxes, `coproc`, `mapfile`/`readarray`, `local -n`, brace expansion, `$'…'`, `$"…"`,
> `select`, `trap`, subshells, `|&`, `&>`, `>&2`, `{fd}>`, `<>`, nested command substitution in
> strings, `set -euo pipefail` scripts, Bash 5.1/5.2 additions and Bash 5.3 `${ …; }` /
> `${| …; }` — 0 ERROR / 0 MISSING nodes (`cargo test` gate: `!root.has_error()`).
> **Known gaps:** a here-document followed on its line by `; then`, `; do` or `; }`
> (`if grep -q x <<EOF; then`, `{ cat <<EOF; }`) is an ERROR, as in fork.14: the rest of the line
> is nested in the `heredoc_redirect`, so the keyword or brace that closes the enclosing command
> cannot be reached. Reading here-document bodies as extras, as tree-sitter-ruby does, would fix
> it but changes the tree of every here-document; none of the 29,017 files has it. Also an ERROR:
> `${a: -$n}` (a blank, then an expansion as the offset), and constructs seen only in ble.sh:
> names glued to more text in arithmetic (an expansion followed by digits or a name is read since
> fork.21),
> nested subscripts outside arithmetic (`${a[b[1]]}`),
> `${v:$'1'}`, some function names with braces, and `{ time ( a ) }`, which fork.14 parsed
> (covering it again costs 47 % more parse states). An unquoted `\$` in a backtick substitution
> is still read as an escaped `$` (bash removes the backslash, then expands). Clean although bash
> rejects them: placeholders such as `<x y>` at the end of a line, whose `>` takes the next line's
> first word (11 files), CRLF scripts, where bash reads the CR as part of a word (6), and a
> gettext call `_("…")` (1). The parked snippets of fork.12 and fork.13 (`test/corpus_gaps/`) are
> all fixed (fork.14) and the folder is gone.
> Notes: only numeric ranges `{1..10}` become `brace_expression` (`{a,b}` stays words).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fixes + regenerated sources + Rust binding/test diff, rebased onto
> upstream when it moves; each fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending.

# tree-sitter-bash

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-bash/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-bash)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-bash)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-bash)

Bash grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

## Development

Install the dependencies:

```sh
npm install
```

Build and run the tests:

```sh
npm run build
npm run test
```

Run the build and tests in watch mode:

```sh
npm run test:watch
```

### References

- [Bash man page](http://man7.org/linux/man-pages/man1/bash.1.html#SHELL_GRAMMAR)
- [Shell command language specification](http://pubs.opengroup.org/onlinepubs/9699919799/utilities/V3_chap02.html)
- [mvdnan/sh - a shell parser in go](https://github.com/mvdan/sh)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-bash/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-bash?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-bash?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-bash?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
