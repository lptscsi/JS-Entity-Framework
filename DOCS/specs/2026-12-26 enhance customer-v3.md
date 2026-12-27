# Enhance Customers workspace (v3) — show and edit the `CustomerName` complex property

| | |
|---|---|
| **Date** | 2026-12-26 |
| **Status** | Implemented (2026-12-26) |
| **Area** | `ClientApp/projects/client-app/src/app/db-sample/customers`, `services/customer.service.ts`, `app-routing.module.ts`, `db-shell.component.ts`, `app.module.ts`; backend `RIAppDemo.BLL/Validators/CustomerValidator.cs` |
| **Task tracker** | [`2026-12-26 enhance customer-v3-tasks.md`](2026-12-26%20enhance%20customer-v3-tasks.md) |

## 1. Context (as of 2026-12-26, after tree v2 `6f611b9`)

### Backend facts

- Entity `RIAppDemo.DAL/EF/Customer.cs` maps to `SalesLT.Customer`; `CustomerName` and nested `Contact` are **EF owned types**
  (`OwnedTypes.cs`, `AdventureWorksLT2012Context.cs`: `OwnsOne(x => x.CustomerName)`, nested `OwnsOne(x => x.Contact)`).
- Metadata `RIAppDemo.BLL/Metadata/MainDemo.xml` declares DbSet `Customer` (`enablePaging=true`, `pageSize=100`,
  `HandlerType=CustomerDM`, `ValidatorType=CustomerValidator`):
  - **`CustomerName` (`fieldType="Object"`)**, nested:
    - `Contact` (`fieldType="Object"`): `EmailAddress` (String ≤ 50, nullable), `Phone` (String ≤ 25, nullable).
    - `FirstName` (String ≤ 50, **required**), `LastName` (String ≤ 50, **required**),
      `MiddleName` (String ≤ 50, nullable).
    - `Name` (String, **Calculated**, `dependentOn="CustomerName.FirstName,CustomerName.MiddleName,CustomerName.LastName"`).
  - Scalar fields: `CustomerId` (Integer PK, auto-generated, read-only), `CompanyName` (String ≤ 128, nullable),
    `ModifiedDate` (DateTime, auto-generated, read-only), `NameStyle` (Bool, non-nullable),
    `PasswordHash` (String ≤ 128, non-nullable), `PasswordSalt` (String ≤ 10, non-nullable),
    `Rowguid` (Guid, auto-generated, read-only), `SalesPerson` (String ≤ 256, nullable),
    `Suffix` (String ≤ 10, nullable), `Title` (String ≤ 8, nullable),
    `AddressCount` (Integer, **ServerCalculated**; populated only when `includeNav=true`).
  - Navigation fields: `CustomerAddress`, `SalesOrderHeader` (not edited in this workspace).
- Query `CustomerDM.ReadCustomer(bool? includeNav)` (`RIAppDemo.BLL/DataManagers/CustomerDM.cs`):
  - Paged read with server-side sort/filter through `PerformQuery`; uses the normal `Customer` DbSet metadata.
  - Supports `where` / `orderBy` on **nested field paths**: verified against the running service with
    `filterInfo: CustomerName.LastName Contains "Ab"` and `sortInfo: CustomerName.LastName ASC` (returns Kim Abercrombie,
    George Huckaby, etc.). `CustomerName.Name` is **client-only** — the server CLR entity has no `Name` property, so do
    not filter/sort by `CustomerName.Name`; use `CustomerName.LastName` / `CustomerName.FirstName` instead.
  - `includeNav=true` returns sub-results `CustomerAddress` and `Address` and sets `AddressCount` on every customer
    (verified: customer 294 returns `AddressCount=1` and subsets `CustomerAddress`/`Address`). With `includeNav` omitted/false,
    `AddressCount` is `null`. Default sort may be omitted; `CustomerDM` special-cases `AddressCount` sorting.
- CRUD handlers exist and work for owned types (verified via an API probe that created, updated and deleted a temporary customer and
  restored the baseline **440 customers**):
  - `CustomerDM.Insert` generates `PasswordHash`/`PasswordSalt` from GUIDs and lets SQL Server generate `CustomerId`,
    `ModifiedDate`, `Rowguid`; the save response returns the new `serverKey` + refreshed values.
    A new row can omit `PasswordHash`/`PasswordSalt` (flags 0): validation passes and the server fills them (verified).
  - `CustomerDM.Update` sets `ModifiedDate = DateTime.Now` and uses the `EntityUpdateHelper.SetOriginalValues` workaround
    for owned entities; nested `CustomerName`/`Contact` changes are persisted (verified probe).
  - `CustomerDM.Delete` attaches and removes the `Customer`; owned rows are removed with it (verified).
- Validation `RIAppDemo.BLL/Validators/CustomerValidator.cs`:
  - Rejects `Phone` starting with `"000"` (message `"Phone number must not start with 000!"`) using modified field
    `"CustomerName.Contact.Phone"`.
  - **Bug/gotcha:** it currently returns `fieldName = "CustomerContact.Phone"` — not the metadata/client path
    `CustomerName.Contact.Phone`. The client `DbSet._setItemInvalid` stores errors in a map keyed by the exact `fieldName`
    from the response, so the dialog/row will not show the error on the Phone field unless the server returns the correct path
    (or the client remaps it). Verified with an API probe: response `invalid: [{ fieldName: "CustomerContact.Phone", ... }]`.
  - It also checks `ChangeType == Updated && Original.ModifiedDate > customer.ModifiedDate`; the client sends the original
    `ModifiedDate` unchanged (flags `Setted=2`), so this check does not produce a false error; `CustomerDM.Update` refreshes it.

### Frontend facts

- The generated client `ClientApp/projects/client-app/src/db/adwDB.ts` already exposes `Customer` with complex property classes:
  - `Customer_CustomerName extends RootComplexProperty` (`Contact`, `FirstName`, `LastName`, `MiddleName`, calculated `Name`);
  - `Customer_Contact1 extends ChildComplexProperty` (`EmailAddress`, `Phone`);
  - `CustomerDb.createReadCustomerQuery(args?: { includeNav?: boolean })`,
    `defineCustomerName_NameField(getFunc: (item: Customer) => string | null)`.
- **Calculated field gotcha:** `defineCustomerName_NameField` is never called anywhere in the app. Accessing
  `customer.CustomerName.Name` throws until a getter is registered on the client DbSet after `DbContext.initialize`
  (same pattern as `FolderService` defining `fullPath`). The `Name` value is not in the server row columns.
