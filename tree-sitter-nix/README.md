# tree-sitter-nix (fork)

> **Provenance (fork):** forked from <https://github.com/nix-community/tree-sitter-nix>
> (commit `3d0173d903e630b6e14d17f1cf79488791379ded`, 2026-06-25).
> **Changes vs upstream:** `parser.c` regenerated with tree-sitter-cli 0.25.10
> (ABI 13 -> 15); crate version aligned to `0.25.0` for this fork line (upstream is
> `0.3.0`); `tree-sitter` dev-dependency pinned `>=0.23` -> `0.25`; edition 2018 -> 2021;
> upstream parse corpus moved `corpus/` -> `test/corpus/` (CLI 0.25 layout); added a
> synthetic smoke-test corpus (`test/corpus_smoke/`, 12 files: attrsets, let/in, functions,
> mkDerivation, flakes, conditionals, strings/indented strings, lists, with/inherit,
> operators, recursion, NixOS modules) and `tests/smoke.rs`. External C scanner kept
> verbatim. No grammar-rule changes. Package name `tree-sitter-nix` kept verbatim.
> Upstream parse corpus: 54/54; smoke corpus: 0.00% error nodes. Known: one pre-existing
> upstream *highlight-query* test failure (`property` vs `variable` capture naming) — a
> queries issue, not a parse issue, kept as-is.
> **Rebase policy:** regen/tests diff, rebased onto upstream when it moves; retired if
> upstream publishes an equivalent 0.25-line crate.
> **Upstream PR:** pending (regen + corpus layout are upstream-PR material).
> **fork.14 node-types completeness:** the `word` token `keyword` is hidden as `_keyword`: no rule uses it
> (every match is one of the keywords), so it was a visible named symbol with no `node-types.json` entry.
> Only its name and visibility change in `parser.c` (same tables); node-types.json unchanged. Local corpus
> (163 files) against fork.13: 0 regressions, 0 changed trees. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> **fork.14 highlights:** the highlight test `test/highlight/basic.nix` passes again (it had failed since fork.7).
> tree-sitter-highlight gives the LAST matching pattern precedence for a node (and for nodes with the same
> range); the upstream query was ordered for first-match. `queries/highlights.scm` now lists the patterns in
> reverse order, a call `lib.f x` ranks above the attribute-select pattern, and the builtin names
> (`builtins`, `true`, `import`, ...) apply only to references (`variable_expression`), so `builtins.true`
> reads `true` as an attribute. `tree-sitter.json` names the highlights and injections queries.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-nix

[![Build Status](https://github.com/nix-community/tree-sitter-nix/actions/workflows/nix-github-actions.yml/badge.svg)](https://github.com/nix-community/tree-sitter-nix/actions/workflows/nix-github-actions.yml)

Nix grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
