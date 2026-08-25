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

## Completed sessions

| Session | Completed | Scope | Verification and handoff |
|---|---|---|---|
| `2026-08-25-featured-media-dropzone` | 2026-08-25 19:05 +06:00 | Shared featured-media picker and modal, stable publish controls, active-language toolbar filtering, inherited taxonomy safety, and WordPress-style Packages lists | Delivered by the commit containing this handoff. Web tests 247/247, lint, type-check, full API 511 pass with 7 environment skips, OpenAPI 151/151, generated-client drift, API/client type-check, production build, `/ready`, and authenticated Chrome acceptance pass. Desktop and 390px mobile verify stable media tab dimensions, zero horizontal overflow, optional image editing, compact publish/language controls, inherited taxonomy presentation, toolbar language filtering, and aligned responsive Packages. Browser logs contain no warnings or errors. |
| `2026-08-25-content-editor-spacing` | 2026-08-25 17:57 +06:00 | Compact content-editor heading, item-count-derived featured-media presentation, and generic derived-UI/spacing rules | Delivered by `fix(content): simplify editor presentation` in this change. Web tests 239/239, lint, type-check, isolated and managed production builds, service readiness, and promoted Chrome acceptance at 1600px/390px pass with no horizontal overflow or browser warnings/errors. Toolbar language switching remains blocked because active-language metadata has no canonical current admin-language or translation-runtime authority. The Categories 404 was diagnosed as inherited terms being listed while mutation lookup is current-Network-only; no taxonomy change was authorized. |
| `2026-08-25-form-builder-polish` | 2026-08-25 16:53 +06:00 | Permanent first-pass UI quality rule; shared Form/Profiles field builder; compact Gravity-style Form editor toolbar, page tabs, natural live canvas, searchable field and form pickers, container/repeater settings, and field duplicate/settings/delete/resize/drag controls | Delivered and pushed as `fa3c1a0`. Web lint and type-check pass, web tests 239/239, isolated production build passes, desktop 1600px and mobile 390px Chrome acceptance passes with no horizontal overflow or browser warnings/errors, and the exact temporary acceptance form was removed. |
| `2026-08-25-profile-build-lock` | 2026-08-25 16:43 +06:00 | Generic package activation locking and host-wide production web build serialization, owner visibility, isolated staging, and atomic promotion | Delivered by `fix(platform): serialize production web builds` in this change. Activation tests 9/9 including forced RLS, tools/launcher tests 38/38, full API 510 pass with 7 environment skips, OpenAPI 151/151, API/web type-check, monorepo build 11/11, live `/ready` 200, and promoted Chrome acceptance pass. Existing web PID 5904 remained ready while build PID 14540 staged; verified artifact then handed off to web PID 10296. |
| `2026-08-25-content-admin` | 2026-08-25 15:47 +06:00 | Post hierarchy/list columns, Comments API/meta, Featured media and video assets, taxonomy editor limit, build performance documentation, and coordination log | Delivered by `b2df6d7` plus the follow-up commit containing this log. Relevant API tests 42/42, web tests 239/239, API/web type-check, web lint, root tools 38/38, OpenAPI 151/151, production build, `/ready`, and desktop/mobile Chrome acceptance pass. Its observed package-activation test failure was subsequently resolved by `2026-08-25-profile-build-lock`. |
| `2026-08-25-foundations` | 2026-08-25 14:53 +06:00 | Extensible theme/member foundations plus Post hierarchy, Comments, Featured media, and build-path improvements | Committed and pushed as `b2df6d7`. Follow-up browser acceptance found the admin term limit mismatch recorded above. |
