# Enhance UI — navigation & data editing (v1)

| | |
|---|---|
| **Date** | 2026-12-26 |
| **Status** | Implemented — 2026-12-26 (see §9 Implementation notes) |
| **Area** | `ClientApp/projects/client-app` (Angular 17 NgModule app, PrimeNG 17.18, PrimeFlex 3, PrimeIcons 7) |
| **Task tracker** | [`2026-12-26 enhance UI-v1-tasks.md`](2026-12-26%20enhance%20UI-v1-tasks.md) |

## 1. Context (as of 2026-12-26)

Verified against the running app (`http://127.0.0.1:4200`, backend `https://localhost:5001`) and the source.

### App shell & navigation
- `AppComponent` renders a PrimeNG `p-menubar` with one dropdown ("Samples" → Database Sample `/db`, Tree Sample `/tree`, About `/about`) via a custom `pTemplate="item"` that maps a custom `item.route` to `routerLink`, the line `{{title}} app is running!`, and `<router-outlet>`.
- `AppRoutingModule`: `""` → `/db`, `/db`, `/tree`, `/about`, `**` → `PageNotFoundComponent`. No route titles; browser title is fixed "Test Angular Application".
- Layout is a centered `.content` (max-width 1200px). `db-sample.component.scss` and `tree-sample.component.scss` duplicate the same boilerplate (`.content`, `.actions`, `.input-control`, `.button`, `.ng-invalid`). `styles.scss` only imports PrimeNG/PrimeFlex CSS and sets a few globals.
- `About` and `PageNotFound` still contain Angular-course boilerplate: external image, "To Courses Page" link to a non-existent `/courses`, missing `/assets/http-error-404-not-found.png`.
- PrimeNG 17 Menubar supports `MenuItem.routerLink` natively and applies `routerLinkActive` (`p-menuitem-link-active`) to the link, so the custom item template is unnecessary.

### Database sample (`/db`)
- `DbSampleComponent` shows:
  - an always-visible edit form (Name, ListPrice, SellStartDate) using `[formGroup]` + `[datasource]="currentProduct"` + `bind` directives; Previous/Next move `dbSet.currentItem`; Reject/Submit call `dbSet.cancelEdit()` + `dbContext.rejectChanges()` / `dbSet.endEdit()` + `dbContext.submitChanges()`;
  - a `p-table` bound via `TableJriapDirective` (`selector: p-table[dbset]`) with **inline row editing** (`editMode="row"`, `p-cellEditor`, `pInitEditableRow`/`pSaveEditableRow`/`pCancelEditableRow` → `_aspect.beginEdit()/endEdit()/cancelEdit()`), single selection mapped to `dbSet.currentItem` (`[(selection)]="selectedProduct"`), server-side sort (`customSort` → `AdwService.sortChanged`), and `p-paginator` (`totalRecords = dbSet.totalCount`, rows 25/50/100);
  - `TableRowJriapDirective` (`[pEditableRow][error-info]`) subscribes to `TableJriapDirective.errors$` (fed by `dbSet.addOnErrorsChanged`) and adds `.ng-invalid` to rows.
- `AdwService` (root singleton) owns the jriapp `DbContext` for `/api/demo`: `initPromise`, `loadStaticData()` (GET `/api/demo/static` → fills `ProductModel` + `ProductCategory`; builds a `Filter` with `parentCategories`/`childCategories` `DataView`s and a test dictionary — currently only `console.log`), `load(pageIndex, pageSize)` → `createReadProductQuery({ param1: [0], param2: "test" })` ordered by `Name`, `SellStartDate DESC`; `pageChanged`, `sortChanged`, `submit`, `isHasChanges`, `currentItem`.
- Editing UX gaps: only 3 fields editable; no create/delete; validation errors only `console.error` + a red row outline; no busy/loading state for save; no toasts/confirm dialogs; two competing edit surfaces (form + inline row editor) both bound to the same `currentItem`.

