---
type: Repository Reference
title: AlumniCommons Repository Structure
description: Defines monorepo organization, dependency direction, generated artifacts, scripts, and current implementation state.
resource: ../
tags: [repository, monorepo, conventions, generated-code]
status: draft
---

# Repository Structure

## Monorepo Layout

```
/
├── apps/
│   ├── web/                          # Next.js App Router
│   │   ├── src/
│   │   │   ├── app/                  # App Router pages
│   │   │   │   ├── (public)/         # Public site routes
│   │   │   │   ├── (member)/         # Member area (LinkedIn clone)
│   │   │   │   ├── (admin)/          # Admin panel (3 levels)
│   │   │   │   └── (auth)/           # Login, OTP, onboarding
│   │   │   ├── components/
│   │   │   │   ├── ui/               # Copied Shadcn primitives
│   │   │   │   └── features/         # Feature components
│   │   │   ├── lib/                  # Utilities, hooks, providers
│   │   │   └── styles/              # Global CSS, tokens
│   │   ├── package.json
│   │   ├── next.config.mjs
│   │   └── tsconfig.json
│   │
│   └── mobile/                       # Expo Router (future)
│       ├── app/
│       ├── src/
│       └── package.json
│
├── services/
│   └── api/                           # Go Fiber API + workers
│       ├── cmd/
│       │   ├── api/                   # HTTP process entrypoint
│       │   ├── worker/                # Durable PostgreSQL outbox worker
│       │   ├── scheduler/             # Recurring task enqueuer
│       │   └── migrate/               # Migration entrypoint
│       ├── internal/
│       │   ├── auth/                  # OTP, sessions, tokens
│       │   ├── tenancy/              # Network/site resolution, RLS
│       │   ├── identity/             # Users, identities, memberships
│       │   ├── spaces/               # Organizations, communities
│       │   ├── content/              # Posts, terms, assets
│       │   ├── schemaengine/        # Types, schemas, fields, values
│       │   ├── forms/                # Form definitions, submissions
│       │   ├── workflows/            # Workflow definitions, instances
│       │   ├── activity/            # Activity feed, notifications
│       │   ├── messaging/            # Threads, messages, realtime
│       │   ├── commerce/             # Offers, orders, payments
│       │   ├── credentials/          # Cards, tickets, certificates
│       │   ├── reporting/            # Metrics, dashboards
│       │   ├── ai/                   # AI actions, providers
│       │   ├── assets/               # File storage, MinIO
│       │   ├── search/               # FTS, search documents
│       │   ├── notifications/        # Push, email, in-app
│       │   ├── audit/                # Audit log
│       │   └── platform/             # Platform-level admin
│       ├── db/
│       │   ├── migrations/           # Goose SQL migrations
│       │   ├── queries/              # sqlc SQL queries
│       │   ├── generated/            # sqlc generated Go code
│       │   └── seeds/                # Seed data
│       └── openapi/
│           └── openapi.yaml          # API contract
│
├── packages/
│   ├── api-client/                   # Generated TypeScript API client
│   ├── design-tokens/                # Shared design tokens (web + mobile)
│   ├── ui/                           # Platform UI wrappers (Shadcn-based)
│   ├── validation/                   # Zod schemas (future)
│   └── config/                       # ESLint, Tailwind, TS presets (future)
│
├── infrastructure/
│   ├── compose/                      # Docker Compose configs
│   ├── centrifugo/                   # Centrifugo config
│   ├── nginx/                        # Nginx configs (future)
│   └── scripts/                      # Deploy/backup scripts (future)
│
├── docs/                             # All project documentation
│   ├── README.md                     # Repository guide and documentation map
│   ├── PROJECT_LOG.md                # Local development project history
│   ├── 01-PLATFORM_OVERVIEW.md
│   ├── 02-ARCHITECTURE.md
│   ├── 03-DATA_MODEL.md
│   ├── 04-ADMIN_SYSTEM.md
│   ├── 05-MEMBER_AREA.md
│   ├── 06-SITE_TYPES.md
│   ├── 07-TECH_STACK.md
│   ├── 08-REPOSITORY.md
│   ├── 09-ROADMAP.md
│   └── 10-OPERATIONS.md
│
├── proto/                             # Figma Make prototype (reference)
│
├── go.work                            # Go workspace
├── go.work.sum                        # Go workspace checksum
├── package.json                       # Root package.json
├── pnpm-workspace.yaml                # pnpm workspace config
└── turbo.json                         # Turborepo config
```

## Dependency Direction

```
domain ← application ← transport/adapters
```

- Domain modules depend on shared infrastructure interfaces only
- Domain modules never depend on Fiber, provider SDKs, or frontend packages
- Cross-module writes go through application commands
- Direct SQL joins acceptable for read models and reports (with correct RLS)

## Generated Code

Generated folders are committed when needed by deployment/tooling policy.
CI verifies regeneration produces no diff.

### Generated Artifacts

| Artifact | Tool | Location |
|----------|------|----------|
| sqlc query code | sqlc 1.31.1 | `services/api/internal/dbgen/` |
| TypeScript OpenAPI contract | openapi-typescript 7.13.0 | `packages/api-client/src/generated/` |

**Rule**: Never manually edit generated files.

## Workspace Configuration

### pnpm-workspace.yaml

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
  - 'services/*'
```

### go.work

```text
go 1.26.0

toolchain go1.26.5

use (
    ./services/api
)
```

### turbo.json

Tasks run in dependency order across packages:
- `build` - Build all packages
- `dev` - Start dev servers
- `lint` - Run linters
- `test` - Run tests
- `check-types` - TypeScript type checking

## Current State

### Implemented
- ✅ Next.js web app skeleton with App Router
- ✅ Design tokens package (`@alumnicommons/design-tokens`)
- ✅ Platform UI primitives (`@alumnicommons/ui`)
- ✅ API client package (`@alumnicommons/api-client`)
- ✅ Fiber 3 Go API, durable outbox worker, sqlc generation, and OpenTelemetry tracing
- ✅ PostgreSQL 18, Valkey, MinIO, Centrifugo, DNS, and proxy Compose services
- ✅ Figma Make prototype (LinkedIn clone UI)
- ✅ Forward PostgreSQL migrations with forced RLS and generated sqlc contracts
- ✅ OpenAPI 3.1 contract and generated TypeScript types

### Planned
- ⬜ Expo mobile app
- ⬜ Complete Phase 1 Go API surface and integration coverage
- ⬜ Complete WordPress-class admin workflow parity
- ⬜ Complete LinkedIn-class member workflow parity
