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
