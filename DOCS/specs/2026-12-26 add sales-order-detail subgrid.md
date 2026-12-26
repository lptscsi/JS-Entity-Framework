# Add expandable SalesOrderHeader row details (SalesOrderDetail subgrid)

| | |
|---|---|
| **Date** | 2026-12-26 |
| **Status** | Planned (draft) |
| **Area** | `ClientApp/projects/client-app/src/app/db-sample/customers/*`, `services/customer.service.ts`, `services/customer.service.spec.ts`, `app/db-sample/customers/customers.component.spec.ts`; existing `SalesOrderDetail` metadata/association/query (`MainDemo.xml`, `adwDB.ts`, `RIAppDemoServiceEF.ReadSalesOrderDetail`); docs `AGENTS.md`, `DOCS/user-guide.md` |
| **Task tracker** | [`2026-12-26 add sales-order-detail subgrid-tasks.md`](2026-12-26%20add%20sales-order-detail%20subgrid-tasks.md) |
| **Builds on** | [`2026-12-26 refactor customers master-detail.md`](2026-12-26%20refactor%20customers%20master-detail.md) |

## 1. Context (as of 2026-12-26, after `fc5b4c7`)

### 1.1 Current Customers / Sales orders workspace

- `/db/customers` is a master-detail page: left **Customers** grid (`DataView<Customer>` over the `Customer`
  DbSet, 2 data columns + Actions, arrow-key row navigation, details card below) and right **Sales orders** grid
  (`ChildDataView<SalesOrderHeader>` via `SalesOrderHeader_Customer`, `parentItem = selectedCustomer`).
- Selecting a customer schedules loading its sales-order headers through the jriapp-lib `Debounce` (300 ms),
  queries `ReadSalesOrderHeader` with `CustomerId Equals`, `isPagingEnabled=false`, `pageIndex=-1`,
  `isIncludeTotalCount=false`, sorted `OrderDate DESC, SalesOrderId DESC`. The right grid is read-only with 5
  columns: **Sales order**, **Order date**, **Due date**, **Status**, **Total due** (`dataKey="SalesOrderId"`,
  `[dbset]="salesOrdersView"`, `TableJriapDirective`).
- The right grid is currently flat: there is no expander column and no way to inspect a sales order's line items.
- Existing tests: app **82** specs (Customers component 13 + CustomerService 14), library **341** specs; backend
  `dotnet test` **49 passed / 1 skipped**; builds pass (dev + production with the pre-existing 2 MB budget warning).

### 1.2 SalesOrderDetail data already available

- `MainDemo.xml` already declares DbSet `SalesOrderDetail` (`enablePaging="false"`, `EntityType=dal:SalesOrderDetail`):
  - composite PK: `SalesOrderId` (Integer, PK 1, not nullable, read-only, `allowClientDefault=true`) and
    `SalesOrderDetailId` (Integer, PK 2, not nullable, auto-generated, read-only);
  - fields: `LineTotal` (Decimal, `ServerCalculated`), `ModifiedDate` (DateTime, auto-generated),
    `OrderQty` (Integer), `ProductId` (Integer), `Rowguid` (Guid, auto-generated), `UnitPrice` (Decimal),
    `UnitPriceDiscount` (Decimal).
- Association `SalesOrderDetail_SalesOrder` already exists:
  - parent `SalesOrderHeader`, child `SalesOrderDetail`;
  - `childToParentName="SalesOrder"`, `parentToChildrenName="SalesOrderDetail"`;
  - `FieldRel SalesOrderId -> SalesOrderId`.
- Generated `adwDB.ts` already contains:
  - `ISalesOrderDetail`, `SalesOrderDetail` (fields + `Product` / `SalesOrder` nav properties);
  - `SalesOrderDetailDb` with `findEntity(salesOrderId, salesOrderDetailId)` and
    `createReadSalesOrderDetailQuery()`;
  - `dbContext.dbSets.SalesOrderDetail`, `dbContext.associations.getSalesOrderDetail_SalesOrder()`;
  - `SalesOrderHeader.SalesOrderDetail` navigation getter.
- Existing backend query `[Query] ReadSalesOrderDetail()` in `RIAppDemoServiceEF` runs
  `PerformQuery(DB.SalesOrderDetail.AsNoTracking())` and returns `QueryResult<SalesOrderDetail>(res, totalCount: null)`.
  It applies client `filterInfo`/`sortInfo` server-side. Verified live today:
  - total `SalesOrderDetail` rows: **542**;
  - `SalesOrderId Equals 71783` (customer 24, Kevin Liu) returns **43** detail rows;
  - `SalesOrderId Equals 71946` (customer 466, Janeth Esteves) returns **1** detail row;
  - `SalesOrderId Equals 71774` returns **2** detail rows.
- No backend query/metadata change is required for basic detail loading: the same `adwDB.DbContext` owned by
  `CustomerService` already has both `SalesOrderHeader` and `SalesOrderDetail` sets and the association.

### 1.3 PrimeNG 19 row expansion support (verified in installed `primeng` 19.2.x)

- `p-table` supports row expansion when `dataKey` is set (sales table already has `dataKey="SalesOrderId"`):
  - body template context exposes `let-expanded="expanded"` (and `rowIndex`, `columns`, `editing`, `frozen`);
  - `<ng-template pTemplate="expandedrow" let-order>` renders an expanded row after the data row; context
    `$implicit` is the row data;
  - `[pRowToggler]="order"` directive toggles expansion on click (and prevents default);
  - `expandedRowKeys: { [key: string]: boolean }`, `rowExpandMode: 'multiple' | 'single'` (default `multiple`);
  - outputs `(onRowExpand)` / `(onRowCollapse)` emit `{ originalEvent, data }`;
  - `Table.isRowExpanded(rowData)` checks `expandedRowKeys[String(rowData[dataKey])]`.
