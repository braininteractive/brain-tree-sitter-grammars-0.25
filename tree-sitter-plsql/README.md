# tree-sitter-plsql

> **Provenance (fork):** forked from <https://github.com/AndreasMaierDe/tree-sitter-plsql>
> (commit `28aebef`, 2023-02-18).
> **Changes vs upstream:** Rust binding modernized to the `tree-sitter-language`
> `LanguageFn` API (`pub const LANGUAGE`); `tree-sitter` moved to a dev-dependency;
> `parser.c` regenerated with tree-sitter-cli 0.25.10 (ABI 13 -> 15); added a minimal
> `tree-sitter.json` (required by the 0.25 CLI to emit ABI 15); added a synthetic
> smoke-test corpus (`test/corpus_smoke/`) and `tests/smoke.rs`.
> First fork release: one grammar fix in `grammar.js`: `create_procedure` / `create_function` required a
> second `end_obj_named` after `body` (which already consumes `END name;`), so a plain
> standalone `CREATE [OR REPLACE] PROCEDURE/FUNCTION ... END;` could never parse; the
> trailing `end_obj_named` was moved into the `call_spec_ext` branch only.
> **fork.22:** real-code coverage for Oracle SQL, PL/SQL and SQL*Plus scripts (additive node types
> only; corpus `test/corpus/{ddl,expressions,object_types,plsql,sqlplus}.txt`, 61 cases). Keywords
> match whole words (`word` token: `end_date`, `loop_count` are identifiers). SQL DDL/DCL:
> CREATE/ALTER/DROP TABLE (constraints, identity and virtual columns, storage and table
> attributes, AS SELECT), sequences, indexes (and ALTER INDEX), views, materialized views and their
> logs, synonyms, directories, users, tablespaces (BIGFILE/TEMPORARY, DATAFILE/TEMPFILE specs),
> ANALYZE, ALTER SESSION (SET and other forms), ALTER SYSTEM, EXPLAIN PLAN, LOCK TABLE without
> NOWAIT, TRUNCATE, COMMENT ON, GRANT/REVOKE, CALL ... [INTO :x], COMMIT WRITE, ROLLBACK FORCE.
> SQL*Plus: every command and SET variable of the SQL*Plus reference, each down to its shortest
> abbreviation (`SPO`, `SHO`, `SET ARRAYS`, `SET TRU`; `SAVEPOINT` and `REMOVE_x` stay names), a
> ` -` continued line, `!` host commands, `/` after a command, and a line holding only `/` or `.`
> that ends a statement without `;` (a small stateless external scanner, `src/scanner.c`); a last
> statement without `;`. PL/SQL: object type specs and bodies, collection types, PRAGMA,
> multi-event triggers, system triggers (`AFTER LOGON ON DATABASE`, `BEFORE DDL ON s.SCHEMA`: the
> upstream rule repeated the timing word), `:new.col`, `WHEN (new.col = ...)`, `l_tab(i) := x`,
> `g(i)(j)`, `FOR r IN (SELECT ...) LOOP` (the upstream gaps listed before fork.22), package bodies
> with an initialization part, FORALL (an upstream TODO), `TYPE c IS REF CURSOR` (upstream reached
> only its RETURN part), the function properties AUTHID, ACCESSIBLE BY, DEFAULT COLLATION,
> PARALLEL_ENABLE (PARTITION ...), RESULT_CACHE RELIES_ON, SQL_MACRO, and `AGGREGATE USING type;`
> functions, INSERT ... VALUES record, GOTO a label name, `PIPE ROW (expr)`, CASE with any selector,
> `f()`, conditional compilation (`$IF ... $THEN ... $ELSE ... $END`, `$ERROR`) as extras, so the
> code of every branch is parsed. Queries: comma-separated WITH lists (upstream accepted one
> factoring clause after another without the comma) and WITH FUNCTION/PROCEDURE, flashback
> `AS OF {SCN | TIMESTAMP}` and `VERSIONS BETWEEN`, PIVOT [XML] and UNPIVOT, TABLE(subquery),
> `TIMESTAMP` and `INTERVAL` as column names. Expressions: parenthesized operands and conditions
> (`(a = 1) AND (b = 2)`), quantified comparisons (`> ALL (...)`, `= ANY (...)`, `<> SOME (...)`),
> set quantifiers in aggregates (`COUNT(DISTINCT x)`, `SUM(ALL x)`), CASE as an operand, unary
> signs, CAST (incl. MULTISET), TREAT, EXTRACT, NEW, TRIM(LEADING ... FROM), LIKE patterns with
> ESCAPE, `sys.*` types, DATE/TIMESTAMP and INTERVAL literals, q-quoted and N'' strings, exponents,
> `$$inquiry` directives, scalar subqueries, COUNT(*), analytic functions (OVER with PARTITION BY,
> ORDER BY and a window), WITHIN GROUP, KEEP (DENSE_RANK ...), the `(+)` outer join operator, PRIOR
> and CONNECT_BY_ROOT, [NOT] EXISTS (subquery), IS [NOT] JSON, FOR UPDATE ... NOWAIT / WAIT / SKIP
> LOCKED (the upstream rule was unused), table functions without TABLE(). DML: INSERT ALL/FIRST,
> multi-row VALUES (23ai), MERGE aliases, TABLE() collections. Parse table 10,173 → 12,207 states
> (+20.0%), parser.c 8.7 → 13.1 MiB. Real-world corpus: 1,446 → 3,877 of 10,748 files clean
> (13.5% → 36.1%; Oracle files 21 → 203 of 339, most of the rest are H2/Derby/DB2/MariaDB scripts
> under Oracle-looking paths), 0 regressions; the whole corpus parses in 63 s instead of 90 s, but
> error recovery on large non-Oracle input is slower (a 9.1 MB MySQL dump: 3.4 → 6.0 s, linear).
> **Known gaps (fork.22):** the +20% parse-state budget is spent, so these wait for a rework that
> shrinks the expression states first: XMLTABLE, JSON_TABLE and the SQL/JSON functions' clauses
> (`PASSING`, `COLUMNS ... PATH`, `RETURNING`, `ON ERROR`, `KEY ... VALUE`) and `LISTAGG ... ON
> OVERFLOW`, `CHR(n USING NCHAR_CS)`: each is a clause inside a call's parentheses that the argument
> rule does not know (plan: one rule per function family, as grammars-v4 PlSqlParser does);
> partitioning clauses of CREATE TABLE/INDEX (`PARTITION BY RANGE/LIST/HASH`, subpartitions,
> INTERVAL): a sub-grammar of its own (plan: a `table_partitioning_clauses` rule); `REFRESH ...
> START WITH d NEXT d` in CREATE MATERIALIZED VIEW: a date expression there is followed by the
> refresh and table-attribute keywords, a follow set no other expression has, so the LR(1) table
> copies the expression states (+394 states, measured); the DBA statements PURGE, FLASHBACK TABLE,
> NOAUDIT, CREATE PLUGGABLE DATABASE, 23ai CREATE DOMAIN and FROM-less SELECT; `< =` with a space
> (Oracle accepts it; one operator token here); a statement ended by a blank line (SQL*Plus with
> SQLBLANKLINES OFF: the scanner would have to track that setting); `&var` substitution templates
> (not SQL until SQL*Plus substitutes them).
> **Licence:** MIT, © 2026 braininteractive; the upstream notice is kept in LICENSE.
> **Rebase policy:** the grammar now differs substantially from upstream; upstream changes
> are merged manually.
> **Upstream PR:** pending (link will be added here once opened).