- `CustomerName` values are read from the nested positional row array and written through generated setters:
  `customer.CustomerName.FirstName = ...`, `customer.CustomerName.Contact.Phone = ...` call
  `_setFieldVal('CustomerName.Contact.Phone', v)`, which tracks changes/temporary values, validates against the nested metadata,
  and submits nested `ValueChange.nested` trees.
- `BindDirective` supports dotted `bind` source paths (`Binding` path parts; `child.value` covered by tests), so dialog inputs
  can use `formControlName="FirstName" bind="CustomerName.FirstName" bindMode="TwoWay"`.
- Client-side validation for nested fields uses full metadata paths. `dbSet.errors.getErrors(item)` returns an object keyed by
  path (`CustomerName.FirstName`, `CustomerName.LastName`, `CustomerName.Contact.Phone`, ...), and `*` for item-level errors.
  `_setFieldVal` validates immediately, throws `ValidationError` (caught by `Binding`), and raises `addOnErrorsChanged`.
- Existing Products workspace patterns (`app/db-sample/products/*`, `services/adw.service.ts`) provide the template to mirror:
  PrimeNG toolbar/table/paginator/dialog, `[dbset]` binding via `TableJriapDirective`, change count/busy/submitting observables,
  confirm dialogs, toasts, unsaved-changes guards, and `ProductEditorDialogComponent` binding/validation/cancel semantics.
- Existing `/db` shell (`DbShellComponent`) has tabs Products, Product Categories, Product Models. App modules already import
  `TableModule`, `PaginatorModule`, `ButtonModule`, `InputTextModule`, `DialogModule`, `ConfirmDialogModule`, `ToastModule`,
  `ToolbarModule`, `TagModule`, `BadgeModule`, `TooltipModule`, `ProgressSpinnerModule`, `DropdownModule`, `InputSwitchModule`,
  `FormsModule`, `ReactiveFormsModule`; `MessageService`/`ConfirmationService` are root providers.
- Existing app tests: 21 specs (`BindDirective` 1, `ProductEditorDialogComponent` 5, `TreeSampleComponent` 10,
  `FolderService` mapping 5); `jriapp-lib` 341 specs; dev/prod builds pass.
- Live services in the dev loop: backend `:5001`, `ng serve` `127.0.0.1:4200` (proxied `/api`). AdventureWorksLT baseline has
  **440 customers**; probe/verification runs must clean up any test customers.

### Complex property pipeline facts (verified in framework/tests)

- **Payload flags:** runtime metadata has `isNeedOriginal: true` on both scalar and nested fields, so the client submits every field:
  unchanged values as `Setted` (flags 2), changed values as `Changed|Setted` (flags 3). For `Added` rows the server applies only
  `Changed` fields; for `Updated` rows unchanged `Setted` values must equal `orig` (`ERR_VAL_ORIGINAL_INVALID` otherwise). The
  framework fills these flags automatically as long as fields are edited through the generated props/`BindDirective`.
- **Nested objects:** server `ApplyValues` recurses into `Object` fields whenever `val.nested != null`; `CheckValuesChanges` /
  `UpdateValuesFromEntity` walk nested values; `RowGenerator` returns nested arrays and omits calculated fields.
- **`CustomerName.Name`** is client-only: `dataType=String`, `fieldType=Calculated`, dependent on FirstName/MiddleName/LastName;
  no setter exists (`fn_isNotSubmittable` excludes Calculated fields). The getter computes on read.
- **New rows:** `Customer` addNew gives an `Added` row with a temporary key; on submit `CustomerDM.Insert` generates password
  hash/salt and DB values; the response returns `serverKey`/refreshed fields and the client remaps the temporary key to the new
  `CustomerId` (same mechanism as Products, which is already tested/working). Password fields should not be shown in the editor.
- **Paging:** build a new `DataQuery` per page/sort/filter (`load()`): `query.isClearPrevData = true`,
  `query.isPagingEnabled = true`, `query.loadPageCount = 1`, `query.pageIndex`, `query.pageSize`, default
  `isIncludeTotalCount = true`; avoid the `DbSet.pageIndex` setter (400 ms debounce + `rejectChanges()` dropping pending edits).

## 2. Goals

1. Add an editable **Customers** workspace at `/db/customers` (new tab in the `/db` tab shell) with the same quality and patterns
   as Products: header/count, toolbar, server-paged/sorted/filtered table, editor dialog, confirmations, toasts, loading/empty/error
   states, and unsaved-changes guards.
2. **List `Customer` with its complex property `CustomerName`:** show the computed full name (`CustomerName.Name`) plus nested
   contact fields (`EmailAddress`, `Phone`), company, address count (if `includeNav`), status and actions in the table; support
   server search/sort on nested field paths without querying client-only `CustomerName.Name`.
3. **Edit `CustomerName` as a real complex property:** the editor dialog groups `CustomerName` (FirstName/MiddleName/LastName)
   and its nested `Contact` (EmailAddress/Phone) in dedicated sections, binds each input to the nested path
   (`CustomerName.FirstName`, `CustomerName.Contact.Phone`, ...), shows a live computed `CustomerName.Name` preview, and maps
   validation errors (client and server) to the exact nested field.
4. Support full CRUD flow: create (server-generated `CustomerId`/`ModifiedDate`/`Rowguid`/password fields), edit (including nested
   owned fields persisted via `CustomerDM.Update`), cancel/revert, pending delete, Submit/Reject with confirmations and server feedback.
5. Register the missing `CustomerName.Name` calculated field in a clean `CustomerService` with its own `/api/demo` `DbContext`
   (isolated from Products state) and expose change count / busy / submitting / total count observables.
6. Fix the server validation field path (`CustomerValidator` → `CustomerName.Contact.Phone`) so nested server errors appear on
   the Phone field and in the row error tooltip.
7. Provide unit tests for the new service helpers and the dialog's nested-form/validation behavior, and update docs/tracker.

## 3. Non-goals (v3)

- Editing `CustomerAddress` / `Address` / `SalesOrderHeader` or address management; only optionally display `AddressCount`
  (and, as an optional polish task, the loaded address list from `includeNav` sub-results).
