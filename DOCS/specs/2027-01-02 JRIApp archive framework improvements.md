# JRIApp framework improvements for the archive

Implemented in the working tree on 2027-01-02 against `69028ed`. See the [implementation and verification checklist](2027-01-02%20JRIApp%20archive%20framework%20improvements-tasks.md) and [archive paging decision](../adr/0001-archive-scalability.md).

## Outcome

Make the archive a reference consumer of reusable JRIApp APIs for versioned dynamic forms, independent editable pages and database-side queries. An editor can open two pages of the same entity, follow a relationship, return to a cached page and save safely while another user publishes a new form. The framework must preserve the user's draft and report any conflict precisely.

Keep PostgreSQL responsible for projection consistency and atomic writes. Keep history, approval, publication, upgrades, visibility, document access and worker scheduling in the archive. Retain the existing HTTP routes, schema and messaging infrastructure. No change to archive business rules or automatic migration of stored records.

## Delivery order

Establish baseline measurements first. Deliver each phase with framework tests and a working archive consumer. P1 covers the editing and browsing foundations. Implement the P2 typed request envelope alongside P1 cursors and structured errors alongside P1 editing to avoid temporary protocols. Finish with lazy associations and the P3 PostgreSQL provider. All eight items are in scope.

### 1. Versioned runtime metadata (P1)

Extend the metadata response and opt-in query and change-set requests with an opaque `metadataVersion`. Derive the archive version from the visible definitions, revisions, link definitions and navigation scope. Track projection generation separately. A repair can invalidate a cursor without changing the editable schema.

- In `MetadataHelper` keep existing static caches intact. Add a scoped version key for opt-in services. Include service, tenant or visibility boundary, navigation and historical selection. Only share immutable descriptors. Keep request-specific handlers, principals, connections and lookup maps on the service instance. Bound retained versions and evict superseded live entries.
- In `DbContext.initialize` separate immutable descriptors from mutable field state, calculated getters and tracked rows. Reuse descriptors within a compatible session. Pin historical definitions read-only and clear live state on workspace or identity change.
- Check the version before field binding and again under the write lock. Preserve original record and schema revisions. On stale metadata stop the operation, retain the draft by stable field ID, refresh descriptors and show removed or incompatible values for review. Require explicit resubmission. Never silently replay a write.

### 2. Typed query extensions (P2) and cursor paging (P1)

Extend `QueryRequest`, `QueryResult`, `QueryResponse`, `DataQuery` and `IQueryResult` together. Expose a typed page request, page result and generic service-specific input/output. Preserve existing generic defaults. Use the existing row and column materialization, sort, filter and count contracts.

| Optional wire field | Meaning |
|---|---|
| Request `page` | `cursor` and `direction` (forward or backward), or a bounded `offset`. Use existing `pageSize` and `pageCount`. |
| Response `page` | Opaque `next` and `previous` tokens. Omit unavailable directions. |
| Request `extensions` | Validated archive scope including link, parent, incoming direction, search, field, schema and generation. |
| Response `extensions` | Typed generation, unresolved status and relationship summaries. |

Declare supported capabilities in metadata. Bind extensions to a registered .NET type per query. Validate before executing SQL and reject mismatched or ambiguous legacy and new inputs. Keep legacy `paramInfo`, `extraInfo`, `outOfBandData` and numbered paging for existing consumers. Support old archive clients through one compatibility adapter. New clients use the legacy path against older servers. Verify equivalent rows and continuation behavior across both paths.

Migrate `ArchiveManager.ReadRows`, `ArchivePage.cs`, the archive browser and endpoint picker. Eliminate manual scope JSON and unchecked page result casts from the new path. Keep cursors opaque on the client. Preserve server validation of signed cursors, scope, sort, criteria and generation. Reset traversal on criteria changes. Maintain deterministic UUID tie-breaking, explicit null order, one page of 1-100 rows, offsets through 10,000 and optional exact totals from the same snapshot. On an expired cursor offer a fresh traversal.

### 3. Independent query results (P1)

Add an opt-in `DataQuery.openResult()` returning a disposable typed result with rows, page information, independent selection, load state, cancellation and change tracking. Preserve `load()` and its current DbSet behavior. Share descriptors and transport through one live archive context. Each result owns its row instances and original values. A result-scoped submit or reject must never include edits from another result. Keep atomic multi-set submission available through the existing context API.

Replace the per-page `ArchiveContext` and metadata clone in `archive.service.ts`. Keep separate catalog and historical scopes. Cache by visibility, navigation, schema, generation, relationship scope and full query criteria. Retain at most one page per active breadcrumb up to 20 levels plus five recent pages. Release picker results immediately. Abort obsolete requests and ignore late completions. Disposal releases listeners, rows and requests without invalidating sibling results.

After a save, reconcile generated IDs and revisions, invalidate affected memberships, ordering and summaries, and refresh clean copies. Flag dirty duplicates for review. Never evict unsaved edits silently. Preserve the draft outside an invalidated result.

### 4. Public editing (P1) and structured failures (P2)

Expose public create-with-defaults, begin, validate, commit local edits, cancel, delete and submit operations on typed results or entities. Reuse existing validation and change tracking. Only metadata-approved defaults may initialize read-only fields such as `SchemaRevision`. Server-owned IDs, revision counters and document identifiers remain protected. Preserve omitted versus cleared values and original tokens.

Extend `ErrorInfo` with optional stable code, set, row key, field path and safe revision details. Preserve legacy name and message. Distinguish validation, record conflict, schema conflict, stale cursor, cancellation and transport failure. A failed submit rejects with a typed error even when an event handler marks it handled. Deliver the event once and preserve existing handler semantics. Avoid leaking SQL or hidden records.

Migrate catalog, record and link editors. Remove direct `_aspect` access, the archive submit-error capture wrapper and message parsing for new responses. Display field errors inline. Keep the form draft when rejecting tracked changes. Refresh on conflict only with a clear path to review edits.

### 5. Lazy dynamic associations (P2)

Extend association metadata with an optional named child query and endpoint mapping. Resolve by association, direction and parent key. Reuse the result API for paged children, deduplicate identical in-flight loads and cancel on navigation. Missing, new or deleted parents issue no query. Keep existing eager subsets and `ChildDataView` behavior.

Use archive summaries for visible rows and load children only on demand. Support both directions, multiple parents and cycles without recursive prefetch. Bound child results within the same page cache. Invalidate affected endpoints and creator labels after edits. Recheck visibility on every server request.

### 6. Pluggable PostgreSQL query provider (P3)

Introduce an opt-in provider interface in `RIAPP.DataService` for validated paging, filters, ordering and cancellation. Register per service and query through DI. Preserve existing handlers and EF Core paths when no provider is registered. Place reusable Npgsql code in a separate adapter project with no dependency on the demo. Supply archive-specific partition mappings, visibility predicates and projection selection from the BLL.

Extract reusable parameter binding, typed comparisons, seek predicates, ordering and page/count execution from `ArchivePage.cs`. Resolve identifiers from trusted mappings, parameterize values and reject unsupported operations. Keep paging in PostgreSQL, including filtered relationship queries. Do not fall back to unbounded in-memory evaluation. Demonstrate reuse with a second, small non-archive test mapping.

## Compatibility and rollout

Ship additive server support first, then rebuild the library and migrate the archive. Keep capability detection and the previous query path available through verification. Preserve generated clients and snapshots unless an intentional generator change requires regeneration. Roll back by returning the archive to legacy requests while retaining additive server support. A rollback must preserve committed data, running jobs and published definitions. Document public APIs, examples, compatibility behavior and measured results before closing the checklist.
