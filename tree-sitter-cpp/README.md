# tree-sitter-cpp (fork)

> **Provenance (fork):** forked from <https://github.com/tree-sitter/tree-sitter-cpp>
> (commit `c009222808634c1014f82438d4883753516a2c24`, 2026-09-17; upstream crate 0.23.4).
> Regenerated with tree-sitter CLI 0.25.10 → **ABI 15** (`src/parser.c`, `src/grammar.json`,
> `src/node-types.json`, `src/tree_sitter/*.h` committed; external scanner `src/scanner.c` is C,
> upstream's raw-string scanner plus the fork's whole-line macro tokens from `src/macro_line.h` and
> conditional-group tokens from `src/preproc.h`).
> **Base grammar:** `grammar.js` extends tree-sitter-c. It was generated against **this monorepo's
> `tree-sitter-c` fork** (crate 0.25.0: upstream tree-sitter-c `b780e47fc780ddc8da13afa35a3f4ed5c157823d`
> plus the C23 fixes listed in its README), not the npm `tree-sitter-c` 0.24.1 that upstream's lockfile
> resolves. To regenerate: `npm install`, then replace `node_modules/tree-sitter-c` with a copy of
> `../tree-sitter-c`, then `tree-sitter generate`. The same `node_modules` setup is needed for the
> highlight tests of `tree-sitter test`: as upstream, `tree-sitter.json` layers the C highlights from
> `node_modules/tree-sitter-c/queries/highlights.scm` (without it the corpus still runs, 216/216).
> **Changes vs upstream:**
> - Inherited from the C fork (all additive): `__has_include(<h>)` / `__has_include("h")` arguments;
>   `#embed` inside braces (`initializer_list` gains `preproc_call`); attributes on enumerators and
>   after `*`; delimited/named escapes `\x{41}` `\u{1F600}` `\o{101}` `\N{NAME}` (C++23); plus
>   C-only syntax that becomes reachable (`unsigned _BitInt(N)` → new kind `bit_int_specifier`,
>   `_Complex`, `_Imaginary`, `_Thread_local`, `static`/`register`/`thread_local` in compound
>   literals). Two C-fork changes are deliberately **not** inherited (this grammar overrides the
>   rules): directives between brace-initializer elements (`initializer_list` keeps upstream's
>   shape plus `#embed`) and labels at the end of a block (`labeled_statement` is upstream's). In
>   C++ both made error recovery on real code worse (see Known gaps).
> - C++ grammar fixes, each purely additive to `node-types.json` (no kind or field renamed or
>   removed), each with a case in `test/corpus/fork_cpp23.txt`:
>   - C++23 `if consteval { }` / `if !consteval { }` / `if not consteval { }` (was ERROR): an
>     `if_statement` alternative without a condition (relaxation: field **`condition`** `required`
>     true → false). Same shape as upstream PRs #362 / #375.
>   - Explicit instantiation of class templates, `template class S<int>;`,
>     `extern template class std::vector<int>;` (was a MISSING node): `template_instantiation`
>     may have no declarator (relaxation: field **`declarator`** `required` true → false).
>   - `enum [[attr]] E` / `enum class [[attr]] E` (was ERROR): `attribute_declaration` children.
>   - `p->*member` (was ERROR): `field_expression` field **`operator`** gains `->*`, like `.*`.
>   - `= default` / `= delete` definitions outside a class body: `X::X() = default;`,
>     `X::~X() = default;`, `void X::f() = delete;`, `X& X::operator=(X&&) noexcept = default;`,
>     `bool X::operator==(const X&) const = default;`, `bool operator==(const A&, const A&) = default;`,
>     `void f(int) = delete;`. Each is a `function_definition` ending in a `default_method_clause` /
>     `delete_method_clause` (already possible children, so no node-types change), outranking the
>     other readings with a dynamic precedence (`PREC.DEFAULTED`). Upstream HEAD read the constructor
>     and destructor forms as an assignment to a call of `X::~X()` with an identifier `default` (a
>     regression from crates.io 0.23.4, whose tree this restores), the others as a declaration
>     initialised by `default` or with a MISSING node. **Deliberate departure from upstream's corpus:**
>     the second half of "Default comparison declarations" in `test/corpus/declarations.txt`
>     (`friend auto operator<=>(A const &, A const &) = default;`) pinned that declaration; its expected
>     tree is changed to the `function_definition` + `default_method_clause` shape.
>   - C++17 using-declaration lists and packs, `using A::f, B::g;`, `using Ts::operator()...;`
>     (was ERROR): several targets and an optional `...` in `using_declaration`.
>   - Nested qualified template arguments closed by `>>>`, e.g.
>     `std::make_shared<std::unordered_map<K, std::optional<V>>>()` (a MISSING node at upstream HEAD,
>     clean in crates.io 0.23.4): the plain name of a `qualified_identifier` no longer carries
>     upstream's `prec.dynamic(1)` (added with reflection support); `::template name` keeps it. No
>     node-types change. Trade-off, chosen deliberately: upstream HEAD's reading of
>     `T x(Ns::f(a));` as a variable with an initializer came from the same precedence, so such
>     lines go back to 0.23.4's reading as a function declaration.
> - `Cargo.toml`: version 0.25.0, `links = "tree_sitter_cpp"`, `tree-sitter` dev-dependency 0.25
>   (upstream 0.26.5), the optional `tree-sitter = "0.26"` regular dependency removed (unused),
>   licence/authors/repository per the fork licence below, README in `include`. `tree-sitter.json`
>   metadata version 0.25.0 / licence / authors. Rust binding: `LANGUAGE`, `NODE_TYPES`,
>   `HIGHLIGHT_QUERY`, `TAGS_QUERY` kept, `INJECTIONS_QUERY` added, C++23 doc example,
>   query-compile test. `build.rs`: C11 `parser.c` + `scanner.c`, also rerun when `src/macro_line.h` changes.
> - Added a synthetic smoke corpus (`test/corpus_smoke/`, 14 files) and `tests/smoke.rs`.
>
> Exported C symbols: `tree_sitter_cpp`, `tree_sitter_cpp_external_scanner_*` only.
> **Upstream corpus:** 198/198 (including upstream's copy of the C corpus; one expected tree changed,
> see above; +18 fork cases = 216/216); highlight tests pass.
> **Smoke set:** **C++23**, 14 files, 0 ERROR / 0 MISSING nodes: modules (`export module m;`,
> partitions, `import std;`, `import <vector>;`, header units, global module fragment,
> `module :private;`), concepts + requires-clauses/expressions, abbreviated templates, coroutines
> (`co_await`/`co_yield`/`co_return`), `if consteval`, explicit object parameters, `auto(x)` (parses;
> see Known gaps),
> multidimensional `operator[]` and `a[1, 2]`, `[[assume(x)]]`, `static operator()`, static lambdas,
> `consteval`/`constinit`, designated initialisers, `<=>`, structured bindings, `using enum`,
> template lambdas, fold expressions, raw strings, user-defined literals, `#elifdef`, `z`/`uz`
> suffixes, ranges pipelines, `std::expected`/`std::print`; ordinary C++ (classes, inheritance,
> templates incl. CTAD/deduction guides/explicit instantiation, namespaces, operator overloading,
> exceptions, lambdas, smart pointers, pointers to members, every comment and string kind).
> **Known gaps** (parked in `test/corpus_gaps/`, not read by the smoke test): `auto(x).f();` at the
> very start of an expression statement is read as a declaration and gives an ERROR, as at upstream
> (`decay_copy_statement.cpp`); elsewhere `auto(x)` / `auto{x}` parse without error but, as upstream,
> as a call / compound literal of a name spelled `auto`. A label ending a block
> (`label_at_block_end.cpp`) parses in the C fork but not here (see above); conditional groups between
> brace-initializer elements parse since fork.14 (below). C++26 syntax beyond what upstream already has
> (reflection, annotations, expansion statements) is not targeted.
> **fork.13 real-code pass** (50,000 real C++ files incl. `.h`, crates.io tree-sitter-cpp 0.23.4 as
> baseline): clean files 66.0% → 85.7% of all; of the files that are C++ (C++ endings, and `.h` assigned
> to C++ by content and project as in `tools/census.py`) 62.7% → 82.1%; 0 regressions; error nodes
> 0.307% → 0.136%. Fresh repos: leveldb/abseil-cpp/nlohmann-json 39.8% → 79.5%, re2/ninja/benchmark/CLI11
> 69.3% → 84.0%, imgui/aria2/rapidjson 62.2% → 83.0%.
> Inherited from the C fork (see its README; all additive): annotation macros (`macro_modifier`,
> `macro_declarator`), `macro_statement`, file-level macro lines without `;`, `static DEFINE_X(...);`,
> `extern "C"` conditional pairs, X-macro enumerators, comma-less macro rows, `case a ... b:`, `args...`.
> C++-only fixes (synthetic cases in `test/corpus/fork_cpp23.txt`): `class EXPORT_MACRO Name { ... }`
> (`class_specifier` gains `macro_modifier`); bare macro lines in namespace bodies (`ABSL_NAMESPACE_BEGIN`,
> only before a declaration-like member or the closing brace); member macro lines with preprocessor-style
> arguments in class bodies (`EIGEN_DENSE_PUBLIC_INTERFACE(Matrix)`; never `S()` / `S(int)`, which stay
> constructors); `container_of(p, struct s, m)`; trailing `__counted_by(n)` on members; unnamed bit-fields;
> `new T*[n]` (`new_expression.declarator` gains `abstract_pointer_declarator`); braced default arguments
> `const T &x = {}` (`optional_parameter_declaration.default_value` gains `initializer_list`); `enum : T {...}`
> with no name; unnamed member pointers `R (C::*)(Args...)` in parentheses, shaped like the named form
> (`abstract_parenthesized_declarator` gains `qualified_identifier`, whose `name` gains
> `abstract_pointer_declarator`; the unparenthesized `int C::*` is still not read); whole-line upper-case
> macros through the C fork's external scanner (`src/macro_line.h`, its tokens appended to `externals`):
> `Q_OBJECT`, `Q_PROPERTY(int w READ w)`, `DISALLOW_COPY_AND_ASSIGN(T)` without `;`, `U_NAMESPACE_BEGIN`,
> `FIELD_LIST(uint8_t)`, `TRACE_SCOPE(x)` before a statement, and outside class bodies
> `CHECK_THROWS_AS(f(), error&);`, each an `expression_statement` (in C++ a lone type name such as
> `uint8_t` also makes the arguments one token). Decided lexically, so no GLR version is added. This step
> alone: 84.6% → 85.7% (C++ files 79.7% → 82.1%), 0 regressions and 177 changed trees against the step
> before (mostly macro lines that were the head of a `macro_statement` or an annotation of the next
> declaration); imgui/aria2/rapidjson 82.7% → 83.0%. Not taken from the C fork, because each added GLR
> versions that crowded out correct parses of template-heavy C++: the grammar-level (dynamic-precedence)
> macro lines in function bodies, `MACRO(args)` member lines with full expressions, `unsigned`/`long` as
> macro arguments.
> **fork.14 conditional groups read with their first branch active**, from the C fork (see its README;
> tokens appended to `externals`, the scanner state gains one byte while such a group is open): a group the
> grammar cannot take where it stands, `#if X` / `y_(x),` / `#else` / `y_(0),` / `#endif` in a constructor
> initializer list, half a parameter list, between brace-initializer elements or inside an expression,
> becomes the extras `preproc_if_directive`, `preproc_inactive_branch`, `preproc_endif_directive` around
> its first branch; structural groups stay as they are. Against fork.13 on the full corpus (54,774 files):
> clean files 46,959 → 47,226 (+267; C++ files under the census rule 82.17% → 83.09%), 0 regressions,
> 0 other clean trees changed; 137 files that already failed get more error nodes. Cases in
> `test/corpus/fork_conditionals.txt`.
> **fork.14 well-known macros** (`src/known_macros.h`): Qt's access words in a class body, `signals:`,
> `public slots:`, `Q_SIGNALS:`, `private Q_SLOTS:`, are an `access_specifier` holding an `identifier`
> (additive); gMock's `MOCK_METHOD(int, F, (int a, int b), (const, override));` in a class body is an
> `expression_statement` whose `call_expression` has an `argument_list` holding the return type
> (`type_descriptor`), the name (`identifier`), the parameters (`parameter_list`) and the qualifiers (an
> `argument_list` of `type_qualifier`, `virtual_specifier`, `noexcept`, `ref_qualifier` or `call_expression`;
> all additive), named only where the grammar has no other reading (a parenthesized argument that is
> empty or holds more than one word, a return type with `::`, `<`, `*` or `&`); `__declspec(align(16))`
> from the C grammar. Left out: the C grammar's annotation macros
> with arguments (`_macro_modifier_name` keeps its upstream shape here: the extra form changes how
> ambiguous template arguments resolve, 28 changed trees), and the families the grammar already reads by
> their shape, so naming them changes trees that parse today: `V8_*` (157 files gained, 188 clean trees
> changed), `*_API` / `*_EXPORT` (61 / 244), Linux annotations (172 / 526), `WINAPI` / `CALLBACK` (0 / 3).
> Against fork.13 on the full corpus, with the entry above: clean files 46,959 → 47,290 (+331, +64 from
> this entry: gMock 59, Qt 4, `__declspec` 1; C++ files under the census rule 82.17% → 83.41%),
> 0 regressions, 0 other clean trees changed. Cases in `test/corpus/fork_cpp23.txt`.
> **fork.14 member designators in `offsetof`**, from the C fork (`offsetof(struct s, regs[0])`,
> `offsetof(struct s, u.s.flags)`; additive): +33 clean files (with the entries above 46,959 → 47,323;
> C++ files under the census rule 82.17% → 83.49%), 0 regressions, 0 other clean trees changed; case in
> `test/corpus/fork_cpp23.txt`. The C fork's `register long a0 asm("a0") = x;` is left out: it conflicts
> with C++ declarators. Also left out, `new const char*[n]` (9 files): a qualifier before the allocated
> type adds 238 parse states (+1.7%).
> **fork.14 `typedef int C::*p;`**: a typedef of a pointer to member, shaped like the declaration
> `int C::*p;` (`type_definition`'s `declarator` gains `qualified_identifier`, whose `name` is a
> `pointer_type_declarator`); +5 clean files, 0 regressions, 0 other clean trees changed; case in
> `test/corpus/fork_cpp23.txt`. The unnamed `int C::*` outside parentheses (a template argument,
> `using P = int C::*;`) is still not read: accepting it as an abstract declarator cost 1 regression
> and 30 changed trees.
> **fork.23 reported macro shapes and C++ gaps** (`grammar.js`; the C fork's `src/preproc.h` and
> `src/macro_line.h`): the C fork's conditional groups that split a function or a block (see its
> README), and an annotation macro before a declaration whose type is a qualified name
> (`EXPORT ns::T x;`, a `macro_modifier`); one annotation macro after a function's parameters
> (`void f(int n) EXCLUDES(mu);`, `int get() const REQUIRES(mu) {`: a `macro_modifier` in the
> `function_declarator`); one before a constructor or a conversion function defined in a class body
> (`CONSTEXPR node(int a) : v(a) {}`); one after the name of an alias (`using T DEPRECATED("x") = int;`)
> and one between `if` and its condition (`if CONSTEXPR_IF (b)`); a macro call as a template parameter
> (`template <class T, REQUIRES(...)>`, a `call_expression`); a keyword type as a macro argument
> (`REGISTER(f, int)->Arg(8)`, a `type_descriptor`; `int(x)` stays a cast), and for a whole-line
> `NAME(args);` statement a type of several keywords (`unsigned char`); a macro type after a qualifier
> or a storage class (`const ElfW(Sym) *s`, `static ElfW(Addr) base;`: the C fork's
> `macro_type_specifier`, whose name is reduced on its own so that `static T (*fp)(int);` keeps its
> reading). C++ gaps: `typename T::tag{}` (a `dependent_type` in a compound literal),
> `using typename B::value_type;`, explicit calls `a.operator int()` (an `operator_name` with a `type`
> field), `operator++()` (an `operator_name` is an expression) and `p->A::~A()`, and unnamed pointer
> parameters with a default (`std::enable_if_t<C, int>* = nullptr`, `void f(int* = 0)`). Every macro
> reading carries a negative dynamic precedence: it is taken only where nothing else parses. All
> additive to `node-types.json`. Parse states 14,324 → 15,022 (+4.9%). Against fork.22 on a 3,000-file
> sample: 0 regressions, 111 files fixed, 11 clean trees changed (a macro line before a declaration of
> a qualified type is now that declaration's `macro_modifier`, `!operator==(o)` a call, a `#define` in an
> enum a `preproc_def`, a group nested in a group read with its first branch active is read so too).
> A nullability macro after `*` with nothing after it (`const int* NONNULL`) came in fork.26 for aliases
> and template arguments and in fork.27 for casts, `sizeof` and `alignof`, with an abstract declarator of its own (as an alternative of
> `abstract_pointer_declarator` it would fork every `T *name` parameter). Cases in `test/corpus/fork_macros.txt`, `fork_cpp23.txt`, `fork_conditionals.txt`.
> **Ceiling:** without macro expansion the rest stays out of reach: upper-case macros inside expressions
> or declarations, or standing for members or statements in forms a lexical rule cannot tell apart from
> code (5.3% of the sample), conditionals splitting a construct where a structural group is valid (0.2% after fork.14), other preprocessor lines (0.9%),
> Linux tracepoint headers (0.7%), Objective-C headers named `.h` (0.7%).
> The remaining 5.7% is mostly lower-case macros (`__malloc`, `__TBB_override`), doc snippets that are not
> whole files, C headers using C++ keywords as names, assembly headers, plus a small tail of real gaps
> (`int C::*` as a template argument). Expect about 80–85% of valid C++ on
> macro-heavy code.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** grammar fixes + conform/tests diff, rebased onto upstream (and onto this
> monorepo's tree-sitter-c fork) when they move; each fix is dropped once upstream lands an
> equivalent.
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:** the
> `designator` of an initializer pair (`{ .a.b[2] = 1 }`), generated from the fork.24 tree-sitter-c.
> Trees and node types are the same; a query such as `(initializer_pair designator:
> (field_designator) @d)` now matches every one (runtimes up to 0.27 stop at the first child under a
> field on a hidden rule; tree-sitter#6042 fixes it on master). node-types: unchanged. Test:
> `tests/field_query.rs`. Parse states 15,022 → 15,023.
> **fork.26 (reported case): an annotation macro ending a pointer in an alias or a template argument**
> (`using p = const int* NN;`, `using f = int (*NN)(int);`, `using a = int (*NN)[3];`,
> `box<const int* NN>`, `static_cast<const char* NN>(v)`; `NN` a nullability macro such as `_Nonnull`),
> which fork.25 gave ERRORs for. There only a type can stand, and the type takes a declarator of its own:
> a pointer whose qualifiers may include a `macro_modifier`, alone or in parentheses before a parameter
> list or a size. (Casts, `sizeof` and `alignof`: fork.27, below.) Parameters and members keep the name reading
> (`void f(const char *NN)`), and an expression still wins where it is valid (`box<A * B>` stays
> `A * B`). node-types: additive (`abstract_pointer_declarator` may hold a `macro_modifier`). Case
> `test/corpus/fork_macros.txt` "(fork.26)". Parse states 15,023 → 15,135 (+0.7%).
> **fork.27: the same macro in casts, `sizeof` and `alignof`** (`(const char* NN)p`, `(char const* NN)p`,
> `(int* NN)p`, `(unsigned* NN)p`, `(int (*NN)(int))p`, `sizeof(int* NN)`, `alignof(const int* NN)`).
> The type there may also be `_macro_pointer_type_descriptor`, a type whose declarator ends in the macro,
> offered when the text in parentheses cannot be an expression: the type has a qualifier or is a built-in
> type. With a plain name, `(T * NN)` is also a product; keeping that reading beside the others at every
> such parenthesis pushed the right reading of long declarations past the parser's version limit
> (`U_CAPI UDate U_EXPORT2 f(ZTrans* t);` became macro declarators in 2 ICU files), so `(T* NN)p` stays an
> ERROR. Not in compound literals, where `(T* x) {` would also read a parameter list and a body.
> node-types: unchanged. Case `test/corpus/fork_macros.txt` "(fork.27)". Parse states 15,135 → 15,263
> (+0.8%). Real code, 3,000-file sample against fork.26: 0 regressions, 0 changed.
> **fork.28: speed, same trees**: the scanner of the fork.28 tree-sitter-c (`src/scanner.c`,
> `src/preproc.h`) leaves the blanks of a directive line to the grammar and reads a directive's name
> only as far as it must. On the files both parse cleanly: 5.5% fewer instructions, 3.9% fewer cycles
> (0.84× → 0.88× upstream tree-sitter-cpp 0.23.4). Trees identical on 20,000 files; parse states
> unchanged. Case `test/corpus/fork_conditionals.txt` "(fork.28)".
> **fork.28: OpenSSL's type macros.** `STACK_OF(X509) *chain`, `typedef LHASH_OF(CONF_VALUE)
> CONF_VALUES;`, `(STACK_OF(GENERAL_NAME) *)p`: wherever a type may stand, a `macro_type_specifier`
> whose name the scanner recognises (`src/known_macros.h`: `STACK_OF` or `LHASH_OF` before `(`), since
> C++ reads any other `F(T) *x` there as a call or a declarator; no new GLR split; also after an
> annotation macro, `__owur STACK_OF(X509_NAME) *names(void);`. From the fork.28
> tree-sitter-c, a macro declarator with an initializer at namespace scope (`static DEFINE_PER_CPU(int,
> irq) = -1;`; not in a block, where `range.dim(0) = {0, n, 1};` assigns a braced list), and not its
> `SYSCALL_DEFINE1(...) {` definition, which C++ reads as a constructor-like definition. More than one
> annotation macro after a function's parameters (`) SECP256K1_ARG_NONNULL(1) SECP256K1_ARG_NONNULL(2);`)
> stays out: a run of `NAME(args)` macro lines before a macro-headed definition would read as that
> function's annotations. node-types: `macro_type_specifier` joins the `type_specifier` supertype
> (fields that listed both now list `type_specifier`), `init_declarator`'s `declarator` may be a
> `call_expression`. Parse states 15,263 → 15,529 (+1.7%); instructions on clean files unchanged. Real
> code, 3,000-file sample against fork.27: 0 regressions, 49 files fixed, 0 changed. Cases
> `test/corpus/fork_macros.txt` "(fork.28)".
> **Upstream PR:** pending.

# tree-sitter-cpp

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-cpp/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-cpp)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-cpp)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-cpp)

C++ grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).

## References

- [Hyperlinked C++ BNF Grammar](http://www.nongnu.org/hcb/)
- [EBNF Syntax: C++](http://www.externsoft.ch/download/cpp-iso.html)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-cpp/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-cpp?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-cpp?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-cpp?logo=pypi&logoColor=ffd242

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
