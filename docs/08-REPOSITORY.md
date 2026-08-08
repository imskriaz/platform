---
type: Repository Reference
title: AlumniCommons Repository Structure
description: Defines monorepo organization, dependency direction, generated artifacts, scripts, and current implementation state.
resource: ../
tags: [repository, monorepo, conventions, generated-code]
status: active
stale_after: 2026-11-08
---

# Repository Structure

## Monorepo Layout

```
/
├── apps/
│   └── web/                            # Next.js App Router (public + member + admin)
│       ├── src/
│       │   ├── app/                    # Flat routes: /, /admin, /content, /directory,
│       │   │                           #   /login, /members/[slug], /settings/profile
│       │   │   ├── admin/              # Scoped admin (resolves from hostname + role)
│       │   │   ├── api/v1/[[...path]]/ # Host-preserving proxy route to the Go API
│       │   │   └── globals.css         # Tailwind v4 + design tokens
│       │   └── components/
│       │       └── admin-v2/           # Admin shell, workspaces, member experience
│       ├── package.json
│       ├── next.config.mjs
│       └── tsconfig.json
│
├── services/
│   └── api/                            # Go Fiber API + workers
│       ├── cmd/
│       │   ├── api/                    # HTTP process entrypoint
│       │   ├── worker/                 # Durable PostgreSQL outbox worker
│       │   ├── migrate/                # Goose migration runner (bootstrap URL only)
│       │   └── openapi-drift/          # OpenAPI Go-contract drift check
│       ├── internal/
│       │   ├── admin/                  # Scope-safe admin services (CMS, modules, audit)
│       │   ├── apicontract/            # Generated ogen OpenAPI 3.1 types
│       │   ├── authn/                  # Passwordless email OTP, sessions
│       │   ├── authz/                  # Principal, capabilities, middleware
│       │   ├── content/                # Posts and post events
│       │   ├── dbgen/                  # Generated sqlc query contracts
│       │   ├── domains/                # Platform site_domain administration
│       │   ├── identity/               # Networks, sites, accounts, memberships, spaces
│       │   ├── observability/          # OpenTelemetry wiring
│       │   ├── outbox/                 # Durable outbox worker + producer helper
│       │   ├── platformdb/             # Read-only platform database report
│       │   ├── profiles/               # Profile schema drafts, resolution, member values
│       │   ├── search/                 # search_document projection handlers
│       │   ├── tenancy/                # Hostname resolution, tenant transactions, CORS
│       │   └── workflows/              # Form submissions
│       ├── db/
│       │   ├── migrations/             # Goose SQL migrations (consolidated baseline)
│       │   ├── queries/                # sqlc SQL query contracts
│       │   └── seeds/                  # Idempotent seed data
│       └── openapi/
│           └── openapi.yaml            # OpenAPI 3.1 contract (ogen input)
│
├── packages/
│   ├── api-client/                     # TypeScript API client + generated OpenAPI types
│   ├── design-tokens/                  # Shared design tokens
│   └── ui/                             # Platform UI primitives (Shadcn-based)
│
├── infrastructure/
│   ├── compose/                        # Docker Compose stack
│   ├── centrifugo/                     # Centrifugo realtime config
│   ├── dns/                            # dnsmasq wildcard config
│   ├── postgres/init/                  # Runtime role bootstrap
│   └── proxy/                          # Caddy reverse proxy
│
├── docs/                               # Open Knowledge Format bundle
│   ├── index.md                        # Bundle index (progressive discovery)
│   ├── log.md                          # Bundle history
│   ├── PROJECT_LOG.md                  # Local development project history
│   └── 01-…16-*.md                     # Numbered concept documents
│
├── go.work                             # Go workspace
├── package.json                        # Root package.json (packageManager pin)
├── pnpm-workspace.yaml                 # pnpm workspace config
└── turbo.json                          # Turborepo config
```

`apps/mobile` (Expo) is a target, not an implemented package.

## Dependency Direction

```
domain ← application ← transport/adapters
```

- Domain modules depend on shared infrastructure interfaces only
- Domain modules never depend on Fiber, provider SDKs, or frontend packages
- Cross-module writes go through application commands
- Direct SQL joins acceptable for read models and reports (with correct RLS)

## Generated Code

Generated source has one authoritative input and a reproducible generation
command. Drift verification runs locally today (`go run ./cmd/openapi-drift`;
regeneration must produce no diff); wiring these checks into CI is a known
gap — no CI pipeline exists yet.

### Generated Artifacts

| Artifact | Tool | Input | Location |
|----------|------|-------|----------|
| sqlc query code | sqlc 1.31.1 | `db/migrations` + `db/queries` | `services/api/internal/dbgen/` |
| Go OpenAPI contract | ogen 1.20.3 | `openapi/openapi.yaml` | `services/api/internal/apicontract/` |
| TypeScript OpenAPI contract | openapi-typescript 7.13.0 | `openapi/openapi.yaml` | `packages/api-client/src/generated/` |

**Rule**: Never manually edit generated files. Regenerate via `go generate ./...`
(sqlc + ogen) and `pnpm --filter @alumnicommons/api-client generate:openapi`.

## Workspace Configuration

### pnpm-workspace.yaml

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

### go.work

```text
go 1.26.0

toolchain go1.26.5

use ./services/api
```

### turbo.json

Tasks run in dependency order across packages:
- `build` - Build all packages
- `dev` - Start dev servers
- `lint` - Run linters
- `check-types` - TypeScript type checking

## Current State

### Implemented
- ✅ Next.js web app with real home, directory, content, login, member, settings, and admin pages
- ✅ Design tokens package (`@alumnicommons/design-tokens`)
- ✅ Platform UI primitives (`@alumnicommons/ui`)
- ✅ API client package (`@alumnicommons/api-client`) with generated OpenAPI types
- ✅ Fiber 3 Go API, durable outbox worker with search-projection handler, sqlc-generated queries, OpenTelemetry tracing
- ✅ PostgreSQL 18, Valkey, MinIO, Centrifugo, DNS, and proxy services
- ✅ Consolidated baseline migration with forced RLS on all application tables
- ✅ Passwordless email OTP authentication and scoped capability authorization

### Planned
- ⬜ Expo mobile app
- ⬜ CI pipeline (lint, type checks, Go tests, migration smoke, drift verification)
- ⬜ Complete WordPress-class admin workflow parity
- ⬜ Complete LinkedIn-class member workflow parity
