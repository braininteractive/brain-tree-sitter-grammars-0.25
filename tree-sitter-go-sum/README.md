# tree-sitter-go-sum

> **Provenance (fork):** forked from <https://github.com/amaanq/tree-sitter-go-sum>
> (commit `27816eb`, 2025-07-10).
> **Changes vs upstream:** `src/parser.c` regenerated with tree-sitter-cli 0.25.10
> (ABI 14 -> 15); upstream already uses the `tree-sitter-language` `LanguageFn`
> binding and ships a `tree-sitter.json`. Cargo package version set to `0.25.0`;
> added a synthetic smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`.
> No grammar-rule changes until fork.13 (see below).
> **Rebase policy:** regeneration-only diff, rebased onto upstream when it moves;
> retired if upstream regenerates at ABI 15.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13 (real-world clean rate):** local corpus of 3,562 `go.sum` files: **86.30% → 99.83%
> clean** (0 regressions against the fork.12 grammar; the 6 remaining files are invalid — a
> test fixture with lines missing their hash). Any SemVer pre-release now parses, through the
> new token `pre_release_tag` (`-RC1`, `-preview8`, `-vault-5`, `-beta`,
> `-ce-rc1.0.<time>-<hash>`, `-<time>-<hash>.4`); `~` in module paths (`git.sr.ht/~user/x`); an
> empty go.sum (161 files). Versions that parsed before keep their trees. node-types.json: new
> kind `pre_release_tag` (in the `pre_release` field); the root's children are no longer
> required (empty file).
> **fork.15 (reference cross-check):** compared with cmd/go's `readGoSum` (three fields per line) on
> all local files: 3556 of 3556 valid files agree before and after (6 fixtures with two fields per
> line are rejected by both). Fixes: a pre-release made of numeric identifiers then one with a
> letter (`-0alpha`, and the pseudo-version of a `-0.dev` pre-release,
> `v0.19.0-0.dev.0.<time>-<hash>`); the hash algorithm is `h` and digits (go.dev/ref/mod names the
> successors of `h1` `h2` and so on). Cases in `test/corpus/versions.txt`. Parse states 68 → 68;
> node-types.json unchanged. Real code (local corpus, 3562 files): clean 100% of valid files before
> and after, 0 regressions, 0 changed trees.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-go-sum/actions)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-go-sum)
[![crates][crates]](https://crates.io/crates/tree-sitter-go-sum)

A tree-sitter parser for go.sum files.

## References

- [go.sum](https://go.dev/ref/mod#go-sum-files)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-go-sum/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-go-sum?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-go-sum?logo=rust

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
