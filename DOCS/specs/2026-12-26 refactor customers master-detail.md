# Refactor Customers workspace — master-detail split with customer grid and sales-order headers

| | |
|---|---|
| **Date** | 2026-12-26 |
| **Status** | Planned (draft) |
| **Area** | `ClientApp/projects/client-app/src/app/db-sample/customers/*`, `services/customer.service.ts`, `services/customer.service.spec.ts`, `app/db-sample/customers/customers.component.spec.ts`; backend/query reuse from `RIAppDemoServiceEF.ReadSalesOrderHeader` and `MainDemo.xml` (`SalesOrderHeader`, `SalesOrderHeader_Customer`); docs `AGENTS.md`, `DOCS/user-guide.md` |
| **Task tracker** | [`2026-12-26 refactor customers master-detail-tasks.md`](2026-12-26%20refactor%20customers%20master-detail-tasks.md) |

## 1. Context (as of 2026-12-26, after `68b500b`)

### 1.1 Current Customers workspace

- Route `/db/customers` → `CustomersComponent` (`app/db-sample/customers/customers.component.*`) using
  `CustomerService` (`services/customer.service.ts`) with its own generated `adwDB.DbContext` over `/api/demo`.
- The page currently is single-column: page header, `p-toolbar` (search field select + search input + clear,
  New customer, Refresh, Submit changes (N), Reject changes), one `p-table` card, `p-paginator` (`25/50/100`,
  default 50), and a selected-customer details card below the table (complex-property breakdown + addresses).
- Current customer table columns: ID, Name (computed `CustomerName.Name`), Company, Email
  (`CustomerName.Contact.EmailAddress`), Phone (`CustomerName.Contact.Phone`), Addresses (`AddressCount`), Style
  (`NameStyle`), Status (tag + error icon/tooltip), Actions (edit/delete) — 9 columns.
- Table is bound directly to the `Customer` DbSet via `p-table [dbset]="customers"` (`TableJriapDirective`):
  page changes/sorting/search use a cached/reused `DataQuery` (query-reuse fix for paging), `includeNav: true`
  returns `AddressCount` plus `CustomerAddress`/`Address` sub-results, and the dialog works on the same entity
  references from the DbSet.
- Dialog (`CustomerEditorDialogComponent`) handles create/edit/delete/refresh/cancel/save; validation rules and
  baseline behavior are unchanged by this refactor (440 customers baseline).
- Existing Customers tests: `customers.component.spec.ts` (7 specs) and `customer.service.spec.ts` (5 specs);
  total app specs 67, library specs 341. Builds pass (`ng build ClientApp`, production build 2.03 MB with the
  pre-existing non-fatal 2.00 MB budget warning).

### 1.2 Sales-order data available for the detail side

- `MainDemo.xml` already declares DbSet `SalesOrderHeader` (`enablePaging=false`, `EntityType=dal:SalesOrderHeader`,
  22 fields, `SalesOrderId` Integer PK auto/read-only, `CustomerId` Integer required, `OrderDate`/`DueDate`/`ShipDate`
  Date, `Status` Integer, `OnlineOrderFlag` Bool, `SalesOrderNumber` and `TotalDue` `ServerCalculated`,
  `SubTotal`, `TaxAmt`, `Freight`, `ShipMethod`, etc.).
- Association `SalesOrderHeader_Customer`: parent `Customer`, child `SalesOrderHeader`, `childToParentName="Customer"`,
  `parentToChildrenName="SalesOrderHeader"`, `FieldRel CustomerId → CustomerId`.
- Generated `adwDB.ts` already contains `SalesOrderHeader` (`ISalesOrderHeader`), `SalesOrderHeaderDb` with
  `findEntity(salesOrderId)` and `createReadSalesOrderHeaderQuery()`, navigation `Customer`/`SalesOrderDetail`,
  plus `dbContext.associations.getSalesOrderHeader_Customer()`.
- Existing backend query `[Query] ReadSalesOrderHeader()` in `RIAppDemoServiceEF` runs
  `PerformQuery(DB.SalesOrderHeader.AsNoTracking())` and returns `QueryResult<SalesOrderHeader>(res, totalCount: null)`.
  It therefore applies the client's `filterInfo` and `sortInfo` server-side; verified live:
  `filterInfo: CustomerId Equals "24"` + `sortInfo: OrderDate DESC, SalesOrderId DESC` returns the customer's order
  (SalesOrderId 71783, SalesOrderNumber `SO71783`). Filtering by a null `CustomerId` returns 0 rows without error.
- Live AdventureWorksLT baseline: **32 sales-order headers** in total, each belonging to a different customer
  (max 1 order per customer). Customers with an order include 24, 25, 106, 223, 295, 304, 466, 649; customer 294
  has none. Most customers have no orders, so the detail grid needs a clear empty state.
- No backend endpoint change is required for the basic feature: `ReadSalesOrderHeader` already supports the
  `CustomerId` filter. `SalesOrderHeader` is part of the same `adwDB.DbContext` already owned by
  `CustomerService`, so no new context/service endpoint is needed.

### 1.3 Framework views available (`jriapp-lib`)

- `DataView<T>` (`jriapp_db/dataview.ts`) wraps an existing collection (`dataSource`, `fn_filter`, `fn_sort`,
  `fn_itemsProvider`, `fn_sortHandler`, `refreshTimeout`) and projects/refreshes items when the source changes.
  It is a `BaseCollection` (`items`, `currentItem`, `addOnCollChanged`, `objEvents`, errors delegated to source)
  and has `refresh()`, `refreshSync()`, `addOnViewRefreshed`.
