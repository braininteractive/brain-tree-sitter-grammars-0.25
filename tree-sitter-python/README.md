# tree-sitter-python (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-python>
> (tag `v0.25.0`, commit `293fdc02038ee2bf0e2e206711b69c90ac0d413f`, 2025-09-11; upstream crate 0.25.0).
> Regenerated with tree-sitter CLI 0.25.10 → ABI 15 (`src/parser.c`, `src/grammar.json`,
> `src/node-types.json`, `src/tree_sitter/*.h` committed).
> Base deliberately pinned to the `v0.25.0` release tag, not upstream HEAD: the one later
> commit (`26855ea`, `feat!`) makes `expression_statement` a supertype (it vanishes from trees)
> and adds `tuple_expression` — a breaking node-kind change with no syntax gain. Node kinds here
> are exactly those of the released `v0.25.0` plus the additive `default_type` below.
> **Changes vs upstream:**
>
> - Grammar fix — PEP 696 type-parameter defaults (Python 3.13: `class Box[T = int]`,
>   `[K: str = str, V = K]`, `[*Ts = *tuple[int]]`, `[**P = [int, str]]`, `type R[T, E = Exception] = ...`).
>   Upstream parsed these as `ERROR` (upstream issue #346). `type_parameter` now accepts a new
>   node kind **`default_type`** (fields **`name`**: `type` — the parameter exactly as it parses
>   without a default, e.g. `constrained_type` / `splat_type`; **`value`**: `type` | `list_splat`).
>   node-types.json change is purely additive (new kind `default_type`; `type_parameter` children
>   gain `default_type`). New corpus case "Type Parameter Defaults (PEP 696)" in
>   `test/corpus/statements.txt`.
> - **fork.13 real-code fix:** an annotation that is an arbitrary expression starting with a
>   subscript (`x: list[dict] or str`, `-> list[int] or None`) parsed as `ERROR`, because
>   `name[...]` was statically committed to `generic_type`. `generic_type` vs `subscript` is now
>   resolved at runtime (declared conflict; `prec.dynamic(1)` keeps `generic_type` whenever both
>   readings succeed, so no existing tree changes). No node-types change. Corpus case
>   "Annotations that are arbitrary expressions starting with a subscript". Real code, files with
>   zero ERROR/MISSING: local corpus 49,974 → 49,975 of 50,000 (99.948% → 99.950%; files valid
>   for Python 3.14: 99.998% → 100% — the 25 left are rejected by CPython 3.14: ASN.1 sources
>   named `.py`, Python 2 / ≤ 3.6 code using `async` as a name or `exec <expr>`, template
>   placeholders, Sage syntax, a syntax-error fixture); django + requests + flask 3,062 of 3,063
>   (the one left is django's intentional syntax-error fixture); numpy + httpx + fastapi 2,067 of
>   2,067. 0 regressions and 0 changed trees against crates.io `tree-sitter-python` 0.25.0.
> - **fork.13 indentation error:** a dedent to a column that matches no enclosing level (CPython:
>   `IndentationError: unindent does not match any outer indentation level`) was accepted silently.
>   The scanner now narrows the level that would be closed to that column and returns a new hidden
>   external token, `_dedent_mismatch`, that no rule accepts: a zero-width ERROR at the start of the
>   offending line; the lines around it keep their blocks. Corpus: `fork_indentation_slices.txt`.
> - **fork.14 serialization overrun:** `serialize` wrote the indentation stack two bytes at a time
>   while fewer than 1,024 bytes were written; with an odd number of bytes before it (one open string
>   delimiter) the last entry ran one byte past the runtime's buffer (abort on its length assertion,
>   memory corruption without assertions) — about 511 nested blocks around a string. An entry is now
>   written only if both bytes fit. Test: `tests/hostile.rs`.
> - **fork.14 real-code fixes** (corpus: `test/corpus/fork_additions.txt`, one case each;
>   node-types additive only: `dictionary_comprehension.body` +`dictionary_splat`,
>   `exec_statement.code` +`call`/`attribute`/`subscript`, token `lazy`):
>   1. `async` / `await` are no longer reserved words (like `print` / `exec`): Python ≤ 3.6 code
>      using them as names (`asyncio.async(f)`, `def f(async=False)`, `from x.async import y`)
>      parsed as `ERROR`. Valid 3.7+ code is unchanged (the keywords win wherever they are valid).
>   2. Any starred expression is an item of an expression list (`x = 1, *"ab"`,
>      `yield a, *[b for b in c]`, `return a, *(b, c)`); upstream only took `*name`, `*a.b`, `*a[i]`, and read
>      `*a.b` / `*a[1:]` as an attribute / subscript of `*a` (now `list_splat` of the attribute /
>      subscript). An assignment's right side keeps `expression_list` over `pattern_list` when both
>      readings succeed (`a = b, *c`: lower dynamic precedence on `pattern_list`).
>   3. Python 3.15: `lazy import a` / `lazy from a import b` (PEP 810; `lazy` stays a name
>      elsewhere) and `{**m for m in ms}` (PEP 798; `[*x for x in y]` already parsed).
>   4. Python 2 `exec <expression>` (`exec open(f).read()`, `exec code.co in env`); `exec(...)`
>      stays a call (declared conflict, lower dynamic precedence).
>   5. Scanner: a whole-line comment between a decorator and its definition, at a lower column
>      than the block (`    @property` / `# note` / `    def f`), was taken for a dedent and
>      closed the block (`ERROR`).
>   Real code (fork.14): the full local corpus, 129,248 files: 129,174 → 129,198 clean against
>   fork.13 (24 fixed, 0 regressions; 4 clean files changed, all `*a.b` / `*a[i]` items of an
>   expression list now read as `list_splat` of the attribute / subscript). The 47 files outside the
>   fixture cause that still fail are not Python: ASN.1 modules named `.py` (29), templates (10),
>   Sage (4), deliberate syntax-error fixtures and a missing comma (4, rejected by CPython).
> - **fork.14 `as_pattern_target` node-types entry:** the `alias` field of `as_pattern`
>   (`with open(p) as f`) held an `as_pattern_target` node that had no entry of its own in
>   `src/node-types.json` (the generator writes none for an alias of a supertype, here
>   `expression`). `as_pattern_target` is now a rule of its own (`prec.left($.expression)`, the
>   precedence the alias shared with `as_pattern`), so it gets an entry listing its child
>   (`expression`). Additive: one kind added. Trees unchanged: the full local corpus (129,248
>   files) gives 0 changed trees against the pre-change parser (0 regressions, 0 fixed); parse
>   table 2,896 → 2,904 states. Corpus: `fork_additions.txt` (`With statement as targets`); test:
>   `tests/node_types.rs` (every visible named kind has a node-types entry).
> - **fork.15 cross-check against CPython 3.14 `ast`:** real code (a sample of the local corpus and
>   16 public projects outside it) was parsed by both, the trees were compared node by node and
>   every difference was traced to its cause. Corpus: `test/corpus/fork_crosscheck.txt`, one case
>   per fix. node-types additive only: children of `case_pattern` / `union_pattern` +`case_pattern`
>   (a group), of `keyword_pattern` +`as_pattern` / `case_pattern`, of `parenthesized_expression`
>   +`list_pattern` / `list_splat_pattern` / `tuple_pattern`; supertype `pattern`
>   +`parenthesized_expression`.
>   1. Precedence: `^` binds between `|` and `&` (upstream swapped `&` and `^`: `a ^ b & c` read as
>      `(a ^ b) & c`); `await x ** 2` is `(await x) ** 2`; a walrus takes a whole expression
>      (`(x := a if b else c)`, `(f := lambda: 1)`) and `as` binds the whole expression before it.
>   2. A starred item is not a primary: `[*a.b]`, `[*f()]`, `x[*f()]`, `*a.b, c = d` star the
>      attribute / call / subscript (upstream: an attribute / call of `*a`); a starred annotation
>      stars its whole operand (`*args: *int | str`, `*a.B`; upstream: `*int` united with `str`).
>   3. Types: `|` is left-associative (`list[str] | str | None`); `x: a[1:2]` is a subscript with
>      a slice, not a `constrained_type`; `type(obj).attr = v` is an assignment, not a
>      `type_alias_statement` (an alias name is a NAME with optional type parameters).
>   4. Patterns: a parenthesized pattern is a group (`case (1 | 2) as x:`, `C(k=(1 | 2))`;
>      upstream: a one-item `tuple_pattern`); a keyword pattern takes any pattern
>      (`C(k=D() as d)`); a parenthesized target is the target (`(a) = b`, `for (k) in d:`;
>      upstream: a `tuple_pattern`).
>   5. `with (a as b,):` has one item, `a as b` (upstream: a tuple); `with (a := 1, b):` has one
>      item, a tuple (an item holds no unparenthesized walrus).
>   6. f-strings: `f"{x:=10}"` formats `x` with the spec `=10` (upstream: a walrus); a nested
>      string no longer clears the "inside an f-string" state of the outer one, so a replacement
>      field spanning lines gets no dedent.
>   7. Layout as in CPython's tokenizer: a line split by backslash continuations is indented at
>      the column of the first backslash not at column 0 (else the column reached); a line between
>      brackets indented less than its block (`x = (a +` / `b)`) no longer closes the block: the
>      scanner returns the brackets and counts them (a saturating 16-bit count, serialized in two
>      bytes; test: `tests/hostile.rs`). So an unclosed bracket now behaves as
>      in CPython: the lines after it belong to the bracket (the end of the file closes every
>      block), and error recovery keeps fewer of the definitions that follow it (a closing bracket
>      deleted from 2,375 files: 72.7% → 70.1% of the definitions kept; a trailing operator added:
>      96.6% → 96.7%). A closing bracket that does not match the opening one stays an error
>      (`[f(a]`: the scanner returns a bracket only where the parser expects that one).
>   8. A line continuation before a string keeps its own `line_continuation` node, as before any
>      other token (upstream: hidden in the string's leading whitespace).
>   9. `ERROR`, as in CPython: `except*:` without a type; a string prefix of no Python version
>      (`fb"x"`, `rr"x"`, three letters).
>   Upstream corpus corrected in place (the spec and CPython agree): `expressions.txt` "Bitwise
>   operators" (`xor_expr: xor_expr '^' and_expr`: `&` binds tighter than `^`), `literals.txt`
>   "Lists" (`star_named_expression: '*' bitwise_or`: `[*a.b]`, `[*a[b].c]`, `[*a()]` star the
>   whole primary), `pattern_matching.txt` "As patterns" (`group_pattern: '(' pattern ')'`:
>   `("north" | ...)` is a group, a sequence needs a comma).
>   Real code: the full local corpus (129,248 files): 129,198 clean, as with fork.14 (0
>   regressions, 0 fixed); 4,588 clean trees changed (1,490 distinct contents), all by the fixes
>   above: line continuation before a string 4,091, union / slice `type` 330, parenthesized target
>   62, `with` item 44, `type(...)` call 29, starred operand 21, group pattern 7, keyword pattern 2,
>   walrus / `as` value 2. Trees identical to `ast` on a 29,877-file sample: 29,691 → 29,875 (the
>   2 left are Python 2 `print >>f, x`, kept as a `print_statement`). Cost: parse table 2,904 →
>   3,089 states (+6.4%), 18 external tokens (was 14); parse speed unchanged within the noise
>   (CPU time, 3,000 files, best of 9 runs: 14.3 → 14.4 MB/s).
> - **fork.15 stale gap removed:** PEP 810 lazy imports have parsed since fork.14 (fork.14 item 3
>   above), but this README still listed them as a known gap and `test/corpus_gaps/lazy_imports.py`
>   said they gave an `ERROR`; both are removed. The corpus case `Lazy imports (Python 3.15, fork)`
>   in `fork_additions.txt` gains the plain `lazy from os import path`; it already had
>   `lazy import json`, a parenthesized `lazy from ... import (...)` and `lazy` as a plain name.
> - **fork.13 slice fields:** `slice` gains the optional fields `start`, `stop`, `step` (`a[1:]`,
>   `a[:1]`, `a[::2]`, `a[1:2:3]`). Additive: the pre-field rule is kept behind a second external
>   token the scanner never returns (`_node_types_compat`), so `slice` still lists `expression` as
>   unnamed children in node-types.json. Corpus: `fork_indentation_slices.txt`.
> - `test/tags/main.py`: added a `definition.constant` assertion covering the module-level
>   constant pattern of `queries/tags.scm` (query itself unchanged from `v0.25.0`).
> - `Cargo.toml`: `links = "tree_sitter_python"`, `tree-sitter` dev-dependency 0.25, licence/authors/
>   repository per the fork licence below. Rust binding (`LanguageFn`, `LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHTS_QUERY`, `TAGS_QUERY`) and `build.rs` (C11 `parser.c` + `scanner.c`) kept as upstream.
> - Added a synthetic smoke corpus (`test/corpus_smoke/`, 14 files) and `tests/smoke.rs`.
>
> Exported C symbols: `tree_sitter_python`, `tree_sitter_python_external_scanner_*` only.
> **Upstream corpus:** 117/117, three expectations corrected in fork.15 (see above); with the fork
> cases 152/152; highlight and tags tests pass.
> **Smoke set:** Python **3.14**, 14 files, 0 ERROR / 0 MISSING nodes (all files also accepted by
> CPython 3.14 `ast.parse`): t-strings incl. `rt`/`tr` prefixes (PEP 750), unparenthesised
> `except A, B:` / `except* A, B:` (PEP 758), PEP 695 type params and `type` aliases, PEP 696
> defaults, PEP 701 f-strings (same-quote nesting, multi-line fields with comments, `=` debug,
> nested format specs), `match` (class/mapping/sequence/or/as patterns, guards), walrus,
> positional-/keyword-only params, async/await/async comprehensions, PEP 614 decorators, `except*`,
> `a[*b]`, `global`/`nonlocal`, `X | None` hints, lambdas, all comprehension kinds, every string
> prefix and escape, docstrings.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fix + conform/tests diff, rebased onto upstream when it moves; the
> PEP 696 fix is dropped if upstream lands an equivalent.
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:** `right` of
> a `for_in_clause` (`[x for x in 1, 2, 3]`). Trees and node types are the same; a query such as
> `(for_in_clause right: (_) @r)` now matches every one (runtimes up to 0.27 stop at the first child
> under a field on a hidden rule; tree-sitter#6042 fixes it on master). node-types: unchanged. Test:
> `tests/field_query.rs`. Parse states 3,089 → 3,089.
> **fork.29: parse speed, runs of comments read once.** After a line break the scanner reads the
> whole-line comments that follow up to the next line of code, whose column decides INDENT, DEDENT or
> NEWLINE. Where none of them can come (at module level since fork.14, which skips such comments
> everywhere; in a block, for a comment at the block's column, as upstream), it returned nothing, the
> lexer took one comment and the scanner read the rest again: N²/2 lines for a run of N. It now
> returns as soon as that outcome is known (`src/scanner.c`). 5,000 comment lines at the top of a
> module: 2.9 s → 2.4 ms (upstream: 4 to 6 ms); 5,000 inside a class after a method: 2.6 s → 5.4 ms
> (upstream: 2.6 s); a 15 KB file of commented-out code: 13.8 → 0.2 ms. 3,000-file sample timed
> alternately: ×1.02 against fork.28, 0.96 → 1.01 of upstream 0.25.0's speed. Trees, node-types and
> parse states (3,089) unchanged. Real code, 3,000-file sample against fork.28: 0 regressions,
> 0 changed; AddressSanitizer: 0 findings. `tree-sitter fuzz` with seeds 1, 2 and 3: 0 failures.
> **Upstream PR:** pending.

# tree-sitter-python

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-python/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-python)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-python)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-python/)

Python grammar for [tree-sitter][].

[tree-sitter]: https://github.com/tree-sitter/tree-sitter

## References

- [Python 2 Grammar](https://docs.python.org/2/reference/grammar.html)
- [Python 3 Grammar](https://docs.python.org/3/reference/grammar.html)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-python/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-python?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-python?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-python?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
