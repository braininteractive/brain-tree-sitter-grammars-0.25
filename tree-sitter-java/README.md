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
> - **fork.14 — valid real code parses clean** (node-types additive: `assignment_expression.left`
>   + `parenthesized_expression`; `annotation_type_body` + `record_declaration`; `record_pattern` +
>   `scoped_type_identifier`; `record_pattern_component` and `type_pattern` + `modifiers`;
>   `resource` + `this`): `when` as a name (`for (Clause when : xs)`, `import static ...when;`);
>   identifiers with any Java letter or currency sign (`€price`, `¢¥£`) and with `\uuuu0041`
>   escapes; underscore runs in hex, octal, binary and float digits (`0x1___A`, `0__2_4f`,
>   `0x2__3.4P0`); `\u005c` before a unicode escape or a quote in character literals;
>   `final` and annotations on pattern variables; qualified record patterns (`Outer.Inner(...)`);
>   `(x) += 1`; a label named like a contextual keyword (`open:`); `try (this)`; annotated array
>   dimensions before `...` (`String @A [] @B ... args`); comments between `@` and `interface`;
>   records inside annotation types. Cases: `test/corpus/fork14-realworld.txt` (7).
>   Local corpus (1,165,087 files): files with errors 1,122 → 1,104, none of them valid Java for
>   tree-sitter (1,093 Qute/Velocity/FreeMarker/PDE templates, doc excerpts, merge conflicts and
>   deliberately non-compilable tests; 6 text fixtures named `.java`; 5 with NUL bytes inside
>   string literals, which no generated lexer matches); 18 fixed, 0 regressions, 0 trees changed vs
>   fork.13. Fresh repos Lucene, Checkstyle and Micronaut (22,563 files): every compilable file clean.
> - **fork.15 — trees checked against JavaParser and javac** (node-types additive: `catch_type` +
>   `annotated_type`; token `\x1a`): each file's definitions with their nesting, imports, calls,
>   bindings, operators, literals, statements, case labels, patterns and comments, with positions,
>   compared with JavaParser 3.28 (javac 27 and 8 decide validity). Local corpus sample (30,000 files):
>   29,974 → 29,982 of 29,982 identical; five rounds of fresh repos (44,617 files, from Ant and JavaCC
>   to the OpenJDK javac tests, Error Prone, Helidon, Kafka and JRuby): every disagreement fixed or
>   explained. Parse table 1,525 → 1,488 states (guards only after patterns, below).
>   1. Reserved keywords (JLS 3.9) are never identifiers (tree-sitter `reserved` words): `@A(x = 1) package p;`
>      followed by an import was a local variable of type `package`; `@A T this` a parameter named `this`.
>   2. A reference-type cast never applies to `+`/`-` or a prefix `++`/`--` (JLS 15.16): `(a) - b` and
>      `(x.length) + 1` are a subtraction and an addition; `(short) i++` and `(T) x++` cast `i++`, `x++`.
>   3. `case null, default` (Java 21). A guard follows patterns only (JLS 14.11.1): `case R() when c:` is a
>      guarded record pattern, not a call. Upstream test `switch with guarded case` (expressions.txt)
>      corrected: `case 1 when true` is an ERROR, as in javac and JavaParser.
>   4. `switch (x) { ... };` is a switch statement and an empty statement (JLS 14.8).
>   5. `I.super::m` method references (JLS 15.13); `catch (@A E1 | @B E2 e)` (JLS 14.20);
>      `requires transitive;` (a module named `transitive`); `void _() {}` (a method named `_`, Java 8).
>   6. Text blocks whose first line starts with `//` or `/*` stay text (JLS 3.10.6); a line comment ends
>      at a CR (JLS 3.4); whitespace is exactly JLS 3.6 (no vertical tab); a final control-Z is ignored
>      (JLS 3.5).
>   Cases: `test/corpus/fork15-xcheck.txt` (14). Local corpus (1,165,087 files) vs fork.14: files with
>   errors 1,104 → 1,104, 0 regressions; 4,485 clean trees changed: 4,444 CRLF files whose line
>   comments now end before the CR, 32 casts (`(long) i++`, `(Integer.MAX_VALUE) + 1L`), 4 annotated
>   `package` declarations followed by an import, 2 `I.super::m`, 2 `switch (...) {...};`, 1 receiver
>   parameter.
> - Rust crate: version 0.23.5 → 0.25.0, `links = "tree_sitter_java"`, `cc` 1.2, dev-dependency
>   `tree-sitter` 0.25; `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHTS_QUERY`, `TAGS_QUERY`) — its doc example now parses a Java 25 snippet;
>   `bindings/rust/build.rs` unchanged (C11, `parser.c`; no external scanner). Only
>   `tree_sitter_java` is exported from the compiled object.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 108/108 (138/138 with the 30 fork cases; `switch with guarded case` corrected in
> fork.15); highlight test 17/17 assertions.
> **Smoke set:** Java 25 (final features only, no previews), 16 synthetic files covering compact
> source files with instance `main` and module imports, flexible constructor bodies, unnamed
> variables/patterns, nested record patterns, guarded pattern `switch`, sealed hierarchies, records,
> text blocks (`\s`, `\<newline>`), switch expressions with `yield`, `module-info.java`, type
> annotations, generics, lambdas/method references, enums, interfaces, try-with-resources and every
> comment kind — 0 ERROR / 0 MISSING nodes (`cargo test` gate: `!root.has_error()`).
> **Known gaps:** none found in the Java 25 smoke set or on real code (see fork.13 above). Notes: top-level fields of a compact source
> file parse as `local_variable_declaration` (upstream models `program` as statements plus methods);
> preview-only syntax (primitive patterns, the withdrawn string templates) is out of scope.
> Known limits (fork.15): a unicode escape outside a literal (JLS 3.3 translates `\u0070ublic` or
> `\u002f\u002f` before lexing; tree-sitter reads the raw text); a raw NUL character inside a literal
> (tree-sitter reads NUL as the end of the input); a type named like a contextual keyword inside a
> body (`module m = new module();`, Java ≤ 13 `yield.class`). Literals stay lenient as upstream
> (`'ab'`, `"\a"`: upstream tests `escape sequences`, `ascii escapes`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fixes + regenerated sources + Rust binding/test diff, rebased onto
> upstream when it moves; each fix is dropped once upstream ships an equivalent.
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:**
> `dimensions` of `new int[1][2][3]`. Trees and node types are the same; a query such as
> `(array_creation_expression dimensions: (dimensions_expr) @d)` now matches every one (runtimes up
> to 0.27 stop at the first child under a field on a hidden rule; tree-sitter#6042 fixes it on
> master). node-types: unchanged. Test: `tests/field_query.rs`. Parse states 1,488 → 1,501.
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
