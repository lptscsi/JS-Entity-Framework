# IPv6 loopback is blocked for agent-shell processes (verified 2026-12-26)

- On this machine, TCP connects to `[::1]` fail with `SocketException: AccessDenied` (curl: `failed: Bad access`) from processes launched by the agent shell (PowerShell/.NET, curl). Chrome can reach `[::1]` (Karma connected fine), so it is not a machine-wide block.
- Node 26 resolves `localhost` to `::1` first, so `ng serve`, Karma and proxies bind to `[::1]` only by default. That is why the old SpaServices dev proxy (`UseAngularCliServer`) timed out after 120 s (commit 20cda53 removed it).
- Fixes applied — do not revert to `localhost`:
  - `ClientApp/angular.json` serve options: `"host": "127.0.0.1"`, `"proxyConfig": "proxy.conf.json"`.
  - `ClientApp/proxy.conf.json`: `/api` → `https://127.0.0.1:5001`, `secure: false`, `changeOrigin: true`.
  - Backend (Kestrel `https://localhost:5001`, also HTTP `localhost:5000`) listens on both 127.0.0.1 and ::1; use `127.0.0.1` or curl `-k`.
- For loopback HTTP from the shell, pass `curl.exe --noproxy '*'`; Windows PowerShell `Invoke-WebRequest` may also route via the system proxy. Use `http://127.0.0.1:4200` for the frontend and `http://127.0.0.1:5000` or `https://127.0.0.1:5001` for backend API checks.
- To check listeners: `Get-NetTCPConnection -State Listen -LocalPort 4200,5000,5001` — a dev server bound to `::1` will not answer from the shell; `127.0.0.1` will.
- `npm start` in `ClientApp/` runs `ng build jriapp-lib` first (`prestart`) and then `ng serve` on the pinned host; don't run `ng build jriapp-lib` while `ng serve` is running (ng-packagr recreates `dist/jriapp-lib` and breaks the running server; restart `npm start`).
