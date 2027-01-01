# Archive versioning and code quality - Task tracker

[Specification and review](2027-01-01%20archive%20versioning%20and%20code%20quality.md)

**Progress** 13 of 13 complete. See the verification log below.

## Phase 0. Review and fixtures

- [x] **R1. Review the current save and navigation paths.** Record concrete failure modes, file locations, priorities and tests in section 1 of the spec.
- [x] **S1. Expand the existing seed.** Keep two standalone setup files. Verify 5 partitions, 72 records, 59 contains edges, 66 distinct records linked to 6 creators and 27 complete paths on isolated PostgreSQL schemas. Preserve the existing empty-archive guard.

## Phase 1. Protect writes

- [x] **V1. Add revision storage.** Follow section 2. Add current pointers, change IDs, draft storage and immutable snapshots for definitions, records and edges. Store attributes in store-version by stable field UUID. Seed revision 1 with matching schema references. Rewrite only the two standalone scripts for clean installation. Check unique revision keys, composite references and a single baseline change with 5 definition, 72 record and 125 edge snapshots. Verify rollback on seed failure.
- [x] **V2. Implement conditional writes after V1.** Start with same-schema saves and reject old-schema edits until E3. Round-trip expected revisions through real JRIAPP metadata, submit and delete requests. Test stale updates, omitted versus cleared attributes, no-ops, logical deletes, concurrent edits and an induced history write failure. A failed batch must leave all current rows and history unchanged.
- [x] **V3. Version links after V1 and V2.** Capture endpoint and relation changes. Retire rather than redefine referenced relations. Test two navigations over one record, historical creator names, deleted links and a shared contract losing one parent.

## Phase 2. Improve maintainability

- [x] **Q1. Separate persistence and mapping.** Isolate metadata construction, SQL access and typed conversion. Replace ordinal assumptions with explicit mappings. Exercise reordered columns, nullable dates, decimals, cancellation and constrained history queries. Confirm static catalog and request isolation tests still pass.
- [x] **Q2. Separate Angular context ownership from rendering.** Use typed catalog rows and relationship identifiers. Test translated creator labels, late responses, path and filter retention after editing, and zero parent queries on breadcrumb return. Compare request counts before and after a deep save using S1.

## Phase 3. Evolve schemas

- [x] **E1. Build the draft lifecycle after V1 and Q1.** Add draft creation, edit tokens, field comparison and discard to the static service and designer. Preserve field IDs on rename and reorder. Reject reserved names, duplicate IDs and changes of meaning under an old ID. Verify drafts never change live metadata. Test creating a draft from a retired revision.
- [x] **E2. Implement conversion, preview and publication after E1 and V2.** Share one converter across all read and write paths. Cover every rule in section 2.2, including precision loss, explicit null, invalid input and skipped revisions. Publish atomically after checking the base, draft token and fresh preview. Race publication with a first insert. Verify publishing creates no record revisions. Test projected filtering, sorting, counts and paging, metadata refresh and access to unresolved rows.
- [x] **E3. Deliver lazy and bulk upgrades after E2 and Q2.** Add status, original view, correction form and single or selected upgrades. Complete the three-version Договор example. Verify a read creates zero revisions and upgrade plus edit creates one. Test cancellation, concurrent changes, interrupted batches and idempotent retry. Confirm links and document references survive.

## Phase 4. Expose history

- [x] **V4. Add history, comparison and restore after V3 and E3.** Return scoped, paginated history. Render snapshots in a read-only historical context. Compare by field ID across renames. Restore through the current converter with validation. Verify restoring revision 1 over revision 2 adds revision 3 without rewriting edges. Confirm deleted records are discoverable in history and inaccessible from ordinary download routes.
- [x] **V5. Finish conflict handling and acceptance after Q2 and V4.** Preserve unsaved input, compare server values and require explicit reapply. Run section 5 with two browser sessions, desktop and mobile layouts, xUnit and ChromeHeadless. Document the simulated file and identity limitations and the tested clean installation procedure.

## Phase 5. Simplify the user guide

- [x] **D1. Review and clean up usage documentation after V5.** Audit README.md, DOCS/user-guide.md and DOCS/archive.md against the running demo. Remove obsolete steps, duplicate instructions and broken links. Move developer details out of the everyday walkthrough and preserve unrelated topics. Explain schema changes and record edits in plain language using one contract. Follow section 6 as a first-time user with no SQL or framework knowledge. Verify every button name and example, conflict recovery and restore. Link to one authoritative walkthrough from the README.

## Verification log

2027-01-01

- Installed the two scripts on isolated PostgreSQL 15.5. Induced a failure before seed commit and verified zero entities remained. The successful seed created five definitions, 72 records and 125 edges at one baseline change.
- Built the .NET solution and ran the test project against a clean seed. 73 passed, including the archive database tests. Two unrelated PostgreSQL suites skipped. Tests cover failed history writes, cancellation while waiting for the lock, historical creator and parent links, paging, conversions and restoration.
- Exercised schema changes on disposable data. A concurrent first insert invalidated the pending publication. A stale form with a renamed field returned SchemaConflict. A malformed insert with no Id slot now fails before commit. An invalid integer conversion appeared in preview and inspection. Correcting it created one revision and retrying created none.
- Queried mixed invoice schemas over HTTP. The sorted first page included both versions. Filtering to 2027 yielded 23 records and page two returned invoices 022 and 021. Historical save requests returned HTTP 400.
- ChromeHeadless passed 110 app tests. The production build succeeded with an initial bundle budget warning. Checked two sessions, desktop and 390 px mobile views, conflict comparison, explicit reapply, history and restore. The baseline save path reloaded all 16 sets (4 catalog, 5 record, 7 relationship). The new deep save issued one query and one inspection after submit. Breadcrumb return issued zero requests.
- Followed the [archive guide](../archive.md) on the clean seed from A-01 through D-2027-002 to the creator and back. The original search and one filtered case remained.