- `ChildDataView<T>` (`jriapp_db/child_dataview.ts`) extends `DataView<T>` and requires a live `association`
  plus an optional `parentItem`. Its projection uses `association.getChildItems(parent)` and
  `association.isParentChild(parent, item)`; assigning `parentItem` refreshes the view. `validParent` requires the
  parent to be a live item of `association.parentDS` that is not detached or deleted. `refreshTimeout` defaults
  to 350 ms; `explicitRefresh: true` skips the initial refresh. It clears itself when the parent is removed/cleared
  or marked deleted.
- `TableJriapDirective` (`p-table[dbset]`, `directives/table-jriap.directive.ts`) types its input as `any`; at
  runtime it uses `objEvents.offNS`, `addOnCollChanged`, `items`, `addOnErrorsChanged`, `errors.getItemsWithErrors`
  and `errors.getErrors`. `DataView`/`ChildDataView` extend `BaseCollection` and implement those members (errors
  are delegated to the source DbSet and source error changes are re-emitted for visible items), so both views can
  back `p-table[dbset]`. This must be verified in a test/browser run (see P0.2).
- `ChildDataView` needs an association where the visible rows are children of a parent. `Customer` is a root
  set (no parent association in metadata), so the customer grid should use `DataView<Customer>` over the
  `Customer` DbSet; the sales-header grid is the `ChildDataView<SalesOrderHeader>` over the `SalesOrderHeader`
  DbSet with `SalesOrderHeader_Customer` and `parentItem = selectedCustomer`.
- Existing `CustomerService` owns the generated `DbContext`, so it can reach both `dbSets.Customer` and
  `dbSets.SalesOrderHeader`, and `dbContext.associations.getSalesOrderHeader_Customer()` after `initialize`.

## 2. Goals

1. Make the Customers workspace a **master-detail page split vertically into two sections**:
   - **left**: the customer grid (compact: **2 data columns + actions column**), placed on the left side;
   - **right**: the sales-order-header grid showing the orders of the currently selected customer.
2. Reduce the customer grid to exactly **2 data columns + Actions** (recommended: **Name** and **Company**;
   Name cell also carries compact status/error indicators; Edit/Delete in Actions). Keep search, server sorting
   on the displayed sortable columns, paging, guards, dialog editing, validation, and complex-property/details
   showcase working.
3. Load **the sales headers belonging to the selected customer from the backend** using the existing
   `ReadSalesOrderHeader` query filtered by `CustomerId`, and display them in a read-only detail grid with
   loading and empty states.
4. Project grid rows from the underlying datasets with framework views instead of binding the tables directly
   to DbSets: `DataView<Customer>` for the left customer grid and `ChildDataView<SalesOrderHeader>` (through
   `SalesOrderHeader_Customer` and `parentItem = selectedCustomer`) for the right sales-header grid.
5. Keep the Customers workspace robust across selection changes, refresh/submit/reject/delete/new-customer flows,
   and responsive narrow viewports; add/update unit tests and docs.

## 3. Non-goals

- Editing or deleting sales orders in the right grid (it is read-only in this iteration; no sales-order editor,
  no order line items/SalesOrderDetail view).
- Changing backend `ReadSalesOrderHeader` semantics, adding a new backend query, or modifying
  `MainDemo.xml`/`SalesOrderHeader` metadata (existing query/association are sufficient). Optional alternative
  (dedicated query or `ReadCustomer` sub-result) is listed as an open decision only if the existing query proves
  inadequate.
- Changing the customer editor dialog fields/validation (only selection/layout integration around it).
- Editing Products, Dynamic, Tree, About, or changing shared `jriapp-lib` behavior (unless P0.2 reveals a
  required type-only adjustment to `TableJriapDirective`; functional library changes are out of scope).

## 4. UX design

### 4.1 Page layout

- Page header remains full width: title **Customers**, subtitle `{{ customersCount }} customers` (and pending
  changes count if useful).
- Keep the existing customer toolbar full width above the split: search field select + search input + clear,
  New customer, Refresh, Submit changes (N), Reject changes (existing disabled/guard behavior unchanged).
- Below the toolbar, a two-column split (`.customers-split`, CSS grid on desktop):
  - **Left section** (customer grid): `surface-card` containing the customer table + paginator; the existing
    selected-customer details card (`CustomerName` breakdown, addresses, edit/delete actions) stays in the left
    column beneath the customer table (recommended) or is moved below the split — see decisions.
  - **Right section** (sales headers grid): `surface-card` with a heading **Sales orders** and selected-customer
    subtitle (e.g., `Name — CustomerId N`), then the read-only sales-order table. Shows a loading overlay/spinner
    while loading; empty states:
    - no customer selected: `Select a customer to see sales orders.`;
    - selected customer has no orders: `No sales orders for this customer.`.
- Recommended columns: left width smaller than right (`minmax(0, 2fr) minmax(0, 3fr)` with gap ~1rem), both
  sections `min-width: 0`; at a narrow breakpoint (e.g., `max-width: 1024px`) stack into one column (customer
  section first, sales section second). Tables use horizontal scroll where needed and aligned scroll heights
  (e.g., 480px/560px).

### 4.2 Customer grid (left, 2 data columns + Actions)

- Bind `p-table` to `customersView` (`DataView<Customer>`): `[dbset]="customersView"`; keep `dataKey="CustomerId"`,
  single selection `[(selection)]="selectedCustomer"` plus `(onRowSelect)`/`(onRowUnselect)` handlers to drive the
  detail side; double-click edit; row deleted/invalid styling.
- Columns (exactly 3 `<th>`s):
  1. **Name** — computed `CustomerName.Name` (bold; fallback to `formatCustomerName`/`-`), with compact inline
     ID (muted, optional) and the existing status tag (`New`/`Edited`/`Deleted`) + row error icon/tooltip inside
     the cell; sortable (`Name` column maps server-side to `CustomerName.LastName`, `CustomerName.FirstName`).
  2. **Company** — `CompanyName` (or `-`); sortable (`CompanyName`).
  3. **Actions** — exact actions column: Edit and Delete icon buttons (existing disabled rules), no other data
     columns.
