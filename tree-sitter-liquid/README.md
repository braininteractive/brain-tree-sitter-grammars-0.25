# tree-sitter-liquid #

> **Provenance (fork):** forked from <https://github.com/hankthetank27/tree-sitter-liquid>
> (commit `e45dbac`, 2026-04-02).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> added `tree-sitter.json` (required by tree-sitter-cli 0.25 to emit ABI 15);
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15);
> `bindings/rust/build.rs` now compiles `src/scanner.c` (the grammar has an external
> scanner, but upstream's Rust build script left it commented out, so the upstream
> Rust crate could not link); added a synthetic smoke-test corpus
> (`test/corpus_smoke/`) and `tests/smoke.rs`. No grammar-rule changes before fork.13.
> **Rebase policy:** binding diff plus the fork.13 grammar fix, rebased onto upstream when it moves; retired if
> upstream ships an equivalent 0.25 binding.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13:** grammar fix for quadratic memory and time. Inside an `else` / `elsif` / `when`
> block, the keyword that closes it (`{% endif %}`, `{% else %}`, ...) was also read as the name of
> a custom tag; that alternative parse never failed before the end of the input, so parse versions
> piled up: 500 if/else blocks (17 KB) took 393 MB, and the 50 MB bar input was killed. `grammar.js`
> now declares a reserved-word set `tag_name` (`else`, `elsif`, `when`, `endif`, `endunless`,
> `endfor`, `endcase`; the global set reserves nothing) and applies it to the custom tag name of
> `custom_unpaired_statement` (Liquid itself rejects these words as tag names): memory and time are
> linear again (50 MB in 2.3 s). `src/grammar.json` and `src/parser.c` regenerated (CLI 0.25.10);
> **`src/node-types.json` is byte-identical**: no node kind or field added, renamed or removed. A
> stray closing tag outside its block (e.g. `{% endif %}` alone) is now an ERROR instead of a
> custom tag; `{% endcomment %}` alone is unchanged. The scanner's keyword strings (`end`,
> `raw_tag`, `comment_tag`, `doc_tag`) are `static const` (were exported, writable globals).
> Regression tests in `tests/hardening.rs`. Upstream corpus: 92/92.
> **fork.13 (real templates):** clean parses 64/70 → 68/68 local `.liquid` files; `||`/`&&` (accepted by Ruby
> Liquid's default lax parser), `{% render block %}`, `a[var]`, space-separated `for` parameters and
> `offset: continue`, spaces around `=` in `include` parameters. `node-types.json` additive only.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.14 node-types completeness:** the external `error_sentinel` (valid only in error recovery, checked by the scanner) is hidden as `_error_sentinel`:
> it was a visible named symbol with no `node-types.json` entry. Only its name and visibility change
> in `parser.c` (same symbol id, same tables); node-types.json unchanged. Local corpus (68 files)
> against fork.13: 0 regressions, 0 changed trees. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).

[![Build/test](https://github.com/hankthetank27/tree-sitter-liquid/actions/workflows/ci.yml/badge.svg)](https://github.com/hankthetank27/tree-sitter-liquid/actions/workflows/ci.yml)
[![Lint](https://github.com/hankthetank27/tree-sitter-liquid/actions/workflows/lint.yml/badge.svg)](https://github.com/hankthetank27/tree-sitter-liquid/actions/workflows/lint.yml)

Liquid grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

### Usage in neovim with nvim-treesitter ###

tree-sitter-liquid is included in [nvim-treesitter](https://github.com/nvim-treesitter/nvim-treesitter) and will work out of the box with any files using the `.liquid` extension, injecting HTML over the template file. That being said, liquid also allows for templating in JavaScript, CSS, and SCSS files using the `.js.liquid` `.css.liquid` and `.scss.liquid` file extensions. Since in nvim-treesitter there is no way to distinguish and inject different languages depending on the extension, you can optionally add the following custom query and injections to your neovim configuration to add the correct highlighting for these additional file types.

``` lua
-- compatibility shim for breaking change on nightly/0.11
local opts = vim.fn.has "nvim-0.10" == 1 and { force = true, all = false } or true

-- custom query predicate for allowing injections based on file extension
require"vim.treesitter.query".add_directive("set-lang-by-filetype!", function (_, _, bufnr, pred, metadata)
    local function find_nth_dot_from_end(str, n)
        for i = #str, 1, -1 do
            if str:sub(i, i) == "." then
                n = n - 1
                if n <= 0 then
                    return i
                end
            end
        end
        return nil
    end
    local filename = vim.fn.expand("#"..bufnr..":t")
    local dots_in_extension = select(2, string.gsub(pred[2], "%.", "")) + 1
    local extension_index = find_nth_dot_from_end(filename, dots_in_extension)
    if not extension_index then
        return
    end
    if pred[2] == filename:sub(extension_index + 1) then
        metadata["injection.language"] = pred[3]
    end
end, opts)

local liquid_injections = [[
    ((template_content) @injection.content
     (#set-lang-by-filetype! "liquid" "html")
     (#set-lang-by-filetype! "js.liquid" "javascript")
     (#set-lang-by-filetype! "css.liquid" "css")
     (#set-lang-by-filetype! "scss.liquid" "scss")
     (#set! injection.combined))

    (javascript_statement
      (js_content) @injection.content
      (#set! injection.language "javascript")
      (#set! injection.combined))

    (schema_statement
      (json_content) @injection.content
      (#set! injection.language "json")
      (#set! injection.combined))

    (style_statement
      (style_content) @injection.content
      (#set! injection.language "css")
      (#set! injection.combined))

    ((front_matter) @injection.content
      (#set! injection.language "yaml")
      (#offset! @injection.content 1 0 -1 0)
      (#set! injection.include-children))

    ((comment) @injection.content
      (#set! injection.language "comment"))
]]

vim.treesitter.query.set("liquid", "injections", liquid_injections)

```
---

This repository was originally forked from Shopify's archived [tree-sitter-liquid](https://github.com/Shopify/tree-sitter-liquid.git) repository.


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
