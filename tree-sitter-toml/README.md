# tree-sitter-toml-ng (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-toml>
> (commit `64b56832c2cffe41758f28e05c756a3a98d16f41`, 2024-12-03).
> **Changes vs upstream:** `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15);
> crate version aligned to `0.25.0` for this fork line (upstream crate `tree-sitter-toml-ng`
> is `0.7.0` — deliberate: consumed only as a git-tag dependency; never publish to a registry
> under the upstream name); `tree-sitter` dev-dependency bumped 0.24 -> 0.25; added a
> synthetic smoke-test corpus (`test/corpus_smoke/`, 12 files) and `tests/smoke.rs`.
> Package name `tree-sitter-toml-ng` kept verbatim — drop-in replacement for the crates.io
> release. Grammar and scanner fixes (`src/node-types.json` unchanged by them), found by
> comparing the trees with Python's `tomllib` and the toml-test suite:
> 1. (fork.15) A line-ending backslash may be followed by spaces or tabs before the newline
>    (TOML 1.0); upstream required the newline right after `\`.
> 2. (fork.15) A multi-line string closed by six or more quotes (`"""a""""""`) was accepted; at
>    most two quotes may precede the closing delimiter (`src/scanner.c`).
> 3. (fork.15) The year of a date is exactly four digits (RFC 3339 `date-fullyear`); upstream
>    took any count.
> 4. (fork.15) `\uXXXX` and `\UXXXXXXXX` must be Unicode scalar values (no surrogates, nothing
>    past 10FFFF).
> 5. (fork.15) TOML 1.1.0 syntax is accepted besides TOML 1.0.0: the `\e` and `\xHH` escapes,
>    times without seconds (`07:32`, `1979-05-27 07:32`), and newlines, comments and a trailing
>    comma inside inline tables. The inline table's contents are a hidden rule: the parse table
>    grows by 9 states (152 -> 161), where a copy of `array`'s layout cost 61.
> Corpus cases: `test/corpus/fork_additions.txt` (7 cases). Upstream corpus: 18/18 (25/25 with the
> fork cases); smoke corpus: 0.00% error nodes.
> Real code (fork.15): every file of the full local corpus (3,787 TOML files) that `tomllib` and
> this grammar both accept gives the same typed values; toml-test valid files 252/266 → 266/266.
> Against fork.14: 3,717 → 3,717 clean, 0 regressions, 0 clean trees changed.
> **Rebase policy:** grammar and scanner fixes + regen/tests diff, rebased onto upstream when it
> moves; each fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending (link will be added here once opened).

# tree-sitter-toml

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-toml/actions)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![npm][npm]](https://www.npmjs.com/package/@tree-sitter-grammars/tree-sitter-toml)
[![crates][crates]](https://crates.io/crates/tree-sitter-toml-ng)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-toml/)

A tree-sitter parser for TOML files.

## References

- [TOML v1.0.0](https://toml.io/en/v1.0.0)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-toml/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/%40tree-sitter-grammars%2Ftree-sitter-toml?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-toml-ng?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-toml?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
