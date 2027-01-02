# Archive demo roadmap

Build a repeatable local demonstration of JRIAPP using a shared contract as the thread through navigation, editing, document history and schema publication. Planned against `4369ebd`. These are implementation instructions. The checklists track actual delivery.

## Run order

Start with the [master checklist](00-master-tasks.md). Use its single goal or run the goal in each milestone checklist separately, in order. Each milestone assumes the preceding acceptance checks passed. For an existing implementation verify equivalent prerequisites and record the evidence before proceeding.

| Step | Specification | Handoff |
|---|---|---|
| 1 | [Repeatable demo datasets and guided scenarios](01-foundation.md) | Deterministic fixtures and scenario launcher |
| 2 | [Unified workspace and metadata-driven search](02-workspace.md) | Shared selection, query state and details panel |
| 3 | [Local documents and revision comparison](03-documents.md) | Versioned local files and comparison |
| 4 | [JRIAPP inspector, simulated roles and bulk actions](04-showcase.md) | Role checks, inspector and bounded batch operations |
| 5 | [Schema evolution and worker dashboard](05-administration.md) | Schema timeline, worker controls and final rehearsal |

## Shared decisions

- Keep the existing .NET host, PostgreSQL, Angular, PrimeNG and lazy ng-diagram. Use JRIAPP for metadata, validation, tracked edits and change sets. Keep file streams, maintenance and history in specialized endpoints. Retain the hosted worker, RIAPP.Messaging, recovery polling and existing write serialization.
- Keep setup local. Use only create-archive.sql and seed-archive.sql for installation. No migrations, external identity provider, storage service, broker or new deployment platform. Existing installations remain untouched. Recreate only owned disposable fixtures when schema changes.
- Keep the common demo usable with the default seed and no optional features. Hide or explain unavailable exercises. Keep simulated identities, fixture administration and diagnostic capture confined to local development. Use synthetic data only.
- Follow stable record IDs, field IDs, definition IDs and revisions across views. Preserve inverse labels, historical direction, conflict checks, keyboard access, bounded collections and the table-only route. Maintain existing English UI and Unicode sample content. Full localization is deferred.
- Add focused components and services under ClientApp/projects/client-app/src/app/archive. Extend the scenario launcher in each milestone. Each exercise needs prerequisites, a direct starting action, expected result and repeat instructions. Never perform a mutation merely by opening a guide.

## Execution and evidence

1. Read AGENTS.md, [archive setup and test instructions](../../archive.md), [framework notes](../../archive-framework.md) and the milestone checklist. Record current branch, revision, dirty files, service ports, fixture names and baseline failures. Respect unrelated work and running applications.
2. Use separate disposable databases for rollback tests, worker writes, browser writes and scale experiments. Follow the established name guards. Use isolated file roots and host ports. Verify API target and proxy before writes. Do not reset the shared sales database. Use the existing scale fixture for 100,000-child tests, independently of optional million-row dataset generation.
3. For each phase add or extend regression tests, implement the numbered work in order and run its acceptance checks. Check the browser for visible changes. Record actual outcomes, including failures and retries, under `DOCS/archive-demo-verification/<milestone>/`. Exclude credentials, database dumps, file contents and build output.
4. Update both checklists before advancing. Resume from the first unchecked item after checking the diff and prior evidence. Record any unmet prerequisite and the next action. Never claim a skipped check passed.
5. Finish each milestone with the verification gate below. Keep commands, tests and screenshots reproducible. Update [the user guide](../../archive.md), [illustrated guide](../../archive.html), README and AGENTS.md where behavior or setup changed.

## Verification gate

Run from the repository root with archive fixture variables configured as documented. Run the Angular commands from ClientApp in a separate build workspace if an existing dev server uses the same library output.

```powershell
dotnet build AngularTest.sln -c Release
dotnet test AngularTest.sln -c Release
dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj -c Release
Set-Location ClientApp
npx ng build jriapp-lib
npx ng test jriapp-lib --watch=false --browsers=ChromeHeadless
npx ng test ClientApp --watch=false --browsers=ChromeHeadless
npx ng build ClientApp --configuration production
```

Record passed, failed and skipped counts and compare warnings with baseline. Require archive integration and worker tests to execute. In Chrome DevTools MCP exercise the milestone on desktop and a narrow mobile viewport, inspect failed requests and console errors, capture key states, then smoke-test the shared contract, inverse navigation, designer, history and table-only view. Compare the database or filesystem with displayed outcomes after writes. Recheck the [collection budgets](../../archive-large-collections-verification/README.md) for affected paths. Run `git diff --check` and review the final diff.

## Final demonstration

On fresh Business data, find the shared contract, follow both parents, change a value while observing JRIAPP, replace and restore a file, switch personas and verify a denied edit. Publish a reviewed schema, resolve a correction and demonstrate worker restart. Repeat from reset. Verify default Small still works independently. Record actual timings and remaining demo limitations.
