# Migrate demo database from SQL Server to PostgreSQL - Task tracker

- **Spec:** [`2026-12-27 migrate demo to postgresql.md`](2026-12-27%20migrate%20demo%20to%20postgresql.md)
- **Status:** Completed
- **Progress:** **19 / 19 tasks done**

## How to use

- Check a box (`- [x]`) only when the task meets its "Done when" criterion.
- Update the **Progress** line and the phase table when tasks complete.
- Keep task IDs stable; add notes/decisions under **Log** at the bottom.
- Work top-to-bottom within a phase; phases are ordered (P0 → P4).
- Never commit database passwords; use local env vars/user secrets or the existing local-only config convention.

## Progress summary

| Phase | Tasks | Done |
|---|---|---|
| P0 — Prep, baseline & decisions | 3 | 3 |
| P1 — PostgreSQL database script & artifact removal | 4 | 4 |
| P2 — Backend provider/model upgrade | 5 | 5 |
| P3 — Application, browser & test verification | 3 | 3 |
| P4 — Documentation & tracker finalization | 4 | 4 |
| **Total** | **19** | **19** |

## P0 — Prep, baseline & decisions

- [x] **P0.1** Baseline & artifact audit — record current backend/frontend baselines (53 backend passed / 1 skipped,
  `ClientApp` 105, `jriapp-lib` 341, builds pass), enumerate all SQL Server artifacts/dependencies/references
  (`DOCS/AdventureWorksLT.bak`, `DOCS/MetadataFieldUtil.sql`, EF SqlServer packages, `UseSqlServer`, `SqlClient`/
  `DBConnectionFactory.cs`, `BlobStream.cs`, `AdventureWorksLT2012Context` SQL-specific types/defaults/computed
  columns, `appsettings.json` connection, active docs/memories). Confirm local PostgreSQL 16 server reachability and
  that `testdb` contains unrelated `public` tables (do not touch); confirm SQL Server `AdventureWorksLT` source is
  accessible and record baseline table row counts/sample values (294 products, 440 customers, 32 headers, 542 details,
  41 categories, 128 models). Do not commit passwords. No code changes.
  - Done when: findings/baselines recorded in **Log** with evidence; no repo files changed.
- [x] **P0.2** Resolve spec §8 decisions — record choices for provider strategy (§8.1 full replacement), database
  script format/location/reset semantics (§8.2 `DOCS/postgresql/create-jriapp-demo-db.sql`), data source/parity (§8.3),
  connection key/secrets (§8.4), test database strategy (§8.5), DateTime/timestamp mapping (§8.6), deletion/porting of
  unused SQL Server helpers + `MetadataFieldUtil.sql` (§8.7), historical spec/docs scope (§8.8), case-insensitive
  search/query behavior (§8.9), and context class/key naming (§8.10).
  - Done when: every question has a recorded decision in **Log** (and spec §9.1 mirrors them on completion).
- [x] **P0.3** Feasibility probe — using a disposable scratch PostgreSQL database/schema (or temporary code/probe,
  not altering `testdb` public tables or repo source), validate Npgsql/EF Core 9 behavior for the planned model:
  PostgreSQL types (`varchar`/`text`/`boolean`/`numeric`/`uuid`, `timestamp without time zone` if approved),
  defaults `now()`/`gen_random_uuid()`, generated stored columns for `LineTotal`/`SalesOrderNumber`/`TotalDue`,
  identity/sequence insert + `RETURNING` keys, owned complex `CustomerName`/`Contact`, query translation for
  `Contains`/`StartsWith` (case sensitivity) and DateTime/roundtrip/refresh behavior. Note any blockers/adjustments
  before P1/P2; clean up scratch DB/objects.
  - Done when: probe results and blockers recorded in **Log**; scratch objects cleaned up; no lasting test data.

## P1 — PostgreSQL database script & artifact removal