- `TableJriapDirective` (`p-table [dbset]`) accepts `DataView`/`ChildDataView` (verified for customer grid and sales
  headers grid). A nested `p-table [dbset]="salesOrderDetailsView(order)"` inside the expanded row is expected to work
  without directive changes; this must be verified in P0/P2.

## 2. Goals

1. Add an **expander column** as the first column of the **Sales orders** grid on the right side of the Customers
   workspace. Every sales-order row shows an expand/collapse icon button (collapsed: right-pointing chevron; expanded:
   down-pointing chevron) with accessible label/tooltip and `aria-expanded` state.
2. Expanding a `SalesOrderHeader` row loads that order's **`SalesOrderDetail` rows from the backend** using the existing
   `ReadSalesOrderDetail` query filtered by `SalesOrderId` and displays them in a nested **read-only subgrid** inside the
   expanded row.
3. Project the detail rows through framework views/associations: use `ChildDataView<SalesOrderDetail>` with association
   `SalesOrderDetail_SalesOrder` and `parentItem = expandedHeader` (one view per expanded order, cached by
   `SalesOrderId`; see §5/§8), instead of binding directly to the `SalesOrderDetail` DbSet.
4. Handle loading, empty, collapse/re-expand, multiple expanded rows, customer switch, Refresh, delete/clear and stale
   request cases cleanly; keep the sales headers grid read-only and existing customers/orders behavior intact.
5. Add unit tests, browser verification, and update docs (`AGENTS.md`, `DOCS/user-guide.md`, spec implementation notes).

## 3. Non-goals

- Editing, inserting, deleting, or refreshing individual `SalesOrderDetail` rows (the subgrid is read-only; existing
  backend Insert/Update/Delete handlers for `SalesOrderDetail` are not wired into this UI).
- Editing or expanding other grids (customer grid, product grid, dynamic grid).
- Adding a Product-name column via `ReadProduct` / product lookup or loading `Product` navigation for detail rows
  (Product ID is available on `SalesOrderDetail`; a product lookup is an optional decision in §8 only).
- Changing backend queries/handlers, `MainDemo.xml`, `adwDB.ts`, or `jriapp-lib` (existing `ReadSalesOrderDetail` and
  `SalesOrderDetail_SalesOrder` are sufficient). Any `TableJriapDirective` change would be type-only and only if P0
  discovers a real blocker.
- Reworking the existing customer selection, 300 ms sales-header debounce, arrow-key navigation, or the customer editor
  dialog.

## 4. UX design

### 4.1 Sales orders grid with expander column

- Keep the right **Sales orders** panel card, header/subtitle, loading overlay for headers, and empty states unchanged.
- Sales headers table columns become **6** total:
  1. **Expander** (first, narrow ~2.75–3rem; header cell blank with `aria-label="Expand"` or visually hidden text);
  2. **Sales order** (`SalesOrderNumber`, bold);
  3. **Order date** (`OrderDate`, `dd.MM.yyyy`);
  4. **Due date** (`DueDate`, `dd.MM.yyyy`);
  5. **Status** (`Status` tag/label helper);
  6. **Total due** (`TotalDue`, right-aligned `1.2-2`).
- Each data row's expander cell contains an icon button:
  - collapsed: `pi pi-chevron-right`, label/tooltip **Expand order details**;
  - expanded: `pi pi-chevron-down`, label/tooltip **Collapse order details**;
  - `[pRowToggler]="order"`, `[attr.aria-expanded]="expanded"`, `type="button"`;
  - clicking the expander button toggles expansion; the rest of the sales row stays non-selectable/read-only and does
    not open any dialog or navigate.
- Use `rowExpandMode="multiple"` (recommended; see §8.1) so several orders can be open at once. `expandedRowKeys`
  is tracked/cleared by the component when the customer/header set changes.
- Empty sales headers row `colspan` changes from `5` to `6`; sales table `min-width` increases slightly (e.g.
  `38rem`–`40rem`) to keep the expander and columns usable; horizontal scrolling stays inside the card.

### 4.2 Expanded row subgrid

- Use `<ng-template pTemplate="expandedrow" let-order>` rendering a full-width row (`<td [attr.colspan]="6">` or a
  nested container with a `p-table`) directly below the header row.
- Inside the expanded row, show a compact read-only subgrid for that order:
  - columns recommended (see §8.2): **Product ID** (`ProductId`), **Qty** (`OrderQty`), **Unit price** (`UnitPrice`,
    `1.2-2`), **Discount** (`UnitPriceDiscount`, percent formatting), **Line total** (`LineTotal`, right-aligned
    `1.2-2`); optional order-line ID/Product name only if approved in §8.
  - rows sorted by `SalesOrderDetailId ASC` (deterministic; see §8.5);
  - bind the nested `p-table` to `salesOrderDetailsView(order)` (`ChildDataView<SalesOrderDetail>`) with
    `[dbset]`, `dataKey="SalesOrderDetailId"`, `styleClass="p-datatable-gridlines sales-details-table"`,
    `scrollable` with a bounded height (e.g., `scrollHeight="320px"`) and horizontal scroll on narrow widths;
  - no paginator, no selection, no edit/delete actions, no row expander;
  - accessible label on the nested table, e.g. `aria-label="Details for sales order SO71783"` / `Order details`.
- States inside the expanded row:
  - **loading**: inline spinner/progress indicator and/or text `Loading order details...`; avoid showing
    "No details" while the request is pending;
  - **loaded with rows**: nested grid shows the order's details;
  - **loaded with zero rows**: `No details for this order.` (some orders may have none);
  - **error**: surface through existing error toast and an inline message (`Could not load order details.`) with an
    optional retry action (or collapse/re-expand retries; see §8.6).
