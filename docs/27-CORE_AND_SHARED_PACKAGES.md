# Core and shared packages

Canonical placement: small reusable Core, public WordPress-style extension points,
and coherent independently owned product Plugins.

## Core owns primitives

Core capabilities serve multiple product areas without community/customer policy:
identity/tenancy/forced RLS/session/capabilities; HTTP/OpenAPI/validation/errors/
paging/replay/limits; database transactions/migrations; bounded hooks/registries/
lifecycle/dependencies/execution; tasks/outbox/notification/media/search/events/
realtime; catalogs/declarative templates/layouts/partials/slots/semantic UI; typed
config/diagnostics/health/resources/recovery. Product records/policy stay outside.

Web imports `@platform/api/diagnostics` and `@platform/api/request-configuration`
without loading router/extension registries. The public API root retains exports.
Core owns notification contracts/credentials/outbox/idempotency/retry/workers;
`notifications` Plugin registers email/SMS/CRM/webhook adapters without another
queue or delivery ledger.

## Typed database authoring

`@platform/api/database/orm` exports `transactionOrm(client)` and
`executeOrm(client, builder)` using pinned `drizzle-orm@0.45.4`. Build/compile
queries inside the existing authorized transaction and execute on its exact
checked-out `PoolClient`:

```ts
const query = transactionOrm(client).update(termTable)
  .set({ name: input.name })
  .where(and(eq(termTable.networkId, tenant.network_id), eq(termTable.id, termId)));
await executeOrm(client, query);
```

Terms mutations are initial consumers. Mappings cover owned write fields; compare
with migrated PostgreSQL metadata. SQL migrations own defaults/identity/constraints/
triggers/forced RLS; repository policy/locks/projections remain authoritative.
`executeOrm` preserves native errors, BIGINT strings and date parsers. No direct
Drizzle connection/transaction/execution, generated schemas or ORM migrations.
The API owner maintains pin/mapping parity and dependency provenance/audit;
expand only through accepted owning query slices. See [ORM decision](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md#orm-decision).

## Shared packages

Extend existing `core/` packages before adding one. Shared behavior needs multiple
consumers, a narrow public API/owner, no tenant-specific branches and focused
contracts. File length/screen boundaries alone do not justify another package.

`@platform/field` owns JSON schema editing/validation; separately exported
`@platform/ui/field-schema-builder` owns controlled authoring. Forms, Profile and
Post Fields own persistence/policy and may reuse JSON without stored Form identity:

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

Host save/import validates schema and owns revision/auth/persistence/recovery;
builder emits the same field/container/page/order/width contract. Shared reusable
field types include signature/geolocation; provider/account policy remains
consumer-owned. [Forms](29-FORM_BUILDER_PLAN.md) owns capability support/gaps.

`FieldTranslationProvider`/`translate` supply static control copy without changing
authored labels/options/values. Native `month` stores `YYYY-MM` (0001-01–9999-12);
`searchable_multiselect` uses checkbox JSON string arrays/local filtering and the
shared 100-selection cap.

`@platform/forms` owns server and browser Forms business modules. API composition,
HTTP/OpenAPI and migrations remain host-owned; browser adapters inject navigation,
localization and administration primitives through `FormsHostProvider`. Forms uses
published host subpaths; reusable Core modules never import Forms. The boundary
check rejects old implementation trees and private host imports. Forms translations
use their own domain with shared platform fallback.

## Plugins, Themes and Languages

Plugins own coherent business records/routes/policy/hooks/tasks/UI/catalogs and
consume public Core/contributions. Profile owns member facts/privacy/directory/
connections; Community groups/activity; Forums/Messaging/Moderation/Memberships
remain separate. Reusable editor behavior belongs in shared packages, not each
tool Plugin. Plugins never duplicate Core auth/storage/translation/UI.

Themes own validated declarative presentation/tokens/layouts/parts/slots/settings;
Languages own catalogs. Neither becomes executable Plugin or content authority.

Before new code identify existing owner, multiple consumers, why current package
cannot serve them, public API/bounds tests and removal/recovery. Follow
[acceptance](09-ROADMAP.md#complete-feature-acceptance-workflow) for affected
consumer, contract/catalog, build/database and rendered verification.
