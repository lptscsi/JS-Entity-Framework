# ADR 0001 - Page the archive from a versioned PostgreSQL projection

**Status** Accepted for the archive demo on 2027-01-01. Production capacity remains unverified.

## Context

The archive must let users browse millions of records and relationships while administrators change field names, types and validation rules. Earlier records keep their original definitions. Users expect searches, counts and sorting to reflect the published form, even when some records still use an older version.

The original API converted every record before paging. Angular loaded every relationship to build navigation. Both costs grew with the archive. Moving LIMIT ahead of conversion would also produce wrong answers. For example, sorting numeric strings as text puts "100" before "20". Converting only the displayed page cannot repair that order.

## Decision

Keep immutable history as the source of truth. Maintain a rebuildable, indexed representation of each record under the published schema in the same PostgreSQL database. Apply visibility, relationship scope, typed filters and ordering to this representation before paging. Keep the existing JRIAPP metadata and save contracts.

### Correctness guarantees

- **Atomic writes.** A save checks the expected record and schema revisions, appends history, advances the current pointer and updates the active projection in one transaction. If a replacement projection is being built, the same commit queues the changed ID for replay. Failure rolls back the entire change set.
- **Atomic publication.** A generation is a complete projection for one entity definition. A worker builds the next generation in resumable batches while readers use the active one. It replays changes, builds indexes and verifies source revisions. Under the archive write lock, publication rechecks the draft, preview and pending changes before switching the definition and generation together. A stale preview requires review. Failed preparation leaves the previous generation available.
- **Historical fidelity.** Projecting or publishing creates no record revision. Editing or explicitly upgrading persists the new representation. History reads original snapshots and resolves links at the selected change. A value that cannot be converted stays accessible through Needs upgrade and history, outside ordinary typed results.

### Bounded browsing

- Use signed keyset cursors for Next and Previous. Sort by an indexed field with explicit null ordering and a unique record ID tie-breaker. Bind cursors to the generation, navigation, relationship scope and query criteria. Allow numbered jumps up to an offset of 10,000. Default to 50 rows and cap requests at 100. Request exact totals separately when needed.
- A page and its optional count share a database snapshot. Later requests see committed changes. Concurrent edits can move records across page boundaries. Refresh restarts traversal. This browsing contract is unsuitable for a point-in-time export.
- Load summaries for visible records and fetch children on demand. Index links in both directions. Angular keeps one page per active breadcrumb, up to 20 levels, plus five recent pages. A valid cached return makes zero requests. Changes that affect membership or ordering invalidate the relevant pages.
- Identify fields by stable UUID. Choose B-tree indexes for ordering and exact lookup, trigram indexes for substring search and full-text indexes for word search. An unrestricted all-fields search can still scan a partition.

## Alternatives considered

| Alternative | Reason for declining |
|---|---|
| Convert on every read and page in memory | Correct ordering requires reading all candidate records. API memory and latency grow with the partition. |
| Convert all records during publication | A long write transaction delays editors and couples a form change to a mass data rewrite. |
| Use OFFSET for every page | PostgreSQL must traverse skipped rows as the offset grows. Numbered jumps remain useful near the start. |
| Maintain a separate search service | Adds replication lag, another failure mode and a reconciliation process. Reconsider if measured search needs exceed PostgreSQL's capabilities. |

## Costs and recovery

The design spends storage and write bandwidth to make interactive reads predictable. Budget for the active and replacement projections, indexes, write-ahead logs and temporary build space. Monitor job progress, pending changes, disk headroom, index validity, lock waits and cleanup of retired generations.

Resume interrupted work from its committed checkpoint. Discard obsolete drafts. Rebuild a damaged projection from the immutable snapshots and verify it before activation. Never use projected values to reconstruct history. See the [operator instructions](../archive.md#installation-for-developers).

The demo serializes archive writes and runs one projection worker at a time. Cursor signing keys live in the API process, so a restart invalidates outstanding cursors. Multiple API replicas require coordinated key management. Continuous edits can delay publication if replay cannot catch up.

## Evidence and limits

The local PostgreSQL 15.5 fixture held 1,000,000 current records and 5,000,000 active links. The worker resumed after interruption and prepared an indexed definition for 999,942 contracts. Five-client warm HTTP p95 was 12 ms for the next page, 13 ms for exact indexed lookup and 14 ms for relationship navigation.

Five Chrome frames sharing one renderer exceeded five of seven UI targets. Next page took 365 ms at p95 against a 200 ms target. Cached return took 8 ms. The single-frame next-page result was 73 ms. These measurements establish feasibility for the tested workload. They leave independent-client capacity, cold starts, long-session memory and interrupted index builds open. See the [benchmark results and outstanding checks](../specs/2027-01-01%20archive%20scalability%20and%20database-side%20paging-tasks.md#evidence-from-2027-01-01).

## UUIDv7 follow-up on 2027-01-01

The earlier measurements used integer record keys. Records now use UUIDv7 and keep integer partition keys. The query service binds the signed boundary as a UUID for records and an integer for relationship rows. The worker starts with a null checkpoint and replays changed keys even when they sort before it. The creation timestamp in a UUID cannot establish commit order.

In the PostgreSQL 16.16 fixture, a comparable contract index grew from 30 MB to 39 MB. The deep seek used one partition and six buffers. Five-client warm HTTP p95 measured 10.30 ms for the cursor page and 22.56 ms for offset 10000. See the [UUIDv7 verification results](../specs/2027-01-01%20archive%20UUIDv7%20record%20identifiers-tasks.md#scale-measurements) for plans and limitations.

## When to revisit

- If independent browser runs exceed the UI budgets while HTTP stays fast, profile rendering, change detection and input delay before changing storage.
- If selective reads scan whole partitions or deep page latency grows with depth, inspect query plans, index expressions and cursor predicates.
- If write lock waits dominate save time, or replay repeatedly prevents publication, evaluate finer-grained locking while preserving cross-record history order.
- If two generations no longer fit, or a consistent export across pages becomes necessary, record a successor decision before changing the publication or snapshot guarantees.

## Related specifications

Large branches use a sliding window of up to two 50-row pages. Forward and reverse traversal start with the membership index. Filtered seeks retain the published typed indexes. A database checkpoint protects exact visible counts during recovery. The history feed merges indexed record revisions with endpoint changes and resolves links on demand. See the [decision and limits](../archive-framework.md#collection-maintenance) and [production measurements](../archive-large-collections-verification/README.md).

- [Scalability and database-side paging](../specs/2027-01-01%20archive%20scalability%20and%20database-side%20paging.md)
- [Archive versioning and code quality](../specs/2027-01-01%20archive%20versioning%20and%20code%20quality.md)