### jriapp-lib lifecycle facts used by this plan (verified in lib source)
- `dbSet.addNew()` creates the item, selects it (`currentItem`) and calls `_aspect.beginEdit()`.
- `_aspect.beginEdit()`, `_aspect.endEdit(): boolean` (returns `false` while validation errors exist), `_aspect.cancelEdit()` (restores prior values), `_aspect.deleteItem()` (removes an `Added` item immediately via `dbSet.removeItem`; marks a persisted item `Deleted`), `_aspect.deleteOnSubmit()`.
- `_aspect.status`: `'None' | 'Added' | 'Updated' | 'Deleted'`; also `isNew`, `isEdited`, `isDeleted`, `isEditing`, `isDetached`.
- Validation: `_aspect.getIsHasErrors()`, `_aspect.validationErrors` (`{ fieldName, errors: string[] }[]`); `dbSet.errors.getItemsWithErrors()`, `dbSet.errors.getErrors(item)`; event `dbSet.addOnErrorsChanged`.
- DbSet: `items`, `count`, `totalCount`, `currentItem`, `pageIndex`, `pageSize`, `isLoading`, `isBusy`, `isHasChanges`, `isSubmitOnDelete` (default `false`), `_getInternal().getChanges()` (pending rows), events `addOnCollChanged`, `addOnLoaded`, `addOnStatusChanged`, `addOnErrorsChanged`, `addOnBeginEdit`, `addOnEndEdit`, `addOnCurrentChanged`.
- DbContext: `isHasChanges`, `isBusy`, `isSubmiting`, `submitChanges()`, `rejectChanges()`, `abortRequests()`, events `addOnSubmitting`, `addOnSubmitted`, `addOnSubmitError`, `addOnError`, `objEvents.onProp('isHasChanges' | 'isSubmiting')`.
- Queries: `query.where/and/orderBy/thenBy/clearSort`, `pageIndex/pageSize/loadPageCount/isPagingEnabled/isClearPrevData`, `load()`.

### Backend product support (existing, no changes required for v1)
- `RIAppDemo.BLL/DataManagers/ProductDM .cs`: `[Query] ReadProduct(int[] param1, string param2)` (params currently unused; paged; also returns `SalesOrderDetail` sub-results + `extraInfo`), `ReadProductByIds`, `Insert`, `Update`, `Delete` — the write methods require role `Admins` and policy `RequireUpdateRights`, both satisfied by the dummy dev principal in `Application/Startup.cs`.
- Metadata (`RIAppDemo.BLL/Metadata/MainDemo.xml`, Product DbSet) — required: `Name` (≤50), `ProductNumber` (≤25), `ListPrice` (0..5000), `StandardCost`, `SellStartDate` (`2000-01-01..2025-01-01`); optional: `Color` (≤15), `Size` (≤5), `Weight`, `SellEndDate`, `DiscontinuedDate`, `ProductCategoryId`, `ProductModelId`; read-only/generated: `ProductId`, `ModifiedDate`, `Rowguid`, `ThumbnailPhotoFileName`, calculated `IsActive`.
- Server validator (`RIAppDemo.BLL/Validators/ProductValidator.cs`) messages: `Ugly name` (Name starts with "Ugly"), `Weight must be less than 20000`, `SellEndDate must be after SellStartDate`, `SellStartDate must be prior today`, `ModifiedDate must be greater than the previous ModifiedDate`, `ProductNumber must not start from 00`.
- Query methods already generated in `db/adwDB.ts` for more entity sets: `ReadProductCategory`, `ReadProductModel`, `ReadCustomerJSON`, `ReadSalesInfo`, `ReadAddressInfo`, `ReadSalesOrderHeader`, `ReadSalesOrderDetail`, etc.
- PrimeNG 17.18 modules present in `node_modules` but not imported yet: `dialog`, `confirmdialog`, `toast`, `toolbar`, `tag`, `badge`, `skeleton`, `progressspinner`, `tooltip`, `tabmenu`, `menu`, `sidebar`, `dropdown`, `calendar`, `panel`, `card`, `breadcrumb`, `message`.

## 2. Goals

1. **Navigation** — a clear, consistent app shell: refactored header menu with active-route highlighting, responsive layout, per-route page titles, cleaned-up About/404 pages, and deep-linkable entity navigation in the database workspace.
2. **Editing** — replace inline row editing and the permanent edit form with a focused **PrimeNG Dialog** editor (edit + create), delete with confirmation, live client validation errors, server validation feedback, pending-changes summary, Submit/Reject with confirmation, busy/empty states and toasts.
3. Keep the jriapp two-way binding model (`bind` / `datasource` directives) and existing behaviour (paging, sorting, `/tree`, `/about`).
4. No backend or `jriapp-lib` changes are required for v1 (one metadata question is flagged in §8).

## 3. Non-goals (v1)

