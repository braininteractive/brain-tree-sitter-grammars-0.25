# tree-sitter-typst (fork)

> **Provenance (fork):** forked from <https://github.com/uben0/tree-sitter-typst>
> (commit `46cf4ded12ee974a70bf8457263b67ad7ee0379d`, 2025-02-10).
> **Changes vs upstream:** ABI 14 -> 15 regen; legacy binding rewritten to LanguageFn.
> Corpus is machine-imported from the typst compiler reference tests: 2840/2934 (96.8%)
> — the 94 deviations are pre-existing upstream edge cases (regen is behavior-
> identical), e.g. emph-at-parbreak, terms-missing-colon; added a synthetic smoke-test
> corpus (test/corpus_smoke/, 10 files) and tests/smoke.rs. Upstream corpus: 2840/2934
> (documented); smoke corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves.
> **fork.13:** scanner hardening (`src/scanner.c`). The scanner state (indentation and container
> stacks) had no size limit: with deep nesting (100k `[`) or random bytes it was serialized past the
> end of the runtime's 1024-byte buffer, and the runtime then aborted. A level that would not fit
> in the serialized state is now not opened (the scanner returns no token there and the parser
> recovers). Also: `vec_u32_pop` read one element past the top of the stack; the stacks grow
> geometrically; the column of a `/` is only asked for when a term marker is possible
> (`get_column` rescans the line, so a long line with many `/` was quadratic: 50k `</a>` took over
> 60 s, now 0.2 s). Regression tests in `tests/hardening.rs`. No tree changes: generated files are
> byte-identical and all 2934 upstream corpus inputs and the smoke set parse to the same trees.
> Upstream corpus: 2840/2934, unchanged.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# A Typst grammar for Tree-Sitter

Typst official page https://typst.app

Tree-Sitter documentation page https://tree-sitter.github.io

Typst doesn't have yet an official Tree-Sitter grammar. This grammar is complete but may contains bug as it is very recent.

## Get involved

Your help is welcome. You don't have to know anything about Tree-Sitter to help. You just have to use this grammar and report any bad highlighting you see! You can open an issue or simply send me by email the Typst code causing the bug. See below installation instructions for this grammar. Even if your not sure it is a bug, it doesn't hurt to repport it.

I need help to:
  - write the different "queries" for the different editors like Neovim or Helix. Indeed, the queries like the highlights or the indentation may vary between editors.
  - have more tests, by either directly writing some or by improving https://github.com/uben0/tree-sitter-typst-utils/tree/main/test-gen
  - implement the full rewrite on branch `rewrite`. This time the code is documented and you may get involve however you want. Ask me how to help, ask me what needs to be explained and documented. I aim at making this new implementation maintainable by the community.

Don't hesitate to contact me (mailto:eddie.gerbais-nief@proton.me) or to open an issue, even if you're not sure. It doesn't hurt.

The documentation of the current implementation (not the rewrite) is available in [DOC](DOC.md). But I suggest to ignore the current implementation as it is a spaghetti mess. However, the [DOC](DOC.md) brings up interesting chalenges.

## TODO

- [ ] Update 0.13
  - [ ] Identify changes
- [ ] More tests, objectif 1000, current 433
  - [x] generate tests from official Typst parser. https://github.com/uben0/tree-sitter-typst-utils/tree/main/test-gen
- [X] Editor support
  - [X] Helix
  - [X] Emacs
  - [X] NeoVim
- [ ] Simplification
  - [ ] Full rewrite for a correct and maintainable code base (on branch `rewrite`)
  - [ ] Implement a type 3/4 parser generator (work in progress). The rewrite have a lexer based on the official parser but may benefit from automatic code generation.
  - [ ] Migrate all lexing to external scanner (work in progress on `rewrite` branch)

## Features

- [X] Markup mode
- [X] Code mode
- [X] Math mode
- [X] Indentation
- [X] Foldable sections
- [X] Unicode characters

# Installation

## Language Server

Having syntax highlighting is great but having syntax highlighting and the language server is even greater. If you have `cargo` installed (Rust's package manager), you can install Typst language server with the following command (you don't have to be in any particular directory):

```sh
cargo install --git https://github.com/Myriad-Dreamin/tinymist --locked tinymist
```

## Neovim

The https://github.com/nvim-treesitter/nvim-treesitter provides this grammar.

## Emacs

Typst support for Emacs is available through the following package:

[typst-ts-mode](https://git.sr.ht/~meow_king/typst-ts-mode)

```scheme
(use-package typst-ts-mode
  :elpaca (:type git :host sourcehut :repo "meow_king/typst-ts-mode")
  :custom
  (typst-ts-mode-watch-options "--open"))
```

## Helix

This grammar is already builtin Helix. But it might not be up to date. To manyally install it:

1. Locate the configuration directory:

- Local `~/.config/helix`
- Global `/usr/share/helix`

2. Append the following configuration to the `languages.toml` file (create it if it doesn't exist).

```toml
[[language]]
name = "typst"
scope = "source.typst"
file-types = ["typst", "typ"]
indent = { tab-width = 2, unit = "  " }
comment-token = "//"
injection-regex = "typ(st)?"
roots = ["typst.toml"]
language-servers = [ "typst-lsp" ]

[language.auto-pairs]
'(' = ')'
'{' = '}'
'[' = ']'
'$' = '$'
'"' = '"'

[[grammar]]
name = "typst"
source.git = "https://github.com/uben0/tree-sitter-typst"
source.rev = "master"
```

3. Copy the content of the `queries` directory (`highlights.scm` and `injections.scm`) inside your corresponding `runtime/queries/typst` directory. You should have the following structure:

```
config.toml
languages.toml
runtime
└── queries
    └── typst
        ├── highlights.scm
        └── injections.scm
```

4. And finally execute (you don't have to be in any particular directory):

```sh
hx --grammar fetch
hx --grammar build
```

The fetch command will clone the git repository, and the build command will compile the grammar. Open the logs to have insightfull messages in case it doesn't work.


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
