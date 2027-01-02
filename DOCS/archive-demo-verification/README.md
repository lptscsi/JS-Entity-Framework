# Archive demo verification

The [execution log](../specs/archive-demo/00-master-tasks.md) links all 30 phases. Follow the [setup guide](../archive.md#guided-datasets) to recreate the fixtures.

## Final gate

| Suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Messaging | 18 | 0 | 0 |
| Data service including PostgreSQL archive and worker | 117 | 0 | 2 sales |
| Angular library | 346 | 0 | 0 |
| Angular application | 149 | 0 | 0 |

Release solution and both Angular builds succeeded. The production initial bundle was 2.33 MB against a 2 MB warning threshold. The two sales checks require their own connections. No sales database reset was performed.

## Presenter exercise

Chrome DevTools MCP ran the Business walkthrough from reset with a 1200 ms batch delay, again without delay, and once more after the final gate. The shared contract showed both parent cases. A tracked title edit returned 200, file replacement created revision 3 and restore recovered the original PDF at revision 4. Reader save returned 403. Publishing the reviewed case draft opened eight corrections. Correcting A-01 left seven. Restart preserved the paused checkpoint. Resuming switched the active contract generation once. SQL matched all records, both membership directions and endpoint history after maintenance finished.

| Local observation | Delayed | Normal | Final rehearsal |
|---|---:|---:|---:|
| Navigate through parents and save, including 400 ms UI wait | 569 ms | 552 ms | 574 ms |
| First observed Ready after start, polling every 350 ms | 2595 ms | 368 ms | 2245 ms |
| Rows committed before pause | 500 | 1000 | 500 |

These are local observations with automation waits. The final run restarted without the delay. See [recovery evidence](05-administration/phase-4.md). Small independently reported 72 records, 125 links and 250 memberships. Chrome clamped the narrow viewport to 500 px.

## Demo limits

Role simulation provides no authentication. Recent worker events clear on host restart. ZIP and uploads use local storage. CSV creates new rows. Prior transactions survive a later batch failure. Inspect uncertain results before retrying. Temporary hosts were stopped and nine run-owned databases removed. Ignored run-specific sample directories remain on disk as described in the setup guide.
