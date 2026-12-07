tree-sitter-ragel
=================

> **Provenance (fork):** forked from <https://github.com/alemuller/tree-sitter-ragel>
> (commit `9d4c217`, 2022-01-01).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); added `tree-sitter.json`
> (required for ABI-15 generation; metadata taken from upstream `package.json`/`Cargo.toml`);
> fixed the `repository` field in `Cargo.toml` (upstream pointed at the non-existent
> `tree-sitter/tree-sitter-ragel`); added a synthetic smoke-test corpus
> (`test/corpus_smoke/`) and `tests/smoke.rs`; added `.gitignore`. No grammar-rule changes.
> **Coverage note (upstream is WIP; until fork.14, see fork.20):** the grammar covers
> Ragel's FSM specification sub-language only — `machine` declarations, `include`/`import`,
> machine definitions (`=`) and instantiations (`:=`), the full expression algebra (`|`, `&`,
> `-`, `--`, `.`, `,`, repetition, negation, labels, groups), strings, numbers, regexes and
> character classes. It does **not** parse actions (`action ... { ... }`), action
> embedding operators (`>`, `@`, `%`, `$`, ...), `%%{ ... }%%` / `%%` delimiters,
> scanners (`|* ... *|`), `write` statements, or embedded host-language code, so
> complete real-world `.rl` files will produce errors.
> **Rebase policy:** grammar extension (fork.20) + binding diff, rebased onto upstream when
> it moves; retired if upstream ships an equivalent grammar and 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.20 (cross-checked against ragel 6.10):** a `.rl` file is host-language code with Ragel
> sections, and the grammar now reads it as ragel does: the text outside `%%{ ... }%%` and
> single-line `%% ...` sections is `host_code`, and the statements of every section are
> children of `specification`. Added, with fields: the statements `action`, `alphtype`,
> `getkey`, `access`, `variable`, `write`, `prepush`, `postpop`, `export`; scanners
> `|* ... *|` (`scanner`, `scanner_rule`); concatenation by juxtaposition and with `:>`, `:>>`,
> `<:` (an `operator` field on `concatenate`); `'a'..'z'` (`range`); `->` (`epsilon`); action,
> priority and condition embeddings with every operator form (`>~`, `<>/`, `$ eof`, `when`,
> `>(name, 1)`, ...); action blocks holding Ragel's statements and values (`fgoto`, `fcall`,
> `fnext` with a label or `*expr`, `fret`, `fbreak`, `fhold`, `fexec`, `fpc`, `fc`, `fcurs`,
> `ftargs`, `fentry(...)`) between pieces of `host_code`. An external scanner (`src/scanner.c`,
> 2 bytes of state: the brace depth of the current action block) delimits host code as
> ragel's own scanner does: string literals and comments are skipped (`/* */`, `//` and `#`,
> since the host language is not known), braces are counted, a Ruby `/regex/` hides its `%%`.
> Precedence as in ragel: `a -1` is a subtraction, `a +1` is `a+` then `1`; in a scanner,
> `p {2};` is a count and `p { code };` an action (the one declared conflict). Fixed upstream
> rules: `#` in brackets and regular expressions is a character (it started a comment); `-` and
> `]` are characters in a regular expression; CR is whitespace; a comment may end the input; a
> number takes `-` but not `+` (`+1` is only a priority: `alphabet_num` in ragel 6 and 7).
> `queries/highlights.scm` named `hex_char`, a rule no other rule uses, so `tree-sitter test`
> failed on every run; it now covers the new nodes. Upstream tests: their inputs are wrapped in
> `%%{ }%%` (bare statements are host code to ragel) with unchanged expected trees, except
> `Factor, AlphabetNum, Neg (signed)` (`fsm = +1;` is an error, as above) and the
> error-recovery case `Factor, Character class, literal, closing bracket, expect ERROR` (`[a]b]`
> is `[a]` then `b`, then the error). node-types additive (27 kinds added); parse table 98 →
> 422 states, the size of the language; 23 MB/s against 5 MB/s for fork.14, which recovered
> from errors in every real file (paired CPU, 134 files). Agreement with ragel (syntax
> acceptance; every action block with its name and statements against `ragel -x`; the grouping
> of every expression: the file re-emitted fully parenthesised from the tree compiles to the
> same machines): local corpus 0 → 39 of 39 files (56 with copies), ragel's own tests and
> examples 0 → 95 of 95, public projects (puma, RedCloth, go-conventionalcommits, json, rspamd,
> mongrel2, hpricot, beats) 61 of 61; files that ragel cannot compile alone (include-only
> files, missing includes) are compared on syntax only. Public Ragel code is scarce: these are
> most of the maintained projects. Cases: `test/corpus/fork-*.txt` (`fork-crlf.txt` is committed
> byte for byte, `-text`). Smoke corpus wrapped in sections, plus host code, actions, scanners.

Ragel grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

[Ragel](https://www.colm.net/open-source/ragel/) is Adrian Thurston's state
machine compiler; `.rl` files describe finite state machines that are compiled
into host-language code.

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
