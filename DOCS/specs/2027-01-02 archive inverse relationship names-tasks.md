# Archive inverse relationship names execution

Planned against `9e89195`. Read the [implementation spec](2027-01-02%20archive%20inverse%20relationship%20names.md) before starting.

```text
/goal Implement "DOCS/specs/2027-01-02 archive inverse relationship names.md" following "DOCS/specs/2027-01-02 archive inverse relationship names-tasks.md". Execute phases 0 through 4 sequentially. Update the checklist and execution log after each phase. Run automated tests and verify desktop and mobile with Chrome DevTools MCP against disposable data. Preserve existing links, history and unrelated changes. Fix regressions and repeat failed checks. Leave unverified items open. Do not commit or push.
```

Resume from the first incomplete item after inspecting the current diff. Check a box only when the result and supporting evidence are recorded. Keep sanitized evidence under `DOCS/archive-inverse-names-verification/`.

## 0. Establish the baseline

- [x] 0.1 Record branch, revision, dirty files, running services, tool versions and baseline suite results. Follow the [archive fixture guide](../archive.md) and keep rollback, worker and browser-write databases separate.
- [x] 0.2 Capture both directions of the shared contract, creator shortcut, unnamed definition, self-reference and parallel relations. Save before-state SQL for definition identity, junction revisions, counts and history.

## 1. Extend storage and catalog reads

- [x] 1.1 Test clean install and populated upgrade. Verify existing labels remain null, active uniqueness is unchanged and no reverse definitions or junctions appear.
- [x] 1.2 Verify nullable metadata, query, refresh and old-client payloads. Test omitted, null, blank, Unicode, control characters, HTML-like text and the 128/129 character boundary.
- [x] 1.3 Confirm association identity, visibility, navigation isolation and metadata refresh after a change.

## 2. Edit a live definition safely

- [x] 2.1 Create a named definition. Set, rename and clear the inverse on a definition with active links. Assert stable ID, one revision increment per change and no increment on a no-op.
- [x] 2.2 Verify rejected stale edits from two sessions, retirement, duplicate and structural replacement guards, mixed updates, omitted-field preservation and batch rollback.
- [x] 2.3 Compare before and after SQL. Verify no membership, count, history or projection job changes and unchanged historical labels.

## 3. Add authoring and directional display

- [x] 3.1 Implement both editors, previews, validation, cancel and conflict recovery. Test keyboard operation and old-server fallback.
- [x] 3.2 Unit test the formatter and all navigation surfaces, including unnamed creator links, symmetric names, ambiguous labels, parallel edges, cycles and self-links.
- [x] 3.3 Test incoming Link, Move and Unlink previews and saved endpoint order. Verify one canonical arrow, cached label refresh, navigation switching and draft preservation.

## 4. Verify and release

- [x] 4.1 Build `AngularTest.sln` in Release. Run `RIAPP.DataService.Tests` with both archive fixtures and `RIAPP.Messaging.Tests`. Run both Angular ChromeHeadless suites and production ClientApp build. Follow AGENTS.md for library rebuilds and restore prior services.
- [x] 4.2 With Chrome DevTools MCP at 1440x900 and 390x844, name an active relation, reload, navigate from both ends, clear it and verify restored fallback. Inspect the accessibility tree, network, console and before/after screenshots.
- [x] 4.3 Check a 100,000-child collection, graph and shared parent after rename. Verify exact counts, unchanged request counts and rendering limits. Confirm the schema designer issues no record reads.
- [x] 4.4 Verify mixed versions, rollback and reenable with persisted names. Update guides and publish evidence, limitations and the release decision.

## Execution log

| Phase | Revision and fixture | Checks and evidence | Outcome |
|---|---|---|---|
| Planning | 9e89195 | Specification only | Implementation pending |
| 0 | 9e89195 | [Evidence](../archive-inverse-names-verification/README.md) | Baseline passed. 125 links 2923497c29877a40f5d29d6d70cabbf0, 125 edge versions 80de9be9dc486da0b6f2d947369b1b77, 187 counter rows totaling 250. |
| 1 | 9e89195 | [Evidence](../archive-inverse-names-verification/README.md) | Installed upgrade-archive-inverse.sql on populated test fixtures. All seven legacy labels stayed null. Fresh seed on scale_10302 named definition 2 only. Catalog metadata, read and normalization tests passed including 128 supplementary characters. Release suite 99 passed, two unrelated skips. Live descriptors now include definition revision. Save and compatibility checks follow. |
| 2 | 9e89195 | [Evidence](../archive-inverse-names-verification/README.md) | Release tests passed 100 with two unrelated skips. InverseEditsPreserveActiveLinksAndGuardStructuralChanges exercised named creation, replacement, stale and mixed edits, clearing, omitted fields, no-op, duplicate rollback, stable IDs and SQL comparisons. |
| 3 | 9e89195 | [Evidence](../archive-inverse-names-verification/README.md) | Both editors saved or cleared the label. Two sessions verified stale rejection, draft retention and comparison. Link, Move and Unlink previews kept the original endpoint order. Shared contract had two incoming arrows, the renamed breadcrumb reloaded both cases and all SQL checksums matched after clear at revision 5. Angular 346 library and 126 application tests passed. |
| 4 | 9e89195 | [Evidence](../archive-inverse-names-verification/README.md) | Release build clean. Data services 100 passed, two unrelated skips. Messaging 18, Angular library 346 and app 126 passed. Production build and Chrome desktop, mobile, compatibility and scale checks passed. Existing bundle warning remains. |
