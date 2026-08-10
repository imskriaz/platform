---
type: Project Log
title: AlumniCommons Local Development Project Log
description: Records local environment bootstrap work, implementation decisions, verified development flows, known issues, and historical work items.
resource: ../
tags: [alumnicommons, project-log, local-development, operations]
status: draft
---

# AlumniCommons Platform — Project Log (Knowledge Base)

> Archived implementation notes below describe the state at their recorded time and are not current contract authority. Current behavior is defined by executable migrations and OpenAPI plus `02-ARCHITECTURE.md`, `03-DATA_MODEL.md`, and `10-OPERATIONS.md`.

> Structured, append-only log of all work on the local dev environment.
>
> Software, package, service, database, and infrastructure namespace: **AlumniCommons**.
> The Phase 1 foundation completed the namespace migration consistently across
> Go, pnpm workspaces, environment variables, containers, and documentation.

Repo: `D:\platform`  •  Backing data root: `D:\tools\data`  •  Tooling: `D:\tools\alumnicommons\*.ps1`  (`D:\Tools\...` paths in older entries are historical Docker-era references)

---

## 0. Status (current)

- **Dockerless Windows stack (implemented 2026-08-06)**: repo at `D:\platform`; no Docker required.
- PostgreSQL **18.4** native (service `GAPPostgreSQL18`, data `D:\PostgreSQL\data`, loopback `trust` auth — dev machine only). Database `alumnicommons_platform`; executable migrations **00001–00008** applied; verified runtime contains 45 application tables plus the Goose ledger, 3 Networks, 5 Sites, and 8 Site address rows.
- Roles per the compose contract: `alumnicommons_bootstrap` (superuser, migrations only), `alumnicommons` (runtime login, member of `app_runtime`).
- Cache: **Memurai Developer 4.1.2** on :6379 (Valkey has no Windows build; legacy Redis 3.0.504 removed). Data dir `D:\tools\data\valkey`.
- MinIO (:9000 API, :9001 console), Centrifugo **5.4.9** (:8000), Caddy **2.11.4** (:8088, `local_certs`, multi-tenant `*.localhost`) run as host processes.
- Tenant DNS: hosts-file entries (`site1.net1.localhost`, `alpha.localhost`, `beta.localhost`) replace the dnsmasq container.
- PostGIS: **skipped by decision** — no application code uses it; the app database needs only `pg_trgm`. The elevated phase installs it add-only when re-run without `-SkipPostGIS`.
- Stack authority: repository `npm start`; user-level `platform` command for start/status/stop/logs/doctor. Runtime state and stable Go binaries live in `%LOCALAPPDATA%\AlumniCommons`.
- Toolchain: `go1.26.5`, `node v24.18.0`, `pnpm 11.20.0`; host `psql` at `D:\PostgreSQL\18\bin\psql.exe`.
- Historical: sections 1–5 up to W04 describe the earlier Docker-based bootstrap (`D:\Tools\platform`, UUID schema, Next 15); superseded by the dockerless stack, the BIGINT schema, and W05.

## 1. Documented request flow (the structure to implement)

