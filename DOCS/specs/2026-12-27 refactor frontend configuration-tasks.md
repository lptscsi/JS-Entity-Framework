# Remove `jriapp_config` global — drop unused debug configuration (with optional frontend modernization) - Task tracker

- **Spec:** [`2026-12-27 refactor frontend configuration.md`](2026-12-27%20refactor%20frontend%20configuration.md)
- **Status:** Core completed (2026-12-27); optional follow-ups deferred/dropped
- **Progress:** **8 / 8 core tasks done** · **0 / 9 optional tasks done** (P3–P4 deferred, P5.1 dropped — not approved in §8; 17 total)

## How to use

- Complete **P0–P2 (core)** to remove `jriapp_config` and unused debug configuration safely; P3–P5 are optional
  follow-ups and should only be started if approved in spec §8.
- Check a box (`- [x]`) only when the task meets its "Done when" criterion.
- Update the **Progress** line and the phase table when tasks complete.
- Keep task IDs stable; add notes/decisions under **Log** at the bottom.
- Work top-to-bottom within a phase; phases are ordered (P0 → P5).

## Progress summary

| Phase | Tasks | Done |
|---|---|---|
| P0 — Prep & decisions | 1 | 1 |
| P1 — Core: library & app cleanup | 3 | 3 |
| P2 — Core: verification & documentation | 4 | 4 |
| **Core total** | **8** | **8** |
| P3 — Optional: Day.js & API config | 2 | 0 |
| P4 — Optional: errors, guard, Angular | 6 | 0 |
| P5 — Optional tooling | 1 | 0 |
| **Optional total** | **9** | **0** |
| **Grand total** | **17** | **8** |

Optional P3–P4 follow-ups were not approved in §8 and are deferred; P5.1 tooling is dropped. No core acceptance
criterion depends on them.

## P0 — Prep & decisions (core)

- [x] **P0.1** Baseline & scope audit — record current baselines from `ClientApp/`: app **99** specs, library
  **341** specs, backend **52 passed / 1 skipped** (`PostgresTests`), production build **2.06 MB** initial bundle vs
  2.00 MB warning. Audit repo and confirm: `Config`/`IConfig`/`JRIAppConfig` have no consumers; `DebugLevel` is only
  imported by `DEBUG` (`debug.ts`); `DEBUG_LEVEL` is only used by `int.ts`/`debug.ts`; `DEBUG` call sites are
  `binding.ts`, `eventhelper.ts`, `Utils.debug`; `bust` is unused; current effective `debugLevel` is `0`
  (`DEBUG_LEVEL.NONE`); `jriapp_config` occurrences are limited to `int.ts`, `main.ts`, `index.html`, both `.d.ts`
  and `.serena` memory. Record optional baseline context (Day.js UMD scripts vs test `scripts: []`, 16
  `standalone: false` declarations, hardcoded `/api/...` URLs, per-service error toasts, no interceptors/
  `ErrorHandler`/`CanDeactivate`, builder/RxJS 6.6). Confirm chosen simplified approach: remove all legacy config
  types/exports, delete `DEBUG`/`debug.ts`/`Utils.debug` and debug call sites, no replacement config API/env
  setting; record §8.1–§8.8 decisions/optional status.
  - Done when: findings and decisions are recorded in **Log**; no source files changed.

## P1 — Core: library & app cleanup (required)

- [x] **P1.1** Library cleanup & `DEBUG` removal — edit
  `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/int.ts` to remove `import { DEBUG_LEVEL }`,
  `JRIAppConfig`, `declare const jriapp_config`, `IConfig`, `Config`, `DebugLevel` (leave remaining shared types
  intact). Remove unused `DEBUG_LEVEL` const enum from `consts.ts`. Delete `utils/debug.ts` and `debug.spec.ts`;
  remove `DEBUG` import/`Utils.debug` from `utils.ts`; remove debug-only `fn_reportUnResolved`/branches from
  `utils/binding/binding.ts` (keep traversal `if (!last) obj = getProp(obj, prop);`); remove `DEBUG` import/call
  from `utils/eventhelper.ts`. Remove `var jriapp_config` from `jriapp-lib/src/lib/typings.d.ts`.
  - Files: `int.ts`, `consts.ts`, `utils/debug.ts` (deleted), `utils/debug.spec.ts` (deleted), `utils/utils.ts`,
    `utils/binding/binding.ts`, `utils/eventhelper.ts`, `lib/typings.d.ts`.
  - Done when: library has no `jriapp_config`, `Config`, `DebugLevel`, `IConfig`, `JRIAppConfig`, `DEBUG_LEVEL` or
    `DEBUG`/`Utils.debug` references; `ng build jriapp-lib` succeeds; existing library specs (341) pass.
