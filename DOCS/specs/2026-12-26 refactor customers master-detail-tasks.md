# Refactor Customers workspace — master-detail split — Task tracker

- **Spec:** [`2026-12-26 refactor customers master-detail.md`](2026-12-26%20refactor%20customers%20master-detail.md)
- **Status:** Completed
- **Progress:** **20 / 20 tasks done** (P3.2 optional item explicitly dropped per decision)

## How to use

- Check a box (`- [x]`) only when the task meets its "Done when" criterion.
- Update the **Progress** line and the phase table when tasks complete.
- Keep task IDs stable; add notes/decisions under **Log** at the bottom.
- Work top-to-bottom within a phase; phases are ordered (P0 → P4). P3 tasks are polish/optional.

## Progress summary

| Phase | Tasks | Done |
|---|---|---|
| P0 — Prep & decisions | 3 | 3 |
| P1 — Customer service, views & sales loading | 5 | 5 |
| P2 — Customers UI refactor (split layout & grids) | 6 | 6 |
| P3 — Polish & optional showcase | 2 | 2 (P3.2 dropped) |
| P4 — Verification & documentation | 4 | 4 |
| **Total** | **20** | **20** |

## P0 — Prep & decisions

- [x] **P0.1** Baseline & data audit — from `ClientApp/`: `npx ng build ClientApp`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; record baselines (app specs 67: Customers component 7 + CustomerService 5; library 341; customers 440). Verify live/API: `/db/customers` current layout; `SalesOrderHeader` metadata/association `SalesOrderHeader_Customer`; generated `createReadSalesOrderHeaderQuery`/`SalesOrderHeader` entity; `ReadSalesOrderHeader` supports `filterInfo CustomerId Equals` + sort and returns expected rows (baseline 32 orders, one per customer; customer 466/24 have one, 294 has zero). No probe data changes.
  - Done when: baseline facts are recorded in **Log** with evidence (no repo files changed).
- [x] **P0.2** Verify view/directive feasibility — check that `TableJriapDirective` (`p-table[dbset]`) works at runtime with `DataView<Customer>` and `ChildDataView<SalesOrderHeader>` (items updates, `addOnCollChanged`, errors events, selection references, `Table` sorting/paging assumptions); verify `ChildDataView` projection behavior with association `SalesOrderHeader_Customer` (`parentItem` set/clear, `validParent` guards for new/deleted/detached parents, debounce/refreshSync, source Reset updates); check `ChildDataView` requires an association (Customer is root → use `DataView<Customer>` for left grid). Record if `TableJriapDirective` needs a type-only/wider input or comment change.
  - Done when: findings/decision recorded in **Log**; any required prerequisite noted (no feature code yet).
- [x] **P0.3** Resolve spec §8 decisions — left grid columns (Name + Company recommended), details card placement (under left grid recommended), toolbar placement (full width above split recommended), sales grid columns/status mapping, view types (`DataView` left + `ChildDataView` right), backend query reuse (`ReadSalesOrderHeader` filtered by `CustomerId`, no backend change), selection refresh behavior, layout ratio/breakpoint. Record chosen options in **Log**.
  - Done when: each open question has a recorded decision.

## P1 — Customer service, views & sales loading

- [x] **P1.1** Customer `DataView` — in `services/customer.service.ts`, create `customersView: DataView<Customer>` over the `Customer` DbSet after `DbContext.initialize` (no local filter/sort; server order preserved; `refreshTimeout: 0` recommended); expose getter and ensure it stays in sync after page loads/reloads/remodeling (`DataView` auto-refresh; call `refreshSync` where needed for deterministic tests); keep `dbSet`/`totalCount`/errors behavior unchanged.
  - Files: `services/customer.service.ts`.
  - Done when: service compiles, view mirrors current DbSet items after loads/sorts/pages, and is disposed/clean with the service lifecycle (no dangling view).
- [x] **P1.2** Sales `ChildDataView` — in `CustomerService`, create `salesOrdersView: ChildDataView<SalesOrderHeader>` using `dbContext.associations.getSalesOrderHeader_Customer()`, `fn_sort` OrderDate DESC then SalesOrderId DESC, `explicitRefresh: true`, `refreshTimeout: 0`; expose `salesOrdersView`/`salesOrdersDbSet` getters; add `salesOrdersLoading$` and `salesOrdersCount$` (or count getter) state.
  - Files: `services/customer.service.ts`.
  - Done when: view is constructed after initialize, projects rows via the association for the current parent, clears when parent is cleared, and counts/loading are exposed.
