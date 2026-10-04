# Current coordination

- Admin UI acceptance (2026-10-04): full-width General/Address tabs persist
  Primary/Alias/Redirect types through migration 00083, contracts and routing.
  Current-session addresses have no delete action and are protected server-side;
  technical root-protection copy is removed. Shared layout, responsive lists,
  dialogs/portals and semantic theme contrast fixes cover the admin route inventory.
  Root 67/67; workspace 1,801 passed, zero failed, 29 environment skips;
  PostgreSQL API 1,139/1,139 without skips; final web 416/416. Types, lint,
  migration smoke, OpenAPI/gettext and query-plan gates pass. Playwright covered
  55 routes at four viewports in both modes (440 captures), plus address
  save/reload/routing/failure/keyboard flows and existing editor states. Acceptance
  boundary/evidence: docs/31-ADMIN_UI_ACCEPTANCE.md. Other product work remains
  separately owned; only this coherent admin milestone is included in its commit.

- Tenancy/performance/bug audit (2026-10-04): source audit recorded in  `docs/30-TENANCY_PERFORMANCE_BUG_AUDIT_PLAN.md`. It identifies the  cross-tenant comment deletion/reaction predicates, unbounded task-health and  broad task projections, correlated admin aggregates, and the long-term typed  tenant-context/API-hook boundary. Runtime/query-plan/browser gates remained  open pending implementation and acceptance.

-  Tenancy/performance implementation (2026-10-04): migration `00082` adds the  scoped comment-parent lookup index. Transaction contexts now reject malformed  or orphaned IDs before pool acquisition; comment writes carry tenant scope;  Network/Site enrichment pages before aggregation; task administration uses  explicit bounded projections, bounded health/history reads, and direct replay  `RETURNING`; durable post-commit hooks cannot turn committed writes into  failures or log payloads. Focused checks pass 52/52. OpenAPI parity is 213/213 and  migration smoke passes through 00082. Repaired generated pnpm links now allow  the complete workspace type and lint gates to pass. The query-plan gate passes  all authorities below 250 ms.

- Tenancy/performance acceptance (2026-10-04): the explicitly authorized reset rebuilt  and reseeded `alumnicommons_platform` through migration `00082`. The repaired  `plugin_operation_command_pkey` is valid; the previously corrupt relation is gone.  Query plans pass under the 250 ms budget, including notification inbox at 0.120 ms.  The PostgreSQL-enabled API suite passes 1,116/1,116; the final workspace suite  passes with API 1,083/1,083 executed plus 29 environment skips and web 392/392.  Authentication rate limiting now carries Network and Site context, and isolated Plugin  invocations drain unawaited host calls before publishing success.

-  Form builder product audit (2026-10-04): root documented the compact  canvas-first editor, unified settings modal, Gravity-style capability  inventory, confirmed field/publish/response-operation gaps, ordered slices,  and required failure/rendered acceptance in `docs/29-FORM_BUILDER_PLAN.md`.  This is a planning milestone; no form-builder implementation or test gate is  claimed complete.

-  Form builder compact/drag slice (2026-10-04): the shared field submission  contract now exposes non-throwing publish issues for editor review. The  builder removed its permanent desktop picker, uses canvas insertion controls,  full-width content-driven layout, clickable field cards, and a unified  settings dialog. Page/container/field native drag paths now share  `moveGroupToParent`/`moveFieldToGroup`, including cross-page moves, cycle  rejection, page reorder, and selected-field resize visibility. Core and Web  focused checks pass; rendered browser acceptance remains open.

-  Startup/migration reliability (2026-10-04): the launcher now opens the Node  listener before applying migrations, keeps `/ready` fail-closed during schema  work, and bounds migration connection, lock, statement, and idle transaction  waits. The local runtime currently serves `/api/v1/info` and `/login`; its  `/ready` endpoint follows the canonical `PLATFORM_URL` environment value and  checks PostgreSQL/worker availability. `PLATFORM_URL` and `MULTISITE` refresh  from the launcher-owned dotenv file without a process restart. `MULTISITE=true` keeps  database-backed tenant routing; `MULTISITE=false` keeps the same database  and resolves its first active Site, with no extra identifier or migration.

