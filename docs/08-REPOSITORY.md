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
packages/theme-alumnicommons/     Default Theme, layouts, and design tokens
packages/field/                   Runtime-neutral field definitions, validation, and conditions
packages/ui/                      Shared UI primitives
api/scripts/migrate.mjs            Migration runner
api/db/migrations/                Executable schema authority
api/db/seeds/                     Development seed data
api/src/core/                     Reusable durable primitives
api/src/modules/                  Product module implementations as they are added
api/openapi/                      Authoritative shared web/mobile HTTP contract
infrastructure/                   Local and deployment infrastructure
tools/                            Repository task launcher
docs/                             Current product and engineering knowledge
```

The future application client is a target and does not yet have an `/app` package.

## Dependency direction

Core packages own tenancy, authentication, users, fields, posts, taxonomy, assets, settings, notification channels, notifications, packages, administration, and database operations. Modules may compose these packages but do not redefine their types, repositories, tables, or routes.

The generic module foundation keeps catalog, manifest validation, dependency resolution, lifecycle service, and request gating under `api/src/core/packages`. Concrete backend modules belong only under `api/src/modules/<module>/`. Each module exposes a small registration entry point and separates routes, service, repository, validation, types, and tests where those responsibilities apply; registration does not become an implementation catch-all.

`/packages/marketplace` is the standalone central Marketplace application while both products share this repository, and may later move unchanged into its own private repository. It owns public host `market.alumnicommons.com`, directory/search, publishers, review, downloads, artifacts, and Marketplace migrations. Its port `3010` is a localhost-only listener and is never part of the public URL. The distributable main app owns only `/packages/marketplace-client` and the installed-release loader. The loader accepts an exact approved central release, then verifies checksum, manifest, compatibility, dependencies, paths, and ownership before controlled startup. It never scans arbitrary directories, executes install scripts, loads per-tenant code, or treats scoped activation as installation.

Profile field-definition administration and Member Types are implemented under the registered `api/src/modules/profile/` package with focused services and repositories. Profile composes `@alumnicommons/field`, the reusable core field authorities, and revisioned Platform/Network routes; effective package state bounds its workspaces and API. Member Profile value routes remain future work and will use the global `user_data` field-value authority. Forms is a focused registered module under `api/src/modules/forms/` and shares the same core field engine. Membership plans, eligibility, subscription, and user-membership lifecycle behavior remain separated under `api/src/modules/memberships/`; Memberships uses core Users and Roles, permits Network activation only, and treats active Profile Types and Fields as optional eligibility inputs.

## Generated authorities

| Artifact | Source |
|---|---|
| PostgreSQL schema | `api/db/migrations/00001_schema.sql` |
| API contracts and client types | `api/openapi/openapi.yaml` |

Replaced generated files, old namespaces, browser-only API types, worker/outbox packages, legacy profile APIs, and compatibility adapters must not remain in the repository.
