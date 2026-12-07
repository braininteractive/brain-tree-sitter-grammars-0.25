# tree-sitter-fsharp (fork)

> **Provenance (fork):** forked from <https://github.com/ionide/tree-sitter-fsharp>
> (commit `2e040fe`, 2026-11-27; fork.14 and earlier: commit `789d8ea`, 2026-07-30).
> **Changes vs upstream:** pin-style dual grammar (LANGUAGE_FSHARP / LANGUAGE_SIGNATURE)
> — already ABI 15 + LanguageFn; version aligned to 0.25.0, dev-dep pinned 0.25; added a
> synthetic smoke-test corpus (test/corpus_smoke/, 10+ files) and tests/smoke.rs.
> Package name `tree-sitter-fsharp` kept verbatim. Upstream corpus: 783/783 (4 expectations
> corrected, see fork.20 fixes 1 and 24); fork corpus `test/corpus/fork.txt`: 26/26; smoke
> corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.20:** rebased onto upstream `2e040fe` (13 upstream grammar commits since `789d8ea`:
> F# 9 nullness `T | null` and `'T: not null`, the block after a `lazy`/`assert` that ends its
> line, string and character literals inside block comments, interpolated-string fixes, the
> verbose `end` of a member block, comment-only lines no longer closing a layout scope, and a
> rewritten `.fsi` grammar); both parsers regenerated with tree-sitter CLI 0.25.10. Upstream
> corpus 524 → 783 tests, all passing.
> **fork.20 node-types (from the rebase):** fsharp adds `nullable_type`; `extern_param.name`
> and `object_expression.block` become optional; unnamed children narrow (`object_expression`
> −identifier, `record_field` −access_modifier, `union_type_field` −byref_type/compound_type/
> function_type). fsharp_signature drops 13 implementation-only kinds that are never valid in a
> `.fsi` (additional_constr_defn, argument_patterns, declaration_expression, do, extern_binding,
> extern_param, fsi_directive_decl, function_declaration_left, function_or_value_defn,
> method_or_prop_defn, property_accessor, property_or_ident, value_declaration). No clean
> fork.14 tree used them (20 corpus files; 557 `.fs`/`.fsx` and 75 `.fsi` files of 4 public
> projects).
> **fork.20 visible change (from the rebase):** a comment alone on its line(s) after a
> declaration now ends inside that declaration's node instead of following it (upstream
> `7c1fea9`: F#'s offside rule ignores comments); 1 of 20 clean corpus trees changes this way.
> **fork.20 visible changes on public code (from the rebase):** in rounds 4–6 below, 119 clean
> trees change: that comment placement, functions with a return type (`let f (x: T) : R`),
> flexible types (`#T list`), F# 9 nullness and delegate signatures.
> **fork.20 — trees checked against FSharp.Compiler.Service's untyped parse** (`ParseFile`,
> SDK 10.0.404, no type checking): validity, and the namespaces, modules, opens, bindings, types,
> members and exceptions of each file with their lines. Local corpus: 20 of 20 valid F# files
> clean and identical (the 21st, `tutorial.fsx`, is rejected by FSC too). Six rounds of fresh
> public repos, 10,559 files: compilers and core libraries (current and 10 years old),
> libraries, web, UI, infra DSL, formatter, CLI, LSP server, type providers, test frameworks,
> game engine, ML, data frames, event sourcing, generated parsers, docs snippets, koans. Round 6
> (510 files, 497 valid for FSC): clean 77.7% (fork.14) → 88.5% (upstream) → 90.1%, declarations
> identical to FSC's in 337 → 388 → 394 files. **Not converged:** rounds 3 to 6 each found new
> grammar failure classes (fixed below, or listed under Known limits). Parse table 22,607
> (fork.14) → 20,467 states, parser.c 58.4 → 50.1 MB; fsharp_signature 16,070 → 14,319 states,
> 20.5 → 17.6 MB; speed within noise of fork.14 (paired CPU time on 392 files: ×1.006, ×1.026).
> **fork.20 node-types (from the fixes):** additive only. fsharp: `mutate_expression.assignee`
> takes every expression kind (fix 25), `brace_expression.block` +range_expression (fix 19),
> `property_accessor` +access_modifier (fix 21), `preproc_if`/`preproc_else` +namespace (fix 15),
> supertype `_pattern` +literal_expression (fix 17); fsharp_signature: the same `preproc_*` and
> pattern additions (new kind `literal_expression`).
> Fixes, as FSC reads the code (cases in `test/corpus/fork.txt`, named after the construct):
> 1. A tuple type binds tighter than `->`: `int * int -> int` is a function from a pair
>    (FSC `SynType.Fun(SynType.Tuple …)`), not a pair whose second element is a function. Upstream
>    expectations corrected in place, by the same rule: `function_defn.txt` "SRTP when constraint
>    on return type (trait member)", `type_defn.txt` "method with complex generic type
>    constraints" and "Test SRTP with tuple argument".
> 2. A type annotation or cast covers the whole type: `(x : int list)`, `(f : 'T option -> 'T
>    option)` (also `:>`, `:?`, `:?>`).
> 3. Float literals are lexed as FSC lexes them (spec 3.8): `1.<Gb>` is the float `1.` with a unit
>    of measure, not the operator `.<`; an unsigned exponent belongs to the literal (`1e6`, `2.5e3`,
>    `1.e3`, which were a number applied to `e6`); `1..10` stays a range (spec 3.8.2).
> 4. An anonymous record type with several fields is a type argument: `ofJson<{| Name: string;
>    Id: int |} array> s` (the type-application lookahead admits `;` inside braces, as FSC's does).
> 5. A record field value that starts on the next, more-indented line is an offside block: `Name =`
>    then `if c then fail ()` and `name` on their own lines is a sequential expression, not
>    `fail () name`.
> 6. A parameterised active pattern takes any number of arguments (FSC `SynArgPats.Pats`):
>    `CustomOp com ctx "get_Zero" [] e`; upstream took two and nested the rest.
> 7. After a comment line, a one-line union type keeps its fields when a named field has a postfix
>    type (`| W of a: E option * c: T`): the GLR reading that ends the type after `E` loses, as in
>    fork.14 (the rebase's comment placement had flipped the tie). See also fix 26.
> 8. A type abbreviation's generic type takes suffixes on one line: `type Cmd<'msg> =
>    Effect<'msg> list`, `E<int>[]`, `E<int> option -> unit` (an ERROR in fork.14 and upstream);
>    only type arguments that start on the line after `<` open a block, as in an `inherit`.
> 9. A line that starts with a quotation, `<@ … @>` or `<@@ … @@>`, starts an expression (FSC's
>    LQUOTE) instead of continuing the previous line as an operator `<`.
> 10. The rules after a `try`'s `with` lay out as a `match`'s: on the line, on the next line at the
>     `with`'s column, or as an indented block (the same tree for each layout).
> 11. A type extension's `with … end` may be empty (`type T with end`), as in FSC.
> 12. `module M = A.B` inside a module is a module abbreviation (FSC `ModuleAbbrev`).
> 13. A comment line between a type's name and its primary constructor keeps the header open
>     (`type T` / `/// doc` / `(x: int) =`): F#'s offside rule does not see comment lines.
> 14. A `;` that ends the input (no final newline) ends the sequence instead of an ERROR.
> 15. A `namespace` may sit inside a top-level `#if`.
> 16. `try … finally` on one line: `finally` closes the try body as `with` does.
> 17. A quotation is a pattern argument (spec 7.2.3): `| SpecificCall <@ f @> (_, _, args) ->`.
> 18. A line that starts with a glued prefix `-`/`+` (`-x`) after a `let` starts an expression
>     (spec 3.8.1, ADJACENT_PREFIX_OP); a spaced `- x` still continues the previous line.
> 19. `{ 1 .. 10 }` without a builder is a range in braces.
> 20. `let (:=) a b = …` defines the operator `:=`.
> 21. A property accessor may have its own accessibility: `with get, private set`.
> 22. An auto-property's value is an offside block, as a method body is, so the members after a
>     multi-line `member val` in a record type stay members.
> 23. A unit of measure or type argument may have a non-ASCII name: `1L<µs>`.
> 24. Match rules that share a line are separate rules: `function Some v -> v | None -> 0` was one
>     rule whose body read `|` and `->` as infix operators. F# has no `|` operator: the bar ends
>     the body (FSC closes it one-sidedly), while a bar inside brackets or after a nested `match`
>     stays with the inner rules, as in FSC. Upstream expectation `expr.txt` "pipe into function
>     expression" corrected in place, by the same rule.
> 25. The target of `<-` is any expression, as in FSC (`declExpr <- declExprBlock`): `arr[i] <- v`
>     (F# 6 indexing) and `x.Item(i) <- v` were an infix `<-`, and `f x <- v` was `f (x <- v)`.
> 26. A type takes a following postfix (`L option`) rather than ending before it, as FSC's parser
>     shifts: after a comment line, `type C = | C of a: E option * loc: L option` left `option` as
>     a stray module element (a regression of the rebase); also `exception E of exn option with`.
> **fork.20 visible changes (from the fixes):** none in the local corpus. On public code, clean
> trees change only where a fix applies. Round 2: 173 of 6,325 (rules of a `match` that is a
> record field's value on its own lines lose the `block` field name, as in a `let` body, fix 5,
> 76 files, comments inside such a value staying in it; tuple and function types 61; pattern
> arguments 20; annotations 19; floats 7; one union type). Rounds 4, 5 and 6: 41, 54 and 69
> trees, by the same causes and one-line rules (fix 24), `<-` targets (25), module abbreviations
> (12), generic abbreviations (8) and try-with rules (10).
> Known limits (fork.20): named-field patterns separated by line breaks only (`A(a = 1` /
> `b = 2)`, common in code that matches the compiler's AST; with `;` they parse); preprocessor
> directives that split a construct (attribute-only `#if` branches, record fields or part of a
> `let` sequence or a pipeline under `#if`, unbalanced branches) and `#elif`; `#nowarn`/`#warnon`
> on their own line inside an indented construct (F# 10) close it (made transparent, the
> directive broke incremental reparses under `tree-sitter fuzz`); inline IL `(# … #)`; record
> spread `{ ...x }`; `as` with a pattern on its right (F# 6); an expression as an enum value
> (`| A = (1 <<< 0)`, F# 8); a multi-line `match` as a `when` guard with `->` on its own line;
> `->` glued to a pattern (`| _-> 0`); `function` rules undented to the `let` column, or a `|`
> up to two columns left of a first rule without a bar; `extern` with `private` or with a return
> attribute and the parameters on the next line; a measure power in a type argument
> (`float<m s^-1>`); a slice with `*` (`a[i, *]`); `lazy let …` with the body on the next line;
> legacy object-expression `and` bindings; `type X private = A | B`; a static call on a type
> parameter (`'T.TryParse s`, F# 7); spaces inside an active pattern name (`( |A|_| )`); a member
> signature ending in a `when` constraint; a line-leading `||` followed by an indented `let`
> block; a prefix operator spans what follows (`-a * b`, `f (%%e, c)`); an unsigned exponent
> followed by a type suffix (`8e0f`), as in fork.14. Trees as upstream's: `let [<A>] f x` is a
> value binding with an attribute pattern; in `x <- 1; y <- 2` the value is `1; y <- 2`.
> `tree-sitter fuzz` (3 seeds): the signature parser is clean; the fsharp failures are exactly
> those of upstream `2e040fe` (9–10 upstream cases per seed whose incremental reparse differs from
> a fresh parse; fork.14 had 8).
> Hostile one-line inputs (100k nested `(`, `{` or `<a>`, a file joined into one line) take
> quadratic time, as in fork.14, under runtimes 0.25.10 and 0.27.1: the scanner asks for the
> column on each scan and scope (the offside rule needs it), and the runtime re-reads the line
> from its start for that on the first call of each token.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-fsharp

tree-sitter grammar for F# (still WIP)
Based on [the 4.1 F# language specification](https://fsharp.org/specs/language-spec/4.1/FSharpSpec-4.1-latest.pdf) (Mostly, Appendix A)
and the [F# compiler parser](https://github.com/dotnet/fsharp/blob/main/src/Compiler/pars.fsy)

## Using the grammar

If you just want to *use* the F# parsers rather than work on the grammar, install the
package for your ecosystem — each has its own usage guide:

| Ecosystem | Package | Guide |
| --- | --- | --- |
| Node.js | [npm: `tree-sitter-fsharp`](https://www.npmjs.com/package/tree-sitter-fsharp) | [bindings/node/README.md](./bindings/node/README.md) |
| Python | [PyPI: `tree-sitter-fsharp`](https://pypi.org/project/tree-sitter-fsharp/) | [bindings/python/README.md](./bindings/python/README.md) |
| Rust | [crates.io: `tree-sitter-fsharp`](https://crates.io/crates/tree-sitter-fsharp) | [bindings/rust/README.md](./bindings/rust/README.md) |
| Go | `github.com/ionide/tree-sitter-fsharp/bindings/go` | [bindings/go/README.md](./bindings/go/README.md) |
| Swift | SwiftPM: `TreeSitterFsharp` | [bindings/swift/README.md](./bindings/swift/README.md) |
| C | built from source (`make` / CMake) | [bindings/c/README.md](./bindings/c/README.md) |
| Neovim | via nvim-treesitter | [below](#adding-to-neovim) |

The rest of this README covers building and developing the grammar itself.

## Getting started

First, run `npm install` to install the `tree-sitter` CLI as a local devDependency (it lands at `node_modules/.bin/tree-sitter`, not on your global `$PATH`).

Run the CLI with `npx tree-sitter <command>` — this resolves the local binary automatically. To regenerate both parsers use `npm run generate`.

To parse a file: `npx tree-sitter parse <file>` (see the [Development](#development) section for more).

### Project structure

This project defines two parsers:

- [./fsharp/grammar.js](./fsharp/grammar.js) — grammar for `.fs`/`.fsx` (source files).
- [./fsharp_signature/grammar.js](./fsharp_signature/grammar.js) — grammar for `.fsi` (signature files). This is **not** a standalone grammar: it starts with `grammar(require("../fsharp/grammar"), { ... })` and overrides/adds a few rules on top of the base. Any change to `fsharp/grammar.js` also changes the derived signature grammar, so both parsers must be regenerated together (`npm run generate`).

Both parsers share the external scanner at [./common/scanner.h](./common/scanner.h). The per-parser `src/scanner.c` files are thin shims that `#include` the header — real scanner logic (newlines, comments, indent/dedent bookkeeping) lives in the header. Each grammar starts with the `file` node.

The generated `src/grammar.json` and `src/parser.c` files are checked into git and validated by CI. Do not hand-edit them; merge conflicts are resolved by re-running `npm run generate`. See [AGENTS.md](./AGENTS.md) for the full development workflow.

### Adding to neovim

tree-sitter-fsharp is supported through the usual installation methods of [nvim-treesitter](https://github.com/nvim-treesitter/nvim-treesitter).

Installing the lastest grammar from this repo involves the following three steps:

1. Update your Neovim config for nvim-treesitter to refer to tree-sitter-fsharp.
2. Run `:TSInstall fsharp` inside Neovim.
3. Copy the files from [./queries/](./queries) to the neovim config directory at`$XDG_CONFIG_HOME/nvim/queries/fsharp/` - see [the Adding queries section of the nvim-treesitter README](https://github.com/nvim-treesitter/nvim-treesitter?tab=readme-ov-file#adding-queries).

The config you need is this (you can use a local path for `url` if you prefer):

```lua
local parser_config = require('nvim-treesitter.parsers').get_parser_configs()
parser_config.fsharp = {
  install_info = {
    url = 'https://github.com/ionide/tree-sitter-fsharp',
    branch = 'main',
    files = { 'src/scanner.c', 'src/parser.c' },
    location = "fsharp"
  },
  requires_generate_from_grammar = false,
  filetype = 'fsharp',
}
```

## Development

The `package.json` defines some helpful targets for developing the grammar:

- Run commands from the repository root so tree-sitter picks up both grammars from `tree-sitter.json`.
- `npm run generate` rebuilds both parsers.
- `npx tree-sitter test` runs all tests for both parsers.
- `npx tree-sitter parse $file` runs the `fsharp` parser on `$file` and outputs the parse tree.
- `npx tree-sitter parse -d $file` runs the `fsharp` parser on `$file` and prints debug information.
- For `.fsi` files, use `npx tree-sitter parse -p fsharp_signature $file` because `tree-sitter parse` does not reliably select the signature parser automatically.

## How to contribute

Clone the project and start playing around with it.
If you find a code example which fails to parse, please reduce it to a minimal example and added to the corpus (`fsharp/test/corpus/*.txt`) as a test case.

For an introduction to developing tree-sitter parsers the [official documentation](https://tree-sitter.github.io/tree-sitter/creating-parsers) is a good reference point.

PRs fleshing out the grammar or fixing bugs are welcome!


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
