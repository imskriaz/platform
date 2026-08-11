---
type: Operational Playbook
title: AlumniCommons Operations
status: implemented
---

# Operations

## Local runtime

The repository launcher is the local startup authority. Caddy sends page routes to Next.js and `/api/*` to the Go API while preserving the effective scheme, authority, and path used for canonical Site URL resolution.

| Command | Purpose |
|---|---|
| `npm start` | Production-mode local stack |
| `npm run dev` | Development stack |
| `platform status` | Dependency and application status |
| `platform logs` | Runtime log locations |
| `platform stop` | Stop launcher-owned processes |
| `platform doctor` | Validate prerequisites |

Runtime binaries, logs, caches, and local secrets live outside the repository.

## Memory envelope

The production stack is designed to remain inside a 1–2 GiB application memory envelope. The launcher selects one canonical resource profile from `tools/resource-profile.mjs`:

- `constrained` targets a 128 MiB Go heap, two API scheduler threads, and a 384 MiB Next.js production heap. Development uses a separate 768 MiB web ceiling because the compiler is resident.
- `balanced` targets a 256 MiB Go heap and a 768 MiB Next.js production heap. It is intended for larger hosts while keeping the application stack below 2 GiB.
- Builds run sequentially and use low Go concurrency on constrained machines, but they are not rejected based on a free-memory estimate. Build peaks are not part of the steady-state runtime envelope.

The API connection URL limits its PostgreSQL pool to eight idle-on-demand connections. Compose PostgreSQL uses 64 MiB shared buffers, bounded per-operation memory, 40 server connections, and limited parallel workers. Next.js keeps a 16 MiB in-memory cache. These are baseline limits, not substitutes for measuring production request concurrency and query latency.

During the 2026-08-11 constrained-profile release check, a 30-second, eight-client, single-tenant workload completed 4,351 requests at 145.0 requests per second with zero errors. Overall p50/p95/p99 latency was 43.19/139.42/191.01 ms; individual API p95 latency remained between 59.62 and 80.75 ms. The API pool reached its configured ceiling of eight connections without exceeding it.

The complete stack peaked at 544.9 MiB of private memory during that load: API 54.8 MiB, Next.js 243.3 MiB, Caddy 63.4 MiB, and all PostgreSQL processes 183.4 MiB. After cooldown, three samples stabilized at 373.5, 373.9, and 374.0 MiB; the final sample was API 53.6 MiB, Next.js 97.8 MiB, Caddy 61.7 MiB, and PostgreSQL 160.9 MiB. Build and generation processes are intentionally excluded. Aggregate PostgreSQL working set is not used because its processes share mapped buffers.

## Database boundary

- A bootstrap credential owns schema and migrations; the API uses a non-superuser runtime role without `BYPASSRLS`.
- The runtime role reads tenant data only inside resolved transaction-local context.
- All 28 application tables are expected to have RLS enabled and forced.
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
| Site-scoped package resolution | `packages_scope_status_idx` | 0.141 ms |
| Site-scoped setting resolution | `setting_key_unique` | 0.031 ms |
| Platform URL resolution | `setting_key_unique` | 0.030 ms |

## Authentication operations

Web sessions use Secure, HttpOnly, SameSite cookies. Mobile sessions use the same opaque token as a Bearer credential in secure device storage. Only hashes are persisted. Each `user_session` is independently revocable. OTP attempts, expiry, and consumption are enforced from typed `otp` columns.

The platform-scoped `setting` row with key `platform_url` is the single Platform landing and navigation URL authority. It is managed from Platform Admin → Settings. Public DNS names and globally routable IPs require HTTPS. Plain HTTP is accepted only for localhost names and loopback, private, unique-local, or link-local IP development URLs. Explicit non-default ports and normalized Site path prefixes are supported. The Platform URL must resolve to an active root Site. Every unrelated Site origin keeps its own host-only session cookie. Cross-origin continuity goes directly from the target Site `/login` route to the authenticated source Site `/login` route and back, using a signed target flow and a PKCE-bound `otp` authorization code that expires within sixty seconds, is consumed once, and creates a new target session. Existing session tokens are never placed in redirects, and redirect targets are derived only from active Sites.

There is no parallel SSO ticket table and no outbox worker in the current core.

## Release gate

1. Format, lint, type-check, test, and build every affected package.
2. Regenerate sqlc and OpenAPI artifacts and confirm no drift.
3. Apply the migration to a clean database and seed development data.
4. Verify the exact application table inventory, RLS, constraints, and query plans.
5. Smoke-test login, authenticated UI, posts, directory, admin, and database surfaces through SmartOfficeChrome on desktop and mobile states.
6. Confirm no runtime artifacts, stale generated files, or compatibility code remain.
7. Commit and push only after all gates pass.

Production backup, restore, provider delivery, mobile release, and scaling runbooks remain targets until those deployment surfaces are implemented and verified.
