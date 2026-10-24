# Plugin developer guide

Plugins extend typed, bounded Core contracts rather than fork routing, authorization, data or UI. Manifest family/key is identity; workspace folders are packaging locations and installed assets use verified release metadata.

Installed SDK behavior below includes authored, unverified work. Current release gates belong in the [cutover plan](26-NODE_REACT_CUTOVER_PLAN.md), with active work in `pending_log.md`. Contract, migration/RLS/lock-contention, full regression, catalog/artifact/deployment, restart/revocation, resource and four-viewport browser acceptance remain required; source tests do not establish release acceptance.

## Packaged roles and Post types

Signed `contributions` SDK v1 permits up to 16 owner-prefixed roles, 16 Post types and 128 stable message identities. Labels use the owner catalog. Post types reuse Core Posts, fields, taxonomies, routes and publishing, declare all nine publishing actions and cannot collide on public rewrite bases. The `text-analysis` reference declares Notes and Reviewer.

Plugin roles are Network/Site identities, never Platform authorities, administrator replacements, defaults or automatic grants. Discovery/activation do not write assignments. Explicit administrator policy/assignment edits materialize owner-tagged relational roles; labels, lineage and default status remain declaration-owned. Reset removes only unassigned local decisions. Effects recheck assignment, membership, release generation, exact dependencies and activation in the transaction.

Migration 00074 fences contribution reference writers against activation/removal. Retained Posts, Post-type overrides, field schemas and role decisions prevent dropping identities or changing referenced publishing capabilities. Invalid candidates roll back/quarantine without replacing active state. Disable/quarantine retains records and removes executable authority; ordinary mutation/cleanup requires a restored validated release. Removal conflicts while references remain. Trusted database maintenance may archive/delete retained quarantined rows without admitting references or running inactive code.

Hold installation, scope, policy and schema fences through effects. Policy writers acquire the global policy fence before installation/hierarchy locks; schema reads fence absent roots. Outages roll back; catalog failures preserve explicit source text. Existing storage/deployment/task authorities own capacity/restart cases.

## Installed business storage cutover

Installed handlers are invocation-local: module globals/closures cannot persist across requests, users, Sites or targets. Use Records, Tasks and bounded host services. Nested actions/filters share only the owning invocation. Metadata must be deterministic; descriptor drift fails before execution. Compiled operator-trusted integrations retain their separate execution boundary.

### Bounded host services

Signed runtime services `plugin.cache.get/set/delete`, `plugin.media.list/get` and `plugin.notifications.enqueue` each require an exact owner capability/action in `hostPermissions`. Requesters recheck active identity, membership and policy in the effect transaction; scheduled Site cache/media reads require the signed Task ceiling. Notifications never adopt scheduled identity. Release, activation and catalog fences apply throughout.

| Service | Contract and recovery |
|---|---|
| Cache | Evictable derived scalar data only; never business facts, credentials, sessions or secrets. Host namespaces owner/version/generation/Network/Site/requester-or-scheduled origin. Restart/eviction/unavailability is a miss; no durability or cross-process consistency. Signed limits: TTL ≤1h, entry ≤32 KiB, owner ≤256 entries/1 MiB across requester namespaces. `PLUGIN_CACHE_GLOBAL_BYTES`/`PLUGIN_CACHE_GLOBAL_ENTRIES` default 16 MiB/4096, maximum 64 MiB/16384. Full admission returns `stored:false`; overwrite/delete/expiry release capacity. Failed authorization/commit drops owner cache. |
| Media | Canonical active/ready safe metadata and existing URLs only; requester also needs `core.assets:view`. No storage keys, checksums, paths, bytes, upload or arbitrary file operations. List 1–32 items, offset 0–10000. Missing/deleted/staged/inaccessible records return no item. Mutation stays on the asset HTTP pipeline. |
| Requester notifications | Signed owner declaration keys and subject/body catalog messages; resolve active selected Language → Site primary → explicit source fallback. Input supplies declaration and bounded deduplication key, never recipient/prose. Host queues requester-only in-app delivery through the encrypted transactional outbox. Exact replay returns existing identity before capacity/catalog work, even after terminal payload cleanup; changed declaration conflicts. Quota, channel/key/storage/cancellation failures leave no partial metadata/payload. No external providers/addresses or bulk audience. Existing retry/retention remains authoritative. |

