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
>      `\u` and left the four digits in the following `string_content`). A surrogate pair is two
>      adjacent `escape_sequence` nodes. (fork.15) A `\u` without four hex digits is an error
>      (RFC 8259 section 7); upstream and the earlier forks accepted a bare `\u`.
>   2. (fork.13, reverted in fork.14) fork.13 accepted a trailing comma after the last member of an
>      object or array. Neither RFC 8259 nor upstream accepts it, and it hid the error a strict
>      JSON reader reports, so fork.14 restores the upstream `object` / `array` rules: `{"a": 1,}`
>      gives an `ERROR` holding the comma, `[1, 2,]` a `MISSING number` (exactly as upstream).
>      Comments stay accepted. Use `tree-sitter-jsonc` for JSONC files (tsconfig, VS Code
>      settings, devcontainer) that rely on trailing commas.
>   3. (fork.15) Whitespace is the four RFC 8259 characters (space, tab, line feed, carriage
>      return); upstream's `/\s/` also took form feed and vertical tab, which a JSON reader
>      rejects. A byte order mark at the start of a file is skipped by the runtime (RFC 8259
>      section 8.1 lets a parser ignore it); anywhere else it is an error, as before.
>   4. (fork.15) A fraction needs at least one digit (RFC 8259 section 6): `1.` and `1.e5` are
>      errors, as in a strict JSON reader; upstream accepted them.
>   New corpus cases: `test/corpus/fork_additions.txt` (9 cases; fork.15 removed the invalid
>   `"\u12"` from the fork.13 case "Unicode escapes" and added 4 cases).
> - **fork.14 trailing commas are errors again** (see 2. above): node-types unchanged. Real code,
>   the full local corpus (122,311 `.json` files) against fork.13: 120,770 → 120,434 clean, 0 files
>   fixed, 0 clean trees changed; the 336 files that now have an error all contain a trailing
>   comma: 228 JSONC tool configs (`tsconfig*.json`, `.vscode/*.json`, Docusaurus
>   `_category_.json`, `devcontainer.json`, ...), 55 "must reject" fixtures and 53 data files
>   read by lenient parsers.
> - **fork.15 checked against Python's `json` module** (items 1, 3 and 4): node-types unchanged,
>   parse table unchanged (32 states). Every file of the full local corpus (122,311 `.json` files)
>   that both parsers accept gives the same value tree (118,559 files). Against fork.14: 120,434 →
>   120,406 clean, 0 fixed, 0 clean trees changed; the 28 files that now have an error are
>   JSONTestSuite "must reject" fixtures (14 names such as `n_number_2.e3.json`,
>   `n_string_incomplete_surrogate.json`, `n_structure_whitespace_formfeed.json`, 2 copies each).
> - Rust crate: version 0.24.8 → 0.25.0, `links = "tree_sitter_json"`, `cc` 1.2, dev-dependency
>   `tree-sitter` 0.25; `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHTS_QUERY`) — its doc example now parses a real document (upstream's was empty);
>   `bindings/rust/build.rs` unchanged (C11, `parser.c`; no external scanner). Only
>   `tree_sitter_json` is exported from the compiled object (no clash with `tree_sitter_json5` /
>   `tree_sitter_jsonc` in this repository).
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 7/7 (16/16 with the fork cases).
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
> empty document, a leading byte order mark and unescaped control characters inside strings (a
> string pattern without them would also refuse the runtime's code for invalid UTF-8 and break
> files that parse today); it rejects trailing commas (as upstream; fork.13 accepted them), `NaN`,
> single quotes, unquoted keys, leading zeros, lone commas, invalid escapes, `\u` with fewer than
> four hex digits, `1.` (fork.15) and form feed or vertical tab between tokens (fork.15).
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
