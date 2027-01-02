# Archive large relationship collections

Proposed implementation based on `ae85755`. Follow the [execution checklist](2027-01-02%20archive%20large%20relationship%20collections-tasks.md) in order. Extend the [relationship workspace](2027-01-02%20archive%20relationship%20workspace.md) and preserve the [archive paging decision](../adr/0001-archive-scalability.md).

## Outcome

A user opens a case with 100,000 visible contracts, sees the exact branch size, finds a specific contract by reference, reviews its other parents and moves one link. Returning to the case shows 99,999 contracts and retains the user's position near the changed row. The graph summarizes the collection. History explains the move from either case. None of these actions requires downloading the full collection.

The [previous production browser measurements](../archive-relationship-verification/README.md) at one million records and five million links reported warm p95 of 41 ms for branch expansion, 32.3 ms for cached return and 146 ms for a graph neighborhood. These measure bounded pages. The [separate history stress test](../archive-verification/README.md) exceeded 12 seconds on a case with nearly a million links. Measure both workloads independently.

## 0. Establish reproducible workloads

Extend `RIAPP.DataService.Tests/ArchiveScale.ps1` with deterministic parents containing 0, 1, 50, 51, 100, 101 and 100,000 visible children plus a near-million stress case. Include high incoming degree, shared children, cycles, duplicate labels, nulls, deleted and Correction records, skewed search matches and repeatedly moved links. Publish expected IDs, counts and event sequences from an independent SQL reference query on the fixture. Keep a small CI-sized equivalent. Record existing behavior before changing code.

## 1. Maintain trustworthy counts

1. Extract the membership and visibility rules from `ArchivePage.Relation` and the current record projection. Define a branch by navigation, selected record, definition and direction within the active projection generation. Count distinct visible related records under exactly the page predicates. Keep structural link counts for integrity checks separate. Recheck access on every read. Only share counts across equivalent visibility scopes.
2. Add versioned PostgreSQL summary rows keyed by branch, with a bigint count, change revision and readiness state. Use indexed batch lookups for the visible page. Remove the 51-link probe on the ready path. An absent row means zero only for a complete generation. Show an unknown total with a continuation indicator during recovery or for unsupported visibility scopes. Never expose a structural count as a visible total.
3. Derive deltas from committed-state transitions within the same transaction as the authoritative write. Cover both directions, old and new endpoints, visibility changes, restore, retirement and bulk operations. Count first and last qualifying membership once. Lock affected keys in deterministic order, combine batch deltas and reject underflow. Failed revisions, duplicate attempts, retries and rolled-back batches must leave no extra deltas. For large visibility changes invalidate affected summaries atomically before deferred recomputation.
4. Ship additive upgrade SQL alongside `DOCS/postgresql/create-archive.sql`. Install transactional change capture before backfill. Build shadow generations in resumable batches using a consistent snapshot and replay committed changes exactly once. Fence writers briefly at cutover, drain pending changes, reconcile against authoritative SQL and publish atomically. Avoid using sequence allocation order as commit order. Reuse the archive worker and messaging wake-ups with durable database checkpoints, restart and periodic reconciliation. Apply this process to every derived store below. Measure lock waits, storage and write overhead on hot parents.

## 2. Support indexed navigation and filtering

1. Extend `ArchivePage.cs` through opt-in typed JRIApp requests. Keep existing clients and `PostgresPageProvider` defaults working. Return up to 100 rows (default 50), previous and next cursors, readiness, optional visible total and branch revision. Read rows and metadata consistently. Preserve the existing one-page and 10,000 offset limits. Avoid exact filtered counts on the interactive path. Label filtered windows separately from the branch total.
2. Support first, last, before, after and seek to an indexed value or record ID within the branch. Use deterministic order with explicit collation, null placement and UUID tie-breaker. Reverse both order and null placement for backwards reads, then restore display order. Bind signed tokens to scope, direction, criteria, ordering, schema, generation and revision. Reject mismatches and refresh around the surviving selection or nearest key. Check membership before returning a target. Invalidate affected windows after writes, sort-field edits, publication and repair. Ignore late responses.
3. Offer reference equality, text prefix, date ranges and discrete values on published, ready indexed fields of compatible types. Validate operators, types, field IDs, length and clause limits server-side. Parameterize values and escape literal prefix characters. Disable unsupported combinations with a reason. Debounce input, cancel obsolete requests and provide clear filters. Keep local graph find separate.
4. Verify forward and reverse partial link indexes and typed value indexes with sparse and dense matches. If global ordering plus membership checks scans unrelated rows, add a branch-scoped read projection keyed by branch, normalized sort value and record ID for supported orders. Maintain it under the same validity rules as counters. Gate available filter and order combinations on measured plans. Avoid unbounded scans for missing values, deep seeks and last-page reads.

## 3. Combine tree navigation with a virtual grid

