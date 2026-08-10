---
type: Operational Playbook
title: AlumniCommons Deployment and Operations
description: Target production topology, release process, backups, observability, security operations, recovery, and scaling triggers.
tags: [operations, deployment, observability, backup, disaster-recovery]
status: draft
---

# Deployment & Operations

## Runtime ports and entrypoint

AlumniCommons exposes one public Caddy entrypoint. Platform admin, Network admin,
Site admin, member, and public website page routes reach the internal Next.js
listener; `/api/*` reaches Go directly without passing through Next.js.

| Environment key | Default | Responsibility |
|---|---:|---|
| `WEB_HOST` | `127.0.0.1` | Internal Next.js bind address |
| `WEB_PORT` | `3000` | Internal Next.js listener |
| `API_HOST` | `127.0.0.1` | Development API bind address |
| `API_PORT` | `8080` | Internal Go API listener |
| `DB_ADMIN_USER` | `alumnicommons_bootstrap` | Schema owner used only for initialization and migrations |
| `DB_USER` | `alumnicommons` | Non-superuser API/worker login; member of `app_runtime` |
| `DATABASE_URL` | required | Runtime connection URL; never contains bootstrap credentials |
| `MIGRATION_DATABASE_URL` | required for migration jobs | Separate bootstrap connection URL |
| `WEB_UPSTREAM` | `127.0.0.1:3000` | Native Caddy web target; Compose supplies its container-specific value |
| `API_UPSTREAM` | `127.0.0.1:8080` | Native Caddy API target; Compose supplies its container-specific value |
| `PROXY_ADDRESS` | `:80` | Native Caddy browser entrypoint for every tenant Host |
| `PROXY_PORT` | `80` | Proxy health and browser entrypoint |
| `PLATFORM_RESOURCE_PROFILE` | `auto` | `auto`, `constrained`, or `balanced`; controls Go build concurrency, Next.js bundler, and web memory ceiling |

Copy `.env.example` to `.env`, replace every placeholder secret, install
dependencies, then run `npm start` for production behavior or `npm run dev` for
Turbopack and Fast Refresh. Both commands use the same `platform` launcher,
which is the only local stack startup authority and installs the equivalent
user-level shortcut. Browser clients always use the Caddy origin so cookies,
capability context, previews, and API calls remain same-origin. The API accepts a
cross-origin request only when its origin hostname is an active `site_domain`;
there is no environment-managed origin allowlist.

## Local stack commands

| Command | Behavior |
|---|---|
| `npm start` / `platform` | Start or verify the fingerprinted production stack with `next start` |
| `npm run dev` / `platform dev` | Start or verify the development stack with Turbopack and Fast Refresh |
| `platform status` | Report every dependency and launcher-owned process |
| `platform logs` | Print the user-local log directory and service log paths |
| `platform stop` | Stop only launcher-owned processes; external database/cache services remain untouched |
| `platform doctor` | Validate prerequisites and installed native tools |

Runtime state, logs, generated executables, and shims live under the current
user's local application-data directory and are never written to the repository.
API and worker builds are fingerprinted, stable-path binaries. Production web
builds are also fingerprinted, so unchanged startup invokes neither the Go nor
Next.js compiler. Test-only Go edits do not invalidate production binaries. The
constrained profile uses one Go build job and refuses a required Go compile when
less than 1280 MB is free, returning an actionable diagnosis rather than pushing
Windows into sustained paging. The launcher tracks the actual Next.js server PID
and switches it cleanly when moving between `start` and `dev`.
Before `platform dev` reports readiness, it derives static page routes from the
App Router source tree and prepares them sequentially; no duplicate route list
is maintained in launcher configuration.

`auto` selects `constrained` on hosts with at most 10 GiB RAM or four logical
CPUs. That profile caps Next.js at 1024 MB and uses Turbopack for incremental,
filesystem-cached development. `balanced` uses Turbopack, up to four Go build
jobs, and a 1536 MB web heap. Resource-profile settings are defined once
in `tools/resource-profile.mjs` and shared by the launcher and direct web scripts.

## Local development topologies

