# Remove `jriapp_config` global — drop unused debug configuration (with optional frontend modernization)

| | |
|---|---|
| **Date** | 2026-12-27 |
| **Status** | Implemented core (2026-12-27); optional follow-ups deferred/dropped |
| **Area** | **Core (required):** `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/*` (`int.ts`, `consts.ts`, `utils/utils.ts`, `utils/debug.ts` removed, `utils/binding/binding.ts`, `utils/eventhelper.ts`, `typings.d.ts`), `ClientApp/projects/client-app/src/{main.ts,index.html,global.d.ts}`; docs `AGENTS.md`, `DOCS/user-guide.md`, `.serena/memories/testing/angular-unit-tests.md`. **Optional follow-ups:** Day.js module import, `APP_CONFIG`/API URLs, HTTP error handling, unsaved-changes guard, standalone/lazy Angular bootstrap, builder/RxJS, tooling |
| **Task tracker** | [`2026-12-27 refactor frontend configuration-tasks.md`](2026-12-27%20refactor%20frontend%20configuration-tasks.md) |
| **Builds on** | `fa3841f` (provideHttpClient migration), `a1de2ce` (user guide), `5160d9c` (dynamic detail subgrid), `f2ce3d9` (Customer `ProductName`) |

## 1. Context (as of 2026-12-27, after `fa3841f`)

### 1.1 Current `jriapp_config` global (core problem)

- `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/int.ts` declares a global
  `declare const jriapp_config: JRIAppConfig` (local type `{ debugLevel?: number }`), a duplicate exported
  `IConfig` interface, and two module-load snapshots:
  - `export const Config: IConfig = typeof jriapp_config !== "undefined" ? jriapp_config : {};`
  - `export let DebugLevel = (!Config.debugLevel) ? DEBUG_LEVEL.NONE : Config.debugLevel;`
- `ClientApp/projects/client-app/src/index.html` defines an inline script
  `var jriapp_config = { debugLevel: 0, bust: '1.03' };`; `main.ts` then executes
  `window.jriapp_config = {};` after module imports. The two definitions conflict, `bust` is never read anywhere,
  and `Config` captures the global only at module-evaluation time (later changes have no effect).
- `var jriapp_config` is declared globally twice: `client-app/src/global.d.ts` and
  `jriapp-lib/src/lib/typings.d.ts`.
- `Config`/`IConfig`/`JRIAppConfig` have no consumers in the repository. `DebugLevel` is imported only by
  `DEBUG` (`lib/jriapp_shared/utils/debug.ts`). `DEBUG_LEVEL` (`consts.ts`) is used only by `int.ts`/`debug.ts`.
  `DEBUG` call sites are `binding.ts` (unresolved-binding diagnostics and a binding-property check),
  `eventhelper.ts` (`checkStartDebugger()` on invalid event assertions), and `Utils.debug`.
- Current effective behavior: `debugLevel` is `0` (`DEBUG_LEVEL.NONE`) — debug diagnostics are already off — and
  `bust` is unused. Removing both the global and the unused debug configuration does not change app behavior.
- `jriapp-lib` production sources are framework-agnostic TypeScript (no `@angular/*` imports outside specs).

### 1.2 Other global/build context (optional modernization baseline)

- **Day.js global:** `lib/jriapp_shared/utils/dates.ts` (`DateUtils`) calls global `dayjs`;
  `client-app/src/main.ts` calls `dayjs.extend(dayjs_plugin_customParseFormat)` using globals; `angular.json` loads
  Day.js as UMD scripts only for the app build while app/library test targets have `scripts: []`; global Day.js
  declarations exist in both `global.d.ts` and `typings.d.ts`, with duplicate vendored typings under
  `assets/js/dayjs/dayjs.d.ts` and `jriapp-lib/src/lib/dayjs/dayjs.d.ts`; `ClientApp/package.json` has no `dayjs`
  dependency.
