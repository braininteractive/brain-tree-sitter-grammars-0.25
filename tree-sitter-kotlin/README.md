# tree-sitter-kotlin-ng (fork)
> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-kotlin>
> (commit `3dea6dfa9c0129deb7c4315afbda806c85c41667`, 2025-01-16).
> **Changes vs upstream:** pin-style fork — upstream is actively maintained and already ships
> ABI 15 `parser.c` and a modern `tree-sitter-language` `LanguageFn` Rust binding. Diff is
> minimal: crate version aligned to `0.25.0` for this fork line (upstream crate
> `tree-sitter-kotlin-ng` is `1.1.0` — deliberate: consumed only as a git-tag dependency;
> never publish to a registry under the upstream name, `0.25.0 < 1.1.0` would register as a
> downgrade); `tree-sitter` dev-dependency bumped 0.24 → 0.25; added a synthetic smoke-test
> corpus (`test/corpus_smoke/`, 12 files) and `tests/smoke.rs`. Grammar changes: see fork.13.
> Package name `tree-sitter-kotlin-ng` kept verbatim — drop-in replacement for the
> crates.io release. Upstream corpus: 22/22; smoke corpus: 0.00% error nodes.
> **C-symbol rename (2026-07-17, fork.5):** grammar name changed `kotlin` -> `kotlin_ng`,
> so the exported C symbols are now `tree_sitter_kotlin_ng` /
> `tree_sitter_kotlin_ng_external_scanner_*`. Reason: crates.io's `tree-sitter-kotlin-sg`
> (pulled transitively by ast-grep-language) exports the same `tree_sitter_kotlin` symbol;
> at link time the duplicate resolved to the ABI-14 sg parser and silently broke this
> grammar (0 symbols extracted). The rename makes the two crates coexist, and `links = "tree_sitter_kotlin_ng"` (fork.6) turns any future duplicate into a hard cargo build error instead of a silent mislink. Rust consumers
> are unaffected (`tree_sitter_kotlin_ng::LANGUAGE` as before); C/FFI consumers must use
> the new symbol. Node kinds are unchanged.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **Upstream PR:** n/a before fork.13; the fork.13 fixes are upstream candidates.
> **fork.13:** real-world fixes in `grammar.js` and `src/scanner.c` (node-types additive only: new
> kinds `when_guard`, `context_parameters`, `backing_field`, `empty_collection_literal` (also a
> `primary_expression`); `modifiers` and `function_type` may
> hold `context_parameters`; `parenthesized_type` may hold `type_modifiers`). Now parsed: guard
> conditions in `when` (`is T if cond ->`, `else if cond ->`); context parameters and receivers
> (`context(log: Logger)`, `context(A, B)`, `context(C) () -> Unit`); multi-dollar strings
> (`$$"..."`, `$$$"""..."""`, up to four dollars) and raw strings ending in extra quotes; explicit
> backing fields (`field = ...`); `get` as an infix function (`insert { } get t.id`); modifier
> keywords and `dynamic` / `context` used as names (`open = x`, `private`, `suspend { }`); trailing
> commas in type parameters, type arguments and indexing; `@Composable (A.() -> Unit)`;
> `String?::plus`; `[]` in annotation arguments; an enum entry named `enum`; a dollar run that
> starts no interpolation in a multi-dollar string; a lambda starting with a parenthesized
> expression (`{ (f)(x) }`). Scanner (automatic semicolons): `get` / `set` / `field` / `where` / `by` used as
> names on a new line (`get(key)`, `set = x`, `where?.let`), soft keywords followed by digits
> (`in1`), annotated accessors and primary constructors on the next line (also with multi-line
> annotations and modifiers), members on the same line as `{ }`, two `@file:` annotations on one
> line, a line starting with `::`; and no more quadratic raw-string scanning during error recovery.
> Clean files: local corpus 96.8% (9894/10224) → 97.6% (9980/10224) of all files
> (99.1% → 100% of valid ones; the 244 left are Quarkus code templates); square/okhttp +
> JetBrains/Exposed 1601/1672 → 1670/1672 (the 2 left are Mustache templates);
> Kotlin/kotlinx.coroutines + ktorio/ktor + JetBrains/compose-multiplatform 5349/5461 →
> 5454/5461 (100% of valid files). Remaining known gaps: `test/corpus_gaps/`.
> **fork.14:** (node-types unchanged; cases in `test/corpus/fork14-realworld.txt`, 5) a dollar run
> before a multi-dollar interpolation (`$$"$$parent$$$name"`); class parameters named like
> modifiers (`vararg data: Pair`, `private vararg open: String`); the hard keywords (`as`, `class`,
> `fun`, `if`, `in`, `is`, `val`, `when`, ...) are reserved words, no longer read as names where a
> name could stand, so `@Serializable data class M(@P(id) val a: Int)` is a class declaration again
> (after `.` and `::` they still name members). Scanner: comments between an accessor's annotations
> and the accessor; a line starting with a variable named like a modifier (`actual as T`).
> Local corpus (10,224 files): every valid file clean before and after, 0 regressions on valid
> files (22 Quarkus Qute templates that happened to parse no longer do), 59 files gain the class
> declarations they had lost. Fresh repos okhttp + kotlinx.coroutines + detekt (3,887 files): 100%,
> 53 trees improved; Exposed + kotlinpoet + kotlinx.serialization (1,908): all but 2 Mustache templates.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-kotlin

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-kotlin/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-kotlin-ng)
[![npm][npm]](https://www.npmjs.com/package/@tree-sitter-grammars/tree-sitter-kotlin)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-kotlin)

Kotlin grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

## References

- [Kotlin Grammar](https://kotlinlang.org/docs/reference/grammar.html)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-kotlin/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/@tree-sitter-grammars/tree-sitter-kotlin?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-kotlin-ng?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-kotlin?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
