# tree-sitter-ignore (fork)

> **Provenance (fork):** forked from <https://github.com/shunsambongi/tree-sitter-gitignore>
> (commit `f4685bf11ac466dd278449bcfe5fd014e94aa504`, 2022-05-04).
> **Changes vs upstream:** full modernization from 0.13-era: ABI 13 -> 15, tree-
> sitter.json, LanguageFn binding. Upstream dormant but the gitignore format is frozen.
> NOTE: crate name is `tree-sitter-ignore` (upstream naming), C symbol
> tree_sitter_gitignore; added a synthetic smoke-test corpus (test/corpus_smoke/, 10
> files) and tests/smoke.rs. Upstream corpus: 14/14; smoke corpus: 0.00% error nodes
> under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **fork.13 (real-world clean rate):** local corpus of 15,991 `.gitignore`/`.dockerignore`/
> `.npmignore`/`.prettierignore`/`.eslintignore` files: **88.89% → 100% clean** (0 regressions
> against the fork.12 grammar). Git reads every line that is not a comment as a pattern, so the
> grammar now accepts every line: the last line may end without a newline (1,748 files); empty
> path segments (`//name`, `a//b`, `a//`); spaces inside a pattern (`My  Documents`,
> `*.js    # not a comment`, an indented `# ...`) — trailing spaces (up to 64) are part of the
> line end, so a single trailing space is no longer a `pattern_char` (13 clean files change by
> that); a lone `!`. No node kind or field changed (node-types.json byte-identical).
> **fork.15 (reference cross-check):** compared with git's reading of an ignore file (dir.c:
> trailing-space trimming, escapes, negation, directory patterns) on all local files: 15989 → 15991
> of 15991 files agree. Fixes: a backslash that ends a line escapes nothing (git keeps the pattern,
> which then matches no path); `/` is a member like any other inside brackets (`[a/b]`); the last
> line without a newline drops its trailing spaces and CR too (an external scanner, `src/scanner.c`,
> sees the end of the file). The scanner reads a run of spaces once, at its first space, and keeps
> in its state how many of its spaces are still pattern characters, so a long run is no longer
> looked at again from each of its spaces: the bar check's 2 MB file of indented lines parses in 0.6
> s instead of 1.1 s (fork.14, release build). 4 cases in `test/corpus/fork.txt`. Parse states 133 →
> 135; node-types.json unchanged. Real code (local corpus, 15991 files): clean 100% of valid files
> before and after, 0 regressions, 2 trees change (a final backslash).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-gitignore

A tree-sitter parser for `.gitignore` files.



## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
