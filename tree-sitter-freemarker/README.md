# tree-sitter-freemarker

> **Provenance (fork):** forked from <https://github.com/debba/tree-sitter-freemarker>
> (commit `36bb2937c43abea5f8fb1ddc89cf2730da5fec0e`, 2026-01-13).
> **Changes vs upstream:** finished the Rust binding scaffolding that upstream left on the
> embedded-template template: crate renamed `tree-sitter-embedded-template` →
> `tree-sitter-freemarker`; `bindings/rust/lib.rs` now binds `tree_sitter_freemarker` via the
> `tree-sitter-language` `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a
> dev-dependency; `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15);
> `tree-sitter.json` rewritten for the `freemarker` grammar (`ftl` file type); removed the
> stale ERB/EJS/etlua injection queries (they referenced node types that do not exist in this
> grammar); replaced the leftover embedded-template `test/corpus/main.txt` with FreeMarker
> cases; added a synthetic smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`;
> non-Rust bindings (C/Go/Node/Python/Swift) regenerated with tree-sitter-cli 0.25.10 —
> upstream shipped them as unrenamed embedded-template scaffolding binding the wrong C
> symbol (only the Rust binding is exercised by this program's tests; the others are
> generated-standard and untested).
> **Bug fix (grammar):** the `comment_content` rule (`/[^-]+|-/`) matched only one run of
> non-hyphens or a single lone hyphen, so any hyphen inside a `<#-- ... -->` comment (e.g.
> the `LICENSE-2.0` in an Apache header) broke the comment and cascaded errors over the
> whole file — real templates were ~50% error. Replaced with `/([^-]|-[^-]|--+[^>\]-])+/`,
> which consumes the full body including interior hyphens and stops only at `-->`/`--]`.
> Real apache/ofbiz templates dropped from ~50% to ~3.5% error; regression test added.
> **Rebase policy:** binding-only diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13 (real templates):** clean parses 87.3% → 99.9% of all local `.ftl` files (100% of valid; 4
> UTF-16 files). New external scanner for directive parameters and `${}` expressions: strings, parentheses,
> brackets and hash literals may hold `>`, `]`, `/`, `}`. Self-closing `<#x/>`, `[#x/]`; namespaced, `.`-prefixed
> and non-ASCII directive names; `</@>` / `[/@]` (zero-width name); comments closed after a run of dashes.
> `node-types.json` unchanged.
> - **fork.19: trees checked against FreeMarker 2.3.34.** The check uses `new Template(...)`, parse only, with the
>   default configuration (tag syntax auto-detected, legacy interpolation syntax). It compares every start and end
>   tag (with its name), user-directive call, interpolation (`${}`, `#{}`) and comment, with positions, and the text
>   around them. Local corpus (3,854 `.ftl`/`.ftlh` files): 3,842 → 3,850 identical (the 4 others are UTF-16).
>   Four rounds of fresh projects, 2,273 files: FreeMarker's own tests, OFBiz, MyBatis-Plus, Spring Framework;
>   Dokka, JBake, JeecgBoot, Alfresco; Keycloak, Struts, Hibernate Tools, XXL-JOB; GeoServer, eladmin, FreeMarker
>   docgen, Ninja. Every disagreement was fixed or explained, and the last two rounds (729 files) were identical.
>   The parse table grows from 40 to 57 states. Speed (paired CPU time) is unchanged on templates that use FreeMarker
>   syntax. Over the whole corpus parsing is about 4% slower, because a `#` in text now ends a text token (for
>   `#{`). Files of `#`-comment-heavy text, such as Fluent `.ftl` localization files, are about 20% slower.
>   Corpus: `test/corpus/fork15-xcheck.txt` (12 cases). node-types: only the anonymous `#{`, `<#comment>`,
>   `</#comment>`, `[#comment]` and `[/#comment]` are added.
>   1. `<#noparse>` (also `<#noParse>` and `[#noparse]`): the body up to the end tag is text (`content`), so `${x}`
>      and `<#if>` there are no longer interpolations and directives.
>   2. The legacy interpolation `#{expr}` and `#{expr; m2M5}` (the default `interpolation_syntax` of FreeMarker 2.3)
>      is an `interpolation`. A `#` anywhere else stays text.
>   3. Comments: `<#-- ... -->` ends only at `-->`, and `[#-- ... --]` only at `--]`. A comment inside a directive or
>      an interpolation (`<#if x <#-- > --> >`) no longer ends it. The deprecated `<#comment>...</#comment>` is a
>      `comment`.
>   4. A string literal in a directive or an interpolation ends at its first unescaped quote, as FreeMarker reads it
>      (`"<a href=\"${u}\">"`). Before, a `${` inside a string was tracked, so a quote inside it ran the string on.
>   5. `<#`, `</#`, `[#` and `[/#` before a character that cannot start a name (`<# x`, `<#1`) are text, as in
>      FreeMarker.
>   6. User directives: the called value may be an expression (`<@"..."?interpret/>`, `<@m?with_args({})/>`). Names
>      may hold `@` and the escapes `\-`, `\.`, `\:` and `\#`.
>   Known limits:
>   - The tag syntax is not auto-detected. A template whose first tag uses angle brackets still reads `[#if]` as a
>     directive, where FreeMarker reads text, and the other way round.
>   - The end tag `</noparse>` (no `#`) ends the body but is read as text.
>   - `<#` directly before `<`, `[`, `$`, `#`, `{` or the end of the file is still read as a tag.
>   - Templates that turn strict syntax off (`<#ftl strict_syntax=false>`) use `<if>` tags, which are read here as
>     text.
>   - UTF-16 files are not read.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

