# Enhance demo tree (v2) — Task tracker

- **Spec:** [`2026-12-26 enhance tree-v2.md`](2026-12-26%20enhance%20tree-v2.md)
- **Status:** Done (2026-12-26)
- **Progress:** **22 / 22 tasks done**

## How to use

- Check a box (`- [x]`) only when the task meets its "Done when" criterion.
- Update the **Progress** line and the phase table when tasks complete.
- Keep task IDs stable; add notes/decisions under **Log** at the bottom.
- Work top-to-bottom within a phase; phases are ordered (P0 → P4). P3 tasks are polish/optional.

## Progress summary

| Phase | Tasks | Done |
|---|---|---|
| P0 — Prep & decisions | 3 | 3 |
| P1 — Tree service & data model | 4 | 4 |
| P2 — Tree UI | 8 | 8 |
| P3 — Polish & optional | 3 | 3 |
| P4 — Verification & documentation | 4 | 4 |
| **Total** | **22** | **22** |

## P0 — Prep & decisions

- [x] **P0.1** Baseline check — from `ClientApp/`: `npx ng build ClientApp`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; via Chrome DevTools MCP capture `/tree` before state (root folder list, expand one folder, console noise, network `/api/folders/*`).
  - Done when: commands pass and the before state is noted (no repo files changed).
- [x] **P0.2** Enable PrimeNG tree building blocks — import `TreeModule` (`primeng/tree`) and `InputSwitchModule` (or `CheckboxModule`) in `app/app.module.ts`; confirm existing `ToolbarModule`/`ToastModule`/`TooltipModule`/`ProgressSpinnerModule`/`ButtonModule`/`InputTextModule`/`MessageService` are available; build passes.
  - Done when: `ng build ClientApp` passes and `p-tree`/`p-inputSwitch` compile in the tree template.
- [x] **P0.3** Resolve spec §8 decisions — show-files default, expand-all strategy (`ReadAll` vs lazy), filter scope, selection model, server enrichment yes/no, double-click behaviour, `ExProps` cleanup scope. Record chosen options in **Log**.
  - Done when: each open question has a recorded decision.

## P1 — Tree service & data model

- [x] **P1.1** Rework `FolderService` API — remove `console.log` noise; drop the `rootView`/`setTimeout` workaround; add promise-based `loadRoot(includeFiles)` (uses `createReadRootQuery`, `isClearPrevData=true`, maps `res.items` directly), `loadChildren(parentItem, includeFiles)` (uses `createReadChildrenQuery({ parentKey, level: parentItem.Level + 1, path: parentItem.fullPath ?? '', includeFiles, infoType: "BASE_ROOT" })`), and `loadAll(includeFiles)` (uses `createReadAllQuery`); keep `initPromise`, `defineFullPathField`, `defineExtraPropsField`, `getFullPath`; expose counts/loading/error state (reuse `MessageService` for error toasts).
  - Files: `services/folder.service.ts`.
  - Done when: service compiles and can be called from a stubbed test; no console output remains.
- [x] **P1.2** Tree node model & mapper — define `FolderNodeData` (`item`, `fullPath`, `level`, `isFolder`, `hasSubDirs`, `parentKey`) and map `FileSystemObject` → `TreeNode` (`key`, `label`, `data`, `leaf = !IsFolder || !HasSubDirs`, folder/file icons, `expanded: false`, `selectable: true`); helper to build nested tree from `ReadAll` results via `ParentKey` map.
  - Files: `services/folder.service.ts` and/or `app/tree-sample/tree-sample.component.ts`.
  - Done when: root/children/all mapping functions are covered by unit tests.
- [x] **P1.3** Slim `ExProps` — keep the exported `ExProps` class (referenced by `folderDB.ts` and `FolderBrowser.xml` `dataTypeName="ExProps"`), remove legacy dynatree `css1`/`css2` and the 350 ms click/dblclick timer/`toggle()` (or keep only what is still used); keep `item` reference/`dispose()`; update `FolderService` click/dblclick handlers (remove logs); do not regenerate `folderDB.ts`.
  - Files: `db/ExProps.ts`, `services/folder.service.ts`.
  - Done when: build passes, `folderDB.ts` unchanged and compiles, no legacy CSS/timer code remains.
- [x] **P1.4** Loading/error handling in service — root/children `query.load()` failures caught, error toast shown (via `MessageService`), loading flags reset in `finally`; keep previous tree on failure; empty results handled (leaf/empty state).
  - Files: `services/folder.service.ts`, `app/tree-sample/tree-sample.component.ts`.
  - Done when: simulated failure (e.g. backend stopped) shows a toast and leaves the tree intact; loading flags end false.

