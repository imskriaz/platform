# Core and shared package boundary

This is the canonical placement rule for new capabilities. The goal is a small, reusable Core with WordPress-style extension points, not a large collection of narrowly overlapping Plugins.

## Core owns primitives

Core may contain a capability only when it is required by multiple product areas and has no community or customer-specific policy. Core owns the canonical contracts and bounded implementations for:

- identity, tenancy, forced RLS context, capabilities, sessions, and authorization primitives;
- HTTP/OpenAPI, validation, error envelopes, pagination, idempotency, and request limits;
- database transactions, repositories, migrations, query planning helpers, and resource bounds;
- actions, filters, priorities, lifecycle registration, extension manifests, dependency checks, and trusted execution;
- tasks, notifications, media, search, event delivery, realtime connection/authentication, and retry primitives;
- translation identity/catalog loading, declarative template compilation, named layouts/partials, React slots, and semantic UI primitives;
- logging, health/readiness, metrics, configuration validation, and cleanup/recovery utilities.

Core must not own community records, product policy, customer content, route-specific UI, or a Plugin's business tables.

The Web host uses `@platform/api/diagnostics` and
`@platform/api/request-configuration` for server primitives without loading
the API router and extension registries. The public API root retains its exports.

Core owns notification contracts, credential binding, durable outbox state,
idempotency, retry, and delivery workers. The `notifications` Plugin owns
provider adapters for email, SMS, and CRM/webhook transports; adapters register
through the Core driver registry and never add a second queue or delivery
ledger.

## Typed database authoring

`@platform/api/database/orm` provides `transactionOrm(client)` and
`executeOrm(client, builder)` using exact `drizzle-orm@0.45.4`. Within the
existing authorized transaction, build a typed query and execute its compiled
SQL on that same checked-out `PoolClient`:

```ts
const query = transactionOrm(client).update(termTable)
  .set({ name: input.name })
  .where(and(eq(termTable.networkId, tenant.network_id), eq(termTable.id, termId)));
await executeOrm(client, query);
```

Terms create/update/delete are the initial consumers. Table mappings describe
only their owned write fields; compare them with migrated PostgreSQL metadata
in acceptance. SQL migrations own identity/defaults, constraints, triggers and
forced RLS. Existing repository policies, locks and safe response projections
remain authoritative. Use `executeOrm` to preserve native PostgreSQL errors,
string BIGINT values and date parsers. Direct Drizzle execution, connection or
transaction creation, schema generation and ORM migrations are outside this
contract. Adopt further owning query families with complete scoped acceptance.

The stable package is Apache-2.0, supplies ESM exports and has no runtime
dependencies beyond optional driver peers; this integration uses existing `pg`
and its types on Node 24. Package/lock integrity and dependency audit are checked
at acceptance. The API owner maintains the pin and mapping parity; no upstream
source is copied. See [ORM acceptance](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md#orm-decision).

## Shared packages own reusable product-neutral behavior

Put repeated behavior in one package under `core/` when two or more extensions need the same typed contract or implementation. Prefer extending an existing package over creating another one. A shared package must have one owner, a narrow public API, no tenant-specific branching, and focused contract tests. Examples are `@platform/extensions`, `@platform/plugin-ui-sdk`, `@platform/api-client`, `@platform/field`, `@platform/i18n`, and notification contracts.

Do not split a shared package merely to shorten a file or mirror a screen. Add a package only when it removes duplication, has an independent authority, and can be versioned and tested independently.

The JSON field builder uses existing shared packages: `@platform/field` owns
schema editing and validation; `@platform/ui/field-schema-builder` exports
`FieldSchemaBuilder` separately from the shared runtime UI.
Consumers provide `definition`, `onChange`, `mode`, `schemaLabel`, and their
translation function. Forms, Profile and Post Fields own persistence and policy.
Schema JSON can be validated and reused without a stored Form identity.

A consumer imports the existing package exports and keeps its JSON in host state:

```tsx
import { FieldSchemaBuilder } from '@platform/ui/field-schema-builder';
import { validateFieldSchemaDefinition } from '@platform/field';

<FieldSchemaBuilder
  definition={schema}
  onChange={setSchema}
  mode="definition"
  schemaLabel="Fields"
  translate={translate}
/>
```

Validate the JSON at the host's save/import boundary. The host owns revision
handling, authorization, persistence and error recovery; the builder emits the
same typed schema for field, container, page, order and size changes.

`FieldTranslationProvider` supplies static builder and runtime control copy to
shared dialogs and forms; individual builders and forms can also accept
`translate`. Authored labels, options and values remain unchanged. The native
`month` field stores canonical `YYYY-MM` text (0001-01 through 9999-12).
`searchable_multiselect` renders the existing checkbox JSON string-array
contract, with local option filtering and the shared 100-selection limit.

## Plugins own business capabilities

One Plugin may own a coherent user-facing domain and its records, routes, policies, actions, filters, tasks, UI, and translations. Related screens stay in the same Plugin when they share the same business authority. Current ownership is:

- Profile: member fields, privacy, directory, and connections;
- Community: groups and activity;
- Forums, Messaging, Moderation, and Memberships: separate domains;
- Text Analysis and similar developer/product tools: one coherent tool domain, with common editor behavior in shared Core packages.

Plugins consume Core contracts and publish contribution points. They do not edit Core or duplicate its storage, authorization, translation, or UI primitives.

## Themes and Languages stay separate

Themes own validated declarative presentation, tokens, layouts, partials, slots, and Theme settings. Languages own catalog data and translation resources. Neither is an executable Plugin registry or a second content authority.

## Decision test for new code

Before creating a module, answer: (1) which existing authority owns the fact, (2) which two consumers require it, (3) why an existing shared package cannot provide it, (4) which API and tests prove its bounds, and (5) how removal and recovery work. If those answers are absent, keep the change in the owning package or Plugin.

## Verification

Run the package's focused tests, workspace types/lint/build, extension manifest and catalog checks, API/OpenAPI drift checks, and the affected Playwright journeys. Record the result and any unmeasured performance claim in [`26-NODE_REACT_CUTOVER_PLAN.md`](26-NODE_REACT_CUTOVER_PLAN.md) and `PROJECT_LOG.md`.
