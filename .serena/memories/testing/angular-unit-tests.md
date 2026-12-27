# Angular unit tests (verified 2026-12-27)

Workspace: `ClientApp/` (Angular 19.2, PrimeNG 19.1, Node 26.15.1, Chrome installed). Run single-shot headless from `ClientApp/`:

- `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` → 341 specs, ~10 s, all pass.
- `npx ng test ClientApp --watch=false --browsers=ChromeHeadless` → 101 specs, all pass: 44 existing (including 3 `BindDirective` specs), 34 dynamic (`DynamicService` 12, `DynamicRecordDialogComponent` 6, `DynamicSchemaDialogComponent` 4, `DynamicComponent` 12), 23 Customers master-detail (`CustomersComponent` 9, `CustomerService` 14).
- `npx ng build ClientApp` / `npx ng build ClientApp --configuration production` should exit 0; production may show the pre-existing bundle budget warning (initial ~2.06 MB vs 2.00 MB).
- `angular.json` references `projects/*/karma.conf.js`, which do not exist; the CLI falls back to its built-in defaults, so no karma.conf.js is needed.
- Spec order is Jasmine-random; tests must not depend on order or leak state.

## Hard-won gotchas

- `projects/jriapp-lib/src/test.ts` must `import 'zone.js'` itself: the library test target has no `polyfills` entry (the app gets zone.js from `polyfills.ts`). Without it the bundle fails with `ReferenceError: Zone is not defined` and 0 specs run.
- `Utils.queue.enque` (shared module-level `TaskQueue`) defers work through `setTimeout(0)`. HTTP requests and submits go through it, so after `load()` / `submitChanges()` a `tick()` is needed before `http.expectOne(...)`, otherwise: `Expected one matching request ... found none`.
- Any `fakeAsync` spec that ends with a queued task or debounce timer fails with `N timer(s) still in the queue`. Worse: the shared `TaskQueue` kept its timer latch set and stayed wedged for the rest of the run, silently breaking later specs (cascade). Fixed by draining timers (`tick()`/`flush()`) in specs and by `Utils.queue.reset()` in a global `afterEach` in `projects/jriapp-lib/src/test.ts` (commit 6fcf533). Keep that reset. If you add a spec that schedules debounced work (association notify 0 ms, DbSet `_pageDebounce` 400 ms, ChildDataView refresh, 300 ms sales-header debounce), end with `tick()`/`flush()` or dispose the owner.
- `HttpTestingController.match()` is destructive (removes matched requests from the open list); don't use it for inspection (use `expectOne`/`expectNone`, or read `(http as any).open`).
- `jriapp-lib` has no global configuration or debug diagnostics: `jriapp_config`, `Config`, `DebugLevel`, `IConfig`, `JRIAppConfig`, `DEBUG_LEVEL` and `DEBUG`/`Utils.debug` (`debug.ts`) were removed; debug call sites were stripped from binding/event helpers. Don't reintroduce global config or `window.jriapp_config`.
- Angular 19 defaults declarations to standalone: every component/directive declared in an NgModule needs explicit `standalone: false` (including test host components).
- App directives live in the app project: `BindDirective` and `DataSourceDirective` are standalone (import them in `imports`, or in `AppModule.imports`); `TableJriapDirective` remains NgModule-declared with `standalone: false`. `BindDirective` supports legacy `bind="Path"` and new `bind`/`bindPath` (plus explicit `[bind]="source"`); it creates its `Binding` synchronously in `ngOnInit` (no queue/flush needed for bindings). See `projects/client-app/src/directives/bind.directive.spec.ts`.
- App-level component specs can instantiate the component directly without TestBed: `new ProductEditorDialogComponent(new UntypedFormBuilder(), adwStub, cdrStub, elStub)` then drive `ngOnInit`/`ngOnChanges`/`save`/`cancel` (stub `adwService.dbSet.errors.getErrors` and `objEvents.offNS`); use `fakeAsync` + `tick()` when `save()` triggers the focus timeout. See `product-editor-dialog.component.spec.ts`. Customer/dynamic specs also cover service helpers, view caching, debounce coalescing, row expansion, stale responses, and schema mutations.
