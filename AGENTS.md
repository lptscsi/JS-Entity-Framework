# AGENTS.md

Notes for working in this repo. Archive and test instructions updated on 2027-01-02. Where prose (README included) and
config files disagree, the config files win.

## Layout

Two independent processes in one repository:

- **Backend** — .NET 9 solution `AngularTest.sln` (every project targets `net9.0`):
  - `Application/` — ASP.NET Core host, **API only** (namespace `AngularTest`). `Startup.cs` wires everything;
    `Utils/DataServiceController.cs` is the base controller exposing a domain service at the sub-routes
    `query`, `save`, `refresh`, `invoke`, `metadata`, `permissions`, `ts`, `xaml`, `csharp`.
  - `RIAPP.DataService/` — framework core (change-sets, query pipeline, metadata, code-gen); no EF dependency.
  - `RIAPP.DataService.EFCore/` — EF Core bridge (`EFDomainService<TContext>`).
  - `RIAppDemo.DAL/`, `RIAppDemo.BLL/` — demo layers built on the framework (EF model, domain services,
    data managers, validators, metadata). The dynamic demo service (`DynamicDataService`, `DynamicStore`,
    `DynamicItemDM`, `DynamicItemValidator`) lives here and is exposed at `/api/dynamic`.
  - `Extensions.Logging.RollingFile/` — file logger provider.
  - `RIAPP.DataService.PostgreSQL/` provides Npgsql paging for archive queries.
  - `RIAPP.Messaging.Contracts/` and `RIAPP.Messaging/` provide local notifications for the hosted archive worker.
  - `RIAPP.Messaging.Tests/` runs with the solution. Run `RIAPP.DataService.Tests/` separately.
- **Frontend** — Angular 19.2 workspace `ClientApp/` at the repo root (PrimeNG 19.1, `@primeuix/themes` 1.x, PrimeFlex 3,
  PrimeIcons 7), started on its own and talking to the backend over HTTP. Projects: `jriapp-lib` (library,
  `projects/jriapp-lib`) and `ClientApp` (app,
  `projects/client-app`). The app is an NgModule app: `AppComponent` renders the header/Menubar shell;
  `/db` is a tab shell (`app/db-sample/db-shell`) with the editable Products workspace
  (`app/db-sample/products`) + `ProductEditorDialogComponent`, the editable Customers workspace
  (`app/db-sample/customers`) + `CustomerEditorDialogComponent` (showing/editing the owned `CustomerName`/`Contact`
  complex property; master-detail split with the customer grid on the left and the selected customer's sales-order
  headers on the right), the Dynamic workspace (`app/db-sample/dynamic`) + `DynamicRecordDialogComponent` /
  `DynamicSchemaDialogComponent` (runtime-generated metadata and dynamic entities), and read-only Product
  Categories/Models views;
  `/tree` is a read-only PrimeNG folder tree (`app/tree-sample`) over the backend content root, backed by
  `FolderService` (`services/folder.service.ts`) and `/api/folders` (`FolderBrowserService`); `/about` is the
  other page.

