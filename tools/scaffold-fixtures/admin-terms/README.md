# AdminTerms API reference

Run `node .platform-tool.mjs check`, `node .platform-tool.mjs check-types`, then
`node .platform-tool.mjs test`. The commands use the generating Platform checkout;
set `PLATFORM_REPOSITORY_ROOT` when moving it. No network access is needed once the
checkout dependencies are installed.

For Codex development, the same commands are available through
`node tools/api-feature.mjs check|check-types|test --root <directory>` in the
Platform checkout. Repeat `check-types` after edits: TypeScript reuses local
`.platform-types.tsbuildinfo` while checking changed files and their dependents.
Cold checks still inspect the entire imported graph. Missing or truncated cache
rebuilds automatically; delete this disposable file if compiler/cache recovery
is needed. Failed checks never publish new cache state; cache write failures
fail the command and can be retried after restoring writable storage. Concurrent
checks replace complete cache files atomically. Abrupt termination can leave an
ignored `.platform-types.tsbuildinfo.*.tmp` file; remove only those owned files.
Moving the reference or changing `PLATFORM_REPOSITORY_ROOT` revalidates imports.
Keep full workspace types, tests and release gates separate; this local cache
does not replace them. No generated JavaScript or application state is written.

`feature.mts` references canonical OpenAPI operation types/registration and
composes the existing PostgreSQL repository, service and authenticated HTTP
dispatcher. Supply the owning transaction runner, roles, languages and runtime.
It registers no new endpoint and invents no permission. New operation families
must update OpenAPI, registration, owners and callers together before scaffolding.

`fixture.mts` uses the API owner's reusable, isolated, rollback-aware query
double with the real repository and service. `common.test.mts` checks the bounded
historical/current comparison: all five registrations, CRUD persistence,
pagination, stale update/delete and duplicate conflicts, malformed bodies/queries,
authentication/scope denial and safe dependency failure with explicit retry.
For matched Codex comparison timing, run `check` and `check-types`, then
`node --test common.test.mts`; record `node --test example.test.mts` separately.
The default `test` runs both suites. The example retains CRUD/save/reload, malformed input,
denied access, foreign scope, stale revisions, duplicates, cancellation, request
expiry and recovery after dependency failure.
It does not prove PostgreSQL RLS, live HTTP, browser rendering, installation or
resource acceptance; run those owning gates separately. The fixture creates no
database, listener or persistent user data.