- Editing `CustomerJSON` (the separate JSON demo entity) or changing its read-only handlers.
- Changing `Customer` metadata/EF mappings or `adwDB.ts` generation (no new fields needed; `CustomerName.Name` is defined client-side).
- Changing the Products workspace or `/tree` page; only verify they still work.
- Authentication/login flows (auth is a dummy dev principal); no password field editing in the UI.

## 4. UX design

### 4.1 Route and navigation

- Add route `/db/customers` under the `/db` shell with `data: { title: 'Customers' }` (document title `Customers — JRIApp Demo`).
- Add a `Customers` tab (`pi pi-users`) in `DbShellComponent.items` linking to `/db/customers`; keep Products/Product Categories/Product
  Models as-is; `/db` still redirects to `/db/products`.

### 4.2 Customers workspace layout (`/db/customers`)

- Page header: title **Customers**, subtitle **`{{ customersCount }} customers`** (plus count of pending changes if useful).
- `p-toolbar`:
  - **Search**: search-field dropdown (`p-dropdown`) + input (`pInputText` in `p-input-icon-left`) + clear button; debounce ~300 ms.
    Default search field `Last name`; options: Last name (`CustomerName.LastName`), First name (`CustomerName.FirstName`),
    Company (`CompanyName`), Email (`CustomerName.Contact.EmailAddress`), Phone (`CustomerName.Contact.Phone`). Placeholder
    e.g. `Search by last name`.
  - **Refresh** button (reload current page; disabled while changes/submitting/busy).
  - **New customer** button (opens create dialog).
  - **Submit changes (N)** button (success severity; disabled unless changes pending / submitting).
  - **Reject changes** button (danger outlined; disabled unless changes pending / submitting).
  - Controls disabled while unsaved changes exist or submitting, matching Products (`search`/`refresh` disabled on changes;
    page/sort/search changes prompt a discard confirmation).
- Table card (`surface-card table-card`) with a busy overlay/spinner while loading; loading state on first load (`Loading customers...`).
- `p-paginator` (`[first]`, `[rows]`, `[totalRecords]`, rows per page `[25, 50, 100]`), page size default 50.
- Empty state: `No customers found.` (or `No customers match the search.` when filtered).

### 4.3 Customer table (complex property shown in columns)

Columns (min-width ~64rem, horizontally scrollable):

| Column | Source / binding | Sortable |
|---|---|---|
| ID | `CustomerId` | yes (`CustomerId`) |
| Name | `CustomerName.Name` computed full name (bold) — accent complex-property result | yes, mapped to `CustomerName.LastName` then `CustomerName.FirstName` |
| Company | `CompanyName` | yes |
| Email | `CustomerName.Contact.EmailAddress` (nested complex property) | yes (`CustomerName.Contact.EmailAddress`) |
| Phone | `CustomerName.Contact.Phone` (nested complex property) | yes (`CustomerName.Contact.Phone`) |
| Addresses | `AddressCount` (server-calculated when `includeNav=true`) | yes (handled by `CustomerDM`) |
| Style | `NameStyle` boolean indicator (e.g. tag/label `NameStyle: Yes/No` or icon with tooltip) | no |
| Status | status tag (`New`/`Edited`/`Deleted`) + row error icon + tooltip with all field errors | no |
| Actions | edit (pencil) + delete (trash) icon buttons | no |

- Row click selects; double-click opens edit; deleted rows get line-through/red tint; rows with errors get red tint + icon/tooltip.
- Tooltip for row errors should render nested error paths cleanly (e.g. `CustomerName.Contact.Phone: Phone number must not start with 000!`).
- `CustomerName.Name` preview should gracefully handle null parts (`First Middle Last`, trimmed) and update after edits.

### 4.4 Search, sort, paging, unsaved guard

- Search: on debounce, apply `query.where(selectedField, 'Contains', term)` using the selected stored/nested field; reset to page 0.
  Never send `CustomerName.Name` to the server. Clear button resets term to empty and reloads page 0.
- Sort: server-side via `p-table` custom sort; `Name` column maps to `CustomerName.LastName` + `CustomerName.FirstName` (same
  direction); other field names are the metadata paths above. Reset to page 0 on sort change.
- Paging: build a fresh `DataQuery` in `CustomerService.load(page, size)` (`isClearPrevData=true`, `isPagingEnabled=true`,
  `loadPageCount=1`, `pageIndex`, `pageSize`, `isIncludeTotalCount=true`); default sort `CustomerName.LastName ASC`,
  then `CustomerName.FirstName ASC`.
- Unsaved changes behavior mirrors Products:
  - Search/filters refresh disabled while changes exist; refresh disabled while changes/submitting/busy.
  - Changing page or sort while changes exist opens a confirmation (`Unsaved changes`: changing page/sorting discards unsaved
    changes; **No** keeps changes and restores paginator/sort indicator; **Yes** rejects changes and applies the new page/sort).
  - `window:beforeunload` guard when changes exist.
- Submit: confirmation `Save N pending changes to the server?` → `dbContext.submitChanges()`; success toast via context
  `addOnSubmitted`; error toast via `addOnSubmitError` (server validation message, e.g. phone error, keeps changes and marks
  rows with field errors).
- Reject: confirmation `Discard all unsaved changes?` → close dialog if open, `dbContext.rejectChanges()`, info toast.
- Delete: confirmation `Delete "<computed name>"?`; cancel editing first; pending `Deleted` until Submit (new unsaved item is
  detached/discarded); info toast clarifies local vs pending submission.

### 4.5 Customer editor dialog (`CustomerEditorDialogComponent`)

- Modal `p-dialog` (width ~760px, `breakpoints: { '960px': '94vw' }`, `draggable=false`, `resizable=false`), header with title
  (`New customer` / `Edit customer`) and status `p-tag`; info line with `Customer ID` and `Modified` date when editing.
