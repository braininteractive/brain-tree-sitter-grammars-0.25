# tree-sitter-gomod

> **Provenance (fork):** forked from <https://github.com/camdencheek/tree-sitter-go-mod>
> (commit `2e88687`, 2025-10-22).
> **Changes vs upstream:** until fork.13 (see below) none to the grammar or the generated
> parser — upstream is already ABI 15 with the `tree-sitter-language` `LanguageFn` binding
> and a `tree-sitter.json`; this is a pin-style fork. Cargo package version set to `0.25.0`
> (edition 2021) with `tree-sitter = "0.25"` as a dev-dependency; added a synthetic
> smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`; doc-example now parses
> a small go.mod snippet.
> **Rebase policy:** pin-only diff, rebased onto upstream when it moves; retired if
> the upstream crates.io release catches up to HEAD.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13 (real-world clean rate):** local corpus of 4,703 `go.mod` files: **96.92% → 100%
> clean** (0 regressions against the fork.12 grammar): the `godebug` directive (Go 1.23,
> single-line and block form; new kinds `godebug_directive`, `godebug_spec`, `godebug_key`,
> `godebug_value`, fields `key`/`value`) and one-character module paths (`module _`).
> node-types.json additive only.
> **fork.15 (reference cross-check):** compared with `golang.org/x/mod/modfile.Parse` (directives,
> module paths, versions, replacements) on all local files: 4703 of 4703 files agree before and
> after. Fixes: identifiers use modfile's characters (no blank and none of `( ) [ ] { } ,`, `//`
> starts a comment, an absolute path and a trailing `/` belong to them); a quoted path (`=> "../my
> dir"`, `ignore "./a b"`) is a string literal; a block may be empty and on one line (`require ()`)
> and may hold comments and blank lines; the newline that ends a directive may be the end of the
> file (a small external scanner, `src/scanner.c`, now compiled by every binding). 4 cases in
> `test/corpus/edge_cases.txt`. Parse states 206 → 214; node-types.json additive (`file_path` may
> hold a string literal). Real code (local corpus, 4703 files): clean 100% of valid files before and
> after, 0 regressions, 69 trees change (quoted paths are `interpreted_string_literal`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

[tree-sitter][] grammar for go.mod files.

[tree-sitter]: https://github.com/tree-sitter/tree-sitter

## Status

The grammar is fairly small, and has been working well for highlighting for me. 
I expect it to evolve slightly to better fit tree-sitter best practices, but there shouldn't
be anything major. 

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
