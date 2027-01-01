# JRIApp Angular — User Guide

This guide describes the **current** implementation in this repository: the Angular 19 client-side entity
framework (`jriapp-lib`), the demo Angular application (`ClientApp`), and the .NET 9 RIA data service backend.
It replaces the legacy `DOCS/old-user-guide.pdf`, which documented an older `jRIAppTS` framework with jQuery,
Bootstrap, QTip, RequireJS and MVVM UI controls. Those legacy UI pieces are **not** part of this codebase; this
guide only covers features that exist here.

Verified against the code and running demo on 2026-12-27.

## Table of contents

1. [What is in this repository](#1-what-is-in-this-repository)
2. [Quick start](#2-quick-start)
3. [Demo application tour](#3-demo-application-tour)
4. [Client-side development](#4-client-side-development)
5. [Server-side development](#5-server-side-development)
6. [Code generation and metadata workflow](#6-code-generation-and-metadata-workflow)
7. [Dynamic metadata and dynamic entities](#7-dynamic-metadata-and-dynamic-entities)
8. [Testing, builds and troubleshooting](#8-testing-builds-and-troubleshooting)
9. [Feature availability: old guide vs current implementation](#9-feature-availability-old-guide-vs-current-implementation)

---

## 1. What is in this repository

Two independent processes in one repository:

```text
Angular component / service
        │
        ▼
jriapp-lib DbContext ── DbSets ── DataQuery / DataView / Associations
        │  JSON over HTTP (/api/...)
        ▼
ASP.NET Core DataServiceController<TService>
        │
        ▼
BaseDomainService / EFDomainService<TContext>
        │  handlers (BaseDataManager), validators (BaseValidator), EF Core / custom store
        ▼
PostgreSQL 16 (AdventureWorksLT, database "jriapp-demo-db") or custom storage (JSON store for the dynamic demo)
```

### Backend projects

| Project                           | Purpose                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Application/`                    | ASP.NET Core host (namespace `AngularTest`). API only; it does not host the Angular app. `Startup.cs` registers services; `Utils/DataServiceController.cs` is the base controller; `Controllers/*Controller.cs` expose services at `/api/demo`, `/api/folders` and `/api/dynamic`.                                                                             |
| `RIAPP.DataService/`              | Framework core: metadata, query/CRUD/refresh/invoke pipelines, change-set graph, validation, authorization, code generation. No EF dependency.                                                                                                                                                                                                                 |
| `RIAPP.DataService.EFCore/`       | EF Core bridge: `EFDomainService<TContext>` (metadata draft from the EF model, transactional `SaveChangesAsync`, EF helpers).                                                                                                                                                                                                                                  |
| `RIAppDemo.DAL/`                  | EF Core model and mappings for the AdventureWorksLT database (`AdventureWorksLT2012Context`).                                                                                                                                                                                                                                                                  |
| `RIAppDemo.BLL/`                  | Demo business layer: `RIAppDemoServiceEF`, `FolderBrowserService`, `DynamicDataService`, data managers, validators, models and embedded metadata (`Metadata/MainDemo.xml`, `Metadata/FolderBrowser.xml`).                                                                                                                                                      |
| `Extensions.Logging.RollingFile/` | Rolling-file logger provider (`AddFile(...)`), wired in `Startup.ConfigureServices` via `services.AddLogging(logging => logging.AddFile(options => ...))` and bound from `FileLoggingOptions` (`Application/App_Data/Logs` by default; relative `LogDirectory` resolves against the content root). Logs are written asynchronously in batches (`FlushPeriod`). |
| `RIAPP.DataService.Tests/`        | xUnit tests. **Not part of `AngularTest.sln`**; run it explicitly.                                                                                                                                                                                                                                                                                             |

### Frontend workspace (`ClientApp/`)

| Project | Purpose |
|---|---|
| `projects/jriapp-lib` | The Angular library `jriapp-lib`: shared utilities/collections/binding and the client-side DbContext layer (`DbContext`, `DbSet`, `DataQuery`, `DataView`, `ChildDataView`, `Association`, complex properties, errors). |
| `projects/client-app` | The demo Angular application: shell/routes, Products, Customers, Dynamic, read-only Product Categories/Models, Tree, About, services, directives, converters and generated client models (`src/db/adwDB.ts`, `src/db/folderDB.ts`). |

### Demo services and endpoints

| Service | Route | Implementation | Frontend service |
|---|---|---|---|
| AdventureWorksLT demo | `/api/demo` | `RIAppDemoServiceEF : EFDomainService<AdventureWorksLT2012Context>` | `services/adw.service.ts`, `services/customer.service.ts` |
| Folder browser | `/api/folders` | `FolderBrowserService : BaseDomainService` | `services/folder.service.ts` |
| Dynamic metadata demo | `/api/dynamic` | `DynamicDataService : BaseDomainService` | `services/dynamic.service.ts` |

---

## 2. Quick start

### Prerequisites

- .NET 9 SDK
- Node.js (LTS) and npm
- PostgreSQL 16 with `psql` available on `PATH`
- Google Chrome for the Karma unit tests

### 1. Create and seed the database

From the repository root (never put the password in the script or repository files):

```powershell
$env:PGPASSWORD = '<local-postgres-password>'
psql -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-jriapp-demo-db.sql
```

The script deterministically drops/recreates the disposable `"jriapp-demo-db"` database (using PostgreSQL 16
`WITH (FORCE)`), creates only its `"SalesLT"` schema/tables/constraints/indexes/generated columns/identity
sequences, and loads the AdventureWorksLT baseline (294 products, 440 customers, 32 sales-order headers, 542
sales-order details, 41 product categories, 128 product models). The seed data matches the original
AdventureWorksLT baseline values/IDs/GUIDs/dates. `Application/appsettings.json` keeps the connection key
`ConnectionStrings:DBConnectionStringADW` with the local `jriapp-demo-db` connection string (local demo
credentials; override locally with the `ConnectionStrings__DBConnectionStringADW` environment variable or user
secrets and do not copy credentials into docs/logs). The backend uses `Npgsql.EntityFrameworkCore.PostgreSQL`
(`UseNpgsql`) only.

PostgreSQL implementation notes:
- All `DateTime` columns are mapped as `timestamp without time zone`, preserving the original naive local
  wall-clock values; the wire protocol converts local times to UTC `Z` strings and the client converts back to
  local, so UI dates match the baseline.
- `SalesOrderDetail.LineTotal`, `SalesOrderHeader.SalesOrderNumber` and `SalesOrderHeader.TotalDue` are stored
  generated columns; identity keys/`Rowguid`/`ModifiedDate` are generated by PostgreSQL and returned on
  insert/update/refresh.
- `QueryEx.PerformFilter` lower-cases both sides of string `Contains`/`StartsWith`/`EndsWith` filters so search
  remains case-insensitive as before (covered by `QueryTests`).
- Rerun `DOCS/postgresql/create-jriapp-demo-db.sql` to restore the seeded baseline after manual probes.

### 2. Start the backend

From the repository root:

```powershell
dotnet run --project Application
```

The API listens on `https://localhost:5001` and `http://localhost:5000` (Development environment, no browser is
launched). It serves API routes only — `/` is not a web page.

### 3. Install and start the frontend

```powershell
cd ClientApp
npm install
npm start
```

`npm start` runs `ng build jriapp-lib` first (`prestart`) and then `ng serve` on `http://127.0.0.1:4200`.
The dev server proxies `/api` to `https://127.0.0.1:5001` (`ClientApp/proxy.conf.json`), so both processes must be
running for the app to work.

> **Do not** run `ng build jriapp-lib` while `ng serve` is running: ng-packagr deletes/recreates `dist/jriapp-lib`
> and the running dev server fails with "Cannot find module 'jriapp-lib'". Restart `npm start` if that happens.
>
> The dev server host and proxy target are pinned to `127.0.0.1` on purpose (Node may resolve `localhost` to
> `[::1]` and connections to `[::1]` can fail in restricted environments). Keep `127.0.0.1` in
> `proxy.conf.json`/`angular.json`.

Open `http://127.0.0.1:4200` (the root redirects to `/db` → `/db/products`).

### 4. Production frontend build

```powershell
cd ClientApp
npx ng build ClientApp --configuration production
```

The optimized output is written to `ClientApp/dist/ClientApp`. The backend does not serve it; host it from a
static server that reverse-proxies `/api` to the backend. The current production build passes with a non-fatal
budget warning (2.07 MB initial bundle vs the 2.00 MB budget; exit code 0).

### Useful commands

| Task | Command |
|---|---|
| Build library (required after changes under `projects/jriapp-lib/src/`) | `cd ClientApp; npx ng build jriapp-lib` |
| Build app (dev) | `cd ClientApp; npx ng build ClientApp` |
| Build app (production) | `cd ClientApp; npx ng build ClientApp --configuration production` |
| Library tests | `cd ClientApp; npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` (341 specs) |
| App tests | `cd ClientApp; npx ng test ClientApp --watch=false --browsers=ChromeHeadless` (106 specs) |
| Backend build | `dotnet build AngularTest.sln` |
| Backend tests | `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` (54 passed, 2 skipped; 56 passed with both PostgreSQL env vars set) |

`ng lint` has no configured target; the `tslint.json` files are leftovers.

---

## 3. Demo application tour

The shell (`AppComponent`) has a Menubar with **Database** (`/db`), **Tree** (`/tree`) and **About** (`/about`).
`/db` is a tab shell (`DbShellComponent`) with **Products**, **Customers**, **Dynamic**, **Product Categories** and
**Product Models**. `/db` redirects to `/db/products`.

All editing workspaces follow the same pattern:

- A workspace owns its own `DbContext` instance (isolated change tracking from other tabs).
- Edits are local until **Submit changes** sends one change set to `/api/<service>/save/`; **Reject changes**
  discards them. New rows show a `New` tag, edited rows `Edited`, pending deletions `Deleted`.
- Server-side paging, sorting and search use a `DataQuery`; page/sort changes with unsaved edits ask for
  confirmation before discarding them.
- **Refresh** reloads the current page (disabled while changes exist); **beforeunload** warns about unsaved changes.
- Row error icons show field-level validation errors returned by the client or the server.

### 3.1 Products (`/db/products`)

- List: 294 AdventureWorksLT products by default, server-paged (`25/50/100` per page, default 50), sorted by
  `Name`, then `SellStartDate DESC`. Columns: Name, Product number, Price (`ListPrice`), Cost (`StandardCost`),
  Sell start, Sell end, Status, Actions.
- Search by product name (300 ms debounce) and filter by parent/child category. The category/model reference lists
  are preloaded from `/api/demo/static` and filtered locally with `DataView` (`AdwService.loadStaticData`).
- **New product** defaults `ListPrice = 0`, `StandardCost = 0`, `SellStartDate = 2000-01-01` (the metadata range
  is `2000-01-01..2025-01-01`, so "today" is not a valid default for this demo).
- The product editor dialog edits: Name, Product number, Category, Model, List price, Standard cost, Sell start,
  Sell end, Discontinued date, Color, Size, Weight. It has **Refresh** (reloads the row from the server via
  `item._aspect.refresh()`, resyncs the form and clears errors), **Cancel** and **Save**. Save calls
  `item._aspect.endEdit()` and keeps the dialog open with field errors while validation fails.
- Metadata constraints: Name required (max 50), Product number required (max 25), List price required and
  `range="0,5000"`, Standard cost required, Sell start required and in `2000-01-01..2025-01-01`, Color max 15,
  Size max 5; `ProductId`, `ModifiedDate`, `Rowguid` are read-only/server-generated; `IsActive` is a calculated
  client field based on `SellEndDate` (declared in metadata; not shown in the dialog).
- Server validation (`ProductValidator`): a Name starting with `"Ugly"` is rejected; `Weight > 20000` is rejected;
  `SellEndDate` before `SellStartDate` is rejected; `SellStartDate` after today is rejected; a `ProductNumber`
  starting with `"00"` is rejected; on update, the previous `ModifiedDate` must be older than the new one.
  Validation failures come back as per-field errors and keep the local changes.
- The `Product` DbSet is the reference example of an **`Expando`-typed** set: the server handler converts EF
  `Product` rows to `Expando` dictionaries (`ProductDM.ReadProduct`) and copies generated keys/timestamps back in
  `AfterExecuteChangeSet`.
- Product changes are audited (`isTrackChanges="True"` in metadata): `RIAppDemoServiceEF.OnTrackChange` logs the
  user and a diffgram to `ILogger`.

### 3.2 Customers (`/db/customers`)

- AdventureWorksLT has **440 customers** by default. The page is a master-detail split below the full-width page
  header and toolbar: the **Customers** panel on the left and the **Sales orders** panel on the right (stacked
  vertically below `1024px`).
- The left customer grid is backed by `DataView<Customer>` and shows exactly **2 data columns + Actions**: **Name**
  (computed `CustomerName.Name`, with a muted `#id`, status tag `New`/`Edited`/`Deleted` and validation error
  icon/tooltip inline) and **Company** (`CompanyName`), plus **Edit**/**Delete** action buttons. Name and Company
  headers are server-sortable; search/paging/guards/dialog editing are unchanged. With focus on a customer row,
  `ArrowUp`/`ArrowDown` select the previous/next row, scroll it into view and refresh the sales-order grid; rapid
  keyboard scrolling coalesces sales-header loading through the 300 ms debounce (only the first selection of a burst
  clears the sales/detail view, subsequent rows just reset the timer) so scrolling stays smooth. The grid keydown/keyup
  listeners run as native capture handlers outside Angular's zone: auto-repeat keydowns move focus/scroll and show the
  focus highlight without a full change-detection pass, committing the final selection on keyup/focusout (single presses
  still select immediately); this also avoids PrimeNG `pSelectableRow`'s duplicate arrow-key focus handling.
- Below the customer grid in the left panel, the selected-customer details card shows the `CustomerName` breakdown,
  addresses, style, modified date and edit/delete actions.
- The right **Sales orders** panel is a read-only grid backed by `ChildDataView<SalesOrderHeader>` (association
  `SalesOrderHeader_Customer`, `parentItem = selectedCustomer`) with columns Sales order (`SalesOrderNumber`),
  Order date, Due date, Status tag (`1` In process, `2` Approved, `3` Backordered, `4` Rejected, `5` Shipped) and
  Total due, ordered `OrderDate DESC` then `SalesOrderId DESC`. Selecting a customer schedules loading its headers
  through the jriapp-lib `Debounce` with a 300 ms delay (rapid selection changes while scrolling coalesce to the latest
  customer; clearing the selection cancels any pending load) and queries the backend with the existing
  `ReadSalesOrderHeader` query filtered by `CustomerId Equals`; selecting a customer with
  no orders shows **No sales orders for this customer.** (e.g. customer 294), no selection shows **Select a
  customer to see sales orders.**, and the panel shows a loading overlay while the load is pending/in flight. Customer 466
  has one order (`SO71946`); the AdventureWorksLT baseline is **32 sales-order headers** across 32 customers and
  **542 `SalesOrderDetail` rows**. New,
  deleted or detached customers clear the detail grid without sending a request; Refresh reloads both the current
  customer page and the selected customer's orders.
- Each sales-order row has an **expander column** (first column) with an icon button (`pi-chevron-right` collapsed /
  `pi-chevron-down` expanded, `pRowToggler`, `aria-expanded`, Expand/Collapse order details tooltip). Expanding loads
  the order's line items via `ReadSalesOrderDetail` filtered by `SalesOrderId Equals` and shows them in a nested
  read-only subgrid inside the expanded row: **Product ID**, **Qty**, **Unit price**, **Discount** (percent), **Line
  total**, sorted by `SalesOrderDetailId ASC`. Details are projected through a cached per-order
  `ChildDataView<SalesOrderDetail>` (`SalesOrderDetail_SalesOrder`); `rowExpandMode="multiple"` allows several orders
  open, collapse/re-expand reuses cached rows, Refresh/customer change resets expansion and detail cache, and stale
  responses are ignored. The nested table scrolls within `320px`; loading shows a spinner/`Loading order details...`,
  errors show `Could not load order details.`, and an empty order shows `No details for this order.`. Customer 24's
  order `SO71783` has 43 details; customer 466's `SO71946` has 1; customer 294 has no orders.
- `CustomerName` is an EF **owned complex property** with nested `Contact`. `CustomerName.Name` is a client-side
  calculated field: `CustomerService` registers it after initialization with
  `dbSet.defineCustomerName_NameField(item => formatCustomerName(item))`. Never filter or sort the server by
  `CustomerName.Name`; sort by `CustomerName.LastName` / `CustomerName.FirstName` instead.
- Server-side search supports Last name, First name, Company, Email and Phone (nested paths such as
  `CustomerName.Contact.Phone` work in `where` and `orderBy`). Search uses `Contains` with a 300 ms debounce.
- `ReadCustomer(includeNav=true)` returns `AddressCount` plus `CustomerAddress` and `Address` sub-results; the
  workspace uses these for the selected-customer details panel (including the `CustomerName` breakdown and a
  collapsible JSON/validation-path inspector).
- The editor dialog groups `CustomerName` (`FirstName` required, `MiddleName`, `LastName` required) and nested
  `Contact` (`EmailAddress`, `Phone`), plus `CompanyName`, `SalesPerson`, `Title`, `Suffix` and the `NameStyle`
  toggle. Inputs bind dotted paths such as `bind="CustomerName.Contact.Phone"` and a live preview shows the
  computed `CustomerName.Name`.
- Hidden fields: `CustomerId`, `ModifiedDate`, `Rowguid`, `PasswordHash`, `PasswordSalt` and `AddressCount` are
  not editable. Because `PasswordHash`/`PasswordSalt` are non-nullable, `CustomerService.newCustomer()` fills
  client placeholders (`setNewCustomerDefaults`) so client `endEdit()` passes; `CustomerDM.Insert` overwrites them
  with generated values and PostgreSQL generates the key, `ModifiedDate` and `Rowguid`.
- Validation: required/max-length checks come from metadata (names/email max 50, phone max 25, company max 128,
  title max 8, suffix max 10, sales person max 256). `CustomerValidator` rejects a `Phone` starting with `"000"`
  with field path `CustomerName.Contact.Phone`, and checks `Original.ModifiedDate` on updates.
  `CustomerDM.Update` uses `entry.SetOriginalValues(orig)` (from `RIAPP.DataService.EFCore`) so owned
  `CustomerName`/`Contact` values are persisted.
- The dialog footer has **Refresh**, **Delete**, **Cancel**, **Save**; **Delete** on an existing customer asks for
  confirmation and marks it `Deleted` until Submit.
- **Baseline is 440 customers** — delete any test customer you create before finishing manual verification.

### 3.3 Dynamic metadata demo (`/db/dynamic`)

This workspace demonstrates metadata built at runtime on the server and entities generated at runtime on the
client, with **no generated TypeScript classes** for its service.

- There are two `Expando`-typed sets built from runtime metadata:
  - parent **`DynamicItem`**: fixed system fields `Id`, `ModifiedDate` plus fields `Name`, `Quantity`, `Price`,
    `Active`, `LaunchDate`, and 8 seeded rows. Calculated field **`StockValue`** (`Decimal`, `Calculated`,
    `dependentOn="Quantity,Price"`) is `Quantity * Price`; the backend omits `StockValue` from parent metadata while
    either `Quantity` or `Price` is removed from the schema.
  - child **`DynamicItemDetail`**: fixed `Id`, `ModifiedDate` plus `ItemId`, `Description`, `Quantity`, `UnitPrice`,
    and 10 seeded rows (parents `Delta Module` / Id 4 and `Eta Relay` / Id 7 intentionally have none). Calculated
    field **`LineTotal`** (`Decimal`, `Calculated`, `dependentOn="Quantity,UnitPrice"`) is `Quantity * UnitPrice`.
  - association **`DynamicItemDetail_DynamicItem`** links `DynamicItem.Id` -> `DynamicItemDetail.ItemId`
    (`childToParentName="Item"`, `parentToChildrenName="Details"`, `onDeleteAction="Cascade"`); the framework adds the
    `Details` / `Item` navigation fields automatically.
- The table columns, cell formatting and editor controls are generated from `dbSet.getFieldInfos()` (metadata).
  Calculated and navigation fields are read-only/non-editable/non-searchable and are not server-sortable; the master
  grid shows `StockValue` and a **Details** column with the count of loaded child rows from `DynamicItem.Details`.
  Search uses a selectable string field (default `Name`), scalar columns are server-sortable, and paging uses the same
  query-reuse pattern as Customers.
- Every parent row has a first **expander** column with an icon button (`pRowToggler`, chevron-right/chevron-down,
  `aria-expanded`, tooltip; multiple expansion enabled). Expanding loads that item's details via
  `ReadDynamicItemDetails` filtered by `ItemId Equals`, sorted `Id ASC`, with paging disabled and appends them to the
  shared detail DbSet (`isClearPrevData=false`); a cached per-parent `ChildDataView` projects only that item's rows.
  The expanded row shows a nested read-only subgrid: **Description**, **Qty**, **Unit price**, **Line total**, and
  **Item** (the parent name resolved through the child `Item` navigation field), with `Loading details...`,
  `No details for this item.` and `Could not load details.` states (`320px` bounded scroll, no paginator). Collapse/
  re-expand reuses the cached rows without a request; Refresh, parent page/search/sort, Reject, Submit and schema
  changes reset expansion and detail cache. New/unsaved/deleted rows cannot expand. `ResetSchema` restores both
  seeded tables; schema add/remove applies to the parent `DynamicItem` scalar schema only (detail schema is fixed).
- **New record / Edit record** opens a dialog whose controls depend on `dataType`: text for `String`, number for
  `Integer`/`Decimal`, toggle switch for `Bool`, native date/datetime-local inputs for `Date`/`DateTime`. It has
  Refresh, Delete, Cancel, Save and shows field errors from client and server validation.
- **Schema** opens the schema editor: current fields with flags, **Add field** (Name, Type, Nullable, Max length,
  Range, Regex), **Remove** for user fields, **Reset schema**. Applying a schema change:
  1. asks to discard unsaved record changes if any exist;
  2. invokes `AddField` / `RemoveField` / `ResetSchema` on `/api/dynamic/invoke/`;
  3. the server mutates the schema, invalidates the metadata cache (`MetadataHelper.ClearMetadataCache`), and
     returns the user fields;
  4. `DynamicService.reinitialize()` disposes the old `DbContext`, creates a fresh one, fetches new metadata (both
     sets, association and calculated getters re-registered), clears detail state and reloads page 0. New columns and
     controls appear without code changes.
- Adding a non-nullable field backfills existing rows with type defaults (`""`, `0`, `false`, today). Removing a
  field removes its key from stored rows. Supported types: `String`, `Integer`, `Decimal`, `Bool`, `Date`,
  `DateTime`. Schema names must match `^[A-Za-z][A-Za-z0-9_]*$`, must be unique (case-insensitive) and cannot be
  `Id` or `ModifiedDate` (nor clash with metadata-generated `Details`/`StockValue`/etc.).
- Server validation (`DynamicItemValidator`, shared by both sets): required strings must not be blank/whitespace, and
  numeric fields must not be negative. Invalid batches are rejected and stored rows are left unchanged. Child detail
  rows can be queried/inserted/updated/deleted/refreshed through the API (`ReadDynamicItemDetails`, `DynamicItemDetailDM`);
  the subgrid itself is read-only.
- The **Runtime metadata** card has a **Show metadata JSON** toggle that displays the metadata the client received
  (including both DbSets, the association, navigation fields and calculated fields).
- Data is persisted to `Application/App_Data/dynamic-demo.json` (gitignored). A legacy parent-only JSON file is loaded
  preserving the parent schema/rows and has the seeded detail table added automatically. Delete the file or use
  **Reset schema** to restore both seeded schemas and rows.
- Limitations: calculated fields are built-in (`StockValue`, `LineTotal`), not user-authored formulas; navigation
  provides only the two sets; the detail schema is fixed; nested/complex fields and schema rename/reorder/type-change
  remain unsupported. `Details` count reflects rows loaded in the detail DbSet, not a server aggregate.

### 3.4 Read-only Product Categories and Product Models (`/db/product-categories`, `/db/product-models`)

`ReadOnlyEntityComponent` loads `ProductCategory` or `ProductModel` and displays them in a PrimeNG table. On init
it awaits `AdwService.loadStaticData()` (which calls `GET /api/demo/static`; the endpoint runs `ReadProductModel`
and `ReadProductCategory` server-side and returns both query responses, filled into the DbSets with
`fillData(...)`), then runs the generated `createReadProductModelQuery()` / `createReadProductCategoryQuery()` and
loads the selected set. Editing is not offered in the UI.

### 3.5 Folder tree (`/tree`)

- Read-only PrimeNG tree backed by `FolderService` (`/api/folders`). `FolderBrowserService` exposes one
  non-paged `FileSystemObject` DbSet (`Key`, `ParentKey`, `Name`, `Level`, `HasSubDirs`, `IsFolder`, calculated
  `fullPath`, calculated `ExtraProps`) and a self-association `ChildToParent` (`Key` → `ParentKey`).
- Queries: `ReadRoot(includeFiles, infoType)`, `ReadChildren(parentKey, level, path, includeFiles, infoType)` and
  `ReadAll(includeFiles, infoType)`. `infoType` is `"BASE_ROOT"` in the demo (`ExProps.infoType`); the server also
  understands `"CONFIG_ROOT"` (`PathService.ConfigFolder`, `AppSettings:FOLDER_BROWSER_PATH`).
- The tree toolbar has a filter for loaded nodes, a **Show files** toggle, **Refresh**, **Expand all** and
  **Collapse all**. Expanding a branch loads children lazily (`ReadChildren`) unless the full tree was loaded with
  `ReadAll` (Expand all); collapsed children stay cached.
- Each query response generates fresh GUID `Key` values, so keys are not stable across reloads; the tree rebuilds
  from the response. The details panel shows the selected item and a breadcrumb full path.
- It is read-only: `FolderBrowserService.ExecuteChangeSet` and `DeleteFileSystemObject` throw
  `NotImplementedException`. `ExProps` is kept for `folderDB.ts`/`FolderBrowser.xml` compatibility; the tree uses
  its own `FolderNodeData`/`TreeNode` mapping (`services/folder.service.ts`).

### 3.6 About (`/about`)

A static description page with a link back to `/db`.

---

## 4. Client-side development

### 4.1 What `jriapp-lib` provides (and what it does not)

`jriapp-lib` is built from `projects/jriapp-lib/src/public-api.ts` and exports:

- **Shared (`jriapp_shared`)**: `BaseObject` (events, disposal, error handling), `Utils`, `Debounce`, `WaitQueue`,
  `Lazy`, `BaseCollection`, `CollectionItem`, `ItemAspect`, `BaseList`, `BaseDictionary`, `ListItem`,
  `ValidationError`, collection interfaces (`ICollectionItem`, `IItemAspect`, `IFieldInfo`, …), and the binding
  classes (`Binding`, `getBindingOptions`, `TBindingInfo`). Field validation rules (required, type, max length,
  range, regex) are applied internally by the entity/collection aspects; the validation helper module itself is
  not part of the public export surface.
- **Data (`jriapp_db`)**: `DbContext`, `DbSet`, `DbSets`, `DataQuery`, `DataView`, `ChildDataView`, `Association`,
  `Entity`, `EntityAspect`, complex property base classes (`BaseComplexProperty`, `RootComplexProperty`,
  `ChildComplexProperty`), errors (`DataOperationError`, `AccessDeniedError`, `ConcurrencyError`,
  `SvcValidationError`, `SvcUserFriendlyError`, `SubmitError`), and metadata/wire interfaces (`IMetadata`,
  `IDbSetInfo`, `IQueryResult`, `IRowInfo`, …).
- **Language**: `lang.ts` contains the framework error/message strings; `lib/jriapp_ru.ts` exists in the library
  source but is **not exported** from `public-api.ts` and is not loaded by the demo app. There is no active
  localization UI/setup in this repository.

The legacy `jriapp_ui` bundle and its controls are **not** part of this codebase. Use Angular components and
PrimeNG (19.1) for the UI.

### 4.2 Generated client code

Generated files live in `ClientApp/projects/client-app/src/db/`:

- `adwDB.ts` — generated from `GET /api/demo/ts` for `RIAppDemoServiceEF`.
- `folderDB.ts` — generated from `GET /api/folders/ts` for `FolderBrowserService`.

Do not hand-edit them. Each generated file contains:

- `ISvcMethods` — typed `[Invoke]` service methods, e.g.
  `TestInvoke: (args: { param1: number[]; param2: string }) => Promise<string>`.
- Interfaces/enums for client model types (`IAddressInfo2`, `IKeyVal`, `IDEMOCLS`, `ITestLookUpProduct`,
  `TestEnum`, `TestEnum2`, `IClientTestModel`, `IRadioVal`, `IHistoryItem`) and list/dictionary classes
  (`TestList`, `KeyValDictionary`, `RadioValDictionary`, `HistoryList`, …).
- Complex property classes, e.g. `Customer_CustomerName` (`RootComplexProperty`) and `Customer_Contact1`
  (`ChildComplexProperty`), exposing nested getters/setters and calculated fields.
- Entity classes extending `RIAPP.Entity` with field getters/setters (`_aspect._getFieldVal` /
  `_setFieldVal`), calculated getters (`_getCalcFieldVal`), and navigation getters/setters (`_getNavFieldVal` /
  `_setNavFieldVal`). Read-only fields have no setter.
- Per-set classes extending `RIAPP.DbSet<T>` with `findEntity(...)` (`findByPK`), `createRead<Query>Query(args?)`
  factory methods for each query, and `define<Field>Field(getFunc)` helpers for calculated fields.
- `IAssocs` with `get<AssociationName>(): Association` accessors.
- `DbSets extends RIAPP.DbSets` registering every set and exposing typed getters
  (`dbSets.Product`, `dbSets.Customer`, …).
- `DbContext extends RIAPP.DbContext<ISvcMethods, IAssocs, DbSets>` overriding `_provideDbSets()`.

The generated generic parameter order is `<TMethods, TAssoc, TDbSets>`. The framework `DbContext` is an
**abstract** class; for a service without generated code, declare a minimal concrete subclass:

```ts
import { DbContext } from 'jriapp-lib';

class DynamicDbContext extends DbContext {
  // The base _provideDbSets() returns a default untyped DbSets registry.
}

const ctx = new DynamicDbContext();
await ctx.initialize({ serviceUrl: '/api/dynamic', http });
const dbSet = ctx.dbSets.getDbSet('DynamicItem');
```

A concrete context can only be initialized **once**. To reload metadata (for example after a schema change),
dispose the old context and initialize a fresh one — see `DynamicService.reinitialize()` in
`services/dynamic.service.ts`.

### 4.3 Initializing a context and wiring events

```ts
import { HttpClient } from '@angular/common/http';
import { DbContext } from 'jriapp-lib';

const ctx = new MyDbContext(); // generated adwDB.DbContext or a custom concrete subclass
await ctx.initialize({ serviceUrl: '/api/demo', http: this.http });
```

`initialize` fetches `GET <serviceUrl>/metadata/`, creates the DbSets/associations and attaches `[Invoke]`
methods to `ctx.serviceMethods`. The demo app uses one context per workspace so edits in one tab do not affect
another:

- `AdwService` → generated `adwDB.DbContext` over `/api/demo`
- `CustomerService` → generated `adwDB.DbContext` over `/api/demo`
- `DynamicService` → raw `DynamicDbContext` over `/api/dynamic`
- `FolderService` → generated `folderDB.DbContext` over `/api/folders`

Common `DbContext` members:

| Member | Description |
|---|---|
| `dbSets` | Registry of sets (`dbSets.Product` on generated contexts; `getDbSet(name)` / `findDbSet(name)` on any context). Sets are created lazily on first access. |
| `associations` | `IAssocs` on generated contexts; `getAssociation(name)` on any context. |
| `serviceMethods` | Invokable methods discovered from metadata (`ctx.serviceMethods.TestInvoke({...})`). |
| `metadata` | Client metadata received from the server (`IMetadata`). |
| `isHasChanges`, `isSubmiting`, `isBusy`, `requestCount` | Context state; `isHasChanges` reflects pending edits across all sets. |
| `submitChanges()` | Queues one save of all pending changes; returns a promise that resolves on success and rejects on cancellation. Failures are reported through the submit-error event. |
| `rejectChanges()` | Reverts pending edits in every set and raises the `rejected_changes` event. |
| `acceptChanges()` | Accepts pending edits locally in every set without calling the server. |
| `abortRequests(reason?, operType?)` | Aborts tracked HTTP requests (`"None"`/omitted = all operations; or `"Query"`, `"Submit"`, `"Invoke"`, `"Refresh"`, `"Init"`). The server may still complete an aborted save. |
| `dispose()` | Cancels requests, releases sets/associations and clears queued work. |

Events and property notifications (pass a namespace so you can remove all subscriptions with `offNS`):

```ts
const ns = 'products';

ctx.addOnError(args => {
  // args: { error, source, isHandled }
  this.toastError(args.error);
});

ctx.addOnSubmitError(args => {
  // Set isHandled to suppress the default error propagation; validation errors are on
  // SubmitError.notValidated / args.error.
  args.isHandled = true;
  this.toastError(args.error);
});

ctx.addOnSubmitted(() => this.toastSuccess('Changes were saved.'));
ctx.addOnSubmitting(args => {
  // args: { isCancelled, context }; set args.isCancelled = true to stop the queued save.
});
ctx.addOnRejectChanges(() => { /* ... */ });
ctx.addOnDbSetCreating(args => {
  // args: { name, options, dbSet } — set args.dbSet to supply a custom DbSet instance.
});

ctx.objEvents.onProp('isHasChanges', () => this.updateChangeCount(), ns);
ctx.objEvents.onProp('isSubmiting', () => { /* ... */ }, ns);

// cleanup
ctx.objEvents.offNS(ns);
ctx.offOnError(ns);
ctx.offOnSubmitError(ns);
ctx.offOnSubmitted(ns);
```

Server error names are mapped to client error classes by `DbContext`: `AccessDeniedException` →
`AccessDeniedError`, `ConcurrencyException` → `ConcurrencyError`, `ValidationException` → `SvcValidationError`,
`NsmUserFriendlyException` → `SvcUserFriendlyError`, `DomainServiceException` and others →
`DataOperationError`/`SubmitError`. All extend `DataOperationError` with `operationName` and `origError`.

### 4.4 DbSet, entities and edit lifecycle

`DbSet<T>` extends `BaseCollection<T>` and adds service-backed querying and change tracking.

Useful members:

| Member | Description |
|---|---|
| `items`, `count`, `currentItem`, `currentPos`, `totalCount` | Collection state. `totalCount` is the server total across pages. |
| `pageSize`, `pageIndex`, `pageCount`, `isPagingEnabled` | Paging state. Prefer `DataQuery` for server paging (see the paging gotcha in 4.5). |
| `isLoading`, `isBusy`, `isEditing`, `isHasChanges` | Set state. |
| `errors` | `Errors<T>`: `getErrors(item)`, `hasErrors(item)`, `getItemsWithErrors()`, `removeAllErrors(item)`, `removeError(item, fieldName)`. Error maps are keyed by field path (nested paths like `CustomerName.Contact.Phone`; `*` is an item-level error). |
| `permissions` | `{ canAddRow, canEditRow, canDeleteRow, canRefreshRow }`; `canRefreshRow` is initialized to `true` by the framework. The demo does not fetch `/permissions` automatically. |
| `getFieldInfos()`, `getFieldInfo(name)`, `getFieldMap()`, `getFieldNames()` | Metadata for the set; `getFieldInfos()` returns the top-level field definitions with nested fields under each field's `nested` array. |
| `createQuery(queryName)` | Creates a `DataQuery<T>` for any registered query. Generated sets also provide `createRead<Query>Query(args?)`. |
| `addNew()` | Creates and attaches a new item, selects it and starts editing it. |
| `findByPK(...keyValues)` / generated `findEntity(...)` | Finds a loaded item by primary key values. |
| `defineCalculatedField(fullName, getFunc)` / generated `define<Field>Field(getFunc)` | Registers the client implementation of a `Calculated` field. Must be called after `initialize` and before reading the field. |
| `fillData({ columns, rows })`, `fillItems(object[], isAppend?)` | Fills the set from a preloaded query response or plain objects (used for reference data). |
| `refreshData({ columns, rows })` | Applies refreshed values to already loaded items by key. |
| `deleteOnSubmit(item)`, `acceptChanges()`, `rejectChanges()`, `clear()` | Set-level operations. |
| `isSubmitOnDelete` | When true, deleting an item submits immediately instead of waiting for the next save. |
| `isUpdating` | Set to true to suppress implicit `beginEdit` events while bulk-changing items. |

Events: `addOnLoaded` (`{ vals }` — values of rows fetched from the server, not cache-only pages),
`addOnFill`, `addOnCollChanged`, `addOnStatusChanged`, `addOnErrorsChanged`, `addOnItemDeleting` (cancelable),
`addOnItemAdding` (cancelable), `addOnItemAdded`, `addOnBeginEdit`, `addOnEndEdit`, `addOnValidateField`,
`addOnValidateItem`, `addOnCommitChanges`, `addOnCurrentChanged`, `addOnTotalCountChanged`, and property
notifications via `dbSet.objEvents.onProp('isLoading' | 'isHasChanges' | ...)`.

Each item has `_key` (temporary `clkey_N` for new rows, server key after save) and `_aspect` (`EntityAspect`).
Entity status is `None`, `Added`, `Updated` or `Deleted`; the edit flags are `isEditing`, `isNew`, `isEdited`,
`isDeleted`, `isDetached`, `isHasChanges`, `isCanSubmit`.

Lifecycle rules:

- Writing a field while not editing calls `beginEdit()` implicitly. `endEdit()` validates all fields and returns
  `false` while errors exist; `cancelEdit()` restores the values captured at `beginEdit()` and clears errors.
- Client validation runs when a field is assigned and when `endEdit()` is called. `_setFieldVal` records the error
  in `dbSet.errors` and throws `ValidationError`; `BindDirective` catches it and shows it on the Angular control.
- `deleteItem()` / `deleteOnSubmit()`: an `Added` item is removed immediately; a persisted item changes to
  `Deleted` and is removed on Submit. A `cancelEdit()` on a new item returns it to its initial state; use
  `deleteItem()` to discard a never-saved new item (the demo dialogs do `cancelEdit()` then `deleteItem()` when
  `isNew` and not detached).
- `item._aspect.refresh()` reloads the row from `/refresh/` and merges refreshed values (see section 5.7).
- `dbSet.acceptChanges()` / `rejectChanges()` (and the context-level versions) accept or revert all pending edits.
- Pending change count: the demo services use `dbSet._getInternal().getChanges().length` (an internal helper) to
  show "Submit changes (N)"; `dbContext.isHasChanges` gives a simple boolean.

Example: create, edit, cancel, delete and submit with a generated set:

```ts
import { Product, DbContext } from '../db/adwDB';

const ctx = new DbContext();
await ctx.initialize({ serviceUrl: '/api/demo', http: this.http });
const products = ctx.dbSets.Product;

// create
const product = products.addNew() as Product;
product.ListPrice = 0;
product.StandardCost = 0;
product.SellStartDate = new Date(2000, 0, 1);
product.Name = 'Demo product';
product.ProductNumber = 'DEMO-1';
if (!product._aspect.endEdit()) {
  const errs = products.errors.getErrors(product as any); // keyed by field name
  // keep the editor open and show errs
}
await ctx.submitChanges(); // new server key/values are applied to the item

// edit
const existing = products.findEntity(1);
if (existing) {
  existing.Name = 'Renamed';
  existing._aspect.endEdit();
  await ctx.submitChanges();

  // cancel local edit
  existing._aspect.cancelEdit();

  // pending delete
  existing._aspect.deleteItem(); // status Deleted
  await ctx.submitChanges();     // sends ChangeType.Deleted
}

// or discard all local changes
ctx.rejectChanges();
```

Bulk edits without edit events:

```ts
products.isUpdating = true;
try {
  for (const p of products.items) {
    p.Color = 'Red';
  }
} finally {
  products.isUpdating = false;
}
```

#### Field kinds in metadata

| `fieldType` | Meaning |
|---|---|
| `None` | Ordinary stored scalar field (`String`, `Integer`, `Decimal`, `Float`, `Bool`, `DateTime`, `Date`, `Time`, `Guid`, `Binary`, `None` for complex/object). |
| `Calculated` | Client-computed read-only field; `dependentOn` lists fields whose changes notify it. Register the getter with the generated `define...Field` method or `defineCalculatedField`. Example: `CustomerName.Name` (depends on First/Middle/Last name). |
| `ClientOnly` | Local-only field, not sent to or received from the server. |
| `ServerCalculated` | Value supplied by the server; client edits are ignored. Example: `Customer.AddressCount`. |
| `RowTimeStamp` | Concurrency token (`Rowguid` on Product/Customer) used for optimistic concurrency. |
| `Object` | Complex property with `nested` child fields (see below). |
| `Navigation` | Added implicitly by associations; not declared manually in fields. |

#### Complex properties

Generated complex property classes expose nested fields through dotted paths:

```ts
const customer = ctx.dbSets.Customer.findEntity(294)!;
const fullName = [
  customer.CustomerName.FirstName,
  customer.CustomerName.MiddleName,
  customer.CustomerName.LastName
].filter(Boolean).join(' ');
customer.CustomerName.Contact.Phone = '555-0199';
customer.CustomerName.Contact.EmailAddress = 'ada@example.com';
const ok = customer._aspect.endEdit(); // validates nested fields too
const errors = ctx.dbSets.Customer.errors.getErrors(customer as any);
// errors keys are full paths: 'CustomerName.Contact.Phone', 'CustomerName.FirstName', ...
```

Calculated field registration:

```ts
import { Customer, DbContext } from '../db/adwDB';

function formatCustomerName(item: Customer): string {
  return [item.CustomerName.FirstName, item.CustomerName.MiddleName, item.CustomerName.LastName]
    .map(part => (part ?? '').trim())
    .filter(part => part.length > 0)
    .join(' ');
}

const ctx = new DbContext();
await ctx.initialize({ serviceUrl: '/api/demo', http });
ctx.dbSets.Customer.defineCustomerName_NameField(item => formatCustomerName(item));
// or: ctx.dbSets.Customer.defineCalculatedField('CustomerName.Name', item => formatCustomerName(item));
```

In an untyped context (dynamic sets), `fieldType: "Object"` fields are exposed as dynamic complex-property
groups (`RootComplexProperty`/`ChildComplexProperty`) created by `dynamicGroupGetter`.

#### Associations and navigation

Associations are defined in metadata (`parentDbSetName`, `childDbSetName`, `childToParentName`,
`parentToChildrenName`, `fieldRels` with parent/child field pairs, `onDeleteAction`). The generated entity
classes get navigation getters/setters for the names in the association:

```ts
const product = ctx.dbSets.Product.findEntity(879)!;
const category = product.ProductCategory;     // parent navigation
const details = product.SalesOrderDetail;     // child navigation (loaded rows only)
```

Navigation fields only return items that are currently loaded in the corresponding DbSet (otherwise `null`/empty).
You can also use the association directly:

```ts
const assoc = ctx.associations.getCustomerAddress_Customer();
const addresses = assoc.getChildItems(customer);   // CustomerAddress items for this customer
const parent = assoc.getParentItem(address);       // Customer item, or null if not loaded
```

To load related rows, add a query parameter (e.g. `includeNav: true` in `ReadCustomer`) that returns `SubResult`s
with the related rows — the DbContext applies sub-results to their sets automatically:

```csharp
// server handler (simplified from CustomerDM.ReadCustomer)
SubResult sub = new() { dbSetName = "CustomerAddress", result = customerAddresses };
queryResult.subResults.Add(sub);
```

`ChildDataView` filters a child set by a parent item through the association:

```ts
import { ChildDataView } from 'jriapp-lib';
import { CustomerAddress } from '../db/adwDB';

const customer = ctx.dbSets.Customer.findEntity(294)!;
const view = new ChildDataView<CustomerAddress>({
  association: ctx.associations.getCustomerAddress_Customer(),
  fn_sort: (a, b) => a.AddressId - b.AddressId
});
view.parentItem = customer;            // refreshes the view for this parent (debounced ~350 ms by default)
const rows = view.items;               // only this customer's addresses
```

The Customers workspace uses this pattern for the read-only sales-order grid: `CustomerService` creates a
`ChildDataView<SalesOrderHeader>` over `getSalesOrderHeader_Customer()` (`refreshTimeout: 0`, explicit initial
refresh) and assigns `parentItem` to the selected customer while loading `ReadSalesOrderHeader` filtered by
`CustomerId`. The left customer grid uses a plain `DataView<Customer>` over the `Customer` DbSet (the root set has
no parent association); both views are bound to `p-table[dbset]` like the DbSets. Expanding a sales-order row creates
a cached `ChildDataView<SalesOrderDetail>` over `getSalesOrderDetail_SalesOrder()` with `parentItem = header` and
loads `ReadSalesOrderDetail` filtered by `SalesOrderId` (appending rows with `isClearPrevData=false` so several
expanded orders coexist); `clearSalesOrderDetails()` disposes the views and clears the `SalesOrderDetail` DbSet on
customer change/Refresh.

When inserting a parent and child in one save, assign the parent to the child's child-to-parent navigation
property (`child.Parent = parent`) instead of relying on a server-generated key; the server fixes the foreign key
during the same change set (see `ChangeSetGraph` ordering in section 5.5).

### 4.5 Loading data with `DataQuery`

Create a query from the generated helper (`createRead<Query>Query(args?)`) or `dbSet.createQuery(queryName)`.
Configure it before calling `load()`:

```ts
const query = ctx.dbSets.Customer.createReadCustomerQuery({ includeNav: true });
query.isClearPrevData = true;   // replace previous rows and cancel superseded loads (default true)
query.isPagingEnabled = true;   // send pageIndex/pageSize to the server (defaults to set paging setting)
query.loadPageCount = 1;        // number of consecutive pages to request at once
query.pageSize = 50;
query.pageIndex = 0;
query.isIncludeTotalCount = true;

query.where('CustomerName.LastName', 'Contains', 'Ab');
query.where('CustomerName.Contact.Phone', 'StartsWith', '555');
query.where('CustomerId', 'Equals', [294, 295]);            // several values = IN (...)
query.where('CompanyName', 'NotEq', null);                 // nullable comparisons
query.where('ModifiedDate', 'Between', [fromDate, toDate]); // inclusive bounds

query.orderBy('CustomerName.LastName', 'ASC').thenBy('CustomerName.FirstName', 'ASC');

const res = await query.load();
// res.items: items loaded into the set for the current page
// res.fetchedItems: rows fetched from the server (null when served from cache)
// res.newItems, res.reason, res.outOfBandData (extraInfo from the server)
```

Filter operators: `Equals`, `NotEq`, `Between` (exactly 2 values), `StartsWith`, `EndsWith`, `Contains`
(String fields, one value), `Gt`, `GtEq`, `Lt`, `LtEq` (one value). Values are converted using the field's
metadata type, so pass JS values (`Date`, numbers, booleans, strings, `null`). `where` and `and` add conditions
combined with AND; call `clearFilter()`, `clearSort()` or `clearParams()` to start over. Unknown field names
throw before the request is sent.

Server parameters use the same names as the C# method arguments:

```ts
const q = ctx.dbSets.Product.createReadProductQuery({ param1: [0], param2: 'test' });
// or raw: ctx.dbSets.Product.createQuery('ReadProduct').params = { param1: [0], param2: 'test' };
```

#### Paging, prefetching and caching

- `pageIndex` is zero-based; the server treats a negative `pageIndex` as "no paging" (or disables paging via
  `enablePaging=false` metadata).
- `loadPageCount > 1` requests several consecutive pages in one HTTP call. Extra pages are stored in the query's
  internal `DataCache`; navigating to them with `query.pageIndex = n` serves them locally without a request.
  `isClearCacheOnEveryLoad` (default `true`) clears cached pages before each server load; set it to `false` to
  keep prefetched pages reusable. `loadPageCount = 1` clears the cache.
- `isForAppend = true` appends results to the set and restores the previous query afterwards.
- `isIncludeTotalCount` controls whether the server is asked for the filtered total count.

> **Paging gotcha (important):** `DbSet._beforeLoad` resets `query.pageIndex` to `0` when a **new** `DataQuery`
> instance is loaded into the set (`oldQuery !== query`). Setting `pageIndex` on a freshly created query and
> calling `load()` therefore requests page 0. Also avoid setting `dbSet.pageIndex` directly when edits are
> pending: the setter is debounced (400 ms) and page changes call `rejectChanges()`.
>
> The pattern used by `AdwService` (Products), `CustomerService` (Customers) and `DynamicService` (Dynamic) is to
> **reuse one `DataQuery` per criteria** and change `pageIndex` on that same instance:

```ts
private _query: DataQuery<Customer> | null = null;
private _queryKey = '';

private _getOrCreateQuery(pageSize: number): DataQuery<Customer> {
  const key = JSON.stringify({ sort: this._sort, searchTerm: this._searchTerm, searchField: this._searchField, pageSize });
  if (this._query && this._queryKey === key && !this._query.getIsStateDirty()) {
    return this._query;
  }
  const query = this.dbSet.createReadCustomerQuery({ includeNav: true });
  if (this._sort) {
    query.orderBy(this._sort.field, this._sort.order > 0 ? 'ASC' : 'DESC');
  } else {
    query.orderBy('CustomerName.LastName', 'ASC').thenBy('CustomerName.FirstName', 'ASC');
  }
  if (this._searchTerm) {
    query.where(this._searchField, 'Contains', this._searchTerm);
  }
  this._query = query;
  this._queryKey = key;
  return query;
}

load(pageIndex = 0, pageSize = this._pageSize): Promise<IQueryResult<Customer>> {
  const query = this._getOrCreateQuery(pageSize);
  query.isClearPrevData = true;
  query.isPagingEnabled = true;
  query.loadPageCount = 1;
  query.pageSize = pageSize;
  query.pageIndex = pageIndex;   // same query instance -> kept by _beforeLoad
  return query.load();
}
```

- Loading the same rows again keeps the existing item references and refreshes their values by primary key
  (it does not duplicate items in the DbSet).
- `DataQuery` exposes `filterInfo`, `sortInfo`, `params`, `isCacheValid`, `queryName`, `dbSetName`, and `dispose()`
  (aborts queued loads and clears cached pages). The set disposes the previous query when a new one replaces it.

#### Detail rows, child queries and caching

A common pattern is a master list where expanding one row lazily loads its child rows and shows them in a nested
read-only table. The child rows live in the shared child `DbSet`; one `ChildDataView` per parent projects only that
parent's slice. The Customers sales-order detail subgrid and the Dynamic demo's `DynamicItemDetail` subgrid both use
this pattern:

```ts
import { ChildDataView } from 'jriapp-lib';
import { DbContext, SalesOrderDetail, SalesOrderHeader } from '../db/adwDB';

interface LoadedDetail {
  view: ChildDataView<SalesOrderDetail>;
  request: Promise<void> | null;
  loaded: boolean;
}

const ctx = new DbContext();
await ctx.initialize({ serviceUrl: '/api/demo', http });

const detailState = new Map<number, LoadedDetail>();

function getDetailView(header: SalesOrderHeader): ChildDataView<SalesOrderDetail> {
  const id = header.SalesOrderId;
  let state = detailState.get(id);
  if (!state) {
    const view = new ChildDataView<SalesOrderDetail>({
      association: ctx.associations.getSalesOrderDetail_SalesOrder(),
      fn_sort: (a, b) => (a.SalesOrderDetailId ?? 0) - (b.SalesOrderDetailId ?? 0),
      refreshTimeout: 0,      // update immediately when rows arrive
      explicitRefresh: true   // do not refresh in the constructor before parentItem is set
    });
    view.parentItem = header;
    state = { view, request: null, loaded: false };
    detailState.set(id, state);
  }
  else if (state.view.parentItem !== header) {
    state.view.parentItem = header;
  }
  return state.view;
}

async function loadDetails(header: SalesOrderHeader): Promise<void> {
  const id = header.SalesOrderId;
  getDetailView(header);
  const state = detailState.get(id)!;
  if (state.loaded || state.request) {
    return state.request ?? Promise.resolve();
  }

  const query = ctx.dbSets.SalesOrderDetail.createReadSalesOrderDetailQuery();
  query.isClearPrevData = false;     // keep rows of other expanded parents in the shared DbSet
  query.isPagingEnabled = false;     // detail query is not paged
  query.isIncludeTotalCount = false; // avoid an unnecessary count
  query.pageIndex = -1;              // negative pageIndex = no paging
  query.where('SalesOrderId', 'Equals', id);
  query.orderBy('SalesOrderDetailId', 'ASC');

  state.request = query.load().then(() => {
    state.loaded = true;
    state.view.refreshSync();        // ChildDataView projects only this parent's rows
    state.request = null;
  }, err => {
    state.request = null;
    throw err;
  });
  await state.request;
}
```

Key points and caveats:

- `ChildDataView` is a **projection** over the child `DbSet`; it does not own or fetch rows. You must load the child
  rows into the child set (with a filtered query) and then call `refreshSync()` (or let the view refresh) so the
  view reflects them. `parentItem = header` tells the view which association key to match.
- Use `isClearPrevData = false` when multiple parents can be expanded at the same time; each detail query appends or
  merges its rows into the shared child `DbSet`. Use `isClearPrevData = true` when replacing the whole child set.
  Existing rows with the same primary key are merged by the framework rather than duplicated.
- Detail queries are not paged: set `isPagingEnabled = false`, `pageIndex = -1`, and
  `isIncludeTotalCount = false` (the server returns `totalCount: null`). The `DynamicItemDetail` DbSet also sets
  `enablePaging = false` in metadata.
- Cache the `ChildDataView` per parent id and the loaded/in-flight flags per parent. This makes collapse/re-expand
  instant (no extra request), coalesces rapid expand clicks into one request, and lets each view stay independent
  even while several parents are expanded. Clear the cache and the child `DbSet` when the parent page, selection, or
  search criteria change; increment a generation token in `clearDetails()` and ignore late responses from the old
  generation.
- For editable child rows, keep the same view over the child `DbSet`; `p-table[dbset]` works with either a `DbSet`
  or a `DataView`/`ChildDataView`.

#### Preloading reference data and local views

For small, static lookup sets, the demo returns both in one request and fills the DbSets directly:

```ts
// server: GET /api/demo/static -> StaticData { ProductModelData, ProductCategoryData }
const staticData = await loadFromStaticEndpoint();
ctx.dbSets.ProductModel.fillData(staticData.ProductModelData);
ctx.dbSets.ProductCategory.fillData(staticData.ProductCategoryData);
```

`fillData` expects a query response `{ columns, rows }`; `fillItems(object[], isAppend?)` accepts plain objects
(matched by field name) and works for lists/dictionaries too:

```ts
const months = new KeyValDictionary();
months.fillItems([{ key: 1, val: 'January' }, { key: 2, val: 'February' }], true);
```

`DataView<T>` wraps a collection to filter and sort it locally without changing the source:

```ts
import { DataView } from 'jriapp-lib';
import { ProductCategory } from '../db/adwDB';

let parentId: number | null = null;
const childCategories = new DataView<ProductCategory>({
  dataSource: ctx.dbSets.ProductCategory,
  fn_sort: (a, b) => a.ProductCategoryId - b.ProductCategoryId,
  fn_filter: item => item.ParentProductCategoryId !== null && item.ParentProductCategoryId === parentId
});

// After filling/changing the source or the filter variables, refresh the view:
childCategories.refreshSync();
const rows = childCategories.items;
```

`DataView` options: `dataSource` (required), `fn_filter`, `fn_sort`, `fn_itemsProvider`, `fn_sortHandler`,
`refreshTimeout` (debounce for automatic refreshes). `refresh()` is async; `refreshSync()` rebuilds immediately.
The view has its own `currentItem` and paging. Use `ChildDataView` (above) for parent/child associations.

### 4.6 Angular integration: directives and converters

The demo app provides two standalone directives (imported by `AppModule` and by components that use them):

- `[datasource]="item"` (`DataSourceDirective`) — exposes the source object to child bindings and notifies them
  when the source reference changes (`changes$`).
- `BindDirective` — two-way binding between an Angular `NgControl` (`formControlName`, `[formControl]` or
  `[(ngModel)]`) and a path on the binding source. Requires an Angular forms control (`NgControl`) on the same
  element.
  - **Explicit form:** bare `bind` + `bindPath="Field"` inherits the enclosing `[datasource]`; `[bind]="source"`
    + `bindPath="Field"` binds an explicit source object. If `bindPath` is omitted, the path falls back to the
    Angular control name.
  - **Legacy shorthand:** `bind="Field"` (without `bindPath`) is still supported and resolves the path against the
    enclosing `[datasource]`; existing dialog templates use this form.

```html
<form [formGroup]="productForm" [datasource]="item" (ngSubmit)="save()" novalidate>
  <input id="product-name" pInputText formControlName="Name" bind bindPath="Name" bindMode="TwoWay"
         maxlength="50" autocomplete="off" />

  <input id="product-price" pInputText formControlName="ListPrice" bind bindPath="ListPrice"
         bindMode="TwoWay" [converter]="decimalConverter" inputmode="decimal" />

  <input id="product-sell-start" type="date" class="p-inputtext" formControlName="SellStartDate"
         bind bindPath="SellStartDate" bindMode="TwoWay" [converter]="dateConverter" />
</form>
```

`bindMode` values: `OneTime`, `OneWay` (default), `TwoWay`, `BackWay`. For nested complex properties, use dotted
paths (`bindPath="CustomerName.FirstName"` / legacy `bind="CustomerName.FirstName"`,
`bindPath="CustomerName.Contact.Phone"`). Each input still needs its own unique `formControlName` because Angular
forms controls are per-field; `BindDirective` syncs that control with the entity path and forwards validation errors
to the control.

> `BindDirective` creates its `Binding` synchronously in `ngOnInit` (no `Utils.queue` deferral), so binding tests
> can assert immediately after `fixture.detectChanges()`. Both `BindDirective` and `DataSourceDirective` are
> standalone; import them in `imports` (for NgModule apps import them in `AppModule.imports`).

#### Converters

`ClientApp/src/logic/converter.ts` provides `IConverter` implementations:

| Converter | Use |
|---|---|
| `baseConverter` | Pass-through (null → null). |
| `dateConverter` | Date ↔ `YYYY-MM-DD` string for `<input type="date">`. |
| `dateTimeConverter` | Date ↔ custom date/time string; pass the format via `[converterParam]` (e.g. `'YYYY-MM-DD HH:mm'`). |
| `integerConverter`, `decimalConverter`, `floatConverter` | Number ↔ formatted string; `decimalConverter` uses 2 decimal places, `integerConverter` 0, `floatConverter` all precision. |
| `numberConverter` | Number converter; select the mode with `[converterParam]="NUM_CONV.Decimal"` (or `Integer`, `Float`, `SmallInt`). |

Custom converter example:

```ts
import { IConverter } from '../logic/converter';

export const trimConverter: IConverter = {
  convertToSource(val: any, _param: any): any {
    return typeof val === 'string' ? val.trim() : val;
  },
  convertToTarget(val: any, _param: any): any {
    return val ?? '';
  }
};
```

```html
<input pInputText formControlName="Name" bind bindPath="Name" bindMode="TwoWay" [converter]="trimConverter" />
```

The converters are used for text/number/date inputs; `BindDirective` converts in both directions. For
PrimeNG 19 selects and toggles, bind the Angular control normally (`formControlName`) plus `bind` as shown in the
Product and Customer dialogs (`p-select`, `p-toggleswitch`).

#### Binding PrimeNG tables to a DbSet

`TableJriapDirective` (`p-table[dbset]`) uses a signal input (`input.required({ alias: 'dbset' })`) and an `effect`
to react to `dbset` changes. It sets the table's `value` to `dbSet.items`, updates it on
`addOnCollChanged`, and exposes `errors$` / `getErrors(itemKey)` for row error display:

```html
<p-table #dt [dbset]="products" dataKey="ProductId" selectionMode="single"
         [(selection)]="selectedProduct" [customSort]="true" (sortFunction)="customSort($event)"
         [scrollable]="true" scrollHeight="480px">
  <ng-template pTemplate="header">
    <tr>
      <th pSortableColumn="Name">Name <p-sortIcon field="Name" /></th>
      <th>Status</th>
      <th>Actions</th>
    </tr>
  </ng-template>
  <ng-template pTemplate="body" let-product>
    <tr [class.row-invalid]="hasRowErrors(product)">
      <td>{{ product.Name }}</td>
      <td>
        <p-tag *ngIf="statusLabel(product)" [value]="statusLabel(product)" [severity]="statusSeverity(product)"></p-tag>
      </td>
      <td>
        <button pButton icon="pi pi-pencil" (click)="onEditProduct(product)"></button>
      </td>
    </tr>
  </ng-template>
</p-table>
```

The directive requires `p-table` (`TableModule`) and the `dbset` input. Custom server sort/paging is handled by
the component via `customSort`/`onPageChange` and `DataQuery` (see `ProductsComponent`/`CustomersComponent`).
Row status/error helpers read `dbSet.errors.getErrors(item)` and `item._aspect.status`.

#### Expandable rows and a nested detail table

PrimeNG 19 row expansion works with `TableJriapDirective` when `dataKey` is set. Bind `expandedRowKeys` and the
expand/collapse outputs, render an expander button with `pRowToggler`, and put a nested `p-table` bound to a
`ChildDataView` inside the `expandedrow` template:

```html
<p-table [dbset]="dynamicService.dbSet"
         dataKey="Id"
         [expandedRowKeys]="expandedItemKeys"
         rowExpandMode="multiple"
         (onRowExpand)="onItemExpand($event.data)"
         (onRowCollapse)="onItemCollapse($event.data)">
  <ng-template pTemplate="header">
    <tr>
      <th class="expander-header" aria-label="Expand"></th>
      <th *ngFor="let field of displayFields"
          [pSortableColumn]="field.fieldName"
          [pSortableColumnDisabled]="!isSortableField(field)">
        {{ field.fieldName }}
      </th>
      <th>Status</th>
      <th>Actions</th>
    </tr>
  </ng-template>

  <ng-template pTemplate="body" let-record let-expanded="expanded">
    <tr [pSelectableRow]="record">
      <td>
        <button type="button" pButton
                class="p-button-rounded p-button-text p-button-sm"
                [pRowToggler]="record"
                [disabled]="!canExpand(record)"
                [attr.aria-expanded]="expanded"
                [attr.aria-label]="expanded ? 'Collapse item details' : 'Expand item details'"
                [pTooltip]="expanded ? 'Collapse details' : 'Expand details'"
                (click)="$event.stopPropagation()"
                (keydown)="onExpanderKeydown($event, record)">
          <i class="pi" [ngClass]="expanded ? 'pi-chevron-down' : 'pi-chevron-right'"></i>
        </button>
      </td>
      <td *ngFor="let field of displayFields">{{ cellText(record, field) }}</td>
      <td>{{ detailsCount(record) }}</td>
      <td><!-- edit/delete buttons --></td>
    </tr>
  </ng-template>

  <ng-template pTemplate="expandedrow" let-record>
    <tr class="dynamic-details-row">
      <td [attr.colspan]="displayFields.length + 3">
        <div role="region" [attr.aria-label]="'Details for item ' + recordLabel(record)">
          <div *ngIf="isItemDetailLoading(record)">Loading details...</div>
          <div *ngIf="detailError(record)">{{ detailError(record) }}</div>
          <ng-container *ngIf="!isItemDetailLoading(record) && !detailError(record)">
            <ng-container *ngIf="detailsView(record) as details">
              <p-table [dbset]="details" dataKey="Id" [scrollable]="true" scrollHeight="320px">
                <ng-template pTemplate="header">
                  <tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Line total</th><th>Item</th></tr>
                </ng-template>
                <ng-template pTemplate="body" let-detail>
                  <tr>
                    <td>{{ detail.Description }}</td>
                    <td>{{ detail.Quantity }}</td>
                    <td>{{ detail.UnitPrice | number: '1.2-2' }}</td>
                    <td>{{ detail.LineTotal | number: '1.2-2' }}</td>
                    <td>{{ detail.Item?.Name ?? '—' }}</td>
                  </tr>
                </ng-template>
                <ng-template pTemplate="emptymessage">
                  <tr><td colspan="5">No details for this item.</td></tr>
                </ng-template>
              </p-table>
            </ng-container>
          </ng-container>
        </div>
      </td>
    </tr>
  </ng-template>
</p-table>
```

Notes:

- `dataKey` is required for `pRowToggler`/expansion (`Id` on `DynamicItem`; `SalesOrderId` on sales orders).
  `detailsView(record)` should return a cached `ChildDataView` for that parent; `TableJriapDirective` accepts a
  `ChildDataView` just like a `DbSet`.
- `pRowToggler` toggles the row on click and emits `onRowExpand`/`onRowCollapse`; load child rows in the expand
  handler (section 4.5). Calling `$event.stopPropagation()` on the expander prevents a row click/double-click
  from opening an editor dialog. For reliable Enter/Space support across browsers/CDP, add a `(keydown)` handler
  that calls `table.toggleRow(record, event)` with `preventDefault()` (see `DynamicComponent.onExpanderKeydown`).
- Calculated/navigation columns must not trigger server sorting: render a plain `<th>` or disable the sortable
  directive for those fields (`isSortableField`). Keep numeric headers/cells aligned and let the nested table scroll
  horizontally inside the expanded cell on narrow viewports.

#### Dialog pattern (create / edit / refresh / delete)

The Product and Customer editor dialogs share this pattern:

```ts
// open
const item = service.newCustomer();       // dbSet.addNew() + defaults
this.editItem = item;
this.dialogMode = 'create';
this.dialogVisible = true;

// edit
item._aspect.beginEdit();
this.editItem = item;
this.dialogMode = 'edit';
this.dialogVisible = true;

// save (from the dialog)
const ok = this.item._aspect.endEdit();   // validates; false while errors exist
if (!ok) {
  this.readErrors();                      // dbSet.errors.getErrors(item)
  return;
}
this.saved.emit(this.item);
this.visibleChange.emit(false);

// cancel / hide
if (item._aspect.isEditing) item._aspect.cancelEdit();
if (this.mode === 'create' && !item._aspect.isDetached && item._aspect.isNew) item._aspect.deleteItem();
this.cancelled.emit();

// refresh (edit mode, persisted and not deleted)
await item._aspect.refresh();
service.dbSet.errors.removeAllErrors(item as any);
this.syncFormFromItem(item);
```

In the dialog component subscribe to `dbSet.addOnErrorsChanged` while visible and clean up with
`dbSet.objEvents.offNS(uniqueID)` on destroy. The dialog shows `fieldErrors(fieldName)` under each input and
disables Save while `hasErrors` is true (the current Product/Customer dialogs do this). Use a unique
`uniqueID` (e.g. `Utils.core.getNewID('product-editor')`) per component instance.

### 4.7 Service and state pattern in Angular

The demo services (`AdwService`, `CustomerService`, `DynamicService`, `FolderService`) are root-provided
singletons with a duplicate-provider guard:

```ts
@Injectable({ providedIn: 'root' })
export class CustomerService {
  private _dbContext = new DbContext();
  private _initPromise: Promise<void>;
  private readonly _changeCount = new BehaviorSubject<number>(0);
  readonly changeCount$ = this._changeCount.asObservable();

  constructor(
    @Optional() @SkipSelf() existingService: CustomerService,
    private readonly http: HttpClient,
    private readonly messageService: MessageService
  ) {
    if (existingService) throw new Error('CustomerService is already provided');
    this._initPromise = this._dbContext.initialize({ serviceUrl: '/api/demo', http })
      .then(() => {
        this.dbSet.defineCustomerName_NameField(item => formatCustomerName(item));
        this.bindEvents();
      });
  }

  private bindEvents(): void {
    const ctx = this._dbContext;
    const ns = 'customers';
    ctx.addOnError(args => this.notifyError(args.error), ns);
    ctx.addOnSubmitError(args => { args.isHandled = true; this.notifyError(args.error); }, ns);
    ctx.addOnSubmitted(() => this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Changes were saved.' }), ns);
    ctx.objEvents.onProp('isHasChanges', () => this.refreshChangeCount(), ns);
    this.dbSet.addOnStatusChanged(() => this.refreshChangeCount(), ns);
  }
  // ...
}
```

- Expose `BehaviorSubject`/`Observable` state (`changeCount$`, `isSubmitting$`, `isBusy$`, `totalCount$`,
  `loaded$`) and let components subscribe; call `cdr.markForCheck()` in subscriptions.
- Use `MessageService` for error/success toasts and `ConfirmationService` for Submit/Reject/Delete/unsaved-change
  confirmations (see `ProductsComponent`, `CustomersComponent`).
- Components should clean up framework listeners in `ngOnDestroy` (`dbSet.objEvents.offNS(uniqueID)`), and
  unsubscribe RxJS subscriptions.
- The workspace components guard against unsaved changes: disable search/refresh while changes exist, confirm
  before page/sort changes, and register a `window:beforeunload` guard.

### 4.8 Dynamic metadata and dynamic entities (client side)

When a service has no generated TypeScript classes, use the framework directly:

```ts
import { DbContext, IFieldInfo } from 'jriapp-lib';

class RawDbContext extends DbContext {}

const ctx = new RawDbContext();
await ctx.initialize({ serviceUrl: '/api/dynamic', http: this.http });
const dbSet = ctx.dbSets.getDbSet('DynamicItem');

// metadata drives the UI
const fields: IFieldInfo[] = dbSet.getFieldInfos();
const editable = fields.filter(f => !f.isReadOnly && !f.isAutoGenerated && f.fieldType === 'None');
const stringFields = editable.filter(f => f.dataType === 'String');

// query
const query = dbSet.createQuery('ReadDynamicItems');
query.isClearPrevData = true;
query.isPagingEnabled = true;
query.loadPageCount = 1;
query.pageSize = 50;
query.pageIndex = 0;
query.orderBy('Id');
const result = await query.load();

// runtime-created entity: fields are dynamic accessors from metadata
const row: any = dbSet.addNew();
row['Name'] = 'New record';
row['Quantity'] = 1;
row['Price'] = 10;
row['Active'] = true;
row['LaunchDate'] = new Date();
row._aspect.endEdit();
await ctx.submitChanges();

// schema invoke (method arguments are keyed by C# parameter name)
await (ctx.serviceMethods as any)['AddField']({
  field: { Name: 'Notes', DataType: 'String', IsNullable: true, MaxLength: 100, Range: '', Regex: '' }
});

// metadata changed on the server: dispose and create a fresh context
ctx.dispose();
const fresh = new RawDbContext();
await fresh.initialize({ serviceUrl: '/api/dynamic', http: this.http });
```

#### Calculated fields on untyped sets

The server metadata marks calculated fields with `fieldType: "Calculated"` and `dependentOn`. For an untyped
dynamic context there are no generated `define<Field>Field` helpers, so register the getter after `initialize` for
each calculated field:

```ts
const itemSet = ctx.dbSets.getDbSet('DynamicItem');
const detailSet = ctx.dbSets.getDbSet('DynamicItemDetail');

itemSet.defineCalculatedField('StockValue', (item: any) =>
  (Number(item.Quantity) || 0) * (Number(item.Price) || 0));
detailSet.defineCalculatedField('LineTotal', (item: any) =>
  (Number(item.Quantity) || 0) * (Number(item.UnitPrice) || 0));

// The getter is read on access; reading a calculated field with no registered getter throws
// "Calculated field:'X' is not initialized".
const parent = itemSet.items[0] as any;
console.log(parent.StockValue); // e.g. 239.88 for Quantity 12 * Price 19.99
```

Calculated fields are read-only, are not sent to the server and are excluded from query results
(`Field.GetIsIncludeInResult()`). `dependentOn` only lists scalar fields whose changes notify the field; the getter
is evaluated whenever the property is read. Server-side `DynamicQueryHelper` rejects calculated/navigation fields for
`where`/`orderBy`, so the UI should render them as plain non-sortable columns. The demo's helper
`isSortableField(field)` returns true only for `fieldType === 'None' || fieldType === 'ServerCalculated'`.

#### Associations, navigation and detail views on untyped sets

Metadata associations work the same way on runtime-created entities. The association adds navigation fields to both
sets; `DynamicEntity` creates descriptors for them automatically, so `parent['Details']` and `detail['Item']` resolve
against rows currently loaded in the corresponding DbSet:

```ts
import { getDisplayFields } from '../services/dynamic.service'; // isSortableField is also exported there

const assoc = ctx.getAssociation('DynamicItemDetail_DynamicItem');
const parent = itemSet.items[0] as any;

// Parent-to-children navigation returns only the child rows currently loaded in DynamicItemDetail.
const loadedDetails: any[] = parent.Details;
// Child-to-parent navigation returns the parent item when it is loaded, otherwise null.
const firstDetail = detailSet.items[0] as any;
console.log(firstDetail?.Item?.Name, firstDetail?.LineTotal);

// Render only scalar/calculated columns; navigation fields are object/array references.
const parentColumns = getDisplayFields(itemSet.getFieldInfos());   // excludes Navigation fields
const detailColumns = getDisplayFields(detailSet.getFieldInfos())
  .filter(f => f.fieldName !== 'Id' && f.fieldName !== 'ModifiedDate' && f.fieldName !== 'ItemId');
```

For lazy detail loading, create one cached `ChildDataView` per parent using the association from
`ctx.getAssociation('DynamicItemDetail_DynamicItem')` and query the child set with
`createQuery('ReadDynamicItemDetails')` filtered by `ItemId Equals <parent Id>` and sorted `Id ASC`, following the
pattern in section 4.5 ("Detail rows, child queries and caching"). The demo's `DynamicService` keeps a
`Map<number, ChildDataView<IEntityItem>>`, dedupes in-flight requests, clears detail views/rows on parent page,
search, sort, Refresh, Reject, Submit, schema change and `reinitialize()`, and uses a generation token to ignore
stale responses. The `DynamicComponent` expanded row binds a nested `p-table [dbset]="detailsView(record)"` and
renders loading (`Loading details...`), error (`Could not load details.`) and empty (`No details for this item.`)
states.

How this works internally:

- `DbContext._createDbSets` registers one generic `DbSet` per metadata set. Without a generated `itemFactory`,
  `DbSet._buildEntityType` creates a `DynamicEntity` class at runtime with property descriptors for every
  metadata field (getters/setters through `EntityAspect._getFieldVal/_setFieldVal`, calculated fields through
  `_getCalcFieldVal`, object fields through `dynamicGroupGetter`). Rows are created by `addNew()` /
  `createEntityFromObj()` / `createEntityFromData()`.
- The runtime metadata from `GET /metadata/` is attached to `ctx.metadata` and each set's `getFieldInfos()`.
  `IFieldInfo` includes `fieldName`, `dataType`, `fieldType`, `isPrimaryKey`, `isNullable`, `isReadOnly`,
  `isAutoGenerated`, `isNeedOriginal`, `maxLength`, `range`, `regex`, `dateConversion`, `allowClientDefault`,
  `dependentOn`, `nested`, `fullName`.
- `DynamicService` (`services/dynamic.service.ts`) wraps this pattern for the `/db/dynamic` demo (both `DynamicItem`
  and `DynamicItemDetail` sets, calculated getters via `defineCalculatedField`, per-parent `ChildDataView` detail
  cache/query, and association `getAssociation('DynamicItemDetail_DynamicItem')`). It also exports reusable helpers for
  metadata-driven UI: `getEditableFields`, `getSearchableFields`, `getPrimaryKeyField`, `getFieldDefaults`,
  `toControlValue`, `parseDynamicInput`, `formatDynamicValue`, `toDateInputValue`/`fromDateInputValue`,
  `toDateTimeInputValue`/`fromDateTimeInputValue`, `validateFieldDef`, `isSystemField`, `getErrorText`,
  `isSortableField`, `isNavigationField`, `isCalculatedField`, `getDisplayFields`, `getDynamicId`,
  `isDynamicParentEligible`, `compareDynamicDetails`, `getItemStockValue`, `getDetailLineTotal`.
  The record dialog builds a `FormGroup` from editable fields and switches the control template by `dataType`;
  the schema dialog validates field definitions before invoking the server.

---

## 5. Server-side development

### 5.1 Data service protocol and controller

`DataServiceController<TService>` (in `Application/Utils/DataServiceController.cs`) exposes a domain service
through these routes (relative to the controller route, e.g. `/api/demo`):

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/metadata` | Returns `MetadataResult`: `dbSets`, `associations`, `methods`, `serverTimezone`. |
| `GET` | `/permissions` | Returns `Permissions`: per-set `canAddRow`, `canEditRow`, `canDeleteRow`, `canRefreshRow`. |
| `POST` | `/query` | Executes a registered query with filtering, sorting and paging (`QueryRequest` → `QueryResponse`). |
| `POST` | `/save` | Applies a change set (`ChangeSetRequest` → `ChangeSetResponse`). |
| `POST` | `/refresh` | Reloads one row (`RefreshRequest` → `RefreshResponse`). |
| `POST` | `/invoke` | Calls a service method (`InvokeRequest` → `InvokeResponse`). |
| `GET` | `/ts`, `/xaml`, `/csharp`, `/code/{lang?}` | Code generation (Development only; see section 6). |

Responses are serialized with the registered `ISerializer` (the demo uses `Application/Utils/Serializer.cs`,
System.Text.Json with **case-sensitive** property names and `JsonStringEnumConverter`). The controller writes the
serialized object through `ChunkedResult<T>` (`application/json`). `GetTypeScript` adds a generated header with
the request URL and timestamp.

A controller is a thin subclass:

```csharp
[Route("api/demo")]
[ApiController]
[ApiExplorerSettings(IgnoreApi = true)]
public class RIAppDemoServiceEFController(RIAppDemoServiceEF domainService)
    : DataServiceController<RIAppDemoServiceEF>(domainService)
{
    // optional extra endpoints, e.g. GET /api/demo/static
}
```

Wire examples (from live probes against the demo):

```http
GET /api/demo/metadata
```

```json
{
  "dbSets": [
    {
      "dbSetName": "Product",
      "enablePaging": true,
      "pageSize": 100,
      "fieldInfos": [
        { "fieldName": "ProductId", "isPrimaryKey": 1, "dataType": "Integer", "isNullable": false,
          "isReadOnly": true, "isAutoGenerated": true, "isNeedOriginal": true, "maxLength": -1,
          "dateConversion": "None", "allowClientDefault": false, "range": "", "regex": "",
          "fieldType": "None", "dependentOn": "", "nested": null }
      ]
    }
  ],
  "associations": [],
  "methods": [
    { "methodName": "ReadProduct", "isQuery": true, "methodResult": true,
      "parameters": [
        { "name": "param1", "dataType": "Integer", "isArray": true, "isNullable": false,
          "dateConversion": "None", "ordinal": 0 },
        { "name": "param2", "dataType": "String", "isArray": false, "isNullable": false,
          "dateConversion": "None", "ordinal": 1 }
      ] }
  ],
  "serverTimezone": 0
}
```

```http
POST /api/demo/query/
Content-Type: application/json

{
  "dbSetName": "DynamicItem",
  "queryName": "ReadDynamicItems",
  "paramInfo": { "parameters": [] },
  "pageIndex": 0, "pageSize": 3, "pageCount": 1, "isIncludeTotalCount": true,
  "filterInfo": { "filterItems": [] },
  "sortInfo": { "sortItems": [{ "fieldName": "Name", "sortOrder": "ASC" }] }
}
```

The response contains `columns` (describing the positional row values), `rows` (`{ "k": "<key>", "v": [...] }`),
`dbSetName`, `pageIndex`, `pageCount`, `totalCount`, `extraInfo`, `subsets` and `error`. `RefreshRequest` uses
`dbSetName` + `rowInfo` (the client sends the row values/keys). `InvokeRequest` uses `methodName` and
`paramInfo.parameters: [{ "name": "...", "value": "<string>" }]`; complex arguments are JSON strings, e.g. the
`DynamicFieldInfo` object is sent as `"value": "{\"Name\":\"Notes\",\"DataType\":\"String\",...}"` (PascalCase
because the serializer is case-sensitive).

### 5.2 Creating a domain service

Derive from `BaseDomainService` for custom storage/logic (see `FolderBrowserService`, `DynamicDataService`) or
from `EFDomainService<TContext>` for EF Core (`RIAppDemoServiceEF`). Both require:

```csharp
protected override DesignTimeMetadata GetDesignTimeMetadata(bool isDraft, List<Type>? dataServiceEntityTypes = null)
protected override Task ExecuteChangeSet()
```

`BaseDomainService` also provides virtual hooks: `AfterExecuteChangeSet(ChangeSetRequest)`,
`AfterChangeSetCommited(ChangeSetRequest, SubResultList)`, `OnTrackChange(dbSetName, changeType, diffgram)`,
`OnError(Exception)`, `GetFriendlyErrorMessage(Exception)`, `Dispose(bool)`, and public methods
`GetQueryData(dbSetName, queryName)`, `ServiceGetMetadata()`, `ServiceGetData(...)`, `ServiceApplyChangeSet(...)`,
`ServiceRefreshRow(...)`, `ServiceInvokeMethod(...)`, `ServiceGetPermissions()`, `ServiceCodeGen(...)`.

Minimal non-EF pattern (from `DynamicDataService`/`DynamicStore`):

```csharp
public class DynamicDataService : BaseDomainService
{
    public const string DBSET_NAME = "DynamicItem";
    public const string DETAIL_DBSET_NAME = "DynamicItemDetail";
    private readonly DynamicStore _store;
    private readonly List<Expando> _pendingInserts = [];
    private readonly List<Expando> _pendingDetailInserts = [];
    private DynamicCommitResult _lastCommit = new();

    public DynamicDataService(IServiceContainer serviceContainer, DynamicStore store, ILogger<DynamicDataService> logger)
        : base(serviceContainer) { _store = store; }

    protected override DesignTimeMetadata GetDesignTimeMetadata(bool isDraft, List<Type>? dataServiceEntityTypes = null)
    {
        DesignTimeMetadata metadata = new();
        metadata.DbSets.Add(BuildDbSetInfo());       // DynamicItem (Expando)
        metadata.DbSets.Add(BuildDetailDbSetInfo()); // DynamicItemDetail (Expando)
        metadata.Associations.Add(BuildAssociation()); // DynamicItemDetail_DynamicItem
        return metadata;
    }

    public DbSetInfo BuildDbSetInfo()
    {
        FieldsList fields = [ /* Id, ModifiedDate, ...store schema fields... */ ];
        fields.Add(new Field
        {
            fieldName = "StockValue", dataType = DataType.Decimal,
            fieldType = FieldType.Calculated, dependentOn = "Quantity,Price"
        });
        DbSetInfo info = new(DBSET_NAME, fields) { enablePaging = true, pageSize = 50 };
        info.SetEntityType(typeof(Expando));
        info.SetHandlerType(typeof(DynamicItemDM));
        info.SetValidatorType(typeof(DynamicItemValidator));
        return info;
    }

    public DbSetInfo BuildDetailDbSetInfo()
    {
        FieldsList fields = [ /* Id, ModifiedDate, ItemId, Description, Quantity, UnitPrice ... */ ];
        fields.Add(new Field
        {
            fieldName = "LineTotal", dataType = DataType.Decimal,
            fieldType = FieldType.Calculated, dependentOn = "Quantity,UnitPrice"
        });
        DbSetInfo info = new(DETAIL_DBSET_NAME, fields) { enablePaging = false };
        info.SetEntityType(typeof(Expando));
        info.SetHandlerType(typeof(DynamicItemDetailDM)); // separate handler type for the detail query
        info.SetValidatorType(typeof(DynamicItemValidator));
        return info;
    }

    public static Association BuildAssociation() => new()
    {
        name = "DynamicItemDetail_DynamicItem",
        parentDbSetName = DBSET_NAME,
        childDbSetName = DETAIL_DBSET_NAME,
        childToParentName = "Item",       // child navigation field
        parentToChildrenName = "Details", // parent navigation field (array)
        onDeleteAction = DeleteAction.Cascade,
        fieldRels = { new FieldRel { parentField = "Id", childField = "ItemId" } }
    };

    protected override Task ExecuteChangeSet()
    {
        // Commit parent + detail rows atomically; write generated keys/timestamps back into
        // the submitted expando rows in AfterExecuteChangeSet.
        _lastCommit = _store.CommitAllChanges(
            _pendingInserts, [], [],
            _pendingDetailInserts, [], []);
        return Task.CompletedTask;
    }

    protected override Task AfterExecuteChangeSet(ChangeSetRequest message)
    {
        // The framework computes serverKey/refreshed values after this hook returns.
        foreach (var insert in _lastCommit.Inserts)
        {
            insert.Row["Id"] = insert.Id;
            insert.Row["ModifiedDate"] = insert.ModifiedDate;
        }
        foreach (var update in _lastCommit.Updates)
        {
            update.Row["ModifiedDate"] = update.ModifiedDate;
        }
        _pendingInserts.Clear();
        _pendingDetailInserts.Clear();
        _lastCommit = new DynamicCommitResult();
        return Task.CompletedTask;
    }
}
```

Key details in this example:

- `GetDesignTimeMetadata` can add multiple `Expando` DbSets and `Association` objects. `RunTimeMetadataBuilder`
  validates the association and adds `Item`/`Details` navigation fields automatically — do not declare them in the
  field lists yourself or metadata validation throws (`ERR_ASSOC_INVALID_NAV_FIELD`).
- Use a **separate handler type** per set when each set needs its own `[Query]` method: handler `[Query]` methods
  are bound to every DbSet whose metadata uses that handler type. `DynamicItemDetailDM` has
  `[Query] ReadDynamicItemDetails`; `DynamicItemDM` has `[Query] ReadDynamicItems`.
- `CommitAllChanges` (or separate `CommitChanges`/`CommitDetailChanges` calls) should persist all sets in one
  store operation so a failure leaves in-memory state untouched. `AfterExecuteChangeSet` must write generated keys
  and timestamps into the submitted expando rows so the save response carries `serverKey` and refreshed values for
  both parent and child inserts.
- Parent schema invokes (`AddField`/`RemoveField`/`ResetSchema`) call
  `MetadataHelper.ClearMetadataCache(typeof(DynamicDataService))`; `ResetSchema` restores both seeded tables.

EF Core pattern (`EFDomainService<TContext>`):

- `DB` is the injected/created `DbContext`; `ExecuteChangeSet()` validates EF entities with DataAnnotations
  (`ValidateEntities()`) and calls `DB.SaveChangesAsync()` inside a `TransactionScope`; `DbUpdateConcurrencyException`
  is wrapped as `ConcurrencyException`.
- The base `GetDesignTimeMetadata(isDraft, types)` builds a draft from the EF model (non-owned root entities,
  scalar fields, owned reference complex fields, associations from foreign keys). The demo overrides it:
  `RIAppDemoServiceEF.GetDesignTimeMetadata` returns `DesignTimeMetadata.FromXML(...)` for `MainDemo.xml` and
  `base.GetDesignTimeMetadata(true, ...)` for the draft (`GET /api/demo/xaml?isDraft=true`).
- EF entity changes in handlers are staged on `DB` and persisted only when `ExecuteChangeSet()` runs after
  validation passes. Example `CustomerDM`/`ProductDM` handlers in section 5.4.

Register a service in `Startup.ConfigureServices`:

```csharp
services.AddSingleton<ISerializer, Serializer>();
services.AddSingleton<ICodeGenConfig, CodeGenConfig>(); // demo: enabled only in Development

services.AddDomainService<MyService>((options) =>
{
    options.UserFactory = getCurrentUser;              // Func<IServiceProvider, ClaimsPrincipal>
    options.ClientTypes = () => new[] { typeof(MyModel) }; // optional, used by TS codegen
    options.JriappImportPath = "jriapp-lib";           // optional (default)
});

// EF version also registers the C# provider factory:
services.AddEFDomainService<MyEfService, MyDbContext>((options) =>
{
    options.UserFactory = getCurrentUser;
});
services.AddDbContext<MyDbContext>(db => db.UseNpgsql(connectionString));

// optional application dependencies for the service (example: DynamicStore singleton)
services.AddSingleton<DynamicStore>();
```

`AddDomainService<TService>` registers the scoped service, its metadata/query/CRUD/refresh/invoke pipelines,
value converter, data helper, validation helper and code-gen factories. `ServiceOptionsEx` exposes
`TryAddScoped`/`TryAddSingleton`/`TryAddTransient` helpers (with `replaceExisting`) if you need to override
framework registrations.

### 5.3 Metadata

`MetadataResult` (the `/metadata` response) is produced from the cached `RunTimeMetadata`. `GetMetadata()` calls
`MetadataHelper.GetInitializedMetadata(...)`, which builds `RunTimeMetadata` via `RunTimeMetadataBuilder` and
caches it in a static `MetadataCache` keyed by the **domain service CLR type**. If a service's schema can change at
runtime (like the dynamic demo), call:

```csharp
MetadataHelper.ClearMetadataCache(typeof(DynamicDataService));
```

after mutating the schema so the next metadata request rebuilds it. `MetadataHelper.ClearAllMetadataCaches()`
clears everything (useful in tests).

Metadata sources:

1. **XML resource** (`DesignTimeMetadata.FromXML(xml)` / `ToXML()`): `RIAppDemo.BLL/Metadata/MainDemo.xml` and
   `FolderBrowser.xml` are embedded resources loaded via `ResourceHelper.GetResourceString(...)`. This is the
   editable runtime schema for the EF demo. `GET /api/demo/xaml?isDraft=true` dumps the EF-derived draft to merge
   edits from; `GET /api/demo/xaml` (default `isDraft=true`) vs `?isDraft=false` selects draft vs runtime XML.
2. **Code-built** (`new DesignTimeMetadata()`, `new DbSetInfo(name, fields)`, `Field` objects): used by
   `DynamicDataService.BuildDbSetInfo()`. Set `SetEntityType(typeof(Expando))`, `SetHandlerType(typeof(DynamicItemDM))`,
   `SetValidatorType(typeof(DynamicItemValidator))` (extension methods in `DbSetInfoEx`), `enablePaging`,
   `pageSize`, `SetIsTrackChanges(true)`.

`Field` defaults (from `RIAPP.DataService/Core/Types/Field.cs`): `isPrimaryKey = 0`, `dataType = None`,
`isNullable = true`, `maxLength = -1`, `isReadOnly = false`, `isAutoGenerated = false`,
`allowClientDefault = false`, `dateConversion = None`, `fieldType = None`, `isNeedOriginal = true`, `range = ""`,
`regex = ""`, `dependentOn = ""`.

Important field flags:

- `isPrimaryKey` — one-based position in a composite key (`1`, `2`, ...). Every DbSet must have a primary key
  (`FieldsList.Initialize` throws if none). Key fields are read-only on the client; `allowClientDefault = true`
  allows assigning a key on the client for new rows.
- `isAutoGenerated` — server-generated value; client updates are ignored; for `Added` rows auto-generated fields
  are skipped by client required validation.
- `isReadOnly` — client cannot modify.
- `isNullable` — nullability (and required-field validation).
- `maxLength`, `range`, `regex` — automatic validation on both client and server. Range format: numeric
  `"min,max"` (either bound may be empty, e.g. `"0,"`, `",5000"`), dates `"yyyy-MM-dd,yyyy-MM-dd"`.
- `isNeedOriginal` (default `true`) — client sends original values for optimistic concurrency/update checks;
  set `false` only when original values are not needed (e.g. `CustomerJSON.Data`).
- `dateConversion` — `None`, `ServerLocalToClientLocal`, `UtcToClientLocal`. The demo metadata uses `None`; dates
  travel as ISO UTC timestamps and are converted by `ValueConverter`/`DateTimeHelper`.
- `fieldType` — `None`, `ClientOnly`, `Calculated`, `Navigation` (implicit), `RowTimeStamp`, `Object`,
  `ServerCalculated` (see section 4.4).
- `dependentOn` — comma-separated field paths that trigger recalculation/notification of a calculated field.
- `nested` — child `Field`s for `fieldType="Object"` complex properties.

Metadata XML example (from `MainDemo.xml`):

```xml
<data:DbSetInfo dbSetName="Customer" enablePaging="true" pageSize="100"
                EntityType="{x:Type dal:Customer}"
                HandlerType="{x:Type handlers:CustomerDM}"
                ValidatorType="{x:Type validators:CustomerValidator}">
  <data:DbSetInfo.fieldInfos>
    <data:Field fieldName="CustomerName" fieldType="Object">
      <data:Field.nested>
        <data:Field fieldName="Contact" fieldType="Object">
          <data:Field.nested>
            <data:Field fieldName="EmailAddress" dataType="String" maxLength="50" />
            <data:Field fieldName="Phone" dataType="String" maxLength="25" />
          </data:Field.nested>
        </data:Field>
        <data:Field fieldName="FirstName" dataType="String" maxLength="50" isNullable="false" />
        <data:Field fieldName="LastName" dataType="String" maxLength="50" isNullable="false" />
        <data:Field fieldName="MiddleName" dataType="String" maxLength="50" />
        <data:Field fieldName="Name" dataType="String" fieldType="Calculated"
                    dependentOn="CustomerName.FirstName,CustomerName.MiddleName,CustomerName.LastName" />
      </data:Field.nested>
    </data:Field>
    <data:Field fieldName="CustomerId" dataType="Integer" isPrimaryKey="1" isNullable="false"
                isAutoGenerated="true" isReadOnly="true" />
    <!-- other scalar fields ... -->
    <data:Field fieldName="AddressCount" dataType="Integer" fieldType="ServerCalculated" />
  </data:DbSetInfo.fieldInfos>
</data:DbSetInfo>
```

Associations are declared under `Metadata.Associations`:

```xml
<data:Association name="CustomerAddress_Customer"
                  parentDbSetName="Customer" childDbSetName="CustomerAddress"
                  childToParentName="Customer" parentToChildrenName="CustomerAddress"
                  onDeleteAction="Cascade">
  <data:Association.fieldRels>
    <data:FieldRel parentField="CustomerId" childField="CustomerId" />
  </data:Association.fieldRels>
</data:Association>
```

An association is equivalent when built in code (`new Association { name = ..., parentDbSetName = ..., ... }`
with `fieldRels.Add(...)`; see `DynamicDataService.BuildAssociation` in section 5.2). `ProcessAssociation` in
`RunTimeMetadataBuilder` validates that both sets and relation fields exist, rejects duplicate navigation names,
and adds `Navigation` fields for `childToParentName` (on the child) and `parentToChildrenName` (on the parent).
Those navigation fields, together with client `Calculated` fields, are excluded from wire query results/saves by
`Field.GetIsIncludeInResult()`, so they do not appear in `columns`/row values; the client computes them from
loaded rows. `ServerCalculated` fields are included in results and are populated by server query/handler code.

`RunTimeMetadataBuilder` validates the schema: duplicate set names, handler types must implement `IDataManager`
(`BaseDataManager<,>`), validator types must implement `IValidator`, field lists need a primary key, and
association names/fields must exist. Handler `[Query]` methods are bound to the set declared by `HandlerType`;
service-level `[Query]`/`[Invoke]` methods are discovered on the domain service type; service-level queries map to
a set via the returned entity type or `[DbSetName("...")]`.

### 5.4 Data managers, queries, CRUD handlers, refresh

A data manager derives from `BaseDataManager<TService, TModel>` (the demo uses `AdWDataManager<TModel>` as a thin
wrapper for `RIAppDemoServiceEF`). It provides `DataService`, `RequestContext`, `CurrentQueryInfo`,
`GetOriginal<T>()`, `GetParent<T>()`, `AfterExecuteChangeSet(ChangeSetRequest)`,
`AfterChangeSetCommited(ChangeSetRequest, SubResultList)` and `GetSetInfoByName(name)` (extension on
`IDataServiceComponent`). Handler instances are cached per request scope, so instance fields survive from
`Insert`/`Update`/`Delete` to `AfterExecuteChangeSet` and `AfterChangeSetCommited` (used by `ProductDM` and the
dynamic handler).

#### Queries

`[Query]` methods can live on a data manager (bound to that manager's DbSet) or on the domain service (bound by
return entity type / `[DbSetName]`). They return `QueryResult<T>` or `Task<QueryResult<T>>`. No overloads — use
distinct method names for different queries on the same set.

```csharp
public class CustomerDM : AdWDataManager<Customer>
{
    [Query]
    public async Task<QueryResult<Customer>> ReadCustomer(bool? includeNav)
    {
        QueryRequest queryInfo = this.GetCurrentQueryInfo();
        PerformQueryResult<Customer> result = this.PerformQuery(
            DB.Customer.AsNoTracking(),
            q => q.CountAsync());
        List<Customer> rows = await result.Data.ToListAsync();
        int? totalCount = await result.CountAsync();

        QueryResult<Customer> response = new(rows, totalCount);
        if (includeNav == true)
        {
            // load related rows for the returned page and add them as sub-results
            response.subResults.Add(new SubResult { dbSetName = "CustomerAddress", result = addresses });
            response.subResults.Add(new SubResult { dbSetName = "Address", result = addressRows });
            // AddressCount is a ServerCalculated field updated on the returned rows
        }
        return response;
    }
}
```

`PerformQuery` extension methods (`RIAPP.DataService.Core.Query.QueryEx`, available on managers/services):

- `PerformQuery(IQueryable<T>)` — applies the current request's filter, sort and paging.
- `PerformQuery(IQueryable<T>, Func<IQueryable<T>, Task<int>> totalCountFunc)` → `PerformQueryResult<T>`
  (`Data` + deferred `CountAsync`), applying the filter before counting and sort/paging to `Data`.
- `PerformQuery(IQueryable<T>, ref int? totalCount)` — fills `totalCount` synchronously if requested.
- `PerformFilter`, `PerformSort`, `GetPage`, `GetTotalCount`, `GetRefreshedEntityQuery`,
  `FindEntityQuery`, `GetCurrentQueryInfo`.

`QueryResult<T>` carries `result`, `totalCount`, `extraInfo` (passed to the client as
`IQueryResult.outOfBandData`) and `subResults` (applied by the client to the named DbSets; `Subset`s in the wire
response). Filter/sort fields are validated against the set metadata before Dynamic LINQ is applied; nested
paths work when the CLR entity exposes them (e.g. `CustomerName.Contact.Phone`). Paging: `pageIndex < 0` bypasses
paging; `pageCount` is the number of consecutive pages requested; primary keys are appended as ordering
tie-breakers when sorting.

`ProductDM.ReadProduct` is the reference for an `Expando` result: it queries the EF `Product` entity with
`PerformQuery`, converts each row with `p.ToDictionary(() => new Expando())`, adds `SalesOrderDetail` sub-results
and `extraInfo`.

For a dynamic child set, the handler queries the in-memory store and delegates filter/sort/paging to
`DynamicQueryHelper` with that set's metadata:

```csharp
public class DynamicItemDetailDM : BaseDataManager<DynamicDataService, Expando>
{
    [Query]
    public QueryResult<Expando> ReadDynamicItemDetails()
    {
        QueryRequest queryInfo = CurrentQueryInfo;
        RunTimeMetadata metadata = DataService.GetMetadata();
        DbSetInfo dbSetInfo = metadata.DbSets[DynamicDataService.DETAIL_DBSET_NAME];
        List<Expando> rows = DataService.Store.GetDetailRows();
        return DynamicQueryHelper.Query(rows, queryInfo, dbSetInfo, ServiceContainer.DataHelper);
    }

    public void Insert(Expando expando) => DataService.StageDetailInsert(expando);
    public void Update(Expando expando) => DataService.StageDetailUpdate(expando);
    public void Delete(Expando expando) => DataService.StageDetailDelete(expando);

    [Refresh]
    public Expando RefreshDynamicItemDetail(RefreshRequest refreshInfo)
    {
        int id = Convert.ToInt32(refreshInfo.rowInfo.GetPKValues(ServiceContainer.DataHelper)[0]);
        return DataService.Store.GetDetailById(id)
            ?? throw new DomainServiceException($"The detail record with Id {id} no longer exists.");
    }
}
```

Notes:

- A separate handler class is required when the parent and child sets each have their own `[Query]` method; a single
  handler type would register its query methods on every DbSet that references it.
- `DynamicQueryHelper.Query` uses the target set's `DbSetInfo` to validate field names/operators and to apply
  filter/sort/paging to `Expando` rows. It rejects fields for which `GetIsIncludeInResult()` is false, so clients
  cannot filter or sort by `Calculated` or `Navigation` fields; `ServerCalculated` fields are allowed if populated.
- The detail query client payload for one expanded parent is a normal `QueryRequest` with `pageIndex: -1` and no
  total count; see section 7 for the concrete JSON example.

#### CRUD handlers

On a **data manager**, methods named `Insert`/`InsertAsync`, `Update`/`UpdateAsync`, `Delete`/`DeleteAsync` are
discovered automatically (attributes optional). On the **domain service**, annotate methods with `[Insert]`,
`[Update]`, `[Delete]` (see `RIAppDemoServiceEF.InsertAddress`, `InsertCustomerJSON`, …). Handlers stage changes;
nothing is persisted until `ExecuteChangeSet()` runs after validation.

```csharp
public class CustomerDM : AdWDataManager<Customer>
{
    [AuthorizeRoles(new[] { ADMINS_ROLE })]
    public void Insert(Customer customer)
    {
        customer.PasswordHash = Guid.NewGuid().ToString();
        customer.PasswordSalt = new string([.. Guid.NewGuid().ToString().Take(10)]);
        DB.Customer.Add(customer);
    }

    [AuthorizeRoles(new[] { ADMINS_ROLE })]
    public void Update(Customer customer)
    {
        customer.ModifiedDate = DateTime.Now;
        Customer orig = this.GetOriginal<Customer>();
        EntityEntry<Customer> entry = DB.Customer.Attach(customer);
        entry.SetOriginalValues(orig); // from RIAPP.DataService.EFCore; handles owned CustomerName/Contact
    }

    [AuthorizeRoles(new[] { ADMINS_ROLE })]
    public void Delete(Customer customer)
    {
        DB.Customer.Attach(customer);
        DB.Customer.Remove(customer);
    }
}
```

`Insert` receives the new entity (only `Changed` fields are applied from the client row); `Update` receives the
current entity with the original entity available via `GetOriginal<T>()`; `Delete` receives an entity populated
from the original values.

**Expando-typed sets** (`Product`, `DynamicItem`) need two extra steps because `Expando` is a
`Dictionary<string, object>`:

1. Treat absent keys as `null` (`PropHolder.GetValue` returns null for missing keys;
   `ServiceOperationsHelper.UpdateEntityFromRowInfo` calls `EnsureExpandoKeys` so submitted rows have all fields).
2. Write server-generated values back into the submitted expando **before** the middleware updates the row info:
   implement `AfterExecuteChangeSet` on the handler (`ProductDM`) or override the service hook
   (`DynamicDataService.AfterExecuteChangeSet`). Otherwise the save response has no `serverKey` for new rows and
   the client cannot remap the temporary key.

```csharp
public class ProductDM : AdWDataManager<Expando>
{
    private readonly List<(Expando Expando, Product Entity)> _insertedEntities = [];

    public override Task AfterExecuteChangeSet(ChangeSetRequest changeSet)
    {
        foreach ((Expando expando, Product entity) in _insertedEntities)
        {
            expando["ProductId"] = entity.ProductId;
            expando["ModifiedDate"] = entity.ModifiedDate;
            expando["Rowguid"] = entity.Rowguid;
            if (entity.ThumbnailPhotoFileName != null)
                expando["ThumbnailPhotoFileName"] = entity.ThumbnailPhotoFileName;
        }
        _insertedEntities.Clear();
        return base.AfterExecuteChangeSet(changeSet);
    }

    public void Insert(Expando expando)
    {
        Product product = new();
        EntityEntry<Product> entry = DB.Product.Attach(product);
        // copy submitted keys to entry.CurrentValue, skipping nulls for non-nullable value types
        // so EF generates ProductId/Rowguid; then entry.State = EntityState.Added;
        _insertedEntities.Add((expando, product));
    }
}
```

`CustomerAddressDM.AfterChangeSetCommited` shows another hook use: after commit it recomputes the
`ServerCalculated` `AddressCount` for affected customers and returns those customers as a `SubResult`, so the
client refreshes them.

#### Refresh handler

```csharp
[Refresh]
public async Task<Customer> RefreshCustomer(RefreshRequest refreshInfo)
{
    IQueryable<Customer> query = this.GetRefreshedEntityQuery(DB.Customer, refreshInfo);
    return await query.SingleAsync();
}

// Expando example (DynamicItemDM):
[Refresh]
public Expando RefreshDynamicItem(RefreshRequest refreshInfo)
{
    object[] pkValues = refreshInfo.rowInfo.GetPKValues(ServiceContainer.DataHelper);
    int id = Convert.ToInt32(pkValues[0]);
    return DataService.Store.GetById(id)
        ?? throw new DomainServiceException($"The record with Id {id} no longer exists.");
}
```

The client calls `item._aspect.refresh()`; `DbContext` posts `{ dbSetName, rowInfo }` to `/refresh/` and applies
the returned row values with refreshed flags. The editor dialogs then clear errors, resync controls from the
item and call `errors.removeAllErrors(item)` (see `ProductEditorDialogComponent.refresh`).

### 5.5 Change sets, validation and pipeline order

The CRUD pipeline (`CRUDOperationsUseCase`) runs:

1. **Authorize** — checks permissions for the submitted rows/operations.
2. **ApplyChanges** — builds a `ChangeSetGraph` from `trackAssocs`/foreign keys, orders parents before children
   (and reverses for deletes), and invokes `Insert`/`Update`/`Delete` handlers. Handler instances are scoped per
   request.
3. **ValidateChanges** — for each inserted/updated row: automatic metadata checks (`ValidationHelper`: non-null
   for non-nullable fields, string `maxLength`, `regex`, numeric/date `range`), then the `[Validate]` method (if
   registered on the set/service) and the configured `ValidatorType` (`BaseValidator<T>`). On failure the response
   carries `invalid` entries and the error `ValidationException: Submitted items has validation errors`;
   nothing is committed.
4. **CommitChanges** — `ExecuteChangeSet()` persists; handler `AfterExecuteChangeSet(changeSet)` runs; service
   `AfterExecuteChangeSet(changeSet)` runs; `UpdateRowInfoAfterUpdates` compares each entity with its original and
   writes refreshed values/flags and `serverKey` (for inserts, from the primary key values); then
   `AfterChangeSetCommited` can add refresh subsets.

`RowInfo` carries `changeType` (`Added`/`Updated`/`Deleted`), `clientKey`, `serverKey`, `values` (`ValueChange`:
`fieldName`, `val`, `orig`, `flags`, `nested`), optional `invalid` and `error`. `ValueFlags`: `Changed = 1`,
`Setted = 2` (original/assigned value supplied), `Refreshed = 4` (returned by the server). The client sends all
fields for a set when metadata has `isNeedOriginal = true` (unchanged fields with `Setted`, changed fields with
`Changed|Setted`); for `Added` rows only `Changed` fields are applied to a new entity.

For inserts with server-generated keys, write the key into the entity before `UpdateRowInfoAfterUpdates` runs so
the client receives `serverKey` and remaps `clkey_N` to the server key (the Product/Customer/dynamic flows all
verify this). Concurrency: `RowTimeStamp` fields (`Rowguid`) participate in optimistic concurrency; EF
`DbUpdateConcurrencyException` is mapped to `ConcurrencyException` and the client `ConcurrencyError`.

Save request shape (`POST /api/demo/save/` or `/api/dynamic/save/`). The client sends every metadata field when
`isNeedOriginal = true`, including primary-key fields (with `val: null` for a new auto-generated row):

```json
{
  "dbSets": [
    {
      "dbSetName": "DynamicItemDetail",
      "rows": [
        {
          "values": [
            { "fieldName": "Id", "val": null, "orig": null, "flags": 2, "nested": null },
            { "fieldName": "ModifiedDate", "val": null, "orig": null, "flags": 2, "nested": null },
            { "fieldName": "ItemId", "val": "1", "orig": null, "flags": 3, "nested": null },
            { "fieldName": "Description", "val": "Rush handling", "orig": null, "flags": 3, "nested": null },
            { "fieldName": "Quantity", "val": "1", "orig": null, "flags": 3, "nested": null },
            { "fieldName": "UnitPrice", "val": "5.00", "orig": null, "flags": 3, "nested": null }
          ],
          "changeType": "Added",
          "serverKey": null,
          "clientKey": "clkey_1",
          "error": null
        }
      ]
    }
  ],
  "trackAssocs": []
}
```

The response echoes the rows with `flags: 5` (`Changed | Refreshed`) or `6` (`Setted | Refreshed`) for values the
server updated, and sets `serverKey` for inserted rows (for example `"11"`). The client uses `clientKey` to find
the local temporary row and remaps its key to `serverKey`. Primary-key fields must be present in `rowInfo.values`:
`RowInfoEx.GetRowKeyAsString()` looks up each PK `ValueChange` to compute `serverKey` (the client always includes
PK fields; a hand-written probe that omits `Id` fails with `Sequence contains no matching element` after the
commit). For a parent and child inserted in one change set, order parent rows before children and either set the
child's child-to-parent navigation property (`child.Item = parent`) or supply `trackAssocs` so `ChangeSetGraph`
can apply the generated parent key to the child foreign key.

Validation example (`BaseValidator<T>`):

```csharp
public class CustomerValidator : BaseValidator<Customer>
{
    public override Task<IEnumerable<ValidationErrorInfo>> ValidateModelAsync(Customer customer, string[] modifiedField)
    {
        LinkedList<ValidationErrorInfo> errors = new();
        if (Array.IndexOf(modifiedField, "CustomerName.Contact.Phone") > -1
            && customer.CustomerName.Contact.Phone?.StartsWith("000", StringComparison.OrdinalIgnoreCase) == true)
        {
            errors.AddLast(new ValidationErrorInfo
            {
                fieldName = "CustomerName.Contact.Phone",   // exact metadata path so the client maps it to the field
                message = "Phone number must not start with 000!"
            });
        }
        return Task.FromResult(errors.AsEnumerable());
    }
}
```

`modifiedField` contains the field paths checked for the row (for inserts, all non-auto-generated fields; for
updates, the changed fields). `ChangeType` and `Original` are available on `BaseValidator<T>`. Returning the exact
metadata field path (`CustomerName.Contact.Phone`) is required for the client to display the error under the
nested input; the validator in `RIAppDemo.BLL/Validators` does this, as does `DynamicItemValidator` for blank
required strings and negative numbers.

### 5.6 Service methods (`[Invoke]`)

Mark a method on the domain service with `[Invoke]`. It may be sync or async, return a value or `void`/`Task`,
and accept scalar, array and complex-type parameters (out parameters are not supported; `byte[]` is supported).
Names must be unique (no overloads). The client receives typed methods in `ISvcMethods` / `ctx.serviceMethods`
(and untyped contexts get them by name at runtime).

```csharp
[AllowAnonymous]
[Invoke]
public string TestInvoke(byte[] param1, string param2)
{
    IHostAddrService ipAddressService = ServiceContainer.GetRequiredService<IHostAddrService>();
    // ...
    return $"param2: {param2}";
}

[Invoke]
public byte[] TestComplexInvoke(AddressInfo info, KeyVal[] keys)
{
    // complex and array parameters are supported
    return BitConverter.GetBytes(DateTime.Now.Ticks);
}

[Invoke]
public DynamicFieldInfo[] AddField(DynamicFieldInfo field)
{
    DynamicFieldInfo[] schema = _store.AddField(field);
    MetadataHelper.ClearMetadataCache(typeof(DynamicDataService));
    return schema;
}
```

Client:

```ts
const ctx = new adwDB.DbContext();
await ctx.initialize({ serviceUrl: '/api/demo', http });
const text = await ctx.serviceMethods.TestInvoke({ param1: [1, 2, 3], param2: 'hello' });
const bytes = await ctx.serviceMethods.TestComplexInvoke({
  info: { AddressId: 1, AddressLine1: '1 Main St', City: 'Seattle', StateProvince: 'WA', CountryRegion: 'US' },
  keys: [{ key: 1, val: 'one' }]
});
```

Complex arguments are serialized by the client with the parameter's `dataType` (`None` → JSON string); the server
deserializes them with the configured serializer (`PropertyNameCaseInsensitive = false` in the demo, so match
property casing, e.g. `Name`, `DataType` for `DynamicFieldInfo`).

### 5.7 Authorization

Authorization attributes are evaluated by `Authorizer<TService>` at three levels: service class, data manager
class, and method. The demo uses ASP.NET Core attributes:

- `[Authorize]` — requires an authenticated user (optionally roles/policy).
- `[AllowAnonymous]` — allows the method without service authentication (e.g. `RIAppDemoServiceEF.ReadProductModel`,
  `ReadProductCategory`, `TestInvoke`).
- `[AuthorizeRoles("Admins", ...)]` — requires one of the listed roles (`RIAppDemoServiceEF.ADMINS_ROLE`).
- `[OverrideAuthorize]` / `[OverrideAuthorize("PolicyName")]` — replaces inherited authorization at that level.
- Policies are registered in `Startup`: `options.AddPolicy("RequireUpdateRights", policy => policy.RequireClaim("Permission", "CanUpdate"))`;
  `ProductDM.Update` uses `[Authorize(Policy = "RequireUpdateRights")]`.

The current host is a **development stub**: `Startup.ConfigureServices` supplies a hard-coded `ClaimsPrincipal`
with roles `Admins`/`Users`, claim `Permission=CanUpdate`, name `DUMMY_USER` (via `options.GetUser = getCurrentUser`
for all demo services). There is no login flow and no UI permission gating. To customize, implement
`IAuthorizer<TService>` and register it via `options.TryAddScoped<IAuthorizer<TService>, MyAuthorizer>()` (or
replace it), or configure ASP.NET Core policies/claims in `Startup`. `GET /api/demo/permissions` returns per-set
`canAddRow`/`canEditRow`/`canDeleteRow`/`canRefreshRow` flags derived from the authorizer.

### 5.8 Auditing, errors and disposal

- **Change tracking (auditing)**: set `isTrackChanges="True"` on a DbSet in metadata and override
  `OnTrackChange(string dbSetName, ChangeType changeType, string diffgram)` in the domain service.
  `RIAppDemoServiceEF.OnTrackChange` logs the user and the diffgram (XML of old/new field values) through
  `ILogger<RIAppDemoServiceEF>`; the `Product` DbSet is tracked.
- **Error logging**: override `OnError(Exception ex)` in the domain service. The demo services log through
  `ILogger<T>` (`RIAppDemoServiceEF`, `FolderBrowserService`, `DynamicDataService`). The
  `Extensions.Logging.RollingFile` provider is wired in `Startup.ConfigureServices` via
  `services.AddLogging(logging => logging.AddFile(options => ...))`, with `FileLoggerOptions` bound from
  `FileLoggingOptions` in `Application/appsettings.json`; relative `LogDirectory` (`App_Data/Logs`) resolves against
  the content root, so files are written to `Application/App_Data/Logs/log-YYYYMMDD_NNNNN.txt` (XML fragments, UTF-8
  without BOM, flushed in batches per `FlushPeriod`, default configured 2 s). The provider builds with
  `TreatWarningsAsErrors`.
- **Friendly messages**: override `GetFriendlyErrorMessage(Exception ex)` to control text sent to clients; by
  default `ex.GetFriendlyMessage()` is used.
- **Disposal**: override `protected virtual void Dispose(bool isDisposing)` in the service to release resources;
  `EFDomainService` disposes a context it created itself. Request-scoped handlers/containers are disposed by DI.

---

## 6. Code generation and metadata workflow

Code generation is enabled only in the `Development` environment (`Application/Utils/CodeGenConfig.cs`;
`CodeGenFactory` throws `ERR_CODEGEN_DISABLED` otherwise). While backend and frontend are running, use the dev
proxy or backend URL:

| URL | Output |
|---|---|
| `GET /api/demo/ts` | TypeScript client models for `RIAppDemoServiceEF` (`ClientApp/projects/client-app/src/db/adwDB.ts`). |
| `GET /api/folders/ts` | TypeScript client models for `FolderBrowserService` (`folderDB.ts`). |
| `GET /api/demo/xaml?isDraft=true` | Draft XML metadata derived from the EF model. |
| `GET /api/demo/xaml?isDraft=false` | Runtime XML metadata (from `MainDemo.xml`). |
| `GET /api/demo/csharp` | Generated C# CRUD method templates. |
| `GET /api/demo/code?lang=ts\|xaml\|csharp` | Same outputs via a single route. |

Typical workflow when adding or changing an EF entity/field:

1. Update the EF model (`RIAppDemo.DAL/EF/*`) and context mapping.
2. If needed, generate a draft with `GET /api/demo/xaml?isDraft=true` and merge the new fields/associations into
   `RIAppDemo.BLL/Metadata/MainDemo.xml` (embedded resource; remember handler/validator type attributes).
3. Add/update the data manager (`[Query]`, `Insert`/`Update`/`Delete`, `[Refresh]`), validator, and any service
   `[Invoke]` methods.
4. Rebuild/restart the backend and regenerate the TypeScript client:
   `GET http://127.0.0.1:4200/api/demo/ts` → save to `ClientApp/projects/client-app/src/db/adwDB.ts`
   (or `folderDB.ts` for `/api/folders/ts`). Do not hand-edit generated files.
5. Rebuild the app (`npx ng build ClientApp`). `jriapp-lib` only needs rebuilding if you changed
   `projects/jriapp-lib/src/`.

`options.ClientTypes` in `AddEFDomainService`/`AddDomainService` lists extra C# model types to include in
TypeScript generation; types used as `[Invoke]` parameters/results are included automatically. Client model
attributes (`RIAPP.DataService.Annotations.CodeGen`): `[Dictionary(KeyName=..., DictionaryName=...)]`,
`[List(ListName=...)]`, `[Comment(Text=...)]`, `[TypeName("I...")]`, `[Extends(...)]` control generated
interfaces/lists/dictionaries/enums (see `RIAppDemo.BLL/Models/*` and `adwDB.ts`).

Regenerating checked-in client files from PowerShell (backend and frontend dev proxy running):

```powershell
# fetch through the Angular dev proxy (or use http://127.0.0.1:5000 / https://127.0.0.1:5001)
Invoke-WebRequest -Uri 'http://127.0.0.1:4200/api/demo/ts' `
  -OutFile 'ClientApp/projects/client-app/src/db/adwDB.ts'
Invoke-WebRequest -Uri 'http://127.0.0.1:4200/api/folders/ts' `
  -OutFile 'ClientApp/projects/client-app/src/db/folderDB.ts'

# inspect the EF-derived draft vs the runtime XML metadata
Invoke-WebRequest -Uri 'http://127.0.0.1:4200/api/demo/xaml?isDraft=true' -OutFile "$env:TEMP\MainDemo.draft.xml"
Invoke-WebRequest -Uri 'http://127.0.0.1:4200/api/demo/xaml?isDraft=false' -OutFile "$env:TEMP\MainDemo.runtime.xml"
```

Or with curl:

```bash
curl -fsS http://127.0.0.1:4200/api/demo/ts -o ClientApp/projects/client-app/src/db/adwDB.ts
curl -fsS http://127.0.0.1:4200/api/folders/ts -o ClientApp/projects/client-app/src/db/folderDB.ts
```

Merge only intentional schema changes from the draft into `MainDemo.xml`; the runtime `/ts` generator renders from
`MainDemo.xml` (`GetMetadata()`), not directly from the EF model. Review the generated diff before building the app;
`ComplexTypeTests` compares generated TypeScript against `ClientApp/projects/jriapp-lib/src/lib/jriapp_db/*.fixture.ts`
after intentional generator changes.

For schema that is defined at runtime instead of XML/EF, see section 7.

---

## 7. Dynamic metadata and dynamic entities

The dynamic demo is a complete worked example of runtime metadata and runtime entities. It has two related
`Expando`-typed sets and demonstrates associations, navigation fields, client-calculated fields and an expandable
detail subgrid:

- **Server store** (`RIAppDemo.BLL/DataServices/DynamicStore.cs`): parent table `DynamicItem` (schema
  `List<DynamicFieldInfo>` + rows `List<Expando>`) and child table `DynamicItemDetail` (fixed schema fields
  `ItemId`, `Description`, `Quantity`, `UnitPrice` + rows). State is persisted to
  `Application/App_Data/dynamic-demo.json` (or kept in memory when constructed without a directory in tests) as
  `Schema`/`Rows`/`NextId` plus `DetailSchema`/`DetailRows`/`NextDetailId`. A legacy parent-only file is loaded
  preserving its parent schema/rows and has the seeded detail table added automatically. The store validates field
  names/types/ranges/regex, backfills new parent fields, strips removed parent keys, assigns `Id`/`ModifiedDate` on
  commit, and persists atomically (`CommitAllChanges`/`CommitDetailChanges`); `Delete` cascades to child rows and
  `ResetSchema` restores both seeded tables. Seed: 8 parent rows (`Name`, `Quantity`, `Price`, `Active`,
  `LaunchDate`) and 10 detail rows (parents `Delta Module` Id 4 and `Eta Relay` Id 7 intentionally have none).
- **Service** (`DynamicDataService`): `GetDesignTimeMetadata` builds `DynamicItem` and `DynamicItemDetail` DbSets,
  association `DynamicItemDetail_DynamicItem` (`DynamicItem.Id` -> `DynamicItemDetail.ItemId`,
  `childToParentName="Item"`, `parentToChildrenName="Details"`, `onDeleteAction=Cascade`), and calculated fields
  `DynamicItem.StockValue` (`Quantity,Price`) and `DynamicItemDetail.LineTotal` (`Quantity,UnitPrice`). The metadata
  builder adds the `Item`/`Details` navigation fields automatically. `DynamicItemDM` implements parent
  `ReadDynamicItems`/`Insert`/`Update`/`Delete`/`RefreshDynamicItem`; `DynamicItemDetailDM` (separate handler type)
  implements `ReadDynamicItemDetails`/CRUD/`RefreshDynamicItemDetail`; `DynamicItemValidator` validates both sets
  (blank required strings, negative numbers). `[Invoke]` methods `AddField`, `RemoveField`, `ResetSchema` mutate the
  parent schema (the detail schema is fixed), call `MetadataHelper.ClearMetadataCache(typeof(DynamicDataService))`,
  and `ResetSchema` resets both tables. `AfterExecuteChangeSet` writes generated `Id`/`ModifiedDate` back into the
  submitted parent and detail expando rows so both sets get `serverKey`/refreshed values.
- **Query helper** (`DynamicQueryHelper`): framework Dynamic LINQ cannot compare boxed `object` values or call
  string methods on `IQueryable<Expando>` (`Contains`/`Gt` fail), so handlers apply metadata-aware in-memory
  filter/sort/paging with case-insensitive string comparisons and primary-key tie-breakers. It validates fields and
  operators like the framework query pipeline and returns `QueryResult<Expando>` with `totalCount`. It rejects
  `Calculated`/`Navigation` fields (excluded from results); `ServerCalculated` fields are allowed if populated.
- **Registration**: `DynamicDataServiceConfig.AddDynamicDemoService` registers the singleton `DynamicStore` and
  `AddDomainService<DynamicDataService>`; `DynamicDataServiceController` maps `/api/dynamic`.
- **Client** (`DynamicService`, `DynamicComponent`, `DynamicRecordDialogComponent`,
  `DynamicSchemaDialogComponent`): raw `DynamicDbContext extends DbContext` (no generated code), metadata-driven
  table/dialog/schema editor, `reinitialize()` after schema changes. `DynamicService` initializes both sets,
  registers `StockValue`/`LineTotal` with `defineCalculatedField`, caches per-parent `ChildDataView`s over the
  association, loads details with `ReadDynamicItemDetails`, and clears detail state on parent page/search/sort/
  Refresh/Reject/Submit/schema/reinitialize. `DynamicComponent` has a first expander column, a `StockValue` column,
  a `Details` count column (loaded rows from the `Details` navigation), conditional sortable headers, and a nested
  read-only expanded-row subgrid (Description, Qty, Unit price, Line total, Item) with loading/error/empty states.
  The schema dialog emits operations; the workspace confirms discarding pending changes, invokes, reinitializes,
  refreshes fields/search fields/metadata JSON and reloads page 0. See sections 4.5 and 4.8 for client examples.

Example detail query sent when a parent row is expanded (`DynamicItemDetail`, `ItemId = 1`):

```json
{
  "dbSetName": "DynamicItemDetail",
  "queryName": "ReadDynamicItemDetails",
  "pageIndex": -1,
  "pageSize": 50,
  "pageCount": 1,
  "isIncludeTotalCount": false,
  "filterInfo": { "filterItems": [{ "fieldName": "ItemId", "kind": "Equals", "values": ["1"] }] },
  "sortInfo": { "sortItems": [{ "fieldName": "Id", "sortOrder": "ASC" }] },
  "paramInfo": { "parameters": [] }
}
```

The response contains `columns` for `Id`, `ModifiedDate`, `ItemId`, `Description`, `Quantity`, `UnitPrice` (not the
calculated `LineTotal` or navigation `Item`) and two seeded rows for parent 1; parent 4 returns zero rows. The
client's detail view sorts by `Id ASC` and computes `LineTotal` from the registered getter.

To build a similar feature:

1. Decide how metadata is stored (code-built from a config/store, or XML if static).
2. If schema can change at runtime, clear the metadata cache after mutations; rebuild `RunTimeMetadata` on the next
   request. Remember that `MetadataHelper` caches by domain service CLR type, so rebuild includes all sets and
   associations.
3. Use `Expando` as the entity type and implement handlers for `Query`, `Insert`/`Update`/`Delete`, `Refresh`; use a
   separate handler type per set when each set has its own `[Query]`, write generated keys back in
   `AfterExecuteChangeSet`, and call `MetadataHelper.ClearMetadataCache` after schema changes.
4. On the client, create a concrete context (`class MyDbContext extends DbContext {}`), initialize it, read
   `dbSet.getFieldInfos()` for columns/controls, register `Calculated` fields with `defineCalculatedField`, access
   fields by name (`item[fieldName]`), navigate loaded relationships via metadata navigation fields or
   `ChildDataView`, and dispose/recreate the context after metadata changes.
5. Keep field wire models compatible with the case-sensitive server serializer (the demo uses PascalCase
   properties on `DynamicFieldInfo`; fields in `Invoke` complex arguments must match that casing).

Current limitations of the dynamic demo: parent + child sets only (`DynamicItem` and `DynamicItemDetail`); flat scalar
fields on the parent (`String`, `Integer`, `Decimal`, `Bool`, `Date`, `DateTime`) and fixed scalar fields on the
child; no nested/complex fields, user-authored calculated field formulas, detail schema editing, or schema
rename/reorder/type change (schema ops for the parent are add, remove and reset); navigation `Details` count
reflects loaded rows only (no server-calculated aggregate); records are stored in the JSON file, not PostgreSQL.
Association navigation, client-calculated fields (`StockValue`, `LineTotal`) and the read-only expandable detail
subgrid are implemented.

---

## 8. Testing, builds and troubleshooting

### Test commands and baselines

| Suite | Command | Current result |
|---|---|---|
| Library specs | `cd ClientApp; npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` | 341 passed |
| App specs | `cd ClientApp; npx ng test ClientApp --watch=false --browsers=ChromeHeadless` | 106 passed (48 existing + 34 dynamic + 24 Customers) |
| Backend tests | `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` | 54 passed, 2 skipped (56 passed with both PostgreSQL env vars set) |

`PostgresTests` is skipped unless `JRIAPP_TEST_POSTGRES` is set to a connection string for a **local**
disposable PostgreSQL database named `jriapp_*` other than `jriapp-demo-db` (e.g. `jriapp_test`; it refuses
anything else) and creates/inserts/deletes rows. `PostgresDemoTests` is skipped unless
`JRIAPP_TEST_POSTGRES_DEMO` points at the seeded local `jriapp-demo-db` and performs read-only baseline/computed
column checks. `PostgresModelTests` checks the PostgreSQL model mappings/computed columns/defaults without a
database. Other tests need no database; `TestService` builds EF models in memory with the Npgsql provider.
`RIAPP.DataService.Tests` references `RIAppDemo.BLL` for the dynamic demo tests and demo context tests
(`DynamicMetadataTests.cs`: 11 tests covering metadata cache invalidation, parent/detail store schema/seed/reset/
legacy migration/commit/cascade, query helper for parent and detail rows, runtime metadata with two sets/association/
navigation/calculated fields, and the validator). `ComplexTypeTests` compares generated TypeScript against snapshots in
`ClientApp/projects/jriapp-lib/src/lib/jriapp_db/*.fixture.ts` and writes actual output to the test output folder —
copy it back after an intentional generator change.

### Angular test notes

- Specs use `fakeAsync`. Framework work queued through `Utils.queue.enque` (HTTP requests, submits) runs on
  `setTimeout(0)`; call `tick()` before asserting and drain timers with `tick()`/`flush()` to avoid "N timer(s)
  still in the queue". The library's `projects/jriapp-lib/src/test.ts` resets the shared `Utils.queue` after each
  spec (the app test entry loads `zone.js/testing` via `src/test.ts`). All app directives use signal inputs
  (`input()`/`input.required()`) and `effect()`; `BindDirective` creates its `Binding` synchronously in
  `ngOnInit` and is standalone. See `directives/bind.directive.spec.ts`,
  `directives/datasource.directive.spec.ts`, `directives/table-jriap.directive.spec.ts`.
- Components/directives declared in an `NgModule` must be `standalone: false` (Angular 19 defaults to standalone).
  `BindDirective` and `DataSourceDirective` are standalone and imported in `AppModule.imports`; `TableJriapDirective`
  remains NgModule-declared (also signal-based input/effect).
- `jriapp-lib` has no global configuration or debug diagnostics: `jriapp_config`, `Config`, `DebugLevel`, `IConfig`,
  `JRIAppConfig`, `DEBUG_LEVEL` and `DEBUG`/`Utils.debug` (`utils/debug.ts`) were removed, and debug call sites were
  stripped from binding/event helpers. `index.html` and `main.ts` define no JRIApp config global.
- HTTP flows can be tested with `HttpClientTestingModule`/`HttpTestingController` (`http.expectOne('/api/dynamic/metadata/')`
  etc.; the framework appends a trailing slash to action URLs). See `services/dynamic.service.spec.ts`:

```ts
it('initializes the dynamic service from metadata', fakeAsync(() => {
  const service = new DynamicService(null as any, http, messageService);
  tick();
  const metaReq = httpMock.expectOne('/api/dynamic/metadata/');
  expect(metaReq.request.method).toBe('GET');
  metaReq.flush(metadataPayload());   // includes both DbSets, association, calculated fields
  tick();
  expect(service.fields.map(f => f.fieldName)).toContain('StockValue');
  expect(service.detailFields.map(f => f.fieldName)).toContain('LineTotal');
}));
```

- Detail query specs flush the detail response after `tick()` and then assert the `ChildDataView` projection:

```ts
service.loadDetails(parent);
tick();
const req = httpMock.expectOne('/api/dynamic/query/');
expect(req.request.body.filterInfo.filterItems).toEqual([
  { fieldName: 'ItemId', kind: 'Equals', values: ['1'] }
]);
req.flush(detailResponse([detailRow(1, 1, 'Standard finish', 2, 19.99)]));
tick();
expect(service.getDetailsView(parent)!.items.map((d: any) => d.Id)).toEqual([1]);
```
- Dialog/component specs instantiate components directly with stubbed services and `ChangeDetectorRef` stubs (see
  `dynamic-record-dialog.component.spec.ts`, `dynamic.component.spec.ts`).
- The app compiles against `dist/jriapp-lib` (`tsconfig.json` paths map `jriapp-lib` there), so run
  `npx ng build jriapp-lib` after changing the library before building/testing the app.

### Backend test notes

- `RIAPP.DataService.Tests` exposes framework internals (`InternalsVisibleTo`); tests drive them through
  `TestService` (`EFDomainService<DbContext>`), `RequestCallContext`, `RequestContext`, `DynamicMetadataTests`.
- Add `--filter "FullyQualifiedName~DynamicMetadataTests"` to run one class.

### Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Cannot find module 'jriapp-lib'` in the dev server | `dist/jriapp-lib` was rebuilt/removed while `ng serve` was running. Restart `npm start` (it rebuilds the library first). |
| Requests fail with connection errors | Backend not running on `https://127.0.0.1:5001`, or proxy target changed from `127.0.0.1`. Both processes must run. |
| `ng build` says "Cannot determine project" | Use `npx ng build ClientApp` or `npx ng build jriapp-lib` (project names are case-sensitive). |
| Dynamic demo schema changes do not appear | Client context still has old metadata. Use the Schema dialog (it calls `reinitialize()`), or dispose/recreate the `DbContext`. Server metadata is cached by service type until `MetadataHelper.ClearMetadataCache` is called. |
| Dynamic demo data looks wrong after manual API tests | Delete `Application/App_Data/dynamic-demo.json` or run **Schema → Reset schema** (invokes `ResetSchema`) to restore the seeded state: 8 parent rows + 10 detail rows (9 parent metadata fields including calculated `StockValue` and navigation `Details`). |
| Dynamic calculated field throws "is not initialized" | Register the getter after `ctx.initialize` with `defineCalculatedField` (generated sets have `define<Field>Field` helpers; raw dynamic sets must loop metadata `fieldType === 'Calculated'` fields and call `defineCalculatedField` themselves; see section 4.8). |
| Dynamic detail subgrid is empty or parent `Details` count stays 0 | Navigation fields only resolve rows currently loaded in the child DbSet. Expand a parent to load `DynamicItemDetail` via `ReadDynamicItemDetails` (`ItemId Equals <parent Id>`); the parent `Details` count reflects loaded rows only, not a server aggregate. Check the `DynamicItemDetail_DynamicItem` association in metadata and that the query has `pageIndex=-1` and `isClearPrevData=false`. |
| Calculated/navigation column cannot be sorted | `DynamicQueryHelper` rejects fields where `GetIsIncludeInResult()` is false (`Calculated`, `Navigation`). Render plain non-sortable `<th>` headers for those fields (`isSortableField(field)`); only `None`/`ServerCalculated` fields are server-sortable. |
| Dynamic detail schema cannot be edited | The `DynamicItemDetail` schema is fixed/seeded; the Schema dialog edits only `DynamicItem` scalar fields. Use `ResetSchema` to restore both tables; adding a parent field named `Details`/`StockValue` (or another metadata-generated field) is rejected. |
| Product creation fails with date range validation | `SellStartDate` must be between `2000-01-01` and `2025-01-01`; new rows default to `2000-01-01`. |
| Customer count is not 440 after manual tests | Delete test customers created during probes; 440 is the AdventureWorksLT baseline. |
| File logger produces no files | Check `Application/App_Data/Logs` (or the configured `FileLoggingOptions:LogDirectory`; relative paths resolve against the content root). The provider is wired in `Startup` and flushes in batches every `FlushPeriod` (2 s), so wait a moment after the log line; check the content root/path, permissions, and console output (background write errors are swallowed). |
| Codegen URLs fail in non-Development | Code generation is intentionally disabled outside `Development` (`CodeGenConfig`). |
| `dotnet test AngularTest.sln` runs nothing | The test project is not in the solution; run `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`. |
| Production build reports initial bundle exceeded budget | Current build is 2.06 MB vs the 2.00 MB budget (non-fatal warning, exit 0). Adjust budgets in `angular.json` or reduce bundle size if needed. |
| Console font warnings from PrimeNG theme | Pre-existing harmless theme font warnings in some browsers; not caused by app code. |

---

## 9. Feature availability: old guide vs current implementation

The old `jRIAppTS` guide describes a browser framework built around jQuery/RequireJS and its own UI controls.
This repository keeps the **data-layer architecture and server model** but replaces the UI layer with Angular and
PrimeNG. Use this mapping when reading the old guide:

| Old guide concept | Current implementation |
|---|---|
| `jriapp_shared.js` / `jriapp.js` / `jriapp_db.js` / `jriapp_ui.js` / `jriapp_langs.js` script bundles loaded with RequireJS | Angular workspace `ClientApp/` with npm packages; `jriapp-lib` (`jriapp_shared`, `jriapp_db`, `lang`) built by ng-packagr and imported as `import { ... } from 'jriapp-lib'`. No `jriapp_ui` bundle, no jQuery/Bootstrap/QTip/RequireJS/AMD. |
| `Application`, `Bootstrap`, `Command`, element views, data templates, data contents (`dynacontent`), MVVM view models | Not present. Use Angular components, services, Router, RxJS, Angular forms and PrimeNG 19 components. |
| `DataGrid`, `StackPanel`, `ListBox`, `DataForm` controls | Not present. Demo uses PrimeNG `p-table` with `TableJriapDirective` (`p-table[dbset]`), `p-paginator`, `p-dialog` + Angular reactive forms, `p-select`, `p-toggleswitch`, `p-tree`, `p-tabs`, `p-toolbar`, toasts/confirm dialogs. |
| `Binding` class + `data-bind` HTML attributes | `BindDirective` (`[bind]`/`bindPath`, `[bindMode]`, `[converter]`, `[converterParam]`) used with Angular `NgControl` inside an element carrying `[datasource]` (`DataSourceDirective`); legacy `bind="Path"` is also supported. `Binding` remains available as a library class. |
| `DataServiceController` with `[ActionName]` and `ValidateAntiForgeryToken` | Attribute-routed controller `DataServiceController<TService>` with `[Route("api/...")]` and `/metadata`, `/permissions`, `/query`, `/save`, `/refresh`, `/invoke`, `/ts`, `/xaml`, `/csharp`, `/code/{lang?}`; no antiforgery attributes. |
| `IDomainService` with `ServiceRefreshRow(RefreshInfo)` / `ChangeSet` types | Same interface shape with current names: `ServiceRefreshRow(RefreshRequest)`, `ChangeSetRequest`/`ChangeSetResponse`, `RefreshRequest`/`RefreshResponse`, `InvokeRequest`/`InvokeResponse`, `QueryRequest`/`QueryResponse`, `MetadataResult`, `Permissions`. |
| `DbContext<DbSets, ISvcMethods, IAssocs>` (old generic order) | `DbContext<TMethods, TAssoc, TDbSets>`; generated contexts use `DbContext<ISvcMethods, IAssocs, DbSets>`. `DbContext` is abstract; `initialize({ serviceUrl, http })` (no `permissions` parameter; permissions are not fetched automatically). |
| `[Insert]`, `[Update]`, `[Delete]` attributes on all CRUD methods | Data managers are discovered by method names (`Insert`/`InsertAsync`, `Update`/`UpdateAsync`, `Delete`/`DeleteAsync`); service-level CRUD methods use `[Insert]`/`[Update]`/`[Delete]`. `[Query]`, `[Refresh]`, `[Validate]`, `[Invoke]` attributes are required. |
| `ValidatorConfig` / `DataManagerConfig` registration | Handlers/validators are selected by `HandlerType` / `ValidatorType` in metadata (`SetHandlerType`/`SetValidatorType` in code). No separate validator/data-manager registration helpers. |
| `jriapp_ru` localization bundle | `lib/jriapp_ru.ts` exists in the library source but is not exported from `public-api.ts` and not loaded by the app; no localization setup in the demo. |
| Old `MainDemo2.xml`, old ManyToMany/SPA demo pages | Current metadata: `RIAppDemo.BLL/Metadata/MainDemo.xml` and `FolderBrowser.xml` (the folder tree still uses the `FileSystemObject` set via `/api/folders`); current pages: `/db` (Products, Customers, Dynamic, Product Categories, Product Models), `/tree`, `/about`. |

### Current feature checklist

Available:

- Client-side `DbContext` with multiple DbSets, unit-of-work submit/reject, change tracking, entity states and
  validation errors.
- Generated strongly typed clients from server metadata (`adwDB.ts`, `folderDB.ts`) and untyped runtime entities
  for dynamic metadata.
- `DataQuery` filtering/sorting/paging/prefetch cache, server-side query helpers, sub-results/extra info.
- `DataView` local filtering/sorting, `ChildDataView`, associations and navigation fields.
- Complex properties (EF owned types / metadata `Object` fields), calculated fields, server-calculated fields,
  concurrency tokens, associations.
- Client and server validation (metadata constraints, `[Validate]`, `BaseValidator<T>`), nested error paths.
- Refresh of single rows (`item._aspect.refresh()`), dialog Refresh actions.
- `[Invoke]` service methods with scalar/array/complex parameters, authorization attributes/policies.
- Code generation endpoints (Development only) for TypeScript, XML draft/runtime metadata, C# templates.
- Dynamic runtime metadata/entities demo (`/db/dynamic`) with two related `Expando` sets, associations/navigation
  fields (`Details`/`Item`), client-calculated fields (`StockValue`/`LineTotal`), expandable read-only detail
  subgrid, child CRUD API and legacy JSON migration.
- Read-only folder tree over `/api/folders`.

Not available in this codebase:

- Legacy UI framework (`jriapp_ui`, element views, data templates, data contents, `DataGrid`, `StackPanel`,
  `ListBox`, `DataForm`, `Command`, `Application`, `Bootstrap`).
- jQuery/Bootstrap/QTip/RequireJS/AMD loading.
- Login/authentication UI (auth is a hard-coded development principal).
- Automatic client permission loading/UI gating from `/permissions`.
- Active localization/i18n wiring (`jriapp_ru` is not exported/loaded).
- Rolling file logger wiring is configured in the host (`Extensions.Logging.RollingFile` via `Startup`, `FileLoggingOptions` in `appsettings.json`, files under `Application/App_Data/Logs`).
- Startup warm-up execution (`IWarmUp` is implemented/registered by services but not invoked by the host).
- SQL-backed dynamic schema (`/api/dynamic` stores its schema and rows in a JSON file).
- Dynamic nested/complex fields, user-authored calculated field formulas, detail schema editing, or schema
  rename/reorder/type-change (dynamic associations/navigation, built-in calculated fields and detail CRUD API are
  available; the detail subgrid UI is read-only).
