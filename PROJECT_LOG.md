# Current coordination

Read the documentation index, then the owning guide. Root owns final acceptance
and publication; draft_completion and balance_audit have handed back all files.
No child agent owns further edits. Completed history remains in Git.

## Confirmation and preview slice

Root owns respondent preview, shared confirmation/default-value models,
EmbeddedForm integration, owning catalogs/docs, and the Forms confirmation
page-path validation hunk. notification_routing_ui handed back recipient editing hunks,
definition import validation/tests, and extraction of browser-safe notification
mail/text validation into Core extensions plus the API channel consumer.
Outcome: an unsaved draft can be previewed through the respondent renderer,
page/repeat/conditional behavior and confirmation can be exercised without
durable responses, draft saves, delivery or automatic navigation. Preview has a
stable section URL and ordinary definition save/reload. Repeated answers match
confirmation rules; recipients remain typeable; imports obey delivery bounds.
Acceptance includes normal/default/all/any/repeat, malformed/private/removed
fields, byte/expansion bounds, duplicate recipients, cancellation, reload,
offline operation and all four viewports. Preview owns no queue/storage/reboot
lifecycle; existing definition concurrency and save recovery remain authoritative.
Root additionally owns shared occurrence-value extraction in Core UI and Forms
response preparation/tests, so preview and live submission normalize through
Core and omit hidden/read-only answers. Core retains final validation authority.
Root owns Core repeat initialization: deterministic SSR/hydration identities
must be valid UUIDs accepted by submission and must avoid restored identities.
Audit and implement this entire slice before tests. Conditional persisted-answer
delivery parity and broader Forms capabilities remain open until separately proven.

Rendered acceptance passes recipient typing/save, repeated-answer confirmation,
numeric normalization, fallback suppression, offline preview, deep-link reload
and twelve page/success renders across four viewports. Preview makes no writes;
its empty owned fixture is removed and browser authentication is not saved.
Focused26, root68, web436 and PostgreSQL1159 pass. Full workspace passes
(API1125 executed,30 environment skips); types/lint/build, client drift,
catalog1091+52, OpenAPI216, migration85 smoke and query-plan gates pass.
Keyboard preview navigation/submit passes; no unexpected failed requests occur.
The next delivery slice must redact sensitive subject metadata
while preserving the actual subject in encrypted delivery payloads, and prove
composed Forms reservation rollback, replay, tenancy and retry with PostgreSQL.

## Completed builder interaction slice

Root claims FieldSchemaBuilder.tsx pointer/native lifecycle, resize affordance
and semantics; FormEditorWorkspace.tsx page-drop identity resolution; owning
docs/catalog hunks and disposable browser fixture. balance_audit reviews the
shared move model and interaction boundary before implementation. Acceptance:
field/container/page reorder, cross-page and nested moves, cycle/malformed
rejection, stable selection, direct edge/corner resize, cancellation, keyboard,
save/reload and four viewport renders. Read-only authoring must remain inert.
Offline/conflict/retry/storage failures retain the existing save contract;
no new queue, database or durable lifecycle is introduced. Full slice audit and
implementation precede focused and full regression/rendered checks.
Root also claims useUnsavedChanges.ts optional search-navigation boundary;
builder sections/pages preserve edits while leaving the form remains guarded.
Pending saves retain mutation tracking and preserve later edits at the new revision.
Root claims the Forms workspace keys in AdminEntry.tsx so switching forms resets
editor/Entries local state instead of retaining the previous form's draft.
Shared model/header review is handed back. Mobile pages/actions remain reachable;
Root completed the four-viewport builder/settings/Entries/header acceptance.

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
and30 environment skips, web432/432, no failures. PostgreSQL-enabled API1159/1159
passes without skips. Full types/lint/build, generated-client drift,
OpenAPI216/216, migration smoke through85 and query-plan gates pass.
Worker focused51/51; draft rollback PostgreSQL and four-viewport rendered
settings/save/resume/conflict/stale-submit409/recovery checks pass. Browser
contexts are closed; evidence remains ignored under output/playwright.
Builder focused30/30 and mouse/touch drag, nesting/cross-page/page reorder,
keyboard placement, direct resize/cancel, palette persistence, delayed-save
later-edit recovery, guarded departure and form switching pass. Six screens
and three dialogs pass all four viewports (36 renders), without page overflow
or runtime errors. Current disposable builder fixtures are removed; reload
aborts only affect environment reads, and no browser authentication is saved.

An earlier stale-runtime browser check created one owned append-only response
in fixture form16. The form is archived via the ordinary API; database integrity
protections were retained. Exact artifact: draft-retained-fixture.json.
Export correction/workspace dependencies are already pushed as acfcdaa3;
controlled105-response CSV download acceptance is distinguished from the live
empty authorized response read. Protected local environment/data are excluded.

## Remaining product gates

The broader form-builder goal stays open: conditional delivery and remaining
capability slices are owned by
[the Forms plan](docs/29-FORM_BUILDER_PLAN.md). This balance publication does not
close those gates. Current admin acceptance is in docs/31-ADMIN_UI_ACCEPTANCE.md;
tenancy scope/performance limits are in docs/30-TENANCY_PERFORMANCE_BUG_AUDIT_PLAN.md.
Remaining physical managed-provider/cutover acceptance stays in docs/26-NODE_REACT_CUTOVER_PLAN.md.
