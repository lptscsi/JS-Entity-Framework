# Repeatable demo datasets and guided scenarios execution

Read the [specification](01-foundation.md) and [master roadmap](00-master.md). Record results here and update [master tracking](00-master-tasks.md) after every phase. Resume at the first open item. Store sanitized evidence under `DOCS/archive-demo-verification/01-foundation/`.

```text
/goal Implement DOCS/specs/archive-demo/01-foundation.md following DOCS/specs/archive-demo/01-foundation-tasks.md and the shared rules in DOCS/specs/archive-demo/00-master.md. Execute phases 0 through 5 sequentially including the shared verification gate. Stop after this milestone. Run automated tests and Chrome DevTools MCP checks on isolated fixtures. Update both the relevant milestone checklist and master tracking table after each phase with evidence. Fix regressions and repeat failed checks before advancing. Leave unverified work open. Do not commit or push.
```

## 0. Capture the reference dataset

- [x] 0.1 Complete the numbered steps in phase 0 and review changes against the specification.
- [x] 0.2 Assert 72 records, 125 live links, 250 visible directional memberships and two case parents for D-2027-002. Verify the empty schema works without seeding.
- [x] 0.3 Link evidence and update master tracking.

## 1. Build the local fixture command

- [x] 1.1 Complete the numbered steps in phase 1 and review changes against the specification.
- [x] 1.2 Exercise refusal paths including a misleading connection string and unrelated dependent object. Compare a sentinel table before and after a successful archive-only reset. Rehearse interrupted setup and recovery on disposable data.
- [x] 1.3 Link evidence and update master tracking.

## 2. Generate the profiles

- [x] 2.1 Complete the numbered steps in phase 2 and review changes against the specification.
- [x] 2.2 Run Small and Business twice and compare logical manifests independent of timestamps and generated field IDs. Check UUIDv7 keys, uniqueness, orphan counts, histories, enabled triggers and both projection readiness flags. Exercise the original small scale modes. Record separate opt-in Large and Stress results when run.
- [x] 2.3 Link evidence and update master tracking.

## 3. Make Business tell a story

- [x] 3.1 Complete the numbered steps in phase 3 and review changes against the specification.
- [x] 3.2 Query authoritative versions and visible rows independently. Confirm one restore points at an earlier revision, one correction stays outside ordinary results, both paths reach the same shared ID and a cycle terminates in the UI.
- [x] 3.3 Link evidence and update master tracking.

## 4. Guide the first visit

- [x] 4.1 Complete the numbered steps in phase 4 and review changes against the specification.
- [x] 4.2 In Chrome follow the first scenario with keyboard alone, switch contexts, edit the shared contract and verify both paths. Reopen after reset and verify stale progress clears. Check a database without a manifest still supports normal browsing.
- [x] 4.3 Link evidence and update master tracking.

## 5. Verify and hand off

- [x] 5.1 Complete the numbered steps in phase 5 and review changes against the specification.
- [x] 5.2 Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
- [x] 5.3 Link evidence and update master tracking.

## Execution log

| Phase | Revision and changes | Checks and observed results | Evidence | Deviations, blockers and next action |
|---|---|---|---|---|
| 01.0 | 4369ebd + manifest query | 100 passed, 2 sales skips. Seed matched | [Phase 0](../../archive-demo-verification/01-foundation/phase-0.md) | Build guarded fixture command. |
| 01.1 | 4369ebd + local fixture command | Six input refusals, external view and recovery passed | [Phase 1](../../archive-demo-verification/01-foundation/phase-1.md) | Generate profiles. |
| 01.2 | 4369ebd + shared SQL generator | Repeated both profiles and both small scale modes | [Phase 2](../../archive-demo-verification/01-foundation/phase-2.md) | Build Business history. |
| 01.3 | 4369ebd + Business story and development profile | Cycle terminated, restore and correction verified | [Phase 3](../../archive-demo-verification/01-foundation/phase-3.md) | Add scenario launcher. |
| 01.4 | 4369ebd + scenario launcher and second Business context | Keyboard save, both cases, context switch, reset and fallback checked | [Phase 4](../../archive-demo-verification/01-foundation/phase-4.md) | Run shared gate. |
| 01.5 | 4369ebd + documentation and gate | 18 messaging, 100 data, 346 library, 127 app passed. Two sales skips | [Phase 5](../../archive-demo-verification/01-foundation/phase-5.md) | Map workspace navigation. |
