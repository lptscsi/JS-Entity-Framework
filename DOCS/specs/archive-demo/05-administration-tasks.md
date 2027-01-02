# Schema evolution and worker dashboard execution

Read the [specification](05-administration.md) and [master roadmap](00-master.md). Record results here and update [master tracking](00-master-tasks.md) after every phase. Resume at the first open item. Store sanitized evidence under `DOCS/archive-demo-verification/05-administration/`.

```text
/goal Implement DOCS/specs/archive-demo/05-administration.md following DOCS/specs/archive-demo/05-administration-tasks.md and the shared rules in DOCS/specs/archive-demo/00-master.md. Execute phases 0 through 5 sequentially including the shared verification gate. Stop after this milestone. Run automated tests and Chrome DevTools MCP checks on isolated fixtures. Update both the relevant milestone checklist and master tracking table after each phase with evidence. Fix regressions and repeat failed checks before advancing. Leave unverified work open. Do not commit or push.
```

## 0. Trace job states

- [x] 0.1 Complete the numbered steps in phase 0 and review changes against the specification.
- [x] 0.2 Exercise a Business draft, repair without draft and invalid token. Capture checkpoints, heartbeat, total, pending rows, generation and publication state from SQL and compare to API status.
- [x] 0.3 Link evidence and update master tracking.

## 1. Visualize schema changes

- [x] 1.1 Complete the numbered steps in phase 1 and review changes against the specification.
- [x] 1.2 Demonstrate a compatible rename, required field without default and incompatible conversion. Verify exact totals and samples, stale preview rejection, acknowledgement, original history and correction navigation. Never infer zero affected rows while scanning.
- [x] 1.3 Link evidence and update master tracking.

## 2. Expose worker diagnostics

- [x] 2.1 Complete the numbered steps in phase 2 and review changes against the specification.
- [x] 2.2 Verify idle, scanning, indexing, ready, paused, failed and completed displays. Distinguish waiting for work from a stale heartbeat. Simulate process restart and unavailable diagnostics. Verify status reads cause no writes or wake-ups.
- [x] 2.3 Link evidence and update master tracking.

## 3. Add controls and recovery

- [x] 3.1 Complete the numbered steps in phase 3 and review changes against the specification.
- [x] 3.2 Test direct permission denial, two-tab stale commands, unsupported transitions, dismiss and reopen, poll cancellation and recovery. Confirm ordinary reads remain on the prior generation. Verify the delay holds no database lock.
- [x] 3.3 Link evidence and update master tracking.

## 4. Run the presenter exercise

- [x] 4.1 Complete the numbered steps in phase 4 and review changes against the specification.
- [x] 4.2 Verify no skipped or duplicated records, unchanged historical revisions after projection, one generation switch and exact counts in both directions. Compare the dashboard with SQL. Repeat without delay and run the complete five-spec walkthrough on a fresh Business fixture.
- [x] 4.3 Link evidence and update master tracking.

## 5. Verify and hand off

- [x] 5.1 Complete the numbered steps in phase 5 and review changes against the specification.
- [x] 5.2 Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
- [x] 5.3 Link evidence and update master tracking.

## Execution log

| Phase | Revision and changes | Checks and observed results | Evidence | Deviations, blockers and next action |
|---|---|---|---|---|
| 05.0 | 4369ebd + worker trace | API and SQL matched 4942 rows, repair activated and stale pause rejected | [Phase 0](../../archive-demo-verification/05-administration/phase-0.md) | Add timeline. |
| 05.1 | 4369ebd + schema timeline and correction navigation | 146 Angular tests passed, SQL matched exact 4941 corrections | [Phase 1](../../archive-demo-verification/05-administration/phase-1.md) | Implement diagnostics. |
| 05.2 | 4369ebd + paged read-only diagnostics and process observer | 148 app and 5 worker tests passed, live completion checked | [Phase 2](../../archive-demo-verification/05-administration/phase-2.md) | Guard controls and polling. |
| 05.3 | 4369ebd + token and stage guards, visible polling, delay | 149 app and 23 PostgreSQL tests, 403 and two 409s | [Phase 3](../../archive-demo-verification/05-administration/phase-3.md) | Rehearse restart. |
| 05.4 | 4369ebd + guided publication and recovery | Two fresh Business walkthroughs with and without delay, SQL reconciled | [Phase 4](../../archive-demo-verification/05-administration/phase-4.md) | Run final gate and Small. |
| 05.5 | 4369ebd + final verification and documentation | 18 messaging, 117 data, 346 library, 149 app passed, two sales skips | [Phase 5](../../archive-demo-verification/05-administration/phase-5.md) | Roadmap complete. |