## P2 — Tree UI

- [x] **P2.1** Page layout — page header ("Folder tree" + subtitle/counts), `p-toolbar` (Refresh, Expand all, Collapse all, Show files switch, filter input), two-column grid (tree card + details card) with responsive stacking, root loading spinner/skeleton, remove aqua count bar and "Loading stuff...".
  - Files: `app/tree-sample/tree-sample.component.html/.scss/.ts`.
  - Done when: `/tree` renders the new layout with header/toolbar/cards and stacks on narrow viewports.
- [x] **P2.2** `p-tree` integration — bind `[value]="nodes"`, `selectionMode="single"`, `[(selection)]`, node template with folder/file icon + label + node loading indicator, `(onNodeExpand)` lazy load via `FolderService.loadChildren`, `(onNodeCollapse)` keeps cached children, scrollable height (~480 px).
  - Files: `app/tree-sample/tree-sample.component.*`.
  - Done when: folders expand to arbitrary depth, network shows `ReadChildren` only on first expand, collapse does not re-fetch.
- [x] **P2.3** Selection & details panel — selecting a node shows name, type (Folder/File), full path, level, has-subfolders and loaded child count (when expanded); empty hint when nothing selected; reset selection on refresh/show-files toggle/expand-all reload.
  - Files: `app/tree-sample/tree-sample.component.*`.
  - Done when: clicking nodes updates the details panel and clearing/refresh resets it.
- [x] **P2.4** Show files toggle — bind `includeFiles` to the switch (default off); toggling reloads root and applies the flag to subsequent `ReadChildren`; files render with `pi-file` icon, are leaves and not expandable; folders sort before files.
  - Files: `app/tree-sample/tree-sample.component.*`, `services/folder.service.ts`.
  - Done when: toggling on shows files under folders with file icons; toggling off returns to folders only.
- [x] **P2.5** Filter — PrimeNG Tree built-in filter (`[filter]="true"`, `filterBy="label"`, `filterMode="lenient"`) or toolbar-bound input; case-insensitive label filtering over loaded nodes; empty state when nothing matches; clearing restores the tree.
  - Files: `app/tree-sample/tree-sample.component.*`.
  - Done when: typing filters loaded nodes, clearing restores all loaded nodes.
- [x] **P2.6** Expand all / Collapse all — Expand all loads full tree via `FolderService.loadAll(includeFiles)` (`ReadAll`) and builds nested nodes from `ParentKey` with `expanded=true`; Collapse all collapses loaded nodes keeping children cached; buttons disabled while loading.
  - Files: `app/tree-sample/tree-sample.component.*`, `services/folder.service.ts`.
  - Done when: Expand all shows the full hierarchy in one `ReadAll` request; Collapse all hides children without deleting/re-fetching.
- [x] **P2.7** Refresh — reload root (`isClearPrevData=true`), clear selection/filter/expansion, keep `Show files` setting, show spinner while loading.
  - Files: `app/tree-sample/tree-sample.component.*`.
  - Done when: Refresh shows fresh root list and resets selection/filter.
- [x] **P2.8** Keyboard & accessibility — verify PrimeNG Tree arrow/Home/End/Enter navigation and tree ARIA roles; add `aria-label`/tooltips on icon buttons, label for filter input, headings in details panel; ensure no clickable bare spans remain.
  - Files: `app/tree-sample/tree-sample.component.html/.scss`.
  - Done when: keyboard-only expand/collapse/select works and controls have accessible names.

## P3 — Polish & optional

- [x] **P3.1** Counts/status — subtitle shows root count and loaded node count (e.g. "9 root folders · 42 nodes loaded"); consistent loading indicators for root/children/expand-all.
  - Files: `app/tree-sample/tree-sample.component.*`.
  - Done when: counts update after refresh/expand/collapse/show-files.
- [x] **P3.2** Double-click behaviour — double-click on a folder toggles expand/collapse (single click selects immediately, no 350 ms timer); files double-click selects/no-op.
  - Files: `app/tree-sample/tree-sample.component.*`.
  - Done when: double-click expands/collapses without delay and single click only selects.
- [x] **P3.3** (Optional, only if approved in P0.3) Server metadata enrichment — add `Size`/`ModifiedDate`/`Extension` to `FolderItem`, `FolderBrowser.xml` and `FolderBrowserService` queries; rebuild backend; regenerate `db/folderDB.ts` via `GET /api/folders/ts` (Development); show in details panel.
  - Files: `RIAppDemo.BLL/Models/FolderItem.cs`, `Metadata/FolderBrowser.xml`, `DataServices/FolderBrowserService.cs`, `ClientApp/projects/client-app/src/db/folderDB.ts`.
  - Done when: details panel shows the new fields (or task is explicitly dropped if decision is no).

