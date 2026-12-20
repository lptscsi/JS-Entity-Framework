# Generated complex properties

Set `ServiceOptions.UseComplexPropertyProxies = true` when configuring the
TypeScript generator to emit merged interfaces and wrapper classes. The
default is false so applications pinned to older jRIApp packages can still
regenerate clients. Existing generated classes keep working with either setting.

Deploy the runtime first. The minimum runtime is the version of
`complexprop.ts` with the optional third constructor argument on both
`RootComplexProperty` and `ChildComplexProperty`. It requires native Proxy,
Reflect, WeakMap, WeakSet and Object.hasOwn. An older runtime ignores the
child constructor map and cannot supply the generated fields.

## Behavior

Each generated class represents one path and one fixed schema. The runtime
indexes immutable nested metadata per owner, installs non-enumerable prototype
accessors on first construction and uses the proxy to dispatch field writes.
It rejects duplicate or dotted names, navigation fields, collisions with class
members, missing child constructors and incompatible subsequent layouts.
Use a separate subclass for each group. Regenerate clients after schema changes.

The public fields support binding, `in`, and prototype descriptor lookup after
construction. Child wrappers are cached per parent in weak maps. The old
private backing fields such as `_home` therefore disappear from own keys,
object spreads and serialization. Serialize entity data through the data
service instead of depending on private wrapper state.

## Verification

Run the DataService tests to generate both fixtures under the test output
directory. The tests compare the results with the adjacent TypeScript fixtures.
After intentional generator changes, replace both fixtures from that output
and rerun the tests. From the Angular workspace, run the strict contract check
and the browser suite.

```powershell
node node_modules/typescript/bin/tsc --strict --skipLibCheck --noEmit --target es2022 --module es2022 --moduleResolution bundler src/app/logic/jriapp/jriapp_db/complexprop.types.ts src/app/logic/jriapp/typings.d.ts
npm run test -- --watch=false --include="**/complexprop.spec.ts" --code-coverage=false
```

The migration passed 8 focused browser tests, 100 jRIApp tests and 290
frontend tests in total. Both builds passed. The DataService suite passed
19 tests and skipped the optional PostgreSQL test. Chrome verified the
generated fixtures with simulated HTTP. In a warmed-up Chrome loop with a
stub entity, 10,000 nested write/read pairs took about 4.5 ms with proxies
and 0.8 ms with legacy accessors. Both registered just the root and two
visited children. This measures wrapper overhead only.