- Remove ID/Email/Phone/Addresses/Style/Status columns from the customer grid; their data remains in the
  selected-customer details card and search options. Empty row colspan = 3. Min table width small enough for the
  left column (e.g., `22rem`–`26rem`) while keeping actions visible.
- Search remains over the existing 5 allowlisted fields; sorting headers only on the 2 data columns; pagination,
  unsaved-changes guard, Refresh, Submit/Reject, New customer, dialog flows unchanged. Editing/deleting must use
  the same entity reference (views project references, not copies).

### 4.3 Sales-header grid (right, read-only)

- Bind `p-table` to `salesOrdersView` (`ChildDataView<SalesOrderHeader>`):
  `[dbset]="salesOrdersView"`, `dataKey="SalesOrderId"`, scrollable, gridlines, read-only (no edit/delete
  actions, no paginator required because `SalesOrderHeader` metadata has `enablePaging=false` and each customer
  has a small number of orders).
- Recommended columns (compact, right side):
  - **Sales order** — `SalesOrderNumber` (e.g., `SO71783`), bold;
  - **Order date** — `OrderDate` (`dd.MM.yyyy`);
  - **Due date** — `DueDate` (`dd.MM.yyyy`);
  - **Status** — `Status` shown as a tag/label via helper (AdventureWorksLT convention: 1 In process, 2 Approved,
    3 Backordered, 4 Rejected, 5 Shipped; raw number fallback for unknown);
  - **Total due** — `TotalDue` right-aligned number (`1.2-2`).
  Optional additional columns (`OnlineOrderFlag` Yes/No, `ShipMethod`) are P3 polish only.
- Right section header shows selected customer name/ID and order count when loaded; while loading show overlay
  or inline spinner; empty states per 4.1. Rows are ordered by `OrderDate DESC`, then `SalesOrderId DESC`
  (view `fn_sort` or query sort).
- Selecting a customer in the left grid immediately requests that customer's headers from the backend and
  updates the right grid; choosing another customer replaces the right grid with the new customer's rows (or
  empty state). Deleting the selected customer / selecting a new unsaved customer clears or empties the detail
  grid safely. Editing a selected customer (name/company) keeps selection and detail rows.

### 4.4 Interaction and edge cases

- Row selection:
  - `onRowSelect` (and/or selection setter) calls `customerService.loadSalesOrdersForCustomer(customer)`.
  - `onRowUnselect` / selection cleared calls `loadSalesOrdersForCustomer(null)` (view parent cleared, right grid
    shows "Select a customer..."). Clicking a deleted customer row does not load orders (view parent cleared;
    `ChildDataView.validParent` rejects deleted parents anyway).
  - Selecting a new (`Added`) customer or one without `CustomerId` skips the backend query, sets a clear empty
    state, and never throws from `ChildDataView.parentItem`.
- Rapid selection changes: stale/aborted responses must not overwrite the newest selection. Use a request
  sequence token and/or `DataQuery.isClearPrevData = true` aborting the previous query; aborted queries reject
  with `AbortError` and must be swallowed so the UI shows no error toast/console error.
- Refresh button reloads the current customer page; if the selected customer is still valid/loaded, reloads its
  sales headers too. Submit/Reject/Delete/New/Edit flows keep working:
  - deleting the selected customer clears/hides right details (`ChildDataView` auto-clears via parent status);
  - editing name/company updates the header subtitle and left cell;
  - creating a new customer while no row is selected leaves right grid in "Select a customer..." state;
  - after Submit remaps a new customer's key, the selected entity stays valid; optional reload of empty orders.
- Existing customer validation error tooltip/status tags must remain visible in the Name cell; row styling
  (`row-deleted`, `row-invalid`) remains.
- Right grid read-only; no dialog opens on double-click/selection of sales headers.

### 4.5 Accessibility and responsive

- Each split section is a labelled region/section (heading or `aria-label`: "Customers" / "Sales orders"); tables
  keep accessible labels; loading/empty states are readable text; icon buttons keep aria-labels/tooltips.
- Keyboard row selection works via `p-table` selectable rows; focus order left grid then right grid.
- Narrow viewport stacks vertically, tables scroll horizontally, toolbar wraps; existing dialog untouched.
- Browser console stays clean apart from pre-existing PrimeNG font warnings.

## 5. Technical design

### 5.1 Files (planned)

