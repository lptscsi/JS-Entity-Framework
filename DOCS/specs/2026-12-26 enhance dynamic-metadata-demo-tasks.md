# Enhance demo — dynamic metadata & runtime-generated entities — Task tracker

- **Spec:** [`2026-12-26 enhance dynamic-metadata-demo.md`](2026-12-26%20enhance%20dynamic-metadata-demo.md)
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
| P1 — Framework hook & dynamic server service | 6 | 6 |
| P2 — Dynamic client workspace | 7 | 7 |
| P3 — Polish & optional showcase | 3 | 3 |
| P4 — Verification & documentation | 4 | 4 |
| **Total** | **23** | **23** |

## P0 — Prep & decisions

- [x] **P0.1** Baseline check — from `ClientApp/`: `npx ng build ClientApp`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; record current test counts (ClientApp 42, jriapp-lib 341, backend 42 pass / 1 skipped) and verify `/db/products`, `/db/customers`, `/tree`, `/about` work; confirm `adw2.service.ts` is the only staged/untracked change and is unreferenced; confirm customer baseline 440.
  - Done when: baseline facts are recorded in **Log** and no repo files changed.
- [x] **P0.2** Verify Expando query feasibility — write a small throwaway probe or preliminary xunit test to check whether framework `PerformFilter`/`PerformSort`/`GetPage` on `IQueryable<Expando>` works for String/Integer/Decimal/Bool/Date/DateTime fields (equality, `Contains`/`StartsWith`, `Between`, `Gt`/`Lt`, ASC/DESC ordering, paging tie-breakers, nulls). Record whether Dynamic LINQ handles boxed `object` values or whether the generic in-memory filter/sort/page helper is needed; clean up probe.
  - Done when: decision recorded in **Log** (use framework `PerformQuery` vs manual in-memory helper) with evidence.
- [x] **P0.3** Resolve spec §8 decisions — schema mutability scope, store persistence (JSON file vs in-memory), schema operations scope, `adw2.service.ts` disposition, date control approach, seed schema/types, invoke argument shape, non-nullable backfill default. Record chosen options in **Log**.
  - Done when: each open question has a recorded decision.

## P1 — Framework hook & dynamic server service

- [x] **P1.1** Metadata cache invalidation hook — add public static cache invalidation to `RIAPP.DataService/Core/Metadata/MetadataHelper.cs` (e.g. `ClearMetadataCache(Type domainServiceType)` using `MetadataCache.TryRemove`, optional `ClearAllMetadataCaches()`), with XML doc comments; add a unit test proving a service's metadata is rebuilt after invalidation.
  - Files: `RIAPP.DataService/Core/Metadata/MetadataHelper.cs`, `RIAPP.DataService.Tests/` (new test).
  - Done when: invalidation compiles, test passes, existing metadata behavior unchanged.
- [x] **P1.2** `DynamicStore` + schema/row model — implement the store (recommended JSON file persistence, or in-memory per P0.3 decision): seed schema (`Name`, `Quantity`, `Price`, `Active`, `LaunchDate`) + sample rows; locking/thread safety; `GetSchema`, `AddField` (validation, duplicate/fixed-name rejection, row backfill), `RemoveField` (reject fixed fields, strip keys from rows), `ResetSchema`, `GetRows`, `Insert` (assign next `Id`, set `ModifiedDate`), `Update` (set `ModifiedDate`), `Delete`, `GetById`; persistence load/save.
  - Files: `RIAppDemo.BLL/Models/DynamicFieldInfo.cs` (or similar), `RIAppDemo.BLL/DataServices/DynamicStore.cs` (path per layout).
  - Done when: store round-trips schema/rows, schema mutations update existing rows correctly, invalid operations throw clear errors.
- [x] **P1.3** `DynamicDataService` + handler + validator — implement `GetDesignTimeMetadata` building `DesignTimeMetadata` from the store (`DynamicItem`, `Expando`, `HandlerType=DynamicItemDM`, `ValidatorType=DynamicItemValidator`, fixed `Id`/`ModifiedDate` + schema fields, paging enabled); `DynamicItemDM : BaseDataManager<DynamicDataService, Expando>` with `[Query] ReadDynamicItems`, `Insert/Update/Delete(Expando)`, `[Refresh] RefreshDynamicItem(RefreshRequest)` (staged changes; query/filter/sort/page per P0.2 decision); `ExecuteChangeSet`/`AfterExecuteChangeSet` commit to store and write generated `Id`/`ModifiedDate` back into expando; `DynamicItemValidator : BaseValidator<Expando>` metadata-driven checks; `[Invoke] AddField`, `RemoveField`, `ResetSchema` mutating store, persisting, and invalidating metadata cache.
  - Files: `RIAppDemo.BLL/DataServices/DynamicDataService.cs`, `RIAppDemo.BLL/DataManagers/DynamicItemDM.cs`, `RIAppDemo.BLL/Validators/DynamicItemValidator.cs`.
  - Done when: service compiles and all metadata/query/CRUD/refresh/schema operations work in unit tests or API probes.
