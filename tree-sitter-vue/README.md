# tree-sitter-vue (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-vue>
> (commit `ce8011a414fdf8091f4e4071752efc376f4afb08`, 2026-01-24).
> **Changes vs upstream:** upstream had already regenerated `parser.c` at ABI 15 and shipped
> a modern `LanguageFn` `lib.rs`/`build.rs`, but `Cargo.toml` still declared the legacy
> `tree-sitter = "~0.20.10"` hard dependency (crate could not build against a 0.25 runtime).
> Fixed: `[dependencies]` is now `tree-sitter-language = "0.1"` with `tree-sitter = "0.25"`
> as dev-dependency only; crate version aligned to `0.25.0` for this fork line;
> `tree-sitter.json` added to the packaged file list; added a synthetic smoke-test corpus
> (`test/corpus_smoke/`, 12 files) and `tests/smoke.rs`. External C scanner kept verbatim.
> No grammar-rule changes. Package name `tree-sitter-vue` kept verbatim.
> Upstream corpus: 10/10; smoke corpus: 0.00% error nodes.
> **Rebase policy:** binding/tests-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line crates.io release.
> **Upstream PR:** pending (Cargo.toml dependency fix is upstream-PR material).
> **fork.13:** added a self-contained `queries/injections.scm` (standard predicates only, so it runs in
> the tree-sitter runtime as well as in editors; the editor-flavoured `queries/vue/` and
> `queries/html_tags/` are kept). It names one language for every region: `<script>` (javascript,
> or typescript / tsx by `lang`), `<style>` (css, or scss / sass / less / stylus), `<template lang="pug">`,
> `{{ }}` interpolations and directive values (typescript), `style=` / `on*=` attributes, `<i18n>`
> (json, or yaml / json5) and `<docs>` (markdown). Tested from Rust in `tests/injections.rs`.
> `build.rs` now re-runs when `queries/` changes. `tree-sitter.json` repository link made a full URL.
> **fork.13 (real-world clean rate):** `src/` regenerated (CLI 0.25.10, ABI 15) against this
> repository's `tree-sitter-html` fork (fork.13) instead of npm `tree-sitter-html` 0.23.2. **Always
> regenerate it against `../tree-sitter-html`** (copy that `grammar.js` to
> `node_modules/tree-sitter-html/grammar.js` before `tree-sitter generate`), never against the npm
> package, or the external-token order of `src/scanner.c` no longer matches; Vue now
> lists its own `_node` alternatives, so the HTML base's text alternatives (`&`/`<` as text, RCDATA)
> are not inherited, and the scanner's token list gains the base's `RCDATA_TEXT`.
> Fixes, as the Vue SFC compiler accepts them: self-closing blocks (`<style scoped />`,
> `<script setup />`); anything between an end tag's name and `>` is parsed as attributes
> (`</v-container fluid>`, even a stray `</x` left before the `>`); a `>` starting a line of
> template text (`> {{ crumb }}`); text running to the end of the file (stray characters after the
> last block). node-types additions (additive only): `attribute` in `end_tag`. Upstream corpus
> 10/10 (14/14 with `test/corpus/realworld.txt`). Local corpus of 5,450 `.vue` files: **5,432 →
> 5,448 clean** (0 regressions, 0 changed trees against the pre-change `src/`); the 2 left bind
> with no expression (`:>`), which the Vue compiler rejects ("v-bind is missing expression").
> Unbiased check on fresh clones (deleted after): vuejs/docs 60/60, vitejs/vite 26/26.
> **fork.15 (cross-check against `@vue/compiler-sfc`/`@vue/compiler-dom` 3.5):** element ranges,
> attributes and directives, text and interpolations compared on 5,448 local `.vue` files: full
> agreement **5,040 → 5,445** (no file agrees less). `src/` regenerated against the fork.15 HTML
> fork. Fixes, as the Vue compiler parses them: character references in text are `entity` nodes; a
> void element ends at its start tag (text, whitespace or a comment after it belongs to the parent);
> only lower-case names are HTML elements (`<Input>`, `<Link>`, `<Col>` are components); no HTML
> implied end tags (`<p><div>` nests); `textarea`/`title` content is text, entities and
> interpolations, also when it starts with markup; the text of root custom blocks (`<docs>`,
> `<i18n>`) and of a root `<template lang="pug">` is one `text` (the scanner now produces
> `RCDATA_TEXT`); `<` inside `{{ }}`; whitespace separates shorthand directives (`:a :b`); directive
> arguments may hold `:` (`v-on:update:model-value`), start with `:` after a shorthand (`::foo`) or
> be empty before modifiers or a value (`:="attrs"`, `v-bind:="x"`, `@.stop="f"`); slot names keep
> their dots (`#item.name`, `v-slot:item.name`); namespaced component tags (`<Form.Input>`) and tag
> names with `_` or non-ASCII characters, as in the HTML fork; `{{ }}` inside a `v-pre` element is
> text (zero-width external `_v_pre` after the `v-pre` attribute); a quoted attribute value that
> starts with `<!--` is a value, not a comment. Upstream error-recovery expectation updated:
> "Directives - Dynamic Arguments" (`v-bind:['foo' + bar]="value"`, which the Vue compiler rejects)
> now recovers as a `directive_attribute` holding an `ERROR`, followed by plain attributes, a
> consequence of the argument rules above. node-types unchanged; parse states 155 → 165 (+6.5%),
> parse speed unchanged. Full local corpus (5,448 `.vue` files) against fork.14: 0 regressions (the
> same 2 files with errors); the 405 clean trees that changed are exactly the 405 files that now agree
> with the compiler: a void element followed by text, whitespace or a comment 219, character
> references 181, components named like void elements 14, shorthand directives separated by
> whitespace 14, no implied end tags 4. Upstream corpus 10/10 (33/33 with the fork cases); new
> corpus cases: `test/corpus/compiler_core.txt` (17). Notes: inside a `v-pre` element,
> directive-like attributes (`:a`, `@b`, `v-if`) stay `directive_attribute` nodes, while the
> compiler keeps them as plain attributes (telling them apart costs about 10% more parse states); a
> bare `#` (`<C #>`, the default slot) is an `ERROR`, since accepting it would make the children of
> `directive_attribute` optional in node-types.
> **fork.15 (scanner state):** as in the HTML fork, the open elements that do not fit in the
> 1024-byte serialized state are kept as a count instead of one placeholder tag each re-created on
> every deserialization (quadratic in the nesting depth); each behaves exactly as the placeholder
> did. 50,000 nested tags: 13.7 s → 0.65 s CPU. Trees unchanged on the full local corpus (5,448
> files) and on synthetic files nested past the state. New corpus case: `test/corpus/scanner_state.txt`.
> **fork.15 (lexical precedence):** a directive argument that follows without whitespace is
> preferred to an attribute name by giving the attribute name the lowest precedence
> (`token(prec(-1, …))` over the base's rule), not the argument a higher one: that also let error
> recovery read a run such as `{{{{…` as one argument, in time quadratic in its length (100,000
> `{` then `}`: 30 ms in fork.14, 2.9 s before this change, 34 ms now, CPU). Trees unchanged on the
> full local corpus and the corpus cases; parse speed unchanged.
> **fork.15 (unclosed comments):** as in the Vue compiler, a comment that is not closed runs to the
> end of the file (EOF_IN_COMMENT), instead of failing and being scanned again from every later
> `<!--` (20 KB of `<!--`: 0.54 s → 0.1 ms CPU); the dashes of `<!--` count towards `-->`, so
> `<!-->` and `<!--->` are complete (empty) comments, as the compiler reads them. Trees unchanged on
> the full local corpus (5,448 files). New corpus case in `test/corpus/compiler_core.txt`.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-vue

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-vue/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
<!-- NOTE: uncomment these if you're publishing packages: -->
<!-- [![npm][npm]](https://www.npmjs.com/package/tree-sitter-vue) -->
<!-- [![crates][crates]](https://crates.io/crates/tree-sitter-vue) -->

A tree-sitter parser for vue files.

## References

<!-- NOTE: add the grammar's references here -->

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-vue/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-vue?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-vue?logo=rust


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
