# tree-sitter-make (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter-grammars/tree-sitter-make>
> (commit `70613f3d812cbabbd7f38d104d60a409c4008b43`, 2026-02-26).
> **Changes vs upstream:** upstream ships NO Rust crate — full Cargo.toml + LanguageFn
> bindings built fork-side; parser already ABI 15; added a synthetic smoke-test corpus
> (test/corpus_smoke/, 10 files) and tests/smoke.rs. Upstream corpus: 117/117; smoke
> corpus: 0.00% error nodes under the cargo <5% gate. Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **fork.13:** real-world fixes in `grammar.js` and a new stateless `src/scanner.c` (node-types
> additive only: `variable_assignment.name` and `define_directive.name` also take computed names
> (`concatenation`, variable references, function calls); `archive.archive` also takes a
> variable reference; `substitution_reference.text` also takes an automatic-variable character;
> a makefile, conditional or `else` may hold a bare variable-reference line). Now parsed:
> computed variable and `define` names (`obj-$(CONFIG_X) += a.o`, `define $(2)_BUILD_CMDS`);
> nested `define`/`endef`, counted as make counts them; target-specific `export` / `override` /
> `private` assignments and `target::` forms; a last line without a newline; trailing blanks
> after directives; `$(var:=.o)`, `$(var:.c=)`, `$()`, `$(info )`, `$(name:)` (an empty part is
> a zero-width `word` / `text` node); `$(@:.o=.c)`; function names used as variables (`$(dir)`,
> `$(file)`); `${func ...}` calls; empty arguments after the first; `$$(cmd | filter)` shell
> substitutions inside function arguments and values (used only where `$$(name)` cannot be a
> variable reference); static pattern rules with order-only prerequisites; empty order-only
> lists; lists ending in a line continuation; comments continued by a backslash; punctuation
> in `ifeq` arguments and replacements (`ifeq ($(A):$(B),y:)`, `$(F:%=-Wl,%)`); glob brackets,
> `~`, escaped blanks and non-ASCII in words; `VPATH :=`; a `$` ending a line; directive names
> as targets (`include:`); undefined variables named by a shell command (`$(go list ./... | x)`).
> Clean files: local corpus 66.3% (6129/9245) → 99.91% (9237/9245); linux (top-level, scripts,
> kernel, drm, tools) + git + redis 409/559 → 559/559; buildroot + postgres + u-boot + glib
> 1947/2318 → 2318/2318.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.19 — checked against GNU make 4.4.1** (manual, `src/read.c`, `src/function.c`; make reads a
> makefile by running it, so its own test suite is the reference: of its 877 makefiles that make
> accepts, 761 → 811 parse clean). Local corpus 9,237 → 9,242 of 9,245 clean, 0 regressions, 1,737
> files with changed trees (the fixes below); seven rounds of fresh repos (34 projects, 11,209 files)
> until two rounds found nothing new. Parse table 2,850 → 2,905 states, lexer 262 → 276 states;
> real-code speed unchanged (instructions per corpus pass). node-types additive: `load_directive`;
> `:::=`, `&::`, `load`, `-load`; nested directive modifiers; computed `undefine` names;
> `substitution_reference.text` takes `|`. Fixes, as make reads them:
> 1. Function arguments split where make splits them: at most the function's own count (`$(if a,b,c,d)`
>    has the third argument `c,d`; `call`, `and`, `or` take any number), never at commas inside nested
>    parentheses; `\` before a comma or a parenthesis is text (`$(subst \,/,$(P))`, `$(strip \)`); an
>    empty argument is a zero-width `text`.
> 2. A function name needs a blank after it: `$(dir)`, `$(info)` are variables.
> 3. Automatic variables: `$|` is one, `$/` is not; `$$|`, `$$/` are an escaped dollar; only a single
>    character (with `D` or `F`) is one inside `$(...)`: `$(%-objs)`, `$(@x)` are other variables.
> 4. `$` before a line continuation joins the lines (`$\`, manual 3.1.1).
> 5. Rule lines without targets (`: a.o`, `&:`, ignored by make); `a b &:: c`.
> 6. `:::=`; computed `undefine` names; `export`, `unexport`, `override`, `private` in any order.
> 7. `load` / `-load` directives (upstream's "Missing features" list below predates this).
> 8. Names: negated glob brackets (`a.[!o]*`), a leading `!` (`$(!CONFIG_X)`), a backslash before any
>    character (`$(TOPDIR)\Make.defs`).
> 9. A recipe line holding only a prefix (tab + `@`): was an error, or took the next line as its command.
> 10. A conditional argument of punctuation only (`ifeq ($(X),:)`); `VPATH = :src`.
> Corrected expectations (arguments split as in 1 and 2): fork tests "Function names used as variable
> names", "Empty variable, empty argument, colon in a variable name", "Brace-delimited function calls",
> "Empty arguments after the first", "A line holding only a variable reference"; upstream tests "Export
> with nested functions", "Pattern rule with order-only prerequisites and eval", "Doctest recipe with
> continuation and $(call ...)". Cases: `test/corpus/fork15_xcheck.mk` (14). Known differences: custom
> `.RECIPEPREFIX` (40 of the 66 test-suite files left); a comma, `|`, `<` or `(` in a name (`.PHONY: a,
> b`, `, := ,`, `(%): %`): each pushes the lexer past 300 states, where `tree-sitter generate` turns
> compiler optimization off (7% more instructions per parse); `$(@F:a=b)` (`substitution_reference.text`
> would hold two nodes); braces in a replacement (`$(X:%=\in{%})`, +3% states); directive names as
> variable names (`export = 1`); recipe lines after a line that expands to a rule header or to nothing
> (`$(call rule,x)`); free text in a conditional branch make never reads (`ifneq (,)`).
> **fork.28: a comma in a list item** (targets, prerequisites, `include` file names, `export` lists):
> make splits these lists at blanks only, so `.PHONY: fluent-bit-image, fluent-bit-push` names
> `fluent-bit-image,` and `fluent-bit-push` (was an ERROR at each comma). The comma is a `word` inside
> a `concatenation` (`a,` → `(concatenation (word) (word))`, as `$(X)y` is one), added by the parser,
> not by the `word` token: the lexer stays at 276 states (below the 300 where optimization is turned
> off). Commas keep splitting function arguments and `ifeq` arguments; a comma in a variable name
> (`, := ,`) and `|`, `<`, `(` in names stay known differences. node-types: unchanged. Case
> `test/corpus/fork28.mk`. Parse states 2,905 → 2,921 (+0.6%). Local corpus (9,245 files) against
> fork.27: 9,242 → 9,244 clean, 0 regressions, 0 changed; the last file is a kernel Makefile whose
> `// SPDX...` lines make reads as rules with a `(c)` prerequisite. `tree-sitter fuzz` with seeds 1, 2
> and 3: 0 failures.

# tree-sitter-make
Tree-sitter-make is a Make parser intended to be used for syntax highlighting.

## Missing features
- [ ] Support to custom .RECIPEPREFIX
- [ ] Load directive

This parser uses GNUMakefile documentation as reference. Others makefile formats
might have features not implemented by this grammar. Feel free to open an issue
with a feature request or do a pull request to extend this grammar to support
other makefiles formats.

## Reference
* [GNU Make manual](https://www.gnu.org/software/make/manual/html_node/index.html)


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
