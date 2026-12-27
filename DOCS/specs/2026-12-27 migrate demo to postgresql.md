# Migrate demo database from SQL Server to PostgreSQL

| | |
|---|---|
| **Date** | 2026-12-27 |
| **Status** | Implemented (2026-12-27) |
| **Area** | Backend: `RIAppDemo.DAL`, `RIAppDemo.BLL`, `Application`, `RIAPP.DataService.Tests`; database script `DOCS/postgresql/`; artifacts to remove `DOCS/AdventureWorksLT.bak`, `DOCS/MetadataFieldUtil.sql`; docs `README.md`, `AGENTS.md`, `DOCS/user-guide.md`, `.serena/memories/*` |
| **Task tracker** | [`2026-12-27 migrate demo to postgresql-tasks.md`](2026-12-27%20migrate%20demo%20to%20postgresql-tasks.md) |
| **Builds on** | `b1533fa` (dynamic schema calculated-field fix), existing PostgreSQL/Npgsql test infrastructure (`PostgresTests`, `RIAPP.DataService.Tests.csproj`) |

## 1. Context (as of 2026-12-27, after `b1533fa`)

### 1.1 Current SQL Server integration

- `Application/appsettings.json` has `ConnectionStrings:DBConnectionStringADW` pointing at local SQL Server
  (`Data Source=localhost\SQLEXPRESS;Initial Catalog=AdventureWorksLT;...`). `Application/Startup.cs` passes
  `Configuration["ConnectionStrings:DBConnectionStringADW"]` to `AddRIAppDemoService`.
- `RIAppDemo.DAL/RIAppDemo.DAL.csproj` and `RIAppDemo.BLL/RIAppDemo.BLL.csproj` reference
  `Microsoft.EntityFrameworkCore.SqlServer` `9.0.6`.
- `RIAppDemo.BLL/Config/RIAppDemoServiceEFConfig.cs` registers `AdventureWorksLT2012Context` with
  `UseSqlServer(connString, sqlOptions => UseCompatibilityLevel(120))` plus `CommandInterceptor`.
- `RIAppDemo.BLL/DataServices/RIAppDemoServiceEF.cs` has a commented-out `CreateDataContext()` using `UseSqlServer`.
- `RIAppDemo.BLL/DBConnectionFactory.cs` uses `Microsoft.Data.SqlClient` / `SqlConnectionStringBuilder`;
  `RIAppDemo.BLL/Utils/BlobStream.cs` uses SQL Server `SqlConnection` / `.WRITE` SQL syntax. Neither appears to be
  called by active code (only the commented `CreateDataContext` mentions `_connectionFactory`), so they are
  SQL Server-only artifacts to remove/adapt.
- `RIAppDemo.DAL/EF/AdventureWorksLT2012Context.cs` contains SQL Server-specific mappings:
  - SQL Server custom types: `Name`, `Phone`, `NameStyle`, `Flag`, `OrderNumber`, `AccountNumber`, `money`,
    `datetime`, `xml`.
  - Defaults: `getdate()`, `newid()`.
  - Computed columns with SQL Server syntax:
    - `SalesOrderDetail.LineTotal`: `(isnull(([UnitPrice]*((1.0)-[UnitPriceDiscount]))*[OrderQty],(0.0)))`
    - `SalesOrderHeader.SalesOrderNumber`: `(isnull(N'SO'+CONVERT([nvarchar](23),[SalesOrderID],0),N'*** ERROR ***'))`
    - `SalesOrderHeader.TotalDue`: `(isnull(([SubTotal]+[TaxAmt])+[Freight],(0)))`
  - `SalesOrderDetail.SalesOrderDetailId` uses `ValueGeneratedOnAdd()`; other integer keys use EF defaults.
- SQL Server demo data lives in the local `SQLEXPRESS` `AdventureWorksLT` database. Baselines used by the demo
  and tests: **294 products, 440 customers, 32 sales-order headers, 542 sales-order details, 41 product categories,
  128 product models** (plus addresses, customer addresses, product descriptions and model descriptions).
- `ClientApp`/`RIAppDemo.BLL` features also include the JSON-backed dynamic demo (`Application/App_Data/dynamic-demo.json`,
  8 parent rows + 10 detail rows) and the read-only folder tree; neither uses SQL Server.

### 1.2 SQL Server artifacts and documentation references

- `DOCS/AdventureWorksLT.bak` — 7.4 MB SQL Server backup; must be removed from the repository.
- `DOCS/MetadataFieldUtil.sql` — SQL Server `sys.columns` / `FOR XML` metadata helper; SQL Server-specific artifact to
  remove (or replace with a PostgreSQL equivalent only if still needed; it is not used by the demo runtime).
- `RIAppDemo.BLL/Utils/BlobStream.cs` and `RIAppDemo.BLL/DBConnectionFactory.cs` — SQL Server-specific unused helpers.
- Active documentation references SQL Server/backup/SSMS:
  - `README.md`: intro statement (`Microsoft SQL Server`), prerequisites (SQL Server + SSMS), DB setup
    (`DOCS/AdventureWorksLT.bak`), connection string example, architecture diagram, package/run notes.
  - `AGENTS.md`: `Running` DB instructions (SQL Server/AdventureWorksLT backup/connection string), dynamic notes
    (“not SQL Server”).
  - `DOCS/user-guide.md`: architecture diagram, project table, quick-start prerequisites/setup, DB setup,
    connection string, `UseSqlServer` example in server-side guide, troubleshooting/baseline notes.
  - `.serena/memories/architecture/*.md`, `.serena/memories/testing/dotnet-tests.md` contain SQL Server/SQLEXPRESS
    run notes (including some stale test counts).
- Historical completed specs under `DOCS/specs/2026-12-26*` mention SQL Server as historical context; they are
  archived implementation records and are not runtime/active setup instructions (confirm in §8.8).

### 1.3 PostgreSQL availability and existing test infrastructure

- Local PostgreSQL **16.1** is installed/running on `localhost:5432` (`postgresql-x64-16` service).
- The supplied local PostgreSQL test server is reachable; a provided `testdb` database exists but already contains
  unrelated `public` tables (`attribute`, `car`, `entity`, `person`, etc.). The migration should avoid touching those
  tables by using a dedicated database (the requested `jriapp-demo-db`) and schema `SalesLT`.
