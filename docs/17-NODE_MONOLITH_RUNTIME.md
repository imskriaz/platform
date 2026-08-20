---
type: Architecture Target
title: Node.js-only Monolith Migration Plan
status: target
---

# Node.js-only monolith migration plan

This document is the sole target authority for replacing the Go API with a Node.js monolith. The direct Node.js development foundation is implemented, including PostgreSQL access, Site resolution, health, readiness, Site information, OTP authentication, independently revocable browser/mobile sessions, the PKCE-bound single-use browser handoff, and the public Users, Networks, Fields, Posts, and Languages resources. The parity checker currently verifies 13 of 80 authoritative OpenAPI operations; the other 67 remain on the production-mode Go path until their Node implementations pass the completion gates below. This is a clean cutover plan: the finished application has one Node.js application process, one PostgreSQL authority, and no Go API or development proxy runtime.

## Decision

The application runtime will be Node.js only. Next.js will serve pages, assets, health endpoints, and the versioned API from one process. PostgreSQL remains the sole durable authority for tenancy, users, sessions, roles, content, packages, and asset metadata. No PostgreSQL table, column, index, policy, or data migration is required for the language change.

The development baseline is intentionally minimal:

```text
Browser
  -> Next.js Node.js monolith (:3000)
       -> PostgreSQL (:5432)
```

Valkey may remain an optional, bounded cache when configured, but it is not required to start development and never becomes an authority. Caddy, Go, a second API process, and a development service supervisor are removed from the normal development path. Production TLS, DNS, and edge routing remain deployment concerns and are outside the Node application boundary.

## Non-negotiable authorities

- `api/openapi/openapi.yaml` is the sole HTTP contract.
- `services/api/db/migrations/` remains the sole PostgreSQL schema authority.
- `services/api/db/queries/` remains the authoritative SQL input where a named shared query applies.
- `packages/api-client/src/generated/openapi.ts` remains generated from OpenAPI and is consumed directly by the web application.
- PostgreSQL remains the sole durable tenant, user, session, role, content, package, and asset-metadata authority.
- Node.js owns HTTP, authentication orchestration, authorization orchestration, validation, application services, uploads, observability, and process lifecycle.
- Valkey, if enabled, stores only rebuildable derived cache values. A cache failure falls back to PostgreSQL and the bounded process cache.
- WordPress-style hooks, filters, and public extension APIs are the sole extension surface for plugins and themes; they must not edit core code or create parallel authorities.

The Node migration must not introduce an ORM schema, ORM-owned migrations, duplicate transport models, feature-specific value stores, compatibility aliases, dual writes, or a second plugin system.

## Go versus Node.js

The target is Node.js only. Keeping both application runtimes would retain two process lifecycles, two routing implementations, and continuing contract-drift risk without reducing PostgreSQL work. Go remains the temporary production baseline only until Node reaches parity; it is not the final architecture.

| Concern | Go API plus Next.js | Node.js monolith | Decision |
|---|---|---|---|
| PostgreSQL-bound request latency | Strong; most time is already database and network work | Expected to be close when SQL, round trips, and pool bounds remain identical | Measure operation by operation; language alone is not a reason to retain Go |
| CPU-heavy request throughput | Usually stronger and more predictable | More event-loop pressure; worker isolation may be needed for rare CPU-heavy work | Keep heavy work out of request handlers and benchmark before cutover |
| Runtime memory | Small Go API, but also requires the Next.js process and proxy | One application heap and no development proxy | Node is preferred if the complete warmed stack stays inside 1–2 GiB |
| Concurrency | Goroutines make blocking work inexpensive | Async I/O is efficient; blocking JavaScript stalls the process | Use async PostgreSQL and streaming APIs, bounded concurrency, and no synchronous hot-path work |
| Development workflow | Go, Node.js, Caddy, and PostgreSQL tooling | Node.js, pnpm, and PostgreSQL | Node is materially simpler for this repository |
| Contract safety | Proven current implementation | Equal only with generated OpenAPI types, runtime validation, and route drift checks | OpenAPI parity is a mandatory cutover gate |
| Operational reliability | Current verified baseline | Must re-prove timeouts, RLS, failure handling, shutdown, and resource bounds | No reliability credit is assumed from the language choice |

No performance percentage is treated as verified yet. The planning expectation is a small difference on indexed PostgreSQL-bound endpoints and a potentially material regression on CPU-heavy endpoints, but only the conformance load test and per-operation latency comparison may establish the actual impact. If Node misses the measured latency, throughput, or memory envelope, optimize SQL round trips and blocking work first; retain Go only if a measured release requirement still cannot be met.

## Contract and security parity

The Node implementation must match every OpenAPI operation and the current security contract:

- exact paths, methods, parameters, headers, cookies, bodies, response bodies, status codes, and structured errors;
- bounded pagination, revision checks, idempotency, and conflict behavior;
- canonical Site resolution, URL aliases, path-prefix handling, and effective request scheme;
- Secure, HttpOnly, SameSite browser cookies and Bearer sessions for mobile clients;
- OTP expiry, attempt limits, atomic consumption, and browser authorization-code handoff;
- Platform, Network, and Site authorization with server-resolved tenant and session context;
- forced RLS, transaction-local tenant and user context, and one PostgreSQL connection per protected transaction;
- bounded request bodies, upload streaming, asset lifecycle, cache invalidation, timeouts, graceful shutdown, and dependency-failure behavior.

