# tree-sitter-scss (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-scss>
> (commit `2ef6d42`, 2026-03-26).
> **Changes vs upstream:** full 0.25-line modernization: parser.c regenerated (ABI 14 ->
> 15; grammar extends tree-sitter-css via npm at generate time); added tree-sitter.json;
> lib.rs rewritten from legacy `language()` to the LanguageFn API; Cargo `tree-sitter
> >=0.21` hard dep replaced by tree-sitter-language 0.1 (tree-sitter 0.25 dev-only);
> version aligned to 0.25.0; added a synthetic smoke-test corpus (test/corpus_smoke/) and
> tests/smoke.rs. Package name `tree-sitter-scss` kept verbatim. Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired
> if upstream ships equivalent fixes.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.13:** real-world fixes in `grammar.js` and `src/scanner.c` (still extending
> tree-sitter-css 0.20 from npm; node-types additive only: new kinds `map_value`, `map_pair`,
> `unary_expression`, `default`, `global`, `as_clause`, `with_clause`, `visibility_clause`,
> `container_statement`, `container_name`; existing fields and children only gain types). Now
> parsed: the module system (`@use "x" as y with (…)`, `@forward "x" as p-* hide a, $b`,
> `math.div(…)`, `color.adjust($c, $lightness: 5%)`); `!default` / `!global`; maps and comma or
> space lists in parentheses (nested, trailing comma, empty `()` / `[]`); placeholders anywhere in
> a selector and `@extend .a, %b !optional`; nested properties (`font: { family: x; }`);
> selectors that start (in a block) or end with a combinator (`> li`, `a > { … }`);
> interpolation glued to names, `-`, digits, `%` and escapes, in selectors, property names, media
> queries, keyframe names and unquoted `url(…#{$x}…)`; `@each` destructuring and bare lists,
> `@for … to`, `@elseif`, `@at-root <selector>`; `@mixin`/`@function` with empty, rest and
> list-default parameters; `@include` with spaces before or inside multi-line arguments, keyword,
> list and spread arguments, `using (…)`, module names; a last statement without `;` (`@include`,
> `@extend`, `@return`, `@warn`/`@error`/`@debug`, `@content`, a declaration); strings whose
> interpolation spans lines; unary minus, `%`, comparisons and `and`/`or`/`not`;
> `if(sass($a): x; else: y)`; CSS: unquoted
> `url(data:…)`, `@container`, `@page :first`, `@-moz-document url-prefix()`, range media
> features, `:has(input:checked)`, `:nth-child(2n + 1)`, escaped names (`.sm\:flex`), IE hacks
> (`*zoom`, `\9`, `progid:…`, `alpha(opacity = 50)`), `! important`, `"\\"`, stray `;`. A leading
> combinator comes from the scanner, so error recovery stays linear. Clean files: local corpus
> 60.3% (4571/7584) → 99.0% (7511/7584) of all files, 60.9% → 100% (7390/7390) of valid ones
> (valid = dart-sass's parser accepts it; the 73 left are ERB/EJS templates, Jekyll front
> matter, Less code and other files Sass rejects); twbs/bootstrap + primer/css + bourbon +
> foundation-sites 156/340 → 340/340; bulma + materialize + uswds + NES.css + pico 399/1025 →
> 1025/1025.
> **fork.14 (real code):** full local corpus: 7,511 → **7,531/7,584 clean**, 0 regressions and 0
> changed trees against fork.13; every file left is not Sass (ERB/EJS templates 24, Jekyll front
> matter 11, Less `@import (less)` 6, broken vendored mixins 12). `grammar.js`, `src/scanner.c`;
> node-types additive only (tokens `>>>`, `/deep/`). Fixes: a trailing comma in a selector list
> (`.a, .b, { }`, also nested); the deep combinators `>>>` and `/deep/`; `&` + digits (`&1 { }`);
> a map key glued to its value (`(key:map.get($m, k))`, new external `_map_key`, valid only where a
> map key starts, so `dark:bg-x` elsewhere stays one `plain_value`). Corpus cases
> `test/corpus/realworld.txt` (3). Fresh downloads, not in the corpus: angular/components 434/434
> (fork.13: 431), carbon-design-system styles 297/297, element-plus 172/172.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-scss

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-scss/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-scss)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-scss)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-scss)

[SCSS](https://sass-lang.com/documentation) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-scss/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-scss?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-scss?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-scss?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
