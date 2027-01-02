# Archive demo execution

Read the [master specification](00-master.md) before starting.

```text
/goal Implement DOCS/specs/archive-demo/00-master.md following DOCS/specs/archive-demo/00-master-tasks.md and the shared rules in DOCS/specs/archive-demo/00-master.md. Execute milestones 01 through 05 sequentially, following each linked specification and companion checklist through its verification gate. Finish with the final demonstration. Run automated tests and Chrome DevTools MCP checks on isolated fixtures. Update both the relevant milestone checklist and master tracking table after each phase with evidence. Fix regressions and repeat failed checks before advancing. Leave unverified work open. Do not commit or push.
```

## Tracking

After every phase replace the progress cell with the last verified phase, a link to evidence and the next action. Mark complete only after phase 5.

| Complete | Milestone checklist | Progress |
|---|---|---|
| Complete | [Repeatable demo datasets and guided scenarios](01-foundation-tasks.md) | [Phase 5](../../archive-demo-verification/01-foundation/phase-5.md) verified. Map workspace navigation. |
| Complete | [Unified workspace and metadata-driven search](02-workspace-tasks.md) | [Phase 5](../../archive-demo-verification/02-workspace/phase-5.md) verified. Map document identity. |
| Complete | [Local documents and revision comparison](03-documents-tasks.md) | [Phase 5](../../archive-demo-verification/03-documents/phase-5.md) verified. Define development switches. |
| Complete | [JRIAPP inspector, simulated roles and bulk actions](04-showcase-tasks.md) | [Phase 5](../../archive-demo-verification/04-showcase/phase-5.md) verified. Trace worker states. |
| Complete | [Schema evolution and worker dashboard](05-administration-tasks.md) | [Phase 5](../../archive-demo-verification/05-administration/phase-5.md) verified. Roadmap complete. |

- [x] 01 Repeatable demo datasets and guided scenarios accepted with evidence.
- [x] 02 Unified workspace and metadata-driven search accepted with evidence.
- [x] 03 Local documents and revision comparison accepted with evidence.
- [x] 04 JRIAPP inspector, simulated roles and bulk actions accepted with evidence.
- [x] 05 Schema evolution and worker dashboard accepted with evidence.
- [x] Repeat the final demonstration after reset, verify Small independently and publish a [sanitized verification summary with known limitations](../../archive-demo-verification/README.md).

## Execution log

