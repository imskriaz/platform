---
type: Project Log
title: AlumniCommons Local Development Project Log
description: Records local environment bootstrap work, implementation decisions, verified development flows, known issues, and historical work items.
resource: ../
tags: [alumnicommons, project-log, local-development, operations]
status: draft
---

# AlumniCommons Platform — Project Log (Knowledge Base)

> Structured, append-only log of all work on the local dev environment.
>
> Software, package, service, database, and infrastructure namespace: **AlumniCommons**.
> The Phase 1 foundation completed the namespace migration consistently across
> Go, pnpm workspaces, environment variables, containers, and documentation.

Repo: `D:\platform`  •  Backing data root: `D:\tools\data`  •  Tooling: `D:\tools\alumnicommons\*.ps1`  (`D:\Tools\...` paths in older entries are historical Docker-era references)

---

## 0. Status (current)

- **Dockerless Windows stack (implemented 2026-08-06)**: repo at `D:\platform`; no Docker required.
- PostgreSQL **18.4** native (service `GAPPostgreSQL18`, data `D:\PostgreSQL\data`, loopback `trust` auth — dev machine only). Database `alumnicommons_platform`; migrations **00001–00011** applied; seeds applied (3 networks, 3 sites, 4 site_domain rows).
- Roles per the compose contract: `alumnicommons_bootstrap` (superuser, migrations only), `alumnicommons` (runtime login, member of `app_runtime`).
- Cache: **Memurai Developer 4.1.2** on :6379 (Valkey has no Windows build; legacy Redis 3.0.504 removed). Data dir `D:\tools\data\valkey`.
- MinIO (:9000 API, :9001 console), Centrifugo **5.4.9** (:8000), Caddy **2.11.4** (:8088, `local_certs`, multi-tenant `*.localhost`) run as host processes.
- Tenant DNS: hosts-file entries (`site1.net1.localhost`, `alpha.localhost`, `beta.localhost`) replace the dnsmasq container.
- PostGIS: **skipped by decision** — no application code uses it; the app database needs only `pg_trgm`. The elevated phase installs it add-only when re-run without `-SkipPostGIS`.
- Tooling: `D:\tools\alumnicommons\` (`start-infra.ps1`, `stop-infra.ps1`, `status-infra.ps1`, `elevate-infra.ps1`, `Caddyfile.local`, `README.md`).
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
| Web | `apps/web` • `pnpm dev` (`WEB_PORT=80`) |
| API dir | `services/api` • `go run ./cmd/api` |
| Cache | Memurai Developer on :6379 (Valkey substitute) |
| Object storage | MinIO on :9000 (console :9001) |
| Realtime | Centrifugo on :8000 (config `infrastructure/centrifugo/config.json` + env secrets) |
| Proxy | host Caddy on :8088 using `D:\tools\alumnicommons\Caddyfile.local` |
| DNS (dev) | hosts-file entries for tenant `*.localhost` domains |
| Sample hostnames | `site1.net1.localhost`(net1/site1), `alpha.localhost`(net2/site2), `beta.localhost`(net3/site3) |

Identifiers are BIGINT (seed: networks 1/2/3, sites 11/12/13); the UUID values
quoted in W04 belong to the historical Docker-era schema.

## 3. Known issues / TODO

- ✅ DB schema applied: migrations 00001–00004 (goose `Up` sections only; `Down` stripped) + `seed.sql` + `seed_local_domains.sql`. 3 networks, 3 sites, 22 entities, 7 app_users, 4 site_domain rows.
- ✅ `tenancy/middleware.go` rewritten: `resolveByDomain()` queries `site_domain`→`site`→`network` for real UUIDs; defaults to root net1/site1. Verified: `X-Tenant-Domain: site1.net1.localhost`→net1, `alpha.localhost`→net2, `beta.localhost`→net3.
- Identity/content service SQL is proto-quality: integer-string IDs + wrong cols vs UUID schema; guarded by `if pool==nil return []`. Data endpoints return empty/error until SQL fixed (separate task).
- `dbadmin` Create/Update/Delete are NO-OP stubs (only GetRecords + ExecuteSqlQuery work). Admin can still change `site_domain` via the existing admin Database page → `/api/v1/database/query` (real SQL runner) → middleware reads it live. Dedicated `/api/v1/domains` CRUD + Domains UI = follow-up.
- Port 53 held by ICS (SharedAccess) → `start-dns.cmd` stops+disables it, starts dnsmasq+caddy, sets adapter DNS 127.0.0.1; `stop-dns.cmd` reverts. `*.localhost` needs this one-time UAC (Windows does NOT resolve `*.localhost` natively — confirmed).

## 4. Decisions

- D1 dnsmasq (127.0.0.1 DNS) + Caddy :80 reverse proxy; web/api stay on host. Wildcard *.localhost, admin domain changes need no hosts-file edits.
- D2 Caddy routes /api/* → host:8080 directly (X-Tenant-Domain carries tenant; same-origin from browser = no CORS friction). Next /api rewrite bypassed.
- D3 Middleware returns real UUIDs from `site_domain` lookup; default → root net1/site1.
- D4 Dedicated `/api/v1/domains` CRUD endpoints (not the stubbed generic dbadmin CRUD) for the admin Domains page.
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
