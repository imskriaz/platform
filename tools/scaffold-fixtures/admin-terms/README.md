# AdminTerms API reference

Run `node .platform-tool.mjs check`, `node .platform-tool.mjs check-types`, then
`node .platform-tool.mjs test`. The commands use the generating Platform checkout;
set `PLATFORM_REPOSITORY_ROOT` when moving it. No network access is needed once the
checkout dependencies are installed.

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
For human comparison timing, run `check` and `check-types`, then
`node --test common.test.mts`; record `node --test example.test.mts` separately.
The default `test` runs both suites. The example retains CRUD/save/reload, malformed input,
denied access, foreign scope, stale revisions, duplicates, cancellation, request
expiry and recovery after dependency failure.
It does not prove PostgreSQL RLS, live HTTP, browser rendering, installation or
resource acceptance; run those owning gates separately. The fixture creates no
database, listener or persistent user data.
