# `tree-sitter-glimmer`

> A TreeSitter grammar for Glimmer (`.hbs`) templates

---

## Fork provenance

This is a fork of [`ember-tooling/tree-sitter-glimmer`](https://github.com/ember-tooling/tree-sitter-glimmer).

- **Upstream:** https://github.com/ember-tooling/tree-sitter-glimmer
- **Forked at commit:** `c67a73679db2945a686ca45d3e5318d86138e72a` (2026-07-03)
- **Regenerated with:** tree-sitter CLI 0.25.10 (ABI / `LANGUAGE_VERSION` 15)
- **Upstream PR:** pending

### What changed in this fork

1. **Grammar fix — bare HTML void elements** (`grammar.js`).
   Upstream only accepted the *self-closing* form of void elements
   (`<br />`, `<img />`). Real Ember/Glimmer templates overwhelmingly use the
   idiomatic HTML spelling **without** a closing slash — `<br>`,
   `<input type="text">`, `<img src="x">`, `<hr>`, `<meta charset="utf-8">`,
   etc. — and upstream produced `ERROR` nodes for all of these.

   The `element_node_void` rule now accepts a bare `>` terminator (in addition
   to `/>`) **only** for the 14 standard HTML void element names — `area`,
   `base`, `br`, `col`, `embed`, `hr`, `img`, `input`, `link`, `meta`, `param`,
   `source`, `track`, `wbr` — modeled as a `_void_element_name` choice of plain
   string literals aliased to `tag_name`. Because they are string literals they
   win the equal-length lexer tie against the generic `tag_name` regexp, while
   any longer name (e.g. `input-group`, `br-thing`, `img.foo`) still lexes as a
   normal `tag_name` and keeps its paired open/close semantics. Non-void
   elements are unaffected: `<div>` still requires `</div>`. The self-closing
   form (`<img />`) still parses to the identical `(element_node_void (tag_name))`
   tree, so no existing corpus test changed.

   Measured impact on the [emberobserver/client](https://github.com/emberobserver/client)
   app (99 `.hbs` files): files containing parse errors dropped from **18 → 1**
   (the one remaining error is an unrelated pre-existing issue: a bare literal
   `>` in text content).

2. **Packaging / binding modernization only** (no other grammar changes):
   - `Cargo.toml`: version `0.25.0`, `edition = "2021"`, dependency
     `tree-sitter-language = "0.1"` (removed the old `tree-sitter` runtime
     dependency), `cc` build-dependency, `tree-sitter = "0.25"` dev-dependency.
   - `bindings/rust/lib.rs`: modern `LANGUAGE: LanguageFn` constant (replacing
     the legacy `pub fn language() -> Language`), plus exported query
     constants.
   - Added `test/corpus_smoke/` (12 real-shaped `.hbs` files incl. void
     elements, block helpers, components, mustache) and `tests/smoke.rs`.
   - Preserved `queries/glimmer/*`, the external `scanner.c`, and the upstream
     `LICENSE.md` / attribution verbatim.

3. **fork.13 (real templates)** — clean parses 77.9% → 99.9% of local `.hbs` files (2 JSX-in-`.js.hbs`
   generator templates left: `<{{name}}` in text). Scanner keeps a stack of open elements and blocks: an
   element still open when its block ends, when an outer end tag closes, or at the end of the file gets a
   zero-width implicit end; an end tag that closes nothing is an `element_node_end` alone (Handlebars
   templates need not be balanced HTML). Void-element names are read by the scanner. Grammar: `doctype`
   (new kind); `>` and a non-tag `<` in text; triple-stash; partials `{{> x}}`, partial blocks `{{#> x}}`,
   inline decorators `{{#*inline}}`, inverse blocks `{{^x}}`; blocks without arguments and with path names;
   `/`, `../`, `.` in paths; blocks inside attribute values and start tags; unquoted attribute values;
   escapes in strings. `node-types.json` additive only.
4. **fork.15 (cross-check against `@glimmer/syntax` `preprocess`)** — trees made right, `node-types.json`
   additive only (`style_element` and `script_element` gain `mustache_statement` and `block_statement`).
   Glimmer reads mustaches before the HTML, so a mustache or block inside `<style>` or `<script>` is one
   (`<style>.a { width: {{this.w}}px }</style>`; was raw text; the CSS/JS injections are now combined);
   negative numbers are `number_literal` (`{{format-number -8}}`, `top=-1`; were identifiers); `~` is not
   part of a name (`{{else~}}` was a mustache named `else~`); `\{{name}}` is text, as Handlebars escapes
   it; `{{!- note -}}` and `{{!}}` are comments (were errors); a mustache on a new line of a quoted
   attribute value no longer takes the whitespace before it into its `{{`. Corrected in place: the
   upstream test "Style Element" (its `{{ }}` is a syntax error to Glimmer; now `{{ this.color }}`, a
   mustache). Cost: 659 → 608 parse states, +0.4% CPU time on the local corpus (paired runs, noise).
   Agreement with Glimmer (elements, attributes and their values, modifiers, mustaches, blocks and their
   `else` branches, arguments, hash pairs, block params) on the 1,835 corpus files it accepts: 96.5% →
   100%; 17 fresh Ember apps and addons (2,751 files): 100% but a tag name glued to an argument
   (`<Hds::Button@icon='x'`, a typo Glimmer takes as one name). Accepted although Glimmer rejects them, as
   before: Handlebars-only syntax (partials, `../`, inverse sections, blocks in attribute values) and HTML
   Glimmer will not repair (implied end tags, unclosed elements).
5. **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE (LICENSE.md is upstream's).

### Rebase policy

Fork kept intentionally minimal (one surgical grammar rule + packaging) to ease
rebasing on upstream. The intent is to land the void-element fix upstream and
drop the fork.

### Maintenance & support

Provided **as-is**, with **no support** and **no SLA**. The fork author is
**not responsible for maintenance**. PRs welcome.

---

[![Verify](https://github.com/ember-tooling/tree-sitter-glimmer/actions/workflows/verify.yml/badge.svg)](https://github.com/ember-tooling/tree-sitter-glimmer/actions/workflows/verify.yml)

## Sample Highlighting

Up-to-date sample highlighting can be found on the web page for this project [here](https://ember-tooling.github.io/tree-sitter-glimmer/).

## Usage

### NeoVim

This package is already available as part of `nvim-treesitter` as the `glimmer` parser.

You can also follow [these instructions](https://github.com/ember-tooling/tree-sitter-glimmer/wiki/Highlighting-in-NeoVim) to allow `nvim-treesitter` to use a locally-cloned version of this parser, which can be useful for development or trying out the most up-to-date highlighting.
