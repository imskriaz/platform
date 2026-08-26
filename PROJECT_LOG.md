# Project Log

Coordination only; product authority remains in migrations, OpenAPI, compiled registries, code/tests, `AGENTS.md`, and status-marked docs.

## Protocol

- Read this file before work. Claim exact files or hunks before editing; preserve unclaimed changes and do not overlap active ownership.
- Record exclusive builds, migrations, resets, and browser control before starting; verify process state before abandoning stale ownership.
- Keep active entries concise. Before committing, move the entry to Recent handoffs with checks, commit/push state, and any blocker.
- Retain only the latest useful handoff here; older history belongs in Git. Never record secrets, personal data, raw logs, or transient output.

## Active sessions

| Session | Ownership | Operation / status |
|---|---|---|
| `2026-08-26-form-builder-gutenberg` | `web/src/components/fields/FieldSchemaBuilder.tsx` and its test; `FormEditorWorkspace.tsx` remains unclaimed | Gutenberg-like Form builder; editor toolbar blocked by prior Forms ownership |
| `2026-08-26-comment-ui` | `web/src/comments/**`, `web/src/app/admin/comments/**`, comment-only hunks in `api/src/core/comments/repository.ts`, its test, `web/package.json`, `core/api-client/src/index.ts`, `AdminEntry.tsx`, `adminNavigation.ts`, and `AdminShell.tsx` | Comment moderation implemented; final authenticated browser acceptance blocked by Chrome/SmartOffice availability and shared cutover |
| `2026-08-26-three-extension-authorities` | Related hunks in `AGENTS.md`, `api/db`, `api/openapi`, `api/src/core`, `api/src/http`, `core`, `plugins`, `themes`, `languages`, `marketplace`, admin routes/components, extensions, docs/tests | Auditing clean Plugin/Theme/Language authorities; do not duplicate its build, browser, migration, or shared-surface work |
| `2026-08-25-site-icon-modal-ui` | `SiteIconControl*`, `SiteConfigurationFields*`, and Site-dialog integration in `NetworkSitesWorkspace.tsx`/`PlatformWorkspaces.tsx` | Implemented and tested; commit/browser completion blocked by shared ownership and unavailable prescribed browser fallback |
| `2026-08-25-user-editor-membership-ui` | `UserEditorWorkspaces.tsx` and its test | Implemented and tested; waits for localization ownership release |
| `2026-08-25-admin-language-memory` | Admin UI/features, notifications, language/settings/admin-content API, migration/contracts, and related docs | Localization implemented and checked; build retry waits for shared runtime ownership release |

## Recent handoff

| Session | Result |
|---|---|
| `2026-08-26-markdown-token-budget` | Compressed all 7 Markdown files from 392 lines/roughly 3,950 words to 221 lines/roughly 2,360 words. Preserved evidence-first authority, DRY code, typed/RLS-safe database, security/reliability, design-system UI, browser acceptance, and active ownership rules. Direct path/table/route/config/version checks, local links, duplicate bullets, conflict markers, and diff check pass. Delivered by the commit containing this handoff. |