The launcher selects one topology. Docker Compose is used when Docker is
available; otherwise the verified Windows native tools are used. Users do not
invoke either topology directly.

### Compose (canonical)

Provisions PostgreSQL (`postgis/postgis:18-3.6`), Valkey, MinIO, Centrifugo,
and Caddy. Upstreams use `host.docker.internal` inside containers.

### Dockerless Windows host (implemented)

The same components run as native Windows processes. Substitutes are used only
where the canonical component has no Windows build:

| Compose component | Dockerless substitute | Verified version |
|---|---|---|
| `postgis/postgis:18-3.6` | Native PostgreSQL 18 (PostGIS optional; the app database needs only `pg_trgm`) | 18.4 |
| `valkey/valkey:7.2` | Memurai Developer (Valkey has no Windows build; Redis protocol) | 4.1.2 |
| `minio/minio` | MinIO server binary | RELEASE.2025-09-07 |
| `centrifugo/centrifugo:v5` | Centrifugo binary | 5.4.9 |
| `caddy:2-alpine` (optional) | Caddy binary binding `PROXY_PORT` on the host, `local_certs` CA | 2.11.4 |
| `andyshinn/dnsmasq` | Hosts-file entries for the tenant `*.localhost` domains | n/a |

- Upstreams and listeners are loopback addresses in `.env`.
- Tenant domains: real hostnames (`myn.tecnaa.org`, `new.tecnaa.org`,
  `myn.atebd.com`, `new.atebd.com`) resolve publicly through Cloudflare and reach
  the Caddy listener via a `cloudflared` tunnel; `localhost` maps to the platform
  landing site for local browsing. Tenant identity always comes from the
  verified request Host and path (one indexed longest-prefix `site_domain` lookup per request — no
  sync jobs, scales to hundreds of networks).
- Caddy preserves the Host and routes `/api/*` straight to Go. Next.js accepts
  the real tenant origins during development through `allowedDevOrigins`.
- Loopback `trust` authentication is a dev-machine-only convenience; `.env`
  still carries real passwords so connection strings match non-local
  environments.
- Goose only splits `$$`-quoted PL/pgSQL inside explicit
  `-- +goose StatementBegin` / `-- +goose StatementEnd` markers; every migration
  keeps those markers around function bodies.

## Production Topology

```
Internet
  → Nginx (aaPanel, TLS)
      → Next.js web (public + member + admin)
      → Go Fiber API
      → Centrifugo WebSocket endpoint

Go API / Workers
  → PostgreSQL
  → Valkey
  → MinIO
  → durable PostgreSQL outbox worker
  → Gorush
  → External providers (email, SMS, payment, AI)

WebRTC clients
  → Centrifugo signaling
  → Coturn STUN/TURN
```

## Host Strategy

### Stage 1: Single Host (Initial)

One well-sized Ubuntu server:
- Native PostgreSQL
- Native Valkey
- systemd/Supervisor for API, worker, Next.js
- Docker Compose for MinIO, Centrifugo, Coturn, Gorush
- Nginx reverse proxy + TLS
- Off-host backups

### Stage 2: Separation (When Needed)

- PgBouncer for connection pooling
- Multiple API + queue-specific worker instances
- Measured time partitions
- CDN for public assets

### Stage 3: Read Scaling

- PostgreSQL read replica
- Report/export reads on replica (lag acceptable)
- Separate object-storage host
- Dedicated observability host if needed

### Stage 4: Reporting Isolation

- Reporting PostgreSQL or warehouse (async-fed)
- Optional external search service
- Isolate large tenants only after measurement

### Stage 5: Sharding (Last Resort)

- Tenant routing to multiple database clusters
- Central reporting receives aggregate streams from all clusters

**Note**: Number of networks/sites is NOT a sharding trigger. Base decisions on rows, write rate, query latency, storage, and tenant concentration.

## Release Process

1. **CI runs**: lint, type checks, unit, integration, RLS, migration tests
2. **Build**: Go binaries, Next.js standalone, mobile artifacts
3. **Pre-deploy**: Backup + verify migration readiness
4. **Drain writes**: Enter the bounded maintenance state for a clean contract cutover
5. **Migrate**: Run forward migrations with `MIGRATION_DATABASE_URL`
6. **Deploy and restart**: Start the matching API, worker, and web contracts and pass health checks