-  Dynamic extension workspace goal (2026-10-04): Root owns removal of hardcoded  Plugin/Theme/Language folder paths from build fingerprints, catalog coverage,  and repository fixtures. Extension keys remain manifest identities; folder  locations are discovered from workspace package metadata and validated roots.

-  UI reconciliation (2026-10-04): shared appearance now resolves the saved/system  mode before hydration, remaps common light utility surfaces for dark mode, and  admin navigation/menu hover states use a semantic theme hover surface. Web  lint, focused admin/layout checks, and the full web suite pass (385/385).

-  Managed-worker agent owns supervisor transaction/credential/progress denial and session admission hunks plus supervisor-managed-progress tests; no provider/task ownership. Full denial/duplicate/capacity/cancel/terminal audit precedes composed tests.Read this file for ownership, then the [documentation index](docs/00-DOCUMENTATION_INDEX.md).Completed history is in Git; detailed acceptance belongs in the owning plan.

## Ownership and current acceptance

Latest reconciliation: the composed recovery/queue-control suite is 49/49,Baileys focused lifetime coverage is 34/34, browser notification components are8/8, and authoritative OpenAPI parity is 213/213. `git diff --check` is clean.The expanded affected Core/HTTP/task run is 125/127 with two PostgreSQL skipsand no failures.The plugin/application/supervisor expansion is environment-blocked: 13 casesfail before their assertions because esbuild or isolated workers cannot spawn(`EPERM`); 24 cases pass. One final assertion is a consequence of that startupfailure, not an independent source diagnosis.The post-client-generation workspace type sweep and direct TypeScript childexecution stalled in this Windows environment with no diagnostics; they remainopen gates. Full API/web runners and physical supervisor checks still stop beforetest execution with `spawn EPERM`. Migration 00081 remains unapplied because theconfigured database at `127.0.0.1:55432` is unavailable. Git metadata isread-only, so this coherent dirty milestone cannot be committed or pushed here.

-  Baileys lifetime agent claims managed recovery only: Core connection-task  recover/poll extraction and tests, provider contract/registry wiring, managed  HTTP recovery/router/contracts and tests, two OpenAPI POST recovery operations  plus generated/client hook, dialog/workspace recovery and tests, owning SDK and  operations guide hunks. Recovery reads the current requester's original live  attempt and canonical provider snapshot; never enqueues/restarts or extends its  deadline. Audit authorization/generation/scope/lineage, absent/expired/failed/  cancelled state, offline/storage failures, concurrent/lost recovery responses,  refresh/local override and session reset before focused/root gates. No database,  browser, migration or Git mutation; tests await Root's composed readiness.

-  Managed lifetime agents have returned ownership to Root. Composed audit added  original/result channel binding, database-verified override lineage, current  provider status for rotated-QR replay and producer/worker resource parity.  Connected-before-artifact HTTP/OpenAPI/client/UI reconciliation is authored.  Composed implementation audit is complete: expiry/cancel/late sockets drain;  requester/release/Task lease fence each host effect, queue/storage failures  cannot acknowledge artifacts, exact retries read current QR, reboot cannot  regenerate an attempt, and other channel attempts remain separate. Offline  dependencies fail closed; there is no Plugin reconnect/retry loop. Physical  process, PostgreSQL/query-plan and rendered recovery gates remain required.  The composed recovery/queue-control slice now passes 49/49 focused checks,  including Core/HTTP recovery, queue controls, task authority, and operation  contracts. Baileys lifetime checks pass 34/34 in the final focused run;  earlier broader Baileys evidence remains 48/48. OpenAPI parity is 213/213.  Channel regression 97/99 has  two PostgreSQL skips. Physical progress checks fail before worker startup  (spawn EPERM); full API runner fails to spawn all 244 files, none executed.  Root regression 60/61 retains native Windows inspection failure. Affected lint  found worker cleanup/unused-state issues now corrected; final worker lint passes.  Full web runner also fails to spawn all 112 files. A native in-process probe  passed 366 checks but cannot load four TSX-dependent files without the required  loader; it is not web regression acceptance. All 14 declared workspace type  checks and final API revalidation pass. Affected lint and diff check pass.  Migration81 is unapplied.  Migration status cannot run without DATABASE_URL/MIGRATION_DATABASE_URL.  Browser exact-input recovery across refresh/local override and uncertain-outcome  copy remain source-confirmed work; Core recovery checks do not close this gate.

