# tree-sitter-dart (fork)

> **Provenance (fork):** forked from <https://github.com/UserNobody14/tree-sitter-dart>
> (commit `be07cf7118d3dba06236a3f19541685a68209934`, 2026-07-06) — the canonical,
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
> already ABI 15 upstream; external C scanner kept verbatim. Grammar changes: see fork.13.
> Corpus: 206/206 (upstream 197 + 9 fork.13 cases in `test/corpus/primary_constructors.txt`);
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
