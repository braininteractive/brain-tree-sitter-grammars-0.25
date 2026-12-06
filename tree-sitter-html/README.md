# tree-sitter-html (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-html>
> (commit `73a3947324f6efddf9e17c0ea58d454843590cc0`, 2025-09-15; upstream crate 0.23.2).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (upstream shipped an ABI 14 `parser.c`).
> **Changes vs upstream:**
> - `src/parser.c`, `src/grammar.json`, `src/node-types.json`, `src/tree_sitter/parser.h`,
>   `src/tree_sitter/array.h` regenerated (the only generator-side node-types change is
>   `"extra": true` on `comment`).
> - Grammar fixes in `grammar.js`, `src/scanner.c` and `src/tag.h`, **no node kind or field added,
>   renamed or removed — `src/node-types.json` is unchanged by them**:
>   1. `text` may contain `>` (`a > b`); upstream produced an ERROR.
>   2. A `&` that does not start a character reference is text: inside the `text` token
>      (`Tom & Jerry` is one `text`) or, at the edge of a run (`a &</p>`, `& b`), a `text` node of
>      its own; upstream produced an ERROR.
>   3. `<title>` and `<textarea>` hold RCDATA: the external scanner (new hidden external
>      `_rcdata_text`, aliased to the existing `text`) consumes their content up to the matching
>      end tag, so markup, `<!-- -->` and `a < b` inside are text; character references stay
>      `entity` nodes, and leading/trailing whitespace stays out of `text` as before. Not applied
>      inside `<svg>`/`<math>` (SVG's `<title>` is an ordinary element), and only when the matching
>      end tag exists further on (the scanner looks ahead once at the start tag): an unclosed
>      `<title>`/`<textarea>` (e.g. `<title>x</ttile>`) keeps ordinary content parsing, as upstream,
>      instead of swallowing the rest of the document (fork.15: it runs to the end of the file, see
>      below). Upstream parsed markup inside and produced an
>      ERROR/MISSING on `a < b`.
>   4. Implicit end tags follow the living standard more closely (`tag.h`): `<option>` is closed by
>      `<option>`, `<optgroup>`, `<hr>`; `<thead>`/`<tbody>`/`<tfoot>` close each other (and an open
>      `<tr>`/`<td>`/`<th>`); `<p>` is also closed by `<dialog>`, `<hgroup>`, `<menu>`, `<search>`,
>      `<summary>`, `<table>`, `<ul>` (`search` added as a known tag); every element whose end tag
>      is optional (`p`, `li`, `dt`, `dd`, `option`, `optgroup`, `rb`, `rt`, `rtc`, `rp`, `colgroup`,
>      `caption`, table sections, rows and cells — upstream: only `html`/`head`/`body`) is closed at
>      end of file. These change only the nesting of `element` nodes for such input (upstream
>      nested `<option>`s inside each other and produced an ERROR for `<html><p>text` at EOF).
>   5. A stray end tag outside any element (`</p>` after a `<p>` that `<ul>`/`<table>` closed, or
>      `</div>` at top level) is an `erroneous_end_tag`; upstream produced an ERROR there.
>   6. The scanner reads a serialized tag type as an unsigned byte (the tag enum grew past 127).
>   New corpus cases: `test/corpus/living_standard.txt` (11 cases).
> - `queries/injections.scm` rewritten. Upstream injected `javascript` into every `<script>` and
>   `css` into every `<style>`. Now: a `<script>` with no (or an empty) `type`, `type="module"` or a
>   JavaScript MIME type → `javascript`; `type="importmap"`, `"speculationrules"`,
>   `"application/json"`, `"text/json"` and `application/*+json` (e.g. `application/ld+json`) →
>   `json`; any other type (`text/template`, …) → no injection; `<style>` → `css`. The injected
>   node is `raw_text`, whose byte range is exactly the element body. `tests/smoke.rs` checks the
>   language and the exact content of each case.
> - Rust crate: version 0.23.2 → 0.25.0, `links = "tree_sitter_html"`, `cc` 1.2, dev-dependency
>   `tree-sitter` 0.25 (was 0.24); `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`,
>   `NODE_TYPES`, `HIGHLIGHTS_QUERY`, `INJECTIONS_QUERY`) — its doc example now parses a real
>   document (upstream's was empty) and a test compiles both queries; `bindings/rust/build.rs`
>   unchanged except `rerun-if-changed` for `src/tag.h` (C11, `parser.c` + `scanner.c`). Only
>   `tree_sitter_html` and `tree_sitter_html_external_scanner_{create,destroy,scan,serialize,deserialize}`
>   are exported; every scanner helper is `static` (already so upstream), so nothing collides with
>   the HTML scanner code vendored by other grammars in this repository.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 20/20 (64/64 with the fork cases); highlight tests 4/4 files.
> **Real-world check:** 50,000 `.html` files from public repositories, compared with the
> crates.io `tree-sitter-html` 0.23.2: 0 regressions, 3,234 files fixed (no ERROR left),
> 2,066 with fewer error nodes.
> **fork.13 (real-world clean rate):** same 50,000 files: **91.06% → 99.31% clean** (0 regressions
> against crates.io 0.23.2, 7,359 files fixed); every file still failing is not valid HTML
> (templates — Jinja/Django/Go/FreeMarker/Roundcube… — 254, encodings 22, test fixtures 12, and 59
> malformed files: fuzz tests, unclosed quotes or tags, truncated documents, `.xhtml`), i.e. 100% of
> the valid files parse cleanly. Fixes (`grammar.js`, `src/scanner.c`, as the living standard
> tokenizes them): processing instructions `<?xml …?>`/`<?php …?>`, downlevel conditional comments
> `<![if !IE]>`/`<![endif]>`, `<!DOCCTYPE …>`, `</>` and `</3` are bogus comments (`comment`);
> CDATA sections in SVG/MathML are a `comment` (was a parked gap); `<!doctype>` without a name;
> comments closed by `--!>`; a `<` that does not start a tag is `text` (`a < b`, `I <3`, `< b`);
> attributes on end tags (`</pre class="x">`); tag names with `_`, `.` or non-ASCII characters;
> quotes inside attribute names and after the first character of unquoted values
> (`title="a""`, `style='a'b='c'`, `class=a"b`). node-types additions (additive only): `attribute`
> in `end_tag`. New corpus cases: `test/corpus/realworld.txt` (8). Unbiased check on fresh clones
> (deleted after): twbs/bootstrap, h5bp/html5-boilerplate, mdn/learning-area — 233/233 clean
> (crates.io: 232/233); mdn/dom-examples, readthedocs/sphinx_rtd_theme, vitejs/vite, jgthms/bulma,
> FortAwesome/Font-Awesome — 727/733 (crates.io: 703/733), the 6 left being 3 Jinja/Liquid
> templates and 3 deliberately invalid test pages.
> **fork.15 (cross-check against parse5, the WHATWG reference parser):** tokens (tags, attributes,
> text, comments, doctype), explicit-element nesting and text parents compared on 29,937 local
> `.html` files: full agreement **23,998 → 26,218** (text in the wrong element 4,087 → 1,715; no file
> agrees less). Fixes, as the living standard parses them: character references of any length
> (`&#0000065;`, `&CounterClockwiseContourIntegral;`); `<!-->` and `<!--->` are empty comments;
> script data escape states (`<!--<script>…</script>-->` stays raw text, `</scripty>` does not end a
> script); `xmp`, `iframe`, `noembed`, `noframes` are raw text and `plaintext` runs to the end;
> `menuitem`, `command`, `isindex`, `nextid` are not void; start tags that close a paragraph
> (`center`, `dir`, `listing`, `plaintext`, `xmp`, `li`, `dd`, `dt`), a heading, a button, a caption
> or a column group, also through open elements whose end tag is optional (`<li><p>a<li>`); body
> content or text closes the head; `title`/`textarea`/`xmp`… are RCDATA/raw text again at HTML
> integration points (`foreignObject`, `desc`, SVG `title`, MathML `mi`…`annotation-xml`); a void
> element ends at its start tag (a comment or text after it belongs to the parent); a quoted
> attribute value that starts with `<!--` or `<?` is a value, not a comment. node-types unchanged;
> parse states 102 → 102, parse speed unchanged. Full local corpus (61,876 `.html`/`.htm`/`.xhtml`
> files) against fork.14: 0 regressions (414 files with errors before and after, none with more error
> nodes); 22,615 clean trees changed, each traced to the fixes above by rebuilding with each fix
> switched off in turn (all switched off gives fork.14's tree for every file): a void element ends at
> its start tag 22,348 (mostly a range change, the element no longer spans the whitespace after it;
> text, a comment or a stray end tag after it now belongs to the parent), text 220 or body content 118
> closes the head, raw text elements 137, character references 28, the other fixes 13. On the
> cross-checked files no changed tree agrees less with parse5. New corpus cases: 17 more in
> `test/corpus/living_standard.txt`.
> **fork.15 (scanner state):** the open elements that do not fit in the 1024-byte serialized state
> are kept as a count above the serialized ones, instead of one placeholder tag each re-created on
> every deserialization (upstream code, quadratic in the nesting depth); each still behaves exactly
> as the placeholder did. 50,000 nested tags: 13.3 s → 0.65 s CPU. Trees unchanged: the full local
> corpus (61,876 files) parses identically, and so do synthetic files nested past the state (standard,
> custom and void tags, implied end tags, raw-text elements, more than 65,535 levels), also against
> fork.14. Serialization format unchanged. New corpus case: `test/corpus/scanner_state.txt`.
> **fork.15 (unclosed comments):** a comment that is not closed runs to the end of the file, as the
> living standard (eof-in-comment) and parse5 read it, instead of failing and being scanned again
> from every later `<!--` (20 KB of `<!--`: 1.07 s → 0.1 ms CPU). Full local corpus: every file whose
> comments close parses identically; the only change is 4 copies of one test page whose last comment
> is not closed, now a comment to the end of the file as in parse5. New corpus case in
> `test/corpus/living_standard.txt`.
> **fork.15 (unclosed text-only elements):** an unclosed `<title>`, `<textarea>`, `<xmp>`,
> `<iframe>`, `<noembed>` or `<noframes>` holds text to the end of the file, as the living
> standard's RCDATA and RAWTEXT states and parse5 read it (character references are still recognised
> in `title` and `textarea` only). This replaces the look-ahead for the end tag (fork.13's, extended
> above to the raw text elements), which was scanned again to the end of the file from every
> unclosed start tag: 80 KB of `<title>` 3.9 s → 0.6 ms CPU, `<textarea>` 2.6 s → 0.6 ms, `<xmp>`
> 5.1 s → 0.6 ms, `<iframe>` 3.4 s → 0.7 ms, `<noembed>` 3.0 s → 0.6 ms, `<noframes>` 2.5 s → 0.7 ms
> (fork.14: 4.0, 2.9, 1.2, 0.4, 0.4, 0.3 s). Full local corpus: every file whose text-only elements
> close parses identically; 5 files change (4 distinct: an unclosed `title` or `iframe`), each now
> as parse5 reads it, one of them from an ERROR to a clean tree. New corpus cases in
> `test/corpus/living_standard.txt` (one per element left open at the end of the file, closed ones
> holding `</` that is not their end tag); the fork.13 case for an unclosed `<title>` now expects
> text to the end of the file.
> **Smoke set:** HTML living standard, 16 synthetic files — doctype, void elements without `/`,
> omitted end tags (`p`, `li`, `dt`/`dd`, `option`/`optgroup`, table sections/rows/cells, `rt`/`rp`,
> implied `html`/`head`/`body`), `<script>` (classic, `type="module"`, `importmap`,
> `speculationrules`, JSON-LD, JSON data, `nomodule`, `text/template`), `<style>`, `<template>` with
> declarative shadow DOM, custom elements, inline `<svg>` and `<math>`, unquoted/single/double-quoted/
> boolean attributes, `data-*`/`aria-*`, named/decimal/hex character references, comments,
> `<dialog>`, `<search>`, popovers, `<details name>`, `<textarea>`/`<title>` RCDATA, `<pre>`,
> `<iframe srcdoc>`, `<picture>`/`<source>`, media, forms, tables — 0 ERROR / 0 MISSING nodes and no
> `erroneous_end_tag` (`cargo test` gate: `!root.has_error()`). At upstream HEAD 3 of the 16 files
> fail.
> **Known gaps:** none parked. Notes: the tree follows the living standard's tokenizer and its
> rules for optional end tags, not its tree-construction stage (by design): implied `html`, `head`,
> `body` and `tbody` elements are not created, misnested markup is not repaired (no foster
> parenting out of tables, no adoption agency for formatting elements), and `<div/>` is a
> `self_closing_tag` (the living standard ignores the `/` of a non-void element); attribute values
> are opaque (character references inside them are not separate nodes); a stray end tag such as the
> `</p>` in `<p><div></div></p>` (whose `<p>` the `<div>` closed) is an `erroneous_end_tag`. The
> grammar has no fields and no supertypes.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** regenerated sources + grammar/scanner fixes + injections query + Rust
> binding/test diff, rebased onto upstream when it moves; each fix is dropped once upstream ships an
> equivalent.
> **Upstream PR:** pending.

# tree-sitter-html

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-html/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-html)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-html)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-html)

HTML grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

References

- [The HTML5 Spec](https://www.w3.org/TR/html5/syntax.html)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-html/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-html?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-html?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-html?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