-  Baileys-lifetime agent now owns the next complete browser recovery slice:  dedicated authorized artifact recovery that never enqueues/restarts, Core  attempt recovery/refactor hunks, provider/registry/HTTP/OpenAPI/client wiring,  dialog/parent flow and tests, SDK/operations documentation. Root retains  reconciliation and gates. Complete source audit before new tests; no database,  browser runtime or Git mutations delegated.  Its pre-test audit also owns an explicit physical-settlement Task marker:  terminal crash/lease failure cannot authorize provider lease preemption.  Pending cancellation proves no child was claimed; actual invoke/drain settlement  records cleanup. Unproven expired attempts use ordinary provider lease expiry,  without an exact-generation preemption claim. OS supervision remains required.

-  Root owns Task administration retry/replay guards and service checks. Outcome:  managed attempts cannot be regenerated through queue controls; raw replay  cannot lose Plugin authority. Audit missing/nonterminal/expired/owned Tasks,  concurrent updates and capacity before tests. Configured database status was  read-only and refused connection at127.0.0.1:55432; no migration was applied.  Queue-control source audit is complete: the retry UPDATE excludes managed  attempts atomically; replay rejects managed and Plugin-authority Tasks before  INSERT. Missing/nonterminal cases and ordinary retry/capacity/error behavior  retain the existing contracts. No timers/storage/network/queues are added;  those failures remain owned by the Task repository and caller transaction.  New checks await browser recovery's composed pre-test gate.

-  Root claims durable managed attempt integration: task repository atomic enqueue,  Task authority validation/migration81, new Core channel attempt service/config  and its checks, installed registry delegation, managed HTTP requester context,  public runtime and separate worker lane, shared progress/host guards, Baileys  socket settlement, connected HTTP/client/UI contract and their checks.  Acceptance: artifact before final socket settlement without heap reuse;  encrypted durable input/artifact, requester/release/lease fences per effect,  bounded separate execution, original expiry, duplicate/retry/response loss,  concurrent admin/disconnect, revoke/update, offline/full/reboot and cleanup.

-  Root also claims Plugin removal's pending-task cleanup predicate/test to include  managed attempts by their existing owner authority. Tombstones and generation  fences deny running effects; task retention remains the queue's single owner.

-  Root additionally claims launcher PID liveness, process matching, startup-lock  ownership and failed-start cleanup plus process tests. Outcome: unknown live  ownership blocks launch/stop and retains lock/process records. Audit dead,  unrelated/reused PID, inaccessible/empty inspection, partial inspection,  permission denial, malformed IDs and cleanup failure before tests. No process  is launched or killed by verification; database/browser operations are excluded.

-  PID ownership pre-test audit is complete: only absent/invalid PIDs are stale;  denied/unknown liveness and blank inspection remain live/unknown. Partial live  records block matching, empty WMIC headers fall through to the existing probe,  lock inspection failure preserves the lock, and failed-start cleanup retains  unverifiable records. Existing start/stop/reuse/health callers share the guard;  no retry/queue is added. Native inspection and actual reboot/runtime remain  separate open gates. Verification mocks liveness and does not send signals.

-  Root owns supervisor/configuration and their checks; operation admission,  application broker/service/tests, pool default, runtime failure/resources,  ProcessResourceSnapshot OpenAPI/client; launcher/build/shortcut helpers/tests;  Core managed-result validator/tests, Marketplace registry/tests and managed  HTTP responses/tests. Owning docs: operations, Plugin guide, architecture,  cutover and roadmap wording. All editing agents have handed back ownership.

-  Outcomes: fresh installed execution with pinned bounded metadata; admission  before pool acquisition with one ordinary slot reserved and one deadline;  direct Node builds and atomic owned shortcuts without Corepack; one bounded  provider response contract, safe inherited reads and local mutation results.

-  Pre-test audits covered cancellation, expiry, malformed/stale/partial inputs,  concurrency/capacity, dependency failure, storage-full and physical settlement.  Admission has no waiting queue/schema: original durable replay owns duplicates  and reboot. Response validation is pure: no socket/storage/retry authority.  Shortcut partial writes preserve publication; unrelated paths fail closed.

