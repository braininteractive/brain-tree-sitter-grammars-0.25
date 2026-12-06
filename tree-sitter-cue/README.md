# tree-sitter-cue

> **Provenance (fork):** forked from <https://github.com/eonpatapon/tree-sitter-cue>
> (commit `dd7b90e`, 2026-04-14).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); external scanner
> (`src/scanner.c`) kept and still compiled by `bindings/rust/build.rs`; added a
> synthetic smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`.
> No grammar-rule changes until fork.15 (see below).
> **Rebase policy:** binding-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.15 (reference cross-check):** compared with the CUE parser (`cuelang.org/go/cue/parser`
> v0.18.0, with v0.17.0 for old `X=` aliases: identifiers, numbers, binary operator spans) on the
> local corpus: 349 of 349 files agree before and after; on the 3181 CUE files of 8 projects
> (cue-lang/cue, cuelang.org, cue-by-example, holos, hof, kubevela, kubevela/catalog, grafana): 3058
> → 3092 agree. Fixes, most of them ported by hand from upstream's own fixes of October 2026: a
> multiplier (`1Ki`, `1.5G`, now on integers too) is an external `multiplier` token read only
> directly after the number, so a label such as `Pi` on the next line is no longer taken for one;
> quotes next to interpolations in multiline strings; raw strings, `null`, `true`, `false` and `_`
> as labels; builtin names as references; nested brackets in attributes; call arguments directly
> after the operand, so `(k): v` on the next line is a dynamic label; an index may end with a comma;
> `0x_ff`; unary `==` (CUE v0.15); `~(X)` postfix aliases (v0.18); raw strings with any number of
> `#` (`##"a"#b"##`, as in hof), whose closing delimiter, escapes (`\##n`) and interpolations
> (`\##(x)`) take as many `#`; in a raw string only its own quote closes it and a backslash escapes
> only with its `#` (`#"it'#"#`, `#"a\"#`), `#"""#` is a one-line literal (v0.18), and a backslash
> at the end of a line of a multiline literal is an `escape_char`; and, from upstream's scanner,
> nothing is read during error recovery, so a broken file no longer has string content scanned to
> its end from every position (bar check: `nul_1mb`, `deep_tag_50k` and `error_storm_20k_lines` took
> 50-60 s or more with fork.14, now pass). Raw strings with one `#` keep their tokens; with more,
> the grammar's lexer reads the first two `#` and the scanner the rest of the delimiter, counting
> the `#` (a stack, as interpolations nest), so the scanner is not called where any string may
> start. Upstream's form, where the scanner reads every opening delimiter and the white space before
> it, costs about 5% more instructions on all CUE code; this one costs +31 parse states and no
> measurable time (instructions ×0.996 against fork.14 on the corpus, paired, runtime 0.25.10). In
> an attribute body `##` stays two characters. Not ported: `if`, `for`, `let`, `try` and `else` as
> references (upstream's form misreads list comprehensions with several guards), attributes between
> the package clause and the imports (upstream +110 parse states, the cheapest form found +50; of
> the 3181 project files only a test file of the CUE parser has them), operators at the start of a
> line, `a~X?:`, and the experiments (`@experiment(...)`, `func(...) -> T`). 15 cases in
> `test/corpus/fork.txt`; `numbers.txt` shows the new `multiplier` child. Parse states 749 → 780;
> node-types.json additive (`multiplier`; `si_unit` field `unit` and child `number`; any primary
> expression as callee; unary `==`; tokens `#"""#` and `#'''#`); `queries/highlights.scm` highlights
> `(multiplier)`. Real code (local corpus, 349 files): clean 100% of valid files before and after, 0
> regressions, 0 changed trees.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

[![Build Status](https://github.com/eonpatapon/tree-sitter-cue/actions/workflows/ci.yml/badge.svg)](https://github.com/eonpatapon/tree-sitter-cue/actions/workflows/ci.yml)
[![Discord](https://img.shields.io/discord/1063097320771698699?logo=discord)](https://discord.gg/w7nTvsVJhm)

[Cue][] grammar for [tree-sitter][].

![AST and highlights in Neovim](./neovim-ts.png)

## Development

This project uses [Nix flakes](https://nixos.wiki/wiki/Flakes) to provide a
reproducible development environment with `tree-sitter`, `node`, `bc`, and
`python3`. You need Nix with `flakes` and `nix-command` experimental features
enabled (see [Nix flakes - Enable flakes](https://nixos.wiki/wiki/Flakes#Enable_flakes)).

```sh
nix develop
npm install
```

After modifying `grammar.js`, regenerate the parser and run tests:

```sh
tree-sitter generate
tree-sitter test
```

## Testing

```sh
# Run all tests (corpus tests + parse real CUE files)
npm test

# Run only tree-sitter corpus tests
tree-sitter test

# Parse example CUE files from cue-lang/cue
script/parse-examples

# Lint grammar.js
npm run lint
```

## Editor Setup

### Neovim

Using [lazy.nvim](https://github.com/folke/lazy.nvim)

```lua

return {
  "nvim-treesitter/nvim-treesitter",
  build = ":TSUpdate",
  event = { "BufReadPost", "BufNewFile" },
  --- @type TSConfig
  opts = {
    ensure_installed = {
      "cue",
    },
  },
  ---@param opts TSConfig
    config = function(_, opts)
      require("nvim-treesitter.configs").setup(opts)
    end,
}
```

[tree-sitter]: https://github.com/tree-sitter/tree-sitter
[cue]: https://github.com/cue-lang/cue

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