The Archive route (`/archive`) uses `app/archive/`, `/api/archive-schema` and `/api/archive/{navigationId}`.
The designer and record graph share a lazy-loaded ng-diagram canvas in `app/archive/relationships/`.
The archive record tree uses PrimeNG Tree. The separate `/tree` route browses the file system.
Use `/archive?relationships=off` to check the table alone.
The Development worker dashboard uses read-only diagnostics. Archive__BatchDelayMs adds a delay after committed work for recovery exercises. Leave it unset for normal tests.
Archive__SimulateRoles and Archive__Inspector are optional Development switches. Role simulation provides no authentication. Test batch edits only on disposable browser fixtures. Archive saves have a 20-row transaction limit.
Archive search uses the v1 advanced extension with stable field IDs, up to three sort keys and 20 conditions. Keep the existing flat JRIAPP filters working.
Document fixtures use Application/App_Data/Archive/<database>/<run UUID>. Materialize and verify with ArchiveDemo.ps1. Recreate disposable test fixtures using current SQL for file metadata.
For guided exercises see [guided datasets](DOCS/archive.md#guided-datasets). ArchiveDemo.ps1 targets only local Docker jriapp_archive_demo_<digits> fixtures. Stop the fixture host before reset.

No CI (`.github/workflows/` is empty). Run local builds and tests.

## Commands

### .NET — repo root

- `dotnet build AngularTest.sln -c Release` builds the host, framework and messaging projects.
- `dotnet test AngularTest.sln -c Release` runs the 18 messaging tests.
- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj -c Release` runs the separate framework
  and archive suite. With just the two archive fixtures, 117 passed and two sales PostgreSQL tests skipped.
  The dynamic demo tests (`DynamicMetadataTests.cs`, 11 tests) cover
  metadata cache invalidation, `DynamicStore` persistence/schema mutations, detail table seed/reset/legacy
  migration/commit/cascade, `DynamicQueryHelper` for parent and detail rows, runtime metadata with two sets/
  association/calculated fields and the `Expando` validator; `PostgresModelTests` checks the demo context's
  PostgreSQL mappings/computed columns/defaults without a database; `PostgresDemoTests` is a read-only baseline
  check against the seeded `jriapp-demo-db`. The test project references `RIAppDemo.BLL` for those tests.
  `ComplexTypeTests` compares generated TypeScript against the snapshots in
  `ClientApp/projects/jriapp-lib/src/lib/jriapp_db/*.fixture.ts` (linked into the test project) and writes
  its actual output to the test output folder — copy from there after an intentional generator change.
- One class or test: add `--filter "FullyQualifiedName~MetadataTests"`.
- Tests need no database by default; `MetadataTests`/`PostgresModelTests` use `UseNpgsql("Host=localhost")` only to
  build EF models. `PostgresTests` is skipped unless `JRIAPP_TEST_POSTGRES` is a connection string to a **local**
  disposable PostgreSQL database named `jriapp_*` other than `jriapp-demo-db` (use e.g. `jriapp_test`).
  `PostgresDemoTests` is skipped unless `JRIAPP_TEST_POSTGRES_DEMO` points at the seeded local `jriapp-demo-db`
  (read-only checks).
- See [archive test setup](DOCS/archive.md#run-archive-tests). Set `JRIAPP_TEST_ARCHIVE` to a pristine local
  `jriapp_archive_*` connection and `JRIAPP_TEST_ARCHIVE_WORKER` to a separate seeded `jriapp_archive_worker_*`
  connection. The worker suite commits changes. Keep scale and browser writes on separate disposable fixtures.

### Angular — `ClientApp/`

- `npm install`
- `ng build jriapp-lib` (~5 s) — **required before building or serving the app after any change under
  `projects/jriapp-lib/src/`**. The app compiles against the library's *build output*: `tsconfig.json` `paths`
  maps `jriapp-lib` to `dist/jriapp-lib`, never to the sources or `node_modules`, so a stale bundle fails silently.
- `ng build ClientApp` (`--configuration production` for the optimized build). Always name the project: bare
  `ng build` (what `npm run build` runs) fails with "Cannot determine project".
- Project names are case-sensitive — `ClientApp`, not `client-app`.
- `ng test jriapp-lib --watch=false --browsers=ChromeHeadless` — 346 specs, ~10 s (needs Chrome). The
  `karma.conf.js` referenced in `angular.json` does not exist; the CLI falls back to its defaults.
- `ng test ClientApp --watch=false --browsers=ChromeHeadless` — 149 app specs, including archive navigation, batch changes, file controls and dashboard recovery.
- `ng lint` has no target; the `tslint.json` files are leftovers.

### Angular test notes

- Specs use `fakeAsync`. Anything deferred through `Utils.queue.enque` (HTTP requests, submits) runs on a
  `setTimeout(0)`, so call `tick()` before asserting (`http.expectOne(...)`). A spec that ends with pending
  timers fails with "N timer(s) still in the queue": drain with `tick()`/`flush()` (or dispose the object
  that owns the debounce). `src/test.ts` resets the shared `Utils.queue` after each spec so one unflushed
  timer cannot wedge later specs.
- The library's `projects/jriapp-lib/src/test.ts` imports `zone.js` itself: that project's test target has
  no `polyfills` entry (the app project loads it in `polyfills.ts`).
- Angular 19 defaults components/directives to standalone: every component/directive declared in an
  `NgModule` needs explicit `standalone: false` (including test host components). `BindDirective` and
  `DataSourceDirective` are standalone (imported in `AppModule.imports`); `TableJriapDirective` remains
  NgModule-declared. All three directives use signal inputs (`input()`/`input.required()`) with `effect()` to react
  to input changes; `BindDirective` supports legacy `bind="Path"` and explicit `bind` + `bindPath` /
  `[bind]="source"` and creates its `Binding` synchronously.

### PrimeNG 19 notes

- Theme configuration lives in `AppModule` providers via `providePrimeNG({ theme: { preset: AppThemePreset,
  options: { darkModeSelector: '.app-dark', cssLayer: false } } })`, where `AppThemePreset` extends the
  `@primeuix/themes/lara` preset with a blue primary palette. Do not re-add `primeng/resources/*.css` imports
  (they no longer exist in PrimeNG 19); component/theme CSS is injected at runtime. `styles.scss` maps the
  legacy `--primary-*` / `--surface-*` / `--text-color*` app variables onto the new `--p-*` tokens.
- PrimeNG 19 uses `p-select` (`SelectModule` from `primeng/select`), `p-tabs` (`TabsModule` from
  `primeng/tabs`, model objects `{ label, icon, value }` in `DbShellComponent`) and `p-toggleswitch`
  (`ToggleSwitchModule` from `primeng/toggleswitch`); the old `Dropdown` / `TabMenu` / `InputSwitch`
  components are deprecated. `InputTextareaModule` no longer exists (use `Textarea`/`InputTextarea` if needed).
- PrimeNG 19 renamed several DOM classes referenced by component SCSS: tree nodes use `.p-tree-node-*`
  (not `.p-treenode-*`), toolbar groups use `.p-toolbar-start`/`.p-toolbar-end`, and menubar links use
  `.p-menubar-item-link`/`.p-menubar-item-link-active`. Check the live DOM when overriding new component styles.

## Running

For the archive, follow [installation for developers](DOCS/archive.md#installation-for-developers)
after creating the sales database. Recreating the sales database also deletes the archive in it.

Backend and frontend are started separately; both must be up for the app to work.

1. Database: PostgreSQL 16 with the demo database `"jriapp-demo-db"`, created/seeded by
   `DOCS/postgresql/create-jriapp-demo-db.sql`:
   ```powershell
   $env:PGPASSWORD = '<local-postgres-password>'
   psql -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-jriapp-demo-db.sql
   ```
   The script drops/recreates only that disposable database and its `"SalesLT"` schema (generated columns,
   defaults, identity sequences advanced past the seeded IDs, baseline data). The connection string key is
   `ConnectionStrings:DBConnectionStringADW` in `Application/appsettings.json` (local demo credentials;
   override via `ConnectionStrings__DBConnectionStringADW` or user secrets; do not copy credentials elsewhere).
2. Backend: `dotnet run --project Application` → `https://localhost:5001` (`Development`; no browser opens).
   It serves nothing at `/` — API routes only.
3. Frontend: `npm start` in `ClientApp/` → `http://localhost:4200`. `ng serve` proxies `/api` to the backend
   (`proxy.conf.json`), which is why the client's relative URLs (`/api/demo`, `/api/folders`) work unchanged.
   `npm start` runs `ng build jriapp-lib` first (`prestart`) so `dist/jriapp-lib` exists. Do not run
   `ng build jriapp-lib` while `ng serve` is running: ng-packagr deletes/recreates `dist/jriapp-lib`, which makes the
   running dev server fail with "Cannot find module 'jriapp-lib'"; restart `npm start` if that happens.

The `ng serve` host and the proxy target are pinned to `127.0.0.1` on purpose: Node resolves `localhost` to
`[::1]` first, and connections to `[::1]` fail with `AccessDenied` from the agent's shell (curl, PowerShell,
.NET). Don't switch them back to `localhost`.

A production frontend build is not hosted by the backend — serve `dist/ClientApp` from a static host that also
reverse-proxies `/api` to the backend.

## PostgreSQL notes

- The demo backend uses `Npgsql.EntityFrameworkCore.PostgreSQL` 9.0.4 (`UseNpgsql`) only; the EF model maps to
  schema `"SalesLT"` with PostgreSQL types/defaults (`gen_random_uuid()`, `CURRENT_TIMESTAMP`), identity columns,
  and stored generated columns for `SalesOrderDetail.LineTotal`, `SalesOrderHeader.SalesOrderNumber` and
  `SalesOrderHeader.TotalDue`. `ErrorLog` is also in `SalesLT` (empty baseline table).
- All `DateTime` columns are `timestamp without time zone` to preserve the original naive local wall-clock
  semantics: writes accept `DateTime.Now`/Unspecified values, reads return `DateTimeKind.Unspecified`, and the
  wire protocol still converts local times to UTC `Z` strings (client converts back to local, so UI dates match
  the baseline). Avoid changing mappings to `timestamptz` without reviewing `DateTimeHelper`/UI behavior.
- `QueryEx.PerformFilter` normalizes string `Contains`/`StartsWith`/`EndsWith` filters to lower case on both the
  column and the parameter, preserving the previous case-insensitive search behavior on PostgreSQL (covered by
  `QueryTests`). PostgreSQL ordering remains collation-based.
- The JSON-backed dynamic demo (`Application/App_Data/dynamic-demo.json`) and folder tree are unaffected by the
  database migration; `ResetSchema` restores the 8 parent rows / 10 detail rows baseline.
- `DOCS/postgresql/create-jriapp-demo-db.sql` is deterministic and fails fast with `-v ON_ERROR_STOP=1`; rerun it
  to restore the baseline after manual probes. The computed generated columns and sequences match
  `AdventureWorksLT2012Context` (regenerate the DDL if the context mappings change).

## Generated code and metadata (don't hand-edit)

- `ClientApp/projects/client-app/src/db/adwDB.ts` and `folderDB.ts` are generated by the backend:
  `GET /api/demo/ts` and `GET /api/folders/ts`, rendered from templates embedded from
  `RIAPP.DataService/Resources/*.txt`. Code-gen only responds in the `Development` environment
  (`Application/Utils/CodeGenConfig.cs`), so regenerate by running the backend and fetching the URL.
- `RIAppDemo.BLL/Metadata/MainDemo.xml` / `FolderBrowser.xml` (embedded) are the **runtime** metadata:
  per-DbSet fields plus `HandlerType` (a `DataManagers/*DM.cs`) and `ValidatorType` (a
  `Validators/*Validator.cs`). The `/ts` generator renders from this XML, not from the EF model;
  `GET /api/demo/xaml?isDraft=true` dumps the EF-derived draft to merge edits from. Adding an entity or
  field means updating this XML too.
- `RIAPP.DataService/Utils/DynamicLinq/` is vendored `System.Linq.Dynamic.Core` source. Keep the
  `Compile Remove="Utils\DynamicLinq\bin\**"` / `obj\**` lines in `RIAPP.DataService.csproj` — without them
  its generated `AssemblyInfo` causes CS0579.
- The `Product` DbSet is `Expando`-typed (dictionary-backed) while most demo sets use typed entities. Server
  code that touches it must treat absent dictionary keys as null (`PropHolder` returns null for missing keys;
  `ServiceOperationsHelper.EnsureExpandoKeys` fills them for submitted rows), and `ProductDM.AfterExecuteChangeSet`
  copies DB-generated `ProductId`/`ModifiedDate`/`Rowguid` back into the expando so the save response carries the
  new `serverKey`. New product rows default `SellStartDate` to `2000-01-01` because the metadata range is
  2000-01-01..2025-01-01.

- The folder tree demo (`/tree`) is **read-only**: `FolderBrowserService.ExecuteChangeSet` and
  `DeleteFileSystemObject` throw `NotImplementedException`; `FolderItem` has only `Key`, `ParentKey`, `Name`,
  `Level`, `HasSubDirs`, `IsFolder`. Each `ReadRoot`/`ReadChildren`/`ReadAll` response generates fresh GUID
  `Key`s, so keys are not stable across reloads: the tree rebuilds on Refresh / Show-files / Expand-all
  (`ReadAll` returns the whole tree with internally consistent keys) and keeps loaded children cached on
  collapse instead of deleting/re-fetching them. `ExProps` is still exported (referenced by the generated
  `folderDB.ts` and `FolderBrowser.xml` `dataTypeName="ExProps"`) but is a minimal item wrapper; the tree uses
  its own `FolderNodeData`/`TreeNode` mapping in `services/folder.service.ts`. `p-tree` node loading uses a
  custom template spinner; root loading uses `p-tree` `[loading]` mask mode.

- The Customers workspace (`/db/customers`) owns `CustomerService` (`services/customer.service.ts`) with its own
  `/api/demo` `DbContext` (isolated from Products). `CustomerName` is an EF owned complex property (`CustomerName.Contact`
  nested); `CustomerName.Name` is client-calculated and must be registered via `dbSet.defineCustomerName_NameField(...)`
  after `DbContext.initialize` (the server has no `Name` property, so never filter/sort by `CustomerName.Name`). Server-side
  `where`/`orderBy` on nested stored paths (`CustomerName.LastName`, `CustomerName.Contact.Phone`, ...) works; `Name` sorting
  maps to `CustomerName.LastName` then `CustomerName.FirstName`. `ReadCustomer(includeNav=true)` returns `AddressCount` plus
  `CustomerAddress`/`Address` subsets. `CustomerValidator` reports the Phone `000` error with the nested path
  `CustomerName.Contact.Phone`. New rows need client-side placeholder `PasswordHash`/`PasswordSalt` for `endEdit` validation
  (`setNewCustomerDefaults`); `CustomerDM.Insert` overwrites them server-side. Paging gotcha: `DbSet._beforeLoad` resets
  `query.pageIndex` to 0 when a *new* `DataQuery` is loaded; `AdwService`, `CustomerService` and `DynamicService` reuse the
  query for same-criteria page changes.
  Layout is a master-detail split: the left **Customers** panel has a compact grid with exactly **2 data columns +
  Actions** (**Name** — computed name with inline ID, status tag and validation error icon/tooltip — and **Company**,
  plus Edit/Delete) over `DataView<Customer>` (`customersView`), with the selected-customer details card beneath it;
  the right **Sales orders** panel shows the selected customer's `SalesOrderHeader` rows (Sales order, Order date,
  Due date, Status, Total due; read-only) over `ChildDataView<SalesOrderHeader>` (`salesOrdersView`) using association
  `SalesOrderHeader_Customer` with `parentItem = selectedCustomer`. Selecting a customer calls
  `CustomerService.loadSalesOrdersForCustomer(customer)`, which runs `createReadSalesOrderHeaderQuery()` with
  `isPagingEnabled=false`, `pageIndex=-1`, `isIncludeTotalCount=false`, `where('CustomerId','Equals', id)`,
  `orderBy('OrderDate','DESC').thenBy('SalesOrderId','DESC')`, and projects via `ChildDataView`; the load is scheduled
  through the jriapp-lib `Debounce` with a **300 ms** delay so rapid selection changes while scrolling customers coalesce
  to the latest customer only (clearing/new/deleted/detached customers cancel any pending load and clear immediately);
  stale responses are ignored/aborted, and Refresh reloads the selected customer's orders (re-binding selection to the
  reloaded entity instance by key). `ArrowUp`/`ArrowDown` on a focused customer row select the adjacent row, focus it,
  scroll it into view and refresh the sales headers through the same debounced selection path (ignored in inputs, dialogs
  and with modifier keys). The keyboard handlers are attached as native capture listeners on the table wrapper
  **outside Angular's zone** (so they also suppress PrimeNG `pSelectableRow`'s duplicate arrow-key `focus()` handling);
  single presses select immediately, while auto-repeat keydowns only move focus/scroll (the focused row gets the
  selection style) and commit the final `selectedCustomer` on keyup/focusout. This avoids a full change-detection pass
  on every repeat keydown. Rapid keyboard scrolling coalesces in `CustomerService`: only the first selection of a pending
  300 ms burst changes `salesOrdersView.parentItem`, clears detail state and flips loading/count (emissions are deduped);
  subsequent selections only reset the `Debounce` timer and the latest customer's parent/query runs when it fires, so the
  sales grid/tables are not rebuilt per row. `clearSalesOrderDetails` fast-paths when no detail views/rows are cached.
  Each sales-order row has an expander icon column (`pRowToggler`, chevron-right/down,
  aria-expanded/tooltip); expanding loads that order's `SalesOrderDetail` rows with `ReadSalesOrderDetail` filtered by
  `SalesOrderId Equals`, sorted `SalesOrderDetailId ASC` (`isPagingEnabled=false`, `pageIndex=-1`,
  `isIncludeTotalCount=false`, `isClearPrevData=false`) and projects them via a cached per-order
  `ChildDataView<SalesOrderDetail>` (`SalesOrderDetail_SalesOrder`, `parentItem = header`) into a nested read-only
  subgrid (Product ID, Qty, Unit price, Discount, Line total; `scrollHeight=320px`; loading/error/empty states).
  `rowExpandMode="multiple"`; details are cached per order until customer change/Refresh; `clearSalesOrderDetails`
  disposes/clears views/rows and invalidates stale responses; Refresh/customer changes reset expanded keys. The toolbar
  and page header stay full width; the split stacks below `1024px`. AdventureWorksLT baseline is **440 customers** and
  **32 sales-order headers** (each on a different customer; e.g. customer 466 has one order `SO71946`, customer 294 has
  none) and **542 SalesOrderDetail rows** (e.g. order 71783: 43 details, 71946: 1, 71774: 2); clean up test customers
  after UI probes.

- The Dynamic demo (`/db/dynamic`, `DynamicService` in `services/dynamic.service.ts`) is backed by
  `/api/dynamic` (`DynamicDataService`), whose metadata is built at runtime from mutable schema in the
  singleton `DynamicStore` (JSON file `Application/App_Data/dynamic-demo.json`, gitignored). It has two
  `Expando`-typed sets: parent `DynamicItem` (fixed `Id`/`ModifiedDate` + schema fields `Name`, `Quantity`, `Price`,
  `Active`, `LaunchDate`, 8 seeded rows, client-calculated `StockValue = Quantity * Price` with
  `dependentOn="Quantity,Price"`; `StockValue` is omitted from parent metadata when either `Quantity` or `Price` is
  removed from the schema (so calculated dependencies always reference existing fields), and returns when both fields
  exist again) and child `DynamicItemDetail` (fixed `Id`/`ModifiedDate` + fixed schema fields
  `ItemId`, `Description`, `Quantity`, `UnitPrice`, client-calculated `LineTotal = Quantity * UnitPrice`, 10 seeded
  rows including zero-detail parents `Delta Module` (Id 4) and `Eta Relay` (Id 7)). Association
  `DynamicItemDetail_DynamicItem` links `DynamicItem.Id` -> `DynamicItemDetail.ItemId` with `childToParentName="Item"`,
  `parentToChildrenName="Details"` and `onDeleteAction=Cascade`; the metadata builder adds those navigation fields
  automatically. `DynamicItemDM` handles parent query/CRUD/refresh, `DynamicItemDetailDM` handles the detail set
  (`ReadDynamicItemDetails` + CRUD/refresh; separate handler type so its query binds only to the detail set);
  `DynamicItemValidator` validates both sets (blank required strings, negative numbers). `DynamicStore` persists both
  tables, seeds the detail table when loading a legacy parent-only JSON file, and commits parent+detail changes
  atomically (generated keys/timestamps written back in `AfterExecuteChangeSet`, cascade delete removes child rows).
  `MetadataHelper` caches runtime metadata by service CLR type — schema invokes `AddField(DynamicFieldInfo)`,
  `RemoveField(string)` and `ResetSchema()` mutate the parent schema (detail schema is fixed) and call
  `MetadataHelper.ClearMetadataCache(typeof(DynamicDataService))`; `ResetSchema` restores both seeded tables.
  `DynamicFieldInfo` wire JSON is **PascalCase** (`Name`, `DataType`, `IsNullable`, `MaxLength`, `Range`, `Regex`)
  because the server serializer is case-sensitive; `DataType` is a string (`String`, `Integer`, `Decimal`, `Bool`,
  `Date`, `DateTime`). Framework `DbContext` is abstract, so `dynamic.service.ts` uses a minimal concrete
  `DynamicDbContext extends DbContext`; no generated TS classes are used — `DbSet._buildEntityType` creates
  `DynamicEntity` accessors from `fieldInfos`. After initialization `DynamicService` registers the calculated getters
  with `defineCalculatedField`; it also caches per-parent `ChildDataView`s over the association and loads details with
  `ReadDynamicItemDetails` filtered by `ItemId Equals`, sorted `Id ASC`, `isPagingEnabled=false`, `pageIndex=-1`,
  `isIncludeTotalCount=false`, `isClearPrevData=false`, deduping in-flight requests and clearing detail state on parent
  page/search/sort/refresh/reject/schema/reinitialize. `DynamicComponent` has a first expander column (`pRowToggler`,
  chevrons, aria/tooltip, multiple expansion), a `Details` count column from the parent `Details` navigation, and a
  nested read-only expanded-row subgrid (Description, Qty, Unit price, Line total, Item from the child `Item`
  navigation) with loading/error/empty states; calculated/navigation fields are non-sortable/non-searchable and not
  rendered through generic scalar cells. After a schema change the client disposes the old context and
  `DynamicService.reinitialize()` initializes a fresh one to fetch the new metadata. Dynamic LINQ cannot filter or
  compare boxed `object` values on `IQueryable<Expando>` (`Contains`/`Gt` fail), so `DynamicQueryHelper` implements
  metadata-aware in-memory filter/sort/paging (case-insensitive string comparisons, PK tie-breaker). Adding a
  non-nullable field backfills existing rows with type defaults (`""`, `0`, `false`, today); the client sets new-row
  defaults only for non-string non-nullable fields (`getFieldDefaults`) because empty required strings are rejected by
  client validation. `DynamicService` reuses its `DataQuery` for same-criteria page changes (same paging gotcha as
  `CustomerService`).

## Conventions

- `Extensions.Logging.RollingFile` builds with `TreatWarningsAsErrors` — any new warning there fails the build.
- File logging is wired in `Startup.ConfigureServices` (`services.AddLogging(logging => logging.AddFile(options => ...))`), with `FileLoggerOptions` bound from `FileLoggingOptions` in `Application/appsettings.json`; relative `LogDirectory` resolves against `IWebHostEnvironment.ContentRootPath` (default `Application/App_Data/Logs/log-YYYYMMDD_NNNNN.txt`, batched by `FlushPeriod` 2 s, UTF-8 XML fragments without BOM). `Logging` controls levels/filtering for console + file; background write errors are swallowed, so check path/permissions/console if files are missing.
- `RIAPP.DataService` exposes internals to the test project (`InternalsVisibleTo`); tests drive them through
  `TestService`.
- Auth is a stub: `Startup.ConfigureServices` injects a hard-coded dummy `ClaimsPrincipal`; there is no login flow.
- `jriapp-lib` has no global configuration or debug diagnostics: `jriapp_config`, `Config`, `DebugLevel`, `IConfig`,
  `JRIAppConfig`, `DEBUG_LEVEL` and `DEBUG`/`Utils.debug` (`debug.ts`) were removed; debug call sites were stripped
  from binding/event helpers. Do not reintroduce global config, `window.jriapp_config` or a `DEBUG` API.
- Namespaces don't follow folders (`Application/` holds `AngularTest`, `RIAppDemo.Controllers`,
  `RIAppDemo.Utils`, `RIAppDemo.Services`), and both `RIAppDemo.Utils` and `RIAppDemo.BLL.Utils` exist.
- Comments are mixed Russian (older code) and English (newer code, tests); commit messages are English. Match
  the file you edit.
