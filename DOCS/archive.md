# Using the document archive

If a page expires after a projection repair or server restart, choose **Restart from the first page**. If another user changes a record or publishes a form while you edit, use **Reload and compare**. Review renamed, removed and incompatible fields before choosing **Reapply**. An interrupted save may have committed. Refresh and check history before retrying.

Developers can read the [JRIApp architecture evaluation](archive-jriapp-evaluation.md), [framework integration guide](archive-framework.md) and [latest demo verification report](archive-demo-verification/README.md). The [earlier framework benchmarks](archive-verification/README.md) cover a separate build.

[Open the illustrated archive guide](archive.html) to follow a sample contract through linked cases, revision history and form changes.

Open **Archive** in the top menu. On a phone, use **Browse archive** to switch lists and scroll the table sideways to reach the actions. These examples use the sample archive.

## Browse a large list

Choose **Договор**, then set **Rows** to 10. **Next** shows the last four sample contracts and **Previous** returns to the first ten. Enter a page number and press Enter to jump within the first 10,000 rows. Use Next for deeper pages. Changing search, sort or page size starts at page one.

**Search rows** covers all records in the current branch. Choose **Reference · exact** under **Search in** and enter `D-2027-002` for a fast lookup. **All fields** searches text across the branch and can take longer. Use the breadcrumb to return to a cached parent page. A number beside a relationship counts visible records. An ellipsis means the count is being rebuilt. Older servers show **50+** for longer lists.

## Search and inspect records

Select the ID to open details. Choose **Record tree** or **Record graph** to follow relationships from that record. Return to the table to inspect the selection. Drag the navigation divider or focus it and use the arrow keys to resize. Narrow screens use **Browse archive** and a details drawer.

Open **Advanced search**. Choose **Current list** or enter a relationship to narrow that branch. Combine up to 20 conditions across three levels of **Match all** and **Match any**. Null means missing and differs from empty text. Dates include both boundary days. Add up to three indexed sort keys. **Apply** replaces simple search. **Save search** keeps the named criteria on this device. Choose its name and apply to rerun. A changed field type requires a new search.

For **All visible types**, enter text or a complete record ID, then choose a type. Each request loads at most ten matches. Open a match and use **Show all records** to return to its list. Closing a changed editor offers Save, Discard and Stay. A conflicting save requires review before Reapply.

## Inspect and change several records

Start the Development host with `Archive__SimulateRoles=true` and `Archive__Inspector=true` for the optional exercises. Both default off. Role simulation is a teaching aid. Anyone can choose a persona in their tab. All roles see the same records. Reader downloads and browses. Editor also edits, imports, attaches and links. Archivist can delete, restore and upgrade. Administrator controls schema and worker actions. Switching roles clears the inspector and recreates the workspace.

Enable the inspector before a query or edit. Inspect Changes for original values and submitted flags, then Events and Timing for the response. Only the latest 100 events stay in memory.

Select checkboxes on one page, open **Batch & export**, and preview a common field or membership change. Review each ID and revision. Confirmation saves up to 20 records per transaction or one membership at a time. On failure close to reload, verify uncertain changes and select only outstanding records. Earlier commits remain.

CSV export uses UTF-8, stable field IDs and a protective apostrophe on spreadsheet expressions. Import accepts the displayed field names or IDs, ISO dates, decimal points and true/false. Use up to 500 new rows in 2 MiB. Check the source lines before confirming. Reimporting creates new records. ZIP accepts up to 50 current documents totaling 25 MiB. Each filename starts with the record ID. Check missing.txt for unavailable files.

## Review a schema and follow the worker

As Administrator, edit an entity definition and save a draft. Expand a version in the schema timeline to see changes by stable field ID. Renaming a field preserves its identity. A required field without a default can send existing records to **Needs upgrade**. Wait for Ready, review the affected total and examples, then accept the count and publish. Publication opens the correction queue when the current navigation exposes that type. Correct a record and use History to compare its original form.

Open **Worker dashboard** in Development. Compare active and pending generations. The current projection stays readable until activation. Progress totals can be unknown. Collection counts and endpoint history rebuild separately. A finished projection can disappear before maintenance reaches Ready. Recent completions and the wake source belong to this API process and clear on restart.

For the recovery exercise set `Archive__BatchDelayMs=1200` on the isolated Development API. It defaults to zero and is capped at 5000. Choose **Repair projection** on a published type without a draft. Pause after a checkpoint, restart the API on the same database, reopen the dashboard and resume. Resume retains the checkpoint and repeats indexing. Repair starts a fresh generation. The hosted worker checks for missed notifications every 15 seconds. Remove the delay after the exercise.

## Manage relationships

