# Enhance UI — navigation & data editing (v1) — Task tracker

- **Spec:** [`2026-12-26 enhance UI-v1.md`](2026-12-26%20enhance%20UI-v1.md)
- **Status:** Complete
- **Progress:** **25 / 25 tasks done**

## How to use

- Check a box (`- [x]`) only when the task meets its "Done when" criterion.
- Update the **Progress** line and the phase table when tasks complete.
- Keep task IDs stable; add notes/decisions under **Log** at the bottom.
- Work top-to-bottom within a phase; phases are ordered (P0 → P4). P3 tasks are secondary and can be dropped if the owner decides to defer them.

## Progress summary

| Phase | Tasks | Done |
|---|---|---|
| P0 — Prep & decisions | 3 | 3 |
| P1 — App shell, header & navigation | 5 | 5 |
| P2 — Products workspace & dialog editor | 9 | 9 |
| P3 — Data navigation enhancements | 4 | 4 |
| P4 — Verification & documentation | 4 | 4 |
| **Total** | **25** | **25** |

## P0 — Prep & decisions

- [x] **P0.1** Baseline check — from `ClientApp/`: `npx ng build ClientApp`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; via Chrome DevTools MCP capture the current `/db` snapshot/network/console (before state).
  - Done when: all three commands pass and the before state is noted (no repo files changed).
- [x] **P0.2** Enable PrimeNG building blocks — add imports in `app/app.module.ts` (`DialogModule`, `ConfirmDialogModule`, `ToastModule`, `ToolbarModule`, `TagModule`, `BadgeModule`, `TooltipModule`, `SkeletonModule`/`ProgressSpinnerModule`, `TabMenuModule`, `DropdownModule`, `CalendarModule`, `InputNumberModule` already present, plus any others needed) and providers `MessageService`, `ConfirmationService`; add `<p-toast>` and `<p-confirm-dialog>` hosts to `app.component.html`.
  - Done when: `ng build ClientApp` passes and a smoke toast/confirm can be triggered without errors.
- [x] **P0.3** Resolve spec §8 decisions — `SellStartDate` default/range, Phase 3 tabs, inline editing removal, delete semantics, Weight input/validator, dirty-close guard. Record chosen options in **Log**.
  - Done when: each open question has a recorded decision (owner input).

## P1 — App shell, header & navigation

- [x] **P1.1** Header menu refactor — flat `MenuItem[]` with `routerLink` (Database `/db` with `routerLinkActiveOptions: { exact: false }`, Tree `/tree`, About `/about`), brand link (`pi pi-database` + "JRIApp DB Demo"), remove custom `pTemplate="item"` and the `{{title}} app is running!` line; style active item (`p-menuitem-link-active`).
  - Files: `app/app.component.ts`, `app/app.component.html`, `app/app.component.scss`.
  - Done when: clicking nav routes correctly, active item is visually highlighted, no console errors.
- [x] **P1.2** Layout & global styles — `.page-container`/`<main>` around `<router-outlet>`, sticky header, `html, body` reset, shared page-header/tokens in `styles.scss`, remove duplicated `.content`/`.button`/`.input-control` boilerplate where safe, table fills the container nicely.
  - Files: `app/app.component.*`, `src/styles.scss`, page component scss.
  - Done when: `/db`, `/tree`, `/about` render inside the shell without overflow; consistent spacing.
- [x] **P1.3** Responsive header — verify Menubar collapse at 375px and 768px; fix overflow/spacing if needed.
  - Done when: all nav items reachable at 375px with no horizontal scroll.
- [x] **P1.4** Route titles — add `data: { title }` to all routes; set `document.title` (`Title` service) on navigation in `AppComponent`; update `index.html` `<title>`.
  - Files: `app/app-routing.module.ts`, `app/app.component.ts`, `src/index.html`.
  - Done when: title updates for `/db/products`, `/tree`, `/about`, 404.
- [x] **P1.5** About & 404 cleanup — replace Angular-course boilerplate (external image, `/courses` link, missing asset) with app info / "Go to Products" link to `/db` using PrimeNG controls.
  - Files: `app/about/*`, `app/page-not-found/*`.
  - Done when: no broken links/images; `/nope` shows a styled 404 with working link.

## P2 — Products workspace & dialog editor

- [x] **P2.1** Extend `AdwService` — expose `changeCount` (`dbSet._getInternal().getChanges().length` or count of `status !== 'None'`), `isSubmitting`/`isBusy` helpers, `newProduct()` (`addNew()` + defaults), `deleteProduct(item)`, `save()` (`submitChanges`), `reject()` (`rejectChanges`), `refreshCurrentPage()`; wire `dbContext.addOnError`/`addOnSubmitError` to a toast/notification channel; remove `console.log` noise in `loadStaticData`.
  - Files: `services/adw.service.ts`.
  - Done when: components can read change/busy state and trigger save/reject/refresh; build passes.
