# 02-workspace phase 4

Chrome MCP on Business. Global text D-2027-002 returned 016 on demand. Exact search through parents 007 and 008 returned that ID once each, retaining branch totals 4930 and 4929. Saved [nested search](search.jpg) reloaded with one matching row, Clear restored 50. ClientApp tests verified field rename and incompatible type handling, large branch operator limits and clear.

On jriapp_archive_scale_270104 used ArchiveGenerate.sql with archive.collections true and 100072 records after both scripts. 300428 edge rows. Branch 007 had 100000 children. Initial, next and advanced exact D-9409 queries returned HTTP 200 in 22.6, 13.9 and 15.2 ms with 24783, 25127 and 1324 transferred bytes. Total remained 100000. Equivalent EXPLAIN ANALYZE used current_3 field index and reverse_edge index-only scan, 8 buffer hits and 0.271 ms. Existing graph and two-window limits retained. Initial TS7053 fixed by narrowing result items to archive rows.
