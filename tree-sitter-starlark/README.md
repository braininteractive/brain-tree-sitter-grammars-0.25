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
> **fork.19 — checked against starlark-go** (`syntax.Parse` with every dialect option; one fact per
> statement: its kind, callee, argument and assignment shapes two levels deep). Local corpus: 29,957 of
> 29,957 clean before and after, 0 regressions, 0 changed trees; of the 29,941 files starlark-go reads,
> all 29,929 it accepts agree (it rejects 12 more for unknown string escapes such as `"\."`, which this
> grammar still accepts). Five rounds of fresh repos (25 projects, 23,632 files) until two rounds found
> nothing new. Parse table 2,267 → 2,266 states, 106 → 104 tokens; real-code speed unchanged
> (instructions per corpus pass); node-types unchanged. Fixes:
> 1. `assert_eq(a, b)`, `assert_ne(...)`, `assert_contains(...)`, `assert_fails(...)`, `assert_(...)` are
>    calls: of these names only `assert` is reserved (spec, Lexical elements). They were assertion
>    statements whose expression was the argument tuple.
> 2. After `assert.`, every function of starlark-go's test module (`starlarktest/assert.star`): `true`,
>    `lt` and `fail` join `eq`, `ne`, `contains`, `fails` (an error before).
> 3. A statement starting with `match` that is no match statement (`match(a, b)`, `match[0] = 1`,
>    `match - x`): `match` is no Starlark keyword, so Python's conflict that tries both readings is kept
>    (an error before).
> Cases: `test/corpus/fork15_xcheck.txt` (3). Known differences, unchanged: `assert` stays reserved as
> the spec says (`assert = module(...)` is an error; starlark-go accepts it for its own tests); type
> annotations (Buck2) and `f"..."` prefixes parse, as in Python; `type X = ...` aliases, generator
> arguments and implicit string concatenation stay errors (starlark-go rejects them too).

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
