# UI v1 & Expando product save (2026-12-26, commit dd61734)

- Frontend shell: `AppComponent` renders a PrimeNG Menubar with `routerLink` items (Database `/db`, Tree `/tree`, About `/about`; active class `p-menuitem-link-active`) and sets `document.title` via `Title` from route `data.title`. Global layout lives in `styles.scss` (`.page-container`, `.page-header`, `.surface-card`).
- `/db` is `DbShellComponent` (`p-tabMenu`) with children `/db/products` (`ProductsComponent`), `/db/product-categories` and `/db/product-models` (`ReadOnlyEntityComponent`); `/db` redirects to `/db/products`.
- `ProductsComponent`: toolbar (New product, Refresh, Submit changes with pending count, Reject changes), `p-table[dbset]` via `TableJriapDirective` (sets initial `dt.value` on bind), status tags New/Edited/Deleted + error icon tooltip from `dbSet.errors.getErrors(item)`, 300ms debounced Name search (`query.where('Name','Contains',term)`), parent/child category filters via `AdwService.filter` DataViews (call `refreshSync()` before reading `.items` right after static data fill — otherwise empty), paging/sorting guard: when changes exist confirm and `reject()` before applying; dismissing restores paginator/sort indicator.
- `ProductEditorDialogComponent`: `p-dialog` + `ReactiveFormsModule` + `[datasource]`/`bind` directives; edit/create; Save calls `_aspect.endEdit()` (false keeps dialog open, field errors from `dbSet.errors.getErrors(item)`, live via `addOnErrorsChanged`); Cancel/Esc cancels edit and removes a new `Added` row (`cancelEdit()` then `deleteItem()` if still attached). PrimeNG `p-dropdown` `inputId` lands on a span, so use `ariaLabelledBy` instead of `<label for>`.
- `AdwService`: `changeCount$` from `dbSet._getInternal().getChanges().length`, `isSubmitting$`/`isBusy$`, error/success toasts via `MessageService` (`dbContext.addOnError`, `addOnSubmitError` with `args.isHandled = true`), `newProduct()` defaults `ListPrice = 0`, `StandardCost = 0`, `SellStartDate = 2000-01-01` (metadata range is 2000-01-01..2025-01-01, so "today" is invalid).
- Server fixes for the `Expando`-typed Product set: `PropHelper._GetValue(IDictionary<string,object>)` returns null for missing keys instead of throwing; `ServiceOperationsHelper.UpdateEntityFromRowInfo` calls `EnsureExpandoKeys` for Expando entities; `ProductDM.Insert` copies values skipping nulls for non-nullable value types (so EF generates ProductId/Rowguid) and `AfterExecuteChangeSet` writes generated ProductId/ModifiedDate/Rowguid back into the expando so the save response carries `serverKey` (client remaps `clkey_N` to the server key). Rebuild + restart the backend after touching `RIAPP.DataService`/`RIAppDemo.BLL`.
- Tests: `ng test jriapp-lib` 341 pass; `ng test ClientApp` 6 pass (`BindDirective` + 5 dialog specs). Chrome DevTools MCP used for manual verification of all flows.

## Client payload, keys and validation lifecycle (learned while fixing create/submit)

- Server metadata for Product has `isNeedOriginal: true` on fields, so the client `_getRowInfo()` sends every field:
  unchanged fields with flags 2 (`Setted`), changed fields with flags 3 (`Changed|Setted`). For `Added` rows the
  server's `ApplyValue` only writes `Changed` fields into the `Expando`, so unset fields have no dictionary key
  (root cause of the missing-key errors).
- Client new rows use temporary key `clkey_N` (`clientKey`). `DbSet._commitChanges` requires `row.serverKey` for
  `Added` rows, calls `_acceptChanges(row)` (applies fields flagged `Refreshed`), `_updateKeys(serverKey)` and
  `_remapItem(clientKey, serverKey)`. The server computes `serverKey` in
  `ServiceOperationsHelper.UpdateRowInfoAfterUpdates()` via `GetRowKeyAsString()` from the PK value in
  `rowInfo.values` (refreshed by `CheckValuesChanges` -> `IsEntityValueChanged`); `CommitChangesMiddleware` order is
  ExecuteChangeSet -> `AfterExecuteChangeSet` -> `AfterChangeSetExecuted` -> `UpdateRowInfoAfterUpdates`, so
  generated keys/values must be written back in `AfterExecuteChangeSet`.
- `ServiceOperationsHelper`/`IServiceOperationsHelper<TService>` is scoped per request
  (`ServiceConfigureEx.cs` -> `TryAddScoped`), so data-manager instance fields survive from `Insert`
  (ApplyChangesMiddleware) to `AfterExecuteChangeSet` (CommitChangesMiddleware).
- `ValidateChangesMiddleware` runs after `ApplyChangesMiddleware`; `ServiceOperations.ValidateEntity` calls
  `SerializeField` on every field before validation; `ProductValidator` reads `product["Weight"]` etc. through the
  dictionary indexer - hence `EnsureExpandoKeys`.
- EF Core `PropertyValues.SetValues(IDictionary)` copies all keys, assigning null to a non-nullable `int` key throws
  "The property 'Product.ProductId' contains null, but the property is marked as required" - `ProductDM.Insert`
  therefore copies keys explicitly, skipping nulls for non-nullable value types.
- Client validation: `EntityAspect._setFieldVal` validates on each write (`dbSet.errors.addError`, throws
  `ValidationError`; `Binding._write` catches it via `handleError`, so no console error) and raises
  `addOnErrorsChanged` -> dialog shows live field errors. `endEdit()` returns false while errors exist and
  revalidates all fields; `cancelEdit()` restores values and disposes a new item only if it was never `endEdit`-ed
  (`isEdited` is set only on successful `endEdit`), otherwise `deleteItem()` is needed to remove it
  (`Added` -> removed immediately, persisted -> status `Deleted`).
- Server validation errors surface as `SubmitError` -> `dbContext.addOnSubmitError` toast; per-row `invalid` entries
  populate `dbSet.errors` and appear in the row tooltip (e.g. "Name: Ugly name").
- Pagination: `AdwService.load(page,size)` builds a new `DataQuery` with filters/sort each time; avoid the
  `DbSet.pageIndex` setter (debounced reload via `_pageDebounce` 400 ms, and `DbSet._onPageChanging` calls
  `rejectChanges()`, dropping pending changes). Category filter uses
  `query.where('ProductCategoryId','Equals',[ids])` (multiple values = IN).
- PrimeNG 17 facts: `p-menubar` and `p-tabMenu` natively support `MenuItem.routerLink` + `routerLinkActive`
  (`p-menuitem-link-active`) - the old custom `item.route` template hack is unnecessary; `p-toolbar` groups use
  `pTemplate="start"/"end"`; `p-button` has no `badge` input in 17 (append count to label); `p-dropdown` `inputId`
  lands on a span so `<label for>` triggers an a11y warning - use `ariaLabelledBy`; `p-table` needs `dt.value` set
  explicitly if the collection is filled before the table is created.
- Console has pre-existing warnings from the PrimeNG lara theme: `Failed to decode downloaded font
  .../Inter-roman.var.woff2?v=3.19` + OTS parse error (missing font asset, harmless).