- [x] **P1.1** Extract AdventureWorksLT data from SQL Server — export all rows for `Address`, `Customer`,
  `CustomerAddress`, `ErrorLog`, `Product`, `ProductCategory`, `ProductDescription`, `ProductModel`,
  `ProductModelProductDescription`, `SalesOrderDetail`, `SalesOrderHeader` (exclude computed columns as appropriate;
  preserve IDs, GUIDs, timestamps, decimals, booleans/nulls, XML/text values) using a repeatable extraction method
  (temporary local script/tool; do not commit SQL Server credentials or backup). Generate deterministic PostgreSQL
  INSERT data for the script/seed file.
  - Files: temporary extraction tool/scripts (outside repo or gitignored; no secrets).
  - Done when: extracted row counts match baseline (294 products, 440 customers, 32 headers, 542 details, 41
    categories, 128 models, etc.) and sample rows/platform values are verified.
- [x] **P1.2** Create `DOCS/postgresql/create-jriapp-demo-db.sql` — script for new PostgreSQL 16 database
  `"jriapp-demo-db"` with reset/create behavior per §8.2: create database, connect, create `SalesLT` schema and all
  tables/constraints/indexes/owned columns/defaults/generated stored columns/identity sequences; insert AdventureWorksLT
  data (from P1.1); set sequences to `MAX(id)+1`; include clear header instructions/psql command and no password;
  avoid touching other databases/schemas.
  - Files: `DOCS/postgresql/create-jriapp-demo-db.sql` (new; optional seed file if split).
  - Done when: script is complete, deterministic, fails fast with `-v ON_ERROR_STOP=1`, and review shows schema matches
    EF mappings (`SalesLT` names/columns/keys/FKs/indexes/generated columns).
- [x] **P1.3** Run & verify database script — execute `psql -h localhost -U postgres -v ON_ERROR_STOP=1 -f
  DOCS/postgresql/create-jriapp-demo-db.sql` against local PostgreSQL 16; verify `"jriapp-demo-db"` exists with
  `SalesLT` schema/tables and baseline counts/sample rows (`ST-1401`/`1081.00`/`59.47`, customer 466 `SO71946`,
  product/category/model counts, generated `LineTotal`/`SalesOrderNumber`/`TotalDue`, sequence defaults work with a
  probe insert rolled back/deleted); verify rerun/reset behavior and `testdb` unrelated tables untouched; leave
  `jriapp-demo-db` seeded.
  - Done when: all database checks pass and results (counts/sample values/psql output summary) are recorded in **Log**.
- [x] **P1.4** Remove SQL Server artifacts — delete `DOCS/AdventureWorksLT.bak`, `DOCS/MetadataFieldUtil.sql`;
  delete or port `RIAppDemo.BLL/Utils/BlobStream.cs` and `RIAppDemo.BLL/DBConnectionFactory.cs` per §8.7; remove
  commented SQL Server `CreateDataContext`/`UseSqlServer` code from `RIAppDemoServiceEF.cs`; remove SQL Server
  connection string/backup references from active config where not already handled in P2.1; verify no SQL Server
  artifact files remain.
  - Files: artifact files above, `RIAppDemoServiceEF.cs`, unused helper files, config per decisions.
  - Done when: artifacts gone; `git status`/search shows no `.bak`/SQL Server metadata helper files or dead
    SqlClient helpers remain.

## P2 — Backend provider/model upgrade

- [x] **P2.1** Provider packages & configuration — replace `Microsoft.EntityFrameworkCore.SqlServer` with
  `Npgsql.EntityFrameworkCore.PostgreSQL` in `RIAppDemo.DAL.csproj` and `RIAppDemo.BLL.csproj` (align version with
  tests, e.g. 9.0.4, or update all consistently); update `RIAppDemoServiceEFConfig.cs` to `UseNpgsql(connString)` and
  remove `UseCompatibilityLevel(120)`/SQL-specific options while retaining `CommandInterceptor`; update
  `Application/appsettings*.json` connection key/value for `jriapp-demo-db` per §8.4; confirm no SqlServer packages/
  usings/`UseSqlServer` remain.
  - Files: `RIAppDemo.DAL/RIAppDemo.DAL.csproj`, `RIAppDemo.BLL/RIAppDemo.BLL.csproj`,
    `RIAppDemo.BLL/Config/RIAppDemoServiceEFConfig.cs`, `RIAppDemo.BLL/DataServices/RIAppDemoServiceEF.cs`,
    `Application/appsettings*.json`.
  - Done when: `dotnet build AngularTest.sln` succeeds with no SqlServer references/config; app resolves Npgsql
    context.
