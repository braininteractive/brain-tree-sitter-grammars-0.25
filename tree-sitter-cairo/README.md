# tree-sitter-cairo

> **Provenance (fork):** forked from <https://github.com/starkware-libs/tree-sitter-cairo>
> (commit `b04ffb8`, 2026-06-14). Targets Cairo 2.x (Starknet) syntax.
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `Cargo.toml` moved `tree-sitter` from a hard
> dependency to a dev-dependency and now depends on `tree-sitter-language = "0.1"`;
> version set to `0.25.0`; `repository` corrected to the starkware-libs URL; `parser.c`
> regenerated with tree-sitter-cli 0.25.10 (ABI 15); `src/node-types.json` committed;
> added a synthetic smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`.
> Grammar changes: see fork.15; no external scanner.
> **Rebase policy:** binding diff plus the fork.15 grammar fixes, rebased onto upstream when it moves;
> retired if upstream ships an equivalent 0.25 binding and the fixes.
> **Upstream PR:** pending (link will be added here once opened).
> **Licence:** Apache-2.0, upstream's licence, kept as it is (`LICENSE`); `Cargo.toml` and `pyproject.toml`
> say MIT, as upstream's do.
> **fork.15 cross-check against Cairo's own parser:** every file was parsed by `cairo-lang-parser` 2.22.0 and
> by this grammar; definitions, imports, attributes, parameters, every statement and the nesting of every
> expression and pattern were compared line by line, and each difference traced to its cause. Corpus:
> `test/corpus/fork_crosscheck.txt`, one case per fix. node-types additive only: kind `reference_type`
> (in supertype `_type`); token `..=`.
>   1. `a..=b` is an inclusive `range_expression` (it was read as the assignment `(a..) = b`).
>   2. A bare `break` yields to a value that follows it, as a bare `return` does: `break (a, b)` and
>      `break ()` break with a tuple (they were a call of `break`), `break -1` and `break *x` with a
>      negation / desnap (they were a subtraction / multiplication).
>   3. In a struct pattern `..` is an item of the comma-separated list, as in Cairo's parser: `Foo { .. }`
>      and `Foo { a, .., }` parse (they were ERROR).
>   4. `&T` reference types (`reference_type`, like `snapshot_type`; its `&` highlighted like the `@` of a
>      snapshot) and `&x` / `&&x` references (`unary_expression`): Cairo's experimental `repr_ptrs` syntax.
>   Real code: no Cairo file in the local corpus. 18 public projects (2,909 files, 4 rounds; 2,887 that
>   Cairo's parser accepts): clean 2,874 → 2,887, trees identical to Cairo's 2,857 → 2,887; Cairo's own
>   parser test inputs that it accepts: identical 88 → 95 of 101 (the 6 others are rejected by the
>   compiler after parsing: `ref` on a local, a `$` placeholder outside a macro, a missing `;`). Cost:
>   parse table 2,075 → 2,076 states (symbols 250 → 252); parse speed unchanged (CPU time, 717 files,
>   best of 9: 16.14 → 16.11 MB/s). Cairo 0 (`func`, `%builtins`, `tempvar`) is a different language and
>   is not covered. Still accepted although `cairo-lang-parser` 2.22 rejects it: `;` as a statement in a
>   block, keywords and `_` as names, attributes with no item after them, a negative literal as a
>   pattern, a value for a trait constant, non-ASCII characters in string literals.

Cairo grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).
This is heavily inspired (copy pasted) from the [rust](https://github.com/tree-sitter/tree-sitter-rust) grammar for tree-sitter.

# Feedback

While is tested with the [cairo compiler repo](https://github.com/starkware-libs/cairo), [openzeppelin cairo contracts](https://github.com/OpenZeppelin/cairo-contracts) and [alexandria](https://github.com/keep-starknet-strange/alexandria), some patterns can be missing from those files hence cairo files might be incorrectly/incompletely highlighted. If you run into such a situation please create a minimal example that we can reproduce and open an issue.

# License

This project is licensed under the **Apache 2.0**.

See [LICENSE](LICENSE) for more information.

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
