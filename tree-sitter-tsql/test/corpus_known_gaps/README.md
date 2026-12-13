# Known-gap corpus (NOT parsed by the smoke test)

These synthetic T-SQL samples exercise constructs the grammar does **not**
support yet. They are kept out of `test/corpus_smoke/` on purpose: the smoke
test (`tests/smoke.rs`) asserts an error-node ratio below 5% and every file in
this directory exceeds that today. When a construct gains grammar support,
move its sample into `test/corpus_smoke/`.

| File | Unsupported constructs |
| --- | --- |
| `server_admin.sql` | `ALTER LOGIN`, `ALTER DATABASE SCOPED CONFIGURATION` (its `EVENT SESSION`, `MASTER KEY` and `PARTITION FUNCTION` statements parse since fork.22) |
| `legacy_syntax.sql` | nested joins (`a JOIN b JOIN c ON ... ON ...`); table hints without `WITH` (`FROM t (NOLOCK)`) parse, but as a call `t(NOLOCK)`; `FROM ::fn_name(...)` parses since fork.22 |

The fork.22 samples that used to live here (cursors, functions, PIVOT/APPLY,
OUTPUT/OFFSET, WAITFOR/GOTO, security statements, ALTER COLUMN/triggers,
ALL/SOME/ANY, FOR XML/JSON, OPTION) now parse and are `test/corpus_smoke/17_*`
to `24_*`. See the README GAPS section for the full list of remaining gaps.
