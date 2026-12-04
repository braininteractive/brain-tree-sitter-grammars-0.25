# tree-sitter-asciidoc (fork, dual grammar)

> **Provenance (fork):** forked from <https://github.com/cathaysia/tree-sitter-asciidoc>
> (commit `e0710115e7b060ce6681b5182a49a792813006f1`, 2026-07-20).
> **Changes vs upstream:** two crates (`tree-sitter-asciidoc` block grammar +
> `tree-sitter-asciidoc-inline`), both already ABI 15 — legacy bindings rewritten to the
> `tree-sitter-language` `LanguageFn` API; versions aligned to `0.25.0`; smoke corpus
> (10 files) + tests/smoke.rs added to the block crate. Known gap: the revision line's
> date part (`v1.0, 2026-01-01`) in the document header errors — upstream limitation.
> Upstream corpora: 57/57 (block) + 63/63 (inline); smoke corpus 0.00%.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves.
> **fork.13:** symbol hygiene: the block scanner's ten `table_cell_attr_*` characters were writable
> globals and are now `static const`; the inline scanner's `USIZE_MAX` / `ISIZE_MAX`
> (`src/include/base_types.h`) are now `static`, as in the block scanner. Only `tree_sitter_asciidoc*`
> / `tree_sitter_asciidoc_inline*` are exported. Both `build.rs` files now re-run when the scanner
> sources change. No tree changes: `parser.c`, `grammar.json` and `node-types.json` are
> byte-identical. Licence unchanged (Apache-2.0).
> **fork.13 (real-file coverage):** block grammar: sections may open below level 1 (`===` first);
> setext (two-line) titles; attribute lists / block titles before a title get a level-specific marker
> (they attach to that section); header: attribute list before `= Title`, author/revision lines only
> when shaped like one (the revision date/remark are now optional), header may end without a blank
> line; delimiters accepted with trailing blanks and at end of input; titles need text; `[...]`
> lines only when they are attribute lines; `:name:` entries and `name::target[...]` macros checked
> before being claimed; tables: `||` empty cells, text before the first cell (`format=csv`),
> indented rows, `.3+^|`-style specs, blocks and text in `a|` cells; `!` separates cells only in
> nested tables; spaces around `=` in attributes; dangling metadata at end of file; block-stack
> reset at the start of a parse. node-types additive (`document_title`, `positional_attr`,
> `table_block` gain children). Local corpus 7,920 → 17,187 of 17,283 clean (45.8% → 99.4%).

# tree-sitter-asciidoc

[![tree-sitter-asciidoc on crates.io](https://img.shields.io/crates/v/tree-sitter-asciidoc?label=tree-sitter-asciidoc)](https://crates.io/crates/tree-sitter-asciidoc)
[![tree-sitter-asciidoc-inline on crates.io](https://img.shields.io/crates/v/tree-sitter-asciidoc-inline?label=tree-sitter-asciidoc-inline)](https://crates.io/crates/tree-sitter-asciidoc-inline)

[tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for [AsciiDoc](https://docs.asciidoctor.org/asciidoc/latest/).


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
