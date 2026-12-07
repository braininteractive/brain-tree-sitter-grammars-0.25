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
> (`queries/highlights.scm`, `queries/injections.scm`) preserved verbatim up to fork.14 (see fork.19).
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
> - **fork.19: trees checked against Jinja 3.1.6.** The check parses only (`Environment.parse`, with the `do`,
>   `loopcontrols`, `i18n` and `debug` extensions). With positions, it compares every delimiter (`{%`, `%}`, `{{`,
>   `}}`, `{#`, `#}`, trim markers included), every token of Jinja's lexer inside a tag, every block from its
>   opening tag to its end tag, raw blocks, and the text around them. Local corpus (2,330 `.j2`/`.jinja`/`.jinja2`
>   files): 2,266 → 2,330 identical. Ten rounds of fresh projects, 4,799 files: Ansible roles, SaltStack formulas,
>   Sphinx and MkDocs themes, Flask and Django-Jinja web apps (Zulip, Warehouse, kitsune, CTFd, searxng, Frappe),
>   network, mail and cloud-init configs, dbt and SQLFluff macros, conda recipes, code generators, notebook
>   exporters and prompt templates. Every disagreement was fixed or explained, and the last two rounds (518 files)
>   found nothing new. Parse tables: block grammar 1,028 → 1,061 states, line-statement grammar 988 → 1,046; speed
>   unchanged (paired CPU time, within ±1%). Corpus: `tree-sitter-jinja/test/corpus/fork15-xcheck.txt` (11 cases),
>   `tree-sitter-jinja_inline/test/corpus/fork15-xcheck.txt` (1 case).
>   1. Block grammar: `##` and `# …` lines are text. Jinja's default Environment has no line comment or line
>      statement prefix, so `## Build stage` and `# for production use:` belong to the host file, and
>      `## {{ title }}` holds a `render_expression`. The `inline` kind and the `# raw` line form leave the block
>      grammar; tree-sitter-jinja_inline still parses line statements and `##` comments. The upstream test
>      `inline.txt` now expects `content`, and `queries/injections.scm` no longer injects `inline` (no rule is left).
>   2. Loop targets may be parenthesized tuples: `{% for (fn, title), changes in items %}`,
>      `{% for k, (a, b, _) in rows %}` (a `tuple_literal`).
>   3. `{% trans %}` takes a message context and `trimmed` / `notrimmed`: `{% trans "menu" trimmed count=n %}`
>      (highlighted like `recursive`).
>   4. `_()` takes keyword arguments: `_('Hello %(name)s', name=user.name)` (`arg` children after the message).
>   5. `{% autoescape off %}`: any expression (a `boolean_literal` stays a direct child).
>   6. Computed template names: `{% import "partials/" ~ lang ~ ".html" as l %}`,
>      `{% extends theme("layout.html") %}`.
>   7. Adjacent strings make one string: `_('a ' "b")` is a `concatenated_string`.
>   8. Unary `-` and `+` before a name or a call: `range(-n)`. A sign before a number stays in the `number_literal`.
>   9. `{% if x: %}`: Jinja skips a colon before the end of a tag. The closing delimiter (`%}`) includes it, which
>      costs no parse states (a separate optional `:` costs 24%).
>   node-types: tree-sitter-jinja_inline is additive (`concatenated_string`; `in_expression` + `tuple_literal`;
>   `inline_trans` + `arg`; `autoescape_statement` and `extends_statement` + `expression`; `trans_statement` +
>   `string_literal`; tokens `trimmed`, `notrimmed`). tree-sitter-jinja has the same additions, and loses the
>   `inline` kind and the tokens only `inline` used (`##`, `endif`, `endfor` and the other end keywords: the
>   `end…_statement` nodes keep their kinds and ranges). Known limits: tags of other extensions (`{% now %}`,
>   `{% csrf_token %}`, dbt's `{% materialization %}`) are errors, as in Jinja without them; `{% print %}`; bare
>   tuples (`{{ a, b }}`, `{% if a, b %}`, `x[1, 2]`); a test argument without parentheses (`x is match "a"`);
>   several aliases in one `from … import`; `x.1.2`.

## Known gaps

The constructs listed here by the fork audit of 2026-07-16 (named `endblock`, `scoped`,
slices, dotted `call` targets, `*args` / `**kwargs`, chained ternaries) parse since fork.13.
Implicit string concatenation (`{{ 'a' 'b' }}`) parses since fork.19. Still not parsed: in
`{% with %}`, a float with an exponent right before the next name without a comma (`with y = 2.5e3 z = 1`), and
the fork.19 known limits above.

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
