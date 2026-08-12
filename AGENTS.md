# AlumniCommons Repository Rules

These rules apply to every file and implementation in this repository.

## Clean implementation

- Apply senior, first-principles engineering judgment to every change. Challenge unnecessary assumptions and model the complete user, data, failure, security, and operational paths before choosing an implementation.
- Seek simpler and materially better solutions beyond the first obvious approach when they remain within scope. Optimize measured critical paths for low latency, bounded resource use, reliability, and maintainability; never trade correctness or clarity for cleverness or unproven micro-optimization.
- Treat reliability as a completion requirement. Use bounded timeouts and retries, retry-safe write semantics, fail-closed authorization and tenancy, graceful dependency-failure behavior, actionable observability, and focused tests for malformed input, replay, expiry, partial failure, concurrency, and recovery wherever those risks apply.
- Approach every UI change as an experienced product and UX designer. Preserve clear hierarchy, familiar interaction patterns, efficient task flows, responsive behavior, accessibility, useful system feedback, and visual consistency across desktop and mobile, then verify those qualities in the browser.
- Follow the canonical UI surface-selection rule in `docs/15-UI_EXPERIENCE_RULESET.md`: compact, simple operations use focused modals, while complex work uses a separate page.
- Keep code explicit, readable, cohesive, formatted, and maintainable. Do not compress logic into clever one-liners or dense abstractions that make review harder.
- Every fact, contract, configuration value, rule, and capability must have exactly one declared source of truth. Do not create or retain duplicate authorities.
- If two candidate sources of truth conflict, stop before applying any change. Report the conflicting sources, values, and likely impact, then ask the user to clarify which source is authoritative. Do not guess, merge the values, use last-write-wins, or update both.
- Deliver complete production paths. Do not leave placeholders, fake success states, disconnected controls, dead code, commented-out code, speculative abstractions, or TODO-only implementations.
- Keep responsibilities separated and names precise. Comments explain intent or risk; they do not restate the code.
- Remove unused imports, variables, dependencies, routes, components, configuration, and generated artifacts before considering work complete.
- Use one canonical concept name across PostgreSQL tables and columns, Go packages and types, HTTP resources, generated contracts, TypeScript, documentation, and UI labels. Do not introduce synonyms, translation wrappers, or renamed transport models for the same concept.

## Parallel delivery

- Use sub-agents when two or more concrete, bounded tasks can proceed independently and parallel work will shorten delivery time.
- Give each sub-agent exclusive ownership of its files or verification surface. Do not assign overlapping edits, shared authority decisions, or tightly sequential work to separate agents.
- The primary agent remains responsible for reconciling results, checking cross-surface consistency, running the complete completion gate, and committing one coherent change.
- Do not delegate clarification, destructive decisions, secret handling, final browser acceptance, or the interpretation of repository rules.

## No compatibility layer

- Use clean cutovers. Do not add or retain legacy aliases, namespace bridges, deprecated routes, dual-read or dual-write paths, fallback environment-variable names, compatibility wrappers, or transitional UI.
- While the product remains in development, prefer resetting development data and consolidating the authoritative baseline over carrying migration bridges or preserving obsolete contracts. Development status is explicit permission for a clean replacement, not for incomplete or unverified work.
- A clean replacement must use the final canonical table, column, package, type, route, configuration, and UI names directly. Delete replaced names and generated artifacts in the same change; do not retain adapters for an unshipped design.
- When a contract changes, update all producers, consumers, tests, documentation, generated contracts, migrations, and operational configuration in the same change.
- Backward compatibility may be introduced only when the user explicitly requests a specific compatibility requirement.
- Version and dependency validation for current modules is required; it is not permission to retain legacy application behavior.

## Generic core primitives