- `RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` already references
  `Npgsql.EntityFrameworkCore.PostgreSQL` `9.0.4`; `MetadataTests` uses `UseNpgsql("Host=localhost")` for model-only
  tests. `PostgresTests` is skipped unless `JRIAPP_TEST_POSTGRES` is set to a local PostgreSQL connection string whose
  database name starts with `jriapp_`; `testdb` does not satisfy that guard, while `jriapp-demo-db` starts with
  `jriapp_` but is the demo database and should not be polluted by disposable test rows/tables.
- Test/baseline status: backend **53 passed / 1 skipped** (`PostgresTests`) as of `b1533fa`; frontend **105 passed**
  (`ClientApp`) and **341 passed** (`jriapp-lib`) with builds passing (production 2.07 MB vs 2.00 MB budget warning).
- Local secrets (connection passwords) are not committed to this spec; use environment variables/user secrets or a
  local-only `appsettings` value for verification.

### 1.4 Feasibility conclusion and gaps

- **Feasible.** The frontend, metadata XML (`MainDemo.xml`, `FolderBrowser.xml`), generated TypeScript
  (`adwDB.ts`, `folderDB.ts`) and RIA DataService/EFCore framework APIs are provider-agnostic; changing the EF
  provider, model mappings, data store and setup script should preserve the HTTP metadata/query/CRUD contract.
- **Main gaps:**
  1. Remove SQL Server packages/artifacts/helpers and update provider registration/configuration.
  2. Translate SQL Server-specific EF mappings/defaults/computed columns to PostgreSQL, including choosing a
     DateTime strategy (Npgsql `timestamp with time zone` vs SQL Server naive datetime semantics), PostgreSQL
     `numeric`/`boolean`/`text`/`varchar` types, `gen_random_uuid()`/`now()` defaults, generated stored columns and
     identity/sequence setup.
  3. Create a deterministic PostgreSQL script for a new `jriapp-demo-db` database with schema/tables/constraints,
     data copied from the existing AdventureWorksLT SQL Server source, sequence `setval`s and instructions.
  4. Verify query/CRUD compatibility differences: case-insensitive SQL Server collation vs PostgreSQL
     case-sensitive search, DateTime kinds/offsets, numeric precision/rounding, computed columns returned on
     insert/update, optimistic concurrency (`Rowguid`), and identity key generation/writeback.
  5. Update active docs/memories/tests and run backend/frontend/browser verification against PostgreSQL; keep
     SQL Server packages/artifacts out of the migrated demo.

## 2. Goals

1. **Remove all SQL Server artifacts from the demo:** delete `DOCS/AdventureWorksLT.bak` and
   `DOCS/MetadataFieldUtil.sql` (and other SQL Server-only unused helpers such as `BlobStream.cs` /
   `DBConnectionFactory.cs` if confirmed unused), remove `Microsoft.EntityFrameworkCore.SqlServer` package references,
   remove `UseSqlServer`/SQL Server compatibility options/commented SQL Server code, remove SQL Server connection
   string from active configuration, and remove SQL Server setup/backup references from active docs.
2. **Create a PostgreSQL database script for `jriapp-demo-db`:** add a checked-in script (e.g.
   `DOCS/postgresql/create-jriapp-demo-db.sql`) that creates a new database named `jriapp-demo-db`, the `SalesLT`
   schema, all AdventureWorksLT tables/constraints/indexes/generated columns/defaults/sequences, and loads the
   complete AdventureWorksLT demo data (same baseline values/counts as SQL Server). Document the exact `psql`
   command and credentials/placeholders; the script must work against PostgreSQL 16 and be safe/deterministic per §8.
3. **Upgrade the backend code to PostgreSQL/Npgsql:** replace EF provider packages/configuration with
   `Npgsql.EntityFrameworkCore.PostgreSQL` (aligned with the existing test provider version where possible), update
   `AdventureWorksLT2012Context` mappings to PostgreSQL-compatible types/defaults/generated columns/identity, and
   update `Application` configuration for the `jriapp-demo-db` connection string.
4. **Preserve API/UI behavior and verify:** all existing `/api/demo` metadata/query/CRUD/refresh/validation/static
   behavior and all frontend routes/workspaces work against PostgreSQL; baseline data (294 products, 440 customers,
   32 sales-order headers, 542 details, 41 categories, 128 models, etc.) and sample flows are verified via tests, API
   probes and Chrome DevTools MCP; dynamic JSON demo/tree unaffected; no test data left behind.
5. **Keep backend/frontend tests green:** update/add backend tests for PostgreSQL (including running the existing
   `PostgresTests` with a suitable local `jriapp_*` test database if approved), keep `RIAPP.DataService.Tests` passing,
   and run frontend builds/tests as regression checks.
6. **Update documentation:** README, AGENTS.md, `DOCS/user-guide.md`, `.serena` memories and spec §9 must describe
   PostgreSQL prerequisites, script setup, connection configuration, Npgsql mapping notes and verification results;
   no active doc should require SQL Server/`.bak`/SSMS.

## 3. Non-goals

- No changes to framework core semantics in `RIAPP.DataService` / `RIAPP.DataService.EFCore` unless a PostgreSQL
  compatibility fix is required and covered by tests; no changes to metadata XML (`MainDemo.xml`, `FolderBrowser.xml`),
  generated client TypeScript (`adwDB.ts`, `folderDB.ts`), or frontend feature behavior.
- No conversion of the JSON-backed dynamic demo (`dynamic-demo.json`) to PostgreSQL; it remains file-based and its
  8 parent / 10 detail seed is preserved.
- No SQL Server dual-provider support in the migrated demo unless explicitly approved in §8.1 (default: remove
  SQL Server packages/artifacts completely); no maintaining a SQL Server `.bak` file.
- No production deployment/security redesign (auth remains the existing stub; demo local connection credentials
  remain local/demo-only); no new database server installation or extension dependency when PostgreSQL 16 built-ins
  suffice (`gen_random_uuid()` is built-in; avoid requiring `uuid-ossp`/`pgcrypto` unless approved).
- No rewriting historical completed specs (`DOCS/specs/2026-12-26*`) beyond adding this migration spec/tracker unless
  §8.8 approves.
