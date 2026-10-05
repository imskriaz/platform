# Current coordination

## Verified starter templates and database recovery

All claims are handed back; root owns publication and remaining Forms inventory.
Outcome: choose blank/contact/feedback/registration before creation; accepted
template fields and form metadata commit in the existing single transaction,
survive reload, publish, respond and Entries. One Plugin catalog supplies the UI.
Template identity is versioned and locked with name for safe identical retry;
URL recovery retains only command/template identity, never names or answers.
Audit: malformed/unknown catalog or key, stale/partial response, offline,
reconnect, cancellation/deadline and lost response preserve read/explicit retry;
changed intent conflicts before writes. Existing owner/tenant permissions,
24h expiry, admission capacity and transaction rollback cover duplicate,
concurrent, storage-full and dependency failures. No queue or new durable store.
Required gates: focused API/recovery checks, full regression/types/lint/build,
OpenAPI/client/catalog drift, actual PostgreSQL and four-width browser creation,
retry/reload, publish/respond/Entries plus overflow, keyboard and console.
Custom reusable user presets remain a separate open inventory item.
Runtime startup exposed an unhandled checked-out pg Client error after an idle
transaction timeout. The shared pool now captures connection errors, waits for
callback settlement, discards failed clients and preserves commit uncertainty.
Focused API43/Web12 and actual PostgreSQL2 pass. Root68 and full workspace pass:
API1164 (37 environment skips), Web445 and shared/extension gates. PostgreSQL1205
passes without skips; migration smoke, query plans, OpenAPI220/220, generated
client drift, types/lint/build and catalog gates pass. Worker16 passes alone;
full workspace passes without overlapping heavy gates or changed test limits.
Rendered56 states pass at four widths: each starter creates, reloads, publishes,
accepts a response and appears in Entries. Partial accepted replies recover by
GET without POST; unaccepted retries retain template identity. Changed template
conflicts and malformed catalogs allow blank fallback/explicit retry. Keyboard,
overflow and console/request checks pass. Owned fixtures287,352–356 are archived;
accepted responses remain, notifications stayed empty and no auth was saved.
Performance400 requests all200 passes; ready/info/login return200. Evidence is
ignored under output/starter-* and output/playwright; runtime uses the pool fix.
The next inventory audit confirms scheduling and total limits are absent;
public RLS counts are owner-filtered and cannot enforce a global response cap.

Read the documentation index, then the owning guide. Root owns final acceptance
and publication. Prior milestone ownership is handed back; active claims below
own further edits. Completed history remains in Git.

## Forms density and smart layout acceptance

All claims are handed back; root owns publication and remaining Forms inventory.
The editor canvas and respondent preview use the existing named Site content width for balanced wide-screen reading.
Settings uses the existing shared native Accordion rather than local disclosure
markup; rules start collapsed and newly added rules open.
Rendered preview exposed nested containers occupying one of twelve grid tracks;
the shared form adapter now spans containers across the row.
The user rejected the prior rendered density; its passing functional gates do
not establish visual acceptance. Keep readable labels, semantic colors, compact
content-sized insertion rows and field previews, responsive page navigation,
and horizontal settings sections. No contract, persistence or drag/resize
semantics change. Existing offline/conflict/recovery paths remain authoritative;
no new storage, queue, expiry or external dependency is introduced. Check empty,
populated, nested, long-label and selected states at four viewports, dialogs,
keyboard, drag/resize/save/reload, then focused and full regression gates.
Focused34, root68 and final Web443 pass. Types/lint/build and performance400
requests pass. Full workspace passes API1155 (36 environment skips), Web443
and shared package/Plugin/Theme/Language gates. Ready/info/login return200.
Rendered76 states pass at four widths, including expanded rule editing,
nested/long-label canvas, Entries, preview and shared Profile/Post field builders.
Keyboard disclosures preserve edits across save/reload; cross-page drag and
resize persist. Nested preview container width is asserted at every viewport.
No console/request errors or document overflow; owned fixture285 is archived,
notifications were disabled and no browser auth was saved.

## Verified creation recovery slice