- Reactive form with `[formGroup]="customerForm" [datasource]="item"` (same `BindDirective` pattern as Product dialog). Use unique
  control names (leaf names) and dotted `bind` paths:
  - **CustomerName (complex property section)**:
    - `FirstName` — text, required, maxlength 50, autofocus; `bind="CustomerName.FirstName"`.
    - `MiddleName` — text, optional, maxlength 50; `bind="CustomerName.MiddleName"`.
    - `LastName` — text, required, maxlength 50; `bind="CustomerName.LastName"`.
  - **Contact (nested complex property under CustomerName)**:
    - `EmailAddress` — text/email input (`type="text"` or email with `novalidate` to avoid blocking server-side input), optional,
      maxlength 50; `bind="CustomerName.Contact.EmailAddress"`.
    - `Phone` — text/tel, optional, maxlength 25; `bind="CustomerName.Contact.Phone"`; helper hint `Must not start with 000`
      (server validation).
  - **Customer details**:
    - `CompanyName` — text, optional, maxlength 128; `bind="CompanyName"`.
    - `Title` — text, optional, maxlength 8; `bind="Title"`.
    - `Suffix` — text, optional, maxlength 10; `bind="Suffix"`.
    - `SalesPerson` — text, optional, maxlength 256; `bind="SalesPerson"`.
    - `NameStyle` — boolean switch/checkbox (`p-inputSwitch` already imported or `p-checkbox` after importing `CheckboxModule`),
      label `NameStyle (name order flag)` + hint; `bind="NameStyle"`.
  - **Not shown/not editable:** `CustomerId`, `ModifiedDate`, `Rowguid`, `PasswordHash`, `PasswordSalt`, `AddressCount`,
    navigation fields.
- **Live complex-property preview:** in the dialog, show a read-only summary card of `CustomerName` showing the computed
  `item.CustomerName.Name` and current nested values (`FirstName`, `MiddleName`, `LastName`, `Contact.EmailAddress`,
  `Contact.Phone`), plus a short explanation that it is a complex/owned property bound by paths
  (`CustomerName.FirstName`, `CustomerName.Contact.Phone`, `CustomerName.Name` calculated), updating live as the user types.
  (This is the explicit "show off the complex property" piece; optional extra inspector in P3.)
- Footer: Cancel (text) and Save (primary, disabled when known errors? Match Product: `Save` disabled while `hasErrors`, but
  client validation still triggers on field edit/endEdit; keep Save clickable if relying on `endEdit` to surface required errors
  — recommendation: keep Save enabled and show errors from `endEdit`/field errors like Products actually does? Check existing
  Product dialog: `[disabled]="hasErrors"`; required empty fields initially no errors, clicking Save calls `endEdit`, readErrors,
  stays open; subsequent edits clear errors. Keep analogous behavior.)
- Cancel/Esc/X/Hide: if edit, `cancelEdit()` restores original nested values; if create and never saved/ended, remove the new row
  (`cancelEdit()` then `deleteItem()` when `isNew` and not detached); emit `cancelled`; handled guard prevents double revert.
- Save: call `item._aspect.endEdit()`; on false/throw read errors, keep dialog open, focus first `.p-invalid`; on success mark
  handled, clear errors, emit `saved(item)` and close; workspace shows info toast `"<Name>" was added/updated locally. Submit
  changes to save it.` using computed `CustomerName.Name` fallback.

### 4.6 Validation & error UX

- Client:
  - Required `FirstName`/`LastName` and maxlength constraints come from metadata; `endEdit()` validates all nested fields
    (`walkFields` includes nested scalars) and returns false while errors exist.
  - Dialog reads errors from `adwService`-analog `customerService.dbSet.errors.getErrors(item)` keyed by full paths:
    `CustomerName.FirstName`, `CustomerName.LastName`, `CustomerName.MiddleName`,
    `CustomerName.Contact.EmailAddress`, `CustomerName.Contact.Phone`, `CompanyName`, `Title`, `Suffix`, `SalesPerson`,
    `NameStyle`, `*` (item-level); displays each under its input and item-level summary above the form.
  - Subscribe to `dbSet.addOnErrorsChanged` while dialog visible and item matches; re-read errors and mark for check.
  - Field mismatch recovery: if the server still returns legacy `"CustomerContact.Phone"` (e.g. backend not rebuilt), optionally
    map it to `"CustomerName.Contact.Phone"` as a defensive fallback; preferred fix is server-side path correction (P1.3).
- Server:
  - `CustomerValidator` phone error must arrive as `fieldName: "CustomerName.Contact.Phone"`; submit returns row `invalid`
    entries + `ValidationException` error; client `dbSet.setItemInvalid` attaches them; row shows error icon/tooltip and dialog
    shows the error under Phone if open.
  - Toast text for validation remains the standard generic submit error; per-field messages live in row tooltip/dialog.
- No console errors during validation (Binding catches `ValidationError`).

### 4.7 Complex property showcase summary

- Table columns show both the **computed** `CustomerName.Name` and the nested `Contact` values (`EmailAddress`, `Phone`).
- Dialog groups `CustomerName` and nested `Contact` sections with dotted-path binding hints and a live read-only preview of
  `CustomerName` values/computed name.
- Validation messages use full nested paths; server validator demonstrates a nested-field validation rule (Phone `000`).
- Optional P3 polish can add an expandable row/details panel or raw JSON inspector for `CustomerName`.

### 4.8 Accessibility & responsive

- Labels with `for`/`id`, required indicators with `aria-hidden`, `aria-invalid`/`aria-describedby` for errors, aria-labels on
  icon buttons and tooltips; `p-dropdown` uses `ariaLabel`/`ariaLabelledBy` (not `inputId`+`label` per PrimeNG 17 quirk).
- Dialog scrolls on small viewports; table remains horizontally scrollable with min-width; toolbar wraps.
- Keyboard: Enter submit via hidden submit button or Save; Esc closes dialog (cancel semantics); paginator/table accessible.
- Pre-existing console warnings only: Inter font WOFF2 decode/OTS warnings from the PrimeNG lara theme.

## 5. Technical design

### 5.1 Files (planned)

