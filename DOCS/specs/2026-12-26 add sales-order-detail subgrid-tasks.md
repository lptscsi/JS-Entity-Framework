# Add expandable SalesOrderHeader row details (SalesOrderDetail subgrid) - Task tracker

- **Spec:** [`2026-12-26 add sales-order-detail subgrid.md`](2026-12-26%20add%20sales-order-detail%20subgrid.md)
- **Status:** Completed
- **Progress:** **17 / 17 tasks done** (P3.2 optional Product-name column explicitly dropped per decision)

## How to use

- Check a box (`- [x]`) only when the task meets its "Done when" criterion.
- Update the **Progress** line and the phase table when tasks complete.
- Keep task IDs stable; add notes/decisions under **Log** at the bottom.
- Work top-to-bottom within a phase; phases are ordered (P0 → P4). P3 tasks are polish/optional.

## Progress summary

| Phase | Tasks | Done |
|---|---|---|
| P0 — Prep & decisions | 2 | 2 |
| P1 — Detail views, query & cache | 4 | 4 |
| P2 — Expander column & detail subgrid UI | 5 | 5 |
| P3 — Polish & optional extensions | 2 | 2 (P3.2 dropped) |
| P4 — Verification & documentation | 4 | 4 |
| **Total** | **17** | **17** |

## P0 — Prep & decisions

- [x] **P0.1** Baseline & data audit — from `ClientApp/`: record current build/test baselines (app 82 specs: Customers component 13 + CustomerService 14; library 341; backend 49 pass / 1 skip; baseline 440 customers / 32 sales-order headers / 542 SalesOrderDetail rows). Verify live/API: `SalesOrderDetail` metadata (composite PK `SalesOrderId` + `SalesOrderDetailId`, fields incl. `LineTotal`, `OrderQty`, `ProductId`, `UnitPrice`, `UnitPriceDiscount`), association `SalesOrderDetail_SalesOrder` (`parent SalesOrderHeader`, `child SalesOrderDetail`, `childToParentName SalesOrder`, `parentToChildrenName SalesOrderDetail`, FieldRel `SalesOrderId`), generated `SalesOrderDetailDb.createReadSalesOrderDetailQuery()`/`getSalesOrderDetail_SalesOrder()`, and backend `ReadSalesOrderDetail` filtering/sorting via `PerformQuery` (`SalesOrderId Equals 71783` -> 43 rows, `71946` -> 1, `71774` -> 2). Verify PrimeNG 19 row expansion APIs (`pTemplate="expandedrow"`, `pRowToggler`, `[expandedRowKeys]`, `rowExpandMode`, `onRowExpand`/`onRowCollapse`, body context `let-expanded="expanded"`). No probe data changes.
  - Done when: baselines and facts are recorded in **Log** with evidence (no repo files changed).
- [x] **P0.2** Resolve spec §8 decisions — expansion mode (multiple recommended vs single), subgrid columns (Product ID/Qty/Unit price/Discount/Line total recommended; Product name optional), cache/reload on re-expand (cache until customer change/Refresh recommended), expander interaction (button only recommended), detail sorting (`SalesOrderDetailId ASC` recommended), error/retry UX, nested table sizing/scroll height, Refresh behavior. Record chosen options in **Log**.
  - Done when: each open question has a recorded decision.

## P1 — Detail views, query & cache

- [x] **P1.1** Detail view map & helpers — in `services/customer.service.ts`, add imports/types for `SalesOrderDetail`, export pure helpers `compareSalesOrderDetails(a, b)` (SalesOrderDetailId ASC, null-safe) and `isSalesOrderHeaderEligible(header)` (live, not detached/deleted/new, numeric `SalesOrderId`); add `_salesOrderDetailsViews: Map<number, ChildDataView<SalesOrderDetail>>` and `getSalesOrderDetailsView(header)` creating/caching a `ChildDataView<SalesOrderDetail>` with `association: dbContext.associations.getSalesOrderDetail_SalesOrder()`, `fn_sort: compareSalesOrderDetails`, `refreshTimeout: 0`, `explicitRefresh: true`, `parentItem = header`; guard invalid headers returning `null`.
  - Files: `services/customer.service.ts`.
  - Done when: view is created lazily per `SalesOrderId`, cached, projects only that header's details via the association, and is safe for invalid parents.
