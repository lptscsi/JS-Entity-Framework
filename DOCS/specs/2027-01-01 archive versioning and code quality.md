# Archive versioning and code quality

| | |
|---|---|
| Date | 2027-01-01 |
| Reviewed baseline | `7d56192` |
| Status | Implemented and verified on disposable PostgreSQL databases. Section 1 describes the pre-implementation baseline. |
| Delivery | [Matching tasks](2027-01-01%20archive%20versioning%20and%20code%20quality-tasks.md) |

## 1. Review findings

Paths for the services below are relative to `RIAppDemo.BLL/DataServices/Archive/`. The Angular component lives under `ClientApp/projects/client-app/src/app/archive/`.

| Priority | Evidence and consequence | Tasks |
|---|---|---|
| High | `ArchiveDomain.cs:66` updates by identity and a set filter. `ArchiveService.cs:144` builds an entire JSON object, substituting null for absent keys. Two editors can overwrite each other, even when they edit different fields. | V1, V2, V5 |
| High | `ArchiveDomain.cs:67` physically deletes rows. `DOCS/postgresql/create-archive.sql:35` holds just the current attributes and UUID. After an edit or allowed deletion there is no historical state to inspect or restore. | V1, V2, V4 |
| High | `ArchiveSchemaService.cs:85` checks compatibility only for populated sets. The check covers names, types and optionality. Tighter lengths, patterns or ranges can invalidate existing rows. The conditional lock can miss a concurrent first insert. `ArchiveSchemaService.cs:114` replaces the definition in place. | V1, V3 |
| Medium | `ArchiveSchemaService.cs:122` allows a link definition to change meaning. `ArchiveService.cs:135` updates link endpoints in place. A historical document viewed through current edges could show the wrong creator or parent. | V3, V4 |
| Medium | `archive.component.ts:96` disposes both contexts and clears the path. Every successful save calls it at line 287. A deep edit loses the breadcrumb and search, then reloads every set. `ArchiveService.cs:104` reads a whole partition before in-memory filtering. | Q1, Q2 |
| Medium | `ArchiveSchemaService.cs:49` maps result columns by metadata position. `archive.component.ts:176` identifies creators by English display text and assumes the first editable field is a name. Reordering fields or translating labels can change behavior. | Q1, Q2 |

The existing transaction in `ArchiveDomain.ExecuteChangeSet`, composite endpoint keys, parameterized values and per-request dynamic metadata are useful foundations. Preserve them. The current tests cover catalog shape, request isolation and returning through a cyclic path. They do not establish safe concurrent writes or historical reads.

## 2. Version model

The first release covers record attributes, schema definitions and relationships. A navigation context chooses which entities are visible. A record keeps the same history when it appears in multiple contexts.

| Object | Identity | Proposed persistent state |
|---|---|---|
| Current record | Existing `(entity_id, id)` | Keep partitioned `"entity-data".store` and its foreign keys. Keep the current record revision and deleted flag. Derive the stored schema from that revision. |
| Record snapshot | `(entity_id, record_id, revision)` | Append full JSONB attributes keyed by field ID, document UUID, schema revision, operation, optional restored-from revision and change ID to `"entity-data"."store-version"`. |
| Definition snapshot | `(entity_id, schema_revision)` | Preserve name, entity type and ordered JRIAPP field definitions in `"entity-schema"."entity-version"`. Reference this pair from each record snapshot. |
| Relationship history | Link definition ID, edge ID and revision | Store source and target composite identities, navigation ID, relation name, operation and change ID. Keep removed edges discoverable. |
| Change | Server-generated change ID | One entry per committed change set with UTC time, actor identifier and optional reason. A demo principal must be labeled as such. |

**Identity rules.** A new record starts at revision 1. An edit, logical deletion or restore increments it once. A no-op creates no revision. The business reference, creator employee, login actor and revision number are distinct. Link-only edits appear in the timeline without changing the attribute revision. Capture the relation definition with the event. When its meaning changes, retire it and create a replacement. Preserve referenced definitions and navigation identities.

**Historical consistency.** Serialize archive mutations in the proof of concept with a single transaction-level advisory lock acquired before assigning the ordered change ID. All schema, record and link writers use the same lock. This simple ordering trades write throughput for unambiguous cross-record history. Read the latest event at or before the selected change for each edge and endpoint, scoped to the requested navigation. Omit deleted edges. Show the historical employee name. Never substitute today's links. Order revisions by number and the combined timeline by change ID. Timing alone cannot establish commit order.

**Clean installation.** Rewrite `create-archive.sql` and `seed-archive.sql` in place. The former creates the revision model and three fixed types. The latter creates the sample graph and revision 1 snapshots in a single transaction attributed to the demo seed. Verify 5 definition snapshots, 72 record snapshots and 125 edge snapshots. Use the same change ID across the baseline. No migrations or additional SQL files are required.

