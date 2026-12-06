# tree-sitter-graphql (fork)

> **Provenance (fork):** forked from <https://github.com/bkegley/tree-sitter-graphql>
> (commit `5e66e961eee421786bdda8495ed1db045e06b5fe`, 2021-05-10 — the de-facto GraphQL
> grammar used by nvim-treesitter; upstream is dormant but the GraphQL language spec is
> stable, and the full spec surface parses).
> **Changes vs upstream:** full 0.25-line modernization — upstream was 0.17-era.
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 13 -> 15); added
> `tree-sitter.json`; `bindings/rust/lib.rs` rewritten from the legacy shape to the
> `tree-sitter-language` `LanguageFn` API (`pub const LANGUAGE`); `Cargo.toml`:
> `tree-sitter = "0.17"` hard dependency replaced by `tree-sitter-language = "0.1"`
> (with `tree-sitter = "0.25"` dev-only), version `0.25.0`, edition 2021, repository URL
> corrected (upstream scaffold pointed at tree-sitter-javascript); upstream corpus moved
> `corpus/` -> `test/corpus/`; added a synthetic smoke-test corpus (`test/corpus_smoke/`,
> 12 files: queries, mutations, subscriptions, SDL types/interfaces/unions, enums/inputs,
> fragments + inline fragments, directive definitions, scalars/extend, default values,
> descriptions, federation-style kitchen sink) and `tests/smoke.rs`. No scanner. Grammar changes:
> see fork.13. Package name `tree-sitter-graphql` kept verbatim.
> Upstream corpus: 3/3; smoke corpus: 0.00% error nodes.
> **Rebase policy:** binding/regen/tests diff; upstream dormant, so this fork is
> effectively self-sufficient for the stable GraphQL spec.
> **Upstream PR:** pending (modernization is upstream-PR material if upstream revives).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.13 (real-world clean rate):** grammar fixes (node-types additive; one relaxation: `source_file` children `required` true → false, so empty and comment-only documents parse): several directives on a field; `\"` escapes, and `#` inside strings no longer starts a comment; `extend schema @dir` without braces and with several root types; legacy empty `{}` field sets. Clean files: local corpus 634 → 662 of 671 (all valid files; the 9 left are 5 JavaScript files named `.graphql` and 4 copies of a non-standard `user()` test); graphql-engine + codegen + federation + graphql-java 423 → 445 of 497 (the 52 left are deliberately invalid parser tests); GitHub docs, Shopify, Saleor, Artsy, octokit, graphql-js 65 → 74 of 74.
> **fork.15 (cross-check against graphql-js 16.15 `parse`):** node-types additive only
> (`operation_definition`, `fragment_definition` and `variable_definition` may hold a `description`).
> Now parsed: descriptions on operations, fragments and variable definitions (GraphQL September
> 2025; never on the `{ ... }` shorthand) and the `DIRECTIVE_DEFINITION` directive location. Now
> rejected as graphql-js does: string escapes other than `\" \\ \/ \b \f \n \r \t \uXXXX \u{...}`,
> a carriage return inside a `"` string, and form feed, vertical tab or other Unicode spaces as ignored
> whitespace. `queries/graphql/formatter.scm`: the input-object patterns named `input_value_definition`
> as a direct child of `input_object_type_definition`, which this grammar never produces (`tree-sitter
> test` failed on the impossible pattern); they now go through `input_fields_definition`, like the
> object-type patterns.
> Parse states 402 → 419 (+4%, the executable descriptions), speed within noise (+1–2%). Projection
> (operations, fragments, fields with their path, arguments, values, directives, variables, SDL
> definitions, fields, input values, enum values, unions, interfaces, root types, directive definitions,
> descriptions) agrees with graphql-js on every file both accept: local corpus 675/675, eleven fresh
> projects 5265/5265.

# GraphQL Treesitter Grammar

Just attempting to learn treesitter by building a grammar for GraphQL

Thanks for the huge help! [tree-sitter-graphql](https://github.com/dralletje/tree-sitter-graphql)



## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
