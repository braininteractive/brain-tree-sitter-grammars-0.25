# tree-sitter-jinja

> **Provenance (fork):** forked from <https://github.com/cathaysia/tree-sitter-jinja>
> (commit `c213d3745ccdcaaa858869181c7b1bf9557a025f`, 2026-07-02).
> **Changes vs upstream:** Rust bindings of both crates modernized to the
> `tree-sitter-language` `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter`
> moved to a dev-dependency; both parsers regenerated with tree-sitter-cli
> 0.25.10 (ABI 15); added synthetic Flask/Django smoke-test corpora
> (`tree-sitter-jinja/test/corpus_smoke/`, 12 files;
> `tree-sitter-jinja_inline/test/corpus_smoke/`, 10 files) and `tests/smoke.rs`
> in each crate. Grammar changes: see fork.13. Upstream queries
> (`queries/highlights.scm`, `queries/injections.scm`) preserved verbatim.
> **Layout:** this is upstream's monorepo layout — two independent crates:
> `tree-sitter-jinja` (block grammar: `{% ... %}`, `{{ ... }}`, `{# ... #}`)
> exposing `tree_sitter_jinja::LANGUAGE`, and `tree-sitter-jinja-inline`
> (line-statement grammar: `# for ...`) exposing
> `tree_sitter_jinja_inline::LANGUAGE`.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves;
> retired if upstream ships equivalent fixes.
> **Upstream PR:** pending (link will be added here once opened); the fork.13 fixes are
> upstream candidates.
> **fork.13:** real-world fixes in the shared rules (`grammar.js`, `common/expression.js`,
> `common/literal.js`, both crates regenerated) and in `tree-sitter-jinja/grammar.js`;
> node-types additive only (`expression` may hold `binary_operator`, `builtin_test`,
> `ternary_expression`; `endblock_statement` an `identifier`; `import_from`,
> `import_statement`, `include_statement` an `expression`; `set_block_statement` an
> `identifier`). Now parsed: an operator or test after a subscript, attribute or call
> (`a[0] + 1`, `x['k'] | f`, `d.items() | list`, `x[0] is defined`); slices (`[:3]`,
> `[1:-1]`, `[::2]`); a conditional expression anywhere (`('a' if c else 'b')`,
> `f(a if b)`, chained ternaries); `*args` / `**kwargs`; trailing commas in calls;
> `{% endblock name %}`, `{% block x scoped %}`; `{% set a, b = 1, 2 %}`; `{% with a = 1,
> b = 2 %}`; `{% call(a, b) macros.render(x) %}`; float exponents (`1.5e3`); `_` as a name
> (`{% set _ = list.append(x) %}`; `_('text')` stays `inline_trans`); numeric attributes
> (`item.0.name`); any backslash escape in strings; `x is not in [...]`; expressions as
> `from` / `include` sources (`tplroot ~ "/map.jinja"`); an implicit tuple in `for ... in
> "a", "b"`; SaltStack's `{% import_yaml "x" as y %}` (an `import_statement`) and
> `{% load_yaml as x %}...{% endload %}` (a `set_block`). Corpus:
> `tree-sitter-jinja/test/corpus/fork_realworld.txt` (11 cases),
> `tree-sitter-jinja_inline/test/corpus/fork_realworld.txt` (1 case).
> **Real code (fork.13):** a local corpus of 2,330 `.j2`/`.jinja`/`.jinja2` files: 2,179 →
> 2,330 clean (93.5% → 100%), 0 regressions. Unbiased check: kolla-ansible, DebOps and three
> SaltStack formulas (1,180 files) 74.6% → 99.92% (100% of the valid files; one template has an
> unbalanced parenthesis); Kubespray, ceph-ansible, kolla, ansible-for-devops, two SaltStack
> formulas and a set of LLM chat templates (561 files) 90.4% → 100%.
> **Licence:** upstream's Apache-2.0, unchanged.

## Known gaps

The constructs listed here by the fork audit of 2026-07-16 (named `endblock`, `scoped`,
slices, dotted `call` targets, `*args` / `**kwargs`, chained ternaries) parse since fork.13.
Still not parsed: implicit string concatenation (`{{ 'a' 'b' }}`), and in `{% with %}` a
float with an exponent right before the next name without a comma (`with y = 2.5e3 z = 1`).

Covered and verified against realistic Flask/Django templates: template
inheritance (`extends`/`block`/`super()`), `include` (with
`ignore missing` / `with context` / template lists), `import` / `from ... import
... as`, macros with default arguments and `caller()`, `call` blocks, `filter`
blocks, `set` statements and `set ... endset` blocks, `for ... else` with
inline `if` filters, `recursive` loops and all `loop.*` attributes, full
`if/elif/else`, filters with arguments (`|truncate(80, true)`), tests
(`is defined`, `is divisibleby 3`, `is not none`, ...), `in` / `not in`, all
arithmetic/comparison/logic operators, `~` concatenation, dict/list/tuple
literals, `{# ... #}` and `##` comments, whitespace control (`{%-`, `-%}`,
`{%+`, `+%}`), `{% raw %}`, `{% trans %}` / `{% pluralize %}` (i18n),
`{% autoescape %}`, `{% do %}`, `namespace()`, and Jinja line statements
(via the separate `jinja_inline` grammar).

---

![PyPI - Version](https://img.shields.io/pypi/v/tree-sitter-jinja3?label=tree-sitter-jinja(pypi)&color=blue)
![PyPI - Version](https://img.shields.io/pypi/v/tree-sitter-jinja3_inline?label=tree-sitter-jinja3_inline(pypi)&color=blue)
![Crates.io Version](https://img.shields.io/crates/v/tree-sitter-jinja?label=tree-sitter-jinja(crates.io))
![Crates.io Version](https://img.shields.io/crates/v/tree-sitter-jinja_inline?label=tree-sitter-jinja_inline(crates.io))

[Jinja](https://jinja.palletsprojects.com/en/3.1.x/templates/) and [Jinja inline](https://jinja.palletsprojects.com/en/stable/templates/#line-statements) grammar for [tree-sitter](https://tree-sitter.github.io/).

> [!NOTE]
> inline statement starts with `# `.

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
