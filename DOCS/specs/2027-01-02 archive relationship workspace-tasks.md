# Archive relationship workspace execution

Status: implemented and verified for the demo. Start from the [implementation spec](2027-01-02%20archive%20relationship%20workspace.md). Baseline at planning time is `9e12410`. Record the actual starting revision before making changes.

## Goal

```text
/goal Implement "DOCS/specs/2027-01-02 archive relationship workspace.md" end to end using "DOCS/specs/2027-01-02 archive relationship workspace-tasks.md". Execute phases 0 through 7 in order, updating the checklist and evidence after each phase. Preserve the existing archive table and ElarHSM source. Run automated tests and verify desktop and mobile in Chrome DevTools MCP against disposable data. Fix regressions and repeat failed checks. Report remaining gaps honestly. Do not commit or push.
```

On resumption inspect the current diff and execution log. Continue from the first incomplete task. A checked box requires a working result and recorded evidence. Keep failed or unmeasured checks open. Use the existing application theme and the repository AGENTS.md conventions.

## 0. Baseline and fixtures

- [x] 0.1 Record branch, revision, dirty files, running services, Angular versions, browser version, initial production bundle and baseline tests. Preserve unrelated work.
- [x] 0.2 Follow the [fixture instructions](2027-01-02%20messaging%20library%20extraction-tasks.md). Keep rollback-only, committed worker and browser-write databases separate. Apply create-archive.sql then seed-archive.sql to empty disposable databases. Override ConnectionStrings__DBConnectionStringADW only for the test host. Leave the user's demo data untouched.
- [x] 0.3 Capture table, search, shared contract, picker, history and cached return. Record current HTTP counts. Prepare a cycle, an empty branch, an employee with incoming links, a duplicate attempt and a parent with more than 100 children. Use synthetic data and separate browser contexts for conflicts.

## 1. Canvas

- [x] 1.1 Inventory ElarHSM files reused or adapted, their dependencies and ownership. Verify ng-diagram compatibility and lazy loading in a production build. Document any necessary substitute.
- [x] 1.2 Implement typed presentation controls, edge routing and cycle-safe positioning. Unit test stable IDs, parallel and reverse arrows, a self-reference, viewport restoration, resizing and disposal. Confirm zero imports from ElarHSM projects or generated services.

## 2. Schema

- [x] 2.1 Open the designer, switch navigations and inspect the root, entity fields and direction labels. Assert no record reads on opening the designer. Verify layout reset, malformed preferences and isolation between navigations.
- [x] 2.2 Draw a connection and repeat by keyboard. Cancel without a write, then create, replace and retire an unused definition. Verify replacement identity after reload. Reject duplicates, stale revisions and retirement with active links. Confirm no loss of records or open drafts.

## 3. Shared data access

- [x] 3.1 Implement independent, cancellable branch results and shared request ownership. Test reverse completion order, collapse during load, one request for two consumers, last-owner cleanup and no changes to the underlying table selection.
- [x] 3.2 Prove exact junction lookup against the seeded shared child in both directions. Document whether the existing API suffices. If extending it, test legacy clients, old server fallback, duplicate and hidden endpoints, paging parity and bounded SQL plans.
- [x] 3.3 Test generation repair, schema publication and workspace changes. Discard obsolete results, reset stale cursors and preserve draft values. Exercise cache limits with no silent eviction of edits.

## 4. Tree

- [x] 4.1 Add tree navigation and the details panel. Test a shared child under both parents, a cycle that returns to an ancestor, a leaf and a depth of 20. Confirm expansion is local to the occurrence.
- [x] 4.2 Traverse forward and backward across three pages and search beyond page one. Verify retry, collapse, selection, scroll, keyboard navigation and a zero-request return to a retained branch. Open Edit and History from details.

## 5. Writes

- [x] 5.1 Link an existing record, create and link a new one, move one shared edge and unlink it. Check the original and new junction IDs and revisions, inverse links, creator label, unaffected parent, unchanged document and record revisions, history and persistence after reload.
- [x] 5.2 Verify cancel does no write. Reject invalid endpoints, hidden records, duplicate links and stale revisions. Force failure between two saves if used and verify retry creates no second record. Simulate an interrupted response and check that no write is automatically replayed.
- [x] 5.3 Edit the same link from two browser contexts. Verify the second editor retains a draft, sees a conflict and must explicitly resubmit. Publish a schema while a record editor is open and repeat.

## 6. Record graph and gestures

- [x] 6.1 Open Graph at the selected record, expand incoming and outgoing groups and refocus. Confirm the shared contract renders once with two edges. Verify cycles terminate, distinct labels remain visible, partial counts are honest and loaded-node search issues no network request.
- [x] 6.2 Check drag preview, Escape, invalid drops, explicit Link versus Move, keyboard and touch equivalents. Dragging a card for layout must never mutate a relationship. Verify readable details at 390x844 and 1440x900, keyboard focus return and an accessible connection list.

## 7. Verification and handoff

