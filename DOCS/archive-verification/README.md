# Archive framework verification

2027-01-02. Baseline `69028ed`, candidate working tree based on that revision, Angular production build `d955bf62b716b88c`. Windows, .NET SDK 10.0.404 targeting net9.0, Node 26.13.1, Chrome 159.0.8154.113, Playwright Core 1.56.1, PostgreSQL 15.5 in Docker. The final conflict review build 983bbfa59b063602 passed the two-session publication and smoke checks after the incompatible-field fix. The scale timings are from the preceding build. The test host uses the demo identity.

## Result

The measured scenarios pass their latency budgets. Hold general release pending the additional checks in the [checklist](../specs/2027-01-02%20JRIApp%20archive%20framework%20improvements-tasks.md). Keep the existing UI available for rollback. The separate stress case with nearly a million edges on one case exceeded the 12 second browser limit on the baseline. Its history query includes successor versions of moved edges. The page provider leaves that archive query unchanged. The history timings below cover ordinary contracts with at least 20 edits. They do not establish an upper bound for heavily linked cases.

Release build passed with three existing nullable warnings. Data service tests passed 95 with two unrelated PostgreSQL suites skipped. Both archive databases were enabled. Messaging passed 18, library passed 346, Angular application passed 112. Production build passed with an initial bundle warning of 2.15 MB against 2 MB, up from 2.14 MB. No generated client or snapshot changes.

## Measurements

[Sanitized measurement data](measurements.json) includes HTTP duration sums per action at p95, mean response body bytes, request counts, envelope keys, cold times, peak API working set in bytes and garbage-collected browser samples. No cursor values or credentials are included. Five sessions each warmed up twice and ran 20 measured iterations. Times run from the DOM action to the task following the ready animation frame. Cold time includes navigation to first rendered rows, after server startup. Warm initial means selecting Contracts. Next follows a jump to page 180 and previous follows page 160. Search uses the indexed reference field. Save edits a separate contract per session. The fixture grows revision history across runs.

| Warm p95 in ms | 10k baseline | 10k candidate | 1M baseline | 1M candidate |
|---|---:|---:|---:|---:|
| Initial 50 |52.1|50.8|51.7|50.9|
| Next |57.6|50.6|52.5|32.3|
| Previous |51.3|51.9|32.8|47.5|
| Search |46.7|46.3|45.1|41.1|
| Drill |37.1|35.0|34.4|34.9|
| Cached return, zero requests |29.1|29.2|28.9|29.7|
| Save |79.6|78.9|78.6|78.4|
| History |90.5|64.7|64.7|64.4|
| Cold maximum, 5 sessions |604|1135|1078|1077|
| API peak MB |187.9|191.9|190.9|189.7|
| Logged executions, single smoke run |188|170|188|170|

The small cold-start regression warrants repeated cold launches. The sample contains two clusters around 600 and 1100 ms. Previous on the large fixture increased by 14.7 ms while Next fell by 20.2 ms. Frame scheduling and cache state can affect a single run. Causality remains unproven. Execution counts are PostgreSQL execute and statement log entries over one separate smoke run including startup, worker and navigation. Session-only statement logging excluded bound parameter values. Counts may include background activity.

After 100 and 1000 jumps on 1M, JS heap was 12.12 and 12.73 MB on baseline, 11.88 and 12.38 MB on candidate. Both had 330 DOM listeners at both endpoints, with 357 on samples showing extra controls. The app spec independently asserts 994 disposals after 1000 jumps and six more at teardown. The library verifies sibling notifications survive disposal. Source inspection shows one live context per workspace replacing one per page. Catalog and historical contexts are separate.

[10k plans](plan1.txt) and [1M plans](plan2.txt) show only current_3, one indexed reference hit, 51 rows for the deep seek and an indexed reverse edge probe for relationships. The list paths avoid version history. Exact count took 1.632 and 66.036 ms in these warm plans and 510 ms in an earlier large run. It remains optional. Plans are representative projection SQL, separate from browser timings.

## Compatibility and reproduction

Old UI with new API, new UI with old API, and new UI with new API passed browser smoke on 10k. Each exercised paging, indexed search, drill, cached return, edit and history. Two browser sessions on a separate seed exercised the picker, draft rename, background preparation, publication, retained stale draft and explicit reapply with a single save before confirmation. See [conflict](review311-conflict.png), [mobile](review311-mobile.png) and [desktop](candidate211-desktop.png). Worker recovery and existing non-archive views have automated test coverage. No live upgrade of a running worker was attempted.

1. Build both revisions separately using the checklist commands. Point NODE_PATH to a temporary install of playwright-core@1.56.1. Install Chrome. Use ports 17435 and 17436 on loopback.
2. Create two empty local databases named jriapp_archive_scale_101 and jriapp_archive_scale_102. Run `./RIAPP.DataService.Tests/ArchiveScale.ps1 -Database jriapp_archive_scale_101 -Small` and repeat for 102 without -Small. Verify the generator reports 10k/50k and 1M/5M records/links. Use separate seeded databases for publication, rollback and worker tests.
3. Set ConnectionStrings__DBConnectionStringADW in the shell to the disposable scale connection. From the candidate root run `node RIAPP.DataService.Tests/ArchiveBrowser.cjs <Application.dll> <dist/ClientApp> <temporary-output-prefix> <mode>`. Use baseline and candidate modes on both fixtures, retention on 102, smoke with crossed builds and review on a separate fresh archive seed with a scale database name. The harness writes synthetic edits. Keep raw envelopes local.
4. For each fixture run `Get-Content RIAPP.DataService.Tests/ArchivePlans.sql -Raw | docker exec -i postgres psql -U nsm -d <fixture> -v ON_ERROR_STOP=1`. Collect logs separately from timings. Repeat smoke with session options `-c log_statement=all -c log_parameter_max_length=0` on an isolated test server to count execute and statement entries.
