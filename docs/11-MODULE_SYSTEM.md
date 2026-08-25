---
type: Architecture
title: AlumniCommons Module System
status: target
---

# Module System

This document defines generic local module management and the separately deployable central Marketplace. Marketplace server code lives at `/packages/marketplace`, listens privately on `http://127.0.0.1:3010`, and is publicly served only as `https://market.alumnicommons.com` without a public port. A distributed main application does not contain Marketplace UI, publishing, review, artifact, or persistence code; it retains only `/packages/marketplace-client`, central search/install integration, and local package activation.

## Authorities

| Fact | Sole authority |
|---|---|
| Marketplace package identity, ownership, visibility, and review state | `package_marketplace_entries` |
| Immutable release version, source, manifest, checksum, approval, and artifact object key | `package_marketplace_releases` |
| Exact Platform-installed release and restart-required state | `package_installations` |
| Package key, type, display metadata, host compatibility, dependencies, and registration entry point | Verified release manifest; built-in manifests use the same validator |
| Explicit lifecycle choice at a manifest-permitted scope | `packages` row |
| Effective lifecycle state | Manifest-specific resolver; Network `enabled` governs modules before any Site state |
| HTTP contract for web and mobile | `api/openapi/openapi.yaml` |
| Durable feature primitives and values | Existing core tables and repositories |
| Capability groups, keys, actions, supported scopes, and core defaults | Compiled core role registry |
| Module capability contribution | Namespaced role contribution on the module package registration |

`packages` is the sole scoped activation authority for `module`, `theme`, and `language`. It does not own Marketplace identity, immutable release, artifact, review, or local installation facts. Central Marketplace tables are the availability authority; the main installation's `package_installations` table is the sole local staging and load-state authority. Neither duplicates scoped activation or navigation.

Code availability and scoped activation are deliberately separate. Marketplace publishing is not available to every user: the submitter must be an active Platform Network member assigned the configured Marketplace submitter Member Type, initially Developer. Tenant Member and ordinary signed-in status do not satisfy that condition. Eligible third-party publishers submit Module or Theme releases, but submission never makes code executable. A Platform administrator must review and approve an immutable release before it becomes searchable and installable. Installation stages that exact release for a controlled restart; the running process never imports newly submitted code. A scoped lifecycle row cannot make an uninstalled release available. Direct upload is the initial artifact-source provider; future GitHub and SVN providers must produce the same immutable release, checksum, review, and installation facts. The host never executes package-supplied install scripts or scans arbitrary filesystem locations.

## Manifest and registration contract

The smallest manifest contains:

- a globally unique stable package key;
- exactly one type: `module`, `theme`, or `language`;
- an administrator-facing name and short summary;
- the implementation version;
- the supported host API version;
- the allowed lifecycle scopes; and
- explicit package dependencies with compatible version requirements.

Implementation metadata stays in this manifest and is never copied into `packages`. A registration binds one manifest to one small registration function. A module may also contribute bounded namespaced capability groups and capabilities through that same registration; boot rejects duplicate definitions, wrong ownership, unsupported scopes, or invalid defaults. Backend module code lives under `api/src/modules/<module>/`, with routes, service, repository, validation, types, and tests separated wherever applicable. Core owns tenancy, authentication, fields, users, roles, settings, packages, and other durable primitives; modules consume those contracts directly and do not wrap or duplicate them.

Verified registrations are discriminated by `type`; a module, theme, and language cannot be represented by a partially populated optional-field object. Built-in and installed registrations enter the same catalog validator, and startup rejects mismatched manifest/implementation keys, duplicate keys, invalid default-theme counts, unsafe entry paths, unapproved releases, checksum drift, or a role contribution owned by another package.

The catalog is constructed deterministically during controlled startup from built-in registrations plus exact installed Marketplace releases. Keys and route ownership are unique. A database row alone never supplies executable code: the approved artifact must exist below the configured storage root and pass every integrity and compatibility check.

### WordPress-style hooks

