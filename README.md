# AlumniCommons

Multi-Network, multi-Site platform built with Node.js, Next.js, TypeScript, PostgreSQL, and OpenAPI.

## Authorities

| Concern | Source |
|---|---|
| Schema | `api/db/migrations/` |
| HTTP | `api/openapi/openapi.yaml` |
| Core and Plugins | `api/src/core/`, `api/src/plugins/` |
| Generated client | `core/api-client/` |
| Work rules | `AGENTS.md` |
| Coordination | `PROJECT_LOG.md` |

Implemented behavior belongs in executable sources and tests, not duplicate prose.

## Layout

`api/` API and database · `web/` browser app · `core/` shared contracts · `plugins/`, `themes/`, `languages/` implementations · `marketplace/` distribution · `tools/` launcher · `docs/` unfinished roadmap, operations, and UI rules.

## Start

```powershell
Copy-Item .env.example .env
corepack enable
corepack pnpm install --frozen-lockfile
node tools/platform.mjs doctor
corepack pnpm db:migrate
npm run dev
```

PostgreSQL and the `.env` database roles must already exist. See [operations](docs/10-OPERATIONS.md).

## Verify

```powershell
corepack pnpm check-types
corepack pnpm lint
corepack pnpm test
corepack pnpm build
```

Follow `AGENTS.md`; consult only the [remaining roadmap](docs/09-ROADMAP.md), [operations](docs/10-OPERATIONS.md), or [UI rules](docs/15-UI_EXPERIENCE_RULESET.md) when relevant.
