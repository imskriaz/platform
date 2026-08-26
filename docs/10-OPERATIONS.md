---
title: Operations
status: active
---

# Operations

## Run

Requires Node.js 24, Corepack, PostgreSQL 18, and an untracked `.env` based on `.env.example`. Use separate bootstrap and runtime database credentials; the runtime role is a non-superuser member of `app_runtime` without `BYPASSRLS`.

```powershell
corepack pnpm install --frozen-lockfile
node tools/platform.mjs doctor
corepack pnpm db:migrate
npm run dev
```

Use `npm start` for production mode and `platform status|logs|stop|doctor` for launcher operations. PostgreSQL remains externally managed. `db:reset` is only for the exactly confirmed disposable development database.

## Protect

- Back up PostgreSQL, `ASSET_STORAGE_ROOT`, and `PACKAGE_STORAGE_ROOT` as one recovery set outside the repository.
- Never commit `.env`, credentials, dumps, stored files, logs, build output, or caches.
- Keep URLs, storage roots, secrets, provider origins, and encryption key rings explicit. Retain old keys until dependent values rotate or terminate.
- Keep pools, queues, batches, bodies, and pages bounded for the 1–2 GiB runtime envelope.
- Follow migration, contract, query-plan, browser, completion, commit, and push gates in `AGENTS.md`.