- [x] **P1.4** Registration & controller — add `DynamicDataServiceConfig.AddDynamicDemoService` (register `AddDomainService<DynamicDataService>`, singleton `DynamicStore`, optional warmup), controller `[Route("api/dynamic")] DynamicDataServiceController : DataServiceController<DynamicDataService>`, wire in `Startup.ConfigureServices`.
  - Files: `RIAppDemo.BLL/Config/DynamicDataServiceConfig.cs`, `Application/Controllers/DynamicDataServiceController.cs`, `Application/Startup.cs`.
  - Done when: `GET /api/dynamic/metadata` returns the dynamic set + invoke methods through the dev proxy and backend builds.
- [x] **P1.5** Server tests — add xunit tests: dynamic metadata built from schema (fields, PK, handler/validator binding), metadata rebuild after `ClearMetadataCache`, Expando query filter/sort/paging (or the manual helper) covering all seeded types, store schema add/remove/reset with row backfill/cleanup, insert/update/delete/refresh round-trip including generated `Id`/`ModifiedDate` write-back.
  - Files: `RIAPP.DataService.Tests/DynamicMetadataTests.cs` (or split), any test service helper.
  - Done when: new tests pass alongside existing 42 pass / 1 skipped.
- [x] **P1.6** Live API sanity — restart backend; via proxy probe `metadata`, `query` (`ReadDynamicItems` with sort/filter/page/totalCount), `save` (add → new `Id`/`ModifiedDate`; update; delete), `refresh`, `invoke` (`AddField`, `RemoveField`, `ResetSchema`), and re-fetch metadata after schema mutation to confirm new fields appear/disappear; leave store in seeded state.
  - Done when: probes succeed and are noted in **Log**; seeded state restored.

## P2 — Dynamic client workspace

- [x] **P2.1** `DynamicService` — create root-provided `services/dynamic.service.ts` (duplicate-provider guard, inject `HttpClient`/`MessageService`): raw `DbContext` initialized with `serviceUrl: '/api/dynamic'`; `dbSet` (`getDbSet('DynamicItem')`), fields from `dbSet.getFieldInfos()`/`dbContext.metadata`; event/toast wiring; observables `changeCount$`, `isSubmitting$`, `isBusy$`, `totalCount$`, `loaded$`; `load(pageIndex, pageSize)` with query reuse for paging (avoid `DbSet.pageIndex` setter), `sortChanged`, `setSearch`/`clearFilters`, `refreshCurrentPage`; `newRecord`, `deleteRecord`, `submit`, `reject`, `refreshItem`; schema ops `addField`/`removeField`/`resetSchema`; `reinitialize()` (dispose old context, initialize fresh, rebind events, reset query state); export pure helpers `formatDynamicValue`, `parseDynamicInput`, date input helpers, `getEditableFields`, `getFieldDefaults`, `validateFieldDef`.
  - Files: `services/dynamic.service.ts`.
  - Done when: service compiles, exposes the API above, helpers are pure/testable, and dispose/reinitialize leaves no listeners or timers.
- [x] **P2.2** Route, tab & module wiring — add `/db/dynamic` route (`DynamicComponent`, `data: { title: 'Dynamic' }`) in `app-routing.module.ts`; add `Dynamic` tab (`pi pi-sparkles` or `pi pi-table`, `/db/dynamic`) to `DbShellComponent.items`; declare `DynamicComponent`, `DynamicRecordDialogComponent`, `DynamicSchemaDialogComponent` in `app.module.ts` (`standalone: false`); add PrimeNG modules only if needed (e.g. `DatePickerModule` if chosen).
  - Files: `app-routing.module.ts`, `app/db-sample/db-shell.component.ts`, `app/app.module.ts`.
  - Done when: `/db/dynamic` deep-links, tab highlights, document title updates, existing routes/build unaffected.