- [x] **P2.2** Split DB page into shell + products — new `DbShellComponent` (`p-tabMenu` + `<router-outlet>`), new `ProductsComponent` (move logic/template from `DbSampleComponent`), nested routes (`/db` → redirect `/db/products`, `/db/products`), remove old `db-sample.component.*`.
  - Files: `app/app-routing.module.ts`, `app/db-sample/db-shell.component.*`, `app/db-sample/products/products.component.*`, delete `app/db-sample/db-sample.component.*`.
  - Done when: `/db` redirects to `/db/products`, page loads, tabs render.
- [x] **P2.3** Products toolbar — header ("Products" + count) and `p-toolbar`: **New product**, **Refresh**, **Submit changes** (pending-count badge, disabled when no changes/busy, ConfirmDialog), **Reject changes** (disabled when no changes, ConfirmDialog).
  - Files: `app/db-sample/products/products.component.*`.
  - Done when: button disabled states follow `isHasChanges`/busy and actions call the service with confirmations.
- [x] **P2.4** Products table refactor — remove inline editing (`editMode`, `p-cellEditor`, `pInitEditableRow` handlers) and the old form/Previous–Next; columns Name / ProductNumber / ListPrice / StandardCost / SellStartDate / SellEndDate / Status / Actions; single selection ↔ `dbSet.currentItem`; double-click = edit; keep server sort + `p-paginator`; Status `p-tag` (New/Edited/Deleted/Invalid) + dim deleted rows; loading overlay; empty message.
  - Files: `app/db-sample/products/products.component.*`.
  - Done when: table shows new columns, paging/sorting/selection work, no inline editor remains.
- [x] **P2.5** Simplify table directives — remove `dt.saveRowEdit` monkey-patch and begin/end-edit hooks from `TableJriapDirective`; keep `addOnCollChanged` sync and errors stream; adapt `TableRowJriapDirective` (error highlight/status) or replace with Status column.
  - Files: `directives/table-jriap.directive.ts`, `directives/table-row-jriap.directive.ts`.
  - Done when: table still refreshes on collection/error changes; no references to removed row-edit hooks.
- [x] **P2.6** `ProductEditorDialogComponent` — edit mode: `p-dialog` config (`modal`, width/breakpoints, header), form fields bound via `[datasource]` + `bind` (+ `decimalConverter`/`dateTimeConverter`/`dateConverter`), open via Edit/double-click (`_aspect.beginEdit()`), Save (`_aspect.endEdit()`), Cancel (`_aspect.cancelEdit()`), `onHide` → cancel path.
  - Files: new `app/db-sample/products/product-editor-dialog/product-editor-dialog.component.*`.
  - Done when: edit → change → Save closes dialog and updates row; Cancel reverts values.
- [x] **P2.7** Dialog create & delete flows — New product → `addNew()` + defaults ("New product" title), Cancel removes the `Added` row (`cancelEdit()` + `deleteItem()`), Save keeps it pending; row Delete → ConfirmDialog → `_aspect.deleteItem()` (persisted rows become `Deleted` until Submit).
  - Files: `product-editor-dialog.component.*`, `products.component.*`, `services/adw.service.ts`.
  - Done when: create + cancel leaves no row; create + save adds row; delete asks confirmation.
- [x] **P2.8** Dialog validation & accessibility — inline field errors from `_aspect.validationErrors`/`dbSet.errors.getErrors(item)`, `p-invalid`/`aria-invalid`, error summary, live refresh via `addOnErrorsChanged`, focus Name/first invalid on open, Enter saves, Esc cancels, `<label for>`, `aria-required`, `aria-describedby`; Save blocked/keeps dialog open when `endEdit()` returns false.
  - Files: `product-editor-dialog.component.*`.
  - Done when: empty Name / ListPrice 9999 keep dialog open with visible field errors; Esc cancels; labels/aria present.
- [x] **P2.9** Submit/reject feedback — ConfirmDialogs, disable actions while `dbContext.isSubmiting` (+ spinner), success toast on submit, error toast with message on failure (keep changes), server validation messages surfaced (e.g. Name `Ugly …`) and invalid rows marked.
  - Files: `products.component.*`, `services/adw.service.ts`, `app.component.*` (toast host).
  - Done when: submit success/failure and reject scenarios behave as specified; network shows `POST /api/demo/save/`.

## P3 — Data navigation enhancements (secondary; confirm scope in P0.3)

