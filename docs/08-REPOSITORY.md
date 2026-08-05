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
│       │   ├── worker/                # Asynq workers entrypoint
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
├── db.dbml                            # Database schema (DBML format)
├── manifest.json                      # Machine-readable package summary
├── go.work                            # Go workspace
├── go.work.sum                        # Go workspace checksum
├── package.json                       # Root package.json
├── pnpm-workspace.yaml                # pnpm workspace config
├── turbo.json                         # Turborepo config
└── README.md                          # Project README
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
| sqlc query code | sqlc | `services/api/db/generated/` |
| Go API types | oapi-codegen | `services/api/internal/...` |
| TypeScript API client | openapi-typescript | `packages/api-client/` |
| TanStack Query hooks | openapi-typescript | `packages/api-client/` |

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
go 1.23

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
- ✅ Design tokens package (`@platform/design-tokens`)
- ✅ Platform UI primitives (`@platform/ui`)
- ✅ API client package (`@platform/api-client`)
- ✅ Go API service skeleton
- ✅ Docker Compose for Centrifugo
- ✅ Figma Make prototype (LinkedIn clone UI)
- ✅ Database schema (DBML)

### Planned
- ⬜ Expo mobile app
- ⬜ Full Go API implementation
- ⬜ Database migrations
- ⬜ OpenAPI contract
- ⬜ Admin panel implementation
- ⬜ Member area implementation
