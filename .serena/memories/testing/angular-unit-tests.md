# Angular unit tests (verified 2026-12-26)

Workspace: `ClientApp/` (Angular 17.3, Node 26, Chrome installed). Run single-shot headless:

- `cd ClientApp && npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` → 341 specs, ~10 s, all pass.
- `cd ClientApp && npx ng test ClientApp --watch=false --browsers=ChromeHeadless` → 6 specs (`BindDirective` + 5 `ProductEditorDialogComponent`), all pass.
- `angular.json` references `projects/*/karma.conf.js`, which do not exist; the CLI falls back to its built-in defaults, so no karma.conf.js is needed.
- Spec order is Jasmine-random; tests must not depend on order or leak state.

## Hard-won gotchas

- `projects/jriapp-lib/src/test.ts` must `import 'zone.js'` itself: the library test target has no `polyfills` entry (the app gets zone.js from `polyfills.ts`). Without it the bundle fails with `ReferenceError: Zone is not defined` and 0 specs run.
- `Utils.queue.enque` (shared module-level `TaskQueue`) defers work through `setTimeout(0)`. HTTP requests and submits go through it, so after `load()` / `submitChanges()` a `tick()` is needed before `http.expectOne(...)`, otherwise: `Expected one matching request ... found none`.
- Any `fakeAsync` spec that ends with a queued task or debounce timer fails with `N timer(s) still in the queue`. Worse: the shared `TaskQueue` kept its timer latch set and stayed wedged for the rest of the run, silently breaking ~80 later specs (cascade). Fixed by draining timers (`tick()`/`flush()`) in `dbset.spec.ts` / `dataview.spec.ts`, and by `Utils.queue.reset()` in a global `afterEach` in `projects/jriapp-lib/src/test.ts` (commit 6fcf533). Keep that reset. If you add a spec that schedules debounced work (association notify 0 ms, DbSet `_pageDebounce` 400 ms, ChildDataView refresh), end with a `tick()` or dispose the owner.
- `HttpTestingController.match()` in Angular 17.3 is destructive: it removes matched requests from the open list. Don't use it for inspection (use `expectOne`/`expectNone`, or read `(http as any).open`).
- `jriapp_config` is a host-provided global (defined in the app's `index.html`). `jriapp_shared/int.ts` now guards it with `typeof jriapp_config !== "undefined"` so the library loads without a host; don't reintroduce an unguarded read.
- App directives (`BindDirective`, `DataSourceDirective`) are non-standalone and live in the app project; test them via an NgModule-declared host component (see `projects/client-app/src/directives/bind.directive.spec.ts`). `[bind]` is a *path string*; the source object comes from an ancestor `[datasource]` element (required `@Inject(DATASOURCE)`), and `BindDirective` creates its `Binding` through the queue (needs `flush()`).
- App-level component specs can instantiate the component directly without TestBed: `new ProductEditorDialogComponent(new UntypedFormBuilder(), adwStub, cdrStub, elStub)` then drive `ngOnInit`/`ngOnChanges`/`save`/`cancel` (stub `adwService.dbSet.errors.getErrors` and `objEvents.offNS`); use `fakeAsync` + `tick()` when `save()` triggers the focus timeout. See `product-editor-dialog.component.spec.ts`.
