# tree-sitter-cmd (fork)

> **Provenance (fork):** forked from <https://github.com/woodruffw-trough/tree-sitter-cmd>
> (commit `3426b136cd4a1585403e60c48d4ef0f9a6cfd22c`, 2026-12-01), MIT. Kept in the
> `tree-sitter-batch/` directory; crate name `tree-sitter-cmd` and C symbol `tree_sitter_cmd`
> are unchanged from upstream.
> **Upstream status:** already ABI 15 with a `tree-sitter-language` `LanguageFn` binding and a C
> scanner; `src/` regenerated with tree-sitter-cli 0.25.10 (`grammar.json` and `node-types.json`
> byte-identical to upstream).
> **Changes vs upstream:** Cargo `links = "tree_sitter_cmd"`, dev-dependency `tree-sitter` 0.25;
> four test-only call sites adapted to the 0.25 Rust API (`field_name_for_child` takes `u32`,
> `named_child` takes `usize`, `QueryMatch::captures` is a field); added a synthetic smoke corpus
> (`test/corpus_smoke/`, 14 files, 0 ERROR/MISSING) and `tests/smoke.rs`. Upstream corpus:
> 316/316. No grammar change in fork.13.
> **fork.14 fixes for real code** (grammar and scanner; node-types additive only, new kinds
> `foreign_code`, `paren_comment`, `bare_goto`, `bare_call`, `macro_block_statement`):
> - Hybrid scripts: after a top-level line that always jumps (an `&` segment that starts with
>   `exit` or `goto <label>` and is not piped; `@`, `;`, `,`, `=` prefixes and indentation
>   allowed), the lines up to the next label may be read as one `foreign_code` node. Batch
>   reading wins when it parses. `:name:` marker lines do not end the region, and a later jump
>   line before the next label does not start a second one. This covers PowerShell, JScript,
>   HTA, Python and data tails.
> - A colon comment may start with redirections: the `<# : …` and `<!-- : …` hybrid headers.
> - `for %%x in %list% do …`: an expansion as the whole FOR set.
> - `(goto)`, `(call)` and `(call )` as the whole body of a block (`bare_goto`, `bare_call`).
>   A bare `goto` or `call` line stays an error, as upstream tests expect.
> - `rem.` inside a block stops at `)`, so `else (rem.)` closes its block.
> - `%\n%` at the end of a line continues an unquoted SET value (macro definitions).
> - Lines led by `;`, `,` or `=` (`;:label`, `;exit /b`, a lone `;`), and separators after a
>   closing `)`.
> - With no block open, `)` followed by text on a line is a `paren_comment` (cmd ignores the
>   line). A lone `)` stays an error, as an upstream recovery test expects.
> - `!!` is an empty delayed reference, so its second `!` no longer pairs with a later one.
> - A variable followed by a `(` that ends the line, as in `%IF_DEBUG% (`, opens a block
>   (`macro_block_statement`, with an optional ELSE).
> - The ignored text after a GOTO target may contain `)` when no block is open.
>
> Tests: 20 synthetic cases in `test/corpus/fork_additions.txt`; upstream corpus 316/316; smoke
> corpus 15 files (adds a hybrid script), 0 ERROR/MISSING.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves.

# tree-sitter-cmd

A [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for Windows
batch scripts (`.bat` and `.cmd`), intended for static analysis.

## Usage

Only Rust bindings are provided:

```rust
use tree_sitter::Parser;

let mut parser = Parser::new();
parser
    .set_language(&tree_sitter_cmd::LANGUAGE.into())
    .expect("loading cmd grammar");

let tree = parser.parse("@echo off\r\n", None).unwrap();
println!("{}", tree.root_node().to_sexp());
```

To parse a file with the CLI, run these commands from a checkout:

```sh
cargo install --locked --version 0.26.11 tree-sitter-cli
tree-sitter parse path/to/script.bat
```

## Limitations

The grammar parses source without expanding variables or executing commands.
Runtime expansion can change how `cmd.exe` interprets that source. A tree without
syntax errors does not guarantee that a script will run successfully.

The parser does not detect input encodings. Node byte ranges refer to the
buffer supplied to Tree-sitter.

See the [syntax tree reference](GRAMMAR_DESIGN.md) for node fields, parsing
behavior, error recovery, and unsupported syntax.

## License

[MIT](LICENSE).
