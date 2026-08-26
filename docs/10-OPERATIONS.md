---
title: Operations
status: active
---

# Operations

## Prerequisites

- Node.js 24 with Corepack
- PostgreSQL 18
- Values from `.env.example` copied into an untracked `.env`

PostgreSQL must be running before the application starts. Use separate bootstrap and runtime credentials. The runtime role must be a member of `app_runtime` and remain non-superuser without `BYPASSRLS`. Never commit credentials, dumps, uploaded media, installed artifacts, logs, or build output.

## Setup and runtime

```powershell
corepack pnpm install --frozen-lockfile
node tools/platform.mjs doctor
corepack pnpm db:migrate
npm run dev
```

Use `npm start` for a production-mode local run. The launcher also provides `platform status`, `platform logs`, `platform stop`, and `platform doctor`. It manages application processes but leaves PostgreSQL running.

`corepack pnpm db:reset` is destructive and is allowed only for the exact disposable development database named by the reset confirmation variable. Never use it for deploys, restarts, smoke tests, or schema inspection.

## Durable data

Back up and restore these as one recovery set:

- PostgreSQL
- `ASSET_STORAGE_ROOT`
- `PACKAGE_STORAGE_ROOT`

Keep storage roots outside the repository on persistent, access-controlled storage. Retain the old recovery set until a restored installation passes login, content, media, administration, and affected Plugin checks.

## Security and reliability

- Keep `PLATFORM_URL`, database URLs, storage roots, authentication secrets, and notification key rings explicit and synchronized.
- Retain retired encryption keys until every dependent credential or queued payload has rotated or reached a terminal state.
- Use only exact HTTPS provider origins and reviewed Plugin releases.
- Keep runtime pools, batches, queues, request bodies, and result pages bounded for the 1–2 GiB deployment envelope.
- Use migration and generated-contract drift checks; record query plans for critical paths.
- Follow the completion, browser-acceptance, commit, and push gates in `AGENTS.md`.