-  Current focused evidence: admission 38/38, launcher 41/41, managed responses  22/22. All 15 workspace types passed; final API and affected-file lint pass.  Client drift and OpenAPI parity pass (211/211). Root regression is 60/61;  Windows command-line inspection fails. Channel regression is 104/106 with  two PostgreSQL skips. Final launcher ownership lint passes.

-  Worker isolation had 48/48 focused checks before the final cleanup refactor;  physical revalidation remains required. Resource microprobes and their limits  are in [the cutover plan](docs/26-NODE_REACT_CUTOVER_PLAN.md); neither proves  whole-product performance parity. Raw hostile IPC, OS/browser trust remain open.

-  The authored managed Task lane and explicit owned work address pairing's  artifact-before-socket-settlement lifetime; physical acceptance is still open.  Launcher guards now retain unreadable live lock/process  ownership; actual native inspection/runtime acceptance remains open. Required  pairing integration and all remaining acceptance are in the cutover plan.

-  Full API source runner cannot spawn (EPERM, 216 files, none executed); Vite  production compilation also cannot spawn. Git metadata is read-only in the  current permission profile: current work is uncommitted/unpushed. These gates  are open; prior baseline evidence does not apply to the dirty implementation.

-  Root retains durable operation recovery reconciliation (commands, HTTP/SDK,  witnesses/receipts/effects, cache staging, migrations79–80 and browser/catalog  consumers), log/cutover evidence and ignored output/settings-verification and  output/playwright. Serialize database/build/browser work and preserve unrelated  dirty work and protected data.

-  Isolated PostgreSQL fixtures remain intact: the permanent fixture root Site  cannot be deleted; temporary requester/receipt were removed. Never bypass  that database invariant. Rendered recovery, witness plans, reboot/restore,  lifecycle, security and comparative/resource gates remain unaccepted.

## Verified baseline (`963ebbd1`, before current dirty changes)- Operation admission, effects and authorized receipt settlement now share one  transaction. Both browser surfaces persist exact original scoped commands;  storage failures fail closed. Recovery is session-local.

-  Focused browser 18/18, corrected server 34/34, real PostgreSQL rollback and  concurrent replay 2/2, supervisor/live-content 12/12 and root tooling 52/52 pass.  Workspace types/lint and production build pass; generated OpenAPI has no drift.

-  Full workspace regression passes: API 1028/1028, web 384/384 and all remaining  package suites, with zero skips. Catalog checks pass 4/4; saved suite exit is 0.

-  Clean reset/seed passes all 80 migrations. Restricted-role ledger query plans  pass with 4096 rolled-back fixture rows, indexed paths and no disk spill.

-  Ponytail 4.10.1 is installed/enabled in the Codex cache; no project dependency.

## Current acceptance evidence (2026-10-03)- PostgreSQL 18 disposable cluster at `127.0.0.1:55432` passed constrained  resource checks (`max_connections=40`, `shared_buffers=64MB`, `work_mem=2MB`,  parallel workers bounded, JIT off). Clean migration reset/seed and migration  smoke passed all migrations through `00081_managed_connection_tasks.sql`.

-  Restricted query-plan gate passed all 11 seeded authorities under  `app_runtime`: maximum execution time 42.039 ms, no disk sort and no  unexplained sequential scan over 1,000 rows. The gate explicitly sets the  runtime role before planning.

-  Full API regression passed **1,096/1,096**, zero failures and zero skips in  `output/settings-verification/api-full-seeded-final4.log`. Full web regression  passed **385/385** in `web-full-final.log`. OpenAPI parity is 213/213.

-  Workspace type sweep passed all 15 packages in  `workspace-types-unrestricted.log`; production web build passed client and SSR  compilation. Physical supervisor/worker acceptance passed 31/31 and launcher  reboot/ownership checks passed 41/41. `platform doctor` passes the resource,  database, environment and Node checks.

-  The local PostgreSQL cluster is intentionally disposable and ignored by Git;  no installed service was stopped or reloaded. Real OS reboot, backup/restore,  live provider pairing, complete rendered recovery and whole-product resource  comparison remain separate cutover gates.

## Next acceptance- Finish final regression and rendered Settings/Analyzer/record recovery, Record  witness query plans and resource checks. Commit/push verified coherent work.

-  Complete final acceptance of fresh installed-worker execution and interactive  operation database admission; both are authored and have focused evidence.

