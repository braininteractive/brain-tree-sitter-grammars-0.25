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
> **fork.15 (cross-check against the Kotlin compiler's parser):** every local `.kt`/`.kts` file
> (10,224), and 71,749 files freshly cloned from 89 projects (17 rounds, deleted after), were also
> parsed with the PSI parser of the Kotlin 2.5.0 compiler (`KtPsiFactory`, parse only) and the trees
> compared (declarations, calls, bindings, statements, lambdas, annotations, nesting); every
> disagreement was fixed or classified. Local files that agree with the compiler: 6,219 → 9,957 of
> 10,224 (left: 266 Qute templates and 1 file with the known gap below); in the last two rounds
> every valid file agreed but for that gap and a lambda on the line after an expression, fixed
> since. Full local corpus against fork.14: 9,958 → 9,958 clean, 0 regressions, 3,742 changed trees,
> all from the fixes below (by cause; a file may have several: a trailing lambda joins the call of
> its arguments 2,715, `$name` read as an interpolation 1,719, prefix vs postfix operators 673, a
> local declaration after an annotation with arguments 301, `break`/`continue` 282, type arguments
> after an expression 32, the range of `!in` 29, the class body after a delegate 26, annotated
> statements 11, a lambda on the line after an expression 3, six more with 1 or 2 files; 8 Qute
> templates get 1 more error node). `grammar.js`, `src/scanner.c`; node-types additive (new kinds
> `break_expression`, `continue_expression`; some kinds allow more children, e.g. a loop in
> `if_expression`, `modifiers` in `backing_field`), except that `callable_reference` no longer lists
> a `type_modifiers` child, which only mis-parses produced (`@A X::class.java` is an
> `annotated_expression`, as in the compiler); STATE_COUNT 12,186 → 11,126 (−9%), parser.c 25.5 →
> 22.2 MB, parse speed up (paired runs over the 10,224 files, 10 each: 3.63 s → 3.07 s CPU, −15%;
> realworld 10.1 → 13.4 MB/s, median of 3).
> Fixes (Kotlin grammar rule names): `break` and `continue` (`@label`) are jump expressions
> (`jumpExpression`; upstream defined them but never reached them); loops are statements wherever a
> statement may stand: an `if` branch (`if (a) for (…) f() else g()`), annotated (`@A for (…)`), a
> body on the next line (`controlStructureBody`), and `for`, `while`, `do`, `break`, `continue` are
> reserved words like the other hard keywords; a body `@A { … }` is an annotated block, not a
> lambda; postfix operators bind tighter than prefix ones (`-a.b()`, `!x!!`;
> `prefixUnaryExpression`); a trailing lambda belongs to the call of its arguments, also on the next
> line (`get("/")` then `{ … }`, also after type arguments; `callSuffix`), while after any other
> expression a line break before `{` ends the call, as in the compiler (`x = y` then `{ … }` is a
> lambda of its own, and so is `return` then `{ … }`; `annotatedLambda`, `jumpExpression`); type
> arguments follow any postfix expression, a literal or a parenthesized callee (`b ?: c<T>()`,
> `"k"<Int>()`) and a callable-reference receiver may have them (`Map.Entry<K, V>::key`) or be
> nullable at the end of a statement (`String?::length`), and an annotation before a callable
> reference annotates the whole expression; any word is a segment of a qualified type (`x as
> io.internal.Impl`, `a.data::class`); `as T?.() -> R` is a function type (the compiler never joins
> `?.` inside a type); the annotations of a statement cover all of it (`@Suppress("X") a = b`); a
> local declaration after an annotation with arguments on its own line; a parenthesized expression
> after an annotation with arguments (`f(@A("x") (b as T))`); `class A : I by d { … }` and `by (e) {
> … }`: the braces are the class body; modifier and soft keywords as names where they cannot be
> modifiers (`val inline = 1`, `sealed.x()`, enum entries `public`, `data`, `companion`,
> qualified-type segments), a modifier alone on its line before a declaration (`sealed` then `class
> A`); `!inSequence`, `!is_ready` are negated names (only `!in`/`!is` + non-name char is the
> operator); Kotlin 2 destructuring (`val [a, b] = l`, `val (n = name) = p`, `(val a = x, var b) =
> p`, in lambdas `{ [a, b] -> }`, `{ (val n = name) -> }` and in `for` loops), a typed destructured
> lambda parameter (`{ (k, v): Entry<K, V> -> }`); `$name` right after `$` is always an
> interpolation, also before text (`"$name, …"`), and so are `$this` and `` $`a b` ``; `$"…"`, and
> dollar runs that open no interpolation in multi-dollar strings (`$$"5$$"`); `_` runs in numbers
> and before `u` (`1__000`, `0b1_u`); the `all:` use-site target; explicit backing fields with
> modifiers or only a type (`lateinit field: T`); annotated context parameters; `catch (e: E,)`;
> `x.(f.block)()` (`navigationSuffix`).
> Scanner (line breaks): `-x`, `++x` and a block comment start a new statement on a new line;
> `catch`/`finally` on the line after a `catch` block continue the `try`; `return importList[i]` (a
> name starting with `import`); a local property takes no accessor (`val set = s` then `set`); an
> accessor after `;` on the same line (`var x = 0; private set`); a primary constructor on the next
> line (`class A` then `(val x: Int)`); the type or body of an accessor on a later line or after a
> comment, as in Kotlin (`get()` then `{`, `set(value) // why` then `= …`); `as? T?` before a
> comment; a NUL byte inside a block comment.
> Corrected upstream test (same name, tree fixed in place): `Loops` (declarations.txt: `break`,
> `break@loop` are `break_expression`s, `jumpExpression`). Corrected fork tests
> (fork_realworld.txt): `Variables and functions named get, set, where, by` (`get("/") { … }` is one
> call, `callSuffix`) and `Dollar run without a name in a multi-dollar string` (`\"` after a dollar
> run is an escape). New corpus cases `test/corpus/fork15-xcheck.txt` (53) and
> `fork15-xcheck-nul.txt` (1, holds a raw NUL byte); corpus 98/98 (upstream 22/22). The last parked
> gap (a typed destructured lambda parameter) is fixed, so `test/corpus_gaps/` is gone.
> **Known gaps (fork.15):** an annotation before an expression that goes on to the next line (`@A
> "k"` then `to v`) covers all of it (1 of the 10,224 local files); the compiler annotates only the
> first operand, by a rule that depends on the statement position, and the precedence-only forms
> tried break annotated declarations or valid files. Found by synthetic probes (no local file): a
> class body on the line after a delegate other than a name, a member, a call, `this`, a
> parenthesized or an `as` expression (`by v!!` then `{`) is read as a lambda after the class
> (fork.14: a lambda of the delegate), since a `{` that may follow any expression there costs more
> parse states than fork.14 had.
> Differences by design: `true`, `false` and `null` are identifiers, as upstream; top-level
> statements are accepted in `.kt` files; after extra dollars (`$$$x` in a `$$` string) the
> interpolation starts at the first dollar; `f(a < b, c > d)` is two comparisons (the compiler reads
> type arguments `a<b, c>`); in `@A T.() -> Unit` the annotation stays on the receiver; `.kts`
> statements on one line need `;`, as the Kotlin grammar says (the compiler's script mode accepts
> `group "x"`).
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