| Path (`ClientApp/projects/client-app/src/…` unless noted) | Change |
|---|---|
| `services/customer.service.ts` | Add/reuse `DataView<Customer>` (`customersView`) and `ChildDataView<SalesOrderHeader>` (`salesOrdersView`) created after `DbContext.initialize`; add `salesOrders` DbSet/association accessors, `loadSalesOrdersForCustomer(customer)`, loading/count state, request-race handling, helper(s) for sales status label/sort; keep existing customer query/search/sort/paging/dialog API intact |
| `services/customer.service.spec.ts` | Add tests for new helpers and (if feasible with mocked metadata) view/association wiring, sales filter/query construction, selection clearing/stale handling |
| `app/db-sample/customers/customers.component.ts` | Wire `customersView`/`salesOrdersView`; selection handlers `onCustomerSelected`/`onCustomerUnselected`; sales loading/error/empty state; Refresh reloads selected customer's headers; clear/handle deleted/new customers; update helpers/guards; no changes to dialog logic beyond selection integration |
| `app/db-sample/customers/customers.component.html` | Two-column split layout: left customer table (3 columns: Name, Company, Actions) bound to `customersView`; right sales-header card/table bound to `salesOrdersView` with loading/empty states; keep toolbar/details card/dialog; update colspan/min-width |
| `app/db-sample/customers/customers.component.scss` | `.customers-split` grid, panel/card sizing, responsive stacking, right grid loading/empty styles, compact customer table |
| `app/db-sample/customers/customers.component.spec.ts` | Update stubs for new views/service methods; add specs for selection→load, right view/empty/loading state, deleted/new customer guards, refresh behavior, race/stale response if testable; keep existing 7 specs passing/updated |
| Optional shared directive type only (`directives/table-jriap.directive.ts`) | Only if P0.2 finds a compile/runtime issue with `DataView`/`ChildDataView` binding; input is already `any`, expected no functional change. Do not change view framework unless a real blocker is found |
| `AGENTS.md` | Customers workspace notes: two-column master-detail layout, 2 customer columns + actions, `DataView`/`ChildDataView` usage, `ReadSalesOrderHeader` filter by `CustomerId`, baseline 32 orders (customer 466 has one, 294 has none), test counts |
| `DOCS/user-guide.md` | Update section 3.2 Customers tour and `DataView`/`ChildDataView` notes (demo uses ChildDataView for sales-order detail grid) |

### 5.2 `CustomerService` design

After `initialize` resolves (in the existing `.then(...)` after `defineCustomerName_NameField` and event binding):

```ts
private _customersView: DataView<Customer> | null = null;
private _salesOrdersView: ChildDataView<SalesOrderHeader> | null = null;
private _salesOrdersLoading = new BehaviorSubject<boolean>(false);
private _salesOrdersRequestId = 0;
private _salesOrdersCount = new BehaviorSubject<number>(0);

// after initialize:
this._customersView = new DataView<Customer>({
  dataSource: this.dbSet,
  refreshTimeout: 0
});
this._salesOrdersView = new ChildDataView<SalesOrderHeader>({
  association: this._dbContext.associations.getSalesOrderHeader_Customer(),
  fn_sort: (a, b) => compareSalesOrderHeaders(a, b), // OrderDate DESC, then SalesOrderId DESC
  refreshTimeout: 0,
  explicitRefresh: true
});
```

- `customersView` getter returns the `DataView<Customer>` (or null/guard before init); `customersDbSet` remains
  `dbSet` for total count/edit/error helpers. View uses no local filter/sort because search/sort/paging are
  server-side; its projection mirrors current `dbSet.items` in server order. `TableJriapDirective` binds to it
  (`p-table [dbset]="customersView"`), and `customersView.errors` delegates to the source DbSet.
- `salesOrdersView` getter returns the `ChildDataView<SalesOrderHeader>`; `salesOrdersDbSet` getter returns
  `this._dbContext.dbSets.SalesOrderHeader`.
- `salesOrdersLoading$` (BehaviorSubject observable), `salesOrdersCount$` (view count or items count),
  `selectedCustomerId` optionally exposed; `salesOrdersCount` getter reads `salesOrdersView.count`.
- `loadSalesOrdersForCustomer(customer: Customer | null): Promise<IQueryResult<SalesOrderHeader> | null>`:
  1. Increment `_salesOrdersRequestId` (capture `const requestId`).
  2. Determine if customer is eligible: `customer != null`, not detached/deleted/new (`!customer._aspect.isDetached`,
     `!customer._aspect.isDeleted`, `!customer._aspect.isNew`) and `customer.CustomerId != null`. If not eligible:
     set `salesOrdersView.parentItem = null` (if currently non-null and valid), clear the `SalesOrderHeader` DbSet
     (e.g. `clear()`; or leave cleared view and mark count 0), set loading false/count 0, return `null`.
  3. Set `salesOrdersView.parentItem = customer` (parent must be a live item of `Customer` DbSet — guard against
     exceptions; for a deleted customer the `ChildDataView` listener may already have cleared parent).
  4. Build query on `salesOrdersDbSet`:
     ```ts
     const query = dbSet.createReadSalesOrderHeaderQuery();
     query.isClearPrevData = true;       // replace prior customer's rows; aborts a prior in-flight sales query
     query.isPagingEnabled = false;      // metadata enablePaging=false
     query.isIncludeTotalCount = false;  // handler returns totalCount: null
     query.pageIndex = -1;               // bypass paging even if metadata changes
     query.where('CustomerId', 'Equals', customer.CustomerId);
     query.orderBy('OrderDate', 'DESC').thenBy('SalesOrderId', 'DESC');
     ```
     Set `_salesOrdersLoading.next(true)` (only for latest request after cleanup); `return query.load()`.
  5. On resolve: if `requestId === this._salesOrdersRequestId` (latest), keep `parentItem`, optionally
     `salesOrdersView.refreshSync()` if needed for immediate projection in tests (or rely on source Reset/debounce;
     tests can `tick()`/`refreshSync()`), update count, return result. On reject: if `AbortError` or stale
     requestId, return `null`/ignore without error toast; latest real failure rethrows after clearing loading.
     `finally`: if latest request, `_salesOrdersLoading.next(false)`.
- New exported pure helpers for tests:
  - `getSalesOrderSortCriteria()` or `compareSalesOrderHeaders(a, b)` implementing `OrderDate DESC` then
    `SalesOrderId DESC` (null-safe dates; deterministic).
  - `getSalesOrderStatusLabel(status: number | null | undefined): string` (1 In process, 2 Approved,
    3 Backordered, 4 Rejected, 5 Shipped; fallback `String(status)`/`-`); optional severity helper if tags.
- Existing `load()`/`sortChanged()`/`refreshCurrentPage()`/search/paging query reuse remains unchanged. The
  `SalesOrderHeader` query does not use the paging query-reuse path (no paging); no backend changes.
