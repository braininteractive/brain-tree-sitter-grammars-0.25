# tree-sitter-go (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-go>
> (commit `2346a3ab1bb3857b48b29d779a1ef9799a248cd7`, 2025-09-15).
> **Generator:** regenerated with tree-sitter CLI 0.25.10 -> ABI 15 (`LANGUAGE_VERSION 15`).
> **Changes vs upstream:**
> - `src/` regenerated with CLI 0.25.10 (upstream used 0.25.8).
> - fork.13 grammar fixes for real code (corpus: `test/corpus/realworld.txt`, 2 cases;
>   node-types.json unchanged):
>   - Go 1.26 `new(expr)`: `new(42)`, `new(int64(1))`, `new(f())`, `new(T{...})`, `new(x + 1)`,
>     `new(-1)`, `new(a.b.c)`, `new(clock.Now().Add(d))`, `new(true)`. A bare name, `pkg.Name`,
>     `*T` and every type literal still parse as types, so `new(T)` trees are unchanged; the
>     operand of `new(true)` / `new(false)` is now `true` / `false` instead of `type_identifier`.
>   - An empty statement needs no terminator of its own when a statement follows it:
>     `func() int { ; return 1 }`, `a(); ; b()` (seen in machine-generated code).
>   Clean parses on a local corpus of 50,000 real `.go` files: 49,994 -> 49,998 (the other two
>   are not Go: a Python script named `go`, a deliberately broken fixture); unbiased checks on
>   fresh clones: hugo, prometheus, kubernetes subset 3,767 -> 3,846 of 3,846; caddy, fzf,
>   GitHub CLI, etcd and terraform subsets 3,063 -> 3,101 of 3,101. 0 regressions against
>   crates.io 0.25.0.
> - fork.14 grammar fixes for real code (corpus: `test/corpus/fork14-realworld.txt`, 5 cases;
>   node-types additive: `method_declaration` gains the optional field `type_parameters`;
>   `argument_list` and `expression_list` children gain `literal_value`), from Go tip:
>   generic methods (`func (r *Rand) N[Int intType](n Int) Int`); composite literals whose type is
>   inferred (`x.Addrs = {nil}`, `return {"k": {v}}`, `send(ctx, {...})`) in value positions only;
>   a variadic argument after the type in `new(T, xs...)`; empty `if ; ok {` / `switch ; {`
>   initializers; a last declaration or statement without a final newline.
>   Local corpus (1,027,185 files): 16 → 4 files with errors, all 4 deliberately invalid
>   (CodeQL extractor tests); 12 fixed, 0 regressions vs fork.13; 93 files ending without a
>   newline lose a zero-width anonymous node at the end (no kind or field changes). Fresh repos
>   golang/go (incl. `test/`), minio and traefik: every file the Go compiler accepts parses clean,
>   except three compiler-test corners listed under Known gaps.
> - Crate: version 0.25.0 (unchanged), `links = "tree_sitter_go"`, dev-dependency
>   `tree-sitter = "0.25"`, licence/authors/repository per the fork. Rust binding keeps
>   upstream's `LANGUAGE`, `NODE_TYPES`, `HIGHLIGHTS_QUERY`, `TAGS_QUERY`; doc example now uses
>   generics, a generic type alias and range-over-int; adds a query-compilation test.
> - Exported C symbols: `tree_sitter_go` only (the grammar has no external scanner).
> - Added a synthetic smoke corpus (`test/corpus_smoke/`, 13 files, Go 1.25: generics with
>   type sets, generic type aliases (1.24), range over int (1.22) and over functions /
>   `iter.Seq` (1.23), `min`/`max`/`clear` (1.21), struct tags, embedding, channels, `select`,
>   labels/goto, `//go:build` / `//go:embed` / cgo preamble, every literal form, method values
>   and expressions, type switches, `defer`/`recover`, `iota`, variadics) and `tests/smoke.rs`
>   (zero ERROR / zero MISSING per file, plus expected node kinds).
>
> **Upstream corpus:** 67/67 (74/74 with the 7 fork cases). **Smoke corpus:** 13 files,
> 0 ERROR / 0 MISSING nodes.
> **Known gaps:** only in Go compiler tests: a method expression on a type literal
> (`interface{ m() }.m`), two consecutive labels before `}` (`L:\nM:\n}`), and explicit
> instantiation with several type arguments on a composite-literal operand (`S[T]{}.f[A, B]`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** conform/tests diff plus the grammar fixes above, rebased onto upstream
> when it moves; each fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending.

# tree-sitter-go

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-go/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-go)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-go)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-go)

[Go](https://go.dev/ref/spec) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-go/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-go?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-go?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-go?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
