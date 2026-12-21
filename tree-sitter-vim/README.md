
# tree-sitter-vim

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-vim>
> (commit `039c8d0`, 2026-07-12).
> **Changes vs upstream:** Rust binding conformed to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` kept as a dev-dependency only;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); `src/node-types.json`
> committed; external `scanner.c` still compiled by `build.rs`; added a synthetic
> smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`. No grammar-rule changes.
> **Rebase policy:** binding-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13:** symbol hygiene: the keyword table `keywords` (`src/keywords.h`) was a writable global
> and is now `static const` (it is only read), so only `tree_sitter_vim` and
> `tree_sitter_vim_external_scanner_*` are exported. `build.rs` re-runs when `src/keywords.h` changes;
> `LICENSE` is now in the packaged files. No tree changes: `parser.c`, `grammar.json` and
> `node-types.json` are byte-identical.
> **fork.13 (real-world clean rate):** `:py3`/`:python3`/`:pyx`/`:pythonx` (were `:py` + a chunk) and
> lower case script-heredoc end markers; `:endfunction {ignored}` / `:endfunction!`; `$"..{expr}.."`
> interpolated strings; `:set opt<`; `\&&` / `\?` line continuations; `augroup a.b`; `autocmd! *`;
> `-range=-1`; `delcommand -buffer`; `wincmd _`; blob literals; range offsets (`.-2`); `<expr>`
> mappings whose lhs is `<Plug>Name`; `\\|` in mapping rhs. node-types additive only. neovim runtime
> + tpope + vim-plug 669 → 694/713; local 20 → 22/23. 0 regressions; 1 changed tree is a mis-parse
> fixed. Left: Vim9 `def` code, `:execute`-built heredocs, `v:lua.require'm'`, `:insert` text.
> **fork.28: `:syntax keyword` words with punctuation** (`js-implicit`, `a.b`, `ü`; the `syn keyword
> torqueKeyword` line of V8's `torque.vim` was an ERROR): Vim takes a keyword up to the next white space
> (`syn_cmd_keyword`), the grammar took `[a-zA-Z0-9\[\]_]+`. A keyword is now a run of non-blank
> characters that does not start with `"` or `|` (a comment, the next command) and holds no `=` or `,`,
> which stay with the arguments and their group lists (`nextgroup=a,b`). node-types: unchanged. Parse
> states 3,374 → 3,385. Case "fork28 syntax keywords with punctuation" in `test/corpus/fork.txt`. Local
> corpus against fork.27: 22 → 23 of 23 clean, 0 regressions, 0 changed trees. `tree-sitter fuzz` with
> seeds 1, 2 and 3: 0 failures.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.


[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-vim/actions/workflows/ci.yaml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)

A tree-sitter parser for Vimscript files.

## References

* [Write a Vim script](https://neovim.io/doc/user/usr_41.html)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-vim/main.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
