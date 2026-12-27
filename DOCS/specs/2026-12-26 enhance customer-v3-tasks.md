# Enhance Customers workspace (v3) — Task tracker

- **Spec:** [`2026-12-26 enhance customer-v3.md`](2026-12-26%20enhance%20customer-v3.md)
- **Status:** Done (2026-12-26)
- **Progress:** **23 / 23 tasks done**

## How to use

- Check a box (`- [x]`) only when the task meets its "Done when" criterion.
- Update the **Progress** line and the phase table when tasks complete.
- Keep task IDs stable; add notes/decisions under **Log** at the bottom.
- Work top-to-bottom within a phase; phases are ordered (P0 → P4). P3 tasks are polish/optional.

## Progress summary

| Phase | Tasks | Done |
|---|---|---|
| P0 — Prep & decisions | 3 | 3 |
| P1 — Customer service, data & server fix | 4 | 4 |
| P2 — Customers UI & complex-property dialog | 9 | 9 |
| P3 — Polish & optional showcase | 3 | 3 |
| P4 — Verification & documentation | 4 | 4 |
| **Total** | **23** | **23** |

## P0 — Prep & decisions

- [x] **P0.1** Baseline check — from `ClientApp/`: `npx ng build ClientApp`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; verify live `/db/products`, `/db/product-categories`, `/db/product-models`, `/tree`, `/about`; record current customer count via a read-only `ReadCustomer` query (baseline **440** customers) and confirm no `Customer` UI exists yet.
  - Done when: commands pass and baseline facts are noted (no repo files changed).
- [x] **P0.2** Audit `Customer` / `CustomerName` pipeline — verify against code (and optionally API probes that clean up after themselves): metadata paths and constraints; `CustomerName.Name` calculated field not registered anywhere; nested filter/sort (`CustomerName.LastName` Contains/ASC) works on server; `includeNav=true` returns `AddressCount` + `CustomerAddress`/`Address` subsets; `CustomerValidator` returns wrong `fieldName` `CustomerContact.Phone` for Phone `000`; `CustomerDM` Insert generates password hash/salt + keys, Update persists owned `CustomerName`/`Contact` changes, Delete removes row; baseline count restored to 440.
  - Done when: findings are recorded in **Log** and any probe customer is deleted.
- [x] **P0.3** Resolve spec §8 decisions — service architecture (separate `CustomerService` vs extend `AdwService`), route/tab placement, `includeNav`/AddressCount, search fields, computed Name format, default sort, validator path fix, password field visibility, `NameStyle` control, optional P3 showcase. Record chosen options in **Log**.
  - Done when: each open question has a recorded decision.

## P1 — Customer service, data & server fix

- [x] **P1.1** Create `CustomerService` — new `services/customer.service.ts` (root-provided, separate `adwDB.DbContext` over `/api/demo`): `initPromise` with `DbContext.initialize`; declare `CustomerName.Name` calculated field via `defineCustomerName_NameField` using exported `formatCustomerName` helper; bind context/dbSet events for error/submitError/success toasts, `changeCount$`, `isSubmitting$`, `isBusy$`, `customersCount$`/`totalCount$`, `loaded$`; expose getters `dbContext`, `dbSet`, `currentItem`, `isHasChanges`, `isSubmitting`, `isBusy`, `pageSize`, `uniqueID`; clean up listeners with `uniqueID`.
  - Files: `services/customer.service.ts`.
  - Done when: service compiles, exposes the API above, and `formatCustomerName` handles null/empty parts safely.
- [x] **P1.2** Customer query/search/sort/paging + CRUD helpers — implement `load(pageIndex, pageSize)` creating a fresh `DataQuery` (`createReadCustomerQuery({ includeNav: true })` if decided, `isClearPrevData=true`, `isPagingEnabled=true`, `loadPageCount=1`, `pageIndex`, `pageSize`, total count), default sort `CustomerName.LastName` then `CustomerName.FirstName`; `sortChanged(field, order)` with `Name` mapped to LastName+FirstName and other allowed fields (`CustomerId`, `CompanyName`, `AddressCount`, `ModifiedDate`, `CustomerName.Contact.EmailAddress`, `CustomerName.Contact.Phone`); `setSearch(term)`, `setSearchField(field)` with allowlist (`CustomerName.LastName`, `CustomerName.FirstName`, `CompanyName`, `CustomerName.Contact.EmailAddress`, `CustomerName.Contact.Phone`) and `where(field,'Contains',term)`; `clearCustomerFilters()`, `refreshCurrentPage()`, `newCustomer()`, `deleteCustomer(item)`, `submit()`, `reject()`. Never use `CustomerName.Name` in server query/sort or the `DbSet.pageIndex` setter.
  - Files: `services/customer.service.ts`.
  - Done when: query building handles paging, sorting, search, refresh, create/delete/submit/reject without touching `DbSet.pageIndex`; no `CustomerName.Name` query paths.