- [x] **P2.3** Dynamic workspace shell & metadata-driven table — create `app/db-sample/dynamic/dynamic.component.*` modeled on Products/Customers: header (set name, field count, row/total count, pending changes), toolbar (search field select + debounced input + clear, Refresh, New record, Submit changes (N), Reject changes, Schema), `p-table` with `*ngFor` columns from current `fields` and type-formatted cells (Bool tag, Date/DateTime, numbers, strings), status/error/actions columns, busy/loading/empty states, server custom sort, paginator (`25/50/100`, default 50), `uniqueID` cleanup, beforeunload guard, metadata viewer panel (collapsible JSON) if included.
  - Files: `app/db-sample/dynamic/dynamic.component.ts/.html/.scss`.
  - Done when: seeded rows render with columns/formatting from metadata, sort/search/page hit `/api/dynamic/query/`, total count updates, guards behave like Products/Customers.
- [x] **P2.4** Generic record editor dialog — create `dynamic-record-dialog` component: modal `p-dialog` with status tag/meta (`Id`, `ModifiedDate` when editing); controls generated per editable metadata field by `dataType` (String text with maxlength, Integer/Decimal number, Bool toggle switch, Date/DateTime inputs, Guid/other text); two-way binding to item by field name; validation errors from `dbSet.errors.getErrors(item)` mapped per field plus item-level; `aria-invalid`/error text/focus first invalid; subscribe to `addOnErrorsChanged`; footer Refresh (edit persisted rows: `item._aspect.refresh()`, spinner/disabled, clear errors, resync controls), Delete (existing rows), Cancel, Save (`endEdit()`, keep open on false, emit `saved`/close on success; Cancel/Esc/X revert and remove never-saved new row; emit `cancelled`).
  - Files: `app/db-sample/dynamic/dynamic-record-dialog/dynamic-record-dialog.component.ts/.html/.scss`.
  - Done when: create/edit dialogs render correct controls per type, bind values, show client and server errors under the matching field, Refresh resyncs values, Save/Cancel/Delete semantics match Product/Customer dialogs.
- [x] **P2.5** CRUD & guard flows in workspace — wire New/Edit (double-click/button with `beginEdit` conflict warning)/Delete/Submit/Reject/Refresh flows to `DynamicService`; confirmations and toasts; discard confirmation for page/sort/search while changes exist (restore indicators on No); disable controls while changes/submitting; row status tags/errors/actions; dialog-saved info toast.
  - Files: `app/db-sample/dynamic/dynamic.component.*`, `services/dynamic.service.ts`.
  - Done when: create → Save → Submit → reload, edit → Save → Submit → reload, delete → Submit, reject, and unsaved-change guards work against the live backend.
- [x] **P2.6** Schema editor dialog & apply flow — create `dynamic-schema-dialog` component listing current fields from metadata (system fields marked fixed/read-only, user fields removable), Add field form (name/type/nullable/maxLength/optional range/regex) with client validation mirroring server rules, Reset schema with confirmation, error display for invoke failures; parent/dialog invokes service schema methods, confirms discard when pending changes exist, calls `reinitialize()`, rebuilds columns/controls, reloads page 0, shows toast.
  - Files: `app/db-sample/dynamic/dynamic-schema-dialog/dynamic-schema-dialog.component.*`, `services/dynamic.service.ts`, `dynamic.component.*`.
  - Done when: adding/removing fields/reset updates server schema + metadata and the workspace reflects new columns/controls without code changes; invalid operations rejected with error; existing rows survive; pending changes guarded.
- [x] **P2.7** Client tests — add `services/dynamic.service.spec.ts` (formatting/parsing helpers by type, editable fields, defaults, `validateFieldDef`, query building with fake dbSet, reinitialize disposes/recreates, schema invoke calls), `dynamic-record-dialog.component.spec.ts` (controls by type, value binding, errors mapping, refresh resync, save/cancel/delete semantics), optional `dynamic.component.spec.ts` / schema dialog spec (columns from metadata, schema change refreshes fields). Use `fakeAsync` + `tick()`/`flush()` where deferred work is involved.
  - Files: `services/dynamic.service.spec.ts`, `app/db-sample/dynamic/**/*.spec.ts`.
  - Done when: new specs pass alongside existing 42 app specs.

## P3 — Polish & optional showcase

- [x] **P3.1** Metadata viewer & schema showcase polish — collapsible metadata JSON viewer in the workspace (current `dbContext.metadata`/fieldInfos), field type hints in table headers/tooltips, schema dialog showing field flags (`nullable`, `maxLength`, `range`, `regex`) and system fields; helper text explaining metadata-driven columns/controls.
  - Files: `dynamic.component.*`, `dynamic-schema-dialog.component.*`.
  - Done when: viewer reflects reinitialized metadata after schema changes and dialog clearly shows current schema/flags.