- Service event binding/toasts remain for context errors; `loadSalesOrdersForCustomer` should swallow abort/stale
  responses and surface real failures through existing error handling/component catch.

### 5.3 Component design (`CustomersComponent`)

- Fields/getters:
  - `customersView` getter delegates to `customerService.customersView` (template binds `[dbset]="customersView"`);
    `customers`/`customersCount` remain (`dbSet`/`totalCount`).
  - `salesOrdersView` getter delegates to `customerService.salesOrdersView`;
    `isSalesOrdersLoading`, `salesOrdersCount` subscribe/expose from service observables (add to `subs`).
  - `selectedCustomer: Customer | null` stays table selection; keep `selectedAddresses`/details getters.
- Selection handling:
  - Template `p-table` bound to `customersView`, with `(onRowSelect)="onCustomerSelected($event.data)"` and
    `(onRowUnselect)="onCustomerUnselected()"` in addition to `[(selection)]="selectedCustomer"` (or a selection
    setter that calls the same handler; choose one and keep selection in sync).
  - `onCustomerSelected(customer)`: if customer deleted/detached/new without CustomerId → clear detail; else call
    `customerService.loadSalesOrdersForCustomer(customer).catch(() => undefined)`; details card updates via
    `selectedCustomer`.
  - `onCustomerUnselected()` / clearing selection: `customerService.loadSalesOrdersForCustomer(null)` or a
    dedicated `clearSalesOrders()`; right grid shows "Select a customer to see sales orders.".
  - On deleting the selected customer (from row action, details actions, or dialog): after delete/if selected is
    deleted, clear `selectedCustomer` and call `customerService.loadSalesOrdersForCustomer(null)` (or let
    `ChildDataView` clear; still update empty message). On dialog create/edit save/cancel: selection preserved
    unless new row discarded; no order query for unsaved new customer.
  - `onRefresh()`: after `refreshCurrentPage()` resolves (success), if `selectedCustomer` is still valid and
    non-deleted, call `loadSalesOrdersForCustomer(selectedCustomer)`; if it no longer exists in the reloaded page
    (`customersView`/`getItemByKey` check), clear selection/right grid. Refresh remains disabled while changes/
    submitting/busy (existing behavior).
  - On Submit success (`addOnSubmitted` or after `submit()` resolves): if selected customer is a new customer
    whose key was remapped, optionally reload its sales headers (empty); keep details subtitle in sync.
  - On Reject: selection may remain if entity still valid; if selected new/deleted customer is restored/removed,
    update/clear right grid accordingly (safe `loadSalesOrdersForCustomer(selectedCustomer)` or clear).
- Template layout:
  ```html
  <p-toolbar ...>...</p-toolbar>

  <div class="customers-split">
    <section class="split-panel customers-panel" aria-label="Customers">
      <div class="surface-card table-card">
        <!-- p-table [dbset]="customersView" with 3 columns: Name, Company, Actions -->
        <!-- Name cell: displayName + status tag + error icon/tooltip; Company cell; actions -->
        <!-- empty message colspan="3" -->
        <!-- paginator unchanged -->
      </div>
      <!-- selected-customer details card (existing content) here (recommended) -->
    </section>

    <section class="split-panel sales-panel" aria-label="Sales orders">
      <div class="surface-card table-card">
        <div class="sales-header"> Sales orders + selected customer subtitle + count </div>
        <div class="table-wrap">
          <div class="table-overlay" *ngIf="isSalesOrdersLoading">spinner</div>
          <p-table [dbset]="salesOrdersView" dataKey="SalesOrderId" ...>
            <!-- columns: Sales order, Order date, Due date, Status, Total due -->
            <!-- empty message: no selection vs no orders -->
          </p-table>
        </div>
      </div>
    </section>
  </div>
  ```
  - `TableJriapDirective` `[dbset]="customersView"`/`[dbset]="salesOrdersView"`: confirm update on view refresh;
    `p-table` `value` is set by the directive from `view.items` on `addOnCollChanged`. Use `@ViewChild('dt')` for
    the customer table; sort indicator restore uses customer table. `dataKey="CustomerId"` / `"SalesOrderId"`.
  - Customer table sorting: keep `customSort`/`sortChanged` server-side; Name maps to LastName+FirstName
    (unchanged), Company maps to CompanyName. `customersView` has no local sort so server order is preserved.
  - Right table: no custom sort/server paging; view `fn_sort` orders rows; optional local `pSortableColumn` only
    if needed (not required).
  - Error helpers stay on `customerService.dbSet.errors` (or `customersView.errors`) — row error icon/tooltip
    stays in Name cell. `TableJriapDirective` error stream works via view's delegated errors/events.
- CSS:
  - `.customers-split { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 1rem; align-items: start; }`
  - `.split-panel { min-width: 0; }`; cards/table heights; customer table min-width ~`24rem`; right table min-width
    ~`36rem`; `@media (max-width: 1024px) { .customers-split { grid-template-columns: 1fr; } }`.
  - Empty state/loading styles consistent with existing `table-card`/`table-overlay`; details card no longer
    full page width margin assumptions (keep card styles; `customer-details-card` margin-top inside left panel).
- Existing toolbar/search/paging/guards/dialog/delete/reject/submit/new/edit code mostly unchanged; additions are
  view bindings, selection handlers, sales state and layout.

### 5.4 Tests

- `services/customer.service.spec.ts`:
  - pure helper tests: sales sort comparator (OrderDate DESC, SalesOrderId DESC, null dates), sales status label
    mapping/fallback;
  - optional metadata-mocked context test (HttpClientTestingModule like `dynamic.service.spec.ts`): init service
    with minimal metadata for `Customer` + `SalesOrderHeader` + association `SalesOrderHeader_Customer`, verify
    `customersView`/`salesOrdersView` creation/type, `loadSalesOrdersForCustomer(customer)` sends
    `ReadSalesOrderHeader` query with `filterInfo CustomerId Equals`, `isIncludeTotalCount=false`, sort items,
    `pageIndex=-1`, no paging; verify `parentItem` set and `salesOrdersView.items` filters projected rows;
    selecting null/deleted/new customer clears view / skips request; stale/aborted response does not throw.
