# tree-sitter-angular (fork)

> **Provenance (fork):** forked from <https://github.com/dlvandenberg/tree-sitter-angular>
> (commit `38a8014ed5452cd6b7cf1399c00177a1f5374256`, 2026-05-15).
> **Changes vs upstream:** legacy language() binding rewritten to LanguageFn; version
> aligned to 0.25.0. Covers interpolation, property/event/two-way bindings, structural
> directives, and the Angular 17+ control-flow blocks (@if/@for/@switch/@defer/@let);
> added a synthetic smoke-test corpus (test/corpus_smoke/, 10 files) and tests/smoke.rs.
> Upstream corpus: 146/146; smoke corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25-line release.
> **fork.13:** symbol hygiene: the tag table `TAG_TYPES_BY_TAG_NAME` (`src/tag.h`) is now `static`, so
> only `tree_sitter_angular` and `tree_sitter_angular_external_scanner_*` are exported. `build.rs`
> re-runs when `src/tag.h` changes; `LICENSE` is now in the packaged files. No tree changes:
> `parser.c`, `grammar.json` and `node-types.json` are byte-identical.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

<h1 align="center"> ✨ Tree Sitter Grammar for Angular ✨ </h1>

<h4 align="center">
    <img alt="GitHub Workflow Status (with event)" src="https://img.shields.io/github/actions/workflow/status/dlvandenberg/tree-sitter-angular/ci.yml">
    <img alt="Angular" src="https://img.shields.io/badge/Angular-v21.0-AF21EA?logo=angular&logoColor=F51365">
    <img alt="Tree-sitter CLI version" src="https://img.shields.io/github/package-json/dependency-version/dlvandenberg/tree-sitter-angular/dev/tree-sitter-cli/main">
</h4>

## Specification

This parser is a complete rewrite of steelsojka's [tree-sitter-angular](https://github.com/steelsojka/tree-sitter-angular/tree/main).
This parser extends [tree-sitter-html](https://github.com/tree-sitter/tree-sitter-html) because the new _Control Flow_ syntax is not valid HTML code.

## Supported Features

- [x] Structural Directives
- [x] Property binding
- [x] Event binding
- [x] String interpolation
- [x] If-statements (v17)
- [x] For-statements (v17)
- [x] Switch-statements (v17)
- [x] Defer-statements (v17)
- [x] Let-expression (v18.1)
- [x] ICU message format
- [x] Untagged Template Literals (v19.2)
- [x] Exponentiation (`**`) and `in` operators (v20)
- [x] Binary assignment (`+=`, `*=`, etc) operators (v20.1)
- [x] Regular expressions (`/\d+/i`) (v21)
- [x] Sread syntax (`{ ...obj, prop: value }`, `[ ...arr, 1, 2 ]`) (v21.1)
- [x] Rest syntax (`func(...args)`) (v21.1)
- [x] Multiple switch-case statements (v21.1)
- [x] Arrow functions (`fn((a, b) => a + b)`) (v21.2)

## Requirements

- [Neovim](https://neovim.io/) v 0.11.x required (as it includes the filetype detection of Angular Templates)

## Filetype

Since neovim release 0.11.x, the filetype detection for Angular templates is included. It will detect Angular HTML templates, based on it's contents, and set the filetype to `htmlangular`.

### Older versions

If you are using an older version, you must set the filetype yourself.

E.g. mark the file as `htmlangular` if it matches the pattern `*.component.html`:

Create a `plugin` in `~/.config/nvim/plugin/angular.lua` with the following:

```lua
vim.filetype.add({
  pattern = {
    [".*%.component%.html"] = "htmlangular", -- Sets the filetype to `htmlangular` if it matches the pattern
  },
})
```

Next, create a `ftplugin` for `htmlangular` that does the following:

```vim
runtime! ftplugin/html.vim!
```

Or, in lua:

```lua
vim.cmd('runtime! ftplugin/html.vim!')
```

## LSP's or other plugins

You may need to include this new filetype (`htmlangular`) for other plugins, like [LSP](https://github.com/neovim/nvim-lspconfig/blob/master/doc/server_configurations.md#angularls) for example:

```lua
require('lspconfig').angularls.setup {
  filetypes = { 'typescript', 'html', 'typescriptreact', 'typescript.tsx', 'htmlangular' }
}
```

## Issues

If you experience any issues, please feel free to open an issue with the code that's causing problems.


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
