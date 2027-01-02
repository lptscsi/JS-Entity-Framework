# Messaging library and archive worker implementation and verification

Follow the [extraction specification](2027-01-02%20messaging%20library%20extraction.md). Both phases verified on 2027-01-02.

## Phase 1 - Library extraction

- [x] Copy both messaging projects from the reference revision. Preserve notices and exclude build output.
- [x] Rename projects, assemblies, namespaces and imports. Move the scheduler out of the framework namespace.
- [x] Remove the shared project and unused package references. Isolate correlation helpers and use runtime diagnostics and JSON APIs.
- [x] Create the test project and add all three projects to the solution.
- [x] Port every case in `MailboxReliabilityTests.cs`, including scheduler tests. Replace domain commands with local fixtures and retain the original assertions.
- [x] Cover correlation with and without an activity listener, producer-to-consumer trace continuity, reply success and failure, timeout, priority order and disposal. Use bounded waits so failures cannot hang the suite.

## Phase 2 - Archive worker adoption

- [x] Add the archive notification interface, host adapter and event. Register the shared bus and adapter alongside the existing hosted worker.
- [x] Publish once per successful archive commit. Verify that reads and rollbacks publish nothing and delivery failure preserves the committed response.
- [x] Replace idle polling with a capacity-one subscription, startup drain and 15-second recovery check. Preserve the 30-second failure backoff and cancellation.
- [x] Add host-level tests with controlled time for bursts during a drain, simultaneous triggers, repeated timeouts followed by a signal, database failures and shutdown. Assert serial execution and no abandoned receives.
- [x] Update `DOCS/archive.md` with notification timing, recovery and PostgreSQL ownership.

## Verification

Run from the repository root in a checkout with no sibling elarnsm source tree.

```powershell
dotnet build AngularTest.sln -c Release
dotnet test RIAPP.Messaging.Tests/RIAPP.Messaging.Tests.csproj -c Release
dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj -c Release
dotnet list RIAPP.Messaging/RIAPP.Messaging.csproj package --include-transitive
dotnet list RIAPP.Messaging.Contracts/RIAPP.Messaging.Contracts.csproj package --include-transitive
```

- [x] Confirm a clean build and passing messaging tests. Record existing data-service test skips separately.
- [x] Inspect project and package references for external paths, ElarHSM dependencies, OpenTelemetry packages and application dependencies. Confirm contracts have no package dependencies.
- [x] Verify a standalone test creates a bus with `NullLoggerFactory.Instance`, subscribes, posts, receives and disposes without host services.
- [x] Run the host-level tests and record the command. Keep host and database references out of the standalone messaging suite.
- [x] Run `ArchivePostgresTests` with `JRIAPP_TEST_ARCHIVE` set to a local disposable archive test database. Verify startup recovery from a checkpoint, prompt handling after commit, replay after a missed signal, lock contention between workers and obsolete generation cleanup. Record skipped scenarios explicitly.
- [x] Confirm the ElarHSM repository, archive SQL, HTTP contracts and UI remain unchanged. Record commands, results and deviations here.

## Results

The Release commands above ran in a clean temporary copy of the backend sources and linked fixtures without a sibling elarnsm directory. Local application credentials stayed in the original workspace. The build succeeded with three existing nullable warnings in `FolderBrowserService.cs` and `RIAppDemoServiceEF.cs`. All 18 messaging tests passed. Contracts have no packages. The implementation uses logging abstractions 9.0.6, which pulls in dependency injection abstractions 9.0.6 transitively.

The default data-service run passed 71 tests and skipped 15 opt-in database cases. With both archive databases configured, 84 passed, including all 12 rollback-only archive tests, four controlled-clock worker tests and one committed worker integration test. Only `PostgresTests` and `PostgresDemoTests` remained skipped. To run just the worker cases, use `dotnet test RIAPP.DataService.Tests -c Release --filter FullyQualifiedName~ArchiveWorker`.

Seed two separate local databases with `DOCS/postgresql/create-archive.sql` followed by `DOCS/postgresql/seed-archive.sql`. Set `JRIAPP_TEST_ARCHIVE` to the pristine `jriapp_archive_*` fixture. Set `JRIAPP_TEST_ARCHIVE_WORKER` to a disposable `jriapp_archive_worker_*` database. The worker test commits edits and switches generations, which changes history and invalidates baseline assertions if the two suites share a database.

The host test resolves the service, bus and worker through Startup. It checks the session lock, checkpoint restart, replay of an edit after delivery failure, cleanup and a subsequent signal without advancing the recovery clock. No SQL, HTTP contract, UI or ElarHSM changes were required.