Core and modules use the typed hook runtime under `api/src/core/extensions`. Actions (`addAction`/`doAction`) announce events without returning a value; filters (`addFilter`/`applyFilters`) transform a declared value in priority order. Core hooks use the `core.*` namespace. A module owns only its package namespace, such as `forms.*`, and receives a scoped registrar from its registration entry point. Hook names, arguments, callback ownership, and visibility are compiled contracts rather than database data or arbitrary runtime strings.

All callbacks register during boot and the host freezes the registry before serving requests. Lower priorities run first, ties preserve registration order, duplicate callbacks are rejected, and callback counts are bounded. Before-operation filters may transform or reject work inside the operation boundary. Post-commit actions run after durable persistence; their failures are contained and recorded without undoing the committed fact. Hooks never replace authorization, tenant resolution, field validation, or other Core integrity rules. Frontend Themes use typed presentation slots and frontend filters separately; they do not execute server hooks or gain business-data authority.

## Discovery and boot

At process boot, the host validates the entire catalog before accepting traffic:

1. Validate every key, package type, semantic version, host API requirement, allowed scope, and registration.
2. Reject duplicate keys and route ownership.
3. Resolve dependencies and reject missing packages, incompatible versions, and dependency cycles.
4. Register routes once in dependency order.
5. Start listening only after the catalog is internally consistent.

Invalid built-in configuration fails startup. An invalid third-party installation is quarantined with protected diagnostics and is not registered. Boot does not enumerate tenant lifecycle rows or create tenant-specific module instances. Package routes check effective activation and authorization for each request. Missing code, inactive state, or an unavailable dependency fails closed with a bounded structured API error.

## Scoped lifecycle

The only persisted statuses are `enabled` and `disabled`. Inheritance is represented by absence of the exact-scope row:

| Exact-scope state | Meaning |
|---|---|
| no row | inherit from the next broader applicable scope |
| `enabled` | explicitly active at this scope |
| `disabled` | explicitly inactive at this scope |

Scope must be allowed by the manifest, and a Site scope always belongs to the specified Network. Every package type uses one nearest-scope activation rule in the order Site, current Network, each parent Network, Platform, considering only scopes permitted by its manifest. An enabled higher scope becomes the default below it; a lower permitted scope may explicitly enable or disable the package. Missing state resolves safely to disabled.

Exactly one theme may be enabled at an exact Platform, Network, or Site scope. Enabling a theme atomically disables the previously enabled theme at that same scope. PostgreSQL's `effective_site_theme_key` is the sole runtime theme-resolution authority: for each theme key, a nearer explicit `disabled` row prevents inheritance of a broader enable; among the remaining enabled themes, the nearest Site or Network-ancestor scope owns presentation. The compiled web registry records and falls back from a missing or unknown resolved key so a Site does not render a blank shell.

The resolved theme package owns the complete ordinary Site presentation contract: public and authenticated member layout, document structure, responsive behavior, CSS, navigation presentation, page composition, authentication frame, component styling, and its shared-form render adapter. One verified built-in default theme supports both surfaces through one design system; public and member presentation are not separate package types or separate default themes. The versioned `SiteThemeDefinition` and its slots are owned by `@alumnicommons/ui/site-theme`, not by the default theme package. Controllers continue to own typed data loading and commands. The framework-neutral `@alumnicommons/field` package continues to own conditions, normalization, validation, access, redaction, and persistence; a theme cannot redefine those behaviors. Administration is deliberately outside theme resolution and always renders with the fixed core admin design system and immutable admin form adapter.

Core and frontend modules own features, routes, data, commands, permissions, menu definitions, widget instances, and block definitions. They use generated API hooks and typed public actions/filters for behavior, then contribute authorized navigation and content through the active theme's slots (`Page`, `Collection`, `Card`, `Auth`, and form adapter). Themes declare bounded menu locations and widget areas; the shared renderer mounts those areas and contains a failing contribution. Package navigation is namespaced, bounded, restricted to safe Site paths, and may attach below one declared parent without creating duplicate keys, cycles, or deeper trees. Durable administrator-managed ordering and placement remain a Core Menu and Widget manager target; until that authority exists, compiled Core ordering is the safe default. A module may provide a namespaced contribution through the compiled registration contract; it may not inject global CSS, replace the theme registry, create a second form renderer, or reach around authorization and `@alumnicommons/field` processing. A contribution is present only while its capability is active and authorized; unavailable destinations remain absent from ordinary navigation. Theme activation changes presentation only and does not change module API contracts.

