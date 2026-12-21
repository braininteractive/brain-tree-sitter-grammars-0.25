<!-- ────────────────────────────────────────────────────────────────── -->
<!-- FORK PROVENANCE                                                      -->
<!-- ────────────────────────────────────────────────────────────────── -->

> ## Fork provenance
>
> This is a **fork** of [`tris203/tree-sitter-razor`](https://github.com/tris203/tree-sitter-razor).
>
> - **Upstream:** https://github.com/tris203/tree-sitter-razor
> - **Forked commit:** `900f53dc6cc592f6e616adc2f732cb0f66fc9147` (2026-06-11)
> - **tree-sitter CLI:** 0.25.10 — regenerated at **ABI/LANGUAGE_VERSION 15**
> - **Upstream PR:** pending
>
> ### Why this fork exists — the fix
>
> Upstream errored on **bare top-level plain text**. A `.razor` file whose body
> is just prose — e.g. the default Blazor `Home.razor`/`Index.razor` line
> `Welcome to your new app.` — produced a top-level `(ERROR)` node, because the
> document rule (`compilation_unit`) only accepted Razor `_node`s and `@code`
> blocks at the top level, never free-standing text. Plain prose was valid only
> *inside* an HTML element. This broke a large share of real Blazor pages.
>
> **Change (surgical, one rule):** the top-level content repeat now also accepts
> plain text, aliased to a visible `text` node — mirroring how the grammar
> already handles interleaved text *inside* elements:
>
> ```js
> // compilation_unit, top-level content:
> //   before: repeat(choice($._node, $.razor_block))
> //   after:  repeat(choice($._node, $.razor_block, alias($._html_text, $.text)))
> ```
>
> The reused `_html_text` token excludes `<`, `>`, `&` and `@`, so `@`-transitions
> (Razor code), HTML tags and directives are unaffected — text can only start
> where none of those can.
>
> ### Validation
>
> - Upstream `tree-sitter test` still passes **100%** (82/82 — 79 original + 3
>   added for the top-level-text fix).
> - Repro `Welcome to your new app.` → **0 errors** (parses as `(compilation_unit (text))`).
> - Real corpus, [`dotnet/blazor-samples`](https://github.com/dotnet/blazor-samples)
>   (3058 `.razor` files): files containing an `ERROR` node dropped **428 → 362**
>   (66 files fixed), files with any error/missing node **652 → 588**, with
>   **0 newly-broken files** (verified by set-diffing the before/after error lists).
>
> ### fork.13 — real-world fixes
>
> Fixes in `grammar.js` and `src/scanner.c`, with `test/corpus/fork_realworld.txt`
> (10 synthetic cases). The limitation fork.1 left (implicit expressions parsed as
> any C# expression) is fixed:
>
> - **Implicit expressions** are what Razor reads: a name, then `.name`, `(...)`,
>   `[...]`, `?.name`, `?[...]` touching what precedes them (the `.` and `?` are
>   scanner tokens taken only before a name or a bracket), `await` and generic calls
>   (`@Method<int>()`). Whitespace and operators end them: `@count items`, `@price%`,
>   `@name <br>`, `@name.` and `Hello @name?` are an expression then text. In an
>   attribute value a `.` joins only on the way to a call or subscript
>   (`href="@Url.Action("x")"`), so `src="@item.Url"` keeps `.Url` as text, as the
>   upstream corpus expects. `@(name)` stays an implicit expression in parentheses
>   (as upstream parses it).
> - **HTML**: `<!DOCTYPE>` (new kind `doctype`), a leading byte-order mark, void
>   elements (`<br>`, `<img ...>`, `<input ...></input>`), `<script>` / `<style>` text
>   with Razor transitions (`@@media`), single-quoted and unquoted attribute values,
>   wider attribute and tag names (`asp-route-id`, `x-on:click.prevent`,
>   `<Grid.Column>`, `<A_B>`), `id = "x"`, `&` entities, `(`, `"`, `>`, `<` and `@`+digit
>   in text (`redoc@2.5.4`), `//` in attribute values (scanner-lexed).
> - **Razor**: directives after markup and code (`@inject`, `@using X;`); `@page`
>   without a route; `@model (string A, int B)`; `@namespace X`; `@rendermode
>   RenderMode.InteractiveServer` / `@(...)`; `@addTagHelper A.B.C, Asm`; razor comments
>   inside elements and blocks (`razor_comment` is no longer an extra — as one it broke
>   any element holding it — and `//` inside a comment no longer swallows `*@`);
>   `@{ }` inside elements and sections; markup text in `@section`; `@@` before a
>   transition; `#pragma` / `#nullable` / `#region` in `@code { }`; `@if (x) stmt;` in code;
>   switch labels that fall through; explicit expressions, `@if`, `@Render(x)` and
>   `@(...)` tuples among attributes; `@bind-Value`, `@rendermode=`, `:event` / `:format`
>   / `:get` / `:set` / `:after`; unquoted and single-quoted directive attribute values
>   (`@onclick=Toggle`, `@ref=@x`, `@onclick='() => Go()'`, `@onclick="@(() => Go())"`);
>   templated delegates in C# (`RenderFragment f = @<li>@x</li>;`, new kind
>   `razor_template`, a `non_lvalue_expression`); C# verbatim identifiers
>   (`new { @class = "x" }`, `in @Model`).
> - **node-types**: additive except one item — `razor_page_directive`'s child is no
>   longer required (`@page` alone). New kinds `doctype`, `razor_template`; `.cshtml`
>   added to `tree-sitter.json` file types.
>
> **Real code (fork.13):** a local corpus of 578 `.razor`/`.cshtml` files: 256 → 577 clean
> (44.3% → 99.83%), 0 regressions; the last file uses `@code` as a variable name in an MVC
> view. Unbiased check: dotnet/aspnetcore (Components, MVC, project templates), MudBlazor
> and eShop (3,534 files) 68.1% → 99.09% (99.63% of the valid files, 19 UTF-16 files
> excluded); nopCommerce, Radzen Blazor and Orchard Core (4,560 files) 54.4% → 99.76%.
>
> ### fork.28 — `@code` as a name
>
> `@code` is a directive only in components, and only before `{`; in an MVC view it is an
> implicit expression (`var code = ...;` then `<h1>Error @code</h1>`, the file fork.13 left).
> A new external token `_razor_code_name` (`src/scanner.c`) reads `code` right after `@` when
> no `{` follows (blanks skipped) and is an `identifier`; before `{` the grammar's own lexer
> keeps the `@code { }` keyword. `@functions` stays a directive (it is one in both file kinds).
> node-types: unchanged. Case `test/corpus/fork_realworld.txt` "@code as a name ...". Parse
> states 25,790 → 25,790. Local corpus (578 files) against fork.27: 577 → 578 clean,
> 0 regressions, 0 changed; AddressSanitizer: 0 findings. `tree-sitter fuzz` with seeds 1, 2
> and 3: one failure, which fork.27 has too ("Code Block with HTML", seed 9: an incremental
> reparse reads `var inCSharp = true;` in `@{ }` as a local declaration, not a field).
>
> ### Packaging changes
>
> - Modern `tree-sitter-language` `LanguageFn` Rust binding (already present
>   upstream; kept), external `scanner.c` still compiled by `build.rs`.
> - `tree-sitter` is a **dev-dependency only**.
> - Added `test/corpus_smoke/` (12 real-shaped `.razor` pages, all 0 errors) and
>   `tests/smoke.rs` (per-file error ratio < 5% + expected node kinds present).
> - Grammar rules: see fork.13 above.
>
> ### Maintenance & support
>
> Provided **as-is**, with **no support** and **no SLA**. The fork authors are
> **not responsible for maintenance**. **PRs welcome**, but response is not
> guaranteed. Rebase policy: grammar diff since fork.13, rebased onto upstream
> when it moves; retired if upstream ships equivalent fixes.
>
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

<!-- ────────────────────────────────────────────────────────────────── -->

# tree-sitter-razor

[![CI][ci]](https://github.com/tris203/tree-sitter-razor/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)

<!-- NOTE: uncomment these if you're publishing packages: -->
<!-- [![npm][npm]](https://www.npmjs.com/package/tree-sitter-razor) -->
<!-- [![crates][crates]](https://crates.io/crates/tree-sitter-razor) -->
<!-- [![pypi][pypi]](https://pypi.org/project/tree-sitter-razor/) -->

A Tree-sitter parser for razor files.

## References

<!-- NOTE: add the grammar's references here -->

[Razor syntax reference for ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/mvc/views/razor?view=aspnetcore-9.0)

[ci]: https://img.shields.io/github/actions/workflow/status/tris203/tree-sitter-razor/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
