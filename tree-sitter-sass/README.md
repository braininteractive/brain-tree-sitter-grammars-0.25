
> **@each comma-list fix (2026-07-17, fork.5):** `@each $x in a, b, c` (bare comma-list
> iterable) now parses — the iterable position accepts `sep1(',', value)`. Corpus 43/43
> incl. new regression test; the former "@each comma lists don't parse" gap is closed.
# tree-sitter-sass

> **Provenance (fork):** forked from <https://github.com/bajrangCoder/tree-sitter-sass>
> (commit `fb280c4`, 2026-01-18). This is the **indented `.sass` syntax** (indentation
> instead of braces, newlines instead of semicolons) — distinct from the braced `.scss`
> syntax, which is covered by a separate grammar.
> **Changes vs upstream:** created the Rust binding set from scratch (upstream shipped no
> Rust crate): `Cargo.toml`, `bindings/rust/lib.rs` exposing
> `pub const LANGUAGE: tree_sitter_language::LanguageFn`, and `bindings/rust/build.rs`
> compiling `parser.c` + the external indent/dedent `scanner.c`. `parser.c` regenerated
> with tree-sitter-cli 0.25.10 (ABI 15); `src/node-types.json` committed; added a synthetic
> smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`. Grammar changes: fork.5
> (above) and fork.13.
> **Rebase policy:** grammar diff since fork.5, rebased onto upstream when it moves.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13:** real-world fixes in `grammar.js` and `src/scanner.c` (node-types additive only:
> no new kinds; existing kinds only gain children). Now parsed: selector lists continued over
> several lines, and lists and maps over several lines inside parentheses (a newline is
> whitespace wherever no statement can end); `a:hover` with nested children told from a
> `color:red` declaration as Sass does (no space after the colon, and children or a trailing
> comma); the descendant combinator before `.`/`#`/`&`/`[`/names, `ul > li`, `li + li`, `> a`,
> `:has(> img)`, a trailing `>`; a `;` ending a line; a last line without a newline;
> `#{$a}-#{$b}`; a string holding the other quote (`'<svg a="b">'`); function names as words
> (`transition: color 1s`, `round`, `[type=url]`); unquoted `@import a/b`, `@import ~pkg/x`;
> escaped names (`\:root`, `.sm\:flex`); `url(fn(…))`, `url(/a/#{$b}.png)`, `url(#{$a}.woff2)`;
> `var(--x-#{$y})`; keyword (`f($a, $b: 1)`) and `=` arguments; space lists in `+mixin(all 1s)`
> arguments and map values; empty `()`; `(#{$f}: #{$v})` media features;
> `:nth-child(#{$i}+1)`; `@-moz-document url-prefix()`; `progid:…` filters; `*zoom`; `/*`
> comments without `*/` running over indented lines. A leading combinator comes from the
> scanner, so error recovery stays linear (the 50k-deep tag input took 205 s before). Clean
> files: local corpus 44.0% (238/541) → 99.8% (540/541) of all files, 44.1% → 100% (540/540)
> of valid ones (valid = dart-sass's parser accepts it; the one left is a test fixture of broken
> Sass); sphinx_rtd_theme + furo + css-loader + wysiwyg.css + luda 27/384 → 383/384 (376/376
> valid); wyrm + vital + frow + newsroom + IsometricSass + active_skin + gameboy.github.io
> 79/160 → 159/160 (150/150 valid).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

A [Tree-sitter](https://tree-sitter.github.io/) grammar for **Sass indented syntax** (`.sass` files).

## License

MIT

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
