# tree-sitter-typescript (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-typescript>
> (commit `75b3874edb2dc714fb1fd77a32013d0f8699989f`, 2025-01-30, upstream version 0.23.2).
> Regenerated with tree-sitter CLI 0.25.10 -> **ABI 15** (upstream: ABI 14) for both parsers
> (`typescript/`, `tsx/`); version aligned to 0.25.0. Upstream layout and Rust API are kept:
> `LANGUAGE_TYPESCRIPT`, `LANGUAGE_TSX`, `TYPESCRIPT_NODE_TYPES`, `TSX_NODE_TYPES`, `HIGHLIGHTS_QUERY`,
> `LOCALS_QUERY`, `TAGS_QUERY`.
>
> **Base grammar:** generated against this repository's `tree-sitter-javascript` fork (upstream
> tree-sitter-javascript `58404d8cf191d69f2674a8fd507bd5776f46cb11`, 0.25.0, plus that fork's changes),
> not npm's `tree-sitter-javascript@0.23.1`. To regenerate, run `NODE_PATH=../.. tree-sitter generate`
> (tree-sitter CLI 0.25.10) in `typescript/` and in `tsx/`: with no `node_modules/` here or above,
> `require('tree-sitter-javascript/grammar')` in `common/define-grammar.js` then resolves to this
> repository's `../tree-sitter-javascript/grammar.js`, and the output is the committed `src/` byte for
> byte (a `node_modules/tree-sitter-javascript` would take precedence over `NODE_PATH`). Upstream master
> does not generate against tree-sitter-javascript 0.25 at all (unresolved `using` conflict).
>
> **Changes vs upstream** (`common/define-grammar.js` unless noted). Both `node-types.json` files are
> additive-only against tree-sitter-typescript 0.23.2 (new kind `using_declaration`; `for_in_statement`
> field `kind` +`using`; `generic_type` field `name` +`member_expression`; `array_type` +`member_expression`;
> `export_statement` +`import_attribute`; anonymous kinds `defer`, `out`, `unique`):
> - Compatibility with the 0.25 JavaScript base:
>   - removed the TS-only `optional('using')` in `assignment_expression`; `using`/`await using`
>     declarations now parse as the base grammar's `using_declaration` (new kind, `declaration` subtype).
>   - Reserved words where tsc accepts any identifier name, via `reserved('properties', ...)` (no
>     node-types change): `@(super.decorate)` / `@(this.x)` (still an `identifier`, as the upstream
>     corpus expects), member names in types (`typeof a.default`, `import("m").default`,
>     `Lib.default`), the operand of `typeof` in types (`typeof var.bar`) and interface heritage names
>     (`interface A extends this.B {}`) -- the last two are type errors in tsc, not syntax errors.
>     The three literal `'?.'` tokens are now `alias($.optional_chain, '?.')` so `a?.default` parses
>     (tree output unchanged).
>   - `_module_export_name` (override): module export names may be reserved words in every specifier
>     form, including the `type` variants (`export { del as delete }`, `import { super as s } from "m"`,
>     `export { type as as if }`, `export { type if } from "m"`, `import { type if as b } from "m"`);
>     an import's local binding must still be a non-reserved identifier. `default` there stays an
>     `identifier` (`export { x as default }`, `export * as default from "m"`), as upstream parsed it.
>   - `_for_header` (override): `for (using x of xs)` / `for (await using x of xs)` -- `kind` is the
>     `using` token and `await` a plain token, so `kind` stays a single node.
> - TypeScript 4.7-5.9 gap fixes:
>   - `accessor` combined with `static` / `override` / `abstract` (`static accessor x = 1`).
>   - `export type * from "m"` and `export type * as ns from "m"` (5.0).
>   - `import defer * as ns from "m"` (5.9); `defer` stays usable as an identifier in default imports,
>     `import x = require()` and import aliases. Adds anonymous kind `defer`.
>   - Variance annotations `in` / `out` / `in out` on type parameters (4.7); `out` stays a valid type
>     parameter name. Adds anonymous kind `out`.
>   - Import types with suffixes: `import("m").Box<T>` (`generic_type` field `name` gains
>     `member_expression`), `import("m").T[]` (`array_type` gains child `member_expression`),
>     `import("m").T["k"]`.
>   - Tagged templates with type arguments: `` sql<Row>`...` ``, `` styled.div<Props>`...` `` (hidden
>     `_typed_template_call`, dynamic precedence keeps `f<T>(x)` a call and `(a < b) > c` a comparison;
>     `call_expression` fields unchanged).
>   - `unique` usable as an identifier (`i < unique.length`), via `_reserved_identifier`. Adds anonymous
>     kind `unique`.
>   - Real-code fixes (fork.13, no node-types change): `typeof import("m")` / `import("m").T` as type
>     arguments (`importOriginal<typeof import("m")>()`) and in parenthesized types -- two pairs moved
>     from `precedences` to `conflicts` so the type reading is not dropped; `abstract` as a property or
>     variable name (`abstract?: boolean`); parameters named like predefined types in function types
>     (`(string) => void`); `global { ... }` augmentation inside an ambient module (an
>     `ambient_declaration` without `declare`; `global` stays an identifier elsewhere); contextual
>     keywords as type-query names (`typeof type`, `typeof module.exports`, `typeof global.fetch`);
>     `as` as a variable name (`let as = ...`).
>   - Inherited from the JavaScript fork: auto-accessor member names, import attributes on
>     re-exports (and the `assert` spelling), reserved words as JSX attribute names (`<Fade in>`,
>     `class=`), bare `&` in JSX attribute strings, `using` as an identifier, malformed escapes in
>     tagged templates.
> - `common/scanner.h`: JSX text with a bare `&` (`Tom & Jerry`) is `jsx_text` (same change as the
>   JavaScript fork's scanner). Automatic semicolons: inserted before a line starting with `<` in a type
>   (type arguments never start on a new line in tsc), so consecutive generic call signatures parse
>   (`(): S` + `<U>(selector: ...) => U`); inserted before identifiers starting with `in` (`in_len`); not
>   inserted before a module specifier on the next line (`export { a }` + `from "./a"`). A NUL character
>   in a template literal is content. New helpers are `static`.
> - `queries/highlights.scm`: `defer` and `out` added to the keyword list.
> - Rust: `bindings/rust/build.rs` compiles both parsers and scanners as C11 (`.std("c11")`);
>   `Cargo.toml`: version 0.25.0, `links = "tree_sitter_typescript"`, `cc = "1.2"`, dev-dependency
>   `tree-sitter = "0.25"`, authors/licence/repository updated; doc example parses TS 5.x code.
>   Exported C symbols: `tree_sitter_typescript`, `tree_sitter_tsx` and their
>   `*_external_scanner_*` functions only.
>
> **Tests:** upstream corpus **112/112**, unmodified (+ 71 fork cases: 26 in `test/corpus/modern_syntax.txt`,
> one of them TSX, 10 in `realworld.txt`, 34 in `cross_check.txt`, 1 in `nul_character.txt` = 183/183; all but
> one typescript-only case also pass with the TSX parser). Smoke set `test/corpus_smoke/`:
> **30 synthetic TypeScript 5.9 files**: 15 TypeScript (13 `.ts`, 2 `.d.ts`; one file per recent
> release 4.9-5.9 plus everyday code) and 15 TSX (components, custom hooks, context + reducer,
> `forwardRef` / `useImperativeHandle`, generic and polymorphic components, controlled forms,
> `satisfies` on props and route/column configs, error-boundary classes, styled-components / cva,
> react-router, zustand, a Next.js app-router page, a portal modal, a vitest + testing-library test),
> **0 ERROR / 0 MISSING nodes**, enforced by `tests/smoke.rs` (at least 12 of each, matching parser per
> extension).
>
> **fork.13 (real code):** on a 50,000-file local `.ts` corpus, clean files went from 49,552 (99.10%;
> tree-sitter-typescript 0.23.2 from crates.io: 49,363) to **49,642 (99.28%)**; on 40,670 `.tsx` files from
> 40,598 (99.82%; crates.io: 40,469) to **40,648 (99.95%)**. The only files that parse cleanly with the
> crates.io release and not with this fork are 7 Babel fixtures that are invalid on purpose
> (`import A = this.A;`, `const if = {};`, `import { type as if } from "m"`). Excluding files that are not
> valid TypeScript (non-TS files named `.ts` 34, error-expecting / non-TS-plugin / JSX-in-`.ts` Babel
> fixtures 223 in `.ts`; error-expecting Babel fixtures 6, stray `}` in JSX text 2 and empty type
> parameter lists `<>` (TS1098) 8 in `.tsx`), **99.80% of valid `.ts` and 99.99% of valid `.tsx`
> files parse cleanly**: 101 `.ts` failures, 83 of them Babel parser edge-case fixtures, and 6 `.tsx`.
> Fresh downloads, not in the corpus: lodash, excalidraw, vscode (notebook, terminal, debug, git):
> **991/991 `.ts` and 350/350 `.tsx` clean** (crates.io release: 988 and 347); next.js
> (packages/next/src + 3 examples), MUI (mui-material), react: **2,203/2,203 `.ts` and 435/435 `.tsx`**
> (crates.io: 2,183 and 430; `typeof type` and `let as` found there were fixed).
>
> **fork.14 (real code):** full local corpus: `.ts` 69,144 → **69,190 clean** of 69,642, `.tsx` 40,646 →
> **40,648** of 40,668; 0 regressions and 0 changed trees against fork.13 (`common/define-grammar.js`,
> `common/scanner.h`, and the JavaScript fork's scanner fixes). Fixes: an anonymous
> `export default function (...): T;` signature (new kind `default_function_signature`, field
> `declaration` of `export_statement`); type arguments starting with a generic function type
> (`f<<T>(x: T) => T>()`: `'<'` is now also an external token, produced only when a type parameter list,
> a parameter list and `=>` follow the second `<`); `export { type }` / `export { type as x }`; `?` and
> `:` apart in mapped types (`[K in T]? : X`); escapes in template literal types (`` `\`${string}` ``,
> `escape_sequence` child); `keyof readonly T[]` (`readonly_type` child of `index_type_query`); static
> index signatures (`static [k: string]: T`); tuple member names that are type keywords
> (`[string: string, type?: number]`); `[string?]` in call type arguments; a member named `in` after a
> line break; `export` + line break + `default`; a bare `>` in JSX text. node-types additive only. Corpus
> cases `test/corpus/realworld.txt` (10). Fresh downloads, not in the corpus: vuejs/core, trpc, hexo,
> shadcn/ui, react-three-fiber, type-fest: **3,134/3,135 `.ts` and 4,356/4,356 `.tsx` clean** (fork.13:
> 3,101 `.ts`); the one left nests five type-argument lists with a comma inside a call
> (`f<A<B<C<D<x, y>>>>>()`), past the parser's limit on parallel stack versions.
>
> **fork.15 (cross-check against the reference parsers):** trees compared with the TypeScript compiler's
> AST (definitions and their nesting, imports, calls and callees, bindings, operators, statement kinds) on
> a sample of 30,000 `.ts` and 30,000 `.tsx` corpus files, validity also checked with @babel/parser, then
> six rounds of fresh projects until two rounds in a row found nothing new. Fixes
> (`common/define-grammar.js`, `common/scanner.h`): type arguments follow a left-hand-side expression only,
> as in tsc (parseCallExpressionRest, parseMemberExpressionRest): `await f<T>(x)`, `!f<T>(x)` and
> `a + f<T>(x)` call `f` (fork.14: a call of `await f`, of `!f`, of `a + f`), `a + f<T>` instantiates `f`,
> `new C()<T>` instantiates the new expression, and `f<T>?.()`, `f<T>?.p`, `f<T>?.[0]` chain on `f<T>`;
> an expression after the `>` on the same line makes a comparison (`a < b > -c`), while after a line break
> the type arguments end the expression (`f<T>` + line break + `g()`: the scanner marks a line break after
> a `>` comparison operator with the new zero-width external `_comparison_line_break`, and that comparison
> gives way); `new C<T>(a)` and `new C<T>` keep their type arguments; `!` binds like a member access
> (`a < b!`, `a === b!.id`, `new a.b!.C()`; fork.14: `(a < b)!`); `as` and `satisfies` at the precedence
> of the relational operators, below `await` (`a || b as T` is `a || (b as T)`, `await y as T` is
> `(await y) as T`); `x as A.B.C` takes the whole qualified name; `readonly T[] | null` (fork.14:
> `readonly (T[] | null)`); `new () => A & B` returns the intersection; mapped-type keys named like a
> keyword (`[type in K]`); `declare module 'm';` owns its semicolon (fork.14: a stray `empty_statement`);
> `abstract override x: T` (tsc's modifier order); a destructured parameter in a function type
> (`({ a: b }) => C`, formerly a known gap) and object-type members separated by line breaks: their
> separator is the new external `_type_member_automatic_semicolon`, never inserted before `}`, which
> replaces upstream's look-ahead for `}` + `:` (that look-ahead also broke
> `c ? function () { return } : d`). From the JavaScript fork: `await (x).m()` and `await` + line break +
> operand, a bare `return` + line break, `for (x of a, b)` is an error, `import.defer()`, after a
> declaration without initializer, an import or an export clause (`export type { T } from "t"` too) a line
> starting with a regex, a template, `+` or `-` starts the next statement, and no semicolon is inserted in
> a for statement's header (`_for_header` here too): `for (var x` + line break + `of y)` parses (fork.14:
> ERROR), and `tree-sitter fuzz` no longer finds `for (let x` + line break + `of y)` read as a declaration
> after an incremental reparse.
> **Accepted node-types change** (listed for fork.15 in `tools/release-accepted-changes.txt`):
> `instantiation_expression`'s unnamed child is now a `primary_expression` or a `new_expression` (it was any
> `expression`, which let `a + f<T>` instantiate the sum); node-types otherwise unchanged. The fork test
> "Typeof import and import types as type arguments" (`test/corpus/modern_syntax.txt`) pinned
> `await f<typeof import("m")>()` as a call of `await f`; it now expects tsc's tree (`await` of the call).
> Parse states: typescript 7,558 → 7,767 (+2.8%), tsx 7,766 → 7,983 (+2.8%); parse speed unchanged (best
> of 11 interleaved runs on 1,500 files: `.ts` 2,421 → 2,395 ms, `.tsx` 2,136 → 2,187 ms). Sample files
> whose tree matches tsc's AST (compared: accepted by tsc, parsed without error): `.ts` 29,200 of 29,777
> → 29,774 of 29,782 (the 8 left are Babel parser fixtures: 7 with a modifier or contextual keyword +
> line break, see Known gaps, and 1 error fixture), `.tsx` 29,463 → 29,979 of 29,979. Full corpus: `.ts`
> 69,190 → **69,200 clean** of 69,642, `.tsx` 40,648 of 40,668; 0 regressions; 10 fixed (the 4 `.d.ts`
> files of the former gap and 6 Babel instantiation-expression fixtures, 4 of them `a<b>.c`, which tsc
> parses to the same tree with error TS1477); 2,026 clean trees changed (1,344 `.ts`, 682 `.tsx`). Each of
> these 2,036 files was compared with tsc's AST (files by fix: `await` operands 1,006, `!` 659, type
> operators 108, type arguments 80, `as` / `satisfies` 80, semicolons such as `declare module 'm';` 68):
> the 2,026 that tsc accepts all match it now (fork.14: none did), and of the 10 Babel error fixtures that
> tsc rejects, 6 get tsc's tree (`a<b>.c`, `+a! ** b`) and 4 (`new a?.b()`) are read differently. Corpus
> cases `test/corpus/cross_check.txt` (24).
>
> **fork.22 (the JavaScript fork's fork.20 and fork.21 fixes):** regenerated against the JavaScript fork
> of fork.21, whose grammar changes come through `grammar(JavaScript, ...)`; the rules redefined here
> (`assignment_expression`, `_for_header`, `import_statement`) and this grammar's own scanner
> (`common/scanner.h`) take the same changes. Each form below gets no parse diagnostic from the TypeScript
> 6.0.3 parser (`createSourceFile(...).parseDiagnostics`) in `.ts` and `.tsx`, and its tree now matches
> tsc's (fork.21: ERROR): a parenthesized target in a destructuring assignment (`[(a)] = t`,
> `({ a: (o!.b) } = x)`); `yield` as a parameter, binding, label or arrow parameter (as an operand it
> stays a `yield_expression`, as in the JavaScript fork); a NUL byte inside a
> string (string contents are scanned externally); a block comment holding a line break ends a statement,
> and a member of an interface or an object type (`a /*` + line break + `*/ b`); a call as the target of
> `=`, a compound assignment or a for-in/of head (`f() = 1`; tsc reports it only when checking); `with`
> import attributes on the line after the specifier (`assert` there starts the next statement, as in
> tsc); `let` + line break + a name or a pattern is a declaration; `export default function <T>(x: T) {}`
> / `class {}` ends at its `}`, so another statement may follow on the line; `for (async of => 1;;)` and
> `for (using of of)` (`using` is the left side; `for (await using of of x)` declares `of`); `await /=/g`
> (a regex operand). Not taken: `<!--` after an expression (JavaScript fork.20), as tsc has no HTML-like
> comments (`1 <!-- c` is `1 < !--c` for tsc). Taken with a difference from tsc: `07.x` is a member
> access of `07` and `08.5` one number, the trees tsc builds, though tsc reports these legacy literals
> (TS1121, TS1489); `export * from "m"` + line break + `with { ... }` keeps the attributes as ECMAScript
> does, where tsc (for exports only) reads a `with` statement and reports it. node-types additive, as in
> the JavaScript fork (`call_expression` as `left` of `assignment_expression`,
> `augmented_assignment_expression` and `for_in_statement`; `parenthesized_expression` in `pattern` and
> `rest_pattern`). Parse states: typescript 7,767 → 7,934 (+2.2%), tsx 7,983 → 8,150 (+2.1%). Cases:
> `test/corpus/cross_check.txt` (10, "(fork.22)") and `test/corpus/nul_character.txt`. Real code,
> 3,000-file samples against fork.21: `.ts` 0 regressions, 2 fixed (`[(a satisfies any)] = b`), no clean
> tree changed; `.tsx` 0 regressions, no tree changed. `tree-sitter fuzz` (seed 1, both parsers): 0
> failures.
>
> **fork.23 (reported case, and the JavaScript fork's fork.23 fix):** a leading `|` or `&` starts only a
> whole type, as in tsc (parseUnionOrIntersectionType): `type T = | A | B`, `& A & B`, `A | & B`,
> `| A extends B ? C : D`, `x: | A`, `y as | A`. fork.22 also took one as the operand of `|` or `&`, so
> `a < b ||` + line break + `c > (d)` (and `&&`, on one line too) was a call with the type argument
> `b | (| c)`, no ERROR; tsc lexes `||` and `&&` as one token, which no type contains, and reads two
> comparisons, as this grammar now does. The operands of `|` and `&`, the checked type of a conditional
> type and the operand of `readonly` are `_unprefixed_type` (the `type` alternatives); the leading forms
> are hidden rules aliased `union_type`, `intersection_type` and `conditional_type`, listed in `type`, so
> every tree they read is unchanged and `A | | B`, `A & & B`, `keyof | A` are errors, as for tsc
> (TS1110). Also from the JavaScript fork: a class field (with or without `?`, `!` or a type), then a
> line starting with `*`, is the field and a generator method (`p: T` + line break + `*a() {}`; fork.22:
> MISSING `,`), as for tsc; `static` + line break + `*a() {}` stays one member. Here the end of a field's
> type is told by the invalidity of `||` (no expression ends there), as a never-produced token after the
> type would split every state of a type. Each form gets no parse diagnostic from tsc 6.0.3 and its reading.
> node-types additive (`union_type`, `intersection_type` and `conditional_type` are also listed directly
> under the `type` supertype). Parse states: typescript 7,934 → 8,012 (+1.0%), tsx 8,150 → 8,226
> (+0.9%). Cases `test/corpus/cross_check.txt` (3, "(fork.23)"). Real code, 3,000-file samples against
> fork.22: `.ts` and `.tsx` 0 regressions, no tree changed. `tree-sitter fuzz` (seed 1, both parsers):
> 0 failures.
>
> **fork.26 (the JavaScript fork's fork.26 fix):** an arrow function with a block body ends its statement
> at a line break (`const f = () => {}` + line break + `/=+/.test(s)` is a regex call, `(a)` and
> `[1].map(g)` new statements), as for tsc; see the JavaScript fork's README. The JavaScript fork's
> in-free initializer of `for (var x = … in o)` is not taken: tsc rejects any initializer there (TS1189).
> node-types unchanged. Parse states: typescript 8,014 → 8,044, tsx 8,228 → 8,258 (+0.4%). Real code,
> 3,000-file samples against fork.25: `.ts` and `.tsx` 0 regressions, no tree changed; AddressSanitizer:
> 0 findings. `tree-sitter fuzz` with seeds 1, 2 and 3, both parsers: 0 failures.
>
> **fork.29: tsx parse speed (the JavaScript fork's fork.29 change).** The tsx lexer had 342 states;
> above 300, `tree-sitter generate` turns optimization off for the whole `parser.c`
> (`#pragma clang optimize off`), and lexing took twice as long as in upstream 0.23.2 (294 states).
> 44 states came from the JSX string `&` token, which the JavaScript fork now scans: two externals it
> declares, handled by `scan_jsx_ampersand_fragment` in `common/scanner.h`. tsx lexer 342 → 296 states,
> no pragma; typescript only renumbers its symbols (the two externals are never valid there; lexer 222
> states). Parse states (8,044 typescript, 8,258 tsx), trees and node-types unchanged. 3,000 `.tsx`
> files timed alternately: ×1.17 against fork.28, 0.82 → 0.97 of upstream 0.23.2's speed (`.ts`: 0.91
> to 0.96 of upstream's, within the noise of that measurement). The tsx lexer must stay at 300 states
> or fewer. Real code, 3,000-file samples against fork.28: `.ts` and `.tsx` 0 regressions, 0 changed;
> AddressSanitizer: 0 findings. `tree-sitter fuzz` with seeds 1, 2 and 3, both parsers: 0 failures.
>
> **fork.30: type assertions as destructuring targets.** `[, x as T] = f()`, `[a satisfies U, ...r as V[]] = g()`,
> `({ k: o.p as T, ...rest as U } = h())`, `for ([d as T] of xs)` and, in typescript, `[<T>a] = f()`: tsc
> parses the left side as an array or object literal, and its checkReferenceExpression looks through
> assertions, as for `(x as T) = 1`. An `as_expression`, `satisfies_expression` or (typescript)
> `type_assertion` may now stand as an element of `array_pattern`, the value of a `pair_pattern` and
> after `...` in `rest_pattern`. Not before a default (`[x as T = 1]`, a syntax error in tsc, stays an
> ERROR). Upstream 0.23.2 had the same gap. node-types: additions only. Parse states 8,044 → 8,165
> (typescript), 8,258 → 8,262 (tsx); lexers unchanged (221 and 296 states, under the 300 limit). Real
> code, 3,000-file samples against fork.29: `.ts` 0 regressions, 2 fixed, 0 changed; `.tsx` 0 changed;
> AddressSanitizer: 0 findings. `tree-sitter fuzz` with seeds 1, 2 and 3, both parsers: 0 failures.
>
> **Known gaps** (snippets in `test/corpus_gaps/`, not read by the smoke test), all pre-existing
> upstream, each < 0.03% of files: arbitrary expressions inside `@( ... )` (`@(list[0])`);
> `export default abstract class {}`;
> `new new C()()` (the outer `new` takes the call of the inner one as its constructor); `namespace N` +
> line break + `{` (the braces become a separate block, 1 file); source phase imports
> (`import source x from`, not supported by TypeScript either). New with the `<` line rule (none seen in
> real code): a class method whose type parameters start on the line after its name (`m` +
> `<T>(x: T) {}`), like upstream's existing rule for `(`. Read differently from tsc, only in parser test
> fixtures (`modifier_line_break.ts`): a modifier or a contextual keyword followed by a line break
> (`declare namespace` + line break + a name and `declare abstract` + line break + `class` are
> identifiers for tsc; `static` + line break + a field name is one static field for tsc, two fields here;
> `get` + line break + a method signature in an interface is an accessor for tsc).
>
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
>
> **Rebase policy:** compat + grammar fixes + conform/tests diff, rebased onto upstream when it moves
> (and regenerated against this repository's tree-sitter-javascript); retired where upstream ships
> equivalent fixes. **Upstream PR:** pending.
> **fork.14 node-types completeness:** in the `typescript` parser (no JSX), the external `jsx_text` is hidden
> as `_jsx_text` (`define-grammar.js` maps it in `externals` and `_jsx_child` for that dialect only): no
> reachable rule used it, so it was a visible named symbol with no `node-types.json` entry. Only its name
> and visibility change in `typescript/src/parser.c` (same slot, same tables); `tsx` is byte-identical;
> node-types.json unchanged. Full local corpus (69,642 `.ts` files) against the pre-change parser:
> 0 regressions, 0 changed trees. Test: `tests/node_types.rs` (both parsers: every visible named kind has a
> node-types entry).
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:** `body` of
> a `case` and of `default`, generated from the fork.24 tree-sitter-javascript. Trees and node types
> are the same; a query such as `(switch_case body: (_) @b)` now matches every one (runtimes up to
> 0.27 stop at the first child under a field on a hidden rule; tree-sitter#6042 fixes it on master).
> node-types: unchanged. Test: `tests/field_query.rs`. Parse states 8,012 (typescript), 8,226 (tsx)
> → 8,014, 8,228.

# tree-sitter-typescript

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-typescript/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-typescript)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-typescript)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-typescript)

TypeScript and TSX grammars for [tree-sitter][].

Because TSX and TypeScript are actually two different dialects, this module defines two grammars. Require them as follows:

```js
require("tree-sitter-typescript").typescript; // TypeScript grammar
require("tree-sitter-typescript").tsx; // TSX grammar
```

For Javascript files with [flow] type annotations you can use the `tsx` parser.

[tree-sitter]: https://github.com/tree-sitter/tree-sitter
[flow]: https://flow.org/en/

References

- [TypeScript Language Spec](https://github.com/microsoft/TypeScript/blob/30cb20434a6b117e007a4959b2a7c16489f86069/doc/spec-ARCHIVED.md)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-typescript/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-typescript?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-typescript?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-typescript?logo=pypi&logoColor=ffd242


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
