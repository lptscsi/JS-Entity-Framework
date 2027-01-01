# Archive UUIDv7 implementation and verification

Follow the [record identifier specification](2027-01-01%20archive%20UUIDv7%20record%20identifiers.md). Verification results follow the checklist.

## Implementation

- [x] Replace the archive DDL and seed in place. Update the scale generator, including both endpoints of generated links.
- [x] Convert .NET record models, SQL readers and parameters, service metadata, routes, history, projections, worker and cursors. Test integer edge IDs alongside UUID record IDs.
- [x] Update Angular forms, typed state, caches, links, download URLs and selectors. Verify that JRIAPP receives the generated key before the next edit.
- [x] Update ArchiveVersionTests, ArchivePostgresTests and archive.component.spec.ts. Locate fixtures by reference or explicit UUID. Remove sequence-order assumptions.
- [x] Apply the documentation review in the spec. Verify SVG captions, accessible text, interactive paths and printed output. Check that the README and user guide links resolve.

## Clean installation and automated tests

Use a fresh disposable local PostgreSQL 16 database called `jriapp_archive_uuid_test`. Run from the repository root with local PostgreSQL authentication configured. Set `JRIAPP_TEST_ARCHIVE` to the same database's Npgsql connection string in the test environment. Keep credentials out of evidence.

```powershell
psql -d jriapp_archive_uuid_test -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-archive.sql
psql -d jriapp_archive_uuid_test -v ON_ERROR_STOP=1 -f DOCS/postgresql/seed-archive.sql
dotnet build AngularTest.sln
dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj
```

- [x] Confirm the schema installs without seed or application support, then seed it. Verify 72 distinct valid UUIDv7 records, 125 live links, correct endpoint types and no orphaned references. Check the two cases share the same contract. Confirm duplicate keys within a partition, invalid UUID versions and dangling endpoints fail.
- [x] Confirm archive integration tests actually ran. A skipped database suite leaves verification incomplete. Test server-generated keys, failed writes rolling back, stale revisions, wrong entity and navigation, bad UUIDs, mismatched document access and numeric edge IDs.
- [x] Test forward and backward paging with duplicate and null sort values, both link directions, record and edge lists, stale cursors and correction and deletion queues. Compare all IDs with an ordered SQL result on unchanged data. Require zero missing or duplicate rows.
- [x] With more than 500 records, pause and restart the worker between batches. Insert a valid earlier-sorting key and edit an already scanned record during preparation. Resume and verify both changes appear exactly once after publication. Check repair and an empty entity.

Run from `ClientApp` with the dev server stopped while rebuilding the library.

```powershell
npx ng build jriapp-lib
npx ng build ClientApp --configuration production
npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless
npx ng test ClientApp --watch=false --browsers=ChromeHeadless
```

- [x] Verify UUID strings round-trip through metadata, URLs and JSON. Include two keys with the same visible prefix, numeric edge paging, cache isolation and a new row edited immediately after save.

## Running demo

Start the backend with `dotnet run --project Application` from the root using a clean seeded demo with the converted archive. Start `npm start` in `ClientApp`. Open `/archive` through the frontend proxy. Use a disposable demo for these writes.

- [x] Open A-01 and A-2027-002. Verify D-2027-002 has the same UUID in both. Drill down to an invoice, return via a cached breadcrumb and confirm no request for a still-valid parent page.
- [x] Add a contract, inspect its returned UUID, edit immediately, link it to a case and employee, reload and download. Verify the database, network response and UI agree on the key and the document UUID is separate.
- [x] Race edits in two tabs, compare history, restore a revision, remove links, delete and recover the record. Check that its UUID remains unchanged and relationship history resolves the original endpoints.
- [x] Publish a renamed field and then a required field without a default. Correct one record, upgrade a compatible batch and verify history and current values. Check the browser console and server logs for unexpected errors.

## Scale and evidence

