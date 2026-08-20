---
type: Operational Playbook
title: AlumniCommons Operations
status: implemented
---

# Operations

## Local runtime

The repository launcher is the local startup authority. Development runs one Next.js Node.js process directly with PostgreSQL; it does not start Go, Caddy, or Valkey. The production-mode local command still uses Caddy to send page routes to Next.js and `/api/*` to the Go API until every OpenAPI operation has passed the Node clean-cutover gates. Both modes preserve the authority and path used for canonical Site URL resolution.

| Command | Purpose |
|---|---|
| `npm start` | Production-mode local stack |
| `npm run dev` | Node.js-only development foundation plus PostgreSQL |
| `platform status` | Dependency and application status |
| `platform logs` | Runtime log locations |
| `platform stop` | Stop launcher-owned processes |
| `platform doctor` | Validate prerequisites |

Runtime binaries, logs, caches, and local secrets live outside the repository.

## Derived-data cache

PostgreSQL is the sole tenant and Site identity authority. The API accelerates canonical URL resolution through one bounded layered cache: a 2,048-entry process-local LRU with a one-second TTL backed by Valkey through the canonical `VALKEY_URL`, with a five-minute shared TTL. One cache entry contains at most the 16 most-specific active Site routes for one canonical origin, so arbitrary request paths cannot create cache keys and cache values remain bounded. Concurrent misses for an origin are coalesced into one PostgreSQL query and the longest matching path prefix is resolved in code; a path not covered by the bounded index uses the authoritative indexed exact-match query.

Valkey stores only rebuildable derived values. A Valkey connection, read, write, or invalidation failure is rate-limited in protected logs and falls back to PostgreSQL plus the bounded process cache. Valkey therefore improves latency across API processes without becoming an authorization, session, or availability authority. User sessions, OTP challenges, roles, capabilities, and authorization decisions are never cached. The web client separately shares bounded React Query entries for `ApiInfo`, `AdminEnvironment`, and the lazily loaded accessible-Network list instead of creating page-local global authorities. Network and Site identity mutations explicitly invalidate `AdminEnvironment` and accessible Networks so repeated shell consumers refresh from the canonical APIs.

Compose runs the pinned official `valkey/valkey:9.1.1-alpine` image with a 32 MiB `volatile-lru` ceiling and persistence disabled because every derived entry is rebuildable. Expiring cache values may be evicted; non-expiring generation counters are retained so an older generation cannot become visible under memory pressure. A Valkey restart removes both counters and cached values together. `platform status` and `platform doctor` check the configured Valkey endpoint. Site identity mutations atomically increment the Valkey namespace generation and publish it to every API process. Reads and writes are generation-scoped, so a lookup that began before a committed mutation can never repopulate the visible cache generation. The supported cache operations are `get`, `set`, exact-key delete, atomic generation increment, and cross-process invalidation; no Redis package, prefix scan, URL alias, or compatibility path is retained.

`ASSET_STORAGE_ROOT` is required by the API and is the durable byte store for the core Media Library. It must resolve to persistent host storage writable only by the application service account. PostgreSQL remains the asset metadata authority; operational backup and restore must keep the database and this directory in the same recovery set. Uploads are written through a same-directory temporary file, checksum-verified, synchronized, and atomically renamed before metadata is committed. A metadata failure removes the unreferenced object, and permanent deletion commits metadata first so an object-cleanup failure cannot restore a deleted item to the UI; cleanup failures are recorded in protected API logs.

## Memory envelope

The production stack is designed to remain inside a 1–2 GiB application memory envelope. The launcher selects one canonical resource profile from `tools/resource-profile.mjs`:

- `constrained` targets a 128 MiB Go heap, two API scheduler threads, and a 384 MiB Next.js production heap. Development uses a separate 768 MiB web ceiling because the compiler is resident.
- `balanced` targets a 256 MiB Go heap and a 768 MiB Next.js production heap. It is intended for larger hosts while keeping the application stack below 2 GiB.
- Builds run sequentially and use low Go concurrency on constrained machines, but they are not rejected based on a free-memory estimate. Build peaks are not part of the steady-state runtime envelope.

