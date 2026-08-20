---
type: Repository Reference
title: AlumniCommons Repository Structure
status: implemented
---

# Repository Structure

```text
web/                              Next.js web application
api/                              Node.js API workspace and application services
packages/api-client/              Shared generated OpenAPI client surface
packages/design-tokens/           Shared design tokens
packages/ui/                      Shared UI primitives
services/api/cmd/api/             HTTP process
services/api/cmd/migrate/         Migration runner
services/api/db/migrations/       Executable schema authority
services/api/db/queries/          sqlc query authority
services/api/db/seeds/            Development seed data
services/api/internal/core/       Reusable durable primitives
services/api/internal/modules/    Product module implementations as they are added
api/openapi/                      Authoritative shared web/mobile HTTP contract
infrastructure/                   Local and deployment infrastructure
tools/                            Repository task launcher
docs/                             Current product and engineering knowledge
```

The future application client is a target and does not yet have an `/app` package.

## Dependency direction

Core packages own tenancy, authentication, users, fields, posts, taxonomy, assets, settings, notification channels, notifications, packages, administration, and database operations. Modules may compose these packages but do not redefine their types, repositories, tables, or routes.

The generic module foundation keeps catalog, manifest validation, dependency resolution, lifecycle service, and request gating in the reusable package host under `internal/core/packages`. Concrete backend modules belong only under `services/api/internal/modules/<module>/`. Each module exposes a small registration entry point and separates routes, service, repository, validation, types, and tests where those responsibilities apply; registration does not become an implementation catch-all.

The catalog is an immutable code-level registration set compiled into the API binary. The repository must not contain runtime package scanning, remote installers, uploaded executables, generated per-tenant module code, or compatibility adapters.

Profile is a future core capability under `services/api/internal/core/profile/`, with focused routes, service, repository, validation, types, and tests as applicable. It composes the existing field engine and `user_data` authority but has no package manifest or activation lifecycle. Forms remains a future focused module under `services/api/internal/modules/forms/` and shares the core field engine.

## Generated authorities

| Artifact | Source |
|---|---|
| PostgreSQL schema | `services/api/db/migrations/00001_schema.sql` |
| sqlc Go code | migrations plus `services/api/db/queries` |
| API contracts and client types | `api/openapi/openapi.yaml` |

Replaced generated files, old namespaces, browser-only API types, worker/outbox packages, legacy profile APIs, and compatibility adapters must not remain in the repository.