- [x] **P1.2** App cleanup — delete the inline `<script>` block defining `var jriapp_config = { debugLevel: 0,
  bust: '1.03' };` from `client-app/src/index.html`; remove `window.jriapp_config = {};` from
  `client-app/src/main.ts` (leave Day.js/bootstrap code unchanged); remove `var jriapp_config` from
  `client-app/src/global.d.ts`. Do not add environment/startup config or any replacement global.
  - Files: `client-app/src/index.html`, `main.ts`, `global.d.ts`.
  - Done when: repo search finds no `jriapp_config`/`bust`; dev build compiles/boots.
- [x] **P1.3** Core build/test checkpoint — run `cd ClientApp; npx ng build jriapp-lib` first (library changed), then
  `npx ng build ClientApp`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`,
  `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; search repo for `jriapp_config`, `bust`,
  `DEBUG_LEVEL`, `Config`, `DebugLevel`, `IConfig`/`JRIAppConfig`; fix any regressions.
  - Done when: builds/tests pass (app 99, library 341) and new baselines are recorded in **Log**.

## P2 — Core: verification & documentation (required)

- [x] **P2.1** Full builds & tests — from `ClientApp/`: `npx ng build jriapp-lib`, `npx ng build ClientApp`,
  `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false
  --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; from repo root:
  `dotnet build AngularTest.sln` (stop/restart backend if locking DLLs) and
  `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` (expect 52 passed / 1 skipped); fix
  regressions.
  - Done when: all pass; final counts and production bundle/warning status recorded in **Log**.
- [x] **P2.2** Chrome DevTools MCP verification — with backend (`https://localhost:5001`) and frontend
  (`http://127.0.0.1:4200`) running, verify `/db` -> `/db/products` (294 products, open/cancel Edit product dialog),
  `/db/customers` (440 customers, search customer 466, select, expand `SO71946` detail), `/db/dynamic` (8 parents,
  expand Alpha Widget -> 2 details/calculated totals), read-only category/model tabs, `/tree` (10 root folders),
  `/about`, unknown route -> not found; API requests `200`, console clean. Evaluate
  `typeof (window as any).jriapp_config === 'undefined'` and confirm `DEBUG`/`Utils.debug` are absent and pages
  load without console errors. Restore
  seeded dynamic state (8 parents / 10 details; delete `Application/App_Data/dynamic-demo.json` or Reset schema if
  mutated) and clean up UI probes.
  - Done when: every core acceptance criterion in spec §6.1 is checked and results noted in **Log**.
- [x] **P2.3** Documentation — update `AGENTS.md` (remove `jriapp_config`/debug-config description; note global and
  `DEBUG` removal and test counts), `DOCS/user-guide.md` (remove global config/debug references; updated counts),
  `.serena/memories/testing/angular-unit-tests.md` (remove host-provided `jriapp_config` global note; document
  `DEBUG` removal), and fill spec §9.1 decisions, §9.2 files changed, §9.3 findings, §9.4 verification results.
  - Done when: docs match implementation and no current docs describe the removed global/debug configuration.
- [x] **P2.4** Tracker finalization — tick completed core tasks, update progress line/phase table/totals, record
  verification outcomes and the status of optional P3–P5 (scheduled/deferred/dropped) in **Log**.
  - Done when: tracker reflects final state (core all done; optional tasks pending, done, or explicitly dropped).

## P3 — Optional: globals & API config (only if approved in §8)

- [ ] **P3.1** (Optional) Day.js module import migration — add `dayjs` npm dependency to `ClientApp/package.json`
  (and `jriapp-lib/package.json` compatible declaration) + lockfile; import `dayjs` and `customParseFormat` in
  `jriapp-lib/src/lib/jriapp_shared/utils/dates.ts` and call `dayjs.extend(customParseFormat)`; remove Day.js UMD
  `scripts` from `angular.json`, `dayjs.extend(...)` from `main.ts`, global `dayjs`/`dayjs_plugin_customParseFormat`
  declarations from both `.d.ts` files, and delete duplicate vendored dayjs files if unused; rebuild library and
  verify date parsing/formatting behavior and app/library tests.
  - Files: `ClientApp/package.json` (+ lockfile), `projects/jriapp-lib/package.json`, `dates.ts`, `angular.json`,
    `main.ts`, `global.d.ts`, `typings.d.ts`, vendored dayjs files.
  - Done when: no global Day.js/script loading remains; behavior/tests pass; build sizes/counts recorded.
