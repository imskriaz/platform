# Forms package handover

Use this brief as the starting context for a separate implementation chat.

## User decision

Extract a Forms package that owns form-management behavior: form creation,
definitions, pages, field placement, settings, confirmations, notifications,
entries, templates, publishing, and the Forms admin screens/routes. Keep the
reusable builder and field system in Core so Profile, Posts, Registration, and
future packages can use the same JSON contract. Payments are a separate package.
Geolocation and signatures are Core field types (provider/account policy stays
with the consuming package). Gravity Forms and Gravity Perks are the feature
reference; put reusable primitives in Core and form-specific policy/records in
the Forms package.

The compact builder direction is retained: one shared header, content-driven
canvas, inline plus insertion that opens a searchable picker, inspector/settings
screens with stable URLs, no permanent right field picker, compact responsive
layout, accessible keyboard operations, native drag/drop, and visible
edge/corner resize handles.

## Package boundary

### Core (`core/*`)

- JSON field-definition, page, container, ordering, condition, repeat, and
  width/resize model plus validation and migrations of the model.
- Shared `FieldSchemaBuilder` UI and field renderer/control contracts.
- Field types and normalized submission behavior, including signature,
  geolocation/address, file, calculated, date/time, repeat, conditional, and
  searchable controls. Core must not own form records or product policy.
- Shared authorization/tenancy, HTTP/OpenAPI, idempotency, task/outbox,
  notifications, storage, translation, responsive UI, and extension contracts.
- Gravity-style reusable primitives: conditional logic, merge tags, entry
  lifecycle, feeds/actions registry, scheduling/retry, pagination, export,
  and provider interfaces. Keep provider credentials and business policy out
  of Core.

### Forms package (`plugins/forms` or the repository's approved plugin package
location)

- Form records, definition persistence, revisions, pages and field inventory.
- Builder admin routes/screens, settings, confirmations, notifications,
  entries, templates, preview, publish/archive, retention and form policies.
- Form-specific hooks, feeds, merge-tag registration, response receipts,
  private attachments, and adapters to Core primitives.
- Forms API/OpenAPI routes, migrations, translations, package manifest, tests,
  and browser acceptance.

### Separate packages

- Payments: its own package, credentials, providers, checkout/payment state,
  webhooks, retries, and reconciliation. Forms may expose a typed extension
  point but must not implement payment behavior.
- Registration/account creation: its own package; never treat passwords or OTP
  as ordinary form answers.
- External CRM/email/SMS/provider integrations: package-owned adapters using
  Core task and credential contracts.

## Current repository state

- Current branch: `feat/node-react-cutover`.
- Current HEAD: `4bc24ccf` (`docs(forms): record authenticated browser acceptance`).
- Working tree was clean at handover.
- The existing implementation is still under `api/src/plugins/forms`; the
  package extraction and manifest boundary are not complete.
- Core already exposes the reusable JSON builder/field contracts and the Forms
  editor consumes them. Preserve this direction while moving Forms persistence
  and screens behind the package boundary.
- Private attachment lifecycle, templates, confirmations, notifications,
  entries, drag/drop, resize, responsive density, and several recovery paths
  have been implemented in the current Forms code. Treat them as code to move
  or adapt, not as a reason to duplicate contracts.
- Focused Core/API/Web checks, full API/Web regression, PostgreSQL attachment
  checks, OpenAPI drift, types and lint have passed on the recorded milestone.
- Production Vite compilation reaches module/SSR compilation but Windows
  promotion of the generated bundle has returned `EPERM`; do not overwrite
  the running development bundle. Use an ignored isolated checkout for the
  build gate.
- The recorded browser probe checks four widths and route availability, but a
  fresh package extraction still needs functional rendered acceptance with
  save/reload, drag/drop, resize, dialogs/screens, keyboard, entries and
  failure recovery.

## Gravity-style inventory to finish

Audit each item against the boundary above and implement the missing end-to-end
slice rather than adding a UI-only control:

- Core field types and validation: text, choice, date/time, file, signature,
  geolocation/address, calculated, repeat, conditional visibility, pages,
  containers, required rules, merge tags, and normalized values.
- Forms package: form CRUD, revisions, templates, builder operations,
  confirmations (multiple ordered conditional rules), notifications/routing,
  entries/search/export/detail, spam protection, retention/redaction, preview,
  publishing, private attachments, and recovery.
- Core extension contracts: feeds/actions/filters, provider registry,
  bounded task execution, retries, idempotency, credentials, and delivery
  status.
- Forms adapters: webhooks/data routing, email/notification feeds, entry
  actions, conditional feeds, and audit events. Persist durable work through
  Core tasks/outbox; do not send from an uncommitted request.
- Separate future packages: payments, CRM/provider integrations, account
  registration, conversational forms, surveys/quizzes/polls, and other
  product-specific add-ons.

## Acceptance gates for the next chat

1. Define the package manifest, public exports, dependency direction, route
   ownership, migration ownership, and an import check that prevents Core from
   importing Forms business modules.
2. Move or re-home Forms code without changing the shared JSON schema. Add a
   package-level API/client entry point and typed extension registration.
3. Prove every visible control survives save/reload and reaches the owning
   API/database contract. Cover authorization, tenant isolation, malformed,
   stale, duplicate, offline, timeout, retry, cancellation, queue/storage
   limits, reboot/recovery, and dependency failure paths.
4. Verify Core consumers can build and render the same JSON definition without
   importing Forms persistence or routes.
5. Run focused package/Core tests, full workspace tests, types, lint, build in
   an isolated checkout, migrations/OpenAPI drift, database/RLS/query plans,
   resource/security checks, and Playwright at 1920x1080, 1440x900, 1024x768,
   and 390x844. Reuse one authenticated context; capture before/after
   screenshots and inspect dialogs, keyboard behavior, overflow, console and
   requests.
6. Update `docs/27-CORE_AND_SHARED_PACKAGES.md`,
   `docs/29-FORM_BUILDER_PLAN.md`, `PROJECT_LOG.md`, package manifests, and
   generated contracts together. Commit and push only the verified coherent
   extraction.

## Start prompt for the next chat

> Continue from `D:\Projects\platform`, branch `feat/node-react-cutover`,
> using `docs/FORM_PACKAGE_HANDOVER.md` as the authority. Extract the Forms
> management package while keeping the JSON builder, field types (including
> geolocation and signatures), validation, rendering, and shared primitives in
> Core. Keep Payments separate. Audit Gravity Forms/Gravity Perks capabilities,
> implement the missing end-to-end slices, preserve tenancy/RLS/idempotency and
> the compact responsive builder, then run all acceptance gates. Do not claim
> completion while package extraction, rendered functional checks, or build
> promotion remain open.