Each definition has one forward name and an optional inverse name. A case **contains** a contract and the contract is **Contained in** that case. In **Relationship designer**, select the connection, choose **Edit inverse name**, review both phrases and choose **Save label**. The **Entity links** form offers the same field. Use one line of up to 128 Unicode characters. Clear the name to restore the previous incoming wording. With a stale edit choose **Reload and compare** before saving again.

An inverse-only edit works even with active links. Changing the forward name or either endpoint replaces the definition and requires removing active links first. Graph arrows, confirmation previews and historical links always retain the original forward direction. For details, see [inverse relationship names](archive-framework.md#inverse-relationship-names).

Choose **Record tree**, select a case and open its **contains** relationship. Above 100 records or while the count is unknown the collection opens automatically. Choose **Open collection** for smaller groups. Scroll in either direction or use **Previous** and **Next**. With focus in the list, Home and End jump to the first and last windows. The scrollbar covers the loaded rows. Search for a reference or record ID to jump to a specific record. Indexed text fields support prefixes and date fields support ranges. The total always covers the entire visible branch. **Clear** removes the filter.

In **Graph**, select a group to view a bounded member page. The group label includes the full branch count. Use **Open collection** to browse the rest. Selecting an individual member enables the usual edit and relationship actions.

Select **Schema** and **Relationship designer** to inspect the types in the current context. On a phone the designer is available in the header. Drag a connection between ports or use **New relationship**. Review From, Relation and To before saving. An added card joins the navigation when its link is saved. Moving a card changes only the local layout. Replace retires the old definition and creates a new one. Active links prevent retirement and replacement.

From a record table, open **Record tree**. Select the first case, expand its contains group and select the second contract. Choose **Graph**, then expand **Contained in · Дело** (or **From Дело** on older data) to see its two parents. **Find in diagram** searches loaded records. Use the tree's branch search for server results. **Jump to ancestor** handles cycles. **Refocus** starts again with one record. When a branch reaches its page limit, collapse another branch to release space.

Choose **Link** to associate an existing record. **Create record first** saves a record, then asks you to confirm a second save for the link. Cancelling leaves the new record available. If a link fails, use **Review membership** before deciding whether to retry. **Move** changes one relationship to another endpoint of the same type. **Unlink** removes the selected connection and preserves the records. Check **History** to verify the result.

To disable the new views open `/archive?relationships=off`. See the [verification report](archive-relationship-verification/README.md) for reproduction steps and limits.

## Find and edit one contract

1. Choose **Дело** (cases). Enter `A-01` in **Search rows**.
2. On that case, choose **contains Договор**. Find contract `D-2027-002`. The same contract also appears in case `A-2027-002`. Both cases show the same edits.
3. Choose the pencil (**Edit**), change **Title** and choose **Save**. The number beside **r** increases. It counts saved revisions of this contract. **Cancel** leaves the contract alone.
4. Choose **Created by** to see the employee who created it. Use the breadcrumb above the list to return to the contracts, then **Дело** to return to the filtered cases.
5. Follow **contains Акт** from a contract and **contains Счет** from an act to reach its invoices. A missing link can mean the record has no children.

Choose **File** to attach a nonempty PDF, PNG, JPEG or UTF-8 text file up to 10 MiB. Confirm the replacement to create a new revision. History shows the original file for each revision and lets you compare two snapshots. Restore copies the selected attachment and field values into a new revision, leaving relationships unchanged. The employee link is separate from the demo account shown in history.

The two installation scripts work without files. A document UUID without file metadata means no attachment. Guided datasets materialize PDF, PNG and text samples under the fixture's database and run UUID in Application/App_Data/Archive. Use the same profile with **Materialize** and the exact database confirmation to repeat sample setup, **Verify** on fresh data and **Orphans** for a read-only check. Reset selects a new folder and leaves previous run folders untouched. For ordinary databases the default parent is Application/App_Data/Archive. Set Archive__FileRoot to an absolute directory outside the web root to change it. Keep the database and files together.

## Add a contract to a case

Choose **Договор** directly under **Records**. Choose **Add**, enter a title and reference, then **Save**. Copy the full ID from the first column. Each new record gets a UUIDv7, a permanent identifier such as `01900000-0000-7000-8000-000000000016` for sample contract `D-2027-002`. Pick records by title and check the full ID when names match. Under **Relationships**, open **Дело contains Договор**, choose **Add**, select the case as **SourceId** and the contract as **TargetId**, then **Save**. Use **Договор created-by Сотрудник** in the same way to assign an employee.

## When someone else saved first

Choose **Reload and compare**. Review the latest values beside your draft. Keep the edits you want and choose **Reapply**, or choose **Cancel** to keep the saved version. Expand **Original draft values** to recover text from a field that changed. If the record needs correction or was deleted, copy your text before closing the editor, resolve the record as described below, then reopen **Edit**.

## Compare or restore earlier work

Choose **History**, then **View original** on an earlier entry. Choose **Compare** on another entry to see both versions. “Absent” means a field was missing. “null” means it was explicitly cleared. Choose **Show historical links** to load the first 50 links as they appeared at that change.

To undo an edit, select the earlier entry, choose **Restore revision** and check both revision numbers. Fill any newly required fields, then choose **Confirm Restore**. Restoring revision 1 over revision 2 adds revision 3. It keeps revision 2 in history and leaves today's links alone.

To delete a record, first remove its links under **Relationships**. To recover it, open **Deleted records**, search for its name or paste the full record ID, choose **View original** and restore an entry from before deletion. Add any links you need again.

## Change the form for every contract

Use a practice archive for this example. **v** counts versions of the form. Publishing a new form affects everyone who opens a contract.

1. Under **Schema**, open **Entities** and choose **Draft** on **Договор**. Rename **Reference** to **ContractNumber** in place. Keeping the existing field preserves its values. Use **+ Add field** for a different meaning.
2. Add **Currency** with type **String** and default `RUB`. Choose **Save draft**. **Preview** compares the fields and reports how many records need help. **Edit draft** lets you revise it. Close the preview and choose **Discard** to abandon it.
3. Choose **Publish**. Open **Договор** and find the same contract. Its number is still there. Reading it leaves the stored revision unchanged. Choose **Upgrade**, then **Confirm Upgrade** to save it with the new form. Editing and saving also upgrades it.
4. Try another draft. Add **Contractor** as **String**, clear **Optional** and leave **Default** empty. Review the affected count and tick the acknowledgement before publishing. Open **Договор** → **Needs upgrade**. Find the contract by title or ID. Choose **Upgrade**, supply the contractor and choose **Confirm Upgrade**. **View original** shows what was stored before correction.

For a type change, **Exact integer** accepts whole numbers and flags text such as `D-2027-002` for correction. Choose **Manual input** when someone must decide the new value. Under **Versions**, **Draft from v…** starts another draft from an earlier form. It preserves all published versions.

For a group of compatible records, tick individual rows or choose **Select eligible on page**, then **Upgrade selected**. Review the IDs and target version before **Confirm upgrade**. Groups of up to 20 save together. If interrupted, choose **Refresh outstanding records** and review the remaining IDs. If the form changed, close the window and refresh the archive first.

## Prepare a large form change

Choose **Index** for each field in a draft. **B-tree** supports sorting and exact matches. **Substring** accepts three or more characters. **Full text** searches words. Leave **None** for fields you rarely search.

**Save draft** starts a background preview. You can close the dialog and reopen **Preview** later. **Pause** preserves completed batches and **Resume** continues them. During indexing, a running database command can finish before the pause takes effect. The published form stays live. If records change while you review the result, reopen Preview and check the new counts before publishing. **Discard** abandons the draft.

## Guided datasets

The Development settings `Archive__SimulateRoles=true` and `Archive__Inspector=true` enable the role selector and JRIAPP inspector independently. Both default to off. The worker dashboard is available in Development independently of the inspector. With simulated roles enabled, choose Administrator to see it. All roles share record visibility and the simulation provides no authentication.

For a repeatable demonstration use a dedicated local Docker database. From the repository root in PowerShell 7 with the local postgres container and nsm administrator run

```powershell
$db = 'jriapp_archive_demo_' + [DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff')
$tool = './RIAPP.DataService.Tests/ArchiveDemo.ps1'
if (Test-Path -LiteralPath "Application/App_Data/Archive/$db") { throw 'Choose a fresh fixture name.' }
docker exec postgres createdb -U nsm $db
if ($LASTEXITCODE -ne 0) { throw 'Database creation failed. Stop before initialization.' }
& $tool -Database $db -Profile Business
& $tool -Database $db -Profile Business -Action Initialize -ConfirmDatabase $db
& $tool -Database $db -Profile Business -Action Verify
$cs = (Get-Content -Raw Application/appsettings.json | ConvertFrom-Json).ConnectionStrings.DBConnectionStringADW
$env:ConnectionStrings__DBConnectionStringADW = $cs.Replace('jriapp-demo-db',$db)
dotnet run --project Application
```

Keep the generated database name for later maintenance. Initialize requires a new fixture with no existing `Application/App_Data/Archive/<database>` directory. Dropping a database leaves its files on disk. If the directory already exists, generate a fresh name and preserve the old files. Use Reset only for an existing database with a matching ownership marker.

Start the client in another shell as usual. On /archive open **Try a scenario** and choose **Follow a shared contract**. From A-01, open **contains** and select D-2027-002. Use **Contained in** to check both parents. Business also includes an invoice review context with one correction, a restored contract and a cycle. The guide is available only in Development on prepared fixtures. Opening it makes no changes.

Stop the host and its worker before maintenance. Use Reset instead of Initialize to replace the two archive schemas on the marked fixture. This removes your archive edits. Reload open tabs afterwards. Verify checks a freshly prepared profile. Small is the default with 72 records. Business has 5,000, Large has 100,000 and Stress has a million. Allow roughly 1 GB for Large and 10 GB for Stress plus temporary and WAL space. To interrupt use Ctrl+C, wait for the Docker session to exit and run Reset. Remove the connection override from the shell when returning to the sales demo.

## Installation for developers

Use a database without `entity-schema` or `entity-data`. The two scripts are for a clean installation. They do not migrate an older archive. From the repository root, using an account allowed to create schemas, run the following against your chosen database.

```powershell
psql -h 127.0.0.1 -U postgres -d jriapp-demo-db -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-archive.sql
psql -h 127.0.0.1 -U postgres -d jriapp-demo-db -v ON_ERROR_STOP=1 -f DOCS/postgresql/seed-archive.sql
```

The second script is optional and requires an empty archive. It creates 6 employees, 8 cases, 14 contracts, 20 acts and 24 invoices with 125 links. Both scripts run in transactions. The general sales demo reset drops the entire database, including any archive installed there.

The archive and sales demo share `jriapp-demo-db` and the backend's `ConnectionStrings:DBConnectionStringADW` setting. Follow the [startup instructions](../README.md#getting-started) and open `/archive`.

See [collection maintenance](archive-framework.md#collection-maintenance) to check counts and endpoint history. The [large collection report](archive-large-collections-verification/README.md) includes the measured latency and limits.

The catalog uses `/api/archive-schema`. Each navigation uses `/api/archive/{navigationId}`. The server assigns record IDs.

The optional substring index needs the PostgreSQL `pg_trgm` extension. Full text uses the `simple` configuration. The hosted worker processes up to 500 records per scan batch.

### Repair through the API

Choose a published entity with no draft or existing job. When role simulation is enabled, send `X-Archive-Persona: Administrator` on every job request, including status. A request without that header defaults to Reader.

1. Generate a fresh UUID for the repair. Send `POST /api/archive-schema/jobs/{entityId}/repair?expected={uuid}` and keep the returned job token and generation.
2. Poll `POST /api/archive-schema/jobs/{entityId}/status`. Status reads require no token. The previous projection stays active until verification succeeds. A completed repair activates the new generation and returns to Idle.
3. To pause Scanning or Indexing, send `POST /api/archive-schema/jobs/{entityId}/cancel?expected={token}`. To continue a Paused or Failed job, address the cause and send `POST /api/archive-schema/jobs/{entityId}/resume?expected={token}`. Use the current job token for both commands. On HTTP 409, refresh status and review the job before retrying.

The worker subscribes to `ArchiveWorkAvailable` before draining existing work at startup. Each successful archive transaction sends one local notification after commit. A capacity-one mailbox combines bursts, so one wake-up checks all outstanding jobs. Delivery failure leaves the committed response intact. Reads and rolled-back changes send no signal.

PostgreSQL owns the jobs, checkpoints, pending edits and obsolete generations. A session advisory lock permits one worker at a time. When idle, the worker waits for a signal or a 15-second recovery poll that catches missed signals and writes from other processes. Infrastructure failures trigger a 30-second backoff. Shutdown cancels active work and releases the subscription.

## Run archive tests

Create two separate, disposable local PostgreSQL databases. Run both installation scripts above against each one, replacing the database name after `-d`. Set the following environment variables to the corresponding **connection strings** in the test shell. Keep credentials out of the repository.

| Variable | Example database | What the suite changes |
|---|---|---|
| `JRIAPP_TEST_ARCHIVE` | `jriapp_archive_baseline_1` | Starts from the original seed. Writes roll back, although identity sequences can advance. |
| `JRIAPP_TEST_ARCHIVE_WORKER` | `jriapp_archive_worker_1` | Commits edits and switches projection generations to test recovery. Use a fresh seed for a repeatable run. |

Run both commands from the repository root. The first includes the archive integration tests when their variables are set. The second runs the messaging tests.

```powershell
dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj -c Release
dotnet test RIAPP.Messaging.Tests/RIAPP.Messaging.Tests.csproj -c Release
```

For scale tests, create another empty database named `jriapp_archive_scale_123` in the local Docker container `postgres`. The generator runs both setup scripts itself using the `nsm` role. Run `./RIAPP.DataService.Tests/ArchiveScale.ps1 -Database jriapp_archive_scale_123 -Small` for 10,000 records and 50,000 links. Omit `-Small` on a fresh database for one million records and five million links. Allow several GB of space. Use `-Container` to specify another container. The [browser checks](archive-relationship-verification/README.md#reproduction) also write data, so keep them separate from both integration databases.
