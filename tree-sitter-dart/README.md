# tree-sitter-dart (fork)

> **Provenance (fork):** forked from <https://github.com/UserNobody14/tree-sitter-dart>
> (commit `be07cf7118d3dba06236a3f19541685a68209934`, 2026-07-06; rebased in fork.24 onto
> `0038280b774b65c1b89ba7fec50624d8baed9fe1`, 2026-10-17) — the canonical,
> actively-maintained Dart grammar. (The crates.io `tree-sitter-dart 0.2.0` tracks a
> side-fork, not this repo.)
> **Changes vs upstream:** `bindings/rust/lib.rs` rewritten from the legacy
> `pub fn language()` shape to the `tree-sitter-language` `LanguageFn` API
> (`pub const LANGUAGE`); `Cargo.toml`: `tree-sitter = "0.22.6"` hard dependency replaced
> by `tree-sitter-language = "0.1"` (with `tree-sitter = "0.25"` dev-only), version
> `0.25.0` (fork line), edition 2021, repository URL corrected (upstream scaffold pointed
> at tree-sitter-javascript), `tree-sitter.json` packaged; added a synthetic smoke-test
> corpus (`test/corpus_smoke/`, 13 files incl. null-safety, async/streams, records &
> patterns, sealed classes, mixins, extension methods, primary constructors) and `tests/smoke.rs`. `parser.c`
> already ABI 15 upstream. Grammar and scanner changes: see fork.13 and fork.24.
> Corpus: 227/227 (upstream 205 + 9 fork.13 cases in `test/corpus/primary_constructors.txt`
> + 13 fork.24 cases in `test/corpus/fork24.txt`);
> smoke corpus (13 files): 0 ERROR / 0 MISSING nodes.
> **Rebase policy:** binding/tests diff plus the fork.13 grammar diff, rebased onto upstream
> when it moves; retired if upstream publishes an equivalent 0.25-line crate with these fixes.
> **Upstream PR:** pending (binding modernization and the fork.13 fixes are upstream-PR material).
> **fork.13:** Dart 3.13 syntax in `grammar.js` (node-types additive only: new kinds
> `primary_constructor`, `primary_constructor_body_signature`; new field `primary_constructor`
> on `class_definition` and `enum_declaration`; `const_builtin` may appear in `class_definition`
> and `enum_declaration`, `final_builtin` in `representation_declaration`). Now parsed: primary
> constructors in class and enum headers (`class const Point(final int x, final int y)`,
> `class C._private(this.a, [var int b = 0])`, `enum const E(final int v) { ... }`) and their
> body part (`this : assert(...);`, `this { ... }`); `;` as a class / mixin / extension-type body
> (`class Event;`, `mixin M on B;`); abbreviated constructor heads (`new name(...)`, `new(...)`,
> `const new name(...)`, `const new(...)`, `factory name(...)`, `factory(...)`,
> `const factory name() = C;`); `final` and a trailing comma in an extension type's
> representation; `await` used as an identifier outside async functions (`'${await}x'`). Before,
> `const new(...)` gave an `identifier` named `new` and `new name();` a function whose return type
> was `new`; they are now constructor signatures. Real code: local corpus 1,719 files
> 1,358 → 1,718 clean (79.0% → 99.94% of all; 100% of the 1,718 valid files — the one left is a
> highlighter sample with a top-level `assert`, not valid Dart); downloaded set 1 (flutter/packages
> subset, felangel/bloc, rrousselGit/riverpod; 3,344 files) 3,327 → 3,328 clean (100% of the
> 3,328 valid files; 16 mason `__brick__` Mustache templates excluded); set 2 (dart-lang/sdk `pkg/`
> subset, immich-app/immich `mobile/lib`, flutter/samples; 2,921 files) 2,666 → 2,921 clean
> (91.27% → 100%). 0 regressions against the pre-change grammar.
> **fork.24:** rebased onto upstream `0038280` (upstream #105 Dart 3.12/3.13 primary and concise
> constructors, #106 Node 24, #109 single-record type commas; their corpus files, highlight query
> and CI are taken as they are). Upstream's shapes replace fork.13's where both cover the same
> syntax; each narrowing in node-types comes from upstream: a `;` body gives no `body` field on
> enum, extension and extension-type declarations (`enum_body` children no longer required);
> `constructor_signature.name` is optional (`new(...)`); `representation_declaration` gains a
> `parameters` field and its `name`/`type` become optional; `enum_declaration` type parameters
> move into a `type_parameters` field and `constant_constructor_signature` names into a `name`
> field. The three fork.13 cases in `primary_constructors.txt` that tested the fork.13 shape now
> state upstream's. Kept from fork.13: `await` as an identifier. Fixed, each checked against the
> Dart analyzer (`package:analyzer` `parseString`): (1) an arrow function is an operand, not a
> primary, so its body is the whole expression that follows, cascades included (`(p) => p..a()..b
> = 2`, `a ?? (x) => y`); before, the cascade attached outside the arrow function. (2) Patterns:
> new `logical_or_pattern`, `logical_and_pattern` and `relational_pattern` nodes (before, the
> operators and operands were flat children of the case). The upstream case "Switch statement
> relational" in `patterns.txt` expected the flat shape and was corrected in place. (3) `<` after
> an expression: a new external token decides as Dart does, opening type arguments only when the
> matching `>` is followed by `( . == != ) ] } ; : ,` or the end of input and the bracket holds only
> types (reserved words such as `this` end the lookahead): `List<int>.filled(...)`,
> `Map<A, B>.of(...)`, `await Future<void>.delayed(...)`, `f(a < b, c > -d)` and
> `f(a < this, C > (x))` now read as Dart reads them (about 330 generic calls in the local corpus
> were comparisons before). A second external token marks a local generic function
> (`T id<T>(T x) => x;`, metadata on type parameters included) only when a parameter list and a
> body follow, as the analyzer's `looksLikeLocalFunction` does; `f<int>();` stays a call. The
> lookahead is bounded (2,048 characters, 64 open brackets). (4) `x is List<Object> Function()`
> is a function type. (5) `Function` as an expression (`Function.apply(f, [])`,
> `T == Function ? a : b`). (6) Accepted: a block after `for (...)` before a statement starting
> with `(` (before, `{}` became a map literal and the loop body swallowed the next statement);
> empty record pattern `()`; configurations before `deferred as`; `@C<T>.new()` and
> `@C<T>.name()`; generic tear-off in a cascade (`..m<T>`); `external static final` fields; a
> const constructor with initializers and a body; `this.f()?`; digit separators in hex literals;
> metadata before a pattern in a for-in loop. Known gaps, all outside real code: a guard ending in
> a generic call (`when f<T>() =>`); a dotted constant used as a switch-expression pattern
> (`"Lax".length =>`); built-in identifiers used as declaration names (`operator`, `library`,
> `as`); Dart 2 case expressions (`case a + 1:`); `const .name` without arguments; a NUL byte in a
> string. Since upstream #109 (`(int)` is no longer a record type), error recovery over thousands
> of nested parentheses that form no valid code is slow (16,000 levels: 0.7 s), as it already was
> for brackets and braces. Real code, files whose projection (declarations, imports, calls, assignments,
> bindings, pattern forms, with nesting) equals the analyzer's: local corpus 1,717 files 99.83% →
> 100%; 16 public projects (16,383 files) all but one file; Dart SDK `sdk/lib` 100%,
> `tests/language` 99.98% and `front_end/testcases` 99.70%, the rest being invalid-by-design or
> Dart 2 test files.
> 0 regressions against fork.23.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-dart
This is a tree-sitter grammar written for the dart programming language. We attempt to adhere as closely as possible to the dart language spec. Initially it was started with a copy of the tree-sitter Java grammar which is why there may be a few relics included in here. For the sake of simplifying the syntax tree, many items were made inlined with tree-sitter's "underscore" method of writing rules.

# Getting Started
- Go to the project directory
- run `npm install` (first time)
- run `npm run build_init` (first time) `npm run build` (subsequent times)
- run `npm run test`

# To test a single highlight file
- run `tree-sitter highlight test/highlight/types.dart`

# To test a single test file
- run `tree-sitter test -f 'testcasefilter'`
- for example `tree-sitter test -f 'dart string literals'`

# To show the output of a parse for a sample file (for example while debugging highlight issues)
- run `tree-sitter parse path/to/file.dart`

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