### Records and migrations

The signed manifest declares an immutable migration prefix and typed tables/columns; PostgreSQL migrations and the host DDL executor own actual schema/ledger. Plugins receive no SQL or credentials. Permit relation creation or appended columns with validated constant defaults: ≤8 relations, ≤16 columns each, ≤32 append-only migrations. Explicit Site/user scopes reject caller tenant/actor fields. Translatable text retains resource/field/locale identity and explicit fallback/override/reset; internal text remains canonical.

`plugin.records.create` accepts exact declared values. The host derives UUID from command identity and table/Network/Site/user scope, stable across compatible upgrades. Reads use bounded projected keyset pages; writes require revisions and exact retries do not repeat effects. Delete clears content/locale children but keeps an identity/revision tombstone so old creates cannot resurrect it. `PLUGIN_RECORD_CAPACITY` includes tombstones per owner/table/Site/user scope: default 10000, maximum 1000000. Declared purge resumes in batches; retain preserves records. Missing/reordered applied migration prefixes fail closed; schema/release evidence survives removal.

Browser/mobile records use `/extensions/{pluginKey}/records/{tableKey}` with fixed `X-Plugin-Version` and `X-Plugin-Activation-Generation`. The host checks both under the installation lock before authorization/effects; same-version reactivation cannot adopt old commands. Migration 00068 creates fresh generations. UI clients remount on generation change, cancel revoked lifetimes and reject late results. Persistence-only clients discover identity through `GET /api/v1/extensions/{pluginKey}/record-descriptors/{tableKey}`, which checks read capability and returns no business rows. No application screen or Plugin-management grant is required. JSON input is bounded at 512 KiB separately from field/page limits.

A persistence-only package declares matching `persistence`/`runtime` services and registers exact empty task/hook handlers when unused. UI, settings and application descriptors stay absent unless declared. `text-analysis` demonstrates metrics/translatable-note records, bounded list/detail/save/override/reset/delete and no retained analysis source text. Complete durable-record, standalone-route, removal/reinstall and restart acceptance remains required.

### Task authority and scheduler

Durable Plugin Tasks carry host-owned requester/scheduled origin, owner/version/generation and task identity. Requester dispatch and every effect recheck current user membership/policy/capability. Scheduled Tasks have only signed Site Task authority; missing/revoked requester identity never falls back to scheduled authority. Queue-worker privilege grants no record access; generic Core Tasks retain null Plugin authority metadata.

Requester effects hold shared fences until commit; role policy, hierarchy, assignment and membership writers use matching exclusive fences. `lock_current_requester(user, network, site)` pins active status and current administrator flags before Site/hierarchy locks and returns no row after revocation. Read current policy on the same client; never reuse actor snapshots. Activation retirement/catalog replacement cancels stale effects before commit. Migration 00072 irreversibly retires unattributed dispatch rows; applied 00070/00071 remain unchanged.

Requester admission is `POST /extensions/{pluginKey}/tasks/{taskKey}` with version/generation headers and bounded idempotent input, also for runtime-only packages. Actor, tenant, origin and authorization overrides are prohibited. Scheduler insertion and per-Plugin/Network/Site next-index progress share one locked transaction. Partial Sites resume first, then least recently visited Sites; every attempt consumes pulse budget including deduplication. Progress pins release/generation; replacement resets under the installation fence. Periodic downtime coalesces into the current bucket without historical catch-up. Cleanup is bounded.

### Localized settings

Text settings and editor flows are authored and await complete database/browser/recovery acceptance. Migration 00067 stores immutable primary-language identity and bounded locale children on existing Settings with forced RLS, shared revisions and cascading cleanup. Text declarations require empty defaults and ≤32768 UTF-16 units; complete Setting JSON is ≤256 KiB UTF-8.

The signed-source reader resolves Site → nearest Network → Platform in one bounded query for exact active-release fields. Revision hashes include trusted scope, Setting IDs/revisions, selector, current Site primary Language, source/child identity and activation, preventing value restoration from reviving an old revision. Source selection precedes child lookup: missing children stay missing and never borrow ancestor translations; saved empty text remains saved. Primary reads validate immutable language identity. New overrides need the active Site primary Language; existing-resource writes retain/validate their original Language after default changes and alter only edited fields.

