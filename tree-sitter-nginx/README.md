# tree-sitter-nginx (fork)

> **Provenance (fork):** forked from <https://github.com/opa-oz/tree-sitter-nginx>
> (commit `47ade644d754cce57974aac44d2c9450e823d4f4`, 2026-01-02).
> **Changes vs upstream:** chosen over the GitLab rival for the larger corpus + scanner;
> pin-style — already ABI 15 + LanguageFn; version aligned to 0.25.0; added a synthetic
> smoke-test corpus (test/corpus_smoke/, 10 files) and tests/smoke.rs. Upstream corpus:
> 30/30; smoke corpus: 0.00% error nodes under the cargo <5% gate.
> **Rebase policy:** conform/tests diff, rebased onto upstream when it moves.
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **fork.19 — checked against crossplane 0.5.8** (nginx configuration parser; one file, no context or
> argument checks; one fact per directive: nesting, name, number of arguments, block). Local corpus (the
> nginx configurations, found by name and content): 72 → 175 of 187 clean (the 12 left are fail2ban
> files, and test data and a playground configuration whose braces do not balance), 0 regressions, 62
> changed trees; of the files crossplane reads, 64 → 178 agree and none disagree. Five rounds of fresh
> repos (29 projects, 1,102 files) until two rounds found nothing new. Parse table 180 → 208 states,
> lexer 466 → 834 states (past the 300-state threshold before and after); speed unchanged (paired CPU
> time 0.98× on the files both versions parse, 0.8× on the whole corpus). node-types additive: new
> `lua_block` and `lua_code`; `source_file` and `block` may hold a `lua_block`, `directive` a
> `string_literal` or `quoted_string_literal`, `map` a `string_literal`, `quoted_string_literal` or
> `value`. Fixes, as `ngx_conf_read_token` reads a configuration:
>
> 1. Upstream PR #8, as it stands: no line break needed after a directive (`server { listen 80; }`);
>    addresses, parameters before a block and entries that start with a non-letter
>    (`upstream app { server 127.0.0.1:8080; }`, `geo $a { 10.0.0.0/8 1; }`); words end where nginx
>    ends them (`upstream app{`, quoted regexes in `location` and `if`, `map "$scheme:$host" $x`).
>    With it, upstream's cap on the indent stack (`src/scanner.c`, upstream main): fork.14 ran for over
>    a minute on 1 MB of NUL or random bytes, now 0.1 s at most.
> 2. A directive may have no parameter: `internal;`, `ip_hash;` (they held an empty `value`).
> 3. A name may go on past letters, digits, `-` and `_`: `text/html html;` in `types`, `example.com 1;`
>    in a `map` (they were split at the `/` or `.`).
> 4. A reserved word (`on`, `auto`, `warn`, `epoll`...) is one only as a whole word:
>    `server_name onetimesecret.*;` and `set $app autobrr;` hold one value each (errors before).
> 5. `return URL;` and `worker_priority -10;` (errors before).
> 6. OpenResty `*_by_lua_block { ... }` is a `lua_block`: its `lua_code` runs to the closing `}` past
>    the braces of Lua strings, long brackets and comments, as lua-nginx-module reads it
>    (`src/scanner.c`); `queries/injections.scm` marks it as Lua (it was read as directives).
> 7. A blank before `;`: `listen 80 default_server ;`, as ingress-nginx writes it (errors before).
> 8. A quote inside a word is a character of it: `location ~* .(\;|'|%22)$ {` (the route ran on to the
>    next quote of the file). Quoted paths (`include "fastcgi.conf";`) and the `syslog:` and `memory:`
>    targets of `error_log` (errors before).
>
> Cases: `test/corpus/fork15_xcheck.txt` (11). Known differences: the arguments of `if`, `location` and
> `map` are one token each, compared by count only; templates (`{{VAR}}`, Jinja) stay errors.

# tree-sitter-nginx

![example](./docs/example.png)


## Features
- [x] Comments
- [x] Directives
- [x] Location
    - [ ] Regex injection
- [x] If
- [x] Map
- [x] Types
    - [x] `boolean`
    - [x] `number`
    - [x] `string`
    - [x] `auto`
    - [x] `size` (`100k`)
    - [x] `time` (`500ms`)
    - [x] `cpumask`
    - [x] `mask`
    - [x] `file`
    - [x] `log_level`
    - [x] `connection_method`



## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
