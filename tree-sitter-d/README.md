# tree-sitter-d (fork)

> **Provenance (fork):** forked from <https://github.com/gdamore/tree-sitter-d>
> (commit `64f2793`, 2026-06-19).
> **Changes vs upstream:** parser.c regenerated with CLI 0.25.10 (ABI 14 -> 15); added
> tree-sitter.json (required by CLI 0.25); added missing tree-sitter dev-dependency;
> version aligned to 0.25.0. External C scanner kept verbatim until fork.20; added a synthetic smoke-
> test corpus (test/corpus_smoke/, 10+ files) and tests/smoke.rs. Package name `tree-
> sitter-d` kept verbatim. Upstream corpus: 223/223; smoke corpus: 0.00% error nodes
> under the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.14 node-types completeness:** the external `error_sentinel` (valid only in error recovery, checked by the scanner) is hidden as `_error_sentinel`:
> it was a visible named symbol with no `node-types.json` entry. Only its name and visibility change
> in `parser.c` (same symbol id, same tables); node-types.json unchanged. Local corpus (1 `.di` file)
> against fork.13: 0 regressions, 0 changed trees. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> Smoke file `09_contracts_unittest.d`: a label before a module-level `unittest` (not valid D, a label is a
> statement) removed; smoke now 10/10 clean.
> **fork.20 real code:** checked against the compiler (`ldc2 -o- -unittest`; a file is invalid when parsing fails)
> on six rounds of public projects (3,700 files) and the local corpus. Fixed, each with a case in
> `test/corpus/fork_syntax.scm`: the runtime's type names (`size_t`, `ptrdiff_t`, `string`, `cstring`, `wstring`,
> `dstring`, `noreturn`) are also plain names, as `identifier` (`case null_, string:`, `size_t[].init`, a template
> parameter, `auto string = ...`, `alias size_t = ...`), the type reading kept where it also fits (`string.init`);
> `body` before a function body after contracts (DIP1003, as `do`); named attribute arguments (`@Cli(required: true)`)
> and an attribute made of one template argument (`@"name" unittest`, `@1`); a declaration as a `switch` condition (in
> an `if_condition` node); placement new (`new (buf) T(args)`, field `placement`); the `c`/`w`/`d` postfix of a token
> string (`q{...}c`); `interface F(T);`; attributes before `version = X;` and `debug = X;`; `version (X):` with nothing
> after it; `return ref` as a member function attribute. Scanner: a number ends where a letter follows it, as in the
> compiler's lexer (`0o10`, `10pt` in a token string are two tokens); the column is read only before a `#` (it was
> read at every token, and `get_column` re-reads the line: one long line took minutes; hostile random bytes 8.9 s →
> 0.8 s, deep tags 60 s → 0.5 s on runtime 0.27.1, still a timeout on 0.25.10 in its error recovery). Local corpus: 61 → 63 of
> the 63 files the compiler accepts; tests 218 → 232; parse states 8,061 → 8,411 (+4.3 %); paired CPU time on 665 files
> 1.0× fork.14's (±5 %). node-types additive only. Not parsed: C-style
> array declarators and `catch` without a type (rejected by today's compiler), and a basic type with suffixes as an
> expression (`int[].init`: a type may start any expression here, `T(args)`, so it cannot be told from `int[] x;`).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.txt (now packaged).

# tree-sitter-d

D Grammar for Tree Sitter

[![Stand With Ukraine](https://raw.githubusercontent.com/vshymanskyy/StandWithUkraine/main/badges/StandWithUkraine.svg)](https://stand-with-ukraine.pp.ua)
[![Build/test](https://github.com/gdamore/tree-sitter-d/actions/workflows/ci.yml/badge.svg)](https://github.com/gdamore/tree-sitter-d/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/github/license/gdamore/tree-sitter-d.svg?logoColor=silver&logo=opensourceinitiative&color=blue&label=)](https://github.com/gdamore/tree-sitter-d/blob/master/LICENSE.txt)
[![D Language](https://img.shields.io/static/v1?message=Lang&label=&logo=d&logoColor=silver&&color=B03931)](https://dlang.org/)

## What is this?

This is a [D](https://dlang.org/) grammar for [Tree Sitter](https://tree-sitter.github.io/tree-sitter/).

As of this writing, I believe it fully supports D 2.108.

I believe this is the most accurate and complete machine readable grammar for D,
as of this writing. In fact it might be the only one that can claim full, or
nearly full, conformance to D 2.108, except that a limit of 5 levels of nesting
is provided for nesting comments (`/+ nested /+ comment +/ +/`).

We have a large body of code at Weka, and that corpus was used to test and verify
this parser. As of this writing, it passes cleanly, and I am not aware of any
outstanding exceptions where this grammar fails.

Additionally this grammar has been tested with the DMD source code, as well as
the test cases for DMD.

I hope that this work will be able to be useful not just in the context of Tree Sitter,
but as a starting port for a more formal and accurate grammar which reflects the
actual behavior of the DMD reference compiler.

## Grammar Deviations

This has been used to parse the test corpus from DMD itself.
A few failures in that case come in a couple of forms:

- Grammar or errors that are in code not caught by DMD, because it is in
  code that is not compiled (such as templates that are not instantiated).
  This grammar doesn't know about instantiation or constructs that are
  tucked behind conditional compilation, and verifies the entire body
  of the source document. I consider this a feature, not a bug.

- Deprecated use of the former `body` keyword (it is no longer a keyword.)
  If your source file has this problem, change `body` to `do`.
  You could also just delete the word, as it is entirely optional in the
  syntax where it appears.

- A pathological case with `#line` directives with a multi-line comment
  on in the middle of the directive. Nothing real emits such a busted syntax,
  and fixing it would require significant changes to the lexer, for absolutely
  zero real world benefit.  (This was fixed in newer versions of D.)

- Inline assembler is essentially treated as a token stream with no
  real validation. As this is compiler and CPU specific, it doesn't make
  a lot of sense to try to add that here.  (Use of DMD's inline assembler
  is not widely used, even within the D community, as it's limited to x86.)

- Use of `enum` as return type is now removed, following D 2.105.
  Please use `auto` if that creates an error in old code.  (Not actually
  a deviation, for users of newer editions of D.)

In some areas this grammar is stricter than what is formally specified on
the D website. It has some rules that make the grammar reject constructs that
would appear legal in the D grammar, but actually are rejected by the compiler
during semantic analysis.

I do not believe that this increase in tightness will
cause any correct programs to be rejected, and it reduces some of the ambiguities
in the language. This mainly consists of rejection of the use of expression lists
(i.e. "expression1, expression2, ...") in contexts where only a single value is legal.
(For example, you cannot use a comma expression in a `return` statement.)

## Acknowledgements

While the resources available online - both the grammar that is part of the DGrammar
project and what is specified on the website - have numerous problems, they still afforded
an excellent starting point for this work. Without those resources, this would have
been impossible, or at least a very much more difficult project.

Additionally the D community on Discord has been helpful in understanding the grammar
and were patient with a number of my queries about potential language constructions,
many of which were utterly non-sensical.

## Challenges and Acknowledgements

D is an incredibly complex (some might say too much so) language, and it lacks an
accurate formal grammar, and the machine readable grammars that exist (DGrammar)
are buggy or out of date. Additionally, the specification is also not up to date,
and has conflicts and inaccuracies that do not not reflect the actual language.

Making this work, with a grammar that is loosely specified as a recursive descent
grammar with Tree Sitters GLR(1) style is no mean feat. There are many conflicts,
and ambiguities abound in the actual grammar itself.

As a result this was generated mostly by hand, reading the grammar specification,
and experimenting heavily.

In doing this work, it was easy to identify a number of language constructs that
some might argue that the language could easily do without, without losing any
of it's real capability.

Additionally this work has some ugly hacks that I wish it did not -- much of which
is almost surely a result of my insufficient understanding of Tree Sitter or D
or both. I welcome contributions or suggestions by those more knowledgable to
improve this.

## Future Directions

- It would be nice to get this project moved either into either the D or the Tree-Sitter
  communities. That would likely facilitate serendipitous discovery by the folks most
  likely to benefit from it.

- Additional queries. Local queries, etc. Again, contributions are welcome!

- Improvements to the indentation or highlighting queries.

- DDOC support. Arguably DDOC is a language unto itself.

- Extended test coverage. A lot of test cases are here, but we could really do
  with a much richer corpus. This is fairly tedious, but using the `-u` flag
  with `tree-sitter test` can be useful.

- Also highlight test coverage!

## Performance

Trial runs of Tree Sitter using this grammar
to parse the enter corpus of files in the DMD compiler (excluding the negative tests),
ran in just 1.94 seconds (1.86 user, 0.07 system).

This involved parsing 3094 files, containing 834,637 lines of source code.

This is an average of 627 us per file, or 2.3 us per line of code.

Put another way, this parses at a rate of about 430K lines of code per second.

This test was performed on a 2020 MacBook Air with an M1 processor and 16GB RAM.


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
