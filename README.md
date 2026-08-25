# AlumniCommons Platform

AlumniCommons is a multi-network, multi-site platform. A verified canonical Site URL resolves one Site and its parent Network; PostgreSQL row-level security then isolates every scoped operation.

The current foundation is intentionally compact. Its 50 application tables are owned only by executable migrations, one versioned API is shared by web and future mobile clients, and there is no compatibility layer for the retired prototype model.

## Current architecture

- `users` is the global identity authority; `user_data` holds Network membership and typed user-owned field values.
- The compiled core role registry defines roles, capability groups, capability keys, actions, supported scopes, and defaults; `roles` and `role_capabilities` store only sparse scoped overrides.
- `field_groups`, `fields`, and `field_meta` define every reusable structured-input schema.
- `post`, `post_meta`, `page_block`, terms, settings, and code rules supply publishing and derived navigation.
- `packages` registers exactly three package types: `module`, `theme`, and `language`.
- `otp`, `channels`, `notifications`, and their metadata tables are generic core authorities. `send_notification`, `wp_mail`, `wp_sms`, and `wp_whatsapp` enqueue through one encrypted, retry-safe delivery path; package transports extend the same channel registry.
- Web authentication uses host-only HttpOnly cookies. Navigation across unrelated Site domains uses participating Site `/login` routes and a PKCE-bound, target-scoped, single-use `otp` handoff that creates a fresh destination session without exposing the Platform URL. Mobile clients use the same opaque session authority through a Bearer token. Only hashes are persisted, and sessions are independently revocable.

Profile and Forms are modules that consume the shared core field engine. Profile owns Profile-specific administration and presentation; reusable Fields remain core, future Profile answers will use `user_data`, and non-profile Forms submissions save typed answers in `form_data`.

## Developer map

The repository has one shared runtime and one set of contracts for browser and future mobile clients.

| Area | Location | Responsibility |
|---|---|---|
| Browser frontend | `web/` | Next.js routes, server/client components, generated API hooks, admin UI, and public Site composition |
| API host | `api/src/` | HTTP handlers, authentication, tenancy, authorization, validation, services, repositories, and startup registration |
| Core capabilities | `api/src/core/` | Users, Sites, Networks, roles, fields, posts, taxonomy, settings, assets, packages, hooks, and other reusable authorities |
| Product modules | `api/src/modules/` | Product capabilities such as Profile, Forms, and Memberships; each module owns its routes, service, persistence adapter, validation, types, tests, and one registration entry point |
| Shared API contract | `api/openapi/openapi.yaml` | Versioned HTTP authority consumed by web and mobile; generated client output lives in `packages/api-client/` |
| Field | `packages/field/` | Shared field definitions, groups, conditions, normalization, access, redaction, validation, and value handling |
| Shared UI and form runtime | `packages/ui/` | Admin/public primitives, form adapters, schema rendering, field controls, states, the versioned Site Theme slot contract, and WordPress-shaped menu/widget/shortcode registrars |
| Default frontend Theme | `packages/theme-alumnicommons/` | Complete public and member layouts, generated design tokens, CSS, navigation, content templates, auth frame, components, and public form presentation |
| Database authority | `api/db/migrations/` | Executable PostgreSQL schema, constraints, indexes, forced RLS policies, and migration history |
| Seed authority | `api/db/seeds/` | Deterministic development data only; never production configuration or secrets |
| Operations | `tools/`, `infrastructure/` | Local launcher, health checks, migration helpers, PostgreSQL and deployment configuration |
| Knowledge and contracts | `docs/`, `AGENTS.md`, `PROJECT_LOG.md` | Product boundaries, repository rules, UI acceptance, completion gates, and cross-session coordination |

### Core, modules, and Themes

Core owns durable facts and integrity. Modules compose Core contracts to implement product features. Themes own the complete ordinary frontend presentation: page structure, layout, responsive behavior, CSS, visual components, navigation frame, content templates, auth frame, and form rendering. Core and modules do not inject global CSS or create a second renderer; they provide typed data, commands, generated API hooks, and namespaced hooks/actions that the active Theme consumes through `@alumnicommons/ui/site-theme` slots.

The fixed admin design system is not theme-resolved. Public Themes are registered through `packages` with `package_type = 'theme'`, declare a `slotApiVersion`, and implement the shared `SiteThemeDefinition`. The host validates the manifest key, implementation key, slot API version, duplicate keys, and exactly one default Theme before serving traffic. A Theme package must be self-contained at the presentation boundary and may use the shared UI and field engine without copying their contracts.

### HTTP API map

