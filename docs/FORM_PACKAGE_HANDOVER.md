# Forms package boundary

`plugins/forms` is the trusted compiled workspace package `@platform/forms`.
[Forms](29-FORM_BUILDER_PLAN.md) owns capability scope and acceptance;
[package boundaries](27-CORE_AND_SHARED_PACKAGES.md) owns placement.
Source extraction does not establish runtime or release acceptance.

| Owner | Current authority |
| --- | --- |
| Core | Canonical field/page/container/order/condition/repeat/width JSON, shared builder/renderer/validation, masks, locks and bounded source primitives. Reusable signature/geolocation/address fields belong here; provider policy stays with consumers. Shared consumers never import Forms business modules. |
| Forms | `src/server` owns definitions/revisions, persistence, settings, confirmations, progress, submissions/Entries/export, templates, private attachment metadata, retention and Form hooks. `src/browser` owns its screens and respondent flows. |
| API host | `api/src/core/forms-runtime.ts` composes trusted authorization, activation, fields, locks and delivery. HTTP dispatch, OpenAPI/generated clients, `api/db/migrations` and database fixtures remain host-owned. No parallel schema or storage ledger. |
| Web host | App routes and `web/src/features/FormsHost.tsx` supply the existing router, Site links, localization, navigation guards and admin components through one typed `FormsHostProvider`. The Forms catalog falls back to the host catalog. |
| Other Plugins | Payments, account registration/OTP, provider credentials, CRM/SMS/email adapters and survey/quiz/poll policy retain their own lifecycles. Guarded capabilities and required add-on gates remain in the Forms guide; `registration-v1` is intake only. |

Passwords, moderation and a distinct Don't Save policy remain unsupported;
redaction does not implement Don't Save. Credentials/OTP never become answers.

## Public contracts

- Server: `@platform/forms`, `/registration` and `/server/*`; browser components:
  `/browser/*`, with explicit `/browser/{host,api,hooks,model,types}` entries.
- Forms consumes published `@platform/api` subpaths for tenancy, transactions,
  hooks, activation, roles, tasks, private storage and notifications. Browser code
  uses public Core/UI/client packages and host injection, without private Web imports.
- Generic answer conversion, CSV/date utilities and source controls belong to
  Core. Profile/Post reuse them without importing Forms persistence or screens.
- Package unit/browser tests stay with Forms; host/database/migration tests live
  in `api/src/integration/forms`. `tools/forms-package-boundary.test.mjs` enforces
  import direction and removal of the old implementation trees.

## Distribution limit

The canonical manifest declares `serverEntry: "server.mjs"` as its artifact
target. The Marketplace builder uses an explicit entry file, defaulting to
`src/registration.ts`; it does not infer package exports. Forms currently exposes
a trusted service-registration factory, rather than an isolated worker descriptor.
The current installed SDK cannot host its arbitrary relational queries and HTTP
services. This workspace extraction therefore does not establish an independently
installable Forms Marketplace release. Preserve the existing JSON/API and database
authorities when addressing that separate execution boundary.

## Acceptance requirements

Combined acceptance remains required on the final revision: package boundaries,
full workspace/contracts/catalogs/build, migration/upgrade/RLS/query plans,
resource/security/recovery, real configured delivery, and four-viewport rendered
Forms/Profile/Post journeys with save/reload and cleanup. Follow the
[Forms completion sequence](29-FORM_BUILDER_PLAN.md#forms-and-core-completion-sequence)
and [engineering rules](28-ENGINEERING_RULES.md); current ownership and unpassed
gates belong only in `pending_log.md`.