| Path (`ClientApp/projects/client-app/src/…` unless noted) | Change |
|---|---|
| `services/customer.service.ts` | **New** — root-provided `CustomerService` owning its own `adwDB.DbContext` over `/api/demo`; `initPromise`, define `CustomerName.Name` calculated field, event/toast wiring, change count/busy/submitting/count observables, `load`, search/sort/paging helpers, `newCustomer`, `deleteCustomer`, `submit`, `reject`, getters |
| `app/db-sample/customers/customers.component.ts/.html/.scss` | **New** — Customers workspace (toolbar/table/paginator/dialog host) modeled on `ProductsComponent` |
| `app/db-sample/customers/customer-editor-dialog/customer-editor-dialog.component.ts/.html/.scss` | **New** — nested CustomerName/Contact editor dialog modeled on `ProductEditorDialogComponent` |
| `app/db-sample/customers/customer-editor-dialog/customer-editor-dialog.component.spec.ts` | **New** — unit tests for dialog form/errors/cancel/save (direct instantiation pattern as in product dialog spec; stub service) |
| `app/db-sample/customers/customers.component.spec.ts` | **New** — workspace/table/guard/search/sort behaviors with stub `CustomerService` (optional but recommended; can split focus with service spec) |
| `services/customer.service.spec.ts` | **New** — unit tests for pure helpers (`formatCustomerName`, search/sort field mapping, defaults) and/or query-building with fake dbSet |
| `app/app-routing.module.ts` | Add `/db/customers` route (`CustomersComponent`, `data.title: 'Customers'`) |
| `app/db-sample/db-shell.component.ts` | Add Customers tab (`pi pi-users`, `/db/customers`) |
| `app/app.module.ts` | Declare `CustomersComponent`, `CustomerEditorDialogComponent`; import `CheckboxModule` only if using `p-checkbox` (otherwise reuse `InputSwitchModule`) |
| `RIAppDemo.BLL/Validators/CustomerValidator.cs` | Fix phone validation `fieldName` to `"CustomerName.Contact.Phone"`; confirm ModifiedDate check; rebuild backend |
| `AGENTS.md` | Customers workspace notes: `CustomerName` complex property, missing calculated field definition, validator field path, nested query/sort support, includeNav/AddressCount, 440 customer baseline, test counts |

### 5.2 `CustomerService` design

- `@Injectable({ providedIn: 'root' })`, duplicate-provider guard same as `AdwService`/`FolderService`; inject `HttpClient` and
  `MessageService` (and optional `@SkipSelf() existingService`).
- Separate `DbContext` (`new adwDB.DbContext()`, `initialize({ serviceUrl: '/api/demo', http })`) so Products and Customers
  workspaces have independent change tracking/tabs; lazy-instantiated when Customers route is first opened.
- In `initialize().then(...)`:
  - `this._dbSet = this._dbContext.dbSets.Customer;`
  - `this._dbSet.defineCustomerName_NameField(item => formatCustomerName(item));` where
    `formatCustomerName` joins non-empty trimmed `FirstName`, `MiddleName`, `LastName` with a single space (recommended format).
  - Bind events (`_bindEvents`): `dbContext.addOnError` → error toast; `addOnSubmitError` → `args.isHandled = true` + error toast;
    `addOnSubmitted` → success toast `Saved / Changes were saved.`; `objEvents.onProp('isHasChanges')` → refresh change count;
    `objEvents.onProp('isSubmiting')` → submitting observable + busy; `dbSet.objEvents.onProp('isLoading')` → busy;
    `dbSet.addOnTotalCountChanged` → count observable; `dbSet.addOnStatusChanged` → change count; `dbSet.addOnCollChanged` →
    change count + count; `dbSet.addOnLoaded` → change count + count + loaded.
  - Change count: count `dbSet._getInternal().getChanges().length` (same as `AdwService`, including pending Added/Updated/Deleted).
- Query builder:
  - `load(pageIndex = 0, pageSize?)` sets internal `_pageIndex`/`_pageSize`, creates
    `query = dbSet.createReadCustomerQuery({ includeNav: true })` (if includeNav decision true; else no/`false` arg).
  - `query.isClearPrevData = true; query.isPagingEnabled = true; query.loadPageCount = 1; query.pageIndex = pageIndex; query.pageSize = size;`
  - Sort: if `_sort` set, map field: `Name` → `orderBy('CustomerName.LastName', order).thenBy('CustomerName.FirstName', order)`;
    `CustomerId`/`CompanyName`/`AddressCount`/`ModifiedDate`/`CustomerName.Contact.EmailAddress`/`CustomerName.Contact.Phone`
    → `orderBy(field, order)`; default `orderBy('CustomerName.LastName').thenBy('CustomerName.FirstName')`. Never sort by
    `CustomerName.Name`.
  - Search: if `_searchTerm` non-empty, `query.where(this._searchField, 'Contains', this._searchTerm)`; validate search field
    against an allowlist defaulting to `CustomerName.LastName`; never allow `CustomerName.Name`.
  - `return query.load();`
- Public methods: `sortChanged(field, order)` (store normalized sort, reset page 0, call `load`), `setSearch(term)`,
  `setSearchField(field)`, `clearCustomerFilters()`, `refreshCurrentPage()`, `newCustomer(): Customer` (`dbSet.addNew()`; optionally
  set `NameStyle = false`; no password fields needed), `deleteCustomer(item)` (`item._aspect.deleteItem()`), `submit()`,
  `reject()`; getters `initPromise`, `dbContext`, `dbSet`, `currentItem`, `isHasChanges`, `isSubmitting`, `isBusy`, `totalCount`/
  `customersCount`, `pageSize`, `uniqueID`.
- Expose `isLoading$`/`isBusy$`, `isSubmitting$`, `changeCount$`, `customersCount$`/`totalCount$`, `loaded$` observables for the component
  (or component reads getters; mirror `AdwService` naming style).
- Error handling: notify via `MessageService` (`severity: 'error', summary: 'Operation failed', detail: errorText, life: 8000`);
  component catches rejected load promises to keep previous table; `initPromise` rejection handled similarly.

### 5.3 Customers workspace implementation notes

- Model on `ProductsComponent`: `@ViewChild('dt') dt!: Table`; `initialized$` BehaviorSubject; `uniqueID`; subscriptions to service
  observables; `ngOnDestroy` `dbSet.objEvents.offNS(uniqueID)` and unsubscribe.
- `p-table [dbset]="customers"` (`TableJriapDirective` sets `dt.value` and errors stream), `dataKey="CustomerId"`,
  scrollable height 480px, gridlines, selectionMode single, `(sortFunction)="customSort($event)" [customSort]="true"`, double-click
  edit. Note nested column data access in template: `customer.CustomerName.Name`, `customer.CustomerName.Contact.EmailAddress`,
  `customer.CustomerName.Contact.Phone`; guard optional values in template.
- Sorting state: keep `sortState` to restore indicator after dismissed discard confirmation (same `dt.sortField`/`sortOrder` trick as
  Products); paginator restore trick same as Products.
- Service subscription updates `changeCount`, `isSubmitting`, `isBusy`, `customersCount`, triggers `cdr.markForCheck`; bind dbSet
  errors/status/coll/loaded events? Service already handles count/change; component can subscribe observables and also mark check on
  `dbSet.addOnErrorsChanged`/`addOnStatusChanged` for row tooltips/status tags (mirror Products `bindDbSetEvents`).