Snapshots require `locale`, `primary_locale` and read-only per-field `fields` metadata: default/Platform/Network/Site source and `none`, `primary`, `saved` or `missing` state. Reads accept optional canonical active `locale`; missing children display marked primary fallback, inactive Languages are unavailable and corrupt/partial children fail admission. Read snapshots and primary replacement inputs are distinct generated contracts. Browser caches isolate primary/selected locales under the owning lifecycle prefix.

`POST /extensions/{pluginKey}/settings/{fieldKey}` takes `revision`, `locale`, `action`, `value`. `locale:null` selects the primary Site override; `override` saves a scalar, `reset` requires null. Equal inherited values can become explicit overrides without copying peers. Primary reset removes locale children and reveals inheritance. Locale writes require an existing Site-owned text Setting, reject ancestors/primary locale and affect only that child. Saved empty is distinct from missing; unchanged values/missing-child resets do not bump revisions. Stale input conflicts before effects; uncertain writes require an owning-locale read before retry. Language/installation/settings/parent locks, RLS and request-to-commit cancellation protect effects. Child capacity blocks new admission while preserving update/reset recovery.

The editor uses URL selections `settings_locale` and `setting` with one contextual field surface. Inherited/missing values stay read-only until explicit blank authoring; reset states its resource/locale consequence. Operations consume primary `settings`; registered UI consumes host-admitted `localizedSettings`. Numeric-only packages reuse primary without an extra locale query. Failed locale reads block presentation rather than adopt unrelated cache; empty saved headings render nothing and text uses escaped React content. `text-analysis` declares an empty-default Heading reference.

Writes cancel prior reads and invalidate owning views; direct entry prefetches only its selected locale. Permission denial hides cached fields; dependency/refresh failure makes them read-only. Stale/uncertain writes retain drafts and require reload. Navigation/history guard unsaved/pending work; disposal cancels late results. Catalog/artifact, concurrent/reboot and rendered acceptance remain open.

### Installation resources and recovery

The shared Plugin/Theme/Language installer validates manifests/attestations before traversing a bounded graph, resolves shared nodes once, prepares every artifact, then stages dependency order in one transaction under family and sorted-owner locks. Active releases remain available. Strict metadata/body readers bound decoded bytes and identity lengths; archives stop at signed size. Body failures never replay HTTP. Cancellation holds admission until actual settlement; ignored cancellation fails readiness after grace and requires process replacement.

Typed bounds live in `api/src/core/extension-installation/configuration.ts`:

| Selector | Default | Range |
|---|---|---|
| `EXTENSION_INSTALL_MAX_PLAN_BYTES` |100 MiB|1 MiB–1 GiB|
| `EXTENSION_INSTALL_MAX_EXPANDED_BYTES` |200 MiB|1 MiB–2 GiB|
| `EXTENSION_INSTALL_TIMEOUT_MS` |180000 ms|50–600000 ms|
| `EXTENSION_INSTALL_SETTLEMENT_GRACE_MS` |1000 ms|50–5000 ms|
| `EXTENSION_INSTALL_CONCURRENCY` |2|1–8|