- [x] **P1.3** Load sales headers from backend for selected customer — add `loadSalesOrdersForCustomer(customer: Customer | null)` (or equivalent) to `CustomerService`: skip/clear for null, detached, deleted, new, or missing `CustomerId`; set `salesOrdersView.parentItem` for eligible customers; create `salesOrdersDbSet.createReadSalesOrderHeaderQuery()` with `isClearPrevData=true`, `isPagingEnabled=false`, `isIncludeTotalCount=false`, `pageIndex=-1`, `where('CustomerId','Equals', customer.CustomerId)`, `orderBy('OrderDate','DESC').thenBy('SalesOrderId','DESC')`, `load()`; handle request sequence/abort so stale responses cannot overwrite latest selection and `AbortError` is swallowed; update loading/count; return result/null. Export pure helpers for sales sort comparator/status label if useful.
  - Files: `services/customer.service.ts`.
  - Done when: selecting eligible customer sends filtered query and updates the view; no-selection/invalid customer clears safely; error/toast behavior for real failures is preserved and aborted/stale queries produce no error.
- [x] **P1.4** Component selection & refresh integration — in `customers.component.ts`: delegate `customersView`/`salesOrdersView`/loading/count; wire `onCustomerSelected`/`onCustomerUnselected` (from `p-table` `(onRowSelect)`/`(onRowUnselect)` and/or selection setter) to `loadSalesOrdersForCustomer`; clear right grid/selection appropriately when deleting selected customer or discarding new customer; `onRefresh` reloads selected customer's sales headers after page refresh when still valid, otherwise clears; submit/reject/edit flows keep selection/right grid consistent (including new customer key remap); swallow rejected load promises like existing services.
  - Files: `app/db-sample/customers/customers.component.ts`, `services/customer.service.ts` as needed.
  - Done when: row select/unselect/delete/new/edit/submit/reject/refresh flows invoke/cancel sales loading correctly and never throw on invalid parent/aborted requests.
- [x] **P1.5** Service/helper unit tests — extend `services/customer.service.spec.ts`: test sales sort comparator (OrderDate DESC/SalesOrderId DESC, null dates), status label mapping/fallback; add metadata-mocked `HttpClientTestingModule` test (like `dynamic.service.spec.ts`) creating `CustomerService` with minimal metadata for `Customer` + `SalesOrderHeader` + `SalesOrderHeader_Customer` association, asserting `customersView`/`salesOrdersView` creation/type, `loadSalesOrdersForCustomer` request payload (`dbSetName`, `queryName`, `filterInfo CustomerId Equals`, sort, `isIncludeTotalCount=false`, `pageIndex=-1`/no paging), `parentItem` set/clear, projection only includes parent's rows, null/new/deleted customer skips request/clears, stale/abort handling no throw.
  - Files: `services/customer.service.ts`, `services/customer.service.spec.ts`.
  - Done when: new service specs pass with `npx ng test ClientApp`.

## P2 — Customers UI refactor (split layout & grids)

- [x] **P2.1** Two-column split layout — restructure `customers.component.html`/`.scss`: keep page header + toolbar full width; add `.customers-split` two-column grid (left customer section, right Sales orders section; recommended `2fr:3fr`, gap 1rem, `min-width:0`, stack under ~1024px); keep card/table wrappers, detail card placed under customer grid in left section (per P0.3); ensure responsive/overflow styles.
  - Files: `customers.component.html`, `customers.component.scss`.
  - Done when: `/db/customers` renders side-by-side left/right sections on desktop and stacks vertically on narrow widths without layout overflow.
- [x] **P2.2** Customer grid: 2 data columns + Actions — bind `p-table [dbset]="customersView"`; reduce header/body to exactly **Name** (computed name + inline ID/status tag/error icon+tooltip; sortable `Name` mapping to LastName/FirstName) and **Company** (`CompanyName`, sortable), plus **Actions** (Edit/Delete buttons); remove ID/Email/Phone/Addresses/Style/Status columns; update `dataKey`, selection binding, double-click edit, row classes, empty `colspan="3"`, min table width; keep search/paging/guards/dialog/details behavior.
  - Files: `customers.component.html`, `customers.component.scss`, `customers.component.ts`.
  - Done when: customer grid shows exactly 3 columns (Name, Company, Actions), sorting/search/paging/selection/double-click/edit/delete/error tooltip still work, and table fits the left panel.