## Database Role Boundary

- The bootstrap login owns the database, schema objects, migrations, definer-owned routing views, and default privileges. API and worker processes never receive this credential.
- The runtime login is a non-superuser member of the generic `app_runtime` role with no `BYPASSRLS`, database ownership, schema ownership, role creation, or database creation.
- All 45 application tables use enabled and forced RLS. A runtime connection with no trusted context must read zero tenant rows.
- Address resolution reads only the definer-owned `active_site_domain_resolution` view. The outbox worker can discover only active Network ids through `active_network_dispatch_scope`; tenant data is read later inside a Network-scoped transaction.
- `CENTRAL_AUTH_ORIGIN` is the one central `/login` authority. Custom domains redirect there and return through a 60-second, single-use, hostname-bound SSO ticket; each destination receives a host-only HttpOnly session cookie.
- `/admin/database` is Platform-only. The table browser is bounded to 500 rows, and SQL execution is capability-gated, audited by statement hash, limited to 100 KiB, and constrained by statement/lock timeouts.
- Local development may keep the bootstrap password disabled and run migrations through the PostgreSQL container socket. Production must use a separate secret and a short-lived migration job.
7. **Smoke test**: Verify critical paths
8. **Monitor**: Error rate, latency, queue depth, database health
9. **Rollback**: Use corrective forward migration (never unsafe auto-rollback after data changes)

## Backups

| Data | Strategy |
|------|----------|
| PostgreSQL | pgBackRest full + differential + WAL archiving |
| PITR | Point-in-time recovery tested regularly |
| File storage | MinIO versioning + off-host replication |
| Config | Version-controlled + encrypted secret backups |
| Restoration | Scheduled restoration tests (not just backup-success checks) |

## Observability

### Every Request/Job Includes

- Request ID
- Correlation ID
- Causation ID (if event-driven)
- Network ID
- Site ID (when present)
- User/Actor ID (when safe)
- Command/Job/Action key

### Monitor

| Area | Metrics |
|------|---------|
| API | Latency, status codes, error rate |
| PostgreSQL | Connections, locks, replication lag, slow queries |
| Valkey | Memory, evictions, hit rate |
| PostgreSQL outbox | Pending/failed age, retries, stale locks, exhausted handlers |
| Centrifugo | Connections, publications |
| MinIO | Capacity, failures |
| Push/Email | Provider failure rates |
| AI | Action volume, tokens, cost, approvals, failures |
| System | Disk, CPU, memory, certificate expiry |

## Health Checks

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Basic liveness |
| `GET /ready` | Readiness (database now; Valkey check when workers are enabled) |
| `GET /metrics` | Prometheus metrics |

## Security Operations

- Regular dependency scans (Trivy, govulncheck)
- RLS cross-tenant tests in CI
- Secret rotation schedule
- Access review (admin permissions audit)
- Penetration testing before major releases
- Certificate monitoring + auto-renewal

## Disaster Recovery

### RTO/RPO Targets

| Scenario | RTO | RPO |
|----------|-----|-----|
| Single service failure | 5 min | 0 |
| Database failover | 30 min | 5 min (WAL) |
| Full host loss | 2 hours | 1 hour |

### Recovery Steps

1. Provision new host (or use standby)
2. Restore latest pgBackRest backup + WAL replay
3. Restore MinIO from replication
4. Restore config + secrets
5. Deploy application code
6. Run migrations
7. Smoke test
8. Switch DNS/Traffic

## Scaling Triggers

| Metric | Threshold | Action |
|--------|-----------|--------|
| DB connections | >80% pool | Add PgBouncer |
| Query latency | p95 > 500ms | Add read replica |
| API latency | p95 > 200ms | Add API instances |
| Queue depth | Growing consistently | Add workers |
| Storage | >70% capacity | Add storage host |
| Memory | >80% | Scale up or out |

**Rule**: Never scale prematurely. Measure first, then scale the actual bottleneck.
