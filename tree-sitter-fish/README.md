tree-sitter-fish
================

> **Provenance (fork):** forked from <https://github.com/ram02z/tree-sitter-fish>
> (commit `f435b0b`, 2026-04-16).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> added `tree-sitter.json` (required by tree-sitter-cli 0.25 for ABI 15);
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15); the external
> scanner (`src/scanner.c`) is unchanged and still compiled by `build.rs`; added a
> synthetic smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`.
> No grammar-rule changes.
> **Rebase policy:** binding-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13 (real-world clean rate):** the last statement may end the file without a terminator.
> node-types unchanged. Local 26 → 28/28; fish-shell share/ 1,375/1,376 (the one left: a comment
> line between `\`-continued lines). 0 regressions. The `operator.fish` highlight test also fails at
> the pre-change parser (kept as-is).
> **fork.15 — trees checked against fish** (fish 4.9.3: `fish --no-execute` decides validity,
> `fish_indent --dump-parse-tree` gives the blocks and command names with their nesting; node-types
> additive: kinds `prefixed_statement`, `variable_assignment`, `empty_for_statement`, which every
> statement position gains; `for_statement` `variable` + `variable_expansion`; `break` and `continue`
> gain an argument). Six rounds of fresh repos (74 projects, 2,552 files: fish-shell's functions,
> completions and tests, plugin managers, plugins, prompts and themes, frameworks, dotfiles, an LSP, test
> frameworks, tool integrations): every disagreement fixed or explained; rounds 5 and 6 found nothing
> new. On 2,047 files (fish-shell, oh-my-fish, tide, pure, fish-lsp and the local corpus): identical
> 1,979 → 2,031; files fish accepts with a tree error 8 → 3. Parse table 493 → 556 states.
>   1. `NAME=value` before a statement (fish 3.1): `PATH= command ls`, `x=1 for i in $x`.
>   2. Line continuation: `\` and a line break continue the line, past comment lines, also after a pipe
>      or a quoted word; outside quotes it is no `escape_sequence` (in quotes it stays one); after a blank
>      the next line starts a new word (`sleep \<newline>100`), without one the word goes on
>      (`ech\<newline>o`).
>   3. Braces (fish 4.1): a `{` where a command starts opens a block, also glued (`{echo a}`); an
>      unbalanced `}` ends a word; a command substitution glued inside a brace expansion is part of it.
>   4. `&` inside a word is a character (fish 3.5, `ampersand-nobg-in-token`): `curl https://h/?a=1&b=2`.
>   5. `|&` (fish 4.6); `>&N` and `N>|` for any descriptor; `for $name in`; `for x in` with no value
>      (its own kind, `empty_for_statement`, so that `value` stays required); `break -h`.
>   Upstream tests corrected: the 12 brace tests of `brace_expansion.txt` (`Brace Expansion - empty`,
>   `- empty no comma, single item`, `- single value`, `- with escapes`, `- with variable_expansion`, `- with
>   otherwise special characters`, `- with around string concat`, `- accepts inputs with spaces`,
>   `- expanded single var`, `- with glob`, `- with numbers`) and `List Access - inside brace expansion`
>   (`list_element_access.txt`): a brace where a command starts is now a block, as the fish 4.1.0
>   changelog says: "`{echo,echo}` or `{ echo, echo }` are no longer interpreted as brace expansion
>   tokens but as compound commands". `Command - multiline` and the five `Concatenation - ... with escape
>   sequence` tests: `\` and a line break is a line continuation (fish removes it), no escape sequence.
>   Error recovery: `Operator with comment inside - comment breaks the pipe (and other seq nodes)` now
>   parses the pipe, as fish does past the comment line. Cases: `test/corpus/fork15-xcheck.txt` (17);
>   corpus tests 119 → 136/136. Local corpus: 28/28 clean before and after, 0 regressions, 3 trees
>   changed. Highlights: `operator.fish` still fails, not a parse problem: tree-sitter-highlight
>   (>= 0.23) drops a match when a later one captures the same node, and every `test`/`[` operator match
>   captures the command name, so one operator per command is highlighted (a query cannot test the name
>   without capturing it); its `comment` result was a pattern-order problem, fixed.
>   Cost: about 4% slower (paired CPU ratio median 1.042 on the 2,047 files, instructions +3.7%): the
>   blank line continuation is an external extra, so the scanner runs in every parse state (about 2.3 of
>   the 3.7 points), the rest is the larger table; linear on an 800 KB line. `deep_tag_50k` (bar_check) times out under
>   runtime 0.25.10 as at fork.14, and passes under 0.27.1.
>   Known limits (fork.15): `time` before a block (`time { :; }`); `and`, `or`, `not`, `!` before
>   `-h`/`--help` (fish runs them as commands); a keyword split by a line continuation
>   (`buil\<newline>tin`). Design differences: quoted keywords stay strings (fish: `'while'` is
>   `while`); `and`/`or` right after `&&`/`||` stay keywords (fish: a command); `$(cmd)` as a command
>   name is accepted (fish master; 4.9.3 rejects it).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

Fish grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

### Development

Install the dependencies:

    npm install

Run the tests:

    npm run test

Run the build and tests in watch mode:

    npm run test:watch

Test parser against [fish-shell](https://github.com/fish-shell/fish-shell/tree/master/share) `/share` fish files:

    npm run test:examples

#### References
* [tree-sitter-bash](https://github.com/tree-sitter/tree-sitter-bash)
* [Fish Shell Introduction](https://fishshell.com/docs/current/index.html)

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