All claims handed back; root owns publication and the remaining Forms goal.
Migration91 preserves accepted duplication receipts and unifies create/copy
commands, owner admission, immutable24h expiry and bounded pruning. Ordinary
POST requires command/name; owner GET rechecks current access without writing.
Names remain transient; reload/Back fence stale reads, and uncertain lookup,
offline, partial reply, cancellation and deadline retain the original identity.
History failure prevents dispatch; reconnect never writes. Schema/metadata/
receipt/permission failures roll back together, and deleted destinations cannot
recreate. Full editor content and Core schema validation reject partial replies.
Core payload sizing uses TextEncoder, fixing browser recovery and definition
import. Unicode import survives save/reload while preserving form identity.
Focused84, composed PostgreSQL7 and full PostgreSQL1195 pass without skips.
Root68, workspace API1155 (36 environment skips) and Web443 pass. Types/lint/build,
client drift, catalog coverage, migration91 smoke, query plans and OpenAPI219/219
pass. Creation9, copy7 and import/save/reload browser flows pass;24 inspected views
cover four widths, keyboard and overflow, with no unexpected runtime errors.
Ignored evidence remains under output/playwright; owned zero-response forms
200–213 are archived. No saved browser auth or accepted-response deletion.
Performance400 requests all200 and /ready,/api/v1/info,/login all200.
Remaining: compact page/settings navigation polish and the broader inventory in
29-FORM_BUILDER_PLAN.md; the goal remains active.

## Verified duplication recovery slice

All agent claims handed back; root owns acceptance and publication. Atomic copies
retain saved settings, independent schema IDs and no responses/drafts/counters.
Owner-bound commands expire immutably after24hours; bounded scheduled pruning
cannot reopen expired identity. URL fragments retain only source/key before POST.
Reload/manual retry recover the same destination; reconnect never auto-writes.
Source/destination reads lock rows before fresh metadata and schema snapshots.
Current permissions are rechecked in the transaction; authorized nonmember
administrators own receipts while the Form creator remains nullable. Missing
destinations fail closed. Schema/storage/permission failures roll all writes back.
Core worker readiness samples time after reading its heartbeat snapshot; future,
stale, wrong-identity and wrong-PID checks remain fail closed. Focused113 checks,
five composed PostgreSQL checks and full PostgreSQL1186 pass without skips.
Root68, workspace API1148 (34 environment skips) and Web441 pass. Types/lint/build,
client drift, migration90 smoke, query plans and OpenAPI218/218 pass. Eight settled
browser views cover four widths, keyboard, reload/lost/partial reply, offline,
deadline/cancel, malformed identity, history failure and no duplicate creation.
No unexpected runtime errors or document overflow. Evidence stays ignored under
output/playwright; owned forms108/109/124/125 are archived with zero responses.
Performance400 requests all200 and all three readiness probes pass.
The broader Forms inventory remains open.

## Verified empty-response slice

Root owns Web FormSubmissionsWorkspace/model tests, catalogs/docs and serialized
acceptance. draft_completion handed back Forms repository/submission persistence/
input validation and tests, migration89, OpenAPI/client and query-plan gate.
Outcome: a published form whose effective fields are all hidden can accept an
empty validated answer list, persist one immutable response receipt, select its
confirmation, route notifications, complete drafts and appear in Entries/detail/
CSV with zero answers. Visible required fields remain enforced by Core.
Response detail selection uses ?response=<key> for reload, Back and direct entry;
missing or filtered list rows do not hide the selected detail/recovery state.
Use existing receipt headers for new acceptance and answer aggregates for
historical entries; do not fabricate old confirmations or add a second header
authority. Admin entry reads stay bounded to the exact Site; respondent receipt
GET still binds its owner explicitly. Keep receipt insert/mutation protections.
Audit normal/required/hidden, missing/stale/malformed, owner/tenant, replay/concurrent,
draft and notification rollback/capacity, empty export, cancellation/offline/retry.
Storage failure rolls the receipt and dependent work back; no new queue, expiry,
or client storage is added. Existing receipt recovery owns reconnect/reboot.
Focused API44/Web9 and four composed PostgreSQL checks pass. Full PostgreSQL1176
passes without skips; root68 and workspace API1139 (33 environment skips), Web439
pass. Types, lint, isolated build, client drift, migration89 smoke, query plans and
OpenAPI217/217 pass. One browser context verifies four inspected Entries widths,
keyboard Close/Back, reload, empty draft/confirmation/count/detail/search/export,
missing detail and visible-required rejection. No unexpected runtime errors or
document overflow. Performance400 requests all200 and three readiness probes pass.
Owned browser forms73–76 are archived; append-only responses remain protected.
Evidence stays under ignored output/playwright. Root owns final publication.
The broader Forms inventory stays open; durable duplication recovery is next.

