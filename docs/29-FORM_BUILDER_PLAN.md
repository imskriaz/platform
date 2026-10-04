# Form Builder Product and Delivery Plan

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
   plain-text form/field merge tags; rendered acceptance remains open.
5. Notifications support bounded recipients and optional all/any routing
   against normalized submission answers. Core outbox reservations share the
   response transaction, and replay does not enqueue again. Private delivery
   configuration is omitted from respondent definitions. Subjects and bodies
   support form/field merge tags from normalized answers. Attachments,
   save-and-continue, partial entries, spam controls, and
   respondent preview remain open.
6. Responses now have an authorized detail view, bounded server-side search,
   pagination, and visible CSV export. The editor also supports bounded JSON
   definition export/import while preserving the current form identity and
   revision. Portable duplication supports same-session retry; durable
   recovery after an uncertain creation response remains open. Retention/
   deletion, audit history, and templates remain open.
7. The form switcher now uses a debounced server-side search instead of
   filtering only its first 100 loaded forms. Save conflicts now expose a
   reload-server-version action; a side-by-side compare remains future work.
8. Field, container, and page drag/drop now share bounded move operations,
   including cross-page moves and cycle rejection. Resize controls remain visible
   for the selected field, with step buttons plus direct right-edge and
   bottom-right pointer handles.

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
Rendered four-viewport acceptance remains open.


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
Existing Core resource/lease/retry and cleanup policies apply. Attachments,
database integration and rendered acceptance remain open.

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

Current rendered evidence: builder, General, Confirmations, Notifications, PDF
and Entries passed four-viewport page overflow/runtime-error checks (24 screens).
Merge-tag panels were opened; mobile and desktop snapshots inspected. A
confirmation template survived UI save/reload and the original was restored.
This does not close drag/drop, resize, conditional delivery, failure-state or
full regression acceptance. Evidence stays under ignored output/playwright.

Full post-fix workspace regression: API 1110 passed with 29 database
environment skips, web 421 passed, zero failures. Core/API/Web types and
contract/catalog checks passed. Resize model tests are 22/22; the rendered
resize gesture still needs a durable browser assertion.

Authenticated UI persistence evidence: the field picker added a Name field,
the inspector Apply action closed the settings surface, Save form persisted the
field, an API read confirmed it, and the original definition was restored with
HTTP 200. Resize pointer gesture evidence remains open; model tests pass.

Stale draft fix: sequential field insertion followed by page creation now
uses latest schema refs in both shared builder and workspace toolbar callbacks,
preventing unsaved fields from disappearing. Focused builder/editor tests pass
24/24; browser confirmation after a fresh dev module reload remains open.

Latest browser clarification: after a fresh dev restart, the authenticated check confirmed Page 1 retains the inserted field when Page 2 is added. The canvas switches to the new empty page by design; the earlier zero-field observation counted only the active page and was not data loss. The latest form commits are pushed on feat/node-react-cutover.

Response export milestone: Entries now exports all authorized matching submissions, paginating up to a bounded 5,000-response cap and fetching answer details through existing scoped APIs. CSV output includes submission identity, timestamp, submitter, field key, occurrence path, and escaped answer value. Cancel/unmount aborts transport, over-capacity and dependency failures show retryable UI errors, and empty responses remain disabled. Focused export tests pass 3/3; full workspace regression passes API 1110/1139 with 29 database skips, web 423/423, OpenAPI 214/214, and four-viewport Forms render acceptance passes 24 screens with no overflow or runtime errors.

Save and Continue is opt-in and implemented through metadata, import/export,
settings, public API, resume UI and translations. Member-owned drafts use
forced RLS, immutable 30-day expiry, bounded payload/counts, version-fenced
saves and final submission, exact replay, and scheduled bounded cleanup.
Partial validation preserves field type/audience constraints; current schema
and access are rechecked on every operation. Cancel, timeout and uncertain
save recovery preserve answers without local answer storage. Configuration,
rollback PostgreSQL and four-viewport browser gates pass, including stale
final submission409, newer-answer recovery, offline retry and save/reload.
Full workspace regression passes (API1125 with30 environment skips,
web428); PostgreSQL-enabled API1159/1159 has no skips. Types/lint/build,
OpenAPI216/216, generated-client drift, migration85 smoke and query-plan gates
pass. One exact browser fixture
form16 was archived with its append-only acceptance response; integrity
protections were retained. Evidence is under ignored output/playwright.

Export correction acceptance: the click now invokes the operation; CSV cells
neutralize spreadsheet formulas, and limits reject changed/duplicate/partial
results without partial downloads. Isolated regression passes root65, API1093
with29 database environment skips and web424; types/lint/build/OpenAPI pass.
Four-viewport keyboard browser acceptance downloaded105 controlled responses
through two pages and covered retry/cancel/deadline/capacity failures without
overflow/runtime errors. Live authorized response read200 was empty; fixture
downloads establish client behavior, not new production submissions.
