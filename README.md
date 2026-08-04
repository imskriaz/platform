# Nexus Platform

A multi-network platform where each network operates multiple sites. Users are global to the platform but gain access to specific sites based on membership and permissions. The member area is a LinkedIn-style professional networking experience.

## Architecture

```
Platform (Nexus)
├── Network A
│   ├── Member Area (root site - LinkedIn clone)
│   ├── Jobs Site
│   ├── Events Site
│   └── Courses Site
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

- **Backend**: Go, Fiber, PostgreSQL, sqlc, Asynq, Valkey
- **Frontend**: Next.js, Shadcn UI, Tailwind CSS, TanStack Query
- **Realtime**: Centrifugo, Coturn
- **Storage**: MinIO (S3-compatible)
- **Mobile**: Expo, Gluestack UI, NativeWind (planned)

## Documentation

All documentation is in [`docs/`](./docs/):

| # | Document | Purpose |
|---|----------|---------|
| 01 | [Platform Overview](docs/01-PLATFORM_OVERVIEW.md) | What Nexus is, hierarchy, user access model |
| 02 | [Architecture](docs/02-ARCHITECTURE.md) | Technical architecture, multi-tenancy, event flow |
| 03 | [Data Model](docs/03-DATA_MODEL.md) | Tables, relationships, dynamic content model |
| 04 | [Admin System](docs/04-ADMIN_SYSTEM.md) | 3-level WordPress-like admin (Platform/Network/Site) |
| 05 | [Member Area](docs/05-MEMBER_AREA.md) | LinkedIn clone root site specification |
| 06 | [Site Types](docs/06-SITE_TYPES.md) | Available site types and configuration |
| 07 | [Tech Stack](docs/07-TECH_STACK.md) | Complete technology choices |
| 08 | [Repository](docs/08-REPOSITORY.md) | Monorepo structure and conventions |
| 09 | [Roadmap](docs/09-ROADMAP.md) | Implementation phases and exit gates |
| 10 | [Operations](docs/10-OPERATIONS.md) | Deployment, scaling, backups |

## Quick Start

```bash
# Install dependencies
pnpm install

# Start web dev server
pnpm dev

# Start API (from services/api)
cd services/api && go run cmd/api/main.go
```

## Project Structure

```
apps/web/          # Next.js App Router (public + member + admin)
services/api/      # Go Fiber API + Asynq workers
packages/          # Shared UI, design tokens, API client
infrastructure/    # Docker Compose, Centrifugo config
docs/              # All project documentation
proto/             # Figma Make prototype (reference)
db.dbml            # Database schema
```

## Key Principles

1. **One database, shared schema** — RLS isolation by `network_id`
2. **Dynamic configuration** — All fields/features managed in admin
3. **WordPress-like admin** — 3 levels: Platform, Network, Site
4. **Member area = LinkedIn clone** — Root site of every network
5. **No hardcoded features** — Events, jobs, courses are configured types