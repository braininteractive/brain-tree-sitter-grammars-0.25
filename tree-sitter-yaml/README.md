# tree-sitter-yaml (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-yaml>
> (commit `a1c4812a73ec5e089de8e441fdea3a921e8d5079`, 2026-05-22; upstream crate 0.7.2).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15. Upstream already ships CLI 0.25.10 /
> ABI 15 output: regenerating it reproduces `src/parser.c`, `src/grammar.json`,
> `src/node-types.json` and `src/tree_sitter/*.h` byte-for-byte, so the generated files are
> upstream's, unchanged.
> **Schema files:** the external scanner (`src/scanner.c`, C) `#include`s
> `src/schema.<YAML_SCHEMA>.c` (default `core`; `json` and `legacy` also shipped). Those files are
> generated, kept as C, from the sub-grammars in `schema/core|json|legacy/` by
> `schema/update-schema.js` (each sub-grammar's `npm run build`:
> `tree-sitter generate --abi=14 && node ../update-schema.js <schema>`). Re-running that pipeline
> with CLI 0.25.10 reproduces all three `src/schema.*.c` byte-for-byte; the intermediate
> `schema/*/src/parser.c` files are left as upstream committed them.
> **Changes vs upstream:**
> - No grammar change before fork.15 (`src/node-types.json` stays byte-identical to upstream's,
>   also after items 9-12). Scanner fixes in `src/scanner.c` (fork.13), all found by hostile
>   inputs or real files; crates.io 0.7.2 has every one of these bugs:
>   1. `serialize` checked its bound before writing a 4-byte indentation entry and could write
>      2 bytes past the runtime's 1,024-byte buffer: about 250 nested block levels made the
>      runtime abort on its length assertion (memory corruption without assertions). The stack
>      is now written only as far as it fits, keeping the innermost levels; closing the dropped
>      outer levels later yields an ERROR. `deserialize` reads whole entries only.
>   2. Wherever the scanner found no token, the runtime fell back to the internal lexer, whose
>      only token is a zero-width end-of-input that it accepts at any position: the parse ended at
>      the first character the scanner could not place (a stray directive, a `%`, a tab) and the
>      rest of the file was silently dropped (the smoke corpus concatenated to 50 MB came out as
>      178 nodes). The scanner also returned `true` with no symbol set in that case — a
>      zero-width end-of-file token mid-file. It now turns the offending characters into an error
>      token (`_err_rec`, never valid in the grammar) that the runtime's error recovery skips, and
>      restores the indentation state the failed attempt may have changed. During error recovery,
>      tokens that only continue an open construct on the next rows (block/quoted scalar content,
>      directive parameters, anchor/alias names) are not offered, so recovery resynchronises on
>      structure instead of swallowing whole lines.
>   3. A NUL byte inside the file was taken for the end of the input (the parse stopped there).
>   4. Rows and columns were 16-bit: from line 32,768 on (or past column 32,767) every same-row /
>      next-row test went wrong — long files ended in one ERROR. They are 32-bit now.
>   5. In flow context, `:` followed by `[` or `{` is a value indicator (`{tags:[a, b]}`, valid
>      YAML 1.2); upstream required whitespace, `,`, `]` or `}` after it.
>   6. A byte order mark where a document may begin (column 0, outside any block — e.g. after a
>      leading comment) is skipped; inside a document it stays an error, as the spec requires.
>   7. (fork.13) Indentation was still 16-bit (`blk_imp_tab`, the indentation-type and
>      indentation-length stacks): a block indented past column 32,767 was recorded at a negative
>      column and came out as an ERROR. Every position and indent is 32-bit now; `serialize`
>      writes each level as a type byte plus a zigzag LEB128 length (1 byte below 64 columns), still
>      bounded to the 1,024-byte buffer and keeping the innermost levels. Tests: `tests/hostile.rs`
>      (32,769 LF lines, 16,385 CRLF lines, an indent at column 40,000 with LF and CRLF, 120 levels
>      300 columns apart); corpus `fork_additions.txt` (LF) and `fork_crlf.txt` (CRLF, kept
>      byte-exact by `.gitattributes`).
>   8. (fork.14) Inside a flow collection or a quoted scalar, a continuation row indented no more
     than the enclosing block (`description: 'text` + a row at the key's column, `args: ["` …
     `"]`, `enum: [a, b,` + `c]` at the key's column) was an ERROR (single-quoted scalars and flow
     collections; double-quoted content was already accepted). YAML 1.2 asks for more
     indentation, but only the closing delimiter can end these constructs, libyaml / go-yaml /
     SnakeYAML accept any indentation there, and generated files rely on it (Kubernetes CRDs,
     Argo and docker-compose command blocks). Not applied during error recovery or where the
     enclosing block may end. Corpus: "Quoted scalars and flow collections continued at a lower
     indentation (fork)".
     Real code (fork.14): the full local corpus, 204,265 `.yml`/`.yaml` files: 199,791 → 200,023
     clean against fork.13 (232 fixed, 0 regressions, 0 changed trees). Of the 245 files outside
     the template/fixture/encoding causes that still fail, 236 are rejected by libyaml and 9 use
     YAML 1.1-only forms (`*alias: v` keys, a directive after an unterminated document, a lone
     `-` in a flow sequence).
