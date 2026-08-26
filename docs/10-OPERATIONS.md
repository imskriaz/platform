---
status: active
---

# Operations

Requires Node.js 24, Corepack, PostgreSQL 18, and untracked `.env`. Use separate bootstrap/runtime database roles; runtime is non-superuser, in `app_runtime`, without `BYPASSRLS`.

Run `platform doctor`, `pnpm db:migrate`, then `npm run dev` or `npm start`; use `platform status|logs|stop`. `db:reset` is only for an exactly confirmed disposable database.

Back up PostgreSQL, `ASSET_STORAGE_ROOT`, and `PACKAGE_STORAGE_ROOT` together. Never commit secrets, dumps, stored files, logs, caches, or builds. Keep secrets/key rotation and runtime resources bounded; follow `AGENTS.md` delivery gates.
