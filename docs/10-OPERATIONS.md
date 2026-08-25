---
type: Operational Playbook
title: AlumniCommons Operations
status: implemented
---

# Operations

## Local runtime

The repository launcher is the local startup authority. Both development and production-mode local runs use one Next.js Node.js process directly with PostgreSQL; they do not start Go, Caddy, Valkey, or a second API process. Both modes preserve the authority and path used for canonical Site URL resolution.

| Command | Purpose |
|---|---|
| `npm start` | Production-mode local stack |
| `npm run dev` | Node.js-only development foundation plus PostgreSQL |
| `platform status` | Dependency and application status |
| `platform logs` | Runtime log locations |
| `platform stop` | Stop launcher-owned processes |
| `platform doctor` | Validate prerequisites |

Runtime binaries, logs, caches, and local secrets live outside the repository.

Production web builds are serialized by one host-wide build lock below the AlumniCommons state directory. The lock records the owning process, operation, start time, and target directory so concurrent sessions fail with an actionable owner notice. The launcher builds into a staging directory while the current immutable production artifact continues serving requests, verifies that the source fingerprint did not change during compilation, and atomically promotes the completed artifact before the controlled runtime handoff. A failed, stale, or superseded build never replaces the serving artifact.

## Derived data

PostgreSQL is the sole tenant and Site identity authority. The Node API uses bounded in-process request work and indexed PostgreSQL lookups; it does not require a cache or a cache service. User sessions, OTP challenges, roles, capabilities, and authorization decisions are never cached. The web client separately shares bounded React Query entries for `ApiInfo`, `AdminEnvironment`, and the lazily loaded accessible-Network list instead of creating page-local global authorities.

`ASSET_STORAGE_ROOT` is required by the API and is the durable byte store for the core Media Library. It must resolve to persistent host storage writable only by the application service account. PostgreSQL remains the asset metadata authority; operational backup and restore must keep the database and this directory in the same recovery set. Uploads are written through a same-directory temporary file, checksum-verified, synchronized, and atomically renamed before metadata is committed. A metadata failure removes the unreferenced object, and permanent deletion commits metadata first so an object-cleanup failure cannot restore a deleted item to the UI; cleanup failures are recorded in protected API logs.

`PACKAGE_STORAGE_ROOT` is the separate durable content-addressed store for Marketplace ZIP artifacts and verified installed release directories. Back up and restore it in the same recovery set as PostgreSQL. Startup rechecks the exact approved release checksum, manifest, host API, dependency versions, entry paths, and registration contract. A failing installed release is quarantined and does not enter the runtime catalog.

## Memory envelope

The production stack is designed to remain inside a 1–2 GiB application memory envelope. The launcher selects one canonical resource profile from `tools/resource-profile.mjs`:

- `constrained` targets a 1 GiB Next.js production heap. Development uses a separate 768 MiB web ceiling because the compiler is resident; PostgreSQL and worker limits remain bounded so the complete stack stays within the 1–2 GiB host envelope.
- `balanced` targets a 768 MiB Next.js production heap and is intended for larger hosts while keeping the application stack below 2 GiB.
- Builds run sequentially and are not rejected based on a free-memory estimate. Build peaks are not part of the steady-state runtime envelope.

The API connection URL limits its PostgreSQL pool to eight idle-on-demand connections. Compose PostgreSQL uses 64 MiB shared buffers, bounded per-operation memory, 40 server connections, and limited parallel workers. Next.js keeps bounded in-memory request state. These are baseline limits, not substitutes for measuring production request concurrency and query latency.

During the 2026-08-21 production-mode release check, 80 public-post samples at concurrency eight completed with zero errors at 50.7 ms p50, 173.0 ms p95, and 238.4 ms maximum latency. The smoke budget rejects p95 latency above 250 ms.

The verified Node-only production-mode sample uses 120.2 MiB of private memory for the warm monolith and 151.3 MiB for local PostgreSQL after representative requests, for 271.5 MiB combined private allocation. Build and generation processes are intentionally excluded from the runtime envelope.

The `whatsapp-baileys` module is an optional, low-throughput linked-device transport, not the high-volume provider path. It loads only when pairing or delivery first needs it, permits at most four concurrent sockets and 128 queued operations per process, and rejects queue waits after thirty seconds. Pairing expires after two minutes; QR and pairing-code values are never stored or logged. Authentication and Signal state are encrypted with `NOTIFICATION_CREDENTIAL_KEYS`, limited per value, and written only through the module's RLS-constrained state namespace. Use a supported HTTP WhatsApp provider for high-volume or provider-SLA workloads.

## Database boundary

- A bootstrap credential owns schema and migrations; the API uses a non-superuser runtime role without `BYPASSRLS`.
- The runtime role reads tenant data only inside resolved transaction-local context.
- All 50 application tables are expected to have RLS enabled and forced.
- Schema changes use the consolidated migration baseline during development clean resets.
- Critical routing, authentication, listing, and admin queries require recorded `EXPLAIN (ANALYZE, BUFFERS)` evidence.

The Node query-plan gate executes the current critical paths with `EXPLAIN (ANALYZE, BUFFERS)`, rejects disk sorts, rejects unexplained sequential scans above 1,000 rows, and enforces a 250 ms development budget. The 2026-08-21 Node-only release check recorded:

| Critical path | Verified access path | Execution time |
|---|---|---:|
| Tenant resolution | Indexed resolution view plan | 0.764 ms |
| Published post list | `post_list_idx` | 0.036 ms |
| Network membership list | Indexed membership and user lookups | 0.240 ms |
| Scoped role assignment | `role_assignments_scope_user_unique` | 0.123 ms |

