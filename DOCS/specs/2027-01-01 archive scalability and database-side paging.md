# Archive scalability and database-side paging

[ADR 0001 - Why the archive uses a versioned PostgreSQL projection](../adr/0001-archive-scalability.md)

**Status** Implemented in the demo with outstanding performance and verification items. [Task list](2027-01-01%20archive%20scalability%20and%20database-side%20paging-tasks.md) · [Versioning contract](2027-01-01%20archive%20versioning%20and%20code%20quality.md)

## 1. User outcome and scope

A user opens a case, finds a contract by number, sorts its invoices by amount and visits the next page. Returning to the case restores the original page, selection, search and scroll position without a network request. Working memory in the API and browser stays bounded as archive size grows.

Keep the dynamic JRIAPP metadata, static designer, immutable record and relationship histories, stable field UUIDs, revision checks, explicit upgrades and simulated documents. Use the existing demo database and only [create-archive.sql](../postgresql/create-archive.sql) and [seed-archive.sql](../postgresql/seed-archive.sql) for clean installations. Keep the 72-record seed fast. No migration, third setup script, external search engine or separate production database.

### Why the current page size is insufficient

| Current path | Required change |
|---|---|
| `ArchiveDomain.cs` calls `DynamicQueryHelper` after `ArchiveService.Read` and `ArchiveSession.Records` load and convert the set | Execute dynamic record filters, sort, limits and optional counts in PostgreSQL. Keep the small static catalog on its existing path. |
| `archive.service.ts` disables paging, loads all sets and calls `indexRelations` | Load the selected page and bounded summaries of its links. |
| `archive.component.ts` searches loaded rows and builds endpoint choices from them | Search the whole eligible set on the server. Page the record pickers too. |
| `ArchiveService.Inspect` and `ArchiveDrafts.Preview` enumerate records | Page inspection by status and build preview results in a resumable job. |

Backend paths are under `RIAppDemo.BLL/DataServices/Archive`. Angular paths are under `ClientApp/projects/client-app/src/app/archive`.

## 2. Current state and history

Create a rebuildable `"entity-data"."store-current"` partitioned by entity ID using the existing partition creation path. Each entity points to one active generation, a complete projection of its records under one published definition. Allow one additional generation during preparation. This temporarily costs roughly another copy of that entity's projected data plus indexes. Immutable snapshots remain authoritative.

| Column group | Contract |
|---|---|
| Identity | Primary key `(entity_id, generation_id, record_id)`. Reference the stable store identity and exact source snapshot by composite foreign keys. |
| Versions | Store record revision, stored schema revision and target schema revision. A generation identifies a published definition or a draft token and base revision during preparation. |
| Values | Projected JSONB keyed by stable field UUID, display label, selected searchable text, document UUID and deleted flag. Keep original values in history. |
| Status | Current, upgrade available or needs correction. Store structured conversion issues separately from typed values. Deleted records appear only in the deleted view. |

- Reuse `ArchiveDefinition.Project` for seed equivalence, writes, rebuilds and previews. Preserve missing versus explicit null, exact numeric conversions and skipped transitions. A failed conversion must never break index creation or a typed query.
- Inside the existing transaction and archive lock, append a snapshot, update the current pointer and upsert the active projection for creates, edits, upgrades, restores and deletes. Record a pending change for a building generation in the same commit. Roll back everything on failure. Keep no-op saves and link-only changes free of attribute revisions.
- Seed revision 1 and matching projections together. Validate the seed against the C# converter. A repair job rebuilds a new generation from snapshots and checks IDs, source revisions, statuses and counts before activation. Never expose an incomplete generation.
- Historical queries use immutable snapshots and historical links at the selected change. Preserve the existing history page limit and read-only contexts. Bound historical record-list queries too. Reading a projection never upgrades the stored record.

## 3. JRIAPP query contract

Keep `ReadRows` and standard `QueryRequest` filters, sort, paging and total-count flags. Pass optional archive scope, mode, cursor, direction and expected generation through declared query parameters. Return continuation details in `extraInfo`. Prove the Angular library round-trips these values over the real HTTP endpoint before building controls. Preserve the wire format of other demos.

| Mode | Behavior |
|---|---|
| Numbered | Zero-based `pageIndex`, default 50 rows, options 25, 50 and 100. Use parameterized LIMIT/OFFSET. Cap offset at 10,000 rows and offer cursor navigation beyond it. |
| Cursor | Default for sequential browsing. Read one extra row to establish a next page. Seek past the last ordered tuple. For Previous, reverse the comparator and order, then reverse the result. No OFFSET. |
| Counts | Compute an exact filtered count only when explicitly requested, using the same scope and snapshot as the page. Display “more” when unknown. Keep exact counts off the default critical path. |

