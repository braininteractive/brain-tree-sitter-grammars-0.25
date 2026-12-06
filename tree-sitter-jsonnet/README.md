# tree-sitter-jsonnet

> **Provenance (fork):** forked from <https://github.com/sourcegraph/tree-sitter-jsonnet>
> (commit `ddd075f`, 2024-08-15).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> added `tree-sitter.json` (required by tree-sitter-cli 0.25 to emit ABI 15);
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15); external C
> scanner (`src/scanner.c`) kept and still compiled by `bindings/rust/build.rs`;
> **fixed a thread-safety bug in the external scanner** (state lived in file-scope
> globals instead of the per-parser payload, so parsers on different threads raced
> and intermittently mis-parsed strings — state moved into a heap-allocated
> `Scanner` struct returned by `..._create`);
> added a synthetic smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`.
> Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.13 (real-world clean rate):** grammar and scanner fixes (node-types additive: new kind `importbin`): object comprehensions with a comma before `for` or object locals around the field (GLR); `importbin`; verbatim strings `@'..'` / `@".."` (no escapes, doubled quotes) through a new external token; strings spanning lines. Clean files: local corpus 2846 → 2882 of 2893 (all valid files; the 11 left are 7 empty files and 4 with syntax errors); grafonnet + kubernetes-mixin + node_exporter + loki 1484 → 1484 of 1484; google/jsonnet + grafana/jsonnet-libs + kube-prometheus 1513 → 1528 of 1542 (the 14 left are `error.parse.*` tests).
> **fork.15 (reference cross-check):** compared with go-jsonnet's lexer and parser (tokens, the span
> of every binary operator and call) on the local corpus: 2862 → 2882 of the 2882 files go-jsonnet
> accepts agree. Fixes: `e { ... }` (object application) binds like `e(...)`, `e[...]` and `e.f`, so
> `a + b { c: 1 }` is `a + (b { c: 1 })`; `_` between digits (`1_000`); text blocks follow
> go-jsonnet's indentation rule (the first non-blank line sets it; a line that starts with it is
> content even when it holds `|||`; the block closes at the first line that does not), in
> `src/scanner.c`. 3 cases (`test/corpus/number.txt`, `test/corpus/exprs.txt`). Parse states 397 →
> 397; node-types.json unchanged. Known leniency: invalid escapes (`"\o"`), `.5` and the number
> forms of other languages parse clean. Real code (local corpus, 2893 files): clean 100% of valid
> files before and after, 0 regressions, 20 trees change (object application).

tree-sitter grammar for JSONNET

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
