# Form Builder Product and Delivery Plan

Ready-library research and proposed adoption gates are in the
[builder library evaluation](34-BUILDER_LIBRARY_EVALUATION_PLAN.md). This document
continues to own Forms capabilities and acceptance.

## Bounded outcome

The Site administrator can create, configure, publish, preview, and operate a
form from one compact, accessible workspace. The canvas owns layout authoring;
secondary settings and Entries use URL-addressable full screens with the same
builder header; every publishable field is
validated by the same contract used by the runtime. Form definitions and
submissions remain Forms Plugin data, while reusable field behavior remains in
Core and integrations remain Plugin-owned.

This plan covers the editor, form configuration, submission operations, and the
extension points needed for Gravity-style capabilities. It does not make
payments, CRM providers, or other third-party integrations Core behavior.

## Current state and confirmed defects

The editor has a responsive add-field dialog, page tabs, a modal field
inspector, containers, repeaters, conditional field actions, a PDF preview, and
revision-aware saves. The canvas is now content-driven and no longer reserves a
persistent desktop field-library column.

Current behavior and remaining gaps:

1. The capability matrix now drives publish review through the same
   `fieldSubmissionSchemaIssues` contract used by runtime submission validation;
   unsupported fields are listed by field key before publish.
2. Publish review remains intentionally blocked until the shared capability
   validator reports no issues and at least one field exists.
3. Drag-created fields and clickable field cards now use the shared inspector
   selection flow; remaining polish is keyboard drag feedback.
4. Confirmations persist a default message, page, or redirect plus up to 20
   ordered conditional rules. Each rule supports all/any matching across
   bounded field conditions, and the public form selects the first matching
   response. Rules use Core condition semantics, empty draft rules do not match,
   and ordering is editable. Duplicate keys, removed-field references and
   oversized condition lists are rejected on save/import. Submission retries
   retain their selected confirmation snapshot. Messages support bounded
   plain-text form/field merge tags. Selection uses accepted
   server answers and atomically persists an immutable owner-only receipt.
   Replay compares the original request before mutable form/schema validation;
   authenticated receipt lookup survives edits and archiving. The browser keeps
   a submission key before dispatch and treats lost/partial receipts as uncertain,
   with lookup, identical retry, cancellation and explicit new-response recovery.
   Recovered redirects offer Continue to avoid reload loops. Historical responses
   without a snapshot report unavailability instead of inventing old confirmation.
   Focused, PostgreSQL, rendered and full regression gates pass. Runtime receipt
   privileges explicitly replace bootstrap defaults with SELECT/INSERT only;
   offline submission never silently dispatches on reconnect. Browser acceptance
   includes owner lookup, archive/edit, all/any/repeat, lost/partial receipt,
   double-submit, retry, cancellation, deadlines and redirect recovery at four widths.
5. Notifications support bounded recipients and optional all/any routing
   against normalized submission answers. Core outbox reservations share the
   response transaction, and replay does not enqueue again. Private delivery
   configuration is omitted from respondent definitions. Subjects and bodies
   support form/field merge tags from normalized answers. Attachments,
   partial entries remain open. Private attachments now use an owner-scoped
   Forms metadata authority, Core private object storage, replay-safe uploads,
   draft/receipt validation and claims, authenticated bounded downloads,
   redaction cleanup, tombstones, and reboot recovery. Spam protection now supports a persisted,
   opt-in honeypot trap that rejects filled hidden fields before receipt,
   answer, audit, or notification writes; definition import/export preserves
   the setting. Respondent preview now uses
   the shared renderer and field validation without durable submission/delivery.