- [x] **P1.3** Fix server validator nested field path — change `CustomerValidator` Phone error `fieldName` from `"CustomerContact.Phone"` to `"CustomerName.Contact.Phone"`; keep the `modifiedField`/Phone `000` rule and `ModifiedDate` check; rebuild backend (`dotnet build AngularTest.sln`, stop/restart backend as needed); verify invalid Phone save returns `invalid` with the nested path and rolls back, and `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` still passes (42/1 skipped).
  - Files: `RIAppDemo.BLL/Validators/CustomerValidator.cs` (optional validator test if feasible).
  - Done when: API probe shows `fieldName: "CustomerName.Contact.Phone"` and backend tests pass.
- [x] **P1.4** Unit-testable helpers for service — extract/export `formatCustomerName`, default/allowlisted search fields, sort mapping (including `Name` → LastName+FirstName), and optionally a pure query-config helper; add `services/customer.service.spec.ts` covering these helpers and any query building that can be tested without a live backend.
  - Files: `services/customer.service.ts`, `services/customer.service.spec.ts`.
  - Done when: new service specs pass with `ng test ClientApp`.

## P2 — Customers UI & complex-property dialog

- [x] **P2.1** Route, tab & module wiring — add `/db/customers` route (`CustomersComponent`, `data: { title: 'Customers' }`) to `app-routing.module.ts`; add Customers tab (`pi pi-users`, `/db/customers`) to `DbShellComponent.items`; declare `CustomersComponent` and `CustomerEditorDialogComponent` in `app.module.ts`; import `CheckboxModule` only if using `p-checkbox` (reuse `InputSwitchModule` recommended).
  - Files: `app-routing.module.ts`, `app/db-sample/db-shell.component.ts`, `app/app.module.ts`.
  - Done when: `/db/customers` deep-links and shows the tab, document title updates, existing routes still resolve and build passes.
- [x] **P2.2** Customers workspace shell — create `app/db-sample/customers/customers.component.*` modeled on `ProductsComponent`: header title + customer count, toolbar (search field dropdown + search input + clear, Refresh, New customer, Submit changes (N), Reject changes), table card with busy/loading overlay, paginator (`25/50/100`, default 50), empty state, subscriptions to `CustomerService` observables, `uniqueID` cleanup on destroy, beforeunload guard.
  - Files: `app/db-sample/customers/customers.component.ts/.html/.scss`.
  - Done when: `/db/customers` renders header/toolbar/table/paginator/empty states and loads the first page after `initPromise`.
- [x] **P2.3** Table with complex-property columns & row actions — `p-table [dbset]="customers"` with `TableJriapDirective`, `dataKey="CustomerId"`, scrollable/gridlines/single selection, custom server sort, double-click edit; columns ID, computed `CustomerName.Name` (bold), CompanyName, nested `CustomerName.Contact.EmailAddress`, nested `CustomerName.Contact.Phone`, AddressCount (if includeNav), NameStyle indicator, Status tag + row error icon/tooltip, Actions (edit/delete); deleted/invalid row styling; `TableJriapDirective` initial `dt.value` compatibility; wire errors/status/coll events to `cdr`.
  - Files: `app/db-sample/customers/customers.component.*`.
  - Done when: table renders seeded rows with computed full name + nested Contact values, row statuses/errors/actions work, sorting column headers issue correct server fields (Name mapped to LastName/FirstName).
