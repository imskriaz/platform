# AlumniCommons Platform

A multi-network platform where each network operates multiple sites. Users are global to the platform but gain access to specific sites based on membership and permissions. The product targets LinkedIn-class member capabilities plus WordPress-class administration and website publishing, implemented with original AlumniCommons branding and code.

## Architecture

```
Platform (AlumniCommons)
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
| DB | [Canonical DBML](docs/db.dbml) | Target relational model; reconcile through an ADR before migration work |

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
docs/db.dbml       # Target database schema
```

## Key Principles

1. **One database, shared schema** — RLS isolation by `network_id`
2. **Dynamic configuration** — All fields/features managed in admin
3. **WordPress-class admin and websites** — Familiar content, appearance, publishing, extensibility, and multisite workflows
4. **LinkedIn-class member area** — Root site of every network with professional identity, graph, feed, jobs, messaging, and organization capabilities
5. **No hardcoded features** — Events, jobs, courses are configured types
