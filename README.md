---
type: Repository Guide
title: AlumniCommons Repository Guide
description: Introduces the AlumniCommons platform, architecture, technology stack, documentation, local startup workflow, repository layout, and core principles.
resource: ../
tags: [alumnicommons, repository, getting-started, documentation]
status: draft
---

# AlumniCommons Platform

A multi-network platform where each network operates multiple sites. Users are global to the platform but gain access to specific sites based on membership and permissions. The product targets LinkedIn-class member capabilities plus WordPress-class administration and website publishing, implemented with original AlumniCommons branding and code.

## Architecture

```
Platform (AlumniCommons)
├── Network A
│   ├── Member Area (root site - LinkedIn clone)
│   ├── One Site (Features basis modules activation)
│   ├── Anohter Site
│   └── Another Site
├── Network B
│   ├── Member Area (root site)
│   └── Community Site
└── ...
```

- **Platform** → manages all networks
- **Network** → tenant with multiple sites (RLS isolation)
- **Site** → branded portal (member area, jobs, events, etc.)
- **User** → global account, access per site

## Tech Stack

- **Backend**: Go 1.26.5, Fiber 3.4, pgx 5.10, sqlc 1.31, PostgreSQL 18.4 with forced RLS, durable outbox, OpenTelemetry
- **Frontend**: Node 24.18 LTS, Next.js 16.3.0, React 19.2.8, TypeScript 7.0.2, ESLint 10.8, pnpm 11.20, Turbo 2.10
- **Realtime**: Centrifugo, Coturn
- **Storage**: MinIO (S3-compatible)
- **Mobile**: Expo, Gluestack UI, NativeWind (planned)

## Documentation

All canonical documentation is an [Open Knowledge Format v0.2 bundle](docs/index.md) in `docs/`. Each concept has typed YAML frontmatter; `index.md` supports progressive discovery and `log.md` records bundle history.

| # | Document | Purpose |
|---|----------|---------|
| 01 | [Platform Overview](docs/01-PLATFORM_OVERVIEW.md) | What AlumniCommons is, hierarchy, user access model |
| 02 | [Architecture](docs/02-ARCHITECTURE.md) | Technical architecture, multi-tenancy, event flow |
| 03 | [Data Model](docs/03-DATA_MODEL.md) | Tables, relationships, dynamic content model |
| 04 | [Admin System](docs/04-ADMIN_SYSTEM.md) | 3-level WordPress-like admin (Platform/Network/Site) |
| 05 | [Member Area](docs/05-MEMBER_AREA.md) | LinkedIn clone root site specification |
| 06 | [Product Parity & Flows](docs/06-PRODUCT_PARITY_AND_FLOWS.md) | Capability baseline and critical end-to-end flows |
| 07 | [Tech Stack](docs/07-TECH_STACK.md) | Complete technology choices |
| 08 | [Repository](docs/08-REPOSITORY.md) | Monorepo structure and conventions |
| 09 | [Roadmap](docs/09-ROADMAP.md) | Implementation phases and exit gates |
| 10 | [Operations](docs/10-OPERATIONS.md) | Deployment, scaling, backups |
| 11 | [UI/UX Audit](docs/11-UI_UX_AUDIT.md) | Current frontend gaps and design review |
| 12 | [Full Code Audit](docs/12-FULL_CODE_AUDIT.md) | Backend, database, security, frontend, and delivery gaps |
| 13 | [Completion Plan](docs/13-PROJECT_COMPLETION_PLAN.md) | Outcome-driven delivery plan and release gates |
| 14 | [Phase 1 Implementation & Parity](docs/14-PHASE1_IMPLEMENTATION_AND_PARITY.md) | Implemented, target, and verified Phase 1 evidence |
| 15 | [UI Experience Ruleset](docs/15-UI_EXPERIENCE_RULESET.md) | Compact, task-first, progressive-disclosure interface rules |
| 16 | [Clean Implementation Ruleset](docs/16-ENGINEERING_RULESET.md) | No compatibility paths, no junk, and evidence-backed clean implementation |

## Quick Start

```bash
# Configure local ports, database, and secrets
cp .env.example .env

# Install dependencies
pnpm install

# Start PostgreSQL 18 and the supporting local services
docker compose --env-file .env -f infrastructure/compose/docker-compose.yml up -d

# Apply forward migrations using the separate bootstrap URL
go -C services/api run ./cmd/migrate up

# Start the website and all admin routes (default http://localhost:80)
pnpm dev

# Start the internal API listener (default :8080)
go -C services/api run ./cmd/api

# In a second process, run the durable PostgreSQL outbox worker
go -C services/api run ./cmd/worker

# Optional: test the Caddy proxy on PROXY_PORT (default :8088)
docker compose --env-file .env -f infrastructure/compose/docker-compose.yml up -d proxy
```

`WEB_PORT=80` is the user-facing website and administration
entrypoint. A Host-preserving Next.js route handler
(`apps/web/src/app/api/v1/[[...path]]/route.ts`) proxies `/api/v1/*` to the
internal API listener, keeping the original Host so the API resolves the
tenant from the verified request hostname. Browser origins are accepted only
when their hostname is an active database-backed Site domain; there is no
separate static origin allowlist.

On Windows hosts without Docker, the same stack runs as native processes
(PostgreSQL 18, Memurai as the Valkey substitute, MinIO, Centrifugo, Caddy) —
see [Operations: Local development topologies](docs/10-OPERATIONS.md#local-development-topologies).

## Project Structure

```
apps/web/          # Next.js App Router (public + member + admin)
services/api/      # Go Fiber API + durable PostgreSQL outbox worker
packages/          # Shared UI, design tokens, API client
infrastructure/    # Docker Compose, Centrifugo config
docs/              # All project documentation
```

## Key Principles

1. **One database, shared schema** — RLS isolation by `network_id`
2. **Dynamic configuration** — All fields/features managed in admin
3. **WordPress-class admin and websites** — Familiar content, appearance, publishing, extensibility, and multisite workflows
4. **LinkedIn-class member area** — Root site of every network with professional identity, graph, feed, jobs, messaging, and organization capabilities
5. **No hardcoded features** — Events, jobs, courses are configured types