- [x] **P2.4** Search/filter/sort/paging + unsaved guards — debounced search (300 ms), search field selection, clear button; custom sort with `sortState`/indicator restore; paginator with offset/page/rows state; discard confirmation for page/sort while changes exist (No restores UI, Yes rejects and applies); disable search/filter/refresh while changes/submitting (Products pattern); Refresh reloads current page; Submit and Reject confirmation flows using `CustomerService`; toasts on success/failure via service/context.
  - Files: `app/db-sample/customers/customers.component.*`, `services/customer.service.ts`.
  - Done when: search/sort/paging hit `/api/demo/query/` with nested filters/sorts; guards behave like Products; Submit/Reject/Refresh/delete flows show expected confirmations/toasts.
- [x] **P2.5** Customer editor dialog layout & nested form bindings — create `customer-editor-dialog` component: modal `p-dialog` with status tag/meta; reactive form + `[datasource]="item"`; grouped sections: **CustomerName** (`FirstName` required 50, `MiddleName` 50, `LastName` required 50), **Contact (nested)** (`EmailAddress` 50, `Phone` 25 with `000` hint), **Customer details** (`CompanyName` 128, `Title` 8, `Suffix` 10, `SalesPerson` 256, `NameStyle` switch); bindings via `formControlName` + `bind="CustomerName.FirstName"`, `bind="CustomerName.MiddleName"`, `bind="CustomerName.LastName"`, `bind="CustomerName.Contact.EmailAddress"`, `bind="CustomerName.Contact.Phone"`, `bind="CompanyName"`, `bind="Title"`, `bind="Suffix"`, `bind="SalesPerson"`, `bind="NameStyle"` (`bindMode="TwoWay"`); do not render `CustomerId`/`ModifiedDate`/`Rowguid`/`PasswordHash`/`PasswordSalt`/`AddressCount`; Cancel/Save footer.
  - Files: `app/db-sample/customers/customer-editor-dialog/customer-editor-dialog.component.ts/.html/.scss`.
  - Done when: dialog opens for create/edit with fields prefilled/two-way bound to nested complex property values; build passes (`strictTemplates`).
- [x] **P2.6** Complex-property showcase — add a read-only `CustomerName` preview card/section in the dialog showing computed `CustomerName.Name` and live nested values (`FirstName`, `MiddleName`, `LastName`, `Contact.EmailAddress`, `Contact.Phone`), with a short note/helper labels indicating complex/nested property paths; ensure preview updates live as inputs change and uses the `defineCustomerName_NameField` calculated field (fallback to `formatCustomerName` so it never throws).
  - Files: `customer-editor-dialog.component.*`, `services/customer.service.ts`.
  - Done when: typing First/Middle/Last updates preview name and nested values; seeded rows show computed Name in list/preview.
- [x] **P2.7** Dialog validation/error mapping & cancel semantics — `readErrors()` reads `dbSet.errors.getErrors(item)` keyed by full nested paths (`CustomerName.FirstName`, `CustomerName.LastName`, `CustomerName.Contact.Phone`, etc.) with `*` item error and optional legacy `CustomerContact.Phone` remap; `fieldErrors(path)`, `.p-invalid`, `aria-invalid`, `aria-describedby`, error text, focus first invalid; subscribe to `addOnErrorsChanged` while visible; `save()` calls `endEdit()`, keeps open on false/error, emits `saved` + closes on success (`handled` guard); Cancel/Esc/X/hide reverts edit (`cancelEdit`) and removes never-saved new row (`deleteItem` when new/not detached), clears errors, emits `cancelled`.
  - Files: `customer-editor-dialog.component.ts/.html/.scss`.
  - Done when: empty First/Last and over-max fields keep dialog open with nested-path errors; server Phone `000` error shows under Phone; cancel restores edit and deletes new row; Save emits/closes once.
- [x] **P2.8** Create/edit/delete/submit/reject workspace flows — New customer (`customerService.newCustomer()` + create dialog); edit via button/double-click with `beginEdit()` conflict warning; delete confirmation cancels edit, calls `deleteCustomer`, info toast (detached vs pending); dialog saved info toast using computed Name (`added/updated locally`); Submit confirmation → `customerService.submit()`; Reject confirmation closes dialog + rejects; server submit errors keep local changes/errors; refresh/reload behavior after key remap (new CustomerId/ModifiedDate/Rowguid/password fields from server).
  - Files: `customers.component.*`, `customer-editor-dialog.component.*`, `services/customer.service.ts`.
  - Done when: full create → save → submit → reload, edit nested fields → submit → reload, cancel/reject, and delete → submit flows work against the live backend.
