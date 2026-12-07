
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
> **fork.17 (cross-check against dart-sass's `sass-parser`, parse only; not in fork.15 or fork.16):** now
> parsed as Sass reads them: keyframe selector lists (`0%, 100%`, `#{$i}%`), keyframe blocks in a mixin or
> its content block, and any statement in `@keyframes` (`@content`, `@each`); `@extend .a, .b`; a blank
> before include arguments (`+m (bold)`) and a spread argument list (`+m($args...)`, also after a line
> break); `!important` as an argument and `! important`; nested properties without a value of their own
> (`font:` above `family: serif`); an import path holding `.`, `/`, `~` or `@` (`@import a/b.sass`, was a
> division); the arguments of `var()` as values (`var($x)`, `var(--#{$p})`, `var(var(--a))`, `var(--a,)`);
> a `//` comment that starts a statement with the lines indented below it (a comment for Sass, rules
> before), while a `/*` comment inside a value ends at its `*/` over several lines; a trailing comma that
> ends a value, `@each` or `@extend` list (a comma carries only a selector list to the next line, as in
> Sass); line breaks inside `url(…)`; a backslash before a line break in a string; `;` then a `/* */`
> comment; a combinator alone above its rules (`+`, `~`, `>`: new kind `combinator`) and a `+` glued to a
> selector in `:has(+.a)`; the branches of CSS `if()` (`if(sass($dark): a; else: b)`: new kind
> `if_branch`). Changed trees: a `-` joins a name to an interpolation only right before `#{` (`#{$a}-#{$b}`,
> `-#{$v}-x`), any other `-` is an operator or starts a name (`#{-$x}` is a `unary_expression`); a
> pseudo-class line after a nested block closes that block, as the corrected tests "Combinators" and
> "Imports, escapes and old hacks" now show. node-types additive only. Cost: 1,798 → 1,851 parse states
> (+2.9%); CPU time +1.0–1.5% on the local corpus (paired runs, noise level). Agreement with sass-parser
> (rules, declarations, at-rules, variables and their nesting) on the files both accept: local corpus
> 540/540 (as before); 31 projects in 11 rounds (1,610 files: frameworks, themes, apps, Sphinx themes,
> Compass-era plugins, 2010–2011 Rails apps, tool fixtures): identical on all but one (a Ruby Sass error
> fixture, `:bork: bork`), errors on 2 files Sass accepts (a typo, an IBM866-encoded test); the last two
> rounds brought no new kind of failure; dart-sass's own spec (sass-spec, 444 indented inputs): 316/323 →
> 364/365, inputs it accepts that gave an error 54 → 12. Still read differently: an unknown at-rule whose
> prelude is no query (`@media-screen and (…)`, a typo; `@value a #555`), nested media and supports
> conditions (`@media ((a: b) and …)`, `(not (…))`), a form feed as a line break, `--a: {…}`, `@function a`
> with its `()` on the next line, `\:nth-child(…)` at the start of a line, the `:prop: val` hack. Sass's
> indentation rules ("Nothing may be indented beneath…") are not checked. The old `:name value` property
> syntax and Sass 2's `!var = x` are Ruby Sass, rejected by dart-sass and by this grammar.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

A [Tree-sitter](https://tree-sitter.github.io/) grammar for **Sass indented syntax** (`.sass` files).

## License

MIT

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
