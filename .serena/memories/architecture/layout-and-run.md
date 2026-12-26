# Repository layout & run commands (after commits 20cda53 / 6fcf533, 2026-12-26)

- Two independent processes:
  - Backend: .NET 9 solution `AngularTest.sln` — `Application/` (ASP.NET Core, API-only host, namespace `AngularTest`), `RIAPP.DataService/` (framework core), `RIAPP.DataService.EFCore/`, `RIAppDemo.DAL/`, `RIAppDemo.BLL/`, `Extensions.Logging.RollingFile/`.
  - Frontend: Angular 17 workspace `ClientApp/` at the repo root — projects `jriapp-lib` (library) and `ClientApp` (app, folder `projects/client-app`). Names are case-sensitive (`ClientApp`, not `client-app`).
- Run:
  - Backend: `dotnet run --project Application` → `https://localhost:5001` (launch profile sets Development, `launchBrowser=false`, API only; `/` is 404).
  - Frontend: `cd ClientApp && npm start` → `http://127.0.0.1:4200`, proxies `/api` to the backend. Both must run. Client uses relative URLs `/api/demo`, `/api/folders`.
- `jriapp-lib` is resolved through root `tsconfig.json` `paths` → `./dist/jriapp-lib` (not node_modules, not sources): always run `ng build jriapp-lib` before building/serving the app after library changes. Bare `ng build` fails ("Cannot determine project"); use `ng build ClientApp` (`--configuration production` for prod). `ng serve` infers `ClientApp`.
- Database: SQL Server Express (`MSSQL$SQLEXPRESS` service running); AdventureWorksLT restored from `DOCS/AdventureWorksLT.bak`; connection string key `ConnectionStrings:DBConnectionStringADW` in `Application/appsettings.json` (contains committed credentials — edit locally, don't copy them elsewhere). Verified full stack: `POST /api/demo/query` with `{"dbSetName":"ProductModel","queryName":"ReadProductModel","pageIndex":0,"pageSize":5,"pageCount":1}` through the proxy returns rows.
- No CI (`.github/workflows/` is empty). `ng lint` has no target (`tslint.json` files are leftovers). A production frontend build is not hosted by the backend — serve `dist/ClientApp` behind a `/api` reverse proxy.
- Auth is a stub: `Startup.ConfigureServices` injects a hard-coded dummy ClaimsPrincipal (no login flow).
- Namespaces don't follow folders (host is `AngularTest`; `RIAppDemo.*` is spread across `Application/` and `RIAppDemo.BLL/`; both `RIAppDemo.Utils` and `RIAppDemo.BLL.Utils` exist). Comments mix Russian (legacy) and English (newer code/tests); commit messages are English.

## Dev-loop gotchas (2026-12-26)

- The running `Application.exe` locks `Application/bin`, so stop the backend before `dotnet build AngularTest.sln`,
  then restart `dotnet run --project Application`. Changes under `RIAPP.DataService` / `RIAppDemo.BLL` require that
  rebuild+restart.
- The `ng serve` watcher can keep serving a stale bundle after many file changes; if DevTools shows the old UI,
  restart `npm start` in `ClientApp/`.
- UI smoke tests change AdventureWorksLT: baseline product list shows 294 products; ProductId 879
  ("All-Purpose Bike Stand", ListPrice 1081.00) is handy for edit-commit-revert checks; delete any test products.
