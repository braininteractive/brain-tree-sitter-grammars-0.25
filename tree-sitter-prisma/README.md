# tree-sitter-prisma-io (fork)

> **Provenance (fork):** forked from <https://github.com/victorhqc/tree-sitter-prisma>
> (commit `3556b2c`, 2025-10-02).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0, dev-dep pinned 0.25. NOTE: crate name is `tree-sitter-prisma-io` (upstream
> naming), import path `tree_sitter_prisma_io::LANGUAGE`; added a synthetic smoke-test
> corpus (test/corpus_smoke/, 10+ files) and tests/smoke.rs. Package name `tree-sitter-
> prisma-io` kept verbatim. Upstream corpus: 26/26; smoke corpus: 0.00% error nodes
> under the cargo <5% gate.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.13 (real-world clean rate):** grammar fixes (node-types additive): decimal, negative and exponent numbers (`@default(0.0)`, `@default(-1)`); `@@map` / `@@schema` block attributes in enums. Clean files: local corpus 94 → 100 of 100; prisma/prisma + dub + documenso + formbricks 597 → 618 of 733 (all 115 left are the new `// use prisma-8` / `prisma-next` contract dialect or its parser's fixtures, not the Prisma Schema Language); prisma-examples + cal.com 84 → 84 of 85 (the one left is a prisma-8 contract).
> **fork.15 (schema engine cross-check):** compared with `@prisma/prisma-schema-wasm` 6.19 (lint,
> datamodel and config: models, views, fields with type, list, optional, `@default`, `@id`, `@unique`,
> `@updatedAt` and native type, enums and values with their db names, composite types, datasources,
> generators) and 8.1 (lint, for the newest syntax). Fixes (node-types additive: new kind `object`): an
> empty `//` comment ran on into the next line and hid it (the field after it was lost); `/* ... */`
> comments (PSL `multi_line_comment`) are a `developer_comment`; object expressions (PSL
> `object_expression`, partial indexes: `@@unique([email], where: { deletedAt: null })`; members are
> `type_expression`). Three new corpus cases (`realworld.txt`). Parse table 223 → 239 states, speed
> unchanged (−2% to −9% CPU, noise). Agreement: local corpus 100/100 (0 changed trees); the engine's own
> test schemas and fourteen fresh projects (umami, hoppscotch, keystone, langfuse, trigger.dev, rallly,
> redwood, teable, ghostfolio, papermark, amplication, blitz, wasp, inbox-zero): 362 datamodels agree, 0
> differ; clean files 581 → 594 of 668, the rest are engine tests of invalid schemas (the engine rejects
> them too) and a template. Kept on purpose, though the engine's parser rejects them: single quotes,
> exponents, trailing commas in arguments, `type X = Y` aliases, several fields on one line, `model A {}`
> on one line (the grammar does not read line ends).

# Tree Sitter Prisma

[![semantic-release](https://img.shields.io/badge/%20%20%F0%9F%93%A6%F0%9F%9A%80-semantic--release-e10079.svg)](https://github.com/semantic-release/semantic-release)

![](https://github.com/victorhqc/tree-sitter-prisma/workflows/Publish%20CI/badge.svg)

## Introduction

This is an **unofficial** Prisma language parsing. More information about the language and specs
can be found here:

- [vscode-prisma](https://github.com/prisma/vscode-prisma)
- [prisma2-schema-file](https://www.prisma.io/docs/concepts/components/prisma-schema)
- [prisma2-data-modeling](https://github.com/prisma/prisma2/blob/master/docs/data-modeling.md)

If you notice any bug or problem, please submit an issue or make a pull request. Any contribution
is welcomed and needed.

## Development

**Requirements:**

- Rust >= 1.84
- node >= 22

All the parsing logic is specified in `grammar.js` at the root level. To see if the changes made to
it are working, run the tests and compare the results.

```sh
npm test
```

A playground is also available to test the parser (though it needs Docker to run)

```sh
npm start
```

More information about how to write or use the tree parser can be found here:
[http://tree-sitter.github.io/tree-sitter/](http://tree-sitter.github.io/tree-sitter/)

Many parts of the code were scavenged from these repositories:

- [tree-sitter-javascript](https://github.com/tree-sitter/tree-sitter-javascript)
- [tree-sitter-typescript](https://github.com/tree-sitter/tree-sitter-typescript)

I'm grateful to the authors and contributors of those repositories, without them this parser would
be a lot times worse. Thank you for having such a good documentation and code.

## Neovim Usage

For neovim users, [`nvim-treesitter`](https://github.com/nvim-treesitter/nvim-treesitter)
is needed, please make sure it is installed.

A typical installation using [`vim-plug`](https://github.com/junegunn/vim-plug) would be like following

```lua
call plug#begin()

" ... Any other plugins

Plug 'nvim-treesitter/nvim-treesitter', {'do': ':TSUpdate'}

call plug#end()

lua <<EOF
require'nvim-treesitter.configs'.setup {
  ensure_installed = { "prisma" }, -- You can add other languages too
  sync_install = false,
  auto_install = true,
  highlight = {
    enable = true,
  },
}
EOF
```

And don't forget to run the following in nvim

```
:TSInstall
```


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