- [x] **P2.9** Accessibility, responsive & polish — labels/ids/required marks, aria attributes on errors/buttons, keyboard Enter/Esc, toolbar wrapping, responsive dialog breakpoints, table horizontal scroll, status/error tooltip text formatting for nested paths; pre-existing console warnings only.
  - Files: `customers.component.*`, `customer-editor-dialog.component.*`.
  - Done when: dialog/table usable at narrow width, keyboard-only create/edit/save/cancel works, controls have accessible names, console clean except pre-existing font warnings.

## P3 — Polish & optional showcase

- [x] **P3.1** Counts/status/address polish — subtitle customer count/change indicators, NameStyle indicator (tag/tooltip), AddressCount column populated via `includeNav` decision, busy overlay/loading/empty states consistent with Products; row error tooltip renders full nested paths and messages.
  - Files: `customers.component.*`, `services/customer.service.ts`.
  - Done when: list shows count/status/address count and empty/loading states polished; values match server.
- [x] **P3.2** (Optional, only if approved in P0.3) Expandable row/details or addresses — show nested `CustomerName` breakdown (including Contact paths) per row or a details panel; optionally show loaded addresses from `includeNav` subsets (`CustomerAddress`/`Address` DbSets) in a read-only expansion.
  - Files: `customers.component.*`, `services/customer.service.ts`.
  - Done when: feature works if selected, or task is explicitly dropped with note in **Log**.
- [x] **P3.3** (Optional, only if approved in P0.3) Complex-property JSON/field inspector in dialog — read-only live JSON/field dump of `CustomerName` values and validation error paths to demonstrate the complex property structure; keep it out of the main form if it clutters; drop if decision is no.
  - Files: `customer-editor-dialog.component.*`.
  - Done when: inspector updates live if implemented, or task is explicitly dropped with note in **Log**.

## P4 — Verification & documentation

