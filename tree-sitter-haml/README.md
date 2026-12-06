# tree-sitter-haml (fork)

> **Provenance (fork):** forked from <https://github.com/vitallium/tree-sitter-haml>
> (commit `3ea1526`, 2026-02-03).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0, dev-dep pinned 0.25; added a synthetic smoke-test corpus (test/corpus_smoke/,
> 10+ files) and tests/smoke.rs. Package name `tree-sitter-haml` kept verbatim. Upstream
> corpus: 89/89; smoke corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.13 (real-world clean rate):** `><` / `<>` whitespace removal; plain text (raw HTML such as
> `</td></tr>`) at the top level (`verbatim_string` in `source_file`); a line that starts with
> `#{...}` keeps the rest of the line as text; a last line without a line break (zero-width newline
> and dedents at EOF). node-types additive only. Local 128 → 129/129; mastodon views 323 → 332/332.
> 0 regressions.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.14 node-types completeness:** `id` (`#main`) had no named `node-types.json` entry. Its value was
> the rule `class_or_id_value`, aliased to the anonymous `"id"`; with the same pattern as `class_name`
> it was compiled as a rule wrapping that token, and as entries of rules are keyed by name, the anonymous
> alias took the entry of the named rule `id`. The value is now the `class_name` token aliased to `"id"`:
> both entries exist (additive: kind `id` added). Same tree (`(id)` holding `#` and `"id"`); parse table
> 324 → 322 states. Local corpus (129 files) and mastodon views (332) against fork.13: 0 regressions,
> 0 changed trees. Corpus: upstream `tags.txt`. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> **fork.15 (Windows line breaks, a bare `-`):** with `\r\n` line breaks the content of a line no longer
> ends with the CR (text, Ruby code, interpolated and verbatim text: one `line_content` pattern, as
> Haml reads `\r\n` as one break); the scanner takes every CR before a LF (`\r\r\n`). A `-` alone on
> its line is a silent script with empty code, as Haml reads it (a zero-width `ruby_code` from the
> scanner); the next line was read as its code. node-types unchanged; 322 parse states (unchanged).
> `test/corpus/line_endings.txt` now holds real CR bytes (`.gitattributes`: `-text`);
> `tests/line_endings.rs` checks that a CRLF document gives the tree of its LF copy and that no leaf
> ends with a CR (a corpus test shows kinds, not text). Local corpus (129 files): 1 changed tree (the
> bare `-`), 0 regressions; CRLF copies of 224 files: 0 errors, the trees of their LF copies.

# tree-sitter-haml

This is a general tree-sitter parser grammar for [the HAML templating language](https://haml.info/).

## Development

### Building

To build the grammar, run:

```shell
npm run build
```

### Registering the grammar

If you want the `tree-sitter` CLI to pick up this grammar after building it, add the repository to your parser directories:

1. Ensure you have a config file (`tree-sitter init-config` creates `~/.config/tree-sitter/config.json` if it is missing).
2. Edit that file and include the absolute path to this repo in the `parser-directories` array, for example:

   ```json
   {
     "parser-directories": [
       "/Users/you/path/to/tree-sitter-haml"
     ]
   }
   ```

Once registered, commands like `tree-sitter parse` and `tree-sitter highlight` will automatically load the HAML parser from this build.

### Testing

To test the grammar, run:

```shell
npm run test
```

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.

## Credits

- [The `pug` grammar](https://github.com/zealot128/tree-sitter-pug/blob/master/README.md)

## References

- [Tree-sitter](https://tree-sitter.github.io/tree-sitter/)
- [Tree-sitter documentation](https://tree-sitter.github.io/tree-sitter/creating-parsers)
- [HAML](https://haml.info/)
- [HAML documentation](https://haml.info/docs/yardoc/file.REFERENCE.html)


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