- Collapsing hides the expanded row; the header row's icon returns to chevron-right. Re-expanding may reuse cached
  details (recommended) or reload; either way it must not duplicate rows or throw.

### 4.3 Interaction and lifecycle edge cases

- **Expand** calls `customerService.loadSalesOrderDetails(header)` (via `(onRowExpand)` or the toggle handler) and
  marks that order as loading. Only one request per `SalesOrderId` is in flight at a time; repeated expand clicks while
  loading do not send duplicate queries.
- **Collapse** removes the row from `expandedSalesOrderKeys` and stops showing its loading indicator; if a request is
  still in flight, its result may populate the cached view but must not reopen the row or show stale UI.
- **Multiple expanded rows**: expanding order A then B shows each order's own `ChildDataView` rows independently; both
  queries append/merge into the shared `SalesOrderDetail` DbSet without clearing each other.
- **Customer selection change / unselect / new / deleted customer**: reset expanded state, clear cached detail views
  and the `SalesOrderDetail` DbSet; pending detail responses from the old customer are ignored. The right panel returns
  to existing header loading/empty behavior.
- **Refresh**: refreshing customers/sales headers clears expanded rows and detail cache (or explicitly reloads? see
  §8.8; recommended reset so stale line items are not shown); the next expand queries fresh details.
- **Header selection / arrow keys on customers**: unchanged; expander is only in the sales table.
- **Delete/Reject/Submit customer flows**: unchanged; when sales headers are cleared/reloaded the detail state resets
  with them.
- **Duplicate/empty safety**: if the backend returns zero details, show the empty message; if a stale response arrives
  after clear/customer change, ignore it; if the same order is re-expanded after cache clear, query again.

### 4.4 Accessibility and responsive

- Expander buttons are real `<button type="button">` elements with `aria-label`/`aria-expanded`, tooltips, and
  keyboard activation (Enter/Space) via native button semantics; focus remains on the button after toggling.
- Nested detail table has an accessible name and visible column headers; numeric columns right-aligned where
  appropriate; loading/empty/error text is readable.
- Narrow layout: the right sales panel stacks below the customers panel as today; sales table and nested detail table
  scroll horizontally inside their cards; no page-level horizontal overflow introduced by the nested table.
- Console stays free of errors (only pre-existing dev-server/autofocus info messages).

## 5. Technical design

### 5.1 Files (planned)

| Path (`ClientApp/projects/client-app/src/…` unless noted) | Change |
|---|---|
| `services/customer.service.ts` | Add `SalesOrderDetail` imports/types, per-order `ChildDataView<SalesOrderDetail>` cache keyed by `SalesOrderId`, `getSalesOrderDetailsView(header)`, `loadSalesOrderDetails(header)`, `clearSalesOrderDetails()`, detail request/generation guards and loading/count state as needed; clear details when sales headers are cleared/changed. Keep existing customer/header behavior unchanged. |
| `services/customer.service.spec.ts` | Extend mocked metadata fixture with `SalesOrderDetail` DbSet + `SalesOrderDetail_SalesOrder` association + `ReadSalesOrderDetail` method; test detail view creation/type/sort, query payload/filter/sort/paging flags, append behavior for multiple orders, dedupe/race/clear, ineligible header handling, helper(s). |
| `app/db-sample/customers/customers.component.ts` | Add expansion state (`expandedSalesOrderKeys`, detail loading/error maps), `onSalesOrderExpand`/`onSalesOrderCollapse`/toggle handlers, `salesOrderDetailsView(order)`, loading/empty/error helpers, reset on customer selection/unselect/refresh/delete/reconcile; wire new service methods and observables. |
| `app/db-sample/customers/customers.component.html` | Add expander `<th>` + first `<td>` icon button with `pRowToggler`/`aria-expanded`; add `<ng-template pTemplate="expandedrow" let-order>` nested read-only `p-table` bound to detail view with loading/empty/error states; update sales table `[expandedRowKeys]`, `(onRowExpand)`/`(onRowCollapse)`, `rowExpandMode="multiple"`, empty `colspan="6"`, min-width. |
| `app/db-sample/customers/customers.component.scss` | Expander column/button styles, expanded row/nested subgrid spacing/borders, loading/empty/error styles, detail table numeric alignment and bounded scroll, responsive tweaks. |
| `app/db-sample/customers/customers.component.spec.ts` | Update stubs for new service methods/state; add specs for expand/collapse handlers, loading flag, clearing/reset on customer change/refresh/unselect/delete, empty/error state helpers, multiple expanded rows; keep existing 13 specs passing/updated. |
| Optional `directives/table-jriap.directive.ts` | Only if P0/P2 finds a compile/runtime issue binding a nested `p-table` to `ChildDataView<SalesOrderDetail>`; input is already `any`, expected no change. Do not change library behavior unless a real blocker is found. |
| `AGENTS.md`, `DOCS/user-guide.md` | Document expandable sales-order detail subgrid, `SalesOrderDetail` view/query/association, columns, caching/reset behavior, baseline 542 details / examples, updated test counts. |

### 5.2 `CustomerService` design

After `initialize` / `_initViews`:

```ts
private _salesOrderDetailsViews = new Map<number, ChildDataView<SalesOrderDetail>>();
private _salesOrderDetailsRequests = new Map<number, Promise<IQueryResult<SalesOrderDetail> | null>>();
private _salesOrderDetailsGeneration = 0;
```

