# Enhance dynamic demo — expandable detail rows with navigation and calculated fields

| | |
|---|---|
| **Date** | 2026-12-26 |
| **Status** | Implemented (2026-12-26) |
| **Area** | Backend: `RIAppDemo.BLL/DataServices/DynamicStore.cs`, `DynamicDataService.cs`, `DynamicQueryHelper.cs`, `DataManagers/DynamicItemDM.cs` (+ new detail handler), `Validators/DynamicItemValidator.cs`, `Models/DynamicFieldInfo.cs`; Frontend: `ClientApp/projects/client-app/src/services/dynamic.service.ts`, `services/dynamic.service.spec.ts`, `app/db-sample/dynamic/*`; docs `AGENTS.md`, `DOCS/user-guide.md` |
| **Task tracker** | [`2026-12-26 enhance dynamic-detail-subgrid-tasks.md`](2026-12-26%20enhance%20dynamic-detail-subgrid-tasks.md) |
| **Builds on** | [`2026-12-26 enhance dynamic-metadata-demo.md`](2026-12-26%20enhance%20dynamic-metadata-demo.md), [`2026-12-26 add sales-order-detail subgrid.md`](2026-12-26%20add%20sales-order-detail%20subgrid.md) |

## 1. Context (as of 2026-12-26, after `f2ce3d9`)

### 1.1 Current Dynamic workspace (`/db/dynamic`)

- The dynamic demo service (`/api/dynamic`, `DynamicDataService`) has **one** DbSet, `DynamicItem`, backed by
  dictionary (`Expando`) rows in `DynamicStore` (`Application/App_Data/dynamic-demo.json`, gitignored).
- Current live `/api/dynamic/metadata/` (verified today): `dbSets: [DynamicItem]`, `associations: []`, methods
  `ReadDynamicItems`, `AddField`, `RemoveField`, `ResetSchema`; `DynamicItem` has fixed system fields `Id`
  (`Integer`, PK 1, auto-generated, read-only) and `ModifiedDate` (`DateTime`, auto-generated, read-only) plus seeded
  schema fields `Name` (`String`, max 100), `Quantity` (`Integer`), `Price` (`Decimal`), `Active` (`Bool`),
  `LaunchDate` (`Date`, nullable). There are **8 seeded rows** (`Alpha Widget` … `Theta Switch`) and **no navigation
  or calculated fields**.
- `DynamicStore` holds one `_schema`, one `_rows`, one `_nextId`; `DynamicDataService.GetDesignTimeMetadata` adds only
  `BuildDbSetInfo()`; `DynamicItemDM` queries the one set and stages changes in one pending list; `DynamicQueryHelper`
  implements metadata-aware in-memory filter/sort/paging for `Expando` rows.
- `DynamicService` (`services/dynamic.service.ts`) wraps one concrete `DynamicDbContext` / one `_dbSet`, one query,
  one `fields` list, search/sort/paging/CRUD/schema invokes and `reinitialize()`. The workspace (`DynamicComponent`)
  renders one flat metadata-driven `p-table` (columns from `fields`, status + actions, paginator) with no expander
  column or expanded-row template.
- `DynamicFieldInfo` (`Name`, `DataType`, `IsNullable`, `MaxLength`, `Range`, `Regex`) supports scalar schema fields
  only; the schema dialog can add/remove/reset fields on `DynamicItem` only. `DOCS/user-guide.md` records the current
  limitation: *flat scalar fields only - no associations, nested/complex fields, calculated fields, or schema
  rename/reorder/type-change*.
- Existing tests: app **90** specs (dynamic 25: `DynamicService` 7, `DynamicRecordDialogComponent` 6,
  `DynamicSchemaDialogComponent` 4, `DynamicComponent` 8; Customers 23; plus 42 other), library **341**, backend
  **49 passed / 1 skipped**; builds pass (dev + production with pre-existing budget warning).

### 1.2 Framework support already available (verified against the code)

**Associations and navigation fields**

- `RIAPP.DataService/Core/Metadata/DesignTimeMetadata.cs` already has `Associations` (`AssocList`), and
  `RunTimeMetadataBuilder.ProcessAssociation` validates `parentDbSetName` / `childDbSetName` / `fieldRels` and
  automatically adds `Navigation` fields to the runtime metadata:
  - parent side: `parentToChildrenName` (type `Child[]`, read-only);
  - child side: `childToParentName` (type `Parent`, `dependentOn` = child FK fields, writable unless the FK is
    read-only).
- `MetadataResult` serializes `dbSets`, `associations`, `methods`, `serverTimezone`; live `/api/demo/metadata/` shows
  navigation fields (`SalesOrderDetail.SalesOrder`, `SalesOrderHeader.SalesOrderDetail`, `SalesOrderDetail.Product`)
  and association JSON.
- Client `DbContext._createDbSets` passes `childAssoc`/`parentAssoc` to each `DbSet`; `DbSet._buildEntityType`
  creates runtime `DynamicEntity` property descriptors for every metadata field, including `Navigation`
  (`_getNavFieldVal` / `_setNavFieldVal`) and `Calculated` (`_getCalcFieldVal`). `Association` indexes loaded rows and
  `ChildDataView` projects children for one `parentItem` through an association — the same pattern already used by
  Customers sales orders and the sales-order detail subgrid.
- **Caveat:** navigation fields only resolve rows currently loaded in the corresponding DbSet; `parent.Details` is
  empty until child rows are loaded. Child-to-parent `detail.Item` resolves when the parent row is loaded.

**Calculated fields**

- `Field.fieldType` supports `None`, `ClientOnly`, `Calculated`, `Navigation`, `RowTimeStamp`, `Object`,
  `ServerCalculated`. `Field.GetIsIncludeInResult()` excludes `Calculated`, `ClientOnly`, and `Navigation` from query
  results/saves; `ServerCalculated` is included.
- Client `Calculated` fields are read-only; the getter is registered after `DbContext.initialize` with
  `dbSet.defineCalculatedField(fullName, getFunc)` (or generated `define<Field>Field`). `dependentOn` lists item field
  names that notify the field when they change; `getFunc` is evaluated on access.
- Live proof: `SalesOrderDetail.ProductName` is `Calculated` (`dependentOn="ProductId"`), `CustomerName.Name` is
  `Calculated` (`dependentOn="CustomerName.FirstName,CustomerName.MiddleName,CustomerName.LastName"`), and
  `SalesOrderDetail.LineTotal` / `SalesOrderHeader.TotalDue` are `ServerCalculated`.
- For untyped dynamic sets there are no generated `define<Field>Field` helpers, so `DynamicService` must iterate
  metadata `fieldType === "Calculated"` fields and register getters by set/field name.
- `DynamicQueryHelper.ResolveField` rejects fields where `GetIsIncludeInResult()` is false, so `Calculated` and
  `Navigation` fields cannot be used in server `where`/`orderBy`; the dynamic workspace must not enable server sorting
  or search on those fields.

**PrimeNG 19 row expansion**

- Verified in the sales-order detail subgrid spec/implementation: `p-table` with `dataKey`, body context
  `let-expanded="expanded"`, `[pRowToggler]="row"`, `[expandedRowKeys]`, `rowExpandMode`, `(onRowExpand)` /
  `(onRowCollapse)`, and `<ng-template pTemplate="expandedrow" let-row>` work in installed PrimeNG 19.1/19.2.
- `TableJriapDirective` (`p-table[dbset]`) accepts `DataView`/`ChildDataView`; a nested `p-table` inside an expanded
  row works without directive changes (verified for Customers `SalesOrderDetail`).

### 1.3 Feasibility conclusion and gaps

- **Feasible without `jriapp-lib`, generated-code, or `MainDemo.xml` changes.** The framework already supports
  multiple metadata DbSets, associations, navigation fields, calculated fields, `ChildDataView`, and PrimeNG
  expansion.
