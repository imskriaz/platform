# Extension compliance audit

Audit date: 2026-09-01. Scope: Core extension contracts, compiled Plugins, Themes, Languages, frontend contribution APIs, HTTP/OpenAPI surfaces, release tooling, and repository rules. Evidence was taken from the files named below; an item is marked open when the repository does not currently enforce it.

## Inventory

| Family | Current entries | Authority and entry point |
|---|---|---|
| Plugins | `forms`, `profile`, `memberships` (compiled); `whatsapp-baileys` (Marketplace artifact) | `api/src/core/plugins/registry.ts`, each Plugin `manifest.ts`, `plugins/*/manifest.json` |
| Themes | `twentytwentyfive` (safe default), `community` | `api/src/core/themes/registry.ts`, `web/src/themes/registry.ts` |
| Languages | `english`, `bangla` | `api/src/core/languages/registry.ts`, `languages/*/manifest.json` |

The three families have separate manifests, registries, lifecycle authorities, storage roots, and Marketplace validation. No Language executable entry point is present. Generated workspace links and `.turbo` files are development artifacts.

## Current verification evidence

- A disposable PostgreSQL 18 cluster on loopback port 55432 applied and reset all 56 API migrations, seeded the development fixture, passed `smoke:migrations`, and passed all 11 configured PostgreSQL integration cases (including lifecycle reconciliation, inherited content, hierarchy concurrency, closure, profile capability cutover, Network RLS, and notification delivery).
- `check:query-plans` passed all ten development plans. Execution remained below 250 ms per query; no plan spilled a sort to disk and no unexplained sequential scan exceeded 1,000 rows.
- Shipped release checks passed for `whatsapp-baileys` (35 focused tests), Community Theme, Twenty Twenty-Five Theme, Bangla (898 catalog messages), and English. Shared extension CLI tests passed 30/30. Theme and Language archives were deterministic and confined to declared assets.
- Authenticated Playwright acceptance used the committed Chrome configuration at 1920×1080, 1440×900, 1024×768, and 390×844 for `/admin/platform/plugins`, `/admin/platform/themes`, and `/admin/platform/languages`. Clean Chrome (extensions disabled) rendered every route with no console errors or horizontal overflow, and keyboard Tab reached a visible focus target. Direct API probes for the extension workspaces returned 200. A prior regular Chrome run reported a `caret-color` hydration warning injected by a host browser extension; it did not reproduce in clean Chrome and is not a repository defect. React `net::ERR_ABORTED` entries were cancellation of superseded bootstrap queries during locale/context replacement; the same endpoints returned 200 when probed directly.
- The installed PostgreSQL service remains outside this evidence set: its configured `alumnicommons` and `alumnicommons_bootstrap` passwords are stale, and service/config reload requires elevation. No installed data was modified.

## Hook inventory

Core exposes typed filters and actions through `api/src/core/extensions/core-hooks.ts`; execution is implemented by `api/src/core/extensions/hooks.ts` and is frozen before runtime use. The complete current name list is maintained in [Plugin development](19-PLUGIN_DEVELOPMENT.md). Built-in Plugin-owned hooks are:

| Owner | Filters | Actions |
|---|---|---|
| Forms | `forms.submission.beforeValidate` | `forms.submission.created` |
| Profile | `profile.fields.platform.get`, `profile.fields.network.get` | `profile.fields.platform.updated`, `profile.fields.network.updated` |

Core action/filter callbacks are priority ordered, duplicate checked, owner scoped, limited by callback count, and isolated per asynchronous invocation. Every callback receives an `AbortSignal`; deadlines abort cooperative work, and `Hooks.drain()` aborts active callbacks before shutdown. Public aliases (`add_action`, `do_action`, `add_filter`, `apply_filters`, `accepted_args`, `*_ref_array`, `has_*`, `did_action`, `doing_*`, `current_*`, and remove-all methods) are covered by tests. There is no server-side shortcode hook; shortcodes are a frontend contribution.

## Frontend contribution inventory

`SiteThemeDefinition` and `SiteExtensionRegistry` in `core/ui/src/site-theme.ts` provide typed `Root`, `Header`, `Footer`, `Home`, `Page`, `Collection`, `Card`, `Pagination`, and `Auth` slots plus Plugin regions, widgets, admin menus, navigation, connections, and shortcodes. Contribution keys are owner-prefixed and bounded. Navigation is constrained to internal Site paths, two levels, and deterministic priority/order. `ThemeRegion` and `ThemeWidgetArea` isolate rendering failures with an error boundary.