- Load initial page after `await customerService.initPromise` (service initializes metadata + calc field); errors toast via service.
- Dialog host: `<app-customer-editor-dialog [(visible)]="dialogVisible" [item]="editItem" [mode]="dialogMode"
  (saved)="onDialogSaved($event)" (cancelled)="onDialogCancelled()">`.
- New/Edit: `newCustomer()` -> create dialog; edit requires `beginEdit()` (show warning toast if another item is being edited,
  same as Products); don't open dialog for deleted rows.
- Reset search on clear; search debounce `Subject<string>` `debounceTime(300)` `distinctUntilChanged`; disable search while
  `hasChanges || isSubmitting` (Products pattern). Search field change reloads page 0 (disabled on changes or prompt/guard).
- `onBeforeUnload` guard; Escape closes dialog via PrimeNG `p-dialog` default `closeOnEscape` -> `onHide` revert semantics.

### 5.4 Customer editor dialog implementation notes

- `CustomerEditorDialogComponent` inputs: `visible`, `item: Customer | null`, `mode: 'create' | 'edit'`; outputs:
  `visibleChange`, `saved: EventEmitter<Customer>`, `cancelled`.
- Form: `UntypedFormBuilder.group({ FirstName: [null], MiddleName: [null], LastName: [null], EmailAddress: [null], Phone: [null],
  CompanyName: [null], Title: [null], Suffix: [null], SalesPerson: [null], NameStyle: [false] })`. Use unique control names;
  `[datasource]="item"` on `<form>` and `bind="CustomerName.FirstName"`, `bind="CustomerName.MiddleName"`,
  `bind="CustomerName.LastName"`, `bind="CustomerName.Contact.EmailAddress"`, `bind="CustomerName.Contact.Phone"`,
  `bind="CompanyName"`, `bind="Title"`, `bind="Suffix"`, `bind="SalesPerson"`, `bind="NameStyle"` with `bindMode="TwoWay"`.
  `BindDirective` resolves dotted paths through generated complex property getters/setters; its `sourcePath` handles both
  `CustomerName.FirstName` and `CustomerName.Contact.Phone` (verify in dialog tests/P0 probe; if a direct nested binding issue
  appears, tests will catch it in `bind.directive` style fixture).
- Error map: `readErrors()` reads `service.dbSet.errors.getErrors(item)`; keys are full paths. Map optional legacy
  `'CustomerContact.Phone'` → `'CustomerName.Contact.Phone'` if present. Keys `*`/'' go to `itemError`; others to `errors` map.
  `fieldErrors(path)` returns messages. Mark inputs with `[class.p-invalid]`, `[attr.aria-invalid]`, `aria-describedby`; render
  `<small class="p-error">` messages.
- Live `CustomerName` preview: `get previewName(): string { return this.item ? (this.item.CustomerName.Name ?? '') : ''; }`, or a
  helper using `formatCustomerName(item)` fallback so it never throws even before calc field registration; show nested values
  from `item.CustomerName` getters (`FirstName`, `MiddleName`, `LastName`, `Contact.EmailAddress`, `Contact.Phone`) in a read-only
  card/section. Display `CustomerName.Name` from the defined calculated field (verify it updates live as inputs change via
  TwoWay bindings and Angular CD; call `cdr.markForCheck` on `dbSet.addOnErrorsChanged`/input events as needed).
- `save()`: mirror Product dialog: if `!item || handled` return; try `item._aspect.endEdit()`; if false readErrors + detectChanges +
  focus first invalid; else set handled, clear errors, emit `saved`, emit `visibleChange(false)`, markForCheck.
- `cancel()` / `onHide()` / `revert()`: same semantics as Product dialog: if not handled, if editing `cancelEdit()`, then if
  `mode === 'create' && !isDetached && isNew` `deleteItem()`, clear errors, emit `cancelled`; `onHide` reverts if not already
  handled; `onDialogVisibleChange(false)` emits `visibleChange(false)`.
- Dialog status tag and meta: `New`/`Edited`/`Deleted` labels/severity; `CustomerId`/`ModifiedDate` shown when edit; `CustomerName`
  preview section title mentions complex property (e.g. `Customer name (complex property)` and `Contact (nested)`), with small
  helper text listing bound paths.
- Ensure `NameStyle` boolean control uses `bind="NameStyle"` TwoWay; metadata Bool converts string/boolean via jriapp value utils;
  PrimeNG `p-inputSwitch` with `formControlName="NameStyle"`/`bind` works analogously to Product fields (if using `p-checkbox`,
  add `CheckboxModule` import to `app.module.ts`; `p-inputSwitch` is already imported).

### 5.5 Server validator fix (required)

- Edit `RIAppDemo.BLL/Validators/CustomerValidator.cs`: change `fieldName = "CustomerContact.Phone"` to
  `fieldName = "CustomerName.Contact.Phone"`. Keep existing `modifiedField` check on `"CustomerName.Contact.Phone"` and
  `Original.ModifiedDate > customer.ModifiedDate` check (verified no false positive with client payload). Optionally add a
  backend test if feasible, otherwise manual probe via `/api/demo/save/` with a phone starting `000` (expect `invalid` with
  `CustomerName.Contact.Phone`; also verify it rolls back all changes — save of invalid change set must not persist edits).
- Stop running backend before `dotnet build AngularTest.sln`, restart `dotnet run --project Application`; verify
  `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` still 42 pass / 1 skip.
- Note: `CustomerDM.Insert`/`Update`/`Delete` worked in probes without changes; only validator path is known broken. Keep
  probe data clean (delete any test customer; baseline 440 customers).

### 5.6 `CustomerName.Name` calculated field

- Define once in `CustomerService` after `DbContext.initialize` resolves:
  `this._dbSet.defineCustomerName_NameField(item => [item.CustomerName.FirstName, item.CustomerName.MiddleName, item.CustomerName.LastName].map(part => (part ?? '').trim()).filter(part => part.length > 0).join(' '));`
  (exported helper `formatCustomerName` in `customer.service.ts` or `logic/` for tests; fallback when `item` null).
- Metadata `dependentOn` wires dependents; computed getter runs on read. Use it in table Name column, dialog preview, and toasts.
  Do not send it in queries or rely on server rows having `CustomerName.Name`.
- Note `CustomerName.Name` metadata `fieldType=Calculated`; `defineCalculatedField` will throw if the field does not exist — it does
  in the runtime metadata; call only after initialize.