- [x] **P2.2** Upgrade `AdventureWorksLT2012Context` mappings — remove SQL Server custom `HasColumnType` values and map
  PostgreSQL-compatible types/limits/booleans/numeric/text; replace defaults with `CURRENT_TIMESTAMP`/`now()`,
  `gen_random_uuid()`, numeric defaults; convert computed columns `LineTotal`, `SalesOrderNumber`, `TotalDue` to
  PostgreSQL stored generated columns or approved equivalent; ensure identity/sequences (`ValueGeneratedOnAdd`),
  unique indexes, composite keys, FKs, owned `CustomerName`/`Contact` and table/column/schema names (`SalesLT`) match
  the script; apply §8.6 DateTime strategy.
  - Files: `RIAppDemo.DAL/EF/AdventureWorksLT2012Context.cs` (plus script alignment if schema changes).
  - Done when: context builds and model matches PostgreSQL schema; no SQL Server-specific column types/defaults/
    computed syntax remain; metadata/model tests pass.
- [x] **P2.3** Query/CRUD/search/DateTime compatibility — review and verify EF queries/handlers for PostgreSQL
  behavior: owned complex properties, associations, sub-results (`ReadSalesOrderDetail` products), computed column
  values on load/insert/update/refresh, identity key generation/writeback (`ProductDM.AfterExecuteChangeSet`,
  customer keys, sales order/details), `Rowguid` optimistic concurrency, decimal precision/rounding, null/boolean
  conversion, DateTime comparisons/Kind, and search/filter case sensitivity (`Contains`/`StartsWith` per §8.9). Apply
  tested fixes where needed (e.g. case-insensitive search, DateTime handling).
  - Files: `RIAppDemo.BLL/DataServices/RIAppDemoServiceEF.cs`, `DataManagers/*DM.cs` as needed, tests.
  - Done when: API behavior and CRUD/refresh/search match existing baseline against PostgreSQL; fixes covered by
    tests and noted in **Log**.
- [x] **P2.4** Backend test suite — update/add tests for PostgreSQL migration: align `PostgresTests` DB guard/docs with
  §8.5 test DB strategy; add DB-gated integration tests (or equivalent) for context model/query/CRUD/computed fields/
  concurrency/key writeback if feasible; keep DB-free unit tests green and add unit tests for any provider-neutral
  compatibility helpers (e.g. search translation).
  - Files: `RIAPP.DataService.Tests/PostgresTests.cs`, new/updated test files, test project package refs if needed.
  - Done when: `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` passes DB-free (baseline 53 pass /
    1 skip updated for new tests); `PostgresTests` passes when run with approved local `jriapp_*` test DB env and test
    rows cleaned up.
- [x] **P2.5** Backend cleanup & build — remove stale usings/comments/package references, verify solution builds with
  expected pre-existing warnings only, ensure no SQL Server code/config artifacts remain in backend/Application,
  verify script/EF schema consistency.
  - Files: backend/Application files as required.
  - Done when: `dotnet build AngularTest.sln` succeeds (0 errors; no new warnings) and backend grep for SqlServer/
    SqlClient/SQLEXPRESS/UseSqlServer/SQL Server computed syntax is clean.

## P3 — Application, browser & test verification

