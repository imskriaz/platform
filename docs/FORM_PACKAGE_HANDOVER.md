# Forms package extraction

Extract form management into an independently packaged Forms Plugin. Keep the
shared JSON builder, validation, rendering and reusable field types in Core.
Payments remain separate. [Forms](29-FORM_BUILDER_PLAN.md) owns capabilities;
[Core/shared packages](27-CORE_AND_SHARED_PACKAGES.md) owns placement.

## Boundary

| Owner | Required responsibility |
| --- | --- |
| Core | Field/page/container/order/condition/repeat/width model, shared `FieldSchemaBuilder`, renderer, normalized values, signature and geolocation/address field types, reusable merge-tag/provider/feed primitives. |
| Forms package | Records/revisions, schema persistence, management routes/screens, settings, confirmations, notifications, entries, templates, preview/publish/archive, retention, private attachment metadata and Form-specific hooks/adapters. |
| Other packages | Payment state/providers/webhooks/reconciliation; account registration/OTP; CRM/email/SMS adapters; surveys/quizzes/polls/conversational policy. Provider credentials and geolocation/account policy remain with their consuming package. |

Reuse Core tenancy, authorization, OpenAPI, idempotency, tasks/outbox, storage and
translations. Shared field consumers must not import Forms persistence or routes.
Gravity Forms/Gravity Perks provide capability references, not a second schema.

The shared builder uses one header, content-driven canvas, inline searchable
insertion dialog, stable settings URLs and keyboard/native drag operations.
No permanent field-picker column. Selected fields use the current single inline
44px Resize slider; do not restore obsolete edge/corner handles.

## Extraction gates

1. Inspect current sources: Forms implementation remains under
   `api/src/plugins/forms` and `web/src/features/forms`; reuse its existing
   confirmations, drafts/receipts, attachments, templates and Entries behavior.
   Source presence and old receipts do not accept package extraction.
2. Define the manifest, public exports, dependency direction, API/client entry,
   route/registration ownership and migration ownership. Add an import boundary
   check preventing Core from importing Forms business modules.
3. Re-home through approved Plugin packaging without changing the canonical JSON
   contract or duplicating storage. Preserve every caller, generated contract,
   translation and lifecycle handler. Reconcile missing Gravity-style capabilities
   through the [completion sequence](29-FORM_BUILDER_PLAN.md#forms-and-core-completion-sequence).
4. Prove Forms plus Profile/Post/Registration consumers author and render the same
   definition through public Core APIs. Every visible control must validate,
   save/reload and produce its effect. Passwords/OTP never become ordinary answers.
5. Finish the applicable recovery matrix before tests; then focused package/Core
   checks, full workspace/types/lint/build, contracts/migrations/RLS/query plans,
   resource/security and four-viewport rendered functional acceptance. Follow
   [engineering rules](28-ENGINEERING_RULES.md) for source freeze, isolated build,
   save/reload, moves/resize/dialogs, keyboard, Entries and failure recovery.
6. Update package manifests, generated contracts and owning guides together;
   record only current tasks in pending and compact verified results in PROJECT_LOG.
   Commit/push the coherent extraction only after its required gates pass.