- [x] **P2.3** Sales headers grid (right) — bind `p-table [dbset]="salesOrdersView"`, `dataKey="SalesOrderId"`, read-only; columns Sales order (`SalesOrderNumber`), Order date, Due date, Status (tag/label via helper), Total due (number); right section header with selected customer name/ID + order count; loading overlay/spinner bound to loading state; empty messages for no selection vs no orders; no actions/paginator.
  - Files: `customers.component.html`, `customers.component.scss`, `customers.component.ts`.
  - Done when: right grid renders selected customer's order(s) from the `ChildDataView`, shows loading and both empty states correctly, and is read-only.
- [x] **P2.4** Selection/edge-case UX — ensure selecting a row loads headers and updates details; switching rows cancels/ignores stale results; unselecting clears; new/deleted/detached customers and deleted-selected cleanup show correct empty state; toolbar Refresh reloads customers page + selected customer orders (when valid); no dialog opens from sales-grid row; delete from row/details/dialog updates selected/right grid; submit/reject state stays consistent.
  - Files: `customers.component.ts/.html`, `services/customer.service.ts`.
  - Done when: all selection/delete/new/edit/submit/reject/refresh edge cases behave without console errors or stale order rows.
- [x] **P2.5** Accessibility, responsive & styling polish — labelled sections/regions ("Customers"/"Sales orders"), table/button aria labels and tooltips, loading/empty text readable, keyboard row selection, horizontal scroll on narrow width, consistent spacing/headers/typography; pre-existing console warnings only.
  - Files: `customers.component.html`, `customers.component.scss`.
  - Done when: accessible names/labels present, keyboard selection works, narrow viewport usable, console clean except pre-existing font warnings.
- [x] **P2.6** Component tests — update `customers.component.spec.ts` stubs for `customersView`/`salesOrdersView`/observables/new service methods; keep existing 7 specs passing with updated assertions; add specs for: row selection calls `loadSalesOrdersForCustomer(customer)`; unselect/clear calls load(null)/clears view; deleted/new customer selection guard; Refresh reloads selected customer headers when valid / clears when not; deleting selected customer clears selection/detail; loading state observable handling; right-grid empty-state logic (`hasSalesSelection`/empty message helpers) and template structure if fixture-tested.
  - Files: `app/db-sample/customers/customers.component.spec.ts`.
  - Done when: updated/new component specs pass alongside existing app specs.

## P3 — Polish & optional showcase

- [x] **P3.1** Sales-grid formatting/summary polish — status tag severity + labels, date/currency formatting (`dd.MM.yyyy`, `1.2-2`), selected-customer subtitle/count, loading/empty state visuals consistent with other workspaces, optional `OnlineOrderFlag`/`ShipMethod` columns if approved in P0.3; helper unit tests.
  - Files: `customers.component.*`, `services/customer.service.ts`, specs.
  - Done when: right grid formatting/status/count polished and helpers tested (or optional extra columns explicitly dropped in **Log**).
- [x] **P3.2** (Optional, only if approved in P0.3) Selected sales-order details — e.g., selecting a sales-order row shows its key details/order lines (`SalesOrderDetail` not loaded by default; would require an extra query/sub-result) in a small details panel. If not approved, explicitly drop with note in **Log**.
  - Files: `customers.component.*`, `services/customer.service.ts` (if implemented).
  - Done when: implemented with tests/verification, or explicitly marked dropped in **Log**.

## P4 — Verification & documentation

