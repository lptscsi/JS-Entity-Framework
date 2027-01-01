# UUIDv7 record identifiers for the document archive

Implemented on 2027-01-01. See the [implementation and verification checklist](2027-01-01%20archive%20UUIDv7%20record%20identifiers-tasks.md).

## Decision

Give every new archive record one permanent UUIDv7 in `"entity-data".store.id`. A contract keeps that same ID when it appears in two cases, changes form, gains revisions, is deleted or is restored. Users can still find it by its business reference, such as `D-2027-002`. Keep the separate document UUID for file access.

This removes the shared integer sequence limit and makes independently issued record IDs practical across installations. UUIDs increase index size and can reveal approximate creation time. They provide neither authorization nor a guaranteed creation order. Keep visibility checks and use revision and change numbers for history.

Install from scratch on PostgreSQL 16. Replace the existing definitions and fixtures in the two archive SQL files. No migrations, ID mapping for old data, compatibility routes, additional installation scripts or duplicate public key. Deploy the database, API and UI together and start with fresh browser contexts.

## Identifier contract

| Meaning | PostgreSQL | .NET | JSON and Angular |
|---|---|---|---|
| Record key and references to a record | uuid | Guid | Lowercase hyphenated UUID string |
| Optional record filter, parent or scan position | nullable uuid | Guid? | Omitted or null when absent |
| Entity definition, type, navigation and relationship definition IDs | integer | int | number |
| Relationship row ID and historical edge continuation | integer | int | number |
| Field UUID, document UUID and draft token | Existing uuid semantics | Guid where typed | Existing strings |

Keep revision, generation, offset and change counters unchanged. In a relationship row, `Id` identifies the edge, while `SourceId` and `TargetId` identify records. In the schema designer, source and target identify entity definitions and stay numeric.

### Creation and lookup

- On insert, the server assigns `Guid.CreateVersion7()` once before inserting the store row. Return the assigned key through JRIAPP's save response and reconcile the temporary row key. Reject attempts to set a permanent key on create or replace it on edit.
- Require a valid, nonempty version 7 UUID for existing records. Reject numeric, malformed, nil and wrong-version input before writing. Missing optional filters mean no filter. Invalid input must never broaden a query. Use normal validation errors or route rejection, never HTTP 500.
- Keep the partitioned primary key `(entity_id, id)`. PostgreSQL enforces uniqueness within each entity. UUID generation makes collisions across entities unlikely. All lookups, including document access, still require the correct entity and navigation scope. Cross-archive synchronization is outside this change.

## Storage and sample data

In [create-archive.sql](../postgresql/create-archive.sql), remove the identity from `store.id`, require a supplied UUID and check its version and RFC variant using PostgreSQL 16-compatible operations. Retain list partitioning by integer `entity_id`.

| Tables in entity-data | Columns to convert |
|---|---|
| store | id |
| store-version, store-current, pending | record_id |
| record-link, edge-version | source_id, target_id |
| jobs | checkpoint, initially NULL |

Preserve composite foreign keys, active-edge uniqueness, indexes in both directions, history triggers, queue replay and generated projection indexes. Check SQL functions, trigger variables and typed arrays. Keep native UUID comparisons in joins and seeks.

In [seed-archive.sql](../postgresql/seed-archive.sql), use repeatable, valid UUIDv7 fixtures with a fixed timestamp and unique fixture suffixes. Map each sample ordinal to one key for the store, snapshots, projections and edges. Keep this mapping local to the fixture. The two scripts must run independently of the application and without a UUIDv7 extension. Apply the same convention with disjoint fixture ranges to `ArchiveScale.ps1`. Replace arithmetic on stored IDs with explicit fixture lookups.

## Services and browsing

- Update `ArchiveSession` snapshots, mutations, save results, inserts and reads. Carry Guid values through `ArchiveService`, `ArchiveHistory`, draft issue samples and job processing. Use Npgsql UUID parameters, GetGuid and uuid[] for summaries and replay. Bind parent IDs as parameters in relation predicates.
- In `ArchiveDomain` and runtime metadata, use `DataType.Guid` for record keys and record endpoints. Separate the shared numeric key helper where necessary. Verify the framework's generated server key and change tracking with a real save.
- In `ArchiveController`, change record route constraints in history, edges and documents. Convert inspection filters, parent scope, record queue continuation and upgrade batches. Keep the historical edge cursor numeric. Validate the document reference independently.
- In `ArchivePage`, distinguish record and edge result readers, sort keys, filters and signed boundaries. Use a typed UUID tie-breaker for records and an integer for edges. Reject stale or mismatched cursor formats. Preserve direction, null ordering, query scope, generation checks and page limits from [ADR 0001](../adr/0001-archive-scalability.md).
- In `ArchiveJobs`, start with no checkpoint, then scan by native UUID order after the last committed key. Commit progress with the batch. Replay changes even when a new UUID sorts before the checkpoint. Replay must never advance the scan boundary. Preserve verification before publication.
- In Angular's archive service, component and template, use full strings for record selection, links, history, downloads, pending edits, upgrades, breadcrumbs and cache keys. Remove numeric coercion and zero sentinels for record IDs. Preserve numeric edge and catalog keys. Show a readable business label and make the complete UUID available to copy. Never use an abbreviated ID for matching.

## Documentation review

Review the following documentation alongside changes to the record identifier contract.

- [Illustrated guide](../archive.html) previously hard-coded record 16 in prose, SVG text, accessible labels, the form table and interactive captions. Use the contract reference throughout. Show the real fixture UUID once and keep it readable on mobile and in print.
- [Archive instructions](../archive.md) should explain copying an ID, choosing relationship endpoints, finding deleted records and distinguishing the file reference. Clarify which identity sequences remain and that installation requires fresh schemas.
- [Scalability decision](../adr/0001-archive-scalability.md) should gain a dated note about key width, typed boundaries and checkpoint ordering. Preserve the original benchmark evidence and label the old baseline. Record new results separately.
- README and the general user guide link to archive setup and use numeric navigation IDs correctly. Verify their links after editing. Preserve historical specs and completed task records.

## Acceptance

Complete the linked checklist against the converted application. Record commands, versions, pass and skip counts, database checks, browser observations and scale results. A build alone cannot establish that JRIAPP saves, paging and resumable publication work. Mark unexecuted checks as outstanding.
