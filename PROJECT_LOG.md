# Project Log

Coordination only. Claim exact ownership, preserve unrelated work, record exclusive operations, and keep completed history in Git.

## Active

Preserve these claims and unrelated worktree edits. Root owns final reconciliation and explicitly claimed verification artifacts.


| Session | Ownership / status |
|---|---|
| root-frontend-prototype-prompt | Complete. Audited canonical UI/product docs, the App Router route matrix, shared Core UI, admin navigation/shell/list/editor/Customiser, and major feature workspaces. Restored `.superdesign/` with the shareable master prompt at `.superdesign/PLATFORM_FRONTEND_PROTOTYPE_PROMPT.md`; no builds, migrations, browser control, or product source edits. |
| root-extension-hardening | Complete. Signed Marketplace attestation (`4f5d59a`) and effective frontend lifecycle (`22cbef8`) are pushed. Marketplace performance hardening is complete in `marketplace/server/src/repository*` with dynamic full-text predicates, exact/latest release query paths, and migration `00011_marketplace_directory_indexes.sql` covering Plugin, Theme, and Language. Focused Marketplace tests pass 34/34; full recursive tests pass (API 594 pass/7 database skips, web 289, UI 46, Marketplace client 10, extensions 13, Plugin 35), lint, typechecks, and production build pass. Docs and migration ownership tests are updated. Unrelated `.superdesign/` deletions and `.claude/`/`.hurc-harness/` remain untouched. Live migration/query-plan and browser runtime evidence remain blocked by absent database URLs. |
| root-plugin-contracts | Complete. Compiled Plugin-to-Plugin contracts are implemented and exposed through `api/src/core/plugins/{contracts.ts,registry.ts}`, `api/src/core/public-runtime.ts`, and `api/src/index.ts`; owner-prefixed IDs, exact dependency checks, immutable registration, bounded cancellation, and focused tests are in place. Canonical Plugin/Framework docs updated. Marketplace worker remains descriptor-limited by design in this slice; unrelated `.superdesign/` deletions remain untouched. |
| root-extension-standard | Complete. Plugin-to-Plugin contracts cover compiled and Marketplace protocol-v2 providers through exact-dependency-checked bounded RPC; Marketplace SQL is restricted to published notification relations; compiled Plugin lifecycle callbacks/migrations have one bounded registry; child Theme assets and typed browser slots compose deterministically; installed compiled Admin Theme definitions preserve Core fallback. Marketplace installs resolve an authoritative bounded exact dependency plan and stage dependency-first across all three families. Canonical framework/developer/audit docs are reconciled. API passes 606/606 with 7 database-dependent skips and OpenAPI 185/185; Marketplace 35/35, web 289/289, and UI 47/47 pass; workspace lint, all typechecks, production build, and diff checks pass. Live database and browser acceptance were not required because no schema, OpenAPI, or rendered flow changed. |