- **`getSalesOrderDetailsView(header: SalesOrderHeader): ChildDataView<SalesOrderDetail> | null`**
  - returns `null` if header is null/detached/deleted/new or `SalesOrderId` is null/undefined;
  - returns existing cached view from `_salesOrderDetailsViews` by `header.SalesOrderId` if present;
  - otherwise creates a `ChildDataView<SalesOrderDetail>` with:
    ```ts
    association: this._dbContext.associations.getSalesOrderDetail_SalesOrder(),
    fn_sort: compareSalesOrderDetails, // SalesOrderDetailId ASC (null-safe, deterministic)
    refreshTimeout: 0,
    explicitRefresh: true
    ```
    sets `parentItem = header` (guard with try/catch; invalid parent returns `null` and clears view),
    stores it in the map, and returns it. The view projects only children of that header through the association;
    `SalesOrderDetail` rows from other expanded orders are filtered out by `parentItem`.
  - `compareSalesOrderDetails(a, b)` exported helper sorts by `SalesOrderDetailId` ascending (fallback `0` for null).
- **`loadSalesOrderDetails(header: SalesOrderHeader): Promise<IQueryResult<SalesOrderDetail> | null>`**
  - validate eligibility (`isSalesOrderHeaderEligible` or inline guard: live item, not detached/deleted/new, numeric
    `SalesOrderId`); if ineligible return `null` with no request and clear/ignore the view;
  - if `_salesOrderDetailsRequests.has(id)`, return the existing in-flight promise (dedupe);
  - capture `const generation = this._salesOrderDetailsGeneration` and `requestId`/order id;
  - create the query on `this._dbContext.dbSets.SalesOrderDetail`:
    ```ts
    const query = detailDbSet.createReadSalesOrderDetailQuery();
    query.isClearPrevData = false;       // keep other expanded orders' rows; append/merge this order
    query.isPagingEnabled = false;       // metadata enablePaging=false
    query.isIncludeTotalCount = false;   // handler returns totalCount: null
    query.pageIndex = -1;                // bypass paging
    query.where('SalesOrderId', 'Equals', header.SalesOrderId);
    query.orderBy('SalesOrderDetailId', 'ASC');
    ```
    Note: `isClearPrevData = false` means the query does not clear the `SalesOrderDetail` DbSet or abort another
    order's query; rows merge by composite key. If an order is reloaded, existing rows with the same keys merge
    rather than duplicate. If implementation prefers single-expansion mode, use `isClearPrevData = true` and one view
    (see §8.1); the multiple mode above is recommended.
  - store the promise in `_salesOrderDetailsRequests`; after `query.load()`:
    - if `generation !== _salesOrderDetailsGeneration` (cleared/customer changed), return `null` without touching
      views;
    - call `view.refreshSync()` (deterministic projection; view also reacts to DbSet changes);
    - update per-order count/loading state;
    - return result.
  - catch: swallow `AbortError`/stale generation (`return null`); rethrow real errors for component/service error
    handling; finally delete the in-flight entry (only if same promise/id).
- **`clearSalesOrderDetails(): void`**
  - increments `_salesOrderDetailsGeneration`;
  - disposes and clears all cached `ChildDataView<SalesOrderDetail>` instances in the map (clear map);
  - clears the in-flight request map (pending promises see stale generation and ignore results);
  - clears `dbContext.dbSets.SalesOrderDetail` (`clear()` in try/catch) and resets any detail count/loading subjects;
  - called from `loadSalesOrdersForCustomer` when switching to another customer / null / ineligible / clearing sales
    headers (`_clearSalesOrders`), and exposed for component reset on Refresh/unselect if needed. Do not clear details
    while simply expanding/collapsing rows of the same customer unless the customer/header set is being reloaded.
- Optional pure helpers exported for tests:
  - `compareSalesOrderDetails(a, b)`;
  - `isSalesOrderHeaderEligible(header)` (live, not deleted/new/detached, numeric `SalesOrderId`);
  - formatting helpers if needed (`formatSalesOrderDetailDiscount` / `getSalesOrderDetailStatus` not required; use
    PrimeNG `number`/`percent` pipes in template).
- Existing `salesOrdersView`, `loadSalesOrdersForCustomer`, 300 ms `Debounce`, selection/refresh/reconcile behavior
  remain intact; `clearSalesOrderDetails()` is invoked whenever the headers set is cleared/replaced so detail rows and
  cached views cannot outlive their parent headers.

### 5.3 Component design (`CustomersComponent`)

- State:
  - `expandedSalesOrderKeys: { [key: string]: boolean } = {}` — bound `[expandedRowKeys]="expandedSalesOrderKeys"` on
    the sales `p-table`; cleared on customer/header reset; updated by PrimeNG events (and handlers defensively).
  - `detailLoading: { [salesOrderId: number]: boolean } = {}` — set true on expand load start, false on settle;
    helper `isSalesOrderDetailLoading(order)` reads it.
  - `detailErrors: { [salesOrderId: number]: string } = {}` (or boolean/string) — optional inline error message;
    cleared on successful retry/expand/customer reset.
- Methods:
  - `salesOrderDetailsView(order: SalesOrderHeader): ChildDataView<SalesOrderDetail> | null` delegates to
    `customerService.getSalesOrderDetailsView(order)` (called from the expanded-row template).
  - `isSalesOrderExpanded(order)` / template `let-expanded="expanded"` — uses PrimeNG state/expanded keys for the
    chevron icon and aria-expanded.
  - `onSalesOrderExpand(order: SalesOrderHeader)` (wired from `(onRowExpand)` or toggle handler):
    - if ineligible return;
    - mark `detailLoading[id] = true`, clear `detailErrors[id]`;
    - call `customerService.loadSalesOrderDetails(order)` and on resolve/catch clear loading for that id (if still
      current); on real error set `detailErrors[id] = 'Could not load order details.'` (service already shows toast
      through existing error binding, or component shows toast consistently with existing patterns); call
      `cdr.markForCheck()/detectChanges()` as needed.
  - `onSalesOrderCollapse(order: SalesOrderHeader)`: delete the key from `expandedSalesOrderKeys`; clear loading/error
    display for that row as appropriate (keep cached view/rows for re-expand); do not clear other expanded rows.
  - `resetSalesOrderDetailState()`: sets `expandedSalesOrderKeys = {}`, clears `detailLoading`/`detailErrors`; call
    from customer selection/unselect, `reconcileSelectedCustomerAfterLoad` when reloading/clearing sales headers,
    delete-selected cleanup, and Refresh flow (along with service `clearSalesOrderDetails()` when headers reload/clear).
  - Keep existing `onCustomerSelected`, `onCustomerUnselected`, `reconcileSelectedCustomerAfterLoad`,
    `onRefresh`, `onSubmit`, `onReject`, delete handlers; add detail-state reset where sales headers are reloaded/cleared.