- No data-model semantic changes (same tables/columns/relationships, same baseline values; preserve names/casing
  used by metadata and tests).

## 4. Operational / UX design

### 4.1 Database setup script (`jriapp-demo-db`)

- A developer with PostgreSQL 16 and `psql` runs one documented command from the repo root, e.g.:

  ```powershell
  $env:PGPASSWORD = '<local-postgres-password>'
  psql -h localhost -U postgres -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-jriapp-demo-db.sql
  ```

  (or `psql -h 127.0.0.1 -U postgres -d postgres -f ...`; script should not require editing repository files).
- The script targets database **`jriapp-demo-db`** (quoted identifier because of hyphens: `"jriapp-demo-db"`),
  schema **`SalesLT`**, and does not touch `public` tables or other databases (including `testdb`'s unrelated
  tables).
- Per §8.2 decision, the script either deterministically resets/recreates `"jriapp-demo-db"` (recommended for a
  disposable demo environment; prints warning) or creates only when absent with clear failure/instructions; running it
  must produce a ready demo database in one step, with baseline row counts and sequences set for subsequent inserts.
- After running the script, `dotnet run --project Application` connects to `jriapp-demo-db` and the existing demo
  routes work without any SQL Server instance running (SQL Server service can be stopped/ignored).

### 4.2 Configuration behavior

- `Application` uses PostgreSQL connection configuration with key `ConnectionStrings:DBConnectionStringADW` (keep
  key for minimal code change unless §8.4 approves rename) and a local PostgreSQL connection string for
  `jriapp-demo-db` (credentials per §8.4; document environment-variable/user-secret override; do not put secrets in
  docs/logs/specs).
- Provider registration uses `UseNpgsql` only; remove `UseSqlServer`/`UseCompatibilityLevel` and `CommandInterceptor`
  remains attached as before unless incompatible. The app should fail clearly if the database is unreachable.

### 4.3 Behavioral parity

- API metadata/query/CRUD/refresh/validation/static responses preserve field names, types, counts, ordering and
  values from the SQL Server baseline; product/customer/sales-order refresh and computed fields
  (`LineTotal`, `SalesOrderNumber`, `TotalDue`, `ProductName`, `CustomerName.Name`) remain correct.
- Product/customer searches and filters behave as before; if PostgreSQL case-sensitive `Contains`/`StartsWith`
  changes observed behavior, apply an approved compatibility fix (see §8.9). DateTime values in responses/UI remain
  consistent with existing local dates/times; no UTC shift regressions.
- Dynamic demo, folder tree, About, and all frontend routes remain unchanged and functional; browser console clean.

## 5. Technical design

### 5.1 Files planned

| Path | Change |
|---|---|
| `DOCS/AdventureWorksLT.bak` | **Delete** SQL Server backup artifact. |
| `DOCS/MetadataFieldUtil.sql` | **Delete** SQL Server `sys.columns`/XML metadata helper (or replace only if §8.7 approves a PostgreSQL equivalent). |
| `DOCS/postgresql/create-jriapp-demo-db.sql` (new) | Idempotent/deterministic PostgreSQL script for `"jriapp-demo-db"`: create database, `SalesLT` schema, tables/constraints/indexes/defaults/generated columns/identity sequences, seed AdventureWorksLT data, set sequences; works with PostgreSQL 16 via `psql`; no credentials embedded. |
| `RIAppDemo.BLL/Utils/BlobStream.cs`, `RIAppDemo.BLL/DBConnectionFactory.cs` | Delete if confirmed unused (SQL Server `SqlConnection`/`.WRITE` artifacts) or port to Npgsql only if referenced; remove commented `UseSqlServer` `CreateDataContext` block from `RIAppDemoServiceEF.cs`. |
| `RIAppDemo.DAL/RIAppDemo.DAL.csproj`, `RIAppDemo.BLL/RIAppDemo.BLL.csproj` | Replace `Microsoft.EntityFrameworkCore.SqlServer` `9.0.6` with `Npgsql.EntityFrameworkCore.PostgreSQL` (align `9.0.4` with tests unless updated consistently); keep EF Core package. |
| `RIAppDemo.BLL/Config/RIAppDemoServiceEFConfig.cs` | `UseNpgsql(connString)` (no `UseCompatibilityLevel`); retain `CommandInterceptor`; remove SQL Server-specific code. |
| `RIAppDemo.BLL/DataServices/RIAppDemoServiceEF.cs` | Remove commented SQL Server `CreateDataContext`/`UseSqlServer` code and unused usings; no behavior change otherwise unless provider-specific fix needed. |
| `RIAppDemo.DAL/EF/AdventureWorksLT2012Context.cs` | Rewrite SQL Server-specific mappings to PostgreSQL: string/varchar, boolean, numeric/money, timestamp strategy per §8.6, text/xml, `now()`/`gen_random_uuid()`, generated stored columns for `LineTotal`/`SalesOrderNumber`/`TotalDue` (or alternative per §8.6), identity/sequence/key generation, keep table/column names/schema `SalesLT`, indexes, relationships and owned `CustomerName`/`Contact` mapping. |
| `Application/appsettings.json` (and optionally `appsettings.Development.json`) | Replace SQL Server connection string with PostgreSQL `jriapp-demo-db` connection string (key/config strategy per §8.4); update docs/prerequisites accordingly. |
| `Application/Startup.cs` | Keep key usage unless renamed per §8.4; no provider-specific code expected. |
| `RIAPP.DataService.Tests/PostgresTests.cs` (or new integration tests) | Align test DB guard/documentation with local PostgreSQL `jriapp_*` test database strategy (§8.5); add tests ensuring demo context/queries/CRUD/metadata work against PostgreSQL (or targeted integration tests if DB-gated); keep unit tests DB-free. |
| `README.md`, `AGENTS.md`, `DOCS/user-guide.md`, `.serena/memories/architecture/*.md`, `.serena/memories/testing/dotnet-tests.md` | Replace SQL Server/backup/SSMS setup with PostgreSQL 16 prerequisites, `jriapp-demo-db` script instructions, connection config, Npgsql mapping notes, provider/query gotchas, verification/test counts; remove stale SQL Server instructions. |
| `DOCS/specs/2026-12-27 migrate demo to postgresql.md`, `...-tasks.md` | Fill decisions/§9 implementation notes and finalize tracker. |

