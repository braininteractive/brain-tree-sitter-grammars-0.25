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
> - **fork.20: trees checked against the Liquid gem 5.14** (`Liquid::Template.parse` in strict mode, never rendered; the
>   tags of other platforms registered per file). The check compares every `{{ }}` / `{% %}` tag, every comment and every
>   token inside the tags, with byte positions. Local corpus (68 files, 62 the gem accepts): 50 → 62 identical; the 6
>   others (`||`, `assign x = a or b`: Ruby Liquid's lax mode, LiquidJS) parse clean. 26 rounds of fresh projects, 10,219
>   files (Shopify themes from Timber to Horizon and the reference theme, third-party themes and starters, app extensions,
>   email notifications; Jekyll themes and sites, Jekyll plugins; 11ty sites; LiquidJS, python-liquid, Liqp, liquid-rust,
>   Go, PHP, Fluid, OrchardCore, Solid; NSwag and other code generators; FHIR-Converter, platformOS, TRMNL): the last
>   three rounds found no new class. Parse table 1,320 → 1,000 states. Speed (paired CPU, new/old): local corpus 0.88,
>   Dawn, Horizon and chirpy 0.31. Corpus: `test/corpus/fork20-xcheck.txt` (30 cases).
>   1. Whitespace is never text that starts a token: a text run starts with a character that is not whitespace, and a
>      `{` that opens no tag is a token of its own. Before, whitespace before a tag went into its `{%` / `{{` token
>      (the tag started at the whitespace), and whitespace that could start a text token was also an extra, so an
>      incremental reparse could keep as an extra what a fresh parse made `template_content` (`tree-sitter fuzz`).
>      Whitespace between tags and at the end of the input is no `template_content` (as in tree-sitter-html); 25 upstream
>      cases whose input ends in whitespace lose their last `(template_content)` (corrected in place, inputs unchanged).
>      A text run is one `template_content` (`prec.right`; the upstream GLR conflict split long runs and took 11 s on
>      100,000 `{`).
>   2. The bodies of `{% schema %}`, `{% javascript %}` and `{% stylesheet %}` are raw `json_content`, `js_content`,
>      `stylesheet_content`, read by the scanner up to `{% end<name> %}`: Shopify's docs say Liquid is not rendered in
>      them, and the gem reads them raw. Liquid inside schema JSON strings (`visible_if`) is no longer parsed; an editor
>      that wants it can inject Liquid into those strings. Upstream cases corrected in place for this: "Javascript",
>      "Schema with Liquid Expression", "Schema with Liquid Statement", "Stylesheet with Liquid" (paired.txt) and
>      "Large Combined Section" (liquid.txt).
>   3. Names: a leading `_`; a `-` only before a name character (`{%- endif-%}`); a property after a dot may start with a
>      digit (`PID.17`); a lookup may start with brackets (`[name]`, no receiver, as the gem reads it); assign and
>      capture names may be lookups or quoted. Values: a range anywhere (`assign r = (1..n)`), `<>`, LiquidJS's `not`.
>   4. Blocks as the gem reads them: `elsif` / `else` in any order and number, several `else` in a `case` (each is
>      rendered when no earlier `when` matched), comments before the first `when`; Liquid ignores what follows `else`
>      (`{% else if x %}`), an end tag's name (`{%- endfor- %}`) or `comment`. End tags are shared hidden rules.
>   5. `{% liquid %}`: one line or the last statement on the `%}` line; comments and `comment` blocks inside its blocks;
>      `for` / `tablerow` parameters end at the line.
>   6. `render` / `include`: `with` / `for` / `as` with arguments, commas optional, a trailing comma; Jekyll's unquoted
>      paths in pieces (`a/{{ b }}.html`), `key=value` with `\"`, `{% link %}` and `{% post_url %}` (`link_statement`);
>      `{% layout settings.x %}`. Tags of other platforms: values and `key: value` / `key=value` arguments, dotted keys,
>      lists (`items: ['a']`), `@` words; LiquidDoc's `@prompt`, `[name]` parameters, annotations only at a line start.
>
>   node-types: the three changes main approved (the raw bodies of item 2; `case_statement.alternative` multiple;
>   `access.receiver` optional), the rest additive (`link_statement`, `unary_predicate`, `array`,
>   `doc_prompt_annotation`). Known limits (test suites or one file each): `case` on a literal, `when` after `else`,
>   string range bounds, text glued to a string in jekyll-assets (`'{{ x }}'.svg`), platformOS filters after a tag's
>   arguments; front matter stays YAML (11ty `permalink: {{ … }}`); text the gem's regex-read tags skip (`when 'a':`,
>   `render 'x' with { k: v }`) is an error.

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