- Template sketch for the sales table:

```html
<p-table [dbset]="salesOrdersView"
         [expandedRowKeys]="expandedSalesOrderKeys"
         rowExpandMode="multiple"
         (onRowExpand)="onSalesOrderExpand($event.data)"
         (onRowCollapse)="onSalesOrderCollapse($event.data)"
         dataKey="SalesOrderId"
         ...>
  <ng-template pTemplate="header">
    <tr>
      <th class="expander-header" aria-label="Expand"></th>
      <th>Sales order</th>
      ...
    </tr>
  </ng-template>
  <ng-template pTemplate="body" let-order let-expanded="expanded">
    <tr>
      <td class="expander-cell">
        <button type="button" pButton pRipple
                class="p-button-rounded p-button-text p-button-sm expander-button"
                [pRowToggler]="order"
                [attr.aria-expanded]="expanded"
                [attr.aria-label]="expanded ? 'Collapse order details' : 'Expand order details'"
                [pTooltip]="expanded ? 'Collapse details' : 'Expand details'">
          <i class="pi" [ngClass]="expanded ? 'pi-chevron-down' : 'pi-chevron-right'"></i>
        </button>
      </td>
      <td class="name-cell">{{ order.SalesOrderNumber || ('#' + order.SalesOrderId) }}</td>
      ...
    </tr>
  </ng-template>
  <ng-template pTemplate="expandedrow" let-order>
    <tr class="sales-details-row">
      <td [attr.colspan]="6">
        <div class="sales-details-container">
          <div class="sales-details-loading" *ngIf="isSalesOrderDetailLoading(order)">
            <p-progressSpinner strokeWidth="4"></p-progressSpinner>
            <span>Loading order details...</span>
          </div>
          <ng-container *ngIf="!isSalesOrderDetailLoading(order)">
            <p-table [dbset]="salesOrderDetailsView(order)"
                     dataKey="SalesOrderDetailId"
                     styleClass="p-datatable-gridlines sales-details-table"
                     [scrollable]="true" scrollHeight="320px"
                     [tableStyle]="{ 'min-width': '30rem' }"
                     [attr.aria-label]="'Details for sales order ' + (order.SalesOrderNumber || order.SalesOrderId)">
              <ng-template pTemplate="header">
                <tr>
                  <th>Product ID</th>
                  <th>Qty</th>
                  <th class="number-header">Unit price</th>
                  <th class="number-header">Discount</th>
                  <th class="number-header">Line total</th>
                </tr>
              </ng-template>
              <ng-template pTemplate="body" let-detail>
                <tr>
                  <td>{{ detail.ProductId }}</td>
                  <td>{{ detail.OrderQty }}</td>
                  <td class="number-cell">{{ detail.UnitPrice | number: '1.2-2' }}</td>
                  <td class="number-cell">{{ detail.UnitPriceDiscount | percent: '1.2-2' }}</td>
                  <td class="number-cell">{{ detail.LineTotal | number: '1.2-2' }}</td>
                </tr>
              </ng-template>
              <ng-template pTemplate="emptymessage">
                <tr><td colspan="5" class="empty-message">No details for this order.</td></tr>
              </ng-template>
            </p-table>
          </ng-container>
          <div class="sales-details-error" *ngIf="detailError(order)">{{ detailError(order) }}</div>
        </div>
      </td>
    </tr>
  </ng-template>
  <ng-template pTemplate="emptymessage">
    <tr><td colspan="6" class="empty-message">{{ salesOrdersEmptyMessage }}</td></tr>
  </ng-template>
</p-table>
```

- Notes:
  - `TableJriapDirective` on nested `p-table` receives a `ChildDataView<SalesOrderDetail>`; if `salesOrderDetailsView`
    returns `null` for an invalid header, guard template rendering with `*ngIf="salesOrderDetailsView(order) as detailsView"`
    or ensure view exists for live expanded rows.
  - `pRowToggler` handles click/keyboard button activation; `(onRowExpand)` triggers detail loading after the table
    expands the row. If using a click handler instead, stop propagation so the outer row does not react.
  - Nested table rows must not trigger the customers grid keydown handler (handler is scoped to the customer table
    wrapper, so the right panel is unaffected).
  - Keep `p-table` sales table's `dataKey="SalesOrderId"` (required for expansion); update `[tableStyle]` min-width and
    empty `colspan` to 6.
- CSS:
  - `.expander-header`/`.expander-cell` narrow width (~2.75rem), centered icon button, no row-select cursor;
  - `.sales-details-row > td` padding/background (subtle surface variation), `.sales-details-container` padding;
  - nested table min-width and bounded scroll height; numeric headers/cells right-aligned (`number-header`,
    `number-cell`); loading/empty/error styles consistent with existing workspace;
  - responsive: nested table scrolls horizontally inside expanded cell at narrow viewport; no outer overflow.

### 5.4 Tests