Keep the PrimeNG tree for context and small branches. In `relationships/browser.component` open a collection panel for more than 100 visible records or an unknown size, with a manual grid action for any branch. Keep the parent and direction visible. Preserve the tree depth limit of 20. On narrow screens show one panel at a time with a Back action.

Use a sliding window of cursor pages in `branches.ts` and `archive.service.ts`. Render fixed-height rows with overscan, at most 100 data rows in the DOM. Cache at most 20 pages across branches, including prefetched pages. Share identical loads, allow one adjacent prefetch per active grid and cancel on navigation. Evict distant pages while preserving the first visible record and pixel offset. Keep selection by stable ID and path. Dispose detached views and listeners.

Scrolling crosses page boundaries in either direction. The scrollbar represents the loaded window. Offer Home, End, search and seek by indexed value for distant jumps. A user can reach the last contract directly. Arbitrary ordinal jumps such as row 90,000 are outside this version. Never allocate a placeholder per child or walk all prior pages. Provide keyboard paging, accessible status announcements, focus restoration, loading, empty, retry and explicit Previous and Next controls.

Route edit, Link, Move, Unlink and Create and Link through existing previews, revision checks and recovery. Update all affected paths after confirmation. Preserve drafts and distinguish a lost response from a rejected write. If removal empties a page, select the closest remaining row or return focus to the parent.

## 4. Aggregate the record graph

In `relationships/diagram.ts` and `canvas.component.ts` represent large branches as labeled groups by definition and direction. Include the visible count or unknown indicator. Page the groups themselves when necessary. Expand one bounded member page on demand, show remaining results and offer Open collection with the same criteria. Keep a group for undisplayed members or label the full total explicitly.

Count groups and connectors against the existing 100-node and 200-edge caps. Compute capacity before requesting members. At capacity offer collapse or refocus. Deduplicate records by ID, preserve distinct directed links and handle cycles without recursive loading. Give synthetic groups separate identities and exclude them from record mutations and drop targets. Mirror navigation in the accessible connections list. Keep the schema designer independent and verify it issues zero record queries.

## 5. Bound history work

Replace the interactive union over all incident edge versions in `ArchiveHistory.History` with a rebuildable endpoint event index. Store one entry per affected record and change ID, including record revisions and both previous and current endpoints of each edge change. Deduplicate shared endpoints within one change. Preserve source revision references, existing event order and historical labels. Index by record and descending event order with a unique tie-breaker. Use the same derivation for transactional writes and backfill from immutable revisions, including the successor that moves a link away.

Add cursor history to `ArchiveController` while preserving legacy offset and Edges contracts. Fetch 21 entries to display 20. Defer `HistoricalEdges` until a user expands an event. Page 50 as-of links by edge ID and pin every continuation to the same event. Batch historical label reads. Verify predecessor validity, deletion boundaries and moved-away links against the old query. If expired revisions dominate as-of scans, index endpoint validity intervals and measure again. Keep the old read path available during rebuild. Never rewrite source history.

## 6. Verify performance and correctness

Extend `RIAPP.DataService.Tests/ArchiveBrowser.cjs`. Run the production application with five independent sessions, two warm-ups and 20 measured actions per session per scenario. Record cold runs separately. Measure from user input through populated rows or completed graph paths and the following paint. Report failures and timeouts with the sample counts. These are proposed warm p95 acceptance limits on the 100,000-child fixture.

| Rendered action | Limit | Additional check |
|---|---:|---|
| Open branch with count | 300 ms | No per-row count calls |
| Cached return without invalidation | 50 ms | Zero requests |
| Adjacent uncached window | 200 ms | One demand read |
| End, indexed seek or filter | 300 ms | No intervening page traversal |
| Graph group or member page | 500 ms | Both graph caps respected |
| History first or next page | 500 ms | No automatic edge reads |
| Expand historical links | 500 ms | One bounded edge request |

Repeat history on the near-million case with the same limits. Recheck prior table and small-branch budgets. Capture PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)`, rows visited, response bytes, request counts, API memory, browser heap after collection, listeners, DOM size and scroll traces. Compare first, middle and last windows and no-match searches. Require stable cache bounds and no accumulating detached views across 100 open/scroll/close cycles. Record write latency and rebuild duration alongside read gains. Keep failed or unmeasured gates open.

## 7. Release and reversal

Deploy additive database changes and compatible writers first. Backfill, reconcile and advertise ready capabilities before enabling new reads. Test old and new clients against both server versions. Enable grid, aggregation and optimized history independently on disposable data first. Disable affected features on count drift, stale results, missing events or budget failures. Restore paged browsing and legacy history, or use `/archive?relationships=off` for the table. Preserve committed writes and source revisions. Mark projections stale before reverting writers that bypass maintenance and rebuild before reenabling. Document operator steps, user navigation and remaining limitations.
