# tree-sitter-groovy (fork)

> **Provenance (fork):** forked from <https://github.com/dekobon/tree-sitter-groovy>
> (release 0.2.2, 2026-06-04), published upstream as `dekobon-tree-sitter-groovy`; the crate
> name is kept. Covers `.groovy`, `.gradle`, `.gvy`, `.gy` and `Jenkinsfile`.
> **Changes vs upstream:** crate version `0.25.0` (fork line); fork.3: named arguments in
> parenthesis-free commands (`sh script: 'ls', returnStdout: true`, see CHANGELOG
> `[Unreleased]`); fork.13: the real-code fixes below; fork.20: Groovy's statement and command
> rules (below).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE. (Upstream is
> dual-licensed Apache-2.0 OR MIT; this fork takes it under the MIT option. `LICENSE-APACHE` and
> `LICENSE-MIT` are upstream's files, kept as shipped.)
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **Upstream PR:** n/a before fork.13; the fork.13 fixes are upstream candidates.
> **fork.13 (real code):** `grammar.js` and `src/scanner.c` (node-types additive only — new kinds
> `array_creation_expression`, `array_initializer`, `dimensions_expr`, `diamond`,
> `lambda_expression`, `synchronized_statement`, `tuple_expression`; new optional fields
> `object_creation_expression.body`, `for_in_statement.type`, `variable_declarator.type`,
> `closure_parameter.default`, `instanceof_expression.name`, `method_declaration.default`; wider
> `command_chain` receivers/arguments). Now parsed: declarations with modifiers or annotations and
> no type (`final x = 1`, `static final A = 1`, `@Library('lib') _`), `def Type name`, array and
> generic declarations without initializer, annotations and modifiers in any order; `final` /
> annotated parameters, `catch (e)`; commands with several arguments and dotted receivers
> (`assertEquals a, b`, `System.setProperty k, v`, `jar.manifest.attributes 'K': 'v'`) and as
> values (`def r = getService 'x', T`, `env.X = sh script: 'ls', returnStdout: true`); trailing
> closures (`stage('x') { … }`, `xs.collect { … }.sum()`); Java lambdas; anonymous classes and
> `{{ }}` initializers; diamond; array creation; for-each with `:`; nested types, typeless
> `static m()` methods, interface `default` methods, annotation-type defaults, `def <T> T m()`;
> `trait … implements`, enum modifiers/annotated constants and constants without `;`;
> `synchronized`; `(a, b) = …`; `.class`; `record` / `pipeline` / `var` / `trait` as names;
> Unicode identifiers; `\` line continuation; `@Grab` on imports. Newline rules (zero-width
> scanner markers): `def x` NEWLINE `x = 1`, `f()` NEWLINE `[1, 2].each { }`, `return` NEWLINE
> `next()` and `continue` NEWLINE `count++` are two statements. Scanner: `//` and `/*` inside
> GStrings are text; `/` is division only where an operator can follow, so `(/=/)`, `(/ {a}/)` and
> multi-line operand slashy strings parse; `\$` after a quote in `"""…"""`; `<` opens type
> arguments only before a type-shaped `<…>` (`val<min ? a : b` is a comparison).
> Local corpus of 6,415 `.groovy`/`.gradle`/`Jenkinsfile` files: 5,202 → 6,365 clean (81.1% →
> 99.2%; 100% of the 6,365 valid files — the other 50 are Qute / Velocity templates). Downloaded
> (unseen) repos: spock + jenkins-infra/pipeline-library + Gradle docs snippets, 88.1% → 99.7%;
> nextflow + grails-core + job-dsl-plugin, 57.8% → 99.4% (99.9% of valid). 0 regressions.
> Synthetic cases: `test/corpus/fork-realworld.txt` (24), `test/stress/real_code_shapes.groovy`.
> **fork.20 (statements and commands, as Groovy parses them):** the scanner now supplies Groovy's
> statement rules. A zero-width separator ends a statement at a newline unless the next line
> continues it (`.`, `?.`, `?:`, `&&`, `in`, `else`, `catch`, `finally`, `throws`, a closure, ...;
> GroovyParser.g4 `sep` / `nls`, the SPECIFICATION.md §6.4 token that was never wired), and a
> zero-width command marker applies Groovy's `isInvalidLocalVariableDeclaration` (`Type name`
> declares, `foo bar` calls). Now parsed as Groovy does: `println it`, `agent any`,
> `implementation project(':a')`, `log.info msg`, `id 'x' version 'y'` and odd chains (`a b c` is
> `a(b).c`), `expect(x).andReturn y`, `object.get(k) is NULL`, `new File(f).withWriter 'UTF-8', { }`,
> `check"/a"`, string-named commands (`'a.b' 'x'`, `"$name" v`), `foo default: x`; `String s = v`
> after a comment is one declaration (fork.14 split it in two), `Type name` and `int a, b = 0`
> without initializer; `}` NEWLINE `else` / `catch` / `finally` / `while`; typeless declarations
> with modifiers are methods unless capitalised (`protected initAnt()`, `static make(a)`);
> `(int) (a / b)` is a cast. node-types additive only (`command_chain.receiver` may be a
> `string_literal`, `field_access.object` a `command_chain`, `labeled_statement.statement` a
> `block`). Expectations corrected in place (they contradicted the Groovy grammar and Groovy's own
> parser): "Plain two-identifier line is not a command (regression: agent any)" (a command),
> "Closure with multiple statements in body" (`{ a b c }` is `a(b).c`), "Classic switch with
> default" (`foo default: bar` is a command with a named argument), and fork.13's "Commands with
> several arguments and dotted receivers", "for-each with a colon and typed for-in", "Trait
> implements, enum modifiers and annotated constants", "A list on a new line is not a subscript".
> Also as Groovy parses them: `{ … }` opening a statement is a code block (`c = { … }` and
> `{ … }.call()` stay closures); `foo(a b)` and `or(b(e) or(c(e)))` (a command in call
> parentheses); `x.tasks['a'] dependsOn('b')`; `def final x`, `def static f()`; `var` as a
> parameter modifier and in `for (var x in xs)`; lambda parameter defaults
> (`(T a, B b = null) -> …`); record component defaults; `try (r)` with an existing variable;
> `catch (final e)`; `Net net() default @Net`; type annotations (`new @A T<@B U>()`,
> `implements @A I`, `<T extends @A B>`, `String @A []`); annotated `package`; after a `,`,
> `B(x, y) { … }` in an enum is a constant (Groovy's greedy `enumConstants`); a primitive type as a
> command argument (`testNum int, 100`). node-types additive only (new optional field
> `record_component.default`; `method_declaration.default` may be an `annotation`; `annotation`
> children in `package_declaration`, `object_creation_expression`, `array_type`, `superclass`,
> `super_interfaces`, `extends_interfaces`, `type_parameter`, `wildcard` and `catch_clause`;
> `identifier` in `resource_specification`; `block` as a statement). Expectations corrected in
> place: three closure cases whose input was a bare `{ … }` statement (a block in Groovy) now
> assign the closure (`c = { … }`).
> Cross-check against Groovy 4.0.33 (parse and conversion only; declarations, calls, statements
> and owners per line) on 6,397 valid local files: 1,576 → 6,397 identical (24.6% → 100%).
> Unseen public projects, 20 rounds (95 projects: Spock suites, Jenkins shared libraries and
> pipelines, Gradle builds and plugins, Grails / Micronaut / Ratpack apps, Job DSL, IoT drivers,
> game-mod scripts, ERP scripts): 49,285 files, 48,929 → 49,118 clean (99.3% → 99.7%; the rest are
> templates, or rejected by Groovy too). Real code: 6,397 clean, 0 regressions. Parser states
> 5,741 → 5,723; parse CPU −19% (paired). Hostile inputs: the scanner's look-aheads stop past 32
> nesting levels (`((((…` and `a(a(a(…` stay linear); `deep_tag_50k` is slow on runtime 0.25.10
> only (its error recovery, as in fork.14; 0.3 s on 0.27.1). Known limits below. Cases:
> `test/corpus/fork-statements.txt` (63).

# tree-sitter-groovy

[![CI](https://github.com/dekobon/tree-sitter-groovy/actions/workflows/ci.yml/badge.svg)](https://github.com/dekobon/tree-sitter-groovy/actions/workflows/ci.yml)
[![CodeQL](https://github.com/dekobon/tree-sitter-groovy/actions/workflows/codeql.yml/badge.svg)](https://github.com/dekobon/tree-sitter-groovy/actions/workflows/codeql.yml)
[![npm](https://img.shields.io/npm/v/@dekobon/tree-sitter-groovy)](https://www.npmjs.com/package/@dekobon/tree-sitter-groovy)
[![crates.io](https://img.shields.io/crates/v/dekobon-tree-sitter-groovy)](https://crates.io/crates/dekobon-tree-sitter-groovy)
[![PyPI](https://img.shields.io/pypi/v/dekobon-tree-sitter-groovy)](https://pypi.org/project/dekobon-tree-sitter-groovy/)

Tree-sitter grammar for [Apache Groovy](https://groovy-lang.org/) —
the JVM scripting language used in Jenkins pipelines, Gradle build
files, and Spock test specifications.

**Published as**: `@dekobon/tree-sitter-groovy` on npm,
`dekobon-tree-sitter-groovy` on crates.io and PyPI,
`github.com/dekobon/tree-sitter-groovy` as a Go module / Swift package.
The unscoped name belongs to the upstream comparison grammar linked
below; the C library (no naming conflict) still ships as
`libtree-sitter-groovy`.

This grammar is **purpose-built** for Groovy (it does not extend the
`tree-sitter-java` grammar). It synthesises the best ideas from the
two existing community grammars while closing every operator and
statement gap they left open:

- [`amaanq/tree-sitter-groovy`](https://github.com/amaanq/tree-sitter-groovy)
  — clean precedence table and shebang handling, but mis-shapes
  Groovy-specific syntax (Elvis `?:`, safe navigation `?.`, spread
  operators, regex `=~` / `==~`, traits, exclusive ranges, identity
  `===` / `!==`, spaceship `<=>`, etc.) as Java-shaped parse trees.
- [`murtaza64/tree-sitter-groovy`](https://github.com/murtaza64/tree-sitter-groovy)
  — purpose-built for Groovy, broad operator coverage and slashy
  strings, but has open bugs around empty block comments, multi-catch,
  multi-assignment, enums, switch-arrow, and a `pipeline`-at-EOF
  constraint.

The full design is in [`SPECIFICATION.md`](SPECIFICATION.md).

## Status

Fully functional Groovy 2.x--4.x parser with complete operator
coverage, GString interpolation, generics, closures, command chains,
and six language bindings. See [Known limitations](#known-limitations)
for deferred items.

## Operator coverage

Every Groovy operator emits a **distinct named node** so downstream
tooling can identify each by node kind alone — no `MISSING`-child
inspection, no tree-shape heuristics. This is the contract that
closes
[`dekobon/big-code-analysis#246`](https://github.com/dekobon/big-code-analysis/issues/246)
(Elvis short-circuit counting) and
[`dekobon/big-code-analysis#247`](https://github.com/dekobon/big-code-analysis/issues/247)
(all Groovy-specific operator gaps).

| Category | Operators |
|---|---|
| Arithmetic | `+` `-` `*` `/` `%` `**` `++` `--` |
| Relational | `<` `<=` `>` `>=` `==` `!=` `<=>` (spaceship) |
| Identity | `===` `!==` |
| Regex | `=~` (find) `==~` (match) |
| Logical | `&&` `\|\|` `!` `==>` (implication) |
| Bitwise | `&` `\|` `^` `~` `<<` `>>` `>>>` |
| Conditional | `? :` (ternary) `?:` (Elvis) |
| Assignment | `=` `+=` `-=` `*=` `/=` `%=` `**=` `<<=` `>>=` `>>>=` `&=` `^=` `\|=` `?=` (Elvis assign) |
| Range | `..` `..<` `<..` `<..<` |
| Member access | `.` `?.` `??.` (safe chain dot) `*.` (spread-dot) `.&` (method pointer) `.@` (direct field) `::` (method reference) |
| Subscript | `[]` `?[]` (safe index) |
| Spread | `*args` `*:` (spread-map) |
| Membership | `in` `!in` `instanceof` `!instanceof` |
| Coercion | `as` |

## Editor support

Tree-sitter queries (`queries/groovy/highlights.scm`,
`folds.scm`, `indents.scm`, `injections.scm`) are provided for editor
integration. Slashy and dollar-slashy string bodies inject as `regex`
for nested regex highlighting.

Recognized file extensions: `.groovy`, `.gradle`, `.gvy`, `.gy`, and
`Jenkinsfile`.

### Filetype detection

The repo ships `ftdetect/groovy.lua` and `ftplugin/groovy.lua` for
Neovim. Neovim's built-in filetype detection already maps `*.groovy`,
`*.gradle`, and the bare filename `Jenkinsfile` to filetype `groovy`;
the shipped `ftdetect/groovy.lua` fills the gaps by mapping:

- `*.gvy` and `*.gy` — declared in `tree-sitter.json` but not in
  Neovim's defaults.
- `*.jenkinsfile` — uncommon (the canonical name is `Jenkinsfile`) but
  declared in `tree-sitter.json` and used by some teams as an
  editor-detection hook.
- `Jenkinsfile.*` variants (`Jenkinsfile.ci`, `Jenkinsfile.release`,
  …) — common in repos with multiple pipelines, not handled by
  Neovim's built-in detection.

The existing `ftplugin/groovy.lua` then calls `vim.treesitter.start()`.
Highlighting only renders once the parser binary and
`queries/groovy/highlights.scm` are registered with `nvim-treesitter`
(or equivalent) — without that, the `start()` call is a no-op and the
buffer falls back to non-treesitter highlighting.

For files that don't match any of those (e.g. a hand-named
`build-pipeline` with no extension), opt in with one of:

- **Modeline** at the top of the file:
  `// vim: set filetype=groovy :`
- **Per-project autocmd** in `.nvim.lua` (sourced after `:cd` into the
  project via Neovim's `'exrc'`). Note `vim.fn.getcwd()` is evaluated
  when the autocmd is *defined*, so this snippet belongs in a
  per-project config, not a global `init.lua`:

  ```lua
  vim.api.nvim_create_autocmd({ "BufRead", "BufNewFile" }, {
    pattern = vim.fn.getcwd() .. "/jenkins/*",
    callback = function() vim.bo.filetype = "groovy" end,
  })
  ```

Other editors follow the same pattern: rely on built-in detection for
the common extensions and override per-directory or via a header
comment for the rest.

## Building

```bash
npm install
make build
make test
```

## Bindings

Available bindings: C, Go, Node.js, Python, Rust, Swift. See
`bindings/` for binding-specific READMEs and tests.

For Rust consumers:

```toml
[dependencies]
dekobon-tree-sitter-groovy = "0.1"
tree-sitter = "0.25"
```

```rust
let mut parser = tree_sitter::Parser::new();
let language = dekobon_tree_sitter_groovy::LANGUAGE;
parser.set_language(&language.into()).expect("Error loading Groovy parser");
let tree = parser.parse(source, None).unwrap();
```

## Known limitations

These are documented in detail in
[`docs/divergences-from-spec.md`](docs/divergences-from-spec.md).

- **Groovy 5 contextual keywords** (`val`, `async`, `await`, `defer`)
  are not yet exposed as keyword tokens. They parse as plain
  identifiers, matching Groovy 2.x--4.x compiler behavior.
- ~~Typed local declarations require an initializer~~ **Supported in
  fork.20**: `String x` declares, `foo bar` calls (Groovy's rule).
- ~~Leading-operator line continuation~~ **Fixed in fork.20**: `a`
  NEWLINE `+ b` is two statements, as in Groovy; `.`, `?:`, `&&` and
  the other binary operators may still start a continuation line.
- **fork.20 limits** (valid Groovy that still parses with an error):
  statements inside a GString interpolation (`"${if (a) return b}"`),
  `outer.new Inner()`, an empty interpolation `"${}"`, and a lambda
  right after a callee (`configurations.all (Configuration it) -> { }`,
  `foo(a) -> a`: the GLR form costs +36% parser states).
- ~~Named arguments in parenthesis-free command calls~~ **Supported
  since 2026-07-17**: `sh script: 'ls', returnStdout: true` parses as
  a `command_chain` with `named_argument` children (GLR fork with
  dynamic precedence on the named-argument rule; the fork dies without
  a `:`, so plain `agent any` / `print numbers` are unaffected —
  both pinned by corpus regression tests). fork.20: `agent any` and
  `print numbers` are commands, as in Groovy.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for how to build, test, and
submit changes. [`AGENTS.md`](AGENTS.md) covers project conventions
(commit messages, versioning, validation gates) and
[`SPECIFICATION.md`](SPECIFICATION.md) is the authoritative grammar
design document.

## Acknowledgements

We are grateful for the work done in the [murtaza64/tree-sitter-groovy](https://github.com/murtaza64/tree-sitter-groovy)
and [amaanq/tree-sitter-groovy](https://github.com/amaanq/tree-sitter-groovy). These projects served as inspiration
for some of the approaches in this project

## License

Dual-licensed under [Apache License 2.0](LICENSE-APACHE) or
[MIT](LICENSE-MIT).

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
