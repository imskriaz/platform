# Plugin developer guide

Plugins extend Core through registered, bounded contracts. They do not fork Core routing, authorization, data, or UI. This guide describes what the current runtime actually supports.

Workspace folder names are packaging locations, not Plugin identities. Build,
catalog, and fixture tooling discovers each workspace package from its manifest
and resolves it by family plus manifest key; moving a package directory does not
change its owner key, routes, capabilities, or stored records. Installed
Marketplace releases use their verified artifact metadata and never infer
identity from a source folder name.

## Packaged roles and Post types

The signed `contributions` SDK version 1 declares up to 16 owner-prefixed roles and 16 Post types, with at most 128 stable message identities. Labels resolve through the declared owner catalog. Post types reuse Core Posts, fields, taxonomies, routes and publishing actions; their capability must declare all nine existing publishing actions. Public rewrite bases cannot collide. The independently packaged Text analysis reference declares Notes and Reviewer without trusted registrar code.

Plugin roles are Network/Site identities, never Platform authorities, Core administrator replacements, default roles or automatic grants. Discovery and activation do not write roles or assignments. Explicit administrator permission edits or assignments materialize an owner-tagged relational role; labels, base lineage and default status remain declaration-owned. Reset removes only unassigned local decisions; the signed role remains discoverable. Current assignment, membership, release generation, dependency versions and scope activation are rechecked under the caller transaction before effects.

Migration 00074 fences contribution reference writers against release activation and removal. Retained Posts, Post-type overrides, Post field schemas and role decisions prevent a release from dropping their identities or changing a referenced publishing capability. Invalid staged candidates roll back and are quarantined without replacing the current release. Disable/quarantine retains records and hides executable authority. Restore a validated signed release before ordinary UI mutation or cleanup; removal conflicts while references remain. Trusted database maintenance can archive/delete existing retained rows after quarantine, without admitting new references or executing inactive Plugin code.

Installation, scope, policy and schema locks survive through each authorized effect. Role policy writers acquire the global policy fence before installation/hierarchy locks; schema reads also fence absent roots. Database/storage outages roll back writes, and catalog failures retain explicit primary text. This slice adds no queue, external transport or file writer; existing deployment/storage/task authorities own those capacity and restart cases. Authored tests are not acceptance: root must run contracts, migration/RLS/lifecycle/lock contention, complete regression, catalog drift, packaged deployment and four-viewport browser gates before release.

Release acceptance remains open; the [cutover plan](26-NODE_REACT_CUTOVER_PLAN.md)
records current implementation and evidence. The Task security correction is
authored but unverified: requester identity, current permission checks, signed
scheduled ceilings and atomic scheduler progress require restricted database,
revocation, restart and full regression acceptance before release.

## Installed business storage cutover

Installed executable handlers are invocation-local. Module globals and closures
cannot persist state between requests, users, Sites or execution targets. Use
owned Records, Tasks and bounded host services for durable/derived state.
Nested application actions/filters share only their owning invocation. Releases
must register deterministic metadata; descriptor drift fails before execution.
Compiled operator-trusted integrations have a separate execution boundary.
The fresh-child correction is authored; acceptance is tracked in the cutover plan.

### Bounded host services

The signed runtime may declare `plugin.cache.get/set/delete`,
`plugin.media.list/get`, and `plugin.notifications.enqueue`. Each enabled
service requires one exact `hostPermissions` entry referencing an owner
capability/action. Requesters recheck active identity, membership and current
policy in the effect transaction. Scheduled Tasks require the same signed Task
ceiling for Site cache/media reads; requester notifications never accept
scheduled identity. Current release, activation and catalog fences apply.

Cache stores evictable derived scalar data only. It must never store business
facts, credentials, sessions or secrets. Each process starts empty; restart,
eviction and unavailable entries return a miss. The host derives the namespace
from owner, release version, activation generation, Network, Site and requester
or scheduled origin. Plugins supply only a bounded local key. Signed `cache`
bounds TTL (at most one hour), entry bytes (32 KiB), owner entries (256) and
owner bytes (1 MiB), aggregated across requester namespaces. Core global budgets
default to 16 MiB/4096 entries (`PLUGIN_CACHE_GLOBAL_BYTES` and
`PLUGIN_CACHE_GLOBAL_ENTRIES`, bounded at 64 MiB/16384). Full admission returns
`stored:false`; exact overwrite, deletion and expiry release capacity. Failed
authorization/commit drops that owner's cached data. No durable transients or
cross-process consistency are promised.

