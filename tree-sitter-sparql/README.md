tree-sitter-sparql
==================

> **Provenance (fork):** forked from <https://github.com/GordianDziwis/tree-sitter-sparql>
> (commit `1ef52d3`, 2025-10-15).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); Cargo.toml `repository`
> corrected to this grammar's own URL (upstream pointed at tree-sitter-javascript by
> mistake); added a synthetic smoke-test corpus (`test/corpus_smoke/`) and
> `tests/smoke.rs`. Grammar-rule changes from fork.15 on (below).
> **Rebase policy:** grammar + binding diff, rebased onto upstream when it moves; the grammar
> fixes should be offered upstream.
> **Upstream PR:** pending (link will be added here once opened).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.15 (SPARQL parser cross-check):** compared with the SPARQL 1.1 parser of rdflib 7.6
> (`parseQuery` / `parseUpdate`, nothing evaluated: query form or update operations, prefixes, the
> SELECT projection, counts of OPTIONAL, MINUS, UNION, FILTER, BIND, SERVICE, GRAPH, VALUES,
> sub-selects, EXISTS and aggregates, GROUP BY / HAVING / ORDER BY, LIMIT / OFFSET, variables and
> IRIs). Fixes: keywords in any letter case (`ISIRI`, `SAMETERM`, `group_concat`, `TRUE`; the
> mixed-case ones such as `isIRI` used to match only as written); `INSERT DATA`, `DELETE DATA` and
> `DELETE WHERE` with any white space or comment between the two words (note 8 of the grammar); an
> update request ending with `;`, a prologue after its last `;`, and a prologue alone (rule [29]);
> the empty templates `CONSTRUCT {} WHERE {}` and `CONSTRUCT WHERE { }` (rules [73] and [10]);
> `\u` / `\U` codepoint escapes in IRIs and strings (an escape in a string is an `echar`); local
> names that start with `:` (`::`, `z::`); a prefix named `a` in a predicate (`?s a:p ?o`; `a` stays
> rdf:type when a space follows it); property paths in a blank node that is an object after `;`
> (`?s :p ?o ; :q [ :r/:s ?t ]`): ObjectListPath there, as in rule [89] of SPARQL 1.2 and in every
> implementation, so the predicates of such blank nodes are now `path_element`s, as those after the
> first predicate already were (16 of 10,202 files change for this, and only in this way).
> Node-types: `construct_template`'s child and `construct_query`'s children are no longer required
> (the empty templates); nothing else changes. Twelve new corpus cases. Parse table 1135 → 1134
> states; speed unchanged (−1% to +2%, noise). Agreement with rdflib, on the files it accepts: W3C
> rdf-tests (SPARQL 1.0, 1.1, 1.2), Jena's ARQ tests, go-ontology and uberon 1866 → 1934 of 1936
> (the 2 left are SPARQL 1.2 negative tests that rdflib accepts by expanding escapes first);
> twenty-two fresh projects (rdf4j, mondo, cell-ontology, LinkedDataHub, stardog-examples,
> oxigraph, SPARQL.js, sparql.anything, blazegraph, wikidata-query-rdf, ontop, ubergraph,
> virtuoso-opensource, ogc-geosparql, ruby-rdf/sparql, minerva, robot, dotnetrdf, marmotta, grlc,
> nanopub-query, amazon-neptune-samples) 7342 → 7393 of 7393. Clean files 9283 → 9404 of 10,202,
> 0 regressions. Not supported (ERROR): SPARQL 1.2, still a W3C Working Draft (triple terms
> `<<( )>>`, reifiers `~`, annotations `{| |}`, `VERSION`, `@en--ltr`, its new functions), and
> extensions: `LATERAL`, SPARQL-star, Jena's quads in CONSTRUCT, Blazegraph's named subqueries,
> `LET` and `<< >>`, RDF4J's graph blocks without `GRAPH`, `BINDINGS` and `{n,m}` paths of the
> pre-1.1 drafts. Kept on purpose, though rdflib rejects them: several queries or requests in one
> file (upstream design) and white space before a path modifier (`:p *`, valid per the grammar).

SPARQL grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
