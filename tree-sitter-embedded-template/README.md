# tree-sitter-embedded-template (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-embedded-template>
> (commit `3499d85`, 2025-08-31).
> **Changes vs upstream:** pin-style — official ERB/EJS grammar, already ABI 15 +
> LanguageFn; version aligned to 0.25.0, dev-dep pinned 0.25. Covers both .erb and .ejs
> (consumers inject ruby/javascript into code nodes); added a synthetic smoke-test
> corpus (test/corpus_smoke/, 10+ files) and tests/smoke.rs. Package name `tree-sitter-
> embedded-template` kept verbatim. Upstream corpus: 7/7; smoke corpus: 0.00% error
> nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.19: tags checked against ERB and EJS.** ERB: Ruby 4.0.9's ERB tag scan (`<%%` is a literal `<%`;
> inside a tag, `%%>` is a literal `%>`), and for validity the Ruby that Erubi (configured as Rails' ERB
> handler) or ERB compiles the template to, parsed by Prism. EJS 3.1.10: its tag scan and `ejs.compile` (the
> template function is built, never called). Nothing is rendered. The check compares every tag from `<%` to
> the end of its `%>` with byte positions, and its kind (code, output, comment). Local corpus (383 `.erb`, 250
> `.ejs` files): every file the reference accepts is identical (383 + 232; the other 18 `.ejs` are EJS 1
> includes, `<% include x %>`, and test fixtures with JavaScript errors). Three rounds of fresh projects, 8,725
> files, all identical: Redmine, Lobsters, Huginn, the Hexo landscape theme, Sails, express-generator; Forem,
> Canvas LMS, Solidus, Rails, html-webpack-plugin, Discourse; JHipster, OpenProject, Decidim, Mastodon. Parse
> table 29 → 29 states; speed unchanged (paired CPU time). Corpus: `test/corpus/fork15-xcheck.txt`.
> node-types: the token `xyz` is gone.
> 1. Upstream listed `xyz` among the openers of an output directive, so text starting with `xyz` right after a
>    tag (`<%= name %>xyz</p>`) or at the start of the file opened an output directive that never closed.
>    Removed.
> Known limits: `<%-` is an `output_directive` (EJS's unescaped output); in ERB it opens code. Inside a tag,
> `%%>` is ERB's literal `%>`; Erubi (used by Rails) ends the tag there.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice (MIT, Max Brunsfeld) is kept verbatim in LICENSE.

# tree-sitter-embedded-template

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-embedded-template/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-embedded-template)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-embedded-template)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-embedded-template)

A [tree-sitter](https://github.com/tree-sitter/tree-sitter) parser for templating languages like [ERB](https://ruby-doc.org/stdlib-2.5.1/libdoc/erb/rdoc/ERB.html) and [EJS](http://ejs.co), in which scripting code can be embedded within text content using the delimiters `<%` and `%>`.

References

- [ERB Documentation](https://ruby-doc.org/stdlib-2.5.1/libdoc/erb/rdoc/ERB.html)
- [EJS Documentation](http://ejs.co/#docs)
- [ETLua Documentation](https://github.com/leafo/etlua)
- [ETA Documentation](https://eta.js.org/docs)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-embedded-template/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-embedded-template?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-embedded-template?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-embedded-template?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