Plan admission counts each immutable release once, including prepared reuse/race retries, and rejects before extraction; per-archive expanded limit remains 100 MiB. ZIP inspection/extraction/integrity process sequentially and await cleanup. There is no installation queue. Expired work cannot advance preparation or start commit, slots remain held through settlement, and uncertain late commits recover by exact-release retry. Retention/quota behavior is defined under [aggregate storage](#aggregate-extension-storage); authored phase/security/restricted-database/resource recovery is not acceptance evidence.

## Choose the execution model

| Capability | Trusted compiled Plugin | Installed package implementation (acceptance pending) |
|---|---:|---:|
| Core hooks and compiled services | Yes | Owner actions/filters and published bounded Post projections; no arbitrary Core service access |
| Post types, blocks, roles, Site UI contributions | Yes | Signed roles/Post types, blocks/widgets/shortcodes, capabilities, operation screens and trusted UI; complete SDK acceptance remains open |
| Notification drivers and managed connections | Yes | Yes |
| Publish a versioned Plugin contract | Yes | Yes |
| Consume a Plugin contract | Runtime-owned integration only | No worker client yet |
| Lifecycle callbacks and ordered migrations | Yes | Host-executed append-only typed schema and resumable declared purge/retain removal; no downloaded SQL |
| Browser code | Compiled with `web` | Optional separately signed UI using the published React SDK; requires reviewed publisher trust |
| Distribution | Source/workspace build | Signed `server.mjs` ZIP with optional signed UI and declarative assets |

Compiled Plugins are trusted application modules. Installed packages declare bounded contributions in their signed manifest and exact registration. Generic operations and record APIs use the published OpenAPI contract; routes and tenant authorization remain host-owned. Arbitrary URLs, downloaded SQL and unregistered browser imports are rejected. Signatures, worker permissions and same-origin UI integrity do not establish a hostile-code sandbox. The architecture plan remains open until every required SDK surface and recovery gate passes.

## Package shape and manifest

Use `plugins/<key>/` with `manifest.json`, `package.json`, `LICENSE`, `src/registration.ts`, implementation files, and tests. Keys are lowercase kebab case with at most 64 characters. `package.json.version` and the manifest `version` must match.

```json
{
  "key": "acme-delivery",
  "name": "Acme Delivery",
  "summary": "Delivers notifications through Acme.",
  "author": "Acme",
  "version": "1.0.0",
  "hostApi": 1,
  "allowedScopes": ["network"],
  "dependencies": [],
  "serverEntry": "server.mjs",
  "translation": { "textDomain": "acme-delivery", "sourceRoots": ["src"] }
}
```

- `allowedScopes`: the narrowest of `platform`, `network`, or `site` needed by the Plugin.
- `dependencies`: exact `{ "key", "version" }` pairs. Duplicate, unavailable, cyclic, or mismatched dependencies fail closed.
- `serverEntry`: always `server.mjs`; the builder generates it.
- `translation`: declares the owner's text domain and extraction roots. Installed UI/blocks declare static strings; independently installed Language packages supply data-only owner catalogs. Missing catalogs use explicit source-language text and can be retried. This does not translate editable settings or business data automatically.
- Stable releases use normal semver. A prerelease such as `1.1.0-beta.1` belongs to the beta channel.

## Marketplace registration

Export exactly one immutable `registration` object. The worker rejects empty or unknown registrations, unowned contribution keys and duplicates. Each signed contribution family has its own validated bounds. See `plugins/text-analysis` for operations, host-owned records, tasks, hooks, trusted UI and declarative blocks.

Managed connection results pass the shared Core response validator: published
identifier/revision, date, polling and artifact bounds apply to compiled and
installed providers. Status never publishes artifacts; start/disconnect must
return local authority. Installed background pairing lifetime remains an open
release gate in [the cutover plan](26-NODE_REACT_CUTOVER_PLAN.md).

```ts
export const registration = Object.freeze({
  registerNotificationDrivers(scope) {
    scope.register({
      key: 'acme-delivery.message',
      supportedTypes: ['acme'],
      configurationMode: 'manual',
      ready(channel) { return Boolean(channel); },
      async send(channel, message, context) {
        context.signal.throwIfAborted();
        return { providerMessageId: message.idempotencyKey };
      },
    });
  },
});
```

The worker is permission-restricted, memory-bounded, deadline/cancellation-aware, and receives no application secrets. `credentialVault.seal/open` is the only credential-state seam. Bind ciphertext to the Plugin and stable resource identity; plaintext/ciphertext limits are 44/64 KiB. Never cache plaintext or read encryption keys.

`runTransaction` is invocation-bound. Core derives the tenant context and permits only published notification relations. SQL is size/parameter/result bounded; multiple statements, DDL, anonymous `DO`, `CALL`, privilege changes, and undeclared relations are rejected. PostgreSQL `INSERT ... ON CONFLICT ... DO UPDATE` is supported. RLS remains authoritative. This relation capability is shared notification state, not general private Plugin storage.

## Managed connection lifetimes

Installed providers receive a host-owned start context with the original deadline,
an abort signal and `waitUntil(work)`. Register the complete socket lifetime before
returning the artifact (at most eight promises); close sockets and drain effects
on cancellation. The artifact is acknowledged progress, while final settlement
reaps the fresh worker. Do not retain user state in a release-wide heap.

Core owns encrypted `channels.connect` Tasks, requester/release/lease fences,
bounded connection execution and cancellation. Exact repeats read current provider
status so QR rotation cannot replay the first artifact. Changed channel IDs must
be verified inherited-to-local replacements. Tasks execute once; reboot recovery
never regenerates a pairing artifact. Provider storage owns its socket lease and
credential cleanup. See [operations](10-OPERATIONS.md) for limits and
[cutover acceptance](26-NODE_REACT_CUTOVER_PLAN.md) for open gates.

## Trusted compiled APIs

Compiled packages may use the typed registries already exported by Core:

- post types and taxonomies through the post-type capability contract;
- blocks through `BlockRegistrar`;
- roles and capabilities owned by the Plugin key;
- notification and managed-connection registrars;
- typed Core actions/filters in `api/src/core/extensions/core-hooks.ts`;
- Site frontend contributions through `createSitePlugin`;
- compiled Plugin contracts and lifecycle declarations.

Registration is completed and frozen at boot. Every key is owner-prefixed, all returned definitions are immutable, and callbacks must be deterministic, idempotent, bounded, tenant-aware, and responsive to `AbortSignal`.

The compiled lifecycle registry is coordinated with both release reconciliation and scoped administration. At boot, Core serializes reconciliation with a PostgreSQL advisory lock and records the installed version plus the exact ordered migration prefix in forced-RLS ledger tables. First install runs every declared migration in order and records each successful callback before `install`. An upgrade runs only migration IDs appended after that prefix, then `upgrade`; a reordered/removed migration, downgrade, or compiled removal fails closed. Run `PostgreSQLPluginLifecycleLedger.uninstall` with `compiledPluginRegistry()` while the old callback and matching manifest version are still compiled, then remove the registration in the next release. Dependencies reconcile first.

```ts
const registry = compiledPluginRegistry();
const manifest = registry.compiledManifests().find(({ key }) => key === 'acme-delivery');
if (!manifest) throw new Error('Compiled Plugin not found.');
await new PostgreSQLPluginLifecycleLedger().uninstall(manifest, registry.lifecycle());
```

Admin enable/disable transitions invoke `activate`/`deactivate` after lifecycle row and revision locks but before the state write. Multi-Plugin activation remains dependency-first, and callback or write failure triggers bounded reverse compensation before the transaction aborts. Make every callback idempotent and safe to repeat after process failure; compensation is a recovery callback, not a substitute for transactional Plugin data. Ordinary compiled Plugins still do not receive a general contract client.

### WordPress-shaped Plugin surface

The target is a familiar WordPress-style surface expressed as typed Core
registries instead of global mutable runtime state. Every contribution belongs
to the Plugin key, is frozen with the runtime snapshot, and becomes unavailable
when its owner is inactive or uninstalled.

| WordPress concept | Platform seam | Ownership and removal |
| --- | --- | --- |
| Actions and filters | Core action/filter registry (`add_action`, `add_filter`, scoped removal) | Owner-prefixed hooks; rebuilding the active registry removes the contribution |
| Post types, taxonomies, blocks, shortcodes, and widgets | Post-type, block, and frontend-contribution registries (`register_post_type`, `add_shortcode`, sidebar widgets) | Runtime definitions leave atomically; persisted records follow the Plugin retention policy |
| Options and settings | Signed typed settings declarations and host field commands (acceptance pending) | Schema/defaults are Plugin-owned; uninstall removes only namespaced values |
| REST routes and admin pages/menus | Published OpenAPI operations and signed application screens; arbitrary route registration remains unavailable | Capability/scope declarations are mandatory; inactive owners are not routable |
| Cron and background work | Core task registry and durable task ledger | Namespaced task types; deactivation stops new work and uninstall drains or cancels owned tasks |
| Cache and transients | Bounded non-durable derived-data cache; durable transients excluded | Trusted owner/release/activation/tenant/requester namespace; inactive owner cannot read; restart is a miss |
| Uploads, media, and files | Core asset/object-store seam | Metadata changes are transactional; object deletion is claimed and retried before final row removal |
| Roles and capabilities | Role/capability contribution registry | Definitions leave the effective registry; historical grants are retired only through an explicit migration |
| Notifications and integrations | Notification-driver and managed-connection registries | Vault credentials bind to Plugin/resource identity and are revoked during uninstall |
| Internationalization | Language/catalog contract | Catalog data leaves with the release; user content translations remain under their resource authority |
| Privacy export and erasure | Profile-owned typed exporter/eraser callbacks and explicit HTTP operations | Export is audience-filtered; erasure is revision-bound and removes only the owner's Profile rows, never shared identity, legal, or audit records |
| Install, update, enable, disable, uninstall | `pluginLifecycle` and migration ledger | Dependency-ordered, timeout-bounded callbacks, append-only migrations, and explicit owner cleanup |

Adding behavior means declaring a typed contribution or migration in the
Plugin package. Removing it means deactivating the owner, retiring its release,
and running the explicit cleanup contract. Core does not discover arbitrary
functions or execute Marketplace archive code to emulate a hook.

### Plugin-owned data and cleanup

This is the WordPress-style developer seam with a stricter host boundary. A
trusted compiled Plugin declares the exact resources it owns in its ordered
`migrations` and lifecycle callbacks; Core supplies dependency ordering,
advisory-lock serialization, forced-RLS transaction context, cancellation, and
the callback timeout. A migration may add or transform only that Plugin's
versioned schema/data. Migrations are append-only: there is no implicit
rollback or destructive `down` migration. A later migration performs an
intentional removal after the code no longer needs the resource.

`uninstall` is the explicit owner-defined removal hook. It must be idempotent,
bounded, and safe to retry. Small, transactional rows can be removed there;
large datasets must enqueue an owner-scoped cleanup task and return a durable
progress marker. Foreign keys may cascade only through Plugin-owned tables.
Shared Core rows, user identity, legal/audit records, and lifecycle evidence
are never deleted by a Plugin. Diagnostics retain a safe code and correlation
metadata, not secrets or payloads.

Marketplace archives declare extensions through validated signed contracts.
The reconciler stages and activates releases; workers receive published host
capabilities and bounded release-file access. Executable packages still require
publisher trust; process permissions do not establish a malicious-code sandbox.
Artifact bytes are content-addressed. All durable release references and runtime
snapshot pins protect their files, including staged, quarantined and retired
releases. The aggregate coordinator removes only bounded, canonical unreferenced
objects and abandoned temporary work under its physical and database fences.
Platform downloads and extracted releases belong to `EXTENSION_STORAGE_ROOT`;
publisher uploads/downloads belong to `MARKETPLACE_STORAGE_ROOT`, and Core Media
uses `ASSET_STORAGE_ROOT`. Configure absolute disjoint directories. The stores
never substitute another owner's root. Startup checks physical aliases; cleanup revalidates deletion targets and references. Path/root, storage and restart acceptance remain open; timestamp age never authorizes deletion.

## Hooks, HTTP, data, and UI

Use only names declared by `CoreFilterDefinitions` and `CoreActionDefinitions`; those types are the signature authority. Filters return the same typed value, actions return no replacement value, and lower priority executes first. Callbacks are owner-scoped, duplicate/count bounded and asynchronous-invocation isolated; `AbortSignal` deadlines and `Hooks.drain()` govern cancellation/shutdown. Plugin-owned hooks stay under the Plugin namespace. WordPress aliases (`add_action`, `do_action`, `add_filter`, `apply_filters`, `accepted_args`, `*_ref_array`, `has_*`, `did_action`, `doing_*`, `current_*` and remove-all methods) resolve through that registry. Shortcodes are frontend contributions, with helpers in `core/ui/src/site-extension-renderer.tsx`.

New HTTP behavior belongs in `api/openapi/openapi.yaml`, generated `@platform/api-client` types, separate route/validation/service/repository modules, and tests in one change. Derive identity and scope server-side. Use forced RLS, transactions, bounded queries and bodies, optimistic revisions, and idempotency for repeated writes.

Compiled browser contributions use `@platform/ui/site-theme`. Keep links Site-local, declare admin capabilities, render extension regions through error boundaries, and never use visibility as authorization. Admin Theme registration remains a trusted compiled shell/token contract. The production shell consumes its compiled registry and validated scope-specific browser preference. Installed signed Site UI follows its separate trust contract; downloaded Admin Theme code remains prohibited.

## Developer tools

The shared CLI can scaffold and verify a Plugin with the same release checks
used by CI (generated code requires an explicit MIT license):

```text
pnpm extension create --family plugin --root plugins/acme-delivery --key acme-delivery --name "Acme Delivery" --author "Acme" --license MIT
pnpm extension check --family plugin --root plugins/acme-delivery
pnpm extension pack --family plugin --root plugins/acme-delivery
pnpm extension inspect --family plugin --archive plugins/acme-delivery/dist/acme-delivery-1.0.0.zip
```

`inspect` re-parses the ZIP and prints its SHA-256 before publishing. Generated
Marketplace Plugins still expose only the isolated worker descriptor surface.

Use `pnpm platform extension help` for supported options. Creation validates all
outputs before reserving a new directory; `--dry-run true` previews files without
writing. A generated contract example runs through the published registry and
observes cancellation. Run its `test` script before packaging. External examples
resolve tools from the originating checkout; after moving that checkout, set
`PLATFORM_REPOSITORY_ROOT` to its new absolute path.

Interrupted creation retains `.platform-scaffold.json` ownership metadata. Run
`pnpm extension status --root <directory>` and then `recover`
with the returned `--token` after its creator exits. Recovery refuses foreign,
modified or symbolic-link output; preserve refused targets for inspection. A
handled failure removes only owned partial output. Recreating an existing target
never overwrites it. Plugin, Theme and Language lifecycles remain separate.

From the repository root, use the actual package name:

```text
pnpm --filter @platform/whatsapp-baileys check:manifest
pnpm --filter @platform/whatsapp-baileys check-types
pnpm --filter @platform/whatsapp-baileys test
pnpm --filter @platform/whatsapp-baileys build:marketplace
pnpm --filter @platform/whatsapp-baileys check:release
```

`check:manifest` validates the manifest, package-version parity, source registration entry, and license. `build:marketplace` derives `dist/<key>-<version>.zip`, bundles one ESM worker, generates notices from bundled dependencies, and emits deterministic bytes. The archive has exactly:

```text
manifest.json
server.mjs
LICENSE
THIRD_PARTY_NOTICES.txt
```

Follow the [engineering acceptance workflow](28-ENGINEERING_RULES.md#delivery) after completing implementation; run focused checks, then repository gates:

```text
pnpm lint
pnpm check-types
pnpm test:all
pnpm build
```

HTTP changes require OpenAPI checks and regenerated clients; UI changes require the [Playwright matrix](28-ENGINEERING_RULES.md#ui-and-design).

## Release checklist

- Manifest, package version, exact dependency graph, scopes, and owner namespaces validate.
- Registration boots under the real isolated supervisor; timeout, cancellation, replay, failure, and recovery are tested.
- No direct environment, filesystem, unowned data, client-supplied authority, or secret exposure exists.
- Archive name/content/checksum are deterministic and license evidence is complete.
- Compiled-only capabilities are not advertised in a Marketplace listing.
- OpenAPI, generated clients, migrations, catalogs, tests, and docs change with their owning contract.

## Aggregate extension storage

The host owns one aggregate storage coordinator for Plugins, Themes and Languages. Migration00073 records operational reservations; immutable installation-release rows remain the artifact-reference authority. Admission counts physical file bytes/entries plus unsettled reservations, including temporary uploads and expanded extraction. The typed defaults in extension-installation/storage.ts are 4 GiB, 100000 entries, 8 storage sessions, 100 cleanup targets per recovery, 2-second lock waits, a 180-second operation deadline and 1-second settlement grace. Environment selectors are documented in .env.example. Archive reads validate the owning handle before allocation.

Preparation stays pinned through the staging transaction. Startup and runtime refresh recovery take an exclusive physical fence, preserve every referenced release in all states, preserve older runtime snapshots through cross-process session advisory pins and shared archives, and remove only bounded unreferenced canonical objects or abandoned temporary work. Timestamp age is never deletion authority. Referenced rollback evidence can fill the quota; admission then fails safely until an accepted history-retention policy changes those references. Recovery holds shared relation locks on all three release authorities through physical deletion, including direct lifecycle writers. Inventory is bounded at twice the entry quota so canonical crash overage can be reclaimed; larger or unsafe inventories fail closed for operator recovery. Database outages disable destructive recovery. A deadline never recycles live physical capacity; lost ownership or work exceeding settlement grace requires process replacement. Worker/HTTP shutdown closes storage after consumers settle. Aggregate storage, cross-process quota, restart, security and resource acceptance remain pending until owning unit, database, deployment and performance gates pass.
