# AdminTerms API reference

Run `node .platform-tool.mjs check`, `check-types`, then `test`, or use
`node tools/api-feature.mjs check|check-types|test --root <directory>` from the
Platform checkout. Set `PLATFORM_REPOSITORY_ROOT` after moving the fixture.
Installed checkout dependencies allow offline execution.

## Typecheck recovery

Incremental checks reuse ignored `.platform-types.tsbuildinfo`; missing/corrupt
cache rebuilds automatically. Failed checks do not publish cache state. Restore
writable storage before retrying cache-write failures; remove only owned cache
and `.platform-types.tsbuildinfo.*.tmp` files when recovery is needed. Moving the
fixture or changing its checkout revalidates imports. No generated JavaScript
or application state is written.

## Contract and verification

`feature.mts` composes canonical OpenAPI registrations, PostgreSQL repository,
service and authenticated dispatcher. Supply owning transactions, roles,
languages and runtime; it adds no endpoint or permission. New operation families
must update their contracts and callers before scaffolding.

`fixture.mts` provides an isolated rollback-aware query double. `test` runs
`common.test.mts` and `example.test.mts`: CRUD/pagination, malformed input,
auth/scope denial, stale/duplicate writes, cancellation/expiry and dependency
recovery. For matched comparison, run `check`, `check-types`, then
`node --test common.test.mts`; record `example.test.mts` separately.

This fixture creates no database/listener/user data. Its checks do not replace
PostgreSQL RLS, live HTTP, browser, installation, resource or full workspace gates.
