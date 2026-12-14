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
> - **fork.15 fixes from a cross-check against Ruby's own parser** (Prism, Ruby 3.3 to 4.0; each
>   with a synthetic corpus case; node-types change additive only):
>   - Instance, class and global variables and `self` are values, never the method of a call
>     without parentheses (Ruby's `operation`: an identifier, a constant or `super`, the new
>     hidden `_operation`): `@a -1`, `@a [0]`, `$a ?1:2`, `$*<<x` are binary, index, conditional
>     and shift expressions. Case `operators after instance and global variables`.
>   - Scanner, operators attached to an operand (as `/` already was): `&` is binary (`mask&bits`,
>     `obj.size&1`; `each &blk` stays a block argument), `%` is the modulo (`total%count`,
>     `"%d"%[1]`), `<<` is the shift (`list<<item`). Cases `ampersand as binary operator and block
>     argument`, `percent as modulo operator and as string delimiter`, `left shift operator
>     without spaces after an operand`.
>   - Unary `+` in command arguments and after `return` (`puts +1`, `return +"" if done`), as `-`
>     already was (new external tokens `_unary_plus`, `_unary_plus_num`: `+1.abs` is `(+1).abs`,
>     `+ 1.days` is `+(1.days)`). Case `unary plus in command arguments`.
>   - Ruby's `block_call`: calls chained on a command call with a `do` block (`expect(x).to
>     receive(:y) do ... end.once`, `foo a do end.bar b`) are `call` nodes; a `{` right after
>     `recv.meth` opens a block (`items.each { a => b }`). Cases `method calls chained on a
>     command call with a do block`, `brace block after a method call with a receiver`.
>   - Patterns: `expr => pattern` in a block or an argument, `not x in P`, `defined? x in P`
>     (`in` at Ruby's `expr` level, `PREC.TEST_PATTERN`); in `path => __FILE__` the value is the
>     usual `identifier`. Case `pattern tests and matches in blocks and arguments`.
>   - Scanner, heredocs and percent literals: a `#` that starts no interpolation is content
>     (`##{x}`); an empty quoted heredoc identifier ends at the first empty line (`<<""`) or line
>     of blanks (`<<~""`, `<<-""`), also after a line that starts with an interpolation; an end
>     word on the last line without a line break is the `heredoc_end` (both tested in
>     `tests/smoke.rs`); `% one ` and `%` + line break take the whitespace as delimiter. Cases
>     `hash sign before an interpolation in a heredoc`, `heredoc with an empty quoted identifier`,
>     `heredoc with an empty identifier: line-start interpolation and an indented end`, `percent
>     string delimited by whitespace`.
>   - Non-ASCII identifier characters in globals and short interpolations (`$résumé`,
>     `"#@naïve"`). Case `non-ASCII variable names in short interpolations`.
>   - Ruby 4.0 (Feature #20925): a line that starts with `&&`, `||`, `and` or `or` continues the
>     statement, decided in the scanner's line-break check as for a leading `.` (also after comment
>     lines): `&&` / `||` only after an operand, so `||` after `do` stays empty block parameters;
>     not `&&=`, `||=`, `andy`, `and?`, `or!`; a label (`and:`) is a keyword argument of the command
>     call on the previous line. Same `binary` nodes, no node-types change. Cases `logical operators
>     at the start of a line continue the statement`, `block parameters and other words at the start
>     of a line`.
>   - Lambda parameters in parentheses may end with block-local variables (`->(a; b) {}`:
>     `lambda_parameters` gains the `locals` field of `block_parameters`); an endless method body
>     may be a `yield`, `return`, `break` or `next` command (`def each = yield :item`); a line
>     break right after a range operator does not end the range (`(a..` + line break + `b)` is
>     `a..b`, as in Ruby; `[a..` + line break + `]` stays endless); `!@` names the unary `!`, as
>     `~@` names `~` (`def !@`, `:!@`, `x.!@`). Cases `lambda literal with block-local
>     variables`, `endless method with a yield or return command body`, `range with its end on
>     the next line`, `unary not as a method name with @`.
>   - Control and meta escapes (`"\C-a\M-\C-x"`, `?\C-\]`, `?\M-\C-a`, `/\c#{x}/`). Case `control
>     and meta escape sequences`.
>   - A command call as the `for` value (`for x in fetch :all do`): the `in` value is a
>     `_statement`, as `while` / `until` conditions. Case `for loop over a command call`.
>   - `rescue` on the line after a hash key without a value starts the `rescue` clause. Case
>     `rescue clause after a hash key without a value`.
>   - `def self=(v)` and `def super=(v)` are setters. Case `setter methods named self and super`.
>   - Upstream test `chained method calls with blocks but no parens` (expressions.txt) corrected
>     in place: the last `do ... end` belongs to `.g`, not `.j` (Ruby's `block_call: block_call
>     call_op2 operation2 command_args do_block`; Prism and `ruby` agree).
>   - node-types.json: the `in` of `for` gains statement kinds, supertype `_primary` gains
>     `identifier`, `lambda_parameters` gains the `locals` field; nothing removed. Parse table
>     6,378 → 6,398 states (`parser.c` +2.0%); speed unchanged (local corpus, 38.9 MB: 8.42 →
>     8.43 MB/s CPU time, within noise).
>   - Real code: local corpus 8,362 files, 0 regressions vs fork.14, 5 files changed (all now as
>     Prism); files whose syntax facts match Prism 8,353 → 8,358 of 8,359 (the last one needs a
>     local-variable table). Ten public rounds (34,190 files; rounds 8 to 10 on code for Ruby 3.4
>     and 4.0: ruby/ruby master, three Rails apps on Ruby 4.0, Hanami, dry-types, irb, lrama)
>     found no class beyond these fixes and the known gaps below; the last two found none.
>     Prism's own fixtures: 970 of 980 comparable files match.
> - **fork.23 (reported case; `ruby -e 'p …'` shows each):** in a literal without interpolation
>   (`'…'`, `%q` with any delimiter, `%w`, `%i`, `%s`, `:'…'`) Ruby removes the backslash of `\\`
>   and of an escaped delimiter (`\'`, `%q(a\(b\))`), and in `%w` / `%i` of an escaped blank
>   (`%w[a\ b]`): each is now an `escape_sequence`, as in double quotes (`'a\\b\'c\d'` is
>   `(string (string_content) (escape_sequence) (string_content) (escape_sequence)
>   (string_content))`); any other backslash stays text (`\d`), and so does all of a `<<'E'`
>   heredoc. Scanner only (no grammar or node-types change); upstream case "single-quoted strings
>   with backslashes" corrected; case `escapes of literals without interpolation` in `literals.txt`.
>   Real code, 3,000 files against fork.22: 0 regressions, 48 trees changed, only by
>   `escape_sequence` / `string_content`.
> - `Cargo.toml`: version 0.23.1 → 0.25.0, `links = "tree_sitter_ruby"`, `cc` 1.2, `tree-sitter`
>   dev-dependency 0.25, licence/authors/repository per the fork licence below. Rust binding
>   (`LanguageFn`, `LANGUAGE`, `NODE_TYPES`, `HIGHLIGHTS_QUERY`, `LOCALS_QUERY`, `TAGS_QUERY`) and
>   `build.rs` (C11 `parser.c` + `scanner.c`, wasm32 shims) kept as upstream.
> - Added a synthetic smoke corpus (`test/corpus_smoke/`, 14 files) and `tests/smoke.rs`.
>
> Exported C symbols: `tree_sitter_ruby`, `tree_sitter_ruby_external_scanner_*` only.
> **Upstream corpus:** 291/291, one expectation corrected in fork.15 and one in fork.23 (+29 fork
> cases = 320/320);
> highlight tests pass.
> **Smoke set:** Ruby **3.4**, 14 files, 0 ERROR / 0 MISSING nodes (all files also pass `ruby -c`):
> `it` block parameter, hash shorthand `{x:, y:}` / `f(x:, y:)`, anonymous `*`/`**`/`&` and `...`
> forwarding, endless methods (incl. command bodies), `case/in` with array/hash/find patterns, pins
> `^x` / `^(expr)` / `^@ivar`, guards, rightward assignment and `expr in pat`, `_1`/`_2`,
> `Data.define`, refinements, heredocs (`<<~`, `<<-`, quoted, several per line, interpolated),
> `%w`/`%W`/`%i`/`%I`/`%q`/`%Q`/`%r`/`%x` literals, escapes, dynamic symbols, `&.`, both block styles,
> lambdas, `begin/rescue/else/ensure/retry`, modules/mixins, `attr_accessor`, magic comments,
> `=begin/=end`, `__END__`.
> **Known gaps** (rare forms; examples in `test/corpus_gaps/`): an operator after a parenthesized
> `return` / `break` / `next` value (`return(x) ? a : b`) applies to `return`, so that a lone
> `return(x)` keeps its tree; a heredoc started in a one-line interpolation of another heredoc's
> body reads to the end of the file; in `-> a = b() { a }` the `{` attaches to `b()`. Also
> `return - 1` is a `binary` (Ruby: `return(-1)`), and local variables are not tracked, so
> `x [1]` with a local `x` is a call. Other forms from Prism's fixtures that are rejected: from
> Ruby 4.0, `.()` chained after a `do` block (`f x do end.()`) and an endless method with command
> arguments as a command argument (`outer def f = g (x) {}`); `-> a: { }`, `alias %s[a] %s[b]`,
> `def String=`, `?a "a"`, `x y rescue c d`, a non-ASCII heredoc identifier, a backslash-newline
> right after a heredoc start, a percent literal delimited by a line break next to a heredoc.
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