| Phase | Revision and changes | Checks and observed results | Evidence | Deviations, blockers and next action |
|---|---|---|---|---|
| 01.0 | 4369ebd + manifest query | 100 passed, 2 sales skips. Seed matched | [Phase 0](../../archive-demo-verification/01-foundation/phase-0.md) | Build guarded fixture command. |
| 01.1 | 4369ebd + local fixture command | Six input refusals, external view and recovery passed | [Phase 1](../../archive-demo-verification/01-foundation/phase-1.md) | Generate profiles. |
| 01.2 | 4369ebd + shared SQL generator | Repeated both profiles and both small scale modes | [Phase 2](../../archive-demo-verification/01-foundation/phase-2.md) | Build Business history. |
| 01.3 | 4369ebd + Business story and development profile | Cycle terminated, restore and correction verified | [Phase 3](../../archive-demo-verification/01-foundation/phase-3.md) | Add scenario launcher. |
| 01.4 | 4369ebd + scenario launcher and second Business context | Keyboard save, both cases, context switch, reset and fallback checked | [Phase 4](../../archive-demo-verification/01-foundation/phase-4.md) | Run shared gate. |
| 01.5 | 4369ebd + documentation and gate | 18 messaging, 100 data, 346 library, 127 app passed. Two sales skips | [Phase 5](../../archive-demo-verification/01-foundation/phase-5.md) | Map workspace navigation. |
| 02.0 | 4369ebd + navigation measurements and red tests | Both paths one request each. Two expected failures, 127 passed | [Phase 0](../../archive-demo-verification/02-workspace/phase-0.md) | Implement shared state. |
| 02.1 | 4369ebd + workspace state, drawers and selection | 129 passed, browser transitions and deleted selection checked | [Phase 1](../../archive-demo-verification/02-workspace/phase-1.md) | Protect edits and preserve navigation. |
| 02.2 | 4369ebd + edit guard and layout preference | 131 app tests passed. Two-tab conflict reapplied at revision 3 | [Phase 2](../../archive-demo-verification/02-workspace/phase-2.md) | Implement typed query semantics. |
| 02.3 | 4369ebd + versioned filters and composite keyset paging | 22 archive PostgreSQL tests, 102 data passed and two sales skips | [Phase 3](../../archive-demo-verification/02-workspace/phase-3.md) | Build search controls. |
| 02.4 | 4369ebd + metadata search controls and on-demand type pages | 133 app tests passed. 100k branch exact query used indexed seeks | [Phase 4](../../archive-demo-verification/02-workspace/phase-4.md) | Run milestone gate. |
| 02.5 | 4369ebd + search documentation and full gate | 18 messaging, 102 data, 346 library, 133 app passed. Two sales skips | [Phase 5](../../archive-demo-verification/02-workspace/phase-5.md) | Map document identity. |
| 03.0 | 4369ebd + document identity regression | DocumentReferencesBelongToRecordRevisions passed | [Phase 0](../../archive-demo-verification/03-documents/phase-0.md) | Implement local storage. |
| 03.1 | 4369ebd + immutable staged store and deterministic samples | Two file tests passed, repeat materialization and junction refusal checked | [Phase 1](../../archive-demo-verification/03-documents/phase-1.md) | Implement streamed attach and retrieve. |
| 03.2 | 4369ebd + streamed immutable revision endpoints | Disk and DB failures, race, lost reply and download checks passed | [Phase 2](../../archive-demo-verification/03-documents/phase-2.md) | Implement preview and comparison. |
| 03.3 | 4369ebd + attachment picker, preview and two historical views | 135 app tests, Chrome keyboard upload and lazy comparisons passed | [Phase 3](../../archive-demo-verification/03-documents/phase-3.md) | Rehearse file restore. |
| 03.4 | 4369ebd + restore preview and guided rehearsal | A restored at r6, B retained, stale restore 409 | [Phase 4](../../archive-demo-verification/03-documents/phase-4.md) | Run document gate. |
| 03.5 | 4369ebd + document gate and updated guides | 18 messaging, 106 data, 346 library, 135 app passed. Two sales skips | [Phase 5](../../archive-demo-verification/03-documents/phase-5.md) | Define development switches. |
| 04.0 | 4369ebd + development feature flags | Baseline query and save HTTP 200, invalid title blocked | [Phase 0](../../archive-demo-verification/04-showcase/phase-0.md) | Enforce simulated personas. |
| 04.1 | 4369ebd + archive persona claims, permission checks and tab selector | Nine role tests passed, API matrix and two actors checked | [Phase 1](../../archive-demo-verification/04-showcase/phase-1.md) | Build inspector. |
| 04.2 | 4369ebd + scoped inspector with seven views | 137 app tests, four network requests matched four entries | [Phase 2](../../archive-demo-verification/04-showcase/phase-2.md) | Implement bounded batches. |
| 04.3 | 4369ebd + explicit page batches and server limit | 143 app and 11 targeted backend tests passed, stale middle rolled back | [Phase 3](../../archive-demo-verification/04-showcase/phase-3.md) | Implement interchange. |
| 04.4 | 4369ebd + CSV import, export and document ZIP | 145 app tests and ZIP test passed, Chrome submitted two creates | [Phase 4](../../archive-demo-verification/04-showcase/phase-4.md) | Run gate. |
| 04.5 | 4369ebd + showcase documentation and fresh rehearsal | 18 messaging, 116 data, 346 library, 145 app passed, two sales skips | [Phase 5](../../archive-demo-verification/04-showcase/phase-5.md) | Trace worker states. |
| 05.0 | 4369ebd + worker trace | API and SQL matched 4942 rows, repair activated and stale pause rejected | [Phase 0](../../archive-demo-verification/05-administration/phase-0.md) | Add timeline. |
| 05.1 | 4369ebd + schema timeline and correction navigation | 146 Angular tests passed, SQL matched exact 4941 corrections | [Phase 1](../../archive-demo-verification/05-administration/phase-1.md) | Implement diagnostics. |
| 05.2 | 4369ebd + paged read-only diagnostics and process observer | 148 app and 5 worker tests passed, live completion checked | [Phase 2](../../archive-demo-verification/05-administration/phase-2.md) | Guard controls and polling. |
| 05.3 | 4369ebd + token and stage guards, visible polling, delay | 149 app and 23 PostgreSQL tests, 403 and two 409s | [Phase 3](../../archive-demo-verification/05-administration/phase-3.md) | Rehearse restart. |
| 05.4 | 4369ebd + guided publication and recovery | Two fresh Business walkthroughs with and without delay, SQL reconciled | [Phase 4](../../archive-demo-verification/05-administration/phase-4.md) | Run final gate and Small. |
| 05.5 | 4369ebd + final verification and documentation | 18 messaging, 117 data, 346 library, 149 app passed, two sales skips | [Phase 5](../../archive-demo-verification/05-administration/phase-5.md) | Roadmap complete. |