Media reads reuse the canonical active/ready asset repository and return safe
metadata plus existing content URLs. Requesters additionally require
`core.assets:view`; Plugins receive no object keys, checksums, storage paths or
binary bytes. Lists allow 1–32 items with bounded offset (0–10000). Missing,
deleted, staged and inaccessible assets return no item. Uploads and mutation
remain on the canonical asset HTTP pipeline; this SDK exposes no upload or
arbitrary file operation.

Requester notifications declare owner keys with subject/body source messages
in the signed runtime catalog. The host resolves the current selected active
Language, then Site primary, then explicit source fallback. Plugins provide
only the declaration key and bounded deduplication key. The host binds the
recipient to the current requester and queues an in-app inbox notification
through the existing encrypted outbox on the same transaction. Exact replay
returns the existing identity before capacity/catalog work, including terminal
payload cleanup; changed declaration conflicts. Quota, missing channel/key,
storage failure, cancellation or rollback cannot leave partial notification
metadata or payload. Providers, external addresses, bulk audiences and arbitrary
notification prose are excluded operations. Existing outbox delivery/retry and
inbox retention remain the authority.

These contracts and failure cases are authored; restricted database, lifecycle,
catalog, resource and full regression acceptance remain open.

Implementation is in progress. Acceptance requires the complete path below;
the declarations alone do not establish a working persistence SDK.

The outcome is owner-scoped typed relational records, applied migrations before
activation, and authorized bounded reads and revision-safe writes through the
host broker. The signed Plugin manifest declares an immutable migration prefix
and table/column contracts. PostgreSQL migrations and the host DDL executor own
the actual schema and applied ledger. Plugins receive neither SQL nor database
credentials. Core identity, Site activation, owner capabilities, forced RLS,
the Language authority, and the existing removal task remain dependencies.

Migrations can create a declared relation or append columns with validated
constant defaults. Each Plugin has at most eight relations, sixteen columns per
relation and thirty-two append-only migrations. Site and user scopes are
explicit; caller-supplied tenant or actor fields are never accepted. Translatable
text retains a typed resource/field/locale identity with explicit missing
fallback, save and reset behavior. Canonical internal text stays untranslated.

`plugin.records.create` takes a declared table and exact typed values. The host
derives the resource UUID from the command identity and owning table/Network/
Site/user scope; a Plugin cannot choose an identity or tenant. Compatible release
upgrades preserve this identity. Reads use bounded projected keyset pages. Writes
use the owning revision and permit exact retries without repeating mutations.
Deletion clears declared content and language overrides while retaining an
identity/revision tombstone, preventing an old create retry from resurrecting it.
`PLUGIN_RECORD_CAPACITY` bounds records including tombstones per owner/table/Site
(and owning user for user-scoped tables), default 10,000 and maximum 1,000,000.
Owner-declared purge removes rows in resumable batches; retain preserves them.
Removing an entire migration declaration or changing its applied prefix fails
closed. Schema metadata and release evidence survive removal.

Browser/mobile access uses the canonical `/extensions/{pluginKey}/records/{tableKey}`
OpenAPI operations and required `X-Plugin-Version` header. Record access depends
on the owning declared table capability; it does not grant or require Plugin
management privileges. Authenticated identity, effective Site activation and
the current installed release are rechecked before the transaction. The typed
UI SDK pins the owner/version and cancels work when its registration is revoked.
The reference `text-analysis` package stores metrics and a translatable note,
supports bounded list/detail pages and explicit save/override/reset/delete, and
retains no submitted analysis text. HTTP JSON input is bounded at 512 KiB by the
shared Plugin request reader, separately from per-field and record-page bounds.
These implementations still require the full database/browser/recovery gates.

A persistence-only package declares `persistence` and its matching `runtime`
capabilities/services, then registers that exact runtime with empty task/hook
handlers if it has none. It needs no application operation or screen. The host
exposes the same record operations and activation/generation fences; application
descriptors, UI and settings remain unavailable unless declared. This standalone
path and worker restart cases are authored and await acceptance verification.

Queued Plugin Tasks carry a host-owned origin (`requester` or `scheduled`),
owner/version/generation and task identity in the durable task row. Requester
Tasks retain the authenticated user identity and recheck current membership,
role policy and capability at dispatch and each host effect. Scheduled Tasks
have no user authority and are limited by the signed Task capability and Site
scope. Queue-worker privileges do not grant Plugin record access. Missing or
retired requester identity, activation generation, or capability fails closed;
it never falls back to scheduled authority. Generic Core tasks keep null Plugin
authority metadata. Full database/restart/revocation/standalone-route gates
remain required before this behavior is accepted.