[Apache FreeMarker](https://freemarker.apache.org/) template grammar for
[tree-sitter](https://github.com/tree-sitter/tree-sitter).

The grammar (by the upstream author, adapted from
[tree-sitter-embedded-template](https://github.com/tree-sitter/tree-sitter-embedded-template))
parses templates at the directive/interpolation level: `${...}` interpolations, `<#...>` /
`[#...]` directives, `<@...>` / `[@...]` user directives, and `<#-- ... -->` comments.
Expressions and directive parameters are captured as opaque `expression` /
`directive_content` tokens, not parsed into sub-trees.

## Usage (Rust)

```toml
[dependencies]
tree-sitter = "0.25"
tree-sitter-freemarker = { git = "…", tag = "v0.25.0-fork.1" }
```

```rust
let mut parser = tree_sitter::Parser::new();
parser
    .set_language(&tree_sitter_freemarker::LANGUAGE.into())
    .expect("Error loading FreeMarker parser");
let tree = parser.parse("<#if user??>${user.name}</#if>", None).unwrap();
assert!(!tree.root_node().has_error());
```

## Tests

`cargo test` runs the binding load test plus a smoke suite that parses the 12 synthetic
FreeMarker files under `test/corpus_smoke/` and asserts an error-node ratio below 5% per
file (measured: 0% on all files) and the presence of the expected node kinds
(`content`, `interpolation`, `expression`, `comment`, `directive`, `angle_directive`,
`square_directive`, `angle_user_directive`, `square_user_directive`, `directive_name`,
`directive_content`). `tree-sitter test` covers `test/corpus/main.txt` (6 cases, all
passing).

## Known limitations (inherited from upstream's grammar)

- `directive_content` cannot contain `/`, `>`, or `]`, so directive parameters with paths
  (`<#include "a/b.ftl">`) or comparison operators written as `>` mis-parse. Use `gt`/`gte`
  and flat include paths.
- ~~`comment_content` cannot span a `-` character~~ **— fixed in this fork** (see the
  provenance header): comments may now contain interior hyphens (e.g. `LICENSE-2.0`).
- Interpolation `expression` stops at the first `}`, so hash literals inside `${...}` are
  not supported.

## License

MIT, unchanged from upstream — see [LICENSE](LICENSE).

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
