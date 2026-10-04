# Current coordination

Read the documentation index, then the owning guide. Root owns final acceptance
and publication; draft_completion and balance_audit have handed back all files.
No child agent owns further edits. Completed history remains in Git.

## Current verified balance

- Save and Continue is opt-in and persists through settings/import/export.
  Migration84 stores member-owned drafts under forced RLS with bounded payloads,
  count and immutable expiry. Migration85 provides scoped read locks without
  granting member UPDATE access. Current schema/access, optimistic save and
  final-submit versions, safe replay and scheduled retention cleanup are enforced.
  Public recovery covers resume, conflict, offline retry, cancel, timeout and
  expired links; translated UI uses the public localization authority.
- Runtime startup propagates migration failures, preserves unknown process
  ownership and waits for canonical readiness/API/login. Native bounded probes
  preserve Host/protocol. Readiness verifies the complete migration inventory.
  Central Platform routing and typed MULTISITE use existing Site identities;
  bounded environment refresh preserves complete configuration on failed reads.
  Development Vite admits only the configured hostname and its local defaults.
- Tenancy/performance balance scopes comment writes and rate limiting, validates
  transaction context before acquisition, bounds admin aggregation/task reads,
  isolates post-commit failures and preserves Plugin lifecycle boundaries.
  Workspace/catalog discovery follows package metadata; atomic build promotion
  preserves recovery backups. Worker SDK failures cannot publish false success;
  accepted host calls drain under existing bounded lifetime/capacity authorities.

## Acceptance

Final isolated checkout: root68/68; full workspace passes with API1125 executed
and30 environment skips, web428/428, no failures. PostgreSQL-enabled API1159/1159
passes without skips. Full types/lint/build, generated-client drift,
OpenAPI216/216, migration smoke through85 and query-plan gates pass.
Worker focused51/51; draft rollback PostgreSQL and four-viewport rendered
settings/save/resume/conflict/stale-submit409/recovery checks pass. Browser
contexts are closed; evidence remains ignored under output/playwright.

An earlier stale-runtime browser check created one owned append-only response
in fixture form16. The form is archived via the ordinary API; database integrity
protections were retained. Exact artifact: draft-retained-fixture.json.
Export correction/workspace dependencies are already pushed as acfcdaa3;
controlled105-response CSV download acceptance is distinguished from the live
empty authorized response read. Protected local environment/data are excluded.

## Remaining product gates

The broader form-builder goal stays open: durable rendered drag/drop and resize
acceptance, conditional delivery and remaining capability slices are owned by
[the Forms plan](docs/29-FORM_BUILDER_PLAN.md). This balance publication does not
close those gates. Current admin acceptance is in docs/31-ADMIN_UI_ACCEPTANCE.md;
tenancy scope/performance limits are in docs/30-TENANCY_PERFORMANCE_BUG_AUDIT_PLAN.md.
Remaining physical managed-provider/cutover acceptance stays in docs/26-NODE_REACT_CUTOVER_PLAN.md.
