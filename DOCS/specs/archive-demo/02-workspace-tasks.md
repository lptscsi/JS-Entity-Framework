# Unified workspace and metadata-driven search execution

Read the [specification](02-workspace.md) and [master roadmap](00-master.md). Record results here and update [master tracking](00-master-tasks.md) after every phase. Resume at the first open item. Store sanitized evidence under `DOCS/archive-demo-verification/02-workspace/`.

```text
/goal Implement DOCS/specs/archive-demo/02-workspace.md following DOCS/specs/archive-demo/02-workspace-tasks.md and the shared rules in DOCS/specs/archive-demo/00-master.md. Execute phases 0 through 5 sequentially including the shared verification gate. Stop after this milestone. Run automated tests and Chrome DevTools MCP checks on isolated fixtures. Update both the relevant milestone checklist and master tracking table after each phase with evidence. Fix regressions and repeat failed checks before advancing. Leave unverified work open. Do not commit or push.
```

## 0. Map existing navigation

- [x] 0.1 Complete the numbered steps in phase 0 and review changes against the specification.
- [x] 0.2 Capture the same contract opened through each parent. Record request counts and retained row counts on a small and a high-fanout fixture.
- [x] 0.3 Link evidence and update master tracking.

## 1. Share selection and layout

- [x] 1.1 Complete the numbered steps in phase 1 and review changes against the specification.
- [x] 1.2 Verify table to tree to graph and back by ID, including different paths to one record. Verify keyboard resizing, focus return, browser Back, deleted selection, rapid switching and unavailable storage. Keep /archive?relationships=off functional.
- [x] 1.3 Link evidence and update master tracking.

## 2. Protect edits and preserve navigation

- [x] 2.1 Complete the numbered steps in phase 2 and review changes against the specification.
- [x] 2.2 Test failed saves, conflict reapply, cancelled navigation and late responses. Confirm returning to a branch restores its filter and position or offers a clear restart when a cursor expired.
- [x] 2.3 Link evidence and update master tracking.

## 3. Implement typed query semantics

- [x] 3.1 Complete the numbered steps in phase 3 and review changes against the specification.
- [x] 3.2 Compare IDs against independent SQL for nested conditions, nulls, duplicate sort values, Unicode, dates, forward and reverse paging. Reject stale or unknown fields and excessive depth. Verify no duplicates or gaps and no change to unrelated JRIAPP consumers.
- [x] 3.3 Link evidence and update master tracking.

## 4. Build the search experience

- [x] 4.1 Complete the numbered steps in phase 4 and review changes against the specification.
- [x] 4.2 Find D-2027-002 globally and through both parents. Check saved-search reload, rename, incompatible field and clear. Inspect network and query plans on a 100,000-child branch. Preserve two 50-row windows, graph limits and existing server-side seeks. Add a guided search exercise.
- [x] 4.3 Link evidence and update master tracking.

## 5. Verify and hand off

- [x] 5.1 Complete the numbered steps in phase 5 and review changes against the specification.
- [x] 5.2 Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
- [x] 5.3 Link evidence and update master tracking.

## Execution log

| Phase | Revision and changes | Checks and observed results | Evidence | Deviations, blockers and next action |
|---|---|---|---|---|
| 02.0 | 4369ebd + navigation measurements and red tests | Both paths one request each. Two expected failures, 127 passed | [Phase 0](../../archive-demo-verification/02-workspace/phase-0.md) | Implement shared state. |
| 02.1 | 4369ebd + workspace state, drawers and selection | 129 passed, browser transitions and deleted selection checked | [Phase 1](../../archive-demo-verification/02-workspace/phase-1.md) | Protect edits and preserve navigation. |
| 02.2 | 4369ebd + edit guard and layout preference | 131 app tests passed. Two-tab conflict reapplied at revision 3 | [Phase 2](../../archive-demo-verification/02-workspace/phase-2.md) | Implement typed query semantics. |
| 02.3 | 4369ebd + versioned filters and composite keyset paging | 22 archive PostgreSQL tests, 102 data passed and two sales skips | [Phase 3](../../archive-demo-verification/02-workspace/phase-3.md) | Build search controls. |
| 02.4 | 4369ebd + metadata search controls and on-demand type pages | 133 app tests passed. 100k branch exact query used indexed seeks | [Phase 4](../../archive-demo-verification/02-workspace/phase-4.md) | Run milestone gate. |
| 02.5 | 4369ebd + search documentation and full gate | 18 messaging, 102 data, 346 library, 133 app passed. Two sales skips | [Phase 5](../../archive-demo-verification/02-workspace/phase-5.md) | Map document identity. |
