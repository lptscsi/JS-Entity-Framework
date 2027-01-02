# Large archive collections verification

## Baseline

Started on main at ae85755 with only the two untracked planning documents. The user's API and Angular dev server remained running. The table is the default, with the relationship workspace available. Local .NET SDK 10.0.404, Node 26.13.1, Angular 19.2.25, Chrome 159.0.8154.113 and Playwright Core 1.56.1. Existing production main bundle 1,836,544 bytes, lazy canvas 341,318 bytes.

Release dotnet test with --no-restore passed 95 data-service tests with separate archive rollback and worker databases. Two unrelated database suites skipped. Messaging passed 18. Empty local disposable databases used create-archive.sql and seed-archive.sql. Browser edits have a third isolated database.

Run RIAPP.DataService.Tests/ArchiveScale.ps1 with -Collections on a new local scale database, adding -Small for the reduced fixture. Run ArchiveCollections.sql through psql with ON_ERROR_STOP. The oracle compares complete ordered UUID arrays and all 41 endpoint states. The hidden rows and cycle exist inside a rolled-back transaction. Parent ordinals 7 and 8 are the large branches. Ordinals 9 through 14 cover 0, 1, 50, 51, 100 and 101.

ArchiveBrowser.cjs relationships on the unmodified production build with the small fixture and five sessions recorded cold loads of 1111-1125 ms. Warm p95 over 100 samples was 36.2 ms expansion, 32.4 ms cached return and 139.2 ms neighborhood. See [samples](baseline-small.json) and [small SQL plans](baseline-10201-7.txt). SQL timings isolate query components and exclude transport, rendering and legacy per-event edge retrieval.

The full fixture contains 1,000,000 records and 2,100,284 link rows including logical deletions. The loader resumed after a slow foreign-key plan, with sequential scans disabled only for loading. Normal planner settings were used for verification. The SQL oracle passed on all eight sizes and 40 moves. See the [50](baseline-10202-11.txt), [100,000](baseline-10202-7.txt) and [999,928](baseline-10202-8.txt) plans. History event selection alone took 0.946, 2618 and 8545 ms respectively in overlapping runs. The [100k browser baseline](baseline-100k.json) ran while the larger branch was still growing. Expansion, cached return and graph neighborhood warm p95 were 38.2, 32.5 and 139.3 ms. No browser baseline timed out.

## Counts

Fresh create and seed plus count_batch and reconcile_counts returned true. Applied the upgrade suffix from create-archive.sql to the existing isolated fixtures. ArchiveCounts.sql passed on scale_10201 with a partial scan, a move during backfill, duplicate rejection, reverse move, unlink, visibility changes, injected drift, rebuild, full comparison in both directions and rollback. Release data-service suite passed 95 with two unrelated skips. The database worker resumes using the committed edge ID checkpoint. Reset hides all totals until ready. The current demo shares visibility across users. The follow-up tests below cover concurrency and drift.
Follow-up checks passed. CompetingUnlinksRollbackAndLeaveCountersConsistent passed with two writers (96 suite passes and 2 skips). The small fixture stopped at checkpoint 5000 with ready=false and resumed without notification in a new connection through 30212 with ready=true. Reconciliation returned true. The final schema also checks for drift daily.

## Navigation

The new opt-in last page, membership lookup and cross-filter cursor rejection test passed (97 passes, two skips). ArchiveSeek.sql compared the old membership join with a branch-driven seek. [Plans](seek.txt) show the last-page read falling from 899,979 unrelated projection entries to 51 membership lookups and from 98.766 to 0.501 ms. The deep and sparse cases measured 0.411 and 0.021 ms. These are single SQL samples. The complete API round trip uses a small control branch. The large fixture uses an independent full ID oracle and sampled browser windows.
The expanded EndAndIdSeekRespectMembership test verified first, next, previous, last, exact Reference, literal wildcard escaping, invalid ranges, missing IDs and cross-filter cursor rejection. The sorted round-trip regression suite remains green.

## Grid

Production build passed. DevTools MCP on scale_10201 verified 9,928 visible contracts, a direct Last jump to ordinal 10000 and four downward scrolls with the oldest rendered ordinal progressing from 73 to 223. The DOM held 100 member buttons. Exact search D-9951 returned one matching row. See production checks for subsequent mutation and mobile results.

## Graph

Production Chrome DevTools MCP showed two initial cards (case and aggregate). Expansion displayed 51 records, one group and 50 real links. Synthetic IDs have no record entry in the mutation map.

## History

The endpoint backfill reached ready at edge checkpoint 2120284. Release tests passed 97 with two unrelated skips. The move test now compares lazy and eager events on both affected parents. The revision pagination test compares the lazy cursor with legacy offset 20 and verifies an empty initial edge list. The legacy eager endpoint remains available.

## Production checks

