# Extension Framework

Platform has three independent extension authorities. A developer chooses exactly one family and follows its manifest and lifecycle contract:

## Plugins

Plugins extend Core behavior. Their `manifest.json` declares a stable key, semantic version, supported scopes, exact dependencies, and one `server.mjs` entry. Trusted, compiled Plugins are loaded only through Core’s activation boundary and receive typed registration contexts for actions/filters, post types, blocks, capabilities, settings, notifications, and other published Core seams. Marketplace Plugin archives are downloaded, verified, and staged for an isolated worker/deployment boundary; they are never evaluated inside the API process. A Plugin does not access the database, session secrets, or another extension’s private state directly.

## Themes

Themes control presentation. Their manifest declares `style.css`, `theme.json`, and `templates/` assets. Core exposes typed public/member/admin slots, navigation, widgets, patterns, and component contracts so a Theme can replace declared UI without replacing authorization, persistence, validation, or lifecycle logic. The compiled default Theme is `twentytwentyfive`; `community` is an optional built-in Theme.

## Languages

Languages are data catalogs, not executable code. Each Language declares locale, path segment, text domain, and Gettext assets: a POT source template, translator PO source, and compiled MO runtime catalog. Core validates and parses MO files with bounded UTF-8 decoding and a safe plural-expression interpreter. The shared generator preserves context and catalog-specific plural rules. No downloaded Language file is executed.

## Shared rules

- Keys use lowercase kebab case; versions use semantic `major.minor.patch` form.
- Dependencies are exact key/version pairs, validated for duplicates, availability, and cycles before registration.
- Scope support is declared in the manifest and enforced before lifecycle writes.
- Marketplace archives are content-addressed, checksum-verified, path-confined, and stored under separate physical roots: `installed/plugins`, `installed/themes`, and `installed/languages`.
- Core owns the framework primitives; family registries and lifecycle tables remain separate.
