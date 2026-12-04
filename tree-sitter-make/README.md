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
