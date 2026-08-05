---
type: Audit Report
title: AlumniCommons Full Code, Database, and Delivery Audit
description: Prioritized assessment of backend, database, security, frontend, infrastructure, documentation, and delivery readiness.
tags: [audit, security, backend, database, delivery]
status: draft
stale_after: 2026-09-05
generated: { by: codex/gpt-5, at: '2026-08-05T20:57:22+06:00' }
sources:
  - { id: repository, resource: ../, title: AlumniCommons repository }
  - { id: target-dbml, resource: ./db.dbml, title: Target database model }
---

# Full Code, Database & Delivery Audit

**Audit date:** 2026-08-05
**Scope:** `apps/web`, `packages`, `services/api`, SQL migrations/seeds, `docs/db.dbml`, infrastructure, repository configuration, and product-flow documentation.

## Executive Assessment

The repository is an early prototype, not a production foundation yet. It contains a polished mock member/admin UI, a small real Next.js/API path, 31 migrated tables, and useful target documentation. The highest-risk claims—authentication, authorization, fail-closed tenancy, transaction-scoped RLS, idempotency, outbox delivery, generated contracts, and production operations—are documented but not implemented.

Current readiness:

| Area | State | Evidence |
|---|---|---|
| Product UI prototype | Partial | Member/admin prototypes are broad but predominantly local mock state |
| Real web/API vertical slices | Partial | Directory, content, domains, and DB browser endpoints exist |
| Authentication/authorization | Missing | No auth middleware or permission enforcement on routes |
| Tenant isolation | Unsafe | Tenant header is client-controlled, lookup falls back to root, queries bypass the transaction helper |
| Database target | Conflicted | DBML has 57 tables; migrations have 31 plus a non-DBML `entity` table and incompatible identifiers/columns |
| Quality automation | Missing | No test suites or CI; lint is interactive; root Turbo commands fail |
| Operations | Dev-only | Hardcoded credentials, unpinned images, public ports, no production manifests or observability |

Do not add more product features until the P0 security, schema, build, and contract gates below are closed.

## Validation Results

| Check | Result |
|---|---|
| `pnpm --filter web check-types` | Pass |
| `go test -timeout 30s ./...` | Pass compilation; **0 test files** |
| `go vet ./...` | Pass |
| `dbml2sql docs/db.dbml --postgres` | Pass syntax conversion; semantic/model conflicts below remain |
| `pnpm build` / `pnpm check-types` | Fail before work: root `package.json` lacks `packageManager`/`devEngines.packageManager` required by current Turbo |
| `pnpm --filter web lint` | Fail: launches interactive ESLint setup; no committed ESLint configuration |
| `pnpm audit --prod` | 3 high and 2 moderate advisories through Next.js dependencies (`sharp`, `postcss`) |

Passing compilation is not evidence that runtime flows, RLS, migrations, or product behavior work.

## P0 — Release-Blocking Gaps

### Security & Tenancy

1. **All API and platform-admin routes are unauthenticated.** The router exposes users, networks, content mutation, domain mutation, database records, and raw SQL without authentication or permission middleware (`services/api/cmd/api/main.go:69-306`).
2. **Arbitrary SQL execution is exposed over HTTP.** `/api/v1/database/query` accepts caller text (`services/api/cmd/api/main.go:239-251`) and executes it directly with the application pool (`services/api/internal/dbadmin/service.go:307-365`). This is remote database takeover if reachable.
3. **Tenant selection trusts a browser-controlled header.** Middleware prefers `X-Tenant-Domain` over the actual host (`services/api/internal/tenancy/middleware.go:38-41`); the API client always sends it (`packages/api-client/src/index.ts:27-35`), and CORS allows it (`services/api/cmd/api/main.go:41-49`).
4. **Unknown or failed tenant resolution falls into the root tenant.** Defaults are populated before lookup and returned for empty host, missing row, or DB error (`services/api/internal/tenancy/middleware.go:22-34,58-84`). Tenant resolution must fail closed.
5. **The documented RLS transaction is not used.** `ExecInTenantTx` exists (`services/api/internal/tenancy/middleware.go:95-115`) but has no callers. Services issue direct `pool.Query`/`QueryRow` calls. `app.user_id` is never set.
6. **Database ownership can bypass RLS.** Migrations enable but do not `FORCE ROW LEVEL SECURITY`, define no least-privilege application role, and runtime connects with the seeded database owner. The current filters in Go are application convention, not an enforced boundary.
7. **Root tenant is treated as an implicit platform bypass.** Queries use `WHERE network_id = $1 OR $1 = '1'` (`services/api/internal/identity/service.go:191-194,234-235,280-281,316-319`; `services/api/internal/content/service.go:34-37`). A tenant id must never double as platform authority.
8. **The active user is hardcoded.** Every resolved tenant receives user `101` (`services/api/internal/tenancy/middleware.go:28,84`), so audit, ownership, and permissions cannot be trusted.

