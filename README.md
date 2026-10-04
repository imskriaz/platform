# Platform

Node.js/React/Vite/Fastify/PostgreSQL multi-Network, multi-Site platform.

Authorities: migrations for schema, OpenAPI for HTTP, compiled registries for capabilities, code/tests for implementation, `AGENTS.md` for work rules, and `PROJECT_LOG.md` for coordination. Do not duplicate implemented behavior in prose.

```powershell
Copy-Item .env.example .env
# Install pnpm 11 once on the machine, then use the repository-pinned package manager.
pnpm install --frozen-lockfile
node tools/platform.mjs doctor
pnpm db:migrate
npm run dev
```

The migration commands load `.env` automatically and use `MIGRATION_DATABASE_URL`
when it is configured, keeping schema changes on the dedicated migration role.
PostgreSQL and the roles in `.env` must already exist. See
[operations](docs/10-OPERATIONS.md), [remaining work](docs/09-ROADMAP.md), and
[UI rules](docs/15-UI_EXPERIENCE_RULESET.md).

## UI development and validation

UI work is built from the shared semantic Site Design System and reusable Core UI primitives. Feature components consume semantic variables; they should not introduce raw colors, typography, spacing, radii, or shadows. The Community Theme provides the member-facing, LinkedIn-inspired presentation while the administration shell follows the WordPress-style rules in the UI guide.

Keep browser checks close to the change:

```powershell
# Start the managed local stack
pnpm dev

# Open a route and inspect it with the free Playwright CLI
npx --yes --package @playwright/cli playwright-cli open http://localhost:3000/
npx --yes --package @playwright/cli playwright-cli snapshot
npx --yes --package @playwright/cli playwright-cli screenshot
```

Take a fresh snapshot after navigation or any menu, dialog, tab, or responsive-state change. Store local captures under `output/playwright/`; do not commit generated browser artifacts. Playwright is the required acceptance surface and must cover desktop and mobile hierarchy, 44px touch targets, keyboard focus, overflow, loading/empty/error/success states, console errors, and failed network requests. Source review and unit tests do not replace this rendered check.