- [x] **P1.2** Load details query & guards — add `_salesOrderDetailsRequests` map, `_salesOrderDetailsGeneration` token, and `loadSalesOrderDetails(header)` to `CustomerService`: validate header; dedupe concurrent calls per order id; create `SalesOrderDetailDb.createReadSalesOrderDetailQuery()` with `isClearPrevData=false` (append/merge so multiple expanded orders keep rows), `isPagingEnabled=false`, `isIncludeTotalCount=false`, `pageIndex=-1`, `where('SalesOrderId','Equals', header.SalesOrderId)`, `orderBy('SalesOrderDetailId','ASC')`, `load()`; after load check generation and `view.refreshSync()`; swallow AbortError/stale-generation responses; rethrow real errors; remove in-flight entry in finally; keep per-order count/loading state if exposed.
  - Files: `services/customer.service.ts`.
  - Done when: expanding sends the filtered/sorted `ReadSalesOrderDetail` request once per order, merges rows for multiple orders, ignores stale/cleared responses, and never throws on aborts.
- [x] **P1.3** Clear/reset lifecycle — add `clearSalesOrderDetails()` (increment generation, dispose and clear cached views, clear in-flight map, clear `SalesOrderDetail` DbSet, reset count/loading state) and call it whenever sales headers are cleared/replaced or customer selection changes (within `loadSalesOrdersForCustomer` null/ineligible/replace paths and `_clearSalesOrders`), exposing it for component Refresh/reset if needed; ensure existing header 300 ms debounce/race behavior unchanged.
  - Files: `services/customer.service.ts`, `app/db-sample/customers/customers.component.ts` as needed.
  - Done when: switching customer/unselect/Refresh/delete clears detail rows and cached views; late detail responses from before clear do not repopulate state.
- [x] **P1.4** Service/helper specs — extend `services/customer.service.spec.ts` mocked metadata with `SalesOrderDetail` DbSet fields + `SalesOrderDetail_SalesOrder` association + `ReadSalesOrderDetail` query method; test `compareSalesOrderDetails`/`isSalesOrderHeaderEligible`; test detail view creation/caching/type/parentItem, query payload (`dbSetName`, `queryName`, filter `SalesOrderId Equals`, sort `SalesOrderDetailId ASC`, `pageIndex=-1`, `isIncludeTotalCount=false`, `isClearPrevData=false`), per-parent projection, multiple expanded orders appending independently, in-flight dedupe, invalid header skipping request, `clearSalesOrderDetails` clearing rows/views and ignoring late response, and customer-change clearing.
  - Files: `services/customer.service.ts`, `services/customer.service.spec.ts`.
  - Done when: all new service specs pass with `npx ng test ClientApp`.

## P2 — Expander column & detail subgrid UI

- [x] **P2.1** Expander column & icons — in `customers.component.html` add first sales-table column `<th class="expander-header" aria-label="Expand"></th>` and body first cell with icon button (`[pRowToggler]="order"`, `[attr.aria-expanded]="expanded"`, conditional `aria-label`/tooltip Expand/Collapse order details, `pi-chevron-right`/`pi-chevron-down` via `let-expanded="expanded"`); bind sales `p-table` `[expandedRowKeys]="expandedSalesOrderKeys"` / `(onRowExpand)` / `(onRowCollapse)` / `rowExpandMode="multiple"` (per P0.2); update empty row `colspan` to 6 and table min-width; keep sales table read-only.
  - Files: `customers.component.html`, `customers.component.scss`.
  - Done when: every sales header row shows a working expander icon button, icon and aria state toggle on expand/collapse, and all 6 columns render within the right panel.
- [x] **P2.2** Expanded-row detail subgrid — add `<ng-template pTemplate="expandedrow" let-order>` rendering a full-width row with nested read-only `p-table [dbset]="salesOrderDetailsView(order)"`, `dataKey="SalesOrderDetailId"`, columns Product ID/Qty/Unit price/Discount/Line total (per P0.2) with number/percent formatting, accessible label, bounded scroll height, no paginator/actions/selection; add inline loading state and empty message `No details for this order.`; error message hook.
  - Files: `customers.component.html`, `customers.component.scss`.
  - Done when: expanding a header displays its detail rows from the `ChildDataView`, loading/empty/error states render correctly, and the nested table is read-only and scrollable on narrow widths.
