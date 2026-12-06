# tree-sitter-json5

[JSON5](https://json5.org) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

## Provenance

- **Upstream:** <https://github.com/Joakker/tree-sitter-json5> (fork of commit `248b856`, 2026-05-04)
- **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language` `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved from a hard dependency to a dev-dependency; `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); added a smoke-test corpus (`test/corpus_smoke/`, synthetic samples) and `tests/smoke.rs`. No grammar-rule changes until fork.15 (see below).
- **fork.15 (reference cross-check):** compared with the reference `json5` package (parsed values) on the local corpus: 51 of 51 files agree before and after. Fixes, from the JSON5 specification: white space includes NBSP, BOM, LS, PS and every `Zs` character; identifiers follow ECMAScript `IdentifierName` (Unicode letters, combining marks, digits, connectors, ZWNJ/ZWJ and `\uXXXX` escapes); in strings any character but a digit 1-9 or a line terminator may be escaped, `\0` is NUL and an escaped LS, PS or CR continues the line; a line comment ends at any line terminator (LF, CR, LS, PS). `grammar.ts` and `grammar.js` both changed. Cases in `test/corpus/fork.txt` and `test/corpus/fork_crlf.txt` (kept byte for byte by `.gitattributes`). Parse states 31 → 31; node-types.json unchanged. Real code (local corpus, 51 files): clean 100% of valid files before and after, 0 regressions, 0 changed trees.
- **Rebase policy:** binding-only diff — this fork is rebased onto upstream whenever upstream moves, and retired if upstream adopts the same binding shape.
- **Upstream PR:** pending (link will be added here once opened).

## Usage (Rust)

```toml
[dependencies]
tree-sitter = "0.25"
tree-sitter-json5 = { git = "…", tag = "v0.25.0-fork.1" }
```

```rust
let mut parser = tree_sitter::Parser::new();
parser
    .set_language(&tree_sitter_json5::LANGUAGE.into())
    .expect("Error loading json5 parser");
let tree = parser.parse("{ key: 'value', }", None).unwrap();
assert!(!tree.root_node().has_error());
```

## Tests

`cargo test` runs the binding load test plus a smoke suite that parses the
12 synthetic JSON5 files under `test/corpus_smoke/` and asserts an
error-node ratio below 5% per file (measured: 0% on all files) and the
presence of the expected node kinds (`object`, `array`, `member`, `comment`).

## License

MIT, © 2026 braininteractive; the upstream notice (© 2021 Joaquín Andrés León Ulloa) is kept in [LICENSE](LICENSE).

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
