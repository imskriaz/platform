# Extension Framework

Platform has three independent extension authorities. A developer chooses exactly one family and follows its manifest and lifecycle contract:

## Plugins

Plugins extend Core behavior. Their `manifest.json` declares a stable key, display name, summary, public author/publisher, semantic version, supported scopes, exact dependencies, and one `server.mjs` entry. Trusted, compiled Plugins are loaded only through Core’s activation boundary and receive typed registration contexts for actions/filters, post types, blocks, capabilities, settings, notifications, and other published Core seams. Marketplace Plugin archives are downloaded, verified, and staged for an isolated worker/deployment boundary; they are never evaluated inside the API process. A Plugin does not access the database, session secrets, or another extension’s private state directly.

## Themes

Themes control presentation. Their manifest declares `style.css`, `theme.json`, and `templates/` assets. Core exposes typed public/member/admin slots, navigation, widgets, patterns, and component contracts so a Theme can replace declared UI without replacing authorization, persistence, validation, or lifecycle logic. The compiled default Theme is `twentytwentyfive`; `community` is an optional built-in Theme.

Theme and Plugin declarative template assets use Core's single bounded Blade-like engine. Templates are data, not executable extension code: values are escaped by default; conditionals and iteration accept only validated data paths; loops, source size, nesting, output, layouts, and partial inclusion are bounded; layouts/partials and explicit React slots are resolved from a frozen registration. Typed React components remain the implementation boundary for named slots and behavior, not a second user-authored markup format. Templates may call named pure helpers only when trusted Core or compiled Plugin code registered those helpers through the typed engine contract; helper registrations are frozen and their argument count and primitive result are bounded. Arbitrary JavaScript, `eval`, unregistered calls, raw event attributes, script/style embedding, dynamic imports, request/database access, and mutation logic are rejected. Core compiles and caches each template once at registration/build time, then a typed component supplies authorized data and named slots at render time. This keeps Blade-style composition useful without moving routing, authorization, data loading, translation, or content ownership out of their canonical authorities.

Compiled Themes and Plugins import `createTemplateRegistry` from `@platform/ui/theme-template`. The shared syntax provides `{{ value.path }}`, `{{ helper(value.path) }}`, `@if`/`@unless`/`@else`/`@endif`, `@foreach(path as item)`/`@endforeach`, `@include`, `@extends`/`@section`/`@yield`, and `@slot`. Links, forms, media, and other behavior-bearing controls enter through typed React slots so the template never bypasses safe routing or interaction primitives.

This engine composes around the existing block runtime; it does not replace it. Blocks retain their registered `BlockThemeDefinition` renderers, typed attributes, visibility rules, and editor authority. A Theme or Plugin may pass the already-rendered block tree into a named template slot, but template source cannot register, inspect, rewrite, or execute block content.

## Languages

Languages are data catalogs, not executable code. Each Language directory contains only its workspace package identity, `manifest.json`, locale presentation metadata, and Gettext assets: a POT source template, translator PO source, and compiled MO runtime catalog. Core resolves the declared MO asset directly; there is no Language TypeScript entrypoint, catalog shim, build config, or executable extension code. Core validates and parses MO files with bounded UTF-8 decoding and a safe plural-expression interpreter. The shared generator preserves context and catalog-specific plural rules. No downloaded Language file is executed.

Language coverage has two distinct authorities. Gettext catalogs translate Core, Plugin, Theme, and other system-owned UI strings; resource authorities own user-editable data translations. Every editable object that exposes user-facing fields must have a stable translation identity and a typed set of translatable fields. The administration experience uses one reusable language-switch-and-override contract: select a language, show the primary-language value when the selected variant is missing, mark that fallback clearly, save a locale-specific override, and allow resetting the override back to fallback with revision-safe confirmation. Non-translatable identifiers, authorization facts, structural keys, and opaque technical data remain outside this contract.

The shared catalog contract is also a release gate. Core, Plugins, and Themes must declare every user-facing string through the shared extractor/catalog path, keep source templates and compiled catalogs synchronized, and ship coverage tests that fail on missing, stale, or untranslated required entries. A Plugin or Theme may register labels, navigation, blocks, fields, settings, notices, and accessibility text only through typed Core seams that carry translatable message identifiers; it must not hardcode a second localization mechanism or bypass the active Language registry. Marketplace validation applies the same checks before an extension can be installed.

