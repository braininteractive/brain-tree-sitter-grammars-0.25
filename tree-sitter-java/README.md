# tree-sitter-java (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-java>
> (commit `e10607b45ff745f5f876bfa3e94fbcc6b44bdc11`, 2025-09-14; upstream crate 0.23.5).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (upstream shipped an ABI 14 `parser.c`).
> **Changes vs upstream:**
> - `src/parser.c`, `src/grammar.json`, `src/node-types.json`, `src/tree_sitter/parser.h` regenerated
>   (the only generator-side node-types change is `"extra": true` on `line_comment`/`block_comment`).
> - Grammar fixes in `grammar.js` (Java 22–25 syntax), **no node kind or field added, renamed or
>   removed — `src/node-types.json` is unchanged by them**:
>   1. `import_declaration` accepts `module` — module import declarations, `import module java.base;`
>      (Java 25, JEP 511). Marked by an anonymous `module` child token, like `static`.
>   2. `constructor_body` lets statements precede the explicit `this(...)`/`super(...)` call —
>      flexible constructor bodies (Java 25, JEP 513).
>   3. `switch_label` accepts several patterns, `case Circle _, Square _ ->` (Java 22, JEP 456).
>   4. `spread_parameter` accepts type annotations before the ellipsis, `String @NonNull ... xs`
>      (JLS 8.4.1; upstream only accepted them after `...`).
>   5. `octal_integer_literal` accepts underscores after the leading zero, `0_17` (JLS 3.10.1).
>   New corpus cases for all five: `test/corpus/fork-modern-java.txt` (7 cases).
> - **fork.13 — clean-parse rate on real code** (no node-types change):
>   1. `\u005c` (a unicode-escaped backslash, JLS 3.3) with the next character or a second
>      `\u005c` is one escape in strings and character literals: `"\u005c""` is `"\""`,
>      `'\u005c\u005c'` is `'\\'` (common in JavaCC-generated parsers).
>   2. `@ interface` with blanks between the two tokens declares an annotation type.
>   Local corpus 49,949 → 49,951 of 50,000 files clean; the other 49 are not Java (Maven archetype,
>   Qute, FreeMarker and Eclipse templates, a generator fragment, a documentation excerpt, a source
>   with a typo, one file not in UTF-8): 100% of valid files; 0 regressions vs crates.io 0.23.5.
>   Fresh repos (not in the local corpus): Guava, Joda-Time and JavaParser (5,660 files)
>   5,657 → 5,658 clean (the other 2: a deliberately incomplete fixture and an ISO-8859-1 file);
>   Mockito, JUnit 5 and HikariCP (2,942 files) 100%. Two cases in `fork-modern-java.txt`.
> - Rust crate: version 0.23.5 → 0.25.0, `links = "tree_sitter_java"`, `cc` 1.2, dev-dependency
>   `tree-sitter` 0.25; `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHTS_QUERY`, `TAGS_QUERY`) — its doc example now parses a Java 25 snippet;
>   `bindings/rust/build.rs` unchanged (C11, `parser.c`; no external scanner). Only
>   `tree_sitter_java` is exported from the compiled object.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 108/108 (117/117 with the 9 fork cases); highlight test 17/17 assertions.
> **Smoke set:** Java 25 (final features only, no previews), 16 synthetic files covering compact
> source files with instance `main` and module imports, flexible constructor bodies, unnamed
> variables/patterns, nested record patterns, guarded pattern `switch`, sealed hierarchies, records,
> text blocks (`\s`, `\<newline>`), switch expressions with `yield`, `module-info.java`, type
> annotations, generics, lambdas/method references, enums, interfaces, try-with-resources and every
> comment kind — 0 ERROR / 0 MISSING nodes (`cargo test` gate: `!root.has_error()`).
> **Known gaps:** none found in the Java 25 smoke set or on real code (see fork.13 above). Notes: top-level fields of a compact source
> file parse as `local_variable_declaration` (upstream models `program` as statements plus methods);
> preview-only syntax (primitive patterns, the withdrawn string templates) is out of scope.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fixes + regenerated sources + Rust binding/test diff, rebased onto
> upstream when it moves; each fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending.

# tree-sitter-java

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-java/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-java)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-java)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-java)

Java grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-java/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-java?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-java?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-java?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
