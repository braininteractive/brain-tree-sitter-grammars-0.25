==============================
A Tree-sitter parser for CMake
==============================

.. note:: **Provenance (fork):** forked from https://github.com/uyha/tree-sitter-cmake
   (commit ``ca627bb``, 2026-07-08), pinned for reproducible builds.
   **Upstream status:** already 0.25-clean — modern ``tree-sitter-language``
   ``LanguageFn`` Rust binding and ``parser.c`` at ABI 14 (loads on the 0.25 runtime);
   verified against tree-sitter 0.25 with tree-sitter-cli 0.25.10. No binding or
   grammar changes were needed.
   **Changes vs upstream:** added a synthetic smoke-test corpus
   (``test/corpus_smoke/``, 12 CMake files) and ``tests/smoke.rs``. Grammar changes: see fork.13.
   **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
   upstream ships equivalent fixes.
   **Upstream PR:** pending (link will be added here once opened).
   **fork.13:** fixes in ``src/scanner.c`` and one ``grammar.js`` token (node-types
   byte-identical; named trees of clean files unchanged). Now parsed: bracket comments whose
   content starts with ``#`` (``#[==[`` banners); bracket arguments with a ``]`` right before the
   closing bracket (``[=[...[;\]]=]``). The scanner state is now initialised and reset (it was
   read uninitialised, so error recovery depended on stale memory: optimised and sanitizer
   builds gave different trees). A run of blanks is one hidden token instead of one per
   character: the scanner skipped the rest of the run at every character, so indentation cost
   quadratic time (2,000 lines indented up to 2,000 blanks: 6.9 s → 22 ms). Clean files:
   local corpus 99.43% (1212/1219) → 99.51% (1213/1219) of all files, 100% of valid ones
   (the 6 left are ``configure_file``
   templates: C headers, pkg-config files, ``@VAR@`` lines); llvm (subset) + opencv 1212/1218
   (100% of valid, unchanged); Kitware/CMake + protobuf + extra-cmake-modules + grpc +
   googletest 1892/1904 → 1893/1904 (100% of valid).
   **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
   **fork.19 — checked against cmakelang 0.6.13** (its lexer and parser; one fact per command:
   nesting, name, and the kind of each argument: unquoted, quoted, bracket, parentheses). Local
   corpus: 1,213 of 1,219 clean before and after, 0 regressions, 36 changed trees (fixes 1 and 2);
   of the 1,212 files cmakelang reads, 1,175 → 1,211 agree (the one left is cmakelang's: it joins
   ``"a: "${b}`` into one argument, CMake reads two). Four rounds of fresh repos (20 projects,
   16,869 files) until two rounds found nothing new. Parse table 832 → 783 states, lexer 136 → 122
   states; speed unchanged (paired CPU time 0.97×). node-types additive: ``endforeach_command``
   and ``endwhile_command`` may hold an ``argument_list``. Fixes, as cmake-language(7) reads them:

   1. Legacy unquoted arguments ("Unquoted Argument", note): after its first character an
      unquoted argument may hold double-quoted strings (``-Da="b c"``, ``a" "b"c"d``), and
      make-style references (``$(v)``) anywhere: one argument (it was two or three, or a
      parenthesised group).
   2. ``endforeach`` and ``endwhile`` with blanks or several arguments (``endforeach( x )``,
      ``endforeach(f ${files})``, ``endwhile(A AND B)``): an ``argument_list`` (it was one
      argument holding the blanks and the other arguments); ``endforeach(x)`` is unchanged.
   3. ``if()``, ``elseif()``, ``while()``: an empty condition (false) — an error before.
   4. ``ENV`` and ``CACHE`` start a variable reference only before ``{`` (the scanner checks):
      ``"$ENV\{X}"`` and ``"$CACHE_DIR"`` are text — errors before.

   Cases: ``test/corpus/fork15_xcheck.txt`` (4). Known differences: two commands on one line
   (``set(a b)set(c d)``), or a bracket comment before a command, parse (CMake wants a line
   break); ``configure_file`` templates (``@VAR@`` lines) stay errors.

This project provides a `cmake` parser. Its primary use case is to provide a `cmake`
parser for `nvim-treesitter`.

Parsed syntax
=============

- Command

  - General commands
  - For and while loops
  - If conditions
  - Functions and macros

- Arguments

  - Quoted arguments
  - Bracket arguments
  - Unquoted arguments
  - Parentheses

- Variable references

  - Environment and cache variables
  - Normal variables


Maintenance & support
---------------------

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source.