Theme selection and presentation variation use only package activation and declared typed configuration authorities. A theme must not infer a public/member variant from the Site name, domain, root identity, access status, or another incidental fact. The current route and authenticated session select the applicable composition within the same theme, while effective capabilities and active module contributions bound its contents.

The compiled single-default registry, `SiteThemeDefinition` slot boundary, observable built-in fallback, database-authoritative theme resolution, secure cross-Site switching, contextual member search, bounded two-level navigation composition, declared widget areas, contribution failure isolation, and unified visual composition are implemented. Its public composition is TECNAA-inspired, and its authenticated member composition is compact, layered, and LinkedIn-familiar as defined in `05-MEMBER_AREA.md`. Marketplace Theme archives remain quarantined with `web_runtime_unavailable` until an immutable verified web-build pipeline can compile their `webEntry`; the API never advertises such a package as a runnable Theme. Browser verification is recorded only after the current desktop and mobile surfaces are exercised against healthy local dependencies.

`/admin` is the current-Site administration surface, with the Site resolved from the request domain; package lifecycle controls live at `/admin/packages`. `/admin/network` is the Network administration surface; package lifecycle controls live at `/admin/network/packages`. Platform controls live at `/admin/platform/packages`. All three use the same Modules, Themes, and Languages work surface. A module manifest may allow Site scope, allow Site and Network scopes, or be Network-only. Network activation is offered only when the manifest permits it and the administrator is authorized for that Network.

An `enabled` row at a higher permitted scope supplies the inherited default below it. A lower scope may explicitly enable or disable the package only when its manifest permits that scope; otherwise it exposes no lifecycle action and continues to inherit. A Network-only module is inactive until a Network or permitted ancestor Network enables it and never exposes a Site action. The same resolution applies to modules, themes, and languages.

The administrator command uses desired state `inherit`, `enabled`, or `disabled`. `inherit` deletes only the row at the selected exact scope. It never deletes an ancestor or descendant row. Enabling validates all required dependencies at the resulting effective scope and may atomically enable declared inactive prerequisites after showing that consequence. Disabling or inheriting is rejected when the resulting state would leave an active dependent invalid; dependency deactivation never cascades silently.

## API and authorization

The administrator contract is part of the single versioned OpenAPI document consumed by both web and mobile clients:

- `GET /api/v1/admin/packages` lists bounded catalog entries and their scoped/effective state.
- `GET /api/v1/admin/packages/{packageKey}` returns one authorized package view and dependency consequences.
- `PUT /api/v1/admin/packages/{packageKey}/state` applies one exact-scope desired state.

The existing anonymous package listing is replaced, not retained as an alias. General users do not receive package manifests, host versions, repository details, dependency graphs, or implementation diagnostics.

Site administrators work under `/admin` for the Site resolved from the current domain. Network administrators work under `/admin/network`; that surface owns Sites, Packages, Network-scoped Users, Roles, and Network Settings, but never Networks or Database. Lifecycle changes require both a manifest that permits the requested scope and matching authority. A scope omitted by the manifest exposes no action or stored override; its effective state comes from the nearest permitted higher scope. Platform scope is exposed only for a package whose manifest permits Platform scope and an administrator with matching Platform authority. Authorization is recalculated by the API from the current authenticated session, resolved tenant, manifest, selected scope, and server-side roles; client-supplied identifiers or UI visibility are never evidence.

Every write carries the opaque revision returned by the last authorized read. The service obtains a transaction-scoped PostgreSQL advisory lock for the package and exact scope, then rechecks authorization, current revision, compatibility, dependencies, and dependents inside the same transaction. Identical replay after an applied command returns the current representation without another state change. A competing different command with a stale revision fails with a conflict response and does not overwrite the winner.