The API connection URL limits its PostgreSQL pool to eight idle-on-demand connections. Compose PostgreSQL uses 64 MiB shared buffers, bounded per-operation memory, 40 server connections, and limited parallel workers. Valkey has a 32 MiB eviction ceiling, the API tenant resolver holds at most 2,048 local entries, and Next.js keeps a 16 MiB in-memory cache. These are baseline limits, not substitutes for measuring production request concurrency and query latency.

During the 2026-08-11 constrained-profile release check, a 30-second, eight-client, single-tenant workload completed 4,351 requests at 145.0 requests per second with zero errors. Overall p50/p95/p99 latency was 43.19/139.42/191.01 ms; individual API p95 latency remained between 59.62 and 80.75 ms. The API pool reached its configured ceiling of eight connections without exceeding it.

The complete stack peaked at 544.9 MiB of private memory during that load: API 54.8 MiB, Next.js 243.3 MiB, Caddy 63.4 MiB, and all PostgreSQL processes 183.4 MiB. After cooldown, three samples stabilized at 373.5, 373.9, and 374.0 MiB; the final sample was API 53.6 MiB, Next.js 97.8 MiB, Caddy 61.7 MiB, and PostgreSQL 160.9 MiB. Build and generation processes are intentionally excluded. Aggregate PostgreSQL working set is not used because its processes share mapped buffers.

After exercising both scoped module-management workspaces, a warm conservative sample was 387.1 MiB of private memory: 212.7 MiB for the launcher-owned API, Next.js, and Caddy processes plus 174.3 MiB across all local PostgreSQL processes. This remains well inside the deployment envelope and deliberately over-counts PostgreSQL activity not attributable to one tenant.

## Database boundary

- A bootstrap credential owns schema and migrations; the API uses a non-superuser runtime role without `BYPASSRLS`.
- The runtime role reads tenant data only inside resolved transaction-local context.
- All 32 application tables are expected to have RLS enabled and forced.
- Schema changes use the consolidated migration baseline during development clean resets.
- Critical routing, authentication, listing, and admin queries require recorded `EXPLAIN (ANALYZE, BUFFERS)` evidence.

The isolated schema checker loads 4,096 representative Networks, Sites, sessions, and OTP challenges, analyzes the tables, and fails if a critical query misses its expected index or spills to disk. The 2026-08-11 release check recorded:

| Critical path | Verified access path | Execution time |
|---|---|---:|
| Admin Network prefix search | `networks_name_search_idx` | 0.142 ms |
| Canonical Site URL longest-path resolution | `sites_resolution_idx` | 0.478 ms |
| Full URL alias longest-path resolution | `site_meta_url_alias_resolution_idx` | 0.195 ms |
| Admin Site host prefix search | `sites_host_search_idx` | 0.096 ms |
| Exact canonical Site URL | `sites_url_unique` | 0.049 ms |
| Opaque session resolution | `user_session_token_unique` | 0.055 ms |
| Active OTP resolution | `otp_active_lookup_idx` | 0.036 ms |
| Site-scoped package resolution | `packages_scope_status_idx` | 0.084 ms |
| Package lifecycle ancestor resolution | `packages_scope_status_idx` | 0.074 ms |
| Package lifecycle descendant resolution | `packages_scope_status_idx` | 0.046 ms |
| Site-scoped setting resolution | `setting_key_unique` | 0.031 ms |

## Authentication operations

Web sessions use Secure, HttpOnly, SameSite cookies. Mobile sessions use the same opaque token as a Bearer credential in secure device storage. Only hashes are persisted. Each `user_session` is independently revocable. OTP attempts, expiry, and consumption are enforced from typed `otp` columns.

An API or web process restart never invalidates an active session: a fresh process resolves the existing opaque token from PostgreSQL until that session expires or is explicitly revoked. `migrate reset` is a destructive development-only database reset and therefore intentionally removes sessions with all other development data; it must never be used as a restart, deploy, schema-validation, or smoke-test step against the active development database. Baseline validation uses an isolated disposable database.