6. Responses now have an authorized detail view, bounded server-side search,
   pagination, and visible CSV export. The editor also supports bounded JSON
   definition export/import while preserving the current form identity and
   revision. Duplication atomically copies the saved settings and schema into an
   independent draft without entries, saved responses or counters. Owner-bound
   commands retain immutable 24-hour expiry and bounded cleanup; exact retries
   return the current authorized destination after source edits or deletion.
   A URL fragment carries only source/key identity before dispatch. Reload,
   explicit retry, cancellation, deadline and lost/partial replies preserve
   recovery without reconnect writes. Deleted destinations fail closed.
   Ordinary creation now requires a durable command with its original name;
   owner-only read recovery and the browser creation dialog are implemented,
   with PostgreSQL, rendered and full regression acceptance passing.
   Creation and duplication share admission, expiry and maintenance. Reload
   stores only identity in the fragment and performs a read; an unconfirmed
   lookup keeps the request for explicit retry with the original name.
   Browser-safe Core validation rejects partial replies; Unicode definition
   import survives save/reload. Starter templates use the Plugin-owned versioned
   catalog and the existing atomic creation transaction; template identity joins
   the original name in command replay validation and reload recovery.
   Contact, Feedback and Registration pass creation/reload, publishing, responses
   and Entries at four widths. Lost/partial replies recover without automatic
   writes; unavailable catalogs retain blank-form creation and explicit retry.
   Retention, scoped answer redaction and append-only audit history are
   accepted through migration94, with scoped deletion, immutable headers, replay
   protection, bounded retention batches and rendered recovery checks.
   Owner-scoped reusable templates now save durable JSON schemas and create
   independent drafts. Identical save retries recover the saved template;
   changed same-name definitions conflict. PostgreSQL serializes admission at
   97 custom templates per Site/owner so all retained templates fit the picker.
   Reuse removes source group/field IDs through the existing duplication contract.
   Four-width rendered save/reload/reuse/delete and failure recovery pass;
   PostgreSQL final-slot races and identical retries at capacity also pass.
7. The form switcher now uses a debounced server-side search instead of
   filtering only its first 100 loaded forms. Save conflicts now expose a
   reload-server-version action; a side-by-side compare remains future work.
8. Field, container, and page drag/drop now share bounded move operations,
   including cross-page moves and cycle rejection. Selected fields use direct
   square edge/corner resize handles, keyboard arrows/Home/End and cancellation
   rollback. Redundant step buttons and width badges are removed.
9. Zero-visible-field submissions persist an immutable receipt with no answer
   rows. Core still enforces visible required fields. Shared response summaries
   include receipt-only entries in counts, search, pagination, detail and CSV;
   nonempty entries appear once. Entries details use `?response=<key>` and survive
   reload, Back and list filtering. Exact-Site admin reads and private trigger
   checks protect historical keys and reject cross-owner answer attachment.
   Draft completion, conditional confirmations, notification rollback/retry and
   replay use the same response transaction.
10. The density revision removes tall populated-page insertion zones, nested
    container indentation, oversized field tiles and the second settings sidebar.
    Canvas and focused settings use the named Site content width; section
    navigation wraps above settings, paired General fields stack on mobile, and
    conditional confirmations/notifications use native disclosures. Page settings
    remains square and tablet pages retain their own row. Public Site design
    settings feed semantic aliases without requiring Settings permission. Four-viewport
    acceptance covers empty/populated/selected/nested states, dialogs, expanded
    rule editing, Entries, preview and the shared Profile/Post field builders.
    Nested runtime containers now span their owning grid row.

## Compact editor target

- Remove the permanent desktop field-picker column.
- Add a shared `+` insertion affordance after the last field, between fields on
  hover/focus, and inside empty pages/containers.
- Open one searchable, keyboard-safe picker dialog from every insertion point.
- Keep drag-and-drop as an enhancement; clicking a palette item must always
  work.
- Make a field card the edit target and retain explicit settings, duplicate,
  resize, and delete actions.
- Support native drag-and-drop for fields, containers, and pages, including
  cross-page moves, sibling/container moves, cycle rejection, and stable
  selection after a move.
- Keep resize controls visible for the selected field and apply bounded 12-column
  widths through the shared builder model.
- Replace the full-viewport canvas minimum with content-driven growth and a
  bounded empty-state drop zone.
