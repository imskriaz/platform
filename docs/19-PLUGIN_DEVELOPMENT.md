# Plugin developer guide

Plugins extend Core through registered, bounded contracts. They do not fork Core routing, authorization, data, or UI. This guide describes what the current runtime actually supports.

## Choose the execution model

| Capability | Trusted compiled Plugin | Marketplace Plugin |
|---|---:|---:|
| Core hooks and compiled services | Yes | No |
| Post types, blocks, roles, Site UI contributions | Yes | No |
| Notification drivers and managed connections | Yes | Yes |
| Publish a versioned Plugin contract | Yes | Yes |
| Consume a Plugin contract | Runtime-owned integration only | No worker client yet |
| Lifecycle callbacks and ordered migrations | Yes | No arbitrary code |
| Browser code | Compiled with `web` | Never |
| Distribution | Source/workspace build | Signed isolated `server.mjs` ZIP |

Compiled Plugins are trusted application modules and currently require Core composition and HTTP/OpenAPI work when adding new server operations. Marketplace Plugins are intentionally narrower: the worker accepts only notification drivers, managed connections, and contract providers. Do not place arbitrary browser code, migrations, hooks, routes, or React components in a Marketplace archive.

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
- `translation`: optional metadata. Catalog packaging/loading for Plugin-owned domains is not yet a Marketplace capability, so do not claim localized Marketplace UI.
- Stable releases use normal semver. A prerelease such as `1.1.0-beta.1` belongs to the beta channel.

## Marketplace registration

Export exactly one immutable `registration` object. The worker rejects an empty registration, unknown exports, unowned contribution keys, duplicates, and more than 32 contributions per registrar.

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

## Hooks, HTTP, data, and UI

Use only names declared by `CoreFilterDefinitions` and `CoreActionDefinitions`; those types are the signature authority. Filters return the same typed value, actions return no replacement value, and lower priority executes first. Plugin-owned hooks stay under the Plugin namespace.

New HTTP behavior belongs in `api/openapi/openapi.yaml`, generated `@platform/api-client` types, separate route/validation/service/repository modules, and tests in one change. Derive identity and scope server-side. Use forced RLS, transactions, bounded queries and bodies, optimistic revisions, and idempotency for repeated writes.

Compiled browser contributions use `@platform/ui/site-theme`. Keep links Site-local, declare admin capabilities, render extension regions through error boundaries, and never use visibility as authorization. Admin Theme registration remains a trusted compiled shell/token contract. The production shell now consumes its compiled registry and a validated scope-specific browser preference; downloaded Marketplace Plugins still cannot contribute React/Admin Theme code.

## Developer tools

The shared CLI can scaffold and verify a Plugin with the same release checks
used by CI (generated code requires an explicit MIT license):

```text
corepack pnpm extension create --family plugin --root plugins/acme-delivery --key acme-delivery --name "Acme Delivery" --author "Acme" --license MIT
corepack pnpm extension check --family plugin --root plugins/acme-delivery
corepack pnpm extension pack --family plugin --root plugins/acme-delivery
corepack pnpm extension inspect --family plugin --archive plugins/acme-delivery/dist/acme-delivery-1.0.0.zip
```

`inspect` re-parses the ZIP and prints its SHA-256 before publishing. Generated
Marketplace Plugins still expose only the isolated worker descriptor surface.

From the repository root, use the actual package name:

```text
corepack pnpm --filter @platform/whatsapp-baileys check:manifest
corepack pnpm --filter @platform/whatsapp-baileys check-types
corepack pnpm --filter @platform/whatsapp-baileys test
corepack pnpm --filter @platform/whatsapp-baileys build:marketplace
corepack pnpm --filter @platform/whatsapp-baileys check:release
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
corepack pnpm lint
corepack pnpm check-types
corepack pnpm test:all
corepack pnpm build
```

If the change alters HTTP, run the OpenAPI checks and regenerate the client. If it alters rendered UI, use the committed Playwright configuration at 1920×1080, 1440×900, 1024×768, and 390×844, including keyboard, overflow, console, and failed-request checks.

## Release checklist

- Manifest, package version, exact dependency graph, scopes, and owner namespaces validate.
- Registration boots under the real isolated supervisor; timeout, cancellation, replay, failure, and recovery are tested.
- No direct environment, filesystem, unowned data, client-supplied authority, or secret exposure exists.
- Archive name/content/checksum are deterministic and license evidence is complete.
- Compiled-only capabilities are not advertised in a Marketplace listing.
- OpenAPI, generated clients, migrations, catalogs, tests, and docs change with their owning contract.
