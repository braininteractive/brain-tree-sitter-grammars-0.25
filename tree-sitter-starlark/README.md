# tree-sitter-starlark (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-starlark>
> (commit `a453dbf3ba433db0e5ec621a38a7e59d72e4dc69`, 2024-12-04).
> **Changes vs upstream:** ABI 14 -> 15 regen (grammar extends tree-sitter-python via
> npm at generate time — consumers unaffected); version aligned to 0.25.0. Covers
> BUILD/WORKSPACE/*.bzl; added a synthetic smoke-test corpus (test/corpus_smoke/, 10
> files) and tests/smoke.rs. Upstream corpus: 93/93; smoke corpus: 0.00% error nodes
> under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **fork.14 `as_pattern_target` node-types entry:** `as_pattern` is overridden so that its `alias` field
> holds the rule `as_pattern_target: $ => prec.left($.expression)` instead of tree-sitter-python's
> `alias($.expression, $.as_pattern_target)`, for which the generator writes no node-types entry (alias
> of a supertype). Additive: one kind added. Same tree; parse table 2,260 → 2,267 states. Local corpus
> (29,957 files) against fork.13: 0 regressions, 0 changed trees. Corpus: existing `statements.txt`
> cases. Test: `tests/node_types.rs` (every visible named kind has a node-types entry). Regenerate with `tree-sitter-python@0.23.5` in `node_modules`.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE (now packaged).

# tree-sitter-starlark

[![Build Status](https://github.com/tree-sitter-grammars/tree-sitter-starlark/actions/workflows/ci.yml/badge.svg)](https://github.com/tree-sitter-grammars/tree-sitter-starlark/actions/workflows/ci.yml)
[![Discord](https://img.shields.io/discord/1063097320771698699?logo=discord)](https://discord.gg/w7nTvsVJhm)

Starlark grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter)

Adapted from the [official spec](https://github.com/bazelbuild/starlark/blob/master/spec.md)
and the [Google spec](https://github.com/google/starlark-go/blob/master/doc/spec.md)


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
