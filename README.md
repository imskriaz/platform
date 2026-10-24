# Platform

Node.js/React/Vite/Fastify/PostgreSQL multi-Network, multi-Site platform.
Start with [repository rules](AGENTS.md) and the [documentation index](docs/00-DOCUMENTATION_INDEX.md).

## Local development

```powershell
Copy-Item .env.example .env
pnpm install --frozen-lockfile
node tools/platform.mjs doctor
pnpm db:migrate
node tools/platform.mjs dev
```

Use the repository-pinned Node/pnpm versions. PostgreSQL and configured roles
must exist first. Migrations load `.env` and prefer `MIGRATION_DATABASE_URL` for
schema changes. Setup, recovery and verification: [operations](docs/10-OPERATIONS.md).

## UI development and validation

Use shared semantic primitives and the typed Site Design System. Run the managed
dev listener, inspect affected flows with Playwright, and store captures only in
ignored `output/playwright/`. Follow the [UI rules](docs/15-UI_EXPERIENCE_RULESET.md)
and [rendered acceptance](docs/28-ENGINEERING_RULES.md#ui-and-design).
Current delivery priorities and gates are in the [roadmap](docs/09-ROADMAP.md).
