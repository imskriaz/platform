# Extension Framework

Plugins own behavior, Themes own presentation, and Languages own catalogs. Each family has its own manifest, registry, lifecycle tables and physical storage root. Manifest family/key is identity; workspace directory names are packaging locations. Installed assets resolve through verified release metadata.

## Target extension requirement

Retain Node.js and WordPress-style independent releases without routine Core edits or host rebuilds. Performance, real-time interaction, recovery, ownership and executable-code trust are acceptance requirements. See the [architecture audit](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md) and [cutover plan](26-NODE_REACT_CUTOVER_PLAN.md). Authored capabilities are not accepted releases; the [Plugin execution matrix](19-PLUGIN_DEVELOPMENT.md#choose-the-execution-model) distinguishes compiled and installed surfaces.

## Plugins

Plugins use typed, owner-scoped Core seams rather than another extension's private state. Trusted compiled registrations freeze at boot. Installed executable releases run through the isolated Node supervisor with bounded startup, heartbeat, invocation and shutdown, permission-limited files and a secret-free environment. Host-derived tenant/requester context and forced RLS govern every effect; workers receive neither database connections nor credentials. The credential vault binds encrypted state to Plugin/resource identity and retains keys in Core. Published host services, runtime declarations and acceptance limits are in [Plugin development](19-PLUGIN_DEVELOPMENT.md).

Browser availability is runtime data. `SitePresentation.active_plugin_keys` resolves the effective Site/Network/Platform hierarchy and exact dependency graph in a bounded query; its sorted snapshot participates in the ETag. Core filters regions, widgets, navigation, connections, admin menus and shortcodes by effective owner activation. Unknown/inactive shortcodes remain literal text; registered rendering has content/match/attribute limits and failure isolation.

Versioned owner-prefixed Plugin contracts require an exact provider dependency and bounded cancellable calls. Worker protocol v2 invokes installed handlers through supervisor RPC. Compiled lifecycle callbacks (`install`, `activate`, `deactivate`, `upgrade`, `uninstall`) and ordered append-only migrations use the Core ledger; installed packages use signed host-executed declarations, never downloaded SQL or installation scripts.

## Themes

Themes replace published presentation slots without replacing Core routing, validation, authorization, persistence or lifecycle. The compiled default is `twentytwentyfive`; `community` is optional. See [Theme development](20-THEME_DEVELOPMENT.md) for manifests, asset models, child composition and Admin Theme boundaries.

Theme/Plugin declarative assets use one bounded Core Blade-like engine. Compile/cache at registration or build time. Escaped interpolation, validated paths, bounded conditionals/loops, layouts/partials, explicit React slots and frozen trusted pure helpers are the only executable interpretation. Reject JavaScript, `eval`, unregistered calls, raw events, embedded scripts/styles, dynamic imports, request/database access and mutations. Typed React slots retain behavior and authorized data loading. Blocks retain their own typed attributes, renderers, visibility and editor authority; templates may wrap an already-rendered tree but cannot inspect, rewrite or execute its content.

Compiled consumers import `createTemplateRegistry` from `@platform/ui/theme-template`. Syntax includes `{{ value.path }}`, `{{ helper(value.path) }}`, `@if`/`@unless`/`@else`/`@endif`, `@foreach`/`@endforeach`, `@include`, `@extends`/`@section`/`@yield` and `@slot`. The React-free `@platform/extensions/declarative-theme` validator owns installed configuration, semantic CSS and template validation. Core composes exact-version parents before child overrides and rejects an incomplete effective snapshot. `/api/v1/theme-assets` serves the resolved immutable snapshot with ETags; the browser revalidates it and scopes semantic properties to the Theme root. Core resolves archive routes/labels; templates never parse URLs or query storage.

Plain-text messages use `compileTextTemplateSource` and `renderTextTemplate` from the same parser. Only interpolation is interpreted; markup, addresses and directives remain literal. Callers own the authorized flat path vocabulary and trusted helpers. Missing values become empty; recursive parsing and inherited properties are prohibited. Source/node/output limits apply. Use a text sink: this mode does not escape HTML.

## Languages

Languages are data-only manifest/locale metadata plus POT, PO and MO catalogs; no executable entry point or catalog shim. Core bounds UTF-8 parsing and safely interprets plural rules. HTTP catalogs preserve canonical contextual/plural keys and complete form arrays; translators explicitly select context/count and fall back to source text for empty entries. See [Language development](21-LANGUAGE_DEVELOPMENT.md) for supported locale, runtime-domain and coverage limits.

Catalogs own system UI strings. Each editable resource separately owns stable translation identity, typed translatable fields, tenancy, revisions and publication. The shared editor selects a locale, marks missing primary fallback, explicitly saves an override and safely resets only that override. Plugin/Theme editable settings and content require the same contract. Keys, capabilities, authorization facts and opaque configuration remain untranslated. Never duplicate messages across authorities or put editable translations in a global opaque meta blob.

Core/Plugin/Theme releases must declare user-facing strings through the shared extraction/catalog path and keep generated assets synchronized. Coverage must include literal conditional branches and plural options. An empty translation is explicit source fallback; human translation completeness is a separate quality decision. Supported runtime loading and missing feature acceptance must remain explicit.

## Shared rules

- The shared manifest parser owns key, version, author, scope and dependency validation. Keys are lowercase kebab case; canonical semver permits valid prereleases and excludes build metadata. Dependencies are exact same-family key/version pairs, checked for duplicates, availability and cycles.
- Marketplace archives are content-addressed and path-confined under separate `installed/plugins`, `installed/themes` and `installed/languages` roots. Publisher submission is inspected before storage. Ed25519 attestations bind family/key/version, exact artifact size/SHA-256 and canonical manifest hash. Verify the bounded rotation-ready trust set before download, then bytes, archive shape, parsed manifest equality and installed entries independently.
- Installation rows own update policy; immutable release rows own artifact identity and `staged`, `active`, `quarantined` or `retired` state. At most one active and one staged release per key are allowed. Serialized staging preserves the active release. Resolve and verify the bounded exact dependency plan before atomic staging; activation transactionally rechecks dependencies.
- The durable `extensions.reconcile` task runs every 60 seconds, serializes family reconciliation and resumes safely after restart. Failures quarantine a candidate with a stable diagnostic and retain last-known-good state. Theme/Language activation validates effective assets/catalogs. Shared task scheduling owns cancellation and bounded exponential backoff.
- Reconciliation atomically refreshes worker drivers. The API checks committed family fingerprints at most once per minute, replaces complete runtimes only on change and retains the last-known-good runtime after refresh failure.
- Migrations are append-only and dependency-ordered. Explicit idempotent uninstall removes only owner data; large cleanup resumes through durable Tasks. Retain shared identity/Core data, legal/audit records, migration/lifecycle evidence and diagnostic codes. Remove content-addressed files only under the aggregate coordinator's physical/database fences when no durable reference or live runtime pin remains; timestamp age is never deletion authority. See [storage](19-PLUGIN_DEVELOPMENT.md#aggregate-extension-storage).
- Use the shared Core extension TypeScript configuration with family-local include globs. The root hoisted pnpm workspace supplies one dependency tree; install extensions from the repository root under declared workspace roots. Workspace links, caches and `node_modules` never enter releases.

## Cross-family compatibility contract

Manifest dependencies never cross families, even for matching keys. Composition uses published Core contracts:

| Producer | Boundary |
|---|---|
| Plugin | Typed owner-scoped hooks, fields, post types, blocks, notifications and frontend APIs; explicit capability, trusted authority and bounded lifecycle |
| Theme | Typed slots plus effectively active Plugin contributions; safe internal links, deterministic ordering and isolated render failures |
| Language | Catalog identifiers plus resource-owned translation records; explicit override/fallback/reset and data-only loading |
| Core | Separate family lifecycle/storage, exact dependency graphs, shared input validation and fail-closed activation |

Frontend registries validate paths, labels, priorities, surfaces, areas and callbacks before returning frozen snapshots. Release acceptance follows [engineering rules](28-ENGINEERING_RULES.md#delivery); current gaps are summarized in the [compliance audit](22-EXTENSION_COMPLIANCE_AUDIT.md).
