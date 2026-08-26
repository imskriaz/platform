# AlumniCommons

Node.js/Next.js/PostgreSQL multi-Network, multi-Site platform.

Authorities: migrations for schema, OpenAPI for HTTP, compiled registries for capabilities, code/tests for implementation, `AGENTS.md` for work rules, and `PROJECT_LOG.md` for coordination. Do not duplicate implemented behavior in prose.

```powershell
Copy-Item .env.example .env
corepack enable
corepack pnpm install --frozen-lockfile
node tools/platform.mjs doctor
corepack pnpm db:migrate
npm run dev
```

PostgreSQL and `.env` roles must already exist. See [operations](docs/10-OPERATIONS.md), [remaining work](docs/09-ROADMAP.md), and [UI rules](docs/15-UI_EXPERIENCE_RULESET.md).