- **Server gaps:** `DynamicStore`/`DynamicDataService` are single-table; need a second `DynamicItemDetail` set,
  association metadata, calculated field metadata, a separate handler for the detail query/operations (handler
  `[Query]` methods bind to every set using that handler type), change-set staging/commit across sets, and JSON
  persistence/migration or reseed for the new table.
- **Client gaps:** `DynamicService` is single-DbSet and has no calculated-field registration or detail view/query/cache;
  `DynamicComponent` has no expander column/expanded-row subgrid, and generic field rendering must classify
  `Navigation`/`Calculated`/`ServerCalculated` fields (navigation values are objects/arrays and must not be rendered
  through `formatDynamicValue` or enabled for server sort/search).

## 2. Goals

1. Extend the dynamic service/store with a child set `DynamicItemDetail` (FK `ItemId` -> `DynamicItem.Id`) and an
   association `DynamicItemDetail_DynamicItem` that exposes navigation fields `DynamicItem.Details` and
   `DynamicItemDetail.Item`.
2. Add calculated fields to demonstrate the framework feature:
   - `DynamicItemDetail.LineTotal` (`Decimal`, client `Calculated`, `dependentOn="Quantity,UnitPrice"`);
   - `DynamicItem.StockValue` (`Decimal`, client `Calculated`, `dependentOn="Quantity,Price"`).
3. Add an **expander column** as the first column of the dynamic master grid with expand/collapse icon buttons
   (`pi-chevron-right` / `pi-chevron-down`, `pRowToggler`, `aria-expanded`, tooltip/accessible label). Expanding a
   `DynamicItem` row loads its `DynamicItemDetail` rows from the backend (`ReadDynamicItemDetails`, filtered by
   `ItemId Equals`, sorted `Id ASC`, paging disabled) and shows them in a nested **read-only subgrid** inside the
   expanded row, projected through a cached `ChildDataView` over the association.
4. Surface navigation and calculated fields in the UI:
   - master grid shows calculated `StockValue` and a read-only `Details` count from `DynamicItem.Details` (loaded
     child rows);
   - detail subgrid shows calculated `LineTotal` and a read-only `Item` column from `DynamicItemDetail.Item` (parent
     name) alongside `Description`, `Qty`, `Unit price`.
5. Handle loading, empty, error, collapse/re-expand caching, multiple expanded rows, parent page/search/sort/refresh/
   reject/schema changes, stale responses, and `DynamicService.reinitialize()` cleanly.
6. Preserve existing dynamic CRUD, dialogs, search, sort, paging, schema add/remove/reset, metadata JSON viewer,
   unsaved-change guards, and other workspaces (`/db/products`, `/db/customers`, `/tree`, `/about`).
7. Add backend/client unit tests, browser verification, and update `AGENTS.md`, `DOCS/user-guide.md`, and spec §9.

## 3. Non-goals

- Editing, inserting, deleting, or refreshing individual `DynamicItemDetail` rows from the expanded subgrid
  (recommended initial scope: read-only subgrid; see §8.1). Detail CRUD in the store/handler may be included only if
  needed for seed/reset/schema behavior, not exposed in the subgrid.
- User-authored arbitrary calculated field formulas/expression editor. Calculated fields are built-in seeded metadata
  (`LineTotal`, `StockValue`); no formula parser is added to the schema dialog (see §8.4).
- Editing the `DynamicItemDetail` schema through the existing Schema dialog (recommended initial scope: detail schema
  is fixed/seeded; Schema dialog continues to add/remove/reset `DynamicItem` scalar fields; see §8.3).
- Server-calculated parent aggregates (`DetailCount` / `TotalAmount`) unless approved in §8.5; navigation `Details`
  reflects loaded rows only for the initial implementation.
- Changes to `jriapp-lib`, generated `adwDB.ts` / `folderDB.ts`, `MainDemo.xml` / `FolderBrowser.xml`, Products,
  Customers, Tree, About, or existing dynamic search/sort/paging/CRUD/schema behavior beyond detail-state resets.
- Persisting test data or changing the seeded `DynamicItem` baseline (8 rows, fields `Name`, `Quantity`, `Price`,
  `Active`, `LaunchDate`) except for adding deterministic seeded `DynamicItemDetail` rows.

## 4. UX design

### 4.1 Dynamic master grid with expander column

- Keep the page header (`Dynamic entities`, `DynamicItem - N fields - M records`), toolbar (search field/input/clear,
  New record, Refresh, Submit changes (N), Reject changes, Schema), busy overlay, metadata JSON card, paginator,
  record/schema dialogs, and existing guards.
- Master table gains a first **Expander** column (~2.75–3rem):
  - header cell blank with `aria-label="Expand"` (or visually hidden text);
  - body first cell contains an icon button:
    - collapsed: `pi pi-chevron-right`, label/tooltip `Expand item details`;
    - expanded: `pi pi-chevron-down`, label/tooltip `Collapse item details`;
    - `[pRowToggler]="record"`, `[attr.aria-expanded]="expanded"`, `type="button"`;
    - clicking the expander must not trigger row selection/edit/double-click editing (`stopPropagation`).
- Master table columns after the expander remain metadata-driven from the parent set, with read-only calculated
  `StockValue` and a `Details` column (loaded child count from `DynamicItem.Details`) displayed as formatted scalar
  values. `Navigation` fields are not rendered as generic scalar columns.
- `dataKey="Id"` (existing `primaryKeyField`) remains; bind `[expandedRowKeys]="expandedItemKeys"`,
  `rowExpandMode="multiple"` (recommended; see §8.7), `(onRowExpand)="onItemExpand($event.data)"`,
  `(onRowCollapse)="onItemCollapse($event.data)"`. Empty row `colspan` equals total visible columns (expander +
  fields + Status + Actions).
- Sortable headers only for sortable fields (`fieldType` `None` or `ServerCalculated`); `Calculated` and `Navigation`
  columns render non-sortable headers (server `DynamicQueryHelper` rejects them). Search field selector continues to
  use `getSearchableFields` (`fieldType === 'None'` and String).

### 4.2 Expanded row detail subgrid

- Use `<ng-template pTemplate="expandedrow" let-record>` rendering a full-width row below the item row with a nested
  read-only `p-table` bound to `detailsView(record)` (`ChildDataView` over the detail set):
  - recommended columns: **Description**, **Qty**, **Unit price** (`1.2-2`), **Line total** (`LineTotal`,
    right-aligned `1.2-2`), **Item** (`detail.Item?.Name`, navigation parent reference); optional `Id` only if useful
    (see §8.6);
  - rows sorted by `Id ASC` (deterministic);
  - no paginator, no selection, no edit/delete actions, no nested expander;
  - bounded scroll height (e.g., `scrollHeight="320px"`), horizontal scroll on narrow widths, `dataKey="Id"`,
    `styleClass="p-datatable-gridlines dynamic-details-table"`;
  - named `role="region"` wrapper with `aria-label` such as `Details for item Alpha Widget` / `Item details`.
- States inside the expanded row:
  - **loading**: inline spinner/text `Loading details...`; do not show empty message while loading;
  - **loaded with rows**: nested table shows details;
  - **loaded with zero rows**: `No details for this item.` (seed at least one parent with no details, e.g. `Delta
    Module`);
  - **error**: existing error toast plus inline `Could not load details.` (retry via collapse/re-expand; optional
    Retry button per §8.8).
- Collapsing hides the expanded row and returns the icon to chevron-right. Re-expanding reuses cached details with no
  extra request until parent state resets (recommended, §8.9); it must not duplicate rows or throw.

### 4.3 Interaction and lifecycle edge cases

- **Expand** sets the key, marks loading, clears the inline error, and calls
  `dynamicService.loadDetails(record)`; repeated expand clicks while in flight share one request.
- **Collapse** removes the key and stops showing loading/error for that row while keeping its cached view/rows for
  re-expand; other expanded rows stay expanded.
- **Multiple expanded rows**: each parent has its own cached `ChildDataView`; detail queries append/merge into the
  shared `DynamicItemDetail` DbSet (`isClearPrevData=false`) without clearing other parents' rows; each view filters by
  its own `parentItem` through the association.
