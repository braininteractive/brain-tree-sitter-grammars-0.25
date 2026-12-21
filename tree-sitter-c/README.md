# tree-sitter-c (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-c>
> (commit `b780e47fc780ddc8da13afa35a3f4ed5c157823d`, 2026-04-22; upstream crate 0.24.2).
> Regenerated with tree-sitter CLI 0.25.10 → **ABI 15** (`src/parser.c`, `src/grammar.json`,
> `src/node-types.json`, `src/tree_sitter/*.h` committed; upstream had generated with CLI 0.26.8).
> This fork is also the base grammar that `tree-sitter-cpp` in this monorepo is generated against.
> **Changes vs upstream:**
> - Grammar fixes (C23, plus C11/C99 spellings), each purely additive to `node-types.json`
>   (no kind or field renamed or removed), each with a case in `test/corpus/fork_c23.txt`:
>   - `typeof(expr)` / `__typeof__(expr)` / `typeof_unqual(expr)` (was ERROR for `typeof(*p)`,
>     `typeof(a + b)`): still a `macro_type_specifier` (`name`: `identifier`), whose **`type`** field
>     also accepts an `expression`, **only** when the name is `typeof`, `__typeof__`, `__typeof`,
>     `typeof_unqual`, `__typeof_unqual__` or `__typeof_unqual`; these names are now keywords in
>     type position, so `typeof(x) *p = q;` is a declaration and `(typeof(x))y` a cast. Any other
>     `NAME(...)` keeps a `type_descriptor` only, so `status_t (*fn)(int)` stays a function-pointer
>     declarator, and a bare `typeof(name)` stays a `type_descriptor`, as before.
>   - `__has_include(<h>)`, `__has_include("h")`, `__has_embed("f")` in `#if`/`#elif`: the preprocessor
>     `argument_list` also takes `system_lib_string` / `string_literal`.
>   - `struct [[attr]] S`, `union [[attr]] U`, `enum [[attr]] E`: `attribute_declaration` children.
>   - Enum underlying types: **`underlying_type`** field also takes `sized_type_specifier` and
>     `type_identifier` (`enum E : unsigned char`, `: long long`, `: my_int_t`), and is allowed on
>     anonymous enums (`enum : unsigned short { A }`), forward declarations included.
>   - Attributes on enumerators (`A [[deprecated]] = 1`) and after `*` in pointer declarators
>     (`int * [[gnu::nonnull]] p`): `attribute_declaration` children.
>   - Labels at the end of a compound statement (`done: }`): `labeled_statement`'s statement child is
>     now optional (relaxation: `children.required` true → false).
>   - `_BitInt(N)` / `unsigned _BitInt(N)`: new kind **`bit_int_specifier`** (field **`width`**), a
>     `type_specifier` subtype and a `sized_type_specifier` `type`.
>   - Directives between the elements of a brace initializer (was ERROR): conditional blocks
>     `#if`/`#ifdef`/`#ifndef`/`#elif`/`#elifdef`/`#else`/`#endif` around comma-terminated elements
>     (nested, or holding the last element without its comma); X-macro lines `#define`, `#include`,
>     `#undef`; and C23 `#embed "file" ...` as an element. Only these: any other directive line is not
>     taken as an element. `initializer_list` children gain `preproc_if`, `preproc_ifdef`,
>     `preproc_def`, `preproc_function_def`, `preproc_include`, `preproc_call` (`#embed`, `#undef`);
>     `preproc_if`/`preproc_ifdef`/`preproc_elif`/`preproc_elifdef`/`preproc_else` children gain
>     `initializer_pair`, `initializer_list` and `expression`. `preprocIf()` takes an optional
>     4th argument (`repeated = false`: one element per branch).
>   - `auto x = 1;`, `const auto y = ...;`, `static auto z = ...;` (type inference): a `declaration` may
>     have modifiers ending in `auto` (a `storage_class_specifier`) and no type (relaxation: field
>     **`type`** `required` true → false). `auto int x;` still parses with a type.
>   - Storage-class specifiers in compound literals (`(static const int[]){1, 2}`; only `static`,
>     `register`, `thread_local`, `_Thread_local`, as C23 allows): `compound_literal_expression`
>     gains `storage_class_specifier` children.
>   - C11 `_Atomic(T)`: new kind **`atomic_specifier`** (field **`type`**: `type_descriptor`), a
>     `type_specifier` subtype; bare `_Atomic` stays a `type_qualifier`. C11 `_Thread_local` storage
>     class; C99 `_Complex` / `_Imaginary` in `sized_type_specifier`.
>   - Delimited and named escapes `\x{41}`, `\u{1F600}`, `\o{101}`, `\N{NAME}` are one
>     `escape_sequence` (C++23 P2290/P2071 syntax, reached by tree-sitter-cpp through this grammar;
>     GCC and Clang also accept it in C).
> - `Cargo.toml`: version 0.25.0, `links = "tree_sitter_c"`, `tree-sitter` dev-dependency 0.25,
>   licence/authors/repository per the fork licence below, README in `include`. `tree-sitter.json`
>   metadata version 0.25.0 / licence / authors. Rust binding kept (`LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHT_QUERY`, `TAGS_QUERY`; C23 doc example; query-compile test). `build.rs`: C11
>   `parser.c` plus the fork's external scanner `src/scanner.c` (whole-line macros, below; also listed in
>   `binding.gyp`, `Package.swift` and the Go binding); unused `rustc-cfg` query flags dropped.
> - Added a synthetic smoke corpus (`test/corpus_smoke/`, 13 files) and `tests/smoke.rs`.
>
> Exported C symbols: `tree_sitter_c` and the five `tree_sitter_c_external_scanner_*` functions.
> **Upstream corpus:** 85/85 (+31 fork cases = 116/116); highlight tests pass.
> **Smoke set:** **C23**, 13 files, 0 ERROR / 0 MISSING nodes: standard attributes (declarations,
> statements, tags, enumerators, pointers, parameters, members),
> `constexpr`, `static_assert` without message, `bool`/`true`/`false`/`nullptr`/`nullptr_t`,
> `typeof`/`typeof_unqual`, `_BitInt(N)` and `wb`/`uwb` literals, `auto` inference, enums with fixed
> underlying types, digit separators, binary literals, `u8'a'`, empty initialisers `= {}`, labels before
> declarations and at block end, `alignas`/`alignof`/`thread_local`, `#embed`, `#elifdef`/`#elifndef`,
> `#warning`, `__has_include`/`__has_c_attribute`, `__VA_OPT__`; C11 atomics/threads/`_Generic`/
> `_Static_assert`/`_Noreturn`; ordinary C (structs, unions, bit-fields, flexible arrays, function
> pointers, macros, varargs, designated initialisers, compound literals, every string/char prefix and
> escape, `//` and `/* */` comments).
> **Known gaps:** none for the C23 target. Beyond target, parked in `test/corpus_gaps/`: GNU computed
> goto `goto *p;` / `&&label` (`gnu_computed_goto.c`); comma-less macro rows inside a conditional block of
> an initializer (`initializer_macro_rows.c`, kept with a MISSING `,`); a conditional that opens a
> statement in one branch and closes it after the `#endif` (`conditional_splits_statement.c`);
> constructs only macro expansion makes valid (`macro_expansion_needed.c`). `typeof` has no dedicated
> node: it is a `macro_type_specifier` whose `name` is `typeof`, as upstream.
> **fork.13 real-code pass** (50,000 real `.c`/`.h` files, crates.io tree-sitter-c 0.24.1 as baseline):
> clean files 46.0% → 81.5% of all; of the files that are C (`.c`, and `.h` assigned to C by content and
> project as in `tools/census.py`) 50.9% → 90.3%; error nodes 0.450% → 0.301%. One file regresses, a C++
> header (`using size_t = size_t;` inside `namespace`, which the census assigns to C++). Fresh repos:
> redis/zstd/lua/jq 52.1% → 76.9%, tmux/nginx/raylib 66.8% → 87.0%, libuv/zlib/stb 66.7% → 86.2%.
> Fixes, all additive to `node-types.json`, synthetic cases in `test/corpus/fork_macros.txt`:
> - annotation macros: new kinds **`macro_modifier`** (fields `name`, `arguments`) and **`macro_declarator`**
>   (field `declarator`) for `void __iomem *p`, `static int __init f(void)`, `static __always_inline int f`,
>   `int x __read_mostly;`, `u8 b[16] __aligned(8);`, `char lic[] SEC("license") = "GPL";`, `(__force u32)x`;
> - iteration macros: new kind **`macro_statement`** (fields `macro`, `body`), `list_for_each_entry(p, h, m) {...}`,
>   `TEST(suite, name) {...}`;
> - macro lines with no `;`: an `expression_statement` without its `;` at file level, in blocks and struct
>   bodies; `static DEFINE_MUTEX(m);` (a `declaration` whose `declarator` is a `call_expression`); X-macro
>   calls in enumerator lists; comma-less macro rows in initializers (`PyVarObject_HEAD_INIT(NULL, 0) "x",`);
> - `#ifdef __cplusplus` / `extern "C" {` / `#endif` and its closer (`preproc_ifdef`/`preproc_if` children
>   gain `string_literal`);
> - `container_of(p, struct s, m)`, `va_arg(ap, unsigned long)` (`argument_list` gains `type_descriptor`),
>   GNU `case 'a' ... 'z':` (field **`end`**), GNU `args...` macro parameters, unnamed bit-fields `int :4;`;
> - whole-line upper-case macros, decided lexically by the grammar's first external scanner (`src/scanner.c`,
>   `src/macro_line.h`), so no GLR version is added and no kind is new: where an item, a block item or a
>   member can start, `NAME` or `NAME( ... )` (`[A-Z][A-Z0-9_]{2,}`, first on its line, balanced
>   parentheses) alone on its line, with the next line starting something the macro cannot belong to
>   (`}`, `#`, a statement or access keyword, another macro line, `x = ...`; `struct`/`static`/`typedef`...
>   only after a macro with arguments or a scope name like `U_CDECL_BEGIN`), is an `expression_statement`
>   without `;` (`identifier` or `call_expression`); outside struct bodies also `NAME( ... );` whose
>   arguments plainly cannot be expressions (`DECLARE_STACK(void *, items);`, `CHECK_TYPE(foo_t bar);`).
>   Arguments that cannot be expressions (`const T`, `void *`, `int x`) are one `argument_list` token
>   without children. `DWORD` / `WINAPI` / `f(void)` on three lines and annotation lines before a
>   declaration keep their reading. This step alone: 81.2% → 81.5% (C files 90.0% → 90.3%), 0 regressions
>   and 160 changed trees against the step before (mostly macro lines that were glued onto the next
>   declaration or read as a function head); libuv/zlib/stb 85.8% → 86.2%.
> **fork.14 conditional groups read with their first branch active.** A group the grammar cannot take
> where it stands (`#if X` / `b,` / `#endif` inside an argument, parameter or initializer list, or
> splitting an expression) is read as the compiler reads it with its first branch active, through three
> new extras, all additive to `node-types.json`: **`preproc_if_directive`** (the `#if` / `#ifdef` /
> `#ifndef` line), the first branch as ordinary code, then **`preproc_inactive_branch`** (from `#elif` /
> `#else` to the end of the matching `#endif` line, opaque) or **`preproc_endif_directive`**. They are
> tokens of the external scanner (`src/preproc.h`, its state the number of such open groups). Wherever a
> structural `preproc_if` / `preproc_ifdef` is valid the group stays one, lexed as upstream: marker tokens
> the scanner never produces, beside the structural `#if`, `#endif` and directive newlines, tell it where,
> and the opening line of a structural group carries a dynamic precedence of 1000, so a parse version that
> reads a group this way never wins over one without more errors. Against fork.13 on the full corpus
> (86,709 files): clean files 70,750 → 71,030 (+280; C files under the census rule 90.34% → 90.70%),
> 0 regressions, 0 other clean trees changed; 118 files that already failed get more error nodes (the new
> extras appear inside existing ERROR regions). Cases in `test/corpus/fork_conditionals.txt`.
> **fork.14 well-known annotation macros with arguments** (`src/known_macros.h`, one external token): inside
> a declaration, `static __printf(2, 3) void f(const char *fmt, ...);`, `u8 __aligned(8) buf[16];`,
> `extern char __section(".x") v[64];` read as a `macro_modifier` with its `argument_list` (`__printf`,
> `__scanf`, `__aligned`, `__section`, `__acquires`, `__releases`, `__must_hold`, `__counted_by`,
> `__alloc_size`, `__assume_aligned`, `__cond_acquires`). The scanner names one only where the grammar
> has no other reading: not at the start of a line, not with a single name as argument
> (`__aligned(PAGE_SIZE)` may be a type), not when names and then `;`, `=` or `,` follow (annotations after
> a declarator, `} __packed __aligned(4) req;`). Also `__declspec(align(16))`, `__declspec(uuid("..."))`:
> `ms_declspec_modifier` may hold a `call_expression` (additive). Families measured one at a time and left
> out because the grammar already reads them by their shape, so naming them changes trees that parse today
> (mostly into better ones): Linux annotations everywhere (`__init`, `__always_inline`, `__maybe_unused`,
> `__packed`: 1,686 changed trees for 151 files gained), `*_API` / `*_EXPORT` (112 changed, 0 gained),
> `V8_*` (5 changed, 0 gained), `WINAPI` / `CALLBACK` (6 changed, 0 gained). Against fork.13 on the full
> corpus, with the entry above: clean files 70,750 → 71,138 (+388, +108 from this entry; C files under the
> census rule 90.34% → 90.84%), 0 regressions, 0 other clean trees changed. Cases in
> `test/corpus/fork_macros.txt`.
> **fork.14 member designators in `offsetof`, register variables with an assembler name and an
> initializer**, found among the unclassified failures: `offsetof(struct s, regs[0])`,
> `offsetof(struct s, u.s.flags)` (the `member` field may be a `field_expression` or a
> `subscript_expression`, additive) and `register long a0 asm("a0") = x;` (`init_declarator` may hold a
> `gnu_asm_expression`, additive). Not taken: a qualifier before a struct type as a macro argument
> (`container_of(p, const struct s, m)`), which makes `__attribute__((const))` and `((noreturn))` read the
> attribute as a qualifier (74 regressions). Against fork.13 on the full corpus, with the entries above:
> clean files 70,750 → 71,422 (+672, +284 from this entry: `offsetof` 251, `asm` 33; C files under the
> census rule 90.34% → 91.21%), 0 regressions, 0 other clean trees changed. Cases in
> `test/corpus/fork_gaps.txt`.
> **fork.23 conditional groups that split a block, and reported macro shapes** (`src/preproc.h`,
> `grammar.js`). Where a structural group may stand, the scanner now reads the group ahead to its
> `#endif` (at most 4,096 characters) and reads it with its first branch active when no structural group
> can hold it: both branches open, or close, the same function or block (`#if W` / `void f(void) {` /
> `#else` / `void f(int i) {` / `#endif`), a branch closes a block and opens another (`} else if (b) {`),
> opens a block that a later group closes, ends with `else` before its block, or holds only an
> attribute before a definition; every group inside such a group is read so too. The C++ guard halves
> (`extern "C" {`, a lone `}`), include guards and `#if 0` stay structural; the scanner state also counts
> the blocks such first branches left open, so that a later lone-`}` group closes one of them rather
> than an `extern "C"` block. Also: a directive line between the enumerators or after the last one
> (`#define`, `#undef`, `#include`: `enumerator_list` gains `preproc_def`, `preproc_function_def`,
> `preproc_include`, additive); a block comment inside a `#define` value belongs to its `preproc_arg`
> (`#define M ( /* x */ )`, translation phase 3); a scoped attribute name as a macro argument in a
> condition, `#if __has_c_attribute(gnu::unused)`, is an `attribute` with `prefix` and `name`
> (`argument_list` gains `attribute`, additive). Parse states 4,072 → 4,165 (+2.3%). Against fork.22 on
> a 3,000-file sample: 0 regressions, 71 files fixed, 0 other clean trees changed. Cases in
> `test/corpus/fork_conditionals.txt`, `fork_macros.txt` and `fork_c23.txt`.
> **Ceiling:** tree-sitter does not expand macros, so the rest of this kernel-heavy sample stays out of
> reach: macros that only their expansion makes valid (kernel tracepoint headers, macros standing for
> declarations or statements in unusual places), conditionals that split a construct where a structural group is valid (#if/#else/#endif around half
> a statement, 0.4% of the sample after fork.14), Objective-C headers (0.4%). Measured on valid C: 91.2% (full corpus, census rule), 79.9% (redis/zstd/lua/jq),
> 87.5% (tmux/nginx/raylib), 87.3% (libuv/zlib/stb); synthetic examples of what stays unparsed are in
> `test/corpus_gaps/`.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fixes + conform/tests diff, rebased onto upstream when it moves; each fix
> is dropped once upstream lands an equivalent (open upstream PRs #326 and #331 overlap several).
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:** the
> `designator` of an initializer pair (`{ .a.b[2] = 1 }`). Trees and node types are the same; a
> query such as `(initializer_pair designator: (field_designator) @d)` now matches every one
> (runtimes up to 0.27 stop at the first child under a field on a hidden rule; tree-sitter#6042
> fixes it on master). node-types: unchanged. Test: `tests/field_query.rs`. Parse states 4,165 →
> 4,166.
> **fork.28: speed, same trees** (`src/scanner.c`, `src/preproc.h`). The external scanner runs before
> every token (the conditional-group tokens are extras). About four fifths of the blanks it skipped lay
> inside directive lines, where none of its tokens can start; it now leaves them to the grammar at once
> (`#define REG__FIELD_MASK                 0x0000FFFFL`), and reads a directive's name only until a
> letter rules out every conditional directive. On the files both parse cleanly: 4.6% fewer instructions,
> 4% fewer cycles (0.89× → 0.93× upstream tree-sitter-c 0.24.1). Trees identical on 20,000 files;
> node-types and parse states unchanged. Case `test/corpus/fork_conditionals.txt` "(fork.28)".
> **fork.28: kernel macro forms** (`grammar.js`, `src/scanner.c`, `src/known_macros.h`): an
> annotation macro after a definition's parameters takes expression arguments (`void unlock(struct s
> *p) __releases(&p->lock) {`, where upstream's `preproc_call_expression` takes `#if` operands only). A
> macro call or several names beside strings (`"(default=" __MODULE_STRING(1) ")"`, `printk(KERN_INFO
> PFX "bound\n")`). A macro declarator with an initializer, an `init_declarator` whose declarator is a
> `call_expression` (`static DEFINE_PER_CPU(int, irq) = -1;`, `DECLARE_BITMAP(map, N) = { 0 };`; with no
> storage class only before an initializer list, so `F(x) = 1;` stays an assignment). A function
> definition headed by `SYSCALL_DEFINE0`...`6` or `COMPAT_SYSCALL_DEFINE0`...`6`, named by the scanner,
> read as tree-sitter-cpp reads it (its arguments as parameters). A macro type after an annotation
> macro, `__owur STACK_OF(X509_NAME) *names(void);`. Annotation macros after a function
> declaration's parameters (`void do_exit(long code) __noreturn;`) stay out: a run of macro lines ending
> in a call, `module_init(f)` / `module_exit(g)` / `MODULE_LICENSE("GPL");`, would read as one
> declaration. node-types: `concatenated_string` may hold a `call_expression`, `init_declarator`'s
> `declarator` may be a `call_expression`, `function_definition`'s `type` is optional (as in
> tree-sitter-cpp). Parse states 4,166 → 4,237 (+1.7%); instructions on clean files −1.0%. Real code, 3,000-file
> sample against fork.27: 0 regressions, 31 files fixed, 4 clean trees changed (three `"str"
> __stringify(X)` that read as a call of a string, one `COMPAT_SYSCALL_DEFINE5` definition). Cases `test/corpus/fork_macros.txt`
> "(fork.28)".
> **Upstream PR:** pending.

# tree-sitter-c

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-c/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-c)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-c)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-c)

C grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).
Adapted from [this C99 grammar](http://slps.github.io/zoo/c/iso-9899-tc3.html).

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-c/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-c?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-c?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-c?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
