# Using the document archive

If a page expires after a projection repair or server restart, choose **Restart from the first page**. If another user changes a record or publishes a form while you edit, use **Reload and compare**. Review renamed, removed and incompatible fields before choosing **Reapply**. An interrupted save may have committed. Refresh and check history before retrying.

Developers can read the [JRIApp architecture evaluation](archive-jriapp-evaluation.md), [framework integration guide](archive-framework.md) and [verification report](archive-verification/README.md).

[Open the illustrated archive guide](archive.html) to follow a sample contract through linked cases, revision history and form changes.

Open **Archive** in the top menu. On a phone, use **Archive section** to switch lists and scroll the table sideways to reach the actions. These examples use the sample archive.

## Browse a large list

Choose **Договор**, then set **Rows** to 10. **Next** shows the last four sample contracts and **Previous** returns to the first ten. Enter a page number and press Enter to jump within the first 10,000 rows. Use Next for deeper pages. Changing search, sort or page size starts at page one.

**Search rows** covers all records in the current branch. Choose **Reference · exact** under **Search in** and enter `D-2027-002` for a fast lookup. **All fields** searches text across the branch and can take longer. Use the breadcrumb to return to a cached parent page. A number beside a relationship counts visible records. An ellipsis means the count is being rebuilt. Older servers show **50+** for longer lists.

## Manage relationships

Each definition has one forward name and an optional inverse name. A case **contains** a contract and the contract is **Contained in** that case. In **Relationship designer**, select the connection, choose **Edit inverse name**, review both phrases and choose **Save label**. The **Entity links** form offers the same field. Use one line of up to 128 Unicode characters. Clear the name to restore the previous incoming wording. With a stale edit choose **Reload and compare** before saving again.

An inverse-only edit works even with active links. Changing the forward name or either endpoint replaces the definition and requires removing active links first. Graph arrows, confirmation previews and historical links always retain the original forward direction. If the editor is missing, check the [upgrade instructions](archive-framework.md#inverse-relationship-names).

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

**Download** generates random sample bytes on every click. History keeps the file reference only. The file reference is a separate UUID from the record ID. The employee link is separate from the demo account shown in history. This demo has no real sign-in or permanent file storage.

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

## Installation for developers

Use a database without `entity-schema` or `entity-data`. The two scripts are for a clean installation. They do not migrate an older archive. From the repository root, using an account allowed to create schemas, run the following against your chosen database.

```powershell
psql -h 127.0.0.1 -U postgres -d jriapp-demo-db -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-archive.sql
psql -h 127.0.0.1 -U postgres -d jriapp-demo-db -v ON_ERROR_STOP=1 -f DOCS/postgresql/seed-archive.sql
```

The second script is optional and requires an empty archive. It creates 6 employees, 8 cases, 14 contracts, 20 acts and 24 invoices with 125 links. Both scripts run in transactions. The general sales demo reset drops the entire database, including any archive installed there.

The archive and sales demo share `jriapp-demo-db` and the backend's `ConnectionStrings:DBConnectionStringADW` setting. Follow the [startup instructions](../README.md#getting-started) and open `/archive`.

For an existing archive follow the [collection upgrade and rollback instructions](archive-framework.md#collection-upgrade). Avoid rerunning the clean installation. The [large collection report](archive-large-collections-verification/README.md) includes the measured latency and limits.

The catalog uses `/api/archive-schema`. Each navigation uses `/api/archive/{navigationId}`. The server assigns record IDs.

The optional substring index needs the PostgreSQL `pg_trgm` extension. Full text uses the `simple` configuration. The hosted worker processes 500 records per batch. For an administrative rebuild with no draft, POST to `/api/archive-schema/jobs/{entityId}/repair` and poll the corresponding `status` action. A finished repair returns to Idle. The previous projection remains active until the replacement passes verification.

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