- **Parent page/search/sort/Refresh/Reject/Schema change/reinitialize**: reset expanded keys, loading/error state,
  dispose cached detail views, clear the detail DbSet, invalidate pending detail responses. Parent grid reload then
  shows fresh rows; next expand queries fresh details. Unsaved parent changes guard flows remain unchanged.
- **New/unsaved parent row** (no numeric `Id` yet, or new/detached/deleted): expander is disabled or expansion is a
  no-op; no detail request is sent. After submit, the parent gets its server `Id` and becomes expandable.
- **Delete parent**: existing confirmation/delete flow unchanged; detail state for the deleted row resets and any
  cached details are cleared/reloaded on next parent refresh. If cascade delete is selected in §8.10, deleting a
  parent also removes its detail rows server-side on submit.
- **Rapid expand/collapse and stale responses**: generation token + in-flight map ignore results from before a
  reset/page change; aborted/stale requests never throw or populate stale rows.
- **Schema changes**: `AddField`/`RemoveField`/`ResetSchema` reinitialize the context; both parent and detail sets,
  calculated getters, views, expansion state, and detail cache are recreated/reset. `ResetSchema` restores seeded
  parent rows (8) and seeded detail rows.

### 4.4 Calculated and navigation field display

- **Calculated fields** are read-only, excluded from `getEditableFields`/`getSearchableFields`/record dialog and from
  server sort; displayed using `formatDynamicValue(value, field.dataType)` (Decimal -> `1.2-2` or existing 2-decimal
  formatting) in master and detail grids. Values update automatically when dependent scalar fields change (e.g.,
  editing `Quantity`/`Price` updates `StockValue`; editing detail `Quantity`/`UnitPrice` would update `LineTotal` if
  detail editing is later enabled).
- **Navigation fields**:
  - `DynamicItem.Details` — read-only loaded child rows; master `Details` column displays `record.Details?.length ??
    0` (or `—` before any details are loaded; refresh change detection after load/clear). This is intentionally the
    loaded count, not an authoritative server aggregate.
  - `DynamicItemDetail.Item` — read-only parent reference resolved from the loaded parent page; detail `Item` column
    displays `detail.Item?.Name ?? '—'`.
  - Navigation fields are excluded from generic scalar column loops, editable fields, search, and server sorting;
    metadata JSON viewer still shows their `fieldType: "Navigation"` entries.
- **Record dialog**: `getEditableFields` already filters `fieldType === 'None'`, so calculated/navigation fields are
  not editable; optional read-only calculated summary in the dialog is not required.

### 4.5 Accessibility and responsive

- Expander buttons are real `<button type="button">` elements with `aria-label`/`aria-expanded`, tooltips, native
  Enter/Space activation, and focus retained after toggling.
- Nested detail table has accessible name and visible headers; numeric columns right-aligned; loading/empty/error
  messages readable.
- Narrow layout: master table and nested detail table scroll horizontally inside their cards; no page-level
  horizontal overflow; toolbar wraps as today.
- Console stays free of errors (only pre-existing dev-server/angular info messages).

## 5. Technical design

### 5.1 Files (planned)

| Path | Change |
|---|---|
| `RIAppDemo.BLL/DataServices/DynamicStore.cs` | Generalize to multiple named tables (parent `DynamicItem` + child `DynamicItemDetail`) or add a detail table alongside the existing parent schema/rows; add detail schema/seed/rows/persistence/migration; `GetSchema(setName)`, `GetRows(setName)`, `GetById(setName, id)`, detail-by-parent query helper, `ResetSchema` restores both tables; commit changes for both sets (generated `Id`/`ModifiedDate`, optional cascade). Keep existing parent schema methods/API compatible where practical. |
| `RIAppDemo.BLL/DataServices/DynamicDataService.cs` | Build both `DbSetInfo`s (`DynamicItem`, `DynamicItemDetail`) from the store; add calculated field metadata (`StockValue`, `LineTotal`); add `Association` `DynamicItemDetail_DynamicItem`; register a separate detail handler; stage/commit changes for both sets; `AfterExecuteChangeSet` writes generated keys/timestamps back for both; schema invokes invalidate metadata cache and reset both tables. |
| `RIAppDemo.BLL/DataManagers/DynamicItemDM.cs` | Keep parent query/CRUD/refresh (`ReadDynamicItems`); adapt to store table API. |
| New `RIAppDemo.BLL/DataManagers/DynamicItemDetailDM.cs` (name TBD) | Separate `BaseDataManager<DynamicDataService, Expando>` for child set: `[Query] ReadDynamicItemDetails()` (filter/sort/page via `DynamicQueryHelper` using detail `DbSetInfo`), `Insert/Update/Delete(Expando)`, `[Refresh] RefreshDynamicItemDetail(...)`; separate handler type avoids query methods binding to both sets. |
| `RIAppDemo.BLL/DataServices/DynamicQueryHelper.cs` | Mostly unchanged; verify filtering by `ItemId Equals` and sorting `Id ASC` on the detail set; ensure non-includable calculated/navigation fields remain rejected for filter/sort. |
| `RIAppDemo.BLL/Validators/DynamicItemValidator.cs` | Reuse metadata-driven validator for both sets (it reads `RequestContext.CurrentRowInfo.GetDbSetInfo()`); add detail-specific rules only if needed (e.g., positive `ItemId`). |
| `RIAppDemo.BLL/Models/DynamicFieldInfo.cs` | Keep persisted scalar schema fields as-is; built-in calculated fields can be appended by `DynamicDataService.BuildDbSetInfo` (no schema-model change required unless §8.4/§8.3 approves schema-authored calculated/detail fields). |
| `RIAPP.DataService.Tests/DynamicMetadataTests.cs` (or new test file) | Extend tests for two sets, association/nav fields, calculated fields, detail query filter/sort/flags, store detail schema/rows/seed/reset/persistence/commit/cascade, metadata cache invalidation after parent schema change, validator behavior. |
| `ClientApp/projects/client-app/src/services/dynamic.service.ts` | Multi-DbSet initialization (`DynamicItem` + `DynamicItemDetail`), metadata fields per set, register calculated getters via `defineCalculatedField` after `ctx.initialize`; expose detail dbSet/fields; add detail `ChildDataView` cache, `getDetailsView(parent)`, `loadDetails(parent)` (`ReadDynamicItemDetails`, `ItemId Equals`, `Id ASC`, `isPagingEnabled=false`, `pageIndex=-1`, `isIncludeTotalCount=false`, `isClearPrevData=false`, dedupe/stale generation/loaded cache), `clearDetails()`; reset details/state on parent load/search/sort/refresh/reject/schema/reinitialize; export helpers (`formatDynamicValue` extended/classification `isSortableField`/`getDisplayFields`, `compareDetails`, `isDetailParentEligible`, calculated getters). |
| `ClientApp/projects/client-app/src/services/dynamic.service.spec.ts` | Extend metadata fixture with `DynamicItemDetail`, association, calculated fields, `ReadDynamicItemDetails`; test calculated registration/getters, detail query payload/filter/sort/flags, view caching/projection/order, multi-parent append, dedupe, clear/stale, reinitialize resets; keep existing helper/schema specs. |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.ts` | Add expansion state (`expandedItemKeys`, `detailLoading`, `detailErrors`, detail token), `detailsView(record)`, `isDetailLoading(record)`, `detailError(record)`, `onItemExpand`, `onItemCollapse`, `resetDetailState`, detail display helpers, `isSortableField`, parent/detail field classification, calculated/nav display helpers; reset on parent load/page/search/sort/refresh/reject/schema change; keep CRUD/dialog/guard flows. |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.html` | Add expander `<th>`/first `<td>` icon button (`pRowToggler`, chevrons, aria/tooltip, stopPropagation), `[expandedRowKeys]`, `rowExpandMode="multiple"`, `(onRowExpand)`/`(onRowCollapse)`; render parent calculated `StockValue`/`Details` columns and disable sorting on non-sortable fields; add `<ng-template pTemplate="expandedrow" let-record>` nested read-only `p-table` bound to `detailsView(record)` with loading/error/empty states and accessible region; update empty `colspan`/min-width. |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.scss` | Expander column/button styles, expanded row/container, nested detail table borders/numeric alignment/bounded scroll, loading/empty/error styles, responsive tweaks. |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.spec.ts` | Update stubs; add specs for expand/collapse, loading/error/empty helpers, multiple expanded keys, stale/clear/reset on page/search/sort/refresh/reject/schema, calc/nav display and sortable classification; keep existing 8 specs passing. |
| Optional `dynamic-schema-dialog/*` / `dynamic-record-dialog/*` | Only if §8.1/§8.3/§8.4 approves editable details, detail schema editing, or schema-authored calculated fields. |
| `AGENTS.md`, `DOCS/user-guide.md` | Update dynamic demo section (child set, association/nav fields, calculated fields, expandable detail subgrid, query/cache/reset behavior, seed rows/details, updated test counts, removed flat-only limitation). |

