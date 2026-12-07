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
> **fork.19 — checked against rnix-parser 0.15.1** (one fact per expression, binding, inherit and
> interpolation: kind, operator, nesting, line). Local corpus: 163 of 163 clean before and after, 0
> regressions, 0 changed trees, all 163 agree with rnix before and after. Five rounds of fresh repos (26
> projects, 60,740 files, the whole of nixpkgs included) until two rounds found nothing new. Parse table
> 541 → 557 states (+3%), lexer 169 → 170 states; speed unchanged (paired CPU time 1.01×, within noise).
> node-types additive: `binary_expression` may hold the operators `|>` and `<|`. Fixes, as the Nix lexer
> and parser read them:
>
> 1. No path holds `//`, the update operator (each `/` of a path is followed by a path character or
>    `${`): `a//b`, `x //y`, `(a)//b`, `./a //b` are updates; they were paths, or applications of one
>    (`src/scanner.c`).
> 2. A home path may start with an interpolation: `~/${x}` (an error before).
> 3. Pipe operators `x |> f` and `f <| x` (experimental Nix feature `pipe-operators`), as upstream PR
>    #159 adds them: the loosest binary operators, `|>` grouping to the left, `<|` to the right (errors
>    before).
> 4. A carriage return ends a `#` comment (`\#[^\r\n]*`): `# a<CR>x = 1;` holds a binding.
>
> Cases: `test/corpus/fork15_xcheck.txt` (3), `test/corpus/fork15_cr.txt` (1; `.gitattributes` keeps its
> carriage return). Known differences: `inherit;` with no names (valid, seen only in an evaluator's
> tests) stays an error, since allowing it would make the `attrs` field of `inherit` optional; the
> deprecated "cursed or" (`[ f or ]`) is two list elements here, one call in Nix (which warns that it
> will read two); paths ending in `/`, keywords as attribute names after `.`, mixed `|>` and `<|`, and
> an empty file parse (Nix rejects them).

# tree-sitter-nix

[![Build Status](https://github.com/nix-community/tree-sitter-nix/actions/workflows/nix-github-actions.yml/badge.svg)](https://github.com/nix-community/tree-sitter-nix/actions/workflows/nix-github-actions.yml)

Nix grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