Reject negative page indexes, unpaged dynamic reads, unsupported operators, overflow and requests above 100 rows including prefetch. Use one page per request initially. Apply the same bounds to links, deleted records, upgrade queues, inspections and pickers. Single-ID reads must validate navigation membership. Keep static metadata discovery independent of record volume.

1. Resolve the navigation, published generation, entity, field UUIDs, types, permissions and optional parent, link ID and direction on the server. Validate the full relationship scope. Parameterize values and generate expressions from approved metadata. Reject arbitrary SQL, JSON paths and client-supplied identifiers.
2. Restrict generation, visibility, deletion and status before matching search and typed filters. Support equality, ranges, nullable values, case-insensitive text search and deterministic sorting. Document collation and date handling. Exclude unresolved rows from typed results and show their separate, scoped count or availability.
3. Append record ID as the unique tie-breaker. Use explicit null ordering and matching lexicographic seek predicates for ties, descending values and mixed sort directions. Encode decimal and date boundaries losslessly. Support the indexed sort combinations advertised by metadata. Reject unsupported expensive sorts with a clear message.
4. Bind an opaque, integrity-protected cursor to navigation, entity, generation, relation scope, filters, sort, direction and boundary values. Reject altered cursors. Reset paging on criteria changes. A generation mismatch returns a refresh instruction and preserves unsaved input.
5. Guarantee no gaps or duplicates for an unchanged result set. Separate requests see committed data. Concurrent changes to sort keys can move rows between pages. Refresh restarts traversal. Avoid long-lived database transactions across browser requests.

## 4. Relationships and browser cache

- Initialize catalog and metadata, then fetch the root page only. Fetch relationship summaries for all visible IDs in one batched operation. Group by link ID and direction, include creator labels from designated display metadata with ID fallback, and expose whether more related rows exist. Bound labels per group. Avoid one query per record, exact global sidebar counts and giant ID arrays.
- Drill down with the parent composite key, link ID and direction. Use indexed EXISTS or a deduplicated join against active links before paging. Check both endpoints and navigation. Include unresolved children in the correction path. Page relationship editing and employee selection independently.
- Add an active reverse traversal index on `record-link(link_id, target_id, source_id)` alongside the existing forward unique index. Retain the endpoint indexes for cross-link checks. Validate both directions with high fan-out and shared children.
- Let `ArchiveService` own context lifetime and cache keys. Keep each active breadcrumb's page isolated so loading the same entity through a cycle cannot clear its ancestor. Store query, cursors, page rows, selection, scroll and expansion state. Reuse JRIAPP queries when criteria are unchanged. Cancel or ignore late responses after search, context switches and disposal.
- Pin one page per active level up to 20 levels. Retain at most five additional pages by least recent use. At the depth limit offer to open the destination as a new root. Release discarded contexts and subscriptions. Returning to a valid parent makes zero requests.
- After a save patch affected cached rows and summaries by identity. Invalidate pages whose membership or ordering changed. Retreat to the nearest valid ancestor after unlinking. Refresh invalid pages on access. Preserve dirty forms for explicit conflict comparison. Keep historical metadata separate.
- Make “Select eligible” apply to the visible page and show the selected count. Retain bounded, atomic batches of 20 with revision checks and retry only outstanding IDs. A whole-result operation must use a server job, never a browser list of every ID.

## 5. Field indexes and search

Expose index options in the schema draft editor. Store the policy with the versioned field descriptor and include it in comparison and preview. Default to identity and status indexes. Let administrators opt into search by field. Show building, ready, failed and removal states.

| Example | PostgreSQL strategy |
|---|---|
| ContractNumber, Contractor | B-tree on the normalized scalar for equality and ordering |
| Amount, ContractDate | B-tree on a validated numeric or date value |
| Title | Trigram GIN on normalized text for substring search |
| Description | GIN on a tsvector using an explicit language configuration |
| Browse and correction queues | B-tree on entity, generation, status and record ID with appropriate deletion predicates |

Use partition-local indexes. Match the query expression and partial predicate to each index. Include generation and ID ordering in B-trees where relevant. Use typed auxiliary columns or an immutable validated representation for date and numeric keys. Avoid session-dependent date casts. Generate names from server-owned IDs and strategy. Renames retain compatible indexes. A type, normalization or search configuration change builds a compatible replacement before activation.