Shortcode helpers in `core/ui/src/site-extension-renderer.tsx` are `do_shortcode`, `shortcode_exists`, `has_shortcode`, `get_shortcode_tags`, `shortcode_atts`, and `strip_shortcodes`. Unknown tags remain verbatim; registered self-closing tags are now detected and stripped consistently.

## HTTP and tools

OpenAPI is the HTTP authority. Current extension and lifecycle paths include:

- public language/catalog: `/languages`, `/languages/{locale}/catalog`;
- Plugin administration: `/admin/plugins`, `/admin/plugins/{pluginKey}`, `/admin/plugins/{pluginKey}/state`;
- Theme administration: `/admin/themes`, `/admin/themes/{themeKey}`, `/admin/themes/{themeKey}/state`;
- Language administration: `/admin/languages`, `/admin/languages/{languageKey}`, `/admin/languages/{languageKey}/state`;
- Marketplace installation: `/admin/platform/plugins/marketplace`, `/admin/platform/plugins/marketplace/{slug}/install`, and equivalent Theme/Language paths;
- Plugin-owned Forms: `/forms/{formId}`, `/forms/{formId}/submissions`, `/admin/forms`, `/admin/forms/{formId}`, `/admin/forms/{formId}/submissions`.

Generated contracts are in `core/api-client/src/generated/openapi.ts`. Release and verification tools are:

```text
pnpm --filter <plugin> check:manifest check-types test
pnpm --filter <plugin> build:marketplace
pnpm --filter <theme> check:theme-assets check-types test
pnpm --filter <language> check:gettext check:manifest test
pnpm lint && pnpm check-types && pnpm test && pnpm build
```

Use the committed Playwright CLI for affected UI routes and the migration/readiness tools for API work. Do not use a separate API listener or stale `API_INTERNAL_URL`/`API_UPSTREAM` variable.

## Findings and disposition

### Fixed in this audit