`api/openapi/openapi.yaml` is authoritative; do not hand-maintain a second transport contract. API implementation is grouped by responsibility under `api/src/core/` and `api/src/modules/`, with route files delegating to validation, services, and repositories. The main resource families are:

- authentication and sessions (`/api/v1/auth/*`), including the cross-Site authorization-code handoff;
- Site, Network, Platform, tenancy, users, roles, settings, media/assets, posts, pages, taxonomy, notifications, and package lifecycle;
- Profile and shared field definitions under Core; and
- module-owned resources such as Forms under their module namespace.

Use generated types and clients from `@alumnicommons/api-client`. Browser-only session handoff endpoints are the only transport exceptions; there are no mobile-only resource duplicates or compatibility aliases. Structured API errors are safe for general users, while detailed diagnostics remain in protected server logs.

### Extension points

Server code uses the typed WordPress-style hook runtime in `api/src/core/extensions`: actions announce events and filters transform declared values. Core owns `core.*` hooks; a module registers only its package namespace (for example `forms.*`) during boot. Registries freeze before traffic, callbacks are ordered deterministically, and hooks never bypass authorization, tenancy, field validation, or persistence boundaries.

Frontend extension happens through generated API hooks, typed feature contracts, and the active Theme's public slots. A module may contribute to a declared slot or use a namespaced filter, but it cannot replace the Theme registry, own global styling, or introduce a private field/form engine.

## Technology

- Node.js, TypeScript, `pg`, PostgreSQL, and the repository migration runner with forced RLS
- Next.js App Router, React, TypeScript, Tailwind CSS, pnpm, and Turbo
- OpenAPI 3.1 as the web/mobile HTTP authority
- Structured request identifiers and bounded server-side error logging

The runtime is Node.js-only: `npm run dev` and `npm start` start one Next.js process plus PostgreSQL. All 88 authoritative OpenAPI operations are served from the root `/api` workspace.

## Quick start

```powershell
git clone https://github.com/imskriaz/platform.git
Set-Location platform
Copy-Item .env.example .env
corepack enable
corepack pnpm install --frozen-lockfile
node tools/platform.mjs doctor
```

Initialize a new development database as described in the [installation and transfer guide](docs/16-INSTALLATION.md), then start the stack:

```powershell
npm start
npm run dev
platform status
platform logs
platform stop
platform doctor
```

The repository launcher starts or reuses PostgreSQL, starts one Next.js Node.js process, and waits for `/ready`; no Go, Caddy, Valkey, or second API process is required. Local listeners bind to loopback and preserve the request Host for Site resolution.

Windows prerequisites, local domains, fresh database initialization, secure export/restore, and migration to another PC are documented in the [installation and transfer guide](docs/16-INSTALLATION.md). Database dumps and `.env` files contain private data or secrets and must never be committed.

## Repository

```text
web/                           Next.js web application
api/                           Node.js API workspace and application services
app/                           Reserved future application client workspace
packages/api-client/           Generated shared API types and client
packages/theme-alumnicommons/  Default Theme, layouts, and design tokens
packages/ui/                   Shared UI primitives
api/db/migrations/             Executable schema authority
api/db/seeds/                  Deterministic development seed
api/src/core/                  Reusable core packages
api/src/modules/               Product modules as they are added
api/openapi/                   Authoritative shared web/mobile HTTP contract
infrastructure/                PostgreSQL and deployment configuration
tools/                         Repository launcher and tests
docs/                          Current product and engineering knowledge
```

## Verification commands

Run the smallest affected package checks while developing, then the full completion gate before committing:

```powershell
corepack pnpm check-types
corepack pnpm lint
corepack pnpm --filter @alumnicommons/ui test
corepack pnpm --filter @alumnicommons/api test
corepack pnpm --filter web test
corepack pnpm build
corepack pnpm --filter web build
corepack pnpm --filter @alumnicommons/api smoke:runtime
```

For UI work, verify the rendered public and admin states in the local Chrome DevTools MCP at desktop and mobile viewports. Keep generated contracts, migrations, and design tokens drift-free before committing.

Start with the [documentation index](docs/index.md). Repository-wide implementation and completion rules live only in [AGENTS.md](AGENTS.md).

The WordPress-style hook, admin menu, widget, and shortcode compatibility inventory is maintained in [docs/18-WORDPRESS_EXTENSION_INVENTORY.md](docs/18-WORDPRESS_EXTENSION_INVENTORY.md). Treat its function names and argument/return tables as the developer-facing target contract; the typed registries and OpenAPI remain the executable authorities.
