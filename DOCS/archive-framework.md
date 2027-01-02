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

## Edit a page

Use `result.set.beginRow(row)` for existing rows or `result.set.createWithDefaults({SchemaRevision: revision})` for a new record. Only fields carrying allowClientDefault accept initialization. Assign editable properties, then call validateRow and commitRow. Read fieldErrors(row, name) for validation messages. cancelRow abandons the current edit. deleteRow stages removal. Await result.submit() for this result alone. result.rejectChanges() discards the journal. Keep a separate draft by stable field ID before leaving the page or refreshing. Reload stale siblings and review needsReview before discarding edits.

ServiceFailure exposes code and details including fieldPath, set and rowKey when supplied. A handled submit-error event still rejects the scoped promise. Never automatically replay writes after conflicts or transport failures. Existing load(), ChildDataView and context.submitChanges() retain their behavior. Use the context's ordinary sets for atomic multi-set submission.

## Server and deployment

Register IPageProvider by service type and query name as in [Startup](../Application/Startup.cs). Supply a trusted PageMapping and parameter values. The [adapter](../RIAPP.DataService.PostgreSQL/) handles ordering, seek, filtering, cancellation and optional totals. Keep authorization, signing, generation and transaction scope in the service. Bind the registered input via request.Bind<T>() and reject mixed legacy and typed inputs.

Deploy the server first. Rebuild jriapp-lib before ClientApp. The archive checks queryPage in metadata. Older servers receive the legacy scope parameter and return extraInfo. Older clients can continue sending it to the new API. For rollback redeploy the previous UI and reload the workspace. Keep the additive API and worker running. No database changes, data restore or job reset are required.

## Collection upgrade

Fresh installations include the collection tables. For a database that already contains the original archive schema, take a backup, schedule a maintenance window for index creation and run only the upgrade suffix once. The following PowerShell command uses the selected PostgreSQL environment. Verify PGDATABASE before running.

```powershell
$scriptText = Get-Content -Raw DOCS/postgresql/create-archive.sql
$start = $scriptText.IndexOf('-- Archive collections upgrade v1')
if ($start -lt 0 -or !$env:PGDATABASE) { throw 'Select the existing archive database first' }
$scriptText.Substring($start) | psql -d $env:PGDATABASE -v ON_ERROR_STOP=1
if ($LASTEXITCODE) { throw 'Check the last committed migration before retrying' }
```

The counter and endpoint upgrades commit separately. If only counters committed, resume at the endpoint events marker. Start the compatible API and worker. The existing worker polls every 15 seconds and also wakes on messages. Monitor both checkpoints before enabling the new UI.

```sql
SELECT * FROM "entity-data".collection_state;
SELECT * FROM "entity-data".endpoint_progress;
SELECT "entity-data".reconcile_counts();
```

Both ready flags must be true. Counters cover visible records in the demo's shared access scope. Never share them across different record permissions. One definition belongs to one navigation. The worker scans 5,000 edge IDs per count batch under the archive mutation lock. Changes behind the checkpoint update counts immediately. Unscanned IDs are counted when reached. An epoch reset hides partial totals. Visibility or generation changes can temporarily hide all counts. A daily reconciliation invalidates a drifting epoch. To request a rebuild run `SELECT "entity-data".reset_counts()`. The endpoint event index scans 10,000 edge IDs per batch and deduplicates replayed changes. To replay missing events set checkpoint to zero and ready to false in endpoint_progress. For extra or corrupt events clear only the derived endpoint_event table under an exclusive maintenance lock in the same transaction. Preserve store-version and edge-version.

The collections capability enables typed counts, last, anchor and indexed filter options. A database-wide branch revision conservatively expires cursors after writes. Retry from the beginning on expiry. Filter totals cover the unfiltered branch. The current two-page window supports sequential scrolling, direct end seeks and exact lookup. Random row numbers are unsupported. Group pages show up to 20 definitions at a time. History uses a descending change ID boundary and retrieves historical links on disclosure.

Use `?groups=off` to disable aggregation, `?history=legacy` for eager history, `?collections=off` for the previous relationship workspace or `?relationships=off` for the table. Roll back the client first. If reverting to writers that bypass triggers, disable collection reads, invalidate both projections before writing, and reconcile after rebuilding. See the [verification report](archive-large-collections-verification/README.md) for reproduction and rollout limits.

## Inverse relationship names

For an existing archive without the column, select the target database and apply [upgrade-archive-inverse.sql](postgresql/upgrade-archive-inverse.sql) once with psql and ON_ERROR_STOP. Then deploy the API, restart the host and deploy the frontend. The optional column starts null. Do not reseed existing databases. New installations include the column automatically. Verify EntityLink metadata exposes InverseRelation and try the [shared contract example](archive.md#manage-relationships).

Inverse-only saves check the original definition revision under the archive write lock. Omitting the field preserves it. A changed blank value clears it. The live descriptor includes the link revision so other clients must refresh stale metadata. No recount, snapshot migration or duplicate junction is needed. Roll back the UI first. If reverting the API, suspend definition edits until the upgraded API is restored. Keep the column and reload the workspace after redeployment. See [verification](archive-inverse-names-verification/README.md).