No changes expected to `jriapp-lib`, `TableJriapDirective`, generated `adwDB.ts`/`folderDB.ts`, `MainDemo.xml`, or
other workspaces.

### 5.2 Server design

**Data model / seed**

- Parent table `DynamicItem`: existing fields `Id`, `ModifiedDate`, `Name`, `Quantity`, `Price`, `Active`,
  `LaunchDate` + 8 seeded rows unchanged.
- Child table `DynamicItemDetail`: fixed system fields `Id` (`Integer`, PK 1, auto-generated, read-only),
  `ModifiedDate` (`DateTime`, auto-generated, read-only), plus scalar fields:
  - `ItemId` (`Integer`, non-nullable, FK -> `DynamicItem.Id`);
  - `Description` (`String`, non-nullable, maxLength 100);
  - `Quantity` (`Integer`, non-nullable);
  - `UnitPrice` (`Decimal`, non-nullable).
- Deterministic seed details (suggested; final counts recorded in §9): parent 1 (`Alpha Widget`) 2 details, parent 2
  (`Beta Gadget`) 1, parent 3 (`Gamma Sensor`) 3, parent 4 (`Delta Module`) **0** (empty-state test), parent 5 1,
  parent 6 2, parent 7 0, parent 8 1 (10 details total). IDs sequential 1..N.
- `DynamicStore` JSON shape extension: keep existing `Schema`/`Rows`/`NextId` for `DynamicItem` or move to a `Sets`
  map with legacy fallback; when an old `dynamic-demo.json` lacks detail data, seed detail table (and/or document
  deleting/resetting the file). `ResetSchema` restores both parent and detail seeded state.

**Metadata**

- `DynamicDataService.GetDesignTimeMetadata` adds both sets:
  - `DynamicItem`: existing fixed + schema fields plus calculated `StockValue`:
    ```csharp
    new Field {
        fieldName = "StockValue", dataType = DataType.Decimal,
        fieldType = FieldType.Calculated, dependentOn = "Quantity,Price"
    }
    ```
  - `DynamicItemDetail`: fixed `Id`/`ModifiedDate` + `ItemId`/`Description`/`Quantity`/`UnitPrice` plus calculated
    `LineTotal`:
    ```csharp
    new Field {
        fieldName = "LineTotal", dataType = DataType.Decimal,
        fieldType = FieldType.Calculated, dependentOn = "Quantity,UnitPrice"
    }
    ```
  - Association:
    ```csharp
    new Association {
        name = "DynamicItemDetail_DynamicItem",
        parentDbSetName = "DynamicItem",
        childDbSetName = "DynamicItemDetail",
        childToParentName = "Item",
        parentToChildrenName = "Details",
        fieldRels = { new FieldRel { parentField = "Id", childField = "ItemId" } }
        // onDeleteAction = DeleteAction.Cascade if approved in §8.10
    }
    ```
  - `RunTimeMetadataBuilder` adds `DynamicItem.Details` and `DynamicItemDetail.Item` navigation fields to runtime
    metadata automatically; do not declare them manually in field lists (duplicate nav field validation throws).
  - Parent `DbSetInfo`: paging enabled, pageSize 50 (unchanged). Detail `DbSetInfo`: `enablePaging = false` (or
    client query disables paging with `pageIndex=-1`; recommended both false/no paging).
  - `MetadataHelper.ClearMetadataCache(typeof(DynamicDataService))` remains called by `AddField`/`RemoveField`/
    `ResetSchema`; schema changes rebuild both sets.

**Handlers / queries / changes**

- Parent handler `DynamicItemDM`: `ReadDynamicItems`, insert/update/delete/refresh; adapt to store table API.
- Child handler `DynamicItemDetailDM` (separate handler type; handler `[Query]` methods bind to every set using that
  handler type): `[Query] ReadDynamicItemDetails()` returns `QueryResult<Expando>` using
  `DynamicQueryHelper.Query(store.GetDetailRows(), CurrentQueryInfo, detailDbSetInfo, ServiceContainer.DataHelper)`;
  client sends `ItemId Equals` and `Id ASC`; insert/update/delete/refresh stage child changes.
- `DynamicDataService` maintains pending changes per set (or stage methods take set name), commits parent + child in
  `ExecuteChangeSet`, and writes generated `Id`/`ModifiedDate` back into submitted expando rows in
  `AfterExecuteChangeSet` for both sets. If cascade delete is chosen, parent delete removes child rows in the same
  commit.
- `DynamicItemValidator` works for both sets because it resolves `DbSetInfo` from the current row info; validate
  required strings/non-negative numbers for child fields as well.
- Existing parent schema invokes (`AddField`, `RemoveField`, `ResetSchema`) remain; `AddField`/`RemoveField` affect
  `DynamicItem` scalar schema only; `ResetSchema` resets both tables. If detail schema editing is approved later, add
  separate set-aware invokes/UI (see §8.3).

### 5.3 Client `DynamicService` design

- `DynamicDbContext extends DbContext` stays generic; after `ctx.initialize`:
  - `this._dbSet = ctx.dbSets.getDbSet(DYNAMIC_DBSET_NAME)` (`DynamicItem`);
  - `this._detailDbSet = ctx.dbSets.getDbSet(DYNAMIC_DETAIL_DBSET_NAME)` (`DynamicItemDetail`);
  - register calculated getters for every metadata field with `fieldType === 'Calculated'`:
    ```ts
    dbSet.defineCalculatedField('StockValue', item => (Number(item['Quantity']) || 0) * (Number(item['Price']) || 0));
    detailDbSet.defineCalculatedField('LineTotal', item => (Number(item['Quantity']) || 0) * (Number(item['UnitPrice']) || 0));
    ```
    Use a small set/field map or exported getter functions; unknown calculated fields should not throw at
    registration unless accessed (or log/throw a clear initialization error).
  - expose `detailDbSet`, `detailFields`, `fields` for parent, and keep existing `dbSet`/`currentItem`/schema API.
- Detail view/query/cache state (mirroring `CustomerService` sales-order details):
  ```ts
  private _detailViews = new Map<number, ChildDataView<IEntityItem>>();
  private _detailRequests = new Map<number, Promise<IQueryResult<IEntityItem> | null>>();
  private _detailLoaded = new Set<number>();
  private _detailGeneration = 0;
  ```
  - `getDetailsView(parent: DynamicRecord | null | undefined): ChildDataView<IEntityItem> | null`
    - returns `null` if parent is not live/eligible or has no numeric `Id`;
    - returns cached view by parent `Id` (re-bind `parentItem` if needed);
    - otherwise creates `new ChildDataView<IEntityItem>({ association: ctx.associations.getDynamicItemDetail_DynamicItem(), fn_sort: compareDetails, refreshTimeout: 0, explicitRefresh: true })`, sets `parentItem = parent`, stores in map, returns it.
  - `loadDetails(parent): Promise<IQueryResult<IEntityItem> | null>`
    - validate parent; dedupe by parent `Id`; return cached loaded result without request if already loaded (or
      rely on view/cache per §8.9);
    - capture generation; create query on `detailDbSet.createQuery('ReadDynamicItemDetails')`:
      `isClearPrevData=false`, `isPagingEnabled=false`, `isIncludeTotalCount=false`, `pageIndex=-1`,
      `where('ItemId','Equals', parent.Id)`, `orderBy('Id','ASC')`;
    - after `query.load()`, ignore if generation changed, call `view.refreshSync()`, mark loaded, return result;
    - swallow `AbortError`/stale generation, rethrow real errors, delete in-flight entry in `finally`.
  - `clearDetails()`: increment generation, dispose/clear cached views, clear in-flight/loaded maps, clear
    `DynamicItemDetail` DbSet (`clear()` in try/catch); called whenever parent data reloads/replaces (page/search/sort/
    refresh/reject/schema/reinitialize) and when parent page is empty.
