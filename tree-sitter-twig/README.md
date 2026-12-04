# tree-sitter-twig

> **Provenance (fork):** forked from <https://github.com/gbprod/tree-sitter-twig>
> (commit `0afd9a6`, 2026-05-13).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> added `tree-sitter.json` (required for ABI 15) and regenerated `parser.c` with
> tree-sitter-cli 0.25.10 (ABI 15); added a synthetic smoke-test corpus
> (`test/corpus_smoke/`) and `tests/smoke.rs`. Grammar changes: see fork.13.
> `queries/injections.scm` preserved verbatim from upstream (note: it references
> `style_content`/`js_content`/`json_content` node types that do not exist in this
> grammar yet — upstream updated queries ahead of the grammar).
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **Upstream PR:** pending (link will be added here once opened); the fork.13 fixes are upstream
> candidates.
> **fork.13:** real-world fixes in `grammar.js` and a new external scanner `src/scanner.c`
> (node-types additive only: new kinds `member_expression` and `inline_comment`; `hash_value`
> may hold `arrow_function`, `for_statement` a `conditional`). Now parsed: member access, method
> calls and subscripts after a call, a parenthesized expression, a literal or a filter
> (`a.b().c`, `(x ?? y)[0:1]`, `{a: 1}[key]`, `attrs|without('id').addClass('x')`), and
> subscripts anywhere in a path (`a['k'].b[0]`, `items.0`); trailing commas in arrays, arguments
> and filter arguments; named arguments with `:` (`f(name: v)`); the spread operator `...`;
> arrow functions as call arguments and hash values; `===` / `!==`; the `for ... if` loop filter
> of Twig 1/2; `{% from 'x' import a as b, c %}`; `true` / `false` / `null` / `none` as hash keys;
> free-form custom tag arguments (`{% paginate q as info, items %}`, `package='x'`,
> `as key => value`); `\'` and any `\x` escape in strings, a lone `#` in a double-quoted string;
> names with any non-ASCII character (Twig reads bytes); `{% verbatim %}` / `{% raw %}` bodies as
> text; inline comments `# ...` inside `{{ }}` / `{% %}` (Twig 3.15). The ternary now binds below
> every binary operator (`a ? b ?? c : d`), and `a|f.b` is `(a|f).b` as Twig reads it (trees of
> such expressions changed). Corpus: `test/corpus/fork_realworld.txt` (10 cases).
> **Real code (fork.13):** a local corpus of 762 `.twig` files: 502 → 762 clean (65.9% → 100%),
> 0 regressions. Unbiased check on repositories absent from it: symfony/demo, Drupal core
> templates, EasyAdminBundle and Sylius (2,562 files) 88.5% → 99.96% (the last file's construct,
> a non-ASCII hash key, was fixed afterwards); Symfony, Shopware, Grav admin
> and Bolt (2,279 files) 1,493 → 1,681 clean, 100% of the valid files (the rest: 594 Shopware
> administration Vue templates — `{{ $t('…') }}`, `||`, not Twig — and 4 fixtures of broken
> templates).
> **Licence:** upstream's WTFPL, unchanged (kept in `LICENCE`).

[Twig](https://twig.symfony.com/) grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

[![Build/test](https://github.com/gbprod/tree-sitter-twig/actions/workflows/ci.yml/badge.svg)](https://github.com/gbprod/tree-sitter-twig/actions/workflows/ci.yml)

## Installation

### Neovim

Grammar is available with [`nvim-treesitter`](https://github.com/nvim-treesitter/nvim-treesitter).

```vim
:TSInstall twig
```

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
