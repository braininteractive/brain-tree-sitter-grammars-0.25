# VERSIONS.md — Grammar Manifest

**Publication model (2026-07-16):** the whole collection ships as a **single monorepo** — one grammar per top-level `tree-sitter-<lang>/` directory. Rust consumption: `<crate-name> = { git = "<monorepo-url>", tag = "v0.25.0-fork.2" }` — cargo locates the crate inside the repo by package name (crate names can differ from directory names; see the tables). The per-grammar tags listed below predate the monorepo merge; the authoritative tag is the monorepo-wide one — **latest: `v0.25.0-fork.31`**, which the moving tag `latest` follows (fork.13 to fork.31: see their sections below; `v0.25.0-fork.8` added Section I: 15 grammars — julia, fsharp (`tree-sitter-fsharp`, dual w/ LANGUAGE_SIGNATURE), perl (`ts-parser-perl`), powershell, elm, d, lua 0.5-line, md 0.5.3-line (dual block+inline), scss (modernized), prisma (`tree-sitter-prisma-io`), properties, jsonc-adjacent embedded-template (ERB/EJS), mustache, haml, commonlisp (`LANGUAGE_COMMONLISP`) — plus cmake and r regenerated to ABI 15, making the whole collection uniformly ABI 15; `v0.25.0-fork.7` added Section H: swift, nix, crystal, graphql; `v0.25.0-fork.6` = collision hardening: hcl C symbols renamed `tree_sitter_hcl`->`tree_sitter_hcl_ng` — same ast-grep latent collision as kotlin — and `links = "..."` keys added to both kotlin-ng and hcl so any future duplicate native symbol is a hard cargo error; `v0.25.0-fork.5` = fix set 2: kotlin C-symbol rename `tree_sitter_kotlin`->`tree_sitter_kotlin_ng` to end the link-time collision with crates.io `tree-sitter-kotlin-sg`; doxygen `///` support; sass `@each` bare comma-lists; neon comma-less multiline entities; `v0.25.0-fork.4` added Section G: zig, nim, dart; `v0.25.0-fork.3` = fix set: groovy named-args, vyper C scanner, abap LICENSE; `v0.25.0-fork.2` added the Section F crate-replacement forks; `v0.25.0-fork.1` = the original 48-grammar set). (Per-repo fork histories are archived locally, not published.)

## fork.31 — Batch: signs after internal commands, text beside variables in names, `for /f` sets over several lines (2026-12-23, tag `v0.25.0-fork.31`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

All changes are in Batch (`tree-sitter-batch`, crate `tree-sitter-cmd`).

