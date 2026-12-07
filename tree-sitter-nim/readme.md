# tree-sitter-nim (fork)

> **Provenance (fork):** forked from <https://github.com/alaviss/tree-sitter-nim>
> (commit `ac72ba30d16edf0be021588a9301ede4accd6cf4`, 2026-07-03).
> **Changes vs upstream:** upstream is actively maintained but publishes **no crates.io
> release** and shipped a legacy `pub fn language()` Rust binding with `tree-sitter ~0.25`
> as a hard dependency. This fork: `parser.c` regenerated with tree-sitter-cli 0.25.10
> (ABI 14 -> 15); `bindings/rust/lib.rs` rewritten to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `Cargo.toml`: `tree-sitter-language = "0.1"`
> in dependencies with `tree-sitter = "0.25"` dev-only, version `0.25.0` (fork line),
> edition 2021, repository URL corrected to the actual upstream, `tree-sitter.json`
> packaged; added a synthetic smoke-test corpus (`test/corpus_smoke/`, 12 files) and
> `tests/smoke.rs`. External C scanner and grammar rules kept verbatim until fork.20 (see below).
> License: MPL-2.0 (upstream, preserved; binding scaffold files carry their original
> MIT/CC0 SPDX headers).
> Upstream corpus: 74/74; smoke corpus: 0.00% error nodes.
> **Rebase policy:** binding/regen/tests diff, rebased onto upstream when it moves;
> retired if upstream publishes an equivalent 0.25-line crate.
> **Upstream PR:** pending (LanguageFn binding modernization is upstream-PR material).

> **fork.20 (checked against Nim's own parser):** every file is also parsed by the parser of the Nim 2.4.2
> compiler (`compiler/parser.nim`, parse only: no macro or template runs) and the two trees are compared.
> Local corpus: 942 → 946 of 946 clean, 0 regressions; tests 72 → 81. Five rounds of public projects
> (2,206 files: chronos, karax, nitter, Arraymancer, the Nim compiler with its stdlib and tools, pixie,
> prologue, nico, c2nim, nimbus-eth2, nimforum, npeg, INim, ormin, jsony, mummy, nimx, ggplotnim,
> chronicles, godot-nim, nim-in-action-code, naylib): every file Nim's parser accepts is clean but one
> (`while try:` with its `:` alone on a later line); trees identical to Nim's on 88.7-97.7 % of each
> round's files (29.5-80.2 % before). Fixed, each with a case in `test/corpus/fork_syntax.txt`: `a-1` is a
> subtraction (scanner: a `-` right after an operand); a statement list in parentheses needs no `;`
> between its lines (`semiStmtList`); a line that starts with `.name` continues the statement; a closing
> bracket at the start of a line also ends the statements it closes; `(var T, U)` is a tuple type; `var`,
> `out`, `distinct`, `ref` and `ptr` take a primary (`parseTypeDescKAux`: `ptr T|ptr U` is
> `(ptr T)|(ptr U)`); a routine with its body may be the right operand of an operator
> (`x := proc(): T = body`); commas between pragma items are optional and a pragma has no command syntax
> (`parsePragma`: `{.push raises: [].}` is `push` then `raises: []`); the last item of a declaration
> section may end with `;`. Scanner: its globals are `static` (they could clash with another grammar's in
> one binary), and deserializing an empty state no longer hands a null buffer to `memcpy` (946 UBSan
> findings → 0). Parse states 13,022 → 14,801 (+13.7 %: routine operands +6.7 %, pragma items +6.1 %, the
> rest under 1 % each); paired CPU time on the 946 local files 0.98× fork.14's. node-types additive only (the `right` of an `infix_expression` may be a
> routine). Read differently from Nim: `T not nil` in a type is a command call here, an infix `not` for
> Nim (+437 parse states to change, not taken). Source-code filters (`#? stdtmpl`) are not Nim and stay
> errors. Licence: MPL-2.0, unchanged.

<!--
SPDX-FileCopyrightText: None

SPDX-License-Identifier: CC0-1.0
-->

# Tree sitter grammar for Nim

A [tree-sitter] grammar for [Nim].

The goal is to parse a superset of Nim and create a syntax tree that can be
easily ingested by tools.

## Notes

Generating this parser take around 7GiB of memory. Any help in reducing
the parser size is appreciated.

## Progress

Right now the parser is capable of parsing all of Nim, with exceptions for old
and mostly unused/dead syntax, including:

- Package-level objects (ie. `type X.Y = ref Z`)

- Variable declaration with dots for "partial" objects (ie. `let x.y = z`).

- Covariance in generics for imported types (ie. `type X[out T] = Z`).

These were omitted due as they are a product of old language experiments that
never caught on, and omitting them allows for simpler and more compact parser,
but support might be added on request.

The parser correctness has not been thoroughly tested.

## Stability

Node names and structures are not expected to change between releases.

## License

The project is licensed under the [Mozilla Public License version 2.0][MPL]

[tree-sitter]: https://github.com/tree-sitter/tree-sitter
[Nim]: https://github.com/nim-lang/Nim
[MPL]: https://www.mozilla.org/en-US/MPL/2.0/


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
