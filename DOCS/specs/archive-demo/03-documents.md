# Local documents and revision comparison

A presenter can attach a real document, replace it, compare revisions and restore the original bytes. Use local files and the existing archive revision model.

Follow the [shared decisions and verification gate](00-master.md). Prerequisite: [Unified workspace and metadata-driven search](02-workspace-tasks.md) verified. Track work in the [companion checklist](03-documents-tasks.md).

## 0. Trace the document lifecycle

1. Follow ArchiveController.Download, ArchiveService.HasDocument, ArchiveSession mutation and projection code, ArchiveHistory and the UI download link.
2. Record that every snapshot currently requires a document UUID and downloads produce random bytes.
3. Define the attachment as optional metadata for that UUID.
4. Bind an upload to a fresh UUID on a new revision.
5. Never attach bytes retroactively to older revisions.

**Acceptance**

Add tests for a metadata-only record, an unattached UUID, a non-document type, a stale revision and the same record reached through both parents.

## 1. Implement storage and fixtures

1. Introduce IArchiveDocumentStore and a filesystem adapter rooted in a configured gitignored directory outside static content.
2. Use generated keys, immutable files, staging and atomic moves.
3. Add file metadata to create-archive.sql including original display name, size, verified type and SHA-256.
4. Keep a missing metadata row meaningful.
5. Seed deterministic sample references and provide a local materializer for original PDF, text and image samples.
6. Make verification and reset check the fixture marker and file root together.

**Acceptance**

Run the two SQL files without a file root and verify graceful absence. Materialize twice without changing revisions. Verify content hashes after restart. Reject path traversal, symlinks escaping the root, duplicate keys and unrelated reset paths.

## 2. Save and retrieve revisions

1. Add a streamed attach or replace action scoped to navigation, entity and record.
2. Require expected revision and schema.
3. Limit files to 10 MiB initially and accept validated PDF, PNG, JPEG or UTF-8 text.
4. Stage before acquiring the write lock.
5. Finalize bytes before committing the metadata, Edit snapshot and projection together.
6. Compensate failed writes and provide a dry-run orphan check for interrupted requests.
7. Preserve references across edits, upgrades, delete and restore.

**Acceptance**

Inject disk failure, concurrent replacement, DB rollback and lost response. Verify one winning revision, no overwritten bytes and no committed reference to a failed upload. Resolve downloads by authorized record and revision, reject mismatches, and distinguish absent files from corruption. Never return simulated bytes.

## 3. Add preview and comparison

1. Extend the details panel with file picker, drop target, upload status, cancel, download and replacement confirmation.
2. Serve trusted types with nosniff, safe filenames and private caching rules.
3. Render text as text, isolate PDF viewing and provide a download fallback.
4. Release preview URLs on switch and destroy.
5. Extend existing History comparison to arbitrary revisions by stable field ID.
6. Show renamed, removed and changed values, document metadata and paged edge changes as of each change ID.

**Acceptance**

Use a keyboard and mobile picker in Chrome. Test hostile names, empty, unsupported and oversized files, rapid switching, missing content, a rename and a relationship-only change. Inspect memory and network for stale previews or eager history expansion.

## 4. Rehearse restore

1. Show a restore preview with source revision, target schema, corrections required and document choice.
2. Preserve existing record-only restore semantics and clearly identify relationships that will stay unchanged.
3. Add a guided replace, compare and restore exercise using the Business dataset.

**Acceptance**

Upload A, edit attributes, replace with B, compare, restore A and verify a new revision with the original hash. Confirm B remains downloadable from history, both parents see A and no relationship moves occurred. Check stale restore rejection.

## 5. Verify and hand off

1. Run the shared verification gate.
2. Repeat the milestone workflow from a fresh fixture, document it and verify earlier scenarios still work.
3. Confirm the prerequisites for [the next milestone](04-showcase.md).

**Acceptance**

Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