Requester checks hold shared database fences until effect commit; role policy,
hierarchy, assignment and membership writers take matching exclusive fences.
The current account row pins active status and administrator flags. Catalog
replacement or activation retirement cancels stale effects before commit.
Migration 00072 retires old unattributed dispatch rows and is an irreversible
security cutover. Applied migrations 00070 and 00071 remain unchanged.
The shared SQL primitive `lock_current_requester(user, network, site)` returns
one current `platform_admin`/`network_admin` pair, or no row for a revoked
requester. Call it before Site/hierarchy locks and hold its transaction through
the effect; derive actor flags from its result and read current role policy on
the same client without reusing a stored role or admin snapshot.

Requester admission uses the canonical `POST /extensions/{pluginKey}/tasks/{taskKey}`
operation with `X-Plugin-Version` and `X-Plugin-Activation-Generation` headers.
Its bounded idempotent body is available to runtime-only packages and never
accepts an actor, tenant, origin, or authorization override.
Scheduler progress is persisted per Plugin/Network/Site with the next Task
index. Queue insertion and cursor settlement share one locked transaction;
failure rolls both back. Partial Sites resume first, then the least recently
visited Sites, including after reboot. Every attempted Task consumes the pulse
budget even when deduplication returns no new work. Cleanup is bounded.
Progress pins release version and activation generation; replacement resets
the index under the installation fence, so reordered declarations are revisited.
Periodic schedules coalesce missed intervals into the current bucket after
downtime; this contract does not promise historical catch-up execution.

Acceptance covers first install and upgrade, drift/downgrade rejection,
transaction rollback, activation failure, revision conflicts and duplicate
writes, cross-Site/user denial, disabled or retired generations, bounded pages
and storage, database/queue/storage failures, cancellation, reboot, translated
fallback/override/reset, and resumable removal preserving migration/audit
evidence. The reference Plugin must demonstrate durable business records.
Arbitrary downloaded SQL, destructive schema changes and cross-owner relation
access are excluded; the host does not become a general database proxy.

Text settings remain an unfinished vertical. Migration 00067 is authored to
keep primary text and language identity on the existing Setting, with bounded
locale children, forced RLS, immutable primary language, shared revisions and
cascading cleanup. Restricted-role and concurrent capacity tests are authored
and unrun. The existing bounded signed-source query now takes a required nullable
locale and returns primary text plus the chosen Setting's exact locale child.
Missing children remain null; saved empty text remains a saved child. Source
selection precedes the locale lookup, so a missing child never borrows another
ancestor's translation. Restricted-role inheritance, empty/missing/reset and
foreign-Site cases are authored, unrun. Primary-text admission and storage are
now also authored: declarations require an empty default and a maximum of 32768
UTF-16 units, and complete Setting values have a shared 256 KiB UTF-8 JSON ceiling.
Primary reads validate the resource's immutable language identity; primary writes
require an active Site primary Language and change only edited fields. A language
identity mismatch fails rather than writing into another primary language.
The compiled Language provider, scalar HTTP/host types and request-to-commit
cancellation are connected. Declaration/value/budget/primary-write, unchanged
inheritance, stale/retry/partial rollback and language availability cases are
authored, unrun. Editor language selection, localized authoring, override/reset
and full browser/acceptance gates remain unfinished; this worktree
is not an accepted text-settings release.

Settings snapshots now have required `locale`, `primary_locale` and per-field
`fields` metadata. Each field identifies its default/Platform/Network/Site source
and `none`, `primary`, `saved` or `missing` translation state. The store has an
authored active-Language-admitted localized read; missing children display the
owning resource's primary value while remaining explicitly missing. Saved empty
translations stay saved. Revisions bind to the selector, current Site primary
Language, source/locale-child identity, source revisions and activation. Read
snapshots and primary replacement inputs have separate generated contracts;
metadata is never writable configuration. Localized read, corrupt/partial child,
inactive Language and Site-primary revision cases are authored, unrun. HTTP reads
accept one optional canonical `locale`; inactive Languages remain unavailable.
Browser queries isolate the primary view and each selected locale under the
owning Plugin lifecycle cache prefix. Query admission and client cases are
authored, unrun. Localized mutation and editor acceptance remain open.

