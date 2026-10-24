# Project readiness and developer onboarding

This guide owns onboarding acceptance. The September audit is historical; its
Next-era inventory, blockers and test receipts remain in Git. Reconcile current
source and evidence before resuming a finding. A launcher or package build does
not establish self-service onboarding or production readiness.

## Delivery boundaries

| Outcome | Owner/dependency | Acceptance |
| --- | --- | --- |
| Developer pilot | Setup/tooling; [operations](10-OPERATIONS.md) | Clean Windows/Linux checkout to configured database, authenticated Site and supported extension using committed instructions, without hidden exports or destructive reset. |
| Self-service extensions | Extension owners; pilot and published SDK | Reference Plugin/Theme/Language check/package/install/use/update/disable/remove, signed Marketplace publication, failed activation, restart and owned cleanup. |
| Complete SDK | Core/extensions; [cutover](26-NODE_REACT_CUTOVER_PLAN.md) | Every advertised capability has an independently built reference and lifecycle/security/recovery evidence without Core edits or host rebuild. |
| Production foundation | Identity/Core/operations | Real provisioning, provider/key lifecycle, privacy, capacity, backup/restore and measured fault/load recovery. Developer fixtures are insufficient. |
| Community/mobile | Product/client; accepted foundations | Follow [community ownership](23-COMMUNITY_PLATFORM.md) and [roadmap](09-ROADMAP.md). A generated client is not a native application. |

## Onboarding acceptance

1. Verify prerequisites and commands in a fresh shell. Shared environment loading
   preserves exported values; generate valid keys without printing secrets.
   Missing dependencies produce actionable, bounded diagnostics.
2. Provision separate restricted runtime and migration roles. Bootstrap an empty
   local database; repeat/resume partial setup without erasing data. Cover database
   outage/reconnect, checksum drift, denied access and forced tenant RLS.
3. Use the canonical launcher and check `/ready`, `/api/v1/info`, `/login` on one
   listener. Readiness alone does not prove usable auth, signing keys, storage or
   provider configuration. Cover expired/replayed auth, logout and restart.
4. Exercise scaffolds/artifacts: invalid options/paths, existing destinations,
   version/catalog drift, unsafe/missing assets, interruption, storage-full and
   retry. Preserve unrelated output.
5. Exercise role/scope enforcement, exact dependency plans, stale revisions,
   unavailable Marketplace, failed upgrades, retained data and completed cleanup.
6. Verify refreshable URLs, locale fallback/override/reset, keyboard access,
   responsive states and reload persistence under the [UI rules](15-UI_EXPERIENCE_RULESET.md).

Offline setup requires cached dependencies; missing caches fail clearly. Separate
prerequisite/download time, cold/warm reuse and command waits from Codex authoring
measurements. A human stopwatch walkthrough is optional.

## Open readiness gates

Reconcile evidence with the [repository audit](32-FULL_CODE_AUDIT_AND_REMEDIATION_PLAN.md)
and cutover authority before closing:

- Clean-machine Windows/Linux setup and supported identity provisioning.
- Complete reference-extension lifecycle and translated rendered journeys.
- Task lease/retention/admission and actual crash/reboot acceptance.
- Asset/metadata and extension/publisher quotas, orphan reconciliation and restore.
- Live provider delivery, representative restricted-role query plans, sustained
  resource/load/failure evidence and backup/restore.
- Complete test discovery and reproducible release/browser gates; disclose skips
  without treating them as database evidence.

Use the [complete-feature workflow](09-ROADMAP.md#complete-feature-acceptance-workflow).
This guide does not reopen accepted fixes or close unverified product gates.