-  Complete remaining lifecycle, reboot/restore, security and whole-product  comparative/resource gates in [the cutover plan](docs/26-NODE_REACT_CUTOVER_PLAN.md).  The cutover remains unaccepted.

-  Root owns ignored output/playwright/dashboard-audit driver and evidence: read-only authenticated screen/navigation audit across four viewports; no business-data mutations. Recovery and CRUD journeys remain separate open gates.

-  Dashboard browser audit: Playwright CLI login succeeded; 12 Site-admin routes passed 48 rendering checks across 1920x1080, 1440x900, 1024x768 and 390x844, with zero recorded HTTP errors, console/page errors, alerts or page overflow. Evidence: ignored output/playwright/dashboard-audit/screens.json and screenshots. This proves read-only rendering and initial Tab focus only; CRUD, complete keyboard/accessibility, Network/Platform and fault recovery remain open. Broader attempts repeatedly lost the CLI browser session; listener remains live on port 3000. Preserve in-progress broker hardening edits; no code staging or test overlap.

-  Root added the documented public Profile self-edit journey at `/me`: schema-driven answers load from and save through the revisioned `members/me/fields` contract, repeat identities are preserved, and unauthorized, unavailable, conflict, retry, dirty, pending and success states are rendered. The member navigation exposes the route. Web typecheck passes; the affected web suite passes 385/385 after adding the new catalog messages. Full browser/rendered acceptance, database-backed profile mutation, and commit/push remain open because the current environment has unrelated dirty work and those gates were not run.

-  Root claims web/src/components/fields/fieldBuilderModel.ts and its tests, FieldSchemaBuilder.tsx and its tests. Outcome: identity-safe duplication/removal, valid dependent references, current-page insertion and override-safe authoring. Audit missing/stale selections, nested groups, cancellation, duplicate identities, repeated conditions and references before tests. Pure edits have no queue/storage/network/reboot effects; owning revisioned APIs retain offline/conflict/storage recovery. Existing workspace-extension edits stay with their owner.

### Form builder search and page drag follow-up — 2026-10-04The editor now writes a native page key during page drag, so page tab dropsreorder the schema instead of being treated as empty drops. The form switcheruses a bounded, debounced server search while preserving the compact initiallist; localized search loading and failure states are covered by the catalogtests. Focused editor, Forms, localization, and web type checks pass. Saveconflict compare/reload and response operations remain open in the plan.
### Form builder search and page drag follow-up — 2026-10-04

The editor now writes a native page key during page drag, so page tab drops
reorder the schema instead of being treated as empty drops. The form switcher
uses a bounded, debounced server search while preserving the compact initial
list; localized search loading and failure states are covered by the catalog
tests. Focused editor, Forms, localization, and web type checks pass. Save
conflict compare/reload and response operations remain open in the plan.

### Form confirmation modes — 2026-10-04

Forms now carry an optional, revisioned confirmation configuration through the
existing `form_meta` authority. Message, page, and redirect modes are bounded
and validated by the API, represented in OpenAPI/generated client types, and
editable from the unified settings modal. Existing forms without the metadata
fall back to the legacy confirmation message. API form tests, web localization
and editor checks, OpenAPI drift, gettext coverage, and the 392-test web suite
pass. Conditional confirmations, notifications, and response detail remain
open slices.

### Form notification configuration — 2026-10-04

Forms now persist up to twenty bounded notification definitions (enabled state,
recipients, subject, and body) in the existing `form_meta` authority. The
configuration participates in revisions and stale-write detection, has strict
API/OpenAPI validation, and is editable from the unified Settings modal. The
existing Forms submission hook and Core notification outbox remain the delivery
boundary; no second queue was introduced. Forms tests, web localization/type
checks, and generated contract checks pass.

### Form response operations - 2026-10-04

Root owns the Forms service search-forwarding hunk, response search repository
tests, definition-file validation/export helpers and editor import lifetime,
response CSV reuse, their tests and catalog entries. Acceptance: search reaches
both count/list with identical tenant filters; malformed/oversized/stale imports
leave drafts intact; exported definitions omit persisted identities. Pure file
operations have no database/queue effects; API revision and capability checks
remain authoritative at save. Browser and full workspace gates remain open.

