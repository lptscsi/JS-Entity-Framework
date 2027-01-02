# Local documents and revision comparison execution

Read the [specification](03-documents.md) and [master roadmap](00-master.md). Record results here and update [master tracking](00-master-tasks.md) after every phase. Resume at the first open item. Store sanitized evidence under `DOCS/archive-demo-verification/03-documents/`.

```text
/goal Implement DOCS/specs/archive-demo/03-documents.md following DOCS/specs/archive-demo/03-documents-tasks.md and the shared rules in DOCS/specs/archive-demo/00-master.md. Execute phases 0 through 5 sequentially including the shared verification gate. Stop after this milestone. Run automated tests and Chrome DevTools MCP checks on isolated fixtures. Update both the relevant milestone checklist and master tracking table after each phase with evidence. Fix regressions and repeat failed checks before advancing. Leave unverified work open. Do not commit or push.
```

## 0. Trace the document lifecycle

- [x] 0.1 Complete the numbered steps in phase 0 and review changes against the specification.
- [x] 0.2 Add tests for a metadata-only record, an unattached UUID, a non-document type, a stale revision and the same record reached through both parents.
- [x] 0.3 Link evidence and update master tracking.

## 1. Implement storage and fixtures

- [x] 1.1 Complete the numbered steps in phase 1 and review changes against the specification.
- [x] 1.2 Run the two SQL files without a file root and verify graceful absence. Materialize twice without changing revisions. Verify content hashes after restart. Reject path traversal, symlinks escaping the root, duplicate keys and unrelated reset paths.
- [x] 1.3 Link evidence and update master tracking.

## 2. Save and retrieve revisions

- [x] 2.1 Complete the numbered steps in phase 2 and review changes against the specification.
- [x] 2.2 Inject disk failure, concurrent replacement, DB rollback and lost response. Verify one winning revision, no overwritten bytes and no committed reference to a failed upload. Resolve downloads by authorized record and revision, reject mismatches, and distinguish absent files from corruption. Never return simulated bytes.
- [x] 2.3 Link evidence and update master tracking.

## 3. Add preview and comparison

- [x] 3.1 Complete the numbered steps in phase 3 and review changes against the specification.
- [x] 3.2 Use a keyboard and mobile picker in Chrome. Test hostile names, empty, unsupported and oversized files, rapid switching, missing content, a rename and a relationship-only change. Inspect memory and network for stale previews or eager history expansion.
- [x] 3.3 Link evidence and update master tracking.

## 4. Rehearse restore

- [x] 4.1 Complete the numbered steps in phase 4 and review changes against the specification.
- [x] 4.2 Upload A, edit attributes, replace with B, compare, restore A and verify a new revision with the original hash. Confirm B remains downloadable from history, both parents see A and no relationship moves occurred. Check stale restore rejection.
- [x] 4.3 Link evidence and update master tracking.

## 5. Verify and hand off

- [x] 5.1 Complete the numbered steps in phase 5 and review changes against the specification.
- [x] 5.2 Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
- [x] 5.3 Link evidence and update master tracking.

## Execution log

| Phase | Revision and changes | Checks and observed results | Evidence | Deviations, blockers and next action |
|---|---|---|---|---|
| 03.0 | 4369ebd + document identity regression | DocumentReferencesBelongToRecordRevisions passed | [Phase 0](../../archive-demo-verification/03-documents/phase-0.md) | Implement local storage. |
| 03.1 | 4369ebd + immutable staged store and deterministic samples | Two file tests passed, repeat materialization and junction refusal checked | [Phase 1](../../archive-demo-verification/03-documents/phase-1.md) | Implement streamed attach and retrieve. |
| 03.2 | 4369ebd + streamed immutable revision endpoints | Disk and DB failures, race, lost reply and download checks passed | [Phase 2](../../archive-demo-verification/03-documents/phase-2.md) | Implement preview and comparison. |
| 03.3 | 4369ebd + attachment picker, preview and two historical views | 135 app tests, Chrome keyboard upload and lazy comparisons passed | [Phase 3](../../archive-demo-verification/03-documents/phase-3.md) | Rehearse file restore. |
| 03.4 | 4369ebd + restore preview and guided rehearsal | A restored at r6, B retained, stale restore 409 | [Phase 4](../../archive-demo-verification/03-documents/phase-4.md) | Run document gate. |
| 03.5 | 4369ebd + document gate and updated guides | 18 messaging, 106 data, 346 library, 135 app passed. Two sales skips | [Phase 5](../../archive-demo-verification/03-documents/phase-5.md) | Define development switches. |
