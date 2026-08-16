---
type: Architecture Target
title: Node Monolith and Optional Go API Runtime
status: target
---

# Node monolith and optional Go API runtime

This document is the sole target authority for adding a Node.js API runtime. The current implemented system remains the Go API and Next.js web application described in [Architecture](02-ARCHITECTURE.md). None of the target behavior below is implemented until its completion gates pass.

## Decision

AlumniCommons will ship a Node.js monolith as its default runtime so a developer can install, build, test, and run the complete application with the existing Node.js and pnpm toolchain. The existing Go API remains a supported, explicitly selected alternative for deployments or development runs where measurements justify it.

The choice changes only the API implementation. It does not create another product contract, database schema, browser route, client, or data authority.

The target selector is:

```env
PLATFORM_API_RUNTIME=node
```

It accepts exactly `node` or `go`. Node is the target release default after complete parity. A runtime change takes effect only after a restart. There is no automatic fallback, per-request runtime selection, compatibility alias, or dual write.

## Runtime topology

In the default Node mode, Caddy sends both page and API traffic to one Next.js Node process:

```text
Caddy
  -> Next.js Node process
       -> web pages and assets
       -> Hono /api/v1 API
       -> PostgreSQL
       -> Valkey
```

In optional Go mode, Caddy retains the current split routing:

```text
Caddy
  -> Next.js Node process for pages and assets
  -> Go API process for /api/*, /health, and /ready
       -> PostgreSQL
       -> Valkey
```

The launcher derives the Caddy API upstream and the web application's internal API address from `PLATFORM_API_RUNTIME`. They are not separate runtime-selection authorities. In Node mode the API upstream is the Next.js listener; in Go mode it is the Go listener.

## Unchanged authorities

Both runtimes consume the same existing authorities:

- `services/api/openapi/openapi.yaml` remains the sole HTTP contract.
- `services/api/db/migrations/` remains the sole PostgreSQL schema authority.
- `services/api/db/queries/` remains the authoritative SQL input where a named shared query applies.
- `packages/api-client/src/generated/openapi.ts` remains generated from OpenAPI and is consumed unchanged by the web application.
- PostgreSQL remains the sole durable tenant, user, session, role, content, package, and asset-metadata authority.
- Valkey remains a bounded, rebuildable cache and never becomes an authorization or availability authority.

This target requires no PostgreSQL table, column, index, policy, or data migration. Node-native migration commands may execute the existing SQL migration files so default developers do not need the Go toolchain; they must not introduce another migration format or schema definition.

## Contract parity

The Go and Node implementations must match every operation declared by OpenAPI, including:

- path, method, query, header, and body validation;
- response bodies, headers, cookies, status codes, and structured errors;
- bounded pagination, revision checks, idempotency, and conflict behavior;
- canonical Site resolution and path-prefix behavior;
- cookie and Bearer authentication;
- OTP expiry, attempts, atomic consumption, and browser handoff;
- Platform, Network, and Site authorization;
- forced RLS and transaction-local tenant and user context;
- upload limits, asset streaming, cache invalidation, and dependency-failure behavior.

OpenAPI-generated types and validators are consumed directly. The Node runtime must not maintain handwritten duplicate transport models or a second validation schema. A route-manifest drift check fails when either runtime omits or adds an operation relative to OpenAPI.

## Node implementation boundary

The Node API is hosted by a catch-all Next.js Route Handler and uses Hono for modular route registration. Route adapters remain thin; durable behavior is organized under explicit `internal/core/...` and `internal/modules/...` boundaries with the same canonical concept names as Go.

The target structure is:

```text
apps/web/src/app/api/v1/[[...route]]/route.ts
apps/web/src/internal/core/
apps/web/src/internal/modules/
apps/web/src/internal/database/
apps/web/src/internal/http/
apps/web/src/internal/observability/
```

The existing pages, components, browser URLs, and generated API client remain unchanged. The Next.js application changes only by gaining the server-side API implementation and by removing assumptions that the internal API must be a separate process.

The Node database layer uses one bounded PostgreSQL pool. Every protected operation obtains one connection, begins one transaction, establishes transaction-local RLS context, executes all statements on that same connection, and commits or rolls back before releasing it. Query results, plans, selected columns, pagination bounds, and round trips must be checked against the Go implementation; an ORM schema or ORM-owned migration system is not permitted.

## Go runtime boundary

Go remains a complete implementation, not a fallback. Selecting `go` starts the existing API and routes API traffic to it. Selecting `node` neither builds nor starts Go and does not require Go to be installed for ordinary development.

Go is described as the optional performance runtime only when representative measurements show an advantage. Language or framework reputation is not performance evidence. Both modes remain subject to the same correctness, security, query-plan, latency, and 1–2 GiB stack-memory gates.

## Development and A/B verification

Normal development runs exactly one API runtime against the configured development database. Controlled A/B verification starts Go and Node on different loopback ports with equivalent configuration.

Read-only comparisons may use the same immutable dataset. Write comparisons use separate disposable databases created from the same migration and seed so one implementation cannot affect the other's result. The harness alternates run order, performs the same warm-up, applies the same PostgreSQL pool and concurrency bounds, and records:

- response and durable-state conformance;
- error rate and failure behavior;
- throughput and p50, p95, and p99 latency;
- CPU, peak memory, and steady memory;
- PostgreSQL connections, round trips, and critical query plans;
- startup and graceful-shutdown behavior.

The harness never mirrors a user write, splits authenticated traffic randomly, or treats one runtime's success as a fallback for the other's failure.

## Delivery sequence

1. Add the validated runtime selector and launcher topology without changing the current default.
2. Add the Hono entry point, bounded HTTP behavior, health checks, logging, shutdown, PostgreSQL transaction wrapper, and Valkey degradation path.
3. Add Node-native execution of the existing migrations and seeds without changing their contents or authority.
4. Port tenancy, authentication, OTP, browser handoff, roles, and protected administration behavior first.
5. Port the remaining core and module capabilities in bounded vertical slices.
6. Require unit, integration, RLS, malformed-input, replay, expiry, concurrency, rollback, and dependency-failure tests for each slice.
7. Require OpenAPI route drift and Go-versus-Node conformance tests across the complete contract.
8. Verify production builds and browser behavior on the required desktop and mobile viewports in both modes.
9. Benchmark both modes on the same host and record resource and latency evidence.
10. Change the documented release default to Node only after every completion gate passes. Retain Go as an explicitly tested optional runtime.

## Completion gates

Node may become the release default only when:

- every OpenAPI operation is implemented with no route drift;
- contract and durable-state conformance passes against Go;
- authentication, authorization, tenancy, and forced RLS tests pass;
- migrations and generated artifacts are reproducible and drift-free;
- format, lint, type-check, test, build, and smoke gates pass;
- Caddy, launcher, status, logs, stop, and doctor operate correctly in both modes;
- desktop and mobile browser acceptance shows no changed user behavior;
- critical query plans and database round trips are verified;
- both modes stay within the production resource envelope under representative load;
- installation, architecture, technology, operations, and repository documentation describe evidence rather than target behavior.