Explicit field commands are now authored at
`POST /extensions/{pluginKey}/settings/{fieldKey}`. The generated input contains
`revision`, `locale`, `action` and `value`: `locale: null` selects the primary
Site override; `override` saves the supplied scalar, while `reset` requires
`value: null`. Equal inherited values can become an explicit local override
without copying any other field. Resetting the primary override removes its
locale children and exposes inheritance again. A locale command requires an
existing Site-owned text Setting, targets only that exact child and rejects
inherited ancestors or the resource's primary locale. Missing translations stay
missing until explicitly saved; saved empty text remains saved. Stale commands
conflict before effects; after an uncertain response, read the owning language
view before retrying. Unchanged local values and missing-child resets avoid
revision changes. The shared Language/installation/settings locks, forced RLS,
parent-row locks and request-to-commit cancellation own effects. Schema language
capacity rejects new children without weakening update/reset recovery. Contract,
client, malformed/access and restricted-role inheritance/empty/reset/stale/storage
cases are authored, unrun. Editor and full release acceptance remain open.

The settings editor is now authored with URL-addressable `settings_locale` and
`setting` selection and one contextual field surface. Inherited values and missing
translations are read-only until explicit blank authoring begins. Saved empty
values remain editable; reset shows its resource/locale consequence. Primary
field commands retain and validate the resource's existing Language after a Site
default change; new overrides use the active Site primary Language. Operations
continue consuming primary settings. Writes cancel old query work and invalidate
all owning views, while direct entry prefetches its selected language only.
Permission denial hides cached fields; refresh/dependency failures make them
read-only. Stale or uncertain writes retain drafts and require reload; navigation
and history guard unsaved/pending work, and context disposal cancels late results.
Workflow/direct-entry cases and catalog additions are authored; browser, actual
concurrency/restart and complete release acceptance remain unrun.

The actual `text-analysis` reference now declares the bounded empty-default Heading
Setting. Its registered UI consumes `localizedSettings`, the host-admitted viewer
Language snapshot, for presentation; `settings` remains the primary configuration
and operation revision. Numeric-only packages reuse the primary view without an
extra locale read. A locale read failure blocks presentation rather than adopting
an unrelated cached language. Empty saved headings render no title, missing
children retain their declared primary fallback, and text is rendered through
escaped React content. Numeric-only database/parser fixtures now explicitly
declare one field; actual signed reference and UI coverage remain separate.
Registered-screen locale/empty/fallback/escaping cases are authored, unrun.
Artifact/catalog, actual database, browser and measured resource gates remain
required before this reference or the settings feature can be accepted.

Interactive operations now have authored generation capture before execution,
generation-pinned host calls and a completion recheck. Migration 00068 assigns
a new activation generation when an existing artifact is reactivated, and
settings revisions bind to it even without stored overrides. These changes and
their recovery cases are unverified. Application descriptors now include
`activation_generation`; every record read/write requires that fixed identity
in `X-Plugin-Activation-Generation` alongside `X-Plugin-Version`. The broker checks
it under the owning installation lock before authorization and effects. Same-version
reactivation cannot adopt an old command. Browser clients keep the identity fixed,
remount on activation changes and reject late results after lifetime cancellation.
Persistence-only clients discover the current version/generation through
`GET /api/v1/extensions/{pluginKey}/record-descriptors/{tableKey}`. This operation
checks the table's read capability and returns no business rows; application
screens and Plugin management grants are unnecessary. Header, discovery,
stale-command, cleanup/reactivation and retained-record cases are authored, unrun.
Full removal/reinstall, concurrency, real restart and browser acceptance remain open.

Dependency installation has authored whole-plan staging: strict shared
manifests and release attestations precede graph traversal; repeated nodes
resolve once; every artifact is prepared before one transaction stages the
dependency order under family and sorted owner locks. The same implementation
serves Plugins, Themes and Languages. Existing active releases remain available
during staging. Failure/retry and restricted PostgreSQL cases are authored,
not verified evidence; bounded artifact retention, global storage quota and final
install acceptance remain unfinished.

Marketplace metadata and archive body consumption now has an authored shared
HTTP deadline and bulkhead. Readers bound decoded bytes, validate identity
lengths and stop archives at their signed size. Body failures never replay a
request. Cancellation retains admission until actual cleanup settles; a provider
that ignores cancellation fails readiness after bounded grace and requires
process replacement. The recovery coverage is authored, unrun, and does not
establish performance parity.