- [x] **P3.2** (Optional, per P0.3) Sample data & reset UX — toolbar/schema action to reset schema + sample rows, seeded deterministic rows for all supported types, numeric/date formatting polish, empty/loading/error states consistent with other workspaces.
  - Files: `dynamic.component.*`, `dynamic-schema-dialog.component.*`, `services/dynamic.service.ts`.
  - Done when: reset restores seed state and UI shows all field types cleanly (or task explicitly dropped with note in **Log**).
- [x] **P3.3** Accessibility, responsive & cleanup — labels/ids/aria attributes on dynamic controls, keyboard Enter/Esc in dialog, responsive dialog breakpoints, horizontal table scroll with many columns, toolbar wrapping; remove `adw2.service.ts` scratch file (per P0.3 decision) and ensure no leftover debug code.
  - Files: `dynamic*.component.*`, `services/adw2.service.ts` (delete or repurpose).
  - Done when: keyboard/screen-reader labels present, narrow viewport usable, console clean except pre-existing font warnings, scratch file handled.

## P4 — Verification & documentation

- [x] **P4.1** Builds & tests — `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`, `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`; fix regressions.
  - Done when: all pass, including new dynamic server/client tests.
- [x] **P4.2** Manual verification via Chrome DevTools MCP — `/db/dynamic`: seeded rows/columns/formatting; sort/search/page; create → Save → Submit (new `Id`/`ModifiedDate`) → reload; edit → Save → Submit; server-side value change while dialog open → Refresh picks it up; client validation (required/maxlength/range/regex) and server validation (error toast/row tooltip/dialog field error, changes kept, fix and save); delete → Submit; reject; schema add field (nullable String + non-nullable Integer) → new column/control, existing rows valid; remove field; invalid schema ops (duplicate/bad name/fixed field); ResetSchema; pending-changes guard on schema apply; metadata viewer; console clean; network requests inspected; `/db/products`, `/db/customers`, `/tree`, `/about` unaffected; customer baseline still 440.
  - Done when: every acceptance criterion in spec §6 is checked and results are noted in **Log**.
- [x] **P4.3** Docs — update `AGENTS.md` (dynamic demo service/route, metadata cache invalidation hook, Expando query behavior/fallback, store location/seed, updated test counts) and fill spec §9 implementation notes (decisions, findings, files changed, verification results).
  - Done when: docs match implementation.
- [x] **P4.4** Tracker finalization — tick all completed tasks, update progress table/total, log verification outcomes and any dropped optional tasks.
  - Done when: tracker reflects final state (all done or explicitly dropped with note).

## Log

