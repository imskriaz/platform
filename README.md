# AlumniCommons Platform

AlumniCommons is a multi-network, multi-site platform. A verified canonical Site URL resolves one Site and its parent Network; PostgreSQL row-level security then isolates every scoped operation.

The current foundation is intentionally compact. It has one 32-table baseline, one versioned API shared by web and future mobile clients, and no compatibility layer for the retired prototype model.

## Current architecture

- `users` is the global identity authority; `user_data` holds Network membership and typed user-owned field values.
- The compiled core role registry defines roles, capability groups, capability keys, actions, supported scopes, and defaults; `roles` and `role_capabilities` store only sparse scoped overrides.
- `field_groups`, `fields`, and `field_meta` define every reusable structured-input schema.
- `post`, `post_meta`, `page_block`, terms, settings, and code rules supply publishing and derived navigation.
- `packages` registers exactly three package types: `module`, `theme`, and `language`.
- `otp`, `channels`, `notifications`, and their metadata tables are generic core authorities. Delivery APIs remain future module work.
- Web authentication uses host-only HttpOnly cookies. Navigation across unrelated Site domains uses participating Site `/login` routes and a PKCE-bound, target-scoped, single-use `otp` handoff that creates a fresh destination session without exposing the Platform URL. Mobile clients use the same opaque session authority through a Bearer token. Only hashes are persisted, and sessions are independently revocable.

Profile is a later core capability, not a module. Profile and the future Forms module will consume the shared field engine; Profile saves answers in `user_data`, while non-profile Forms submissions save typed answers in `form_data`.

## Technology

- Go, Fiber, pgx, Goose, sqlc, and PostgreSQL with forced RLS
- Next.js App Router, React, TypeScript, Tailwind CSS, pnpm, and Turbo
- OpenAPI 3.1 as the web/mobile HTTP authority
- Caddy as the production-mode local browser entrypoint during API migration
- OpenTelemetry in the API

The complete production-mode contract still runs through Go plus Next.js while API operations are ported. The implemented development foundation is already Node.js-only: `npm run dev` starts one Next.js process plus PostgreSQL, with no Go API, Caddy, or required Valkey process. The clean-cutover gates are documented in [Node.js-only monolith migration plan](docs/17-NODE_MONOLITH_RUNTIME.md).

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

For `npm run dev`, the repository launcher starts or reuses PostgreSQL, starts one Next.js Node.js process, and waits for `/ready`; it does not start Go, Caddy, or Valkey. `npm start` retains the production-mode Go, Next.js, and Caddy stack until every OpenAPI operation has passed the clean-cutover gates. Local listeners bind to loopback and preserve the request Host for Site resolution.

Windows prerequisites, local domains, fresh database initialization, secure export/restore, and migration to another PC are documented in the [installation and transfer guide](docs/16-INSTALLATION.md). Database dumps and `.env` files contain private data or secrets and must never be committed.

## Repository

```text
web/                           Next.js web application
api/                           Node.js API workspace and application services
app/                           Reserved future application client workspace
packages/api-client/           Generated shared API types and client
packages/design-tokens/        Shared design tokens
packages/ui/                   Shared UI primitives
services/api/cmd/              API, migration, and schema-check commands
services/api/db/migrations/    Executable schema authority
services/api/db/queries/       sqlc query authority
services/api/internal/core/    Reusable core packages
api/openapi/                   Authoritative shared web/mobile HTTP contract
infrastructure/                PostgreSQL, proxy, and compose configuration
tools/                         Repository launcher and tests
docs/                          Current product and engineering knowledge
```

Start with the [documentation index](docs/index.md). Repository-wide implementation and completion rules live only in [AGENTS.md](AGENTS.md).
