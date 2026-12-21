# tree-sitter-powershell (fork)

> **Provenance (fork):** forked from <https://github.com/airbus-cert/tree-sitter-powershell>
> (commit `e7bd348`, 2026-07-10).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0, dev-dep pinned 0.25; fixed upstream doctest (its empty-input example fails
> against its own grammar, which errors on empty programs — upstream-PR material); added
> a synthetic smoke-test corpus (test/corpus_smoke/, 10+ files) and tests/smoke.rs.
> Package name `tree-sitter-powershell` kept verbatim. Upstream corpus: 147/147; smoke
> corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests-only diff, rebased onto upstream when it moves; retired
> if upstream ships an equivalent 0.25-line release.
> **Upstream PR:** pending where noted; n/a for pure pins.
> **fork.13:** real-code coverage, local corpus 76.0% → 98.7% of files clean (99.9% of
> valid files; the rest are templates and deliberate syntax-error fixtures). Fixed: empty
> `{}` script blocks; `using` statements; PS7 ternary,
> `??`/`??=`, `?.`/`?[`; `-cin`/`-iin`/`-cnotin`/`-inotin`; case-insensitive number
> suffixes; generic type names (`` List`1[T] ``, `Outer+Inner`, `[[T]]`, assembly-qualified,
> `[T[]][]`); class/enum attributes, `: base()`, dotted/generic base types, enum base types
> and expression values; attributed assignments; `.Method{ }` and `.ForEach(args)`; method
> chains, bare-word arrays, `$var\path` / `${v}/x` / quoted glue, `-p=value`, `--`, lone
> `-`/`+` in command arguments; `./x` and `/bin/x` command names; keyword-prefixed command
> names (`ForEach-Object`, `Process-Item` at block start); `else`/`catch` on the next line
> inside an expression; backtick continuation before `)`; `#` after a variable inside a
> string; empty and blank-line here-strings; `switch` clauses on one line, quoted patterns,
> abbreviated flags; `clean {}`; background `&`. New node kinds (additive): `assembly_name`,
> `base_constructor_call`, `empty_script_block` (`{}`), `null_coalescing_expression`,
> `ternary_expression`, `using_statement`. Known gap: a script with no statement (only
> comments or only `param()`) still errors, as `program` requires its `statement_list`.
> **fork.14:** that gap is closed: a script with only comments (`#requires`, help-only
> files), only a `param()` block or only `using` statements parses clean; `program` gains
> `comment` children and still requires `statement_list` whenever a statement is present
> (node-types additive). Local corpus unchanged at 98.7% (0 regressions, 0 trees changed).
> **fork.18 — trees checked against pwsh** (PowerShell 7.7.0 `Parser.ParseFile`; node-types additive:
> `argument_expression` + `null_coalescing_expression`, `ternary_expression`; `class_method_parameter` +
> `script_parameter_default`; `command_elements` + `invokation_expression`, `member_access`,
> `sub_expression`; `foreach_parameter` gains children; `integer_literal` + `binary_integer_literal`;
> `null_coalescing_expression` and `ternary_expression` fields + `logical_argument_expression`; `program` +
> `named_block_list`; tokens `-throttlelimit`, `.foreach`, `1>`, `1>>`; one change that is not additive:
> the children of `program` are now optional, as an empty file is an empty program): each
> file's statements, commands, parameters, arguments, operators, literals, strings and redirections, with
> their nesting and UTF-16 positions, compared with the pwsh AST (pwsh decides validity). Local corpus
> (2,658 files): identical 1,897 → 2,166; thirteen rounds of fresh repos (73 projects, 14,638 files:
> modules, DSC resources, build and CI scripts, installers, Pester suites, admin toolkits, the
> PowerShell and PSScriptAnalyzer test suites): every disagreement fixed or explained; rounds 12 and 13
> found nothing new. Parse table 3,264 → 3,278 states.
>   1. Command arguments as pwsh reads them: `--name`, `--name=value` and a dash word holding a quote or
>      a backtick (`-o"x"`, `-name="a b"`) are bare words, as is a dash word after `--`
>      (`cmake --build . -- -m`), `-#`, a dash and a number glued to text (`-.4em`, `-4kb`), a lone `$`,
>      `@scope/pkg@1.0` and a bracket word that is no type literal (`[$name]`, `[R]econ`); a variable
>      glued to text is one word (`$root\bin\x.exe`, `${dir}/x`, `$user@$server`) and a word may hold
>      `${name}` and `$(...)`; a string or a subexpression glued to text is two arguments
>      (`cmd "a"+$b`, `$(Split-Path $p)/x.psm1`), a dot after a string before a blank a third
>      (`Write-Host "Done".`); a brace ends a word (`Resource Name{`); a word never starts with a
>      redirection (`>out.txt`, `2>$null`); tabs and no-break spaces separate arguments, blanks may precede
>      an array comma; a parameter or a comment may follow a string directly (`It "x"-Skip`, `'a'#note`).
>   2. Names: Unicode letters in identifiers; several scope or drive prefixes (`$global:pshazz:color:fg`);
>      sigils and slashes in parameter names (`-Schema$name`); command names led by digits (`7z`), `*`
>      or an escaped character, or starting with a statement keyword (`Class-Name`, `Enum-AllTokens`).
>   3. Typography: en dash, em dash and horizontal bar as the dash of operators and parameters
>      (`$a –match $b`); typographic quotes delimit strings (`“x”`, `‘y’`).
>   4. Lines: a backtick and a blank where a token starts are a blank (`if ($a)` {`); a line continuation
>      right after a parameter, a variable or a string (CRLF included); a leading `|` continues a
>      pipeline; `for` clauses on separate lines; a line may start with `$x` or `$(...)`; here-string
>      lines starting with an expansion or an escape.
>   5. Expressions: `0b1010`; `?:` and `??` in method arguments; a range leading a pipeline; `& $o.M`;
>      script-level `begin`/`process`/`end`; class method parameter defaults; `[bool]$x = $false`; a member
>      access or a method call on a parenthesized argument glued to the command name
>      (`Get-ADUser(...).Manager`); a script block as the only argument of a member or static method
>      (`$a.Where{ $_ }`, `[T]::Create{ }`); `$a.ForEach` without a call is a member access; workflow
>      `foreach -parallel -throttlelimit 5`; an empty file is an empty script.
>   Upstream tests corrected: `Unix-like native command` (commands.txt), `--single-branch` is an argument
>   (`generic_token`), as pwsh reads `--name`; `Access object attribute from subexpression`
>   (expressions.txt), `. $_.FullName` dot-sources a member access, as in pwsh. Fork tests: `Parameter
>   with attached value` gains `-p=value -level:3`; in `End of parameters marker` the `--verbose` after
>   `--` is an argument. Cases: `test/corpus/fork15-xcheck.txt` (46), `fork15-crlf.txt` (1, CRLF kept by
>   `.gitattributes`); corpus tests 178 → 225/225. Local corpus vs fork.14: 2,622 of 2,658 files clean
>   before and after (99.92% of the files pwsh accepts), 0 regressions, 473 clean trees changed (the forms
>   above); the 36 others: 34 that pwsh rejects too, 2 copies of a script with a line led by a dash after
>   a broken continuation (pwsh reads `-x` as a command name). Cost: instructions +6.1% against fork.14 on
>   the corpus (paired runs; CPU ratio median 1.096 over five rounds on a loaded machine, where the same
>   build pair varied from 0.92 to 1.14), all in the lexer: the word classes now exclude the no-break
>   space, the typographic quotes and dashes, and names take Unicode letters, so lexer states test more
>   character ranges (character-set tables 4 → 29, lexer states 2,893 → 2,954; parse table 3,264 → 3,278).
>   Incremental parsing: the runtime keeps only the first byte of the character a token's lexer stops at
>   as that token's lookahead (lexer.c, `current_position + 1`). Whether the `’` after `‘it’` doubles the
>   quote decides where the string ends, so a byte edit inside that 3-byte character left the string
>   reused, and `tree-sitter fuzz` failed (`Typographic quotes delimit strings`, seeds 3 to 6). The
>   single-quoted string and the closing quote of an expandable string now read that character whole: an
>   alternative that would continue past it with U+FFFF (a noncharacter) makes the lexer step over it, at
>   no measurable cost (instructions 0.995 to 1.003 of the build without it). Case `Doubled typographic
>   quotes in every string context`; fuzz seeds 1 to 6 pass. Other tokens that end before a multi-byte
>   character (a name before `”`) keep the runtime limit, which edits on character boundaries never meet.
>   Known limits (fork.18): files saved as UTF-16; a parameter named like a unary operator
>   (`Invoke-Echo -join a,b`); an attribute before an expression outside an assignment (`[A()]$x`); a
>   string or word glued to a parenthesized command (`"a"(b)"c"`); a doubled-quote string inside a
>   subexpression of a string; a member access glued to more bare text (+26% parse states, not taken).
>   Design differences: a bare word holding `$var` or `$(...)` stays one `generic_token` (pwsh nests an
>   expandable string); comma-separated command arguments stay flat (pwsh builds an array literal).
>   Workflows and DSC `Configuration` blocks are not checked (pwsh 7 on this machine rejects them).
> **fork.28: a dash word starting a command is its name.** pwsh reads `-Name $v` where a command
> starts as a command named `-Name` (it fails only when it runs: "The term '-Name' is not recognized");
> it happens after a blank line that ends a backtick continuation, the 2 copies of a script left in
> fork.18. The new hidden token `_dash_command_name` (a parameter's characters) is a `command_name`; it
> is the last token of the grammar, so a unary operator of the same length wins (`-not $x`, `-bnot 5`,
> `-split $s`, `-join $a`) and a longer word is a name (`-notify`). node-types: unchanged. Case
> `test/corpus/fork28.txt`. Parse states 3,278 → 3,278. Local corpus (2,658 files) against fork.27:
> 2,622 → 2,624 clean, 0 regressions, 0 changed; the 34 left are files pwsh rejects. `tree-sitter fuzz`
> with seeds 1, 2 and 3: 0 failures.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.

# tree-sitter-powershell

Powershell grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter)

## References

* [Powershell 7.3](https://learn.microsoft.com/en-us/powershell/scripting/lang-spec/chapter-15?view=powershell-7.3)

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
