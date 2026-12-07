# tree-sitter-matlab (fork)

> **Provenance (fork):** forked from <https://github.com/acristoffers/tree-sitter-matlab>
> (commit `ff2f83da49bb06128c4cfd055e7c95c05c77cded`, 2026-11-06).
> **Generated with:** tree-sitter CLI 0.25.10 → ABI 15 (`src/parser.c`, `src/grammar.json`,
> `src/node-types.json`, `src/tree_sitter/*.h` committed). The regenerated parse tables are
> identical to upstream's; only the generator banner, the metadata patch version and
> `src/tree_sitter/array.h` (0.25.10 runtime header) differ.
> **Changes vs upstream:**
> - no grammar change;
> - Rust crate: `links = "tree_sitter_matlab"`, `tree-sitter = "0.25"` as the dev-dependency;
>   `bindings/rust/lib.rs` now exports `HIGHLIGHTS_QUERY`, `INJECTIONS_QUERY`, `LOCALS_QUERY`,
>   `TAGS_QUERY`, `FOLDS_QUERY` and `INDENTS_QUERY` (from `queries/neovim/`, the set
>   `tree-sitter.json` points at), with a test that each compiles, and its doc example parses
>   a function with an `arguments` block;
> - added `tests/smoke.rs` and a synthetic smoke corpus (`test/corpus_smoke/`).
> - fork.13, scanner fixes (no grammar or node-types change; corpus cases in
>   `test/corpus/fork-realworld.txt`): the look-ahead for a multiple-output assignment
>   (`[a, b] = f()`) stops at the end of a line that has content unless it is continued with
>   `...`; it used to scan to the matching `]` anywhere in the file, which made non-MATLAB
>   input quadratic (a 4.4 MB binary file named `m`: 106 s → 0.7 s); a `...` continuation
>   after that `]` may end in CRLF; command syntax with a dots argument at the end of the input
>   (`cd ..`). Real code, clean files: chebfun/matlab2tikz/export_fig 3517 → 3518 of 3518;
>   robotics-toolbox/matlab-toolboxes/lrslibrary 2666 → 2669 of 2678 (the other 8 failures are
>   not MATLAB: Octave files, text files named `.m`, typos); unseen fieldtrip/mexopencv 2271 of
>   2271 and eeglab/brainstorm3 1401 of 1401. 0 regressions.
>
> No global C symbols other than `tree_sitter_matlab` and
> `tree_sitter_matlab_external_scanner_*`.
> **Upstream corpus:** 177/177. Fork corpus: 11/11 (fork.20).
> **Smoke corpus:** MATLAB R2025 (scripts, function files, `classdef`), 19 files
> (`test/corpus_smoke/`), 0 ERROR and 0 MISSING nodes. Octave-only syntax is out of scope.
> **Known gaps:** every R2025 construct in the smoke set parses. A chain of more than two
> colons, `a:b:c:d`, is an ERROR (`test/corpus_gaps/colon_chain.m`). Structural limits:
> `Name=value` call arguments are flat siblings (no pair node), and consecutive `%` / `%%`
> lines form a single `comment` node (section markers are not distinct).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** scanner fixes + crate/test diff, rebased onto upstream when it moves;
> retired if upstream ships an equivalent release.
> **Upstream PR:** pending.
> **fork.14 node-types completeness:** the external `error_sentinel` (valid only in error recovery, checked by the scanner) is hidden as `_error_sentinel`:
> it was a visible named symbol with no `node-types.json` entry. Only its name and visibility change
> in `parser.c` (same symbol id, same tables); node-types.json unchanged. Local corpus (253 `.m` files)
> against fork.13: 0 regressions, 0 changed trees. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> **fork.20 (cross-checked against MISS_HIT's parser):** operator precedence follows MATLAB's
> table ("Operator Precedence"): comparisons bind tighter than `&` and `|` (`x == 1 | y == 2`
> was `(x == (1 | y)) == 2`); unary `-`, `+` and `~` bind looser than power and transpose
> (`-x.^2` is `-(x.^2)`, `~x.^2` is `~(x.^2)`, also inside call arguments); power and transpose
> are one left-associative level (`2^3^2` is `(2^3)^2`, `x.^2'` is `(x.^2)'`); a sign that
> starts an exponent binds the exponent's operand only (`2^-3^2` is `(2^-3)^2`); `a:b:c` is
> one range, binding looser than `+`. Every operator now takes any expression as its operand
> (one operand rule per family), its precedence over `_expression` keeping an expression as
> long as MATLAB reads it (`if a -b` tests `a - b`). `1./x`, `2.^x`, `1.*x`, `1.'` are `1` and
> an element-wise operator or transpose: a number ends in its point (`1.`) only when the
> scanner sees none of `* / \ ^ '` after it (it was `1.` then `/`, a matrix division). Scanner:
> `name ;` is a command without arguments (it had an empty `command_argument`); a name, a
> space and `:` followed by a space start an expression (`y : A*x == b` in CVX), as MATLAB and
> MISS_HIT read it. node-types additive (operand fields accept more kinds); parse table
> 2,870 → 2,320 states; parse speed +9% (paired CPU, 4,970 files). Upstream test corrected:
> `Postfix Expressions: Composition` (`A^2'` is `(A^2)'`: one precedence level, left to
> right). Cases: `test/corpus/fork-precedence.txt`, `test/highlight/number_point.m`.
> `test/corpus/fork-realworld.txt` is committed byte for byte (`-text`) so that its CRLF case
> keeps its CRLF. MISS_HIT agreement (definitions, assignments, commands, control flow and
> the nesting of every operator) on 21 public projects: 2,787 → 3,039 of 3,039 files (10
> projects, the rounds that found the causes), then 7,125 of 7,125 (11 more projects, two
> rounds). The files MISS_HIT rejects and this grammar accepts are Octave, a `+import`
> package, `events (...)`, `if c hold off` and MISS_HIT's own annotations.

# MATLAB grammar for tree-sitter.

There are screenshots at the end of this README :)