No changes expected to frontend source, generated client files, XML metadata, JSON dynamic store, or RIA framework
unless a PostgreSQL compatibility fix requires a tested change.

### 5.2 PostgreSQL schema and data script design

- Target server/database: `jriapp-demo-db` on local PostgreSQL 16; schema `SalesLT` (quoted mixed-case table/column
  names matching EF `ToTable`/`HasColumnName` mappings: `"Address"`, `"AddressID"`, etc.). Do not create/alter
  tables in other schemas/databases.
- Tables/columns mirror `AdventureWorksLT2012Context`:
  - `Address`, `Customer` (owned `CustomerName.FirstName/MiddleName/LastName` + `CustomerName.Contact.EmailAddress/Phone`),
    `CustomerAddress`, `ErrorLog`, `Product`, `ProductCategory`, `ProductModel`, `ProductDescription`,
    `ProductModelProductDescription`, `SalesOrderDetail`, `SalesOrderHeader`.
  - Keys/FKs/composite keys/unique indexes per context mappings (e.g. `CustomerAddress(CustomerId, AddressId)` PK,
    `ProductModelProductDescription(ProductModelId, ProductDescriptionId, Culture)` PK,
    `SalesOrderDetail(SalesOrderId, SalesOrderDetailId)` PK, unique rowguid/name/number indexes).
  - PostgreSQL types: strings `varchar`/`text` with same max lengths (avoid custom SQL Server types), booleans for
    `NameStyle`/`OnlineOrderFlag`/`Flag` semantics, `numeric`/`numeric(38,6)`/`numeric(8,2)` for money/decimal/weight,
    UUID for `Rowguid`, timestamp type per §8.6, `text` for XML `CatalogDescription`.
  - Defaults: `CURRENT_TIMESTAMP`/`now()` for `ModifiedDate`/`OrderDate`/`ErrorTime`, `gen_random_uuid()` for
    `Rowguid`, numeric defaults (`0.00`, `1`) matching context.
  - Identity/sequences for generated keys (`ProductId`, `CustomerId`, `AddressId`, `ErrorLogId`,
    `ProductCategoryId`, `ProductModelId`, `ProductDescriptionId`, `SalesOrderHeaderId`/`SalesOrderId`,
    `SalesOrderDetailId` or whichever columns EF marks `ValueGeneratedOnAdd`); seed explicit IDs then `setval` sequences
    to `MAX(id)+1` (or `setval(..., max, true)`) so new inserts work.
  - Generated columns (or approved alternative): `LineTotal` numeric expression equivalent to
    `COALESCE(UnitPrice * (1.0 - UnitPriceDiscount) * OrderQty, 0.0)`; `SalesOrderNumber` = `'SO' || SalesOrderID::text`;
    `TotalDue` = `COALESCE(SubTotal + TaxAmt + Freight, 0)`. Script and EF context must agree on generated columns.
- Data: export all rows from the current SQL Server AdventureWorksLT baseline (excluding generated/computed values as
  appropriate; preserve IDs, GUIDs, dates, decimals, booleans/nulls, XML strings), generate deterministic INSERT
  statements (explicit column lists, safe quoting/escaping) into the script or a second checked-in seed file loaded by
  it; verify baseline counts and key sample values:
  - 294 products (product 879 `All-Purpose Bike Stand`, `ST-1401`, `1081.00`, `59.47`, `2001-01-16`),
  - 440 customers (customer 466 Janeth Esteves, customer 294 none),
  - 32 sales-order headers (e.g. customer 466 `SO71946`, `OrderDate 2004-06-01` etc.),
  - 542 sales-order details (e.g. order 71783: 43, order 71946: 1, order 71774: 2),
  - 41 product categories, 128 product models, plus descriptions/addresses/customer addresses.
- Script must not embed a password; document `PGPASSWORD`/local credentials. It must fail fast (`-v ON_ERROR_STOP=1`)
  on errors and leave a usable seeded database.

### 5.3 EF provider and model mapping design

- Use `Npgsql.EntityFrameworkCore.PostgreSQL` consistently in `RIAppDemo.DAL.csproj` and `RIAppDemo.BLL.csproj`
  (existing tests already use `9.0.4`; choose compatible 9.x package version and update all together if needed; verify
  no `Microsoft.EntityFrameworkCore.SqlServer` or `Microsoft.Data.SqlClient` references remain in backend projects).
- `RIAppDemoServiceEFConfig` uses `UseNpgsql(connString)`; remove `UseCompatibilityLevel(120)`; keep
  `CommandInterceptor`; remove dead SQL Server `CreateDataContext` code.
- `AdventureWorksLT2012Context`:
  - Replace all custom SQL Server `HasColumnType` with PostgreSQL-compatible mappings or omit where CLR defaults are right;
    preserve `HasColumnName`, `ToTable("...", "SalesLT")`, max lengths, required/optional, owned types, relationships,
    indexes.
  - Defaults: `HasDefaultValueSql("CURRENT_TIMESTAMP")` (or `now()`) for dates; `gen_random_uuid()` for `Rowguid`;
    numeric defaults `0.00`/`0`/`1` (avoid SQL Server bracket syntax).
  - Computed columns: use PostgreSQL expressions with `HasComputedColumnSql(sql, stored: true)` if Npgsql/EF9
    generates PostgreSQL stored columns cleanly; otherwise compute server-side in queries/handlers with equivalent
    values. Confirm `LineTotal`, `SalesOrderNumber`, `TotalDue` are read-only (`ValueGeneratedOnAddOrUpdate`) and
    round-trip on insert/update/refresh.
  - Identity/keys: ensure `ValueGeneratedOnAdd` columns map to PostgreSQL identity/sequence behavior and script
    sequences match EF; verify generated `ProductId`, `CustomerId`, `SalesOrderId`/`SalesOrderDetailId` etc. returned
    after insert.
  - DateTime strategy per §8.6: avoid `DateTimeKind.Unspecified`/`Local` write errors and UTC shifts; either map
    DateTime properties to `timestamp without time zone` / configure Npgsql legacy timestamp behavior or normalize
    code consistently; document chosen behavior and verify UI display/refresh and server JSON.
