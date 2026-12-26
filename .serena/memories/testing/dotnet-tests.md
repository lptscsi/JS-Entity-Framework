# .NET tests (verified 2026-12-26)

- `dotnet test RIAPP.DataService.Tests/RIAPP.DataService.Tests.csproj` → 42 passed, 0 failed, 1 skipped (43). The test project is NOT in `AngularTest.sln`, so `dotnet test AngularTest.sln` runs nothing. Filter with e.g. `--filter "FullyQualifiedName~MetadataTests"`.
- `PostgresTests` is skipped unless `JRIAPP_TEST_POSTGRES` holds a connection string to a local PostgreSQL database named `jriapp_*`; the test refuses other hosts/names and creates/inserts/deletes rows. All other tests need no database (they call `UseNpgsql("Host=localhost")` only to build EF models).
- `RIAPP.DataService.Tests.csproj` links generated-code snapshots from `../ClientApp/projects/jriapp-lib/src/lib/jriapp_db/*.fixture.ts` (fixed in commit 22b29a2; it used to point at a non-existent `../../../ElarHSM.Api/...` path). `ComplexTypeTests.GeneratesTypedGroups` writes its actual output into the test output folder and compares against `Fixtures/`; copy from the output folder to update snapshots after an intentional code-gen change.
- `RIAPP.DataService` exposes internals to the test project (`InternalsVisibleTo`); tests use `TestService : EFDomainService<DbContext>`.
- `Extensions.Logging.RollingFile` builds with `TreatWarningsAsErrors`; `RIAppDemo.BLL` has 5 pre-existing nullable warnings. Solution builds with 0 errors on .NET SDK 11.