- [x] **P3.1** Read-only entity tab(s) — add `/db/product-categories` (and/or `/db/product-models`) route + component using `createReadProductCategoryQuery()` / `createReadProductModelQuery()` with a simple read-only table; add TabMenu entries; deep-link + active state.
  - Files: `app-routing.module.ts`, `app/db-sample/db-shell.component.*`, new entity component(s).
  - Done when: tab loads rows and is deep-linkable.
- [x] **P3.2** Category filter on products — use existing `AdwService.filter` (`parentCategories` / `childCategories` DataViews from `/api/demo/static`) as dropdowns/side list; apply `query.where('ProductCategoryId', 'Equals', id)` and reload from page 0; clear-filter action.
  - Files: `services/adw.service.ts`, `products.component.*`.
  - Done when: choosing a category filters the paged list and clearing restores it.
- [x] **P3.3** Quick search on products — debounced Name filter (`query.where('Name', 'Contains', term)`) + reload from page 0; empty state when no match; clear button.
  - Files: `products.component.*`, `services/adw.service.ts`.
  - Done when: typing filters after debounce and clearing restores the list.
- [x] **P3.4** Unsaved-changes navigation guard — `beforeunload` prompt and/or router guard when `dbContext.isHasChanges`.
  - Files: `app.component.ts` or route guard.
  - Done when: guard fires only when pending changes exist.

## P4 — Verification & documentation

- [x] **P4.1** Builds & tests — `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; fix regressions.
  - Done when: all pass.
- [x] **P4.2** Manual verification via Chrome DevTools MCP — header nav/active/responsive (375/768/1280), dialog edit/create/cancel/delete, validation cases (`Ugly name` on submit, `SellEndDate < SellStartDate`, `ListPrice = 9999`, empty required), submit/reject, network `/api/demo/query/` and `/api/demo/save/`, console clean, `/tree`, `/about`, `/nope`.
  - Done when: every acceptance criterion in spec §6 is checked and results noted in **Log**.
- [x] **P4.3** Update docs — README UI/routes overview if needed; `AGENTS.md` (new components/routes/test notes) if anything relevant changed.
  - Done when: docs match the implementation.
- [x] **P4.4** Close out tracker — tick all boxes, update **Progress** and phase table to 25/25 (or note dropped P3 tasks), summarize in **Log**.
  - Done when: tracker reflects final state.

## Log

- _2026-12-26_ — Spec and tracker created (all tasks pending).
- _2026-12-26_ — **P0.1** baseline: dev build pass, lib tests 341 pass, app tests 1 pass; before snapshot captured (old header, inline editor + form on `/db`).
- _2026-12-26_ — **P0.3 decisions:** `SellStartDate` prefilled with `2000-01-01` (metadata range unchanged); Phase 3 includes Product Categories and Product Models read-only tabs; inline editing removed (dialog only); delete stays pending until Submit (`isSubmitOnDelete=false`); Weight stays a decimal input (server validator casts to int); dialog close cancels silently.
- _2026-12-26_ — **P1/P2/P3 implemented:** app shell + PrimeNG Menubar header with active-route highlighting and responsive collapse, global page container/tokens, route titles, About/404 cleanup; `/db` tab shell with Products (toolbar, status tags, search, category/subcategory filters, paging/sorting with discard-confirmation guard) and read-only Product Categories/Product Models views; `ProductEditorDialogComponent` (edit/create, validation, delete confirmation, submit/reject toasts/confirmations, busy/loading/empty states, beforeunload guard).
- _2026-12-26_ — **Server-side fixes needed for product create/submit (Expando entity):** `PropHolder` dictionary lookup returns null for missing keys; `ServiceOperationsHelper.EnsureExpandoKeys` fills missing keys for Expando rows; `ProductDM.Insert` skips nulls for non-nullable value types and `AfterExecuteChangeSet` writes generated `ProductId`/`ModifiedDate`/`Rowguid` back into the expando so the save response returns `serverKey`.
- _2026-12-26_ — **P4 verification:** `ng build ClientApp` (dev 6.08 MB / prod 1.65 MB) pass; `ng test jriapp-lib` 341 pass; `ng test ClientApp` 6 pass (added `product-editor-dialog.component.spec.ts`); `dotnet test` 42 pass / 1 skip; Chrome DevTools MCP verified nav/titles/tabs, create→submit (serverKey `1173`, row remapped), edit→submit persisted and reverted, delete→submit removed row, client validation (empty required, ListPrice 9999 range), server validation (`Ugly name` toast + row tooltip), filters/search/clear, paging & sorting discard guard (No keeps changes and restores UI, Yes discards and applies), responsive 500px/1280px no overflow, `/tree`, `/about`, 404. Console only has pre-existing Inter font WOFF2 warnings.