- [x] Run `./RIAPP.DataService.Tests/ArchiveScale.ps1 -Database jriapp_archive_scale_123` against a separate empty local Docker database as described in [archive setup](../archive.md#installation-for-developers). Verify 1,000,000 records and 5,000,000 links.
- [x] Capture EXPLAIN (ANALYZE, BUFFERS) for deep seeks, indexed exact search and both link directions. Check partition pruning and native index conditions. Compare index sizes and latency with the [existing baseline](../adr/0001-archive-scalability.md) under comparable conditions. Document regressions and any unverified capacity claims.
- [x] Attach the tested revision, environment, commands, results, unexpected skips and remaining issues here. Resolve functional failures and rerun affected checks before marking complete.

## Verification on 2027-01-01

Tested the working tree based on `5677c94` on Windows with .NET 9, Angular 19 and Docker PostgreSQL 16.16. The CLI ran psql inside container `archive-uuid16` because the host had no psql. The initial local ChromeHeadless launch hit a GPU sandbox error. Both suites passed outside that sandbox.

- Installed the two SQL files separately in order with ON_ERROR_STOP. The 72 distinct keys were all version 7 with RFC variants. Both endpoints resolved for every one of the 125 active links. PostgreSQL rejected a duplicate key, a UUIDv4 and a dangling endpoint.
- Ran the .NET commands above with `--no-restore` and the archive test connection configured. Build succeeded with three existing nullable warnings in FolderBrowserService and RIAppDemoServiceEF. The test project passed 79 tests including all 12 archive database tests. Only the unrelated opt-in PostgresTests and PostgresDemoTests skipped.
- Ran all four Angular commands above. Library and production app builds succeeded. The app's initial bundle exceeded the 2 MB warning threshold by 144.69 kB. ChromeHeadless passed 341 library and 110 app tests.
- Integration tests covered key generation, invalid inputs, stale writes, rollback, restore, relationship moves and paging, signed cursors and a 510-row publication. After pause and resume, replay retained the saved checkpoint and included a lower UUID and an edited revision. Empty-entity repair activated successfully.
- A separate database copy supplied tied and null values. HTTP paging returned 114 unique contracts in both directions with 11-row pages. Previous reproduced each prior page. A SQL ordering check placed the 14 populated references before the null group in ascending order. Deleted and correction queues returned 120 and 100 distinct UUIDs in order. Blank, malformed, nil, numeric and wrong-version record parameters produced 400 or route rejection.
- Chrome returned to the cached case list without network requests. Both cases reached the seeded D-2027-002 ID. A new contract kept one UUID from create through immediate edit, two new relationships, a 4096-byte download, two-tab conflict review, compare, restore, unlink, delete and recovery. Renaming Reference retained the value. All 15 contracts upgraded to v2 together. Adding a required Contractor put 15 into correction. The corrected test record reached r8 on v3. SQL confirmed eight snapshots and four edge events for that same key.
- Reinstalled only the two archive schemas on the existing local PostgreSQL 15.5 demo after checking the seed state. Verified 72 records, 125 links, 440 sales customers and a successful contract download through the Angular proxy. The page fit a 390 px viewport. Checked both interactive guide paths, all eight print disclosures and a six-page Chrome PDF.

### Scale measurements

Ran `./RIAPP.DataService.Tests/ArchiveScale.ps1 -Database jriapp_archive_scale_123 -Container archive-uuid16`. Final counts were 1,000,000 records and 5,000,000 active links. The seeded contract partition contained 999,942 rows. A controlled rebuild of identical three-column B-trees on temporary copies used 30 MB with an integer ordinal and 39 MB with the UUID, about 30% more space.

| EXPLAIN (ANALYZE, BUFFERS) operation | Plan | Buffers | Execution ms |
|---|---|---:|---:|
| Seek past fixture ordinal 800000, 51 keys | current_3 partial index only | 6 | 0.039 |
| Reference D-800001 | current_3 expression index | 4 | 0.022 |
| Outgoing links from first case, limit 51 | active_edge index only | 6 | 0.038 |
| Incoming links to ordinal 800001 | reverse_edge index only | 9 | 0.047 |

PostgreSQL pruned other partitions and compared UUIDs directly. The previous integer seek used four buffers and took 0.51 ms. Single SQL timings do not establish an improvement. The following HTTP p95 measurements used five concurrent local clients, 50-row pages, two warm-up rounds and 100 timed requests per operation.

| Operation | Previous integer ms | UUIDv7 ms |
|---|---:|---:|
| Offset 10000 | 21 | 22.56 |
| Following cursor | 12 | 10.30 |
| Exact indexed lookup | 13 | 7.97 |
| Relationship page | 14 | 10.44 |

The offset page was 1.56 ms slower in this sample. PostgreSQL versions and cache state differ. These local runs leave production throughput and independent browser capacity unverified.