Required `PLATFORM_URL` is the single Platform landing and navigation URL authority; it has no database or code fallback. The API fails startup unless the value is already canonical and identifies an active primary root-path Site in an active Network. Public DNS names and globally routable IPs require HTTPS. The public proxy upgrades every HTTP request to the same host, path, and query over HTTPS with a permanent `308` redirect before Site resolution, API routing, or authentication. Plain HTTP remains available only for localhost names and loopback, private, unique-local, or link-local IP development URLs that do not enter through the public TLS terminator. Explicit non-default ports and normalized Site path prefixes are supported. Every unrelated Site origin keeps its own host-only session cookie. Cross-origin continuity goes directly from the target Site `/login` route to the authenticated source Site `/login` route and back, using a signed target flow and a PKCE-bound `otp` authorization code that expires within sixty seconds, is consumed once, and creates a new target session. Existing session tokens are never placed in redirects, and redirect targets are derived only from active Sites.

There is no parallel SSO ticket table and no outbox worker in the current core.

## Package operations

Package implementations are release artifacts compiled into the API binary. Deployment does not scan directories, download remote packages, execute install scripts, or load tenant-specific code. Operators deploy a new binary to change code availability; authorized administrators use the shared OpenAPI lifecycle operations only to choose scoped state for catalog entries already present in that binary. `/admin/packages`, `/admin/network/packages`, and `/admin/platform/packages` provide one Modules, Themes, and Languages lifecycle UI at their respective scopes. Network and Platform lifecycle is available only when each compiled manifest permits it.

Before listening, the module host validates every manifest, package key and type, host-contract version, dependency edge, dependency cycle, and route registration. A catalog error fails startup with protected diagnostics instead of exposing a partially registered host. A database row for code absent from the catalog never makes that code executable; package routes fail closed, while unrelated core and module requests remain available after a package-specific runtime failure.

Lifecycle commands are transactionally idempotent and revisioned. The service serializes the rare write for one package and scope with a PostgreSQL transaction advisory lock, rechecks authorization, compatibility, dependencies, dependents, Network governance, and the expected revision inside the transaction, and then upserts `enabled`/`disabled` or deletes the exact row for `inherit`. Replaying an already-applied desired state returns its current representation; a conflicting stale edit returns a bounded conflict response. Network enablement forces the module active across all Sites in that Network; while it applies, Site lifecycle writes are rejected and no Site row is honored as an override. Deactivation never cascades: active dependents cause rejection. Any validation or persistence failure rolls the whole command back.

Request-time activation uses the indexed `packages` scope lookup. For modules, Network `enabled` wins and forces activation; otherwise an allowed Site state applies. Themes and languages may use nearest manifest-permitted Site, Network, then Platform state. The host does not create one process per tenant, poll the database, or retain an unbounded activation cache. List and detail responses are bounded. Lifecycle, concurrency, query-plan, failure-isolation, and constrained-memory checks cover these behaviors.

## Release gate

1. Format, lint, type-check, test, and build every affected package.
2. Regenerate sqlc and OpenAPI artifacts and confirm no drift.
3. Apply the migration to a clean database and seed development data.
4. Verify the exact application table inventory, RLS, constraints, and query plans.
5. For module-host changes, verify boot rejection, scope precedence, authorization, idempotent replay, revision conflict, dependency rejection, transaction rollback, unavailable code, and route gating.
6. Smoke-test login, authenticated UI, posts, directory, admin, database, and affected package-management surfaces through the local Chrome DevTools MCP on desktop and mobile states.
7. Measure representative warm runtime and reject unbounded package caches, per-tenant processes, or regressions beyond the 1–2 GiB deployment envelope.
8. Confirm no runtime artifacts, stale generated files, duplicate package authorities, or compatibility code remain.
9. Commit and push only after all gates pass.

Production backup, restore, provider delivery, mobile release, and scaling runbooks remain targets until those deployment surfaces are implemented and verified.