Response operations now include capability-authorized detail reads, bounded server-side search by submission key or submitter, pagination, retryable detail loading, and visible CSV export. The editor also supports bounded JSON definition export/import while retaining the current identity and revision. The search contract is validated, documented in OpenAPI, and covered by API and web checks. Retention/deletion, audit history, duplication, and templates remain open.

Resize handles now use direct pointer interaction on the selected field's right edge and bottom-right corner, with bounded grid snapping and keyboard controls. The old range slider is removed; web typecheck and the full web regression suite pass.

Form settings and Entries now use URL-addressable full screens with the shared builder header. Confirmations now persist an ordered bounded rule list with all/any field conditions, and the public form selects the first matching confirmation after submission. API validation, OpenAPI, definition import/export, and focused web/API checks pass.

Publish review now opens even when the shared field capability validator finds issues, lists the affected field keys and issue codes, and disables publishing until the schema is supported. The validator remains shared with runtime submission checks.

Root owns Forms duplication controls/helper and confirmation metadata codec.
Confirmed and fixed: conditional rules discarded the default redirect/page;
duplicate action was disabled and submitted a foreign schema identity. Copies
now reuse validated portable definitions and retain a known destination during
same-session update retries. Atomic creation replay across ambiguous network
outcomes/reboots and rendered browser acceptance remain open; duplication is
not yet accepted as complete. Metadata round-trip and clone identity tests
cover the corrected paths. Web regression: 396 passed; API regression:
1088 passed, 29 database-dependent skips; root tests: 67 passed. Web/API
typechecks pass. Existing listener probes return 200 at /ready, /api/v1/info,
and /login. Database integration and rendered browser acceptance remain open.

Root claims conditional confirmation validation, import validation, rule editor
and runtime selection helpers/tests. Acceptance: unique keys, bounded rules,
valid schema references, Core condition semantics, reorder controls and default
fallback; empty draft rules must not intercept all responses. Submission retry
must keep the confirmation from its submitted snapshot. No new storage or queue.
Implemented: Core matching and typed answer comparisons, safe empty-operator
transitions, UUID rule identities, bounded conditions, missing-field validation,
and reorder controls. Pure rules add no queue/storage/expiry lifecycle; existing
revisioned save and submission replay retain authorization/tenant boundaries.
Web suite: 402 passed; focused API checks, web/API types and gettext pass.
API regression encountered the previously observed supervisor-settlement saturated
host admission failure; the terminal summary was unavailable after output
truncation. OpenAPI operations: 214/214. Browser acceptance remains open.

Root claims shared Forms header extraction, Entries navigation and editor page
URL selection. Acceptance: one header layout/switcher/settings menu, actual
page names, URL-addressable page selection and no misleading save action on
read-only responses. Query failure retains retry states; unknown page keys
fall back to the first available page. No new write/storage lifecycle.

Shared header implemented: searchable switcher and settings menu reused on
Entries, actual page links select the builder page, and read-only Save is
disabled. Focused UI/catalog checks: 7 passed; web types and scoped lint pass.
Catalog recovery retained all 1307 compiled messages byte-for-byte before
adding ten missing Site-address translations found by coverage. Full workspace
regression passed across 18 projects: API 1093 passed/29 database skips, web
409 passed, root 67 passed; OpenAPI 214/214. The prior supervisor failure
did not recur. Browser/authenticated rendering and database integration
acceptance remain open, as do the broader feature-plan gaps.

Root claims Forms transactional notification queue helper/repository hunk,
notification validation keys, and Core prepared delivery optional-recipient
binding hunks/tests. Acceptance: configured enabled notices queue with the
response transaction, stable keys, no replay duplication, no recipient inbox
misbinding, and rollback on unavailable channel, full queue or storage failure.
Existing Core outbox owns leases, retry, timeout, reboot and cleanup; no new
queue/schema. Missing configuration queues nothing; stale saves remain rejected.
Merge tags, routing conditions and attachments remain subsequent plan work.

Notification destination constraints also claim FormNotification.to OpenAPI
format/uniqueness and the corresponding generated client. API has no configured
lint gate; web lint uses its package-owned configuration.

Root also claims portable notification import destination/subject size bounds
to match the updated HTTP contract. Transport normalization remains Core-owned.

