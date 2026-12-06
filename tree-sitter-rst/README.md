# tree-sitter-rst

> **Provenance (fork):** forked from <https://github.com/stsewd/tree-sitter-rst>
> (commit `a60f107`, 2026-06-09).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); `src/node-types.json`
> committed; added a synthetic smoke-test corpus (`test/corpus_smoke/`) and
> `tests/smoke.rs`. No grammar-rule changes.
> **Rebase policy:** binding-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13:** symbol hygiene: the punctuation tables `start_chars`, `delim_chars`,
> `delim_chars_range` and `end_chars` (`src/tree_sitter_rst/punctuation_chars.h` and its generator
> `utils/gen_punctuation_chars.py`) are now `static`, so only `tree_sitter_rst` and
> `tree_sitter_rst_external_scanner_*` are exported. `build.rs` re-runs when `src/tree_sitter_rst/`
> changes. No tree changes: `parser.c`, `grammar.json` and `node-types.json` are byte-identical.
> **fork.13 (real-file coverage):** grid and simple tables (new `table` node, one token); an element
> ending at an unindent without a blank line (docutils warns, then continues); lines indented less
> than their block but more than its parent stay in the block; ` : ` is a classifier only on a term
> line (followed by an indented definition); `::` inside a word, or not followed by a blank line and
> an indented block, is text. node-types additive (`table`). Local corpus 18,149 → 19,030 of 19,196
> clean (94.5% → 99.1%).
>
> **fork.15 — trees checked against docutils.**
>
> - fork.15: block and inline trees of the local corpus (19,196 reStructuredText files) and of 51
>   public projects (10 rounds) were compared with docutils 0.23. Fixes, each a case in
>   `test/corpus/fork15.txt`:
>   - fork.15 (lists): blank lines between the items of a list do not end it, and another bullet,
>     enumerator format or sequence starts a new list; an enumerator is an item only before a blank
>     line, an indented line or the next enumerator; an enumerated list may start at 0; an item
>     ends at a line indented less than its text; an item with no text after its marker takes the
>     indentation of its first line; a tab goes to the next multiple of 8.
>   - fork.15 (blocks): a line indented more than the paragraph line before it starts a block
>     quote; attribution lines; a line block line and the options of a directive end at a blank
>     line; the link of a hyperlink target goes on over the indented lines after it; a target name
>     may hold colons and have a space before its colon, but not start with whitespace; a `..`
>     alone on its line starts a comment; whitespace after a footnote label; a doctest prompt alone
>     on its line; underlines and overlines shorter than 4 characters and than the title are text;
>     a line of only `::` after a paragraph line, and a run of colons, before a literal block.
>   - fork.15 (inline): a role needs interpreted text after it and whitespace or a delimiter
>     before it (`word:ref:` and `x.:ref:` are text); backslash escapes; start-strings between
>     matching quotes or brackets (`'*'`, `(*)`, `[*]`), `||`, `_word_` and a `[` after a word
>     start no markup; a simple reference name is made of words and single `-._+:`; field names in
>     other scripts or with interpreted text; standalone URIs of the schemes docutils knows, ending
>     where docutils ends them (before `|v|`, after `?query` and `#fragment`); email addresses end
>     before a character that cannot end inline markup; a URI of a scheme docutils does not know is
>     text, and so are the URIs after it up to the next inline markup, as docutils reads them;
>     words that start like enumerators (`a.b_`, `F**T`).
>   - fork.15: `utils/gen_punctuation_chars.py` unescapes docutils' character classes (a
>     backslash is no opener or delimiter) and generates the matching opener and closer pairs.
> - fork.15: corpus expectations that contradict the specification and docutils are corrected in
>   place: `body_elements.txt` "Bullet lists", "Enumerated lists" and "Quoted literal blocks",
>   `lists.txt` "Combined lists", `sections.txt` "Underline sections" and "Sections with overline",
>   and the fork's own `fork13.txt` "elements ending without a blank line".
> - fork.15 cost: parse states 365 → 379; paired CPU time on 3,000 corpus files +3.5%. node-types
>   unchanged.
> - fork.15 remaining: option lists are not implemented (docutils `option_list`); docutils nests a
>   block quote where a block is indented less than its first line (the smallest indentation of a
>   block sets it); nested line blocks; section title levels and malformed tables (docutils errors)
>   are not checked; the width of East Asian wide characters in titles shorter than 4; a Markdown
>   code fence over a longer line; inline markup inside a URI (`/*x*/`); an email address inside a
>   URI of a scheme with `+`, `-` or `.` (`git+ssh://user@host`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

[![CI](https://github.com/stsewd/tree-sitter-rst/workflows/CI/badge.svg)](https://github.com/stsewd/tree-sitter-rst/actions?query=workflow%3ACI+branch%3Amaster)
[![PyPI - Version](https://img.shields.io/pypi/v/tree-sitter-rst)](https://pypi.org/project/tree-sitter-rst/)
[![NPM Version](https://img.shields.io/npm/v/tree-sitter-rst)](https://www.npmjs.com/package/tree-sitter-rst)
[![Crates.io Version](https://img.shields.io/crates/v/tree-sitter-rst)](https://crates.io/crates/tree-sitter-rst)

reStructuredText grammar for [tree-sitter](https://tree-sitter.github.io/tree-sitter/).
Based on the specification from  <https://docutils.sourceforge.io/docs/ref/rst/restructuredtext.html>.

Check the playground at <https://stsewd.dev/tree-sitter-rst/>.

**Note: this grammar is still under development, a lot of things may change!**

## TODO

- Refactor parse citation and footer reference
- Nested line blocks
- Option lists
- Add some nodes to inline?
- Check if there is a way to re-implement some nodes to JS instead of C?
- A definition list with classifiers can't be separated by a blank line.
- tests, tests, and more tests!

## Design notes

- Nodes that contain body elements inside (like lists or directives),
  are inside a node named `body`.
- In RST sections are a big node that contains body elements,
  here they are just a node containing the title.
  This is to avoid guessing the level of subtitles.
- In RST standalone hyperlinks are `reference` nodes,
  here they are `standalone_hyperlink` nodes.
  This is to avoid confusion with inline references nodes
  (that are a `reference` node).
- Literal blocks are part of the paragraph they precede, not a separate node,
  except for the expanded form of literal blocks.
- In rst directives only have "body" node,
  here the body is parsed as arguments/options/content.

## Design decisions

- Implement tables?
- Validate length of adornments in sections?

  The spec doesn't mention this, but this paragraph does.

  > The underline/overline must be at least as long as the title text.

  https://docutils.sourceforge.io/docs/user/rst/quickstart.html


## Projects using this grammar

- [nvim-treesitter](https://github.com/nvim-treesitter/nvim-treesitter)
- [helix](https://github.com/helix-editor/helix)
- [zed-rst](https://github.com/elmarco/zed-rst)
- Yours?

## Contributing

Check the [CONTRIBUTING.md](CONTRIBUTING.md) file

## Other grammars

- [tree-sitter-comment](https://github.com/stsewd/tree-sitter-comment): grammar for comment tags like `TODO`, `FIXME(user)`.

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