- `customers.component.spec.ts`:
  - update stub with `customersView`, `salesOrdersView` (minimal view-like objects or real DataView/
    ChildDataView stubs with `items`, errors, events), `loadSalesOrdersForCustomer` spy, loading/count
    observables;
  - existing 7 specs updated to new bindings/flows;
  - new tests: selecting a customer calls `loadSalesOrdersForCustomer(customer)`; selecting deleted/new customer
    clears detail; `onCustomerUnselected` clears; refresh reloads sales orders for selected customer; deleting
    selected customer clears selection/details; right grid empty-state selection logic; loading flag toggles
    from service observable; customer grid columns/actions rendered by template if using component fixture or
    verify helper/structure (direct instantiation tests cover logic; template assertions optional with TestBed).
- Directive/view integration: verify `TableJriapDirective` with `DataView`/`ChildDataView` (existing
  `jriapp-lib` tests cover DataView/ChildDataView; app test or browser check for `TableJriapDirective` binding
  to a view; no library changes expected).
- Backend tests unchanged (49 pass / 1 skip); no backend code changes expected. Optionally API sanity:
  `ReadSalesOrderHeader` filtered by `CustomerId` works for 466/24 and returns 0 for 294 (already verified in
  P0.1).

## 6. Acceptance criteria

1. `/db/customers` shows a two-section vertical split: **customer grid on the left** and **sales-order headers grid on
   the right** (stacked on narrow screens), with header/toolbar and existing dialog flows intact.
2. Customer grid has exactly **2 data columns + Actions**: **Name** (computed name, status tag/error indicator
   inline) and **Company**, plus Edit/Delete Actions; the former ID/Email/Phone/Addresses/Style/Status columns
   are gone from the grid; empty-row colspan and min-width match 3 columns.
3. Customer grid is backed by `DataView<Customer>` over the `Customer` DbSet; sorting/search/paging/guards,
   row selection/double-click, edit/create/delete/submit/reject and validation errors still work; details card
   (complex property/addresses) still works.
4. Sales-header grid is backed by `ChildDataView<SalesOrderHeader>` using association
   `SalesOrderHeader_Customer` and `parentItem = selectedCustomer`; it displays columns Sales order, Order date,
   Due date, Status, Total due (read-only) and is sorted OrderDate DESC then SalesOrderId DESC.
5. Selecting a customer sends a backend query to `ReadSalesOrderHeader` filtered by that customer's `CustomerId`
   (verified via network request) and displays only that customer's orders; selecting another customer replaces
   the right grid; selecting a customer with no orders (e.g., 294) shows "No sales orders for this customer.";
   selecting a customer with orders (e.g., 466 → `SO71946` or 24 → `SO71783`) shows the matching row(s); no selection shows
   "Select a customer to see sales orders.".
6. New (`Added`) / deleted / detached customers do not crash selection or send invalid queries; the right grid is
   empty/cleared appropriately; rapid selection changes do not show stale customer's orders or error toasts;
   aborted queries are swallowed; Refresh reloads current customer page and the selected customer's sales
   headers; Submit/Reject/Delete/New/Edit flows remain functional.
7. Loading overlay/spinner shows while sales headers are loading; right panel header shows selected customer
   name/ID and order count when loaded; responsive layout stacks at narrow widths; keyboard/aria labelling is
   sound; console clean (only pre-existing font warnings).
8. Builds/tests pass: `npx ng build ClientApp` (dev + production), `npx ng test jriapp-lib` (341 or updated count),
   `npx ng test ClientApp` (existing/updated + new Customers specs), `dotnet build AngularTest.sln` and
   `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` (49 pass / 1 skip if backend untouched);
   customer baseline remains 440; no stale test customers.

## 7. Verification plan

- From `ClientApp/`: `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`,
  `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false
  --browsers=ChromeHeadless` (rebuild `jriapp-lib` only if library source changes).
- Backend (if unchanged, still run for regression): `dotnet build AngularTest.sln`, `dotnet test
  RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; optional API probe:
  `ReadSalesOrderHeader` with `CustomerId Equals` for customer 466/24 (returns 1 row) and 294 (0 rows).
- Chrome DevTools MCP against `http://127.0.0.1:4200/db/customers` (backend `:5001`, dev server `:4200`):
  - layout: left customer table (3 columns), right Sales orders section; desktop side-by-side and narrow stacked;
  - initial state no selection → right empty message; select customer 466 → right grid shows `SO71946` with
    order/due date/status/total; select 24/25 → corresponding order; select 294 → no-orders message; rapid
    switching rows; verify network `POST /api/demo/query/` for `ReadSalesOrderHeader` contains
    `filterInfo CustomerId Equals` and sort `OrderDate DESC, SalesOrderId DESC`;
  - search/sort Name/Company/paging still work; Refresh disabled while changes, reloads selected customer orders
    when no changes; edit selected customer name/company updates left cell + right subtitle; New customer
    selection shows empty state; delete selected customer clears right side/details; Submit/Reject/Delete dialog
    flows work; validation error tooltip/status tags appear in Name cell;
  - responsive stack; console clean; network no unexpected errors; `/db/products`, `/db/dynamic`, `/tree`,
    `/about` still work; AdventureWorksLT customers baseline 440 after cleanup.

## 8. Open questions / decisions for the owner

