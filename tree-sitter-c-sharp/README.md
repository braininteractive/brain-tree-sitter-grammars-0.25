# tree-sitter-c-sharp (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-c-sharp>
> (commit `e3971fcb53bf5573a7e0d4ff6db46d2a77a4bf71`, 2026-11-18; upstream crate 0.24.0).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (upstream's `parser.c` was ABI 15 from CLI
> 0.27.2; regenerating with 0.25.10 left `src/grammar.json` and `src/node-types.json` byte-identical
> and refreshed `src/tree_sitter/array.h`).
> **Changes vs upstream** (`src/node-types.json` changes are additive only — no kind or field
> renamed or removed):
> 1. `grammar.js`: the C# 13 `allows ref struct` anti-constraint
>    (`where T : IDisposable, allows ref struct`) is accepted as a `type_parameter_constraint`;
>    `allows` is also added to `_reserved_identifier` so it stays an ordinary identifier/type name
>    elsewhere. node-types: adds the anonymous token `allows`.
> 2. `src/scanner.c` (bug present at upstream HEAD): when `else` was a valid lookahead — i.e. the
>    statement right after an if-statement — the scanner's `#if … else` probe returned `false` for
>    any input, so a statement starting with an external string token (`$"…"`, `$@"…"`, `@$"…"`,
>    `$$"""…"""`, `"""…"""`) became an ERROR. The probe now only claims input that starts with
>    `#`. No node-types change.
> 3. `grammar.js`: `extension_body` (C# 14 extension blocks) accepts `#if`/`#elif`/`#else`/`#endif`
>    around members, like `declaration_list` (was `MISSING #endif`). node-types: `extension_body`
>    children gain `preproc_if`.
>    New corpus cases for all three: `test/corpus/fork-modern-csharp.txt` (4 cases).
> 4. **fork.13 — clean-parse rate on real code.** Local corpus 22,159 → 22,493 of 22,500 files
>    clean (98.48% → 99.97%; 99.99% of the 22,495 valid files), 0 regressions vs crates.io 0.23.1.
>    Fresh repos (not in the local corpus): CsvHelper, Mono.Cecil, StackExchange.Redis and NLog
>    (1,981 files) 98.89% → 99.70%; BenchmarkDotNet, NUnit, protobuf-net and MessagePack-CSharp
>    (4,142 files) 99.64% → 99.86% (99.95% of valid files).
>    - Conditional directives are lexed by `src/scanner.c`, which keeps a stack of open groups and,
>      at each `#if`, reads the group ahead. A group whose branches hold whole items stays a
>      structural `preproc_if`; one that splits a construct (`#if A public #else internal #endif
>      class C`, two method headers sharing a body, a statement header, half an expression,
>      switch-section labels, a `catch` clause or an accessor, switch-expression arms) is read as
>      the compiler reads it with the first branch active: new extras `preproc_if_directive`
>      (`#if` + `condition` field), `preproc_inactive_branch` (from `#elif`/`#else` to `#endif`) and
>      `preproc_endif_directive`. `#` inside a string is never a directive. Look-ahead is bounded
>      (128 KB, 32 directive lines per group).
>    - A block whose branches end the statement (`x; #else y; #endif`) after `return`, `=` (field,
>      local, property initializer) or `=>` (expression-bodied member) is a structural `preproc_if`.
>    - `#if` blocks holding whole comma-terminated arguments (`argument_list`,
>      `attribute_argument_list`) or several enum members with their commas.
>    - A directive line (`#pragma`, `#endregion`, …) that ends the file without a newline (was a
>      hidden MISSING node).
>    - A call returning by reference as an assignment target (`Unsafe.Add(ref p, 1) = v`); `*p++ = v`
>      and `*(T*)(void*)p = v`; a variable named `async` in expressions (`F(a, async)`,
>      `if (async)`, `await async`).
>    node-types (additive): kinds `preproc_if_directive`, `preproc_inactive_branch`,
>    `preproc_endif_directive`; `assignment_expression.left` + `invocation_expression`;
>    `argument_list` / `attribute_argument_list` children + `preproc_if`; `preproc_if` /
>    `preproc_elif` / `preproc_else` children + `argument`, `attribute_argument`. Throughput on the
>    local corpus: 8.3 MB/s (crates.io 0.23.1: 11.7 MB/s). New corpus cases:
>    `test/corpus/fork-preprocessor.txt` (14) and 3 more in `fork-modern-csharp.txt`.
> 5. **fork.14 — valid real code parses clean** (node-types additive: `accessor_list` children +
>    `preproc_if`; `preproc_if` / `preproc_elif` / `preproc_else` children + `accessor_declaration`):
>    `async` as a named argument (`F(async: true)`) and as an untyped lambda parameter
>    (`async => async.Id`); `from _ in xs`; `\"` in an interpolation format clause; a binary
>    `+`, `&&`, `||` or `??` whose right operand is a statement-ending `#if` block, in a declaration
>    or a `return`; `ref *(int*)0`; `(c ? ref a : ref b) = v`; `unsafe` / `extern` destructors;
>    accessors inside `#if` blocks (also with attributes). Cases: `test/corpus/fork14-realworld.txt` (7).
>    Local corpus (22,500 files): 7 → 6 files with errors, none valid C# (a properties file, a diff
>    marker in an inactive branch, a UTF-16 file); 0 regressions, 0 trees changed vs fork.13. Fresh
>    repos EF Core + osu! (10,931 files): 21 fixed, 2 left (`is not (string?, string?)[] x` below,
>    and C# 15 preview `union`); dotnet/runtime CoreLib + LINQ + System.Text.Json and Bitwarden
>    (9,257): 6 fixed, 21 left (15 use C# 15 previews `union` / `closed` / `safe`, 2 are not valid
>    C#, 2 `#error` without a message, 2 `#if` blocks splitting a constructor header or holding dead
>    code).
> 6. **fork.14 — every `identifier` is a leaf**: a contextual keyword used as a name (`int type`,
>    `var var`, `from`, `field`, `with`, `alias`, `notnull`, `scoped`, `file`, `required`, the query
>    words, `async`) was an `identifier` holding the keyword as an anonymous child; the keyword
>    token itself is now aliased to `identifier` (and to `implicit_parameter` in `type => …`), the
>    way tree-sitter-javascript aliases its reserved identifiers. The same words still read as
>    keywords (`var x`, `from … select`, `with { }`, `scoped ref`, `where T : notnull`). The parse
>    structure is kept (hidden `_identifier`), so no other tree changes. node-types: no kind or field
>    changes (`identifier` and `implicit_parameter` are listed as leaves, without the empty
>    `fields`). Cases: `test/corpus/fork14-contextual-names.txt` (5) and `names_are_leaves` in
>    `tests/smoke.rs`. Local corpus (22,500 files) vs fork.13: 0 regressions, 2,913 trees changed,
>    each only by the dropped anonymous child (28,032 identifiers and 643 implicit parameters had
>    one; now none). Fresh repos Npgsql + StackExchange.Redis (1,333 files): 0 regressions,
>    0 identifiers with a child (3,776 before). Parse table +8 states (12,825 → 12,833), same speed.
> - Rust crate: version 0.24.0 → 0.25.0, `links = "tree_sitter_c_sharp"`, `cc` 1.2, dev-dependency
>   `tree-sitter` 0.27 → 0.25; `bindings/rust/lib.rs` keeps the upstream API (`LANGUAGE`,
>   `NODE_TYPES`, `HIGHLIGHTS_QUERY`, `TAGS_QUERY`) — its doc example (an empty string upstream) now
>   parses a C# 14 extension block; `bindings/rust/build.rs` unchanged (C11, `parser.c` +
>   `scanner.c`). Exported symbols: `tree_sitter_c_sharp` and the five
>   `tree_sitter_c_sharp_external_scanner_*` functions only.
> - Added a synthetic smoke set (`test/corpus_smoke/`) and `tests/smoke.rs`.
> **Upstream corpus:** 211/211 (244/244 with the 33 fork cases); highlight tests pass (6 files).
> **Smoke set:** C# 14, 13 synthetic files covering extension members, the `field` keyword,
> null-conditional assignment, `nameof(List<>)`, lambda parameter modifiers without types, partial
> constructors/events, user-defined compound assignment; C# 12/13 primary constructors, collection
> expressions, `params` collections, `ref struct` interfaces / `allows ref struct`, `\e`,
> `ref readonly` parameters, alias-any-type; raw and interpolated raw strings, `required`, `file`
> types, list patterns, records, `with`, file-scoped namespaces, global usings, pattern-matching
> `switch`, `await foreach`, `stackalloc`, generic constraints, tuples, LINQ, attribute targets,
> preprocessor directives, XML doc comments, verbatim/interpolated strings, top-level statements with
> `#:` file-based-app directives — 0 ERROR / 0 MISSING nodes (`cargo test` gate: `!root.has_error()`).
> **Known gaps** (synthetic examples in `test/corpus_gaps/`):
> `(scoped x) => ...` parses without error but reads `scoped` as the parameter type
> (`lambda_scoped_simple_parameter.cs`); a first `#if` branch that is not valid C# (dead code under
> `#if false`, a configuration nobody builds) is an error, since the first branch is the one read
> (`preproc_first_branch_invalid.cs`); an attribute list right before a block of whole declarations
> (`preproc_attribute_before_block.cs`);
> `await`/`and` naming a pattern variable (`contextual_await_and_as_names.cs`); a declaration pattern over
> an array of tuples (`o is (string, int)[] a`: `(` starts a positional pattern); `#error` with no
> message (its `preproc_arg` is required). Not parked: a block
> of list elements followed by more elements (`F(a, #if X b, #endif c)`) parses cleanly but with its
> first branch active rather than as a `preproc_if`. Upstream's note below: `var` and `await` are
> still not identifiers everywhere they are valid (`async` now is, in expressions).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fix + regenerated sources + Rust binding/test diff, rebased onto
> upstream when it moves; the fix is dropped once upstream ships an equivalent.
> **Upstream PR:** pending.

# tree-sitter-c-sharp

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-c-sharp/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-c-sharp)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-c-sharp)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-c-sharp)

C# grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter) based upon the Roslyn grammar with changes in order to:

- Deal with differences between the parsing technologies
- Work around some bugs in that grammar
- Handle `#if`, `#else`, `#elif`, `#endif` blocks
- Support syntax highlighting/parsing of fragments
- Simplify the output tree
- Reduce parser state count and complexity
- Be in-line with tree-sitter's convention where applicable

### Status

Comprehensive supports C# 1 through 14.0 with the following exceptions:

- [ ] `async`, `var` and `await` cannot be used as identifiers everywhere they are valid

### References

- [Official C# 8 Draft Language Spec](https://github.com/dotnet/csharpstandard/tree/draft-v8/standard) provides chapters that formally define the language grammar.
- [Roslyn C# language grammar export](https://github.com/dotnet/roslyn/blob/master/src/Compilers/CSharp/Portable/Generated/CSharp.Generated.g4)
- [SharpLab](https://sharplab.io) (web-based syntax tree playground based on Roslyn)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-c-sharp/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-c-sharp?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-c-sharp?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-c-sharp?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