Release build succeeded. The data-service suite passed 97 with isolated rollback and worker fixtures enabled. PostgresTests and PostgresDemoTests skipped. Messaging passed 18. Angular library passed 346 and ClientApp passed 123 in ChromeHeadless. Production compilation used the unchanged library build to preserve the existing dev server. The initial bundle remains about 2.25 MB against a 2 MB warning threshold.

Chrome DevTools MCP inspected the production preview at 1440 by 900 and 390 by 844 with touch. The desktop accessibility tree identified Filter collection, Last and the focused Related records region. End displayed D-100072. Down, down and up restored ordinal 73 and scrollTop 2200 with 100 mounted rows. Invalid UUID showed a retry message and Clear restored 50 rows. On mobile the page and viewport both measured 390 pixels. Moving D-73 from case 7 to 9 left 99,999 children. After reload the target held one contract and the reverse list showed seven cases. Moving back restored the source. Link and Unlink succeeded on a separate contract. Creating Collection verification under case 9 saved the record before linking it. The isolated fixture now contains this additional record. History loaded zero edge requests before disclosure and one on demand. No console errors on the inspected mobile history path. MCP declined direct screenshot file output so the evidence records observed values.

The schema designer showed five cards and issued zero record calls. Graph paging retained 52 cards, collapse returned to two and Open collection displayed 50 contracts. Angular tests cover 100 cards, 200 arrows, synthetic drop rejection, 21 groups across two pages, shared targets, cycles, cancellation, threshold and lost responses. ArchiveBrowser gestures and review passed on separate fresh databases, including concurrent publication, conflict reapply, shared parents, drag cancellation and lazy chunk failure. The original host returned populated Products, Customers, Dynamic, folder tree and archive views.

## Performance

Run ArchiveBrowser.cjs with the Release DLL, production folder, output prefix and collections or collections-retention using the [existing harness setup](../archive-verification/README.md). Use a new scale database generated with -Collections and wait for both checkpoints to report ready. These runs precede the extra record created during manual checks. Five independent pages warmed up twice and measured 20 iterations each. Cold navigation took 1138 to 1142 ms. The harness returns to the table between iterations so only cached return reuses the initial branch. See [measurements](collections.json), [retention](retention.json) and [SQL plans](indexed.txt).

| Action | Warm p95 ms | Budget ms | Requests |
|---|---:|---:|---:|
| Branch | 33.2 | 300 | 1 |
| Cached return | 33.5 | 50 | 0 |
| Adjacent window | 32.5 | 200 | 1 |
| Last | 32.6 | 300 | 1 |
| Reference | 31.5 | 300 | 1 |
| Graph group | 33.8 | 500 | 0 |
| Group members | 64.9 | 500 | 1 |
| History 100k | 62.5 | 500 | 3 |
| History 999,928 | 32.9 | 500 | 2 |
| Earlier changes | 32.7 | 500 | 2 |
| Historical edges 100k | 32.0 | 500 | 1 |
| Historical edges 999,928 | 31.8 | 500 | 1 |

The graph test counts the first 50 members. The 100k fixture has fewer than 21 events, so the 999,928 case supplies the earlier page. A separate 100-cycle run kept 242 listeners and 2065 DOM nodes. Collected heap rose from 11.95 MB at cycle 10 to 12.64 MB at cycle 100. This observation does not establish a long-term memory bound. On the small fixture a count rebuild took 483 ms, reconciliation 99 ms and event replay 84 ms. A single cold rolled-back unlink on the large fixture took 40.7 ms including 25.7 ms in counter maintenance. Investigate sustained write costs before deploying beyond the demo. ArchiveEvents.sql compared all endpoint events including 40 moves, performed an unlink during replay and checked idempotence in a second pass. Deep edge lookup read 50 rows using edge_source_page in 0.673 ms. Missing reference took 0.203 ms.

## Rollout decision

The demo passes the measured budgets. Use the upgrade procedure in [the framework guide](../archive-framework.md#collection-upgrade) before enabling the new UI on an existing archive. The user's running database was left untouched. Production rollout still needs a permission-scoped count strategy if identities differ, capacity testing under sustained mutations and monitoring of long rebuilds. The benchmark predates the final group pagination controls and daily drift scheduler. Those changes were verified separately.

The daily schedule was forced due after modifying 187 derived rows on an isolated fresh installation. The worker function marked totals unavailable, rebuilt and reconciled. The worker integration test rejected a branch cursor after a committed edit and after projection repair. Metadata mismatch, publication and explicit reapply passed in the review harness. The timeline test checked the old and new creator names and deleted membership. DevTools observed zero automatic historical edge calls and one request for a selected change. The indexed feed uses one event query per page after readiness and navigation checks, with no per-event edge queries.

The previous API on the original dev host populated eight cases and retained its old relationship controls. With collections disabled the new API served the legacy summary shape, paged tree and eager history, including Collection verification after a committed link. With groups disabled a high-degree graph had one initial record and retained Open collection. Disabling relationships kept all eight table rows. Reenabling the workspace restored the same linked contract through lazy history. No changes to the demo database or original running services were required.