Transactional notification queue implemented with delivery-only external
recipients, stable keys, encrypted payloads, and reservation failures aborting
the response transaction. Focused checks: 53 passed; final web 410/root 67
passed. API regression: 1099 passed, 29 database skips, one unrelated known
supervisor-settlement admission failure. API/web types, scoped web lint,
OpenAPI generation drift and 214/214 operations pass. Database-backed RLS/
rollback and rendered browser acceptance remain open; the goal is active.

Root claims conditional notification types/OpenAPI/client, API group validation,
submission snapshot values/routing, shared Core text comparison matcher, web
condition editor reuse/import and focused tests. Acceptance: optional routing
uses all/any rules against normalized persisted answers; empty condition lists
match nothing; absent routing remains unconditional. Bounds, removed references
and malformed config reject save/import/runtime. Replays enqueue nothing;
reservation failure still aborts the same transaction. Existing outbox owns
offline/reconnect, retry, queue/storage capacity, reboot, expiry and cleanup;
pure matching adds no lifecycle. Merge tags require Core plain-text template
support and remain subsequent work, along with browser/database acceptance.

Root also claims notification metadata decoding and round-trip/failure tests:
malformed persisted configuration must fail closed, rather than dropping rules.

Root also claims respondent projection in FormsService.getPublished and its
privacy test: delivery recipients/config remain admin-only for every actor.

Conditional notification routing and private respondent projection implemented.
Focused checks: API 26 + service 12, Core matching 5, web/import/localization 17
passed. Full workspace passed: API 1106 passed/29 database skips, web 416;
root 67 passed. API/web/Core types, scoped web lint, catalog and OpenAPI client
drift checks pass; OpenAPI operations 214/214.
The prior supervisor admission failure did not recur. Browser and database
acceptance, merge tags, attachments and broader feature-plan gaps remain open.

Root claims Core template parser plain-text compile/render hunks and new parser
tests; Forms API validation/notification rendering hunks and tests. Acceptance:
shared expression grammar, bounded source/output, allowlisted fields, literal
text preserved, no recursive answer expansion or inherited-property lookup.
Missing values render empty; invalid references reject save/import. Delivery
uses the normalized transaction snapshot and existing rollback/replay lifecycle.
Browser acceptance and the broader feature plan remain open.

Notification UI agent claims web Forms templateModel helper/tests, portable
definition message/subject/body validation, EmbeddedForm submitted confirmation
rendering, and reusable settings merge-tag hints/catalog strings. Root owns
Core grammar/API policy; web allows only form.name/form.id and literal existing
field keys. Render bounded text once from the submitted values; URLs/recipients
stay literal. No tests until root confirms the complete slice audit.

Root also claims merge-tag text semantics/limit descriptions in Form schemas
and generated OpenAPI client. The stale confirmation_message limit was 1000
in OpenAPI versus 4000 in validation; align the HTTP contract to 4000.

Merge-tag slice pre-test audit complete: normal/all message surfaces, omitted
projected fields, primitive/repeated values, removed/malformed references,
large/nonfinite output, inherited properties and recursive expansion covered.
Pure rendering has no separate offline, expiry, queue or cleanup lifecycle.
Save/reload/replay and transactional reservation retain existing ownership;
render failure preserves web answers or aborts notification reservation.

Root claims Forms acceptance evidence paragraphs in this log and docs/29.
Rendered current Forms builder/settings/confirmations/notifications/PDF/Entries:
24 screens across required four sizes, no page overflow or runtime errors.
Opened merge-tag panels and inspected mobile/desktop captures. Confirmation
merge-tag message saved/reloaded; original message restored through UI.
Direct API restoration lacked request authorization and returned403; UI recovery
succeeded. Full regression is running with a durable exit marker. Drag/drop,
resize, conditional submission/delivery and broader feature gates remain open.

Root claims MergeTagHints accordion composition hunk: use shared Accordion
primitives after full regression rejected local details/summary markup.

Full regression found one local-accordion violation in merge-tag hints; fixed
with shared primitives. Focused3, scoped lint and web types passed. Repeated
24-screen browser pass after fix has no overflow/runtime errors. Full rerun
is live; durable result is output/forms-fixed-regression.exit when terminal.

