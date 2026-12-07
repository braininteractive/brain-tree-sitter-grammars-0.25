# Tree-Sitter-Blade 🌳

> **Provenance (fork):** forked from <https://github.com/EmranMR/tree-sitter-blade>
> (commit `5dbdcb0`, 2026-04-27).
> **Changes vs upstream:** `parser.c` regenerated with tree-sitter-cli 0.25.10
> (ABI 15); crate version set to `0.25.0` for the 0.25 fork line (upstream's Rust
> binding already uses the `tree-sitter-language` `LanguageFn` API and exposes
> `HIGHLIGHTS_QUERY` / `INJECTIONS_QUERY`, both kept as-is); external scanner
> (`src/scanner.c`) kept compiled; added a synthetic smoke-test corpus
> (`test/corpus_smoke/`) and `tests/smoke.rs`. The `queries/` directory is
> preserved verbatim but for `injections.scm` (fork.19: the script and style rules
> of tree-sitter-html, combined). Grammar changes: see fork.13 and fork.19.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves;
> retired if upstream ships equivalent fixes.
> **Upstream PR:** pending (link will be added here once opened); the fork.13 fixes are upstream
> candidates.
> **fork.13:** real-world fixes in `grammar.js` (mirrored in `main/grammar.ts`, the bundle's
> source) and `src/scanner.c`; node-types additive only (`start_tag` / `end_tag` may hold a
> `php_statement`, `attribute` a `conditional`, `conditional` an `attribute`). The scanner now
> tells `@name` sequences apart: an unknown `@name(...)` with no `@endname` ahead is a custom
> directive (`@icon('x')`, `@lang('k')`; the search stops after 8 same-name directives or 1 MiB,
> so it stays linear), the one-line `@push('stack', $html)` / `@prepend(...)` take no end,
> `@name` with no `(` that is no directive is text (`user@example.com`, `refs="menu@toggle"`,
> `refs="x@content"`), and `@click.prevent`, `@cancel` (no `@can`), `@error` are attribute
> names; before `@endif`, `@else`, `@break`... it closes an element opened inside the block
> (`<br>`, `@if($link) <a href="..."> @endif`), whose later `</a>` is an `erroneous_end_tag`.
> Also parsed: sections closed by `@stop` / `@overwrite` / `@append` / `@endSection`;
> `@section('x', 'a ' . (f() ? 'b' : ''))`; `@endPush`, `@endpushOnce` and other case
> variants of the stack directives (Blade resolves built-ins case-insensitively);
> conditionals, directives, elements and loops among a tag's attributes
> (`<option @if($s) selected @endif>`, `<div @yield('attrs')>`); dynamic tag names
> (`<{{ $tag }}>...</{{ $tag }}>`); echoes glued to attribute names and as unquoted values
> (`x-trap{{ $m }}="open"`, `:required={{ $r }}`); `<?php` without `?>` at the end of a file.
> Corpus: `test/corpus/fork-realworld.txt` (10 cases).
> **Real code (fork.13):** a local corpus of 375 `.blade.php` files: 150 → 374 clean
> (40.0% → 99.73%), 0 regressions; the last file holds invalid markup (`<div class=>`).
> Unbiased check: laravel/framework, Filament and Livewire views (539 files) 89.2% → 100%;
> Akaunting, Pterodactyl, Breeze, Jetstream and Bagisto (1,284 files) 73.0% → 99.53% (99.61% of
> the valid files; see the fork.13 report for the 5 interleaved-tag files left).
> **fork.19 (scanner state):** the open elements that do not fit in the 1024-byte serialized state
> are kept as a count above the serialized ones, instead of one placeholder tag each re-created on
> every deserialization (code shared with tree-sitter-html, quadratic in the nesting depth); each still
> behaves exactly as the placeholder did. 50,000 nested tags: 13.6 s → 0.70 s CPU (paired runs). Trees
> unchanged: the local corpus (375 files) parses identically, and so do synthetic files nested past the
> state (standard, custom, void and raw-text tags, directives, slots, mismatched and unclosed tags).
> Serialization format unchanged. New corpus case: `test/corpus/scanner_state.txt`.
> **fork.19: trees checked against Blade** (the `BladeCompiler` of Laravel 13, illuminate/view v13.45:
> each template is compiled and PHP's parser checks the result; nothing is rendered or run). The check
> compares, in document order, the directives Blade compiles (name and arguments), the echoes (kind and
> body), the `{{-- --}}` comments and the bodies of `@verbatim` and `@php` blocks. Local corpus (375
> files): 289 → 374 identical; the last file holds invalid markup (`<div class=>`). Twelve rounds of
> fresh projects, 12,532 files: Snipe-IT, Coolify, FreeScout, Backpack, Hyde, TALLStackUI; Voyager,
> UNIT3D, Invoice Ninja, Krayin, Leantime, Sage; Monica, Pixelfed, Laravel.io, Attendize, Orchid,
> Statamic; Filament, Bagisto, LibreNMS, Lychee, laravel/framework, Azuriom; Akaunting, WireUI,
> Jetstream, phpVMS, Wave; Livewire, maryUI, Lunar, a Laravel 4 starter site, OpenDominion, a course
> blog; Pelican, Pulse, Blade UI Kit, laravel-starter, Laravel Boilerplate, AsgardCMS; Scribe,
> spatie.be, ProcessMaker, Aimeos, InvoiceShelf, UnoPim; OGameX, Vito, Twill, Chatter, Sendportal;
> InfyOm Generator, laravel-forum, Laravel Livewire Tables, laravel-filemanager, Shopper, Log Viewer;
> Ticketit, LaraAdmin, LaRecipe, Zeus Sky, a shop example; Kanka, Unifiedtransform, Grocy, Polr,
> Chandler. Every file Blade accepts is identical but for the limits below; the last two rounds found
> nothing new. Parse table 7,352 → 5,333 states. Speed unchanged (1.00-1.01 of fork.14, paired
> runs). node-types: `verbatim` no longer holds nodes (its body is text, as Blade leaves it: the one
> breaking change); otherwise additive (`script_element`, `style_element` and `comment` may hold `php_statement`,
> `directive`, `parameter`, `comment` and `verbatim`; `end_tag` an `attribute`; `erroneous_end_tag` a
> `php_statement`; `attribute` a `loop`, `loop` an `attribute`; `section` a `once`; `stack` a
> `conditional`, `loop` or `verbatim`; tokens `{{{` and `}}}`). Corpus: `test/corpus/fork15-xcheck.txt`
> (38 cases); upstream test expectations unchanged.
>   1. `@verbatim ... @endverbatim` keeps its body as text (an echo or an unclosed `@if` inside it).
>   2. Blade compiles echoes, `{!! !!}`, `{{-- --}}`, `@php`, `@verbatim` and directives inside a
>      script or a style too: they are nodes between `raw_text` pieces (`@{{`, `v@{{`, `@@name` and
>      `user@name` stay text; block directives there are flat `directive` nodes).
>      `queries/injections.scm` injects the pieces of a script or a style as one document
>      (`injection.combined`).
>   3. An HTML comment holding Blade constructs is a `comment` with them as children. A CDATA section
>      is one too and runs to its `]]>` anywhere (tree-sitter-html does so in SVG and MathML): Blade
>      templates hold CDATA in feeds and sitemaps, which are XML.
>   4. Built-in directive names in any letter case (`@endIf`, `@endGuest`), as Blade resolves them;
>      package directives keep their exact names. A custom block whose name starts with a built-in one
>      (`@canBeImpersonated(...) ... @endCanBeImpersonated`). `@section(Config::get('x'))`.
>   5. A `{{-- --}}` comment ends at the first `--}}`. `@php (string) $a = f(); @endphp`: Blade takes
>      `@php` up to the next `@endphp` first, also when `(` follows it.
>   6. Among attributes and in attribute values: `@php ... @endphp`, `@guest` / `@auth` without a guard
>      (`<button @guest disabled @endguest>`), loops with echo-named attributes, custom directives;
>      whitespace before an echo in a value is value text; end tags with attributes (`</x-slot
>      name="x">`; browsers ignore them, as tree-sitter-html does).
>   7. `@once('id')` and `@once` in a section; any markup or Blade in `@persist`; `@break` /
>      `@continue` after text, after `@default` and in an `@if` inside a loop; `@isset` / `@can` closed
>      by `@endif`; conditionals and loops in `@push`; `{{{ }}}` echoes; `<?php` code holding `<` or a
>      quoted `?>`.
>   8. Elements left open at the end of a file end with it (a `header` partial whose `footer` closes
>      them). An element whose tag name is an echo (`<{{ $tag }}>`) without its end tag ends with the
>      enclosing element, block or file; an echo-named end tag with no such element open is an
>      `erroneous_end_tag`.
>   9. As in HTML: a `<` that starts no tag is text; bogus comments (`<!x>`, `</ 3>`); a stray quote in
>      an attribute name; tag names with `_`. A package directive name without arguments is text
>      (`@import "x";`).
>   Limits (Blade accepts these; the trees differ): start tags or blocks interleaved across `@if` /
>   `@else` branches; `@switch` among attributes; an argument-less directive followed by `(...)`
>   (`@else ({{ $a }})`: Blade takes the parentheses as its arguments); parentheses inside strings in
>   directive arguments; an echo inside a directive's arguments or a directive inside an echo
>   (`@stack('tab_{{ $key }}')`: Blade compiles both, the grammar keeps the PHP whole); a built-in name
>   right after a letter (`user@guest.com`) is still a directive; templates of other languages are
>   read as HTML (a shell script's `<<EOF` starts a tag).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

---

### ⚠️v0.12.0 Upgrade Guide ✨

- The grammar has been pretty much rewritten from the ground up.
  _tree-sitter-blade_ now inherits `html` and takes control of the `html` tree
  structure as well
- The grammar is way more semantic, leaner and much faster, like lightening fast
  (10x) thanks to the drastically improved performance
- Please read the `v0.12.0`
  [Release Note for the Upgrade Guide](https://github.com/EmranMR/tree-sitter-blade/releases/tag/v0.12.0),
  if you have any questions, feel free to start a discussion or raise an issue

## Introduction (feel free to skip)

This project aims to write the tree-sitter grammar for
[Laravel Blade](https://laravel.com/docs/10.x/blade#main-content).

This grammar can be used in any editor or service that support
[Tree-Sitter](https://github.com/tree-sitter/tree-sitter). Such as, but not
limited to:

- **_Neovim_**
- **_Zed_**
- **_Nova_**

<img src="https://raw.githubusercontent.com/EmranMR/Laravel-Nova-Extension/main/Images/screenshot.png" width="60%" style="border-radius: 2%" alt="php injection" title="php injection" />

## Common Editors Set Up 💻

### <img src="https://github.com/EmranMR/Laravel-Nova-Extension/blob/main/Laravel.novaextension/extension.png?raw=true" width="30px" style="position: relative; right:5px; top:10px" alt="alt text" title="Nova" /> Nova

Simply install the
[Laravel Suite Extension](https://extensions.panic.com/extensions/emran-mr/emran-mr.laravel/)
from the Extension Library. That includes:

1. Language Injections
2. Autocompletion
3. Folding
4. Syntax Highlighting
5. Auto Indentation

### <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Neovim-mark.svg/500px-Neovim-mark.svg.png" width="25px" style="position: relative; right:5px; top:10px " alt="alt text" title="Neovim" />eoVim

Simply use the [nvim-treesitter](https://github.com/nvim-treesitter/nvim-treesitter) plugin and install the `blade` grammar.

### <img src="https://upload.wikimedia.org/wikipedia/commons/1/16/Zed_Editor_Logo.png" width="30px" style="position: relative; right:5px; top:10px" alt="alt text" title="Zed" /> Zed

Simply
[download the extension](https://github.com/bajrangCoder/zed-laravel-blade) from
zed Extension marketplace

## Queries

> [!NOTE]
> Your editor or service might use a different **_capture group_** name or
> **_predicates_** than the queries in the `queries/` folder. Consequently, you
> will need to find out how to approach queries or where they are stored and
> used in your editor's documentation. For example **_Nova_** does not use
> anything in this folder and uses its own `Queries` folder instead.

Here's an example of all the various languages that are injected:

<img src="https://github.com/EmranMR/Laravel-Nova-Extension/blob/main/Images/Envoy%20Injection.png?raw=true" width="60%" style="border-radius: 2%" alt="php injection" title="php injection" />

And here's an example of folding in action:

<img src="https://raw.githubusercontent.com/EmranMR/Laravel-Nova-Extension/main/Images/folding.gif" width="60%" style="border-radius: 2%" alt="php injection" title="php injection" />

## Issues

If something does not look right please raise an
[issue](https://github.com/EmranMR/tree-sitter-blade/issues) with a detailed
examples of what you are trying to achieve. Add any of the following if
necessary:

- Code Excerpts (allows me to test)
- Photo of the issue
- Parse Tree (if inspectable by your editor)

If you need help with anything else or would like to share tips and tricks for
your fellow devs, feel free to use the
[discussion tab](https://github.com/EmranMR/tree-sitter-blade/discussions) and
create a discussion!

## 👥 Contributing

See the [contribution](/CONTRIBUTING.md) guidelines for more details, as well as
in depth info about the `grammar` itself.

## Anyone said coffee? ☕

<a href="https://www.buymeacoffee.com/bw8dwqpbd2w" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/default-orange.png" alt="Buy Me A Coffee" height="41" width="174"></a>

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