- [ ] **P3.2** (Optional) `APP_CONFIG` & API base URLs — add `AppConfig { apiBaseUrl }` + `APP_CONFIG`
  `InjectionToken` defaulting from environment (`apiBaseUrl: '/api'`), startup provider; refactor `AdwService`,
  `CustomerService`, `DynamicService`, `FolderService` to derive `/api/demo|dynamic|folders` from it; update
  constructors/tests/fixtures preserving default paths; add config/URL derivation specs.
  - Files: `app-config.ts` (new), `environments/*`, services `adw/customer/dynamic/folder.service.ts` (+ specs).
  - Done when: all service URLs config-driven, existing paths unchanged by default, new/existing specs pass.

## P4 — Optional: errors, guard, Angular modernization (only if approved in §8)

- [ ] **P4.1** (Optional) HTTP interceptor & shared error helper — add `services/api-error.service.ts`
  (`getErrorMessage`, single-toast `notifyError`) and `interceptors/api.interceptor.ts` functional
  `HttpInterceptorFn` (pass-through responses/errors, optional activity/log normalization); register
  `provideHttpClient(withInterceptors([apiInterceptor]))`; refactor service error handlers to use shared helper so
  each failure yields one toast; add specs with `provideHttpClientTesting()`/`HttpTestingController`.
  - Files: `services/api-error.service.ts`, `interceptors/api.interceptor.ts` (new), providers, services, specs.
  - Done when: interceptor active, response shapes unchanged, one-toast behavior tested, existing success/loading
    flows preserved.
- [ ] **P4.2** (Optional) Global `ErrorHandler` — add `services/global-error-handler.ts` implementing
  `ErrorHandler` (log/report uncaught non-HTTP failures without duplicating handled API error toasts); register
  `{ provide: ErrorHandler, useClass: GlobalErrorHandler }`; add spec and verify handled API errors still produce
  one toast.
  - Files: `services/global-error-handler.ts` (new), providers, spec.
  - Done when: uncaught errors handled per decision; normal tests pass.
- [ ] **P4.3** (Optional) Unsaved-changes route guard — add `PendingChangesAware { readonly hasChanges: boolean }`
  and `PendingChangesGuard` (`CanDeactivate`; clean -> `true`; dirty -> PrimeNG `ConfirmationService.confirm`
  wrapped as Observable/Promise, accept `true` / dismiss `false`); attach `canDeactivate` to editable child routes
  (`products`, `customers`, `dynamic`); verify existing `hasChanges` getters satisfy it; add specs for
  clean/accept/dismiss/route config and confirm read-only routes unaffected.
  - Files: `guards/pending-changes.guard.ts` (new), routes, specs.
  - Done when: dirty tab/menu/back navigation prompts with accept/dismiss behavior; clean/read-only navigates
    immediately; tests pass.
- [ ] **P4.4** (Optional) Standalone bootstrap — create `app.config.ts` (`ApplicationConfig` providers:
  `provideZoneChangeDetection({ eventCoalescing: true })`, `provideRouter(routes)`, `provideHttpClient(...)`,
  `provideAnimationsAsync()`, `providePrimeNG(...)`, services/config/initializer/error handler); move routes to
  `app.routes.ts` preserving paths/redirects/titles/data/guards/404 order; replace `main.ts`
  `platformBrowserDynamic().bootstrapModule(AppModule)` with `bootstrapApplication(AppComponent, appConfig)`;
  remove `AppModule`/`AppRoutingModule` once unreferenced.
  - Files: `app.config.ts`, `app.routes.ts` (new), `app-theme.ts` if extracted, `main.ts`, module/routing files.
  - Done when: standalone app boots and all routes/titles/404/theme/animations work in dev build.
- [ ] **P4.5** (Optional) Standalone components/directives & specs — remove `standalone: false` from all 16 app
  components/directives; add explicit `imports` per component/directive (Common/Router/Forms/needed PrimeNG
  modules + directives `BindDirective`/`DataSourceDirective`/`TableJriapDirective`); remove `AppModule`
  declarations; update all specs to import standalone components/directives/modules/providers in
  `TestBed.configureTestingModule`.
  - Files: all `client-app/src/app/**/*.component.ts`, `directives/*.ts` (+ specs), remove `app.module.ts`.
  - Done when: no `standalone: false` in app source (except any intentional spec-host exception); full app specs
    pass.