## Authentication operations

Web sessions use Secure, HttpOnly, SameSite cookies. Mobile sessions use the same opaque token as a Bearer credential in secure device storage. Only hashes are persisted. Each `user_session` is independently revocable. OTP attempts, expiry, and consumption are enforced from typed `otp` columns.

An API or web process restart never invalidates an active session: a fresh process resolves the existing opaque token from PostgreSQL until that session expires or is explicitly revoked. `migrate reset` is a destructive development-only database reset and therefore intentionally removes sessions with all other development data; it must never be used as a restart, deploy, schema-validation, or smoke-test step against the active development database. Baseline validation uses an isolated disposable database.

Required `PLATFORM_URL` is the single Platform landing and navigation URL authority; it has no database or code fallback. The API fails startup unless the value is already canonical and identifies an active primary root-path Site in an active Network. Public DNS names and globally routable IPs require HTTPS. The public proxy upgrades every HTTP request to the same host, path, and query over HTTPS with a permanent `308` redirect before Site resolution, API routing, or authentication. Plain HTTP remains available only for localhost names and loopback, private, unique-local, or link-local IP development URLs that do not enter through the public TLS terminator. Explicit non-default ports and normalized Site path prefixes are supported. Every unrelated Site origin keeps its own host-only session cookie. Cross-origin continuity goes directly from the target Site `/login` route to the authenticated source Site `/login` route and back, using a signed target flow and a PKCE-bound `otp` authorization code that expires within sixty seconds, is consumed once, and creates a new target session. Existing session tokens are never placed in redirects, and redirect targets are derived only from active Sites.

There is no parallel SSO ticket table. Notification delivery uses one launcher-managed worker backed by the canonical `notifications` outbox. Application readiness fails when its identity-bound heartbeat is missing or stale. The worker uses a two-connection PostgreSQL pool, bounded batches and concurrency, short leases, capped retries, and tenant-fair claims; operators must not start an additional unmanaged worker against the same installation.

Provider credentials and queued payloads use independent AES-256-GCM key rings. New writes use the configured current key. Retired credential keys must remain until every channel credential has been saved with the new key. Retired payload keys must remain until every queued delivery encrypted by that key is terminal. Removing either key early fails closed instead of discarding or exposing data. `NOTIFICATION_PROVIDER_ORIGINS` is an exact HTTPS-origin allowlist; provider endpoints cannot contain credentials, query strings, or fragments, and resolved public addresses are pinned for the request to prevent DNS rebinding.

## Package operations

Package implementations are either built-in release artifacts or exact approved central Marketplace installations. Third-party publishers submit Module and Theme releases at `https://market.alumnicommons.com/marketplace`; Platform administrators review and approve them there. The main `/admin/platform/packages` surface performs only central discovery and exact-release installation, while all scoped Packages surfaces continue to own activation. Direct upload is the initial artifact-source provider, while later GitHub and SVN providers must feed the same checksum and review contract. Installation stages files below the configured package storage root for controlled restart. Deployment never scans arbitrary directories, executes package install scripts, or loads tenant-specific code.

Before listening, the module host validates every manifest, package key and type, host-contract version, dependency edge, dependency cycle, and route registration. A catalog error fails startup with protected diagnostics instead of exposing a partially registered host. A database row for code absent from the catalog never makes that code executable; package routes fail closed, while unrelated core and module requests remain available after a package-specific runtime failure.

Lifecycle commands are transactionally idempotent and revisioned. The service serializes the rare write for one package and scope with a PostgreSQL transaction advisory lock, rechecks authorization, compatibility, dependencies, dependents, scope support, and the expected revision inside the transaction, and then upserts `enabled`/`disabled` or deletes the exact row for `inherit`. Replaying an already-applied desired state returns its current representation; a conflicting stale edit returns a bounded conflict response. Effective state uses the nearest manifest-permitted Site, Network ancestor, or Platform row. Activation may include declared inactive prerequisites in the same confirmed transaction; deactivation never cascades, and active dependents cause rejection. Any validation or persistence failure rolls the whole command back.

Request-time activation uses the indexed `packages` scope lookup and the same inheritance rule for modules, themes, and languages. Effective state comes from the nearest explicit manifest-permitted Site, current Network, ancestor Network, or Platform row; an enabled higher scope is the default below it, and a permitted lower scope may explicitly enable or disable the package. The host does not create one process per tenant, poll the database, or retain an unbounded activation cache. List and detail responses are bounded. Lifecycle, concurrency, query-plan, failure-isolation, and constrained-memory checks cover these behaviors.

## Release gate

1. Format, lint, type-check, test, and build every affected package.
2. Run the migration and OpenAPI drift checks.
3. Apply the migration to a clean database and seed development data.
4. Verify the exact application table inventory, RLS, constraints, and query plans.
5. For module-host changes, verify boot rejection, scope precedence, authorization, idempotent replay, revision conflict, dependency rejection, transaction rollback, unavailable code, and route gating.
6. Smoke-test login, authenticated UI, posts, directory, admin, database, and affected package-management surfaces through the local Chrome DevTools MCP on desktop and mobile states.
7. Measure representative warm runtime and reject unbounded package caches, per-tenant processes, or regressions beyond the 1–2 GiB deployment envelope.
8. Confirm no runtime artifacts, stale generated files, duplicate package authorities, or compatibility code remain.
9. Commit and push only after all gates pass.

Production backup, restore, provider delivery, mobile release, and scaling runbooks remain targets until those deployment surfaces are implemented and verified.