- `services/customer.service.spec.ts`:
  - extend mocked metadata with `SalesOrderDetail` DbSet (fields above) + `SalesOrderDetail_SalesOrder` association
    (`parentDbSetName: 'SalesOrderHeader'`, `childDbSetName: 'SalesOrderDetail'`, `childToParentName: 'SalesOrder'`,
    `parentToChildrenName: 'SalesOrderDetail'`, `fieldRels: [{ parentField: 'SalesOrderId', childField: 'SalesOrderId' }]`)
    + query method `ReadSalesOrderDetail`;
  - helpers: `compareSalesOrderDetails` ascending SalesOrderDetailId/null-safe; `isSalesOrderHeaderEligible` for
    live/deleted/new/detached/null-id headers;
  - integration (`fakeAsync` + `HttpTestingController`): `getSalesOrderDetailsView` returns `ChildDataView` cached by
    order id, `parentItem` set, `loadSalesOrderDetails` sends `SalesOrderDetail`/`ReadSalesOrderDetail` query with
    `filterInfo SalesOrderId Equals`, `sortInfo SalesOrderDetailId ASC`, `pageIndex=-1`, `isIncludeTotalCount=false`,
    `isClearPrevData=false`; projection shows only that order's details; expanding two orders (two queries) keeps both
    views' rows independent; duplicate in-flight call shares one request; ineligible header skips request; collapse/
    re-expand cache behavior; `clearSalesOrderDetails` disposes/clears views/rows and ignores a late response from
    before clear; changing customer clears detail cache.
- `customers.component.spec.ts`:
  - update stub with `getSalesOrderDetailsView`, `loadSalesOrderDetails` spy, `clearSalesOrderDetails` spy;
  - expand/collapse handler specs: expand sets loading true and calls service with order; resolve clears loading;
    collapse removes expanded key and preserves cache/other expanded orders; error sets inline error message; multiple
    expanded rows tracked independently; reset on customer selection/unselect/refresh/delete clears expanded keys,
    loading/error state and calls clear where appropriate; empty/loading/error helper logic; template structure check
    if using fixture tests (optional; direct construction tests cover logic).
- `jriapp-lib`/backend tests unchanged; `TableJriapDirective` + nested view verified in browser; backend baseline
  remains 49 pass / 1 skip if untouched.

## 6. Acceptance criteria

1. Sales orders grid has an **expander column** as its first column; each header row has an expand/collapse icon button
   (chevron-right collapsed, chevron-down expanded) with tooltip/aria-label/`aria-expanded`; sales table has 6
   columns (expander + 5 existing), empty row `colspan="6"`.
2. Clicking expand on a `SalesOrderHeader` row loads its `SalesOrderDetail` rows from the backend (`ReadSalesOrderDetail`
   filtered by `SalesOrderId`, sorted `SalesOrderDetailId ASC`, `pageIndex=-1`, `isIncludeTotalCount=false`) and shows
   them in a nested read-only subgrid under that row with columns Product ID, Qty, Unit price, Discount, Line total
   (and accessible table label).
3. Detail rows are projected through `ChildDataView<SalesOrderDetail>` using association `SalesOrderDetail_SalesOrder`
   and `parentItem = expandedHeader`; multiple expanded orders each show their own rows without clearing each other;
   collapse hides the subgrid, re-expand reuses cached details (or reloads without duplicates).
4. Loading state shows while details are loading; empty state shows `No details for this order.` for an order with zero
   details; real errors show an inline message/toast and do not break the grid; rapid expand/collapse and stale
   responses after customer switch/clear are handled without duplicates, stale rows, or console errors.
5. Switching customer, unselecting, Refresh, deleting the selected customer, and new/deleted/ineligible headers reset
   expanded rows and detail cache/rows appropriately; existing customers grid, header debounce/arrow navigation, header
   empty states, edit/delete/submit/reject flows remain unchanged.
6. Read-only: no editing/inserting/deleting/selecting detail rows and no dialog opens from sales/detail rows; sales
   headers and details remain read-only.
7. Keyboard/accessibility: expander button is focusable and toggles with Enter/Space, aria-expanded updates, icon
   changes, focus stays on the button; nested table has accessible label/headers; narrow layout scrolls horizontally
   inside cards; console clean apart from pre-existing info messages.
8. Builds/tests pass: `ng build ClientApp` dev + production, `ng test jriapp-lib` (341), `ng test ClientApp`
   (existing + new specs), `dotnet build AngularTest.sln`, `dotnet test` (49 pass / 1 skip if backend untouched);
   AdventureWorksLT baseline remains 440 customers / 32 sales-order headers / 542 details, with examples 71783 (43
   details), 71946 (1 detail), 71774 (2 details); no test data persisted.

## 7. Verification plan

- `ClientApp/`: `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`,
  `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false
  --browsers=ChromeHeadless` (rebuild `jriapp-lib` only if library source changes).
- Backend (regression, no changes expected): `dotnet build AngularTest.sln` (stop running `Application.exe` if it locks
  DLLs), `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`.
- Optional API probes: `ReadSalesOrderDetail` with `SalesOrderId Equals 71783` returns 43 rows; `71946` returns 1;
  `71774` returns 2; sort `SalesOrderDetailId ASC`; `isIncludeTotalCount=false`.
- Chrome DevTools MCP on `http://127.0.0.1:4200/db/customers` (backend `:5001`, dev `:4200`):
  - initial / no customer selected: sales empty message unchanged, no expander rows;
  - select customer 24 (Kevin Liu, search `Liu`) -> header `SO71783`; expand -> subgrid shows 43 detail rows with
    Product ID/Qty/Unit price/Discount/Line total; network `POST /api/demo/query/` for `ReadSalesOrderDetail` has
    `filterInfo SalesOrderId Equals 71783`, sort `SalesOrderDetailId ASC`, `pageIndex -1`,
    `isIncludeTotalCount false`; icon changes to chevron-down/`aria-expanded=true`; collapse hides subgrid/icon reverts;
    re-expand works without duplicate rows;
  - select customer 466 (Janeth Esteves, search `Esteves`) -> `SO71946`; expand -> 1 detail row; select customer 294 ->
    no headers/no details; no stale detail rows from previous customer;
  - multiple expanded rows (if multiple mode): expand orders 71774/71783/71946 where available (or two orders via data
    probe) and verify each shows its own detail count; loading indicator visible while request pending (e.g., throttle
    or observe); collapse one keeps the other;
  - Refresh resets expanded rows/details; delete/reject/clear selection resets details; edit/delete dialogs unchanged;
  - keyboard: Tab to expander button, Enter/Space toggles, focus stays; arrow-key navigation in customer grid still
    selects rows and refreshes sales headers;
  - responsive: narrow viewport stacks panels and nested table scrolls horizontally inside the expanded row; console
    clean; `/db/products`, `/db/dynamic`, `/tree`, `/about` unaffected; baseline re-check 440/32/542 and no test rows.

