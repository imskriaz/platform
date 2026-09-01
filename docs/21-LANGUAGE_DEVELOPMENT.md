# Language development standard

Languages are data catalogs, never executable extensions. Core owns catalog parsing, locale selection, plural evaluation, and lifecycle. Resource authorities own translations of editable content. Keep those authorities separate.

## Package and manifest

Every Language package contains `manifest.json` and a workspace `package.json`. The manifest declares shared identity fields (`key`, `name`, `summary`, public `author`, and semver `version`), canonical BCP-47 `locale`, a two-code-point `flagEmoji`, a URL-safe `pathSegment`, and optional catalog fields. `author` and `version` retain WordPress-style public extension metadata parity. A catalog Language declares all four fields together:
Language releases follow the same stable/beta channel and strictly increasing semver policy. Automatic Language updates are opt-in and remain data-only; the new catalog requires a trusted central Marketplace attestation and exact artifact verification before staging.

- `textDomain` (lowercase kebab case);
- `templateEntry` (the POT template, currently `platform.pot`);
- `sourceEntry` (locale-specific `.po`, for example `platform-bn.po`);
- `translationEntry` (locale-specific compiled `.mo`, for example `platform-bn.mo`).

English may remain a data-only manifest because Core's source strings are the English fallback. A non-English catalog must ship all three Gettext assets. Paths are relative to the package root and are validated before loading.

## Catalog workflow

Use the shared generator; do not add gettext libraries, runtime shims, or a second catalog format:

```text
pnpm --filter <language> generate:gettext
pnpm --filter <language> check:gettext
pnpm --filter <language> check:manifest
pnpm --filter <language> check:coverage
pnpm --filter <language> build:marketplace
pnpm --filter <language> test
```

The generator preserves contexts, plural entries, catalog-specific `Plural-Forms`, deterministic ordering, and deterministic MO bytes. PO entries must have valid quoted fields, unique context+msgid keys, contiguous plural indexes, and translations matching the declared plural count. Treat a stale POT or MO as a release failure.

## Runtime and security

Core loads the declared `.mo` by package metadata and parses bounded UTF-8 data. Language files are never imported or evaluated. Do not put JavaScript/TypeScript entrypoints, hooks, route handlers, database access, secrets, or executable templates in a Language package. Keep release contents to the manifest, catalog assets, package metadata, and license files.

## Translation coverage

Catalogs cover Core, Plugin, and Theme user-facing strings: labels, descriptions, navigation, blocks/patterns, settings, notices, validation messages, and accessibility text. Message IDs and contexts are stable API. Do not translate internal keys, capability identifiers, URLs, machine diagnostics, or opaque configuration.

Editable resource data has a different authority. Each post, term, setting, widget, or extension-owned record that exposes user-facing fields needs one stable translation identity and typed translatable fields. The UI must provide:

1. language selection;
2. a clearly marked, read-only primary-language fallback when no override exists;
3. an explicit save that creates the locale override;
4. a revision-safe reset that removes only the override.

Never silently copy, overwrite, detach, or merge another locale's value. Preserve tenant, authorization, RLS, publish, and conflict rules for the resource owner.

## Locale behavior

Use exact locale matching first, then language-family matching, then the Site default. Accept canonical hyphenated tags and normalize browser underscore forms before matching. A missing catalog or translation is an explicit fallback, not an error that changes the source value.

## Verification and release

Run the language checks plus repository-wide lint, typecheck, tests, and production build. Confirm the generated catalog is byte-for-byte current, the MO header locale matches the manifest, plural selection works for representative counts, and no stale/undeclared messages remain. For any UI change covered by the catalog, run Playwright at 1920×1080, 1440×900, 1024×768, and 390×844, including keyboard/accessibility and console/network checks.

Before publishing, verify:

- manifest identity, locale, scope, dependency, and asset names validate;
- POT/PO/MO are generated and synchronized;
- all shipped user-facing messages have catalog IDs and contexts;
- fallback/override/reset behavior is tested for every editable resource;
- no executable files, secrets, caches, or generated workspace links are included;
- Marketplace validation accepts only the Language family and its confined assets.