- Existing `load`/`sortChanged`/`refreshCurrentPage`/`setSearch`/`setSearchField`/`clearFilters`/`newRecord`/
  `deleteRecord`/`submit`/`reject`/`reinitialize` behavior preserved; parent reload paths call `clearDetails()` before
  loading fresh parent rows. `reinitialize()` disposes old context, clears detail/query state, re-initializes both
  sets/calculated getters, and rebinds events.
- Export pure helpers for tests/UI:
  - `isSortableField(field: IFieldInfo): boolean` (`field.fieldType === 'None' || field.fieldType === 'ServerCalculated'`);
  - `getDisplayFields(fields)` / classification helpers if useful (exclude `Navigation` from generic scalar columns);
  - `compareDetails(a, b)` (`Id` ascending, null-safe);
  - `isDetailParentEligible(parent)` (live, not detached/deleted/new, numeric `Id`);
  - `getDetailLineTotal(item)`, `getItemStockValue(item)` pure calculation functions used by getters/tests.

### 5.4 Component design (`DynamicComponent`)

- State:
  - `expandedItemKeys: { [key: string]: boolean } = {}`;
  - `detailLoading: { [id: number]: boolean } = {}`;
  - `detailErrors: { [id: number]: string } = {}`;
  - `detailToken = 0` (or service generation enough, component token for async callbacks).
- Methods/helpers:
  - `detailsView(record)` delegates to `dynamicService.getDetailsView(record)`;
  - `isItemDetailLoading(record)`, `detailError(record)`;
  - `onItemExpand(record)`: if ineligible return; set expanded key/loading/clear error; call `loadDetails`; on
    resolve/catch clear loading and set error `Could not load details.` on real failure if token current; mark for
    check;
  - `onItemCollapse(record)`: delete expanded key/loading/error display; keep cached view/rows for re-expand; do not
    affect other expanded rows;
  - `resetDetailState()`: clear expanded keys/loading/errors and bump token; call service `clearDetails()` where parent
    data reloads/replaces;
  - `isSortableField(field)` for template; `isNavigationField`/`isCalculatedField` helpers if template needs;
  - display helpers: `cellText(record, field)` (existing), `detailsCount(record)` (`record.Details?.length ?? 0`),
    `detailParentName(detail)` (`detail.Item?.Name ?? '—'`), `recordLabel` unchanged.
- Wire resets into existing parent flows: `load` (initial/page/search/sort), `onRefresh`, `onReject`, schema
  `runSchemaChange`/`reinitialize`, and after submit if parent data reloads/changes; keep existing unsaved-change
  guards, dialog flows, metadata viewer.
- Template sketch for the master table:

```html
<p-table #dt [dbset]="dbSet" dataKey="primaryKeyField"
         [expandedRowKeys]="expandedItemKeys"
         rowExpandMode="multiple"
         (onRowExpand)="onItemExpand($event.data)"
         (onRowCollapse)="onItemCollapse($event.data)" ...>
  <ng-template pTemplate="header">
    <tr>
      <th class="expander-header" aria-label="Expand"></th>
      <th *ngFor="let field of fields"
          [pSortableColumn]="isSortableField(field) ? field.fieldName : null">
        ...
      </th>
      <th>Status</th>
      <th class="actions-header">Actions</th>
    </tr>
  </ng-template>
  <ng-template pTemplate="body" let-record let-expanded="expanded">
    <tr ...>
      <td class="expander-cell">
        <button type="button" pButton pRipple
                class="p-button-rounded p-button-text p-button-sm expander-button"
                [pRowToggler]="record"
                [disabled]="!canExpand(record)"
                [attr.aria-expanded]="expanded"
                [attr.aria-label]="expanded ? 'Collapse item details' : 'Expand item details'"
                [pTooltip]="expanded ? 'Collapse details' : 'Expand details'"
                (click)="$event.stopPropagation()">
          <i class="pi" [ngClass]="expanded ? 'pi-chevron-down' : 'pi-chevron-right'"></i>
        </button>
      </td>
      <td *ngFor="let field of fields" ...>{{ ... }}</td>
      ...
    </tr>
  </ng-template>
  <ng-template pTemplate="expandedrow" let-record>
    <tr class="dynamic-details-row">
      <td [attr.colspan]="fields.length + 3">
        <div class="dynamic-details-container" role="region"
             [attr.aria-label]="'Details for item ' + recordLabel(record)">
          <div class="dynamic-details-loading" *ngIf="isItemDetailLoading(record)">
            <p-progressSpinner strokeWidth="4"></p-progressSpinner>
            <span>Loading details...</span>
          </div>
          <ng-container *ngIf="!isItemDetailLoading(record)">
            <div class="dynamic-details-error" *ngIf="detailError(record)">{{ detailError(record) }}</div>
            <p-table *ngIf="detailsView(record) as detailView"
                     [dbset]="detailView" dataKey="Id"
                     styleClass="p-datatable-gridlines dynamic-details-table"
                     [scrollable]="true" scrollHeight="320px"
                     [tableStyle]="{ 'min-width': '28rem' }">
              <ng-template pTemplate="header">
                <tr>
                  <th>Description</th>
                  <th>Qty</th>
                  <th class="number-header">Unit price</th>
                  <th class="number-header">Line total</th>
                  <th>Item</th>
                </tr>
              </ng-template>
              <ng-template pTemplate="body" let-detail>
                <tr>
                  <td>{{ detail.Description }}</td>
                  <td>{{ detail.Quantity }}</td>
                  <td class="number-cell">{{ detail.UnitPrice | number: '1.2-2' }}</td>
                  <td class="number-cell">{{ detail.LineTotal | number: '1.2-2' }}</td>
                  <td>{{ detailParentName(detail) }}</td>
                </tr>
              </ng-template>
              <ng-template pTemplate="emptymessage">
                <tr><td colspan="5" class="empty-message">No details for this item.</td></tr>
              </ng-template>
            </p-table>
          </ng-container>
        </div>
      </td>
    </tr>
  </ng-template>
</p-table>
```

- Notes:
  - `detailsView(record)` may return `null` for an invalid/new parent; guard nested table rendering with `*ngIf`.
  - Master table currently renders columns from `fields`; add explicit rendering/filters for calculated `StockValue`
    and navigation `Details` so nav fields do not go through generic scalar formatting; do not attach
    `pSortableColumn` for non-sortable fields. If `pSortableColumn` cannot be conditionally disabled cleanly in
    PrimeNG 19, render two header variants (`*ngIf="isSortableField(field)"` sortable vs plain).
  - Nested detail table is read-only; `TableJriapDirective` handles `ChildDataView`; `dataKey="Id"` on detail view.
  - CSS mirrors Customers detail subgrid: narrow expander, expanded row background/padding, nested table borders/
    numeric alignment, loading/error/empty styles, responsive horizontal scroll.
  - Existing double-click/row selection/edit behavior on master rows stays; expander button stops propagation so it
    never opens the record dialog.

### 5.5 Tests

