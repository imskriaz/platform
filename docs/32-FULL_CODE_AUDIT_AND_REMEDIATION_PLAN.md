# Repository audit and remaining remediation

This guide retains unresolved findings from the October source audit. Historical
baseline inventories, reproduction logs and test receipts remain in Git/ignored
`output/audit/`. Findings describe inspected source, not reproduced production
incidents unless explicitly stated. Reconcile current source and scoped evidence
before assigning implementation; old audit absence of a database/browser is not a
current environment fact.

## Reconciled status

Scoped later work records fixes for saturated PostgreSQL password admission
(AUD-001), strict Language input (AUD-015), unauthorized release-target admission
(part of AUD-002), tenant lookup/startup lifecycle (AUD-016), scaffold cleanup
(AUD-004), production dependency overrides (AUD-003), environment parsing, client
cancellation and semantic Theme-test discovery. The
[developer workflow authority](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md)
records the accepted pilot boundaries. Do not reopen these baseline defects solely
from the original audit table.

Per-Site password buckets cap new clients and reclaim expired rows in bounded
batches; legacy excess drains on new admission and dormant Sites retain rows.
Aggregate production-volume storage remains unverified. Marketplace target checks
do not close aggregate publisher quota or reference-safe orphan recovery. Never
delete a content-addressed object merely because one put reported it created.

A prior dependency audit reported no advisories after overrides; security status
must be rechecked for a release. It is neither the original failed audit nor an
ongoing guarantee. Initial browser read/cancellation checks did not prove save/new
record persistence, complete localization or every product journey.

## Unresolved findings

IDs remain stable for traceability; closed baseline details are omitted.

| ID / priority | Source / gap | Required outcome and owner |
| --- | --- | --- |
| AUD-002 / P1–P2 | `marketplace/server/src/service.ts`, `server.ts`: publisher storage policy remains incomplete. | Marketplace/operations: final locked target ownership, per-publisher/aggregate admission, duplicate/reference-safe orphan accounting, full-disk/cancel/retry and restore evidence across all families. |
| AUD-005 / P1–P2 | Public route and `web/src/lib/routeData.ts` audit found first-page-only Post lookup. | API/Web: reconcile current resolver; canonical bounded direct lookup with >100-Post SSR/client parity, foreign/missing/translated route checks. |
| AUD-006 / P2 | `core/ui/src/states.tsx`: cached usable data lost on refetch error in original audit. | Core/Web: define data/stale/offline precedence across callers; preserve authorized cached views with recovery status; clear denied data. Verify refetch/reconnect. |
| AUD-007 / P2 | `web/src/features/profile/MyProfileFieldsWorkspace.tsx`: stale-save draft had no demonstrated compare/reload or navigation protection. | Profile/Web: shared unsaved-change handling, explicit reload/compare/discard, revision recovery and refresh/navigation/retry acceptance. |
| AUD-008 / P2–P3 | Notification components used literal error/unread colors. | Core UI/Web: semantic tokens and light/dark/contrast, keyboard and responsive acceptance. |
| AUD-009 / P2–P3 | Public/auth/member/membership literals and Profile Fields inherited/owned draft counts lacked complete acceptance. | Web/i18n/Profile: field ownership/count contract, inherited/empty/saved fixtures, catalog extraction, fallback and locale switching. |
| AUD-010 / P2 | `tools/extension.mjs` archive inspection audit found whole-input buffering before bounds. | Tooling/extensions: confirm current path, pre-read byte bounds plus compressed/expanded budgets; oversize/malformed/bomb/cancel/storage failure and owned cleanup. |
| AUD-011 / P2 | `tools/performance-gate.mjs` is a short read-only smoke. | Operations: representative authenticated mixed workloads, tails/resources/errors, comparison and reconnect/restart evidence; retain bounded loopback scope. |
| AUD-012 / P2 | `tools/wait-for-ready.mjs` still bounds fetch by total configured timeout rather than remaining deadline. | Operations: bound every attempt by remaining budget and prevent post-deadline attempts; timing/retry coverage. |
| AUD-013 / P2 | Windows launcher state replacement may unlink before rename. | Tooling/operations: prove supported filesystem promotion/recovery semantics, kill/restart at boundaries and preserve unknown/foreign processes. Source tests alone do not prove power-loss recovery. |
| AUD-014 / P2 | CI audit lacked reproducible complete browser/fault/dependency gates. | CI/release: reconcile current workflow and test discovery, mandatory dependency policy, serialized browser/storage/restart evidence, secret-safe retained outputs. |
| A2 / P2 | Runtime response shape validation was incomplete. Audit found closed-base `allOf` and OpenAPI 3.1 nullability conflicts. | API/client: reconcile canonical YAML before broader generation; migrate complete families and all callers. Preserve binary/streaming contracts, bounds, cancellation and strict keywords; no duplicate handwritten schema. |

AUD-005–010 and AUD-013–014 require current-source/evidence reconciliation before
being treated as unchanged defects. This cleanup does not assert their resolution.

## Ordered work

| Step | Owners / dependencies | Exit gate |
| --- | --- | --- |
| 1. Reconcile and contain | Root/API/security/Marketplace; current source and prior accepted pilot | Separate accepted fixes from remaining security, storage and schema gaps. Verify dependency policy, live authority and exact file claims. |
| 2. Complete shared correctness | API/Core/Web/Profile; canonical contracts before consumers | Direct public resolution; cached-data/authorization precedence; revision/navigation recovery; ownership counts, catalogs and semantic notification UI. Verify all affected callers together. |
| 3. Bound tooling/operations | Tooling/operations/CI; settled owner contracts | Archive/deadline/state recovery, publisher quotas/orphans and required discovery/CI gates. Measured resource and failure behavior, no foreign-file deletion or hidden skips. |
| 4. Accept product/release | Product/extension/database owners; complete prior slices | Forms and extension/provider journeys, restricted RLS/plans, replay/privacy, all required browser states and process/reboot/restore/load evidence. |

Forms acceptance remains with the [Forms plan](29-FORM_BUILDER_PLAN.md);
SDK, live transport, durable operation/provider recovery and comparative gates
remain with [cutover acceptance](26-NODE_REACT_CUTOVER_PLAN.md). Source presence,
operation-count parity and a framework build cannot close those gates.

## Selective standards adoption

Retain the existing runtime/authorities while adopting useful AdonisJS outcomes:
strict boundary validation and typed errors; explicit trusted context/policies;
factory-owned setup/readiness/disposal; typed environment and redacted diagnostics;
cancellation/discoverable tests; deterministic owned scaffolds. The
[adoption guide](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md) owns package,
ORM, generator and measured-benefit decisions.

No Adonis application migration, second listener/schema/auth/queue/i18n authority,
DI container or compatibility layer follows from this audit. Direct `pg` executes
under the existing pool/RLS contract; accepted Drizzle query authoring does not
introduce a migration authority.

## Acceptance

Finish the complete implementation slice before tests. Apply the
[engineering rules](28-ENGINEERING_RULES.md) and [UI acceptance](15-UI_EXPERIENCE_RULESET.md):
focused checks, then full regression/types/lint/build and applicable contract,
security, migration/RLS/plan/resource/browser gates. Include malformed/foreign/
denied, stale/offline/reconnect, duplicate/concurrent/replay/expiry, partial/full
storage or queue, timeout/cancel/dependency failure, restart and cleanup paths.

Close findings only with evidence for their stated scope. Current results and
remaining gates must stay separate; ignored historical logs cannot certify a
new release. Keep pending ownership solely in `pending_log.md`.
