---
type: Operational Playbook
title: AlumniCommons Operations
status: implemented
---

# Operations

## Local runtime

The repository launcher is the local startup authority. Caddy exposes one browser origin, sends page routes to Next.js, and routes `/api/*` to the Go API while preserving the host used for tenant resolution.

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

After authenticated browser traffic and 270 public route/API warm-up requests on 2026-08-11, the complete local production stack used 412.0 MiB of private memory: API 52.2 MiB, Next.js 125.2 MiB, Caddy 58.9 MiB, and all PostgreSQL processes 175.7 MiB. This is measured runtime memory; build and generation processes are intentionally excluded. Aggregate PostgreSQL working set is not used because its processes share mapped buffers.

## Database boundary

- A bootstrap credential owns schema and migrations; the API uses a non-superuser runtime role without `BYPASSRLS`.
- The runtime role reads tenant data only inside resolved transaction-local context.
- All 28 application tables are expected to have RLS enabled and forced.
- Schema changes use the consolidated migration baseline during development clean resets.
- Critical routing, authentication, listing, and admin queries require recorded `EXPLAIN (ANALYZE, BUFFERS)` evidence.

The isolated schema checker loads 4,096 representative Networks, Sites, sessions, and OTP challenges, analyzes the tables, and fails if a critical query misses its expected index or spills to disk. The 2026-08-11 release check recorded:

| Critical path | Verified access path | Execution time |
|---|---|---:|
| Admin Network prefix search | `networks_name_search_idx` | 0.052 ms |
| Tenant hostname and path resolution | `sites_address_unique` | 0.033 ms |
| Admin Site hostname prefix search | `sites_address_unique` | 0.069 ms |
| Opaque session resolution | `user_session_token_unique` | 0.049 ms |
| Active OTP resolution | `otp_active_lookup_idx` | 0.042 ms |
| Site-scoped package resolution | `packages_scope_status_idx` | 0.108 ms |
| Site-scoped setting resolution | `setting_key_unique` | 0.032 ms |
| Platform URL resolution | `setting_key_unique` | 0.030 ms |

## Authentication operations

Web sessions use Secure, HttpOnly, SameSite cookies. Mobile sessions use the same opaque token as a Bearer credential in secure device storage. Only hashes are persisted. Each `user_session` is independently revocable. OTP attempts, expiry, and consumption are enforced from typed `otp` columns.

The platform-scoped `setting` row with key `platform_url` is the single Platform URL and browser authentication broker authority. It is managed from Platform Admin → Settings. Production requires an HTTPS origin that resolves to an active root-path Site; plain HTTP is accepted only for `localhost` and `*.localhost` development. Every unrelated Site domain keeps its own host-only session cookie. Cross-domain continuity uses a signed target flow and a PKCE-bound `otp` authorization code that expires within sixty seconds, is consumed once, and creates a new target session. Existing session tokens are never placed in redirects, and redirect targets are derived only from active Sites.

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