- Full CRUD editors for other entities; Phase 3 only adds read-only entity tabs.
- Redesign of the Tree sample beyond the new shell.
- Auth/login, dark theme/theme switcher, i18n, e2e framework.
- Editing generated `db/adwDB.ts` by hand (only regenerate if metadata changes are approved).

## 4. UX design

### 4.1 App shell & header menu refactor

**Header** (sticky, full width):
- Brand on the left: icon (`pi pi-database`) + "JRIApp DB Demo", links to `/db`.
- `p-menubar` with flat `MenuItem[]` using native `routerLink`: **Database** `/db` (`routerLinkActiveOptions: { exact: false }` so nested `/db/*` stays active), **Tree** `/tree`, **About** `/about`. Active item styled via PrimeNG's `p-menuitem-link-active` class.
- Remove the custom `pTemplate="item"` block and the `{{title}} app is running!` line.
- Mobile: Menubar's built-in collapse; verify 375px / 768px, no horizontal overflow.

**Layout & global styles**:
- `AppComponent` wraps `<router-outlet>` in a shared `.page-container` (max-width ~1400px, padding 1–1.5rem, centered) inside `<main>`.
- `styles.scss`: `html, body { margin: 0; height: 100% }`, layout variables (header height, spacing, surface/border colors), shared `.page-header` (title + description + actions), `.page-container`, shared invalid styles. Remove duplicated per-component boilerplate.
- Every page has an `<h1>` header (Products + count, Folder tree, About).

**Route titles**:
- Add `data: { title }` to routes; `AppComponent` sets `document.title` via Angular `Title` service on router navigation end (`"<page> — JRIApp Demo"`). Update `<title>` in `index.html`.

**About & 404 cleanup**:
- About: replace course text + external image with a short description of the demo (client-side DbContext over the .NET RIA service, AdventureWorksLT) and a link to `/db`.
- 404: remove the broken image and `/courses` link; add a "Go to Products" button → `/db`.

### 4.2 Database workspace: layout and entity navigation

**Route-based tabs (deep-linkable navigation)**:
- `/db` becomes a shell (`DbShellComponent`) with `p-tabMenu` + `<router-outlet>`.
- Routes: `/db` → redirect `/db/products`; `/db/products` → `ProductsComponent`. Phase 3 adds `/db/product-categories` and `/db/product-models` read-only tabs.
- Header "Database" stays active for all `/db/*` routes.

**Products workspace** (replaces the always-open form and inline editing):
- Header: "Products" + total count.
- Toolbar (`p-toolbar`):
  - left: quick search and category filter (Phase 3);
  - right: **New product** (`pi pi-plus`, primary), **Refresh** (reload current page), **Submit changes** (label + pending-count badge; disabled when no changes or busy; confirmation), **Reject changes** (disabled when no changes; confirmation).
- Table (`p-table`, keeping `TableJriapDirective` binding, server sort, paginator):
  - columns: Name, Product Number, Price (`ListPrice`), Cost (`StandardCost`), Sell Start (`SellStartDate`), Sell End (`SellEndDate`), Status, Actions;
  - selection: single, bound to `dbSet.currentItem` (row click); double-click opens the editor;
  - Actions: Edit (`pi pi-pencil`) opens the dialog; Delete (`pi pi-trash`) → ConfirmDialog → `_aspect.deleteItem()`;
  - Status: `p-tag` — New (success), Edited (info), Deleted (danger + dimmed/struck row), Invalid (danger icon + tooltip with `dbSet.errors.getErrors(item)` messages);
  - loading overlay `[loading]="dbSet.isLoading || dbContext.isBusy"`; empty state ("No products found");
  - remove `editMode`, `p-cellEditor`, row-edit events, the temporary form and Previous/Next buttons (selection via table).
- Pending count: `dbSet._getInternal().getChanges().length` (fallback: count items with `_aspect.status !== 'None'`) exposed by `AdwService`; disabled/spinner states while `dbContext.isSubmiting`.

### 4.3 Product editor dialog (`p-dialog`)

New `ProductEditorDialogComponent` hosted by `ProductsComponent`:

```
<p-dialog [(visible)]="dialogVisible" [modal]="true" [draggable]="false" [resizable]="false"
          [style]="{ width: '640px' }" [breakpoints]="{ '960px': '92vw' }"
          [header]="dialogTitle" (onHide)="onDialogHide()">
```