1. **Manifest asset confinement (high).** `core/extensions/scripts/check-manifest.mjs` previously used `stat` plus a lexical prefix check. A symlink could point a required asset outside the extension root. The checker now resolves the real root and target, rejects outside paths and symlinks, and reports a safe validation error.
2. **Self-closing shortcode parity (medium).** `has_shortcode` did not recognize `[owner.tag/]`, and `strip_shortcodes` only removed paired forms. Both now handle self-closing tags while retaining unknown or unpaired content.
3. **Plugin source check was impossible (medium).** The Plugin manifest checker required generated `server.mjs` in the source package, but the deterministic builder emits that file directly into the release ZIP. Source validation now parses the manifest; the artifact builder remains the authority that proves and packages `server.mjs`, the manifest, license, and third-party notices.
4. **Manifest integrity depended on JSON object order (high).** Installation compared serialized manifests even though Marketplace persistence uses PostgreSQL `JSONB`, which does not preserve object-key order. Installation now compares parsed manifest structures and has reordered nested-object regression coverage.
5. **Hook invocation context was process-global (high).** Awaited concurrent action and filter callbacks shared mutable stacks. Hook context now uses asynchronous invocation-local storage, including nested and late-completing callbacks, with deterministic concurrency tests.
6. **Release approval accepted unresolved dependency graphs (high).** Approval now resolves the complete same-family exact-version dependency graph and rejects unavailable releases, cycles, incompatible exact versions, more than 64 levels, more than 512 extension keys, or more than 4,096 edges before mutation.
7. **Staging overwrote the installed artifact (critical).** Plugin, Theme, and Language installation rows previously mixed update policy with one mutable artifact snapshot, so staging an upgrade destroyed the last-known-good identity before activation. Policy and release history are now separate authorities with forced RLS, one active and one staged release per key, retained quarantine/retirement history, serialized staging, and a clean irreversible schema cutover. A PostgreSQL 18 upgrade test from the pre-cutover schema preserved installed, staged, and quarantined records and removed the superseded artifact columns.
8. **Isolated credential-backed Plugins lacked a secret service (high).** The worker correctly received no secret environment, but the WhatsApp Plugin therefore could not open or persist encrypted device state. Registration scopes now expose an invocation-authenticated host vault. Core owns the key ring, validates and bounds every binding/value, binds ciphertext to Plugin plus resource identity using AES-256-GCM authenticated data, and returns only ciphertext/plaintext for the requested operation. The parent also authenticates transaction requests against a host-created invocation and ignores child-supplied privilege context.
9. **Long-lived runtimes retained pre-reconciliation registries (critical).** The durable worker could activate a release while its notification service and the API runtime continued using descriptors and manifests captured at process boot. Candidate Plugin processes now coexist with the active process only during validation, the committed active snapshot retargets stable handles before obsolete processes stop, the worker atomically replaces its driver registry, and the API performs a bounded one-minute key/version refresh with last-known-good retention. Theme and Language administration/catalog services are rebuilt from the same complete family snapshot.
10. **HTTP Language catalogs flattened Gettext semantics (medium).** The Language registry now exposes the validated catalog plural rule and preserves every contextual/plural key with its complete translation-form array. The web uses the shared bounded plural compiler, supports explicit context and count selection, and falls back to source text for empty translations. Source coverage now parses conditional translator arguments and plural options, and the Bangla PO/POT/MO assets declare all detected branches.
11. **Declarative Theme route coverage was partial (medium).** Core now projects collision-free effective category/tag/author/search bases, validates one bounded public archive selector, resolves taxonomy/member labels under tenant RLS, and returns typed archive context. Search uses a partial GIN document index over published public content. The web selects the matching category, tag, author, or search template while Theme assets remain presentation-only.
12. **Marketplace releases lacked cryptographic attestation (critical).** Authenticated submission and review controlled the stored SHA-256 but installers trusted unsigned release metadata from the same HTTP response. The central Marketplace now signs a canonical Ed25519 statement binding family, key, version, exact artifact size/SHA-256, and canonical manifest hash. Installers verify a bounded rotation-ready public-key set before download, then independently verify exact bytes, archive shape, parsed manifest equality, and installed entries. The irreversible migration quarantines all pre-cutover unsigned submitted/approved releases; no unsigned compatibility path remains.
13. **Frontend Plugin registrations ignored effective lifecycle (high).** Static regions, widgets, connections, and shortcodes were registered regardless of the current Site's inherited Plugin state, and public Markdown never invoked the shortcode boundary. Public presentation now projects at most 100 dependency-aware active Plugin keys using one hierarchy query and includes them in its HTTP validator. Core derives a fail-closed registry for every frontend contribution surface, administration uses the effective scope snapshot, and public Markdown renders only active registered shortcodes. Inactive and unknown tags remain escaped React text.
14. **Marketplace directory and release queries had weak index alignment (medium).** Directory search used leading-wildcard `LIKE` predicates and nullable filter branches, while release lookups carried a nullable latest-or-exact parameter through one query shape. The repository now builds one parameterized full-text predicate only for supplied filters, uses exact primary-key lookup for requested releases, and adds shared Plugin/Theme/Language indexes for status/order, full-text search, update ordering, and approved stable/beta channels. Repository tests assert the count/page predicate and both release paths; the disposable PostgreSQL 18 query-plan checklist now passes without disk spills, unexplained large scans, or execution-budget violations.
15. **Plugin-to-Plugin contracts were compiled-only (high).** Core now owns one owner-prefixed, integer-versioned contract registry with exact provider dependency checks, bounded cancellation, and immutable definitions. Marketplace worker protocol v2 publishes validated descriptors and invokes provider handlers through supervisor RPC, so untrusted handlers remain out of the API process.
16. **Marketplace workers could issue SQL against undeclared relations (critical).** Host-mediated transactions bounded statements and preserved RLS context but accepted any non-DDL relation. The supervisor now parses referenced relations before execution and permits only the published notification capability (`channels`, `channel_meta`, and `network_ancestor_chain`); private Plugin, notification-payload, authentication, and Core business tables fail closed.
17. **Theme dependencies did not compose presentation (high).** Installed child Themes may now inherit exact-version external parents. Core composes configuration, semantic properties, and templates from parent to child, rejects cycles/missing parents/incomplete effective snapshots, and the browser uses the same typed slot composition primitive. Installed Admin Theme definitions also compile through one adapter with an immutable Core fallback.
18. **Compiled Plugin lifecycle callbacks had no typed authority (medium).** The compiled registry now exposes one bounded lifecycle authority for install, activation, deactivation, upgrade, uninstall, and ordered owner-prefixed migrations. Downloaded Marketplace releases deliberately retain script-free artifact reconciliation.
19. **Marketplace installs did not stage dependency plans (medium).** The Marketplace now exposes an exact approved release lookup by canonical family key and version. Installers recursively resolve a bounded, cycle-safe, version-consistent plan, independently verify every signed release and artifact, and stage dependencies before the requested Plugin, Theme, or Language. Reconciliation remains the transactional activation authority and rechecks that every exact dependency is active.
20. **Compiled Plugin lifecycle declarations were not coordinated (high).** Release reconciliation now owns a serialized forced-RLS ledger for installed compiled versions and exact ordered migration prefixes. Install/upgrade/uninstall fail closed on drift, downgrade, or removal without explicit uninstall. Scoped administrative activation/deactivation runs callbacks after hierarchy/revision locks and compensates completed callbacks in reverse order when a later callback or state write fails.
21. **Primary Site languages could become inactive (high).** Site creation now activates the selected compiled Language graph only at the new Site's narrow scope, while later settings and Network Management writes validate it under shared hierarchy locks. Language lifecycle mutations use the corresponding exclusive locks, protect transitive dependencies, lock affected Site selections, and reject only changes whose post-transition inherited state would make a primary locale unavailable.
22. **Admin Theme selection was not consumed or retained (medium).** The production Admin shell now resolves its immutable compiled registry through an independently scoped Platform/Network/Site browser preference. Only registered keys persist; missing/removed keys repair to Core, storage denial is non-fatal, and cross-tab changes refresh selection. The current build intentionally contains only the Core definition; trusted definitions must be compiled into the web registry, while Marketplace code remains prohibited.

