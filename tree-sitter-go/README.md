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
>   except three compiler-test corners, all fixed in fork.15.
> - fork.15 fixes from a cross-check against `go/parser` (Go 1.27.4): both trees reduced to
>   the same facts (declarations, statements and their nesting, the full expression
>   structure) and compared (corpus: `test/corpus/fork15-crosscheck.txt`, 12 cases;
>   node-types additive: `selector_expression.operand` gains `struct_type`, `interface_type`,
>   `parenthesized_type`; `index_expression.index` and `send_statement.value` gain
>   `literal_value`; `type_instantiation_expression.type` gains `selector_expression`; the
>   children of `parenthesized_type` also name `struct_type`, `interface_type`, `pointer_type`
>   and those of `pointer_type` name `struct_type`, all already covered by `_type`):
>   - fork.15: a conversion or an instantiation binds tighter than a leading `*` or `<-`
>     (spec, Conversions): `*(*[]byte)(p)` dereferences the conversion `(*[]byte)(p)` (was a
>     conversion to `*(*[]byte)`), `(*S[K, V]).M` points to `S[K, V]` (was `(*S)[K, V]`).
>   - fork.15: `<-` associates with the leftmost `chan` (spec, Channel types):
>     `chan<- chan int` is `chan<- (chan int)` (was `chan (<-chan int)`), `<-chan int(c)` is
>     `<-(chan int(c))`.
>   - fork.15: the names of a parameter list are all present or all absent (spec, Function
>     types): `(trap, a1, …, a9 uintptr)` is ten names of one type (with ten or more names the
>     first ones became unnamed parameters of types `trap`, `a1`…); a mixed list is an error.
>   - fork.15: in an `if`, `for` or `switch` header, a type name before `{` opens the block
>     (spec, Composite literals): `for _, s := range t.xs { f(s) }` followed by a block is
>     no longer the literal `t.xs{f(s)}` with the next block as its body.
>   - fork.15: valid code that gave an error: `const ( A = 1 )` and `var ( x = 1 )` on one
>     line; consecutive labels before `}` (`L: M: }`); method expressions on type literals
>     (`interface{ M() }.M`, `(*struct{ T }).M`); a parenthesized builtin, `(new)(int)`,
>     `(make)([]int, n)`; a generic method value with several type arguments, `v.M[A, B]`
>     (Go 1.27).
>   - fork.15: `new(expr)` (Go 1.26) also when the operand starts like a type:
>     `new(*n.Next())`, `new(a[0])`, `new((n + 1))` gave an error; text that reads both ways
>     stays a type, `new(*T)`, `new(G[int])`.
>   - fork.15: composite literals whose type is inferred (Go tip, 1.28) also as the value of a
>     send and as an index, `ch <- {1, 2}`, `m[{1, 1}] = {2, 2}`.
>   - fork.15: upstream case "Type conversion expressions" corrected to the spec: it expected
>     `<-chan int(c)` as a conversion to `<-chan int`; the spec's own example reads it as
>     `<-(chan int(c))` and `go/parser` agrees (the case's input comment is upstream's).
>   - fork.15: upstream case "String literals" (error recovery): after the unterminated
>     string, `e` is now kept as a `const_spec` before the ERROR, as a one-line `const ( … )`
>     group may end without a terminator.
>   Agreement with `go/parser` (files whose facts are identical, of the files both parse):
>   local sample of 30,000 files from 254 projects 29,913 → 30,000; golang/go `src/` and
>   `test/` 11,257 of 11,338 → 11,349 of 11,349; 18 fresh public projects not in the local
>   corpus (16,129 files) 16,095 of 16,128 → 16,129 of 16,129. Parse states 1,901 → 2,146
>   (+12.9%); parse time 0.92–0.99 of fork.14's in interleaved runs (same-grammar control
>   0.99–1.01), so no slower. Local corpus (1,027,183 files) vs fork.14: 0 regressions, the
>   same 4 deliberately invalid files with errors; 6,560 clean trees change, each in a file
>   where fork.14 disagreed with `go/parser` and fork.15 agrees (a conversion or instantiation
>   under `*` in 4,795 files, parameter names in 1,793, a header type name before `{` in 30,
>   channel direction in 6).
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
> **Upstream corpus:** 67/67, two expectations corrected in fork.15 (see above); 86/86 with
> the 19 fork cases. **Smoke corpus:** 14 files, 0 ERROR / 0 MISSING nodes.
> **Known gaps:** none for code the Go compiler accepts. `go/parser` also accepts text that
> every Go compiler rejects (`.(type)` outside a type switch, `[...]T` outside a literal, a
> type literal as a value, `const B byte` without a value, `~x` as an operand, a value as a
> type-switch case, a conversion with two arguments, `new(T...)`); those give an ERROR
> here. Kept on purpose: statements and declarations without a package clause (snippets);
> not checked: invalid escapes in literals, `for a, b, c := range`, `go`/`defer` of a
> non-call.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** conform/tests diff plus the grammar fixes above, rebased onto upstream
> when it moves; each fix is dropped once upstream ships an equivalent.
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:** `name` of
> a `const a, b = 1, 2` and `type` of a type-switch `case int, string:`. Trees and node types are
> the same; a query such as `(const_spec name: (identifier) @n)` now matches every one (runtimes up
> to 0.27 stop at the first child under a field on a hidden rule; tree-sitter#6042 fixes it on
> master). node-types: unchanged. Test: `tests/field_query.rs`. Parse states 2,146 → 2,155.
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
