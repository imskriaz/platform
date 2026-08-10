---
type: Repository Reference
title: AlumniCommons Repository Structure
status: implemented
---

# Repository Structure

```text
apps/web/                         Next.js web application
packages/api-client/              Shared generated OpenAPI client surface
packages/design-tokens/           Shared design tokens
packages/ui/                      Shared UI primitives
services/api/cmd/api/             HTTP process
services/api/cmd/migrate/         Migration runner
services/api/db/migrations/       Executable schema authority
services/api/db/queries/          sqlc query authority
services/api/db/seeds/            Development seed data
services/api/internal/core/       Reusable durable primitives
services/api/internal/modules/    Product modules as they are implemented
services/api/openapi/             Shared web/mobile HTTP contract
infrastructure/                   Local and deployment infrastructure
tools/                            Repository task launcher
docs/                             Current product and engineering knowledge
```

The mobile application is a target and does not yet have an `apps/mobile` package.

## Dependency direction

Core packages own tenancy, authentication, users, fields, posts, taxonomy, assets, settings, notification channels, notifications, packages, administration, and database operations. Modules may compose these packages but do not redefine their types, repositories, tables, or routes.

Profiles and forms will each live in a focused module directory with separate registration, routes, service, repository, validation, types, and tests where applicable. They share the core field engine.

## Generated authorities

| Artifact | Source |
|---|---|
| PostgreSQL schema | `services/api/db/migrations/00001_schema.sql` |
| sqlc Go code | migrations plus `services/api/db/queries` |
| API contracts and client types | `services/api/openapi/openapi.yaml` |

Replaced generated files, old namespaces, browser-only API types, worker/outbox packages, legacy profile APIs, and compatibility adapters must not remain in the repository.