- **A sign ends the name of an internal command.** The signs are `.` `:` `/` `\` `+` `(` `[` `]`. ECHO skips its sign
  and prints the rest, so the sign is an anonymous token and the text after it is the argument: `echo.`,
  `echo:usage: tool`, `echo(text (in parens)`. After any other internal command the sign starts the first argument:
  `cd..`, `cd\`, `dir/w`, `type.\notes.txt`. Before, the sign and the text up to the next blank were part of the
  `command_name`. A backslash ends the name only when the command takes a path, so `start\run.cmd` stays one name, and
  so does `echo.exe`. The name of a program that is one plain word is a leaf, with its signs (`tools/run`). A sign ends
  the keywords `goto`, `call` and `set` too (`call.\x.cmd`).
- **Plain text beside a variable in a name is a `text` node.** `tool%x%` holds `(text) (variable)`, `bin\run_%1.exe`
  holds `(text) (parameter) (text)`. This holds for command names, for the names in `goto` and `call :label` targets,
  and for the parts of a delayed reference with a percent reference inside (`!arr_%i%!`).
- **`for /f` sets over several lines.** The quotes of the command or string can stand on any line of the set, and the
  tree is the one of the same set on one line. A line break between the quotes separates words. A caret at a line end
  works as outside a set. `^^^|` leaves a literal bar for the inner command line, so it is one `escape_sequence`, and so
  is `^|` between `^"` quotes. A quote or a parenthesis inside `%name%` does not end the set (`%x:"=%`,
  `%ProgramFiles(x86)%`). The option `useback` is read like `usebackq`, as in cmd.
- **A label name ends at the first blank,** as cmd reads it, in the definition and in the target. The rest is
  `label_text`: `:sub  what it does` defines `sub`, `goto sub now` jumps to `sub`. A label line with a trailing blank
  was a `colon_comment` before. An expansion in the text after a target keeps its node.
- **A loop variable ends before punctuation.** `%%~nf.out` is the variable `%%~nf` and the text `.out`, and
  `%%ROOT%%\bin` ends in a `percent_literal` and the text `\bin`. Before, the sign was the name of the variable
  (`%%~nf.`, `%%\`), and so was the closing quote in `for /f %%i in ('type %%~f')`. A letter, a digit, `#`, `@` or `*`
  after the modifier letters is the name, as before.
- **A block ends at its `)` after a redirection in SET too.** `if a==b (set x=1 >nul) else (goto y)` has its ELSE
  branch. Before, `) else (goto y` was more text of the value.
- **Also fixed:** `call` and `goto` without a target outside `(...)` and `call :sub:x` were ERRORs. `@` before the
  command of a `for /f` set is a `quiet_statement`. Two bangs around a double quote are literal text
  (`if exist "!a" md "!a"`), not one reference, and the words between them are read as usual. `set "x=!x:"=!"` has the
  name and the operation of its reference. `%\n%` at the end of a macro line has its name.

node-types: new anonymous tokens `.` `/` `\` `+` `[` `]`. `bare_goto` and `bare_call` gain `redirect` and stand wherever
a command can. `substitution_pattern`, `substitution_replacement`, `substring_offset` and `substring_length` can hold
`text`. The `command` of `for_command` can be a `quiet_statement`. `label_reference` has at most one `name`, since a
redirection no longer splits it. Parse states 4,279 → 4,648, lexer states 241 → 248.

**Checks:** corpus tests (421), `cargo build` and `cargo test`, generation from `grammar.js` byte for byte,
`tree-sitter fuzz` with seeds 1 and 7, and real scripts against fork.30 (1,601 local ones and 994 of 38 public projects)
with AddressSanitizer: 0 regressions, 5 files fixed, 0 sanitizer findings. Of the 20 files that still have an error, 10
are REXX or OS/400 CL with a `.cmd` name, 7 hold a WSF or PowerShell script after the Batch part, and 3 have a broken
statement. Parsing takes about 5% longer than with fork.30.

## fork.30 — TypeScript type assertions as destructuring targets (2026-12-21, tag `v0.25.0-fork.30`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **TypeScript and TSX (`tree-sitter-typescript`).** A destructuring target may carry a type assertion:
  `[, x as T] = f()`, `[a satisfies U, ...r as V[]] = g()`, `({ k: o.p as T, ...rest as U } = h())`,
  `for ([d as T] of xs)` and, in typescript, `[<T>a] = f()`. tsc parses the left side as an array or object literal
  and looks through assertions when it checks the target, as for `(x as T) = 1`. Before, the whole left side became
  an `array` wrapped in a `non_null_expression` with a MISSING `!`. Not before a default: `[x as T = 1]` is a syntax
  error in tsc and stays an ERROR. Upstream 0.23.2 had the same gap. node-types: `array_pattern`, `pair_pattern.value`
  and `rest_pattern` may hold an `as_expression`, a `satisfies_expression` or (typescript) a `type_assertion`
  (additions only). Parse states 8,044 → 8,165 (typescript), 8,258 → 8,262 (tsx); lexers unchanged, under 300.

**Checks:** corpus tests (188), `cargo build` and `cargo test`, generation from `grammar.js` byte for byte,
`tree-sitter fuzz` with seeds 1, 2 and 3 for both parsers, and 3,000-file samples of `.ts` and `.tsx` against fork.29
with AddressSanitizer: 0 regressions, 2 files fixed, 0 changed trees, 0 sanitizer findings.

## fork.29 — JavaScript, TSX, Python, Thrift, Dockerfile and Elvish parse faster, trees unchanged (2026-12-21, tag `v0.25.0-fork.29`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

Above 300 main lexer states, `tree-sitter generate` turns compiler optimization off for the whole `parser.c`
(`#pragma clang optimize off`, GCC `O0`, MSVC `optimize("", off)`), which makes lexing about twice as slow. Five fork
parsers had crossed that line where upstream had not; all five are back under it. (C, C++, Bash, Ruby, CSS, C# and
SCSS carry the pragma upstream too.) Each of their lexers must now stay at 300 states or fewer.

- **JavaScript (`tree-sitter-javascript`) and TSX (`tree-sitter-typescript`).** The JSX string token for an `&` that
  starts no character reference (`title="R&D"`) overlapped `html_character_reference` and doubled its 44 states. The
  scanner now reads it (two hidden externals, one per quote, still aliased to `string_fragment`), with the same
  longest-match outcome. Lexer: JavaScript 331 → 285, tsx 342 → 296. Speed ×1.09 (JavaScript) and ×1.17 (`.tsx`)
  against fork.28, 0.95 and 0.97 of upstream's. typescript only renumbers its symbols.
- **Python (`tree-sitter-python`): runs of comments read once.** After a line break the scanner read every following
  whole-line comment to find the next line of code, then again for each comment the lexer took: N²/2 lines for a run
  of N. It now returns as soon as no INDENT, DEDENT or NEWLINE can come. 5,000 comment lines at the top of a module:
  2.9 s → 2.4 ms. Sample speed 0.96 → 1.01 of upstream's.
- **Thrift (`tree-sitter-thrift`).** Two fork tokens kept keywords out of the keyword lexer (the namespace-scope
  regex matched the 49 scope keywords; the dotted field-name token overlapped `cpp_type`). Undotted scopes and names
  are the identifier now (aliased as before), the tokens take only dotted names. Lexer 713 → 265, parse states
  946 → 949, ×1.19, level with upstream.
- **Dockerfile (`tree-sitter-dockerfile`).** The 19 case-insensitive instruction names (`FROM`, `run`, …) took a
  third of the lexer; the existing scanner reads them now, exactly as the regexes did. Lexer 349 → 242, about 5% fewer
  instructions per parse. Token symbol ids are renumbered (names unchanged).
- **Elvish (`tree-sitter-elvish`).** Barewords written right after another part (`$x.txt`, `&'a'b=`) shared lexer
  states with `number`, copying its automaton each time; a new small scanner reads them. The parameter list no longer
  needs a parameter-name token that always lost. Lexer 392 → 275, parse states 516 → 531, about 8% faster.

node-types: unchanged for all six. Trees: identical on every valid file compared. Error recovery on broken input can
differ in Thrift and Elvish (copies with one random edit: Thrift 5% of trees, 241 with less text under `ERROR` and 240 with more; Elvish
14%, mostly an extra final `"\n"` token).

**Checks:** corpus tests, `cargo build` and `cargo test`, generation from `grammar.js` byte for byte, `tree-sitter fuzz`
with seeds 1, 2 and 3, and local code against fork.28 with AddressSanitizer (3,000-file samples for JavaScript,
TypeScript and Python; every local Dockerfile, Thrift and Elvish file; whole trees with ranges compared): 0
regressions, 0 changed trees, 0 sanitizer findings. XML: every local file with an ERROR (649 of 182,319) is rejected
by xmllint as well.

## fork.28 — C and C++ faster, with kernel and OpenSSL macros; SQL dialect forms; Objective-C, LaTeX, PowerShell, make, Razor, Common Lisp, Vim and DTD fixes (2026-12-21, tag `v0.25.0-fork.28`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **C and C++ (`tree-sitter-c`, `tree-sitter-cpp`): faster, trees unchanged.** The external scanner runs before every
  token; it now gives up at once inside a preprocessor directive line (four fifths of its blank-skipping was there)
  and reads a directive name only as far as needed to tell a conditional. On code both parse cleanly, about 0.9 of
  the upstream crates' speed (from about 0.85, by instruction and cycle counts); identical trees on 20,000 files each.
- **C: kernel and OpenSSL macros.** Annotation calls after a definition's parameters (`__releases(&p->lock) {`,
  `__must_hold(…)`), `printk(KERN_INFO PFX "…")` and `"a" __stringify(X) "b"`, `static DEFINE_PER_CPU(int, x) = -1;`
  and `DECLARE_BITMAP(m, N) = { 0 };` as declarations, `SYSCALL_DEFINE0`–`6` and `COMPAT_SYSCALL_DEFINE0`–`6` heads as
  function definitions, `__owur STACK_OF(X) *f();`. node-types: `function_definition.type` is optional (as in C++),
  `init_declarator.declarator` and `concatenated_string` may hold a `call_expression`. Parse states 4,166 → 4,237.
- **C++: `STACK_OF(T)` and `LHASH_OF(T)` are macro types** wherever a type stands; `macro_type_specifier` joins the
  `type_specifier` supertype (fields that listed both list it alone: the same kinds). Parse states 15,263 → 15,529.
- **SQL (`tree-sitter-sql`): common forms of PostgreSQL, MySQL, SQLite and standard SQL.** Unary `+`/`-` on any
  operand, exponents (`1e10`), `<=>`, tables after a join (`JOIN b ON …, c`), `OFFSET` before `LIMIT`,
  `UPDATE … SET (a, b) = …`, `EXPLAIN PLAN FOR`, `DROP MATERIALIZED VIEW`/`SEQUENCE` lists, `PREPARE p(types)`,
  `ALTER COLUMN c TYPE …`/`RESTART`, `ALTER SEQUENCE s RESTART`, `IDENTITY(1,1)`, an empty PL/pgSQL `DECLARE`, several
  statements in a `$$` body, SQLite table and type names in single quotes. A sign right before digits belongs to the
  number (`-1` is one `literal`). Local `.sql` files: 88.6% → 89.7% of valid files parse clean. Parse states
  36,043 → 35,332.
- **Objective-C (`tree-sitter-objc`).** An argument-less macro after a method's selector is an `attribute_macro`
  (`- (id)init NS_DESIGNATED_INITIALIZER;`); `#ifdef` around methods in `@implementation`/`@interface`; attributes
  before an initializer (`int r __unused = f();`); a stray `;` after a function; `#if __has_include("x.h")`. A new
  scanner reads an uppercase word starting a member as a macro member only before `(`, so `NS_INLINE void f(void) {}`,
  `MY_TYPE *x;` and `NS_VALID_UNTIL_END_OF_SCOPE id y;` are declarations again; `NS_ASSUME_NONNULL_BEGIN`/`END`
  inside containers. 96.3% → 97.0% of valid files. node-types: additions. Parse states 7,519 → 7,867.
- **LaTeX (`tree-sitter-latex`).** An environment begun inside a macro body ends where the group closes
  (`\def\x{\end{tabular}\begin{tabular}…}`), `\cite*` may end a body without keys, `#1` and macros stand in typed
  arguments (`\refstepcounter{#1}`, `\setcounter{x}{\@listdepth}`), `\item[]` and any bracket label, `\stepcounter\@mpfn`,
  `\let\x=.`, `^^J`, `\newenvironment{x}[1][0]` (field `default`), commas in `\author`. 66.1% → 94.6% of valid files.
  node-types: `generic_environment.end`, `math_environment.end` and `citation.keys` become optional (they are absent
  only where the text was an ERROR before), plus additions. Parse states +2.8% (large states).
- **Smaller fixes.** PowerShell: a dash word starting a command after a blank line ends a continuation is a
  `command_name` (`-not`, `-join` stay operators). make: a comma inside a list item (`.PHONY: a, b`). Razor: `@code`
  used as a name (`<h1>Error @code</h1>`). Common Lisp: `^` is a symbol character (`(^ x y)`). Vim: keywords with
  `-` (`syn keyword g js-implicit`). XML/DTD: a parameter-entity reference as an entity's definition
  (`<!ENTITY % m.mod %m.decl;>`). node-types: unchanged except `PEDecl` may hold a `PEReference`.

**Checks:** corpus tests, `cargo build`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` with seeds 1, 2
and 3, and local code against fork.27 (3,000–20,000-file samples per grammar; AddressSanitizer where a scanner changed):
0 regressions, 0 sanitizer findings; every changed tree was read. Each remaining file with an ERROR in the main
grammars was checked: almost all are not valid input for the grammar (other formats, templates, test fixtures,
broken files) by the language's own tools.

## fork.27 — JavaScript arrow functions as for-in initializers; C++ annotation macros after `*` in casts, `sizeof` and `alignof` (2026-12-20, tag `v0.25.0-fork.27`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **JavaScript (`tree-sitter-javascript`): an arrow function as the initializer of `for (var x = … in o)`.**
  `for (var f = () => 1 in q)`, `for (var g = x => x in q)` and `for (var k = () => {} in q)` were ERRORs. The
  arrow's concise body is in-free there too, as ECMAScript writes it (ConciseBody[~In]), so the `in` ends the
  initializer; trees name the node `arrow_function` as usual. Elsewhere `x => x in o` keeps `x in o` as the body.
  node-types unchanged. Parse states 2,451 → 2,517 (+2.7%). TypeScript parsers unchanged.
- **C++ (`tree-sitter-cpp`): an annotation macro ending a pointer in casts, `sizeof` and `alignof`**, such as a
  nullability macro: `(const char* NN)p`, `(char const* NN)p`, `(int* NN)p`, `(unsigned* NN)p`,
  `(int (*NN)(int))p`, `sizeof(int* NN)` and `alignof(const int* NN)` were ERRORs. The macro reading is offered
  where the text in parentheses cannot be an expression: the type has a qualifier or is a built-in type. With a
  plain name, `(T * NN)` is also a product, and keeping both readings pushed the right reading of long declarations
  past the parser's version limit, so `(T* NN)p` stays an ERROR. Not in compound literals. node-types unchanged.
  Parse states 15,135 → 15,263 (+0.8%).

**Checks:** corpus tests, `cargo build`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` with seeds 1, 2
and 3 (JavaScript, C++), and local code against fork.26 (3,000-file samples per grammar): 0 regressions, 0 trees
changed. No scanner changed.

## fork.26 — JavaScript arrow functions end the statement at a line break; for-in initializers; C++ annotation macros after `*`; Batch percent references inside delayed ones (2026-12-20, tag `v0.25.0-fork.26`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **JavaScript (`tree-sitter-javascript`) and TypeScript (`tree-sitter-typescript`, both dialects): an arrow function
  with a block body ends its statement at a line break.** An arrow function is an AssignmentExpression, which no
  operator, call, member access or template can continue. After `() => {}`, a line break followed by anything but
  `,` `)` `]` `:` `;` `}` starts the next statement: `const f = () => {}` + line break + `/=+/.test(s)` is a regex
  call (it was an ERROR, `/=` read as an assignment), and `x = () => {}` + line break + `/a/g.test(y)` is no longer
  two divisions. The scanner keeps the decision in its serialized state, so incremental parses agree.
  node-types unchanged. Parse states: javascript +30, typescript and tsx +30 each.
- **JavaScript: the initializer of `for (var x = … in o)`** (Annex B.3.5) is an in-free expression, as ECMAScript
  writes it (AssignmentExpression[~In]): `for (var x = y = z in q)`, `a || b`, `a ? b : c` and `y += z` there were
  ERRORs. node-types: `for_in_statement.value` lists the members of `expression` one by one (the same kinds).
  Parse states 2,392 → 2,451. Not taken in TypeScript: tsc rejects any initializer there. Not yet: an arrow
  function as that initializer.
- **C++ (`tree-sitter-cpp`): an annotation macro ending a pointer in an alias or a template argument**, such as a
  nullability macro: `using p = const int* NN;`, `using f = int (*NN)(int);`, `box<const int* NN>`,
  `static_cast<const char* NN>(v)` were ERRORs. There the type takes a declarator of its own whose pointer may end
  with a `macro_modifier`; parameters and members keep the name reading, and an expression still wins where it is
  valid (`box<A * B>`). Not in casts or `sizeof`, where the extra readings crowded out the right one in long
  declarations. node-types: additive. Parse states 15,023 → 15,135 (+0.7%).
- **Batch (`tree-sitter-batch`): percent references inside a delayed reference are their own nodes**, as cmd expands
  them first (phase 1 before phase 5): `!s:~%i%,1!` holds a `variable` in its `substring_offset`, `!s:%a%=%b%!` one
  in its pattern and its replacement, `!%name%!` one in its `variable_name`. node-types: additions only. Parse
  states 4,222 → 4,279 (+1.4%).

**Checks:** corpus tests, `cargo build`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` with seeds 1, 2
and 3 (JavaScript, TypeScript, TSX, C++, Batch), and local code against fork.25 under AddressSanitizer (3,000-file
samples, all 1,585 Batch scripts): 0 regressions, 0 findings.

## fork.25 — new zsh and XML/DTD grammars; Dart checked against the Dart analyzer; two Bash faults (2026-12-20, tag `v0.25.0-fork.25`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **zsh (`tree-sitter-zsh`, new; crate `tree-sitter-zsh`, constant `LANGUAGE`).** Derived from this collection's
  tree-sitter-bash (upstream `a06c2e4`), so every kind and field shared with Bash is the same; zsh-only syntax has its
  own kinds: expansion flags, nested expansions, prefix operators and modifiers (`${(f)x}`, `${^a}`, `${x:t}`,
  `${x:|y}`), unbraced subscripts and subscript flags (`$a[1,-1]`, `$a[(r)x]`), glob qualifiers and flags (`*(.om[1])`,
  `(#i)x`, `<1-10>`), `repeat`, `foreach`, `for x (…)`, short loop and `if` bodies, `case x {…}`, `always`, anonymous
  functions, several function names, `&|` / `&!`, floats and `[#16]` in arithmetic, `=(cmd)`, `>!` / `>>|`. New kinds:
  `always_statement`, `anonymous_function`, `call_expression`, `expansion_flags`, `glob_flags`, `glob_qualifiers`,
  `modifier`, `output_base`, `repeat_statement`, `subscript_flags`. Public code: 2,450 of the 2,528 files `zsh -n`
  accepts parse without error (96.9%). Known gaps are listed in its README. parser.c is 52 MB (24,366 states).
- **XML (`tree-sitter-xml`, new; crate `tree-sitter-xml`, constants `LANGUAGE_XML` and `LANGUAGE_DTD`).** From
  tree-sitter-grammars/tree-sitter-xml `5000ae8`, with 22 fixes: non-ASCII names, processing instructions, CDATA
  edge cases in linear time, character and BOM rules, DTD entity values, notations, required attribute defaults,
  IGNORE sections. On 36,406 local files, 35,707 of the 35,709 that xmllint accepts parse without error, and every
  comparable tree agrees with expat. UTF-8 and UTF-16 are read natively; other encodings must be transcoded first.
- **Dart (`tree-sitter-dart`).** Rebased onto upstream `0038280` (primary and concise constructors, record types need
  a comma), then checked against the Dart analyzer (`parseString`): agreement on the SDK's `tests/language` rises from
  96.40% to 99.98%, on 16,383 files of 16 public projects all but one agree. `<` after an expression opens type
  arguments only where the analyzer does (`List<int>.filled(…)`, about 330 local calls, was a comparison); an arrow
  body takes the whole cascade; patterns gain `logical_or_pattern`, `logical_and_pattern` and `relational_pattern`.
  node-types: breaking changes listed in `tools/release-accepted-changes.txt`. Parse states 4,196 → 4,026.
- **Bash (`tree-sitter-bash`), also in zsh.** A single-quoted part of a `=~` regex is literal up to its closing quote
  (`[[ $l =~ '^  ([^ ]+) \(([^)]+)\)' ]]` gave a MISSING `]]`); redirections with no command may end with a
  here-document (`>&2 <<-EOF`, `2>&1 <<EOF`). node-types unchanged; parse states 13,636 → 12,927.

**Checks:** corpus tests, `cargo test`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` with seeds 1, 2
and 3, and local code under AddressSanitizer (Bash 3,000 files against fork.24: 0 regressions, 0 changed; zsh, XML
and Dart: no crash, no finding).

## fork.24 — PHP template text inside its block; Batch variable parts and `for /f` commands; Bash here-document text; query fields on every child (2026-12-19, tag `v0.25.0-fork.24`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **PHP (`tree-sitter-php`), text at the end of a block written with a colon.** `?>text<?php` before `endif`, `else:`,
  `elseif`, `endwhile`, `endforeach`, `endfor`, `enddeclare` or the next `case` was placed after the block, in the
  statement (a trailing extra leaves its node). It is now a `text_interpolation` inside the `colon_block`,
  `case_statement` or `default_statement` that holds it, as PHP's parser reads inline HTML as a statement of the list.
  `for … : … endfor` and `declare … : … enddeclare` now have `body: (colon_block)`, like `if`, `while` and `foreach`
  (their statements were direct children of the statement). node-types: additions only. Parse states +9.97%.
- **Batch (`tree-sitter-batch`).**
  - A variable read has parts: `%x%` and `!x!` hold `name: (variable_name)`, the kind `set` uses for the write;
    `%x:a=b%` adds `operation: (variable_substitution pattern: … replacement: …)`, `%x:~0,3%` adds
    `operation: (variable_substring offset: … length: …)`; `%1` and `%~1` hold `number: (parameter_number)`, and
    `%~dp0` / `%~$PATH:1` also `modifiers: (parameter_modifiers)` and `search: (parameter_search)`.
  - `for /f` sets: `('…')` is a `for_command` holding the parsed command (pipelines and lists with `^|`, `^&`, `2^>nul`),
    `("…")` a `for_string`; with `usebackq` in the options, `` (`…`) `` is the `for_command`, `('…')` the string and
    `("…")` a `for_file_name`. The quotes may stand on their own lines; inner quotes stay in their words.
  - Reviewed independently against cmd's parsing rules; on the 1,585 local scripts no file parses worse and, with the
    new nodes folded back, every tree equals fork.23's. Parse states 2,727 → 4,222 (+55%, approved): every place an
    expansion can stand now holds its parts. Speed unchanged. node-types: additions only.
  - Not yet: a percent reference inside a delayed one (`!s:~%i%,1!`) stays text.
- **Bash (`tree-sitter-bash`), here-document text.** In a body that holds an expansion, every stretch of text is a
  `heredoc_content` with its real range, the text before the first expansion included and the line feed after the
  last one (it was hidden, or zero-width on the delimiter line). The delimiter must be a whole line. node-types
  unchanged; parse states +0.8%.
- **Query fields on every child (Bash, C, C++, C#, CSS, Dockerfile, Go, Java, JavaScript, TypeScript, TSX, Python,
  T-SQL).** Released tree-sitter runtimes (through 0.27.1) match a query field only on the first child when the field
  wraps a repeat (`field('value', repeat1(…))`), although every child shows the field; upstream fixed it on master
  (tree-sitter#6042). These grammars now put the field on each child (`repeat1(field('value', …))`), so a pattern such as
  `(for_statement value: (word) @w)` captures every child on any runtime. Trees and node-types are unchanged; each
  crate has a `tests/field_query.rs` check. Kept as they were: Bash's three here-document `redirect` fields (+18.7%
  states to move).

**Checks:** corpus tests, `cargo test`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` (three seeds where
a scanner changed: Bash, Batch), and local code against fork.23 (Batch on all 1,585 scripts under AddressSanitizer;
the others on samples of 1,000 to 3,000 files): no file parses worse.

## fork.23 — reported C, C++, TypeScript and JavaScript faults; Bash, Ruby and CSS requests (2026-12-14, tag `v0.25.0-fork.23`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

**Faults reported against fork.19 to fork.22** (each reported text now parses with no ERROR or MISSING node, and each
control stays clean; every text is accepted by clang, clang++, node or tsc):
- **C (`tree-sitter-c`).** Conditional-compilation groups that no structural reading can hold (an `#if` branch that
  closes or opens a block, an `#else` / `#endif` before a block) are read with their first branch active, using the
  fork.14 conditional nodes unchanged (the scanner reads a group ahead, at most 4 KiB); `#define`, `#undef` and
  `#include` lines between enumerators; a `/* */` comment inside a `#define` value belongs to its `preproc_arg`; an
  attribute alone in an `if`; `#if HAVE(gnu::target)` holds an `attribute`.
- **C++ (`tree-sitter-cpp`), 17 of 18 shapes.** Macros the parser cannot expand, each read as a `macro_modifier` or
  `macro_type_specifier` only where nothing else parses (negative dynamic precedence): before a declaration with a
  qualified type, after a function declarator (declaration or definition), after an alias name, before a constructor
  or conversion operator in a class, before an `if` condition, as a type (`const EW(Sym) *s`), as a template parameter;
  a top-level macro call with two-word type arguments or continued by `->`. Also explicit operator and destructor calls
  (`a.operator int()`, `operator++()`, `p->A::~A()`; `operator_name` gains the field `type`), an unnamed pointer template
  parameter with a default (`T* = nullptr`), `typename T::tag{}` and `using typename B::x;`.
  - Not yet (README Known gaps): a macro after `*` with nothing after it (`const int* NN`, `box<const int* NN>`).
- **TypeScript and TSX.** `left < 0 ||` + line break + `right > (w || 1)` was read as a call with type arguments: a
  union could start with `|` on its right operand, so `0 || right` passed as a type. As in tsc, a leading `|` or `&` now
  starts only a whole type; the text is two comparisons. `A | | B` is now an error, as in tsc.
- **JavaScript, a class field followed by `*` or `[` on the next line** (`p` + `*a(){}`): a field, then a method;
  TypeScript gets the `*` form. Still open: `for (var x = a = b in o)` and a regex starting with `=` on the line after
  an arrow body (README Known gaps).

**Requests:**
- **Bash:** a tilde-prefix after `:` in an assignment value is a `tilde_expansion` too (`x=a:~/b`, `PATH=~/bin:~/x`), as
  bash expands it; `echo a:~/b` and quoted forms keep their trees.
- **Ruby:** in single quotes, `%q`, `%w`, `%i`, `%s` and `:'…'`, the escapes `\\` and the escaped delimiter are
  `escape_sequence` nodes, as in double quotes; every other backslash stays text, as Ruby keeps it.
- **CSS:** `/` is a separator between values outside math functions, as CSS Values defines it (`font: 12px/1.5`,
  `grid-area: 1 / 2 / 3 / 4`, `rgb(0 0 0 / 50%)`): the values stand side by side with an anonymous `/`. Inside `calc()`,
  `min()`, `max()`, `clamp()` and the other math functions it stays a `binary_expression`. SCSS and Less are unchanged.

**node-types:** additions only (`operator_name.type`; TypeScript's `type` lists `union_type`, `intersection_type` and
`conditional_type` directly; `function_parameter.value` in CSS may hold `/`). Parse states: C +2.3%, C++ +4.9%,
JavaScript +2.1%, TypeScript +1.0%, TSX +0.9%, Bash +1.6%, CSS +3.0%, Ruby unchanged.

**Checks:** corpus tests, `cargo test`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` on one seed (C++
fails one case that fork.22 also fails), and a 3,000-file sample of local code per grammar against fork.22: no file
parses worse; files fixed: C 71, C++ 111. The trees that change are those of the fixes above (CSS 153 files, Ruby 48).

## fork.22 — TypeScript gets the JavaScript fixes; SQL, PL/SQL and T-SQL (2026-12-13, tag `v0.25.0-fork.22`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **TypeScript and TSX (`tree-sitter-typescript`).** The JavaScript fixes of fork.21 come to both parsers wherever
  the TypeScript compiler's own parser (6.0.3, `parseDiagnostics`) accepts the form: a parenthesized destructuring
  target, `yield` as a name, a NUL byte in a string, a block comment holding a line break, a call as an assignment
  target, import attributes on the next line, `let` + line break + a pattern, `export default function(){}` followed by
  a statement, `for (async of => 1;;)`, `for (using of of);`, `07.x` (the tree TypeScript builds, which also warns about
  the octal literal) and `await /=/g`. `<!--` is not a comment in TypeScript (it reads `1 <!-- c` as `1 < !--c`), so
  that fix stays JavaScript-only. The README gives the generation command (`NODE_PATH=../.. tree-sitter generate`).
  node-types: additions only, as in JavaScript. Parse states +2.2% (TypeScript) and +2.1% (TSX).
- **SQL (`tree-sitter-sql`).** MySQL stored programs: routine bodies (`BEGIN … END`, which fork.21 kept as one unparsed
  node) are parsed statement by statement: `DECLARE` (variables, conditions, cursors, handlers), `IF` / `CASE`, labeled
  `LOOP` / `WHILE` / `REPEAT`, `LEAVE`, `ITERATE`, `RETURN`, `OPEN` / `FETCH` / `CLOSE`, `SIGNAL`; MySQL
  `JSON_TABLE` and `CAST(x AS SIGNED|UNSIGNED)`. `INTO`, `INTERSECT` and `NOT` are reserved words, as in PostgreSQL,
  MySQL and SQLite. Parse states −3.6%; node-types additions only.
  - Real code against fork.21: 186 files fixed. 26 valid MySQL files that were clean only because their routine body
    was one unparsed node now show an error inside that body, from two forms not supported yet (README Known gaps): a
    trailing `SELECT … WHERE … INTO var`, and `IF((SELECT …) > 0)`.
- **PL/SQL (`tree-sitter-plsql`).** Oracle queries, DDL, PL/SQL and SQL*Plus: `WITH` lists and `WITH FUNCTION`,
  `COUNT(DISTINCT x)`, `> ALL` / `= ANY`, `AS OF` and `VERSIONS BETWEEN`, `PIVOT` / `UNPIVOT`, `TABLE(subquery)`,
  materialized views and their logs, tablespaces, `ANALYZE`, package initialization parts, system triggers, function
  properties (`AUTHID`, `PARALLEL_ENABLE`, `RESULT_CACHE`, `SQL_MACRO`), SQL*Plus command abbreviations and a SQL*Plus
  scanner for `/` and `.` lines. Real code against fork.21: 1,446 → 3,877 of 10,748 files clean, no file parses worse.
  Parse states +20% (approved budget); the whole corpus parses faster (90 s → 63 s). node-types: additions only.
- **T-SQL (`tree-sitter-tsql`).** Reworked for size (22,944 → 16,028 states, parser.c 41.7 → 41.4 MiB) and extended: real
  code against fork.21, 3,538 → 4,870 of 10,748 files clean, 1,327 fixed; the 5 files that now show an error are not
  T-SQL (PostgreSQL, MySQL dumps). node-types: additions only.

**Checks:** corpus tests, `cargo test`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` on one seed, and
real code against fork.21 (TypeScript and TSX on a 3,000-file sample; the three SQL grammars on all 10,748 local
`.sql` files).

## fork.21 — reported Bash, JavaScript, PHP and Rust faults and requests (2026-12-13, tag `v0.25.0-fork.21`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

**Faults reported against fork.19 and fork.20** (each reported text now parses with no ERROR or MISSING node, and each
control stays clean):
- **Bash, `$#` followed by a name in arithmetic** (`dir=${p:2+$#n+7}`; `bash -n` accepts it): bash expands the text,
  then evaluates it, so an expansion followed by a name is one operand, `(concatenation (simple_expansion) (word))`;
  digits alone stay a `number`. Holds in `${s:off:len}`, `(( ))`, `$(( ))` and C-style `for` heads.
- **Bash, a here-document sent to the background** (`cat <<EOF &`): an `asynchronous_command` that closes after the
  here-document's body; the `&` stays inside `heredoc_redirect`, as `&&`, `||` and `|` do there. Not yet: two
  here-documents on one line, and `cat <<EOF & b`.
- **JavaScript, 12 forms that `node --check` accepts:** a parenthesized target in a destructuring pattern (`[(a)] = t`);
  `yield` as a name outside generators (parameters, bindings, labels; an arrow body `=> yield` stays a
  `yield_expression`); a NUL byte inside a string; a block comment holding a line break ends a statement; a call as an
  assignment target (`f() = 4`, Annex B); import attributes on the next line; `let`, a line break, then a pattern;
  `export default function(){}` or `class {}` followed by a statement; `for (async of => 1;;)`; `for (using of of);`;
  `07.x`; a regex starting with `=` after `await`.
  - Trees that change: `let`, a line break, then a name is a `lexical_declaration` (as V8 reads it); a `;` after
    `export default function(){}` is an `empty_statement`, as after a named function.
  - Not yet (README Known gaps): a regex starting with `=` on the line after an arrow body; a class field followed by
    a `*` method on the next line; `for (var x = a = b in o)`.

**Requests:**
- **Bash, tilde expansion:** a `~` prefix that bash expands (`~`, `~user`, `~+`, `~-`) at the start of an unquoted word
  is a `tilde_expansion` node: `x=~/b` gives `(concatenation (tilde_expansion) (word))`. Quoted `"~/d"` and `a~b` keep
  their trees. Not yet: after `:` in an assignment value (`x=a:~/b`), in `case` patterns, in `${v:-~}`.
- **PHP, array elements:** `array_element_initializer` has the fields `key` and `value` (also `yield $k => $v`); a
  spread stays an unnamed `variadic_unpacking`.
- **PHP, the printing tag:** the statement after `<?=` is an `echo_statement`, since PHP's lexer hands `<?=` to its
  parser as `echo`; the tag stays a `php_tag`. Several values keep a `sequence_expression`, as `<?php echo $a, $b;` does.
- **Rust, frontmatter** (RFC 3503, unstable in rustc 1.91): at the head of a file, after an optional byte-order mark and
  `#!` line, a `frontmatter` node with an optional `frontmatter_info_string` and a `frontmatter_content` (injected as
  TOML), named as in upstream tree-sitter-rust's open pull request. Dashes anywhere else keep their trees.

**node-types:** additions (`tilde_expansion`; `frontmatter` and its children; `call_expression` as an assignment's
`left`; `parenthesized_expression` in patterns), plus the PHP change listed in `tools/release-accepted-changes.txt`.
Parse states: Bash +2.0%, JavaScript +3.4%, PHP −0.2%, Rust +0.2%.

**Checks:** corpus tests, `cargo test`, generation from `grammar.js` byte for byte. Bash, PHP and Rust: `tree-sitter
fuzz` on three seeds and the whole local corpus against fork.20 under AddressSanitizer; no file parses worse, and the
trees that change differ only by the new nodes and fields (Bash 342 trees by `tilde_expansion`; PHP 479 `<?=`
statements, plus the new fields). JavaScript: `tree-sitter fuzz` on one seed and a 3,000-file sample against fork.20;
no file parses worse. TypeScript is unchanged: its grammar is generated separately and still has these faults.

## fork.20 — reported Bash and JavaScript faults fixed; Dockerfile, Liquid, Groovy and 17 more grammars (2026-12-07, tag `v0.25.0-fork.20`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

**Faults reported against fork.19** (each reported text now parses with no ERROR or MISSING node, and each control stays
clean):
- **Bash, `$#` followed by a digit in arithmetic** (`(( n = $#1 - 1 ))`): an expansion followed by digits is one operand,
  `(concatenation (simple_expansion) (number))`, in `(( ))`, `$(( ))`, `$[ ]`, C-style `for` heads and `${s:off:len}`.
- **Bash, a zsh-only expansion that bash never runs** (`unset ${(M)x}`; `bash -n` accepts it): an expansion whose
  inside starts no form the grammar knows holds an `opaque_expansion_body` (its content is not analysed), ending where
  bash's reader ends it; no known form changes.
- **Bash, statements sent to the background:** a statement ended by `&` is an `asynchronous_command` (field `body`), as
  the bash manual calls it: a command, pipeline, whole `&&` / `||` list, compound command or subshell. On the local
  corpus 3,660 statements change, each only by this wrapper; no file parses worse.
- **JavaScript, `<!--` after an expression** (`var v = 1 <!-- one two`): a single-line comment, as ECMAScript Annex B
  reads scripts (a module would read `<`, `!`, `--`; the grammar takes the script reading). 11 local files change,
  each to its own text with `//` for `<!--`; no file parses worse on 241,611 files.

- **Dockerfile (`tree-sitter-dockerfile`).** Checked against BuildKit's parser (`frontend/dockerfile/parser` and
  `instructions`, v0.35) on each instruction's keyword, lines, flags, exec or shell form, heredocs and arguments; five
  rounds of fresh projects until two rounds found nothing new. Local corpus: 3,921 → 3,948 of 3,958 files read alike
  (the 10 left are BuildKit's own test file with flags on CMD).
  - Fixes as BuildKit reads them, among others: the exec (JSON) form of `COPY` / `ADD`; blanks between `<<` and a
    heredoc word (`cat << EOF`), while `<<<` and a bare `<<` start none (README fork.20 block).
  - node-types: additions only (`copy_instruction` / `add_instruction` may hold a `json_string_array`). Parse table
    459 → 415 states; speed unchanged.
  - Real code against fork.19: 12 files that parsed clean now show an error, and BuildKit rejects every one of them (10
    copies of its own negative test `shykes-nested-json`, 2 copies of a tutorial whose `RUN cat << EOT` heredoc never
    ends). No other file parses worse; AddressSanitizer finds nothing.
- **Liquid (`tree-sitter-liquid`).** Checked against the Liquid gem 5.14 (`Liquid::Template.parse`, strict mode, never
  rendered) on real themes and sites (26 rounds, 10,219 files: Shopify themes, Jekyll sites, DotLiquid templates) until
  the last rounds found nothing new.
  - The bodies of `{% schema %}`, `{% javascript %}` and `{% stylesheet %}` are raw text, as Shopify treats them
    (Liquid is not rendered there); a `case` may hold several `{% else %}`; a lookup may start with brackets
    (`[name]`); custom tags with arguments, `render` / `include` arguments, Jekyll include paths with `{{ var }}`.
  - Text never starts with white space (as in tree-sitter-html): white space between and after tags is no node, and a
    tag no longer starts at the white space before it. This also fixes incremental reparsing (`tree-sitter fuzz`
    passes on six seeds). A run of 100,000 `{` parses in 0.01 s (11 to 13 s before).
  - node-types: additions, plus the changes listed in `tools/release-accepted-changes.txt` (the three raw bodies hold
    one content node; `case_statement.alternative` is multiple; `access.receiver` is optional).
  - Real code: 68 of 68 local files clean, as before; 37 trees change (white space, long text runs now one node). Parse
    table 1,320 → 1,000 states; parsing 12% faster on the corpus and about three times faster on Shopify themes.

- **Groovy (`tree-sitter-groovy`, also Gradle scripts and Jenkinsfiles).** Checked against Groovy's own parser
  (GroovyParser) in 20 rounds of fresh projects (Gradle, Grails, Jenkins and its shared libraries, Spock, Micronaut and
  others) until two rounds in a row found nothing new. Statements and commands are read as Groovy reads them (the
  scanner supplies Groovy's statement and command rules: `String x` declares, `foo bar` calls, a leading operator
  continues the line); lambda parameter defaults, `def final x`, `catch (final e)`, `var` on parameters.
  - Trees identical to GroovyParser's on 6,397 of the 6,397 valid local files (1,576 in fork.19).
  - node-types: additions only. Parse table 5,741 → 5,723 states; parsing about 19% faster.
  - Real code against fork.19: no file parses worse; 4,837 trees change, each toward GroovyParser's tree;
    AddressSanitizer finds nothing.

- **Seventeen more grammars** whose fork.15 work was finished or near finished: D, Zig, Nim, Crystal, Elm, F#, ABAP,
  COBOL, Fortran, MATLAB, Ragel, Elvish, Pug, Mustache, just, Ninja and Perl (and a licence header in Doxygen and JSDoc).
  Each README's fork.20 block names the parser it was checked against, the fixes and what is left; not all of them
  finished their rounds of fresh projects, and each ships because every release check passes: corpus tests, `cargo
  test`, generation from `grammar.js` byte for byte, `tree-sitter fuzz` on three seeds where the scanner changed (Fortran
  and Nim fail the same fuzz cases as in fork.19), and the local corpus against fork.19 under AddressSanitizer, where no
  valid file parses worse (one Pug lexer error test, which Pug rejects, now shows its error). Files fixed: Ragel 56,
  Elvish 6, Nim 4, Pug 2. node-types changes that are not additions are in `tools/release-accepted-changes.txt`: F#
  (rebased onto upstream 2e040fe; the signature parser drops 13 implementation-only kinds), Pug (a bare `doctype`),
  Elvish (an empty `{ }` body). Astro stays at fork.19 (its new version timed out under `tree-sitter fuzz`).

## fork.19 — build files and templates checked against their own parsers; Batch lone `)` (2026-12-07, tag `v0.25.0-fork.19`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

Fourteen more grammars, each compared on real code with its language's own parser in rounds of fresh public projects,
most until two rounds in a row found nothing new (each README's fork.19 block has the reference, the rounds, every fix
and what is left). Every grammar was regenerated from its `grammar.js` and gives the committed sources byte for byte; each
passes its corpus, `cargo test` and, where the scanner changed, `tree-sitter fuzz` on three seeds; AddressSanitizer
finds nothing on the local corpus.

| grammar | compared with | local corpus against fork.18 |
|---|---|---|
| make | GNU make 4.4.1 (its own test suite: 761 → 811 of 877 accepted files read alike) | 9,242 of 9,245 clean; 5 fixed, 0 worse; 1,737 trees changed |
| cmake | cmakelang 0.6.13 (20 projects, 16,869 files) | 1,213 of 1,219 clean; 0 worse; 36 trees changed |
| hcl (and its Terraform dialect) | hclsyntax (hashicorp/hcl v2.25) | 3,791 of 3,830 clean; 0 worse; 2 trees changed; node-types identical |
| nginx | crossplane 0.5.8 | no local files |
| starlark | starlark-go `syntax.Parse` | 20,000 of 20,000 clean; no tree changed |
| nix | rnix-parser 0.15.1 (26 projects, 60,740 files) | 163 of 163 clean; no tree changed |
| ssh-config | paramiko 5.1.0 `SSHConfig.parse` | no local files |
| jinja2 | Jinja 3.1.6 `Environment.parse` | 2,330 of 2,330 clean; 585 trees changed |
| twig | Twig 3.31.1 (tokenize and parse) | 760 of 760 clean; 660 trees changed (white space between tags is `content`) |
| blade | Laravel 13's `BladeCompiler` | 374 of 375 clean; 0 worse; 39 trees changed; parse table 7,352 → 5,333 states |
| embedded-template (ERB / EJS) | Ruby 4.0's ERB and EJS tag scans | 633 of 633 clean; no tree changed |
| go-template | Go's `text/template/parse` (Go 1.27) | 2,451 of 2,459 clean; 1 fixed, 0 worse |
| freemarker | FreeMarker 2.3.34 (parse only) | 3,850 of 3,854 clean; 0 worse; 8 trees changed |
| jsp | Apache Jasper (Tomcat 9.0) | 4,703 of 4,711 clean; 2 fixed, 2 worse (below); 4,050 trees changed (directive structure) |

- **Known limit (JSP):** two Tomcat test pages switch EL off (`isELIgnored`, `deferredSyntaxAllowedAsLiteral`), so their
  `${…}` / `#{…}` text is literal; the grammar always reads it as EL, and these two pages now show errors.
- **Trees that change on purpose** are listed in each README; node-types changes that are not purely additions are in
  `tools/release-accepted-changes.txt`: Jinja's `inline` kind and the anonymous `##` / `end…` tokens are gone (a `##`
  line is content unless a line-comment prefix is set), and Blade's `verbatim` holds one `text` node.
- Liquid stays at fork.18: its new version fails incremental reparsing (`tree-sitter fuzz`) on comments and raw bodies.

- **Batch: a `)` alone on its line, with no block open, is an `empty_paren_comment`.** cmd reads such a `)` like a REM
  when the parser looks for a command and no parenthesis is open (the documented phase-2 rule that `paren_comment`
  already follows for `) text`); fork.18 gave an ERROR. A `)` inside a block still closes it, and `) text` stays a
  `paren_comment`.
  - node-types: additions only (new kind `empty_paren_comment`, a child of `program` and `block`).
  - The upstream recovery test "unmatched close does not change later block depth" is corrected in place.
  - Real code: the 4 copies of WildFly's `standalone.bat` now parse clean; 1,580 of the 1,585 local `.bat` / `.cmd`
    files parse with no ERROR or MISSING node (the other 5 are not batch: OS/400 CL and OS/2 REXX); no other tree
    changes. Parse table 2,725 → 2,727 states; `tree-sitter fuzz` passes on six seeds.

## fork.18 — Sass and PowerShell checked against their own parsers (2026-12-07, tag `v0.25.0-fork.18`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **Sass (`tree-sitter-sass`, the indented `.sass` syntax).** Checked against sass-parser (the parser of dart-sass) in
  eleven rounds of fresh projects (31 projects, 1,610 files: web apps, Rails and Compass-era code, Sphinx themes,
  bundler fixtures) until two rounds in a row found nothing new, and against the indented inputs of sass-spec
  (agreement 316 of 323 → 364 of 365).
  - Fixes: a `//` comment that starts a statement takes the lines indented below it; a `/*` comment follows the
    indentation rule only at a statement start; `var()` arguments are values (`var(var(--a))`, `var(--a,)`); keyframe
    blocks anywhere, any statement inside `@keyframes`, and `#{$i}%` as a keyframe selector; a trailing comma ends a
    value, `@each` or `@extend` list (a comma carries only a selector list onto the next line, as in dart-sass); line
    breaks inside `url(…)` and before `...`; `! important`; a backslash-newline inside a string; a combinator alone above
    its rules; a `+` glued to a selector in `:has(+.x)`; CSS `if()` branches; `#{-$x}` holds a `unary_expression`.
  - node-types: additions only (new kinds `combinator` and `if_branch`; `arguments` gains `if_branch` and `important`;
    `block` and `stylesheet` gain `single_line_comment`; `keyframe_block` gains `interpolation`; `selectors` gains
    `combinator`).
  - Real code: 540 of 540 valid local files parse clean, as before; 8 trees change (copies of one Bulma file, `#{-$x}`);
    no file parses worse. Parse table 1,798 → 1,851 states; speed unchanged; `tree-sitter fuzz` passes on three seeds.
  - Known limits are in the README (an unknown at-rule prelude that is no query, nested `(not (…))` conditions, Ruby
    Sass syntax that dart-sass rejects too).

- **PowerShell (`tree-sitter-powershell`).** Checked against PowerShell's own parser (pwsh) in 13 rounds of fresh
  projects (73 projects, about 14,600 files) until two rounds in a row found nothing new; trees identical to pwsh's on
  2,166 of the 2,658 local files (1,897 in fork.14).
  - Fixes: Unicode names; bare-word forms (`--name`, `-o"x"`, `$var-glue`); quoted parts and redirections inside
    words; typographic quotes (`‘ ’ “ ” „`) and dashes read as PowerShell reads them; binary integer literals
    (`binary_integer_literal`); an empty file, or one with only comments, is a valid script.
  - Incremental reparse: the tree-sitter runtime counts a peeked multi-byte character as one byte of lookahead, so an
    edit inside a typographic quote could leave a string token reused whose end that quote decided. The string rules
    now read the deciding character whole; `tree-sitter fuzz` passes on six seeds.
  - node-types: additions, plus one change listed in `tools/release-accepted-changes.txt`: `program`'s children are no
    longer required (an empty script).
  - Real code: no file parses worse than in fork.14; 473 trees change, each explained in the README. Cost: lexer
    instructions +6.1% against fork.14, from the Unicode character classes.

## fork.17 — Batch: `call :label` targets are label references (2026-12-07, tag `v0.25.0-fork.17`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **Batch: the target of `call :label` is a `label_reference`** (name: `label_name`), as for `goto`, so subroutine calls
  resolve like jumps. It holds for `call :eof`, `call:sub`, `call :%~1`, inside blocks and IF / FOR bodies, after `&`,
  `&&` and `||`, and after `@`; arguments stay `argument` fields and redirections stay redirections. `call label`
  without a colon calls a file or a command, as in cmd, and keeps an `argument` target.
  - node-types: `call_statement.target` gains `label_reference` (an addition only).
  - Trees that change on purpose: the target of every `call :label` (6 upstream corpus expectations corrected in
    place). On the local corpus, the 97 files that hold a `call :label` change, and only those; no file parses worse.
  - Parse table 2,659 → 2,725 states; corpus tests 338/338; `tree-sitter fuzz` passes on six seeds.

## fork.16 — Batch checked on real scripts (2026-12-07, tag `v0.25.0-fork.16`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

- **Batch (`tree-sitter-batch`, `.bat` / `.cmd`).** Checked on real scripts in six rounds of fresh projects (29
  projects, 787 files: the build scripts of CPython, Ruby, Go and Vim, vcpkg, .NET runtime CI, launchers of
  Elasticsearch, Kafka, Hadoop and JMeter, the Kotlin compiler, ConEmu, cmder, DirectXShaderCompiler, Notepad++,
  PrusaSlicer and others); rounds 5 and 6 found nothing new. `cmd.exe` does not run on the build machine, so each
  failure was judged against cmd's documented parsing phases.
  - One fix: a caret after a literal percent is an escape (`%%^)`, `%%^&`), as cmd turns `%%` into `%` before it reads
    carets; fork.15 read `%%^&done` as a loop variable, an `&` operator and a command.
  - node-types and the parse table are unchanged (2,659 states). Real code: 1,576 of 1,585 local files parse with no
    ERROR or MISSING node, as in fork.15, with no tree changed. Of the other 9, 5 are not batch (an OS/400 CL `.cmd`
    and four OS/2 REXX `.cmd` files) and 4 are copies of one script with a lone `)` line, which cmd ignores and an
    upstream recovery test keeps an error.
  - Known limits are listed in the README (fork.15 block): a delayed reference that starts in an IF operand string, a
    label followed by blanks and a `:`, a hybrid script tail after a conditional exit, text after the `)` of a block
    that is no operator or redirection, a bare `call` line.

## fork.15 — trees checked against each language's own parser (2026-12-06, tag `v0.25.0-fork.15`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

**Method.** For each grammar of this release, the trees of real code were compared with what the language's own parser
reads (its syntax tree reduced to the same facts, or its accept/reject verdict where it gives no tree), in rounds of
fresh public projects of different kinds, until two rounds in a row brought no new kind of failure. Each failure was
traced to its root cause and fixed in the grammar or its scanner, with a corpus case. Upstream test expectations that
contradict the language were corrected in place; each grammar's README names them in its fork.15 block, with the rule
they follow, the reference used, the figures and what is still known not to parse. Against fork.14, on every matching
file of the local corpus, no valid file that parsed clean now has an ERROR or MISSING node; the only files that went
from clean to an error are invalid input: five copies of one Bash script that bash itself fails on (an unquoted heredoc
whose backticks hold invalid code) and two JavaScript files that Babel's test suite expects to throw. Syntax of the current language
versions is in: Ruby 4.0, C# 15, Go 1.26 to 1.28, Swift 6.3 (module selectors), fish 4.1. Every grammar whose scanner
changed passes `tree-sitter fuzz` (incremental reparse against a fresh parse) on three seeds; Markdown's inline parser
fails it on the same ten CommonMark examples as in fork.14, plus two new fork cases of the same kind (emphasis
delimiter runs after an edit).

| grammar | compared with |
|---|---|
| bash | shfmt, `bash -n` |
| c-sharp | Roslyn (C# 15) |
| css, scss | a reference CSS and Sass parser |
| go | `go/parser` (Go 1.27) |
| html, vue | parse5; `@vue/compiler-sfc` / `@vue/compiler-dom` 3.5 |
| java | JavaParser, javac |
| javascript, typescript (+tsx) | the TypeScript compiler |
| json, yaml, toml | the languages' reference readers |
| kotlin | the Kotlin compiler's PSI |
| php | PHP-Parser, `php -l` (PHP 8.5) |
| python | CPython 3.14 `ast` |
| ruby | Prism (Ruby 3.3 to 4.0) |
| rust | `syn` 2.0, rustc |
| swift | SwiftSyntax (Swift 6.3) |
| ini, properties, git-config, gitattributes, gitignore, gitcommit | `configparser`, `java.util.Properties`, git itself |
| requirements, go-mod, go-sum, dotenv | pip's requirements parser, `x/mod/modfile`, cmd/go's go.sum reader, python-dotenv |
| json5, jsonc, jsonnet, cue, dhall, neon | `json5`, VS Code's `jsonc-parser`, go-jsonnet, the CUE parser, the dhall-lang test suite, nette/neon |
| graphql, proto, thrift, prisma, sparql, rbs | graphql-js 16, protoc 36, Thrift 0.25, the Prisma schema engine, rdflib 7.6, the `rbs` gem |
| cairo, move, vyper | cairo-lang-parser 2.22, the Aptos Move parser, vyper 0.4 |
| angular, svelte, less, glimmer | `@angular/compiler` parseTemplate, `svelte/compiler`, `less.parse`, `@glimmer/syntax` |
| md, rst | micromark / CommonMark, docutils |
| fish, haml | `fish --no-execute` (fish 4.9); the CRLF fix below |

What this release brings:
- **Rust: struct patterns whose path carries type arguments** (`P::<u8> { c }`) are struct patterns in a parameter, a
  `let` and a `match` arm, with the type arguments on the path (`generic_type`, as in tuple-struct patterns). fork.14
  read the `let` form with no ERROR but a wrong tree. Agreement with `syn`: 12,354 → 12,407 of 12,407 files.
- **Bash:** agreement with shfmt 74.7% → 99.85% of 28,850 valid scripts; redirections bind to the last simple command;
  a heredoc can be followed by a pipeline (`cat <<EOF | kubectl apply -f -`); a CRLF empty line no longer hides a
  heredoc delimiter. A 1 MB file of NUL bytes and 50,000-deep nesting take 0.1 s and 1.6 s (more than 60 s before).
- **Kotlin:** identical to the compiler's PSI on 9,957 of 10,224 local files (6,219 before); a lambda on the next line
  is a trailing lambda only after `)`, as in the compiler; parse table 12,186 → 11,126 states, 15% faster.
- **Swift:** agreement with SwiftSyntax on 2,449 of 2,452 local files (1,747 before): `try`/`await` scope, `defer`,
  trailing closures, operators without spaces, contextual keywords as names, module selectors (`Swift::Int`).
- **C#:** Roslyn agreement 21,969 → 22,494 of 22,494 local files; C# 15 (unions, `closed`, `safe`, `with(...)`
  collection arguments, `unsafe(e)`, labeled `break`/`continue`, extension indexers); `*p.q`, `*a[0]`, `*p++` targets.
- **Go:** agreement with `go/parser` on a 30,000-file sample 29,913 → 30,000; `*` binds after a conversion or an
  instantiation; Go 1.26 `new(expr)`, Go 1.27 generic method values, Go 1.28 inferred composite literals.
- **JavaScript / TypeScript / TSX:** agreement with tsc up (TypeScript 29,200 → 29,774 of 29,782, TSX 29,463 → 29,979 of
  29,979 sampled files); a for-header declaration ends at `;` only (an incremental-reparse bug found by fuzzing).
- **Java, Python, PHP, Ruby:** JavaParser 29,982 of 29,982; CPython `ast` facts on real code; PHP-Parser on the whole
  corpus; Prism 8,358 of 8,359 (Ruby 4.0 leading `&&`/`||` continuation lines).
- **HTML / Vue:** void elements end at their start tag, as parse5 reads them; unclosed comments and raw-text elements run
  to the end of the input; 50,000 nested tags 13.3 s → 0.7 s.
- **CSS / SCSS:** a quadratic scanner look-ahead made deep indentation slow (16 s → 0.04 s); compound selectors,
  `not`/`only` media queries and `calc` precedence as the specs read them.
- **Config, schema, web, docs and blockchain grammars** listed above: each now agrees with its reference on nearly all
  valid files of the corpus and the rounds (the figures and the cases left are in each README's fork.15 block); CUE raw
  strings with any number of `#`; SPARQL empty `CONSTRUCT` templates; Angular's one expression hierarchy (pipes lowest,
  `**` right-associative); 50,000 nested tags in under a second in Svelte (152 s before) and Angular (34 s before); Haml text no longer keeps the CR of
  CRLF lines; Markdown agreement with micromark 93.3% → 99.5%, reStructuredText with docutils 67.5% → 99.0%.
- **CRLF test inputs are stored as CRLF.** Each grammar's `.gitattributes` (`* text=auto eol=lf`) had stored the CRLF
  test inputs of awk, batch, c, cpp, dockerfile, hcl, jsdoc, objc, python and ruby with LF since fork.13, so they
  tested LF only; they now keep their bytes (`-text`). The Bash and Haml CRLF tests now hold real CRs and found the two
  bugs above.
- **Trees that change on purpose:** each README's fork.15 block lists them, with counts on real code. Node-types changes
  that are not purely additions are listed with their reason in `tools/release-accepted-changes.txt`: TypeScript
  `instantiation_expression`; Proto (an empty file is valid); Rust `tuple_pattern`; Angular expression nodes; Kotlin
  `callable_reference`; SPARQL empty `CONSTRUCT` templates; Move empty type lists (`fun f<>()`); Bash (a comment is
  never an argument, redirect binding, several redirects on a function, `[[ ]]` holds no arithmetic-only forms); Swift
  (`await`/`unsafe` operand in field `expr` only, block comments as extras in class bodies).
- **Runtime advice.** On untrusted input, skip binary files (NUL bytes) and give every parse a time budget through the
  progress callback (`ts_parser_parse_with_options`). tree-sitter 0.27 parses deep nesting and error storms much
  faster than 0.25 and 0.26, but is slower on random binary input for some grammars (TypeScript, TSX, JavaScript).
- **Tools:** `tools/release.py` gates on GitHub's 100 MiB file limit and lists files over 50 MiB; `tools/bar/bar_check.py`
  keeps one build per runtime (`--runtime`) and takes `--build`; `tools/bar/realworld.py` classifies more invalid
  inputs (templates, other formats, test fixtures).

**Not in this release** (unchanged since fork.14; work in progress): C, C++, Objective-C, D, Zig, Nim, Crystal; SQL,
T-SQL, PL/SQL; PowerShell (its fork.15 changes failed the incremental-reparse gate on typographic quotes), Elvish, Nu,
Awk, Vim script, Batch; Perl, Lua, R, Julia, Dart, Groovy; Jinja, Twig, Liquid, Blade, Razor, ERB/EJS, Mustache, Go
templates, FreeMarker, JSP; Make, CMake, Dockerfile, Nix, HCL, Starlark, nginx, ssh-config, just, Ninja; AsciiDoc,
LaTeX, Typst, BibTeX, Doxygen, JSDoc; Clojure, Common Lisp, Elm, F#, Prolog; COBOL, Fortran, Ada, ABAP, RPG, HLASM,
MATLAB, Ragel; Sass, Pug, Astro.

## fork.14 — complete node-types, requested fixes, real-code round 2 (2026-12-05, tag `v0.25.0-fork.14`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

What this release brings:
- **JSON trailing commas are errors again.** fork.13 accepted `{"a": 1,}` and `[1,]` without an error; fork.14
  restores the upstream `object` / `array` rules, so a trailing comma gives an ERROR node, as in every strict JSON
  reader. JSON with comments and trailing commas (tsconfig, editor settings) is JSONC: parse it with `tree-sitter-jsonc`.
- **Complete node-types.** In all 127 parsers, every named type that `node-types.json` references, and every visible
  named symbol of `parser.c`, has its own entry: `as_pattern_target` (Python, Starlark, Vyper), `concurrent_mask` and
  `statement_label_reference` (Fortran), `modifier` (Elvish), `id` (Haml), `namespace` (Thrift); scanner sentinels
  are hidden (`_sentinel_error` in PHP, `_error_sentinel` in D, Dockerfile, Liquid and MATLAB, `_error_recovery` in
  Just), as are Nix's unused `word` token (`_keyword`) and TypeScript's `jsx_text` in the non-JSX dialect; Dhall's
  never-produced `block_comment_end` external is removed. `tools/node_types_complete.py` checks this, `tools/release.py`
  gates on it, and each of these crates has a `tests/node_types.rs`.
- **C# identifiers are leaves.** A contextual keyword used as a name (`int type`, `var async`, `record`) is one
  `identifier` leaf; it no longer holds the keyword as an anonymous child. The `identifier` entry of
  `node-types.json` is now in leaf form (no `"fields": {}`).
- **Bash:** a `}` that closes nothing in command position (`f() { :; }`, then `}`, then `g() { :; }`) is an ERROR;
  the case is in the corpus. Valid Bash that read with an ERROR (see the README) now parses clean.
- **Python:** the scanner's state serialization no longer writes past its buffer on a deep indentation stack.
- **C and C++:** conditional groups (`#if` / `#else`) read with their first branch active, well-known annotation
  macros (one external token, `src/known_macros.h`), member designators in `offsetof`, register variables with an
  assembler name; in C++ also Qt's `signals:` / `slots:` and `typedef int C::*p;`.
- **Trees that change on purpose** (each grammar's README has the details): C# identifiers (above); Thrift
  `namespace java a.b.c` is one `namespace` node (fork.13 gave two, with a stray `type` field); Fortran drops an
  anonymous `"statement_label"` leaf under statement-label references; JSON trailing commas (above).
- **Highlights:** Nix's highlight query follows tree-sitter-highlight's precedence (the last matching pattern wins);
  its highlight test passes again.
- **Tools:** `tools/release_figures.py` (per-parser figures of a release against the previous one),
  `tools/node_types_complete.py`; `tools/bar/realworld.py` reads an optional local list of files known to be invalid.

### Real code: fork.13 → fork.14

Every parser of a changed grammar parsed every matching file of the local corpus with both builds. A regression is
a file that fork.13 parsed with no ERROR/MISSING node and fork.14 does not; a changed clean tree is a file clean in
both builds whose tree (kinds, fields, ranges) differs.

| parser | files | clean before → after | regressions | fixed | clean trees changed | ERROR/MISSING nodes before → after | timeouts |
|---|---|---|---|---|---|---|---|
| tree-sitter-bash | 29,017 | 28,829 → 28,890 | 0 | 61 | 235 | 1117 → 1060 | 0 |
| tree-sitter-batch | 1,585 | 1,555 → 1,576 | 0 | 21 | 2 | 421 → 34 | 0 |
| tree-sitter-c | 86,709 | 70,750 → 71,422 | 0 | 672 | 0 | 873482 → 862062 | 0 |
| tree-sitter-c-sharp | 22,500 | 22,493 → 22,494 | 0 | 1 | 2913 | 1031 → 866 | 0 |
| tree-sitter-cpp | 54,774 | 46,959 → 47,323 | 0 | 364 | 0 | 155572 → 147835 | 0 |
| tree-sitter-css | 11,975 | 11,480 → 11,484 | 0 | 4 | 1 | 9308 → 9265 | 0 |
| tree-sitter-d | 1 | 0 → 0 | 0 | 0 | 0 | 25 → 25 | 0 |
| tree-sitter-dhall | 5 | 5 → 5 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-dockerfile | 4,041 | 3,992 → 3,992 | 0 | 0 | 0 | 53 → 53 | 0 |
| tree-sitter-elvish | 8 | 2 → 2 | 0 | 0 | 0 | 109 → 109 | 0 |
| tree-sitter-fortran | 2 | 2 → 2 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-go | 1,027,183 | 1,027,167 → 1,027,179 | 0 | 12 | 93 | 8 → 4 | 0 |
| tree-sitter-haml | 129 | 129 → 129 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-java | 1,165,087 | 1,163,965 → 1,163,983 | 0 | 18 | 0 | 17723 → 16013 | 0 |
| tree-sitter-javascript | 241,611 | 224,435 → 224,491 | 0 | 56 | 0 | 810282 → 811382 | 0 |
| tree-sitter-json | 122,311 | 120,770 → 120,434 | 336 | 0 | 0 | 469619 → 470073 | 0 |
| tree-sitter-just | 21 | 21 → 21 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-kotlin | 10,224 | 9,980 → 9,958 | 22 | 0 | 59 | 776 → 798 | 0 |
| tree-sitter-liquid | 68 | 68 → 68 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-matlab | 253 | 9 → 9 | 0 | 0 | 0 | 32806 → 32806 | 0 |
| tree-sitter-nix | 163 | 163 → 163 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-objc | 402 | 179 → 258 | 0 | 79 | 2 | 8840 → 7204 | 0 |
| tree-sitter-perl | 1,089 | 1,011 → 1,021 | 0 | 10 | 1 | 706 → 681 | 0 |
| tree-sitter-php/php | 18,937 | 18,917 → 18,917 | 0 | 0 | 0 | 7859 → 7859 | 0 |
| tree-sitter-powershell | 2,658 | 2,622 → 2,622 | 0 | 0 | 0 | 120 → 120 | 0 |
| tree-sitter-python | 129,248 | 129,174 → 129,198 | 0 | 24 | 4 | 2965 → 2903 | 0 |
| tree-sitter-scss | 7,584 | 7,511 → 7,531 | 0 | 20 | 0 | 351 → 319 | 0 |
| tree-sitter-sql | 10,748 | 6,546 → 8,654 | 0 | 2108 | 31 | 1574354 → 1542591 | 0 |
| tree-sitter-starlark | 29,957 | 29,957 → 29,957 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-swift | 2,453 | 2,451 → 2,452 | 0 | 1 | 0 | 49 → 48 | 0 |
| tree-sitter-thrift | 217 | 217 → 217 | 0 | 0 | 152 | 0 → 0 | 0 |
| tree-sitter-typescript/tsx | 40,668 | 40,646 → 40,648 | 0 | 2 | 0 | 54 → 52 | 0 |
| tree-sitter-typescript/typescript | 69,642 | 69,144 → 69,190 | 0 | 46 | 0 | 9782 → 9684 | 0 |
| tree-sitter-vyper | 426 | 426 → 426 | 0 | 0 | 0 | 0 → 0 | 0 |
| tree-sitter-yaml | 204,265 | 199,791 → 200,023 | 0 | 232 | 0 | 40179 → 37507 | 0 |

The two non-zero regression counts are expected:
- JSON 336: files with a trailing comma, now an ERROR as requested (JSONC configuration files and test fixtures).
- Kotlin 22: 22 copies of one Quarkus template, `{resource.class-name}.tpl.qute.kt` (`class {resource.class-name} {`),
  which is not Kotlin; fork.13 read `class` as a name and gave a clean but wrong tree.

Why clean trees changed: C# 2,913, identifiers are leaves; Bash 235, here-document bodies no longer read as
arguments, assignments with redirections, `==` arguments that swallowed a group; Thrift 152, `namespace`; Go 93,
files that end without a newline lose a zero-width anonymous node at the end (no kind or field changes); Kotlin 59,
hard keywords are reserved, so annotated declarations such as `@Serializable data class M(...)` are class
declarations again; SQL 31, `PRIMARY`, `FOREIGN`, `UNIQUE`, `ON` read as keywords, not names; Python 4, `*a.b` and
`*a[i]` items; Objective-C 2, `typedef NS_ENUM(...)`; Batch 2, delayed variables `!x!`; CSS 1, `h-[calc(…)]` in
`@apply` is one `plain_value`; Perl 1, `A & ~B` after a bareword is a bitwise and.

Share of valid files that parse with no ERROR/MISSING node (all matching corpus files, less templates, fixtures of
invalid input, other encodings and files listed as invalid input):

| Parser | Valid files clean |
|---|---|
| Go, Java, Python, Rust, Ruby, Kotlin, Swift, C#, TSX, SCSS, HTML, Vue, JSON, TOML, Dockerfile, dotenv | 100% |
| YAML | 99.99% (9 files need YAML 1.1) |
| TypeScript, PHP, CSS | 99.99% |
| Bash | 99.97% |
| JavaScript | 99.90% |
| Batch | 99.43% |
| PowerShell | 98.65% |
| Perl | 93.84% |
| C | 91.21% (fork.13: 90.34%) |
| C++ | 83.49% (fork.13: 82.17%) |
| SQL | 80.92% (about 96% in PostgreSQL, MySQL/MariaDB and SQLite) |

For C and C++, what remains is mostly code that is valid only after macro expansion (macros used as statements,
types or declarators); work on it continues, with clang as the reference.

## fork.13 — first-language forks, new languages, real-code hardening (2026-12-04, tag `v0.25.0-fork.13`)

**Follow the newest release:** the tag `latest` always points at the newest fork tag; pin the fork tag for a fixed version.

What this release brings:
- **Forks of the main languages** (were consumed from crates.io): YAML, JSON, TypeScript + TSX, JavaScript, HTML, CSS,
  Python, Ruby, PHP (+ php_only), Rust, Go, C, C++, C#, Java, Bash — package names kept verbatim, ABI 15, loadable by
  the tree-sitter runtime 0.25 through 0.27.
- **New languages:** Fortran, Prolog (`tree-sitter-swi-prolog`), MATLAB, Windows Batch (`tree-sitter-cmd`).
- **Real-code hardening:** every grammar above, and most grammars already in the collection, were measured file by file
  on a large corpus of real projects and on freshly downloaded public projects, against the crates.io release (or the
  previous fork) as baseline: **0 regressions**, node kinds and fields only added, never renamed or removed. The few
  accepted exceptions are listed in `tools/release-accepted-changes.txt`.
- **Fixes found by sanitizers and hostile inputs:** buffer overruns in the YAML and typst scanners' state
  serialization (YAML 16-bit rows/indents widened to 32 bits), a COBOL scanner overflow and infinite loop, a properties
  scanner data race, Liquid's quadratic memory, CMake's uninitialised scanner state, Mustache's out-of-bounds read,
  quadratic slowdowns in Kotlin, MATLAB, Sass and others.
- **Symbol hygiene:** every scanner exports only `tree_sitter_<name>*`; no two parsers of the collection share a C symbol.
- **Licence:** each upgraded grammar is MIT, © 2026 braininteractive, with its upstream notice kept verbatim in LICENSE
  (Apache-2.0, WTFPL and other upstream licences were left as they are).
- **Tools:** `tools/node_types_diff.py` (node-type changes between releases), `tools/bar/bar_check.py` (ABI, licence,
  symbols, hostile inputs under ASan/UBSan, determinism, error locality), `tools/bar/realworld.py` (differential
  real-code testing), `tools/census.py` (counts-only census of a local corpus), `tools/release.py` (gates, tag, `latest`).

### New in fork.13 (20)

| Dir | Crate | Version | Licence | Upstream @ rev |
|---|---|---|---|---|
| tree-sitter-bash | `tree-sitter-bash` | 0.25.1 | MIT | tree-sitter/tree-sitter-bash @ `a06c2e4` |
| tree-sitter-batch | `tree-sitter-cmd` | 0.1.0 | MIT | – @ `–` |
| tree-sitter-c | `tree-sitter-c` | 0.25.0 | MIT | tree-sitter/tree-sitter-c @ `b780e47` |
| tree-sitter-c-sharp | `tree-sitter-c-sharp` | 0.25.0 | MIT | tree-sitter/tree-sitter-c-sharp @ `e3971fc` |
| tree-sitter-cpp | `tree-sitter-cpp` | 0.25.0 | MIT | tree-sitter/tree-sitter-cpp @ `c009222` |
| tree-sitter-css | `tree-sitter-css` | 0.25.0 | MIT | tree-sitter/tree-sitter-css @ `dda5cfc` |
| tree-sitter-fortran | `tree-sitter-fortran` | 0.25.0 | MIT | stadelmanma/tree-sitter-fortran @ `d05165a` |
| tree-sitter-go | `tree-sitter-go` | 0.25.0 | MIT | tree-sitter/tree-sitter-go @ `2346a3a` |
| tree-sitter-html | `tree-sitter-html` | 0.25.0 | MIT | tree-sitter/tree-sitter-html @ `73a3947` |
| tree-sitter-java | `tree-sitter-java` | 0.25.0 | MIT | tree-sitter/tree-sitter-java @ `e10607b` |
| tree-sitter-javascript | `tree-sitter-javascript` | 0.25.0 | MIT | tree-sitter/tree-sitter-javascript @ `58404d8` |
| tree-sitter-json | `tree-sitter-json` | 0.25.0 | MIT | tree-sitter/tree-sitter-json @ `254c42a` |
| tree-sitter-matlab | `tree-sitter-matlab` | 1.3.3 | MIT | acristoffers/tree-sitter-matlab @ `ff2f83d` |
| tree-sitter-php | `tree-sitter-php` | 0.25.1 | MIT | tree-sitter/tree-sitter-php @ `58d5643` |
| tree-sitter-prolog | `tree-sitter-swi-prolog` | 0.25.0 | MIT | Looted/tree-sitter-swi-prolog @ `432908b` |
| tree-sitter-python | `tree-sitter-python` | 0.25.0 | MIT | tree-sitter/tree-sitter-python @ `293fdc0` |
| tree-sitter-ruby | `tree-sitter-ruby` | 0.25.0 | MIT | tree-sitter/tree-sitter-ruby @ `ad907a6` |
| tree-sitter-rust | `tree-sitter-rust` | 0.25.0 | MIT | tree-sitter/tree-sitter-rust @ `77a3747` |
| tree-sitter-typescript | `tree-sitter-typescript` | 0.25.0 | MIT | tree-sitter/tree-sitter-typescript @ `75b3874` |
| tree-sitter-yaml | `tree-sitter-yaml` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-yaml @ `a1c4812` |

### Changed in fork.13 (57)

| Dir | Crate | Version | Licence | Upstream @ rev |
|---|---|---|---|---|
| tree-sitter-angular | `tree-sitter-angular` | 0.25.0 | MIT | dlvandenberg/tree-sitter-angular @ `38a8014` |
| tree-sitter-asciidoc | `tree-sitter-asciidoc`, `tree-sitter-asciidoc-inline` | 0.25.0 | Apache-2.0 | cathaysia/tree-sitter-asciidoc @ `e071011` |
| tree-sitter-astro | `tree-sitter-astro` | 0.25.0 | MIT | virchau13/tree-sitter-astro @ `213f6e6` |
| tree-sitter-awk | `tree-sitter-awk` | 0.25.0 | MIT | Beaglefoot/tree-sitter-awk @ `34bbdc7` |
| tree-sitter-bibtex | `tree-sitter-bibtex` | 0.25.0 | MIT | latex-lsp/tree-sitter-bibtex @ `8d04ed2` |
| tree-sitter-blade | `tree-sitter-blade` | 0.25.0 | MIT | EmranMR/tree-sitter-blade @ `5dbdcb0` |
| tree-sitter-cmake | `tree-sitter-cmake` | 0.7.4 | MIT | – @ `–` |
| tree-sitter-cobol | `tree-sitter-cobol` | 0.25.0 | MIT | yutaro-sakamoto/tree-sitter-cobol @ `e99dbdc` |
| tree-sitter-commonlisp | `tree-sitter-commonlisp` | 0.25.0 | MIT | theHamsta/tree-sitter-commonlisp @ `4d2a224` |
| tree-sitter-dart | `tree-sitter-dart` | 0.25.0 | MIT | UserNobody14/tree-sitter-dart @ `be07cf7` |
| tree-sitter-dockerfile | `tree-sitter-dockerfile` | 0.25.0 | MIT | camdencheek/tree-sitter-dockerfile @ `971acdd` |
| tree-sitter-dotenv | `tree-sitter-dotenv` | 0.25.0 | MIT | pnx/tree-sitter-dotenv @ `8b1dad8` |
| tree-sitter-fish | `tree-sitter-fish` | 0.25.0 | MIT | ram02z/tree-sitter-fish @ `f435b0b` |
| tree-sitter-freemarker | `tree-sitter-freemarker` | 0.25.0 | MIT | debba/tree-sitter-freemarker @ `36bb293` |
| tree-sitter-git-config | `tree-sitter-git-config` | 0.25.0 | MIT | the-mikedavis/tree-sitter-git-config @ `3a61756` |
| tree-sitter-gitattributes | `tree-sitter-gitattributes` | 0.25.0 | MIT | ObserverOfTime/tree-sitter-gitattributes @ `1b7af09` |
| tree-sitter-gitignore | `tree-sitter-ignore` | 0.25.0 | MIT | shunsambongi/tree-sitter-gitignore @ `f4685bf` |
| tree-sitter-glimmer | `tree-sitter-glimmer` | 0.25.0 | MIT | ember-tooling/tree-sitter-glimmer @ `c67a736` |
| tree-sitter-go-mod | `tree-sitter-gomod` | 0.25.0 | MIT | camdencheek/tree-sitter-go-mod @ `2e88687` |
| tree-sitter-go-sum | `tree-sitter-gosum` | 0.25.0 | MIT | amaanq/tree-sitter-go-sum @ `27816eb` |
| tree-sitter-graphql | `tree-sitter-graphql` | 0.25.0 | MIT | bkegley/tree-sitter-graphql @ `5e66e96` |
| tree-sitter-groovy | `dekobon-tree-sitter-groovy` | 0.25.0 | MIT | dekobon/tree-sitter-groovy @ `–` |
| tree-sitter-haml | `tree-sitter-haml` | 0.25.0 | MIT | vitallium/tree-sitter-haml @ `3ea1526` |
| tree-sitter-hcl | `tree-sitter-hcl` | 1.2.0 | Apache-2.0 | MichaHoffmann/tree-sitter-hcl @ `64ad627` |
| tree-sitter-ini | `tree-sitter-ini` | 0.25.0 | Apache-2.0 | justinmk/tree-sitter-ini @ `e4018b5` |
| tree-sitter-jinja2 | `tree-sitter-jinja`, `tree-sitter-jinja-inline` | 0.25.0 | Apache-2.0 | cathaysia/tree-sitter-jinja @ `c213d37` |
| tree-sitter-jsonnet | `tree-sitter-jsonnet` | 0.25.0 | MIT | sourcegraph/tree-sitter-jsonnet @ `ddd075f` |
| tree-sitter-just | `tree-sitter-just` | 0.25.0 | MIT | IndianBoy42/tree-sitter-just @ `5685543` |
| tree-sitter-kotlin | `tree-sitter-kotlin-ng` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-kotlin @ `3dea6df` |
| tree-sitter-latex | `tree-sitter-latex` | 0.25.0 | MIT | latex-lsp/tree-sitter-latex @ `7e0ecdc` |
| tree-sitter-less | `tree-sitter-less` | 0.25.0 | MIT | jimliang/tree-sitter-less @ `e5ae624` |
| tree-sitter-liquid | `tree-sitter-liquid` | 0.25.0 | MIT | hankthetank27/tree-sitter-liquid @ `e45dbac` |
| tree-sitter-make | `tree-sitter-make` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-make @ `70613f3` |
| tree-sitter-mustache | `tree-sitter-mustache` | 0.25.0 | MIT | TheLeoP/tree-sitter-mustache @ `0f1f3cf` |
| tree-sitter-neon | `tree-sitter-neon` | 0.25.0 | MIT | shubhamdhaboya/tree-sitter-neon @ `20a06e9` |
| tree-sitter-objc | `tree-sitter-objc` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-objc @ `181a81b` |
| tree-sitter-perl | `ts-parser-perl` | 0.25.0 | MIT | tree-sitter-perl/tree-sitter-perl @ `c3e17b3` |
| tree-sitter-powershell | `tree-sitter-powershell` | 0.25.0 | MIT | airbus-cert/tree-sitter-powershell @ `e7bd348` |
| tree-sitter-prisma | `tree-sitter-prisma-io` | 0.25.0 | MIT | victorhqc/tree-sitter-prisma @ `3556b2c` |
| tree-sitter-properties | `tree-sitter-properties` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-properties @ `6310671` |
| tree-sitter-proto | `tree-sitter-protobuf` | 0.25.0 | MIT | Clement-Jean/tree-sitter-proto @ `5c09ab4` |
| tree-sitter-pug | `tree-sitter-pug` | 0.25.0 | MIT | zealot128/tree-sitter-pug @ `13e9195` |
| tree-sitter-r | `tree-sitter-r` | 1.3.0 | MIT | r-lib/tree-sitter-r @ `988774e` |
| tree-sitter-razor | `tree-sitter-razor` | 0.1.1 | MIT | tris203/tree-sitter-razor @ `900f53d` |
| tree-sitter-requirements | `tree-sitter-requirements` | 0.25.0 | MIT | ObserverOfTime/tree-sitter-requirements @ `2c3bb29` |
| tree-sitter-rst | `tree-sitter-rst` | 0.25.0 | MIT | stsewd/tree-sitter-rst @ `a60f107` |
| tree-sitter-sass | `tree-sitter-sass` | 0.25.0 | MIT | bajrangCoder/tree-sitter-sass @ `fb280c4` |
| tree-sitter-scss | `tree-sitter-scss` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-scss @ `2ef6d42` |
| tree-sitter-svelte | `tree-sitter-svelte-ng` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-svelte @ `ae5199d` |
| tree-sitter-swift | `tree-sitter-swift` | 0.25.0 | MIT | alex-pinkus/tree-sitter-swift @ `28fe3a8` |
| tree-sitter-thrift | `tree-sitter-thrift` | 0.25.0 | MIT | duskmoon314/tree-sitter-thrift @ `68fd0d8` |
| tree-sitter-twig | `tree-sitter-twig` | 0.25.0 | WTFPL | gbprod/tree-sitter-twig @ `0afd9a6` |
| tree-sitter-typst | `tree-sitter-typst` | 0.25.0 | MIT | uben0/tree-sitter-typst @ `46cf4de` |
| tree-sitter-vim | `tree-sitter-vim` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-vim @ `039c8d0` |
| tree-sitter-vue | `tree-sitter-vue` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-vue @ `ce8011a` |
| tree-sitter-vyper | `tree-sitter-vyper` | 0.25.0 | MIT | madlabman/tree-sitter-vyper @ `e4d43a8` |
| tree-sitter-zig | `tree-sitter-zig` | 0.25.0 | MIT | tree-sitter-grammars/tree-sitter-zig @ `6479aa1` |


## Section F — crate-replacement forks (added 2026-07-17, tag `v0.25.0-fork.2`)

Drop-in replacements for weak/stale community crates. Package names kept verbatim from upstream so a consumer only changes the dependency *source*, never the import.

| Grammar (dir) | Crate name | Upstream rev forked | ABI | Corpus | Replaces crates.io dep |
| --- | --- | --- | --- | --- | --- |
| tree-sitter-astro | `tree-sitter-astro` | virchau13/tree-sitter-astro @ `213f6e6` (2025-04-24) | 14→15 + full binding modernization (was 0.20-era) | 22/22 upstream, 12-file smoke 0% | `tree-sitter-astro-next 0.1.1` |
| tree-sitter-svelte | `tree-sitter-svelte-ng` | tree-sitter-grammars/tree-sitter-svelte @ `ae5199d` (2024-10-19) | 14→15 | 45/45 upstream, 12-file smoke 0% | `tree-sitter-svelte-next 0.1.1` |
| tree-sitter-vue | `tree-sitter-vue` | tree-sitter-grammars/tree-sitter-vue @ `ce8011a` (2026-01-24) | 15 (fixed broken 0.20 Cargo dep — crate could not build on 0.25) | 10/10 upstream, 12-file smoke 0% | `tree-sitter-vue-updated 0.1` |
| tree-sitter-kotlin | `tree-sitter-kotlin-ng` | tree-sitter-grammars/tree-sitter-kotlin @ `3dea6df` (2025-01-16) | 15 | 22/22 upstream, 12-file smoke 0% | `tree-sitter-kotlin-ng 1.1` (pin). **fork.5: C symbol renamed to `tree_sitter_kotlin_ng`** (grammar name `kotlin_ng`) so it coexists with `tree-sitter-kotlin-sg`'s `tree_sitter_kotlin` in one binary; Rust API unchanged, node kinds unchanged |
| tree-sitter-toml | `tree-sitter-toml-ng` | tree-sitter-grammars/tree-sitter-toml @ `64b5683` (2024-12-03) | 14→15 | 18/18 upstream, 12-file smoke 0% | `tree-sitter-toml-ng 0.7` (pin) |

Notes: `cmake`, `hcl`, `r` (raw-git-dep families) were already in the monorepo (Section A). The official `tree-sitter-go` crate needs no fork — a consumer resolving both 0.23 and 0.25 simultaneously is a consumer-side pin conflict, not a grammar problem.

## Section K — docs & infra (added 2026-08-01, tag `v0.25.0-fork.11`)

| Grammar (dir) | Crate name | Upstream @ rev | ABI | Corpus |
| --- | --- | --- | --- | --- |
| tree-sitter-latex | `tree-sitter-latex` | latex-lsp @ `7e0ecdc` | 15 (parser committed fork-side) + LanguageFn | 104/104 |
| tree-sitter-bibtex | `tree-sitter-bibtex` | latex-lsp @ `8d04ed2` | 15 (pin) | smoke-only (no upstream corpus) |
| tree-sitter-typst | `tree-sitter-typst` | uben0 @ `46cf4de` | 14→15 + LanguageFn | 2840/2934 imported reference tests (94 pre-existing deviations documented) |
| tree-sitter-just | `tree-sitter-just` | IndianBoy42 @ `5685543` (2026-03-25) | 15 (pin; scanner) | 71/71 |
| tree-sitter-nu | `tree-sitter-nu` | nushell (official) @ `9467420` (2026-07-28) | 15 (pin; scanner) | 312/312 |
| tree-sitter-awk | `tree-sitter-awk` | Beaglefoot @ `34bbdc7` | 14→15 + LanguageFn + **fork.12: build.rs scanner-compilation fix** (upstream shipped it commented out — crate could not link) | 117/117 |
| tree-sitter-ssh-config | `tree-sitter-ssh-config` | ObserverOfTime @ `0c35b24` (2026-07-24) | 15 (pin) | 11/11 |
| tree-sitter-nginx | `tree-sitter-nginx` | opa-oz @ `47ade64` (larger corpus + scanner vs GitLab rival) | 15 (pin) | 30/30 |
| tree-sitter-asciidoc | `tree-sitter-asciidoc` + `tree-sitter-asciidoc-inline` (dual) | cathaysia @ `e071011` (2026-07-20) | 15 + LanguageFn rewrite | 57/57 + 63/63 |

Rejected after evaluation: **mdx** (stale md fork; same crate name & C symbols as tree-sitter-md — guaranteed link collision), **systemd** (no viable grammar; units are INI-family — use `tree-sitter-ini`), **batch/velocity/stylus/zsh** (no grammars exist).

## Section J — everyday file formats (added 2026-08-01, tag `v0.25.0-fork.10`)

| Grammar (dir) | Crate name | Upstream @ rev | ABI | Corpus |
| --- | --- | --- | --- | --- |
| tree-sitter-ini | `tree-sitter-ini` | justinmk @ `e4018b5` | 15 (pin) | 11/11 |
| tree-sitter-dotenv | `tree-sitter-dotenv` | pnx @ `8b1dad8` (2026-07-22) | 15 (pin) | 7/7 (+2 :cst-gated) |
| tree-sitter-make | `tree-sitter-make` | tree-sitter-grammars @ `70613f3` | 15 (Rust crate built fork-side — upstream ships none) | 117/117 |
| tree-sitter-proto | `tree-sitter-protobuf` | Clement-Jean @ `5c09ab4` (largest corpus of 4 rivals; proto2+3) | 13→15 + LanguageFn | 72/72 |
| tree-sitter-angular | `tree-sitter-angular` | dlvandenberg @ `38a8014` (2026-05-15) | 15 + LanguageFn rewrite | 146/146 (incl. Angular 17+ @-blocks) |
| tree-sitter-jsonc | `tree-sitter-jsonc` | WhyNotHugo (GitLab) @ `f7890ba` | 13→15 + LanguageFn + **fork fix: trailing commas** | 1/1 + regression test |
| tree-sitter-gitignore | `tree-sitter-ignore` | shunsambongi @ `f4685bf` (format frozen) | 13→15 + LanguageFn | 14/14 |
| tree-sitter-gitattributes | `tree-sitter-gitattributes` | ObserverOfTime @ `1b7af09` | 14→15 | 11/11 |
| tree-sitter-git-config | `tree-sitter-git-config` | the-mikedavis @ `3a61756` (2026-07-20) | 14→15 + LanguageFn | 15/15 |
| tree-sitter-gitcommit | `tree-sitter-gitcommit` | gbprod @ `49715a9` (2026-05-13) | 15 (pin; scanner) | 64/64 |
| tree-sitter-starlark | `tree-sitter-starlark` | tree-sitter-grammars @ `a453dbf` | 14→15 | 93/93 |
| tree-sitter-requirements | `tree-sitter-requirements` | ObserverOfTime @ `2c3bb29` (2026-04-30) | 15 (pin) | 10/10 |

## Section I — batch forks (added 2026-07-31, tag `v0.25.0-fork.8`)

| Grammar (dir) | Crate name | Upstream @ rev | ABI | Corpus |
| --- | --- | --- | --- | --- |
| tree-sitter-lua | `tree-sitter-lua` | tree-sitter-grammars @ `10fe005` (2026-02-26) | 15 (pin) | 44/44 |
| tree-sitter-md | `tree-sitter-md` | tree-sitter-grammars/tree-sitter-markdown @ `a0a00f8` (2026-07-19) | 15 (pin; dual LANGUAGE/INLINE_LANGUAGE) | 322/322 + 337 inline (8 extension-gated) |
| tree-sitter-julia | `tree-sitter-julia` | tree-sitter (official) @ `e0f9dcd` (2025-11-08) | 15 (pin) | 63/63 |
| tree-sitter-fsharp | `tree-sitter-fsharp` | ionide @ `789d8ea` (2026-07-30) | 15 (pin; dual LANGUAGE_FSHARP/LANGUAGE_SIGNATURE) | 529/529 |
| tree-sitter-perl | `ts-parser-perl` | tree-sitter-perl @ `c3e17b3` (2026-06-30) | 15 (parser.c committed by fork) | 294/294 |
| tree-sitter-powershell | `tree-sitter-powershell` | airbus-cert @ `e7bd348` (2026-07-10) | 15 (pin; doctest fix) | 147/147 |
| tree-sitter-elm | `tree-sitter-elm` | elm-tooling @ `e1e8fea` (2026-07-20) | 15 (pin) | 120/120 |
| tree-sitter-d | `tree-sitter-d` | gdamore @ `64f2793` (2026-06-19) | 14→15 | 223/223 |
| tree-sitter-prisma | `tree-sitter-prisma-io` | victorhqc @ `3556b2c` (2025-10-02) | 15 (pin) | 26/26 |
| tree-sitter-properties | `tree-sitter-properties` | tree-sitter-grammars @ `6310671` (2025-07-14) | 14→15 | 5/5 |
| tree-sitter-embedded-template | `tree-sitter-embedded-template` | tree-sitter (official) @ `3499d85` (2025-08-31) | 15 (pin; covers ERB + EJS) | 7/7 |
| tree-sitter-mustache | `tree-sitter-mustache` | TheLeoP @ `0f1f3cf` (2025-12-18) | 15 (pin; dev-dep fix) | 20/20 |
| tree-sitter-haml | `tree-sitter-haml` | vitallium @ `3ea1526` (2026-02-03) | 15 (pin) | 89/89 |
| tree-sitter-commonlisp | `tree-sitter-commonlisp` | theHamsta @ `3232350` (2025-03-16) | 14→15 (const LANGUAGE_COMMONLISP) | 43/43 |
| tree-sitter-scss | `tree-sitter-scss` | tree-sitter-grammars @ `2ef6d42` (2026-03-26) | 14→15 + binding modernization | 56/56 (module-system gaps documented) |

Also in fork.8: **cmake** and **r** regenerated 14→15 (66/66 and 99/99) — the collection is now uniformly ABI 15.

## Section H — new-language forks (added 2026-07-31, tag `v0.25.0-fork.7`)

| Grammar (dir) | Crate name | Upstream rev forked | ABI | Corpus | Notes |
| --- | --- | --- | --- | --- | --- |
| tree-sitter-swift | `tree-sitter-swift` | alex-pinkus/tree-sitter-swift @ `28fe3a8` (2026-07-04) | 15 (parser.c generated + committed by fork — upstream ships none in git) | 250/250 upstream, 12-file smoke 0% | "stuck on 0.21" was stale; upstream active. Unblocks V27.4 |
| tree-sitter-nix | `tree-sitter-nix` | nix-community/tree-sitter-nix @ `3d0173d` (2026-06-25) | 13→15 | 54/54 parse corpus, 12-file smoke 0% (1 pre-existing upstream highlight-query drift, documented) | |
| tree-sitter-crystal | `tree-sitter-crystal` | crystal-lang-tools/tree-sitter-crystal @ `50ca9e6` (2025-10-12) | 15 (pin-style; upstream regenerated with CLI 0.25.10) | 254/254 upstream, 12-file smoke 0% | upstream dev-dep couldn't load own parser — fixed in fork |
| tree-sitter-graphql | `tree-sitter-graphql` | bkegley/tree-sitter-graphql @ `5e66e96` (2021-05-10, de-facto grammar; spec stable) | 13→15 + full binding modernization (was 0.17-era) | 3/3 upstream, 12-file smoke 0% | replaces the javascript surrogate |

## Section G — new-language forks (added 2026-07-17, tag `v0.25.0-fork.4`)

| Grammar (dir) | Crate name | Upstream rev forked | ABI | Corpus | Notes |
| --- | --- | --- | --- | --- | --- |
| tree-sitter-zig | `tree-sitter-zig` | tree-sitter-grammars/tree-sitter-zig @ `6479aa1` (2025-09-10) | 15 (pin-style; no scanner) | no upstream corpus at this rev; 12-file smoke 0% | crates.io release is 1.1.2/Dec-2024 — fork tracks the fresher repo |
| tree-sitter-nim | `tree-sitter-nim` | alaviss/tree-sitter-nim @ `ac72ba3` (2026-07-03) | 14→15 + LanguageFn binding modernization | 74/74 upstream, 12-file smoke 0% | upstream publishes NO crates.io crate; MPL-2.0 |
| tree-sitter-dart | `tree-sitter-dart` | UserNobody14/tree-sitter-dart @ `be07cf7` (2026-07-06) | 15 + LanguageFn binding modernization (was 0.22-era) | 197/197 upstream, 12-file smoke 0% | canonical repo; crates.io 0.2.0 tracks a side-fork |

All grammars target the tree-sitter **0.25** runtime.
"0.26-ready?" = regenerated at ABI 15 with `tree-sitter.json` present (loads on newer runtimes); definitive confirmation pending a CLI-0.26 regen pass.
Upstream PR links to be filled when PRs are opened (blocked on GitHub auth).

## Section B — delivered forks

| Grammar | Tag | ABI | Upstream rev forked | Upstream PR | 0.26-ready? |
| --- | --- | --- | --- | --- | --- |
| json5 | v0.25.0-fork.1 | 15 | Joakker/tree-sitter-json5 @ `248b856` | pending | yes |
| dockerfile | v0.25.0-fork.1 | 15 | camdencheek/tree-sitter-dockerfile @ `971acdd` | pending | yes |
| blade | v0.25.0-fork.1 | 15 | EmranMR/tree-sitter-blade @ `5dbdcb0` | pending | yes |
| ninja | v0.25.0-fork.1 | 15 | alemuller/tree-sitter-ninja @ `0a95cfd` | pending | yes |
| jsonnet | v0.25.0-fork.1 | 15 | sourcegraph/tree-sitter-jsonnet @ `ddd075f` | pending (incl. scanner thread-safety fix) | yes |
| dhall | v0.25.0-fork.1 | 15 | jbellerb/tree-sitter-dhall @ `6201325` | pending | yes |
| plsql | v0.25.0-fork.1 | 15 | AndreasMaierDe/tree-sitter-plsql @ `28aebef` | pending (incl. CREATE PROC/FUNC fix) | yes |
| tsql | v0.25.0-fork.1 | 15 | Crary-Systems/tree-sitter-tsql @ `443d2bc` | pending (substantial extension) | yes |
| fish | v0.25.0-fork.1 | 15 | ram02z/tree-sitter-fish @ `f435b0b` | pending | yes |
| less | v0.25.0-fork.1 | 15 | jimliang/tree-sitter-less @ `e5ae624` | pending | yes |
| thrift | v0.25.0-fork.1 | 15 | duskmoon314/tree-sitter-thrift @ `68fd0d8` | pending | yes |
| cue | v0.25.0-fork.1 | 15 | eonpatapon/tree-sitter-cue @ `dd7b90e` | pending | yes |
| pug | v0.25.0-fork.1 | 15 | zealot128/tree-sitter-pug @ `13e9195` | pending (incl. build fixes) | yes |
| stylus | — | — | none found (no tree-sitter stylus grammar exists) — **DROPPED 2026-07-16** (commissioning out of scope; revisit if a community grammar appears) | — | — |
| freemarker | v0.25.0-fork.1 | 15 | debba/tree-sitter-freemarker @ `36bb293` | pending (bindings finished) | yes |
| sparql | v0.25.0-fork.1 | 15 | GordianDziwis/tree-sitter-sparql @ `1ef52d3` | pending | yes |
| vyper | v0.25.0-fork.1 | 15 | madlabman/tree-sitter-vyper @ `e4d43a8` | pending (scanner build fix + C port) | yes — scanner ported C++→C (2026-07-17), CLI loads it (74/74 parses) |
| cobol | v0.25.0-fork.1 | 15 | yutaro-sakamoto/tree-sitter-cobol @ `e99dbdc` | pending | yes |
| abap | v0.25.0-fork.1 | 15 | mkoval1/tree-sitter-abap @ `c7604df` | pending | yes — LICENSE materialized 2026-07-17 from upstream's MIT SPDX declaration in Cargo.toml (see README licensing note) |
| abap (D-extension) | (same tag, moved to `6a15e47`) | 15 | + FORM/ENDFORM, PERFORM (incl. `name(prog)`/IN PROGRAM/IF FOUND), ELSE/ELSEIF, CASE/WHEN, ordering comparisons; 105/105 corpus | pending | yes |
| rpgle | v0.25.0-fork.1 | 15 | extracted from mayflower/rpg-explainer @ `a1a8960` (path `tree-sitter-rpg/`, grammar from `718f7d5`) | pending | yes |
| hlasm (ibmhlasm) | v0.25.0-fork.1 | 15 | janus-llm/tree-sitter-ibmhlasm @ `5f7ef6f` | pending (incl. lib.rs fix) | yes |

## Section A — pinned forks

All three upstreams were already 0.25-clean (modern `LanguageFn` bindings) — forks exist purely for pinning; diffs are smoke-tests/README only (plus a test-only dev-dep bump for r).

| Grammar | Tag | ABI | Upstream rev pinned | Upstream PR | 0.26-ready? |
| --- | --- | --- | --- | --- | --- |
| hcl | v0.25.0-fork.1 | 15 | MichaHoffmann/tree-sitter-hcl @ `64ad627` (2026-01-17) | pending (symbol rename is fork-side) | yes. **fork.6: C symbols renamed to `tree_sitter_hcl_ng`** + `links` key — ends the latent link collision with crates.io tree-sitter-hcl (ast-grep). Rust API unchanged, node kinds unchanged, 102/102 |
| cmake | v0.25.0-fork.1 | 14 | uyha/tree-sitter-cmake @ `ca627bb` (2026-07-08) | n/a (no code change) | no — pin-only diff kept upstream ABI 14; one `tree-sitter generate` away |
| r | v0.25.0-fork.1 | 14 | r-lib/tree-sitter-r @ `58a2279` (2026-06-22) | n/a (dev-dep bump only) | no — pin-only diff kept upstream ABI 14; one `tree-sitter generate` away |

## Section C — template languages

| Language | Verdict | Repo / rev | Notes | 0.26-ready? |
| --- | --- | --- | --- | --- |
| jinja2 | **adopt-as-is** | cathaysia/tree-sitter-jinja @ `c213d37` (v0.13.0, 2026-07-02, crates.io) | Two grammars: `jinja` + `jinja_inline` (wire both, as nvim-treesitter does). ABI 15, active, big corpus, injections.scm. Legacy `language()` binding but loads on 0.25 — no fork per rule E. | yes |
| razor | **adopt-as-is** | tris203/tree-sitter-razor @ `900f53d` (2026-06-11, crates.io 0.1.0) | Already exactly the target LanguageFn shape; ABI 15; injections for C#/HTML islands. | yes (dev-tested on 0.26.8 upstream) |
| twig | **forked** — tag `v0.25.0-fork.1` @ `b626250` | gbprod/tree-sitter-twig @ `0afd9a6` (Helix/nvim pin) | ABI 14→15, LanguageFn binding, 12-file corpus 0% errors, 48/48 upstream corpus. injections.scm preserved (upstream queries name 3 not-yet-existing node types — warns, documented). License WTFPL. | yes |
| angular | **adopt-as-is** | dlvandenberg/tree-sitter-angular @ `38a8014` (2026-05-15, crates.io 0.9.2) | ABI 15, active, extends tree-sitter-html (needs html grammars wired). Crate pins `tree-sitter ~0.25`. | partial — grammar loads on 0.26; published crate pins ~0.25 |

| liquid | **forked** — tag `v0.25.0-fork.1` @ `1d01415` | hankthetank27/tree-sitter-liquid @ `e45dbac` (nvim pick; Shopify's own repo is archived) | Upstream Rust crate was doubly broken (0.20 hard dep + build.rs never compiled scanner.c). ABI 15, LanguageFn, scanner compiled, 92/92 upstream corpus, 12-file smoke 0%. Gaps: space-separated for-modifiers, `render ... with` dotted access, Shopify-style include args. | yes |
| handlebars | **adopt-as-is** | ember-tooling/tree-sitter-glimmer @ `c67a736` (2026-07-03) | De-facto handlebars grammar (nvim+Helix). ABI 15; legacy `language()` binding but verified on 0.25 and builds on 0.26.3. | yes |
| mustache | **adopt-as-is** | TheLeoP/tree-sitter-mustache @ `0f1f3cf` (2025-12-18) | ABI 15, LanguageFn. Own CI test can't load (dev-dep 0.24 vs ABI-15 parser) — consumers unaffected; upstream-note material. Use for `.mustache`; glimmer covers `.hbs`. | yes |
| jsp | **forked** — tag `v0.25.0-fork.1` @ `9d9c8f4` | karlvr/tree-sitter-jsp @ `5cec1a3` (2026-04-01) | Net-new Rust bindings (upstream had Swift/C only). Template-overlay design: HTML/Java via injections (preserved). ABI 15, 8/8 upstream corpus, 12-file smoke 0%. (merico-dev candidate rejected: dead since 2021.) | yes |
| jsf/facelets | **none-found** | — | No tree-sitter grammar exists. Practical path: XHTML via html/xml grammar + EL injection; the jsp fork already parses `#{}` deferred EL. | — |
| haml | **adopt-as-is** | vitallium/tree-sitter-haml @ `3ea1526` (2026-02-03) | ABI 15, LanguageFn, active, injections present. | yes |

_Pending research: slim, nunjucks, mdx, marko; jinja2-proper fork (final brief C6) in flight._

## Section E — category sweep (critical tier)

| Language | Verdict | Repo / rev | Notes | 0.26-ready? |
| --- | --- | --- | --- | --- |
| objc | **adopt-as-is** | tree-sitter-grammars/tree-sitter-objc (amaanq) @ `181a81b` (2025-01-31, crates.io 3.0.2) | ABI 14, verified loads/parses on 0.25. ⚠️ **ObjC++ (.mm) NOT covered** — needs a separate decision. | no (ABI 14; likely loads, not regenerated per rule E) |
| matlab | **adopt-as-is** | acristoffers/tree-sitter-matlab @ `c9ef947` (2026-06-25, crates.io 1.3.0) | ABI 15, LanguageFn, active. | yes |
| go-template | **forked** — tag `v0.25.0-fork.1` @ `5624cef` | ngalaiko/tree-sitter-go-template @ `aa71f63` | Upstream Rust binding was broken (wrong C symbol `tree_sitter_go_template` vs exported `tree_sitter_gotmpl` — could never link); fixed + ABI 15 + LanguageFn. 90/90 upstream corpus; 12-file corpus 0%. Helm dialect shares the parser (no separate Rust binding upstream). | yes |
| gomod | **forked (pin)** — tag `v0.25.0-fork.1` @ `d5d5f8b` | camdencheek/tree-sitter-go-mod @ `2e88687` (2025-10-22) | Upstream HEAD already modern (ABI 15, LanguageFn) — pin-style fork per final brief C5; diff is tests/README + dev-dep. Gaps: no `godebug` directive; absolute `/` replace paths don't parse. | yes |
| gosum | **forked (pin)** — tag `v0.25.0-fork.1` @ `911d5ff` | amaanq/tree-sitter-go-sum @ `27816eb` (2025-07-10) | Regenerated ABI 14→15; binding was already LanguageFn. Gaps: `!`-escaped uppercase module paths, empty files. | yes |
| ipynb (Jupyter) | **out-of-scope by design** | — | Container format (JSON wrapping cells), needs a consumer-side extractor, not a grammar. Recorded so it doesn't look forgotten. | — |

### Injection grammars

| Language | Verdict | Repo / rev | Notes | 0.26-ready? |
| --- | --- | --- | --- | --- |
| jsdoc | **adopt-as-is** | tree-sitter/tree-sitter-jsdoc @ `658d18d` (official, v0.25.0) | ABI 15, modern LanguageFn. Injection target for JS/TS `/** */` comments. | yes |
| doxygen | **forked** — tag `v0.25.0-fork.1` @ `366b987` | tree-sitter-grammars/tree-sitter-doxygen @ `ccd998f` (2024-06-09) | Was 0.20-era legacy binding, ABI 14 → 15, LanguageFn, injections.scm preserved + exported. **fork.5: `///`/`//!`/`///<` triple-slash comments now parse** (multiline opener anchored on `/*`; continuation `///` prefixes skipped). 35/35 corpus incl. 2 regression tests. | yes |
| comment | **adopt-as-is** | stsewd/tree-sitter-comment @ `66272d2` (2025-12-16, v0.3.0) | ABI 15, LanguageFn. (Worklist's org attribution was wrong — still lives under stsewd, active.) Ships NO queries dir — consumers supply their own. | yes |
| regex | **adopt-as-is** | tree-sitter/tree-sitter-regex @ `b2ac15e` (official, 0.25.0) | ABI 15, LanguageFn. Lookarounds/backrefs/unicode-props verified clean. | yes |

_Pending sweep research: docs+tooling (rst/asciidoc/sass/just/nu/vim/elisp), apex/move/cairo/mojo, hardware+shaders (verilog/vhdl/glsl/hlsl/wgsl/gdscript)._

### Section D research (final brief) — occurring-in-repos, availability unconfirmed

| Language | Verdict | Repo / rev | Notes | 0.26-ready? |
| --- | --- | --- | --- | --- |
| ragel | **forked** — tag `v0.25.0-fork.1` @ `8d16bc9` | alemuller/tree-sitter-ragel | ABI→15, LanguageFn, node-types committed, 12-file corpus, tests green. | yes |
| elvish | **forked** — tag `v0.25.0-fork.1` @ `a7bf5ca` | elves/tree-sitter-elvish @ `5e7210d` (2023-07-17) | ABI 15, LanguageFn, 12-file corpus, tests green. | yes |
| velocity | **none-found** | — | No tree-sitter grammar for Apache Velocity/VTL exists (GitHub/nvim/Helix/Zed all empty; only the official JavaCC parser). Not built (rule 5). | — |
| rbs | **adopt-as-is** | joker1007/tree-sitter-rbs @ `5282e2f` (2025-11-14) | ABI 15, LanguageFn, tree-sitter.json, full grammar + queries; verified loads on 0.25. (Minor: keeps `tree-sitter` in `[dependencies]` not dev-only — builds fine; not worth a fork.) | yes |
| neon | **forked** — tag `v0.25.0-fork.1` @ `8d791cb` | shubhamdhaboya/tree-sitter-neon @ `20a06e9` (2026-05-29) | Real grammar (INDENT/DEDENT scanner) but no Rust crate (bindings gitignored). Added full bindings, ABI 15, 12-file corpus 0%, 10/10 upstream corpus. **fork.5: comma-less multiline entity arguments now parse** (line break = separator; 11/11 incl. regression test). | yes |

### Recovered stalled-agent repos (finished manually; UNCOMMITTED — user commits/tags)

| Language | Verdict | Repo / rev | Notes | 0.26-ready? |
| --- | --- | --- | --- | --- |
| sass (indented) | **forked** (C7) | bajrangCoder/tree-sitter-sass @ `fb280c4` (2026-01-18) | Indented `.sass` grammar **does exist** (parses indented 0-err, rejects braced) — resolves C7 without SCSS-adaptation. Built full Rust bindings from scratch (upstream had none), 12-file corpus 0 errors. **fork.5: `@each` bare comma-list iterables now parse** (43/43 incl. regression test). | yes |
| rst | **forked** | stsewd/tree-sitter-rst @ `a60f107` (2026-06-09) | ABI 15, LanguageFn, 12-file corpus 0 errors. | yes |
| vim | **forked** | tree-sitter-grammars/tree-sitter-vim @ `039c8d0` (2026-07-12) | ABI 15, LanguageFn, external scanner, 13-file corpus 0 errors. | yes |
| cairo | **forked** | starkware-libs/tree-sitter-cairo @ `b04ffb8` (2026-06-14) | Cairo 2.x/Starknet. Fixed Cargo (was `tree-sitter` hard dep, v0.0.1, wrong repo URL); 12-file corpus 0 errors incl. contracts/interfaces/generics. | yes |
| move | **forked** | (agent-tagged) | ABI 15, LanguageFn, 12-file corpus, tests green, tagged. | yes |
| groovy | **published** — tag `v0.25.0-fork.1` @ `8073fed` (2026-07-16) | dekobon standalone grammar (synthesises murtaza64 + amaanq) | Clean-passing base committed and tagged; corpus + stress tests green. **Named-argument commands SUPPORTED since 2026-07-17** (GLR fork + dynamic precedence; 528/528 tests incl. new regression pins for `agent any` and typed-`throws` methods). | yes |

### Section D research (final brief) — occurring-in-repos, availability unconfirmed

| Grammar | Tag | ABI | Upstream rev forked | Upstream PR | 0.26-ready? |
| --- | --- | --- | --- | --- | --- |
| ada | v0.25.0-fork.1 @ `a21dbbc` | 15 | briot/tree-sitter-ada @ `6b58259` (2025-12-16) | pending (regen-only; binding was already modern) | yes |
| clojure | v0.25.0-fork.1 @ `f48ebc6` | 15 | sogaiu/tree-sitter-clojure @ `e43eff8` (2025-08-26) | n/a — upstream rejects bindings by policy; Rust binding is a permanent fork-side diff | yes |
| abap (FORM/PERFORM + CASE + ELSE ext.) | v0.25.0-fork.1 moved to `6a15e47` | 15 | see Section B row | pending | yes |

Completeness findings: ada — "partial-by-design" outdated, zero holes found (127/127 upstream corpus, Ada 2022 expressions parse); clojure — reader-level design respected, all reader syntax verified (115/115), no extensions; consumers interpret forms semantically.

_Pending: groovy, hlasm macros._