This parser has the objective of generating a tree that is as correct as
possible (but sometimes just convenient) with what MATLAB itself executes. It
is not intended only for syntax highlight, but also to be used by scripts to
whatever it may be needed. In fact, I wrote it because I'm a Neovim/Doom Emacs
user and love having text-objects, and was really missing a text object for
matrices rows/cells.

Being as correct as possible means that some things are done correctly, for
example:

- Commands are parsed the same way MATLAB does it, by treating arguments as
literals, grouping them correctly and only starting comments when allowed. It
should perfectly match what MATLAB does.

- Assignment has its own token, and multiple-variable assignment is NOT an
assignment to a matrix (and returning an error is the correct thing to do, as
it allows the user to see that something is off with the highlight, meaning
something is probably off with the code):

```matlab
% (assignment (multioutput_variable (identifier) (identifier)) (identifier))
[a,b] = d

% this is WRONG:
[a;b] = d
```

- Inside a matrix, `1 + 1` and `1 +1` are different things:

```matlab
a = 1 + 1 % 2
a = 1 +1 %2
[1 + 1] == [2]
[1 +1]  == [1 1]
```

Being convenient means that sometimes the difference between what is acceptable
and what is not acceptable lives in the semantics, so we can't know. In such
cases I just accept semantically wrong but syntax correct things and group them
in the same token (first example). I do the same when the overhead of
generating a specific token would not really pay off (second example).

- Function calls and Matrix Indexing are the same in MATLAB: `A(1)` can be any
of them and you cannot tell them apart unless you know for sure what `A` is
referring to. So for convenience I just generate a `function_call` for them and
also for cell indexing `A{1}`. The "problem" with that is that this is a valid
indexing but an invalid function call: `A(:)`. However I don't distinguish at
all and say that all of them are `function_call`.

- Function definitions, when inside a class, accepts a special syntax for the
name of the function, allowing it to be preceded by either `get.` or `set.`,
like `function get.name()`. I could have a `method_definition` that would allow
that to only be valid in the class context, but I doubt that would be worth it.
So any function anywhere can have those and be recognize as correct still.
Given the existence of external method definition, maybe that is even the
correct thing to do, since we don't know if the current file is inside a
special class folder.

# Installation

This parser is available in the following editors:

| Editor | Plugin              | Highlights | Folds | Indents | Code Format | Injections  | Locals |
| :---   | :---                | :---       | :---  | :---    | :---        | :---        | :---   |
| Emacs  | [Emacs-MATLAB-Mode] | ✔          | ✘     | ✔       | ✔           | ✔           | ✘      |
| Helix  | Builtin             | ✔          | ✘     | ✔       | ✘           | ✘           | ✘      |
| NeoVim | [nvim-treesitter]   | ✔          | ✔     | ✔       | ✘           | ✔           | ✔      |

The columns have the following meaning:

- *Highlights*: supports syntax highlight
- *Folds*: supports code folding
- *Indents*: supports code indenting, which adjusts the leftmost whitespace on each line.
- *Code Format*: indent includes code formatting that standardizes the spacing of language elements
  within code lines, aligns matrix columns, adds missing commas within cells and matrices, etc.
- *Injections*: supports embedding the language into another language (i.e.: MATLAB code blocks inside
  Markdown or [org-mode](https://orgmode.org/))
- *Locals*: supports identifying variables/functions/etc scope

# Development

After grammar or scanner changes, regenerate the parser before testing or building bindings:

```sh
tree-sitter generate
tree-sitter test
```

Keep generated files out of contribution commits, as described in [CONTRIBUTING.md](CONTRIBUTING.md).

# Known issues

- There is a conflict between numbers and element-wise operators that will
  cause a wrong parse if there is no space between the number and the operator.
  For example, `1./a` will be interpreted as `1. / a` instead of the correct
  `1 ./ a`. This problem does not happen if there is a space between the number
  and the operator.

# Screenshots

![First Screenshot](https://raw.githubusercontent.com/acristoffers/tree-sitter-matlab/screenshots/s1.png)
![Second Screenshot](https://raw.githubusercontent.com/acristoffers/tree-sitter-matlab/screenshots/s2.png)
![Third Screenshot](https://raw.githubusercontent.com/acristoffers/tree-sitter-matlab/screenshots/s3.png)

[Emacs-MATLAB-Mode]: https://github.com/mathworks/Emacs-MATLAB-Mode
[nvim-treesitter]: https://github.com/nvim-treesitter/nvim-treesitter


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