All lifecycle and Marketplace state mutations are atomic and retry-safe. Artifact publication and installation use immutable release identities and verified checksums. There are no package-supplied install hooks. Activation may include declared prerequisites in one confirmed transaction; deactivation never cascades to dependents.

## Request-time gate and resources

Routes are static; activation is dynamic. Before module behavior runs, the gate resolves the current Network's cycle-safe ancestor chain and allowed Site candidates through the indexed `packages` access path. The nearest explicit permitted Site, Network ancestor, or Platform row governs, with disabled as the safe default. The gate verifies that catalog code and declared hard dependencies are available and fails closed when any prerequisite is missing.

The gate performs bounded work and returns bounded errors. It does not scan the package table, instantiate a process per tenant, retain an unbounded tenant/package cache, poll for activation changes, or duplicate lifecycle state in memory. A future cache would require explicit bounds, invalidation, correctness tests, and measured need; it is not part of this foundation. The complete web, API, PostgreSQL, and proxy stack remains subject to the 1–2 GiB normal-load envelope.

## Administrator experience

The package-management workspaces follow the existing WordPress-quality admin shell. Site, Network, and Platform each use their canonical `/packages` route with Modules, Themes, and Languages filters, search, effective and explicit state, dependency consequences, and responsive list/detail interactions. Each package appears only at manifest-permitted scopes; inherited state and the winning scope remain visible, and an explicit lower override is offered only where the manifest permits it. Only built-in or installed packages are actionable on scoped lifecycle screens. The main `/admin/platform/packages` surface provides only central search and exact approved-release installation. Publisher submission and Platform review remain on `https://market.alumnicommons.com/marketplace`; they are not main-app routes. A scoped activation row never implies that code is installed.

Technical facts required to diagnose compatibility or dependency problems are restricted to authorized administrators. General-user navigation and surfaces show only active capabilities and plain-language recovery guidance; they never expose package keys, versions, routes, tables, stack traces, or infrastructure failures.

The current admin navigation is the code-defined core shell plus authorized, active package contributions registered through the shared WordPress-shaped admin menu API. Package contributions remain code-owned and activation-scoped; they do not create a database navigation registry.

## Profile and Forms capabilities

Profile is a registered module whose Platform and Network activation uses the shared package lifecycle. Its Profiles section presents Member Types and Profile fields as `Types` and `Fields` while effectively enabled. Forms is an independently registered module whose permitted Site and Network states use the same lifecycle.

- Profile owns Member Types and Profile field-definition administration under `api/src/modules/profile`. It consumes the reusable core `field_groups`, `fields`, `field_meta`, field processing services, and `@alumnicommons/field` contracts. Reusable feed primitives also remain core when introduced. Member value mutation remains a later stage and will store values only in global `user_data` field rows.
- Forms is registered under `api/src/modules/forms`. It combines core field definitions through the shared renderer and validation engine, retains Form lifecycle and presentation in `form` and `form_meta`, and stores immutable non-profile answers only in `form_data`.
- Memberships is registered under `api/src/modules/memberships`, uses core Users and Roles, and permits Network activation only. Effective activation adds the Membership section with `Plans` for Membership plans and `Memberships`; deactivation removes that section without changing People with Users and Roles. Profiles remains governed independently by Profile's effective state. When Profile is active, its Types and Fields may contribute optional Membership eligibility inputs; Profile is not a hard Memberships dependency. Platform-owned Network subscriptions remain in Platform Operations and do not depend on a Network menu contribution.

Neither capability may add a private schema builder, answer store, package registry, authentication path, or client-specific API.

## Verification

Verification covers manifest and boot rejection, lifecycle inheritance and precedence, dependency compatibility, replay, concurrent revision conflicts, authorization boundaries, forced-RLS tenant isolation, unavailable code, package route gating, bounded responses, critical query plans, OpenAPI generation and drift, web builds, API tests, constrained memory, and desktop/mobile Chrome DevTools MCP acceptance. Anonymous access to the administrator catalog returns `401`, and the removed public package route returns `404`.
