# tree-sitter-cmd (fork)

> **Provenance (fork):** forked from <https://github.com/woodruffw-trough/tree-sitter-cmd>
> (commit `3426b136cd4a1585403e60c48d4ef0f9a6cfd22c`, 2026-12-01), MIT. Kept in the
> `tree-sitter-batch/` directory; crate name `tree-sitter-cmd` and C symbol `tree_sitter_cmd`
> are unchanged from upstream.
> **Upstream status:** already ABI 15 with a `tree-sitter-language` `LanguageFn` binding and a C
> scanner; `src/` regenerated with tree-sitter-cli 0.25.10 (`grammar.json` and `node-types.json`
> byte-identical to upstream).
> **Changes vs upstream:** Cargo `links = "tree_sitter_cmd"`, dev-dependency `tree-sitter` 0.25;
> four test-only call sites adapted to the 0.25 Rust API (`field_name_for_child` takes `u32`,
> `named_child` takes `usize`, `QueryMatch::captures` is a field); added a synthetic smoke corpus
> (`test/corpus_smoke/`, 14 files, 0 ERROR/MISSING) and `tests/smoke.rs`. Upstream corpus:
> 316/316. No grammar change in fork.13.
> **fork.14 fixes for real code** (grammar and scanner; node-types additive only, new kinds
> `foreign_code`, `paren_comment`, `bare_goto`, `bare_call`, `macro_block_statement`):
> - Hybrid scripts: after a top-level line that always jumps (an `&` segment that starts with
>   `exit` or `goto <label>` and is not piped; `@`, `;`, `,`, `=` prefixes and indentation
>   allowed), the lines up to the next label may be read as one `foreign_code` node. Batch
>   reading wins when it parses. `:name:` marker lines do not end the region, and a later jump
>   line before the next label does not start a second one. This covers PowerShell, JScript,
>   HTA, Python and data tails.
> - A colon comment may start with redirections: the `<# : …` and `<!-- : …` hybrid headers.
> - `for %%x in %list% do …`: an expansion as the whole FOR set.
> - `(goto)`, `(call)` and `(call )` as the whole body of a block (`bare_goto`, `bare_call`).
>   A bare `goto` or `call` line stays an error, as upstream tests expect (accepted since fork.31).
> - `rem.` inside a block stops at `)`, so `else (rem.)` closes its block.
> - `%\n%` at the end of a line continues an unquoted SET value (macro definitions).
> - Lines led by `;`, `,` or `=` (`;:label`, `;exit /b`, a lone `;`), and separators after a
>   closing `)`.
> - With no block open, `)` followed by text on a line is a `paren_comment` (cmd ignores the
>   line). A lone `)` stays an error, as an upstream recovery test expects.
> - `!!` is an empty delayed reference, so its second `!` no longer pairs with a later one.
> - A variable followed by a `(` that ends the line, as in `%IF_DEBUG% (`, opens a block
>   (`macro_block_statement`, with an optional ELSE).
> - The ignored text after a GOTO target may contain `)` when no block is open.
>
> Tests: 20 synthetic cases in `test/corpus/fork_additions.txt`; upstream corpus 316/316; smoke
> corpus 15 files (adds a hybrid script), 0 ERROR/MISSING.
> **fork.15 (checked against cmd syntax):** no cmd.exe on the build machine, so every failure was
> checked against the documented cmd syntax, its parsing phases and `GRAMMAR_DESIGN.md`. Six rounds of
> fresh repos (29 projects, 787 files: batch utility and hybrid collections, the CPython, Ruby, Go and
> Vim build scripts, vcpkg, .NET runtime CI, Windows activation, image and tweak tools, app and server
> launchers such as Elasticsearch, Kafka, Hadoop and JMeter, the Kotlin compiler, ConEmu, cmder,
> DirectXShaderCompiler, mpc-hc, Notepad++, PrusaSlicer). Rounds 5 and 6 found nothing new.
> node-types unchanged, parse table unchanged (2,659 states), instructions unchanged.
>   1. A caret after a literal percent is an escape, since cmd turns `%%` into `%` before it reads
>      carets: `%%^)` and `%%^&` are a `percent_literal` and an `escape_sequence`. A FOR variable is
>      never named `^`. fork.14 read `%%^&done` as a loop variable, an `&` operator and a command.
>   Cases: `test/corpus/fork15-xcheck.txt` (1). Corpus tests 336 → 337/337. Local corpus: 1,576 of
>   1,585 files clean before and after (99.75% of the 1,580 batch files), 0 regressions, no tree
>   changed. The 9 others: 5 are not batch (an OS/400 CL `.cmd`, four OS/2 REXX `.cmd` files of Apache
>   Ant), 4 copies of a WildFly `standalone.bat` with a lone `)` line, which cmd ignores but the upstream
>   recovery test `unmatched close does not change later block depth` keeps an error.
>   Known limits (fork.15): a delayed reference that starts in an IF operand string runs into the
>   command after it (`if not exist "!1&@" mkdir "!1&@"`, while cmd expands IF operands apart); a label
>   name followed by blanks and a `:` (`: name :`) is read as line text, the longer token; a hybrid tail
>   after a conditional exit (`if errorlevel 1 (exit /b) else (rem.)`, then WSF XML) is read as batch;
>   text after the `)` of a block that is no operator or redirection (`(robocopy ...) ^& IF ...`) is an
>   error (cmd's behavior there is not verified); a bare `call` line stays an error (upstream tests).
>   fork.31 fixes three of them: the reference in the IF operand, the label name and the bare `call`.
>   `deep_tag_50k` (bar_check) takes 31 s at fork.14 and now alike, over the 60 s harness limit under
>   runtime 0.25.10, and passes under 0.27.1.
> **fork.17 (CALL targets):** the target of `call :label` is a `label_reference`, as for goto, so
> subroutine calls resolve like gotos: `label_reference` holds the colon and `name: (label_name)`,
> the first word after the colon (an expansion such as `call :%~1` included). The words after it stay
> `argument` fields and redirections stay redirections. `call label`, without a colon, is a file or
> command call and keeps an `argument` target. node-types: `call_statement.target` + `label_reference`.
> Parse table 2,659 → 2,725 states. Expectations corrected in place, the target only: the corpus tests
> `single-colon definitions and inline comment` (comments.txt), `compact parenthesized comparison before
> CALL` and `call with input redirection` (edge_cases.txt), `call label with args`, `call with colon
> glued to keyword` and `call preserves redirections in source order` (goto_call.txt), and the Rust
> fingerprint `IF and CALL fields` (tests/cst_fingerprints.rs). Case: `test/corpus/fork17-additions.txt`.
> Local corpus against fork.16: 0 regressions, 97 trees changed, exactly the 97 files that hold
> `call :label` (555 calls).
> **fork.19 (a lone `)`):** with no block open, a `)` alone on its line is an `empty_paren_comment`.
> cmd's phase 2, as dbenham describes it ("How does the Windows Command Interpreter (CMD.EXE) parse
> scripts?"): "If the parenthesis counter is 0 and the parser is looking for a command, then `)`
> functions similar to a REM statement as long as it is immediately followed by a token delimiter,
> special character, newline, or end-of-file". `paren_comment` (fork.14) already covers the `)` that
> text follows. node-types: new kind `empty_paren_comment`, a child of `program` and `block`. Parse
> table 2,725 → 2,727 states. Upstream test corrected in place: `unmatched close does not change later
> block depth` (recovery.txt) expects `(empty_paren_comment)` where it expected an ERROR; the later
> block depth is unchanged. Case: `test/corpus/fork19-additions.txt`. Local corpus against fork.17:
> 0 regressions, 4 files fixed (the copies of WildFly's `standalone.bat`), no other tree changed;
> 1,580 of 1,585 clean, the 5 others are not batch (OS/400 CL and OS/2 REXX `.cmd` files).
> **fork.24 (reference parts and the FOR /F command):** two requests from a consumer, both additive.
> No cmd.exe on the build machine; the rules come from Microsoft's `set`, `call` and `for` pages and
> SS64.
> 1. A variable reference keeps its parts. `variable` (`%x%`) and `delayed_variable` (`!x!`) hold
>    `name: (variable_name)`, the kind `set` bindings use, so a read and its `set` meet by the name's
>    text. A modifier is `operation:`, either `variable_substitution` (`pattern: (substitution_pattern)`,
>    `replacement: (substitution_replacement)`, so `%x:*a=b%` and `%x:a=%` too) or `variable_substring`
>    (`offset: (substring_offset)`, `length: (substring_length)`, negative values included). The name
>    runs to the first colon after its first character, else to the closing sign; a colon with no `=` and
>    no `~` after it ends the name too and leaves a pattern with no replacement (cmd's first phase).
>    In a delayed name an unquoted caret is already gone and a `^^` leaves one that escapes the next
>    character. `parameter` (`%1`) and `parameter_tilde` (`%~dp0`, `%~$PATH:1`) hold
>    `number: (parameter_number)`, one kind for both; `parameter_tilde` also has
>    `modifiers: (parameter_modifiers)` (`~dp`) and `search: (parameter_search)` (`$PATH:`). `%*` and the loop variables keep their shapes. The scanner reads the whole reference
>    first, so a lone `%` is still text, and hands out its parts; a delayed reference whose text has
>    a quote keeps the older splitting and has no children (since fork.31 it has them in a quoted SET
>    value).
> 2. The set of `for /f` is read by the options. The scanner reads the option text for `usebackq`
>    (a word, any case) and starts one of two statements. Without it, a set that is one `'...'` is a
>    `for_command` and one `"..."` a `for_string`. With it, the command is `` `...` ``, `'...'` is a
>    `for_string` (one `text` that keeps its spaces, plus expansions) and `"..."` is a
>    `for_file_name`. The quote must reach the closing parenthesis, so `('echo hi) do ...`, a set
>    with several words and `(list.txt)` stay `argument`s. Line breaks may stand between `(` and the
>    quote and between the closing quote and `)`. The command ends at the last quote before `)`; any
>    other quote in it is an ordinary character (`'ps -f 'x''`, `name^='x.exe'`), and `('')` is an
>    empty `for_command`. `for_command` holds `command:`: a
>    `command`, `pipeline`, `seq_list`, `and_list` or `or_list`, whose operators and redirections are
>    the caret-escaped `^|`, `^&`, `^&^&`, `^|^|`, `^>`, `^>^>`, `^<`, `2^>`, `^>^&` (the inner command
>    line sees them without the caret). Unescaped operators are errors, as before. Inside the quotes
>    `if`, `for`, `set` and `call` are plain commands.
> node-types: additive; new kinds `for_command`, `for_string`, `for_file_name`, `variable_substitution`,
> `variable_substring`, `parameter_modifiers`, `parameter_search`, `substitution_pattern`, `substitution_replacement`, `substring_offset`,
> `substring_length`, `parameter_number`; new fields on `variable`, `delayed_variable`, `parameter`,
> `parameter_tilde`. Parse table 2,727 → 4,222 states (+55%): each split reference adds states in every
> place an expansion can stand. Corrected in place: corpus tests that expected `for /f` sets as
> arguments, the expectations of two recovery trees, one highlight-capture count and the helper of
> four Rust tests that collect `variable_name`. Cases: `test/corpus/fork24-additions.txt`,
> `tests/fork24.rs`, smoke file 16. Local corpus against fork.23: 0 regressions; every tree differs
> only by these nodes (1,580 of 1,585 clean).
> **fork.26 (percent references inside a delayed one):** cmd expands `%...%` before `!...!`, so in
> `!s:~%i%,1!`, `!s:~%i%,%n%!`, `!s:%a%=%b%!` and `!%name%!` each `%i%` is a `variable` (or `parameter`,
> `parameter_tilde`) node inside the `substring_offset`, `substring_length`, `substitution_pattern`,
> `substitution_replacement` or `variable_name` that holds it, between the text of that part. A
> reference with no percent reference inside, and `%s:~%i%%`, are as before. node-types: additive
> (those five kinds gain the three reference kinds as children). Parse table 4,222 → 4,279 states
> (+1.4%). Cases: `test/corpus/fork26-additions.txt`.
> **fork.31 (names of commands and labels, `for /f` sets over several lines):** no cmd.exe on the build
> machine. The rules come from ReactOS's cmd source (`cmd.c`, `parser.c`, `echo.c`, `for.c`, `goto.c`),
> the DosTips threads 774 and 3803, and the description of cmd's parsing phases on Stack Overflow
> (question 4094699).
> 1. A sign ends the name of an internal command. ECHO skips the sign and prints the rest, so the sign
>    is an anonymous token before the arguments: `echo.`, `echo:usage: tool`, `echo(text (in parens)`.
>    After any other internal command it starts the first argument: `cd..`, `cd\`, `dir/w`,
>    `type.\notes.txt`. A backslash does so only after a command that takes a path, and an extension
>    such as `.exe` keeps the word whole, so `start\run.cmd` and `echo.exe` are names of programs. The
>    name of a program that is one plain word is a leaf, with its signs: `python.exe`, `tools/run`. A
>    sign ends the keywords `goto`, `call` and `set` too: `call.\x.cmd`, `goto+x`.
> 2. A name of a command or a jump target with an expansion, a quoted part or an escape in it has a
>    `text` node for each plain part, in source order: `tool%x%`, `bin\run_%1.exe`, `call :h_%x%`. The
>    same holds inside a delayed reference: `!arr_%i%!`.
> 3. The quotes of a `for /f` command or string can stand on any line of the set. A line break between
>    them separates words, and a caret at a line end works as outside a set. `^^^|` leaves a literal bar
>    for the inner command line, so it is one `escape_sequence`, and so is `^|` between `^"` quotes. A
>    quote or a parenthesis inside `%name%` does not end the set: `'dir "%x:"=%"'`,
>    `'dir %ProgramFiles(x86)%'`. The option `useback` is read like `usebackq`, as in cmd, and needs no
>    blank after it.
> 4. A label name ends at the first blank, as cmd reads it, in the definition and in the target. The
>    rest is `label_text`: `:sub  what it does`, `goto sub now`. A label line with a trailing blank was
>    a `colon_comment` before. An expansion in the text after a target keeps its node. `goto +sub` and
>    `goto sub^ now` jump to `sub`.
> 5. `call` and `goto` without a target are `bare_call` and `bare_goto` anywhere, `call :sub:x` parses,
>    a double quote is not part of a delayed name (`if exist "!a" md "!a"`), `set "x=!x:"=!"` has the
>    parts of its reference, and `%\n%` at a line end has its name.
> 6. A loop variable ends before punctuation. After modifier letters only a letter, a digit, `#`, `@` or
>    `*` is the name, and else the last of the letters is: `%%~nf.out` is `%%~nf` and the text `.out`.
>    `%%` before `\`, `/`, `:`, `,`, `;`, `!`, `[`, `]`, a single quote or a backquote is a
>    `percent_literal`: `%%ROOT%%\bin`, `%%!counter!`. Before, the sign was the name of the variable, in
>    328 places of the real scripts below, and so was the closing quote in
>    `for /f %%i in ('type %%~f')`. A declaration takes these signs too: `for %%[ in (a b) do`.
> 7. An unquoted `)` closes the block after a redirection in SET too: `if a==b (set x=1 >nul) else (goto y)`.
>    Before, `) else (goto y` was more text of the value. `@` before the command of a set is a
>    `quiet_statement`. The words between two literal bangs are read as usual:
>    `echo Done! See "a.txt" now!` has four arguments.
>
> node-types: new anonymous tokens `.`, `/`, `\`, `+`, `[` and `]`. `bare_goto` and `bare_call` have
> `redirect` fields and stand wherever a command can. `substitution_pattern`,
> `substitution_replacement`, `substring_offset` and `substring_length` can hold `text`.
> The `command` of `for_command` can be a `quiet_statement`. `label_reference` has at most one `name`.
> Parse table 4,279 → 4,648 states (+8.6%), lexer 241 → 248. Corrected in place, because they expected
> the old reading: 27 corpus cases, five of them with a new title, and seven Rust tests. The highlight query now also marks the label of `call :label`. Cases:
> `test/corpus/fork31-additions.txt`, `tests/fork31.rs`. Real scripts against fork.30 (1,601 local ones
> and 994 of 38 public projects): 0 new failures, 5 files fixed. Of the 20 files that still have an
> error, 10 are REXX or OS/400 CL with a `.cmd` name, 7 hold a WSF or PowerShell script after the Batch
> part, and 3 have a broken statement. Parsing takes about 5% longer.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves.

# tree-sitter-cmd

A [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for Windows
batch scripts (`.bat` and `.cmd`), intended for static analysis.

## Usage

Only Rust bindings are provided:

```rust
use tree_sitter::Parser;

let mut parser = Parser::new();
parser
    .set_language(&tree_sitter_cmd::LANGUAGE.into())
    .expect("loading cmd grammar");

let tree = parser.parse("@echo off\r\n", None).unwrap();
println!("{}", tree.root_node().to_sexp());
```

To parse a file with the CLI, run these commands from a checkout:

```sh
cargo install --locked --version 0.26.11 tree-sitter-cli
tree-sitter parse path/to/script.bat
```

## Limitations

The grammar parses source without expanding variables or executing commands.
Runtime expansion can change how `cmd.exe` interprets that source. A tree without
syntax errors does not guarantee that a script will run successfully.

The parser does not detect input encodings. Node byte ranges refer to the
buffer supplied to Tree-sitter.

See the [syntax tree reference](GRAMMAR_DESIGN.md) for node fields, parsing
behavior, error recovery, and unsupported syntax.

## License

[MIT](LICENSE).
