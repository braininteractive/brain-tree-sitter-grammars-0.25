# tree-sitter-css (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-css>
> (commit `dda5cfc5722c429eaba1c910ca32c2c0c5bb1a3f`, 2025-09-28; upstream crate 0.25.0).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (upstream already shipped an ABI 15
> `parser.c` from CLI 0.25.10; regenerating it before the fixes below was byte-identical).
> **Changes vs upstream:**
> - Grammar fixes in `grammar.js` and `src/scanner.c`, **purely additive to `src/node-types.json`**
>   (no node kind or field renamed or removed):
>   1. Range syntax in media and container features: `feature_query` also accepts
>      `(name <op> value)` and `(value <op> name [<op> value])` with `<`, `>`, `<=`, `>=`, `=`
>      (`(width >= 600px)`, `(400px <= width <= 700px)`). Adds anonymous `<`, `<=`, `>=`.
>   2. `@container`: new `container_statement` (`@container [container_name] <query>, … { … }`) with
>      new kinds `container_statement`, `container_name` and token `@container`; allowed at top level
>      and nested in blocks. An `@container` rule that upstream parsed as `at_rule` (unnamed size
>      query only) is now a `container_statement` — the same move upstream made for `@scope`.
>   3. Functional conditions: new `function_query` (`function_name` + either `feature_name` and
>      values, or a nested query) for `style(--theme: dark)`, `scroll-state(stuck: top)`,
>      `supports(display: grid)`, `layer(theme)`, `font-tech(color-COLRv1)`; usable wherever a query
>      is (media, supports, import, container, generic at-rules, inside `and`/`or`/`not`). A bare
>      keyword argument yields to `call_expression`, so `@apply foo(bar);` stays a
>      `postcss_statement` as upstream.
>   4. `@import url(…) layer(name) supports(…) <media queries>`: several conditions in sequence.
>   5. Dotted names are a `keyword_query`: `@layer components.buttons`.
>   6. Attribute selector modifiers: new `attribute_modifier` (`[href$=".pdf" i]`, `[a="b" s]`).
>   7. Nesting: a descendant combinator before `&` (`.parent &`, `.a & .b`) — `scanner.c`.
>   8. `important` also matches `! important` and any letter case (`!IMPORTANT`).
>   9. `@page :first` — a generic at-rule accepts a page pseudo-class (as the existing
>      `pseudo_class_selector`).
>   10. Empty declaration values (`--empty:;`, `--tw-pan-x: ;`); upstream produced a hidden
>       MISSING token (not shown by `tree-sitter parse`, but `has_error()` is true).
>   11. `:nth-child(An+B of S)` takes a selector list.
>   12. In function arguments, unquoted URL parts that are not plain values parse as `plain_value`:
>       fragment references (`url(#mask)`) and percent-encoded data
>       (`url(data:image/svg+xml,%3Csvg%3E…)`, as minifiers emit).
>   13. Backslash-newline line continuation inside strings is an `escape_sequence`.
>   New corpus cases: `test/corpus/modern.txt` (14 cases).
>   **node-types additions:** kinds `container_statement`, `container_name`, `function_query`,
>   `attribute_modifier`, anonymous `@container`, `<`, `<=`, `>=`; new children: `function_query` in
>   `at_rule`, `binary_query`, `unary_query`, `parenthesized_query`, `media_statement`,
>   `supports_statement`, `import_statement`; `pseudo_class_selector` in `at_rule`;
>   `attribute_modifier` in `attribute_selector`; `container_statement` in `stylesheet` and `block`.
> - `queries/highlights.scm`: `@container`, `@scope`, `<`, `<=`, `>=` and `attribute_modifier`
>   added (otherwise `@container` would lose the keyword highlight it had as an `at_keyword`).
> - Rust crate: version 0.25.0 (unchanged), `links = "tree_sitter_css"`; `bindings/rust/lib.rs`
>   keeps the upstream API (`LANGUAGE`, `NODE_TYPES`, `HIGHLIGHTS_QUERY`) — its doc example now
>   parses real CSS (upstream's was empty) and a test compiles the highlights query;
>   `bindings/rust/build.rs` unchanged (C11, `parser.c` + `scanner.c`). Only `tree_sitter_css` and
>   `tree_sitter_css_external_scanner_{create,destroy,scan,serialize,deserialize}` are exported.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 40/40 (79/79 with the fork cases); highlight test 1/1 file (37 assertions).
> **Smoke set:** current CSS (Nesting, Cascade Layers, Container Queries incl. style/scroll-state
> queries, `@scope`, `@property`, `@starting-style`, Conditional 4/5 incl. `selector()`/`font-tech()`,
> Media Queries 4 range syntax, Selectors 4, Color 4/5, Values 4, anchor positioning, view
> transitions, CSS Functions, `if()`), 17 synthetic files — native nesting with `&` and implicit nesting, nested
> at-rules, `@layer` statements/blocks/lists, `@container`, `@scope … to …`, `@property`,
> `@starting-style`, `@supports selector(…)`, `(width >= 600px)`, `:has()`/`:is()`/`:where()`/
> `:not()` lists, `@font-face`, `@keyframes`, `@import … layer(…) supports(…)`, custom properties
> (complex and empty values), `var()` fallbacks, `color-mix()`, `oklch()`, relative colors, nested
> `calc()`/`clamp()`/`min()`/`max()`, `!important`, comments, strings with escapes, `i`/`s`
> attribute flags, `@namespace`, `@page`, minified utility-class output — 0 ERROR / 0 MISSING nodes
> (`cargo test` gate: `!root.has_error()`). At upstream HEAD 11 of the 17 files fail.
> **fork.13 (real-world clean rate):** local corpus of 11,977 `.css` files from public repositories:
> **84.55% → 95.87% clean** (0 regressions against crates.io `tree-sitter-css` 0.25.0, 1,467 files
> fixed); every file still failing is not valid CSS (Velocity/Maven/`${}` templates 214, GeoServer
> GeoCSS 65, Sass/Less 16, Tailwind/PostCSS/CSS-Modules syntax 20, JS or HTML in a `.css` 13,
> encodings 4, test fixtures 77, broken files 86 — typos, unbalanced braces, nested comments), i.e.
> 100% of the valid files parse cleanly. Fixes (`grammar.js`, `src/scanner.c`): `url(...)` with an
> unquoted URL is one `plain_value` (`url(../img/a.png)`, data URIs; new external tokens); legacy IE
> hacks — `*zoom: 1`, `#zoom: 1` (scanner look-ahead tells it from `#id:hover {`), `1px \9`,
> `0 \0/`, `progid:DXImageTransform…(…)` (also with a space), `alpha(opacity = 50)`,
> `expression(…)` (body is one `plain_value`); `175/var(--x)` (a `/` before a call); a `{` or `'`
> inside a string no longer misleads the selector look-ahead (`content: "{x}"`); `[class *="x"]`;
> escapes in type/id/attribute/property names (`ng\:form`, `#\31 0`, `[ng\:cloak]`, `wid\th`) and
> in values (`\.SFNSDisplay`); non-ASCII identifiers; empty declarations (`;;`), a stray top-level
> `;`, an empty last value (`--x: }`), `<!--`/`-->` at the top level; empty arguments
> (`var(--x,)`); parenthesized lists (`--rgb: (255, 0, 0)`); `2n-1`; keyframe selectors `12.5%` and
> `entry 0%`; string preludes (`@CHARSET "UTF-8";`); juxtaposed top-level preludes
> (`@custom-media --x (…);`, `@font-feature-values Font One {}`, `@page wide:first {}`); Tailwind
> `@custom-variant dark (&:where(.dark, .dark *));`; `url-prefix()`; `@source inline("…")`; a last
> at-rule without `;` (`{ @apply x }`); `@supports (prop: a, b)`. node-types additions (additive
> only): children `selectors`/`string_value` in `at_rule`; `identifier`/`escape_sequence` in
> `tag_name`, `id_name`, `attribute_name`, `property_name`; `float_value`/`plain_value` in
> `keyframe_block`; tokens `<!--`, `-->`. New corpus cases: `test/corpus/realworld.txt` (18).
> Unbiased check on fresh clones (deleted after): twbs/bootstrap, h5bp/html5-boilerplate,
> mdn/learning-area, animate-css/animate.css, vuejs/docs — 211/211 clean (crates.io: 198/211);
> mdn/dom-examples, FortAwesome/Font-Awesome, necolas/normalize.css, readthedocs/sphinx_rtd_theme,
> vitejs/vite, jgthms/bulma — 412/417 (crates.io: 350/417), the 5 left being `@function` (CSS
> Functions — supported since, see below) and postcss-nested `&-suffix` (not CSS).
> CSS Functions and Mixins `@function`: new `function_statement` with fields `name`
> (`function_name`), `parameters` (`function_parameters` of `function_parameter`, each with fields
> `name` (`parameter_name`), `type` and `value` for the default), `return_type` and `body`
> (`block`, so nested `@media`/`@supports`/`@container` and `result:` declarations work); types are
> `syntax_type` (`<length>`, `<color>#`, `<integer>+`) or `type_function` (`type(<number> |
> <percentage>)`, `type(*)`); tokens `@function`, `returns`. Calls such as `--name(1px, 2)` are
> ordinary `call_expression`s. Corpus cases `test/corpus/functions.txt` (4), smoke file
> `16_functions.css`; local corpus unchanged (0 regressions, 0 changed trees).
> CSS Values 5 `if()`: new `if_expression` (`function_name` + `if_branch`es separated by `;`, a
> trailing `;` allowed), usable wherever a value is (nested in `calc()`, in `@function` results);
> each `if_branch` has fields `condition` — the existing query nodes: `function_query` for
> `media()`/`supports()`/`style()`, `unary_query`/`binary_query`/`parenthesized_query` for
> `not`/`and`/`or`/`(…)`, `keyword_query` for `else` — and `value` (optional, comma lists allowed).
> `function_query` also takes a range test without parentheses (`media(width >= 600px)`,
> `media(400px <= width <= 700px)`). `if` is only recognised directly before `(` (external
> scanner), so `if` stays an ordinary identifier elsewhere. Corpus cases `test/corpus/if.txt` (3),
> smoke file `17_if_function.css`; local corpus unchanged (0 regressions, 0 changed trees).
> **fork.14 (real code):** full local corpus of 11,975 `.css` files: 11,480 → **11,484 clean**, 0
> regressions against fork.13, 1 changed tree (`h-[calc(…)]` in `@apply` is now one `plain_value`).
> `grammar.js` only, node-types unchanged. Tailwind: `@apply` utilities with arbitrary values and
> variants (`w-[calc(100%-1px)]`, `data-[state=open]:x`, `[&>svg]:size-4`, `supports-[…]:x`) and
> Tailwind 4's trailing `!` (`shadow-sm!`), as `plain_value`s (a bracket a `grid_value` reads, such as
> `left-[11%]`, keeps upstream's tree); `@utility tab-* { … }` (the name is a `keyword_query`);
> `&[attr]` in `@custom-variant x (&:hover, &[data-on]);` (an `attribute_selector` around the
> `nesting_selector`). CSS Modules `:global` / `:local`, alone or with a selector argument
> (`:global(main:not(.wide))`). Corpus cases `test/corpus/realworld.txt` (3). Fresh downloads, not in the
> corpus: open-props, mdn/css-examples, tailwindcss, mdn/learning-area, GoogleChrome/samples:
> 370/370 clean; shadcn/ui: 71/71 (fork.13: 60/71).
> **Known gaps** (parked in `test/corpus_gaps/`): `{}`-block custom property values
> (`--x: { … }`); `&` after a type/class selector in one compound (`div&`, `.x&`). Not CSS, parked for
> reference: postcss-nested `&-suffix`.
> Notes: the grammar has no fields and no supertypes; `//` line comments are accepted as
> `js_comment` (non-standard, as upstream).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar/scanner fixes + query + Rust binding/test diff, rebased onto upstream
> when it moves; each fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending.

# tree-sitter-css

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-css/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-css)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-css)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-css)

CSS grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

References

- [CSS Syntax Guide](https://developer.mozilla.org/en-US/docs/Web/CSS/Syntax)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-css/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-css?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-css?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-css?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