- [x] **P3.1** Live backend API verification — start `dotnet run --project Application` (stop before build/restart if
  needed) using `jriapp-demo-db`; probe `/api/demo/metadata/`, `/api/demo/static/`, Product/Customer/SalesOrderDetail
  queries via frontend proxy/direct backend and verify baseline counts/values/headers, computed fields, search,
  filters/sort/paging; probe product/customer CRUD/refresh with cleanup/restore (including generated keys/GUIDs/dates
  and validation error paths); verify `/api/dynamic` JSON demo and `/api/folders` unaffected; check backend logs for
  provider errors.
  - Done when: API probes pass with PostgreSQL-backed data; results recorded in **Log**; `jriapp-demo-db` restored to
    seeded baseline.
- [x] **P3.2** Browser verification via Chrome DevTools MCP — with backend + frontend running, verify `/db/products`
  (294 products, edit dialog values + refresh preserves `1 081.00` formatting), `/db/customers` (440 customers,
  search/select customer 466 Janeth Esteves, `SO71946` detail expand 1 row, 32 headers/542 details verification),
  `/db/dynamic` (8 parents, Alpha Widget 2 details, schema remove/reset behavior), categories 41, models 128, `/tree`
  (10 roots), `/about`, unknown route; API 200, console clean; cleanup all probes and restore `jriapp-demo-db` seed.
  - Done when: every acceptance criterion in spec §6.5 is checked and results recorded in **Log**.
- [x] **P3.3** Final builds/tests & script reproducibility — rebuild/run frontend checks (`npx ng build ClientApp`,
  production build, `npx ng test ClientApp` 105, `npx ng test jriapp-lib` 341), backend build/tests (including
  PostgreSQL-gated tests), and rerun/recreate `DOCS/postgresql/create-jriapp-demo-db.sql` from clean/reset state to
  confirm app boots against the fresh Postgres DB without SQL Server running; record final counts/bundle warning.
  - Done when: all builds/tests/script reproducibility checks pass and results recorded in **Log**.

## P4 — Documentation & tracker finalization

- [x] **P4.1** Update `README.md` — replace SQL Server intro/prerequisites/SSMS/`AdventureWorksLT.bak`/connection
  example/architecture diagram with PostgreSQL 16 prerequisites, `psql` + `DOCS/postgresql/create-jriapp-demo-db.sql`
  instructions, PostgreSQL connection string placeholder for `jriapp-demo-db`, and remove active SQL Server setup
  references.
  - Done when: README setup instructions work from a clean PostgreSQL 16 environment without SQL Server.
- [x] **P4.2** Update `AGENTS.md` and `DOCS/user-guide.md` — Running/database setup, prerequisite tables, quick start,
  architecture diagrams, `UseNpgsql` example replacing `UseSqlServer`, Npgsql/DateTime/search notes, troubleshooting/
  baseline counts; remove `.bak`/SQL Server/SSMS instructions from active docs.
  - Done when: active guides describe PostgreSQL-only demo accurately and contain no outdated SQL Server setup.
- [x] **P4.3** Update `.serena/memories` and spec §9 — update `architecture/layout-and-run.md`,
  `architecture/codegen-and-metadata.md` (if applicable), `architecture/ui-v1-and-expando-save.md` DB mentions,
  `testing/dotnet-tests.md`, and fill spec §9.1 decisions/§9.2 files/§9.3 findings/§9.4 verification.
  - Done when: memories/spec match implementation and current test counts.
- [x] **P4.4** Final audit & tracker finalization — grep active repo for SQL Server artifacts/references (ensure only
  archived historical specs per §8.8 mention SQL Server), verify no `.bak`/SQL metadata helper exists, confirm all
  acceptance criteria, tick tasks/update progress table/totals, record final verification and any residual notes in
  **Log**.
  - Done when: tracker reflects final state (all tasks done or explicitly deferred/dropped with note) and repo is
    clean of SQL Server demo dependencies.

## Log

