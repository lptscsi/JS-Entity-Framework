# JRIAPP inspector, simulated roles and bulk actions execution

Read the [specification](04-showcase.md) and [master roadmap](00-master.md). Record results here and update [master tracking](00-master-tasks.md) after every phase. Resume at the first open item. Store sanitized evidence under `DOCS/archive-demo-verification/04-showcase/`.

```text
/goal Implement DOCS/specs/archive-demo/04-showcase.md following DOCS/specs/archive-demo/04-showcase-tasks.md and the shared rules in DOCS/specs/archive-demo/00-master.md. Execute phases 0 through 5 sequentially including the shared verification gate. Stop after this milestone. Run automated tests and Chrome DevTools MCP checks on isolated fixtures. Update both the relevant milestone checklist and master tracking table after each phase with evidence. Fix regressions and repeat failed checks before advancing. Leave unverified work open. Do not commit or push.
```

## 0. Define the demo boundary

- [x] 0.1 Complete the numbered steps in phase 0 and review changes against the specification.
- [x] 0.2 Capture a normal query, validation failure and successful edit. Verify switching features off removes the selector, ignores demo identity headers and leaves Products, Customers and Dynamic behavior unchanged.
- [x] 0.3 Link evidence and update master tracking.

## 1. Apply simulated permissions

- [x] 1.1 Complete the numbered steps in phase 1 and review changes against the specification.
- [x] 1.2 Run a direct API allow and deny matrix including draft, preview, publish, repair, historical download and bulk actions. Reject unknown personas. Verify denied writes leave no snapshots. Change persona with dirty edits, recreate scoped contexts and verify distinct actors in two tabs.
- [x] 1.3 Link evidence and update master tracking.

## 2. Expose a bounded inspector

- [x] 2.1 Complete the numbered steps in phase 2 and review changes against the specification.
- [x] 2.2 Verify zero extra requests with the inspector enabled, no listeners after teardown, bounded memory and clear-on-switch. Follow an invalid edit, correction, save and conflict. Match displayed counts to the network and persisted state.
- [x] 2.3 Link evidence and update master tracking.

## 3. Implement bounded batch editing

- [x] 3.1 Complete the numbered steps in phase 3 and review changes against the specification.
- [x] 3.2 Test 0, 1, 20 and 21 rows, a stale middle row, duplicate relationship, mixed permission denial, interruption after commit and retry. Verify full rollback within the failed batch and no duplicate retry of a prior batch.
- [x] 3.3 Link evidence and update master tracking.

## 4. Demonstrate interchange

- [x] 4.1 Complete the numbered steps in phase 4 and review changes against the specification.
- [x] 4.2 Test quoted delimiters, newlines, Unicode, formula-like cells, invalid dates, duplicate headers, missing files and duplicate filenames. Verify denied imports and downloads, cancellation and server limits. In Chrome review a batch and inspect its submitted changes.
- [x] 4.3 Link evidence and update master tracking.

## 5. Verify and hand off

- [x] 5.1 Complete the numbered steps in phase 5 and review changes against the specification.
- [x] 5.2 Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
- [x] 5.3 Link evidence and update master tracking.

## Execution log

| Phase | Revision and changes | Checks and observed results | Evidence | Deviations, blockers and next action |
|---|---|---|---|---|
| 04.0 | 4369ebd + development feature flags | Baseline query and save HTTP 200, invalid title blocked | [Phase 0](../../archive-demo-verification/04-showcase/phase-0.md) | Enforce simulated personas. |
| 04.1 | 4369ebd + archive persona claims, permission checks and tab selector | Nine role tests passed, API matrix and two actors checked | [Phase 1](../../archive-demo-verification/04-showcase/phase-1.md) | Build inspector. |
| 04.2 | 4369ebd + scoped inspector with seven views | 137 app tests, four network requests matched four entries | [Phase 2](../../archive-demo-verification/04-showcase/phase-2.md) | Implement bounded batches. |
| 04.3 | 4369ebd + explicit page batches and server limit | 143 app and 11 targeted backend tests passed, stale middle rolled back | [Phase 3](../../archive-demo-verification/04-showcase/phase-3.md) | Implement interchange. |
| 04.4 | 4369ebd + CSV import, export and document ZIP | 145 app tests and ZIP test passed, Chrome submitted two creates | [Phase 4](../../archive-demo-verification/04-showcase/phase-4.md) | Run gate. |
| 04.5 | 4369ebd + showcase documentation and fresh rehearsal | 18 messaging, 116 data, 346 library, 145 app passed, two sales skips | [Phase 5](../../archive-demo-verification/04-showcase/phase-5.md) | Trace worker states. |
