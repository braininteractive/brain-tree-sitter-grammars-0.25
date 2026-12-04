# tree-sitter-python (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-python>
> (tag `v0.25.0`, commit `293fdc02038ee2bf0e2e206711b69c90ac0d413f`, 2025-09-11; upstream crate 0.25.0).
> Regenerated with tree-sitter CLI 0.25.10 → ABI 15 (`src/parser.c`, `src/grammar.json`,
> `src/node-types.json`, `src/tree_sitter/*.h` committed).
> Base deliberately pinned to the `v0.25.0` release tag, not upstream HEAD: the one later
> commit (`26855ea`, `feat!`) makes `expression_statement` a supertype (it vanishes from trees)
> and adds `tuple_expression` — a breaking node-kind change with no syntax gain. Node kinds here
> are exactly those of the released `v0.25.0` plus the additive `default_type` below.
> **Changes vs upstream:**
>
> - Grammar fix — PEP 696 type-parameter defaults (Python 3.13: `class Box[T = int]`,
>   `[K: str = str, V = K]`, `[*Ts = *tuple[int]]`, `[**P = [int, str]]`, `type R[T, E = Exception] = ...`).
>   Upstream parsed these as `ERROR` (upstream issue #346). `type_parameter` now accepts a new
>   node kind **`default_type`** (fields **`name`**: `type` — the parameter exactly as it parses
>   without a default, e.g. `constrained_type` / `splat_type`; **`value`**: `type` | `list_splat`).
>   node-types.json change is purely additive (new kind `default_type`; `type_parameter` children
>   gain `default_type`). New corpus case "Type Parameter Defaults (PEP 696)" in
>   `test/corpus/statements.txt`.
> - **fork.13 real-code fix:** an annotation that is an arbitrary expression starting with a
>   subscript (`x: list[dict] or str`, `-> list[int] or None`) parsed as `ERROR`, because
>   `name[...]` was statically committed to `generic_type`. `generic_type` vs `subscript` is now
>   resolved at runtime (declared conflict; `prec.dynamic(1)` keeps `generic_type` whenever both
>   readings succeed, so no existing tree changes). No node-types change. Corpus case
>   "Annotations that are arbitrary expressions starting with a subscript". Real code, files with
>   zero ERROR/MISSING: local corpus 49,974 → 49,975 of 50,000 (99.948% → 99.950%; files valid
>   for Python 3.14: 99.998% → 100% — the 25 left are rejected by CPython 3.14: ASN.1 sources
>   named `.py`, Python 2 / ≤ 3.6 code using `async` as a name or `exec <expr>`, template
>   placeholders, Sage syntax, a syntax-error fixture); django + requests + flask 3,062 of 3,063
>   (the one left is django's intentional syntax-error fixture); numpy + httpx + fastapi 2,067 of
>   2,067. 0 regressions and 0 changed trees against crates.io `tree-sitter-python` 0.25.0.
> - **fork.13 indentation error:** a dedent to a column that matches no enclosing level (CPython:
>   `IndentationError: unindent does not match any outer indentation level`) was accepted silently.
>   The scanner now narrows the level that would be closed to that column and returns a new hidden
>   external token, `_dedent_mismatch`, that no rule accepts: a zero-width ERROR at the start of the
>   offending line; the lines around it keep their blocks. Corpus: `fork_indentation_slices.txt`.
> - **fork.13 slice fields:** `slice` gains the optional fields `start`, `stop`, `step` (`a[1:]`,
>   `a[:1]`, `a[::2]`, `a[1:2:3]`). Additive: the pre-field rule is kept behind a second external
>   token the scanner never returns (`_node_types_compat`), so `slice` still lists `expression` as
>   unnamed children in node-types.json. Corpus: `fork_indentation_slices.txt`.
> - `test/tags/main.py`: added a `definition.constant` assertion covering the module-level
>   constant pattern of `queries/tags.scm` (query itself unchanged from `v0.25.0`).
> - `Cargo.toml`: `links = "tree_sitter_python"`, `tree-sitter` dev-dependency 0.25, licence/authors/
>   repository per the fork licence below. Rust binding (`LanguageFn`, `LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHTS_QUERY`, `TAGS_QUERY`) and `build.rs` (C11 `parser.c` + `scanner.c`) kept as upstream.
> - Added a synthetic smoke corpus (`test/corpus_smoke/`, 14 files) and `tests/smoke.rs`.
>
> Exported C symbols: `tree_sitter_python`, `tree_sitter_python_external_scanner_*` only.
> **Upstream corpus:** 117/117 (+2 fork cases = 119/119); highlight and tags tests pass.
> **Smoke set:** Python **3.14**, 14 files, 0 ERROR / 0 MISSING nodes (all files also accepted by
> CPython 3.14 `ast.parse`): t-strings incl. `rt`/`tr` prefixes (PEP 750), unparenthesised
> `except A, B:` / `except* A, B:` (PEP 758), PEP 695 type params and `type` aliases, PEP 696
> defaults, PEP 701 f-strings (same-quote nesting, multi-line fields with comments, `=` debug,
> nested format specs), `match` (class/mapping/sequence/or/as patterns, guards), walrus,
> positional-/keyword-only params, async/await/async comprehensions, PEP 614 decorators, `except*`,
> `a[*b]`, `global`/`nonlocal`, `X | None` hints, lambdas, all comprehension kinds, every string
> prefix and escape, docstrings.
> **Known gaps:** none for the Python 3.14 target. Beyond target: PEP 810 `lazy import` (Python
> 3.15) parses with an `ERROR` — parked in `test/corpus_gaps/lazy_imports.py`.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fix + conform/tests diff, rebased onto upstream when it moves; the
> PEP 696 fix is dropped if upstream lands an equivalent.
> **Upstream PR:** pending.

# tree-sitter-python

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-python/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-python)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-python)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-python/)

Python grammar for [tree-sitter][].

[tree-sitter]: https://github.com/tree-sitter/tree-sitter

## References

- [Python 2 Grammar](https://docs.python.org/2/reference/grammar.html)
- [Python 3 Grammar](https://docs.python.org/3/reference/grammar.html)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-python/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-python?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-python?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-python?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
