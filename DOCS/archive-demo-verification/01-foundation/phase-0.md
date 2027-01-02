# 01-foundation phase 0

On main at 4369ebd only the roadmap directory was untracked. Existing API on 5001, PostgreSQL Docker on 5432, reserved 5051 and 4301 for browser work. Created jriapp_archive_270102 and jriapp_archive_worker_270102, plus empty jriapp_archive_demo_270102 and jriapp_archive_scale_270102 and _270103. Both installs had zero store rows after create and 72 after seed. Separate Release data suite with archive variables passed 100, skipped two sales checks.

Run psql with -v profile=Small -f RIAPP.DataService.Tests/ArchiveManifest.sql after the two installation scripts. Observed 72 records, 125 live links, 250 visible memberships, both flags true. Case A-01 (suffix 007) contains D-2027-002 (016). Contained in returns cases 007 and 008 (A-2027-002). Seed version 1. This is the shared record to edit and revisit from either case.
