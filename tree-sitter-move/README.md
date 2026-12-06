# Treesitter Semgrep Move on Aptos (BETA)

> **Provenance (fork):** forked from <https://github.com/aptos-labs/tree-sitter-move-on-aptos>
> (commit `12906b3`, 2026-02-17).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> crate version set to `0.25.0`; `parser.c` regenerated with tree-sitter-cli 0.25.10
> (ABI 15); added a synthetic smoke-test corpus (`test/corpus_smoke/`, 12 files) and
> `tests/smoke.rs`. Grammar and scanner changes: see fork.15. Dialect: **Move on Aptos** (Move 2:
> enums, `match`, spec language, attributes).
> **Rebase policy:** binding diff plus the fork.15 grammar fixes, rebased onto upstream when it moves;
> retired if upstream ships an equivalent 0.25 binding and the fixes.
> **Upstream PR:** pending (link will be added here once opened).
> **Licence:** Apache-2.0 (© Aptos Foundation), upstream's licence, kept as it is (`LICENSE`); `Cargo.toml`,
> `package.json` and `pyproject.toml` say Apache-2.0; `tree-sitter.json` says MIT, as upstream's does.
> **fork.15 cross-check against the Move parser of Aptos:** every file was parsed by the parser of the Aptos
> Move compiler (aptos-core `legacy-move-compiler`, language version 2.5, parser only) and by this grammar;
> modules, imports, constants, structs and enums, function signatures, spec blocks and their members,
> every statement and the nesting of every expression and pattern were compared line by line, and each
> difference traced to its cause. Corpus: `test/corpus/fork_crosscheck.txt`, one case per fix.
> node-types additive, except one approved change: the children of `type_parameters` and `type_arguments` are
> no longer required (`<>`, fix 11). Added: kinds `negative_literal`, `range_pattern`, `weight_annotation`,
> `spec_lemma`, `spec_modifies_of`, `spec_reads_of`, `proof_block`, `proof_body` and the `proof_*` statements;
> fields `for_expression.spec`, `spec_block.proof`; `spec_update.name` +`dot_expression`; children of
> `spec_include` +`condition_properties`, of `spec_property` +`name_access_chain`, of `type_arguments`
> +`dot_expression`; patterns +`negative_literal` / `range_pattern`; 10 tokens. One external token added
> (`&mut`).
>   1. `<` right after a name opens type arguments, `<` after a space compares, as in the Move parser:
>      `f<A, B<C>>(x)` is a call (it was read as the comparisons `f < A` and `B<C> > (x)`), and `name <`
>      no longer forks the parse. `vector<T>[..]` takes either.
>   2. `as` casts the whole expression before it: `(a + b as u8)` casts the sum (it cast `b`).
>   3. A branch, loop body or match arm that starts with `{` is that block alone: `if (c) { a } else { b } + 1`
>      adds 1 to the `if` (the `else` branch took the `+ 1`).
>   4. An `if` or `loop` that ends with a block, or a `match`, followed by a binary operator is the first
>      operand of a chain that is one operand: `a + if (c) { x } else { y } + b` is `a + ((if ..) + b)`.
>   5. No `;` is needed after a statement that ends with `}` (a block, `match`, or an `if` / loop that ends
>      with a block; Move 2.4).
>   6. Match arms: `,` is required after an expression arm and optional after a block arm and the last arm
>      (`A => x.f(), B => ..` read `()` as the tuple pattern of a next arm).
>   7. `&mut` is one token only before a space, as in the Move lexer: `&mutator_ref` borrows `mutator_ref`
>      (it was `&mut` then `ator_ref`). An external token: its scanner runs at every expression and type.
>   8. `for` takes its invariant in the header or after the body (`for (i in 0..n spec { .. }) { .. }`).
>   9. `let E::V = e;` unpacks a variant without fields; `x.f::<T>(..)` (the `::` obsolete since Move 2.2)
>      is a method call; literal patterns may be negative (`-1i8`) or ranges (`1..5`, `0..=9`, `10..`).
>   10. Spec language: `spec f(x: u64): u64 { .. }` is the spec block of `f` (it was a spec function);
>      `public const`; `include [abstract] S;`; `pragma verify = 0x1::m::f;`; `ghost` variables; and the
>      Move 2.4 prover forms: `proof { .. }` after a spec block, `lemma`, `[weight = N]`,
>      `modifies_of<f>(..) ..;`, `reads_of<f> ..;`, `update s.g = ..;`, `aborts_of<cb.f>(..)` (a behavior
>      predicate on a field).
>   11. `<>` is an empty list, as in the Move parser: `fun f<>()`, `struct S<>`, `enum E<>` and `spec fun g<>()`
>      declare no type parameters; `f<>()`, `S<> {}`, `x.f<>()`, `vector<>[]` and the type `S<>` pass no type
>      arguments.
>   Real code: no Move file in the local corpus. 19 public projects (aptos-core framework and examples,
>   DEX, lending, order book, bridges, oracles, messaging, stablecoins, NFT tools, naming, staking,
>   identity, libraries, tutorials; 4 rounds): 1,350 files, of which 1,348 are accepted by the Aptos
>   parser: clean 1,335 → 1,348, trees identical to the Aptos parser's 1,193 → 1,348. The compiler and
>   prover test suites of aptos-core (4,647 accepted files): clean 4,348 → 4,555, identical 4,137 → 4,553.
>   Cost: parse table 2,359 → 2,577 states (+9.2%); parse speed (CPU time, 683 files, per-file best of 21,
>   median of 6 paired runs): 19.4 → 19.2 MB/s (−1.0%: the `&mut` scanner costs 3.7%, the other fixes make
>   parsing about 2.5% faster).
>   Sui Move is a different dialect and is not covered: the Sui and IOTA code of Pyth, Wormhole and
>   Movemate (422 files) parses as before (388 clean); the Sui framework, in Move 2024 (`module a::b;`,
>   `public struct`, `let mut`), does not.
>   Not parsed (Aptos test suites only): state labels (`S |~ e`, `exists S in *`); a behavior predicate on a
>   pack (`ensures_of<P { f: z }.f>`, which fork.14 read as comparisons); `&if ..`; calls of an indexed
>   function value (`v[0](x)`); `(if ..).f`; decimal addresses; `fun for()`.

