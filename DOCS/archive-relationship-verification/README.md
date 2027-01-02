# Archive relationship verification

2027-01-02, working tree based on 9e12410, Angular production build 54d7182cca94be98. Approved for demo use with the existing table as the default. No migration or worker changes. Opening /archive?relationships=off disables the entry points. Verified that the previously linked contract was still shown in the case table and its history with the views disabled.

## Checks

- Clean npm ci, Angular library and production application built. Chrome Headless passed 346 library and 122 application tests. Release solution built. Messaging passed 18. Data services passed 95, with two unrelated PostgreSQL suites skipped. Both archive test databases were enabled. The existing ng serve session was stopped before the library build.
- Chrome DevTools MCP verified the [designer](designer.jpg), [two parents](parents.jpg), [move preview](move.jpg), [concurrent conflict](conflict.jpg) and [mobile layout](mobile.jpg) on isolated data. Desktop was 1440 by 900, touch was 390 by 844. Network inspection showed one query per newly expanded relationship group, no query for local find and no record reads on opening the designer. No console errors on the inspected mobile path. Checked the accessibility tree for navigation, search and the visible connections disclosure.
- Browser checks covered keyboard definition creation, duplicate and concurrent retirement rejection, reset, navigation switching, drag cancellation, both edge directions, shared children, a cycle, three pages, search, editing and history. After one interrupted link request and one committed retry with a suppressed response, review detected the existing membership. Tests also cover approved defaults, reverse completion, stale generation and publication, retry and the 20 page, 100 node and 200 arrow bounds.
- Chrome reopened Products, Customers, Dynamic, the folder tree and the archive on the original dev host. All returned populated views. Blocking the lazy designer download left the table working.
- Initial production size grew from 2.15 to 2.25 MB against a 2 MB warning threshold. The main canvas JS chunk is lazy at 341.32 kB raw. Angular's critical CSS pass skipped four nested selectors from the diagram styles. Full styles remain linked. Browser checks verified port gestures and rendering after layout reset. The demo has one identity, so local layout keys use the demo identity and navigation. Replace that identity when deploying with real sign-in.

## Rendered performance

Five Chrome sessions with two warm-ups and 20 measurements per session on each database. Times below are p95 milliseconds. The graph measurement waits for 50 nonempty edge paths and requires 51 cards. Cold graph measures the first opening including lazy load in each session. See [measurements](measurements.json) for HTTP sums, response bytes, counts and heap samples.

| Operation | 10k rows, 50k links | 1M rows, 5M links | Budget |
|---|---:|---:|---:|
| Branch |39.5|41.0|300|
| Cached expansion, zero requests |33.8|32.3|50|
| First graph opening, five samples |36.0|39.2|record only|
| Graph opening |33.5|31.5|record only|
| Neighborhood |145.7|146.0|500|
| Table initial |53.6|50.8|300|
| Next |51.9|35.6|200|
| Previous |54.9|37.5|200|
| Search |43.6|42.9|300|
| Drill |37.4|37.2|300|
| Breadcrumb |29.6|29.1|50|
| Save |84.7|83.6|300|
| Contract history |65.7|67.1|300|

On the large fixture 1000 expand, collapse, reopen and refocus cycles retained 209 DOM listeners at all ten samples. Garbage-collected JavaScript heap grew from 12.75 MB at 100 cycles to 13.25 MB at 1000, with under 30 kB growth over the last 200 cycles. This stress run used the preceding desktop build before the compact mobile layout and table-only switch. The graph limits were checked separately with a synthetic high-degree graph. The existing extreme fanout history limitation described in the [earlier report](../archive-verification/README.md) remains outside the measured contract scenario.

## Reproduction

Follow the [task checklist](../specs/2027-01-02%20archive%20relationship%20workspace-tasks.md) and [harness setup](../archive-verification/README.md). Use ArchiveBrowser.cjs with the current Release DLL and production UI. Modes candidate and relationships measure both fixture sizes. Run branches on the large fixture and paging on the small one. Use gestures with a fresh seed and review with its own separate seed. For rollback first create and link a contract titled Demo linked contract under the third seeded case. Run rollback on that database. The harness writes synthetic edits and requires disposable local scale database names. Keep raw captures outside the repository. No ElarHSM source or infrastructure is required at runtime.