- Review C# EF queries/handlers for provider differences:
  - `.Contains`/`.StartsWith`/`Equals`/case sensitivity (SQL Server default collation case-insensitive vs PostgreSQL
    case-sensitive; consider `EF.Functions.ILike`/`citext`/lower-case translation or verified equivalent).
  - `Guid`/`Rowguid` concurrency checks, `DateTime` comparisons, decimal rounding/precision, null ordering, boolean
    conversions, `AsNoTracking`/identity resolution/`Refresh`/sub-result behavior (`ReadSalesOrderDetail` sub-results,
    owned complex properties, `CustomerJSON` JSON serialization).
  - SQL Server `IDENTITY` assumptions in handlers (`AfterExecuteChangeSet`/refresh) and error handling
    (`DbUpdateException`/`DbUpdateConcurrencyException`) against Npgsql.
- Keep `MainDemo.xml`/`FolderBrowser.xml` metadata and client-generated files unchanged unless metadata draft output
  changes due to EF model; regenerate only if intentional and update fixtures/tests.

### 5.4 Tests and verification design

- Backend:
  - Unit/model tests (`MetadataTests`, `QueryTests`, `GraphTests`, `Enum*`, `ComplexTypeTests`, `DynamicMetadataTests`)
    remain DB-free and pass (`53 passed / 1 skipped` baseline; counts may increase with new tests).
  - `PostgresTests`: document/run with a local disposable `jriapp_*` test database (per §8.5; e.g. create
    `jriapp_test` or approved name; do not run destructive tests against `jriapp-demo-db` unless isolated).
  - Add PostgreSQL-specific integration coverage where feasible: context model creation/query or script DB
    verification (metadata, counts, generated columns, CRUD key/guid/date refresh, case-search behavior) guarded so
    standard `dotnet test` remains DB-free unless env var set.
- API/browser:
  - Start backend against `jriapp-demo-db`, run HTTP probes for `/api/demo/metadata/`, `/api/demo/static/`,
    Product/Customer/SalesOrderDetail queries, CRUD/refresh with cleanup, dynamic `/api/dynamic` unaffected.
  - Chrome DevTools MCP on `http://127.0.0.1:4200`: `/db` → Products (294), edit/refresh dialog (price `1 081.00`),
    Customers (440, customer 466 `SO71946` expand detail 1), Dynamic (8 parents, Alpha Widget 2 details, schema/reset),
    categories 41/models 128, `/tree` 10 roots, `/about`, unknown route; API 200, console clean; restore seeded state
    after probes.
- Clean repo checks:
  - No `DOCS/*.bak`, no `MetadataFieldUtil.sql`/other SQL Server artifacts, no `Microsoft.EntityFrameworkCore.SqlServer`
    or `Microsoft.Data.SqlClient` references, no `UseSqlServer`/`SQLEXPRESS`/`getdate()`/`newid()` SQL Server syntax
    in active code/config/docs (historical archived specs per §8.8).
  - Build/test commands: `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/...` (including
    DB-gated tests as configured), frontend `npx ng build ClientApp` (dev/prod), `npx ng test ClientApp` (105) and
    `npx ng test jriapp-lib` (341) regression checks.

### 5.5 Documentation update plan

- `README.md`: intro says PostgreSQL (AdventureWorksLT sample), prerequisites replace SQL Server/SSMS with PostgreSQL
  16 + `psql` (and keep Node/.NET/Chrome), database setup replaces `.bak` restore with
  `DOCS/postgresql/create-jriapp-demo-db.sql` `psql` command + local credentials note, connection string example
  `Host=localhost;Database=jriapp-demo-db;Username=postgres;Password=...;Include Error Detail=true` (placeholder
  only), architecture diagram `[ PostgreSQL (AdventureWorksLT) ]`, remove SQL Server references.
- `AGENTS.md`: update Running/database section, remove `.bak`/SQL Server connection notes, document `jriapp-demo-db`
  script, Npgsql provider, test commands/counts, PostgreSQL-specific mapping/DateTime/search notes.
- `DOCS/user-guide.md`: update repository architecture diagram/project descriptions, prerequisites (PostgreSQL 16,
  `psql`), quick start DB setup (run script; no `.bak`/SSMS), connection string examples, server-side
  `UseNpgsql` snippet (replace `UseSqlServer`), dynamic/limitations text (“not PostgreSQL” wording for JSON store),
  troubleshooting/baseline counts, and any migration notes.
- `.serena/memories/architecture/*.md`, `.serena/memories/testing/dotnet-tests.md`: replace SQL Server/SQLEXPRESS
  setup and stale counts/notes with PostgreSQL/`jriapp-demo-db` facts and current test results.
- Spec §9: record decisions, files changed, PostgreSQL mapping/data-script findings, verification results.

## 6. Acceptance criteria

1. SQL Server artifacts are gone: `DOCS/AdventureWorksLT.bak` and `DOCS/MetadataFieldUtil.sql` are deleted; unused
   SQL Server-only helpers (`BlobStream.cs`, `DBConnectionFactory.cs`) are deleted/ported per §8.7; active backend code
   has no `Microsoft.EntityFrameworkCore.SqlServer`, `Microsoft.Data.SqlClient`, `UseSqlServer`, `SQLEXPRESS`,
   `getdate()`, `newid()`, `[UnitPrice]`-style SQL Server computed expressions or SQL Server connection strings.
2. `DOCS/postgresql/create-jriapp-demo-db.sql` exists and, run via documented `psql` command against local PostgreSQL
   16, creates database `jriapp-demo-db` with `SalesLT` schema/tables/constraints/indexes/generated
   columns/defaults/sequences and loads baseline AdventureWorksLT data; counts match **294 products, 440 customers,
   32 sales-order headers, 542 details, 41 categories, 128 models** and sample values (product `ST-1401`, customer 466
   `SO71946`, etc.); script can be re-run according to §8.2 without touching other databases/tables and leaves
   sequences ready for inserts.
3. Backend builds/runs using Npgsql/PostgreSQL only (`UseNpgsql` configured; no SQL Server dependency). `/api/demo`
   metadata, static, Product/Customer/SalesOrderDetail queries, CRUD/refresh, validation and computed fields
   (`LineTotal`, `SalesOrderNumber`, `TotalDue`, `ProductName`, `CustomerName.Name`) work against PostgreSQL with
   correct keys/GUIDs/dates/decimals; dynamic JSON demo and folder browser remain unaffected.
