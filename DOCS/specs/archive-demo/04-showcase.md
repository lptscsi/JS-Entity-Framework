# JRIAPP inspector, simulated roles and bulk actions

A developer can follow a JRIAPP query and change set from UI to commit, switch demo permissions and explain partial success across batches.

Follow the [shared decisions and verification gate](00-master.md). Prerequisite: [Local documents and revision comparison](03-documents-tasks.md) verified. Track work in the [companion checklist](04-showcase-tasks.md).

## 0. Define the demo boundary

1. Trace Startup.getCurrentUser, ArchiveEndpoint, ArchiveDomain.Commit, archive.service.ts and the existing JRIAPP permission and change-set APIs.
2. Introduce explicit Development-only switches for impersonation and inspection.
3. Scope them to archive requests and leave other demo services untouched.
4. Document that the local role selector is a simulation.

**Acceptance**

Capture a normal query, validation failure and successful edit. Verify switching features off removes the selector, ignores demo identity headers and leaves Products, Customers and Dynamic behavior unchanged.

## 1. Apply simulated permissions

1. Use an allowlisted per-tab persona key and resolve claims on the server.
2. Reader can browse, inspect history and download.
3. Editor adds record edits, attachments and membership changes.
4. Archivist adds delete, restore and upgrade.
5. Administrator adds schema design, publication and worker control.
6. All share record visibility.
7. Check both generic JRIAPP handlers and custom actions, including mixed batches.
8. Set the transaction actor from the resolved identity.

**Acceptance**

Run a direct API allow and deny matrix including draft, preview, publish, repair, historical download and bulk actions. Reject unknown personas. Verify denied writes leave no snapshots. Change persona with dirty edits, recreate scoped contexts and verify distinct actors in two tabs.

## 2. Expose a bounded inspector

1. Add an opt-in drawer with Metadata, DbSets, Changes, Queries, Associations, Events and Timing views.
2. Use existing public JRIAPP events and archive service adapters first.
3. Capture set, field types, original and current values for the selected demo row, validation, submitted flags, response status, page size and timings.
4. Keep a 100-event in-memory ring.
5. Redact headers, tokens and file bytes.
6. Clear on identity or navigation change.
7. Dispose subscriptions.
8. Avoid global debug hooks.

**Acceptance**

Verify zero extra requests with the inspector enabled, no listeners after teardown, bounded memory and clear-on-switch. Follow an invalid edit, correction, save and conflict. Match displayed counts to the network and persisted state.

## 3. Implement bounded batch editing

1. Select explicit IDs from one set and show original revision, proposed patch and validation per row.
2. Support common field edits, linking, unlinking and existing upgrades.
3. Reuse change sets for compatible writes.
4. Cap transactions at 20 rows, preview boundaries and stop on failure.
5. Keep committed, failed and remaining IDs distinct.
6. Re-read uncertain results before retrying.
7. Never infer selection of unseen pages.

**Acceptance**

Test 0, 1, 20 and 21 rows, a stale middle row, duplicate relationship, mixed permission denial, interruption after commit and retry. Verify full rollback within the failed batch and no duplicate retry of a prior batch.

## 4. Demonstrate interchange

1. Add CSV import preview for one entity using stable field mapping, typed validation, line numbers and explicit confirmation.
2. Start with create-only imports and cap at 500 rows.
3. Export selected rows as UTF-8 CSV with safe spreadsheet cells.
4. Offer a bounded ZIP of selected documents with safe unique names, missing-file report and a total byte cap.
5. Add a guided inspector and bulk scenario.

**Acceptance**

Test quoted delimiters, newlines, Unicode, formula-like cells, invalid dates, duplicate headers, missing files and duplicate filenames. Verify denied imports and downloads, cancellation and server limits. In Chrome review a batch and inspect its submitted changes.

## 5. Verify and hand off

1. Run the shared verification gate.
2. Repeat the milestone workflow from a fresh fixture, document it and verify earlier scenarios still work.
3. Confirm the prerequisites for [the next milestone](05-administration.md).

**Acceptance**

Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