- [x] **P2.3** Component expansion state & handlers — add `expandedSalesOrderKeys`, `detailLoading`, detail error state, `salesOrderDetailsView(order)`, `isSalesOrderDetailLoading(order)`, `onSalesOrderExpand`, `onSalesOrderCollapse`, `resetSalesOrderDetailState` to `customers.component.ts`; wire service `loadSalesOrderDetails`/`clearSalesOrderDetails`, mark loading true/false, handle errors (toast + inline message per P0.2), preserve cache/other expanded rows on collapse, and reset expanded keys/loading/errors on customer selection/unselect/refresh/delete/reconcile flows while keeping existing header debounce/arrow navigation/dialog behavior intact.
  - Files: `customers.component.ts`, `customers.component.html`, `services/customer.service.ts` as needed.
  - Done when: expand/collapse/multiple rows/refresh/customer-switch/delete flows keep expansion and detail state consistent with no stale rows or console errors.
- [x] **P2.4** Styling, accessibility & responsive polish — style expander column/button, expanded row cell/panel, nested table borders/min-width/bounded height, numeric alignment, loading/empty/error visuals; ensure button focus/Enter/Space/aria, nested table accessible name, narrow viewport horizontal scroll inside card without page overflow, and no interference with customer arrow-key handling or sales read-only behavior; console clean apart from pre-existing info messages.
  - Files: `customers.component.html`, `customers.component.scss`.
  - Done when: UI is consistent with the workspace, keyboard/accessibility details work, and narrow layout renders cleanly.
- [x] **P2.5** Component specs — update `customers.component.spec.ts` stubs for `getSalesOrderDetailsView`/`loadSalesOrderDetails`/`clearSalesOrderDetails`; keep existing 13 specs passing; add specs for expand sets loading + calls service, resolve/catch clears loading/error, collapse removes key and preserves other expanded rows/cache, multiple expanded orders tracked independently, reset on customer selection/unselect/refresh/delete clears state/calls clear, empty/loading/error helper logic; add template/fixture assertions if feasible for expander column/icons/aria/text.
  - Files: `app/db-sample/customers/customers.component.spec.ts`.
  - Done when: updated/new component specs pass with `npx ng test ClientApp`.

## P3 — Polish & optional extensions

- [x] **P3.1** Detail grid polish — verify final column formatting (currency/percent/number alignment), loading/empty/error visuals, subgrid spacing/headers, optional detail count label in expanded row if useful, and add helper tests if formatting helpers are introduced; confirm optional extra columns from P0.2 are either implemented or explicitly dropped in **Log**.
  - Files: `customers.component.*`, `services/customer.service.ts`, specs.
  - Done when: detail subgrid formatting is polished and any optional column decisions are recorded.
- [x] **P3.2** (Optional, only if approved in P0.2) Product name / additional detail context — e.g., showing `Product.Name` or a product lookup for detail rows would require an extra `ReadProduct` query or loaded product data; implement only if approved, otherwise explicitly drop with note in **Log**.
  - Files: `customers.component.*`, `services/customer.service.ts`, specs (if implemented).
  - Done when: implemented with tests/verification, or explicitly marked dropped in **Log**.

## P4 — Verification & documentation