## P4 — Verification & documentation

- [x] **P4.1** Builds & tests — `npx ng build ClientApp`, `npx ng build ClientApp --configuration production`, `npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless`, `npx ng test ClientApp --watch=false --browsers=ChromeHeadless`; fix regressions.
  - Done when: all pass.
- [x] **P4.2** Unit tests — add `app/tree-sample/tree-sample.component.spec.ts` with a stubbed `FolderService` covering root mapping, lazy children expand, selection/details, filter, show-files reload, expand-all via `loadAll`; run `ng test ClientApp`.
  - Done when: new specs pass alongside existing 6.
- [x] **P4.3** Manual verification via Chrome DevTools MCP — `/tree` root load, multi-level expand, collapse without refetch, selection/details, show files on/off, filter, expand/collapse all, refresh, error toast (stop backend/refresh), keyboard navigation, narrow viewport, network `/api/folders/readroot|readchildren|readall`, console clean (only pre-existing font warnings), `/db/products` and `/about` unaffected.
  - Done when: every acceptance criterion in spec §6 is checked and results noted in **Log**.
- [x] **P4.4** Update docs/tracker — `AGENTS.md` (tree demo notes: `/api/folders`, read-only, per-response GUID keys, `ReadAll` behaviour, `ExProps` export requirement), README if needed; tick all boxes and update progress/log.
  - Done when: docs match the implementation and tracker reflects final state.

## Log

- _2026-12-26_ — Spec and tracker created (all tasks pending).
- _2026-12-26_ — **P0.1 baseline:** `ng build ClientApp` pass; `ng test ClientApp` 6 specs pass (before: old 2-level aqua tree on `/tree`).
- _2026-12-26_ — **P0.3 decisions:** show files default **off** (toolbar switch); Expand all uses **`ReadAll`** (single request, consistent keys); filter is **client-side over loaded nodes** (toolbar input, pure `filterTreeNodes` helper); **single selection** + details panel; **no server metadata enrichment** (P3.3 dropped — `FolderItem`/`FolderBrowser.xml` unchanged); double-click on label toggles folders; `ExProps` slimmed to a minimal item wrapper while keeping the export.
- _2026-12-26_ — **P1/P2/P3 implemented:** `FolderService` now exposes `initPromise`, `loadRoot(includeFiles)`, `loadChildren(parentItem, includeFiles)`, `loadAll(includeFiles)`, `isLoading$`/`error$`, `getFullPath`, and maps `FileSystemObject` → `FolderNodeData`/`TreeNode` (`toFolderNodeData`, `toFolderTreeNode`, `mapFolderItemsToNodes`, `buildFolderTree`); error toasts via `MessageService`; no console noise. `ExProps` slimmed (no dynatree CSS/click timer/ChildDataView). `TreeSampleComponent` rewritten with PrimeNG `p-tree` (lazy `ReadChildren` on expand, cached children on collapse, per-node spinner, `metaKeySelection` true), header/counts, toolbar (filter + clear, Show files switch, Refresh, Expand all, Collapse all), details panel (type, full path, breadcrumb, level, has subfolders, loaded children), empty/error/loading states, keyboard/ARIA, responsive stacked grid. `app.module.ts` imports `TreeModule` and `InputSwitchModule`.
- _2026-12-26_ — **P4 verification:** `ng build ClientApp` pass (dev 6.35 MB); `ng build ClientApp --configuration production` pass (1.74 MB); `ng test jriapp-lib` 341 pass; `ng test ClientApp` 21 pass (`TreeSampleComponent` 10 + `FolderService` mapping 5 + existing 6). Chrome DevTools MCP `/tree`: 9 root folders loaded, lazy expand to depth 7 (`bin\Debug\net8.0\...`), collapse/re-expand cached (no extra request), selection/details/breadcrumb, filter (`appsettings`, no-match empty state, clear), Show files (15 root items incl. files; file details Type File), Refresh (filter cleared, Show files kept), Expand all (78 nodes in one `ReadAll` request), Collapse all + re-expand cached, double-click label toggles, ArrowRight/ArrowLeft keyboard expand/collapse, offline Refresh shows "Folder request failed" toast and keeps previous tree, narrow viewport stacks without horizontal overflow, `/db/products` and `/about` still work; console only pre-existing Inter font WOFF2 warnings. `AGENTS.md` updated with tree demo notes.