OpenAPI-generated types and validators are consumed directly. A route-manifest drift check must fail if Node omits or adds an operation relative to OpenAPI.

## Target Node structure

The API implementation lives in the root `/api` workspace and follows the repository's reusable core/module boundaries. The Next.js route files are transport adapters only:

```text
api/src/index.ts
api/src/core/
api/src/modules/
api/src/database/
api/src/http/
api/src/observability/
web/src/app/api/v1/[[...route]]/route.ts
```

Route adapters stay thin. Core packages own tenancy, authentication, users, fields, roles, settings, packages, posts, taxonomy, assets, and administration. Product modules register one small entry point and expose documented hooks and filters where extension is intended. Services, repositories, validation, transport adapters, types, and tests remain separately reviewable.

The database layer uses one bounded `pg` pool. Each protected operation acquires one client, begins one transaction, establishes transaction-local RLS context, performs all statements on that client, and commits or rolls back before release. Query plans, selected columns, pagination bounds, round trips, and connection limits must be verified against the current Go behavior before the Go code is removed.

## Development topology and launcher changes

The launcher becomes a Node-only process manager:

1. Check Node, pnpm, PostgreSQL, and required environment values.
2. Optionally start only the PostgreSQL container; do not start Caddy, Go, or Valkey by default.
3. Run migrations and deterministic seeds through a Node command that executes the existing SQL files.
4. Start one Next.js process that owns pages and `/api/v1`, with `/health` and `/ready` on the same listener.
5. Preserve the request `Host`, scheme, port, and path so direct `.localhost` Site URLs resolve exactly as they do behind the current proxy.
6. Make `platform status`, `logs`, `stop`, and `doctor` report only the Node process and PostgreSQL dependency, while treating configured Valkey as optional.

Development URLs include the explicit Node port, for example `http://alumnicommons.localhost:3000`, `http://my.ateb.localhost:3000`, and `http://www.tecnaa.localhost:3000`. `http://localhost:3000` is the explicit Platform alias. The canonical seed URLs and `PLATFORM_URL` must be updated together in one clean contract change; no hidden host or proxy alias may be retained.

## Migration sequence

1. Record the current Go API's OpenAPI, error, RLS, query-plan, latency, memory, startup, shutdown, and browser behavior as the parity baseline.
2. Add the root `/api` Node monolith entry point, bounded HTTP server behavior, request IDs, structured logging, health/readiness, shutdown, body limits, and timeout policy.
3. Add the Node PostgreSQL pool, migration runner, transaction wrapper, RLS context setup, seed/reset commands, and optional Valkey degradation path using the existing SQL authority.
4. Port tenancy and request context, then authentication, OTP, browser handoff, sessions, and protected admin 404 behavior.
5. Port roles and authorization before user, network, settings, packages, posts, taxonomy, and asset vertical slices. Preserve the same core/module boundaries and extension hooks.
6. For every slice, add unit, integration, malformed-input, replay, expiry, concurrency, rollback, RLS-isolation, dependency-failure, and hook/filter behavior tests.
7. Run OpenAPI route drift and Go-versus-Node conformance tests against disposable databases. Compare both responses and durable PostgreSQL state; never dual-write production traffic.
8. Update the web client only where direct same-process URLs or explicit development ports require it. Keep browser and mobile contracts unchanged.
9. Replace the launcher, Compose development profile, environment example, installation guide, and operations guide. Remove Go build/start paths, Caddy development paths, and obsolete runtime configuration in the same change.
10. Verify production builds, desktop and mobile browser behavior, critical query plans, resource envelope, and graceful restart. Then delete the Go API, Caddy development configuration, and replaced generated artifacts after the clean cutover is proven.

## Completion gates

The cutover is complete only when:

- every OpenAPI operation is implemented by Node with no route drift;
- contract, durable-state, authorization, tenant-isolation, forced-RLS, and extension-hook conformance passes;
- migrations, seeds, generated OpenAPI artifacts, and Node commands are reproducible and drift-free;
- Go is not built, started, imported, or required by normal installation, development, test, or production commands;
- Caddy is not required by normal development, and direct Node Site URLs resolve correctly on desktop and mobile;
- format, lint, type-check, unit/integration tests, build, smoke, and migration checks pass;
- critical queries use verified indexed plans with bounded connections, round trips, request bodies, caches, and queues;
- Node plus PostgreSQL stays within the 1–2 GiB deployment envelope under representative load;
- failures are bounded, observable, fail closed for authorization, and recover without partial durable state;
- installation, architecture, technology, operations, repository, and README documentation describe the same Node-only target and clearly mark any remaining pre-cutover state.

Until all gates pass, documentation must say `status: target` and must not describe the Node monolith as implemented.