- Backend (`RIAPP.DataService.Tests/DynamicMetadataTests.cs` or new `DynamicDetailTests.cs`):
  - store seeds both tables (parent 8, detail count/rows incl. a parent with 0), reset restores both, persistence
    round-trips both, legacy JSON fallback/migration;
  - metadata has both DbSets, association `DynamicItemDetail_DynamicItem` with `Item`/`Details`, navigation fields
    present, `StockValue`/`LineTotal` calculated fields with `dependentOn`, detail `enablePaging=false`; schema
    add/remove on parent still invalidates cache and preserves detail set;
  - `DynamicQueryHelper` on detail set filters `ItemId Equals`, sorts `Id ASC`, returns `QueryResult<Expando>`;
  - commit child insert/update/delete and generated `Id`/`ModifiedDate` writeback; parent insert/update/delete still
    works; cascade behavior if selected; validator rules on detail fields;
  - existing 7 dynamic tests remain passing/updated.
- Client service (`services/dynamic.service.spec.ts`):
  - extend metadata fixture with `DynamicItemDetail` fields, association, calculated fields, query method;
  - calculated getters (`StockValue`, `LineTotal`) compute correctly and update when dependent values change;
  - `getDetailsView` caches per parent id, sets `parentItem`, sorts by `Id ASC`, projects only that parent's rows;
  - `loadDetails` payload has `dbSetName: 'DynamicItemDetail'`, `queryName: 'ReadDynamicItemDetails'`, filter
    `ItemId Equals`, sort `Id ASC`, `pageIndex=-1`, `isIncludeTotalCount=false`, `isClearPrevData=false`; multiple
    parents append independently; in-flight dedupe; ineligible/new parent skips request; cached loaded state;
    `clearDetails` disposes/clears rows/views and ignores stale late responses; parent page/search/sort/refresh/
    reinitialize clears details; `isSortableField`/display helpers; existing helper/schema/reinitialize specs pass.
- Client component (`dynamic.component.spec.ts`):
  - update stubs for new service methods/state; keep existing 8 specs passing;
  - expand sets key/loading and calls `loadDetails`; resolve clears loading; reject/error sets inline error; collapse
    removes key and preserves other expanded rows/cache; multiple expanded keys independent; reset on parent
    load/search/sort/refresh/reject/schema change clears keys/loading/errors and calls `clearDetails`; ineligible/new
    parent does not expand; `detailsCount`/`detailParentName`/`isSortableField` helpers; template assertions for
    expander/aria/nested table if feasible.
- `jriapp-lib` tests unchanged (341); backend baseline becomes 49 pass / 1 skip + new tests.

## 6. Acceptance criteria

1. `/api/dynamic/metadata/` returns two DbSets (`DynamicItem`, `DynamicItemDetail`), association
   `DynamicItemDetail_DynamicItem` (`childToParentName="Item"`, `parentToChildrenName="Details"`,
   `FieldRel Id -> ItemId`), navigation fields `Details`/`Item`, and calculated fields `StockValue`/`LineTotal`
   (`fieldType="Calculated"`, correct `dependentOn`); existing parent schema fields/methods remain.
2. Dynamic master grid has an **expander column** as its first column; every expandable `DynamicItem` row has an
   expand/collapse icon button (chevron-right/chevron-down) with tooltip/aria-label/`aria-expanded`; clicking toggles
   expansion without opening the record dialog; master table displays calculated `StockValue` and loaded `Details`
   count (navigation), with non-sortable calc/nav headers.
3. Expanding a parent row loads its `DynamicItemDetail` rows via `ReadDynamicItemDetails` filtered by `ItemId Equals`
   parent `Id`, sorted `Id ASC`, `pageIndex=-1`, `isIncludeTotalCount=false`, and displays them in a nested read-only
   subgrid (Description, Qty, Unit price, Line total, Item) with an accessible region/table label; detail rows are
   projected through `ChildDataView` using association `DynamicItemDetail_DynamicItem` with `parentItem = parent`.
4. Calculated fields compute correctly (`StockValue = Quantity * Price`, `LineTotal = Quantity * UnitPrice`), are
   read-only/non-editable/non-searchable/non-sortable server-side, and update on dependent field changes.
5. Navigation fields work: parent `Details` reflects loaded child rows (count column updates after expand/clear);
   child `Item` resolves parent name in detail subgrid; metadata viewer shows both navigation fields.
6. Loading shows `Loading details...`; a parent with no details shows `No details for this item.`; real errors show
   inline `Could not load details.`/toast; collapse/re-expand reuses cache without extra requests; multiple expanded
   rows each show their own rows without duplicates; stale responses after parent reload/clear are ignored.
7. Parent page/search/sort/Refresh/Reject/Schema change/reinitialize resets expanded rows and detail cache/rows; next
   expand queries fresh details; new/unsaved/deleted parents do not send detail requests; existing dynamic CRUD,
   dialogs, search/sort/paging, unsaved-change guards, schema add/remove/reset and metadata viewer remain working.
8. Read-only detail subgrid: no detail edit/insert/delete/selection/dialog; master rows remain editable as before.
9. Accessibility/responsive: expander buttons keyboard-focusable/Enter/Space toggling with focus retained,
   aria-expanded/icon updates; nested table accessible label/headers; narrow viewport horizontal scroll inside cards;
   console clean apart from pre-existing info messages.
10. Builds/tests pass: `ng build ClientApp` dev + production, `ng test jriapp-lib` (341), `ng test ClientApp`
    (existing 90 + new specs), `dotnet build AngularTest.sln`, `dotnet test` (existing 49 pass / 1 skip + new dynamic
    tests); seeded store restored (8 parent rows + seeded detail rows), no test data persisted; other workspaces
    unaffected.

## 7. Verification plan

- `ClientApp/`: `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`,
  `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false
  --browsers=ChromeHeadless` (rebuild `jriapp-lib` only if library source changes).
- Backend: stop running `Application.exe` if it locks DLLs, `dotnet build AngularTest.sln`,
  `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`, restart backend.
- API probes (via `/api/dynamic` proxy or direct): metadata contains two sets/association/nav/calculated fields;
  `ReadDynamicItems` still returns 8 rows; `ReadDynamicItemDetails` with `filterInfo ItemId Equals 1`, sort `Id ASC`,
  `pageIndex=-1` returns seeded details; child save/refresh/delete probe with cleanup; `ResetSchema` restores seeded
  parent/details; old `dynamic-demo.json` migration/reseed verified or documented.
- Chrome DevTools MCP on `http://127.0.0.1:4200/db/dynamic`:
  - master table shows expander column/buttons with aria/tooltip/chevron; calc `StockValue` values match
    `Quantity * Price`; `Details` count updates after expansion; non-sortable headers do not issue invalid sort;
  - expand parent 1 -> network `POST /api/dynamic/query/` for `ReadDynamicItemDetails` has
    `dbSetName: "DynamicItemDetail"`, `filterInfo ItemId Equals 1`, `sortInfo Id ASC`, `pageIndex -1`,
    `isIncludeTotalCount false`; subgrid shows seeded details with `Line total = Quantity * UnitPrice` and `Item`
    parent name; icon/aria toggle; collapse hides subgrid/region; re-expand has 0 extra requests;
  - expand a parent with 0 details (`Delta Module`) -> `No details for this item.`; multiple expanded rows
    (expand two parents) each show own details; loading state under Slow 3G shows `Loading details...`;
  - Refresh/search/sort/page change/Reject/schema add-remove-reset resets expanded rows/detail cache and re-expand
    sends fresh request; new unsaved parent expander disabled/no request; delete/submit existing CRUD flows unchanged;
  - keyboard: Tab to expander, Enter/Space toggle, focus retained; click expander does not open record dialog;
    narrow viewport scrolls nested table inside card; console clean;
  - `/db/products`, `/db/customers`, `/tree`, `/about` unaffected; seeded dynamic state restored (8 parents, seeded
    details; delete `Application/App_Data/dynamic-demo.json` or Reset schema if probes mutate it).

## 8. Open questions / decisions for the owner