### Database Authority & Integrity

9. **The schema has two incompatible identity models.** `docs/db.dbml:3` says table-specific sequences and has no `entity` table, while migrations introduce a universal `entity` registry and subtype `entity_id` primary keys (`services/api/db/migrations/00001_initial_schema.sql:5-44`). The API and seeds depend on the migration model.
10. **The DBML contradicts itself.** Several rows call IDs universal while the project note says table-specific sequences (`docs/db.dbml:3,7,20,76,94`); `user_rank`, `metric_daily`, and `action_run` declare `bigint` but describe “UUIDv7” (`docs/db.dbml:837-867`).
11. **Global-user requirements conflict with the schema.** Product docs require one global account (`docs/01-PLATFORM_OVERVIEW.md:5,43-79`), but DBML puts `network_id` on `app_user` (`docs/db.dbml:93-104`), and migrations infer tenant through the `entity` row. Decide global identity vs tenant profile/membership explicitly.
12. **Only 31 of 57 DBML tables are migrated.** Missing domains include relationships/social, schedules, activity, messaging, notifications, commerce, entitlements, credentials, points/rank, reporting, AI/action runs, audit, idempotency, and webhook inbox.
13. **DBML names and shapes drift from SQL.** Examples include `id` vs `entity_id`, `user_id` vs `user_entity_id`, `field_type/label/version_no` vs `data_type/name/version`, and `page_post_id/config` vs `subject_entity_id/config_payload`. Generated contracts cannot stabilize until this is reconciled.
14. **Cross-tenant referential integrity is not enforced.** Tenant-owned rows carry `network_id` plus ordinary foreign keys, allowing referenced site/type/user/entity rows from a different network unless every command validates perfectly. Use composite tenant foreign keys or transaction-checked invariants.
15. **DBML has almost no executable uniqueness/index design.** Many notes claim uniqueness/idempotency (`entity_link.dedupe_key`, `member_number`, `client_message_id`, notification/outbox/action/payment keys, order number, serial number), but they are not unique constraints. There are no explicit index blocks for major feed, message, search-filter, membership, workflow, outbox, or reporting access paths.
16. **RLS coverage is incomplete and untested.** Child tables without `network_id` rely on joins that policies do not express; no cross-tenant tests prove reads, inserts, updates, deletes, or FK references fail closed.

### Build & Contract Foundation

17. **Root build/typecheck is broken** because `package.json` has no package-manager declaration (`package.json:1-21`). This prevents the documented Turbo workflow and CI gate.
18. **No OpenAPI or generated clients exist.** Documentation requires OpenAPI 3.1 and generated Go/TypeScript types, but handlers, DTOs, and frontend interfaces are handwritten and already drift (`packages/api-client/src/types.ts:1-155`).
19. **No sqlc generation exists.** SQL query files are present, but services use inline SQL and there is no generated repository package or compile-time query contract.
20. **No migration runner is wired.** SQL uses Goose-style up/down markers, but there is no migrate command, version check, smoke test, or CI path.

## P1 — High-Priority Correctness Gaps

### API & Domain Logic

1. **Multi-row creates are not atomic.** User, space, and post creation insert an `entity` then a subtype with separate pool calls (`services/api/internal/identity/service.go:345-405`; `services/api/internal/content/service.go:70-105`). A subtype failure leaves an orphan.
2. **Commands do not emit audit or outbox events.** This breaks the documented consistency model and prevents search, feed, notification, realtime, and reporting projections.
3. **Form submission is an in-memory fake.** It generates a modulo timestamp id and never writes a form, values, workflow, audit, or outbox record (`services/api/internal/workflows/service.go:27-40`).
4. **Database CRUD endpoints report success without mutation.** `CreateRecord`, `UpdateRecord`, and `DeleteRecord` are no-op stubs (`services/api/internal/dbadmin/service.go:295-304`).
5. **Read DTOs mix database values with hardcoded business data.** Roles, dates, counts, plans, storage, domains, colors, authors, and statuses are fabricated in service code (`services/api/internal/identity/service.go:107-135,163-181,201-224,242-270,288-306`; `services/api/internal/content/service.go:44-64`).
6. **Input validation is minimal.** Fiber handlers accept raw strings with no length, normalization, enum, UUID/integer, ownership, or schema checks; database errors become 500 responses.
7. **Internal errors leak to clients.** Multiple handlers return `err.Error()` (`services/api/cmd/api/main.go:119-121,142-144,166-168,207-249,257-304`). Return stable problem codes and log redacted details with request IDs.
8. **Context cancellation is discarded.** Services frequently replace the request context with `context.Background()`, so disconnects/timeouts do not cancel database work.
9. **Startup does not verify database readiness.** `pgxpool.New` constructs a pool lazily, but code logs successful connection without `Ping` (`services/api/cmd/api/main.go:21-32`). `/health` also reports OK without dependency checks.
10. **No timeouts, body limits, rate limits, request IDs, structured logs, metrics, or graceful shutdown** are configured on the API.
11. **CORS is contradictory and open.** Both allowlist and an always-true callback are set (`services/api/cmd/api/main.go:41-49`), matching the runtime warning in `services/api/api.err`.