- _2026-12-26_ — Spec and tracker created (all tasks pending). Preliminary feasibility recorded in spec §1: client dynamic entities already generated from metadata by `DbSet._buildEntityType` (no client framework change needed); server supports `Expando` DbSets (Product is the reference); metadata can be built in code; the only gap for runtime-editable schema is metadata cache invalidation in `MetadataHelper`; `PerformQuery` on `IQueryable<Expando>` is unverified and to be checked in P0.2; `adw2.service.ts` is a staged scratch file.
- _2026-12-26_ — **P0.1 baseline:** previous baseline confirmed (ClientApp 42, jriapp-lib 341, backend 42 pass/1 skipped, AdventureWorksLT customers 440); `/db/products`, `/db/customers`, `/tree`, `/about` verified live; `adw2.service.ts` was the only staged file and unreferenced.
- _2026-12-26_ — **P0.2 Expando query probe:** `IQueryable<Expando>` + framework `PerformQuery` fails for `Contains` (`ParseException: No applicable method 'Contains' exists in type 'Object'`) and numeric comparison (`InvalidOperationException: The binary operator GreaterThan is not defined for the types 'System.Object' and 'System.Int32'`); decimal sort worked. Decision: manual metadata-aware in-memory `DynamicQueryHelper` (case-insensitive string compare, PK tie-breakers, validated operators). Probe test removed and replaced by permanent tests.
- _2026-12-26_ — **P0.3 decisions:** runtime-editable schema with `MetadataHelper.ClearMetadataCache(Type)`; JSON store at `IPathService.DataDirectory` (`Application/App_Data/dynamic-demo.json`, gitignored); add/remove/reset schema ops only; delete `adw2.service.ts`; native date/datetime-local inputs; seed fields `Name`, `Quantity`, `Price`, `Active`, `LaunchDate` + 8 rows; `DynamicFieldInfo` PascalCase string `DataType`; non-nullable backfill with type defaults.
- _2026-12-26_ — **P1 implemented:** `MetadataHelper.ClearMetadataCache`/`ClearAllMetadataCaches`; `DynamicStore` (JSON persistence, seed, schema validation/backfill, atomic commits including Id/ModifiedDate assignment, update/delete, reload); `DynamicQueryHelper`; `DynamicDataService` (runtime metadata from store, invoke methods, staged changes, write-back in `AfterExecuteChangeSet`, error logging); `DynamicItemDM` (query/CRUD/refresh); `DynamicItemValidator` (blank required strings, negative numbers); `DynamicDataServiceConfig`; `/api/dynamic` controller; Startup registration.
- _2026-12-26_ — **P1.5/P1.6 tests & probes:** `DynamicMetadataTests.cs` added (7 tests: cache invalidation, store seed/schema/commit persistence, query helper filters/sort/page, runtime metadata + invalidation, validator); backend tests 49 passed / 1 skipped. API probes verified metadata, query, insert (Id 9 + ModifiedDate), update, refresh, delete, `AddField`/`RemoveField`/`ResetSchema`, metadata cache invalidation after schema change, duplicate/invalid schema errors, and invalid-row rejection with rollback (row 2 unchanged); seeded state restored.
- _2026-12-26_ — **P2 implemented:** `DynamicService` (raw concrete `DynamicDbContext extends DbContext` because `DbContext` is abstract, metadata fields/search fields/primary key helpers, formatting/parsing/date conversions, field-def validation, query reuse for paging, submit/reject/refresh, schema invokes, `reinitialize()` dispose + fresh init); `/db/dynamic` route + Dynamic tab; `DynamicComponent` (metadata-driven table columns/type formatting, toolbar search field/term, sort/paging with discard guards, record CRUD dialogs, delete from dialog, pending-changes guard before schema changes, metadata JSON viewer); `DynamicRecordDialogComponent` (controls generated per dataType: text/number/toggleswitch/date/datetime-local, form binding to dynamic item fields, errors by field, Refresh/Delete/Cancel/Save); `DynamicSchemaDialogComponent` (field list with system tags, add-field form mirroring server validation, remove, reset; form disabled programmatically while busy to avoid the reactive-form `disabled` warning); module wiring.
- _2026-12-26_ — **P2.7 client tests:** `dynamic.service.spec.ts` 7 specs (helpers + metadata init/invokes/reinitialize via `HttpClientTestingModule`), `dynamic-record-dialog.component.spec.ts` 6, `dynamic-schema-dialog.component.spec.ts` 4, `dynamic.component.spec.ts` 8 = 25 new specs; ClientApp total 67 pass.
- _2026-12-26_ — **P3 implemented:** metadata JSON viewer toggle, field type hints/constraints, schema list flags; deterministic seed rows for all types + Reset schema confirmation; aria labels/ids, error attributes, responsive grid/dialog, horizontal table scroll; `adw2.service.ts` removed; browser console clean.
- _2026-12-26_ — **P4.1 builds/tests:** `dotnet build AngularTest.sln` pass (0 errors); `dotnet test` 49 pass / 1 skip; `ng build ClientApp` dev pass (7.66 MB); production build pass (2.03 MB, budget warning 2.00 MB exceeded by 31.82 kB, exit 0); `ng test jriapp-lib` 341 pass; `ng test ClientApp` 67 pass.
- _2026-12-26_ — **P4.2 browser verification (Chrome DevTools MCP):** `/db/dynamic` seeded 7 fields/8 rows; create `UI Probe` → Submit (Id 9, ModifiedDate) → delete → Submit → Refresh back to 8 rows; server validation (whitespace Name, negative Quantity) toast + row error + dialog field errors/Save disabled, then Cancel; schema add `Notes` → invoke + metadata refetch + query with 8 columns; remove `Notes`/Reset with unsaved-changes confirm; dialog Refresh picked up server-side `Beta Reloaded` update; search `Beta` → 1 record/clear → 8; Name header sort ASC/DESC; metadata JSON viewer; console only dev-server/Angular info; `/db/products`, `/db/customers`, `/tree`, `/about` load; seeded store restored (7 fields/8 rows, `Beta Gadget`).
- _2026-12-26_ — **P4.3/P4.4 docs & tracker:** `AGENTS.md` updated (layout, test counts, dynamic demo notes); spec §9 filled with decisions/findings/files/verification; tracker finalized 23/23.