## 8. Open questions / decisions for the owner

1. **Expansion mode** - recommended **multiple** (`rowExpandMode="multiple"`, per-order cached
   `ChildDataView<SalesOrderDetail>` map, append queries `isClearPrevData=false`); alternative **single** (only one
   order expanded at a time, one view, `isClearPrevData=true`). Confirm multiple.
2. **Subgrid columns** - recommended 5 columns: Product ID, Qty, Unit price, Discount, Line total; optional Product
   name/order-line ID columns require extra Product data/query - confirm or drop.
3. **Cache/reload on re-expand** - recommended cache details per order while the customer/header set stays loaded
   (re-expand instant; clear cache on customer change/Refresh); alternative reload on every expand. Confirm.
4. **Expander interaction** - recommended expander button only (no row click/double-click expansion) to avoid
   accidental expansion; confirm.
5. **Detail sorting** - recommended `SalesOrderDetailId ASC`; alternative `ProductId ASC, SalesOrderDetailId ASC`.
6. **Error/retry UX** - recommended inline `Could not load order details.` + existing error toast, with retry by
   collapse/re-expand (optional Retry button); confirm whether explicit Retry button is wanted.
7. **Nested table sizing** - recommended fixed `scrollHeight="320px"` inside expanded row, no paginator (metadata
   paging disabled; max 46 details observed); confirm height/no paginator.
8. **Refresh behavior** - recommended reset expanded rows and detail cache on Refresh, so next expand loads fresh
   details; alternative keep expansion and reload expanded orders' details. Confirm reset.

## 9. Implementation notes

_Completed 2026-12-26._

### 9.1 Decisions taken for §8

1. **Expansion mode** — **multiple** (`rowExpandMode="multiple"`, per-order cached `ChildDataView<SalesOrderDetail>` map, append/merge detail queries with `isClearPrevData=false`).
2. **Subgrid columns** — 5 columns: **Product ID**, **Qty**, **Unit price**, **Discount** (percent), **Line total**; optional Product-name column dropped.
3. **Cache/reload** — details are cached per `SalesOrderId` until the customer changes or Refresh resets them; collapse/re-expand reuses the cached view with no extra request.
4. **Expander interaction** — expander icon button only; no row click/double-click expansion.
5. **Detail sorting** — `SalesOrderDetailId ASC` (null-safe comparator `compareSalesOrderDetails`).
6. **Error/retry UX** — inline `Could not load order details.` message (existing service/DbContext error hook surfaces the toast); retry by collapse/re-expand (no separate Retry button).
7. **Nested table sizing** — `scrollHeight="320px"`, `min-width: 30rem`, no paginator.
8. **Refresh behavior** — Refresh clears expanded rows and detail cache; next expand loads fresh details.

### 9.2 Files changed

