# Repeatable demo datasets and guided scenarios

A presenter can initialize a separate archive, find a shared contract, demonstrate a change and repeat the exercise without losing sales data. Keep the existing default seed compatible with the automated suites.

Follow the [shared decisions and verification gate](00-master.md). Start with the current clean installation. Track work in the [companion checklist](01-foundation-tasks.md).

## 0. Capture the reference dataset

1. Read DOCS/postgresql/create-archive.sql, seed-archive.sql and RIAPP.DataService.Tests/ArchiveScale.ps1.
2. Run a fresh install and record stable business keys, counts, both parent directions, readiness flags and the existing shared-contract walkthrough.
3. Define a machine-readable dataset manifest with profile, seed version, counts and scenario keys.

**Acceptance**

Assert 72 records, 125 live links, 250 visible directional memberships and two case parents for D-2027-002. Verify the empty schema works without seeding.

## 1. Build the local fixture command

1. Create a repository PowerShell entry point for plan, initialize, verify and reset.
2. Default to a read-only plan.
3. Require a loopback disposable jriapp_archive_demo_<digits> database, matching server identity and a fixture ownership marker for reset.
4. Require the exact target name as confirmation.
5. Stop the fixture host and worker, check for active sessions and foreign dependencies.
6. Refuse shared sales, test, unknown and remote targets.
7. Keep reset out of HTTP.

**Acceptance**

Exercise refusal paths including a misleading connection string and unrelated dependent object. Compare a sentinel table before and after a successful archive-only reset. Rehearse interrupted setup and recovery on disposable data.

## 2. Generate the profiles

1. Use the two complete installation scripts.
2. Extract reusable generation logic from ArchiveScale.ps1 while retaining its guards and -Small and -Collections behavior.
3. Keep Small as default.
4. Target Business at 5,000 records and 20,000 live links, Large at 100,000 and 500,000, Stress at 1 million and 5 million.
5. Count seed rows in totals.
6. Generate in deterministic chunks and print progress.
7. Document disk estimates, cancellation and restart.
8. Never start a large load on page open.

**Acceptance**

Run Small and Business twice and compare logical manifests independent of timestamps and generated field IDs. Check UUIDv7 keys, uniqueness, orphan counts, histories, enabled triggers and both projection readiness flags. Exercise the original small scale modes. Record separate opt-in Large and Stress results when run.

## 3. Make Business tell a story

1. Use the normal mutation and publication paths to create a renamed field, compatible upgrade, outstanding correction, restored and deleted records, shared parents and a cycle allowed by the model.
2. Reserve fixture keys for the later file and worker exercises.
3. Keep the 100,000-child case in a separate scale scenario.
4. Expose read-only profile and scenario availability in Development.

**Acceptance**

Query authoritative versions and visible rows independently. Confirm one restore points at an earlier revision, one correction stays outside ordinary results, both paths reach the same shared ID and a cycle terminates in the UI.

## 4. Guide the first visit

1. Add a dismissible Try a scenario panel to /archive.
2. Start with A-01 to D-2027-002 to both parents, a two-tab edit conflict and a schema preview.
3. Each entry supplies prerequisites, start action, visible expected outcome and repeat instructions.
4. Resolve current keys on launch, require explicit writes and show a useful unavailable state for missing data.
5. Let later specs register additional exercises.

**Acceptance**

In Chrome follow the first scenario with keyboard alone, switch contexts, edit the shared contract and verify both paths. Reopen after reset and verify stale progress clears. Check a database without a manifest still supports normal browsing.

## 5. Verify and hand off

1. Run the shared verification gate.
2. Repeat the milestone workflow from a fresh fixture, document it and verify earlier scenarios still work.
3. Confirm the prerequisites for [the next milestone](02-workspace.md).

**Acceptance**

Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
