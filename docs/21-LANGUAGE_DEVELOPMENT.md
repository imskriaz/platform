# Language developer guide

Languages are bounded data catalogs. Core owns parsing, locale selection/fallback, plurals and lifecycle; each editable resource owns its localized records.

## Package models

- Source language: `catalogs: []`; English uses Core source strings and has no Marketplace archive.
- Catalog language: up to 32 unique owner-domain declarations, each with synchronized POT, PO and MO files.

Use `languages/<key>/` with `manifest.json` and `package.json`. A catalog manifest is:

```json
{
  "key": "bangla",
  "name": "বাংলা",
  "summary": "বাংলা ভাষা প্যাক।",
  "author": "Platform Community",
  "version": "1.0.0",
  "hostApi": 1,
  "allowedScopes": ["platform", "network", "site"],
  "dependencies": [],
  "locale": "bn",
  "flagEmoji": "🇧🇩",
  "pathSegment": "bn",
  "catalogs": [{
    "textDomain": "platform",
    "templateEntry": "platform.pot",
    "sourceEntry": "platform-bn.po",
    "translationEntry": "platform-bn.mo"
  }]
}
```

Each catalog declares exactly its domain and three assets. Filenames are bound to `textDomain` and `locale`: `<domain>.pot`, `<domain>-<locale>.po`, and `<domain>-<locale>.mo`. Package and manifest versions must match. Keys are lowercase kebab case with at most 64 characters; dependencies are exact and acyclic.

The current locale contract accepts a two- or three-letter lowercase language with an optional uppercase two-letter region, for example `bn` or `en-US`. `pathSegment` is lowercase and URL-safe. `flagEmoji` is exactly two regional-indicator characters. These are current platform constraints, not a claim of complete BCP-47 coverage.

## Gettext workflow

Use the shared generator; do not introduce another catalog format or runtime:

```text
pnpm --filter @platform/language-bangla generate:gettext
pnpm --filter @platform/language-bangla check:gettext
pnpm --filter @platform/language-bangla check:manifest
pnpm --filter @platform/language-bangla check:coverage
pnpm --filter @platform/language-bangla test
pnpm --filter @platform/language-bangla build:marketplace
pnpm --filter @platform/language-bangla check:release
```

The generator validates quoted PO syntax, unique context plus message IDs, plural headers/indexes, locale identity, deterministic ordering, and deterministic MO bytes. `check:gettext` fails when POT or MO output is stale. `check:manifest` validates package-version parity and confined declared assets. `build:marketplace` derives `dist/<key>-<version>.zip` containing only the manifest and every declared catalog asset.

English is deliberately different:

```text
pnpm --filter @platform/language-english check:release
```

Do not add a Marketplace build command to a source-only Language.

The shared CLI creates a synchronized catalog Language by default. Pass
`--source-only true` only for a source-language manifest that is not a
Marketplace artifact:

```text
pnpm extension create --family language --root languages/acme-bn --key acme-bn --name "Acme বাংলা" --author "Acme" --locale bn --flag "🇧🇩"
pnpm extension check --family language --root languages/acme-bn
pnpm extension pack --family language --root languages/acme-bn
pnpm extension inspect --family language --archive languages/acme-bn/dist/acme-bn-1.0.0.zip
```

`inspect` parses POT, PO, and MO and cross-checks message identities, plural
forms, locale metadata, and translations before installation.

Generated catalog packages include `test`, `generate:gettext` and `check:gettext`; source-only scaffolds omit packaging. Creation supports `--dry-run true` and the shared
[scaffold recovery workflow](19-PLUGIN_DEVELOPMENT.md#developer-tools). Use
`PLATFORM_REPOSITORY_ROOT` after moving the originating checkout.

## Message design and coverage

Use stable source messages and `msgctxt` where identical English text has different meaning. Preserve placeholders exactly. Provide every plural form required by the catalog `Plural-Forms` header. Translate user-facing labels, descriptions, navigation, notices, validation/recovery text, and accessibility names; do not translate keys, capabilities, URLs, diagnostic codes, or opaque configuration.

Workspace coverage resolves `platform` shared roots and signed Plugin owner domains from manifests; it rejects an unknown source owner. Review declaration roots when source moves. The source checker does not prove every stale/contextual entry or scan arbitrary declarative assets automatically; `check:gettext` owns PO/MO integrity. The runtime selects `(locale, text_domain)` and the catalog endpoint defaults to `platform`; it verifies selected identity and active locale before returning data. Plugin UI/static declarations use independent owner catalogs; Theme-specific runtime injection and complete deployment/domain coverage remain owning acceptance gates.

## Runtime and fallback

Core loads bounded UTF-8 MO data and never imports Language code. Exact locale matching is attempted before language-family fallback and then the Site source/default language. Keep related regional choices unambiguous in a deployment; family fallback currently has no user-visible disambiguation policy.

Lifecycle is scoped at Platform, Network, and Site, with Platform rows acting as availability gates. New Site creation activates the selected compiled Language and any inactive dependencies at that Site's narrow scope in the creation transaction; it never widens Network or Platform state. Later Site settings writes take the shared lifecycle hierarchy locks and accept `primary_locale` only when its compiled Language graph is effectively active in that same transaction. Language state mutation takes the matching exclusive locks and rejects a change that would make any affected Site's primary locale unavailable. Removing a Site override remains valid when an enabled inherited state still applies. To disable a primary Language or one of its dependencies, select another active primary language first.

Site language directories are saved in Site settings and immediately projected by
the public active-language registry. Only text directory rows for the current Site
are publicly readable; private settings, other scopes and all writes retain their
existing authorization and RLS boundaries.

## Editable resource translations

Catalogs translate application interface strings. They do not store translated Posts, Pages, terms, settings, widgets, or Plugin records. The owning resource needs one stable translation identity and must preserve its authorization, tenancy, RLS, revision, and publish rules.

The supported editor flow is language selection, marked read-only primary fallback, explicit save to create an override, and revision-safe reset of only that override. Never silently copy or overwrite another locale. Posts/Pages/categories/tags have the established workflow; settings and extension records must pass their owning acceptance gates before claiming complete coverage.

## Security and release verification

Language archives may not contain JavaScript, TypeScript, hooks, templates, route handlers, database access, secrets, caches, symlinks, or workspace links. Marketplace inspection confines and hashes the archive; installed reconciliation parses the catalog and checks its locale before activation.

Before release:

- Manifest identity, locale, flag, path, domain-bound filenames, scopes, dependencies, and package version validate.
- POT, PO, and MO are byte-current; representative singular/plural/context lookups pass.
- Coverage roots include every currently supported code authority and new source strings are translated.
- Fallback behavior and the affected resource override/reset flows are tested without silent writes.
- Complete implementation before focused checks, full regression and applicable [engineering gates](28-ENGINEERING_RULES.md#delivery); rendered-string changes require four-viewport Playwright acceptance.