- Keep the top toolbar limited to form switcher, pages, add, Settings, Entries,
  Preview, and Save.

## Unified settings surface

Settings and Entries are full screens with the shared builder header and
URL-addressable sections. The shared header owns layout, searchable form
switching and settings navigation. Entries links to actual schema pages using
`?page=<key>`; its save control is disabled because responses are read-only.
Builder, settings and Entries share four-viewport rendered acceptance.


- General: name, description, status, submit button.
- Layout and behavior: pages, progress, limits, scheduling, save-and-continue.
- Confirmations: message, page, redirect, conditions, fallback.
- Notifications: recipients, subject, body, merge tags, attachments, routing.
- Security and privacy: consent, spam protection, retention, redaction.
- Integrations and hooks: provider feeds, webhooks, and Plugin-owned actions.
- PDF/export and advanced options.

Use `?section=settings|confirmations|notifications|pdf` (or the equivalent
stable route state) so
refresh, browser history, support links, and keyboard navigation preserve the
open section.

## Gravity-style capability inventory

Gravity Forms' official feature inventory covers drag-and-drop, multi-column
layouts, responsive/accessibility behavior, templates, pagination, conditional
logic, save-and-continue, field types, calculations, file uploads, merge tags,
import/export, REST/API access, data routing, and hooks. Its extended surface
includes notifications, conditional confirmations, partial entries,
conversational forms, geolocation, signatures, chained selects, surveys,
quizzes, polls, registration, post creation, payments, spam protection, and
add-on integrations. Use the [official feature inventory](https://www.gravityforms.com/features/),
[confirmations and notifications guide](https://docs.gravityforms.com/confirmations-and-notifications/),
and [Save and Continue guide](https://docs.gravityforms.com/save-continue-gravity-forms/)
as comparative references, not as a reason to move WordPress-specific behavior
into Core.

| Capability tier | Platform plan |
| --- | --- |
| Builder foundation | Picker dialog, insertion points, pages, columns, containers, repeaters, inspector, conditional visibility, responsive accessible rendering |
| Form behavior | Confirmation modes, notifications, validation messages, submit limits, scheduling, save-and-continue, partial drafts, spam protection |
| Data operations | Response detail, search/filter, export, retention, deletion, audit trail, definition import/export, duplication |
| Authoring acceleration | Starter templates, reusable presets, recent/favorite fields, preview, embed instructions |
| Extension surface | Provider registry, webhooks, data routing, merge tags, Plugin-owned feeds/actions/filters |
| Optional add-ons | Payments, signatures, geolocation, conversational mode, surveys, quizzes, polls, registration, post creation |

## Ordered implementation slices

Respondent file uploads must use private Forms metadata and the existing Core
object store under a private root, with owner/Site/field/occurrence validation
and atomic response claims. The public assets service is not a private download
authority; its recovery scanner also cannot own Forms attachments. Shared
multipart ingress now bounds bytes and parts before native parsing, rejects
duplicate/unknown/missing fields and stops canceled reads before mutation.
The main dispatcher now includes the registered administrative upload operation.
Private storage, draft/receipt ownership, expiry/redaction cleanup, downloads
and the runtime picker remain required before enabling file publication.
File capability must stay opt-in to a host with a private upload/validation
adapter; enabling Forms uploads must not enable unsupported Profile/Post
persistence through the shared field validator. Upload ingress passes focused28,
full API1198 (39 existing environment skips)/Web427, root68, types/lint,
OpenAPI/client drift, isolated build and live upload/read/purge acceptance.
The owned asset is removed; no UI composition or database query was changed.

### Slice 0 — Capability contract and publish review

Owner: Core field + Forms Plugin. Define a field capability matrix and expose
structured field-keyed issues. Reuse the validator in the editor, API, publish
review, and public runtime. Decide which fields are supported now, which are
Plugin-provided, and which are hidden until implemented. Update OpenAPI,
generated clients, translations, and tests together.

### Slice 1 — Canvas-first authoring

Owner: Web shared field builder. Remove the desktop sidebar, add insertion
affordances and the picker dialog, make cards clickable, unify click/drag
creation, and correct canvas height and empty states. Preserve page/container
selection, drag reorder, keyboard operation, responsive behavior, and deep links.

### Slice 2 — Settings, confirmations, and preview

Owner: Forms Plugin + Web. Use URL-addressable full settings screens with
the shared builder header. Add confirmation type, conditions, merge tags, default fallback,
and respondent preview. Keep PDF export as a separate action inside the same
settings surface.

### Slice 3 — Notifications and durable progress

Owner: Core notification outbox + Forms Plugin. Add notification records,
events, recipients, routing, retry state, save-and-continue tokens, partial
entry retention, and privacy controls. Do not create a second queue or delivery
authority.

### Slice 4 — Response and definition operations

Owner: Forms Plugin. Add response detail, filters, search, export, retention,
deletion, audit history, form duplication, definition import/export, templates,
and restore/revision workflows.

Scheduling and total response limits pass final regression and four-width
rendered acceptance. Nullable UTC opens/closes and a bounded total cap
participate in definition revision, replacement, copy and version2 portable
import/export. A database guard serializes the last slot across all owners,
counting empty-answer receipts and historical keys once without revealing other
owners. Accepted receipt replay precedes current admission; drafts reserve no
slots. Public reason states keep answers readable and block new writes, with an
explicit availability check. Unchanged-definition drafts remain readable after
timed closure or filling the cap; configuration edits retain the existing stale
draft revision conflict. Stale-draft recovery now preserves only provenance-
matched current answers through a read-only explicit review; incompatible or
legacy answers are omitted and the original optimistic version remains fenced
until an explicit save. Same-page receipt fragment navigation restores accepted
results by GET after closure without another write. API1209 PostgreSQL tests,
Web447, migration93,
OpenAPI220/220, types/lint/build/client/catalog and 40 rendered states pass.
Runtime recheck passes400 requests with unchanged thresholds; the earlier health
timing failure and successful recheck are retained under ignored output/.

### Slice 5 — Extension and add-on capabilities

Owner: Plugin registry owners. Add provider-backed webhooks, CRM/data routing,
merge-tag providers, and optional payment/signature/geolocation/conversational
modules only after their contracts, authorization, tenancy, resource limits,
and failure recovery are defined.

## Required state and failure coverage

Each slice must audit normal, offline, stale revision, missing/deleted field,
partial draft, reconnect, retry, duplicate submission, concurrent edit,
queue-full, storage-full, reboot, timeout, cancellation, dependency failure,
malformed input, denied access, tenant isolation, expiry, and cleanup. The
acceptance record must state why a case is not applicable rather than silently
omitting it.

For the editor, verify unsaved changes, modal cancel/apply, picker cancellation,
empty-page recovery, invalid field capability, publish rejection, save conflict,
reload/compare, keyboard focus trapping, and four viewport render checks.
For notifications/uploads/progress, verify idempotency, uncertain outcomes,
retry ownership, expired tokens, retention cleanup, and no duplicate delivery.

## Acceptance gates

Run focused Core/Forms/Web checks only after the complete slice audit, then the
full workspace regression, types, lint, build, OpenAPI/client drift, migration
and query-plan checks where applicable, and rendered Playwright acceptance at
1920x1080, 1440x900, 1024x768, and 390x844. Browser evidence must include
before/after snapshots, keyboard flow, overflow, console, and failed-request
checks. A partial test pass, API-only implementation, or source-presence check
does not close a slice.

Configured enabled email notifications reserve Core outbox deliveries inside
the response transaction. A failed reservation rolls back the response; replay
does not enqueue again. Delivery-only recipients have no inbox user binding.
Existing Core resource/lease/retry and cleanup policies apply. Database
integration and rendered acceptance remain open.

Notification routing reuses Core typed condition matching and the shared
all/any editor. Rules use normalized persisted answers; repeaters aggregate
occurrences for collection matching. Empty groups match nothing, omitted
routing sends unconditionally, and removed references are rejected on save/
import. Metadata validation rejects corrupt rules rather than dropping them.
Messages use Core plain-text interpolation with form.name, form.id and
field("field-key") tags. Unknown/removed references reject save/import; missing
values render empty, repeated values join deterministically, and answer text
is not recursively parsed. Output is bounded; notification expansion failure
aborts the submission transaction. Confirmation rendering errors retain the
respondent answers for retry. URLs and recipients remain literal validated
destinations. Richer providers and database/rendered acceptance remain open.

Respondent form definitions omit administrator notification recipients,
message configuration and routing. Administrator definition reads retain
them; respondent projection keeps the authoritative revision for submission.

## Current acceptance

The canvas has no duplicate instruction/Add field row or reserved field-picker
column. Mouse and touch gestures cover field/container reorder, nesting and
cross-page moves; page reorder retains the selected page and URL. Separate drag
kinds preserve imported keys even when field and container identities overlap.
Raw insertion boundaries include hidden fields. Shared moves reject malformed
indexes, cycles, repeat/step conflicts and Core nesting-limit violations.
Keyboard placement is available through inspector parent/position controls.

Resize uses direct square edge/corner handles and bounded grid widths; pointer,
Home/End/arrows, Escape rollback and save/reload pass rendered assertions.
Palette-to-page drops persist. Edits made during an in-flight save survive its
response at the new revision; duplicate saves remain disabled, leaving the form
is guarded, and page/settings navigation preserves the draft. Initial deep links
survive loading; switching form identity resets editor and Entries local state.

Playwright uses one authenticated context, the committed browser configuration,
owned disposable fixtures and all four required viewports. Builder, General,
Confirmations, Notifications, PDF and Entries pass overflow and runtime checks
(24 screens plus 12 inspector/picker dialogs); evidence remains ignored under
output/playwright. Form switching resets drafts correctly. Pending-save
navigation rejection, later-edit recovery, mouse/touch drag and resize have
explicit gesture assertions. No new persistent queue/storage lifecycle is added;
offline/conflict/timeout/dependency failures retain unsaved changes and ordinary
save retry. Reboot/unload uses the existing unsaved-change warning; cancelled
pointer work restores its start state. Server authorization, tenancy, payload
bounds and revision validation remain authoritative.

Final builder acceptance passes focused30, root68, full workspace API1125 with30
environment skips, web432, PostgreSQL API1159 without skips, types/lint/build,
OpenAPI216, generated-client
checks, migration85 smoke and query-plan gates. Save and Continue passes opt-in
persistence, member-owned forced-RLS drafts, version fencing, exact replay,
immutable expiry, bounded cleanup, offline/cancel/deadline/conflict recovery and
four-viewport acceptance. One earlier response fixture form16 remains archived
under append-only integrity rules.

Respondent preview is URL-addressable at `?section=preview` and uses the current
unsaved definition. Pages, repeaters, conditional visibility and confirmation
selection use the respondent renderer and Core validation. Reset clears values,
occurrences and page state; confirmation destinations are shown without leaving
preview. Four-viewport browser checks cover repeated all-condition matching,
numeric normalization, fallback redirect suppression, recipient typing/save and
deep-link reload. Preview produces no response/draft/delivery writes; its owned
empty database fixture is removed after verification.

Shared repeat initialization now creates deterministic valid UUIDs, preserving
SSR/hydration and avoiding restored identities. Response preparation uses Core
normalization and omits hidden/read-only values. Repeated confirmations aggregate
occurrences; definition imports share delivery mailbox/text byte constraints
with the API and reject duplicate destinations and unknown confirmation keys.
Offline preview and twelve page/success renders across the four widths pass,
without runtime/console errors or durable writes. Keyboard navigation and submit
pass. Focused26, root68, web436, PostgreSQL1159, full workspace (API1125 and30
environment skips), types/lint/build, client drift, catalog1091+52, OpenAPI216,
migration85 smoke and query-plan gates pass.

Remaining product gates: conditional persisted delivery and respondent-confirmation
replay acceptance; partial entries, spam controls, attachments, templates and
Plugin-owned provider/add-on capabilities. Response retention and append-only
audit history use migration94, scoped redaction, and a bounded worker. Focused
database/security and four-width rendered acceptance pass. Final PostgreSQL
regression1213/1213 without skips, migration94 smoke, query plans, OpenAPI222,
workspace/types/lint/build and stable performance400 requests pass. The earlier
post-regression latency/readiness misses are retained in the acceptance evidence.
Delivery acceptance must first fix plaintext sensitive subject metadata through
shared Core, preserving actual subject/body only in the encrypted payload, then
prove the composed Forms/outbox transaction under replay, capacity, failure,
tenancy and driver retry.
Migration86 redacts existing sensitive titles and enforces fixed metadata;
encrypted subjects and original request hashes retain queued delivery identity.
Composed PostgreSQL acceptance proves routing, encrypted merge tags, unchanged
receipt replay, active/payload capacity rollback, draft retention and same-key
retry, later expansion/SQL failures, tenant isolation, migration backfill and
Core driver retry without external sends. Focused54, PostgreSQL1162 without
skips, root68, web436, full workspace (API1127 and31 environment skips),
types/lint/build, client drift, catalog1091+52, OpenAPI216, migration86 smoke
and query-plan gates pass. Edited-definition confirmation replay/reload remains
open; physical disk exhaustion was represented by an injected SQL failure.
This interaction milestone does not close the broader Gravity-style goal.

The canvas builder is a shared Core UI contract: @platform/ui exports the controlled JSON FieldSchemaBuilder, while @platform/field exports its pure schema editing model. Forms, Profile, and Post Fields supply storage, authorization, and translation adapters, so another package can consume the same builder without importing Forms business logic.

Notification delivery remains a Core contract and outbox concern. The
`notifications` Plugin supplies the provider adapters used by Forms and other
packages for email, SMS, and CRM/webhook delivery.

## Registration reference acceptance

The live my.atebd.com/register/ reference is a separate WordPress/BuddyBoss/AMS
application. Read-only Chromium inspection covers four required viewports and
Alumni/Student, employment/education/business, donor/job availability, roll finder,
and legal panels. This is feature evidence, not local backend acceptance.

Observed defects: empty Terms/Privacy bodies, roll-finder Escape failure, unused
desktop half-width, missing meaningful control/icon labels and malformed select
ARIA identity. Initial load also produced an intermittent undefined.toLowerCase
exception and a blocked campus stylesheet; exact causes require owning source.

| Required reuse | Owner and acceptance |
| --- | --- |
| Month values and searchable multiselect | Core field types/validation/rendering/builder; portable JSON and reload |
| Dependent campus/course/batch/department options and roll lookup | Core bounded provider contract; Plugin-owned data/authorization and adapters; stale/offline/cancellation and result bounds |
| Map/address selection | Core field/delegate integration; Plugin/provider geocoding policy; keyboard, no-permission and offline fallback |
| Per-field visibility | Profile-owned persisted authorized privacy; Core shared controls; reload and recipient visibility |
| Alumni/Student and professional/donor groups | Shared Core conditions/pages/repeats; Plugin-owned domain mapping; hidden-answer omission and normalized submission |
| Password/confirmation/account/OTP | Core Auth-owned credentials and verification; registration Plugin orchestration, idempotency, duplicate identity and delivery failure recovery |
| Terms/Privacy | Authoritative published content and accessible dialogs; empty/missing content blocks acceptance |

The existing registration-v1 starter is attendee intake, not account creation.
Passwords must never be enabled as ordinary stored Form answers. No external
account, OTP, personal roll lookup or submission was performed. Browser evidence
and detailed limitations remain under ignored output/playwright/registration-reference/.
