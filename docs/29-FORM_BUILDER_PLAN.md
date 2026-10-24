# Form Builder Product and Delivery Plan

Ready-library selection evidence and adoption gates are in the
[builder library evaluation](34-BUILDER_LIBRARY_EVALUATION_PLAN.md). This document
continues to own Forms capabilities and acceptance.

The [Forms and Core completion sequence](#forms-and-core-completion-sequence)
below is the current execution plan, dated 2026-10-24. It supersedes the older
slice ordering; implementation presence and historical acceptance are separated.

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
   support form/field merge tags from normalized answers. Notification attachment
   delivery remains open. Partial entries expose saved-draft summaries and deletion;
   broader capture and access policy require the completion sequence below.
   Private attachments now use an owner-scoped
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
redaction must never be relabelled Don't Save. The accepted inspector slice added
no providers, raw database access, moderation workflow or storage policy. The
completion sequence below owns the required host integration and policy gates.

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

## Forms and Core completion sequence

### Outcome, scope and delivery boundary

An authorized administrator can create a blank or templated form, author every
supported setting, save/reload, preview, publish/embed, collect and resume
responses, recover uncertain writes, operate Entries, deliver configured
notifications/integrations, and apply privacy/retention cleanup. Shared fields
behave consistently in Forms, Profile and Post Fields through public Core
contracts. Every enabled control has an enforced effect; unsupported capabilities
remain explicit and fail closed at publication and submission.

This completes Forms and the Core dependencies needed for that journey. It does
not accept independent Page/Theme, community, architecture or platform-release
gates. Existing optional add-ons retain their Plugin scope in the inventory
below; they are not silently included in a Forms foundation completion claim.
No framework/editor replacement, second queue, new ORM, raw SQL authoring,
arbitrary scripts, database reset or migration of protected data is proposed.

The sequence implements the Forms portion of
[community delivery phases 0–2](35-COMMUNITY_PARITY_DELIVERY_PLAN.md#phase-by-phase-delivery)
and consumes [shared builder acceptance](34-BUILDER_LIBRARY_EVALUATION_PLAN.md#evidence-and-open-gates).
This is a planning result, not new runtime acceptance. Root owns reconciliation
and final acceptance; the owners below identify implementation boundaries, not
permanent file locks. Claim exact files/hunks in `pending_log.md` before each batch.

### Source baseline and priority

Source inspection on 2026-10-24 establishes the following starting position.
Existing receipts in PROJECT_LOG and the acceptance section below apply only to
their recorded slices; rerun relevant gates for the eventual implementation tree.

| Area and source authority | Starting position | Completion work |
| --- | --- | --- |
| Schema and submission: [types](../core/field/src/types.ts), [validator](../core/field/src/submission.ts) | Typed fields, static choices/defaults, conditions, repeat bounds and host-opt-in files exist. Dynamic sources, enabled Suggestions, passwords, moderation and hidden field types are rejected. | Batch 1 reconciles every setting and capability; batch 2 supplies dynamic host execution before changing guards. |
| Provider primitives: [sources](../core/field/src/sources.ts), [server runtime](../api/src/core/field/runtime.ts) | Registry, bounded record resolution, defaults and auto-fill helpers exist. These do not establish a respondent endpoint or interactive host wiring. | Trusted tenant/requester context, authorized adapters, final validation and all affected host journeys in batch 2. |
| Input promises: [controls](../core/ui/src/form-controls.tsx), [effective state](../core/field/src/effective-state.ts) | Masks reach a data attribute; edit-lock settings reach effective state. Inspection has not established server enforcement, and submission capability checks do not reject these settings. | High-priority enforcement and capability audit in batch 1; configuration persistence alone is insufficient. |
| Forms host: [runtime](../api/src/plugins/forms/runtime.ts), [service](../api/src/plugins/forms/service.ts), [repository](../api/src/plugins/forms/repository.ts) | Publication, revision fencing, normalized submission and private file support are wired. | Preserve this host boundary while adding supported adapters, permissions and complete flow acceptance. |
| Receipts/progress: migrations [84](../api/db/migrations/00084_form_drafts.sql), [87](../api/db/migrations/00087_form_submission_receipts.sql), [92](../api/db/migrations/00092_form_submission_availability.sql), [93](../api/db/migrations/00093_form_draft_recovery_provenance.sql) | Member-owned drafts, immutable receipts, schedules/caps and stale-answer provenance exist. | Reconcile current evidence, then complete batch 4 recovery and batch 5 partial-entry policy. |
| Partial entries: [API](../api/openapi/openapi.yaml), [Entries UI](../web/src/features/forms/FormSubmissionsWorkspace.tsx) | Saved-draft list/search/count/expiry/delete exists; admin summaries omit answer contents. | Do not call this absent or claim general abandoned-form capture. Batch 5 defines consented capture and preserves authorized visibility. |
| Privacy/uploads: migrations [94](../api/db/migrations/00094_form_submission_lifecycle.sql), [100](../api/db/migrations/00100_form_attachments.sql) | Retention/redaction/audit and private attachment lifecycle exist; older upload-to-do prose is superseded. | Revalidate upload/claim/download/purge, restore/reboot and new delivery use in batches 4, 6 and 9. |
| Notification reservation: [submission adapter](../api/src/plugins/forms/submission-notifications.ts), [Core channels](../api/src/core/channels/service.ts) | Conditional encrypted mail payloads and transactional outbox reservation exist with recorded database evidence. | Old blanket database-gate notes are superseded. Actual provider delivery and notification attachments remain separate batch 6 gates. |
| Authoring/operations: [editor](../web/src/features/forms/FormEditorWorkspace.tsx), [definition files](../web/src/features/forms/definitionFile.ts), [templates](../api/src/plugins/forms/starter-templates.ts) | Shared builder, preview, JSON import/export, templates, duplication, Entries and bounded CSV exist. | Batch 3 finishes authoring acceptance; batch 7 addresses operations and measured export costs. |

### Owners, contracts and affected consumers

| Owner | Files/contracts to claim when affected | Consumers to verify together |
| --- | --- | --- |
| Core field | `core/field/src/{types,schema,validation,submission,sources,conditions,effective-state,builder-model}.ts`, public `index.ts`; `api/src/core/field/` | Forms public/admin/preview, Platform/Network Profile fields and member values, Post-Type definitions and Post values; inherited overrides and translations. No new Site Profile schema layer. |
| Core UI | `core/ui/src/field-schema-builder.tsx`, `schema-form.tsx`, `form-controls.tsx`, `form-runtime.ts`, shared move/settings helpers and package exports | All field builders/renderers, Page Form embeds, read-only/override hosts, PDF print surface and both Themes. Generic SchemaForm edits also require caller inventory for block inspector, Site/user settings, Customiser, language/channel dialogs and notifications. |
| Forms | `api/src/plugins/forms/`, `web/src/features/forms/`, `web/src/app/{admin/forms,forms}/`, `api/src/http/{admin-routes,public-routes,form-attachment-response}.ts` and focused `form-*` tests | Create/duplicate/template flows; settings/Entries; public route/embed; receipt, draft, upload and maintenance operations. |
| HTTP/schema | `api/openapi/openapi.yaml`, `api/src/http/operation-contracts.ts`, applicable forward `api/db/migrations/`, `core/api-client/src/` generated types/validators and transport | Forms routes, generated client and mobile contract checks; registries/dispatchers, fixtures and query-plan coverage. Enumerate actual operations, including attachment routes, rather than trusting a partial registration list. |
| Core delivery/storage | `api/src/core/{channels,tasks,admin-assets-network}/`, `api/src/workers/`, `core/notification-contracts/`, `plugins/notifications/` | Other outbox/task/storage consumers whenever public behavior changes; Forms never owns a replacement queue or public-asset download bypass. |
| Extension/presentation/catalogs | Existing extension registries/hooks, `themes/`, `languages/english/`, `languages/bangla/`, owning catalog sources | Activation/disable/upgrade/re-enable, Theme switch and public rendering, language fallback/override/reset and catalog drift. |

Use migrations as schema authority, OpenAPI as HTTP authority, compiled registries
as capability authority and typed configuration for bounds. Update producers,
consumers, exports, fixtures, tests, catalogs and docs in the same dependency
batch. Add a forward migration only for a proven persistent fact; do not edit
accepted migrations, including the protected migration112/113 boundary in doc34.

### Ordered batches and exit criteria

Every batch includes its complete UI/API/storage/translation/recovery slice.
Audit all applicable states below and finish implementation before test commands;
then focused checks, full regression and applicable acceptance gates. A failing
gate keeps that batch open. Independent work may be delegated with separate
files, but root reconciles before serialized database/browser acceptance.

#### Batch 0 — Reconcile the baseline and freeze acceptance

Owner: root; dependency: current sources and earlier receipts.

- Enumerate each field type, render type, input setting, condition impact, source,
  screen/action, API and maintenance job. Record source revision, owner, roles,
  tenant scope, supported host, implemented/verified/missing/blocked status and
  a reproducible exit check. Keep active ownership and gates only in pending.
- Reconcile old notification/upload notes against migrations, OpenAPI and source;
  preserve the distinction between accepted transaction semantics and unverified
  external delivery. Inventory protected fixtures, private stores and cleanup.
- Enumerate Forms dependencies and shared consumers; measure remaining work before
  estimating calendar time. Record Codex command waits, failures and cache reuse.
- Define missing workload budgets before measurement: schema/submission/provider
  bytes, counts/depth, search concurrency/deadlines, file/message limits, query
  costs and cold/warm latency/resources. Existing code limits are the starting
  authority; change them only with owning contract and acceptance evidence.

Exit: no capability has an ambiguous owner or unsupported completion claim;
the remaining batches have exact file claims, state matrices and acceptance data.

#### Batch 1 — Make shared field capabilities truthful and enforced

Owner: Core field/runtime plus Forms/Profile/Post adapters; dependency: 0.

- Derive publish review, editor availability, API save/import checks and runtime
  enforcement from one capability contract. Preserve disabled configuration and
  validate its references/bounds without executing it. Unsupported settings must
  produce field-keyed repair guidance, including settings enabled by conditions.
- Complete the mask contract: supported syntax/presets, normalization versus
  presentation, paste/mobile behavior, server validation and bounded execution.
  Avoid arbitrary regex execution or a cosmetic-only mask claim.
- Enforce first-save/timed locks using the owning host's persisted history and
  server clock under its transaction. Define draft versus final save, empty value,
  unchanged retry, simultaneous writers, permissions and expiry. Immutable Forms
  responses must retain their own semantics; do not invent editable submissions.
- Audit required/read-only/hidden/redacted/removed values, condition ordering and
  repeat occurrences. Define the separate Don't Save policy through its owner:
  which transient values may validate/route, and their exclusion from answers,
  drafts, receipts, audit, delivery payloads and logs. Never relabel redaction.
- Keep passwords with Auth and moderation with its owning Plugin. The presence of
  a field type or saved toggle must not enable raw credential answer storage or
  an unimplemented moderation workflow. Hidden field types and the honeypot are
  separate capabilities. Unsupported optional policies remain unavailable.

Exit: each advertised base setting executes and survives reload in every
supported host; privileged/direct API writes cannot bypass it. Unsupported
optional capabilities stay explicitly blocked rather than silently ignored.

#### Batch 2 — Complete Populate, Suggestions and delegated values

Owner: Core provider/runtime/UI plus host adapters; dependency: 1.

- Reuse `FieldSourceProviderRegistry`; register bounded owner-scoped resources,
  allowed fields/filter/order operations and result projections. Query/database
  labels select authorized adapters, never arbitrary table names or SQL. Supply
  trusted tenant, current requester, revision and request lifetime from the host.
- Add the owning OpenAPI operations, generated client and host wiring for dynamic
  defaults/options and searchable Suggestions. Implement repeat-aware delegate
  resolution and deterministic dependency order; reject self/missing/cyclic refs.
- Revalidate source/state/auto-fill hook outputs at the final trust boundary;
  only authorized, visible/editable allowed targets may change. Provider result
  bounds before a hook do not establish bounds after it. Prevent cross-Site cache
  reuse and data leaks through labels, counts, lookup errors or record projections.
- Resolve accepted choice IDs and authoritative defaults on the server at submit;
  never trust a browser-supplied label, provider identity or auto-filled value.
  Define stale/deleted result handling and snapshot/revision rules. Avoid network
  calls under long-held database locks; recheck authorization/revision at commit.
- Debounce/cancel lookups, fence late replies, bound deadlines/search/results,
  total response bytes, concurrency/rates and cache lifetimes, and
  preserve entered values on failure. Selection and auto-fill need explicit,
  predictable overwrite behavior, keyboard access and accessible loading/error
  states. Disabled groups never issue requests; preview remains non-mutating.

Exit: one real registered authorized adapter proves query/database paths and
dependent selection; delegation and Suggestions work end to end in supported
Forms/Profile/Post hosts. Other hosts remain explicitly unsupported. Lift a
capability guard only after its adapter and all affected checks exist.

#### Batch 3 — Finish the complete authoring workspace

Owner: Core UI and Forms Web; dependencies: 1–2.

- Complete list/search/create/duplicate/template save/reuse/delete; independent
  identities, exact retries, capacity and missing-catalog recovery use existing
  command contracts. Import/export preserves settings, references, Unicode,
  translations and revisions without copying source ownership or private data.
- Accept picker/inspector lifecycle, pages/containers/repeaters, cross-page moves,
  resize, selection, focus restoration, disabled/inherited controls and every
  inspector tab. Apply validates the current draft; Cancel discards only that
  draft. Preserve edits made while a save is pending and prevent duplicate saves.
- Accept General/Confirmations/Notifications/PDF/Preview and Entries navigation,
  deep links, reload/Back, form switching, unsaved changes, conflicts and explicit
  reload-server-version. Side-by-side merge UI is optional, not a conflict gate.
- Tighten row count, alignment and whitespace using shared semantic primitives.
  Audit PDF's raw widths/colors/print rules against the Site Design System; keep
  browser print-to-PDF honest about its effect. Preview uses canonical rendering,
  displays confirmation destinations and writes no responses/drafts/deliveries.

Exit: each visible authoring action validates, persists, reloads and has its
advertised effect; four-width/two-Theme acceptance includes all expanded tabs,
dialogs, new windows and shared Profile/Post parity surfaces.

#### Batch 4 — Accept respondent submission, progress and private uploads

Owner: Forms with Core validation/storage/auth; dependencies: 1–3.

- Verify direct public URL and Page embed use the same current definition,
  visibility/required logic, pages/repeaters, translations and normalized answers.
  Verify signed-out, signed-in, expired-session and denied scopes against actual
  API requirements; do not advertise anonymous submission or uploads without an
  explicit accepted authorization contract.
- Preserve authoritative revision/schedule/limit checks, last-slot serialization,
  zero-visible-field receipts, unchanged accepted replay before current admission,
  conditional confirmation snapshots and owner-only recovery after edit/archive.
- Accept save-and-continue with immutable expiry/version fences, same-account
  resume, explicit stale-answer review, incompatible-answer omission and final
  draft completion in the response transaction. Drafts reserve no response slots.
- Use existing private upload ingress, owner/Site/field/occurrence checks,
  staged/ready/claimed/purging/purged lifecycle and atomic response claims. Cover
  file replacement, hidden/removed fields, orphan expiry, private downloads,
  cancellation, wrong/reused command identity and worker reboot recovery.
- Lost/partial submit replies retain the original identity and uncertain state;
  lookup is read-only, retries are identical and explicit, and recovered redirects
  require Continue. Reconnect never dispatches an unconfirmed response silently.

Exit: publish/embed → fill/upload → save/resume → submit → recover confirmation
and Entries works after reload without duplicate responses, claims or delivery.

#### Batch 5 — Complete partial-entry behavior without widening privacy

Owner: Forms; dependencies: 1 and 4.

- Preserve existing opt-in member-owned saved drafts and answer-redacted admin
  summaries, search, expiry and deletion. Specify what partial capture adds beyond
  Save and Continue: use explicit consented persistence and a documented trigger;
  never infer permission to collect abandoned keystrokes.
- Complete the bounded capture/recovery journey and its settings using existing
  draft storage/versioning where sufficient. Distinguish in-progress data from
  accepted responses in counts, filters, exports, limits and notification routing.
- Keep owner resume and operator visibility separate. Broader answer inspection
  needs an explicit authorized policy, audited access and an owning capability;
  it is not implied by the current list permission. Enforce opt-out, deletion,
  retention, attachment cleanup and no expired-draft resurrection.

Exit: the product accurately describes which partial data is saved, who can read
it and when it expires; the new consented capture journey passes recovery gates.
Any requested wider collection/access policy remains an explicit gate until
settled; an admin summary alone cannot close the broader partial-entry scope.

#### Batch 6 — Complete notifications and attachment delivery

Owner: Forms adapter, Core outbox/contracts, Notifications Plugin; dependencies: 4–5.

- Retain conditional routing/merge-tag validation and encrypted payloads;
  transactional reservation failure rolls back response/claims/draft completion.
  An accepted replay must never enqueue again, even after definition changes.
- Add bounded private attachment references through the existing delivery
  contract. The worker resolves bytes with an authorized service context at send
  time; no public asset URL, raw filesystem path or file bytes in queue metadata.
  Define count/size/MIME/provider limits and safe filenames for the whole message.
- Define retention/redaction versus pending delivery under one policy. Revoke
  access after redaction, clean leases/temporary bytes and make missing/expired
  objects actionable without resurrecting data. A delivered external copy cannot
  be represented as erased by local redaction.
- Verify actual delivery to a local reproducible mail sink with attachments,
  then configured provider gates separately. Exercise timeout, rate limiting,
  malformed acknowledgement, capacity, retry exhaustion and crash after send.
  Use provider idempotency where supported; document uncertain external outcomes
  rather than claiming universal exactly-once delivery. Show safe operator status
  and authorized retry through existing delivery management.

Exit: one submission produces one outbox reservation per applicable destination;
real sink delivery, safe attachment access, worker restart and terminal recovery
pass. External-provider claims remain limited to providers actually exercised.

#### Batch 7 — Finish Entries, exports and privacy operations

Owner: Forms data/API/Web; dependencies: 4–6.

- Accept stable response detail URLs, deterministic search/filter/pagination,
  repeat/empty/redacted entries, audit history and capability-separated actions.
  Preserve immutable receipt headers and append-only audit while deleting only
  authorized answer/file data. Recheck current permission on reads and mutations.
- Validate CSV escaping/formula safety, Unicode, answer ordering, redaction races,
  cancellation, duplicate/missing pages and stale totals. Current export loops
  fetch each detail; measure its request/query cost before replacing it with a
  bounded owning bulk/stream operation. Do not add a second export queue by default.
- Treat current export limits (5,000 submissions, 16 MiB and a 120-second deadline)
  as inspected safeguards, not proven scale targets. Keep partial exports from
  presenting success; release object URLs, abort controllers and temporary files.
- Complete retention/redaction/partial-delete recovery, privacy export/erasure
  integration and cleanup visibility through owning public contracts. Include
  in-flight uploads/delivery and legal audit retention in the observable result.
  Verify schema revision/conflict recovery; do not imply a historical revision
  browser or rollback exists without an owning contract.

Exit: operators can find, inspect, export and clean the authorized data after
reload; queries are bounded, private values stay private and cleanup is auditable.

#### Batch 8 — Complete registered integrations and extension lifecycle

Owner: Forms hooks plus provider Plugin owners; dependencies: 2 and 6–7.

- Inventory `forms.submission.beforeValidate`, `forms.submission.created`, Core
  hooks and actual registration paths. Preserve public actions/filters; validate
  transformed input again and define hook ordering, deadlines and safe failure.
- Route durable post-commit feeds/webhooks through existing task/outbox ownership,
  with transaction-safe intent, scoped secrets, bounded payload projections,
  signed requests where appropriate and per-destination replay identity. Do not
  treat an in-process post-commit callback as durable external delivery.
- Restrict outbound destinations with the shared HTTP security policy, including
  DNS/redirect/private-network handling; no secrets/answers in URLs or diagnostics.
  Complete delivery status, test connection, disable/cancel and manual retry UI
  whenever exposed. A reproducible local receiver proves the full lifecycle.
- Install/activate/configure/use/upgrade/disable/re-enable through public extension
  contracts. Missing/disabled providers preserve repairable definitions and fail
  closed; queued work retains its policy/version and cannot execute revoked code.

Exit: registered integrations work durably without Core edits per provider;
provider failure and Plugin lifecycle changes remain bounded and recoverable.

#### Batch 9 — Prove operational, security and resource readiness

Owner: Forms/Core operations and root; dependencies: 1–8.

- Verify fresh install and populated forward upgrade with least-privilege forced
  RLS; all required indexes/constraints and trusted contexts exist. Exercise
  transaction rollback and contention across users/Sites, not only mocked errors.
- Measure critical query plans for form lookup/search, submission admission,
  Entries/drafts, attachment claims/purge, retention and outbox; address proven
  scans, N+1 cost, lock waits and pagination issues without speculative indexes.
- Exercise bounded queue/storage admission, worker leases/restart, poisoned jobs,
  shutdown under load, missing private bytes, clock/expiry boundaries and restore
  of consistent database/private objects/encryption keys in disposable storage.
  Distinguish injected storage failures from actual controlled disk exhaustion.
- Measure cold/warm builder/respondent/Entries navigation, lazy chunks, transfer,
  request counts, latency, process RSS/browser heap and recovery after repeated
  mount/unmount. Use existing budgets and typed bounds; establish missing workload
  budgets in batch 0 before measurement, never relax them to pass a failing run.
  Prove sensitive data is absent from logs, metrics, caches and public responses.

Exit: reproducible operations recover without protected-data reset; latency,
resource, security and dependency-failure gates meet the recorded workload.

#### Batch 10 — Freeze, verify and close the combined Forms milestone

Owner: root; dependencies: every required batch exit and common matrix below.

- Reconcile source, generated artifacts, catalogs, migrations and all delegated
  edits before testing. Run focused checks then root/full workspace checks and
  applicable contracts, database, build, security and resource gates. Freeze the
  relevant source tree throughout rendered acceptance so HMR cannot stale evidence.
- Run the full Forms journey at four required viewports with Community and
  Twenty Twenty-Five Themes; include light/dark/system settings, English/Bangla,
  long labels, inherited Profile and Post Fields, keyboard/touch and reduced motion
  where relevant. Accept every new tab, expanded group, dialog and public embed.
- Recheck save/reload, response/private download effects, recovery, console,
  requests, overflow and cleanup. Record implemented/verified/remaining separately
  with revision, commands, waits, skips and scoped evidence; required skipped or
  blocked checks keep the milestone open.
- Remove only owned disposable fixtures/auth; preserve protected append-only data.
  Restore the single dev listener and probe `/ready`, `/api/v1/info`, `/login`.
  Remove the completed pending entry, add a compact PROJECT_LOG receipt and
  commit/push only the verified coherent milestone.

Exit: no known required Forms/Core gap, unimplemented visible control or missing
acceptance gate remains. Broader Page/Theme/community/release work retains its
own pending entry and is not closed by this milestone.

### Optional capability disposition

These remain the existing optional inventory, not prerequisites silently removed
from an agreed implementation slice. A later requested add-on gets its own exact
batch and the same state/verification matrix; do not call it supported in advance.

| Capability | Owner and prerequisite before enabling |
| --- | --- |
| Calculations, chained selects, richer merge tags | Core only for reusable typed/bounded evaluation; Plugin owns domain formulas/providers. Define cycles, decimal precision, dependencies and server recomputation; never evaluate arbitrary expressions. |
| Registration/account/OTP | Registration Plugin orchestration plus Core Auth; registration-v1 is intake only. Credentials bypass ordinary answer/draft/export/log paths; duplicate identity and delivery recovery must be accepted. |
| Post creation/data routing | Owning content/provider Plugin; current requester authorization, field mapping, atomic/durable intent and duplicate prevention. |
| Payments | Payment/Membership owner, provider contract, signed webhook replay, exact money/refund state and reconciliation; do not store payment secrets as answers. |
| Signatures/geolocation/maps | Owning Plugin/provider and shared accessible controls; consent, private storage, validation, permission-denied/offline alternatives and retention. |
| Conversational/surveys/quizzes/polls | Owning Plugin with canonical Forms schema/receipts; scoring/voting/access policy and result privacy, no alternate submission ledger. |
| Advanced spam/moderation | Owning security/moderation provider; keep honeypot support distinct, no required paid CAPTCHA, explicit review state and safe provider failure. |
| Favorites/recent fields, historical compare/restore | Authoring enhancements only after required journeys; use existing identity/revision/translation contracts without a second schema store. |

### State and recovery acceptance matrix

Every applicable batch records expected result, durable invariant, recovery and
cleanup for these cases before implementation. A not-applicable entry requires a
specific reason (for example, read-only preview creates no outbox reservation),
not a blanket exemption for dependency failures.

| Case | Required observable behavior and proof |
| --- | --- |
| Normal/empty/boundary | Full journey, zero-visible-field receipt, Unicode, maximum payload/repeat/choice/file bounds; supported settings produce durable effects. |
| Offline | Keep unsaved input and clear status; no invented success or hidden local durability. Explicit save/submit cannot dispatch while offline. |
| Reconnect | Refresh authorized reads where appropriate; never replay writes automatically. Tenant/session changes invalidate scoped cached state. |
| Stale/concurrent | Revision/version conflict preserves edits; explicit review/reload. Race last response/template slot, first-save locks and redaction versus delivery; only allowed transitions commit. |
| Missing/deleted | Deleted form/field/target/provider/file has a repair or unavailable state; no fabricated values, foreign-owner lookup or resurrection. |
| Partial/malformed | Reject truncated/foreign receipts, invalid hook/provider outputs, bad import and inconsistent pages; retain identity/input and show uncertain/retry state. |
| Retry/duplicate | Same request/key returns the authorized existing result; altered request conflicts. No duplicate response, draft completion, file claim or outbox reservation. |
| Queue-full | Bounded rejection before success; transactional reservation rolls back the whole affected response. Capacity recovery permits identical explicit retry. |
| Storage-full | Failed SQL/object writes leave no accepted partial response or orphan without recovery ownership; staged/purge intents survive restart and are bounded. |
| Reboot/crash | Workers recover leases/intents and durable drafts/receipts. Unsaved in-memory edits have no reboot guarantee; UI states that limitation honestly. |
| Timeout/lost acknowledgement | Abort/deadline stops new work; retain original identity and lookup uncertain outcome before an identical retry. External send uncertainty is provider-specific. |
| Cancellation/navigation | Cancel pending UI work, fence late replies, release controllers/URLs/temporary bytes and preserve any already-committed result for recovery. |
| Dependency failure | Database/object-store/driver/provider/catalog/Theme loss produces bounded errors and actionable retry; disabled dependencies execute no hidden fallback business logic. |
| Authorization/tenancy | Cross-Site/owner/role and revoked/expired sessions fail closed on reads, commit, file download, receipt recovery and worker execution; no private metadata leaks. |
| Expiry/retention | Use authoritative clock/immutable expiry; drafts/uploads/delivery and tombstones clean up under bounded jobs without refreshing expired authority. |
| Abuse/security | Oversized/multipart/duplicate/unknown input, malicious filenames/CSV values/URLs, XSS and provider result injection cannot escape owning validation/authorization boundaries. |

### Verification execution and evidence

Implementation batches finish their whole audited slice before test commands.
Use existing package scripts; focused tests include the changed behaviors and
all enumerated shared consumers, with PostgreSQL fixtures serialized. The common
command order, adjusted only for applicable package ownership, is:

1. Focused Core field/UI, API Forms/runtime, Web Forms, host-adapter and relevant
   PostgreSQL integration checks. Use existing `node --test`/Web `tsx` conventions;
   include failures and recovery, not only configuration round trips.
2. `pnpm test`, then `pnpm test:all` for root and serialized workspace regression;
   then `pnpm check-types` and `pnpm lint`. Required environment-skipped database
   cases must run against the owned disposable database before acceptance.
3. `pnpm --filter @platform/api check:contracts`,
   `pnpm --filter @platform/api-client check:openapi`,
   `pnpm --filter @platform/language-bangla check:gettext` and `check:coverage`,
   and `pnpm check:theme-tokens` where Theme/token consumers change. Check affected
   extension manifests/catalogs and all API operation dispatch/registration parity.
4. Applicable migration smoke/clean-install/populated-upgrade, forced-RLS and
   `pnpm --filter @platform/api check:query-plans` gates; inspect actual plans and
   worker/storage/provider failure results. Follow [operations](10-OPERATIONS.md)
   for isolated client/server build output; do not create a competing `web/dist`
   or production listener alongside the dev acceptance runtime.
5. Use `node tools/platform.mjs dev`, committed `.playwright/cli.config.json`, one
   reused authenticated context, before/after snapshots and the exact 1920×1080,
   1440×900, 1024×768 and 390×844 viewports. Preserve evidence only under ignored
   `output/playwright/`, remove auth afterward and inspect all rendered results.
6. Run applicable `pnpm test:performance`, workload/soak/shutdown and actual
   local mail/webhook delivery gates with recorded budgets, then cleanup and
   listener probes. New fixes require their affected gates rerun on the final
   tree; a prior revision's pass never substitutes for final evidence.

This planning-only change uses documentation/link/consistency checks. Runtime,
database and browser acceptance will be performed by the implementation batches;
the plan adds no new runtime evidence or production-readiness claim.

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
Existing Core resource/lease/retry and cleanup policies apply. Recorded database
integration acceptance is summarized below; final combined rendering, actual
provider delivery and new attachment-delivery acceptance remain separate gates.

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
destinations. Richer providers and final combined rendered acceptance remain open;
the recorded PostgreSQL transaction evidence below is scoped, not absent.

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

The broader Gravity-style scope retains consented partial-entry capture beyond
saved-draft summaries, notification attachment delivery and Plugin-owned
provider/add-on capabilities under the completion sequence and inventory.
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