**Modes**:
- **Edit**: row Edit / double-click → if the item is not editing, `item._aspect.beginEdit()`; open prefilled dialog.
- **Create**: New product → `item = dbSet.addNew()` (selected + begins editing); set defaults (`StandardCost = 0`, `ListPrice = 0`, `ProductNumber = ''`, `SellStartDate = valid default`, see §8); open dialog titled "New product".

**Fields** (bound with `[datasource]="editItem"` + `bind` directives; `[formGroup]` for layout/state):
- Required: Name (≤50), Product Number (≤25), List Price (0..5000, `decimalConverter`), Standard Cost (`decimalConverter`), Sell Start Date.
- Optional: Sell End Date, Discontinued Date, Color (≤15), Size (≤5), Weight, Product Category (`p-dropdown` from ProductCategory items → `ProductCategoryId`), Product Model (`p-dropdown` from ProductModel items → `ProductModelId`).
- Read-only display: `ProductId`, `ModifiedDate`, `Rowguid`, `IsActive`.

**Interactions**:
- **Save** (button / Enter / `(ngSubmit)`): call `const ok = item._aspect.endEdit()`; if `ok` → close dialog, row gets status tag and the pending count updates; if `!ok` → keep dialog open, show field errors, focus first invalid field.
- **Cancel** (button / Esc / X / backdrop): `item._aspect.cancelEdit()`; in create mode then `item._aspect.deleteItem()` (removes the `Added` row); close dialog.
- **Dirty close**: the `onHide` path uses the same cancel logic. v1 default: cancel discards silently (optional ConfirmDialog when `item._aspect.isEdited`).
- **Validation display**: per-field `<small class="p-error">` from `item._aspect.validationErrors` / `dbSet.errors.getErrors(item)`; add `p-invalid` + `aria-invalid`; error summary at top when invalid; refresh on `dbSet.addOnErrorsChanged`; server validation errors returned on submit are shown as toast and row/field errors if that row is open/edited.
- **Accessibility**: `<label for>` per field, `aria-required`, `aria-describedby` for error text, autofocus Name on open, Enter saves, Esc cancels, `aria-label` on icon buttons, focus returns to the trigger.

### 4.4 Feedback, confirmations, error handling

- `MessageService` + `ConfirmationService` provided in `AppModule`; `<p-toast position="top-right">` and `<p-confirmDialog>` hosted in `AppComponent`.
- **Submit changes**: ConfirmDialog ("Save N pending change(s) to the server?") → `dbContext.submitChanges()`; disable toolbar/edit/delete while submitting; success toast "Changes saved"; failure toast with the error message (from `addOnSubmitError`/`addOnError`) and pending changes kept; rows with validation errors marked Invalid.
- **Reject changes**: ConfirmDialog → close open editor (cancel), `dbContext.rejectChanges()`, toast "Changes discarded".
- **Delete**: ConfirmDialog ("Delete '<Name>'?") → `_aspect.deleteItem()`; `Added` rows disappear; persisted rows become Deleted until Submit.
- **Global errors**: `AdwService` subscribes `dbContext.addOnError` → toast (deduplicated); remove `console.log` noise from `AdwService.loadStaticData`.
- **Loading/busy**: replace "Loading stuff..." with a spinner/skeleton; table overlay while loading; buttons disabled when busy.

### 4.5 Visual style

- Keep the `lara-light-blue` PrimeNG theme; use PrimeFlex utilities for layout/spacing; replace hand-written `.button`/`.input-control` CSS with `pButton`/`pInputText`/`p-fluid`/grid classes; keep `.ng-invalid` global.
- Consistent page structure: page header (title + actions), toolbar, table card (surface border/shadow).
- Sticky header with subtle border/shadow; content background `--surface-ground`.

## 5. Technical design

### 5.1 Files (planned)