- **Angular 19 bootstrap:** `AppModule` declares **16** components/directives, all with `standalone: false` (plus
  one spec host), eagerly imports `BrowserModule`, `BrowserAnimationsModule`, `FormsModule`, `ReactiveFormsModule`,
  `AppRoutingModule` and 18 PrimeNG modules; providers are `provideHttpClient()`, `MessageService`,
  `ConfirmationService`, and `providePrimeNG({ theme: { preset: AppThemePreset, options: {
  darkModeSelector: '.app-dark', cssLayer: false } } })`. Routing is eager (`app-routing.module.ts`) with routes
  `/db` (`products`, `customers`, `dynamic`, `product-categories`, `product-models`), `/tree`, `/about`, and `**`;
  `main.ts` uses `platformBrowserDynamic().bootstrapModule(AppModule)`.
- **Build/deps:** builder `@angular-devkit/build-angular:browser`; `rxjs ~6.6.0`; production build passes with a
  non-fatal 2.06 MB initial bundle vs 2.00 MB budget warning; `ng lint` has no target; `.github/workflows` empty.
- **App config/errors/guard:** service URLs are hard-coded (`/api/demo` in `AdwService`/`CustomerService`,
  `DYNAMIC_SERVICE_URL = '/api/dynamic'`, `/api/folders` in `FolderService`); errors are formatted/toasted per
  service via PrimeNG `MessageService`; no HTTP interceptors or custom `ErrorHandler`; Products/Customers/Dynamic
  expose `hasChanges` but there is no `CanDeactivate` route guard for tab/menu/back navigation.

### 1.3 Baselines verified on 2026-12-27

- `npx ng build ClientApp` and `npx ng build ClientApp --configuration production` (pre-existing 2.06 MB budget
  warning, exit 0).