4. Existing backend tests pass (`53+ passed / 1 skipped` baseline, with any new PostgreSQL tests passing when their DB
   env is configured); `PostgresTests` can be run against an approved local disposable `jriapp_*` database and passes;
   frontend tests remain green (`ClientApp` 105, `jriapp-lib` 341) and builds pass (dev + production).
5. Chrome DevTools MCP verification against PostgreSQL succeeds on `/db/products` (294 products, edit/refresh price
   formatting), `/db/customers` (440 customers; customer 466 `SO71946` detail expand), `/db/dynamic` (8 parents / 2
   Alpha details, schema/reset), categories 41/models 128, `/tree` (10 roots), `/about`, not-found; API 200, console
   clean, test mutations cleaned up/seeded state restored.
6. Active docs (`README.md`, `AGENTS.md`, `DOCS/user-guide.md`, `.serena` memories) describe PostgreSQL 16 setup/script/
   Npgsql usage and contain no current SQL Server/.bak/SSMS instructions; SQL Server artifact search is clean (historical
   specs per §8.8); spec §9 and task tracker are finalized.

## 7. Verification plan

- Local PostgreSQL checks (using provided local PG 16 server on `localhost:5432`; password via `PGPASSWORD`/env, never
  committed):
  - `psql -h localhost -U postgres -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-jriapp-demo-db.sql`
  - verify database `"jriapp-demo-db"` exists, schema `SalesLT` tables/counts/constraints/computed values/sequences
    (sample `ST-1401`, `SO71946`, `LineTotal`, `TotalDue`), and unrelated `testdb`/`public` tables untouched.
- Backend:
  - `dotnet build AngularTest.sln` (stop backend before build; restart after).
  - `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; run `PostgresTests` with approved local
    `jriapp_*` test DB env.
  - start `dotnet run --project Application --no-build` and probe `/api/demo/metadata/`, `/api/demo/static/`,
    Product/Customer/SalesOrderDetail queries, CRUD/refresh with cleanup, `/api/dynamic` unaffected.
- Frontend/builds:
  - `cd ClientApp; npx ng build ClientApp`, `npx ng build ClientApp --configuration production`,
    `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`,
    `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`.
- Chrome DevTools MCP browser verification on `http://127.0.0.1:4200` against PostgreSQL-backed backend:
  all routes/flows listed in acceptance criterion 5; console/network clean; restore baseline data after probes.
- Repository grep/cleanup checks:
  - no `*.bak`/AdventureWorks LT backup or SQL Server metadata helper files;
  - search active source/config/docs for SQL Server/SqlClient/UseSqlServer/SQLEXPRESS/SQL Server computed syntax;
    confirm remaining mentions are only historical/spec context per §8.8.
- Script reproducibility: rerun `create-jriapp-demo-db.sql` from a clean/dropped state and confirm seeded database works
  with backend without SQL Server service.

## 8. Open questions / decisions for the owner

1. **Provider strategy** — recommended **full replacement with PostgreSQL/Npgsql** and removal of SQL Server packages/
   artifacts per requirements; alternative approve dual-provider support (would retain SQL Server package/code, contrary
   to artifact-removal goal). Confirm full replacement.
2. **Database script format/reset semantics** — recommended checked-in SQL script
   `DOCS/postgresql/create-jriapp-demo-db.sql` run with `psql` that **drops/recreates** disposable `"jriapp-demo-db"`
   (deterministic reset, clear warning; uses `WITH (FORCE)` on PG16 as needed); alternative create-if-missing with
   manual reset instructions, or add a PowerShell wrapper with `-Recreate`. Confirm script location/name and reset behavior.
3. **AdventureWorksLT data source** — recommended export the exact current local SQL Server AdventureWorksLT baseline
   data (all rows/values/IDs/GUIDs/dates, excluding generated columns where appropriate) into deterministic INSERTs in
   the script/seed; alternative download/convert an official AdventureWorksLT SQL script/dataset (may differ from the
   current baseline and tests). Confirm source/parity requirement.
4. **Connection string/config key and secrets** — recommended keep
   `ConnectionStrings:DBConnectionStringADW` key, update its value to PostgreSQL `jriapp-demo-db` default for local
   demo (and document overriding via `ConnectionStrings__DBConnectionStringADW`/user secrets); alternative rename key
   to a PostgreSQL-specific name or keep only a placeholder/secrets-based connection. Confirm key/credentials handling
   (do not commit passwords to docs/specs).
5. **Test database strategy** — recommended keep `jriapp-demo-db` exclusively for the demo app data, and run
   `PostgresTests` against a separate disposable local `jriapp_*` database (e.g. `jriapp_test`) via
   `JRIAPP_TEST_POSTGRES`; alternative allow tests to use another approved local test DB (`testdb` current guard
   rejects non-`jriapp_*` names and its `public` tables are unrelated). Confirm test DB name/guard changes if any.
6. **DateTime/timestamp mapping** — recommended preserve SQL Server naive local datetime semantics by mapping
   `DateTime` columns to PostgreSQL `timestamp without time zone` (or equivalent Npgsql configuration) to avoid
   `DateTimeKind` write/UTC shift issues and keep UI date/time values identical; alternative use Npgsql default
   `timestamp with time zone`/UTC and normalize code/tests/UI. Confirm.
7. **Unused SQL Server helpers and metadata helper** — recommended delete `RIAppDemo.BLL/Utils/BlobStream.cs`,
   `RIAppDemo.BLL/DBConnectionFactory.cs` (no active references) and `DOCS/MetadataFieldUtil.sql`; alternative port
   `BlobStream`/`DBConnectionFactory` to Npgsql or keep a PostgreSQL replacement for `MetadataFieldUtil.sql` if needed.
   Confirm deletion.
8. **Historical specs/docs scope** — recommended update active docs/README/AGENTS/user-guide/memories and leave
   historical completed `DOCS/specs/2026-12-26*` as archived implementation records (only new spec/tracker added);
   alternative rewrite historical specs to PostgreSQL terminology (large, non-functional). Confirm scope.