### Open compliance gaps

Catalog coverage is an executable gate, Theme/Language archives have deterministic packagers, and hook execution exposes bounded per-owner metrics without arguments or secrets. The following runtime gaps remain open:

1. **Marketplace network policy remains deployment-specific (high).** Marketplace Plugins now activate only after isolated supervisor startup, descriptor validation, heartbeat, bounded RPC, invocation-authenticated host-mediated RLS transactions, and a host credential vault. Node's permission model does not provide a network allowlist, so production deployment must run the worker under an OS/container egress policy appropriate to the approved Plugin; Core never supplies key material, database credentials, or arbitrary environment secrets to the worker.
2. **External Plugin contributions are intentionally bounded (design boundary).** Compiled Core registrations remain trusted code; downloaded artifacts execute only in the isolated supervisor and currently contribute notification drivers, managed connections, and Plugin contracts through the versioned descriptor/RPC surface. Post types, blocks, roles, Core hooks, frontend React components, and Admin Theme components require trusted compiled code; arbitrary dynamic imports in the API or browser process are prohibited.
3. **Hook cancellation is cooperative by contract.** Trusted callbacks receive an `AbortSignal` and the registry drains active work on shutdown. A callback that ignores cancellation remains bounded by the caller timeout; Marketplace callbacks additionally run in a terminable worker.

### Follow-up hardening completed

The cross-family audit also verified and hardened the shared boundaries:

- Plugin manifest types now consume the shared `ExtensionIdentity`; compiled Plugin, Theme, and Language registries use the same canonical dependency graph validator instead of maintaining divergent rules.
- The Plugin release builder uses the shared Plugin manifest parser, so source builds and Marketplace archives accept the same valid manifest contract regardless of JSON key order.
- Frontend Theme/Plugin contribution registration validates internal paths, navigation surfaces and slots, admin areas/slugs/capabilities, labels, priorities, render callbacks, and component slots. Returned contribution snapshots are frozen and tie ordering is deterministic.
- Focused tests cover unsafe normalized paths, invalid slots/surfaces/priorities, frozen snapshots, invalid Theme components, and reordered Plugin manifests.
- Every Plugin, Theme, and Language manifest now carries validated public `author` and semver `version` metadata. Lifecycle/admin API responses and Marketplace release manifests preserve both fields, with an empty author only for an unavailable compiled entry.
- Marketplace directory and release SQL now has focused predicate/index coverage across all three families. Run the live query-plan checklist in `docs/10-OPERATIONS.md` after provisioning the disposable database role; do not substitute credentials or weaken RLS to obtain a plan.

These checks keep Plugin → Theme → Language composition extensible through Core APIs without introducing cross-family dependency ambiguity or bypassing lifecycle, authorization, or translation authorities.

## Required remediation for future extensions

- keep one family authority and one canonical key;
- declare capabilities, scopes, hooks, routes, catalog messages, and data translation identities before implementation;
- update migration, OpenAPI, generated types, registries, tests, docs, and release checks together;
- test malformed input, authorization, tenancy/RLS, replay/idempotency, expiry, concurrency, dependency failure, partial failure, and recovery;
- verify all four Playwright viewports and keyboard/accessibility behavior for UI changes;
- record unresolved browser/dependency/database blockers with evidence instead of substituting an unapproved tool;
- never ship secrets, personal data, raw logs, caches, `node_modules`, or customer-specific production exceptions.