### 5.7 Optional items / decisions deferred to P0.3

- `includeNav` true vs false (AddressCount column/labels + subresults). Recommendation: true for list so AddressCount shows and
  subresults are available for optional P3 details.
- Search fields list (recommend 5 options above); search debounce 300 ms.
- `NameStyle` control (`p-inputSwitch` recommended, already imported) vs `p-checkbox` (requires module import).
- Optional P3 expandable row/address details and raw complex-property JSON inspector.

## 6. Acceptance criteria (v3)

1. `/db` tab shell shows a **Customers** tab linking to `/db/customers`; deep-link works, header title/subtitle shows count,
   and `/db` still defaults to `/db/products`; existing Products/tree/about routes still work.
2. `/db/customers` lists customers from `POST /api/demo/query/` (`Customer` / `ReadCustomer`) with columns for ID, computed
   `CustomerName.Name`, company, nested `CustomerName.Contact.EmailAddress`, nested `CustomerName.Contact.Phone`, address count
   (when includeNav enabled), style, status, and actions; computed Name is non-empty for seeded rows (e.g. row 294 shows a name).
3. Search by selected field (last name/first name/company/email/phone) narrows results server-side using nested paths, with
   clear action; sorting (including Name mapped to last/first) and pagination (25/50/100) work server-side; total count updates;
   no query ever sends `CustomerName.Name` to the server.
4. **New customer** opens a modal dialog with grouped `CustomerName` and nested `Contact` fields and all other editable fields;
   live complex-property preview shows the calculated `CustomerName.Name`; Save with empty required `FirstName`/`LastName` keeps
   the dialog open and shows field errors; valid Save adds an `Added` row with computed Name and info toast.
5. Submit (`Submit changes` → confirm) sends `POST /api/demo/save/` for `Customer` with nested `CustomerName` values; server
   generates `CustomerId`/`ModifiedDate`/`Rowguid`/password fields, the row/key remaps to the new ID, and success toast appears;
   the new customer survives a Refresh/reload with all nested values.
6. Editing an existing customer (button/double-click) pre-fills nested values; changes to First/Middle/Last/Email/Phone/Company/
   Title/Suffix/SalesPerson/NameStyle update locally (Edited tag) and persist after Submit; Cancel/Reject/Esc restores original
   values; server update returns modified date; verified by reloading from server.
7. Client validation: required `CustomerName.FirstName`/`CustomerName.LastName`, maxlength limits (e.g. 50 for names/email,
   25 phone) show errors under the exact nested path and block `endEdit`; server validation Phone starting `000` returns
   `invalid` with `fieldName = "CustomerName.Contact.Phone"`, shows error under Phone in dialog and in row tooltip after submit,
   keeps local changes, and shows error toast; valid phone saves.
8. Delete asks confirmation and marks row Deleted (new unsaved row discarded); Submit deletes server row and Refresh no longer
   shows it; Reject restores pending changes; unsaved-changes confirmation works for page/sort changes and beforeunload guard.
9. Dialog Cancel on new removes the row; Cancel on edit reverts nested fields; `NameStyle` boolean round-trips; CustomerId/ModifiedDate/
   Rowguid/PasswordHash/PasswordSalt are not editable and not displayed as editable fields.
10. Builds/tests pass: `ng build ClientApp` (dev + production), `ng test jriapp-lib` (341), `ng test ClientApp` (existing 21 +
    new Customer specs), `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`;
    Chrome DevTools MCP verification clean console (only pre-existing Inter font warnings), network `/api/demo/query/` and
    `/api/demo/save/`, and baseline database restored to **440 customers** after test cleanup.

## 7. Verification plan

- Commands from `ClientApp/`: `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`,
  `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`.
- Backend: `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; restart backend
  after validator change (`dotnet run --project Application`); `GET /api/demo/metadata` / dev proxy sanity.
- Manual via Chrome DevTools MCP against `http://127.0.0.1:4200/db/customers` (backend `:5001`, dev server `:4200`):
  tab/route/title; initial list snapshot count 440 and computed Name/nested Email/Phone; search each field + clear; sort Name/
  Company/Email/Phone/AddressCount/ID; paginate 25/50/100; New customer with First/Middle/Last/Email/Phone/Company/Title/Suffix/
  SalesPerson/NameStyle → Save (local) → verify preview/Name computed → Submit → serverKey/new ID → Refresh/reload persists →
  edit nested fields (name + contact) → Submit → reload persists → revert/reject scenarios; client validation empty First/Last,
  max lengths; server validation Phone `000-...` (dialog error under Phone, row error tooltip, toast, changes kept) then fix
  phone to valid and Submit; delete seeded/test customer or probe customer; ensure cleanup deletes any created test customers;
  beforeunload/page/sort unsaved guards; console messages; network requests; narrow viewport/responsive dialog; `/db/products`,
  `/tree`, `/about` still render; baseline count restored to 440.
- API sanity probes (optional, via proxy or curl-like tool): `ReadCustomer` with nested filter/sort and `includeNav=true`;
  `save` invalid phone check; cleanup test rows.

## 8. Open questions / decisions for the owner

1. **Service architecture** — separate `CustomerService` with its own `/api/demo` `DbContext` (recommended: isolates Products
   vs Customers change state and keeps `AdwService` focused) vs extending `AdwService` (one metadata load, shared submit/change
   tracking across tabs).
2. **Route/tab placement** — `/db/customers` tab inside the existing `/db` tab shell (recommended) vs a new top-level route/menu.
3. **`includeNav` / Address count** — load list with `includeNav: true` and show `AddressCount` (recommended: server already
   supports it and returns address subsets; extra payload is modest for paged list) vs `includeNav: false` and omit the column
   until optional P3; confirm performance acceptable.
4. **Search fields** — selectable search field with options Last name (`CustomerName.LastName`), First name (`CustomerName.FirstName`),
   Company (`CompanyName`), Email (`CustomerName.Contact.EmailAddress`), Phone (`CustomerName.Contact.Phone`) (recommended) vs
   single search on last name / company; must not search client-only `CustomerName.Name`.
5. **Computed full-name format** — `First Middle Last` trimmed (recommended) vs `Last, First Middle`; defined by
   `defineCustomerName_NameField` client-side; `NameStyle` does not alter the computed format unless explicitly requested.