Run online index creation on individual partitions outside the publication transaction. Serialize conflicting builds, inspect invalid indexes after cancellation and remove obsolete indexes only after the old generation is unused. When `pg_trgm` is unavailable, disable that option with setup guidance. Define a minimum substring length of three characters. Keep exact lookup available. Verify Cyrillic search, escaped wildcard characters, nulls and decimal boundaries. Measure write cost and index size before enabling additional indexes.

## 6. Background preview and publication

Use a hosted worker and durable PostgreSQL job state. Expose start, status, cancel, resume and confirm actions in the static schema service. The UI shows stage, processed and total rows, failures by reason with bounded samples, elapsed time and last error. Job identity includes entity, base revision, draft token and target generation. A lease, heartbeat and unique active-job constraint prevent duplicate work after restart.

1. Under a short archive lock validate the draft, allocate a generation, capture the change watermark and register change tracking. Release the lock before scanning. Keep the current schema fully usable.
2. Scan stable IDs in keyset batches of 500 initially. Commit projection rows and checkpoint together. Upsert only if the incoming source revision is at least as new. Catch up changed IDs including creations, restores and deletions. Recompute affected issue summaries without double counting.
3. Build required indexes and validate the generation. Store a preview token with its source watermark, draft token, base revision and failure counts. Require explicit acknowledgement of unresolved records. Editing or discarding a draft invalidates its job.
4. On confirmation, reacquire the existing write lock. Check the preview and ensure no pending changes. If behind, release the lock, catch up and request fresh confirmation. Never run a full scan under the lock. Publish the immutable definition, switch generation and remove the draft in one transaction. A publication creates zero record revisions and preserves links and document references.
5. Read metadata and page data from one consistent snapshot. Invalidate affected live contexts after commit. Retire the prior generation after in-flight readers finish. Preserve historical definitions. Cancel at batch boundaries, resume a valid checkpoint after interruption and discard obsolete work safely. Failure leaves the previous generation active.

## 7. Verification and release

### Scale fixture

Provide an opt-in deterministic generator in the test project against a disposable local `jriapp_archive_*` database. Refuse the live demo database. Create 1,000,000 current records and 5,000,000 active links, plus historical revisions. Include a parent with at least 100,000 children, shared contracts, empty branches, repeated sort values, nulls, Cyrillic names, moved links, deleted records and mixed schema versions. Record seed, distribution, PostgreSQL version, hardware, pool size and index sizes. Run ANALYZE. Keep normal installation and unit tests independent of the scale run.

### Proposed performance gates

Measure warm p95 after ten warm-up operations and at least 100 measured operations per scenario at five concurrent users. Measure from browser action to rendered result on a local setup with the app initialized. Record cold runs, API timings and exact-count timings separately. Include page status and relationship summaries in page latency. These are targets awaiting measurement.

| Scenario | p95 target |
|---|---:|
| Initial page of 50 records | < 300 ms |
| Next or previous page including a deep cursor | < 200 ms |
| Indexed search | < 300 ms |
| Relationship drill-down | < 300 ms |
| Valid cached breadcrumb return | < 50 ms and zero requests |
| Individual record save | < 300 ms |
| History page of 20 events | < 300 ms |

Capture query counts, response bytes, rows read, buffer use, browser heap, process memory and representative EXPLAIN (ANALYZE, BUFFERS) plans. Compare 10,000 and 1,000,000 records. Verify page-sized materialization, stable cache bounds after 1,000 page changes, partition pruning and index use on selective queries. No full-history scan per page. Report missed targets and bottlenecks explicitly.

### Correctness gates

- Compare every page of a small mixed-version fixture with a reference projection. Exercise both directions, ties, nulls, filters, empty and final pages, stale cursors, invalid scope and cancellation.
- Test the real JRIAPP metadata, query and save envelopes. Verify a search can find a record outside the current page. Check deep navigation, cycles, shared edits, race conditions, conflict recovery and mobile controls.
- Race publication with a first insert and concurrent edits. Kill and resume a worker, cancel an index build and induce a failed activation. Verify parity with immutable history after each recovery and unchanged historical creator names.
- Build the solution, run the xUnit project directly and run the Angular app suite in ChromeHeadless. Repeat the two-file clean installation and the small-seed walkthrough. Update [the archive guide](../archive.md) with paging, search, preview progress and recovery instructions.