- _2026-12-27_ — Spec and task tracker created (all 19 tasks pending). Current state audited: backend uses
  `Microsoft.EntityFrameworkCore.SqlServer` `9.0.6` in `RIAppDemo.DAL` and `RIAppDemo.BLL`; `UseSqlServer` with
  compatibility level 120 in `RIAppDemoServiceEFConfig.cs`; SQL Server-specific mappings/defaults/computed columns in
  `AdventureWorksLT2012Context.cs`; `DBConnectionFactory.cs`/`BlobStream.cs` use SqlClient/SQL Server `.WRITE` and are
  unused; `Application/appsettings.json` has `ConnectionStrings:DBConnectionStringADW` for SQLEXPRESS;
  `DOCS/AdventureWorksLT.bak` (7.4 MB) and SQL Server `DOCS/MetadataFieldUtil.sql` exist to remove; active docs
  (README/AGENTS/user-guide/memories) reference SQL Server backup/SSMS setup. Local PostgreSQL 16.1 is running on
  localhost:5432 and reachable; `testdb` has unrelated `public` tables (never touch those); requested new DB is
  `jriapp-demo-db`; baseline counts 294 products / 440 customers / 32 headers / 542 details / 41 categories / 128
  models; backend tests 53 pass / 1 skip (`PostgresTests` skipped without `JRIAPP_TEST_POSTGRES`), frontend 105 app /
  341 lib tests pass. No source changes yet.
- _2026-12-27 (implementation)_ — P0.2 decisions recorded in spec §9.1 (full PostgreSQL replacement;
  `DOCS/postgresql/create-jriapp-demo-db.sql` drops/recreates `"jriapp-demo-db"`; exact baseline data export;
  keep `DBConnectionStringADW` key + env override docs; separate disposable `jriapp_test` for `PostgresTests`
  and read-only `jriapp-demo-db` check via `JRIAPP_TEST_POSTGRES_DEMO`; `timestamp without time zone`; delete
  unused SqlClient helpers and `MetadataFieldUtil.sql`; active docs only; case-insensitive filters fixed in
  `QueryEx`; keep context/key names). P0.3 probe: Npgsql/EF Core generated identity keys, stored generated
  columns, defaults, owned complex properties and rollback probes worked; lower-case search regression confirmed
  and covered by `QueryTests`.
- _2026-12-27 (implementation)_ — P1/P2 complete: exported baseline JSON rows (Address 450, Customer 440,
  CustomerAddress 449, ProductCategory 41, ProductDescription 762, ProductModel 128, PMPD 762, Product 294,
  SalesOrderHeader 32, SalesOrderDetail 542; ErrorLog empty), created `DOCS/postgresql/create-jriapp-demo-db.sql`
  and reran it successfully on PostgreSQL 16.1 (all counts/samples/computed columns/sequences verified; `testdb`
  public tables untouched). Removed SQL Server packages/artifacts/helpers; migrated DAL/BLL to Npgsql 9.0.4 and
  PostgreSQL mappings; added `PostgresModelTests` + read-only `PostgresDemoTests`, tightened `PostgresTests`
  guard to reject `jriapp-demo-db`; tests 54 passed / 2 skipped default and 56 passed with both env vars. Build
  clean (0 warnings/0 errors); API probes (metadata/static/query/CRUD/refresh/validation/dynamic/folders) passed.
- _2026-12-27 (implementation)_ — P3/P4 complete: script rerun from clean reset and backend boot verified;
  Chrome DevTools browser checks passed for Products (294, price `1 081.00` edit/refresh), Customers (440,
  case-insensitive `esteves` search, customer 466 `SO71946` + 1 detail), Dynamic (8 records, 2 Alpha details,
  remove/reset schema), Categories 41, Models 128, Tree 10 roots, About and 404 with clean console/API 200;
  frontend builds dev/prod passed (known 2.07 MB budget warning) and tests 105/341 passed; README/AGENTS/
  user-guide/memories/spec §9 updated; final artifact/docs grep clean apart from archived specs and baseline
  XML/vendored-type strings noted in spec §9.3; demo DB restored to seeded baseline and dynamic JSON reset.