1. **Left grid columns** — recommended **Name** (with inline ID/status/error) and **Company**, plus Actions; or
   choose another pair (e.g., Name + Email/Phone). Confirm exactly 2 data columns + actions column.
2. **Details card placement** — keep the existing selected-customer details card under the customer grid in the
   left column (recommended, preserves complex-property showcase) vs full-width below the split vs remove.
3. **Toolbar placement** — keep existing customer toolbar full width above the split (recommended) vs inside the
   left panel.
4. **Sales grid columns/status** — recommended 5 columns (Sales order, Order date, Due date, Status, Total due);
   confirm status label mapping (1 In process, 2 Approved, 3 Backordered, 4 Rejected, 5 Shipped) or raw numeric
   display; optional `OnlineOrderFlag`/`ShipMethod` columns.
5. **View types** — left `DataView<Customer>` + right `ChildDataView<SalesOrderHeader>` (recommended; `ChildDataView`
   requires a parent association and Customer is a root set). Confirm this meets requirement 5; if both grids
   must literally be `ChildDataView`, a parent association/collection would need to be added, which is not
   recommended.
6. **Backend loading** — reuse existing `ReadSalesOrderHeader` filtered by `CustomerId` (recommended; verified
   live, no backend change) vs adding a dedicated query method or including `SalesOrderHeader` sub-results in
   `ReadCustomer` (more payload for all page rows vs one request per selection).
7. **Selection refresh behavior** — reload sales headers on each new customer selection (recommended) and on
   Refresh for the selected customer; optional per-customer cache (not recommended initially).
8. **Layout ratio/breakpoint** — recommended left:right `2fr:3fr` and stack below `1024px`; confirm visual
   preference if different.

## 9. Implementation notes

_Completed 2026-12-26._

### 9.1 Decisions taken for §8

1. **Left grid columns** — **Name** (computed `CustomerName.Name`, with muted `#id`, status tag and error icon/tooltip inline) and **Company**, plus **Actions**.
2. **Details card placement** — kept under the customer grid in the left column; complex-property/address showcase preserved.
3. **Toolbar placement** — kept full width above the split (search + New/Refresh/Submit/Reject unchanged).
4. **Sales grid columns/status** — 5 read-only columns: Sales order (`SalesOrderNumber`), Order date, Due date, Status tag, Total due; status labels `1` In process, `2` Approved, `3` Backordered, `4` Rejected, `5` Shipped with fallback raw value/`-`; severities info/success/warn/danger/success/secondary. Optional `OnlineOrderFlag`/`ShipMethod` columns were dropped.
5. **View types** — `DataView<Customer>` for the left customer grid (`Customer` is a root set), `ChildDataView<SalesOrderHeader>` for the right grid via `SalesOrderHeader_Customer`.
6. **Backend loading** — reuse existing `ReadSalesOrderHeader` filtered by `CustomerId`; **no backend, metadata, or generated-code changes**.
7. **Selection refresh behavior** — reload sales headers on each new selection and on Refresh for the selected customer; no per-customer cache. Refresh re-binds the selection to the reloaded entity instance by key (`getItemByKey`) and reloads orders; if the key is no longer in the page the selection clears and so does the right grid.
8. **Layout ratio/breakpoint** — `minmax(0, 2fr) minmax(0, 3fr)`, gap `1rem`, stack at `max-width: 1024px`.

### 9.2 Files changed

| Path | Change |
|---|---|
| `ClientApp/projects/client-app/src/services/customer.service.ts` | Added `customersView` (`DataView<Customer>`), `salesOrdersView` (`ChildDataView<SalesOrderHeader>` with `compareSalesOrderHeaders`, `refreshTimeout: 0`, `explicitRefresh: true`), `salesOrdersDbSet`, `salesOrdersLoading$`/`salesOrdersCount$` subjects, `loadSalesOrdersForCustomer(customer)`, request-race/abort handling, and exported helpers `compareSalesOrderHeaders`, `getSalesOrderStatusLabel`, `getSalesOrderStatusSeverity`, `isSalesCustomerEligible`; `load()` calls `customersView.refreshSync()`. |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.ts` | Exposed views/loading/count; added selection handlers (`onCustomerSelected`/`onCustomerUnselected`), empty-state/subtitle/status helpers, refresh reconcile with key re-binding, delete-selected sales clearing, submit/reject reconciliation. |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.html` | Rebuilt as master-detail split with `.customers-split`: left Customers section (3-column grid: Name/Company/Actions, details card) and right Sales orders section (5 read-only columns, loading overlay, no-selection/no-orders empty states). |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.scss` | Grid split/responsive stacking, panel/card styles, compact table/name-cell/inline status/error icon styles, number alignment, empty/loading overlay. |
| `ClientApp/projects/client-app/src/services/customer.service.spec.ts` | Added sales sort/status/eligibility helper specs and metadata-mocked `HttpClientTestingModule` integration specs for views, query payload (`CustomerId Equals`, sort, `pageIndex=-1`, `isIncludeTotalCount=false`), projection, clearing and stale responses. |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.spec.ts` | Updated stubs for views/observables/new method; added specs for selection/unselect, refresh reload/re-bind, delete-selected clearing, loading/count/empty states. |
| `AGENTS.md`, `DOCS/user-guide.md` | Documented the master-detail Customers layout, 3-column customer grid, `DataView`/`ChildDataView`, sales loading query/behavior, baseline 32 sales headers, specs count 79. |

No changes to `TableJriapDirective`, `jriapp-lib`, backend code, metadata (`MainDemo.xml`), or generated `adwDB.ts` were needed.

### 9.3 Findings / behavior notes