Oracle pl/sql grammar for tree-sitter

As oracle database developer you very often switch between pl/sql and sql elements. This grammar try to support the (most used) language elements from both worlds.
A few sqlplus commands will also be supported


![screenshot nvim syntax highlighting](./img/screenshot_pks.png)


# Status
It's in development and some (or many -> oracle syntax is huge) statements are missing or must optimized, but I use it at my daily job for syntax highlighting in neovim and it works in this files realy good.

This Oracle statements are at the moment supported:
- alter [package|function|procedure|library|type|trigger]
- create [package|function|procedure|library|type|type_body|trigger]
- drop [package|function|procedure|library|type|type_body|trigger]
- sql [select|update|delete|insert|merge]


# References
* [Database PL/SQL Language Reference](https://docs.oracle.com/en/database/oracle/oracle-database/21/lnpls/index.html)
* [SQL Language Reference](https://docs.oracle.com/en/database/oracle/oracle-database/21/lnpls/index.html)

## Maintenance & support

This grammar is a **fork maintained for our own use, provided as-is, with no support and no SLA.**
We are **not responsible for its ongoing maintenance.** Issues may go unanswered; pull requests
are welcome but are not guaranteed to be reviewed or merged. The upstream project (see the
provenance header above) is the canonical source — please prefer contributing fixes there.
