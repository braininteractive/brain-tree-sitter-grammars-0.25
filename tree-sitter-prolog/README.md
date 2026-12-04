# tree-sitter-swi-prolog (fork)

> **Provenance (fork):** forked from <https://github.com/Looted/tree-sitter-swi-prolog>
> (commit `432908b123bdcbdf91b07bc4f11ae857f422f2ad`, 2026-11-16). Crate `tree-sitter-swi-prolog`,
> C symbol `tree_sitter_swi_prolog`; kept in the `tree-sitter-prolog` directory of this
> collection.
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (`src/parser.c`, `src/grammar.json`,
> `src/node-types.json`, `src/tree_sitter/*.h` committed).
> **Changes vs upstream:**
> - grammar (lexical): quoted atoms, strings and back-quoted strings share one body
>   (`quotedText()` in `grammar.js`) in which a hex (`\x41\`) or octal (`\101\`) escape takes
>   its closing backslash. Upstream read `'\x41\', 'x'` and `"\101\", "b"` as one token running
>   to the next quote (an ERROR). No node-types change. Corpus cases in
>   `test/corpus/fork-quoted-escapes.txt`;
> - grammar: SWI-Prolog quasi-quotations `{|Syntax||Text|}` as one token, new node kind
>   `quasi_quotation` (a new alternative wherever a primary term is allowed; no node kind or
>   field renamed or removed). Corpus case in `test/corpus/fork-quasi-quotations.txt`;
> - Rust crate: version 0.25.0 (upstream 0.1.3), `links = "tree_sitter_swi_prolog"`,
>   `tree-sitter = "0.25"` as the dev-dependency (upstream 0.26.7); the doc example of
>   `bindings/rust/lib.rs` parses a module with a DCG rule, and a test checks that the
>   query constants compile;
> - added `tests/smoke.rs` and a synthetic smoke corpus (`test/corpus_smoke/`);
> - fork.13, real-code fixes (corpus cases in `test/corpus/fork-realworld.txt`):
>   - operators the file declares: the scanner reads each directive ahead (a zero-width
>     `_declare` token after `:-`) and records the prefix and postfix operators of its `op/3`
>     calls, also in module export lists and module-qualified (`user:(mode)`); a later
>     occurrence of such a name, not directly followed by `(` or `{`, comes from the scanner as
>     a declared-operator token, so `not member(X, L)` is `not` applied to `member(X, L)` and
>     `N ff` is a `postfix_operation` (new node kind, fields `argument`, `operator`). Undeclared
>     names are never read as prefix or postfix operators, except a directive whose whole body is
>     `name Term` (`:- attribute dom/1.` with `attribute` declared by a library), and only when no
>     other reading parses (lowest dynamic precedence);
>   - zero-arity compounds `foo()` and `D.put()` (new node kind `zero_arity_compound`, field
>     `functor`);
>   - arguments and list elements up to priority 1200 as SWI-Prolog reads them (`f(a;b)`,
>     `opt(A|B)`, `f(a:-b)`, `[a;b, c]`, `[:- dynamic(p/1)]`);
>   - symbolic prefix operators that a library declares (`~A`, `--Stream`, `:Goal`, `//Path`),
>     and operator symbols used as atoms before an infix operator (`X = - ; ...`,
>     `Op = // -> ...`, `... --> ...`), parsed with GLR so the reading that parses wins;
>   - quoted sign operators (`'-'1`) and a quoted atom as an unknown infix operator (`1 '' 2`);
>   - Scryer/Trealla partial strings `"abc"||Tail` (layout or comments may separate the bars);
>     `(|)` and the quoted infix bar `'|'`;
>   - letters without case (CJK, kana: `国`) start an atom, combining marks continue a name,
>     Unicode math/arrow symbols are symbol characters (`≤`); binary/octal digit groups separated
>     by a space; a block comment right after the clause end (`a./* ... */`).
>
>   The `operator` node of a prefix operator that can also be an atom now has its operator token
>   as an anonymous child (named trees unchanged). node-types additive only
>   (+`zero_arity_compound`, +`postfix_operation`). Real code, clean files: Scryer + Trealla +
>   packages-http 1151 → 1213 of 1221; swipl-devel 552 → 574 of 575; unseen packages-semweb/
>   pengines + mndrix libs + Anniepoo examples 138 → 140 of 141; unseen packages-sgml/clib/chr +
>   weblog 126 → 129 of 130. 0 regressions;
> - not copied from upstream: its local editor/agent configuration (`AGENTS.md`, `CLAUDE.md`,
>   `opencode.json`, `.mcp.json`, `.codex/`, `.cursor/`, `.vscode/`), nor its `.kb/` knowledge-base
>   folder and the `kibi-report.yml` workflow that reads it (process notes, not part of the grammar).
>
> No global C symbols other than `tree_sitter_swi_prolog` and
> `tree_sitter_swi_prolog_external_scanner_*`.
> **Upstream corpus:** 21/21. Fork corpus: 13/13.
> **Smoke corpus:** ISO Prolog + SWI-Prolog 9, 18 files (`test/corpus_smoke/`), 0 ERROR and
> 0 MISSING nodes.
> **Known gaps** (snippets parked in `test/corpus_gaps/`):
> - operators declared outside the file (by a library) are not known: an unknown infix operator
>   is read at priority 700 and parses, but an undeclared prefix operator outside a directive
>   body and an undeclared postfix operator are ERRORs, as the upstream corpus test "Unknown
>   prefix and postfix operators are errors in their own clause" requires
>   (`user_prefix_postfix_operators.pl`); SWI-Prolog's block operators (`op(200, yf, {})`) are
>   not supported;
> - an operator symbol touching `{` is a SWI dict tag, so ISO `-{a}` is an ERROR
>   (`symbol_atom_before_curly.pl`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fixes + crate/test diff, rebased onto upstream when it moves.
> **Upstream PR:** pending.

# tree-sitter-swi-prolog

[![Kibi requirement health](https://looted.github.io/tree-sitter-swi-prolog/kibi-report/badge.svg)](https://looted.github.io/tree-sitter-swi-prolog/kibi-report/)

[SWI-Prolog](https://www.swi-prolog.org) grammar for [tree-sitter](https://tree-sitter.github.io/tree-sitter/).

It parses the Prolog that real SWI-Prolog projects are written in, not only ISO core:

- the default SWI-Prolog operator table, including `:` module qualification, `=>` single-sided unification, `=@=`, `>:<`, `:<`, `as`, `$`, and declaration prefixes such as `dynamic`, `discontiguous`, `meta_predicate`, `multifile` and `table`
- operators from common libraries: `library(clpfd)` (`#=`, `in`, `..`, ...), `library(chr)` (`<=>`, `==>`, `\`), `library(semweb/rdf_db)` (`^^`), `library(wasm)` (`#Value`, `Expr[Index]`) and the `rdf_meta`, `persistent`, `record` and `html_meta` declarations
- dicts (`_{name: "x"}`, `Tag{...}`) and functional notation on dicts (`D.key`, `D.put(k, V)`)
- strings, back-quoted strings, `0'c` character codes, radix integers (`16'FF`), digit groups (`1 000 000`), rationals (`1r3`) and special floats (`1.0Inf`)
- Unicode atoms and variables, multi-line quoted text, `%` and `/* */` comments, and a leading `#!` line
- the clause terminator: a `.` followed by layout (any Unicode white space character), a `%` comment or the end of the input ends the clause, and a `.` followed by any other character does not, as in `a.b` or `X =.. L`

Clauses are structured for tools: every top-level term is a `clause` (with `head`, `neck` and `body` fields), a `directive` or a `query`.

```
max(X, Y, X) :- X >= Y, !.

(clause
  head: (compound_term functor: (atom) arguments: (arguments (variable) (variable) (variable)))
  neck: (operator)
  body: (binary_operation left: (binary_operation ...) operator: (operator) right: (atom))
  (end))
```

## Coverage

CI parses SWI-Prolog's own `boot/` and `library/` sources and fails if fewer than 99.5% of top-level terms parse without errors. On SWI-Prolog's current `boot/` and `library/` 99.88% of terms parse cleanly, and on the full SWI-Prolog 10.0.2 library with packages (413 files, about 240,000 lines) 99.91%; the rest use prefix operators their files declare themselves.

## Limits

A tree-sitter grammar has a fixed operator table, so operators declared at load time with `op/3` are not known while parsing:

- an unknown infix operator between two operands, symbolic or alphanumeric (for example `X ===> Y` or `X cis Y`), is read as an infix operator at priority 700, so the clause still parses, with the grouping that priority gives
- unknown prefix and postfix operators produce an `ERROR` node for that term only; the parser recovers at the next clause
- the parser does not lower operator priorities the way SWI-Prolog does in some argument positions, so `foo(:- a)` or `foo(a|b)` are errors

A negative number literal is parsed as the prefix operator `-` applied to the number.

## Queries

- `queries/highlights.scm`: syntax highlighting
- `queries/tags.scm`: predicate definitions (clause heads, including module-qualified heads and single-sided-unification heads with guards), module declarations, and calls. `@name` is the predicate name without arity; count the head's arguments for the arity, and add two for DCG rules (neck `-->`)
- `queries/locals.scm`: variables are local to their clause, directive or query

## Usage

Node, Rust, Python, Go, Swift and C bindings are generated by `tree-sitter init`. For the browser or other WebAssembly hosts, build the parser with:

```sh
npx tree-sitter build --wasm
```

and load `tree-sitter-swi_prolog.wasm` with [`web-tree-sitter`](https://www.npmjs.com/package/web-tree-sitter).

## Development

```sh
npm install
npx tree-sitter generate
npx tree-sitter test
npx tree-sitter build --wasm
npm run test:unit
node scripts/check-corpus.mjs path/to/prolog/sources
```

The unit tests in `test/unit/` cover all of the project's own code: `grammar.js` and `grammar/` (every node type, field and child type in `src/node-types.json` is produced by a sample), the queries (every pattern matches), `src/scanner.c` (with a C unit test) and the scripts. `npm run coverage` runs them and fails below 100% (it needs `gem install bashcov` for the shell scripts). `npm run mutation` runs mutation testing: Stryker on the JavaScript, regenerating the parser for each grammar mutant, and `test/mutation/mutants.mjs` on `src/scanner.c` and the shell scripts.

`grammar/operators.js` lists the operator tables. To support another library's operators, add them to the matching table with their SWI-Prolog priority and type.

## Releasing

Releases are made from [changesets](https://github.com/changesets/changesets).

1. A pull request with a user-visible change adds a changeset: run `npx changeset`, pick the bump and describe the change for users. CI fails a pull request without a changeset; for a change users don't see, add an empty one with `npx changeset --empty`.
2. When it is merged, the **Release** workflow opens (or updates) a **Version packages** pull request that applies all pending changesets: it bumps the version in every manifest and writes their text into `CHANGELOG.md`.
3. Merging that pull request releases the new version: the `vX.Y.Z` tag and GitHub release (with the changelog section as notes and the Wasm parser attached), npm, crates.io and PyPI.

The release step publishes only what is missing for the current version, so if a registry fails, run the **Release** workflow again from the Actions tab. Don't create tags or releases by hand.

## License

MIT


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