- Build new capabilities from the smallest existing generic core primitive before proposing a feature-specific table, schema engine, value store, route family, or service.
- `field_groups`, `fields`, and `field_meta` are the sole definition authority for structured input schemas. Profiles, forms, surveys, applications, and future field-driven features must use this same definition model and the same code-level rendering and validation engine.
- `otp` is the sole generic one-time-challenge authority. Authentication and future verification flows distinguish challenges with typed purpose, channel, recipient, tenant, expiry, attempt, and consumption columns; do not add OTP state to users or feature tables.
- `notifications` and `notification_meta` are the sole notification delivery and extension authority. Delivery/read lifecycle facts stay typed on `notifications`; `notification_meta` holds only non-queryable extension values.
- `channels` and `channel_meta` are the sole notification transport registry. Email, WhatsApp, SMS, push, in-app, and package-provided transports use the same channel contract; queryable scope, driver key, status, sender identity, and priority stay typed on `channels`.
- A root `field_groups` row identifies the schema context; descendant groups organize sections. Do not create a separate feature table merely to name or group a field schema.
- Profile and other user-owned field values are stored only in `user_data`. Non-profile form submissions are stored only in `form_data`. Do not dual-write answers, mirror them into metadata, or introduce parallel feature-specific answer tables.
- `field_meta` extends field behavior only. Queryable identity, ownership, tenant scope, ordering, status, and relationship facts remain typed columns on their authoritative core tables.
- Presentation and workflow behavior belong in shared code operating on the generic schema. Database tables store durable definitions and values; they do not duplicate code-level feature concepts.
- A feature-specific table is allowed only when the existing primitives cannot preserve required integrity, tenancy, query performance, or lifecycle semantics, and the user explicitly approves the new authority.

## Modular code structure

- Organize backend application code into explicit `internal/core/...` and `internal/modules/...` layers. Core packages own durable primitives and modules compose them into product capabilities.
- Tenancy, users, Profile, the field engine (`field_groups`, `fields`, `field_meta`), posts, taxonomy, assets, settings, and the package registry are core. Their repositories, services, handlers, validation, and types remain reusable and independently expandable.
- `assets` is the sole metadata authority for Site Media and Files. Durable object bytes live only below the configured `ASSET_STORAGE_ROOT`; database rows store the Site scope, required global uploader, opaque object key, validated media type, byte size, checksum, accessibility text, and lifecycle state. Do not place object bytes in PostgreSQL, require Platform administrators to hold lower-scope membership merely to preserve uploader provenance, duplicate asset metadata in post or module tables, or create a parallel upload registry. Site administration manages both images and downloadable files through `/admin/media`; consumers reference the canonical asset content URL.
- Roles and Profiles are core capabilities; forms are modules; themes are presentation packages; translations are language packages. Role code belongs under `internal/core/roles`; Profile code belongs under `internal/core/profile`, composes the shared field engine directly, and is never package-activated. A module may consume multiple core packages, but it must not redefine, wrap, fork, or privately duplicate a core contract.
- Product capabilities such as forms are code modules even when they share generic database primitives. Each module lives in its own clearly named package directory and owns its routes, service behavior, persistence adapter, validation, types, and tests.
- Every module exposes one small registration entry point. Registration wires the module into the host application; it does not contain the module's implementation logic.
- Split code by cohesive responsibility. Do not place an entire module, unrelated workflows, route handlers, persistence queries, validation, and transport types in one file.
- Prefer focused files with precise names such as `register`, `routes`, `service`, `repository`, `validation`, `types`, and corresponding tests. Create additional files when a responsibility becomes independently reviewable; do not split mechanically by line count.
- Modules, themes, and languages use the same package registration contract and the `packages` table for scoped lifecycle state. `packages.package_type` has exactly the values `module`, `theme`, and `language`; do not introduce parallel extension, plugin, theme, or translation registries. Database activation state does not duplicate code manifests or implementation metadata.
- `/admin` is the current-Site administration surface resolved from the request URL, with Dashboard, Posts, Pages, Media, Modules, Roles, and Settings; it does not expose Users. `/admin/network` is the current-Network administration surface, with Dashboard, Sites, Modules, Network-scoped Users, Roles, and Settings; it does not expose Networks or Database. `/admin/platform` is the Platform administration surface available only to a Platform administrator on the active root Site identified by `setting.platform_url`, with Dashboard, Networks, global Users, Packages, Modules, default Roles, Database, and Settings. Site package controls live at `/admin/modules`, Network package controls at `/admin/network/modules`, Platform module defaults at `/admin/platform/modules`, and the complete compiled registry at `/admin/platform/packages`. Do not mix these scope authorities or add alternate routes for them.
- The immutable compiled core role registry is the sole authority for role definitions, capability groups, capability keys, the generic actions `read`, `write`, `edit`, and `delete`, supported scopes, and core defaults. Modules may contribute namespaced groups and capabilities only through their package registration; they must not create a second permission registry or value store. PostgreSQL `roles` and `role_capabilities` rows store only sparse explicit Platform, Network, or Site overrides. Effective policy resolves each action from core default to Platform override to Network override to Site override.
- The canonical internal roles are `platform_admin`, `network_admin`, `admin`, `user`, and `guest`, in descending authority order. Every higher role always includes every capability available to all roles below it: Platform Admin includes Network Admin, Network Admin includes Admin, Admin includes User, and User includes Guest. `platform_admin`, `network_admin`, and `admin` are reserved and immutable. `platform_admin` and `network_admin` are authorization-only facts and must be absent from every role-management list, detail, edit contract, and UI. `admin` may be shown only as a protected role. Lower surfaces continue to project higher authority without disclosing it.
- A module manifest declares whether Platform, Network, and/or Site activation is allowed. A Network-enabled module is forced enabled for every Site in that Network; no Site may disable, inherit around, or otherwise override that Network activation. When the module is not Network-enabled, a Site may activate it only when the manifest permits Site scope. Network-only modules must not expose a Site activation action. Platform state is available only when the compiled manifest explicitly permits Platform scope.
- Shared field-schema rendering and validation belongs in a reusable core package. Core Profile and the Form module consume that package instead of copying field rules or maintaining parallel schema engines.