1. **Detail editability** — recommended **read-only** detail subgrid (no add/edit/delete/selection in subgrid; detail
   store/handler still supports query/seed/reset); alternative editable detail rows with record dialog/CRUD (larger
   scope, needs FK/cascade/save tests). Confirm read-only.
2. **Detail loading strategy** — recommended **lazy load on expand** (`ReadDynamicItemDetails`, cache per parent until
   parent reset); alternative eager-load all details with the parent page (simpler immediate `Details` count but
   more data/requests). Confirm lazy.
3. **Detail schema editing** — recommended **fixed/seeded** detail schema; existing Schema dialog continues editing
   `DynamicItem` scalar fields only; alternative set selector/`AddField` per set in Schema dialog. Confirm fixed or
   request detail schema editing.
4. **Calculated field scope** — recommended built-in seeded calculated fields `DynamicItem.StockValue` and
   `DynamicItemDetail.LineTotal` registered client-side; alternative user-authored formula definitions/expression
   parser (larger scope). Confirm built-in only.
5. **Server-calculated aggregate** — optional `ServerCalculated` parent field such as `DetailCount`/`TotalAmount`
   computed from all detail rows; recommended **optional/defer** for initial implementation (nav `Details` count is
   loaded-rows only). Approve if a server-calculated example is wanted.
6. **Navigation display** — recommended show both parent `Details` count in master grid and child `Item` parent name
   in detail subgrid; alternative one direction only (e.g., `Details` count only). Confirm both.
7. **Expansion mode** — recommended **multiple** (`rowExpandMode="multiple"`, per-parent cached `ChildDataView`
   map, append queries `isClearPrevData=false`); alternative single expansion. Confirm multiple.
8. **Detail columns** — recommended Description, Qty, Unit price, Line total, Item; optional `Id`/`ModifiedDate`
   dropped. Confirm columns.
9. **Cache/reload** — recommended cache per parent until parent page/search/sort/refresh/reject/schema reset;
   alternative reload on every expand. Confirm cache.
10. **Error/retry UX** — recommended inline `Could not load details.` + toast, retry by collapse/re-expand (optional
    Retry button). Confirm no separate Retry button.
11. **Parent delete / cascade** — recommended `onDeleteAction = Cascade` (deleting a parent also deletes its detail
    rows on submit); alternative `NoAction` (orphan/validation). Confirm cascade.
12. **Persisted JSON migration** — recommended auto-seed detail table when loading an old `dynamic-demo.json` and
    preserve existing parent schema/rows; alternative require deleting/resetting the file. Confirm migration.

## 9. Implementation notes

_Completed 2026-12-26._

### 9.1 Decisions taken for §8

1. **Detail editability** — read-only detail subgrid; backend `DynamicItemDetailDM` still supports query/insert/update/delete/refresh and is covered by backend tests/API probes.
2. **Detail loading strategy** — lazy load on expand via `ReadDynamicItemDetails`, cached per parent until parent reset.
3. **Detail schema editing** — fixed/seeded `DynamicItemDetail` schema; existing Schema dialog continues to add/remove/reset `DynamicItem` scalar fields only. `ResetSchema` restores both seeded tables.
4. **Calculated field scope** — built-in client-calculated `DynamicItem.StockValue` (`Quantity * Price`) and `DynamicItemDetail.LineTotal` (`Quantity * UnitPrice`), registered with `defineCalculatedField`; no user-authored formulas.
5. **Server-calculated aggregate** — deferred/dropped; master `Details` column shows loaded child count from the `Details` navigation.
6. **Navigation display** — both directions: master `Details` count column (`DynamicItem.Details`) and detail `Item` parent-name column (`DynamicItemDetail.Item`).
7. **Expansion mode** — multiple (`rowExpandMode="multiple"`, per-parent cached `ChildDataView` map, append queries `isClearPrevData=false`).
8. **Detail columns** — Description, Qty, Unit price, Line total, Item; `Id`/`ModifiedDate`/`ItemId` are omitted from the subgrid display.
9. **Cache/reload** — cache per parent until parent page/search/sort/Refresh/Reject/Submit/schema/reinitialize reset; collapse/re-expand reuses cache with no extra request.
10. **Error/retry UX** — inline `Could not load details.` plus existing error toast; retry by collapse/re-expand (no separate Retry button).
11. **Parent delete / cascade** — `onDeleteAction = Cascade`; store deletes child rows when parent is deleted.
12. **Persisted JSON migration** — legacy parent-only `dynamic-demo.json` loads preserving parent schema/rows and auto-seeds the detail table.
13. **P3.5 optional extension** — explicitly dropped (no detail editing UI, detail schema editor, or server-calculated aggregate).

### 9.2 Files changed