- [x] 7.1 Run the commands below. Record totals, skips, bundle changes and warnings. Resolve regressions. Recheck Products, Customers, Dynamic, folder tree and the existing archive table. Confirm graph download failure leaves table operations available.
- [x] 7.2 Use Chrome DevTools MCP to inspect network, console, accessibility and screenshots for both viewports. Save sanitized evidence under `DOCS/archive-relationship-verification/`. Capture the designer, both parents of a shared record, a move confirmation and conflict recovery.
- [x] 7.3 Use the [scale procedure](../archive-verification/README.md) on dedicated 10k and 1M fixtures. Repeat the existing table budgets. Measure branch expansion and one neighborhood page separately using five users, ten total warm-ups and 100 measured actions each. Proposed warm p95 targets are under 300 ms for one branch, under 500 ms for a graph page and under 50 ms for a cached return with zero requests. Report cold diagram download separately.
- [x] 7.4 After 1,000 expand, collapse and refocus operations verify at most 20 retained relationship pages, 100 graph nodes and 200 arrows. Record request counts, retained heap and listeners every 100 operations after GC. No per-row reads, recursive prefetch or sustained growth from disposed views. Verify the table's existing cache bounds independently.
- [x] 7.5 Update `DOCS/archive.md` and add a release decision. Rehearse disabling the views after a committed link edit. Verify it remains visible in the table and history. Remove only fixtures created for this run and restore any previously running dev services.

## Commands

Run from the repository root. Stop the Angular dev server before rebuilding jriapp-lib and restore it afterwards. Use the fixture environment variables JRIAPP_TEST_ARCHIVE and JRIAPP_TEST_ARCHIVE_WORKER from step 0.2. Run focused tests during each phase and the complete suite at handoff.

```powershell
dotnet build AngularTest.sln -c Release
dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj -c Release
dotnet test RIAPP.Messaging.Tests/RIAPP.Messaging.Tests.csproj -c Release
Push-Location ClientApp
npm ci
npx ng build jriapp-lib
npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless
npx ng test ClientApp --watch=false --browsers=ChromeHeadless
npx ng build ClientApp --configuration production
Pop-Location
git diff --check
```

## Execution log

Append a row after each phase. Record exact reproduction steps and evidence for any exception. Mark verified only when the required gates pass.

| Phase | Revision and date | Result and test totals | Evidence | Remaining issues |
|---|---|---|---|---|
| Planning | 9e12410, 2027-01-02 | Spec prepared | Repository inspection | Implementation pending |
| 0 | 9e12410 + working tree, 2027-01-02 | main, only two untracked specs. Existing API and Angular running. Angular 19.2, PrimeNG 19.1, Chrome 159, 2.15 MB production. 95 backend, 346 library, 112 app passed. | ArchiveBrowser smoke and review passed, 24 requests including initialization, zero for cached return. Separate rollback, worker, browser, review and scale fixtures. Seed UUID ending 16 has links 12 and 13 at revision 1. Added reverse references cycle and second navigation on browser fixture. | Scale generation running |
| 1 | 9e12410 + working tree, 2027-01-02 | ng-diagram 1.4.0 Apache 2.0, Angular >=18. Production designer lazy JS 340.87 kB, initial 2.23 MB. 114 app tests passed. | Chrome MCP rendered five cards and eight arrows. diagram.spec covers parallel, self and reverse links and layout. Original presentation code based on ElarHSM graph-canvas and layout interaction patterns. No ElarHSM code, routing, import store or API dependencies copied. | Recheck gestures and teardown in phase 7. |
| 2 | 9e12410 + working tree, 2027-01-02 | Designer loaded only JS. Chrome switched contexts and created #9, replaced with #10, retired it, and rejected retirement of an active definition. | Chrome DevTools MCP against independent seed with reverse edge and second navigation. | Complete gesture and conflict coverage in end-to-end pass. |
| 3 | 9e12410 + working tree, 2027-01-02 | 116 app, 95 backend tests passed. Independent pooled pages retain consumers and abort on last release. | branches.spec and RelationshipPagingKeepsNumericEdgesAndUuidEndpoints. Exact SourceId and TargetId equality returns two distinct revisioned junctions for the shared child. Existing API sufficient, no per-row queries. | Exercise publication and stale generation through UI. |
| 4 | 9e12410 + working tree, 2027-01-02 | Lazy record tree and details, scoped Edit and History. | Chrome opened case 7, contract 16, both parents, Jump to ancestor and original history. Branch depth capped at 20. | Exercise paging, refocus and mobile keyboard in final verification. |
| 5 | 9e12410 + working tree, 2027-01-02 | Chrome moved junction 13 to case 9 and rejected a second stale editor. Link 12 remained at revision 1. Linked case 7 again and logically deleted only 13. Created and linked a new contract via two explicit saves. | PostgreSQL check and move.jpg, conflict.jpg. ArchiveBrowser review passed publication with explicit reapply. | Repeat recovery and interrupted-response probes in phase 7. |
| 6 | 9e12410 + working tree, 2027-01-02 | MCP verified shared contract, two parent arrows, zero-request find, desktop and touch layout. Corrected missing paths by remounting the canvas on structural changes. | parents.jpg, designer.jpg and mobile.jpg. All eight schema paths render after reset. | Run gesture tests and optimize narrow graphs. |
| 7 | 9e12410 + working tree, 2027-01-02 | Release and Angular production passed. 95 backend + 18 messaging + 346 library + 122 client tests passed, two unrelated skips. 1000 cycles, 209 listeners. All measured warm targets passed. | [Verification report](../archive-relationship-verification/README.md) includes measurements, browser evidence and rollback. Keyboard, drag, conflict, interrupted link retry, three-page search, reset and fallback passed. Removed six disposable databases and restored dev services. | Demo only. Bundle and CSS warnings documented. |