| Path (`ClientApp/projects/client-app/src/…`) | Change |
|---|---|
| `app/app.component.ts/.html/.scss` | Shell header, flat nav model with `routerLink`, Title service, toast/confirm hosts; remove old item template and title line |
| `app/app-routing.module.ts` | `data.title`, `/db` shell + child routes (`products` default redirect) |
| `app/db-sample/db-shell.component.*` | **New** — `p-tabMenu` + `<router-outlet>` for entity views |
| `app/db-sample/products/products.component.*` | **New** — products header/toolbar/table + dialog host (logic moved from `db-sample.component.*`) |
| `app/db-sample/products/product-editor-dialog/product-editor-dialog.component.*` | **New** — `p-dialog` editor |
| `app/db-sample/db-sample.component.*` | Replaced by shell + products; remove |
| `services/adw.service.ts` | Expose change count, busy/submitting helpers, `newProduct()`, `deleteProduct()`, `save()`, `reject()`, `refreshCurrentPage()`; error → notification wiring; remove console logs; optional category filter helpers |
| `directives/table-jriap.directive.ts` | Remove inline-edit monkey-patch (`dt.saveRowEdit`) and begin/end-edit hooks; keep collection sync + errors stream |
| `directives/table-row-jriap.directive.ts` | Keep error highlight or fold into Status column |
| `app/app.module.ts` | Import DialogModule, ConfirmDialogModule, ToastModule, ToolbarModule, TagModule, BadgeModule, TooltipModule, SkeletonModule/ProgressSpinnerModule, TabMenuModule, DropdownModule, CalendarModule, InputNumberModule (already), etc.; providers MessageService, ConfirmationService; declare new components |
| `styles.scss` | Global reset, layout variables/classes, shared invalid styles |
| `index.html` | `<title>` |
| `app/about/*`, `app/page-not-found/*` | Replace boilerplate (remove course image/link) |
| `app/db-sample/products/product-editor-dialog/*.spec.ts` | **New** — unit tests for dialog logic (optional but recommended) |

### 5.2 State & data flow

- `AdwService` stays the single owner of `DbContext` and the `Product` DbSet. Components read getters and subscribe to jriapp events/props (`objEvents.onProp`, `addOnErrorsChanged`, `addOnStatusChanged`, …), unsubscribing with `offNS(uniqueID)` (the pattern already used in `TableJriapDirective`) and triggering change detection as needed, or via small `Observable` wrappers in `AdwService` (e.g. `changes$`, `busy$`, `error$`).
- No lib changes needed; use the public API listed in §1.
- Change count: `dbSet._getInternal().getChanges().length` (internal but used by tests) or count of `_aspect.status !== 'None'`.

### 5.3 Validation & error mapping

- Client: field constraints from metadata drive `_aspect.validationErrors` live; dialog maps `fieldName` → control and shows `<small class="p-error">`; invalid fields get `p-invalid`.
- Server: `ProductValidator` messages arrive on submit (`dbContext.addOnSubmitError`, `dbSet.errors`); show toast + mark row Invalid + tooltip; if the row is open in the dialog, show its errors there too.

## 6. Acceptance criteria (v1)

1. Header shows brand + Database / Tree / About nav, highlights the active route, stays usable at 375px and 1280px, and `document.title` changes per route.
2. `/db` redirects to `/db/products`; the Products workspace shows toolbar (New, Refresh, Submit, Reject), table columns (Name, ProductNumber, ListPrice, StandardCost, SellStartDate, SellEndDate, Status, Actions), paginator (25/50/100) and server sorting. No inline editing or permanent edit form remains.
3. "New product" opens a modal PrimeNG dialog; Save with empty required fields or out-of-range values keeps the dialog open and shows field errors (e.g. Name required, ListPrice range 0..5000).
4. Edit/double-click opens the dialog prefilled; Save applies changes locally (row tag Edited); Cancel restores original values.
5. Cancel on a new product removes the row; deleting a persisted row asks confirmation and marks it Deleted; Submit asks confirmation, sends `POST /api/demo/save`, shows success toast and clears pending state; Reject asks confirmation and discards changes.
6. Server validation (e.g. Name `Ugly …`) surfaces as a toast/row error on submit without losing local changes; invalid rows are visibly marked.
7. Loading/empty/busy states are visible; no console errors; `/tree` and `/about` still work; 404 links to `/db`.
8. `ng build ClientApp` (dev + `--configuration production`), `ng test jriapp-lib --watch=false --browsers=ChromeHeadless` and `ng test ClientApp --watch=false --browsers=ChromeHeadless` pass; Chrome DevTools MCP shows clean console/network for the main flows.

## 7. Verification plan

- Build/tests from `ClientApp/`: `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`.
- Manual via Chrome DevTools MCP against `http://127.0.0.1:4200` (backend + frontend running): header nav/active state, dialog edit/create/cancel/delete, validation cases (`Name = "Ugly test"` on submit, `SellEndDate < SellStartDate`, `ListPrice = 9999`, empty required fields), submit/reject confirmations, network (`/api/demo/query/`, `/api/demo/save/`), console messages, responsive widths (375/768/1280), routes `/tree`, `/about`, `/nope`.