- [ ] **P4.6** (Optional) Lazy routes, builder/RxJS & bundle — lazy-load routes with `loadComponent` (preserve
  data/guards/order and `ReadOnlyEntityComponent` entity data); migrate builder from
  `@angular-devkit/build-angular:browser` to `@angular-devkit/build-angular:application` only if §8.7 approves
  (adapt `browser`/output path/assets/styles/budgets/dev-server/proxy; validate `npm start`, dev/prod builds,
  static hosting) else keep builder; upgrade `rxjs` to `~7.8.x` only if §8.7 approves, update lockfile and fix
  regressions; record production bundle size vs 2.00 MB warning and decide budgets.
  - Files: `app.routes.ts`, `angular.json`, `package.json` (+ lockfile), affected imports/specs.
  - Done when: lazy routes load cleanly; builder/RxJS decisions implemented or explicitly deferred; builds/tests
    pass; bundle size recorded.

## P5 — Optional tooling (only if approved in §8)

- [ ] **P5.1** (Optional) Tooling follow-up — if approved in §8.8, add ESLint config/`ng lint` target, GitHub
  Actions CI workflow (backend build/test, library build/tests, app tests, production build), and Playwright/e2e
  smoke tests for critical routes/flows; verify commands locally. If not approved, explicitly mark dropped in
  **Log**.
  - Files: only those required by approved tooling (eslint config, `.github/workflows/*.yml`, e2e project).
  - Done when: approved tooling implemented with passing local commands, or explicitly marked dropped in **Log**.

## Log

- _2026-12-27_ — Spec and task tracker created and simplified: **core (P0–P2, 8 tasks)** removes
  `jriapp_config`/`bust` and the unused debug configuration (`JRIAppConfig`, `IConfig`, `Config`, `DebugLevel`,
  `DEBUG_LEVEL`), deletes `DEBUG`/`debug.ts`/`Utils.debug` and debug call sites, and adds no replacement config API
  or environment setting. **Optional follow-ups (P3–P5, 9 tasks)** cover Day.js, `APP_CONFIG`, HTTP errors/guard,
  standalone/lazy/bootstrap, builder/RxJS and tooling. Confirmed safe because `Config`/`IConfig`/`JRIAppConfig`
  have no consumers, `DebugLevel` is only used by `DEBUG`, `DEBUG_LEVEL` only by config/debug code, `bust` is
  unused, and current effective `debugLevel` is `0` (`DEBUG_LEVEL.NONE`). Baselines: app 99 / library 341 /
  backend 52 pass + 1 skip; production build 2.06 MB vs 2 MB warning; no source changes yet.
- _2026-12-27_ — **P0 completed.** Baseline/audit confirmed: `jriapp_config` only in `int.ts`/`main.ts`/`index.html`/
  both `.d.ts`/`.serena` note; `Config`/`IConfig`/`JRIAppConfig` no consumers; `DebugLevel` only `debug.ts`;
  `DEBUG_LEVEL` only `int.ts`/`debug.ts`; `DEBUG` call sites `binding.ts`, `eventhelper.ts`, `Utils.debug`; `bust`
  unused; effective debug level `0`. Decisions recorded in spec §9.1: remove all legacy config exports/types +
  `DEBUG_LEVEL` and delete `DEBUG`/`debug.ts`/`Utils.debug` + debug call sites, no replacement config API; optional
  P3–P4 deferred, P5.1 dropped.
- _2026-12-27_ — **P1/P2 core completed.** Removed config block/global/types from `int.ts`, removed
  `DEBUG_LEVEL` from `consts.ts`, deleted `debug.ts`/`debug.spec.ts` and `Utils.debug`, removed `DEBUG` call/dead
  branches from `binding.ts`/`eventhelper.ts`, removed `typings.d.ts`/`global.d.ts` declarations, deleted inline
  `index.html` script (`bust`) and `main.ts` `window.jriapp_config` assignment. No environment/service/backend/
  generated changes. Verification: `ng build jriapp-lib` exit 0; dev + production app builds exit 0 (2.06 MB vs
  2.00 MB warning); `ng test jriapp-lib` **341 SUCCESS**; `ng test ClientApp` **99 SUCCESS**; `dotnet build` **0
  errors**; `dotnet test` **52 passed / 1 skipped**. Chrome DevTools MCP verified `/db/products` (294, edit dialog
  open/cancel), `/db/customers` (440, customer 466 Janeth Esteves -> `SO71946` detail expanded), `/db/dynamic` (8
  parents, Alpha Widget 2 details), read-only categories (41)/models (128), `/tree` (10 roots), `/about`, unknown
  route; API `200`, console clean, `typeof window.jriapp_config === "undefined"`; seeded dynamic state untouched
  (8 parents / 10 details). Docs (`AGENTS.md`, `DOCS/user-guide.md`, `.serena` memory) and spec §9 updated.
  Optional P3–P4 deferred and P5.1 dropped per §8; tracker finalized **8/8 core done**.
