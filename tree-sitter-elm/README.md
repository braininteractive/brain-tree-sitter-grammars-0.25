# tree-sitter-elm (fork)

> **Provenance (fork):** forked from <https://github.com/elm-tooling/tree-sitter-elm>
> (commit `e1e8fea`, 2026-07-20).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0, dev-dep pinned 0.25; added a synthetic smoke-test corpus (test/corpus_smoke/,
> 10+ files) and tests/smoke.rs. Package name `tree-sitter-elm` kept verbatim. Upstream
> corpus: 120/120; smoke corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.20 — trees checked against elm-format's parser** (`elm-format --json`, 0.8.8): declarations,
> imports, calls with their arity, negation, field access, lambdas, `let`, `case`, `if` chains,
> records, lists, tuples, references, literals, patterns and types, with their positions. Local
> corpus: 660 of 660 Elm files identical (the 8 others are e-mail messages named `.elm`); three
> rounds of fresh repos (2,277 files) until two rounds found nothing new. Parse table 1,060 → 1,087
> states; speed unchanged. node-types unchanged. Fix, as the Elm compiler reads it:
> 1. A minus that touches the operand before it is subtraction: `n-1`, `a-b`, `f (n-1)` are binary
>    expressions, not a call with a negated argument; a minus is a negation only after whitespace or
>    at the start of an expression (`f -1`, `f -x`, `(-x)`, `[ -1 ]`). New external token, aliased to
>    `operator_identifier`. Test: `fork.txt` "Subtraction without spaces".
> Known limits (fork.20): Elm 0.18 syntax that 0.19 removed (custom operators such as `%`, `=>`,
> `|:`; tuple constructors `(,)`; `infixl`/`infixr` declarations) is an ERROR, as in the Elm 0.19
> compiler; binary operator chains stay flat (`bin_op_expr`), as upstream.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.md.

[![Build Status](https://github.com/elm-tooling/tree-sitter-elm/actions/workflows/test.yml/badge.svg)](https://github.com/elm-tooling/tree-sitter-elm/actions/workflows/test.yml)

# Elm tree sitter

## Why am I doing this?

I believe that Elm would greatly benefit from better tooling, the ultimate goal is to write a language server integration. This is a possible building block for that.

What it brings to the table:

- Very fast parsing, should enable parsing on each keystroke.
- Resilient, even if you use wrong syntax, most of the file should still be recognized alright.
- Should also be useful to the elm atom maintainers, as atom is using tree sitter as the new default for code highlighting (our ast might be too expressive). Highlight implementation still needs to be done if wanted.

## What is this tested with?

This is tested against the tests included in the repo and:

- [elm-spa-example](https://github.com/rtfeldman/elm-spa-example)
- All core elm packets from [here](https://github.com/elm)

So it should work fine for a fair amount of code. What's not tested right now is behavior in error cases.

## Thanks

Very very big thanks goes out to @klazuka and the people of [intellij-elm](https://github.com/klazuka/intellij-elm/) as I basically stole [how they're creating their parser](https://github.com/klazuka/intellij-elm/blob/master/src/main/grammars/ElmParser.bnf) minus the GLSL implementation.

## Want to help?

Help writing some tests or simply find valid elm files, that fail parsing.
Test are located in the `test` folder and separated in parser tests and highlighting tests.


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
