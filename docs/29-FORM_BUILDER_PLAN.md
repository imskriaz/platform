# Forms and Core completion

Forms owns form definitions, submissions and management. Core owns reusable JSON
fields/builder/validation/rendering; integrations own provider policy. Keep
[package extraction](FORM_PACKAGE_HANDOVER.md), [shared boundaries](27-CORE_AND_SHARED_PACKAGES.md)
and [builder selection/acceptance](34-BUILDER_LIBRARY_EVALUATION_PLAN.md) aligned.
This plan defines scope, dependencies and exits; it does not add runtime acceptance.

## Bounded outcome

An authorized administrator creates a blank/templated Form, configures every
supported setting, saves/reloads, previews/publishes/embeds, collects/resumes
responses, recovers uncertain writes, operates Entries, delivers configured
notifications/integrations and applies privacy/retention cleanup. Shared fields
behave consistently in Forms, Profile and Post Fields through public Core APIs.
Every enabled control has an enforced effect; unsupported capabilities fail
closed at publication/submission with repair guidance.

This covers Forms and its required Core dependencies. Page/Theme, community and
platform release gates remain independent. Payments, registration/account policy,
CRM and other add-ons stay with their owning packages; no framework replacement,
second queue/ORM, arbitrary SQL/scripts or protected-data reset is proposed.

## Compact editor and settings

- One header: searchable Form switcher, pages/add, Settings, Entries, Preview,
  Save. Content-driven canvas with a bounded empty state; no permanent picker.
- Inline `+` after/between fields and inside empty pages/containers opens one
  searchable keyboard-safe dialog. Clicking works without drag/drop.
- Field cards open the inspector; explicit Move/Duplicate/Delete and one inline
  44px Resize slider use bounded 12-column widths. Preserve pointer/keyboard
  arrows/Home/End and cancellation rollback; no edge/corner handles or width badges.
- Shared bounded field/container/page moves support cross-page/nested placement,
  cycle rejection, stable identity/selection and keyboard pickup with Enter/Space,
  arrows/Home/End, one commit, Escape/Tab/blur cancellation and focus restoration.
  Touch actions stay visible with label clearance; override-only hosts cannot reorder.
- Settings and Entries use full screens with the same header and stable URL state
  (`?section=settings|confirmations|notifications|pdf|preview`). Entries links to
  schema pages with `?page=<key>` and detail with `?response=<key>`; read-only Entries
  has no active Save. Preserve reload, Back, filters and Form switching.
- General (name/description/status/submit), layout/progress/limits/schedule,
  confirmations, notifications, security/privacy, integrations and PDF/export use
  compact groups/disclosures, responsive wrapping and semantic Site width/tokens.

### Shared field inspector

General owns identity/type/presentation/description; Display owns width,
placeholder/size/label/audience; Input owns validation/access; Populate separates
defaults and choices; Suggestions owns interactive matching/mappings; Conditions
owns ordered actions and all/any rules. Forms, global/Network Profile and Post
Fields use this single Core inspector; no additional Site Profile schema layer.

Persist inactive source/default/mapping/condition settings with typed `enabled`
flags (omitted means enabled). `conditions_enabled` preserves individual switches.
Disabled configuration remains reference/cycle/bounds-validated and executes no
hooks/requests. Source switching keeps inactive settings reachable for repair.
Choice rows preserve separate labels/values/order. Delegates use existing IDs,
exclude self and expose missing references. Apply validates the latest schema,
retains invalid drafts and unrelated edits, and rejects removed targets; Cancel
discards only the inspector draft. Inherited overrides preserve validated
references to owned fields.

The registered content adapter supports published content IDs, public-content search and
an optional exact ID filter; unsupported provider/resources/orders fail closed.
Choices/defaults/delegates and Suggestions use the same bounded Core runtime in
Forms, Profile and Post fields. Combined acceptance remains required. Passwords,
moderation and a distinct Don't Save policy remain unsupported; redaction is never
Don't Save.

### Runtime bounds and recovery policy

- Masks: at most 160 characters; `9` digit, `A` ASCII letter, `*` alphanumeric,
  backslash literal; named `currency`, `percentage`, `time`. Unsupported legacy
  masks stay editable but cannot publish. No authored regex executes.
