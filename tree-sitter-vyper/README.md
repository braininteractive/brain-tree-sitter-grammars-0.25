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