9. **Case-insensitive search / EF query behavior** — recommended verify product/customer search and sorting against
   PostgreSQL; if SQL Server collation-based case-insensitive `Contains`/`StartsWith` regresses, add a tested
   compatibility fix (e.g. `EF.Functions.ILike`, normalized lower-case query expression, or PostgreSQL collation/citext
   column strategy approved by owner); alternative accept PostgreSQL case-sensitive search if acceptable. Confirm
   desired behavior.
10. **Context/class naming** — recommended keep `AdventureWorksLT2012Context` class/file name and `DBConnectionStringADW`
    key to minimize diff, despite "2012" being historical; alternative rename to `AdventureWorksLTContext`/`DBConnectionString`
    across DAL/BLL/tests/docs. Confirm.

## 9. Implementation notes

Implemented 2026-12-27. Full PostgreSQL/Npgsql replacement; no SQL Server runtime dependency or artifact remains.

### 9.1 Decisions taken for §8

1. **Provider strategy (§8.1):** Full replacement with PostgreSQL/Npgsql; `Microsoft.EntityFrameworkCore.SqlServer`
   removed from `RIAppDemo.DAL`/`RIAppDemo.BLL`, no dual-provider support.
2. **Database script format/reset semantics (§8.2):** Checked-in `DOCS/postgresql/create-jriapp-demo-db.sql`, run
   with `psql -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1 -f ...`; deterministically drops/recreates
   `"jriapp-demo-db"` with `WITH (FORCE)`, creates only its `"SalesLT"` schema and prints/contains no password.
3. **AdventureWorksLT data source (§8.3):** Exported the exact current local AdventureWorksLT baseline rows
   (all values/IDs/GUIDs/dates/XML strings) into deterministic INSERT statements in the script; computed columns
   (`LineTotal`, `SalesOrderNumber`, `TotalDue`) are excluded from INSERTs and generated by PostgreSQL. The unused
   SQL Server `Product.ThumbNailPhoto` column is not part of the EF context/schema.
4. **Connection string/config key and secrets (§8.4):** Kept key `ConnectionStrings:DBConnectionStringADW`; value
   updated to local PostgreSQL `jriapp-demo-db` in `Application/appsettings.json` (local demo credentials per
   existing convention); docs describe overriding via `ConnectionStrings__DBConnectionStringADW`/user secrets and
   never put credentials in docs/specs/script.
5. **Test database strategy (§8.5):** `jriapp-demo-db` is reserved for the demo app; `PostgresTests` runs against
   a separate disposable local `jriapp_*` database (created `jriapp_test` locally) via `JRIAPP_TEST_POSTGRES` and
   now explicitly rejects `jriapp-demo-db`. Added read-only `PostgresDemoTests` gated by
   `JRIAPP_TEST_POSTGRES_DEMO` for the seeded demo baseline, plus DB-free `PostgresModelTests`.
6. **DateTime/timestamp mapping (§8.6):** All `DateTime`/`DateTime?` properties mapped to PostgreSQL
   `timestamp without time zone` (loop in `OnModelCreating`). Writes accept `DateTime.Now`/Unspecified values
   preserving local wall-clock time; reads return `DateTimeKind.Unspecified`; the existing wire helper converts
   local values to UTC `Z` strings and the client converts back to local, so UI dates match baseline.
7. **Unused SQL Server helpers and metadata helper (§8.7):** Deleted `RIAppDemo.BLL/Utils/BlobStream.cs`,
   `RIAppDemo.BLL/DBConnectionFactory.cs`, `DOCS/AdventureWorksLT.bak`, and `DOCS/MetadataFieldUtil.sql`; removed
   commented SQL Server `CreateDataContext`/`UseSqlServer` code from `RIAppDemoServiceEF.cs`.
8. **Historical specs/docs scope (§8.8):** Updated active docs/README/AGENTS/user-guide/memories; historical
   `DOCS/specs/2026-12-26*` left as archived records.
9. **Case-insensitive search/query behavior (§8.9):** Verified PostgreSQL `Contains` was case-sensitive; updated
   `QueryEx.PerformFilter` to lower-case both the column expression and parameter for string `Contains`/
   `StartsWith`/`EndsWith` filters (works for LINQ-to-Objects and EF/Npgsql), with `QueryTests` coverage. Browser
   search (`esteves` matching `Esteves`) verified. Sorting uses normal PostgreSQL collation.
10. **Context/class naming (§8.10):** Kept `AdventureWorksLT2012Context` class/file name and
    `DBConnectionStringADW` key. `ErrorLog` mapped to `"SalesLT"` schema and created as an empty table (absent from
    the SQL Server source database).

### 9.2 Files changed

- **Added:** `DOCS/postgresql/create-jriapp-demo-db.sql` (PostgreSQL 16 schema + seed script, ~667 KB);
  `RIAPP.DataService.Tests/PostgresModelTests.cs`, `RIAPP.DataService.Tests/PostgresDemoTests.cs`;
  this spec and `DOCS/specs/2026-12-27 migrate demo to postgresql-tasks.md`.
- **Deleted:** `DOCS/AdventureWorksLT.bak`, `DOCS/MetadataFieldUtil.sql`, `RIAppDemo.BLL/Utils/BlobStream.cs`,
  `RIAppDemo.BLL/DBConnectionFactory.cs`.
- **Modified backend:** `RIAppDemo.DAL/RIAppDemo.DAL.csproj`, `RIAppDemo.BLL/RIAppDemo.BLL.csproj` (Npgsql
  `9.0.4`), `RIAppDemo.BLL/Config/RIAppDemoServiceEFConfig.cs` (`UseNpgsql`), `RIAppDemo.BLL/DataServices/
  RIAppDemoServiceEF.cs` (dead SQL Server code removed), `RIAppDemo.DAL/EF/AdventureWorksLT2012Context.cs`
  (PostgreSQL types/defaults/generated columns/DateTime mapping/ErrorLog schema),
  `Application/appsettings.json` (PostgreSQL `jriapp-demo-db` connection string).
- **Modified framework/tests:** `RIAPP.DataService/Extensions/Query/QueryEx.cs` (case-insensitive string
  filter normalization), `RIAPP.DataService.Tests/QueryTests.cs`, `RIAPP.DataService.Tests/PostgresTests.cs`
  (guard rejects demo DB and message updated).
