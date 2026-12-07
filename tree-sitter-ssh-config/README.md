# tree-sitter-ssh-config (fork)

> **Provenance (fork):** forked from <https://github.com/ObserverOfTime/tree-sitter-ssh-config>
> (commit `0c35b243392268f48fd096607da192d76c843398`, 2026-07-24).
> **Changes vs upstream:** pin-style — already ABI 15 + LanguageFn; version aligned to
> 0.25.0; added a synthetic smoke-test corpus (test/corpus_smoke/, 10 files) and
> tests/smoke.rs. Upstream corpus: 11/11; smoke corpus: 0.00% error nodes under the
> cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.19 — checked against paramiko 5.1.0** (`SSHConfig.parse`: the sections, their Host patterns or
> Match criteria, and the keywords of each), with OpenSSH 10.6 `readconf.c` read for what ssh accepts
> (`ssh -G` is never run: it can run `Match exec`). Local corpus: 8 → 13 of 13 clean, 0 regressions,
> 0 changed trees; 8 → 13 agree with paramiko, none disagree. Four rounds of fresh repos (26 projects:
> parser test suites, generated configs, dotfiles, container images; 165 files) until two rounds found
> nothing new; what is left there is what ssh rejects too (unknown options, `Port notanumber`). Parse
> table 1094 → 979 states, lexer 2345 → 2581 states; speed unchanged (paired CPU time 1.00× on the files
> both versions parse, 0.91× on all). node-types additive: the keywords below, `true` and `false`,
> criteria `command`, `sessiontype` and `version`. Fixes:
>
> 1. Values ssh compares without case (`readconf.c` `parse_multistate`, `log.c`, `misc.c`
>    `parse_ipqos`), and `true`/`false` as flags: `ForwardAgent Yes`, `LogLevel quiet` (errors before).
> 2. Options ssh reads and ignores (`Protocol 2`, `UseRoaming no`, `RSAAuthentication`...) and other
>    names of known ones (`KeepAlive`, `IdentityFile2`, `SKeyAuthentication`, `SmartcardDevice`...).
> 3. A section runs to the next Host or Match: a blank line no longer ends it (`Host a`, `User x`, blank,
>    `Port 22` put `Port` in the global section), so a comment before the next Host is in it too; a
>    parameter in it may end with a comment, and a Host may have no parameter.
> 4. A last line without newline (`src/scanner.c`, new: an empty end of line at the end of the input).
> 5. `Match canonical host x`, `Match final host x` (only `canonical all` parsed); the OpenSSH 10
>    criteria `version`, `sessiontype` and `command`; `tagged ""`.
> 6. The host before `:port` (`src/scanner.c`, as `readconf.c` `parse_fwd_field`): addresses that start
>    with a digit (`DynamicForward 127.0.0.1:1080`), IPv6 in brackets, and `PermitRemoteOpen`, which
>    failed in every form; a field with `/` stays a socket path.
> 7. Wildcards in algorithm lists: in any `-` list and in key-type lists (`-ssh-rsa*,ecdsa-sha2-*`).
> 8. Several files on one `Include` line, `RekeyLimit default none`, `LogVerbose` (it took only `S`).
>
> Cases: `test/corpus/fork15_xcheck.txt` (7), `test/highlight/fork15.ssh_config`. Known differences:
> single-quoted arguments (`SetEnv A='b c'`), `DynamicForward` with a socket path (ssh's parser takes
> it, the manual does not), IPv6 hosts in `ProxyJump`.

# tree-sitter-ssh-config

[![CI][ci]](https://github.com/tree-sitter-grammars/tree-sitter-ssh-config/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)

A tree-sitter parser for OpenSSH client configuration files.

## References

* [ssh_config(5)](https://man.openbsd.org/ssh_config)

## TODO

* [x] Support `ssh_config`
* [ ] Support `sshd_config`

## Editors

- [x] Neovim
- [ ] Helix _(has alternative)_
- [ ] Emacs
- [ ] Zed

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter-grammars/tree-sitter-ssh-config/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix


## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
