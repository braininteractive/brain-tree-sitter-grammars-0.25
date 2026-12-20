# tree-sitter-zsh (fork)

> **Provenance (fork):** derived from this collection's tree-sitter-bash fork at `v0.25.0-fork.23`,
> itself forked from <https://github.com/tree-sitter/tree-sitter-bash> (commit
> `a06c2e4415e9bc0346c6b86d401879ffb44058f7`, 2025-12-02; upstream crate 0.25.1). New in the
> collection at fork.24. Covers `.zsh`, `.zsh-theme`, `.zshrc`, `.zshenv`, `.zprofile`, `.zlogin`,
> `.zlogout` and extension-less zsh functions and completion files.
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15.
> **Why this base:** <https://github.com/georgeharker/tree-sitter-zsh> was evaluated first. It
> renames the shell vocabulary (`variable_ref` and others), has 30.9k parse states and a 164 KB
> scanner, and left 24 of 53 local zsh files with errors. Deriving from the Bash fork keeps the
> node kinds and fields of every construct both shells share exactly as in tree-sitter-bash, so a
> query or tool written for a Bash tree reads the same shapes here; zsh-only syntax gets its own
> kinds. Bash itself must keep refusing what bash refuses, hence a separate grammar.
> **Changes vs the Bash fork (zshmisc, zshexpn, zshparam; all checked with `zsh -n` 5.9):**
> - Parameter expansion: flags `${(j:, :)a}` → `expansion_flags` (one token; a backslash in a
>   flag argument is text: `(s:\:)`); nested expansions as the name (`${${(f)x}[1]}`); prefix
>   operators `#` `^` `^^` `=` `==` `~` `~~` `+` in braces and after `$` (`$+cmd[git]`,
>   `$=x`, `$~p`), as `operator` fields; modifiers `:h` `:t` `:r` `:e` `:l` `:u` `:a` `:A`
>   `:q` `:Q` `:P` `:c` `:s/a/b/` `:gs///` `:&` and `f`/`F:n:`/`w`/`W:s:` prefixes → `modifier`
>   (braced and unbraced, `$path:t`); `:|` `:*` `:^` `:^^` `::=` `:#` `:/` operators; bash's
>   `${!x}`, `${x@U}`, `${x,}`/`${x^}` case operators are gone (zsh errors).
> - Subscripts: unbraced `$a[1]`, `$a[2,-1]`, ranges with an `end` field, subscript flags
>   `[(r)pat]` `[(I)x]` `[(ws:,:)2]` → `subscript_flags`, patterns after flags as words, blanks
>   inside subscripts in strings; `$1[2]` is not a subscript and `$10` is parameter 10.
> - Filename generation: glob qualifiers `*(N.om[1])` → `glob_qualifiers`, glob flags `(#i)`
>   `(#b)` → `glob_flags`, pattern groups glued to words `a(b|c)*` (a `word`), numeric ranges
>   `<1-10>` `<->` (extendedglob `^x` `x~y` `a##` stay word text), `(#q…)` in conditions; groups
>   glued to an expanded part of a condition word (`[[ $a = $b(x|y) ]]`); case item patterns
>   that start with a group (`(a|b)*)` vs the item's own `(`, told apart by the scanner).
> - Statements: `repeat N`, `foreach … end`, `for x (list)`, `for a b in …`, short bodies
>   (`for f (*) print $f`, `if [[ x ]] print y`, `while (( i-- )) { … }`), brace bodies for
>   `if`/`elif`/`else`/loops, `case x { … }`, `;|`, `{ … } always { … }` → `always_statement`,
>   anonymous functions `() { … } args` / `function { … }` → `anonymous_function`, functions with
>   several names, any command as a body (`f() print hi`), `&|` `&!`, empty commands
>   (`{ ; }`), `}` closing a group without a separator.
> - Arithmetic: floats, `_` digit groups, `0b`, math functions `sin(x)` → `call_expression`,
>   character codes `##x` / `#name` (unary `operator`), output base `[#16]` `[##16_4]` →
>   `output_base`.
> - Brace ranges `{a..e}` `{-2..2}` `{1..10..2}` (`brace_expression`); `=(cmd)` process
>   substitution; `>!` `>>|` `&>|` redirections; `~[name]`; `$'…'`.
> - node-types vs the Bash fork: kinds added `always_statement`, `anonymous_function`,
>   `call_expression`, `expansion_flags`, `glob_flags`, `glob_qualifiers`, `modifier`,
>   `output_base`, `repeat_statement`, `subscript_flags`; kind removed `opaque_expansion_body`
>   (its text now has structure); `function_definition.name` may repeat.
> **fork.24 (as tree-sitter-bash fork.24):** here-document text is a `heredoc_content` node and a
> delimiter ends the body only at the start of a line (unless `<<-`); every child of a repeat has
> its field (`commaSepField`, `for … in` values, redirects). Three here-document sites keep
> fields over a repeat, the same three as tree-sitter-bash.
> **Checks:** `tree-sitter test` 274/274; the 53 local zsh files parse clean; 2,528 public zsh
> files that `zsh -n` accepts (oh-my-zsh, prezto, zinit, powerlevel10k, zsh-users plugins and
> completions, zsh's own `Functions/` and `Completion/`): 2,450 clean (96.9%; the Bash fork
> parses far fewer). Parse states 26,009 (Bash fork.23: 13,523). Fuzzed with seeds 1–3; ASan
> clean.
> **Known gaps** (each `zsh -n` valid; error nodes where they occur):
> - A group pattern that holds quotes, expansions or blanks where the Bash pattern token is used
>   (`[[ $a == ('!'|$x|case) ]]`, case items `(not ok*)`, `(a | b)`, `''(x|y)' '*`).
> - Subscript flags or nested subscripts inside a range or index (`$a[2,(r)x]`,
>   `$w[(CURRENT - 1)]`, `${s[s[(i)-S]+1]}`), and `${.name}` namespaced parameters.
> - Completion-only conditions (`[[ -prefix 1 *@ ]]`), `(( ? ))`, `(( # > 0 ))`, an output base
>   taken from a parameter (`[$fmt]`), a `}` glued to the end of a word closing a group
>   (`{cmd 'x'}`), and `a b () { … }` (several names with `()`).
> - Fixed in fork.25 here and in tree-sitter-bash: a here-document after redirections with no
>   command (`>&2 <<-EOF`, `2>&1 <<EOF`), and a single-quoted regex holding brackets or escaped
>   parentheses (`[[ $x =~ '^  ([^ ]+) \(([^)]+)\)' ]]`).
> **Licence:** MIT, © 2026 braininteractive; the tree-sitter-bash notice is kept in LICENSE.
> **Rebase policy:** follows the collection's tree-sitter-bash fork: shared fixes land there first
> and are mirrored here.
> **Upstream PR:** n/a (no maintained upstream zsh grammar is followed).

# tree-sitter-zsh

Zsh grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter), derived from
[tree-sitter-bash](https://github.com/tree-sitter/tree-sitter-bash).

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

- [zshmisc: shell grammar](https://zsh.sourceforge.io/Doc/Release/Shell-Grammar.html)
- [zshexpn: expansion](https://zsh.sourceforge.io/Doc/Release/Expansion.html)
- [zshparam: parameters](https://zsh.sourceforge.io/Doc/Release/Parameters.html)
- [Arithmetic evaluation](https://zsh.sourceforge.io/Doc/Release/Arithmetic-Evaluation.html)
- [Conditional expressions](https://zsh.sourceforge.io/Doc/Release/Conditional-Expressions.html)

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
