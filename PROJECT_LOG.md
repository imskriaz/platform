# Verified results and observations

## Forms and required Core completion plan — 2026-10-24

[The Forms authority](docs/29-FORM_BUILDER_PLAN.md#forms-and-core-completion-sequence)
now defines batches 0–10 with source baseline, owners/consumers, dependencies,
observable exits, optional add-on boundaries and a state/recovery matrix.
Source audit identifies unproven mask/lock enforcement and missing dynamic-source/
Suggestions host wiring; old upload/notification status notes are reconciled with
existing migrations and scoped receipts. The plan preserves answer-redacted
partial-entry summaries and separates external delivery from outbox acceptance.
Independent source review and documentation checks pass: 59 local links, six
anchors, 11 ordered batches with owners/dependencies/exits, 16 recovery cases
and four viewports. Planning only; no runtime, database, provider or browser
acceptance is added, and existing pending gates remain.

## Core, Forms and community delivery plan — 2026-10-23

[The parity delivery plan](docs/35-COMMUNITY_PARITY_DELIVERY_PLAN.md) maps official
BuddyBoss community sources and inspected repository foundations to phases 0–12,
with ownership, dependencies, recovery and acceptance gates. Forms and Groups are
included; Forums are excluded by user direction. Existing Forms/Profile status
ambiguities require evidence reconciliation, not assumed acceptance. Planning
only; no runtime feature or release gate is accepted by this result.
Documentation checks: 44 local links, phases 0–12 and scope/exclusion assertions
passed. Runtime regression/browser checks are not applicable to this docs-only
change; existing implementation acceptance remains independent.

## Task logging — 2026-10-23

`AGENTS.md` now requires task intake in `pending_log.md` in every session/chat,
removal at completion, and compact completed results/observations here. Pending
work is not duplicated here; earlier unresolved gates moved to pending. Detailed
history stays in Git and owning guides.

## Shared field settings — 2026-10-23

- Shared Forms/Profile/Post inspector: separate Populate and Suggestions, aligned
  groups, progressive disclosure, preserved disabled settings, safe delegation,
  ordered choices and typed conditions. Contracts, persistence and Bangla updated.
- Focused 152/152; final UI 30/30; root 121/121; workspace 2,722 passed,
  54 environment-gated skips, zero failures; web 663/663. Types, lint,
  OpenAPI/generated-client/catalog drift and isolated client/server build passed.
- Playwright: 272 views at 390, 1024, 1440 and 1920 widths; Forms plus Network
  Profile and Post-Type fields save/publish/reload, keyboard, overflow, console
  and request gates passed. Auth/fixture cleanup and dev restoration passed;
  ready/info/login returned 200. All 1,668 acceptance inputs remained unchanged.
- Evidence: ignored `output/field-settings/` and
  `output/playwright/builder-e515865b16b341f995dca1f66e6a8e91/`.
  Existing pinned dependencies/caches reused; no fresh-install or speed claim.

## Earlier verified foundations

- Core fields/Forms: static month/searchable choices, conditions, replay-safe
  creation/duplication, empty responses, drafts/recovery, confirmation snapshots,
  conditional delivery, private attachments, retention/redaction, reusable
  templates and builder movement. Owning contracts: [Forms plan](docs/29-FORM_BUILDER_PLAN.md).
- Node/API: one listener, forced tenant RLS, bounded lifecycle/worker recovery,
  upload ingress, atomic build promotion and typed Drizzle Terms integration.
  Details: [cutover](docs/26-NODE_REACT_CUTOVER_PLAN.md),
  [operations](docs/10-OPERATIONS.md), [tenancy](docs/30-TENANCY_PERFORMANCE_BUG_AUDIT_PLAN.md).
- Codex verification improvements used native incremental TypeScript checks;
  measured edited checks improved 8.19s to 3.73s. No end-to-end authoring gain
  was established. Authority: [development workflow](docs/33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md).

## Observations

- Evidence accepts its tested slice/revision; historical passes do not establish
  complete production-release or broader builder acceptance. Detailed history is in Git.
- Query/database/delegate submission integration and interactive Suggestions need
  host support. Disabled configuration remains validated; unsupported publication
  fails closed. Password storage, moderation and a distinct Don't Save policy
  were not added. Contract: [shared inspector](docs/29-FORM_BUILDER_PLAN.md#shared-field-inspector).
- No external provider delivery or physical storage-exhaustion measurement was
  performed in the shared-settings slice. Existing host recovery remains owning.
