# Project Log

This is the shared coordination log for Codex sessions working in this repository. It records work ownership and handoff state only; migrations, OpenAPI, compiled registries, code, and the status-marked documentation remain the product authorities.

## Session protocol

1. Read this file and `AGENTS.md` before inspecting or changing the repository.
2. Before editing, add one row under Active sessions with a unique session key, exact scope, and owned files or directories. Use `observed-unclaimed` for pre-existing changes whose owner is unknown; never adopt or revert them.
3. Do not edit another active session's owned files. If scopes overlap, stop and coordinate through the log or user before proceeding.
4. Before a long build, migration smoke, database reset, or browser-control pass, record the operation in the session row. Do not start a duplicate operation while another row reports it running; confirm the actual process state if a row may be stale.
5. Keep the row current when scope, blockers, or verification changes. At handoff, move it to Completed sessions with the commit, push state, checks, and any remaining work.
6. Never place secrets, credentials, personal data, raw logs, or transient build output here. Keep entries short and factual.

## Active sessions

| Session | Started | Scope and ownership | Current operation | Status / handoff |
|---|---|---|---|---|
| `2026-08-25-profile-build-lock` | 2026-08-25 16:05 +06:00 | `api/src/core/packages/activation.ts`, `api/src/core/packages/activation-postgresql.test.mts`, `tools/platform.mjs`, `tools/web-build-lock.mjs`, `tools/web-build-lock.test.mjs`, `web/scripts/build-next.mjs`, package activation/build documentation | Final focused tests and no-downtime build verification | Active. Owns the previously unclaimed package-activation and build-lock changes; Network desktop/mobile browser acceptance passed. |
| `observed-unclaimed-2026-08-25` | observed 2026-08-25 15:23 +06:00 | Field Schema Builder/model and Form Editor workspace/tests; the pre-existing `AGENTS.md` UI-rule edit | No operation recorded | Preserve these working-tree changes; owner/session was not identifiable. Field/form web tests passed. |

## Completed sessions

| Session | Completed | Scope | Verification and handoff |
|---|---|---|---|
| `2026-08-25-content-admin` | 2026-08-25 15:47 +06:00 | Post hierarchy/list columns, Comments API/meta, Featured media and video assets, taxonomy editor limit, build performance documentation, and coordination log | Delivered by `b2df6d7` plus the follow-up commit containing this log. Relevant API tests 42/42, web tests 239/239, API/web type-check, web lint, root tools 38/38, OpenAPI 151/151, production build, `/ready`, and desktop/mobile Chrome acceptance pass. Full API has one package-activation failure owned by the active `profile-build-lock` session. |
| `2026-08-25-foundations` | 2026-08-25 14:53 +06:00 | Extensible theme/member foundations plus Post hierarchy, Comments, Featured media, and build-path improvements | Committed and pushed as `b2df6d7`. Follow-up browser acceptance found the admin term limit mismatch recorded above. |
