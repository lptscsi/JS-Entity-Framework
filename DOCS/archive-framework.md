# Using archive pages with JRIApp

Use one initialized DbContext per live workspace and visibility boundary. Dispose it on identity or navigation changes. A separate catalog context and read-only historical contexts have different metadata. The archive checks the opaque metadataVersion before binding and again under the write lock. Generation only identifies the active projection. Restart traversal when the server reports StaleCursor. Discard both cursor and generation.

## Open a page

```ts
type Input = { search: string, generation?: number };
type Output = { generation: number, unresolved: boolean };
const query = context.dbSets.getDbSet('Entity3').createQuery<Input, Output>('ReadRows');
query.pageSize = 50;
query.isIncludeTotalCount = false;
query.page = { offset: 0 };
query.extensions = { search: '' };
query.orderBy('Id', 'ASC');
const result = query.openResult();
try {
  const page = await result.ready;
  console.log(result.rows.length, page.page?.next, page.extensions?.generation);
} finally {
  result.dispose();
}
```

Open a fresh query for each result. Keep the result alive while displaying or editing rows. Set page to `{cursor, direction: 'forward'}` or use the previous token with backward. Preserve search, relationship scope, generation, filters and order across requests. Start at offset zero when criteria change. Archive limits are 1 to 100 rows and offsets through 10000. Use `context.openChildren(association.name, parent, configure)` with a callback setting the relationship extensions and page. Identical concurrent reads share a result. One owner should dispose it. See [the archive consumer](../ClientApp/projects/client-app/src/app/archive/archive.service.ts).

## Advanced search and composite paging

The [search component](../ClientApp/projects/client-app/src/app/archive/archive-search.component.ts) stores named searches in browser local storage. It sends a version 1 query in `extensions.advanced` for the current page scope. Cross-type searches open a separate result for each visible type. Preserve the existing flat filters for callers that omit the advanced query.

[ArchiveQuery](../RIAppDemo.BLL/DataServices/Archive/ArchiveQuery.cs) resolves stable field IDs against the published definition and validates the operators and typed values. The query accepts up to 20 conditions across three levels and up to three distinct B-tree sort fields. The archive passes the resolved order to `PageMapping.Order`. The [PostgreSQL provider](../RIAPP.DataService.PostgreSQL/PostgresPageProvider.cs) uses the ordered values and record key to continue through ties. Changing the filter or order requires a fresh first page.

## Edit a page

Use `result.set.beginRow(row)` for existing rows or `result.set.createWithDefaults({SchemaRevision: revision})` for a new record. Only fields carrying allowClientDefault accept initialization. Assign editable properties, then call validateRow and commitRow. Read fieldErrors(row, name) for validation messages. cancelRow abandons the current edit. deleteRow stages removal. Await result.submit() for this result alone. result.rejectChanges() discards the journal. Keep a separate draft by stable field ID before leaving the page or refreshing. Reload stale siblings and review needsReview before discarding edits.

ServiceFailure exposes code and details including fieldPath, set and rowKey when supplied. A handled submit-error event still rejects the scoped promise. Never automatically replay writes after conflicts or transport failures. Existing load(), ChildDataView and context.submitChanges() retain their behavior. Use the context's ordinary sets for atomic multi-set submission.

## Batches, inspection and files

The [batch dialog](../ClientApp/projects/client-app/src/app/archive/batch.component.ts) previews explicit selections on one page. Common edits and CSV creates use the page journal through `ArchiveService.submitRows`. The server caps a change set at 20 rows. A stale revision rolls back that transaction. The client stops submitting later groups and keeps the earlier results visible. Reload before retrying uncertain writes. Each membership change uses a separate junction result. Upgrades and restores use the dedicated upgrade command.

The [inspector](../ClientApp/projects/client-app/src/app/archive/archive-inspector.ts) wraps the archive HTTP client and records validation and submit events in memory. Enable it with `Archive__Inspector=true` in Development. Its 100-event history clears when identity or navigation changes. Requests made directly with `fetch`, including attachment transfers, bypass this adapter.

[Document operations](../RIAppDemo.BLL/DataServices/Archive/ArchiveAttachments.cs) associate immutable file references with record revisions. Uploads check the record and schema revisions. History and restore preserve the reference for each snapshot. Use the controller's document and bundle routes for file bytes. See the [installation and file setup](archive.md#find-and-edit-one-contract) before testing replacement or restore.

## Server and deployment

Register IPageProvider by service type and query name as in [Startup](../Application/Startup.cs). Supply a trusted PageMapping and parameter values. The [adapter](../RIAPP.DataService.PostgreSQL/) handles ordering, seek, filtering, cancellation and optional totals. Keep authorization, signing, generation and transaction scope in the service. Bind the registered input via request.Bind<T>() and reject mixed legacy and typed inputs.

Deploy the server first. Rebuild jriapp-lib before ClientApp. The archive checks queryPage in metadata. Older servers receive the legacy scope parameter and return extraInfo. Older clients can continue sending it to the new API. For rollback redeploy the previous UI and reload the workspace. Keep the additive API and worker running. No database changes, data restore or job reset are required.

## Collection maintenance

Follow the [installation instructions](archive.md#installation-for-developers) for a fresh database. The schema initializes both projections and the seed populates them through triggers. Check their status after installation or recovery.

```sql
SELECT * FROM "entity-data".collection_state;
SELECT * FROM "entity-data".endpoint_progress;
SELECT "entity-data".reconcile_counts();
```

Both ready flags must be true. Counters cover visible records in the demo's shared access scope. Never share them across different record permissions. One definition belongs to one navigation. The worker scans 5,000 edge IDs per count batch under the archive mutation lock. Changes behind the checkpoint update counts immediately. Unscanned IDs are counted when reached. An epoch reset hides partial totals. Visibility or generation changes can temporarily hide all counts. A daily reconciliation invalidates a drifting epoch. To request a rebuild run `SELECT "entity-data".reset_counts()`. The endpoint event index scans 10,000 edge IDs per batch and deduplicates replayed changes. To replay missing events set checkpoint to zero and ready to false in endpoint_progress. For extra or corrupt events clear only the derived endpoint_event table under an exclusive maintenance lock in the same transaction. Preserve store-version and edge-version.

The collections capability enables typed counts, last, anchor and indexed filter options. A database-wide branch revision conservatively expires cursors after writes. Retry from the beginning on expiry. Filter totals cover the unfiltered branch. The current two-page window supports sequential scrolling, direct end seeks and exact lookup. Random row numbers are unsupported. Group pages show up to 20 definitions at a time. History uses a descending change ID boundary and retrieves historical links on disclosure.

Use `?groups=off` to disable aggregation, `?history=legacy` for eager history, `?collections=off` for the previous relationship workspace or `?relationships=off` for the table. Roll back the client first. If reverting to writers that bypass triggers, disable collection reads, invalidate both projections before writing, and reconcile after rebuilding. See the [verification report](archive-large-collections-verification/README.md) for reproduction and rollout limits.

## Inverse relationship names

The schema includes the optional inverse name. Verify EntityLink metadata exposes InverseRelation and try the [shared contract example](archive.md#manage-relationships).

Inverse-only saves check the original definition revision under the archive write lock. Omitting the field preserves it. A changed blank value clears it. The live descriptor includes the link revision so other clients must refresh stale metadata. No recount, snapshot migration or duplicate junction is needed. Roll back the UI first. If reverting the API, suspend definition edits until the upgraded API is restored. Keep the column and reload the workspace after redeployment. See [verification](archive-inverse-names-verification/README.md).