## Verified authoritative confirmation slice

draft_completion handed back Forms API/repository/persistence/service/types/tests,
migrations87/88, HTTP routing/contracts/tests, OpenAPI and generated client.
Root owns reconciliation, Web recovery, catalogs/docs and serialized acceptance.
balance_audit handed back recovery
flow audit. Accepted normalized answers select a durable owner-only confirmation;
POST replay checks original request identity before current-definition changes.
Receipt lookup restores success without re-submitting, even for unpublished forms.
The browser stores only a submission key in its fragment before dispatch, fences
late/cancelled reads, retains uncertain requests and suppresses recovery redirect
loops. Historical responses lacking snapshots must report unavailability.
Acceptance includes all/any/repeat, hooks, reload/lost receipt, duplicate/conflict,
offline/reconnect/retry/timeout/cancel, draft atomicity, RLS and bounded storage.
No new delivery queue is added; receipt retention follows append-only submissions.
Migration88 removes inherited bootstrap mutation grants before granting only
SELECT/INSERT. Submission mutations attempt immediately while offline; reconnect
does not silently dispatch a paused write. Recovery requires explicit lookup/retry.

Focused57 API,6 Web, migration smoke and3 real PostgreSQL compositions pass.
Full PostgreSQL1171 has no skips; root68, Web437 and workspace pass (API1135
executed,32 environment skips). Types/lint/build, client drift, catalogs1100+52,
OpenAPI217, migration88 smoke and query-plan gates pass. Rendered acceptance
covers12 form/recovery/success states plus4 final action-spacing views, four
widths, keyboard, lost/partial receipt, double-submit, archive/edit,401, timeout,
cancel, offline exact retry, all/any/repeat and fresh/recovered redirect behavior.
No unexpected browser errors or requests; no external notification is sent.
Owned accepted-response fixtures59/60/61 are archived, preserving append-only
data; details remain under ignored output/playwright. No saved browser auth.
Readiness/info/login return200; performance400 requests pass all latency gates.
The wider capability inventory stays open; next reconcile zero-visible-answer
validation/persistence and durable duplication recovery.

## Verified conditional delivery slice

Root owns Core channels types/validation/repository and their tests, Plugin
host notification preparation validation/tests, migration86 and schema smoke,
and owning docs. draft_completion handed back the new Forms
notification-postgresql.test.mts integration acceptance; root owns reconciliation.
Outcome: sensitive subject/body metadata is redacted, actual delivery remains
encrypted and request hashes preserve exact replay. Existing sensitive titles
are redacted during migration; queued payloads and receipts retain their identity.
Acceptance covers routing/all/any/repeat, encrypted merge tags, replay/conflict,
atomic response/outbox rollback, draft recovery, capacity/dependency failure,
tenancy, corrupted binding and driver retry without external messages.
Existing bounded leases, timeout/cancellation, expiry, cleanup and recovery own
offline/reconnect/reboot behavior; no new browser surface or queue is introduced.
Real storage failure is represented by a transaction failure injection, not a
claim that the host disk was filled. Implementation audit precedes tests; root
serializes database gates and reconciles the full regression before publication.

Focused54 and composed PostgreSQL routing/backfill/rollback/retry pass. Full
PostgreSQL1162 has no skips; root68, web436 and full workspace pass (API1127
executed,31 environment skips). Types/lint/build, client drift, catalog1091+52,
OpenAPI216, migration86 smoke and query-plan gates pass. Fixtures use outer
rollback and an in-memory driver; no external notification is sent by acceptance.
Development runtime is refreshed; readiness, API info and login return200.
Service activation/audience wiring remains covered by its existing contract
tests; this composed test does not independently re-prove that entire service.
Authoritative confirmation receipts/reload recovery are verified above.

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

Drag/drop, resize, compact shared header, unsaved-navigation and pending-save
recovery are verified and pushed. All interaction ownership is handed back;
current acceptance evidence is below and in the owning Forms plan.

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