### API Client

12. **DELETE 204 cannot be parsed.** `fetchJson` always calls `res.json()` (`packages/api-client/src/index.ts:27-49`), while delete returns 204.
13. **Mutation invalidation can be overridden accidentally.** Each hook defines internal `onSuccess` and then spreads `...options` after it (`packages/api-client/src/index.ts:124-137,148-161,172-185,218-262`). A caller `onSuccess` replaces cache invalidation.
14. **Error type loses HTTP semantics.** Status, code, validation fields, trace id, and retry hints are collapsed into a plain `Error`.
15. **Server API base is hardcoded to localhost** (`packages/api-client/src/index.ts:23-25`), preventing safe server rendering outside local development.
16. **Responses are not runtime-validated** despite Zod being available; handwritten interfaces can silently accept drift.

### Infrastructure & Supply Chain

17. **Credentials and realtime secrets are committed in plain text** (`infrastructure/compose/docker-compose.yml:8-11,36-39`; `infrastructure/centrifugo/config.json:2-6`). Even dev defaults should use an example env contract and non-production guards.
18. **Mutable image tags reduce reproducibility.** MinIO and dnsmasq use `latest`; other images use broad major/minor tags (`infrastructure/compose/docker-compose.yml:5,23,33,47,59,71`). Pin digests or exact versions.
19. **State paths are host-specific Windows paths** (`infrastructure/compose/docker-compose.yml:14-15,28-29,42-43`), so onboarding and CI are not portable.
20. **Database, cache, object store, realtime admin, DNS, and proxy ports are exposed** without environment profiles or production network boundaries.
21. **Dependency audit is red.** Upgrade Next.js/dependency resolutions until patched `sharp >=0.35.0` and `postcss >=8.5.23` are selected, then rerun the audit and regression suite.

## P2 — Product, UX & Maintainability Gaps

The detailed frontend review is maintained in [UI/UX Audit](11-UI_UX_AUDIT.md). The most consequential project-level findings are:

- Flagship member/admin screens use large monolithic client components and local mock arrays; real API hooks are limited to a few routes.
- The current UI does not meet the design-system state contract, mobile navigation requirements, or WCAG expectations consistently.
- WordPress-class admin/website workflows and large areas of LinkedIn-class member parity are missing. The complete target is in [Product Parity & Critical Flows](06-PRODUCT_PARITY_AND_FLOWS.md).
- No server-rendered content strategy, stable URL state, page/block persistence, realtime client, asset pipeline, search UI, moderation system, commerce UI, mobile app, or internationalization framework exists.
- `PlatformApp.tsx` and `AdminPanel.tsx` are too large to test or evolve safely; split by feature boundary after API/domain contracts stabilize.
- Shared UI primitives are too thin; prototype primitives and hardcoded colors bypass semantic tokens.

## Documentation & Flow Gaps

1. Documentation describes the desired architecture as if implemented. Add status labels: **target**, **implemented**, **verified**, or **deprecated**.
2. The original roadmap checkboxes do not reflect partial work. Work should only be checked when its release gate has automated evidence.
3. Repository documentation lists directories and tools that do not exist (`apps/mobile`, workers, migrate command, OpenAPI, sqlc generated package, shared config, CI).
4. The root DBML was moved to `docs/db.dbml`; references must use the new location.
5. Product scope previously said “LinkedIn clone” and “WordPress-like” without a bounded capability matrix. [Product Parity & Critical Flows](06-PRODUCT_PARITY_AND_FLOWS.md) now defines the baseline.
6. Architecture needs explicit ADRs for global identity, universal entity IDs, tenant FK strategy, RLS roles/policies, module/plugin safety, content revisions, and public/cache consistency.
7. Every critical flow needs sequence-level ownership, transaction boundary, permission, idempotency, outbox event, failure recovery, and acceptance tests.

## Recommended Fix Order

1. Disable/remove raw SQL and generic database mutation routes from non-local builds.
2. Freeze feature work; decide the schema/identity ADRs and reconcile DBML, migrations, seeds, queries, DTOs, and docs.
3. Implement trusted host resolution, fail-closed tenancy, authentication, authorization, least-privilege DB roles, and transaction-scoped RLS.
4. Restore deterministic build/lint/test/CI and generated OpenAPI/sqlc contracts.
5. Build one production-grade vertical slice: signup → membership → publish → feed/search/notification.
6. Expand WordPress-class CMS/admin foundations before adding the broader member graph, jobs, messaging, and commerce.
7. Add advanced parity, mobile, scale, and operational hardening only after measurable release gates pass.

The executable sequence and key results are in [Project Completion Plan](13-PROJECT_COMPLETION_PLAN.md).