### 2.1 Schema publication and stable fields

Keep the entity ID, fixed type and current published revision pointer on `"entity-schema".entity`. A new entity starts with a draft and enters dynamic metadata on first publication. Keep editable drafts separate from immutable `entity-version` rows. Allow one draft per entity, with a base revision and an edit token. The schema service owns drafts and publishing. Normal queries see only the published definition.

**Draft → Published → Retired.** Copy the current version to start a draft. Compare names, types, order, constraints, defaults and conversion rules before publication. Publish under the archive lock after checking both tokens and recalculating the preview. Insert the next numbered snapshot, advance the pointer and discard the draft atomically. Previous snapshots become retired by virtue of the pointer and remain readable. A rollback publishes a new draft based on an older snapshot, with a conversion plan from the current revision. Publishing never rewrites record attributes or links.

Assign a server-generated UUID `fieldId` to each business field. Keep a unique field name within each revision. Preserve IDs through renames and reordering. Never reuse removed IDs for new meanings. Store ordered field descriptors containing the ID and JRIAPP metadata, plus typed defaults and a conversion plan from the preceding revision. Resolve display fields and dependencies by ID. Expose field names to JRIAPP and translate them at the service boundary. Keep keys, revision tokens and document UUIDs outside the attributes object.

### 2.2 Conversion rules

A single server converter serves preview, reads, edits, upgrades and restores. Apply each published transition in order, even when a record skips several versions. Persist the rules with the destination version. Only allow named, deterministic conversions. Validate every converted value against the destination metadata. Report the field ID, original value and reason on failure.

| Draft change | Behavior |
|---|---|
| Add optional field | Leave absent unless a typed default is defined. Preserve explicit null separately. |
| Add required field or make a field required | Supply a validated default for missing values or require user input. An explicit null requires correction. |
| Rename or move | Keep the value by ID. A case-insensitive name collision or reserved system name blocks publication. |
| Integer to Decimal | Convert automatically only when exact within supported precision. |
| String to Integer or Decimal to Integer | Require an explicit rule. Use invariant parsing and reject malformed, fractional or out-of-range values. Never round silently. |
| Remove a field | Omit it from the new representation. Keep the historical value under its original schema. |
| Change meaning or use an unsupported conversion | Allocate a fresh ID for a new meaning. Require manual input for an unmapped required value. |
| Tighten a range, pattern or length | Flag violating records for correction. Keep their original values accessible. |

For example, Договор v1 has Number, Amount (Integer) and Description. Version 2 renames Number to ContractNumber, widens Amount to Decimal and adds Currency with default RUB. Version 3 removes Description and adds required Contractor. A v1 record viewed under v3 keeps its original number and amount. It needs a contractor before upgrade. Its v1 history still shows Description.

### 2.3 Runtime projection and upgrade

- **Preview.** Show field differences, affected counts and sample failures grouped by reason. Block structurally invalid schemas and missing conversion decisions. Allow unresolved data only after explicit acknowledgement of the affected count. If the preview result changes before publication, require a fresh confirmation.
- **Read.** Build one editable DbSet per entity from the latest published fields. Project each current snapshot before filtering, sorting, counting and paging. Include stored and published schema numbers, record revision and upgrade status. Reading never creates a revision. Keep a separate, searchable **Needs upgrade** list keyed by entity and record ID so unresolved rows remain reachable from links and counts. Do not mix invalid values into typed queries.
- **History.** Initialize a separate read-only dynamic DbContext for the exact historical definition. Key metadata by navigation, entity and schema revision. Reject writes server-side. Historical reads never invoke the latest-schema converter. Resolve historical links at the selected change.
- **Upgrade.** On a real edit or explicit upgrade, project the persisted snapshot, apply corrections and validate the complete result. Append one revision under the current schema. A schema-only upgrade counts as a change. Cancel, failed validation and repeated upgrade of an already current row create no revisions. Preserve identity, document reference and links. Restore follows the same conversion rules and records its source revision.
- **Bulk upgrade.** Preview selected records, confirm the target schema and expected revisions, and submit bounded batches. Each batch is atomic. Report committed, skipped, conflicted and failed IDs. Stop on schema change. Retry only outstanding records after refreshing tokens. Keep incompatible records available for manual correction.

## 3. Save and conflict contract

