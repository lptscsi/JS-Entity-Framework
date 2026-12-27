# Repository layout & run commands (verified 2026-12-26)

- Two independent processes:
  - Backend: .NET 9 solution `AngularTest.sln` (all projects target `net9.0`) — `Application/` (ASP.NET Core, API-only host, namespace `AngularTest`), `RIAPP.DataService/` (framework core, no EF dependency), `RIAPP.DataService.EFCore/`, `RIAppDemo.DAL/`, `RIAppDemo.BLL/` (demo layers including dynamic demo service/store), `Extensions.Logging.RollingFile/`. `RIAPP.DataService.Tests/` (xunit) is NOT in the solution.
  - Frontend: Angular 19.2 workspace `ClientApp/` at the repo root (PrimeNG 19.1, `@primeuix/themes` 1.x, PrimeFlex 3, PrimeIcons 7), projects `jriapp-lib` (library) and `ClientApp` (app, folder `projects/client-app`). Names are case-sensitive (`ClientApp`, not `client-app`).
- App shell/routes: NgModule app with `AppComponent` Menubar; `/db` is a `p-tabs` shell (`DbShellComponent`) with Products, Customers, Dynamic, Product Categories, Product Models; `/tree` is the read-only folder tree; `/about` is the about page. Customers is a master-detail workspace (customer grid + selected customer's sales-order headers + expandable SalesOrderDetail subgrid). Dynamic is a runtime-metadata CRUD demo.
- Run:
  - Backend: `dotnet run --project Application` → `https://localhost:5001` (launch profile sets Development, `launchBrowser=false`, API only; HTTP `localhost:5000` is also bound). Use `--no-build` only after a successful build. `/` is 404.
  - Frontend: `cd ClientApp && npm start` → `http://127.0.0.1:4200`; `ng serve` proxies `/api` to `https://127.0.0.1:5001`. Both must run. Client uses relative URLs `/api/demo`, `/api/folders`, `/api/dynamic`.
- `jriapp-lib` is resolved through root `tsconfig.json` `paths` → `./dist/jriapp-lib` (not node_modules, not sources): run `ng build jriapp-lib` before building/serving after library changes (`npm start` does this in `prestart`). Do not run `ng build jriapp-lib` while `ng serve` is running (ng-packagr recreates `dist/jriapp-lib` and breaks the dev server; restart `npm start`). Bare `ng build` fails ("Cannot determine project"); use `ng build ClientApp` (`--configuration production` for prod).
- Database: SQL Server Express with AdventureWorksLT restored from `DOCS/AdventureWorksLT.bak`; connection string key `ConnectionStrings:DBConnectionStringADW` in `Application/appsettings.json` (contains committed credentials — edit locally, don't copy them elsewhere). Baseline: 294 products, 440 customers, 32 sales-order headers, 542 SalesOrderDetail rows.
- No CI (`.github/workflows/` is empty); `ng lint` has no target (`tslint.json` leftovers). Production frontend build is not hosted by backend — serve `dist/ClientApp` behind a static host that reverse-proxies `/api`.
- Auth is a stub: `Startup.ConfigureServices` injects a hard-coded dummy ClaimsPrincipal (no login flow). Namespaces don't follow folders (`AngularTest`, `RIAppDemo.*` across Application/BLL; both `RIAppDemo.Utils` and `RIAppDemo.BLL.Utils` exist). Comments mix Russian (legacy) and English (newer code/tests); commit messages are English.

## Dev-loop gotchas (2026-12-26)

- The running `Application.exe` locks `Application/bin`, so stop the backend before `dotnet build AngularTest.sln`, then restart `dotnet run --project Application` (changes under `RIAPP.DataService` / `RIAppDemo.BLL` require rebuild+restart).
- The `ng serve` watcher can keep serving a stale bundle after many file changes; if DevTools shows the old UI, restart `npm start` in `ClientApp/`.
- The `ng serve` host and proxy target are pinned to `127.0.0.1` on purpose (see `mem:environment/ipv6-loopback`). From the agent shell use `127.0.0.1` / `curl.exe --noproxy '*'`.
- UI smoke tests change AdventureWorksLT: clean up test products/customers after probes; product 879 ("All-Purpose Bike Stand", ListPrice 1081.00) is handy for edit-commit-revert checks.
