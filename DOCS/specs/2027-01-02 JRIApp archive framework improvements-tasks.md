# JRIApp archive implementation and verification

Follow the [specification](2027-01-02%20JRIApp%20archive%20framework%20improvements.md). Implemented on 2027-01-02. See the [verification report](../archive-verification/README.md) for measurements and [integration guide](../archive-framework.md) for examples. Unchecked rows have partial evidence.

## Implementation and proof

| Done | Deliverable | Required evidence |
|---|---|---|
| [x] | Baseline at `69028ed` | Capture metadata, query and save envelopes, request counts, context creation, heap and timings before changes. Use synthetic data. |
| [x] | Versioned metadata | Concurrent users with different visibility and navigation never share incompatible fields. Rename, remove and retype fields during editing. Reject stale submits before binding and during a publication race. Historical forms remain readable. A repair invalidates traversal without invalidating compatible forms. |
| [x] | Typed extensions | Round-trip typed request and response data through actual HTTP. Test absent, malformed, conflicting and unknown parameters. Compile a negative TypeScript fixture for incorrect extension types. |
| [x] | Cursor paging | Compare all rows with a reference projection in both directions. Cover ties, nulls, search beyond page one, typed filters, empty and final pages, sizes 0/1/100/101, offsets 10,000/10,001, changed scope, expired cursors and optional count consistency. |
| [x] | Independent results | Load two pages of one set concurrently and finish in reverse order. Edit overlapping rows. Submit one and reject the other. Assert isolated payloads, original values and selection. Dispose during load and verify no stale activation. No new live context or descriptor clone per page. |
| [x] | Public editing | Create, edit, clear, cancel and delete catalog, record and link rows. Verify defaults, generated UUIDs, revision reconciliation and forbidden key changes. Fail one row in a multi-row save and prove complete rollback with no worker signal. |
| [x] | Structured failures | Assert one event and one typed rejection per failed submit, including handled events. Check field paths, conflict codes, retained drafts, explicit resubmission and no duplicate writes on transport failure. |
| [x] | Lazy associations | Verify one request on first expansion, no duplicate concurrent load, no per-row fan-out, both directions, cycles, shared children, changed creator names and deleted parents. Verify existing Customers and Dynamic views. |
| [x] | PostgreSQL provider | Run identical fixtures through the original handler and provider. Compare IDs, values, order, totals, continuation and errors. Test a second mapping, unsupported filters, hostile input, cancellation, index use and bounded materialization. |
| [ ] | Compatibility | Exercise old client/new server, new client/old server and new/new. Check generated clients, Products, Customers, Dynamic, folder tree, rollback and running worker recovery. |

## Automated gates

Run the following from the repository root. Add focused .NET contract and integration tests, library specs and archive service/component specs alongside the existing suites. Use bounded asynchronous waits. Stop the Angular dev server before rebuilding the library.

```powershell
dotnet build AngularTest.sln -c Release
dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj -c Release
dotnet test RIAPP.Messaging.Tests/RIAPP.Messaging.Tests.csproj -c Release
Push-Location ClientApp
npx ng build jriapp-lib
npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless
npx ng test ClientApp --watch=false --browsers=ChromeHeadless
npx ng build ClientApp --configuration production
Pop-Location
```

Run the data-service suite again with `JRIAPP_TEST_ARCHIVE` and `JRIAPP_TEST_ARCHIVE_WORKER` pointing to separate disposable local databases. Follow the [fixture instructions](2027-01-02%20messaging%20library%20extraction-tasks.md). Keep committed worker edits away from the rollback-only baseline. Record skips separately. A skipped archive integration test leaves its gate open.

## Browser and scale verification

Before collecting the baseline, add a deterministic small-fixture option to `ArchiveScale.ps1`. Its current loops hard-code one million records and five million links. Preserve those defaults. For the small run generate 10,000 records and 50,000 links, including seed rows. Verify actual counts and endpoint integrity. Use the same fixture generator for both revisions.

Run the API and Angular application against isolated fixtures. Capture network traces and screenshots for desktop and mobile. Browse, search, sort, traverse relationships, return via breadcrumbs, pick an endpoint, edit, publish from a second session, resolve a conflict and open history. Confirm the new path uses typed envelopes and public APIs. Inspect the archive source for per-page context creation, metadata cloning, direct aspect calls and submission error interception.

Use the [existing scale protocol](2027-01-01%20archive%20scalability%20and%20database-side%20paging.md) and `RIAPP.DataService.Tests/ArchiveScale.ps1` on dedicated scale databases. Compare 10,000 and 1,000,000 records with identical seed, indexes, machine, browser and build settings. Run five concurrent users, ten warm-ups and at least 100 measured operations per scenario. Measure browser action through rendered result. Report cold start, HTTP time and exact counts separately.

Times in ms for 10k / 1M. Paging shows the slower direction. History covers a contract with ordinary fanout.

| Warm browser p95 | Target | Baseline | Candidate | Verdict |
|---|---|---|---|---|
| Initial 50 rows | <300 ms | 52.1 / 51.7 | 50.8 / 50.9 | Pass |
| Next and previous, including deep pages | <200 ms | 57.6 / 52.5 | 51.9 / 47.5 | Pass |
| Indexed search | <300 ms | 46.7 / 45.1 | 46.3 / 41.1 | Pass |
| Relationship drill-down | <300 ms | 37.1 / 34.4 | 35.0 / 34.9 | Pass |
| Cached breadcrumb return | <50 ms and zero requests | 29.1 / 28.9 | 29.2 / 29.7 | Pass |
| Single record save | <300 ms | 79.6 / 78.6 | 78.9 / 78.4 | Pass |
| History, 20 events | <300 ms | 90.5 / 64.7 | 64.7 / 64.4 | Pass |

After 1,000 page changes verify at most 20 active breadcrumb pages and five recent pages, stable retained heap and no disposed result listeners. Record network bytes, SQL calls, rows read, buffer use, API memory and representative `EXPLAIN (ANALYZE, BUFFERS)` plans. Verify partition pruning, selective index use and no full-history scan per page. Report each fixture separately.

## Release decision

- [x] Attach the automated totals, compatibility matrix, browser evidence and before/after measurements. Document how to reproduce each run without credentials.
- [ ] Explain regressions and missed targets, including any inherited baseline misses. Keep failed or unmeasured gates open. Re-run affected scenarios after fixes.
- [x] Confirm the archive no longer needs the targeted workarounds on the new path. Publish usage examples, rollout and rollback instructions in the framework and archive documentation.
- [x] Record the final decision with revision and date. Require passing correctness, compatibility, resource bounds and browser targets before declaring the migration verified.
