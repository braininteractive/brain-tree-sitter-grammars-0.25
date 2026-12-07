# tree-sitter-crystal (fork)

> **Provenance (fork):** forked from <https://github.com/crystal-lang-tools/tree-sitter-crystal>
> (commit `50ca9e6fcfb16a2cbcad59203cfd8ad650e25c49`, 2025-10-12).
> **Changes vs upstream:** pin-style fork — upstream already ships ABI 15 `parser.c`
> (regenerated upstream with CLI 0.25.10), `tree-sitter.json`, and a modern
> `tree-sitter-language` `LanguageFn` Rust binding. Diff is minimal: crate version aligned
> to `0.25.0` for this fork line; `tree-sitter` dev-dependency bumped 0.24.4 -> 0.25
> (upstream's own load-test could not load its ABI-15 parser — upstream-note material);
> added a synthetic smoke-test corpus (`test/corpus_smoke/`, 12 files: classes/structs,
> generics, blocks/procs, union types, exceptions, macros, enums, heredocs, spawn/channels,
> lib/annotations) and `tests/smoke.rs`. External C scanner and grammar rules kept verbatim
> until fork.20 (see below). Package name `tree-sitter-crystal` kept verbatim.
> Upstream corpus: 254/254; smoke corpus: 0.00% error nodes.
> **Rebase policy:** tests-only diff, rebased onto upstream when it moves; retired if
> upstream publishes an equivalent 0.25-line crate.
> **Upstream PR:** pending (dev-dep bump is upstream-PR material).

> **fork.20 (checked against Crystal's own parser):** every file is also read by `crystal tool format --check`
> of Crystal 1.22.3 (parser only, nothing runs); a file it accepts must parse without an error. Ten rounds
> of public projects (11,541 files: kemal, ameba, crystal-pg, invidious, mint, the Crystal compiler and
> stdlib with its specs, athena, spectator, shards, lucky, marten, crinja, crystal-gobject, avram, halite,
> crystal-db, amber, raven.cr, gi-crystal, crest, redis, oq, cable, crysterm, action-controller, awscr-s3,
> crystal-sqlite3, crystal-mysql, kemal-session, granite, msgpack-crystal, shainet, slang, carbon, lilith,
> crsfml, lexbor, toml.cr, pretty.cr, lucky_cli, habitat, crystal-redis, jwt, dppm, crystal-vips, interro,
> armature, neo4j.cr): 11,280 → 11,535 clean, 0 regressions; the last two rounds found nothing new. Fixed,
> each with a case in `test/corpus/fork_syntax.txt` or a corrected upstream test: a keyword names an
> argument (`as: Int32`, `begin: 2`, `self: x`; `if:`, `unless:`, `while:`, `until:`, `do:`, `rescue:`,
> `ensure:`, `abstract:` checked by the scanner, which tells them from a clause by the colon right after
> them); a keyword followed by ` : ` is the variable of a type declaration among the arguments of a call
> without parentheses (`getter begin : B`, `property end : Position`; Crystal's `next_comes_colon_space?`,
> checked by the scanner); a setter and an index on the implicit object (`&.enabled = true`,
> `&.cache[k]?`, `&.[0][:name]`; Crystal reads the whole call chain after `&.`); a macro call whose
> argument is a method definition (`memoize def total : Int32 … end`, `stub abstract def size : Int32`);
> `[*a, b]` and `{*a, b}`; `_` as a call argument; an annotation as a named argument's value; a comma that
> ends the arguments of a call without parentheses before a closing bracket (`{0 => f "a",\n}`, a zero
> width scanner token); `#<` inside a regex (it was read toward a `#<loc:...>` pragma and ended as a
> comment); a comment between `{` and the first named-tuple entry; `}}` in the text of a macro block; an
> index call alone on a line continuing a call chain (`\n  .[1]`); `x.as(T) * y` (a binary `*` when an
> operand follows); lib `fun` parameters `(T*) -> R`, `argc: Int32` and `self : Void*`. Corrected upstream
> tests (`test/corpus/todo.txt`, names kept): "implicit object assignment call", "keyword as named
> argument", "splat in tuple", "macro that accepts a method definition", "fun declarations with proc
> parameters", "comments inside nested named tuples" and "}} that doesn't end a macro expression" no longer
> expect an error; "macro calls with keyword type declaration args" expected an ERROR tree, now two
> `type_declaration`s; "nillable implicit index" expected `&.pos[name]` as a call of `pos` with an array
> and an ERROR for `]?`, now an index call on the implicit object (Crystal's `parse_atomic_method_suffix`).
> Parse states 18,915 → 21,213 (+12.1 %; the largest fix, type declarations named by a keyword, +4.6 %);
> paired CPU time on the compiler's 1,667 source files 0.96× fork.14's. node-types additive only. Not
> parsed: `%(a) \` + newline + `%(b)` (percent literals joined by a line continuation, 3 files) and
> `\{% … %}` escapes inside a macro `for` (2 files).

# tree-sitter-crystal

[Crystal](https://crystal-lang.org/) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

This grammar is mostly complete, and can parse the majority of Crystal's own source code without errors.

## Setup

Hopefully support for this parser will be upstreamed by editors soon. At the moment, it must be integrated manually.

### Neovim

0. Set up the [nvim-treesitter](https://github.com/nvim-treesitter/nvim-treesitter/tree/main) plugin.

#### For nvim-treesitter v0.10 or newer (recommended)

1. Include this lua snippet in your neovim setup:

   ```lua
   vim.api.nvim_create_autocmd("User", {
     pattern = 'TSUpdate',
     callback = function()
       require('nvim-treesitter.parsers').crystal = {
         install_info = {
           url = 'https://github.com/crystal-lang-tools/tree-sitter-crystal',
           -- path = '<ts-crystal-install-path>', -- if you want to use a local version instead
           generate = false,
           generate_from_json = false,
           queries = 'queries/nvim'
         },
       }
     end,
   })

   vim.treesitter.language.register("crystal", { "cr" })
   ```

2. Restart neovim and run `:TSUpdate`

To confirm the grammar is functioning, run `:checkhealth nvim-treesitter` and look for this line:

```
- crystal             ✓ . ✓ . ✓
```


#### For older nvim-treesitter versions (aka the master branch)

1. Check out this repo locally. Its location will be referred to as `<ts-crystal-install-path>`.
2. In a terminal, navigate to wherever nvim-treesitter is installed (this will depend on your plugin manager). Run:

   ```bash
   mkdir queries/crystal
   cd queries/crystal
   ln -s <ts-crystal-install-path>/queries/nvim/*.scm .
   ```

3. Include this lua snippet in your neovim setup:

   ```lua
   local parser_config = require "nvim-treesitter.parsers".get_parser_configs()
   parser_config.crystal = {
     install_info = {
       url = "<ts-crystal-install-path>",
       files = {"src/parser.c", "src/scanner.c"},
       branch = "main",
     },
     filetype = "cr",
   }
   ```

4. Restart neovim and run `:TSInstall crystal`


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