## 8. Open questions / decisions for the owner

1. **`SellStartDate` range** — metadata allows `2000-01-01..2025-01-01` and the server validator requires `SellStartDate ≤ today` (now 2026). Creating a product needs a value in that range. Options: (a) widen the metadata range in `RIAppDemo.BLL/Metadata/MainDemo.xml` and regenerate the client (`GET /api/demo/ts`, rebuild lib/app), or (b) prefill new rows with a fixed valid date (e.g. `2000-01-01`) for v1. Recommendation: (a) if a metadata change is acceptable, otherwise (b).
2. **Phase 3 entity tabs** — which read-only views to add first: Product Categories, Product Models, Customers (CustomerJSON), Sales Orders / SalesInfo?
3. **Inline editing** — confirm it is removed (dialog becomes the only editor), or keep inline editing as an option alongside the dialog.
4. **Delete semantics** — v1 keeps `isSubmitOnDelete = false` (pending `Deleted` until Submit). Confirm, or use immediate delete (`isSubmitOnDelete = true`).
5. **Weight** — metadata types `Weight` as Decimal but `ProductValidator` converts it to `int`; fractional values may fail server validation. Restrict the input to integers or fix the validator.
6. **Dirty-close guard** — silent cancel on Cancel/Esc/X (v1 default) vs ConfirmDialog when the item has unsaved edits.

## 9. Implementation notes (2026-12-26)

### Decisions (spec §8)

1. **`SellStartDate`** — metadata range left unchanged (`2000-01-01..2025-01-01`); new products are prefilled with `2000-01-01` (`AdwService.newProduct`), which satisfies both the client range and the server validator (`SellStartDate <= today`).
2. **Phase 3 tabs** — implemented both read-only views: Product Categories (`/db/product-categories`) and Product Models (`/db/product-models`), sharing `ReadOnlyEntityComponent`.
3. **Inline editing** — removed; the dialog is the only editor. `TableRowJriapDirective` was removed and row errors are shown by a Status column error icon/tooltip.
4. **Delete semantics** — pending `Deleted` until Submit (`isSubmitOnDelete` stays `false`).
5. **Weight** — kept as a decimal input; the server validator casts to `int` (existing behaviour, unchanged).
6. **Dirty close** — silent cancel on Cancel/Esc/X; `endEdit()` failures keep the dialog open with field errors.

### Server-side fixes required to make product create/submit work

Creating a `Product` was broken before this work because the `Product` DbSet is `Expando`-typed (dictionary-backed) while the framework assumes typed entities with a property for every field:

- `RIAPP.DataService/Utils/PropHelper.cs` — dictionary lookup returns `null` for an absent key instead of throwing (`Expando does not have property ProductId`).
- `RIAPP.DataService/Core/ServiceOperationsHelper.cs` — `UpdateEntityFromRowInfo` now calls `EnsureExpandoKeys` so an `Expando` entity gets `null` keys for every submittable field that was not submitted (e.g. `Weight` read by `ProductValidator`).
- `RIAppDemo.BLL/DataManagers/ProductDM .cs` — `Insert` copies submitted values while skipping nulls for non-nullable value types (so EF generates `ProductId`/`Rowguid`), and `AfterExecuteChangeSet` writes generated `ProductId`/`ModifiedDate`/`Rowguid` back into the expando so the save response carries the new `serverKey` and refreshed values.

### Verification

- `ng build ClientApp` (dev 6.08 MB; production 1.65 MB) — pass.
- `ng test jriapp-lib --watch=false --browsers=ChromeHeadless` — 341 pass.
- `ng test ClientApp --watch=false --browsers=ChromeHeadless` — 6 pass (`BindDirective` + 5 `ProductEditorDialogComponent` specs).
- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` — 42 passed, 1 skipped.
- Chrome DevTools MCP checks against `http://127.0.0.1:4200` (backend on `:5001`): header nav + active state, route titles, `/db` → `/db/products`, tabs/read-only views, create/edit/delete + Submit/Reject, client validation (required + ListPrice range), server validation (`Ugly name` toast + row tooltip), search/category/subcategory filters, unsaved-changes guard for paging/sorting, responsive layout at narrow width (hamburger menu, no horizontal overflow), `/tree`, `/about`, 404; only pre-existing font-decode warnings in the console.