## Shared API and authentication

- The HTTP API is one versioned contract shared by the web application and future mobile clients. Do not duplicate business resources or rules by client. Browser-only transport endpoints are allowed only for the cross-domain session handoff defined below; do not create mobile-only duplicates or transport aliases.
- `sites.url` is the sole durable Site address. Store and expose one canonical absolute URL, including any explicit non-default port and normalized path prefix; derive origin, authority, hostname, and path only inside routing code and expression indexes. Do not restore separate Site hostname, port, path, origin, or address columns or transport fields. Public DNS and globally routable IP URLs require HTTPS; localhost and non-global development IP URLs may use HTTP. Canonical aliases use `site_meta` keys under `url_alias.*`.
- The public reverse proxy redirects every browser HTTP request to the same host, path, and query over HTTPS with status `308` before Site resolution, API routing, or authentication. Localhost and non-global development addresses may remain directly reachable over HTTP because they do not enter through the public TLS terminator.
- Keep resources stateless at the HTTP layer, use bounded pagination and explicit validation, return consistent structured errors, and design retry-safe writes with clear idempotency semantics when a request can be repeated.
- Authentication has one user and session authority. Web clients use a Secure, HttpOnly, SameSite session cookie; mobile clients use the same opaque session token through the standard `Authorization: Bearer` header and secure device storage.
- `users.phone` is the canonical global phone identity and contact value for authentication and transport addressing. Do not duplicate it in `user_meta` or tenant profile fields; tenant-specific presentation and visibility rules may reference it without copying the value.
- A user may have multiple independently revocable `user_session` rows so browser and mobile sign-ins do not invalidate each other. Never store queryable session state in `user_meta`, issue tokens from parallel auth systems, or persist raw session tokens.
- `setting.platform_url` is the single Platform URL authority. It must identify an active root-path Site and is used for Platform landing and navigation; do not add an environment-variable or code-default authority for this URL.
- Login and registration UI and every browser-visible authentication step remain on a resolved source or target Site `/login` or `/register` URL; never redirect a user to the Platform URL or expose technical callback/API routes in the address bar. Cross-domain continuity uses a target-initiated authorization-code handoff directly between the authenticated source Site and target Site. The target creates state and verifier material in a short-lived host-only HttpOnly cookie; the source validates its exact active session, the exact active target Site, and current user access before issuing a target-scoped, single-use challenge through `otp`.
- Cross-domain handoff challenges expire within sixty seconds, allow one attempt, store only hashes, are bound to the target Network, Site, state flow, and PKCE-style verifier, and are consumed atomically before a fresh target-domain `user_session` is created. Never put an existing session token in a URL, share a parent-domain cookie, accept arbitrary redirect URIs, or create a parallel SSO ticket table.
- Authorize every protected request from the resolved tenant, authenticated user, and current server-side session. Client-supplied role, network, site, or user identifiers are never authorization evidence.
- A browser request to any `/admin` path by an unauthenticated principal or a principal without the required Site, Network, or Platform authority must return the ordinary website 404 page with HTTP status `404`. Do not redirect that request to login or reveal that an administration surface exists. The explicit `/login` page remains reachable, and API endpoints continue to use their structured `401` and `403` responses.
- OpenAPI is the authoritative HTTP contract. Generated client types must be consumed directly, reproducible from the pinned generator, and drift-checked; hand-maintained duplicate transport types are not allowed.
- General-user copy must use plain, non-technical, action-oriented language. Never expose internal error codes, stack traces, database or table names, infrastructure addresses, provider details, implementation terminology, or raw dependency failures on general web or mobile surfaces. Explicit Platform-administrator tooling may show the technical facts required for its stated task, but never raw secrets, stack traces, infrastructure credentials, or unbounded dependency failures. Keep stable technical error codes in the API for clients and detailed diagnostics in protected server logs; map them to safe user guidance at every general-user presentation boundary.