- `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`: **341** specs.
- `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`: **99** specs.
- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`: **52 passed, 1 skipped** (`PostgresTests`).
- Live routes verified with Chrome DevTools MCP on 2026-12-27: `/db/products`, `/db/customers` (search/select/
  sales-order detail expand), `/db/dynamic` (parent/detail expand), read-only category/model tabs, `/tree`,
  `/about`; API requests `200`, console clean.

### 1.4 Feasibility conclusion (simplified proposal)

- **Core removal is safe and minimal:** only `DEBUG` reads the config snapshot; the current effective value is
  `DEBUG_LEVEL.NONE` (diagnostics already off); `Config`/`IConfig`/`JRIAppConfig` have no consumers; `bust` is
  unused. No backend, generated code, metadata XML, workspace behavior or tests depend on them.
- **No replacement configuration API is needed:** drop `jriapp_config`, `bust`, `DebugLevel`, `Config`, `IConfig`,
  `JRIAppConfig`, `DEBUG_LEVEL`, `DEBUG`/`debug.ts`, `Utils.debug` and all debug-only call sites/branches
  (`binding.ts`, `eventhelper.ts`); debug diagnostics are removed rather than kept as a facade.
- **Optional modernization is independent:** Day.js module import, API base URL config, HTTP error/guard
  improvements, standalone/lazy Angular bootstrap, builder/RxJS and tooling improvements can be delivered as
  separate follow-ups and are **not required** to remove `jriapp_config`.

## 2. Goals

### 2.1 Core goals (required for this spec)

1. Remove the global `jriapp_config` from `jriapp-lib` and `ClientApp` with **no replacement global or
   configuration API**; delete `jriapp_config` declarations, inline script, `main.ts` overwrite, and unused `bust`.
2. Remove the unused debug configuration surface: `JRIAppConfig`, `IConfig`, `Config`, `DebugLevel`,
   `DEBUG_LEVEL` (and the `consts` entry if unused elsewhere).
3. Remove `DEBUG` entirely: delete `utils/debug.ts` and `Utils.debug`, remove the debugger call from
   `eventhelper.ts`, remove the debug-only unresolved-binding reporting and property check from `binding.ts`;
   no debug toggling/env config or replacement API is added.
4. Keep all existing app behavior and tests green (library tests return to the 341 baseline); verify with builds,
   tests and Chrome DevTools MCP; update docs/spec §9.

### 2.2 Optional follow-up goals (independent, only if approved in §8)

5. Remove the global Day.js dependency via npm module imports (`dates.ts` + `customParseFormat`), deleting UMD
   script entries/global declarations/vendored duplicates so app and tests share one environment.
6. Add `APP_CONFIG`/environment `apiBaseUrl` (default `/api`) and derive `/api/demo`, `/api/dynamic`,
   `/api/folders` URLs from it without changing payloads/paths.
7. Centralize HTTP error normalization/one-toast notification with an interceptor and custom `ErrorHandler`; add a
   `CanDeactivate` unsaved-changes guard for Products/Customers/Dynamic.
8. Modernize Angular 19 startup: standalone `bootstrapApplication` + `app.config.ts`, standalone components/
   directives, lazy routes, optional builder migration to `application`, RxJS 7.8 upgrade, and report/improve the
   production bundle.
9. Optional tooling (ESLint, GitHub Actions CI, Playwright/e2e smoke tests) only if approved.

## 3. Non-goals

- **Core does not change** backend/API payloads/DB/metadata XML (`MainDemo.xml`, `FolderBrowser.xml`), generated
  code (`adwDB.ts`, `folderDB.ts`), dynamic/Customers detail behavior, routes/titles/tabs, PrimeNG theme/layouts,
  or workspace editing/confirmation flows.
- Core does not add a config module, environment `jriapp` settings, `provideAppInitializer` config wiring,
  Day.js changes, `APP_CONFIG`/interceptors/guards, standalone/lazy migration, builder or RxJS changes — these are
  optional follow-ups in §2.2/§5.5.
- Core does not preserve debug-level diagnostics or expose `DEBUG`/`Utils.debug`; debug call sites/branches are
  removed (if diagnostics are needed later, they must be reintroduced explicitly).
- Runtime JSON configuration (`assets/jriapp-config.json`) is out of scope for both core and optional follow-ups.
- No auth/login UI, permissions loading, i18n wiring, replacing PrimeNG/Karma, or zoneless change detection.
- No new dependencies in core; optional Day.js migration adds `dayjs`.

## 4. Behavior and UX design

### 4.1 Core behavior

- No `jriapp_config` global is read or written; `window.jriapp_config` is `undefined` in the running app.
- No inline config script, no `bust`, no config snapshot exports, no environment `jriapp` field.
- `DEBUG`/`debug.ts` and `Utils.debug` are removed; the debug-only unresolved-binding reporting/property check in
  `binding.ts` and the debugger check in `eventhelper.ts` are deleted. Behavior is unchanged because those checks
  were already inert at the prior effective `debugLevel: 0`.
- All routes, titles, tabs, dialogs, toasts/confirmations, loading states, theme and responsive behavior are
  unchanged.

### 4.2 Optional UX behavior (only if approved)

- **Day.js:** no global `dayjs`; module import with `customParseFormat` registered in `dates.ts`; same strict
  parse/format results; app and tests share one setup.
- **API config:** `APP_CONFIG.apiBaseUrl` default `/api`; HTTP paths/payloads remain identical by default.
- **Errors/guard:** one toast per handled failure; global `ErrorHandler` for uncaught errors; leaving a dirty
  Products/Customers/Dynamic via tab/menu/back shows one Stay/Leave confirmation; clean/read-only routes navigate
  immediately.
- **Standalone/lazy:** same URLs/titles/redirects/404; PrimeNG theme/animations/dialogs unchanged; production bundle
  size reported.

## 5. Technical design

### 5.1 Files (planned)

**Core (required):**

| Path | Change |
|---|---|
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/int.ts` | Delete `import { DEBUG_LEVEL }`, `declare type JRIAppConfig`, `declare const jriapp_config`, `export interface IConfig`, `export const Config`, `export let DebugLevel`; keep the remaining shared types. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/consts.ts` | Remove the unused `DEBUG_LEVEL` const enum (only referenced by removed config/debug code). |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/debug.ts` (delete) | Delete the no-longer-needed `DEBUG` class/facade; no debug diagnostics API remains. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/utils.ts` | Remove `DEBUG` import and `Utils.debug` static property. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/binding/binding.ts` | Remove `debug`/`log` aliases, delete `fn_reportUnResolved`, delete the debug-only unresolved-property branch, and simplify the traversal loop to `if (!last) obj = getProp(obj, prop);`. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/eventhelper.ts` | Remove `DEBUG` import and `DEBUG.checkStartDebugger()` call before the invalid-event throw. |
| `ClientApp/projects/jriapp-lib/src/lib/typings.d.ts` | Remove `var jriapp_config` declaration. |
| `ClientApp/projects/client-app/src/index.html` | Delete the inline `<script>` defining `var jriapp_config = { debugLevel: 0, bust: '1.03' };`. |
| `ClientApp/projects/client-app/src/main.ts` | Remove `window.jriapp_config = {};` (leave Day.js/bootstrap code untouched in core). |
| `ClientApp/projects/client-app/src/global.d.ts` | Remove `var jriapp_config` declaration. |
| `AGENTS.md`, `DOCS/user-guide.md`, `.serena/memories/testing/angular-unit-tests.md` | Remove `jriapp_config`/debug-config documentation; describe global/debug removal and updated tests (library 341). |

**Optional follow-ups (only if approved in §8):**

| Path | Change |
|---|---|
| `dates.ts`, `ClientApp/package.json`, `projects/jriapp-lib/package.json`, `angular.json`, `main.ts`, both `.d.ts`, dayjs vendored files | Day.js npm/module import; remove UMD scripts/global declarations/duplicate typings. |
| `client-app/src/app/app-config.ts` (new), `environments/*`, `services/{adw,customer,dynamic,folder}.service.ts` (+ specs) | `AppConfig`/`APP_CONFIG` token, `apiBaseUrl` default `/api`, URL derivation. |
| `services/api-error.service.ts`, `interceptors/api.interceptor.ts`, `services/global-error-handler.ts` (new), providers, services, specs | Shared error formatting/one toast, `provideHttpClient(withInterceptors([...]))`, custom `ErrorHandler`. |
| `guards/pending-changes.guard.ts` (new), routes, specs | `PendingChangesAware` + `CanDeactivate` guard attached to editable child routes. |
| `app.config.ts`, `app.routes.ts` (new), `main.ts`, `app.module.ts`, `app-routing.module.ts`, all app components/directives (+ specs) | Standalone bootstrap/providers, standalone conversion, lazy routes, builder migration decision, RxJS upgrade. |
| Optional tooling files (ESLint config, `.github/workflows/*.yml`, e2e project) | P5.1 only if approved. |

### 5.2 Core library cleanup design

`int.ts`: remove the top import and the config block (lines 2–21 today), leaving the shared interfaces/types below
it unchanged:

```ts
// removed
import { DEBUG_LEVEL } from "./consts";
declare type JRIAppConfig = { debugLevel?: number; }
declare const jriapp_config: JRIAppConfig;
export interface IConfig { debugLevel?: DEBUG_LEVEL; }
export const Config: IConfig = typeof jriapp_config !== "undefined" ? jriapp_config : {};
export let DebugLevel = (!Config.debugLevel) ? DEBUG_LEVEL.NONE : Config.debugLevel;
```

Delete `utils/debug.ts` (and its spec) entirely; no `DEBUG` class remains.

- Remove `DEBUG_LEVEL` from `consts.ts` if nothing references it after the cleanup (verify by search).
- `utils/utils.ts`: remove `import { DEBUG } from "./debug";` and `static readonly debug = DEBUG;` (`Utils.debug`
  is removed).
- `utils/binding/binding.ts`: remove `debug` and `log` from the module destructuring, delete
  `fn_reportUnResolved(...)` and its calls, and replace the last/else blocks in the binding-path loop with
  `if (!last) { obj = getProp(obj, prop); }` (the debug-only unresolved check was always false, so behavior is
  unchanged).
- `utils/eventhelper.ts`: remove `import { DEBUG } from "./debug";` and the `DEBUG.checkStartDebugger();` call
  before the invalid-event `throw` (the assertion error still throws).
- No new config module (`config.ts`), no `JriAppConfig`/`IConfig` aliases (no consumers in the repo; see §8.2 if
  external compatibility matters), and no `DEBUG` facade/API.
- No changes to `environment*.ts` or `main.ts` other than removing `window.jriapp_config = {}`.

### 5.3 Core app cleanup

- `index.html`: remove the inline `<script type="text/javascript"> var jriapp_config = ...;</script>` block
  (this also removes unused `bust`).
- `main.ts`: delete `window.jriapp_config = {};`; keep `enableProdMode`, Day.js extension and bootstrap unchanged.
- `global.d.ts`: remove `var jriapp_config: any;`; `typings.d.ts`: remove `var jriapp_config: any;`.
- No environment/startup config replacement is needed because debug diagnostics are disabled.

### 5.4 Core tests

- No new debug spec is needed; delete `debug.spec.ts` if present. Existing library specs (341) and app specs (99)
  must continue to pass; app build compiles the removed `main.ts`/`index.html`/declaration changes, exercised by
  DevTools MCP verification.
- Backend tests remain unchanged (`52 passed, 1 skipped` regression check).

### 5.5 Optional follow-up design (detailed only if approved)

- **P3.1 Day.js:** add `dayjs` dependency (and ng-packagr-compatible declaration in library package); in `dates.ts`:
  `import dayjs from "dayjs"; import customParseFormat from "dayjs/plugin/customParseFormat"; dayjs.extend(customParseFormat);`
  remove `angular.json` app `scripts` Day.js entries, `main.ts` `dayjs.extend`, global declarations and duplicate
  vendored dayjs typings; rebuild library and verify parse/format behavior and tests.
- **P3.2 `APP_CONFIG`:**
  ```ts
  export interface AppConfig { apiBaseUrl: string; }
  export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');
  ```
  Default `apiBaseUrl: '/api'`; services compute `${apiBaseUrl}/demo|dynamic|folders`; update direct-constructor
  tests/fixtures so expected URLs remain `/api/...`.
- **P4.1 HTTP/errors:** `provideHttpClient(withInterceptors([apiInterceptor]))`; `ApiErrorService` with
  `getErrorMessage`/`notifyError` (one toast, life 8000 matching current); refactor service `notifyError` paths;
  `GlobalErrorHandler implements ErrorHandler` registered via `{ provide: ErrorHandler, useClass: ... }`; specs
  with `provideHttpClientTesting()`/`HttpTestingController`.
- **P4.2 Guard:** `PendingChangesAware { readonly hasChanges: boolean }`; `PendingChangesGuard` returns `true` when
  clean, else wraps `ConfirmationService.confirm` in `Observable<boolean>`/`Promise<boolean>` (accept `true`,
  dismiss `false`); attach `canDeactivate` to editable child routes; existing `hasChanges` getters satisfy it.
- **P4.3/P4.4 Standalone/lazy/build/RxJS:** `bootstrapApplication(AppComponent, appConfig)` with `ApplicationConfig`
  providers (`provideZoneChangeDetection({ eventCoalescing: true })`, `provideRouter(routes)`,
  `provideHttpClient(...)`, `provideAnimationsAsync()`, `providePrimeNG(...)`, services/config/initializer/error
  handler); routes in `app.routes.ts` using `loadComponent` preserving paths/data/guards/order; convert all 16
  declarations to standalone with explicit `imports` and update specs; builder migration to
  `@angular-devkit/build-angular:application` only if §8.7 approves (validate start/dev/prod/tests/proxy/static
  hosting); RxJS `~7.8.x` only if §8.7 approves; report production bundle size vs 2.00 MB warning.
- **P5.1 tooling:** only if §8.8 approves; otherwise explicitly dropped in tracker log.

## 6. Acceptance criteria

### 6.1 Core (required)

1. Repository search finds no `jriapp_config` in source/config/runtime files; `index.html` has no inline config
   script; `global.d.ts` and `typings.d.ts` do not declare it; `main.ts` does not assign it; `bust` is gone.
2. `int.ts` no longer exports `Config`/`DebugLevel`/`IConfig`/`JRIAppConfig`; `DEBUG_LEVEL` is removed;
   `debug.ts` is deleted and no `DEBUG`/`Utils.debug`/`fn_reportUnResolved` references remain; binding/eventhelper
   cleanup preserves behavior.
3. No replacement global/config API/env setting was added; in the running page
   `typeof (window as any).jriapp_config === 'undefined'`; app behavior is unchanged.
4. Builds/tests pass at baseline: `ng build jriapp-lib`, `ng build ClientApp` dev + production,
   `ng test jriapp-lib` (341), `ng test ClientApp` (99), `dotnet build`, `dotnet test` (52 pass / 1 skip);
   production build retains/records current 2.06 MB budget warning.
5. Chrome DevTools MCP verification passes on all existing routes/flows (`/db/products`, `/db/customers`,
   `/db/dynamic`, read-only category/model tabs, `/tree`, `/about`, not-found): API `200`, console clean, no visual/
   behavioral regression; seeded dynamic state restored.
6. Docs updated (`AGENTS.md`, `DOCS/user-guide.md`, `.serena/memories/testing/angular-unit-tests.md`), spec §9 and
   tracker finalized.

### 6.2 Optional (only if corresponding task approved)

7. Day.js imported as module; no UMD script/global declarations/vendored duplicate types; test/app parity.
8. `APP_CONFIG.apiBaseUrl` default `/api` drives all service URLs with existing HTTP paths unchanged.
9. Interceptor/shared error helper yields one toast per handled failure; global `ErrorHandler` captures uncaught
   errors; `CanDeactivate` guard protects dirty Products/Customers/Dynamic navigation (accept/dismiss/clean/read-only
   verified) without changing in-workspace confirmations.
10. Standalone `bootstrapApplication`/`app.config.ts`/`app.routes.ts`, standalone declarations with explicit
    imports, lazy routes preserving URLs/titles/data/guards/404; builder/RxJS decisions implemented or explicitly
    deferred; production bundle size reported; all builds/tests pass.
11. Optional tooling (ESLint/CI/e2e) implemented with passing commands or explicitly marked dropped in tracker log.

## 7. Verification plan

### 7.1 Core verification

- `ClientApp/`: `npx ng build jriapp-lib` first, then `npx ng build ClientApp`,
  `npx ng build ClientApp --configuration production`,
  `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`,
  `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`.
- Backend regression: `dotnet build AngularTest.sln`, `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj`
  (stop/restart backend if DLLs locked; expect 52 pass / 1 skip).
- Repo searches: no `jriapp_config` anywhere (including docs/memories), no `bust`, no unused `DEBUG_LEVEL`/`Config`/
  `DebugLevel`/`IConfig` references; no `DEBUG`/`Utils.debug`/`debug.ts` references in library source.
- Chrome DevTools MCP against running backend (`https://localhost:5001`) + frontend (`http://127.0.0.1:4200`):
  - load `/db` -> `/db/products` (294 products, open/cancel Edit product dialog, network `200`, console clean);
  - `/db/customers` (440 customers, search customer 466, select, expand `SO71946` detail);
  - `/db/dynamic` (8 parents, expand Alpha Widget -> 2 details with calculated totals);
  - read-only category/model tabs, `/tree` (10 root folders), `/about`, unknown route -> not found;
  - evaluate `typeof (window as any).jriapp_config === 'undefined'`; confirm `DEBUG`/`Utils.debug` are absent and
    pages load without console errors;
  - restore seeded dynamic state (8 parents / 10 details; delete `Application/App_Data/dynamic-demo.json` or Reset
    schema if mutated) and clean up UI probes.
- Production output: record initial bundle size/warning status.

### 7.2 Optional verification (if approved/implemented)

- Day.js: no `dayjs` global in page (`typeof (window as any).dayjs === 'undefined'`) and date formatting/parsing
  behavior unchanged.
- API config/errors/guard: network paths unchanged at default `/api`; single toast on simulated failure; guard
  dirty confirm accept/dismiss/clean/read-only across tab/menu/back.
- Standalone/lazy/build/RxJS: repeated route loads across lazy chunks, no console errors; production bundle
  reported; selected builder works with `npm start`/proxy/static hosting; `ng lint`/CI/e2e only if P5.1 approved.

## 8. Open questions / decisions for the owner

1. **Core `DEBUG` cleanup approach** — recommended/implemented **delete `DEBUG` entirely**: remove `debug.ts`,
   `Utils.debug`, the debugger call in `eventhelper.ts`, and debug-only reporting/branches in `binding.ts`;
   alternative was keeping a no-op facade (rejected to avoid dead API).
2. **Removing legacy config exports/types** — recommended remove `Config`, `DebugLevel`, `IConfig`, `JRIAppConfig`
   and `DEBUG_LEVEL` entirely (no repo usages; no config API replacement); alternative keep deprecated type aliases
   only if external consumers import them. Confirm remove.
3. **Optional Day.js module migration (P3.1)** — recommended **follow-up** (not core); confirm or defer.
4. **Optional `APP_CONFIG` API base URL (P3.2)** — recommended **follow-up** (default `/api`); confirm or defer.
5. **Optional HTTP error interceptor/global `ErrorHandler` (P4.1)** — recommended **follow-up** with one-toast
   helper design; confirm or defer.
6. **Optional unsaved-changes guard (P4.2)** — recommended **follow-up** `CanDeactivate` guard on editable
   workspaces using existing `hasChanges`; confirm or defer.
7. **Optional standalone/lazy/builder/RxJS (P4.3/P4.4)** — recommended **follow-up**; if scheduled, migrate
   builder to `application` only if `start`/dev/prod/tests/proxy pass, and RxJS to `~7.8.x` only if Angular peer
   compatibility is verified. Confirm schedule/sub-decisions.
8. **Optional tooling scope (P5.1)** — recommended **optional/defer** ESLint + CI + Playwright; alternative include
   now. Confirm defer/approve.

## 9. Implementation notes

_Completed core (2026-12-27); optional P3–P5 not approved in §8 and deferred/dropped._

### 9.1 Decisions taken for §8

1. **Core `DEBUG` cleanup approach** — removed `DEBUG` entirely: deleted `utils/debug.ts` and `debug.spec.ts`,
   removed `Utils.debug`, removed `DEBUG.checkStartDebugger()` from `eventhelper.ts`, and removed debug-only
   reporting/branches from `binding.ts`; call sites/behavior preserved.
2. **Removing legacy config exports/types** — removed `Config`, `DebugLevel`, `IConfig`, `JRIAppConfig` and
   `DEBUG_LEVEL` entirely; no replacement config API or environment setting was added.
3. **Optional Day.js module migration (P3.1)** — deferred (not approved in §8.3); core leaves the existing Day.js
   UMD script/global setup untouched.
4. **Optional `APP_CONFIG` API base URL (P3.2)** — deferred (not approved in §8.4); service URLs remain unchanged.
5. **Optional HTTP error interceptor/global `ErrorHandler` (P4.1)** — deferred (not approved in §8.5).
6. **Optional unsaved-changes guard (P4.2)** — deferred (not approved in §8.6).
7. **Optional standalone/lazy/builder/RxJS (P4.3/P4.4)** — deferred (not approved in §8.7).
8. **Optional tooling scope (P5.1)** — dropped (not approved in §8.8).

### 9.2 Files changed

| Path | Change |
|---|---|
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/int.ts` | Removed `DEBUG_LEVEL` import, `JRIAppConfig`, `declare const jriapp_config`, `IConfig`, `Config` and `DebugLevel`; kept remaining shared interfaces/types. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/consts.ts` | Removed unused `DEBUG_LEVEL` const enum. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/debug.ts` (deleted) | Removed `DEBUG` class/facade entirely. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/debug.spec.ts` (deleted) | Removed the temporary no-op `DEBUG` specs (library count returns to 341). |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/utils.ts` | Removed `DEBUG` import and `Utils.debug` static property. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/binding/binding.ts` | Removed `debug`/`log` aliases, `fn_reportUnResolved`, debug-only unresolved-property branch; simplified path loop to `if (!last) obj = getProp(obj, prop);`. |
| `ClientApp/projects/jriapp-lib/src/lib/jriapp_shared/utils/eventhelper.ts` | Removed `DEBUG` import and `checkStartDebugger()` call before the invalid-event throw. |
| `ClientApp/projects/jriapp-lib/src/lib/typings.d.ts` | Removed `var jriapp_config` global declaration. |
| `ClientApp/projects/client-app/src/index.html` | Removed inline `jriapp_config` script (including unused `bust: '1.03'`). |
| `ClientApp/projects/client-app/src/main.ts` | Removed `window.jriapp_config = {};`; Day.js extension and Angular bootstrap unchanged. |
| `ClientApp/projects/client-app/src/global.d.ts` | Removed `var jriapp_config` declaration. |
| `AGENTS.md`, `DOCS/user-guide.md`, `.serena/memories/testing/angular-unit-tests.md` | Documented global/debug removal (including `DEBUG`/`Utils.debug`), restored library test count to 341, removed stale host-global note. |
| `DOCS/specs/2026-12-27 refactor frontend configuration.md`, `...-tasks.md` | Filled implementation notes and finalized core tracker. |

No changes to backend, generated `adwDB.ts`/`folderDB.ts`, metadata XML, environments, services/workspaces, or
optional follow-up areas (Day.js, `APP_CONFIG`, HTTP/guard, standalone/lazy, builder/RxJS, tooling).

### 9.3 Findings / behavior notes

- Current effective behavior before the change was `debugLevel: 0` (`DEBUG_LEVEL.NONE`) because `main.ts`
  overwrote the global config; removing debug configuration and deleting the inert `DEBUG` calls/branches preserves
  behavior.
- `Config`/`IConfig`/`JRIAppConfig` had zero consumers in the repo; `DebugLevel` was imported only by `DEBUG`;
  `DEBUG_LEVEL` was referenced only by `int.ts`/`debug.ts`; `bust` was never read.
- `DEBUG` call sites in `binding.ts` (unresolved-binding reporting/binding property check), `eventhelper.ts`
  (invalid event assertion) and `Utils.debug` were removed; unresolved property paths still yield `undefined` and
  invalid event assertions still throw the same error.
- Source/config/runtime search after the change has no `jriapp_config`, `bust`, `DEBUG_LEVEL`, `Config`,
  `DebugLevel`, `IConfig`, `JRIAppConfig` or `DEBUG`/`Utils.debug` occurrences; only this spec/tracker and the
  updated docs mention the removed names historically. `window.jriapp_config` is `undefined` in the running page.
- `window.dayjs` remains a global function intentionally in core (optional Day.js migration P3.1 deferred).

### 9.4 Verification results

- `npx ng build jriapp-lib` — exit **0**.
- `npx ng build ClientApp` — exit **0** (dev build).
- `npx ng build ClientApp --configuration production` — exit **0**, initial total **2.06 MB** vs 2.00 MB warning
  (62.83 kB over, same pre-existing non-fatal warning).
- `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless` — **341 SUCCESS** (baseline; temporary
  `debug.spec.ts` removed with `debug.ts`).
- `npx ng test ClientApp --watch=false --browsers=ChromeHeadless` — **99 SUCCESS**.
- `dotnet build AngularTest.sln` — **0 errors** (backend stopped before build; restarted after).
- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` — **52 passed, 1 skipped** (`PostgresTests`).
- Chrome DevTools MCP on `http://127.0.0.1:4200` (backend `https://localhost:5001`):
  - `/db` -> `/db/products`: 294 products, Edit product dialog opened/cancelled; API requests `200`; console clean.
  - `/db/customers`: 440 customers, searched `Esteves`, selected Janeth Esteves (CustomerId 466), saw `SO71946`
    and expanded detail `HL Touring Seat/Saddle` (1 × 31.58); console clean.
  - `/db/dynamic`: 8 parent records, expanded Alpha Widget -> 2 detail rows (`Standard finish` 2 × 19.99 = 39.98,
    `Rush handling` 1 × 5.00 = 5.00); console clean.
  - `/db/product-categories` 41 rows, `/db/product-models` 128 rows, `/tree` 10 root items, `/about`, unknown
    route `Page not found`; all loaded with no console errors/warnings.
  - `evaluate_script`: `typeof window.jriapp_config === "undefined"`; all pages loaded with no console errors.
  - Read-only UI probes only; dynamic seeded state untouched (8 parents; no test data persisted/cleaned up needed).
  - Production output size recorded above; optional P3–P5 criteria not applicable (not approved).