- [x] **P4.1** Builds & tests — `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`, `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; fix regressions.
  - Done when: all pass (including new Customer specs).
- [x] **P4.2** Unit tests — add `services/customer.service.spec.ts` (name formatting/sort/search helpers) and Customer dialog/workspace specs (direct constructor pattern as in `product-editor-dialog.component.spec.ts` / tree spec where practical): at minimum nested form binding/error mapping/server phone error, required validation, save/cancel semantics, new/delete/submit/reject workspace behaviors with stubbed service; run `ng test ClientApp`.
  - Files: `services/customer.service.spec.ts`, `customer-editor-dialog.component.spec.ts`, optional `customers.component.spec.ts`.
  - Done when: new specs pass alongside existing 21.
- [x] **P4.3** Manual verification via Chrome DevTools MCP — `/db/customers`: tab/title/count 440 rows, computed Name + nested Email/Phone columns, search each field + clear, sort Name/Company/Email/Phone/ID/AddressCount, paging 25/50/100, create customer with all nested fields → Save → Submit → row/new ID persists after Refresh, edit nested name/Contact → Submit → reload persists, client validation empty First/Last & max lengths, server validation Phone `000-...` shows Phone error + row tooltip + toast with changes kept then valid phone saves, cancel/reject/delete flows, unsaved page/sort guard, beforeunload, dialog preview live update, responsive narrow view, network `/api/demo/query/` & `/api/demo/save/`, console only pre-existing font warnings, `/db/products` `/tree` `/about` unaffected; cleanup all test customers to restore 440.
  - Done when: every acceptance criterion in spec §6 is checked and results are noted in **Log**.
- [x] **P4.4** Update docs/tracker — `AGENTS.md` (Customers workspace, `CustomerName` complex property + calculated field registration, validator nested path fix, nested query/sort support, includeNav/AddressCount, 440 baseline, new test counts); spec implementation notes/decisions; tick all boxes/update progress and log.
  - Done when: docs match the implementation and tracker reflects final state.

## Log

- _2026-12-26_ — Spec and tracker created (all tasks pending). Preliminary investigation recorded in spec §1: 440 customers baseline, nested query/sort works, `CustomerName.Name` needs client definition, `CustomerValidator` returns legacy `CustomerContact.Phone` path, Customer CRUD with owned types verified via probe and cleaned up.
- _2026-12-26_ — **P0.1/P0.2 baseline & audit:** dev build pass, `ng test ClientApp` 21 specs pass; live `/db/products`, `/db/product-categories`, `/db/product-models`, `/tree`, `/about` verified; `ReadCustomer` baseline **440** customers; metadata/paths/constraints audited; `CustomerName.Name` undefined; nested filter/sort (`CustomerName.LastName`, `CustomerName.Contact.*`) verified; `includeNav=true` returns AddressCount + CustomerAddress/Address subsets; `CustomerValidator` legacy field path confirmed; CustomerDM Insert/Update/Delete with owned `CustomerName`/`Contact` verified via API probes and test rows cleaned up.
- _2026-12-26_ — **P0.3 decisions:** separate `CustomerService` with own `/api/demo` DbContext; `/db/customers` tab/route; `includeNav: true` + AddressCount/addresses; search fields Last name/First name/Company/Email/Phone with 300 ms debounce; computed Name `First Middle Last` via `defineCustomerName_NameField`; default sort LastName then FirstName; fix `CustomerValidator` to `CustomerName.Contact.Phone`; hide password fields (new rows get placeholder values for client validation, server overwrites); `NameStyle` uses `p-inputSwitch`; both optional P3.2 details/addresses and P3.3 JSON inspector implemented.
- _2026-12-26_ — **P1/P2/P3 implemented:** `CustomerService` (own DbContext, calc Name, events/toasts/observables, query reuse for paging, search/sort/paging helpers, new/delete/submit/reject); `CustomerValidator` nested phone path fix; `/db/customers` route + Customers tab; `CustomersComponent` (computed Name + nested Email/Phone + AddressCount/NameStyle/Status columns, search field dropdown + debounced input, sort/paging/guards, details/addresses panel, CRUD flows); `CustomerEditorDialogComponent` (grouped CustomerName/Contact sections with dotted `bind` paths, live computed preview + collapsible JSON/error-path inspector, nested error mapping incl. legacy remap, cancel/save semantics); tests added (`customer.service.spec.ts` 5, `customer-editor-dialog.component.spec.ts` 7, `customers.component.spec.ts` 7); `AGENTS.md` updated.
- _2026-12-26_ — **Implementation findings:** (1) hidden non-nullable `PasswordHash`/`PasswordSalt` failed client `endEdit` validation for new rows; `setNewCustomerDefaults` supplies placeholders which `CustomerDM.Insert` replaces server-side. (2) `DbSet._beforeLoad` resets `pageIndex=0` for a new `DataQuery`; `CustomerService` reuses the query for same-criteria page changes so page 2 requests `pageIndex:1`. (3) `BindDirective` dotted paths worked for all nested fields and `NameStyle`.
- _2026-12-26_ — **Post-implementation UI fixes:** About/page-not-found anchor buttons now keep white button text (`a.p-button` excluded from global link color rules in `styles.scss`); dialog `.form-field` width fixed (`width: auto`) so PrimeFlex `md:col-*` width rules no longer shrink Customer/Product editor inputs; added labeled Delete actions to the Customer editor dialog footer (existing customers) and selected-customer details panel, wired to the existing confirmation/delete flow; tests increased to 40 (dialog delete request + workspace dialog delete).
- _2026-12-26_ — **P4 verification:** `ng build ClientApp` dev 6.49 MB pass; `ng build ClientApp --configuration production` 1.79 MB pass; `ng test jriapp-lib` 341 pass; `ng test ClientApp` 40 pass; `dotnet build AngularTest.sln` pass (5 existing nullable warnings); `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` 42 pass / 1 skipped. API probe invalid phone returns `invalid: [{ fieldName: "CustomerName.Contact.Phone", ... }]` and rolls back. Chrome DevTools MCP `/db/customers`: 440 rows with computed names/nested values/AddressCount; New customer validation + live preview/JSON; create with NameStyle=true → Save → Submit (server ID 743/refreshed fields) → reload persists; edit nested FirstName/Phone → server Phone `000` error toast/row icon/dialog Phone error (Save disabled) → fix and save persists; cancel reverts nested edits; search by nested Email, Name sort, page 2 (`pageIndex:1`), unsaved page guard No/Reject; Delete → Submit removed test row; baseline restored to 440; `/db/products`, `/tree`, `/about` still render; console only pre-existing Inter font warnings.