## No junk

- Do not commit runtime binaries, logs, error dumps, temporary files, caches, build output, editor state, local secrets, copied dependencies, or abandoned generated files.
- Generated source must have one authoritative input, a reproducible generation command, and drift verification in CI.
- Delete replaced implementation after the replacement is verified. Do not keep two paths “just in case.”

## Database quality and performance

- Executable PostgreSQL migrations and generated sqlc contracts are the only schema authority. Do not maintain a second schema definition.
- Store each business fact in one authoritative location. Do not duplicate mutable source data across tables, columns, JSON, caches, or projections.
- A derived copy is allowed only when it is an explicitly named, rebuildable projection with one documented source of truth and a tested refresh path.
- Use typed relational columns for every value used in filtering, joins, sorting, authorization, uniqueness, aggregation, reporting, retention, or indexing.
- Use JSON only for opaque payloads that are stored and retrieved as a whole. Do not place queryable business data in JSON.
- Design from real access patterns. Add the smallest useful constraints and indexes, verify important queries with `EXPLAIN (ANALYZE, BUFFERS)`, and remove unused or duplicate indexes.
- For every production query, use the fastest reliable access path that preserves exact results, forced RLS, constraints, and transaction semantics. Select only required columns, use deterministic bounded pagination, eliminate N+1 access, and prefer indexed joins or lookups proven against representative data.
- Treat an unexplained sequential scan, repeated lookup, excessive row estimate error, sort spill, lock wait, or avoidable network round trip on a critical path as unfinished work. Record the verified query plan and latency evidence for release-critical queries.
- Keep the schema free of abandoned tables, columns, indexes, policies, triggers, duplicated facts, and placeholder data structures.
- Database performance is a release requirement alongside correctness, tenant isolation, and data integrity; do not trade away any of these requirements.

## Runtime resource envelope

- The deployed user-facing stack—web server, API, PostgreSQL, and proxy—must operate within a 1–2 GiB RAM host envelope under normal load. Build and code-generation jobs are outside this runtime envelope and may use the machine's available resources.
- Keep runtime concurrency, database pools, caches, worker counts, request bodies, and result pages explicitly bounded. Defaults must favor the constrained production profile; larger profiles require an explicit operator choice.
- Measure resident memory for the complete running stack after warm-up and representative requests. Treat an unexplained memory increase, unbounded cache or queue, avoidable duplicate process, or steady-state total above the envelope as unfinished work.

## Completion gate

- Format, lint, type-check, test, build, and smoke-test every affected surface in proportion to risk.
- Use the SmartOfficeChrome browser bridge through the GAP controller for every browser inspection, navigation, interaction, screenshot, and UI verification. Use station `Windows PC 190E` unless the user explicitly names another station; do not substitute generic browser automation.
- Capture browser evidence for affected desktop and mobile states before declaring UI work complete.
- Confirm that every affected concept has one named authority and that no unresolved authority conflict remains.
- Treat warnings, migration drift, generated-contract drift, stale data-model documentation, and unexplained peer-dependency failures as unfinished work.
- Mark documentation as `target`, `implemented`, or `verified` based on evidence; never describe target behavior as complete.

## Commit and sync

- Every completed, gate-passing change is committed immediately and pushed to the GitHub remote. Verified work is never left uncommitted or out of sync.
- Commit only after the completion gate passes; commits are structured and follow the repository's message style.
- Secrets, local environment files, runtime artifacts, and anything listed under No junk are never committed.