1. Expose read-only revision fields in dynamic metadata, reserving their names against user definitions. Use JRIAPP original values for the expected record and definition revisions. Verify their presence in the actual update and delete payloads. Reject missing tokens. Include a schema token on inserts and an expected edge revision on link mutations.
2. Within the existing transaction acquire the archive lock, verify membership in the active context, load current metadata and validate changed values. Convert the stored snapshot to the expected published schema, then merge explicitly modified properties by field ID. An explicit null clears an optional field. An omitted property retains its value.
3. Apply an atomic conditional update matching the composite key, expected revision and current state. Confirm the schema token independently. On success append history and return the new revision through the save response. Reject stale or missing rows without retrying. Roll back the entire batch on any failure, including history writes.
4. Return a stable conflict category through the JRIAPP change-set error path and identify the conflicting record. Preserve the local draft. Offer reload, compare and explicit reapply against the latest token. An incompatible schema requires reopening the editor. Do not silently overwrite.
5. Reject deletion with active links until the user removes them. Hide deleted rows from normal queries and file routes. Keep history reachable in a deleted-records view. Restore attributes and UUID as a new revision after current-schema validation. Show any missing required values before submission. Never reactivate previous links implicitly.

A stored schema older than the published schema is normal. A client editing against an outdated published schema must refresh and review changes before retrying. Reject a stale schema token even when the record revision still matches.

## 4. UI and code boundaries

- Add **Draft**, **Compare**, **Preview**, **Publish** and **Versions** actions to the schema designer. Show **View original**, **Upgrade** and **Upgrade selected** in the archive. Keep unsaved input when the published schema changes. Refresh affected active contexts without evicting historical metadata.

- Add a **History** action to all record types. Show revision, operation, time, actor and relation changes. Compare two snapshots by field ID and show the name from each revision, distinguishing absent fields, nulls and values. Display historical links read-only. Confirm restore with source and current revision numbers.
- Keep the simulated download boundary explicit. `Application/Controllers/ArchiveController.cs:22` generates new random bytes on every request. History preserves the reference only. Reproducing original files, real authentication and retention policy are outside this demo.
- Move context ownership, indexed relationships, loading and writes into an Angular archive service. Keep forms and presentation in the component. Use typed catalog rows and key relation groups by link ID and direction. Resolve creator display names from designated metadata, with an ID fallback.
- Refresh the changed rows and affected indexes after save. Preserve parent sets, selected path and search. If an edge disappears, retreat to the nearest valid ancestor. Invalidate affected metadata after schema changes. Cancel or ignore stale loads after a context switch.
- Separate database access from metadata construction and field conversion. Map columns explicitly. Use asynchronous Npgsql operations and cancellation for request I/O. Bound history queries and filter by indexed composite identity. Measure the larger seed before introducing lazy loading for ordinary navigation.

## 5. Seed and acceptance scenarios

The seed creates the initial snapshots in the empty versioned archive. Six employees create 8 cases, 14 contracts, 20 acts and 24 invoices. The five partitions hold 72 records. There are 59 contains links and 66 created-by links. The original demonstration chain remains available. No extra installation file is required.

| Scenario | Expected result | Tasks |
|---|---|---|
| Shared contract | D-2027-002 opens from cases A-01 and A-2027-002. An edit through either path is visible on the other with one common revision history. | S1, V2, Q2 |
| Empty branches | A-2027-008, D-2027-014 and ACT-2027-020 have creators and no children. Returning by breadcrumb issues zero parent queries. | S1, Q2 |
| Competing saves | Two sessions load revision 1. Only one save creates revision 2. The loser retains a draft. A failed multi-row save leaves no partial snapshots. | V2, V5 |
| Schema evolution | Run the three-version Договор example. Verify unchanged counts after publication, manual correction of Contractor, a single new revision after upgrade and original historical field names. | E1, E2, E3 |
| Failed conversion | Convert a nonnumeric string to Integer. Preview and the upgrade list agree. Historical viewing works. Retry after correction succeeds once. | E2, E3 |
| Mixed versions | Filter, sort and page across projected v1 and v2 rows. An editor opened before publication cannot overwrite v3. A bulk retry creates no duplicate revisions. | E2, E3, V5 |
| Historical graph | Change a creator and remove one parent. Earlier history retains both parents and the original creator. Current navigation immediately reflects the changes. | V3, V4 |
| Restore | Restore revision 1 over revision 2. Under the same schema revision 3 matches the original values and UUID. The timeline still contains revision 2. | V4, V5 |

Run PostgreSQL scenarios against disposable data. Run the xUnit project directly and the Angular app suite in ChromeHeadless. Include a desktop and narrow-screen browser pass for comparison, conflict handling and breadcrumb state.

## 6. Usage documentation

Task D1 covers README.md, DOCS/user-guide.md and DOCS/archive.md. Give a first-time user one short path from opening Archive to finding a contract, editing a record, following a creator link and returning by breadcrumb. Explain with a worked example how changing a form differs from editing one contract. Include preview, upgrade, conflict recovery and restore once available. Mark simulated downloads clearly. Separate installation and developer notes from everyday steps. Remove obsolete instructions and duplicate explanations, preserve unrelated guidance and verify the steps against the released UI.
