# Collection tools

Scripts that check every grammar of this collection against the same bar. They
need Python 3.11+, a C compiler, and the tree-sitter 0.25.10 runtime sources
(found automatically in `~/.cargo/registry`, or pass `--runtime`). Outputs go to
`target/` (git-ignored).

## `node_types_diff.py` — what changed between two releases

Compares every `src/node-types.json` between two git refs (or two files) and
lists, per grammar: node kinds added / removed / probably renamed; fields added /
removed / probably renamed; fields and unnamed children whose allowed types
changed; supertype membership changes; tokens added / removed. Each grammar is
marked **breaking** (something a consumer's kind/field tables may rely on went
away) or **additive only**.

```sh
tools/node_types_diff.py --git v0.25.0-fork.12 v0.25.0-fork.13 > CHANGES.md
tools/node_types_diff.py --files old/src/node-types.json new/src/node-types.json
```

"Probably renamed" pairs a removed item with an added one of the same shape; it
is a heuristic. Supertypes are expanded to their concrete kinds before types are
compared, so a field moving from `{a, b}` to a supertype of `{a, b}` is not
reported as a change.

## `bar/bar_check.py` — the bar, per parser

```sh
tools/bar/bar_check.py                       # every parser, every check
tools/bar/bar_check.py tree-sitter-json --checks static,symbols
tools/bar/bar_check.py --quick               # skip the 10 MB and 50 MB inputs
```

| Check | What it verifies |
|---|---|
| `static` | ABI 15; `node-types.json` present; scanner in C; Cargo licence set, permissive, licence file present; `tree-sitter-language` dependency, `LanguageFn` binding, no `tree-sitter` dependency; supertypes, comment kinds, standard fields, string-part kinds and `injections.scm` (reported) |
| `symbols` | every global symbol of the compiled parser and scanner; collisions across the whole collection; globals not prefixed `tree_sitter_<name>`; mutable static data in the scanner (state kept outside serialization) |
| `smoke` | every file of `test/corpus_smoke/` parses with zero ERROR / MISSING nodes |
| `hostile` | empty file, NUL bytes, random non-UTF-8 bytes, 100k-deep brackets and tags, 200k unclosed parens, deep indentation, an error storm, 10 MB tokens and strings, smoke files salted with NUL / bad UTF-8, the smoke corpus on one line, and a 50 MB file. Timed on an optimised build (floor: 0.5 MB/s, never slower than 5 s), then run under AddressSanitizer + UBSan |
| `determinism` | each smoke file parsed in 8 threads, twice per parser (the scanner must reset), and in separate processes and builds: all trees identical |
| `locality` | one error planted mid-file in each smoke file; reports the share of the other named nodes that are lost, and the share that survive only inside an ERROR node |

The harness (`bar/harness.c`) links the C runtime directly; the tree walk is
iterative, so a very deep tree cannot overflow the harness itself.

## `bar/realworld.py` — a corpus of real code

Parses every file of a local corpus whose name matches a parser's file types,
with the optimised build and under ASan + UBSan (the two trees must be
identical), each parse cancelled after a deadline through the runtime's
progress callback. With `--baseline LABEL=SRC_DIR` it also parses every file
with another build of the grammar (for example the previous release) and lists
regressions (the baseline parses the file cleanly, this one does not), fixes,
and clean files whose trees changed, with the node kinds that account for it.

```sh
tools/bar/realworld.py --root ~/code tree-sitter-json \
  --baseline tree-sitter-json=/path/to/previous/tree-sitter-json/src
```

Nothing from the corpus is copied: results hold paths and numbers only.

Files that are not valid input for the language (checked by hand or by the
language's own parser) can be listed in `target/realworld/invalid-inputs.tsv`
(`label<TAB>path<TAB>reason`, local and git-ignored); they are reported under the
cause `invalid` and left out of the "of valid" rate.

## `census.py` — what each grammar meets in a corpus (counts only)

Run after every tag. For each grammar it parses a fixed sample of a local corpus
and writes to `census/<language>/<tag>/` (git-ignored: the census is never
published), then points `census/<language>/latest` at it:

| File | Columns |
|---|---|
| `kinds.tsv` | kind, named, nodes, files — every node kind and token met |
| `forms.tsv` | parent_kind, field, child_kind, named, nodes, files — field as the tree cursor reports it for the child, or `-` |
| `errors.tsv` | parent_kind, field, errors, files — then `files_with_ERROR` and `files_with_MISSING` |
| `files.tsv` | file_type, files_in_corpus, files_in_census — the endings / file names assigned to the grammar |
| `header.txt` | grammar, crate, tag, commit, corpus and sample, date |
| `changes.md` | node kinds, fields and supertypes changed since the previous census of the language |

Counts only: no file text, path or project name. The sample (every matching file
sorted by path, evenly spaced down to `--max-files`) is kept in
`target/census-samples/` and reused, so two censuses compare line by line.
Text is escaped as `\\` for a backslash and `\u{<hex>}` for a tab, a line feed or
any character that is not printable ASCII. `.h` and `.m` files are given to one
grammar each by their content and their project (details in the script).

```sh
tools/census.py --root ~/corpus --files-list target/realworld/all_files.txt
```

## `release.py` and `release_figures.py` — cutting a release

`release.py` runs the gates on every grammar changed since the previous fork tag,
then (with `--commit [--push]`) commits, tags `v0.25.0-fork.<N+1>` and moves
`latest`. `release_figures.py` gives the figures behind "no file parses worse":
for each changed parser, both builds parse every matching file of a corpus, and
`census/_releases/<tag>/FIGURES.md` (local) lists files compared, clean files
before and after, regressions, fixes, clean trees that changed, ERROR/MISSING
nodes before and after, and the tree changes named in each grammar's README.
`--reuse` rebuilds FIGURES.md from the last run without parsing again (after a
README edit). The tools need Python 3.11 or newer (`tomllib`).

```sh
tools/release_figures.py --root ~/corpus --files-list target/realworld/all_files.txt
tools/release.py --commit --push
```
