# tree-sitter-twig

> **Provenance (fork):** forked from <https://github.com/gbprod/tree-sitter-twig>
> (commit `0afd9a6`, 2026-05-13).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> added `tree-sitter.json` (required for ABI 15) and regenerated `parser.c` with
> tree-sitter-cli 0.25.10 (ABI 15); added a synthetic smoke-test corpus
> (`test/corpus_smoke/`) and `tests/smoke.rs`. Grammar changes: see fork.13.
> `queries/injections.scm` preserved verbatim from upstream up to fork.14 (it referenced
> `style_content`/`js_content`/`json_content` node types that do not exist in this
> grammar — upstream updated queries ahead of the grammar; see fork.19).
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
> - **fork.19: trees checked against Twig 3.31.1** (tokenize and parse, never render; the tags of other
>   extensions take free-form arguments, and a tag with a later `end<name>` has a Twig body). The check compares
>   every `{{ }}` / `{% %}` tag from its opening to the end of its closing delimiter, every `{# #}` comment and
>   every token inside the tags (start, end, and string / number / other), with byte positions. Local corpus
>   (760 `.twig` files, all valid): 100 → 760 identical. Seven rounds of fresh projects, 9,590 files: phpMyAdmin,
>   Matomo, Kimai, the Timber starter theme, Gin; PrestaShop, Craft CMS, wallabag, Contao, SonataAdminBundle,
>   OpenEMR; Drupal Webform, Grav Quark, Symfony UX, Sulu, Mautic, Pimcore; Akeneo, OroPlatform, Craft Commerce,
>   Radix, Flynt, KnpPaginatorBundle; Ibexa admin UI, Kunstmaan CMS, Shopsys, Drupal Commerce, Open Social, API
>   Platform; Part-DB, Zikula, FOSUserBundle, Drupal Bootstrap5, Grav Antimatter, SyliusShopBundle, Bolt themes;
>   EC-CUBE, OroCommerce, Pimcore demo, Mapbender, nystudio107 devMode. Every file Twig accepts is identical; the
>   last two rounds found nothing new. Parse table 583 → 637 states. Speed: +2-3% CPU (paired runs), from the
>   `content` nodes of item 1; the other changes leave it unchanged. node-types: additive (`parameter` may hold
>   any expression; tokens `xor`, `?.`). Corpus: `test/corpus/fork15-xcheck.txt` (9 cases).
>   1. Whitespace before a tag is text. The text token was one regex, `[^{]+|\{`: after whitespace the lexer
>      could still extend it with a `{`, so the whitespace went into the next `{%`, `{{` or `{#` token and the
>      tag started early. Two tokens now; whitespace between tags is a `content` node (Twig's TEXT). The 49
>      upstream corpus cases whose input starts with a blank line gain a leading `(content)` in their expected
>      tree (corrected in place; inputs unchanged). Other trees are unchanged on the local corpus.
>   2. In a double-quoted string, the space before `#{` was in the `#{` token (same cause, same fix).
>   3. An inline comment runs to the end of the line, as in Twig's lexer: a `}}` or `%}` after `#` on the same
>      line is part of the comment. Twig rejects the fork.13 case `{{ label # comment }}`; its input now closes
>      the tag on the next line.
>   4. Numbers with `_` and exponents without a sign (`1_000`, `1e3`).
>   5. `not in`, `is not`, `starts with`, `ends with`, `ignore missing` with any whitespace between the words.
>   6. `xor`; the elvis operator also written `? :`.
>   7. `same as` and `divisible by` take one argument without parentheses (`x is same as ''`), bound tighter
>      than a binary operator. With parentheses the tree is as before.
>   8. The null-safe `?.` along a dotted path (`item.city?.name`, `a?.b()`), Twig 3.23.
>   9. Macro parameters: a trailing comma, any constant default (`-1`, `none`), a variadic `...rest`.
>
>   `queries/injections.scm`: the rules for `style_content`, `js_content` and `json_content`, kinds this grammar
>   does not have, are removed (the query did not compile). Known limits: Twig 3.23+ syntax that no checked file
>   uses: `?.` after a call, a parenthesized expression or a subscript (`f()?.a`, 10% more parse states), `has
>   some` / `has every` with an arrow function (20% more), `a.(name)`, the `=` operator outside a tag's free-form
>   arguments (`{{ a = 1 }}`). Binary operators have no precedence levels (upstream design: `a * b + c` nests to
>   the right), and an operator after a test stays inside `test_expression` (upstream case "test and binary").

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