Each signed dependency graph also has an authored distinct archive byte ceiling:
`EXTENSION_INSTALL_MAX_PLAN_BYTES`, default 100 MiB, range 1 MiB–1 GiB. Admission
rejects excess bytes before preparing files or staging rows and counts shared
dependencies once. `EXTENSION_INSTALL_MAX_EXPANDED_BYTES` separately bounds
validated uncompressed ZIP totals across the plan: default 200 MiB, range
1 MiB–2 GiB, with the existing 100 MiB per-archive limit. Reservations count each
immutable release once, including prepared-release reuse and installation-race
retry, and reject before its extraction. ZIP inspection, extraction and integrity
readers process entries sequentially and await stream/file cleanup before returning.
These changes and exact/overflow/identity/storage-failure cases are authored,
unrun. Retention and a global storage quota remain unfinished.

The authored whole-installation lifetime defaults to 180 seconds, with one
second of cleanup grace and two shared admission slots across all production
families. Configure `EXTENSION_INSTALL_TIMEOUT_MS` (50–600000 ms),
`EXTENSION_INSTALL_SETTLEMENT_GRACE_MS` (50–5000 ms), and
`EXTENSION_INSTALL_CONCURRENCY` (1–8). There is no queue. Expired work cannot
advance from download/storage/preparation or start a new commit; its slot stays
held until actual settlement. A late commit response remains uncertain and
recovers through an exact-release retry. Non-responsive work fails readiness
and requires process replacement. The phase, recovery and database cases are
authored, unrun; measured resource/reliability gates remain open.

The authored source reader binds exact fields to the active signed release and
resolves Site, nearest Network and Platform values in one query. Revision hashes
now include trusted scope and Setting IDs/revisions, so a restored value does
not revive an earlier revision. These reads and their restricted-role tests are
unverified; language-aware authoring and inherited override/reset UI are authored
and still require browser acceptance.

## Choose the execution model

| Capability | Trusted compiled Plugin | Installed package implementation (acceptance pending) |
|---|---:|---:|
| Core hooks and compiled services | Yes | Owner actions/filters and published bounded Post projections; no arbitrary Core service access |
| Post types, blocks, roles, Site UI contributions | Yes | Signed blocks/widgets/shortcodes, capabilities, operation screens and trusted UI; general Post types and independent roles remain open |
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

The worker is permission-restricted, memory-bounded, deadline/cancellation-aware, and receives no application secrets. `credentialVault.seal/open` is the only credential-state seam. Bind ciphertext to the Plugin and stable resource identity; never cache plaintext or read encryption keys.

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
| Options and settings | Typed settings registry (planned) | Schema/defaults are Plugin-owned; uninstall removes only namespaced values |
| REST routes and admin pages/menus | OpenAPI route and admin-contribution registries (generic registrar planned) | Capability/scope declarations are mandatory; inactive owners are not routable |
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
never substitute another owner's root. Path/default-root coverage is authored
and unrun. Listener startup has authored physical alias checks; cleanup
revalidates deletion targets and references. Storage/restart recovery remains an
acceptance gate; timestamp age never authorizes deletion.

## Hooks, HTTP, data, and UI

Use only names declared by `CoreFilterDefinitions` and `CoreActionDefinitions`; those types are the signature authority. Filters return the same typed value, actions return no replacement value, and lower priority executes first. Plugin-owned hooks stay under the Plugin namespace.

New HTTP behavior belongs in `api/openapi/openapi.yaml`, generated `@platform/api-client` types, separate route/validation/service/repository modules, and tests in one change. Derive identity and scope server-side. Use forced RLS, transactions, bounded queries and bodies, optimistic revisions, and idempotency for repeated writes.

Compiled browser contributions use `@platform/ui/site-theme`. Keep links Site-local, declare admin capabilities, render extension regions through error boundaries, and never use visibility as authorization. Admin Theme registration remains a trusted compiled shell/token contract. The production shell now consumes its compiled registry and a validated scope-specific browser preference; downloaded Marketplace Plugins still cannot contribute React/Admin Theme code.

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

Run repository gates after focused checks:

```text
pnpm lint
pnpm check-types
pnpm test:all
pnpm build
```

If the change alters HTTP, run the OpenAPI checks and regenerate the client. If it alters rendered UI, use the committed Playwright configuration at 1920×1080, 1440×900, 1024×768, and 390×844, including keyboard, overflow, console, and failed-request checks.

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
