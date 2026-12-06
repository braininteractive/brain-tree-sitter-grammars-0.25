# tree-sitter-less

> **Provenance (fork):** forked from <https://github.com/jimliang/tree-sitter-less>
> (commit `e5ae624`, 2025-10-30).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> added `tree-sitter.json` (required by tree-sitter-cli 0.25 for ABI 15);
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15); the external
> scanner (`src/scanner.c`) is compiled by `build.rs`; added a synthetic smoke-test corpus
> (`test/corpus_smoke/`) and `tests/smoke.rs`. Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13:** real-world fixes in `grammar.js` and `src/scanner.c` (still extending
> tree-sitter-css 0.20 from npm; node-types additive only: new kinds `unary_expression`,
> `container_statement`, `container_name`; existing fields and children only gain types). Now
> parsed: mixin definitions and calls with `;`-separated, named, rest and default parameters,
> a space before the parentheses, `!important`, detached-ruleset arguments (`.m({ … })`),
> namespaces (`#ns > .m()`, `#ns.m()`, `.a .b;`), calls at the top level or ending a block
> without `;`; guards (`when (iscolor(@c)) and (@a = 1), (default())`, `when not (…)`) on
> mixins and on rule sets (`& when (…)`); detached rulesets and maps as values
> (`@r: { … }`, keys such as `2xs` or `42-group`) and their calls (`@r();`); escapes
> (`~"…"`, `@keyframes ~"…"`), `e(%("…"))` and `` `…` ``; `a&`, `tr&.in`, `&-@{x}`, `&-1`;
> selectors that start (in a block) or end with a combinator and a trailing comma in selector
> lists; `:extend(a:hover)`; `each(.mixin(), { … })`; unary minus (`-@x`, `(-(@a / 2))`);
> `url('@{path}/x.png')`, `url(@{p}.woff2)` and unquoted `url(data:…)`; `@media @phone`,
> `@media min-width(@x)`, `@-moz-document url-prefix()`, `@container`, `@page :left`, range
> media features; `:has(input:checked)`, `:nth-child(2n + 1)`; IE hacks (`\9`, `\0`, `*zoom`,
> `progid:…`, `! important`), `"\\"`, stray `;`. A leading combinator comes from the scanner,
> so error recovery stays linear. Clean files: local corpus 54.5% (3087/5669) → 99.8%
> (5659/5669) of all files, 54.6% → 100% (5659/5659) of valid ones (valid = `less.parse`
> accepts it; the 10 left are two invalid files, five copies each); ant-design 4.x +
> Semantic-UI + bootstrap 3 109/408 → 408/408; iview + ng-zorro-antd + tdesign-common 525/888 →
> 887/888 (the last file is rejected by `less.parse`).
> **fork.15 (cross-check against `less.parse`, Less 4.x):** trees made right, node-types additive only
> (new kind `anonymous_mixin`; `nesting_selector`, `at_rule` and `each_statement` gain children).
> Operators take Less's precedence (`*` `/` `./` over `+` `-`, then comparisons, `and`, `or`; a
> negation binds to its operand): `@a + @b * 2` was `(@a + @b) * 2`. As in Less's parser, `+` and
> `-` are operators only with no space before them or a space after them, from the scanner
> (`_binary_plus`, `_binary_minus`, `_unary_minus`): `(@v / 2) -@h` is two values, not a
> subtraction; `@w+15px` and `10px-5px` are sums. A pseudo-class, pseudo-element or attribute
> belongs to the compound selector it follows (`a > b:hover` was `(a > b):hover`); a parent
> selector after a compound is one node (`a&` → `(nesting_selector (tag_name))`, was two
> selectors). `12px/@lh` and `2em/1em` are divisions (the slash was read into a plain value);
> `each()` takes lists (`each(1px 2px, 3px; …)`) and anonymous mixins (`.(@v, @k, @i) { … }`), its
> `;` optional; `@keyframes "name"`; an unknown at-rule may take a string (`@x "a.css";`).
> Corrected in place: the upstream test "Binary arithmetic operators" (`calc(10px + (56 - 10) *
> …)`: multiplication first, as in Less's parser and CSS Values 4 `calc()`), and the fork.13 tests
> "Parent and combinator selectors" and "Operations and interpolation" (same rules). Cost: 967 →
> 1064 parse states (+10%: precedence levels +32, the spacing tokens +37, `a&` +7, `each()` +20),
> +2.7% CPU time on the local corpus (paired runs). Agreement with `less.parse` (rules, selector
> shapes, declarations, value operator trees and calls, at-rules, mixins and their arguments, on
> 5,659 valid corpus files): 78.4% → 100%. Known gaps, all rare and each over the cost bar: Less
> 3.5 lookups (`@map[key]`, `.mixin()[]`, +6% states), plugin function calls as statements
> (`pi();`, +4%), any token in an unknown at-rule prelude (`@x foo 42 (bar)`, +7%), a lone `-`
> value (+2%); not parsed either: `/deep/` and `^` combinators, `${prop}:` names, `@-`/`@3`
> variable names, `.3D` mixin names, `&1`, `when not @a` without parentheses. Accepted although
> `less.parse` rejects them: mixed `;`/`,` parameter separators, space-separated values inside
> operation parentheses, `:extend` not at the end of a selector, a 5-digit hex colour.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.md.

[![CI][ci]](https://github.com/jimliang/tree-sitter-less/actions/workflows/ci.yml)
[![crates][crates]](https://crates.io/crates/tree-sitter-less)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-less)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-less)

[LESS](https://lesscss.org/) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

[ci]: https://img.shields.io/github/actions/workflow/status/jimliang/tree-sitter-less/ci.yml?logo=github&label=CI
[npm]: https://img.shields.io/npm/v/tree-sitter-less?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-less?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-less?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
