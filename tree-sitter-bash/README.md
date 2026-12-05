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
> - Rust crate: version 0.25.1 kept, `links = "tree_sitter_bash"`, `cc` 1.1 → 1.2;
>   `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`, `NODE_TYPES`, `HIGHLIGHT_QUERY`) —
>   its doc example now parses Bash 5.3 code; `bindings/rust/build.rs` unchanged (C11, `parser.c`
>   + `scanner.c`). Only `tree_sitter_bash` and `tree_sitter_bash_external_scanner_*` are exported.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 100/100 (136/136 with the fork cases).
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
> **Smoke set:** Bash 5.3, 17 synthetic files — indexed/associative arrays, `[[ ]]` with `=~`,
> `(( ))`/`$(( ))`/`let`, process substitution, heredocs (`<<EOF`, `<<-EOF`, `<<'EOF'`,
> `<<"EOF"`, piped, inside `$( )`), here-strings, parameter expansions (`${v:-d}`, `${v//a/b}`,
> `${v^^}`, `${v@Q}`/`@E`/`@P`/`@A`/`@a`/`@U`/`@u`/`@L`/`@K`/`@k`, `${!ref}`, `${!pre*}`,
> `${#arr[@]}`, `${arr[@]:1:2}`), `case` with `;&`/`;;&` and extglob patterns, both function
> syntaxes, `coproc`, `mapfile`/`readarray`, `local -n`, brace expansion, `$'…'`, `$"…"`,
> `select`, `trap`, subshells, `|&`, `&>`, `>&2`, `{fd}>`, `<>`, nested command substitution in
> strings, `set -euo pipefail` scripts, Bash 5.1/5.2 additions and Bash 5.3 `${ …; }` /
> `${| …; }` — 0 ERROR / 0 MISSING nodes (`cargo test` gate: `!root.has_error()`).
> **Known gaps:** a backtick substitution inside double quotes is lexed once, so its second
> level of escapes is not undone (`` "`eval echo \"\\${${p}_x}\"`" ``, `` "`find \\( … \\)`" ``);
> a here-document opened in a pipeline whose line ends with `&&` after a later command
> (`cat <<E | x &&`). The parked snippets of fork.12 and fork.13 (`test/corpus_gaps/`) are all
> fixed (fork.14) and the folder is gone.
> Notes: `{fd}>file` parses without error but the `{fd}` name is a plain `concatenation`
> argument; only numeric ranges `{1..10}` become `brace_expression` (`{a,b}` stays words).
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