- Sources: public content projections only, 200 records/256KiB per query (500
  authored static choices), 64 lookups/1,000,000 bytes per materialization, four active
  providers and five-second result deadlines.
  Browser queue: four active/64 pending, 300ms debounce; cancellation fences late
  results and retains values. Provider reads are bounded database reads, with no
  outbound provider calls while host write locks are held. Accepted answers keep
  their validation snapshot; later content edits do not rewrite submissions.
  Choice reads select only ID/title/slug/type; body text stays in PostgreSQL search.
- Locks retain first nonempty save metadata, server time and occurrence identity;
  deletion/retry does not reset a lock. Upgrade uses only retained creation/save
  evidence; erased history cannot be reconstructed. Draft expiry/deletion/final
  completion removes draft markers. Privacy erasure removes owning history.
- Progress capture requires explicit session consent plus an edit and two-second
  debounce. Reconnect never writes. Withdrawal stops future saves; version-fenced
  deletion removes saved progress and unreferenced staged files. Admin partials
  remain answer-redacted summaries, separate from responses, quotas and feeds.
- CSV uses one authorized database snapshot: at most 5,000 responses/100,000
  answers, 256-row fetches, 120 seconds and the existing 8MiB JSON transport bound.
  Cancellation/overflow fails the export; private files become filenames only.
- Delivery uses the existing encrypted outbox. Migration 115 cancels legacy
  unsent Forms messages without reconstructible source authority. Disable,
  redaction and retention revoke pending access; delivered external copies cannot
  be recalled. Email permits 10 private files, 10MiB each/20MiB total. At most 20
  webhook routes select 100 nonfile fields each; signed requests require an
  idempotent receiver acknowledgement. Provider configuration is required before
  publication. Restart workers after migration.
- Acceptance resource budgets: existing 100-request/concurrency-8 API latency
  gates; after two warmups, 20 Forms/Entries round trips per Theme have p95≤6s
  and retain ≤16MiB JS heap/1,000 DOM nodes/200 listeners after GC. Report
  development-module/cache reuse separately from production chunks and server RSS.

## Existing contracts to preserve

These are source foundations and scoped earlier receipts, not final acceptance.

| Area | Durable contract |
| --- | --- |
| Capability/preview | Publish requires at least one field and the same `fieldSubmissionSchemaIssues` checks as runtime. Unsaved preview uses canonical pages/repeats/conditions/confirmations, deterministic repeat IDs, Reset and displayed destinations; no response/draft/delivery writes. |
| Confirmations | Default message/page/redirect plus at most 20 ordered all/any rules; first match wins. Empty draft groups match nothing; reject duplicate keys/removed references/oversized conditions. Server-normalized answers select an immutable owner-only snapshot in the response transaction. |
| Receipt/replay | Preserve request identity before dispatch. Exact accepted replay precedes mutable schema/admission checks and survives edits/archive. Lost/partial replies remain uncertain; read lookup, identical explicit retry/cancel/new-response recovery. Recovered redirects require Continue. Historical missing snapshots report unavailable. No reconnect write. Receipt privileges remain SELECT/INSERT-only. |
| Notifications | Bounded recipients/routing; absent routing is unconditional, empty groups match nothing, repeats aggregate. Plain-text `form.name`, `form.id`, `field("field-key")` tags validate references; missing values empty, repeats deterministic, no recursive expansion. Recipients/URLs remain literal validated destinations. Expansion or outbox reservation failure rolls back the response; replay never enqueues again. Private settings are omitted from respondent definitions. Payloads stay encrypted. |
| Drafts/partials | Opt-in member-owned drafts, forced RLS, immutable expiry, version/provenance fences, explicit stale-answer review and bounded cleanup. Admin partial summaries/search/delete omit answer contents. Broader capture/access needs batch 5 policy. Drafts reserve no response slots. |
| Empty responses | Zero-visible-field submissions create immutable receipts without answers; required visible values still enforce. Counts/search/detail/CSV include receipt-only entries once; exact-Site/owner checks prevent foreign historical-key attachment. |
| Private uploads | Forms metadata plus Core private storage; owner/Site/field/occurrence and draft/receipt checks, replay-safe ingress, staged/ready/claimed/purging/purged lifecycle, atomic claims, bounded authorized download, tombstones, redaction and reboot cleanup. No public-asset bypass. |
| Create/duplicate/templates | Durable owner commands, immutable 24h expiry, same-request replay and bounded admission/cleanup. Fragment stores identity only; reload lookup is read-only. Missing/deleted destinations fail closed. Duplicate copies settings/schema into independent draft without entries/counters. Starter catalog failure retains blank creation; reusable templates strip source identities and serialize the 97-custom-template Site/owner cap. |
| Data/privacy | Authorized detail, bounded search/paging/CSV and Unicode JSON import/export preserve current Form identity/revision. Retention/redaction preserve immutable receipt headers and append-only audit. Save conflicts offer explicit server reload; side-by-side merge is optional. |

