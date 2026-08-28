# Operations

Requires Node.js 24, Corepack, PostgreSQL 18, and untracked `.env`. Use separate bootstrap/runtime database roles; runtime is non-superuser, in `app_runtime`, without `BYPASSRLS`.

Run `platform doctor`, `pnpm db:migrate`, then `npm run dev` or `npm start`; use `platform status|logs|stop`. `db:reset` is only for an exactly confirmed disposable database.

Back up PostgreSQL, `ASSET_STORAGE_ROOT`, and `MARKETPLACE_STORAGE_ROOT` together. Never commit secrets, dumps, stored files, logs, caches, or builds. Keep secrets/key rotation and runtime resources bounded; follow `AGENTS.md` delivery gates.

Repository delivery should use available sub-agents when work has independent, non-overlapping ownership and parallel execution materially reduces completion time. The primary agent reconciles every contribution and remains responsible for architecture, reliability, security, code/work quality, complete verification, and the final commit; parallelism never relaxes an acceptance gate.

Set `PLATFORM_UPDATE_USER_ID` to an existing Platform administrator account to enable the bounded automatic extension update check (every 15 minutes, at most 10 staged updates per run). Stable releases are the default; beta updates require the extension's explicit `update_channel = beta` policy.