Root claims fieldBuilderModel width snapping helper/test and FieldResizeHandle
pointer state/cancel/ARIA hunks. Acceptance: proportional 12-column pointer
resize, bounded nearest allowed width, cancellation restores initial width,
keyboard retains existing discrete widths. No persistence/lifecycle authority
changes; existing form save/revision handles retry and reload.

Full post-fix workspace regression completed: API 1110 passed with 29
DATABASE_URL environment skips, web 421 passed, zero failures; root and all
other workspace projects passed. OpenAPI/gettext/types/lint gates pass.
The four-viewport Forms render pass remains 24 screens, no overflow/runtime
errors. The focused resize model suite is 22/22; keyboard browser resize
interaction was attempted but produced no durable output, so pointer/keyboard
rendered resize acceptance remains open.

Browser persistence acceptance now covered field insertion: authenticated
UI picker added Name, inspector Apply closed the modal, Save form persisted one
field, API read confirmed it, and an authorized UI-compatible restore returned
200 with the original empty schema. Resize gesture script was inconclusive
while the server was settling; model and keyboard focused tests remain green.

Root claims stale-draft page insertion fix in FieldSchemaBuilder and
FormEditorWorkspace. Browser reproduction: after adding Name and applying its
inspector, the page toolbar dropped the unsaved field; latestDefinition and
latestDraft refs now ensure sequential picker/page actions compose over the
latest schema. Focused web builder/editor tests:24/24; web types/lint pass.
A live server cache still showed the old behavior during one reproduction, so
post-reload browser confirmation remains required after the next dev restart.

Form builder browser clarification: sequential Name insertion followed by Page 2 creation retained the field on Page 1; the active canvas intentionally showed the new empty page. Latest form commits are pushed on feat/node-react-cutover.

Response export milestone completed: the Entries export now uses the authorized paginated response/detail APIs to export all matching answers with bounded cancellation and failure recovery. Focused tests 3/3, full workspace API 1110 passed with 29 database skips, web 423 passed, OpenAPI 214/214, and 24-screen four-viewport Forms browser acceptance passed without overflow/runtime errors.

Root claims Save and Continue migration 00084, Core partial-validation options and Forms draft service/repository/contracts/UI hunks. Slice is in progress: client-owned resume identity, member/tenant authorization, locked schema validation, bounded retention/capacity and reload recovery. No completion claim until expiry/concurrency/cleanup, UI configuration, database and browser gates pass. Root also claims Entries export invocation/cancellation/formula-escaping corrections; previous rendered screen evidence did not validate downloads.

Save and Continue current state: migration 00084 and generated draft operations, client-owned token/header transport, locked-schema partial validation, bounded member draft admission, fragment-based resume UI and immutable database expiry are implemented but not accepted. API/web typechecks pass. Open gates: configuration/translations, optimistic concurrent draft revision, scheduled expiry cleanup and completed-submission cleanup, immutable token expiry after cleanup, database/RLS/query-plan acceptance, runtime/browser save/resume/retry and full regression. No draft milestone has been pushed. Entries export correction focused tests pass 4/4; browser download acceptance remains open.

Root additionally claims notification worker import/task-registration/schedule hunks for Forms-owned bounded draft expiry maintenance. Reuse the shared task queue and taskWorker RLS; no second timer/queue authority.

Root owns Entries export follow-up only while draft completion is delegated. Export audit covers bounded 5,000 responses/16MiB/120s, changed pagination and duplicate detection, single in-flight operation, cancellation/unmount/form navigation, retry without partial download, formula-safe CSV and object URL cleanup. No server writes, queue, retention or reboot lifecycle is added; existing scoped read APIs own authorization/tenancy. Browser download, focused and full regression gates remain open.

Export follow-up and missing committed-script dependencies are verified in an
isolated HEAD checkout: root65, API1093 passed/29 database environment skips,
web424, full workspace/types/lint/build and OpenAPI214/214 pass. Six focused
workspace/configuration checks pass; AdminEnvironment's existing multisite
contract now has its producer and typed test fixture. Browser uses one reused
authenticated context: live authorized empty response read200, controlled105
responses downloaded through two pages at all four viewports with keyboard,
no overflow/runtime errors. Failure/retry/cancel/deadline/duplicate/partial/
changing-page/size limits pass; evidence under output/playwright. This closes
the export invocation fix, not draft saving or remaining runtime balance work.
