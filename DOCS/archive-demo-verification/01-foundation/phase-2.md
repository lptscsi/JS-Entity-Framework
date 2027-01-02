# 01-foundation phase 2

Run ArchiveDemo.ps1 -Database jriapp_archive_demo_270102 -ConfirmDatabase jriapp_archive_demo_270102 -Action Reset -Profile Small twice, then Business twice. JSON outputs identical per pair, 72/125/250 and 5000/20000/40000. Both ready flags true. UUIDv7 and distinct record checks, history joins, enabled triggers and endpoint coverage passed. ArchiveScale.ps1 -Small returned 10000/50000, adding -Collections on another database returned 10000/30212.

Large and Stress are opt-in and were not run. Budget roughly 1 GB and 10 GB respectively plus WAL and temporary space, depending on indexes. Cancel with Ctrl+C, wait for the Docker session to exit, then Reset from scratch. Generation commits in 10000-row chunks and leaves ready false on interruption.
