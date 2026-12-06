# tree-sitter-properties (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-properties>
> (commit `6310671`, 2025-07-14).
> **Changes vs upstream:** parser.c regenerated with CLI 0.25.10 (ABI 14 -> 15); version
> aligned to 0.25.0, dev-dep pinned 0.25, edition 2021; added a synthetic smoke-test
> corpus (test/corpus_smoke/, 10+ files) and tests/smoke.rs. Package name `tree-sitter-
> properties` kept verbatim. Upstream corpus: 5/5; smoke corpus: 0.00% error nodes under
> the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.13:** the external scanner kept its "end of file reached" flag in a `static` global
> shared by every parser in the process: parsers running at the same time overwrote each other's
> flag and could emit the zero-width end token forever (hang). The flag now lives in the scanner
> payload (allocated in `create`, freed in `destroy`) and is carried by the serialized state, so a
> reused parser and concurrent parsers are independent. Regression test in `tests/hardening.rs`.
> No tree changes: generated files are byte-identical; 20,000 real-world `.properties` files parse
> to the same trees as before.
> **fork.13 (real-world clean rate):** all 41,853 local `.properties` files: **99.83% → 100%
> clean** (0 regressions against the scanner-fixed grammar above). Java reads a `[` without its
> `]` in a key and a `${` without its `}` in a value literally, and so does the grammar now (the
> parser tries both readings: `method(I[B)V=a`, `start=${`, `help=written as ${}`); an index or
> a substitution that closes keeps its tree (5 clean files change, where the literal reading is
> the one Java makes, e.g. a key that is just `[`). node-types.json byte-identical.
> **fork.15 (reference cross-check):** compared with `java.util.Properties.load` (the pairs of every
> logical line) on all local files: 41836 → 41853 of 41853 files agree. Fixes: the key ends only at
> an unescaped space, `=` or `:` (`a${b}=c` has the key `a${b}`), a line that starts with `=` or `:`
> has an empty key, `\r` alone ends a line (Java reads CR, LF and CR LF), a key goes on after a line
> continuation without the next line's leading blanks, and a backslash that ends the file is
> dropped. Cases in `test/corpus/fork.txt`, the CR one in `test/corpus/fork_crlf.txt` (kept byte for
> byte by `.gitattributes`). Parse states 74 → 75; node-types.json unchanged. Real code (local
> corpus, 41853 files): clean 100% of valid files before and after, 0 regressions, 153 trees change
> (keys holding `${`, CR line ends).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-properties

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-properties/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#nvim-treesitter:matrix.org)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-properties)
[![crates][crates]](https://crates.io/crates/tree-sitter-properties)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-properties/)

A tree-sitter parser for Java properties files.

## References

* [Properties](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Properties.html#load%28java.io.Reader%29)
* [Property Expressions](https://quarkus.io/guides/config-reference#property-expressions)
* [Property Placeholders](https://docs.spring.io/spring-boot/docs/3.2.x/reference/htmlsingle/#features.external-config.files.property-placeholders)

## Editors

- [x] Neovim
- [ ] Helix
- [ ] Emacs
- [ ] Zed

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-properties/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=tree-sitter
[matrix]: https://img.shields.io/matrix/nvim-treesitter%3Amatrix.org?logo=matrix&label=nvim-treesitter
[npm]: https://img.shields.io/npm/v/tree-sitter-properties?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-properties?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-properties?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