| Path | Change |
|---|---|
| `RIAppDemo.BLL/DataServices/DynamicStore.cs` | Added `DynamicItemDetail` schema/rows/seed (10 details, zero-detail parents 4/7), persisted `DetailSchema`/`DetailRows`/`NextDetailId` with legacy fallback/migration; `GetDetailSchema`, `GetDetailRows`, `GetDetailById`, `GetDetailsByItemId`; `CommitAllChanges`/`CommitDetailChanges` (atomic parent+detail, generated keys/timestamps, parent existence validation, cascade parent delete); parent `AddField`/`RemoveField` preserve detail table; `ResetSchema` resets both. |
| `RIAppDemo.BLL/DataServices/DynamicDataService.cs` | Metadata now builds `DynamicItem` + `DynamicItemDetail` DbSets, `DynamicItemDetail_DynamicItem` association (`Item`/`Details`, `Cascade`), calculated fields `StockValue`/`LineTotal`; detail `enablePaging=false`, handler `DynamicItemDetailDM`, shared validator; separate pending detail lists staged/committed; `AfterExecuteChangeSet` writes keys/timestamps for both sets; schema invokes invalidate cache and reset both tables. |
| `RIAppDemo.BLL/DataManagers/DynamicItemDetailDM.cs` (new) | Detail handler: `ReadDynamicItemDetails` via `DynamicQueryHelper` using detail metadata; `Insert/Update/Delete/RefreshDynamicItemDetail` staging detail changes on the service. |
| `RIAppDemo.BLL/DataManagers/DynamicItemDM.cs` | Unchanged parent query/CRUD/refresh behavior (uses updated store API). |
| `RIAppDemo.BLL/Validators/DynamicItemValidator.cs` | Reused for both sets (already metadata-driven per current row info); no code change required. |
| `RIAPP.DataService.Tests/DynamicMetadataTests.cs` | Updated metadata/store/validator tests; added detail seed/schema assertions, detail commit/persist/validation/cascade test, legacy JSON migration test, detail query filter/sort test, nav/calculated metadata assertions. |
| `ClientApp/projects/client-app/src/services/dynamic.service.ts` | Added constants/helpers (`getDynamicId`, `isDynamicParentEligible`, `compareDynamicDetails`, `getItemStockValue`, `getDetailLineTotal`, `isSortableField`, `isNavigationField`, `isCalculatedField`, `getDisplayFields`); multi-set init (`detailDbSet`/`detailFields`), calculated getter registration, per-parent `ChildDataView` cache, `getDetailsView`, `loadDetails` (`ReadDynamicItemDetails`, `ItemId Equals`, `Id ASC`, `isPagingEnabled=false`, `pageIndex=-1`, `isIncludeTotalCount=false`, `isClearPrevData=false`, dedupe/stale generation/loaded cache), `clearDetails`, reset on parent load/search/sort/refresh/reject/reinitialize. |
| `ClientApp/projects/client-app/src/services/dynamic.service.spec.ts` | Extended metadata fixture with two sets/association/navigation/calculated fields; added calculated/helper specs and 4 detail specs (registration/values/navigation, query payload/sort/projection/cache/multi-parent, dedupe/ineligible/error retry, clear/reload/reject/reinitialize/stale). |
| `ClientApp/projects/client-app/src/services/customer.service.spec.ts` | Added missing `ProductName` calculated field to the `SalesOrderDetail` metadata fixture required by `CustomerService.defineProductNameField` (test fixture only; no behavior change). |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.ts` | Added `displayFields`/`detailFields`/`detailDisplayFields`, expansion state (`expandedItemKeys`, `detailLoading`, `detailErrors`, token), helpers (`detailsView`, `canExpand`, `isItemExpanded`, `isItemDetailLoading`, `detailError`, `detailsCount`, `detailParentName`, `detailColumnLabel`, `isSortableField`, `onItemExpand`, `onItemCollapse`, `onExpanderKeydown`, `resetDetailState`); reset on reload/search/sort/page/refresh/submit/reject/schema; `ngOnDestroy` clears detail cache; keyboard Enter/Space forwarding to `Table.toggleRow`. |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.html` | Added first expander column (`pRowToggler`, chevrons, aria/tooltip, disabled for ineligible, stopPropagation, keydown handler), `[expandedRowKeys]`, `rowExpandMode="multiple"`, expand/collapse outputs; conditional sortable headers (plain `<th>` for calculated/nav fields); `StockValue` scalar + `Details` count column; expanded-row named region with nested read-only `p-table` (Description/Qty/Unit price/Line total/Item), loading/error/empty states; updated empty `colspan`/min-width. |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.scss` | Expander/button, details count, expanded row/container, loading/error, nested table compact/bounded/numeric-aligned styles. |
| `ClientApp/projects/client-app/src/app/db-sample/dynamic/dynamic.component.spec.ts` | Updated stubs/fixtures for detail fields/methods; updated display assertions; added helper, expand/collapse/loading/error/multiple/reset, keyboard forwarding, and refresh/sort/reject reset specs. |
| `AGENTS.md`, `DOCS/user-guide.md` | Updated dynamic demo docs (two sets, association/nav, calculated fields, expander/detail subgrid, query/cache/reset, seed details, test counts, removed flat-only limitation) and §4.8 helper/usage notes. |

No changes to `jriapp-lib`, `TableJriapDirective`, generated `adwDB.ts`/`folderDB.ts`, or `MainDemo.xml`.

### 9.3 Findings / behavior notes

- **Dynamic multi-set metadata** — `RunTimeMetadataBuilder.ProcessAssociation` adds `Details`/`Item` navigation fields to runtime metadata; client `DynamicEntity` descriptors resolve them through `_getNavFieldVal`. `DynamicItemDetailDM` is a separate handler type because handler `[Query]` methods bind to every set using that handler type.
- **Calculated fields** — `Calculated` fields are excluded from server query columns/saves (`GetIsIncludeInResult`); `DynamicService` registers `StockValue`/`LineTotal` via `defineCalculatedField` after `initialize`. `DynamicQueryHelper` rejects them for server filter/sort, so the component renders plain non-sortable `<th>` headers for calculated/navigation fields. `LineTotal`/`StockValue` update on dependent field access (and in the grid on change detection).
- **Detail query/cache** — `ReadDynamicItemDetails` sends `filterInfo ItemId Equals <id>`, `sortInfo Id ASC`, `pageIndex=-1`, `isIncludeTotalCount=false`; `isClearPrevData=false` merges rows for multiple expanded parents. Per-parent `ChildDataView`s sort by `Id ASC` independently; `clearDetails` disposes views/clears the detail DbSet and generation token ignores stale responses. Parent `load`/`reject`/`reinitialize` and component page/search/sort/refresh/submit/reject/schema flows reset expanded keys/cache.
- **Navigation display** — `DynamicItem.Details` is the loaded child rows array (not sorted; count used in master `Details` column); `DynamicItemDetail.Item` resolves the loaded parent (`detailParentName` shows its `Name`, fallback `—`).
- **Keyboard** — native button `click` from `pRowToggler` works; explicit `(keydown)` handler forwards Enter/Space to `Table.toggleRow(record, event)` with `preventDefault` so CDP/real keyboard toggling is reliable and focus stays on the button. Clicking the expander stops propagation and does not open the record dialog.
- **Schema change** — parent `AddField`/`RemoveField` preserves the fixed detail table; `ResetSchema` restores 8 parent + 10 detail seeded rows and resets counters. Browser add/remove `Notes` verified expansion/cache reset and fresh detail request.
- **Legacy JSON** — existing parent-only store files are preserved and auto-seeded with the detail table; `ResetSchema` or deleting the file restores the full seed.
- **Live API probes** — `/api/dynamic/metadata/` returns two sets, association `DynamicItemDetail_DynamicItem` (`Item`/`Details`, `Cascade`), `StockValue`/`LineTotal` Calculated fields and both query methods; parent query returns 8 rows; detail query item 1 returns 2 rows (items 2,3,5,6,8 seeded; items 4,7 empty); child save insert/update/refresh/delete round-tripped with `serverKey`/timestamps and was cleaned up; `ResetSchema` restored 8 parent / 10 detail rows and 9 parent metadata fields.

### 9.4 Verification results

- `npx ng build ClientApp` — exit **0**.
- `npx ng build ClientApp --configuration production` — exit **0** (pre-existing bundle budget warning).
- `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` — **341 SUCCESS**.
- `npx ng test ClientApp --watch=false --browsers=ChromeHeadless` — **99 SUCCESS** (42 existing + 34 dynamic + 23 Customers; added/updated dynamic specs and fixture `ProductName` fix).
- `dotnet build AngularTest.sln` — **0 errors** (existing nullable warnings in `RIAppDemo.BLL`; backend stopped before build and restarted after).
- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` — **52 passed, 1 skipped** (`PostgresTests`; 10 dynamic tests including 3 new detail/migration/query tests).
- Chrome DevTools MCP on `http://127.0.0.1:4200/db/dynamic`:
  - master table shows expander column with `Expand item details` buttons/chevrons/aria, `StockValue` values (`Alpha Widget`: `239.88`), and `Details` counts; calculated/navigation headers are non-sortable plain headers; clicking `StockValue` header sends no query and does not reset expansion;
  - expand `Alpha Widget` (Id 1): network `POST /api/dynamic/query/` body has `dbSetName: "DynamicItemDetail"`, `queryName: "ReadDynamicItemDetails"`, `pageIndex: -1`, `isIncludeTotalCount: false`, `filterInfo: [{ fieldName: "ItemId", kind: "Equals", values: ["1"] }]`, `sortInfo: [{ fieldName: "Id", sortOrder: "ASC" }]`; region `Details for item Alpha Widget` shows headers Description/Qty/Unit price/Line total/Item and rows `Standard finish | 2 | 19.99 | 39.98 | Alpha Widget`, `Rush handling | 1 | 5.00 | 5.00 | Alpha Widget`; icon/aria toggle to chevron-down/`aria-expanded=true`, count becomes `2`; collapse hides region/reverts icon; re-expand shows rows with **0** additional requests;
  - expand `Delta Module` (Id 4) -> `No details for this item.` and count `0`; expand `Beta Gadget` (Id 2) and `Gamma Sensor` (Id 3) -> independent 1-row/3-row subgrids and counts `1`/`3`; collapse/re-expand `Beta Gadget` uses cache (0 new queries);
  - Refresh resets all counts to `0`, removes regions, sends 1 parent query; next expand of `Alpha Widget` sends a fresh detail query and shows 2 rows;
  - Slow 3G: while detail request pending shows spinner + `Loading details...` and no detail table; then rows render;
  - keyboard: Enter collapses and Space re-expands with focus retained on the expander button; click expander does not open the record dialog;
  - search `Alpha` resets expansion/detail cache (1 row, count `0`, no regions); clear search restores 8 rows; sort by `Name` resets counts to `0`; schema add `Notes` (10 fields) and remove `Notes` (9 fields) reinitialize and reset expansion/cache; next expand sends a fresh detail query;
  - console only webpack/Angular info messages (no errors); `/db/products`, `/db/customers`, `/tree`, `/about` titles/pages load; seeded state restored (**8 parent rows / 10 detail rows / 9 parent fields**) and no persisted test data left.
