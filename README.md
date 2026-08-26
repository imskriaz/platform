# AlumniCommons

AlumniCommons is a multi-Network, multi-Site platform built with Node.js, Next.js, TypeScript, PostgreSQL, and OpenAPI.

## Sources of truth

| Concern | Authority |
|---|---|
| Database | `api/db/migrations/` |
| HTTP contract | `api/openapi/openapi.yaml` |
| Core behavior | `api/src/core/` |
| Product behavior | `api/src/plugins/` |
| Generated client | `core/api-client/` |
| Repository rules | `AGENTS.md` |
| Session coordination | `PROJECT_LOG.md` |

Implemented behavior is documented in code, migrations, generated contracts, registries, and tests instead of being repeated in Markdown.

## Repository

```text
api/          API, migrations, OpenAPI, Core, and Plugins
web/          Next.js browser application
core/         Shared contracts and UI
plugins/      Installable Plugins
themes/       Installable Themes
languages/    Installable Languages
marketplace/  Marketplace client and server
tools/        Launcher and repository tooling
docs/         Remaining roadmap, operations, and UI rules
```

## Start

```powershell
Copy-Item .env.example .env
corepack enable
corepack pnpm install --frozen-lockfile
node tools/platform.mjs doctor
corepack pnpm db:migrate
npm run dev
```

PostgreSQL must already be running and the values in `.env` must identify the prepared database and roles. See [operations](docs/10-OPERATIONS.md).

## Verify

```powershell
corepack pnpm check-types
corepack pnpm lint
corepack pnpm test
corepack pnpm build
```

Run focused package tests while developing and the full completion gate in `AGENTS.md` before committing. Remaining work is listed only in the [roadmap](docs/09-ROADMAP.md). UI changes follow the [UI rules](docs/15-UI_EXPERIENCE_RULESET.md).