- [x] **P4.1** Builds & tests — `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`, `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; fix regressions. Rebuild `jriapp-lib` only if library changed.
  - Done when: all pass (including updated/new Customers specs; backend baseline 49 pass / 1 skip if untouched).
- [x] **P4.2** Manual verification via Chrome DevTools MCP — `/db/customers`: two-section split layout (left 3-column customer grid, right Sales orders); no-selection empty message; select 466 → `SO71946` row, select 24 → `SO71783` row, select 294 → no-orders message; rapid switching; verify network `ReadSalesOrderHeader` query has `CustomerId Equals` filter + sort, and table rows come from `ChildDataView`; search/sort Name/Company/paging; Refresh reloads customers + selected orders; edit name/company updates subtitle; New customer shows empty state; delete selected customer clears right/details; Submit/Reject/edit/delete dialog flows; validation error tooltip/status tag in Name cell; responsive stack; console clean; `/db/products`, `/db/dynamic`, `/tree`, `/about` unaffected; customers baseline 440 with no test rows left.
  - Done when: every acceptance criterion in spec §6 is checked and results are noted in **Log**.
- [x] **P4.3** Documentation — update `AGENTS.md` (Customers workspace two-column master-detail, 3-column grid, `DataView`/`ChildDataView`, `ReadSalesOrderHeader` filtered by `CustomerId`, baseline 32 sales headers / customer 466 has one / 294 none, test counts) and `DOCS/user-guide.md` §3.2/§4.4 (new Customers layout, sales headers grid, `ChildDataView` demo usage); fill spec §9 implementation notes (decisions, findings, files, verification).
  - Done when: docs match implementation.
- [x] **P4.4** Tracker finalization — tick completed tasks, update progress table/total, log verification outcomes and any dropped optional tasks.
  - Done when: tracker reflects final state (all done or explicitly dropped with note).

## Log

- _2026-12-26_ — Spec and tracker created (all tasks pending). Initial audit recorded in spec §1: current Customers single-column 9-column grid bound directly to `Customer` DbSet; `SalesOrderHeader` set/association/query already exist in generated client and backend (`ReadSalesOrderHeader` filters via `PerformQuery`; verified `CustomerId=24` returns 1 row); live baseline 32 sales headers, one per customer (466/24 have one, 294 none); `ChildDataView`/`DataView` and `TableJriapDirective` implementation reviewed; no backend changes currently expected.
- _2026-12-26_ — **P0.1/P0.2/P0.3 completed.** Baseline verified: library 341 specs, app 67 specs before changes; 440 customers / 32 sales headers; customer 466 has order `SO71946`, customer 24 has `SO71783`, customer 294 none. `TableJriapDirective` needs no change for `DataView`/`ChildDataView`; left grid uses `DataView<Customer>` (root set), right uses `ChildDataView<SalesOrderHeader>` with `SalesOrderHeader_Customer`. Decisions recorded in spec §9.1 (Name + Company + Actions; details card under left grid; toolbar full width; 5 read-only sales columns with status labels/severity; reuse `ReadSalesOrderHeader`; reload on selection/Refresh; 2fr:3fr split stacking at 1024px; optional extra sales columns dropped).
- _2026-12-26_ — **P1/P2 implemented.** `CustomerService` creates both views after initialize, adds `loadSalesOrdersForCustomer` with `CustomerId Equals` filter + `OrderDate DESC, SalesOrderId DESC`, `isPagingEnabled=false`/`pageIndex=-1`/`isIncludeTotalCount=false`, sequence/abort handling, loading/count subjects. `CustomersComponent` renders the two-panel split with 3-column customer grid, 5-column read-only sales grid, loading overlay, empty states, selection handlers, refresh/re-bind and delete/submit/reject reconciliation. No backend, metadata, generated code, directive, or library changes.
- _2026-12-26_ — **P3 completed; P3.2 dropped.** Status label/severity/date/currency formatting, subtitle/count and loading/empty visuals implemented and helper-tested. Optional `OnlineOrderFlag`/`ShipMethod` columns and selected sales-order details/order-lines panel were not implemented (not needed for read-only headers grid).
- _2026-12-26_ — **P4 completed.** `npx ng build ClientApp` exit 0; production build exit 0 (pre-existing 2.04 MB vs 2 MB budget warning); `ng test jriapp-lib` 341 success; `ng test ClientApp` 79 success (later 81 after debounce follow-up); `dotnet build AngularTest.sln` 0 warnings/0 errors; `dotnet test` 49 passed/1 skipped. Browser verification on `/db/customers`: split layout, 3-column customer grid, right sales grid, empty states for no selection and customer 294, orders for 466 (`SO71946`) and 24 (`SO71783`), filtered query payload confirmed, search/sort/paging, Refresh reloads both datasets and keeps selection, edit/reject, delete/reject clears/restores right grid, New customer cancel cleans up, narrow viewport stacks, console clean, other pages unaffected, baseline still 440 customers / 32 sales headers. Docs (`AGENTS.md`, `DOCS/user-guide.md`, spec §9) updated.
- _2026-12-26_ — **Follow-up:** sales-header loading on customer selection now uses jriapp-lib `Debounce(300)` (`SALES_ORDERS_LOAD_DEBOUNCE_MS`), coalescing rapid selection changes to the latest customer; clearing/ineligible selections cancel the pending timer and clear immediately. Added service specs for cancel/coalesce/in-flight stale behavior (`ng test ClientApp` 81 success); browser measurement confirmed the sales query starts ~311 ms after selection. Docs updated.
- _2026-12-26_ — **Follow-up:** customer-grid `ArrowUp`/`ArrowDown` keyboard navigation implemented (`onCustomerGridKeydown`): selects adjacent row, focuses and scrolls it into view, refreshes sales headers through the debounced selection path; component spec added (`ng test ClientApp` **82 SUCCESS**); browser verified Down/Up selection/request refresh and 40-key scrolling with a single debounced request. Docs updated.