- [x] **P4.1** Builds & tests — `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`, `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; fix regressions. Rebuild `jriapp-lib` only if library changed.
  - Done when: all pass (updated/new Customers detail subgrid specs; backend baseline 49 pass / 1 skip if untouched).
- [x] **P4.2** Manual verification via Chrome DevTools MCP — `/db/customers`: sales table 6 columns with expander; customer 24 (`SO71783`) expand shows 43 detail rows; customer 466 (`SO71946`) expand shows 1 detail row; customer 294 no orders; network `ReadSalesOrderDetail` payload filter/sort/paging flags; icons/aria-expanded toggle; collapse/re-expand no duplicates; multiple expanded rows; loading/empty state (e.g., throttle or order with zero details if data probe/cleanup); customer switch/Refresh/delete reset details; customer arrow-key navigation and header debounce still work; expander keyboard Enter/Space; narrow viewport scroll; console clean; `/db/products`, `/db/dynamic`, `/tree`, `/about` unaffected; baseline 440/32/542 with no persisted test data.
  - Done when: every acceptance criterion in spec §6 is checked and results are noted in **Log**.
- [x] **P4.3** Documentation — update `AGENTS.md` (expandable sales-order detail subgrid, `SalesOrderDetail` view/query/association, multiple/cache/reset behavior, baseline 542 details, examples 71783/71946/71774, updated test counts) and `DOCS/user-guide.md` §3.2/§4.4 (expander and detail subgrid, `ChildDataView<SalesOrderDetail>` demo usage); fill spec §9 implementation notes (decisions, findings, files, verification).
  - Done when: docs match implementation.
- [x] **P4.4** Tracker finalization — tick completed tasks, update progress table/total, log verification outcomes and any dropped optional tasks.
  - Done when: tracker reflects final state (all done or explicitly dropped with note).

## Log

- _2026-12-26_ — Spec and tracker created (all tasks pending). Initial audit recorded in spec §1: Customers workspace master-detail with `DataView<Customer>` and `ChildDataView<SalesOrderHeader>` (300 ms debounced header loading); `SalesOrderDetail` DbSet/composite PK/fields, `SalesOrderDetail_SalesOrder` association, generated `SalesOrderDetailDb.createReadSalesOrderDetailQuery()`, and backend `ReadSalesOrderDetail` query already exist; live baseline 440 customers / 32 sales headers / 542 detail rows (order 71783: 43 details, 71946: 1, 71774: 2); PrimeNG 19 row expansion APIs (`pTemplate="expandedrow"`, `pRowToggler`, `expandedRowKeys`, `onRowExpand`/`onRowCollapse`) verified in installed package; no backend/metadata changes currently expected.
- _2026-12-26_ — **P0.1/P0.2 completed.** Baseline confirmed (app 82 specs before changes, library 341, backend 49 pass/1 skip; 440/32/542 live rows; `ReadSalesOrderDetail` filter/sort verified). Decisions recorded in spec §9.1: multiple expansion with cached per-order `ChildDataView<SalesOrderDetail>` map and append queries; 5 columns (Product ID/Qty/Unit price/Discount/Line total); cache until customer change/Refresh; expander button only; sort `SalesOrderDetailId ASC`; inline error + collapse/re-expand retry; nested table `scrollHeight=320px`/`min-width=30rem` no paginator; Refresh resets expanded state. Optional Product name column dropped (P3.2).
- _2026-12-26_ — **P1/P2 implemented.** `CustomerService` adds `compareSalesOrderDetails`, `isSalesOrderHeaderEligible`, cached `getSalesOrderDetailsView`, `loadSalesOrderDetails` (ReadSalesOrderDetail filtered/sorted, append `isClearPrevData=false`, dedupe, loaded cache, generation/stale guard), `clearSalesOrderDetails` (dispose views, clear rows/maps, invalidate pending), and clears details on customer/header changes. `CustomersComponent`/template/scss add expander column/button with `pRowToggler` and chevrons, `expandedRowKeys`/multiple mode, expanded-row nested read-only subgrid with loading/error/empty states, named region for accessibility, state reset handlers and stubs; tests extended (`ng test ClientApp` 89 success). No backend/metadata/generated/directive/library changes.
- _2026-12-26_ — **P3/P4 completed.** Status/count/date/formatting and error/empty visuals polished; optional extra columns/Product-name column dropped (recorded in spec §9.1). `ng build ClientApp` dev + production exit 0 (2.05 MB budget warning pre-existing); `ng test jriapp-lib` 341 success; `ng test ClientApp` 89 success (later 90 after keyboard-scroll fix); `dotnet build AngularTest.sln` 0 errors + 5 pre-existing nullable warnings; `dotnet test` 49 passed/1 skipped. Browser verified `/db/customers` 6-column sales table, expander icons/aria/tooltip, customer 24 `SO71783` 43 detail rows, customer 466 `SO71946` 1 detail row, customer 294 empty, `ReadSalesOrderDetail` payload/sort, collapse/re-expand cache (0 extra requests), Refresh reset/fresh load, Slow 3G loading spinner, Enter/Space toggle/focus, clean console; baseline 440/32/542 unchanged. Live data has one header per customer so multi-order expansion is covered by unit tests; all live headers have details so empty state is template/unit covered. Docs updated and tracker finalized.
- _2026-12-26_ — **Follow-up (keyboard scroll performance):** rapid arrow-key selection now coalesces in `CustomerService` — only the first selection in a pending 300 ms debounce burst updates `salesOrdersView.parentItem`, clears detail state and flips loading/count (duplicate subject emissions guarded); remaining keydowns only reset the debounce timer, and the latest customer's parent/query applies when it fires. `clearSalesOrderDetails` fast-paths when no detail views/requests/loaded rows exist; component reset skips object allocation/CD when no detail state is expanded/loading. Added service spec for burst coalescing (`ng test ClientApp` **90 SUCCESS**). Browser 30-key burst (16 ms interval) measured 67 frames, avg 16.4 ms / max 18.9 ms frame gap, row 30 selected and scrolled into view, and only 1 debounced header request. Docs updated.