| Path | Change |
|---|---|
| `ClientApp/projects/client-app/src/services/customer.service.ts` | Added `SalesOrderDetail` import; helpers `compareSalesOrderDetails` and `isSalesOrderHeaderEligible`; `_salesOrderDetailsViews`/`_salesOrderDetailsRequests`/`_salesOrderDetailsLoaded`/`_salesOrderDetailsGeneration` state; `getSalesOrderDetailsView(header)`, `loadSalesOrderDetails(header)`, `clearSalesOrderDetails()`, `salesOrderDetailsDbSet` getter; clears detail state when customer/headers change; detail query uses `ReadSalesOrderDetail` with `isClearPrevData=false`, `isPagingEnabled=false`, `isIncludeTotalCount=false`, `pageIndex=-1`, `SalesOrderId Equals`, `SalesOrderDetailId ASC`. |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.ts` | Added `expandedSalesOrderKeys`, `detailLoading`, `detailErrors`, detail token, `salesOrderDetailsView`, `isSalesOrderExpanded`, `isSalesOrderDetailLoading`, `salesOrderDetailError`, `onSalesOrderExpand`, `onSalesOrderCollapse`, `resetSalesOrderDetailState`; resets detail state on customer select/unselect/clear/reconcile/delete; calls `clearSalesOrderDetails` on reset. |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.html` | Added expander `<th>`/button column with `pRowToggler`, chevron icons, tooltip/aria labels; bound `[expandedRowKeys]`, `rowExpandMode="multiple"`, `(onRowExpand)`/`(onRowCollapse)`; added `pTemplate="expandedrow"` nested read-only `p-table` bound to `salesOrderDetailsView(order)` with loading/error/empty states and columns Product ID/Qty/Unit price/Discount/Line total; sales empty `colspan="6"`, min-width `38rem`; named `role="region"` container for accessibility. |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.scss` | Expander column/button styles, expanded row/details container/panel, loading/error styles, compact nested table numeric alignment and bounded scroll. |
| `ClientApp/projects/client-app/src/services/customer.service.spec.ts` | Extended mocked metadata with `SalesOrderDetail` DbSet/association/query; added detail comparator/eligibility helper specs and integration specs for cached views, query payload/projection/order, multiple-order append, in-flight dedupe, invalid headers, clear/stale response, customer-change clearing. |
| `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.spec.ts` | Updated stubs; added specs for expand/collapse and multiple expanded keys, loading/error/stale-result handling, and reset on customer select/unselect. |
| `AGENTS.md`, `DOCS/user-guide.md` | Documented expandable sales-order detail subgrid, `SalesOrderDetail` query/view/cache/reset behavior, columns, baseline 542 details / examples, updated test counts. |

No changes to `TableJriapDirective`, `jriapp-lib`, backend code, metadata (`MainDemo.xml`), or generated `adwDB.ts`.

### 9.3 Findings / behavior notes

- **Expanded row template** — PrimeNG 19 `pTemplate="expandedrow"` with body context `let-expanded="expanded"` works with `pRowToggler`; `[expandedRowKeys]` and `rowExpandMode="multiple"` keep expansion state in sync. The nested `p-table [dbset]="detailsView"` binds to the cached `ChildDataView<SalesOrderDetail>` with `dataKey="SalesOrderDetailId"`; no directive change was needed.
- **Multiple orders** — detail queries use `isClearPrevData=false` so rows for multiple expanded orders merge into the shared `SalesOrderDetail` DbSet; each cached `ChildDataView` filters by its own `parentItem` through `SalesOrderDetail_SalesOrder`. Live AdventureWorksLT data has one header per customer, so simultaneous multi-order expansion is covered by service/component unit tests plus PrimeNG `rowExpandMode="multiple"` (browser verified single-order expand/collapse/cache).
- **Cache/clear** — `loadSalesOrderDetails` returns cached details without a request when already loaded for the current customer; `clearSalesOrderDetails` increments a generation token, disposes/clears views, clears in-flight/loaded maps and the `SalesOrderDetail` DbSet; stale responses are ignored. Customer selection/unselect/delete/Refresh/reconcile reset expanded keys and clear detail state.
- **Accessibility** — expander is a native `<button type="button">` with `aria-expanded`/`aria-label`/tooltip; Enter/Space toggle and keep focus on the button. The details wrapper is a named `role="region"` (`Details for sales order SO...`) containing the nested table.
- **Loading/empty/error** — loading shows spinner + `Loading order details...`; errors show `Could not load order details.`; empty message `No details for this order.` is in the nested table template (all 32 live headers have at least one detail, so empty was verified via template/unit path only).
- **Wire payload** — `isClearPrevData` is client-side query state (not part of the JSON request body); append behavior is verified by loading two orders and retaining both views' rows.
- **Keyboard scroll performance** — rapid `ArrowUp`/`ArrowDown` selection changes previously updated `salesOrdersView.parentItem`, cleared detail state and emitted loading/count subjects on every keydown, rebuilding the sales grid/tables per row. `CustomerService` now tracks `_salesOrdersPending`: only the first selection of a pending debounce burst sets the parent, clears cached details and flips loading/count (with duplicate-emission guards); subsequent selections only reset the `Debounce` timer and the latest customer's parent/query runs in the debounced callback. `clearSalesOrderDetails` fast-paths when no detail views/requests/loaded rows exist, and component detail-state reset skips allocations/CD when nothing is expanded/loading. Browser 30-key burst (16 ms interval) measured 67 frames, 16.4 ms average / 18.9 ms max frame gap, final row selected/scrolled into view and only **1** debounced header query for the final customer.

### 9.4 Verification results

- `npx ng build ClientApp` — exit **0**.
- `npx ng build ClientApp --configuration production` — exit **0**; pre-existing bundle budget warning (2.05 MB vs 2.00 MB, +52.59 kB).
- `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` — **341 SUCCESS**.
- `npx ng test ClientApp --watch=false --browsers=ChromeHeadless` — **90 SUCCESS** (16 component + 19 CustomerService specs; 8 new detail-subgrid specs + keyboard-scroll burst coalescing spec).
- `dotnet build AngularTest.sln` — **0 errors** (5 pre-existing nullable warnings in `RIAppDemo.BLL`; running `Application.exe` stopped first to release output DLLs, backend restarted afterwards).
- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` — **49 passed, 1 skipped** (`PostgresTests`).
- Chrome DevTools MCP on `/db/customers`:
  - sales table headers: expander (`aria-label="Expand"`) + Sales order/Order date/Due date/Status/Total due; row button `aria-label="Expand order details"`, `aria-expanded=false`, `pi-chevron-right`;
  - customer 24 (`SO71783`): expand -> request `ReadSalesOrderDetail` with `filterInfo SalesOrderId Equals 71783`, `sortInfo SalesOrderDetailId ASC`, `pageIndex=-1`, `isIncludeTotalCount=false`; subgrid 43 detail rows (Product ID/Qty/Unit price/Discount/Line total, e.g. `738 / 4 / 202.33 / 0.00% / 809.33`); icon/aria change to chevron-down/true; collapse hides subgrid/region and reverts icon; re-expand shows 1 row/43 rows with **0** additional requests;
  - customer 466 (`SO71946`): expand -> 1 detail row (`9 / 1 / 31.58 / 0.00% / 31.58`), region label `Details for sales order SO71946`; Refresh resets expansion (icon chevron-right, no detail rows), re-expand sends a fresh request and shows the detail row;
  - customer 294 (Alberto F. Baltazar): `0 orders`, `No sales orders for this customer.`, no expander rows;
  - Slow 3G emulation: expand shows `Loading order details...` + spinner with no detail table while pending, then 43 rows after completion;
  - keyboard: Enter collapses and Space re-expands with focus retained on the expander button;
  - console only webpack/angular info messages (no errors).
- Baseline re-checked via API: **440 customers / 32 sales-order headers / 542 detail rows** (71783: 43, 71946: 1, 71774: 2); no persisted test data.