6. **Default sort** — `CustomerName.LastName ASC` then `CustomerName.FirstName ASC` (recommended) vs `CustomerId ASC`.
7. **Server validator field path** — fix `CustomerValidator` to return `CustomerName.Contact.Phone` (recommended, required for
   proper nested error display) vs leaving legacy `CustomerContact.Phone` and remapping client-side only.
8. **Password fields** — hide `PasswordHash`/`PasswordSalt` from the editor and let `CustomerDM.Insert` generate them; do not expose
   them (recommended) vs making them editable/admin-only.
9. **`NameStyle` control / label** — `p-inputSwitch` (already imported) labeled `NameStyle` with hint (recommended) vs
   `p-checkbox` (adds `CheckboxModule` import) vs omit from form (keep existing value; not recommended for create where server
   default false).
10. **Optional showcase** — include grouped complex-property preview card in the dialog (recommended core, P2.6) and optionally
    expandable row/details or raw `CustomerName` JSON inspector in P3 (confirm whether to implement or drop).

## 9. Implementation notes (2026-12-26)

### Decisions (spec §8)

1. **Service architecture** — separate `CustomerService` with its own `/api/demo` `DbContext`; Products workspace untouched.
2. **Route/tab placement** — `/db/customers` under the `/db` tab shell with a `Customers` tab (`pi pi-users`).
3. **`includeNav` / Address count** — list loads with `includeNav: true`; Addresses column shows `AddressCount` and the
   details panel lists loaded `CustomerAddress`/`Address` rows when present.
4. **Search fields** — selectable dropdown with Last name, First name, Company, Email, Phone (nested paths); 300 ms debounce.
5. **Computed full-name format** — `First Middle Last` trimmed, defined by `CustomerService` via
   `defineCustomerName_NameField` (`formatCustomerName` helper).
6. **Default sort** — `CustomerName.LastName ASC`, then `CustomerName.FirstName ASC`; `Name` column maps to those two fields.
7. **Server validator field path** — fixed `CustomerValidator` to return `CustomerName.Contact.Phone`.
8. **Password fields** — hidden from the editor; `setNewCustomerDefaults` sets placeholder `PasswordHash`/`PasswordSalt` so
   client-side `endEdit` validation passes for new rows; `CustomerDM.Insert` replaces them with generated values.
9. **`NameStyle` control** — `p-inputSwitch` (existing `InputSwitchModule`), bound TwoWay through `BindDirective`.
10. **Optional showcase** — both P3.2 and P3.3 were implemented: a selected-customer details card shows the `CustomerName`
    breakdown (and loaded addresses), and the dialog preview has a collapsible live JSON/validation-path inspector.

### Additional implementation findings

- **Client `endEdit` requires hidden password fields on create.** A first manual test showed `PasswordHash`/`PasswordSalt`
  validation errors blocked Save on a new customer (non-nullable metadata fields). `CustomerService.newCustomer()` now
  applies placeholder values via `setNewCustomerDefaults`; the server generated real values on submit (verified).
- **Paging gotcha:** `DbSet._beforeLoad` resets `query.pageIndex = 0` whenever a new `DataQuery` instance is loaded. Creating
  a fresh query for every page therefore always requested page 0. `CustomerService` caches the query by criteria
  (sort/search/includeNav/pageSize) and reuses it for page changes/refresh, so page 2 requests `pageIndex: 1` and returns
  different rows (verified).
- `BindDirective` dotted paths work for `CustomerName.FirstName`, `CustomerName.Contact.EmailAddress`,
  `CustomerName.Contact.Phone` and `NameStyle` (live preview and persistence verified).
- Defensive client remap of legacy `CustomerContact.Phone` → `CustomerName.Contact.Phone` kept in dialog `readErrors`.

### Files changed

- `ClientApp/projects/client-app/src/services/customer.service.ts` — new `CustomerService` + helpers
  (`formatCustomerName`, `resolveCustomerSearchField`, `getCustomerSortCriteria`, `setNewCustomerDefaults`,
  `CUSTOMER_SEARCH_FIELDS`).
- `ClientApp/projects/client-app/src/app/db-sample/customers/customers.component.ts/.html/.scss` — Customers workspace,
  table with computed/nested columns, search/sort/paging, guards, details/address panel, CRUD flows.
- `ClientApp/projects/client-app/src/app/db-sample/customers/customer-editor-dialog/customer-editor-dialog.component.ts/.html/.scss` —
  nested `CustomerName`/`Contact` editor, live complex-property preview + JSON inspector, nested validation mapping.
- `ClientApp/projects/client-app/src/app/app-routing.module.ts`, `db-shell.component.ts`, `app.module.ts` — route/tab/declarations.
- `RIAppDemo.BLL/Validators/CustomerValidator.cs` — nested phone error field path fix.
- Tests: `services/customer.service.spec.ts` (5), `customer-editor-dialog.component.spec.ts` (7),
  `customers.component.spec.ts` (7); total app specs 40.
- `AGENTS.md` — Customers workspace and complex-property notes + updated app test count.

### Verification

- `ng build ClientApp` (dev 6.49 MB) — pass.
- `ng build ClientApp --configuration production` (1.79 MB) — pass.
- `ng test jriapp-lib --watch=false --browsers=ChromeHeadless` — 341 pass.
- `ng test ClientApp --watch=false --browsers=ChromeHeadless` — 40 pass.
- `dotnet build AngularTest.sln` — pass (existing 5 nullable warnings); `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`
  — 42 passed, 1 skipped.
- API probe: invalid Phone `000-...` save returns `invalid: [{ fieldName: "CustomerName.Contact.Phone", message: "Phone number must not start with 000!" }]`
  and rolls back; baseline 440 customers.
- Chrome DevTools MCP `/db/customers`: 440 rows with computed names + nested Email/Phone + AddressCount; New customer dialog
  client validation (required First/Last, focus first invalid), live preview and JSON inspector, create with NameStyle=true →
  Submit → server ID 743 + refreshed fields → Refresh/reload persists; edit nested FirstName + Phone → server validation error
  toast/row icon and Phone error in dialog (Save disabled until fixed) → valid Phone saves/persists; Cancel restores nested
  edits; search by nested Email (`kim2` → 1 customer Kim Abercrombie), sort Name desc, page 2 (`pageIndex: 1`, different rows);
  unsaved page guard (No keeps edit/page, Reject restores), Delete confirm → submit removes row; baseline restored to 440;
  `/db/products`, `/tree`, `/about` still render; console only pre-existing Inter font warnings.
