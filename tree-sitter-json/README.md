# tree-sitter-json (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-json>
> (commit `254c42a6476413b776221e03982ac8ae159eeb72`, 2026-08-17; upstream crate 0.24.8).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (upstream shipped an ABI 14 `parser.c`).
> **Changes vs upstream:**
> - `src/parser.c`, `src/grammar.json`, `src/node-types.json`, `src/tree_sitter/parser.h`,
>   `src/tree_sitter/array.h` regenerated (the only generator-side node-types change is
>   `"extra": true` on `comment`).
> - Grammar fixes in `grammar.js`, **no node kind or field added, renamed or removed —
>   `src/node-types.json` is unchanged by them**:
>   1. `escape_sequence` lexes `\uXXXX` as one token, hex digits included (upstream stopped after
>      `\u` and left the four digits in the following `string_content`); a bare `\u` is still
>      accepted, as upstream does. A surrogate pair is two adjacent `escape_sequence` nodes.
>   2. (fork.13) A trailing comma is accepted after the last member of a non-empty object or array
>      (`{"a": 1,}`, `[1, 2,]`), as JSONC readers (tsconfig, VS Code settings, Docusaurus
>      `_category_.json`) accept it next to the comments this grammar already allows; `[,]` and
>      `{,}` stay errors.
>   New corpus cases: `test/corpus/fork_additions.txt` (2 cases).
> - Rust crate: version 0.24.8 → 0.25.0, `links = "tree_sitter_json"`, `cc` 1.2, dev-dependency
>   `tree-sitter` 0.25; `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHTS_QUERY`) — its doc example now parses a real document (upstream's was empty);
>   `bindings/rust/build.rs` unchanged (C11, `parser.c`; no external scanner). Only
>   `tree_sitter_json` is exported from the compiled object (no clash with `tree_sitter_json5` /
>   `tree_sitter_jsonc` in this repository).
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 7/7 (9/9 with the fork cases).
> **Real code (fork.13):** a local corpus of 50,000 `.json` files: 49,231 → 49,368 clean
> (98.46 % → 98.74 % of all files), 0 regressions against crates.io 0.24.8. Every one of the 632
> files that still fail is invalid JSON even for a JSONC reader (checked with a strict parser after
> removing comments and trailing commas): JSONP wrappers `({...})`, the JSONTestSuite / json.org
> "must reject" files, JavaScript object literals and JSON5 (unquoted keys, single quotes, `NaN`),
> build-time placeholders (`%%VAR%%`, `${var}`, `@@...@@`), invalid escapes, raw control
> characters, UTF-16 files and truncated files — 100 % of the valid files parse cleanly.
> Downloaded checks (deleted after use): JSON-Schema-Test-Suite + SchemaStore, 3,662 files, and
> vscode-extension-samples + starter-workflows + awesome-compose + helm-charts, 806 files — all
> clean, 0 regressions.
> **Smoke set:** RFC 8259 JSON, 16 synthetic files — nested objects/arrays, every escape
> (`\" \\ \/ \b \f \n \r \t`, `\uXXXX`, surrogate pairs), integers/fractions/exponents/negatives,
> empty containers, top-level string/number/`true`/`null`, 12-level nesting, CRLF/tab whitespace,
> raw UTF-8, `package.json`, `tsconfig.json` (no comments), GeoJSON, OpenAPI 3.1, JSON Schema —
> 0 ERROR / 0 MISSING nodes (`cargo test` gate: `!root.has_error()`).
> **Known gaps:** none. Notes: the grammar is deliberately a superset of RFC 8259 — it accepts
> `//` and `/* */` comments (`comment`, an extra), several top-level values in one document, an
> empty document, `1.`, unescaped control characters inside strings and (fork.13) trailing commas;
> it rejects `NaN`, single quotes, unquoted keys, leading zeros, lone commas and invalid escapes.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** regenerated sources + grammar fix + Rust binding/test diff, rebased onto
> upstream when it moves; the fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending.

# tree-sitter-json

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-json/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-json)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-json)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-json)

JSON grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-json/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-json?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-json?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-json?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
