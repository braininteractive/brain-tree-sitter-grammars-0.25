# tree-sitter-svelte-ng (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-svelte>
> (commit `ae5199db47757f785e43a14b332118a5474de1a2`, 2024-10-19).
> **Changes vs upstream:** `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15);
> crate version aligned to `0.25.0` for this fork line (upstream crate `tree-sitter-svelte-ng`
> is `1.0.2` — deliberate: consumed only as a git-tag dependency; never publish to a registry
> under the upstream name, `0.25.0 < 1.0.2` would register as a downgrade); `tree-sitter`
> dev-dependency bumped 0.23 -> 0.25; added a synthetic smoke-test corpus
> (`test/corpus_smoke/`, 12 files) and `tests/smoke.rs`. External C scanner kept verbatim.
> No grammar-rule changes. Package name `tree-sitter-svelte-ng` kept verbatim — drop-in
> replacement for the crates.io release. Upstream corpus: 45/45; smoke corpus: 0.00% error
> nodes.
> **Rebase policy:** regen/tests-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13 (real-world clean rate):** `>`, `}` and a `&` that starts no character reference are text
> (`Tom & Jerry`, `a -> b`, `});`); `{@attach expr}` on elements (new kind `attach_tag`, inside
> `attribute`); `{#each expr, i}` without `as`; `as` only as a whole word (`canvas as x` no longer
> splits `canv`); `\/` in a regex no longer opens a comment; `{@debug}` without arguments (zero-width
> `svelte_raw_text`, new external token appended). node-types additive only. Local corpus
> 3,650 → 3,667/3,667 clean; sveltejs/kit + svelte.dev + shadcn-svelte 3,695 → 3,745/3,746 (the one
> left is a deliberate syntax-error fixture). 0 regressions against the pre-change `src/`.
> **fork.15 (cross-check against `svelte/compiler` `parse`, Svelte 5.60):** trees made right,
> node-types additive only (new kinds `declaration_tag`, `snippet_type_parameters`). Now parsed as
> the compiler reads them: declaration tags `{const x = …}`, `{let x = …}` (Svelte 5.56, were
> expressions); generic snippets `{#snippet row<T extends X>(item: T)}`; JavaScript comments between
> attributes (`<div // note`, `/* … */`); a regular expression with quotes in a tag
> (`{@const m = s.match(/"(\w+)"/)}` was an error); an unquoted attribute value ends before `/>`
> (`<circle r=50/>` was left open); component names with `_` and `$` (`<ICONS.CHEVRON_LEFT>`,
> `<Icons.$lock>`); what follows `{:else}` in an `{#each}` is in its `else_block` (was after it);
> the compiler's implied end tags of `option`, `thead`, `tbody`, `tfoot` and `tr`
> (`<option>a<option>b`). Corrected in place: the upstream test "logical_blocks" (same `{:else}`
> rule). The scanner keeps the open elements that do not fit in its serialization buffer as a
> count, so deserializing no longer takes time proportional to the nesting depth at every token
> (50,000 nested `<a>`: 152 s → 0.6 s CPU time); a name that matches the innermost open element is
> its end tag even where a parse branch does not expect one, as in tree-sitter-html, so a branch
> that cannot close the element ends at once; error recovery no longer scans expression text to
> its closing brace at every position, as raw text already was not (1 MB of NUL bytes or 500 KB of
> random bytes took over a minute, now 0.03 s). Cost: 361 → 364
> parse states (+0.8%), CPU time −47.5% on the local corpus (paired runs).
> Agreement with the compiler (elements, attributes, tags, blocks and their branches) on the 3,645
> corpus files it accepts: 99.8% → 100%; 15 fresh projects (14,362 files: apps, UI libraries, docs
> sites): 100%. Still read differently: markup inside `<textarea>` (text to the compiler), unquoted
> values mixing text and tags (`a=b{c}`). Accepted although the compiler rejects them: its error
> fixtures, `<style lang="scss">` (needs a preprocessor).
> **HTML base (fork.15):** generates from npm tree-sitter-html 0.23.2 plus its own fixes; the html fork's
> rcdata/end-tag/doctype changes are not carried over.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-svelte

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-svelte/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-svelte-ng)
[![npm][npm]](https://www.npmjs.com/package/@tree-sitter-grammars/tree-sitter-svelte)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-svelte)

[Svelte](https://svelte.dev/) grammar for [tree-sitter](https://tree-sitter.github.io)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-svelte/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/@tree-sitter-grammars/tree-sitter-svelte?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-svelte-ng?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-svelte?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
