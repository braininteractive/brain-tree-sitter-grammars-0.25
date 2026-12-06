# tree-sitter-ini (fork)

> **Provenance (fork):** forked from <https://github.com/justinmk/tree-sitter-ini>
> (commit `e4018b5176132b4f3c5d6e61cea383f42288d0f5`, 2025-12-08).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0 (fork.12: bare keys without `=`/`:` were an error by design; fork.13 accepts them,
> see below); added a synthetic smoke-test corpus (test/corpus_smoke/, 10 files) and
> tests/smoke.rs. Upstream corpus: 11/11; smoke corpus: 0.00% error nodes under the
> cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **fork.13 (real-world clean rate):** local corpus of 6,107 `.ini`/`.cfg`/`.editorconfig` files:
> **45.49% → 98.98% clean** (0 regressions against the fork.12 grammar). `.cfg` is shared by
> other formats: of the 3,137 files that are INI (Python configparser accepts them, or
> `.editorconfig`), **82.9% → 99.97%** parse cleanly; the other 2,970 (BIRD and HAProxy
> configs, network-device dumps and JSON test fixtures, Karaf/OSGi Java-properties `.cfg`,
> GRUB/syslinux, Go `codereview.cfg`, TLA+/NLTK/protobuf-text `.cfg`, deliberately malformed
> files, UTF-16) are not INI. Changes follow Python's configparser: `:` separates name and value
> (`key: value`; a `:` followed by a non-blank character stays in the name, as before:
> `a:b = c`); a name without a separator is a setting without a value (`skip-networking`);
> lines indented deeper than the setting continue its value, one `setting_value` per line
> (after `name =` every deeper line; after a value only deeper lines without `=`, so an
> indented `key = value` stays a setting; blank and comment lines in between are skipped); a
> comment after a section header (`[paths] ; note`); one level of brackets in a section title
> (`[[tool]]`, the editorconfig glob `[[!.]*.md]`); `[` inside a name (`extension[] = x`); the
> last line may end without a newline. New external scanner (`src/scanner.c`: line ends,
> continuations, zero-width setting start). A value made only of blanks (`key = ` + space) is
> no longer a `setting_value` (23 clean files change by that). node-types.json: one new token
> (`:`). Licence: upstream is Apache-2.0, kept unchanged (not relicensed).
> **fork.15 (reference cross-check):** compared with Python `configparser` (`RawConfigParser`, the
> reader of `setup.cfg` and `tox.ini`: sections, keys and values) on the local corpus: 4012 → 4049
> of the 4147 files it reads agree; most of the 80 others are names that keep a `:` followed by a
> non-blank (URL keys, a design choice of this grammar), the rest are not INI. Fixes: an indented
> line after a setting continues its value even when it holds `=` or `:`; `;` and `#` inside a name
> word belong to the name (`C# = csharp`, `test;3 = 345`), after a blank they start a comment; a
> line ends at LF, CR LF or a lone CR, and a value never takes the CR. The upstream test `weird key
> names` is corrected in place: its indented ` x = v` line continues the value above (configparser),
> it is not a new setting; the fork test `multi-line values` follows the same rule. Cases in
> `test/corpus/fork.txt`, the CR one in `test/corpus/fork_crlf.txt` (kept byte for byte by
> `.gitattributes`). Parse states 43 → 43; node-types.json unchanged. Real code (local corpus, 6107
> files): clean 100% of valid files before and after, 0 regressions, 1 file fixed; 1345 trees change
> (continued values, `;` inside names; most are BIRD `.cfg` files, not INI).

tree-sitter-ini
==================

This grammar implements the [INI format](https://en.wikipedia.org/wiki/INI_file).

Overview
--------

Example INI file:

```ini
[section 1]
some_key = some_value
another-key = another value

[another section]
# Keys may contain whitespace.
key 1 = value 1
# Value may be empty.
key_2 =
```

See [test/corpus/](./test/corpus/) for more examples.

Notes
-----

- Section name must appear on a line by itself.
- Equals sign (=) and semicolon (;) are [reserved characters](https://en.wikipedia.org/wiki/INI_file#Key-value_pairs)
  and cannot appear in the key. Any whitespace surrounding the key is stripped.
- Comments (`;` or `#`) must start at column 1. Trailing comments are not supported yet. [#13](https://github.com/justinmk/tree-sitter-ini/issues/13)
- Duplicate names are not checked.
- Line continuations (`\`) are not supported.
- `setting_value` includes whitespace. [#3](https://github.com/justinmk/tree-sitter-ini/issues/3).
  Should values exclude surrounding whitespace?
- [Quoted keys/values](https://en.wikipedia.org/wiki/INI_file#Quoted_values) are not supported yet.
- Escape sequences are not supported.

Reference
---------

- https://en.wikipedia.org/wiki/INI_file
- https://github.com/textmate/ini.tmbundle

Release
-------

Steps to perform a release: https://tree-sitter.github.io/tree-sitter/creating-parsers/6-publishing.html

1. Update tree-sitter CLI.
   ```
   npm install tree-sitter-cli
   ```
2. Bump the version.
   ```
   tree-sitter version x.y.z
   ```
3. Regenerate and test.
   ```
   rm Cargo.toml
   tree-sitter init
   cargo test
   tree-sitter generate && tree-sitter test
   ```
4. Commit the generated files
   ```
   git add .
   git commit -m 'release'
   ```
5. Push
   ```
   git push
   ```
6. Tag and release: https://github.com/justinmk/tree-sitter-ini/releases/new
7. Run
   ```
   cargo publish
   ```



## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