- **`TableJriapDirective` compatibility (P0.2)** — no change required; both views extend `BaseCollection`, expose `items`, `addOnCollChanged`, `objEvents`, and delegate `errors` to the source DbSet. Verified live with `p-table [dbset]="customersView"` and `p-table [dbset]="salesOrdersView"` (selection, sorting, paging, row projection).
- **Refresh entity replacement** — `load()` with `isClearPrevData` reloads entities; the previously selected instance becomes stale. `reconcileSelectedCustomerAfterLoad` now looks up the reloaded instance by key and re-binds `selectedCustomer`, then reloads the sales headers; if absent, selection and right grid clear. Reject after edit/delete also re-binds by key so selection/orders are preserved.
- **Delete selected customer** — service clears `salesOrdersView.parentItem` and the `SalesOrderHeader` DbSet (`isSalesCustomerEligible` rejects deleted/new/detached/null customers); right panel shows empty state; Reject restores the customer and reloads its orders.
- **Live examples** — customer 466 (Janeth Esteves) has `SO71946` (1 order); customer 24 (Kevin Liu) has `SO71783`; customer 294 (Alberto F. Baltazar) has none. AdventureWorksLT baseline: 440 customers, 32 sales-order headers.
- **Stale/race handling** — each `loadSalesOrdersForCustomer` increments `_salesOrdersRequestId`; older responses are ignored, `AbortError`/aborted queries are swallowed, and only the latest request updates loading/count/view projection. Sales-header loading is scheduled through the jriapp-lib `Debounce` with `SALES_ORDERS_LOAD_DEBOUNCE_MS = 300`: rapid selection changes reset the timer and only the latest customer is queried; `parentItem`/loading update immediately so stale rows are not shown, clearing/new/deleted/detached selections cancel the pending timer and clear the view immediately. `_loadSalesOrdersNow` performs the query and applies the latest-request guard.
- **Keyboard row navigation** — the customer grid wrapper handles `keydown` for `ArrowUp`/`ArrowDown`: when a selectable row has focus it prevents default, selects the adjacent row in `customersView.items`, focuses and `scrollIntoView({ block: 'nearest' })`s the new row, and calls `onCustomerSelected` so the debounced sales-header load refreshes the right grid. Inputs/editable elements, non-arrow keys, modifier keys and open dialogs are ignored; boundaries keep the current selection. Covered by a component spec and browser verification (40 consecutive `ArrowDown` keydowns moved to row 40, scrolled the table container to `scrollTop 1425`, kept the row in view, and produced a single debounced `ReadSalesOrderHeader` request).
- **Responsive** — at 800px viewport `.customers-split` becomes one column (`753px`) with left above right; tables scroll inside their cards. The document-level horizontal overflow observed at 800px came from the existing `p-tablist` header shell, not the Customers panels.

### 9.4 Verification results

- `npx ng build ClientApp` — exit **0**.
- `npx ng build ClientApp --configuration production` — exit **0**; pre-existing bundle budget warning (2.04 MB vs 2.00 MB, +41.97 kB).
- `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` — **341 SUCCESS**.
- `npx ng test ClientApp --watch=false --browsers=ChromeHeadless` — **82 SUCCESS** (13 component + 14 CustomerService specs, including 300 ms `Debounce` coalescing/cancel/in-flight stale tests and customer-grid arrow-key navigation).
- `dotnet build AngularTest.sln` — **0 warnings, 0 errors** (after stopping the running `Application.exe` that locked output DLLs; backend restarted afterwards).
- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` — **49 passed, 1 skipped** (`PostgresTests`).
- Chrome DevTools MCP on `/db/customers`:
  - desktop `1920px`: split columns `540.8px / 811.2px`; left header Name/Company/Actions (50 rows); right header Sales order/Order date/Due date/Status/Total due; initial empty message `Select a customer to see sales orders.`;
  - selecting customer 294 → request `ReadSalesOrderHeader` `CustomerId Equals 294`, `OrderDate DESC, SalesOrderId DESC`, `pageIndex -1`, `isIncludeTotalCount false`; empty message `No sales orders for this customer.`, `0 orders`;
  - selecting customer 466 → `SO71946`, `01.06.2004`, `13.06.2004`, Shipped, `43.04`, `1 order`; selecting 24 → `SO71783`, `92,663.56`;
  - search (Esteves/Liu) reloads page and clears stale selection/grid; clear search restores 440 customers; Company header sort sends `CompanyName` sort; Next Page sends `pageIndex 1` and shows page 2;
  - Refresh reloads customers + selected customer sales headers (both requests verified) and preserves selection via key re-bind;
  - edit Company locally updates left cell + `Edited` tag and keeps right subtitle/orders; Reject reverts and keeps selection/orders; Delete selected shows `Deleted`, clears right grid to `0 orders`/no-orders message, Reject restores row + `SO71946`;
  - New customer dialog Cancel removes the unsaved row cleanly; no test data persisted (baseline re-checked: 440 customers, 32 sales headers);
  - narrow 800px stacks left/right vertically; console messages only webpack/angular info and an autofocus info message (no errors);
  - `/db/products`, `/db/dynamic`, `/tree`, `/about` all load with no console errors.
- Follow-up debounce verification: clicking customer 24 in the browser produced the `ReadSalesOrderHeader` resource entry **311 ms** after the click (`performance.now` delta), with the loading overlay visible immediately; `ng test ClientApp` re-run **81 SUCCESS** (later 82 after keyboard navigation).
- Follow-up keyboard verification: clicking a row then pressing `ArrowDown`/`ArrowUp` moved selection and focus to the adjacent row (`p-datatable-row-selected`), updated the sales subtitle and sent `ReadSalesOrderHeader` with the new `CustomerId`; 40 consecutive `ArrowDown` keydowns selected row 40, scrolled `.p-datatable-table-container` to `scrollTop 1425` with the row visible, and produced exactly **1** sales request after the debounce.