>   9. (fork.15) A flow explicit entry with a key alone or an empty key (`[? a]`, `{? a, b}`,
>      `{? : v}`) was an ERROR: upstream required both a key and `:` after `?`, while YAML 1.2
>      `ns-flow-map-explicit-entry` lets either be empty (`grammar.js`).
>  10. (fork.15) A block mapping key starting with `-` but no white space (`-b: c`, `--flag: x`)
>      at the column of an indentless sequence (`k:` / `- a` / `-b: c`) was an ERROR: the scanner
>      kept the sequence open because it only looked at the `-`; the sequence ends there now.
>  11. (fork.15) The implicit key of a pair inside a flow sequence is a single line (YAML 1.2
>      `ns-flow-pair-entry`: `ns-s-implicit-yaml-key(flow-key)`; libyaml and eemeli/yaml agree):
>      `[ foo` + ` bar: x ]` is an ERROR now (it was a clean tree). Multi-line keys stay valid in
>      flow mappings and after `?` (`grammar.js`).
>  12. (fork.15) A comment on a block scalar's header row (`key: > # note`) ended the scalar when
>      the content was indented deeper than the comment's column, and the content became an
>      ERROR; only a comment on a later row, indented no more than the content, ends it now.
>      Items 9-12 came from comparing the trees with libyaml's event stream (through PyYAML;
>      eemeli/yaml and the yaml-test-suite settle YAML 1.2 questions) on synthetic files and
>      fuzzed documents. Real code (fork.15): every corpus file that both libyaml and this grammar
>      accept gives the same events (199,982 files: styles, anchors, tags, positions), and the
>      308 valid yaml-test-suite tests give the suite's events. Against fork.14, the full local
>      corpus (204,265 files): 200,023 → 200,023 clean, 0 regressions, 0 fixed, 0 clean trees
>      changed. Parse table 1,579 → 1,558 states.
>   New corpus cases: `test/corpus/fork_additions.txt` (10 cases, 5 of them fork.15). Two upstream
>   corpus expectations changed: spec example "Invalid Tag Shorthands" (an invalid input,
>   `06_structures.txt`) — the upstream tree ended at the error and dropped the second item; it is
>   now a local ERROR inside the stream; and (fork.15) spec Example 7.22 "Invalid Implicit Keys"
>   (`07_flows.txt`), an invalid input that upstream expected as a clean tree: the two-line key is
>   now an ERROR and the second pair is kept (item 11). Regression tests: `tests/hostile.rs`
>   (2,000 nested mappings, the smoke corpus concatenated, a stray directive, a NUL byte, 80,000
>   lines).
> - Rust crate: version 0.7.2 → 0.25.0, `links = "tree_sitter_yaml"`, dev-dependency `tree-sitter`
>   0.25; `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHTS_QUERY`) — its doc example now parses a YAML 1.2 document with a directive, anchor,
>   merge key and block scalar; `bindings/rust/build.rs` unchanged (C11, `parser.c` + `scanner.c`).
>   Only `tree_sitter_yaml` and `tree_sitter_yaml_external_scanner_*` are exported.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 131/131 (2 expectations updated, see above; 142/142 with the fork cases);
> highlight test 25/25 assertions.
> **Real code (fork.13):** a local corpus of 50,000 `.yml`/`.yaml` files: 48,899 → 48,909 clean,
> 0 regressions and 26 fixed against crates.io 0.7.2, no timeout (the deadline used to be hit by
> a 1.9 MB file past line 32,767). Every one of the 1,091 files that still fail is invalid YAML
> 1.2 according to an independent parser: 946 Helm / Go / Jinja templates (`{{ ... }}`),
> 113 malformed files (unterminated quotes, flow collections not indented enough, invalid
> escapes such as `\d`, `%` starting a plain scalar, multi-line implicit keys...) and 32 test
> fixtures of invalid YAML — 100 % of the valid files parse cleanly. Downloaded checks (deleted
> after use): kubernetes/examples + ansible-examples + SchemaStore, 1,567 files, 1 failure (a byte
> order mark after a comment, fixed); starter-workflows + awesome-compose + prometheus helm-charts,
> 1,292 files, 715 clean, the rest Helm templates plus one file with an invalid `\d` escape.
> **Bar (tools/bar/bar_check.py):** every hostile input passes (deep_indent_2k used to abort);
> the 50 MB concatenated smoke corpus now parses to the end; locality (nodes lost around a planted
> error) 51.7 % → 15.6 %.
> **Smoke set:** YAML 1.2.2, 18 synthetic files (every one also validated by an independent
> YAML 1.2 parser) — anchors/aliases, tags (`!!str`, `!local`, named handles, verbatim
> `!<…>`, `%TAG`), `%YAML 1.2`, block scalars `|`/`>` with every chomping and indentation
> indicator, flow collections, multi-document streams (`---`/`...`), complex keys `? `, merge keys
> `<<: *base`, comments everywhere, single/double-quoted escapes (`\x`, `\u`, `\U`, line
> continuation), multi-line plain scalars, core-schema scalars, plus GitHub Actions, Kubernetes
> (multi-document), docker-compose, OpenAPI, Ansible and Helm-values shapes — 0 ERROR / 0 MISSING
> nodes (`cargo test` gate: `!root.has_error()`).
> **Known gaps:** none found in the YAML 1.2 smoke set. Notes: `tools/bar/bar_check.py` also finds
> the three intermediate schema sub-grammars in `schema/*/src/parser.c` (ABI 14 by upstream's
> script; they are not part of the crate and are only used to generate `src/schema.*.c`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** scanner fixes + Rust binding/test diff, rebased onto upstream when it moves;
> each fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending.

# tree-sitter-yaml

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-yaml/actions)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![npm][npm]](https://www.npmjs.com/package/@tree-sitter-grammars/tree-sitter-yaml)
[![crates][crates]](https://crates.io/crates/tree-sitter-yaml)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-yaml/)

A tree-sitter parser for YAML files.

## References

- [YAML version 1.2](https://yaml.org/spec/1.2.2/)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-yaml/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/%40tree-sitter-grammars%2Ftree-sitter-yaml?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-yaml?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-yaml?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
