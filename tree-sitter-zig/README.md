# tree-sitter-zig (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-zig>
> (commit `6479aa13f32f701c383083d8b28360ebd682fb7d`, 2025-09-10).
> **Changes vs upstream:** pin-style fork — upstream already ships ABI 15 `parser.c`, a
> `tree-sitter.json`, and a modern `tree-sitter-language` `LanguageFn` Rust binding (no
> external scanner). Crate version aligned to `0.25.0` for this fork line
> (upstream crate `tree-sitter-zig` is `1.1.2` — deliberate: consumed only as a git-tag
> dependency; never publish to a registry under the upstream name, `0.25.0 < 1.1.2` would
> register as a downgrade); added a synthetic smoke-test corpus (`test/corpus_smoke/`,
> 12 files) and `tests/smoke.rs`. Grammar changes: see fork.13 and fork.20. Package name `tree-sitter-zig`
> kept verbatim — drop-in replacement for the crates.io release.
> **Validation note:** upstream ships no `tree-sitter test` corpus at this revision; the
> 12-file smoke corpus (structs, enums/unions, error sets, comptime, control flow,
> optionals, allocators, tests, pointers/slices, builtins, multiline strings) parses at
> 0.00% error nodes under the cargo smoke gate.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending (fork.13 grammar fixes).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.13 (real-world clean rate):** grammar fixes (node-types additive except one relaxation: `struct`/`opaque`/`enum`/`union` declarations' children `required` true → false, as `struct {}` used to parse with a hidden MISSING identifier): empty containers; Zig 0.15 clobbers `::: .{ .memory = true }`; `async` / `await` as names (Zig 0.15+) while `async f()` still parses; `true:` / `null:` labels; `*if (c) A else B`; parenthesized field types. Clean files: local corpus 247 → 255 of 255; ghostty + http.zig + zap + zig-clap 903 → 932 of 934 (2 left: a labeled block before a slice sentinel, `[0..n: {...} :null]`); zig std/src/langref subset + TigerBeetle + Bun subset 1032 → 1119 of 1120 (the one left is a langref example that must not compile).

> **fork.20 (checked against Zig's own parser):** every file is also parsed by `std.zig.Ast` of Zig 0.17.1
> (parse only) and the two trees are compared (declarations, statements, operators with their operands).
> Local corpus: 255/255 clean, trees identical to Zig's on 99.6 % of the comparable files (34 % before,
> mostly operator precedence). Four rounds of public projects (2,994 files: arocc, zls, libvaxis, pg.zig,
> jetzig, libxev, zf, microzig, ziglings, lightpanda, vulkan-zig, superhtml, buzz, mach, fundude, river,
> zigmod, poop, zigimg, Zig's behavior tests): every file Zig accepts is clean (2,915; fork.14 failed 18 of
> them; the 79 others are ziglings exercises broken on purpose), identical trees 31-59 % → 99.5-100 % per
> round. Fixed, each with a case in `test/corpus/realworld.txt`: a suffix (`.name`, `(args)`, `[i]`, `.*`,
> `.?`) binds tighter than a prefix type operator, `?std.mem.Allocator`, `*Self(T)`, `E!T.U`
> (`TypeExpr <- PrefixTypeOp* ErrorUnionExpr`); `try` is a prefix operator and `catch` sits with `orelse`,
> left-associative (`try f() orelse x` is `(try f()) orelse x`); both ends of a range are whole expressions
> (`s[n + 1 ..]`); `!x` is the logical not, an inferred error set only in a function's return type
> (`FnProto <- ... EXCLAMATIONMARK? TypeExpr`); the `bitpack` container layout of Zig 0.18, still a name
> elsewhere; clobbers given by any expression (`AsmClobbers <- COLON Expr`); a destructuring assignment
> after `defer`. Corrected in place: "Primitive-named label and pointer to if type" expected `!f()` after
> `break :b` as a call of an error union type; it is the logical not of the call (`PrefixOp <-
> EXCLAMATIONMARK`). Parse states 1,887 → 1,915; paired CPU time on the 255 local files 0.95× fork.14's. node-types additive only (clobbers take an
> expression; `defer` / `errdefer` / `suspend` / `nosuspend` may hold a destructuring
> `variable_declaration`; token `bitpack`). `highlights.scm`: `bitpack` is a modifier keyword. Not
> reported as errors: `**` (array repetition) and `errdefer |e|`, removed in Zig 0.17 but valid before.

# tree-sitter-zig

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-zig/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-zig)
[![npm][npm]](https://www.npmjs.com/package/@tree-sitter-grammars/tree-sitter-zig)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-zig)

Zig grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

## References

- [Zig Grammar](https://github.com/ziglang/zig-spec/blob/master/grammar/grammar.y)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-zig/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/@tree-sitter-grammars/tree-sitter-zig?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-zig?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-zig?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
