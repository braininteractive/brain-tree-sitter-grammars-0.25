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
