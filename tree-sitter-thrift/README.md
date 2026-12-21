# tree-sitter-thrift

> **Provenance (fork):** forked from <https://github.com/duskmoon314/tree-sitter-thrift>
> (commit `68fd0d8`, 2024-04-20).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15); added a
> `tree-sitter.json` manifest (required by the 0.25 CLI to emit ABI 15); added a
> synthetic smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`.
> Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.13 (real-world clean rate):** grammar fixes (node-types additive): any (dotted) identifier as a namespace scope; annotations on `senum`; fbthrift `package;` under file annotations, `include "x.thrift" as alias`, annotated `interaction`, `sink<T>` without a final response. Clean files: local corpus 212 → 217 of 217; jaeger-idl + parquet + scrooge + hive 103 → 103 of 104 (one deliberately invalid linter test); apache/thrift + fbthrift 539 → 919 of 919.
> **fork.14 namespace:** `namespace java a.b.c` gave two `namespace` nodes (`a` under a stray `type`
> field, then `.b.c` holding two identifiers), and `namespace` had no `node-types.json` entry: it was
> `alias($._type_identifier, $.namespace)`, and `_type_identifier` is inlined, so the alias fell on each
> of its parts. The namespace is now one token, Thrift's Identifier (dots included): `(namespace)`, as
> for an undotted name. Additive: kind `namespace` added. The three corpus cases that pinned the split tree
> (`annotation.txt`, `enum.txt`, `realworld.txt`) now expect one node; new case `Dotted namespace`
> (`realworld.txt`). Parse table 948 → 942 states. Against fork.13: local corpus 217 files, apache/thrift
> 240 files: 0 regressions; 152 and 161 changed trees, all namespace declarations (the stray `type` field is
> gone; dotted names are one node: 569 + 111 `identifier` and 156 + 81 `namespace` nodes fewer, nothing
> else). Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> **fork.15 (Thrift 0.25 cross-check):** compared with the Apache Thrift 0.25.0 compiler (`--gen json`:
> namespaces, includes, typedefs, consts, enum values, fields with id, requiredness, default and type,
> services, functions, arguments, throws, annotations) and with the json that the fbthrift compiler
> wrote for its own test fixtures (definitions, fields and functions with their lines). Fixes
> (node-types additive: `namespace_declaration` may hold an `annotation_definition`; tokens `uuid`,
> `cpp_type`): annotations may be separated by `;` or by nothing (Thrift's `TypeAnnotation ...
> CommaOrSemicolonOptional`: `(a = "1" b = "2")`, `(a; b)`); type annotations after a namespace
> (`(uri = ...)` keeps `namespace_uri`); `cpp_type "..."` before the `<` of map, set and list and after
> a list's `>` (Thrift's CppType; a field named `cpp_type` right after a list type, legal in fbthrift
> only, now reads as that keyword); `#` and `//` comments end at the end of the line, a trailing
> backslash included (a field after `/// ends with \` was lost in the comment); `uuid` is a base type
> (`primitive`, Thrift 0.19+) and still a name where a name is expected. Three corpus cases now expect
> `(primitive)` for `uuid`; five new cases (`realworld.txt`). Parse table 942 → 946 states, speed
> unchanged (−3% CPU, noise). Agreement: local corpus 214/214 compiler-accepted files (0 changed trees),
> fbthrift fixtures 15/15. Fourteen fresh projects (apache/thrift, fbthrift, jaeger-idl, impala, scrooge,
> thriftgo, evernote, hive, thriftrw, thrift-typescript, thrift-parser, zanzibar, hbase, accumulo):
> 952 → 971 of 975 files clean; the rest are three deliberately invalid parser tests and a `-` in a
> namespace. Kept on purpose: strings may span lines and use any escape (fbthrift, thriftgo and Scrooge
> accept more than Apache's `\n \r \t \" \' \\`), `senum`, `slist`, `;` after a namespace, annotations
> on named types, integer ranges (checked by compilers, not by the grammar).
> **fork.29: parse speed, the lexer compiled with optimization again.** Above 300 main lexer states,
> `tree-sitter generate` turns optimization off for the whole `parser.c` (`#pragma clang optimize off`,
> GCC `O0`, MSVC `optimize("", off)`); the lexer had 713 (upstream: 170). Two tokens kept keywords out
> of the keyword lexer, so the main lexer spelled them out letter by letter: the regex that takes any
> namespace scope (fork.13) also matched the scope keywords (`java`, `rs`, ...: 49 of them), and the
> token for field and enum member names, dots allowed, overlapped `cpp_type` (fork.15), which is valid
> where a field name starts after a list type. An undotted scope that names no known generator is now
> the identifier, aliased to the same `namespace_scope` leaf, and the scope regex only takes dotted
> names; an undotted field or enum member name is the identifier itself (it was already aliased to
> `identifier`), and the name token only takes names with a dot. All keywords are in the keyword lexer
> now. Main lexer 713 → 265 states, no pragma; parse states 946 → 949; trees and node-types unchanged.
> Local corpus (217 files), timed alternately with fork.28: ×1.19 (17% fewer instructions), level with
> upstream. The main lexer must stay at 300 states or fewer. Against fork.28: local corpus 217 files,
> 0 regressions, 0 changed; AddressSanitizer: 0 findings. `tree-sitter fuzz` with seeds 1, 2 and 3:
> 0 failures. Error recovery can differ on broken input: of 9,120 copies of those files and `examples/`
> with one random edit, 497 trees differ (241 with less text under `ERROR`, 240 with more; 34,673 →
> 12,845 bytes under `ERROR` in all).

[![Build Status](https://github.com/duskmoon314/tree-sitter-thrift/actions/workflows/ci.yml/badge.svg)](https://github.com/duskmoon314/tree-sitter-thrift/actions/workflows/ci.yml)
[![Discord](https://img.shields.io/discord/1063097320771698699?logo=discord)](https://discord.gg/w7nTvsVJhm)

Thrift grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter)

Adapted from [Thrift interface description language](https://thrift.apache.org/docs/idl)
and all thrift files found at <https://github.com/apache/thrift>

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
