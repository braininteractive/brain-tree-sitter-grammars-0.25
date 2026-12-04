# tree-sitter-ruby (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-ruby>
> (commit `ad907a69da0c8a4f7a943a7fe012712208da6dee`, 2026-03-10; upstream crate 0.23.1).
> Regenerated with tree-sitter CLI 0.25.10 → ABI 15 (was ABI 14; `src/parser.c`,
> `src/grammar.json`, `src/node-types.json`, `src/tree_sitter/*.h` committed). The 0.25 generator
> marks `comment` and `heredoc_body` as `"extra": true` in node-types.json and folds the redundant
> `_arg` out of `rescue_modifier.body` (`_arg` is a subtype of `_statement`, still listed) — no
> parse-tree change.
> **Changes vs upstream:**
>
> - Grammar fix — endless methods with a command-call body (Ruby 3.1: `def greet(name) = puts "hi #{name}"`,
>   `def log = logger.info "msg"`, `def self.build(x) = new x`, `def run = each do ... end`,
>   `def quiet = puts "x" rescue nil`). Upstream parsed these as `ERROR`. New hidden rules
>   (`_endless_command_method`, `_endless_command_singleton_method`, `_endless_command_method_rest`,
>   `_endless_command`, `_endless_command_rescue`) are aliased to the existing `method`,
>   `singleton_method`, `call` and `rescue_modifier` kinds, at expression level as in Ruby's own
>   `endless_command`. node-types.json change is purely additive: `_expression` gains subtypes
>   `method` and `singleton_method`; the `body` field of `method` / `singleton_method` gains `call`.
>   New corpus case `"end"-less method with command body` in `test/corpus/declarations.txt`.
> - `src/scanner.c`: `NON_IDENTIFIER_CHARS` made `static` (was an exported global symbol).
> - **fork.13 real-code fixes** (each with a synthetic corpus case):
>   - `def super(...)` / `def self` — methods named after these keywords (as `def class` already
>     worked); the name is an `identifier` (no node-types change). Case `method named super or self`.
>   - `return(x if y)`, `next(a; b)`, `break(x rescue nil)` — after these keywords an immediately
>     following `(` may hold statements; the `argument_list` reading is kept whenever both succeed
>     (runtime-resolved conflict, `prec.dynamic(-1)`). Additive: `return` / `next` / `break` children
>     gain `parenthesized_statements`. Case in `test/corpus/control-flow.txt`.
>   - Scanner: a heredoc started inside a multi-line interpolation of another heredoc's body now
>     starts at the next line break of that interpolation (each heredoc records its nesting depth;
>     the innermost started heredoc is the one scanned). Previously its body was parsed as code and
>     swallowed the rest of the file. No node-types change. Case in `test/corpus/literals.txt`.
>   - Scanner: symbols of punctuation globals (`:$:`, `:$'`, `:$;`, `:$,`, `:$.`, `:$@`, `:$=`,
>     `:$$`, `:$?`, `:$"`, `:$\`) are `simple_symbol`. No node-types change. Case in `literals.txt`.
>   - Real code, files with zero ERROR/MISSING: local corpus 8,362 → 8,366 of 8,370 (99.90% →
>     99.95%; valid files 99.95% → 100%, the 4 left are ERB templates and a non-Ruby text file);
>     rails + rubocop 5,359 → 5,361 of 5,361; jekyll + brew 2,656 of 2,657 (the one left is a
>     shell script named `rake`). 0 regressions against crates.io `tree-sitter-ruby` 0.23.1.
> - `Cargo.toml`: version 0.23.1 → 0.25.0, `links = "tree_sitter_ruby"`, `cc` 1.2, `tree-sitter`
>   dev-dependency 0.25, licence/authors/repository per the fork licence below. Rust binding
>   (`LanguageFn`, `LANGUAGE`, `NODE_TYPES`, `HIGHLIGHTS_QUERY`, `LOCALS_QUERY`, `TAGS_QUERY`) and
>   `build.rs` (C11 `parser.c` + `scanner.c`, wasm32 shims) kept as upstream.
> - Added a synthetic smoke corpus (`test/corpus_smoke/`, 14 files) and `tests/smoke.rs`.
>
> Exported C symbols: `tree_sitter_ruby`, `tree_sitter_ruby_external_scanner_*` only.
> **Upstream corpus:** 291/291 (+5 fork cases = 296/296); highlight tests pass.
> **Smoke set:** Ruby **3.4**, 14 files, 0 ERROR / 0 MISSING nodes (all files also pass `ruby -c`):
> `it` block parameter, hash shorthand `{x:, y:}` / `f(x:, y:)`, anonymous `*`/`**`/`&` and `...`
> forwarding, endless methods (incl. command bodies), `case/in` with array/hash/find patterns, pins
> `^x` / `^(expr)` / `^@ivar`, guards, rightward assignment and `expr in pat`, `_1`/`_2`,
> `Data.define`, refinements, heredocs (`<<~`, `<<-`, quoted, several per line, interpolated),
> `%w`/`%W`/`%i`/`%I`/`%q`/`%Q`/`%r`/`%x` literals, escapes, dynamic symbols, `&.`, both block styles,
> lambdas, `begin/rescue/else/ensure/retry`, modules/mixins, `attr_accessor`, magic comments,
> `=begin/=end`, `__END__`.
> **Known gaps:** none for the Ruby 3.4 target. Beyond target: Ruby 4.0 leading `||` / `&&` /
> `and` / `or` line continuation parses with a `MISSING` node — parked in
> `test/corpus_gaps/leading_logical_operators.rb`.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fix + conform/tests diff, rebased onto upstream when it moves; the
> endless-command fix is dropped if upstream lands an equivalent.
> **Upstream PR:** pending.

# tree-sitter-ruby

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-ruby/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-ruby)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-ruby)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-ruby)

Ruby grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

#### References

- [AST Format of the Whitequark parser](https://github.com/whitequark/parser/blob/master/doc/AST_FORMAT.md)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-ruby/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-ruby?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-ruby?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-ruby?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
