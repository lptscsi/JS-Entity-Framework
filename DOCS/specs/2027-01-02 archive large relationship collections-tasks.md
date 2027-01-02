# Large archive relationship collections execution

Planned against `ae85755`. Read the [implementation spec](2027-01-02%20archive%20large%20relationship%20collections.md) before starting.

```text
/goal Implement "DOCS/specs/2027-01-02 archive large relationship collections.md" following "DOCS/specs/2027-01-02 archive large relationship collections-tasks.md". Execute phases 0 through 7 sequentially. Update the checklist and execution log after each phase. Verify with automated tests, PostgreSQL plans, production browser measurements and Chrome DevTools MCP on desktop and mobile. Use isolated disposable data. Preserve existing workflows and user changes. Fix regressions and repeat failed checks. Leave unverified tasks open and report blockers. Do not commit or push.
```

On resumption inspect the diff and log, then continue with the first incomplete task. Check each item only after verification. Record the command, fixture, outcome and evidence location for each phase. Keep sanitized artifacts under `DOCS/archive-large-collections-verification/`. Exclude credentials, cursors and personal data.

## 0. Baseline and fixtures

- [x] 0.1 Record HEAD, local changes, services, tool versions, test results, production sizes and current feature settings. Follow [fixture isolation instructions](2027-01-02%20messaging%20library%20extraction-tasks.md) for rollback, worker and browser-write databases.
- [x] 0.2 Extend ArchiveScale.ps1 with the spec fixtures. Verify expected counts, ordered IDs and move histories independently. Preserve existing scale modes.
- [x] 0.3 Capture old branch, filter, graph, history and write plans and timings. Separate ordinary, 100k and near-million parents. Record timeouts.

## 1. Maintain trustworthy counts

- [x] 1.1 Add fresh-install and upgrade SQL, readiness checks, revisions and scoped summary reads. Compare every ready count to the visible page predicate in both directions.
- [x] 1.2 Exercise concurrent writes, retries, moves between shared parents, visibility changes, deletion, restoration, duplicate rejection and batch rollback. Verify no hidden counts.
- [x] 1.3 Interrupt and resume a backfill during writes. Simulate missed notifications, replay and drift. Verify reconciliation, atomic publication and safe unknown totals.

## 2. Support indexed navigation and filtering

- [x] 2.1 Test old requests and new first, last, before, after and target seeks. Traverse a static branch both ways and compare every ID with the reference order, including ties and nulls.
- [x] 2.2 Verify filters, special characters, invalid combinations, hidden targets and stale or cross-branch tokens. Repeat after edits, schema publication and projection repair.
- [x] 2.3 Inspect deep, reverse, sparse and empty plans. Add scoped indexes where necessary and retest. Verify bounded requests and existing offset limits.

## 3. Combine tree navigation with a virtual grid

- [x] 3.1 Test threshold and unknown-count behavior, window eviction, reversal, request sharing, cancellation, stale responses, cache and DOM limits.
- [x] 3.2 Verify keyboard, touch, accessible paging, End and indexed seek, scroll restoration, error recovery and no full-sized client array.
- [x] 3.3 Test all link actions, including a move from 100,000 to 99,999 children. Confirm both parents, reverse links, focus, drafts, conflicts and lost-response recovery after reload.

## 4. Aggregate the record graph

- [x] 4.1 Exercise paging of groups and members, counts, collapse, refocus and opening the matching grid. Test capacity with cycles and shared records.
- [x] 4.2 Assert both canvas limits, keyboard parity, no writes from synthetic groups, no schema record reads and working table fallback on lazy-load failure.

## 5. Bound history work

- [x] 5.1 Backfill and compare endpoint events against legacy results on both sides of repeated moves. Test concurrent updates, replay, deduplication and recovery.
- [x] 5.2 Verify cursor pages, legacy clients, lazy edge reads and as-of labels before and after moves, deletion and rename. Inspect SQL command counts and deep history plans.

## 6. Verify performance and correctness

- [x] 6.1 Build the Release solution and run data-service tests with both archive fixtures plus messaging tests. Record skipped suites. Stop the dependent dev server before rebuilding jriapp-lib. Build ClientApp for production, run both ChromeHeadless suites and restore previous service state.
- [x] 6.2 Extend ArchiveBrowser.cjs and execute every phase 6 budget with five users. Save raw sanitized samples, p95, cold runs, SQL plans, request counts, resource trends, hot-parent write costs and rebuild times.
- [x] 6.3 In Chrome DevTools MCP inspect desktop 1440x900 and touch 390x844. Capture first and last windows, filter, move, graph and history. Check focus, accessibility tree, network, console and responsiveness. Run the 100-cycle retention test.
- [x] 6.4 Recheck the archive table, designer and unrelated demos. Resolve regressions and repeat affected measurements.

## 7. Release and reversal

- [x] 7.1 Exercise mixed client and server versions, partial readiness, feature switches and rollback after committed writes. Verify preserved links and history, rebuild and reenable.
- [x] 7.2 Update user and operator guides, architecture notes and verification report. Compare measured results with every budget and record outstanding risks before recommending rollout.

## Execution log

| Phase | Revision and fixture | Checks and evidence | Outcome and open issues |
|---|---|---|---|
| Planning | ae85755 | Specification only | Implementation pending |
| 0 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Baseline suites and small fixture verified. Full scale load in progress. |
| 0 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Both fixture sizes and legacy plans verified. Browser baseline recorded. |
| 1 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Counts installed and checked. Concurrent writer and recovery coverage remains open. |
| 1 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Concurrent rollback and restart without notifications verified. Reconciliation is currently operator-triggered. |
| 2 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | ID seek and End verified. Broader filter and traversal tests pending. |
| 2 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Round trips and seek plans passed. Extended publication and filter coverage remains open. |
| 3 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Production grid checked in DevTools. Extended keyboard, eviction and mutation coverage pending. |
| 4 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Aggregate and bounded expansion verified. Broader graph regression verification in phase 6. |
| 5 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Backfill complete. Cursor and move regression tests passed. Stress measurements pending. |
| 3 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Grid, keyboard, touch, scroll, recovery and link actions verified. |
| 4 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Group pages, caps, synthetic isolation, designer and fallback passed. |
| 5 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | All 40 moves and replay verified. |
| 6 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Benchmarks, regression suites and Chrome DevTools checks passed. Existing bundle warning remains. |
| 2 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Confirmed stale cursor rejection after repair and committed edit plus publication, wildcard and cross-branch checks. |
| 5 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Verified eager and lazy history, historical names, delete and moves with indexed plans. |
| 7 | ae85755 | [Evidence](../archive-large-collections-verification/README.md) | Compatibility, rollback and scheduled reconciliation verified. Demo ready with documented deployment limits. |
