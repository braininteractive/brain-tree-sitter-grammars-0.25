# tree-sitter-powershell (fork)

> **Provenance (fork):** forked from <https://github.com/airbus-cert/tree-sitter-powershell>
> (commit `e7bd348`, 2026-07-10).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0, dev-dep pinned 0.25; fixed upstream doctest (its empty-input example fails
> against its own grammar, which errors on empty programs — upstream-PR material); added
> a synthetic smoke-test corpus (test/corpus_smoke/, 10+ files) and tests/smoke.rs.
> Package name `tree-sitter-powershell` kept verbatim. Upstream corpus: 147/147; smoke
> corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.13:** real-code coverage, local corpus 76.0% → 98.7% of files clean (99.9% of
> valid files; the rest are templates and deliberate syntax-error fixtures). Fixed: empty
> `{}` script blocks; `using` statements; PS7 ternary,
> `??`/`??=`, `?.`/`?[`; `-cin`/`-iin`/`-cnotin`/`-inotin`; case-insensitive number
> suffixes; generic type names (`` List`1[T] ``, `Outer+Inner`, `[[T]]`, assembly-qualified,
> `[T[]][]`); class/enum attributes, `: base()`, dotted/generic base types, enum base types
> and expression values; attributed assignments; `.Method{ }` and `.ForEach(args)`; method
> chains, bare-word arrays, `$var\path` / `${v}/x` / quoted glue, `-p=value`, `--`, lone
> `-`/`+` in command arguments; `./x` and `/bin/x` command names; keyword-prefixed command
> names (`ForEach-Object`, `Process-Item` at block start); `else`/`catch` on the next line
> inside an expression; backtick continuation before `)`; `#` after a variable inside a
> string; empty and blank-line here-strings; `switch` clauses on one line, quoted patterns,
> abbreviated flags; `clean {}`; background `&`. New node kinds (additive): `assembly_name`,
> `base_constructor_call`, `empty_script_block` (`{}`), `null_coalescing_expression`,
> `ternary_expression`, `using_statement`. Known gap: a script with no statement (only
> comments or only `param()`) still errors, as `program` requires its `statement_list`.
> **fork.14:** that gap is closed: a script with only comments (`#requires`, help-only
> files), only a `param()` block or only `using` statements parses clean; `program` gains
> `comment` children and still requires `statement_list` whenever a statement is present
> (node-types additive). Local corpus unchanged at 98.7% (0 regressions, 0 trees changed).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-powershell

Powershell grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter)

## References

* [Powershell 7.3](https://learn.microsoft.com/en-us/powershell/scripting/lang-spec/chapter-15?view=powershell-7.3)

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