Notification attachment delivery and real provider delivery are separate from
transactional outbox acceptance. Injected storage failures do not prove physical
disk exhaustion. Preserve archived append-only fixture `form16`; no deletion is
authorized by this work.

## Forms and Core completion sequence

This implements the Forms portion of
[community phases 0–2](35-COMMUNITY_PARITY_DELIVERY_PLAN.md#phase-by-phase-delivery).
Root reconciles final acceptance; owners below are module boundaries, not permanent
locks. Exact active files/hunks and gates belong only in `pending_log.md`.

### Source baseline and affected consumers

Authorities and affected consumers; verify the final revision and journey together.

| Authority | Required consumer coverage |
| --- | --- |
| `core/field/src/{types,schema,validation,submission,sources,conditions,effective-state,builder-model}.ts` and exports | Verify static/dynamic choices, defaults, Suggestions, delegation, masks, server-clock locks, repeats and conditions in Forms public/admin/preview, Profile schema/member values and Post Fields/values together. Password/moderation/hidden types remain guarded. |
| `api/src/core/field/{runtime,source-service,value-locks}.ts`, `core/ui/src/{field-schema-builder,schema-form,form-controls,form-runtime}` | Shared runtime and source operations affect inherited/override hosts, Page Form embeds and PDF; generic SchemaForm changes also affect block/Site/user/Customiser/language/channel/notification dialogs. |
| `plugins/forms/src/{server,browser}/`, `api/src/core/forms-runtime.ts`, `web/src/features/FormsHost.tsx`, Form app/HTTP routes | Publication/revisions/submission, receipts/drafts, templates/Entries/CSV and private uploads exist. Preserve host adapters; enumerate actual routes including attachments. |
| Migrations 00084/00087/00092/00093/00094/00100, OpenAPI, operation contracts, generated API client | Draft/receipt/admission/provenance/privacy/attachment facts already exist. Update producers, dispatch/registries, fixtures/client/mobile contracts together; forward migrations only for new facts. Keep migration112 immutable; doc34 owns migration113 correction. |
| Core channels/tasks/storage/workers, notification contracts and `plugins/notifications/` | Outbox reservation/encrypted payloads exist; verify all affected delivery/storage consumers. Adapter Plugin owns email/SMS/CRM providers; Core owns contracts/credentials/outbox/retries/workers. |
| Extension registries, Themes, English/Bangla catalogs | Verify lifecycle, both Themes, language fallback/override/reset and drift with all affected authoring/runtime hosts. |

### Ordered batches and exit criteria

Each batch finishes its complete UI/API/storage/translation/recovery slice before
tests. Claim dependencies and state expectations first; a failed required gate
keeps the batch open. Root reconciles delegated edits before serialized acceptance.

| Batch | Owner; dependencies | Complete work and observable exit |
| --- | --- | --- |
| **0. Baseline** | Root; current sources/receipts | Inventory every field/render/input/condition/source/control/API/job by owner, role, scope, host, implemented/verified/missing/blocked status and exit. Reconcile upload/delivery prose; inventory protected data/cleanup. Establish existing or missing byte/count/depth, lookup/concurrency/deadline, message/file/query and cold/warm resource budgets before measurement. **Exit:** no ambiguous capability claim; exact files, consumers, state matrices and acceptance data identified. |
| **1. Truthful fields** | Core field/runtime + Forms/Profile/Post; 0 | One capability contract drives availability, save/import, publication and submission, including condition-enabled settings. Implement bounded mask syntax/presets, normalization/paste/mobile and server validation without arbitrary regex. Persist first-save/timed locks under host history/server-clock transactions; define draft/final/empty/retry/concurrent/permission semantics without making immutable responses editable. Audit required/read-only/hidden/redacted/removed/repeat behavior. Define Don't Save exclusions across answers/drafts/receipts/audit/delivery/logs before enabling; keep Auth/moderation unsupported until owned. **Exit:** advertised settings execute/reload in supported hosts and direct API writes cannot bypass; unsupported settings give field-keyed repair guidance. |
| **2. Populate/Suggestions/delegation** | Core provider/runtime/UI + host adapters; 1 | Reuse `FieldSourceProviderRegistry` with owner-scoped allowed resources/filter/order/projections; no SQL/table authoring. Add OpenAPI/client/host operations, trusted tenant/requester/revision/lifetime, repeat-aware delegates and deterministic acyclic dependencies. Revalidate hook output/target access and post-hook bounds. Server resolves IDs/defaults; define stale/deleted/snapshot rules and recheck permission/revision at commit without long provider calls under locks. Debounce/cancel/fence replies, bound rates/bytes/results/deadlines/cache and preserve values; explicit overwrite, keyboard/error states. Disabled groups make no requests; preview does not mutate. **Exit:** a real authorized adapter proves query/database, dependent selection and Suggestions/delegates in each supported Forms/Profile/Post host before guards lift. |
| **3. Authoring** | Core UI + Forms Web; 1–2 | Complete list/search/create/duplicate/template save/reuse/delete/capacity, import/export identities/references/Unicode/settings and missing-catalog recovery. Accept picker/inspector, moves/resize, pages/repeats, inherited/disabled controls, all tabs and Apply/Cancel. Pending saves retain newer edits; no duplicates. Complete stable settings/Entries/Preview navigation, Back/reload/switch/unsaved/conflict recovery. Audit compact alignment and PDF semantic colors/width/print effect. **Exit:** every visible action validates/persists/reloads/works; four widths/two Themes include expanded tabs, dialogs/new windows and shared hosts. |
| **4. Respondent/progress/uploads** | Forms + Core validation/storage/auth; 1–3 | Direct URL/embed share definition/required/visibility/repeats/locale and normalized answers. Verify actual guest/member/expired/denied auth; never advertise anonymous writes/uploads without accepted contracts. Preserve revision/schedule/cap last-slot serialization, replay-before-admission and zero-field/confirmation receipts. Complete same-account save/resume, stale review and atomic final draft completion. Accept private replacement/hidden/removed/orphan/purge/download/cancel/reused-command/reboot paths. Lost/partial replies retain original identity and explicit lookup/retry. **Exit:** publish/embed → upload/save/resume/submit → recover confirmation/Entries without duplicate responses/claims/delivery. |
| **5. Partial entries** | Forms; 1, 4 | Preserve opt-in saved drafts and answer-redacted admin summaries. Define consented capture trigger beyond Save and Continue; never infer abandoned-keystroke consent. Reuse draft versions/expiry where sufficient; distinguish partials from responses/counts/limits/exports/routing. Broader operator answer access requires explicit capability/policy/auditing. Enforce opt-out/delete/retention/attachment cleanup and no expired resurrection. **Exit:** documented consent, visibility and expiry plus bounded recovery; summaries alone cannot close broader capture/access scope. |
| **6. Notification attachments** | Forms + Core outbox/contracts + Notifications; 4–5 | Preserve encrypted conditional merge tags and atomic reservation/rollback. Worker resolves bounded private references under service authority; no public URLs/paths/bytes in queue metadata. Define whole-message count/size/MIME/filename/provider bounds and retention/redaction versus pending delivery. Revoke access/clean leases/temp bytes without claiming erasure of delivered external copies. Prove local reproducible mail-sink attachments plus configured providers separately; rate limits/timeout/bad ack/exhaustion/crash-after-send use provider idempotency where available and report uncertainty. **Exit:** one reservation per destination, real sink delivery, safe access, restart/terminal status and authorized recovery. |
| **7. Entries/export/privacy** | Forms API/data/Web; 4–6 | Complete stable detail/search/filter/paging, empty/repeat/redacted/audit views and separated capabilities. Preserve headers/audit while deleting only authorized data. CSV formula/escaping/Unicode/order, redaction races/cancel/missing pages/stale totals cannot yield false success. Verify one authorized cursor without per-detail HTTP requests under the row/byte/time bounds above, including database sort/projection cost. Release URLs/controllers/temp files. Complete cross-owner privacy/cleanup visibility including uploads/pending delivery/legal retention. **Exit:** find/inspect/export/clean after reload with bounded queries and no private leaks; no implied historical restore UI. |
| **8. Integrations/lifecycle** | Forms hooks + provider Plugins; 2, 6–7 | Audit actual `forms.submission.beforeValidate`/`.created` registration and Core hooks; validate transformed inputs, ordering/deadlines/failure. Persist post-commit feed/webhook intent through existing tasks/outbox, scoped secrets/projections/signatures/replay IDs. Shared outbound policy handles DNS/redirect/private-network access; no secrets/answers in URLs/logs. Exposed test/status/disable/cancel/retry controls must work. Prove local receiver plus install/configure/use/upgrade/disable/re-enable; revoked code never executes queued work. **Exit:** durable registered integration and bounded dependency/lifecycle recovery without per-provider Core edits. |
| **9. Operational/security/resources** | Forms/Core operations + root; 1–8 | Fresh install/populated upgrade with least privilege/RLS, contention/rollback, query plans for lookup/search/admission/Entries/drafts/claims/purge/retention/outbox. Exercise capacity/leases/poison jobs/shutdown/missing bytes/expiry and consistent DB/private-object/key restore in disposable stores. Distinguish injection from physical exhaustion. Measure cold/warm builder/runtime/Entries, chunks/transfer/requests/latency/RSS/heap and repeated mount cleanup against frozen budgets; prove logs/caches/public projections redact. **Exit:** reproducible bounded recovery and recorded workload budgets without protected reset. |
| **10. Combined acceptance** | Root; every required exit | Reconcile/freeze sources/generated artifacts/catalogs/migrations before focused then full gates. Render complete Forms plus shared Profile/Post with Community/Twenty Twenty-Five, light/dark/system, English/Bangla/long labels, keyboard/touch/reduced motion, every dialog/tab/public embed/new window. Verify effects/recovery/cleanup; remove only owned auth/fixtures, restore dev and probes. **Exit:** no required gap/skip; compact result, completed pending removal and coherent commit/push. Broader builder/community/release goals remain independent. |

### Optional capability disposition

Optional inventory is not silently removed from an agreed add-on slice. Each
requested capability requires its own complete scope and the same acceptance.

| Capability | Owner and enabling gate |
| --- | --- |
| Calculations/chained selects/richer tags | Reusable Core bounded evaluation; Plugin formulas/providers. Define decimal precision, cycles/dependencies and server recomputation; no arbitrary expressions. |
| Signatures/geolocation/maps | Core field types/rendering/validation; consuming Plugin/provider owns account/geocoding policy. Consent, private storage, permission-denied/offline alternatives and retention. |
| Registration/account/OTP | Registration Plugin + Auth; registration-v1 is intake only. Credentials bypass ordinary answers/drafts/export/logs; duplicate identity and delivery recovery accepted first. |
| Payments/post creation/CRM routing | Separate payment/content/provider owners; current authorization, durable intent, exact money/webhook/refund/reconciliation and duplicate prevention as applicable. No payment secrets as answers. |
| Conversational/survey/quiz/poll | Owning Plugin, canonical Forms schema/receipts; explicit scoring/voting/access/result privacy, no second ledger. |
| Advanced spam/moderation | Owning security/moderation provider; honeypot is a separate existing control. Explicit review/failure policy; no required paid CAPTCHA. |
| Favorites/recent fields/history compare/restore | Later authoring enhancements through existing identity/revision/translation contracts, no extra schema store. |

### State and recovery acceptance matrix

Use the complete [roadmap state matrix](09-ROADMAP.md#complete-feature-acceptance-workflow)
for all 16 normal/failure/security categories; record batch-specific result,
durable invariant, recovery/cleanup and explicit inapplicability reasons first.
Forms-specific proof includes:

- Zero-visible-field receipts and maximum Unicode/repeat/choice/file bounds.
- No reconnect writes; partial/foreign receipts retain original identity and
  uncertain state for authorized read lookup and identical explicit retry.
- Concurrent final response/template slots, first-save locks and delivery/redaction
  commit only allowed transitions; unchanged replay adds no claims/delivery.
- Queue reservation failure rolls back response/draft completion/file claims;
  failed storage keeps bounded staged/purge recovery ownership.
- Durable worker/draft/receipt recovery differs from unsaved-memory reboot loss.
  Server-clock expiry never extends expired authority or resurrects erased data.
- Current tenant/owner/role/session controls receipt lookup, private download and
  worker sends. Bound CSV/filenames/URLs, provider/hook output and multipart input;
  caches/logs/public projections disclose no private answers/metadata.

### Verification execution and evidence

Follow [complete-feature acceptance](09-ROADMAP.md#complete-feature-acceptance-workflow)
and [engineering/UI rules](28-ENGINEERING_RULES.md#ui-and-design). Finish each
whole implementation slice first; serialize PostgreSQL fixtures and final browser
acceptance. Required unavailable gates remain open.

1. Focused Core/UI/Forms/API/Web/host tests and applicable PostgreSQL integration.
2. Root `pnpm test`, serialized `pnpm test:all`, `pnpm check-types`, `pnpm lint`.
3. `pnpm --filter @platform/api check:contracts`,
   `pnpm --filter @platform/api-client check:openapi`, Bangla `check:gettext` and
   `check:coverage`; manifests/catalogs, operation registration parity and affected
   `pnpm check:theme-tokens`.
4. Applicable fresh install/populated upgrade/migration smoke/RLS/query plans
   (`pnpm --filter @platform/api check:query-plans`), isolated client/server build,
   `pnpm test:performance`, soak/shutdown/storage and real mail/webhook delivery.
5. Single `node tools/platform.mjs dev`, committed Playwright config, frozen source,
   reused authenticated context and before/after snapshots at 1920×1080,
   1440×900, 1024×768, 390×844. Inspect actual dialogs/tabs/windows, focus,
   overflow, console/requests and save/reload/effects. Evidence/auth stays under
   ignored `output/playwright/`; remove auth and restore `/ready`, `/api/v1/info`,
   `/login`. No competing production bundle/listener.

Record revision, commands/waits, cache reuse and passed/failed/skipped/not-run.
Rerun affected gates after fixes; historical passes do not accept the final tree.

## Registration reference acceptance

The separate WordPress/BuddyBoss/AMS registration reference informs capabilities,
not local backend acceptance. Required reuse: Core month `YYYY-MM` and searchable
multiselect; bounded dependent campus/course/batch/department and roll lookup;
Core map/address/delegate controls with Plugin policy; Profile-owned field privacy;
conditional Alumni/Student/professional/donor groups; Auth-owned password/OTP; and
published Terms/Privacy in accessible nonempty dialogs. Never perform personal
lookup/account creation as part of read-only reference review.

Reference defects to avoid: empty legal panels, broken Escape/ARIA/meaningful
labels, unused desktop width and unhandled initial-load/dependency errors.
The registration-v1 starter remains attendee intake, not account creation.

## Comparative references

[Gravity Forms features](https://www.gravityforms.com/features/),
[confirmations/notifications](https://docs.gravityforms.com/confirmations-and-notifications/)
and [Save and Continue](https://docs.gravityforms.com/save-continue-gravity-forms/)
cover builder, responsive/accessibility, conditions/pages, field types/calculation,
files, merge tags, templates/import/export, API/hooks/routing and optional add-ons.
Use capability comparisons without importing WordPress-specific runtime behavior.
