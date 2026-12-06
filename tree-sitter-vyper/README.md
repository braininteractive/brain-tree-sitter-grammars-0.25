tree-sitter-vyper
==================

> **Provenance (fork):** forked from <https://github.com/madlabman/tree-sitter-vyper>
> (commit `e4d43a8`, 2023-05-09).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15; a minimal
> `tree-sitter.json` was added because the 0.25 CLI requires it for ABI 15);
> `bindings/rust/build.rs` now compiles the external scanner,
> which upstream left commented out, so the Rust crate links; added a synthetic
> smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`. Grammar changes:
> see fork.13.
> **Scanner port (2026-07-17):** upstream's C++ scanner (`scanner.cc`) has been
> ported to C (`src/scanner.c`) — a faithful translation of the Python-style
> INDENT/DEDENT + string-delimiter logic. tree-sitter CLI 0.22+ (which cannot
> compile C++ scanners) now loads this grammar: `tree-sitter test` runs 74/74
> parses at 100%. The former "CLI cannot load" limitation is resolved.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.13 (real-world clean rate):** grammar and scanner fixes for Vyper 0.4 / 0.5 (node-types additive: new kinds `extcall`, `staticcall`, `named_expression`, `error_definition`; `for_statement.type`): typed loop variables (`for i: uint256 in ...`), `extcall` / `staticcall`, `flag` declarations, `initializes: lib[dep := dep]`, `event X():`, `error X:` declarations, `x".."` hex bytes; `flag`, `error`, `extcall`, `staticcall` stay usable as names. Clean files: local corpus 214 → 356 of 356; yearn v3 + stableswap-ng + crvUSD + tricrypto-ng 93 → 143 of 143; vyperlang/vyper + curve-contract + snekmate 103 → 175 of 190 (the 15 left are Vyper 0.1 contracts: `contract X:`, `log.X(...)`).
> **fork.14 `as_pattern_target` node-types entry:** the `alias` field of `as_pattern` held an
> `as_pattern_target` node with no `node-types.json` entry (the generator writes none for an alias of a
> supertype, here `expression`). `as_pattern_target` is now a rule of its own (`prec.left($.expression)`,
> the precedence the alias shared with `as_pattern`), so it gets an entry. Additive: one kind added. Same
> tree; parse table 1,809 → 1,817 states. Local corpus (426 files) against fork.13: 0 regressions,
> 0 changed trees. Corpus: `realworld.txt` (`As pattern target`). Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> **fork.15 cross-check against vyper's own parser:** every file was parsed by vyper 0.4.3 (and 0.5.0b2,
> 0.3.10, 0.1.0b17 for code of those versions: `vyper.ast.parse_to_ast`, and the Python AST of vyper's
> pre-parsed source) and by this grammar; definitions, imports, calls, assignments, every statement and
> the nesting of every expression were compared line by line, and each difference traced to its cause.
> Corpus: `test/corpus/fork_crosscheck.txt`, one case per fix. node-types additive only: children of
> `parenthesized_expression` +`list_pattern` / `list_splat_pattern` / `tuple_pattern`; supertype `pattern`
> +`parenthesized_expression`; token `contract`.
>   1. Precedence: `^` binds between `|` and `&` (upstream swapped `&` and `^`: `a ^ b & c` read as
>      `(a ^ b) & c`); `extcall` / `staticcall` bind tighter than `**` (`staticcall p.f() ** 2` is
>      `(staticcall p.f()) ** 2`; vyper reads them as Python's `await`).
>   2. A parenthesized target is the target (`(a) = b`; upstream: a one-item `tuple_pattern`).
>   3. Layout as in Python's tokenizer, which vyper parses with: a line between brackets indented less
>      than its block (`x = (a +` / `b)`) no longer closes the block: the scanner returns the brackets
>      and counts them (a saturating 16-bit count, serialized in two bytes); indentation levels are
>      serialized in two bytes (one byte wrapped a column past 255, and the next statement went into
>      the wrong block).
>   4. Vyper 0.1 syntax: `contract X:` / `contract X():` declarations of external contracts (an
>      `interface_definition`, the kind they became in 0.2; `contract` stays usable as a name) and
>      `log.Event(...)` (a `log_statement`, as `log Event(...)` in 0.2+).
>   Real code: the local corpus (426 files): 426 clean, as with fork.14 (0 regressions, 0 changed trees);
>   trees identical to vyper's on all 426. 18 public projects outside it (385 files, 4 rounds): clean
>   364 → 385, identical to vyper's 364 → 382 (the 3 others are Vyper 0.1 betas that 0.1.0b17 rejects
>   on builtin signatures; their trees match). Cost: parse table 1,817 → 1,836 states (+1.0%), 13
>   external tokens (was 10); parse speed unchanged (CPU time, 426 files, best of 9: 18.74 → 18.76 MB/s).
>   Still accepted although vyper rejects it in every version: `;` between statements and the Python
>   forms vyper's AST does not take (`while`, `lambda`, comprehensions, `del`, f-strings, sets): the
>   grammar keeps them from its Python origin, as removing them would remove node kinds.

[![build](https://github.com/madlabman/tree-sitter-vyper/actions/workflows/ci.yml/badge.svg)](https://github.com/madlabman/tree-sitter-vyper/actions/workflows/ci.yml)

Vyper grammar for [tree-sitter][].

[tree-sitter]: https://github.com/tree-sitter/tree-sitter

#### Installation

```lua
local parser_config = require("nvim-treesitter.parsers").get_parser_configs()
parser_config.vyper = {
	install_info = {
		url = "https://github.com/madlabman/tree-sitter-vyper", -- local path or git repo
		files = {
			"src/parser.c",
			"src/scanner.cc",
		},
		-- optional entries:
		branch = "master", -- default branch in case of git repo if different from master
		generate_requires_npm = false, -- if stand-alone parser without npm dependencies
		requires_generate_from_grammar = false, -- if folder contains pre-generated src/parser.c
	},
	filetype = "vyper", -- if filetype does not match the parser name
}
```

#### References

* [Vyper Grammar](https://github.com/vyperlang/vyper/blob/master/vyper/ast/grammar.lark)

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
