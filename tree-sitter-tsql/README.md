# tree-sitter-tsql

> **Provenance (fork):** forked from <https://github.com/Crary-Systems/tree-sitter-tsql>
> (commit `443d2bc`, 2025-05-26).
> **Changes vs upstream:** parser regenerated with tree-sitter-cli 0.25.10 (ABI 14 -> 15,
> added `tree-sitter.json`); Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> grammar renamed `TSQL` -> `tsql` (the C symbol is now `tree_sitter_tsql`, which also
> fixes the upstream Rust binding that referenced the wrong symbol); removed git-tracked
> case-colliding duplicate C/Swift headers; **substantial grammar extension** (upstream
> covered only SELECT-without-WHERE, EXEC and GO — see "Grammar extension" below);
> two lexer fixes (single-character identifiers, bracketed identifiers with
> digits/spaces); added a synthetic smoke-test corpus (`test/corpus_smoke/`),
> a known-gaps corpus (`test/corpus_known_gaps/`) and `tests/smoke.rs`; upstream's
> 252 corpus tests still pass (expectations regenerated where new named nodes appear).
> **fork.22:** real-code coverage (additive node types only; new cases in
> `test/corpus/fork_*.txt`). New `src/scanner.c` for nested `/* /* */ */` comments.
> Grammar: cursors, `CREATE FUNCTION`/`TRIGGER`, `CREATE DATABASE`/`SCHEMA`/`USER`/`LOGIN`/
> `ROLE`/`TYPE` (`FROM type`, `AS TABLE`)/`ASSEMBLY`, `ALTER ROLE`/`DATABASE`/`INDEX`/`ASSEMBLY`,
> `ALTER COLUMN`, `TRUNCATE`, `UPDATE STATISTICS`, `GRANT`/`DENY`/`REVOKE`, `EXECUTE AS`/
> `REVERT`, `BACKUP`/`RESTORE`, `DBCC`, `RECONFIGURE`, `CHECKPOINT`, `KILL`, `WAITFOR`,
> `GOTO`/labels, `SET` options, empty statements, `APPLY`, `PIVOT`/`UNPIVOT`, table-valued
> functions and `OPENJSON ... WITH`, `VALUES` derived tables, `FOR XML/JSON/BROWSE`,
> `OPTION (...)`, `OFFSET ... FETCH`, `ALL`/`SOME`/`ANY`, `WITH XMLNAMESPACES`, XML methods
> (`.value()`, `.modify()` in `UPDATE` and `SET`), index and join hints, `OUTPUT [INTO]`,
> `COLLATE`, CTEs before DML, computed columns, inline indexes, table options and
> filegroups, `"quoted"` identifiers and `]]` escapes, `IIF`, `AT TIME ZONE`, ranking
> function names as identifiers, CLR static methods (`geography::Point(1, 2, 4326)`,
> `s.Type::Method()`), `EXEC ('a' + 'b' + @c)`. Fixes: `GO` after a select-list alias,
> `GROUP BY`/`ORDER BY` split across lines, `RETURN (expr)`, `((SELECT ...) > 0)` and
> parenthesized set operations as derived tables, `SELECT dbo.f(1)` / `dbo.f(@a) + 1` (GLR
> with `udt_elem`), `db.dbo.t`, quadratic time on long batches (a 9 MB script: minutes →
> 0.5 s). Keywords are extracted through `word` (an identifier token whose letters cover every
> case-insensitive keyword match, `K` → U+212A included), so keywords are matched only where
> the grammar expects them: parse table 22.9k → 16.0k states, 32.7k → 25.7k of the 65.5k
> 16-bit action slots, `parser.c` 41.7 → 41.4 MiB. Real-world corpus (all 10,748 `.sql`
> files): 3,538 → 4,870 clean (32.9% → 45.3%; T-SQL files 54 → 150 of 159), 1,327 fixed.
> The 5 files that now report errors are not T-SQL: a PostgreSQL script (`TRUNCATE
> messages;` without `TABLE`, which fork.21 misread as a procedure call) and 4 copies of a
> 9 MB MySQL dump (46k backtick-quoted column lists): fork.21 gave up with one error over the
> whole file in 1.5 s; fork.22 recovers at every statement, linear at about 0.8 MB/s (12 s).
> Corpus 252 → 314 tests.
> **Licence:** upstream BSD-2-Clause, kept unchanged in LICENSE.
> **Rebase policy:** this fork extends the grammar significantly; if upstream moves,
> changes will be merged manually rather than rebased mechanically.
> **fork.24 (reported fault in runtimes): fields on each child, not on a hidden repeat:**
> `try_block` / `catch_block` of `BEGIN TRY … END CATCH`, `groupBys` of `GROUP BY`, and the `body`
> of `CREATE PROCEDURE` / `CREATE TRIGGER`. Trees and node types are the same; a query such as
> `(try_catch_statement try_block: (_) @t)` now matches every one (runtimes up to 0.27 stop at the
> first child under a field on a hidden rule; tree-sitter#6042 fixes it on master). node-types:
> unchanged. Test: `tests/field_query.rs`. Parse states 16,028 → 16,035.
> **Upstream PR:** pending (link will be added here once opened).

T-SQL grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter).
Adapted from [this T-SQL grammar](https://github.com/antlr/grammars-v4/tree/master/sql/tsql).

## Grammar extension (this fork)

Upstream (~20-30% complete) parsed only: `SELECT` (no `WHERE`/`JOIN`/`ORDER BY`),
`EXEC`, `GO`, and a large built-in/window function library. This fork adds, following
the same antlr `TSqlParser.g4` rule names the upstream is derived from:

- **Expressions**: binary/unary operators with precedence, parenthesized expressions,
  `CASE` (simple + searched), scalar subqueries, multi-part column names (`a.b.c.d`)
- **Search conditions**: `AND`/`OR`/`NOT`, comparisons, `BETWEEN`, `IN` (list or
  subquery), `LIKE`/`ESCAPE`, `IS [NOT] NULL`, `EXISTS`
- **SELECT**: `WHERE`, `HAVING`, statement-level `ORDER BY`, `TOP (n) [PERCENT]
  [WITH TIES]`, `DISTINCT`/`ALL`, `SELECT ... INTO`, qualified `t.*`, table aliases,
  table hints (`WITH (NOLOCK)`), `INNER`/`LEFT`/`RIGHT`/`FULL`/`CROSS JOIN`,
  derived tables, comma-separated table sources, `UNION [ALL]`/`EXCEPT`/`INTERSECT`,
  CTEs (`WITH ... AS (...)`)
- **DML**: `INSERT` (`VALUES`, `SELECT`, `EXEC`, `DEFAULT VALUES`), `UPDATE`
  (incl. `FROM`), `DELETE` (incl. `TOP`), `MERGE` (`WHEN [NOT] MATCHED [BY
  TARGET|SOURCE]` with `UPDATE`/`DELETE`/`INSERT` actions)
- **DDL**: `CREATE TABLE` (column definitions, `IDENTITY`, `NULL`/`NOT NULL`,
  `DEFAULT`, `PRIMARY KEY`/`UNIQUE`/`FOREIGN KEY`/`CHECK` column + table
  constraints), `CREATE [OR ALTER] PROCEDURE` (params with defaults and
  `OUTPUT`/`READONLY`, `WITH RECOMPILE|ENCRYPTION|EXECUTE AS`), `CREATE [OR ALTER]
  VIEW`, `CREATE [UNIQUE] [NON]CLUSTERED INDEX ... INCLUDE ... WHERE`,
  `ALTER TABLE ADD / DROP COLUMN / DROP CONSTRAINT`, `DROP TABLE/PROC/VIEW/INDEX/
  FUNCTION [IF EXISTS]`
- **Control flow**: `BEGIN...END`, `IF/ELSE`, `WHILE`, `BREAK`, `CONTINUE`,
  `RETURN`, `BEGIN TRY/CATCH`, `PRINT`, `THROW`, `RAISERROR`
- **Variables/session**: `DECLARE` (scalar with initializers, table variables),
  `SET @var = expr` (incl. compound assignment), `SET <option> ON|OFF`,
  `SET TRANSACTION ISOLATION LEVEL`
- **Transactions**: `BEGIN/COMMIT/ROLLBACK/SAVE TRAN[SACTION]`
- **Misc**: `USE`, `--` and `/* */` comments, `UNIQUEIDENTIFIER`/`XML`/`SYSNAME`
  types

## GAPS (still unsupported)

Samples for the biggest gaps live in `test/corpus_known_gaps/` (with their own
README) and are excluded from the smoke test:

- Server and security objects: `ALTER LOGIN`, `CREATE CERTIFICATE`, application
  roles, Service Broker (`CREATE QUEUE`/`SERVICE`), `ALTER DATABASE SCOPED
  CONFIGURATION`, `ALTER SERVER CONFIGURATION`, `CREATE DATABASE ... WITH` options,
  `BACKUP ... MIRROR TO`
- CLR procedures and functions (`AS EXTERNAL NAME`)
- `GROUPING SETS`, SQL Server 2025 vector indexes and `TOP ... WITH APPROXIMATE`
- Table hints without `WITH`: `FROM t (NOLOCK)` parses, but as a call `t(NOLOCK)`;
  nested joins (`a JOIN b JOIN c ON ... ON ...`)
- `OPENROWSET(BULK ...)`, linked-server `AT DATA_SOURCE`
- UDT methods on variables (`@x.ToString()`) and on a static call's result
  (`T::m().p`)
- Some reserved/builtin keywords (e.g. `LEFT`) cannot be used as plain
  identifiers/aliases; `GO` inside identifiers-only contexts is always a batch
  separator
- Collation names are single identifiers only

## Developing

```
nix-shell
tree-sitter generate
tree-sitter build
tree-sitter test
```

## Errata

- Configuration Functions must be all caps or will be parsed as a LOCAL_ID. Lexer issue.

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
