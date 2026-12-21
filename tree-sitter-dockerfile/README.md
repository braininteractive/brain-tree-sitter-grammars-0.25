tree-sitter-dockerfile
===========================

> **Provenance (fork):** forked from <https://github.com/camdencheek/tree-sitter-dockerfile>
> (commit `971acdd`, 2025-01-12).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 15); added a synthetic
> smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`. Grammar changes: see fork.13.
> **Rebase policy:** grammar diff since fork.13, rebased onto upstream when it moves; retired if
> upstream ships equivalent fixes.
> **fork.29 — optimized lexer, same trees:** the instruction names (`FROM`, `RUN`, … in any case)
> are read by the external scanner instead of the generated lexer, where as case-insensitive
> regexes they took a third of its states. Lex states 349 → 242: under 300, so `tree-sitter generate`
> no longer turns compiler optimizations off in `parser.c`. About 5% fewer instructions per parse
> on real Dockerfiles. Parse states 415 → 415; node-types unchanged; token symbol ids renumbered
> (names unchanged). Local corpus (4,982 files, 111 with errors): every tree identical, error trees
> included. One test changed, an error tree: in `CMD ["serve", 8080]` the skipped `8080` now shows
> as an `unquoted_string` inside the ERROR.
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:** `value` of
> `--mount=type=cache,target=/x`. Trees and node types are the same; a query such as `(mount_param
> value: (mount_param_param) @v)` now matches every one (runtimes up to 0.27 stop at the first child
> under a field on a hidden rule; tree-sitter#6042 fixes it on master). node-types: unchanged. Test:
> `tests/field_query.rs`. Parse states 415 → 415.
> **Upstream PR:** pending (link will be added here once opened).
> **fork.13:** real-world fixes in `grammar.js` and `src/scanner.c` (node-types additive only: new
> kinds `arg_pair`, `flag_param`; `user_instruction.user` also takes `double_quoted_string`;
> `unquoted_string` may hold `double_quoted_string` / `single_quoted_string` parts). Now parsed:
> the legacy `ENV key value` / `LABEL key value` form with the value on continuation lines (the
> value is the rest of the instruction); several declarations per `ARG`, and `ARG NAME=`;
> value-less options (`COPY --link`, `--parents`, `--mount=...,readonly`); comment and empty lines
> inside a continued instruction; shell commands starting with `[` (the scanner checks, as Docker
> does, whether the arguments are a JSON array) and `[` / `\=` inside shell text; `VOLUME [ /x ]`;
> `USER "$UID"`; dotted stage names; values mixing quoted and unquoted parts, `\x` escapes and a
> `$` that starts no expansion; blanks after the last COPY/ADD/VOLUME path; CRLF continuations; a
> last line without a newline or ending in a continuation (also `RUN x \` at the very end); an
> `# escape=` parser directive naming a backtick at the top of the file (the scanner reads it and
> then takes backtick line continuations); a bare `--` ending the options; a `\` before the closing single
> quote where `\'` cannot be an escape (`'a\'b''`, read as Docker does). The tree root now
> starts at byte 0 (an empty token there carries the directives). Clean files: local corpus
> 82.3% (3325/4041) → 98.8% (3992/4041) of all files, 83.3% → 100% of valid ones (the 49 left are
> templates and invalid BuildKit parser fixtures); docker-library/postgres + php +
> nodejs/docker-node 24/110 → 110/110; docker-library/python + redis + nginx 7/52 → 52/52.
> Remaining known gaps: `test/corpus_gaps/`.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.14 node-types completeness:** the external `error_sentinel` (valid only in error recovery, checked by the scanner) is hidden as `_error_sentinel`:
> it was a visible named symbol with no `node-types.json` entry. Only its name and visibility change
> in `parser.c` (same symbol id, same tables); node-types.json unchanged. Local corpus (4,041 files)
> against fork.13: 0 regressions, 0 changed trees. Test: `tests/node_types.rs` (every visible named kind has a node-types entry).
> **fork.20 — trees checked against BuildKit** (`frontend/dockerfile/parser` + `instructions`, v0.35):
> each instruction's keyword, lines, flags, exec/shell form, heredocs and arguments (image and stage,
> keys, path counts). Local corpus 3,921 → 3,948 of 3,958 identical (the 10 left are BuildKit's own
> test file with flags on CMD); five rounds of fresh repos (1,060 files) until two rounds found
> nothing new. node-types additive: `copy_instruction` / `add_instruction` may hold a
> `json_string_array`. Parse table 459 → 415 states; speed unchanged. Fixes, as BuildKit reads them:
> 1. `COPY ["a b", "/dst/"]` / `ADD [...]`: the exec (JSON) form.
> 2. The exec form only when the arguments decode as a JSON array of strings: `CMD ["a"] # x`,
>    `["C:\app"]` (bad escape), `["a",]` are the shell form; `CMD [1, 2]` and nested arrays are an
>    error. fork.13 test "Shell commands starting with a bracket" corrected (`# exec form` is text).
> 3. Heredocs: blanks after `<<` (`cat << EOF`); `<<<` and a bare `<<` start none; a `<<` inside a
>    quoted string starts none; a heredoc ends only at a line that is exactly its word (`EOFX` does
>    not end `<<EOF`). fork.13 test "Heredoc with an empty delimiter" was an unterminated heredoc
>    (BuildKit rejects it): renamed and corrected to its error tree.
> 4. A `<` at the end of a shell line no longer takes the line break (the next line was swallowed).
> 5. A `#` glued to other text (`ADD ${REPO}#${REF} /src`, `"${A}#b"`) is text, not a comment.
> 6. `ENV A=1 \` then `B=2` at the start of the next line: two pairs (blanks end a value, as Docker
>    joins the lines); `A=1\` + `B=2` stays one value. Same for LABEL and ARG.
> Cases: `test/corpus/fork15-xcheck.txt` (11). Known differences: a ` # text` after an instruction's
> arguments is a comment here, while BuildKit reads more arguments (ARG, COPY) or a longer value
> (WORKDIR, legacy ENV) or rejects the line; `WORKDIR /my dir` (a value with blanks) is an error here;
> an empty file or one with only comments is a tree here, an error for BuildKit.

Dockerfile grammar for [tree-sitter][].

[tree-sitter]: https://github.com/tree-sitter/tree-sitter

An action shot of highlighting in neovim:
<img width="886" alt="Screen Shot 2021-06-29 at 08 35 19" src="https://user-images.githubusercontent.com/12631702/123816907-f1f4d780-d8b4-11eb-83d2-95fa3abacaf2.png">


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
