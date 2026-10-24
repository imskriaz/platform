# Extension compliance audit

This document retains compliance boundaries and unresolved gates. Completed defect narratives and historical test counts are kept in Git; they do not establish acceptance for later SDK changes.

## Authorities

- [Extension Framework](16-EXTENSION_FRAMEWORK.md): family isolation, identity, signed releases, lifecycle and cross-family composition.
- [Plugin development](19-PLUGIN_DEVELOPMENT.md): supported compiled/installed execution models, bounded host APIs, ownership and cleanup.
- [Theme development](20-THEME_DEVELOPMENT.md) and [Language development](21-LANGUAGE_DEVELOPMENT.md): presentation/catalog release contracts and current limits.
- [Cutover plan](26-NODE_REACT_CUTOVER_PLAN.md): implementation and release gates; `pending_log.md` owns active tasks.
- Migrations, `api/openapi/openapi.yaml`, compiled registries and typed configuration remain the fact authorities. Generated HTTP types are in `core/api-client/src/generated/openapi.ts`.

## Open compliance gaps

- **Deployment egress.** Node permissions do not provide a network allowlist. Installed executable Plugins require an OS/container egress policy appropriate to approved publisher trust. Workers receive no database credentials, key material or arbitrary environment secrets; signatures and process isolation do not establish a hostile-code sandbox.
- **Installed SDK acceptance.** Signed contribution, UI, persistence, settings, Task and storage paths described in the Plugin guide include authored work awaiting complete database/restart/revocation, deployment, resource and rendered acceptance. Do not advertise compiled-only surfaces as installed capabilities or promote source tests to release evidence.
- **Cooperative trusted hooks.** Callbacks receive an `AbortSignal`; deadlines and shutdown drain bound the caller, but trusted code must cooperate. Installed invocations additionally use terminable workers.
- **Translation coverage.** Catalog extraction, generated drift and resource override/fallback/reset must pass their owning gates. Review current per-owner runtime/catalog and editable-resource limitations in the developer guides.

## Review and release gates

Use the family commands in the developer guides and the [complete-feature workflow](09-ROADMAP.md#complete-feature-acceptance-workflow). Before tests, finish the whole slice across migration/RLS, OpenAPI/generated clients, registries, services, UI, catalogs, lifecycle and operations. Cover malformed input, authorization/tenancy, replay, conflicts/concurrency, expiry, offline/reconnect, queue/storage capacity, reboot, timeout, cancellation and dependency/partial failure; explain inapplicable cases.

Then run focused checks, full workspace regression and applicable migration/query-plan, security/resource and four-viewport Playwright gates under [engineering rules](28-ENGINEERING_RULES.md). Preserve exact dependency graphs, immutable signed artifacts, last-known-good activation and fail-closed recovery. Keep secrets, personal data, raw logs, caches and workspace links out of release contents and evidence.
