# tree-sitter-just (fork)

> **Provenance (fork):** forked from <https://github.com/IndianBoy42/tree-sitter-just>
> (commit `5685543a6e64f66335e25518c9ae8ffa1dae3d01`, 2026-03-25).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn (scanner kept
> verbatim); version aligned to 0.25.0; added a synthetic smoke-test corpus
> (test/corpus_smoke/, 10 files) and tests/smoke.rs. Upstream corpus: 71/71; smoke
> corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves.
> **fork.13:** `tree-sitter` moved from `[dependencies]` to `[dev-dependencies]` (the library needs
> only `tree-sitter-language`); `LICENSE` is now in the packaged files. No source changes.
> **fork.14 node-types completeness:** the external `error_recovery` (valid only in error recovery) is hidden as `_error_recovery`:
> it was a visible named symbol with no `node-types.json` entry. Only its name and visibility change
> in `parser.c` (same symbol id, same tables); node-types.json unchanged. Local corpus (21 files)
> against fork.13: 0 regressions, 0 changed trees. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> **fork.20 — checked against just 1.59.0** (`just --dump --dump-format json`, which only parses and
> checks: a canary showed that backticks, `shell()` and recipes are never run; each file read alone,
> its imports and modules left out): the recipes with their parameters, dependencies, attributes,
> body lines and interpolations, the assignments and the aliases. Local corpus: 21 of 21 clean before
> and after, 0 regressions, 0 changed trees. Ten rounds of fresh repos (58 projects: Rust and Go
> tools, OS images, home-lab GitOps, Nix and dotfiles, Python templates, editor syntax tests; 173
> files) until two rounds found nothing new: files just accepts, clean 80.5% → 95.7%, same facts as
> just 76% → 94%; the 216 examples of just's README: 191 → 204 of 212 valid. Parse table 405 → 474
> states, lexer 111 → 139; speed unchanged (paired CPU time 0.99× on the files both versions parse,
> 0.97× on all). node-types additive: `target`, `unexport`, `||`, `!~`, `::`, attributes on more
> items, expressions as attribute arguments, conditions in call arguments. Fixes:
>
> 1. A recipe line of only `{` (shell groups, JSON in heredocs) was an error (`src/scanner.c`).
> 2. `{{{{` is an escaped `{{`, text (just's lexer): `--format '{{{{.Names}}'` was an error, and
>    `{{{{x}}` a `{{` then an interpolation.
> 3. A blank line after a line ending with `\` ends the recipe header (`src/scanner.c`: spaces and
>    escaped newlines in any order); the next recipe became dependencies.
> 4. `#!` is a shebang only on the first line of a body; a script written by a heredoc further down
>    was a comment.
> 5. Recipes in submodules, `foo::bar`, as dependencies and alias targets (new `target`, only for a
>    path: a name stays an `identifier`).
> 6. Attributes before any item (just 1.56), and `[group]`/`[doc]` on `mod` (1.27, common in
>    modular justfiles): children of the item, as for recipes and aliases.
> 7. Expressions as attribute arguments (`[confirm('Apply ' + node + '?')]`, 1.49); a lone string or
>    name stays a `string` or an `identifier`.
> 8. `||` and `&&` in expressions (with `set lists`); interpolations continued over lines with `\`.
> 9. `x'…'` and `f"…"` strings (the prefix is part of the opening quote), `\u{…}` escapes,
>    `assert(cond, message)` and `!~`, a last comma in lists and calls, `unexport NAME`, recipes
>    named `alias`, `export` and `set` (as `import` already was).
> 10. Error recovery: the scanner no longer asks for the column there (it is counted from the start
>     of the line): 1 MB of joined lines with errors took 37 s, now 12 ms; 100k `{` took 11.8 s, now
>     1 ms; the scanner's state is reset whole at the start of a parse (a brace count was kept).
>
> Cases: `test/corpus/fork15_xcheck.txt` (12), `test/highlight/fork15.just`. Known differences:
> unstable syntax (list literals, `!`, `*(…)` dependencies, user-defined functions, `[cache]`), an
> interpolation in a shebang line (it stays in the shebang's text), a format string whose
> interpolation holds its own quote, expressions in a setting's list, an interpolation continued
> without `\`.

# tree-sitter-just

Tree-sitter grammar for Justfiles ([casey/just](https://github.com/casey/just))

## Usage

### Neovim

Just queries are now part of `nvim-treesitter`! Please follow installation
instructions at <https://github.com/nvim-treesitter/nvim-treesitter>.

### Helix

Just queries are also part of [Helix](https://github.com/helix-editor/helix)!
They should be installed by default.

### Manual Installation (Neovim)

This grammar can also be used locally, as a plugin with Plug, Packer, or a
manual clone. This also requires a simple `ftdetect` plugin for detecting
justfiles.

Packer:

```lua
use "casey/tree-sitter-just"
```

Plug

```vimscript
Plug 'casey/tree-sitter-just'
```

Manual

```
git clone https://github.com/casey/tree-sitter-just \
  ~/.local/share/nvim/site/pack/tree-sitter-queries/start/tree-sitter-just
```

You can then do `require('tree-sitter-just').setup({})` to register the parser
with tree-sitter. You can then do `TSInstall`/`TSUpdate` as usual to install
the parser

You can also add the parser manually using (This is similar to what is done in
`require"tree-sitter-just".setup({})`)

```lua
require("nvim-treesitter.parsers").get_parser_configs().just = {
  install_info = {
    url = "https://github.com/casey/tree-sitter-just", -- local path or git repo
    files = { "src/parser.c", "src/scanner.c" },
    branch = "main",
    -- use_makefile = true -- this may be necessary on MacOS (try if you see compiler errors)
  },
  maintainers = { "casey/tree-sitter-just maintainers" },
}
```

Don't forget to `:TSInstall` after adding this. With this method you do not
have to add this repo as a plugin.

Please note that the nightly version of `nvim-treesitter`, at least since
`5b90ea2abaa4303b9205b5c9002a8cdd0acd11a5` (2024-01-19) is required.

### Manual Installation (Helix)

To use the latest version of this repository with Helix, you just need to
update the `languages.toml` file, often at `~/.config/helix/languages.toml`:

```toml
[[grammar]]
name = "just"
# Use this line to use a local dependency
source = { path = "/path/toa/tree-sitter-just" }
# Use this line to use a git dependency
# source = { git = "https://github.com/casey/tree-sitter-just", rev = "d9da862c156020c1a83d3c6ccdda32be6d8a5d4a" }

[[language]]
name = "just"
scope = "scope.just"
file-types = ["justfile", "JUSTFILE", "just"]
```

After updating `languages.toml`, run `hx --grammar build` to update.

To get syntax highlighting and other query-based features you will need to
place the queries in a `queries/just` directory within your runtime folder.
To link to a cloned repository, the following should work:

```sh
# Change the second path to your runtime directory if not at `~/.config/helix/runtime`
ln -s $(realpath queries-flavored/helix/) ~/.config/helix/runtime/queries/just
```

## Contributing

The easiest way to get started is, fittingly, with
[`just`](https://github.com/casey/just).

```sh
# Make sure dependencies are available
just setup

# Create autogenerated files and run tests
just test

# Create autogenerated files without testing
just gen

# Check linting rules
just lint

# Apply formatting
just fmt
```

Note that `just lint` and `just fmt` must pass for all changes. You can verify
these automatically before committing by running `just pre-commit-install`.

All our queries are in `queries-src`. This directory is what gets tested by
tree-sitter, and should be usable by helix. To generate queries for NeoVim,
run `./build-flavored-queries.py` (this is run as part of `npm run gen`).

You can use the [`:InspectTree`](https://neovim.io/doc/user/treesitter.html#%3AInspectTree)
command to explore the resulting parse tree, and
[`:Inspect`](https://neovim.io/doc/user/lua.html#%3AInspect) to view highlight
groups.

## Quirks of Just

Just currently doesn't seem to support comments between attributes or within if
statements, so we do not either.

```just
[private]
# hello!
[no-cd]
foo:
```

```just
foo := if true {
  # nope!
  "abcd"
}
```

## Test Information

The tests directory contains "corpus" tests that are checked for syntax, as
well as "highlight" tests that check the result. The "highlight" test directory
includes some test files generated by the fuzzer that aren't always human
readable.


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
