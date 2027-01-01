# Archive scalability and database-side paging tasks

[Implementation specification](2027-01-01%20archive%20scalability%20and%20database-side%20paging.md)

**Status** Applied to the demo. Remaining validation and performance work is tracked below.

## Foundation

- [ ] **S1. Baseline and fixtures** (sections 1 and 7). Add the guarded scale generator and a small deterministic reference fixture. Record current query counts and memory on a safe sample. Verify the generator refuses the live database.
- [x] **S2. JRIAPP contract** (section 3, after S1). Prove query parameters, optional totals, continuation metadata, cancellation and error handling over HTTP. Lock down paging limits and typed filter semantics with tests.
- [x] **S3. Projection storage** (section 2, after S1). Update the two existing SQL files. Add generation ownership, partitions, composite references, status and traversal indexes. Verify all 72 seeded records match the converter and all 125 links remain visible.
- [x] **S4. Transactional writes** (after S3). Maintain active projections and pending change IDs on every mutation. Test no-ops, restores, deletes, failed batches, conflict tokens and a rebuild from history.

## Queries and UI

- [x] **Q1. SQL paging** (after S2 and S4). Implement numbered pages, bidirectional cursors, typed filters, stable ordering and optional counts. Verify the reference result across every page and reject invalid cursor reuse.
- [x] **Q2. Relationship queries** (after Q1). Page both traversal directions, batch visible summaries and resolve creator labels. Verify high fan-out, shared children, moved edges and no per-row queries.
- [x] **Q3. Bound secondary reads** (after Q1). Page inspection, deleted records, correction queues, historical lists, links and pickers. Verify visibility and bounded payloads for all endpoints.
- [ ] **U1. Archive navigation** (after Q2 and Q3). Replace preload and client filtering with server search and paging. Cache isolated ancestor pages, dispose evicted contexts and ignore stale responses. Prove zero-request breadcrumb return and bounded memory through cycles.
- [x] **U2. Editing and selection** (after U1). Refresh affected pages, handle disappearing edges and retain unsaved edits. Verify page-scoped selection, 20-row atomic upgrades and retry after conflict on desktop and mobile.

## Schema evolution

- [ ] **I1. Index policy** (after S3). Add draft policy controls, versioned metadata, safe typed expressions and search capability discovery. Test rename, retype, invalid data, missing extensions and Cyrillic search.
- [x] **J1. Durable worker** (after S4). Add job leases, checkpoints, bounded conversion, pending-change replay, progress, cancellation and recovery. Verify duplicate workers and restart mid-batch.
- [ ] **I2. Online index lifecycle** (after I1 and J1). Build compatible partition indexes before activation. Recover interrupted builds and measure disk use, write cost and representative plans.
- [ ] **J2. Publish and recover** (after J1, I2 and U2). Integrate designer progress and confirmation, validate preview freshness and switch generations atomically. Exercise concurrent writes, failed cutover, stale clients, historical reads and safe cleanup.

## Release

- [ ] **V1. Regression and scale runs** (after J2). Run the section 7 correctness suite, then benchmark all seven scenarios on the full fixture. Attach p95, cold timings, plans, resource figures and any misses.
- [x] **D1. Documentation and sign-off** (after V1). Verify clean installation using only the two scripts. Update the walkthrough and operator guidance. Record actual results separately from targets and leave unmet gates open.

## Evidence from 2027-01-01

Ran the opt-in [fixture generator](../../RIAPP.DataService.Tests/ArchiveScale.ps1) against PostgreSQL 15.5 in local Docker. It created 1,000,000 current records and 5,000,000 active relationships. The scale run used the initial unindexed seed, then added a B-tree on Reference by publishing a draft for 999,942 contracts. A paused and restarted worker resumed from its checkpoint. The final small seed includes sortable fields from installation. All 72 projections were present.

The optimized Angular build ran in five Chrome frames sharing one tab and renderer. Each scenario had two warmups per frame and 20 measured iterations per frame. Results include UI updates through layout. The shared main thread can increase latency. The separate single-frame check had 20 samples.

| Scenario | Five frames p95 ms | One frame p95 ms | Target ms |
|---|---:|---:|---:|
| Open contracts | 338 | 64 | 300 |
| Next page | 365 | 73 | 200 |
| Indexed lookup including debounce | 525 | 143 | 300 |
| Follow a case link | 333 | 63 | 300 |
| Return by breadcrumb | 8 | 8 | 50 |
| Edit and save a case | 471 | 52 | 300 |
| Contract history | 249 | 52 | 300 |

A separate five-client HTTP run with 100 warm samples per operation measured p95 of 21 ms for offset 10,000, 12 ms for the following cursor page, 14 ms for a relationship page and 13 ms for exact indexed lookup. A PostgreSQL ID-only seek past 800,000 used one partition, an index-only scan, four buffers and 0.51 ms execution time. Verified exact lookup, 10 + 4 contracts, both sort directions, stale criteria rejection, zero network requests on cached return and a 390 px viewport. Backend tests passed 75 with two unrelated opt-in skips. ChromeHeadless passed 110.

### Remaining checks

- S1 and V1. Collect comparable cold measurements, heap and process memory over 1,000 page changes, a 10,000-record baseline and independent browser runs. Five UI targets remain above budget. The browser benchmark preceded the final sorted-field cursor fix. Its Next measurement used ID ordering.
- U1. Stress cache eviction during repeated context switches. The implementation retains at most five non-ancestor pages and 20 active levels.
- I1 and I2. Exercise optional pg_trgm support, interrupted concurrent DDL and replacement index cost at scale. B-tree activation was measured.
- J2. Test failed activation and worker termination during index creation with concurrent writes. Scanning restart, replay, stale preview and rollback paths were exercised.