Plugin and Theme settings use the same per-language editing experience as Core-owned data wherever the extension exposes user-facing content. A language workspace must be able to open the extension's settings or content, switch locale, show the source value as a marked fallback when no variant exists, save a locale-specific override, and reset that override without changing the source value. This applies to setting labels and descriptions, navigation labels, block and pattern text, notices, and extension-owned editable records. It does not translate internal keys, capability identifiers, machine diagnostics, or non-user-facing configuration; those remain canonical so integrations and authorization stay stable.

## Shared rules

- Keys use lowercase kebab case; versions use semantic `major.minor.patch` with an optional valid prerelease identifier. Build metadata is excluded because stored release identity must remain one canonical value.
- Dependencies are exact key/version pairs, validated for duplicates, availability, and cycles before registration.
- Scope support is declared in the manifest and enforced before lifecycle writes.
- Marketplace archives are content-addressed, checksum-verified, path-confined, and stored under separate physical roots: `installed/plugins`, `installed/themes`, and `installed/languages`.
- Each family installation row owns only Marketplace/update policy. Separate immutable release rows own artifact identity and lifecycle state (`staged`, `active`, `quarantined`, or `retired`), permit at most one active and one staged release per key, and retain the active release while a replacement is prepared. Activation or quarantine must be one serialized transaction; staging never overwrites the last-known-good release.
- Reconciliation is a durable task (`extensions.reconcile_languages`) scheduled every 60 seconds by the server worker. The task is idempotent, bounded, retried by the task ledger, and resumes after worker restart; a failed artifact is quarantined with a stable diagnostic while a prior active release remains available. Language activation parses and validates the extracted MO catalog before the state transition.
- Core owns the framework primitives; family registries and lifecycle tables remain separate.
- Translation identity and fallback behavior belong to each resource authority, while locale catalogs belong to the Language registry. Do not store editable translations in an opaque global meta blob or duplicate the same message in Core, a Plugin, a Theme, and a Language.
- A release is compliant only when every user-facing Core/Plugin/Theme string is catalog-addressable and every supported editable object has explicit per-locale coverage states (override, fallback, or unavailable) with safe reset and conflict handling.
- Plugin and Theme source code may use the single shared Core extension TypeScript config; per-family configs contain only local include globs. Generated `node_modules/` links and `.turbo/` caches are workspace artifacts, ignored by Git, and are never release contents.

## Cross-family compatibility contract

Plugins, Themes, and Languages are intentionally separate authorities: a manifest dependency is resolved only within its own family, and a key collision in another family is not an implicit dependency. Cross-family behavior is composed through published Core contracts:

| Producer | Consumes | Required boundary |
|---|---|---|
| Plugin | Core hooks, fields, post types, blocks, notifications, and frontend contribution APIs | Typed registration scope, owner-prefixed keys, declared capabilities, bounded callbacks, and no direct access to another extension's private state |
| Theme | Core theme slots plus enabled Plugin regions/widgets/navigation/shortcodes | Slot and block API compatibility, safe internal paths, deterministic contribution order, isolated render failures, and presentation-only responsibility |
| Language | Core, Plugin, and Theme catalog identifiers plus resource-owned translation records | Data-only catalogs, complete release assets, explicit fallback/override/reset state, and no executable language entry point |
| Core runtime | All three family registries | Separate lifecycle rows and storage roots, exact dependency graphs per family, shared host API validation, and fail-closed activation |

The shared manifest parser is the sole identity/dependency validator. It requires the WordPress-compatible public `author` and `version` metadata on every shipped family manifest. Family registries must call it rather than maintaining a second copy of key, version, scope, or dependency rules. Frontend contribution registries validate all untrusted runtime values (paths, labels, priorities, surfaces, areas, and render callbacks) before returning frozen snapshots. This prevents a valid Plugin-to-Theme-to-Language composition from weakening authorization, localization, or lifecycle isolation.
