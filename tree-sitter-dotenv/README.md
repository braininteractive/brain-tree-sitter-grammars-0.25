# tree-sitter-dotenv (fork)

> **Provenance (fork):** forked from <https://github.com/pnx/tree-sitter-dotenv>
> (commit `8b1dad881974a7c1a7e3cb1f55b3a9b38ddec3ec`, 2026-07-22).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0. Two upstream corpus tests use the `:cst` attribute (a CLI 0.26 feature) and
> fail under the 0.25 harness — export parsing itself verified clean by the smoke
> corpus. `${VAR}` interpolation is supported inside double quotes; added a synthetic
> smoke-test corpus (test/corpus_smoke/, 10 files) and tests/smoke.rs. Upstream corpus:
> 7/7 (+2 :cst-gated); smoke corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **fork.13:** real-file coverage. Unquoted values may join text and variables
> (`hello-${NAME}`, `$HOME/bin`, as `string` with `string_content` / `variable` children);
> `${maven.property}` placeholders accept dots and dashes; a backslash escapes the next
> character in unquoted and double-quoted values (`\$NAME`, `"say \"hi\""`); a `$` that starts
> no variable is text (`cost$`, `"$5"`, scanner token); a key without `=` (`KEY`, `export KEY`)
> is an `assignment` with no value. `node-types.json` unchanged. Real-world corpus: 441/484 →
> 484/484 files clean (91.1% → 100%); new corpus file `test/corpus/fork_additions.txt`. The two
> `:cst` cases of `test/corpus/export.txt` (a CLI 0.26 format) are rewritten as ordinary 0.25
> cases with the same inputs, so the corpus passes 15/15.
> **fork.15 (reference cross-check):** compared with python-dotenv's parser (`parse_stream`: keys
> and values) on the local corpus: 484 of 484 files agree before and after. Dialect: python-dotenv
> and docker compose (keys with `.`, `-` or a leading digit; quotes and `#` after the first
> character of an unquoted value; only a blank before `#` starts a comment). Fixes: those keys and
> values; several words around variables (`Hello world $USER`); `\'` and `\\` escapes in single
> quotes; `${NAME:-default}` and the other POSIX expansions (new `expansion` node). 1 case in
> `test/corpus/fork_additions.txt`. Parse states 58 → 64; node-types.json additive (`expansion`).
> Real code (local corpus, 484 files): clean 100% of valid files before and after, 0 regressions, 0
> changed trees.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-dotenv

tree-sitter grammar for [dotenv](https://dotenvx.com)

## Installation

[neovim](docs/neovim.md)

## Author

Henrik Hautakoski <henrik.hautakoski@gmail.com>


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
