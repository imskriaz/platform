# Form Builder Product and Delivery Plan

Ready-library selection evidence and adoption gates are in the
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
   selection flow. Shared move handles now support Enter/Space pickup, arrow and
   Home/End positioning, one commit, Escape/Tab/blur cancellation and focus
   restoration. Pointer/touch and keyboard movement use the same bounded targets
   across pages and nested containers; override-only consumers cannot reorder.
   Touch/coarse inputs show the 44px field actions at rest with label clearance;
   fine-hover desktop inputs retain compact controls. Network Profile separates
   inherited editing from owned definitions while preserving validated inherited
   condition/suggestion references to owned fields.
   Rendered acceptance of the new movement flow is tracked in doc34.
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
   including cross-page moves and cycle rejection. Selected fields use one
   inline 44px Resize slider beside Move/Duplicate/Delete, with pointer movement,
   keyboard arrows/Home/End and cancellation rollback. Redundant edge handles,
   step buttons and width badges are removed.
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

### Shared field inspector

General owns identity, type, presentation and description; Display owns width,
placeholder, size, label placement and audience access. Input owns validation and
access controls. Populate independently configures defaults and selectable options;
Suggestions configures interactive matching and optional field mappings. Conditions
owns ordered actions and all/any rules. All consumers use the Core inspector.

Use compact aligned rows inside bordered groups. Show dependent controls only
after their group is enabled. Persist disabled source/default/mapping/condition
configuration with optional typed `enabled` flags; omission means enabled. The
field's independent `conditions_enabled` master switch preserves each condition's
individual state. Disabled settings neither execute nor dispatch provider hooks.
Keep disabled configuration fully validated, including references/cycles and bounds.

Choice options have separate labels/values, ordered row editing and removal.
Sources share the same editor; delegate targets use existing field identities,
exclude self and expose missing references for repair. Switching source type keeps
inactive configuration without applying its values; collapsed saved source settings
keep inactive queries and entries reachable for repair. Apply validates the latest
schema, preserves unrelated edits, rejects removed targets and retains an invalid
draft for correction. Cancel discards the inspector draft.

Query/database/delegate runtime integration and interactive Suggestions are not
provided by the current submission hosts. Keep their configuration explicit and
publication fail closed until the owning host implements them. Password storage,
moderation and a distinct Don't Save policy require separate owning capabilities;
redaction must never be relabelled Don't Save. This slice adds no providers, raw
database access, moderation workflow or storage policy.

Acceptance covers Forms, global/Network Profile and Post Fields, including
save/reload/import/export, inherited overrides, master/individual switches,
source switching, missing/self/circular references, list caps, duplicate keys,
invalid Apply, cancellation, stale definitions and host revision/conflict recovery.
Existing saves retain their offline/retry/timeout/partial/storage-full behavior;
no queue, extra transport, or background reconnect write is introduced. No new
query shape or migration is required: owning repositories persist versioned field
settings JSON. Run focused checks only after implementation, then full regression,
types/lint, generated contracts/catalogs, isolated build and four-width rendered
checks of every tab and expanded group. Current results belong in PROJECT_LOG.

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

The shared canvas has no reserved field-picker column or duplicate Add field row.
Pointer/touch and keyboard move handles share bounded field/container/page moves,
including nesting, cross-page placement and selected-page/URL retention. Keyboard
pickup uses Enter/Space, arrows/Home/End and one commit; Escape/Tab/blur cancels and
restores focus. Imported keys and hidden-field insertion boundaries are preserved;
malformed indexes, cycles, repeat/step conflicts and nesting overflow are rejected.

Selected fields use one inline 44px Resize slider beside Move/Duplicate/Delete,
with bounded grid widths, pointer/keyboard adjustment and cancellation rollback.
Redundant edge/corner handles are removed. Edits during an in-flight save survive
its receipt; duplicate saves stay disabled. Page/settings navigation retains the
draft, leaving is guarded, deep links survive loading, and switching Form identity
resets editor/Entries local state. Conflict reload requires discard consent before
a fresh owning read; failures and intervening edits retain drafts, and foreign
Form read/save receipts fail shared transport validation.

Full source gates pass frozen tree 9d0604 as recorded in doc34. Combined rendered
acceptance remains open: the active four-width/two-Theme matrix includes Builder,
General, Confirmations, Notifications, PDF, Entries, picker/inspector dialogs,
translation, keyboard/touch, overflow, save/reload and recovery. Prior scoped
rendered passes do not accept the complete current matrix. Playwright uses one
reused authenticated context, committed configuration and owned disposable data;
evidence/auth stays ignored under output/playwright and auth is removed afterward.

No new persistent queue or local draft store is added. Offline/conflict/timeout/
dependency failures preserve unsaved edits and explicit retry. Reboot/unload uses
the existing unsaved-change warning; cancelled pointer work restores its start.
Authorization, tenancy, payload bounds and revisions remain authoritative.
Earlier accepted Save and Continue retains opt-in persistence, member-owned
forced-RLS drafts, version fencing, exact replay, immutable expiry and bounded
cleanup. One earlier response fixture, form16, remains archived under append-only
integrity rules; this milestone does not authorize its deletion.

Respondent preview at ?section=preview uses the unsaved definition, canonical
renderer and validation for pages/repeaters/conditions/confirmations. Reset clears
values, occurrences and page state; destinations display without navigating.
Preview writes no response/draft/delivery. Deterministic repeat UUIDs preserve
SSR/hydration. Response normalization omits hidden/read-only values; repeated
confirmations aggregate occurrences. Imports share bounded mailbox/text constraints
with the API and reject duplicate destinations or unknown confirmation keys.

Accepted conditional notification delivery reserves outbox work in the response
transaction; replay does not enqueue again. Composed PostgreSQL evidence covers
encrypted merge tags, unchanged receipt replay, capacity rollback, draft retention,
same-key retry, later expansion/SQL failure, tenant isolation, migration backfill
and Core driver retry without external sends. Migration86 redacts sensitive titles
and fixes metadata; actual subject/body remain encrypted. Physical disk exhaustion
was represented by injected SQL failure. Accepted respondent confirmation snapshots
survive edited/archived definitions through owner-only recovery and exact replay;
retention/redaction and append-only audit use migration94 and bounded maintenance.

The broader Gravity-style scope retains partial entries, notification attachment
delivery and Plugin-owned provider/add-on capabilities under the inventory.
Accepted honeypot, private uploads and starter/reusable templates retain their
specific contracts; they do not imply all spam defenses or attachment delivery.
Current source, database/contracts and bounded runtime receipts live in doc34;
final combined browser/cleanup/restoration gates remain open.

The canvas builder is shared Core UI: @platform/ui exports controlled JSON
FieldSchemaBuilder and @platform/field its pure schema editing model. Forms,
Profile and Post Fields provide storage, authorization and translation adapters;
consumers do not import Forms business logic.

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