- **Modified docs/memories:** `README.md`, `AGENTS.md`, `DOCS/user-guide.md`,
  `.serena/memories/architecture/layout-and-run.md`, `.serena/memories/architecture/codegen-and-metadata.md`,
  `.serena/memories/architecture/ui-v1-and-expando-save.md`, `.serena/memories/testing/dotnet-tests.md`.

### 9.3 Findings / behavior notes

- **Data baseline exported:** Address 450, Customer 440, CustomerAddress 449, ProductCategory 41,
  ProductDescription 762, ProductModel 128, ProductModelProductDescription 762, Product 294, SalesOrderHeader 32,
  SalesOrderDetail 542; `ErrorLog` 0 (table created empty). Product 879 = `All-Purpose Bike Stand`, `ST-1401`,
  ListPrice `1081.0000`, StandardCost `59.4660`, SellStartDate `2001-01-16`; customer 466 = Janeth Esteves;
  order 71946 = `SO71946` / TotalDue `43.0437` / 1 detail; order 71783 = 43 details, 71774 = 2.
- **Schema/DDL:** Generated the EF Core/Npgsql create script from `AdventureWorksLT2012Context` and embedded it in
  the SQL script (plus seed data, sequence `setval(..., max + 1, false)` for all identity columns, `ANALYZE`).
  PostgreSQL emits a notice truncating the long `ProductCategory` FK identifier to 63 chars; the generated schema
  and script agree. `SalesOrderDetail.SalesOrderDetailId` is `GENERATED BY DEFAULT AS IDENTITY`; all int keys use
  identity. Stored generated columns: `LineTotal numeric(38,6)`, `SalesOrderNumber varchar(25)`,
  `TotalDue numeric`; all 32 header and 542 detail computed values matched the source baseline.
- **Npgsql behavior verified:** identity keys, `Rowguid` (`gen_random_uuid()`), `ModifiedDate`
  (`CURRENT_TIMESTAMP`), generated columns returned on insert/update/fresh load, owned `CustomerName`/`Contact`
  inserts/updates/refresh, optimistic concurrency/rollback (`PostgresTests`), and local `DateTime.Now` writes
  preserving wall-clock values. `ErrorLog` and demo tables live in `"SalesLT"`.
- **API probes:** `/api/demo/metadata/`, `/api/demo/static/`, `/api/dynamic/metadata/`, `/api/folders/metadata/`
  returned 200; Product total 294; lowercase `all-purpose` matched product 879; lowercase `esteves` matched
  customer 466 (`AddressCount=1`, nav subsets); SalesOrderDetail filter for 71946 returned 1 row with `LineTotal
  31.584000` and Product sub-result. Product insert returned generated key/guid/date (`serverKey`, `Rowguid`,
  `ModifiedDate`) and validation error path rejected bad input; refresh returned all 16 values; update/delete
  succeeded and cleaned up. Customer insert validation rejected phone `000-1234`; valid insert returned server
  key/guid/date and server-generated password hash/salt; update/refresh/delete succeeded and cleaned up.
- **Script re-run:** reran `DOCS/postgresql/create-jriapp-demo-db.sql` after probes; counts/samples restored,
  sequence probe (`Address` insert in rollback) returned next id `11383`; `testdb` unrelated public tables
  (`attribute`, `car`, `defined_attributes`, `entity`, `person`, `wheel`) untouched; `jriapp_test` used only for
  disposable `PostgresTests`.
- **Residual non-runtime SQL Server strings:** baseline XML values in `ProductModel.CatalogDescription` contain
  the AdventureWorks XML namespace `schemas.microsoft.com/sqlserver/...` (data, not a dependency); vendored
  `RIAPP.DataService/Utils/DynamicLinq/Parser/PredefinedTypesHelper.cs` still lists legacy EF6 SqlServer type
  names (untouched vendor code). No active setup docs/config/code reference SQL Server; historical
  `DOCS/specs/2026-12-26*` remain archived.

### 9.4 Verification results

- **Database script:** `psql -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1 -f
  DOCS/postgresql/create-jriapp-demo-db.sql` succeeded on PostgreSQL 16.1; verified all baseline counts, sample
  values, generated columns, sequence defaults, rollback probe, and deterministic re-run.
- **Backend:** `dotnet build AngularTest.sln` — 0 warnings/0 errors. `dotnet test
  RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` — **54 passed, 2 skipped** without DB env; with
  `JRIAPP_TEST_POSTGRES` (`jriapp_test`) and `JRIAPP_TEST_POSTGRES_DEMO` (`jriapp-demo-db`) — **56 passed, 0
  skipped**. `PostgresTests` passed against `jriapp_test`; `PostgresDemoTests` and `PostgresModelTests` passed.
- **Frontend:** `npx ng build ClientApp` passed; `npx ng build ClientApp --configuration production` passed with
  the existing non-fatal 2.07 MB vs 2.00 MB budget warning; `npx ng test ClientApp --watch=false
  --browsers=ChromeHeadless` — **105 passed**; `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` —
  **341 passed**.
- **Browser (Chrome DevTools against PostgreSQL backend + frontend on 127.0.0.1:4200):** `/db/products` showed
  294 products, first row `All-Purpose Bike Stand` / `1,081.00` / `59.47` / `16.01.2001`; edit dialog showed
  price `1 081.00`, refresh POST `/api/demo/refresh/` 200 preserved values/formatting. `/db/customers` showed
  440 customers; lowercase search `esteves` found 1 customer `Janeth Esteves #466`; selecting it loaded
  `SO71946` (`01.06.2004` / `43.04`), expand loaded 1 detail row `HL Touring Seat/Saddle`, Qty 1, `31.58`,
  0.00%, `31.58`. `/db/dynamic` showed 8 records; reset restored 9 fields including Quantity/Price/StockValue
  (`Alpha Widget` `239.88`), expanding Alpha Widget showed 2 details; remove `LaunchDate` reinitialized to 8
  fields and reset restored 9; schema reset restored baseline seed. Categories showed 41 rows, Models 128,
  `/tree` 10 roots, `/about` and unknown route rendered; console had no errors, API requests 200.
- **Cleanup:** demo DB restored by re-running the script; dynamic JSON reset to seeded schema/rows; no temp
  products/customers remain.
