# tree-sitter-requirements (fork)

> **Provenance (fork):** forked from <https://github.com/ObserverOfTime/tree-sitter-requirements>
> (commit `2c3bb291f497258ba417d052faa14a2dfee6d401`, 2026-04-30).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0. Covers pins, extras, env markers, VCS/URL refs, hashes, -r/-c includes; added
> a synthetic smoke-test corpus (test/corpus_smoke/, 10 files) and tests/smoke.rs.
> Upstream corpus: 10/10; smoke corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **fork.13 (real-world clean rate):** local corpus of 1,171 `requirements*.txt`/`constraints.txt`
> files: **56.96% → 99.23% clean** (0 regressions against the fork.12 grammar); the 9 remaining
> files are not pip requirements (reStructuredText docs named `constraints.txt`, cookiecutter
> templates, a C++ package list), i.e. 100% of the valid files parse cleanly. Fixed: the last
> line may end without a newline (368 files); an inline comment after an environment marker
> (`; python_version < "3.8"  # why`) and spaces before the `,` of a version list (both now
> decided by the GLR parser instead of a precedence that guessed wrong); legacy marker names
> (`sys.platform`, `os.name`, `platform.machine`, ...) and PEP 751's `extras` /
> `dependency_groups`; a string on the left of a marker comparison (`"3.8" <= python_version`);
> an index URL given through an environment variable (`--index-url ${PIP_INDEX_URL}`).
> node-types.json: new tokens only.
> **fork.15 (reference cross-check):** compared with pip's requirements-file parser (pip 25.3:
> preprocessing, options, requirement lines) on the local corpus: 1592 → 1598 of the 1599 files pip
> reads agree (the last is a cget file). Fixes: environment markers after a URL or path line
> (`https://x/a.whl ; python_version < "3.9"`, `./pkg ; sys_platform == "win32"`), and `; ` ends a
> URL. 1 case in `test/corpus/fork.txt`. Parse states 240 → 243 (one declared conflict);
> node-types.json additive (`file` may hold `marker_spec`). Real code (local corpus, 1611 files):
> files with errors 15 → 9, none of them a pip file (Django reST pages, Jinja templates, a cget
> list); 0 regressions, 0 changed trees.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.



## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
