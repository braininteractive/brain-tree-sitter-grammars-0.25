tree-sitter-elvish
================

> **Provenance (fork):** forked from <https://github.com/elves/tree-sitter-elvish>
> (commit `5e7210d`, 2023-07-17).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); `src/node-types.json`
> committed; added a synthetic smoke-test corpus (`test/corpus_smoke/`) and
> `tests/smoke.rs`. No grammar-rule changes.
> **Rebase policy:** binding-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.14 node-types completeness:** the wildcard `modifier` (`*[type:dir]`) had no `node-types.json`
> entry: it was `alias($._expression, $.modifier)`, and the generator writes no entry for an alias of an
> inlined rule. Each kind `_expression` stands for is now aliased to `modifier` on its own (the inlined
> alias already renamed the expression node itself), so `modifier` gets an entry listing its children.
> Same parse table (354 states); `parser.c` only gains the alias entries. Additive: one kind added.
> Local corpus (8 files) against fork.13: 0 regressions, 0 changed trees. Corpus:
> `test/corpus/fork_additions.txt` (`Wildcard modifier of each expression kind`). Test: `tests/node_types.rs` (every visible named kind has a node-types entry).

[Elvish](https://elv.sh) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

#### References

* [Elvish Language Specification](https://elv.sh/ref/language.html)

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
