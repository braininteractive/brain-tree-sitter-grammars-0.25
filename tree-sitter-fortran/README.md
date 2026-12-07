# tree-sitter-fortran (fork)

> **Provenance (fork):** forked from <https://github.com/stadelmanma/tree-sitter-fortran>
> (commit `d05165a6f0bd044ba1f89865927a752dd5168e66`, 2026-11-12).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (`src/parser.c`, `src/grammar.json`,
> `src/node-types.json`, `src/tree_sitter/*.h` committed).
> **Changes vs upstream:**
> - grammar: `enum_statement` accepts the Fortran 2023 named interoperable enum
>   `enum, bind(c) :: name` (adds an optional `type_name` child to `enum_statement`;
>   no node kind or field renamed or removed); corpus case in
>   `test/corpus/fork-modern-fortran.txt`;
> - parser regenerated with CLI 0.25.10 (upstream pins 0.26.3; ABI 15 either way);
> - Rust crate: version 0.25.0, edition 2021, `links = "tree_sitter_fortran"`,
>   `tree-sitter-language` as the only dependency, `tree-sitter = "0.25"` as a dev-dependency;
>   `serde_json` kept as a build-dependency because `build.rs` generates the public
>   `KEYWORDS` constant from `src/grammar.json`; C compiled as C11 into
>   `libtree-sitter-fortran.a` (upstream: `libparser.a`); `bindings/rust/lib.rs` now also
>   exports `FOLDS_QUERY`, `INDENTS_QUERY`, `LOCALS_QUERY` and `TAGS_QUERY`, and its doc
>   example parses a real module;
> - added `tests/smoke.rs` and a synthetic smoke corpus (`test/corpus_smoke/`).
> - fork.13, real-code fixes (grammar + scanner; corpus cases in `test/corpus/fork-realworld.txt`):
>   preprocessor conditionals nest inside interfaces and derived types (whose branches may hold
>   `private`/`public`/`sequence`); `#if` blocks may hold `else if`/`else` clauses of an `if`;
>   `!=` in a preprocessor condition (scanner token; `!` otherwise starts a comment);
>   conditionals inside a continued statement are read as if their first branch were taken:
>   the scanner folds the directive lines and the `#else`/`#elif` branches into the
>   line-continuation token (an anonymous extra), so the statement parses as one but the other
>   branches appear in no node (a heuristic: the build may take another branch);
>   types given by a preprocessor macro (`Vec :: x`, `TYPE_(KIND_), intent(in) :: y`) and
>   macro calls as type-bound procedure names (`generic :: get => MAYBEWRAP(get_x)`);
>   `DATA` statements among executable statements; `contains` as a variable name.
>   node-types additive only: `variable_declaration.type` +`identifier`/`call_expression`,
>   binding declarators +`call_expression`, `preproc_*` children +`elseif_clause`/`else_clause`/
>   `sequence_statement`, `_statements` +`data_statement`. Real code, clean files:
>   stdlib/fpm/json-fortran/toml-f 791 → 793 of 800; FMS/modflow6/bspline/astro-toolkit 988 →
>   1003 of 1003; unseen ccpp-physics/pFUnit/focal/fhash 396 → 408 of 410; unseen
>   netcdf-fortran/datetime/M_CLI2/fortran-curl/fortran-utils 233 of 238 (all five failures are
>   `#include` fragments with no program unit). 0 regressions.
>
> No global C symbols other than `tree_sitter_fortran` and
> `tree_sitter_fortran_external_scanner_*`.
> **Upstream corpus:** 145/147 with CLI 0.25.10 — the two failures are the `:cst`
> test cases in `expressions.txt`, which use a test attribute that only CLI ≥ 0.26 understands
> (0.25.10 reads their expected concrete syntax tree as an S-expression); both pass with CLI
> 0.26.3 (147/147, plus the 6 highlight/tag test files), and the 0.25 parse of each input matches
> its expected tree node for node (kind, field, range and leaf text; fork.20). Fork corpus: 15/15 (fork.20).
> **Smoke corpus:** Fortran 2018 (+ Fortran 2023), free-form source, 17 files
> (`test/corpus_smoke/`), 0 ERROR and 0 MISSING nodes.
> **Source form:** free form only (`tree-sitter.json` file types `.f90`, `.F90`, `.f95`,
> `.F95`); fixed form (`.f`, `.for`, `.f77`) is not supported.
> **Known gaps** (snippets parked in `test/corpus_gaps/`):
> - fixed-form source: column-1 `C`/`*` comments and column-6 continuation (`fixed_form.f`);
> - the C preprocessor is not run: an `#include` that supplies part of a statement
>   (`cpp_include_inside_statement.F90`), non-Fortran text in a branch the build never compiles
>   (`cpp_inactive_branch_text.F90`), a construct split across conditionals — its opening
>   statement in one (alternative `subroutine`/`type`/`do` headers, `associate` under
>   `#ifndef _OPENMP`) and its end outside it or in another (`cpp_conditional_construct_header.F90`,
>   fork.20), a macro that expands to part of a declaration (`#define ALLOCABLE_ , allocatable`,
>   then `real ALLOCABLE_, dimension(:,:) :: area`; `cpp_macro_inside_declaration.F90`, fork.20) —
>   and `#include` fragments with no program unit (`include_fragment.F90`) are ERRORs.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fix + crate/test diff, rebased onto upstream when it moves.
> **Upstream PR:** pending.
> **fork.14 node-types completeness** (additive: kinds `statement_label_reference`, `concurrent_mask` added):
> - `statement_label_reference` (`goto 10`, `do 10 i = ...`) had no named entry: the rule was
>   `alias($.statement_label, 'statement_label_reference')`, an anonymous alias of a rule, whose entry
>   (entries of rules are keyed by name) took the place of the named rule's. The label is now aliased
>   directly, as `statement_label` does: `prec(1, alias($._integer_literal, 'statement_label_reference'))`.
>   The named node keeps its anonymous `"statement_label_reference"` child, now a leaf: the anonymous
>   `"statement_label"` below it is gone (node-types cannot describe an anonymous node with a child).
> - `concurrent_mask` (`do concurrent (i = 1:n, a(i) > 0)`) had no entry: it was an alias of the
>   `_expression` supertype, for which the generator writes none. It is now a rule (`$._expression`); same tree.
> Parse table 10,062 → 10,063 states. Against fork.13: local corpus (2 files) 0 changed; fpm, json-fortran,
> minpack, PRIMA, Quantum ESPRESSO (`PW/src`, `Modules`), 1,092 files: 0 regressions, 0 fixed, 108 changed
> trees, each only by the anonymous `"statement_label"` leaf (no named node differs). Corpus: upstream
> `statements.txt` cases. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).

# tree-sitter-fortran

![Build Status](https://github.com/stadelmanma/tree-sitter-fortran/actions/workflows/ci.yml/badge.svg?branch=master)

Fortran grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter). Adapted from [this Fortran grammar](http://slebok.github.io/zoo/index.html#fortran_f90_waite-cordy).

## Setup and usage

> [!IMPORTANT]  
> Prefer using the `tree-sitter-cli` installed from `npm` as shown below. This
> is to ensure all developers use the same version of `tree-sitter`, avoiding
> compatibility problems.

Follow these steps to set up and run `tree-sitter-fortran`:

1. **Clone the repository**

2. **Install dependencies**

    ```sh
    npm install
    ```

3. **Generate the parser**

    ```sh
    npm run generate
    ```

4. **Run the tests**

    ```sh
    npm run test
    ```

5. **Update the tests (if needed)**

    If you have modified the grammar and need to update test expectations:

    ```sh
    npm run test -- --update
    ```

6. **Check `highlights.scm` (if needed)**

    If you have changed nodes used in `highlights.scm`, review and update it
    accordingly. Even if tests pass, outdated highlights may need fixing!


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