Browser → `http://<site>.<net>.localhost` → dnsmasq (*.localhost→127.0.0.1) → Caddy :80
→ (path /api/*) host API :8080 ; (else) Next dev :3000.
Tenant identity: `api-client` sends `X-Tenant-Domain: window.location.hostname`.
API tenancy middleware resolves `hostname → site_domain.site_id → site.network_id → network.name`
and sets real UUIDs in `TenantContext` (network_id, site_id, tenant_name).
Admin Domains page CRUDs `site_domain`; middleware reads it live → admin can change routing.

## 2. Environment

| Item | Value |
|---|---|
| Repo root | `D:\platform` |
| Compose (canonical, unused on this host) | `infrastructure/compose/docker-compose.yml` |
| Postgres | `localhost:5432`, runtime user `alumnicommons`, db `alumnicommons_platform`; secrets in `.env` (bootstrap user `alumnicommons_bootstrap` owns migrations) |
| API env | `DATABASE_URL` / `MIGRATION_DATABASE_URL` from `.env` • `API_PORT=8080` |
| Full stack | `npm start` from the repository or `platform` from any directory |
| Web | Launcher-owned Next.js listener on the configured loopback `WEB_HOST:WEB_PORT` |
| API | Stable launcher-owned binary on the configured loopback `API_HOST:API_PORT` |
| Cache | Memurai Developer on :6379 (Valkey substitute) |
| Object storage | MinIO on :9000 (console :9001) |
| Realtime | Centrifugo on :8000 (config `infrastructure/centrifugo/config.json` + env secrets) |
| Proxy | Launcher-owned host Caddy using `infrastructure/proxy/Caddyfile` |
| DNS (dev) | hosts-file entries for local `*.localhost` testing; real tenant domains resolve publicly via Cloudflare |
| Sample hostnames | `myn.tecnaa.org`(net1/site11 root), `new.tecnaa.org`(net1/site12), `myn.atebd.com`(net2/site21 root), `new.atebd.com`(net2/site22), `localhost`(net3/site31 platform landing) |

Identifiers are BIGINT (seed: networks 1/2/3, sites 11/12/21/22/31); the UUID values
quoted in W04 belong to the historical Docker-era schema.

## 3. Known issues / TODO

- ✅ DB schema applied: migrations 00001–00004 (goose `Up` sections only; `Down` stripped) + `seed.sql` + `seed_local_domains.sql`. 3 networks, 3 sites, 22 entities, 7 app_users, 4 site_domain rows.
- ✅ `tenancy/middleware.go` rewritten: `resolveByDomain()` queries `site_domain`→`site`→`network` for real UUIDs; defaults to root net1/site1. Verified: `X-Tenant-Domain: site1.net1.localhost`→net1, `alpha.localhost`→net2, `beta.localhost`→net3.
- Identity/content service SQL is proto-quality: integer-string IDs + wrong cols vs UUID schema; guarded by `if pool==nil return []`. Data endpoints return empty/error until SQL fixed (separate task).
- Historical limitation (resolved 2026-08-10): tenant addresses were previously changed through an early generic database runner. The current Platform Sites workflow owns address management, and the Database workspace uses the bounded, audited Platform database API.
- Port 53 held by ICS (SharedAccess) → `start-dns.cmd` stops+disables it, starts dnsmasq+caddy, sets adapter DNS 127.0.0.1; `stop-dns.cmd` reverts. `*.localhost` needs this one-time UAC (Windows does NOT resolve `*.localhost` natively — confirmed).

## 4. Decisions

- D1 dnsmasq (127.0.0.1 DNS) + Caddy :80 reverse proxy; web/api stay on host. Wildcard *.localhost, admin domain changes need no hosts-file edits.
- D2 Caddy routes /api/* → host:8080 directly (X-Tenant-Domain carries tenant; same-origin from browser = no CORS friction). Next /api rewrite bypassed.
- D3 Middleware returns real UUIDs from `site_domain` lookup; default → root net1/site1.
- D4 (superseded 2026-08-10) Site address management is part of the authoritative Platform Sites API; the proposed standalone Domains API was removed.
- D5 Brand = alumnicommons; legacy `alumnicommons` code tokens left intact for now (tracked).

## 5. Work log

### W01 — Bootstrap Docker Desktop + data on D:
- Installed Docker Desktop 4.85 (engine v29.6.2, WSL2).
- Removed `credsStore` from `~/.docker/config.json` (0-byte `docker-credential-desktop` stub).
- Relocated Docker WSL data to D: via user setting `CustomWslDistroDir=D:\Tools\DockerDesktopWSL`.
- Cleaned orphaned junction + empty `D:\Tools\docker`.
- Status: ✅ Done.

### W02 — Backing services up
- `docker compose up -d` (compose file) → 4 containers healthy.
- Status: ✅ Done.

### W03 — Phase B infra (this pass)
- Added `alumnicommons-dns` (dnsmasq) + `alumnicommons-proxy` (caddy) services to compose.
- `infrastructure/dns/dnsmasq.conf`, `infrastructure/proxy/Caddyfile`.
- `D:\Tools\fix-dns.cmd` (set DNS 127.0.0.1 + stop ICS), `D:\Tools\restore-dns.cmd` (revert).
- Status: ✅ Done (infra files + compose services).

### W04 — Phase B core wiring + verification (this pass)
- **Migrations + seed applied** to `alumnicommons-postgres`: 00001–00004 (goose `Up`-only; `Down` stripped via PowerShell `Get-GooseUp`) + `seed.sql` + new `seed_local_domains.sql` (4 hostnames → sites). DB=`alumnicommons_platform`, USER=`alumnicommons`.
- **`tenancy/middleware.go` rewritten** (4 edits, `go build ./internal/tenancy/` + full `go build -o alumnicommons-api.exe ./cmd/api` clean): new `resolveByDomain(pool, hostname)` queries `site_domain` JOIN `site` JOIN `network`; returns real UUIDs; defaults to root `…001/…011`. Removed hardcoded alpha/beta/default switch + `X-Network-ID` override. `log` import added; `pgx.ErrNoRows` handled.
- **`apps/web/package.json`**: `dev`/`start` → `-p 3000 -H 0.0.0.0` (so Caddy in-container can reach `host.docker.internal:3000`).
- **Credential-helper fix**: `~/.docker/config.json` `credsStore:"desktop"` re-added by Docker Desktop → image pulls failed (`docker-credential-desktop` not on PATH). Removed `credsStore` again + hardened `start-dns.cmd`/`stop-dns.cmd` with `set PATH=%DOCKERBIN%;%PATH%`. Caddy + dnsmasq images now pull cleanly.
- **API running**: `alumnicommons-api.exe` with `DATABASE_URL=postgres://alumnicommons:alumnicommons_password@localhost:5432/alumnicommons_platform?sslmode=disable`, `API_PORT=8080`. Log: "Successfully established PostgreSQL connection pool". PID persisted.
- **Web running**: `pnpm dev` (Next 15.5.22) on `0.0.0.0:3000`, "Ready in 22.3s".
- **Caddy `alumnicommons-proxy` up** on :80. `curl http://localhost/api/v1/info` (Caddy→API) → `{"network_id":"…001","site_id":"…011","domain":"localhost"}` ✅. `curl http://localhost/` (Caddy→web) → HTTP 200, title "AlumniCommons Platform - Multi-Tenant Enterprise Modular Monolith" ✅.
- **Direct API tenancy verified**: `X-Tenant-Domain: site1.net1.localhost`→net1/…011; `alpha.localhost`→net2/…012; `beta.localhost`→net3/…013; no-header→localhost→net1.
- **`*.localhost` wildcard = pending one-time UAC**: Windows does NOT resolve `*.localhost` natively (Resolve-DnsName/ping fail). dnsmasq must bind host :53 → ICS must be stopped → admin. `D:\Tools\start-dns.cmd` (self-elevating, hardened, image cached) does: stop ICS → `compose up -d dns proxy` → set adapter DNS 127.0.0.1 → flushdns. `stop-dns.cmd` reverts. Run once to enable `site1.net1.localhost` etc.
- Created `D:\Tools\start-dns.cmd` + `D:\Tools\stop-dns.cmd` (canonical bring-up/revert; the earlier `fix-dns.cmd`/`restore-dns.cmd` are DNS-only helpers).
- Status: ✅ Core done (localhost path end-to-end). 🚧 `*.localhost` wildcard = run `start-dns.cmd` (UAC).

### W05 — Dockerless stack cutover + stack-doc revision (2026-08-06)

- Repo imported to `D:\platform` (`main`, LF-normalized; repo-local `core.autocrlf=false`).
- Goose v3.26.0 does not split `$$`-quoted PL/pgSQL without markers → added
  `-- +goose StatementBegin/End` around 16 blocks across 6 migrations; all 11
  migrations verified on a scratch database, then applied to `alumnicommons_platform`.
- `seed_local_domains.sql` fixed to supply `network_id` (NOT NULL since 00005).
- Provisioned roles/database/`pg_trgm`; seeds applied idempotently.
- MinIO / Centrifugo / Caddy run as host processes; health-checked (200/308).
- Legacy Redis 3.0.504 removed; **Memurai Developer 4.1.2** installed (service
  `Memurai`, data `D:\tools\data\valkey`).
- PostGIS bundle merge **skipped by decision** (`elevate-infra.ps1 -SkipPostGIS`);
  tenant hosts entries applied (`site1.net1.localhost`, `alpha.localhost`, `beta.localhost`).
- Docs revised: 07 Search row (PostGIS = approved, unused), 10 Local development
  topologies, README dockerless pointer, this log.
- Status: ✅ Done. Runbook: `D:\tools\alumnicommons\README.md`.

### W06 — Real tenant domains + reseed (TECNAA/ATEB) (2026-08-07)

- **Domain plan (confirmed with user)**: TECNAA = TECN Alumni Association →
  `myn.tecnaa.org` (member area, network root site) + `new.tecnaa.org` (public);
  ATEB = Association of Textile Engineers, Bangladesh → `myn.atebd.com` (root) +
  `new.atebd.com` (public). "n is for new" — legacy sites live elsewhere.
  AlumniCommons gets its own platform domain (platform admin + landing only);
  local fallback `localhost` → site 31.
- **Session model constraint** (for the auth build): one platform-global
  account/session; logging in on `myn.tecnaa.org` must carry to `new.tecnaa.org`
  by scoping the session cookie to the network's registrable domain. No sync
  jobs or cross-network replication — tenant resolution is one indexed
  `site_domain` lookup per request and scales to hundreds of networks.
- Fake demo networks/sites removed; `seed.sql` rewritten with the real structure
  (networks 1 TECNAA / 2 ATEB / 3 AlumniCommons; sites 11/12, 21/22, 31);
  `seed_local_domains.sql` maps the real hostnames. DB recreated, migrated
  (v11), reseeded; verified via the `:80` proxy and the live Cloudflare chain
  (`https://myn.atebd.com/api/v1/info` → ATEB Member Area).
- Web fixes: `/api/v1/*` proxied by a Host-preserving route handler
  (`apps/web/src/app/api/v1/[[...path]]/route.ts`; undici `fetch` overrides Host,
  so `node:http` is used); `next.config` rewrite removed; `allowedDevOrigins`
  covers the real domains (dev origin protection was 403-ing chunks + HMR
  through the tunnel); `/members` → `/directory` and `/settings` →
  `/settings/profile` index redirects; api-client server base URL from env.
- Caddy: `auto_https disable_redirects` so `:80` belongs solely to the web
  listener.
- Tooling: detached-spawn launchers (`_lib.ps1`, `start-infra.ps1`,
  `start-app.ps1`) so processes survive the invoking shell.
- Status: ✅ Done.

### W07 — Passwordless login (email OTP) + platform domain (2026-08-07)

- Platform domain confirmed: `new.alumnicommons.com` → site 31 (landing + admin);
  registered in `site_domain` (primary; `localhost` demoted to non-primary
  fallback), `allowedDevOrigins`, and the seeds.
- New `internal/authn` service: email OTP via `auth_challenge` (6-digit, 10-min
  TTL, 5 attempts, single active challenge per identity, constant-time hash
  compare) issuing opaque-token `auth_session` rows (SHA-256 hash at rest).
  Scope rules: operator network (slug `alumnicommons`) + platform role →
  platform session; otherwise a network session requires active membership.
  Identity rows auto-provision from `account.email` and are marked verified on
  first successful OTP.
- Browser transport: `ac_session` HttpOnly cookie scoped to the network's
  registrable domain (`.tecnaa.org` covers `myn.` + `new.`) — one sign-in per
  network, no sync. `authz.OptionalBearer` accepts the cookie as a fallback for
  the Authorization header. Endpoints: `POST /api/v1/auth/otp/request`,
  `POST /api/v1/auth/otp/verify`, `POST /api/v1/auth/logout`,
  `GET /api/v1/auth/session`.
- Dev OTP delivery: `AUTH_OTP_DEV_ECHO=true` (`.env`, local only) returns the
  code in the response until an email provider is configured.
- Web: `/login` page (two-step email → code, tenant-aware, dev-code hint);
  admin gate links to it; api-client hooks `useAuthSession` / `useRequestOtp` /
  `useVerifyOtp` / `useLogout`; `ApiInfo` type corrected to the real contract.
- Proxy route handler: 204/304 responses no longer stream a body (logout 500→204).
- Verified end-to-end: TECNAA admin login on `myn.tecnaa.org` → session valid on
  `new.tecnaa.org` (shared), invalid on `myn.atebd.com` (fail-closed); platform
  admin login on `new.alumnicommons.com` → full platform capabilities; wrong
  code 401, unknown email 404, logout revokes. `go test ./...` + `tsc` clean.
- Status: ✅ Done.

### W08 — Schema consolidation + production-path cutover (2026-08-08)
- **Schema baseline**: migrations 00001–00011 replaced by one reviewed baseline
  (`00001_schema.sql`, 44 application tables, all forced RLS). Dropped dead
  structures (`refresh_token`, the unused 4-table workflow engine,
  `location`/`entity_location` — absorbed by the meta model as `field_type
  ='location'`); upgraded `entity_field_value` into the canonical typed meta
  store (one-value CHECK, ordinal, unique subject+field+ordinal); added
  `entity_term`, scoped `setting`, and `form_submission` as an entity subtype.
- **Unified RBAC**: `platform_role*` merged into `role`/`role_permission`/
  `role_assignment` (`scope_type='platform'`, membership-less assignments);
  access levels guest (anonymous) → user (active membership) → moderator /
  administrator (seeded roles incl. per-Network `moderator` + `cms.moderate`).
  authn/authz rewired; platform admin login verified end-to-end.
- **Backend cutover to real paths**: identity/content/workflows services now
  execute only generated sqlc queries (dead generated queries deleted);
  fabricated DTO data removed; `POST /forms/submissions` persists real rows
  (member-level gate); `CreatePost` records the author and emits
  `post.upserted` in-transaction; the outbox worker dispatches to the new
  search projection (`search_document` upsert verified end-to-end).
- **API hardening**: `/users` + `/members` require authentication; stable
  error codes replace raw `err.Error()` leaks; `/pages` endpoint removed;
  anonymous post lists return published content only.
- **Member profile API**: `GET/PUT /api/v1/me/profile` (person facts +
  Network projection with visibility enforcement) and
  `GET /api/v1/members/{slug}`; `display_name`/`headline` stay on their
  relational authorities; member edits write `audit_log` rows.
- **Frontend cutover**: prototype home/CMS/simulator deleted (`components/
  proto`, `imports/`, dead `Header`/`TenantSwitcher`); real home page;
  admin dashboard bound to dashboard/audit/database APIs; profile builder
  bound to draft/preview/publish; member profile + settings bound to the
  member API. api-client: `ApiError` preserves status/code, 204 handled,
  mutation invalidation can no longer be overridden by callers.
- Verified: migrate+seed clean rebuild, `go test`/`vet`, sqlc/ogen/openapi-ts
  regeneration diff-clean, web lint/tsc/production build, and live API smoke
  (OTP login, capability-gated writes, outbox → projection, member profile
  round-trip with privacy-rule rejection).
- Status: ✅ Done.

### W09 — Database-derived Site surfaces + any-Site Platform login (2026-08-09)

- **Site surface authority (implemented):** `network.primary_site_id` is the
  sole member-product selector. The selected active Site renders the member
  product; all other Sites render public websites. Hostnames only resolve a
  Site and no longer imply its behavior.
- **Platform operations (implemented):** Platform dashboard aggregation,
  paged Network/Site reads, primary-Site mutation with transactional audit,
  and the corresponding role-aware admin workspaces are live.
- **Platform login (verified):** account 101 now has the single canonical
  identity `skriaz@live.com`. Its explicit Platform Administrator assignment
  issues a Platform-scoped session from any active Site; the replaced
  `admin@alumnicommons.test` identity is removed during reseed.
- **Evidence (verified):** migration and reseed succeeded; concurrent
  primary-Site integration coverage passed; OTP request, verification,
  authenticated session, and logout passed from `new.tecnaa.org` and
  `myn.atebd.com`; runtime-role query plans completed in 0.18–1.03 ms on the
  seeded dataset; desktop and 390px browser states were captured through
  SmartOfficeChrome on `Windows PC 190E`.
- Status: ✅ Implemented and verified.
