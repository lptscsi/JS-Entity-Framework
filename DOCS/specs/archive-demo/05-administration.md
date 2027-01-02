# Schema evolution and worker dashboard

A presenter can explain schema evolution, follow projection checkpoints, recover an interrupted job and inspect relationship maintenance without external monitoring.

Follow the [shared decisions and verification gate](00-master.md). Prerequisite: [JRIAPP inspector, simulated roles and bulk actions](04-showcase-tasks.md) verified. Track work in the [companion checklist](05-administration-tasks.md).

## 0. Trace job states

1. Read ArchiveJobs.cs, ArchiveDrafts.cs, ArchiveWorker.cs, ArchiveNotifier.cs and the current Preview UI.
2. Map start, repair, status, pause and resume to actual stage and token checks.
3. Distinguish a prepared draft from a published generation.
4. Record which rows disappear after completion.

**Acceptance**

Exercise a Business draft, repair without draft and invalid token. Capture checkpoints, heartbeat, total, pending rows, generation and publication state from SQL and compare to API status.

## 1. Visualize schema changes

1. Build a timeline from published definitions and the draft.
2. Match fields by stable ID across revisions.
3. Show adds, removals, renames, type, optionality, default and index changes.
4. Use existing preview conversion results for affected counts and bounded examples.
5. Link to filtered correction records after publication.
6. Provide a keyboard-readable table alternative.

**Acceptance**

Demonstrate a compatible rename, required field without default and incompatible conversion. Verify exact totals and samples, stale preview rejection, acknowledgement, original history and correction navigation. Never infer zero affected rows while scanning.

## 2. Expose worker diagnostics

1. Add a paged read model for jobs and separate maintenance cards for collection_state and endpoint_progress.
2. Include last heartbeat, generation, checkpoint, counts, elapsed time and sanitized failure text.
3. Track last poll and wake source through a small process-local observer.
4. Label process-local data and unknown totals.
5. If completion removes job rows, retain a bounded local recent activity list with restart semantics visible.

**Acceptance**

Verify idle, scanning, indexing, ready, paused, failed and completed displays. Distinguish waiting for work from a stale heartbeat. Simulate process restart and unavailable diagnostics. Verify status reads cause no writes or wake-ups.

## 3. Add controls and recovery

1. Use the existing token-checked commands for authorized operators.
2. Offer repair only when permitted.
3. Explain whether retry resumes or restarts for each stage.
4. Confirm disruptive actions, disable duplicates and refresh after stale tokens.
5. Poll only while visible, avoid overlapping requests and back off on failure.
6. Provide an optional Development-only delay between completed batches outside transactions, disabled by default.

**Acceptance**

Test direct permission denial, two-tab stale commands, unsupported transitions, dismiss and reopen, poll cancellation and recovery. Confirm ordinary reads remain on the prior generation. Verify the delay holds no database lock.

## 4. Run the presenter exercise

1. Add one guided scenario for draft to review to publish to correction and one for maintenance recovery.
2. Use the existing hosted worker and local message bus.
3. Pause after a committed batch, restart the isolated host, resume, simulate a missed notification and observe polling recovery.
4. Reconcile counts and endpoint history after completion.

**Acceptance**

Verify no skipped or duplicated records, unchanged historical revisions after projection, one generation switch and exact counts in both directions. Compare the dashboard with SQL. Repeat without delay and run the complete five-spec walkthrough on a fresh Business fixture.

## 5. Verify and hand off

1. Run the shared verification gate.
2. Repeat the milestone workflow from a fresh fixture, document it and verify earlier scenarios still work.
3. Complete the final demonstration and link the evidence in the master checklist.

**Acceptance**

Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