Semgrep integration and Move Tree-sitter grammar

## Project Structure

Most files within this repo are auto-generated by `tree-sitter`. The only files you need to care about:

- `grammar.js`: the main grammar rules for move programming language;
- `src/scanner.c`: the external scanner used in `grammar.js`. Currently, it is used to scan block (document) comments and line document comments. It’s unlikely you will need to update it or add new scanners;
- `batch-test.py`: a Python script for testing the grammar. It will recursively scan the given paths and test files ending with `.move` against the grammar.
Usage: `python3 batch-test.py <PATH> [ ... <PATH> ]`. 
**You should run `tree-sitter generate` each time you modify the grammar before testing.**
- `.github/workflows/test-on-repo.yaml`: GitHub Workflow configurations.

## Setting up the Environment

Before contributing to the grammar rules, install and configure `tree-sitter` . A good way to install it is going through tree-sitter's [Getting Started](https://tree-sitter.github.io/tree-sitter/creating-parsers#getting-started) section.

It is recommended to use a node version manager for Node.js runtimes.

By the time you have finished, you should have these installed and configured:

- Node.js (optimally installed by a version manager);
- A working C compiler (for macOS user, this is shipped by **Xcode Command Line Tools**);
- `tree-sitter` installed either through `cargo` or `npm`. Be sure that `tree-sitter` can be found within `$PATH`.
- (Optional) Rust compiler and Cargo.

Additionally, you may also want to install `Python` for batch testing the rules.

You need to execute `tree-sitter init-config` under the repo to initialize `tree-sitter` for the first time.

## Writing the Rules

Mostly likely, `grammar.js` is the only file requiring modifications. It is rare to update `src/scanner.c`.

Tp learn how to write tree-sitter grammar DSL, see:

- https://tree-sitter.github.io/tree-sitter/creating-parsers#the-grammar-dsl
- https://tree-sitter.github.io/tree-sitter/creating-parsers#writing-the-grammar

In addition, a few sources you may need:

1. https://github.com/tree-sitter/tree-sitter-rust: Rust’s tree-sitter grammars.
2. https://github.com/tree-sitter/tree-sitter-javascript: JavaScript’s tree-sitter grammars.
3. [third_party/move/move-compiler/src/parser/syntax.rs](https://github.com/aptos-labs/aptos-core/blob/main/third_party/move/move-compiler/src/parser/syntax.rs): Move’s top-down parser, the de-facto grammar reference.
    
    Be aware, the documents within `syntax.rs` (especially the doc comments before a parsing method) could be **incomplete** or **wrong**. You should always read the codes for reference.
    
    Also, when contributing to this repo, be sure to pull `aptos-core` periodically in case of new language features.
    

After you finish coding, run `npm run format` to format your code.

Finally, run `tree-sitter generate` to check

1. whether `grammar.js` contains any syntax errors;
2. whether the rules contain any conflicts. Tree-sitter’s documents serve as a great literature for resolving conflicts.

## Testing the Grammar

To test the grammar on an individual file, run:

```bash
$ tree-sitter parse ${MOVE_FILE}
```

Some useful flags for debugging:

- `-d`: show parsing debug log;
- `-D`: produce the log.html file with debugging parsing graphs.

You would get a parsing tree in the standard output after execution. An error message may be present at the last line, and you can jump to the place based on the line and column number. **Line numbers and column numbers start from 0**.

Remember to test the rule on a larger scale using `batch-test.py`.

## Submitting the Code

You should run 

```bash
npm run format
tree-sitter generate
```

before committing. Remember to include all updated generated code into your git commit.

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
