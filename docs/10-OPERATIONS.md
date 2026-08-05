---
type: Operational Playbook
title: AlumniCommons Deployment and Operations
description: Target production topology, release process, backups, observability, security operations, recovery, and scaling triggers.
tags: [operations, deployment, observability, backup, disaster-recovery]
status: draft
---

# Deployment & Operations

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
  → Asynq (via Valkey)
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
4. **Deploy code**: Schema-compatible application code in place
5. **Migrate**: Run forward migration
6. **Restart**: Roll services with health checks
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
| Asynq | Queue depth, retries, dead letters |
| Centrifugo | Connections, publications |
| MinIO | Capacity, failures |
| Push/Email | Provider failure rates |
| AI | Action volume, tokens, cost, approvals, failures |
| System | Disk, CPU, memory, certificate expiry |

## Health Checks

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Basic liveness |
| `GET /ready` | Readiness (DB, Valkey connected) |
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
