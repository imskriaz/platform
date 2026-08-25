# AlumniCommons Repository Rules

These rules apply to every file and implementation in this repository.

## Cross-session coordination

- `PROJECT_LOG.md` is the required coordination record for every Codex session in this repository. Read it before work, claim exact file or directory ownership before editing, record long-running builds and other exclusive operations, preserve unclaimed changes, and complete the handoff entry before committing.
- The project log coordinates work only. It never overrides the authoritative migrations, OpenAPI contract, compiled registries, code, status-marked documentation, or these repository rules.
- Do not start overlapping edits or duplicate build, migration, reset, or browser-control operations while another active log entry owns that surface. Verify process state before treating a possibly stale entry as abandoned.

## Human-manageable code

- Write simple, clean, readable, maintainable code.
- Keep functions and classes small and focused.
- Use clear, descriptive names.
- Prefer straightforward logic over clever or complex code.
- Avoid unnecessary abstractions, dependencies, and duplication.
- Implement behavior through generic, reusable core or module contracts. Do not add tenant-, Network-, Site-, user-, route-instance-, or one-off feature-specific branches, hard-coded exceptions, or case-specific implementations.
- Keep runtime behavior data-driven where configuration or stored definitions already provide the authority. Concrete names and identifiers belong only in explicit fixtures, seeds, and focused tests, never as hidden production logic.
- Product behavior that legitimately varies between installations or Sites must use a declared typed configuration authority and an explicit safe default. Do not infer configurable behavior from a Site name, domain, identifier, primary-root status, or another incidental fact. Security and integrity invariants remain enforced in code and are not mutable settings.
- Comment only when explaining why or non-obvious logic.
- Reuse existing project patterns and utilities.
- Make the smallest change necessary and avoid unrelated refactoring.
- Handle errors properly and never hide important failures.
- Add or update tests when behavior changes.
- Never hard-code secrets or credentials.
- Keep files organized and reasonably small.
- Review the final code for simplicity, readability, and maintainability.

## WordPress Core Compatibility

- Keep the WordPress developer experience and extension model.
- Core must provide and preserve documented hooks and filters throughout the system.
- Plugins and themes must extend or modify core behavior through hooks, filters, and public APIs without editing core code.
- Prefer existing WordPress concepts and patterns over creating new extension mechanisms.
- Keep plugin and theme development familiar to WordPress developers.
- Use clear, stable, documented extension points.
- Do not remove or bypass existing hooks or filters without a strong compatibility reason.
- When adding core functionality, consider where plugins and themes need actions, filters, and public APIs.
- Node.js is the implementation technology; WordPress is the developer experience and extension-model reference.
- Priority: readability over cleverness, maintainability over brevity, the WordPress extension model over reinvention, and simple over complex.

## Clean implementation

- Apply senior, first-principles engineering judgment to every change. Challenge unnecessary assumptions and model the complete user, data, failure, security, and operational paths before choosing an implementation.
- Seek simpler and materially better solutions beyond the first obvious approach when they remain within scope. Optimize measured critical paths for low latency, bounded resource use, reliability, and maintainability; never trade correctness or clarity for cleverness or unproven micro-optimization.
- Treat reliability as a completion requirement. Use bounded timeouts and retries, retry-safe write semantics, fail-closed authorization and tenancy, graceful dependency-failure behavior, actionable observability, and focused tests for malformed input, replay, expiry, partial failure, concurrency, and recovery wherever those risks apply.
- Approach every UI change as an experienced product and UX designer. Preserve clear hierarchy, familiar interaction patterns, efficient task flows, responsive behavior, accessibility, useful system feedback, and visual consistency across desktop and mobile, then verify those qualities in the browser.
- Derive safe, reversible presentation and workflow behavior from authoritative input and current state whenever the result is unambiguous. Do not expose a selector for a value the system can reliably infer. Show contextual switchers only when more than one usable choice exists, keep the active context clear, and place genuinely useful manual overrides one layer deeper.
- Use spacing only to communicate hierarchy and task grouping. Remove padding, margins, and empty bands that do not improve comprehension or interaction, while preserving the minimum readable spacing and target sizes required by the canonical UI ruleset.
- For every UI task, use the repository's `design-system-tools` skill as the implementation and review contract, then follow the canonical browser-acceptance rule in the Completion gate. Do not use Superdesign unless the user explicitly requests it for that task.
- Treat visible UI quality as correctness, using the canonical acceptance contract in `docs/15-UI_EXPERIENCE_RULESET.md`. A technically working screen is unfinished when browser evidence shows weak hierarchy, oversized empty space, stretched controls, dependency-default styling, or a placeholder-like composition; iterate until desktop and mobile rendering are compact, intentional, and production-ready.
- Complete every UI change as a fully polished, connected experience on the first delivery: browser-review desktop and mobile hierarchy, density, responsive behavior, accessibility, and all affected empty, loading, error, and success states; explicitly fix every observed visual or interaction deficiency before completion so known rework is never deferred.
- Follow the canonical UI surface-selection rule in `docs/15-UI_EXPERIENCE_RULESET.md`: compact, simple operations use focused modals, while complex work uses a separate page.
- Keep code explicit, readable, cohesive, formatted, and maintainable. Do not compress logic into clever one-liners or dense abstractions that make review harder.
- Every fact, contract, configuration value, rule, and capability must have exactly one declared source of truth. Do not create or retain duplicate authorities.
- If two candidate sources of truth conflict, stop before applying any change. Report the conflicting sources, values, and likely impact, then ask the user to clarify which source is authoritative. Do not guess, merge the values, use last-write-wins, or update both.
- Deliver complete production paths. Do not leave placeholders, fake success states, disconnected controls, dead code, commented-out code, speculative abstractions, or TODO-only implementations.
- Keep responsibilities separated and names precise. Comments explain intent or risk; they do not restate the code.
- Remove unused imports, variables, dependencies, routes, components, configuration, and generated artifacts before considering work complete.
- Use one canonical concept name across PostgreSQL tables and columns, Node.js modules and types, HTTP resources, generated contracts, TypeScript, documentation, and UI labels. Do not introduce synonyms, translation wrappers, or renamed transport models for the same concept.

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

- Keep API implementation, OpenAPI, migrations, seeds, and API-specific tests under root `/api`; keep the browser application under root `/web`; and place a future application client only under root `/app`. Organize backend application code into explicit `/api/src/core/...` and `/api/src/modules/...` layers. Core packages own durable primitives and modules compose them into product capabilities.
- Tenancy, users, the field engine (`field_groups`, `fields`, `field_meta`), posts, taxonomy, assets, settings, and the package registry are core. Their repositories, services, handlers, validation, and types remain reusable and independently expandable.
- `assets` is the sole metadata authority for Site Media and Files. Durable object bytes live only below the configured `ASSET_STORAGE_ROOT`; database rows store the Site scope, required global uploader, opaque object key, validated media type, byte size, checksum, accessibility text, and lifecycle state. Do not place object bytes in PostgreSQL, require Platform administrators to hold lower-scope membership merely to preserve uploader provenance, duplicate asset metadata in post or module tables, or create a parallel upload registry. Site administration manages both images and downloadable files through `/admin/media`; consumers reference the canonical asset content URL.
- Roles are core capabilities; Profile and forms are modules; themes are presentation packages; translations are language packages. Role code belongs under `/api/src/core/roles`. Profile code belongs under `/api/src/modules/profile`, owns Member Types and Profile-specific administration and presentation, and composes the shared core field engine directly. Reusable field and feed primitives remain core capabilities that Profile and other modules may consume. A module may consume multiple core packages, but it must not redefine, wrap, fork, or privately duplicate a core contract.
- Product capabilities such as forms are code modules even when they share generic database primitives. Each module lives in its own clearly named package directory and owns its routes, service behavior, persistence adapter, validation, types, and tests.
- Every module exposes one small registration entry point. Registration wires the module into the host application; it does not contain the module's implementation logic.
- Split code by cohesive responsibility. Do not place an entire module, unrelated workflows, route handlers, persistence queries, validation, and transport types in one file.
- Prefer focused files with precise names such as `register`, `routes`, `service`, `repository`, `validation`, `types`, and corresponding tests. Create additional files when a responsibility becomes independently reviewable; do not split mechanically by line count.
- Modules, themes, and languages use the same package registration contract and the `packages` table for scoped lifecycle state. `packages.package_type` has exactly the values `module`, `theme`, and `language`; do not introduce parallel extension, plugin, theme, or translation registries. Database activation state does not duplicate code manifests or implementation metadata.
- `/admin` is the current-Site administration surface resolved from the request URL, with Dashboard, Posts, Pages, Media, Users, Customiser, Packages, Roles, and Settings. Its Users destination projects members of the current Network because there is no separate Site-membership authority. `/admin/network` is the current-Network administration surface, with Dashboard, Sites, Packages, Network-scoped Users, Roles, and Settings; it does not expose Networks or Database. `/admin/platform` is the Platform administration surface available only to a Platform administrator on the active root Site identified by `PLATFORM_URL`, with Dashboard, Networks, global Users, Packages, default Roles, Database, and Settings. Package lifecycle controls live only at `/admin/packages`, `/admin/network/packages`, and `/admin/platform/packages`; every scope uses the same Modules, Themes, and Languages work surface, bounded by each compiled manifest's supported scopes. Do not retain `modules` routes or mix scope authorities.
- The compiled core role registry is the sole authority for capability groups, capability keys, capability-specific action definitions, supported scopes, protected authority roles, and initial role defaults. Actions are contextual rather than one universal matrix: each capability declares only meaningful stable action keys (for example Posts may declare `read_own`, `read_others`, `read_private`, `create`, `edit_own`, `edit_others`, `delete_own`, `delete_others`, and `publish`). Modules may contribute namespaced groups, capabilities, and their actions only through package registration; they must not create a second permission registry or value store. PostgreSQL is the sole authority for visible mutable role definitions, immutable role keys, display names, parent relationships, default-role selection, scoped user assignments, and sparse explicit Platform, Network, or Site capability overrides. Effective policy resolves each declared action from compiled default through the stored role hierarchy and then Platform, Network, and Site overrides.
- The protected internal authority roles are `platform_admin`, `network_admin`, and `admin`, in descending cumulative authority order: Platform Admin can perform every Network Admin, Administrator, User, and Guest action; Network Admin can perform every Administrator, User, and Guest action within its Network; Administrator can perform every User and Guest action within its Site; and User inherits Guest policy. `platform_admin` and `network_admin` are authorization-only facts and must be absent from every role-management list, detail, edit contract, and UI. Their user-facing labels at their owning surfaces are Platform Admin and Network Admin. `admin` is visible only as Administrator and is immutable. `user` and `guest` are initial visible role definitions, not protected authorities: administrators may rename, edit, or delete them subject to assignment, dependency, default-role, and guest-policy integrity checks, and may add custom visible roles. A role key never changes when its display name changes. Deletion never cascades user assignments or dependent roles; it fails safely until those references are moved. The system must retain an explicit signed-in default role before deleting the current default. Guest remains unassignable to a User because guest sessions have no User record. Lower surfaces continue to project protected higher authority without disclosing it.
- A package manifest declares whether Platform, Network, and/or Site activation is allowed. Effective activation resolves from the nearest explicit permitted scope: Site, current Network, each ancestor Network, then Platform, with a safe disabled default. An enabled higher scope becomes the default below it, and a lower scope may explicitly enable or disable the package only when the manifest permits that lower scope. A scope that the manifest does not permit exposes no lifecycle action or stored override; the nearest permitted higher state governs there. Dependencies resolve through the same effective chain. Activation may atomically enable declared inactive dependencies after showing that consequence; deactivation is blocked while an effectively active package declares the target as a dependency. Optional cross-package integrations are not declared as hard dependencies and must degrade safely when the provider is inactive.
- Shared field-schema rendering and validation belongs in a reusable core package. The Profile and Form modules consume that package instead of copying field rules or maintaining parallel schema engines.

## Shared API and authentication

- The HTTP API is one versioned contract shared by the web application and future mobile clients. Do not duplicate business resources or rules by client. Browser-only transport endpoints are allowed only for the cross-domain session handoff defined below; do not create mobile-only duplicates or transport aliases.
- `sites.url` is the sole durable Site address. Store and expose one canonical absolute URL, including any explicit non-default port and normalized path prefix; derive origin, authority, hostname, and path only inside routing code and expression indexes. Do not restore a `network_url` or separate Site hostname, port, path, origin, or address column or transport field. Public DNS and globally routable IP URLs require HTTPS; localhost and non-global development IP URLs may use HTTP. Canonical aliases use `site_meta` keys under `url_alias.*`. Every Network has exactly one permanent primary root Site, created atomically with the Network; the root Site identity cannot be cleared, reassigned, or deleted, but its canonical `sites.url` may change. Changing that URL never changes the Network identity. A Network has no separate logo authority: its displayed icon is always derived from its primary root Site's Site Icon, and that same Site Icon is the Site favicon.
- The public reverse proxy redirects every browser HTTP request to the same host, path, and query over HTTPS with status `308` before Site resolution, API routing, or authentication. Localhost and non-global development addresses may remain directly reachable over HTTP because they do not enter through the public TLS terminator.
- Keep resources stateless at the HTTP layer, use bounded pagination and explicit validation, return consistent structured errors, and design retry-safe writes with clear idempotency semantics when a request can be repeated.
- Authentication has one user and session authority. Web clients use a Secure, HttpOnly, SameSite session cookie; mobile clients use the same opaque session token through the standard `Authorization: Bearer` header and secure device storage.
- `users.phone` is the canonical global phone identity and contact value for authentication and transport addressing. Do not duplicate it in `user_meta` or tenant profile fields; tenant-specific presentation and visibility rules may reference it without copying the value.
- A user may have multiple independently revocable `user_session` rows so browser and mobile sign-ins do not invalidate each other. Never store queryable session state in `user_meta`, issue tokens from parallel auth systems, or persist raw session tokens.
- `PLATFORM_URL` is the single Platform URL authority. It is required at API startup, has no code or database fallback, must be canonical and identify an active root-path Site, and is used for Platform landing and navigation. It is deployment configuration and is never editable through administration settings.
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
- Before browser UI testing, verify that the required local web, API, database, and proxy services are online and that the target URL responds successfully. Treat service-readiness failures separately from UI failures, and do not judge the rendered experience until its dependencies are healthy.
- For every browser inspection, navigation, interaction, screenshot, console or network diagnosis, and UI verification, first use the Codex `chrome:control-chrome` skill with the user's current Chrome profile. If Chrome is unavailable, use the `smart-office-browser` skill through the GAP controller on port 3002 and the exact station `Windows PC 190E`. Preserve the authenticated session, keep remote control enabled only while trusted agents need access, capture desktop and mobile evidence through the selected skill, and never substitute generic browser automation.
- Capture browser evidence for affected desktop and mobile states before declaring UI work complete.
- Confirm that every affected concept has one named authority and that no unresolved authority conflict remains.
- Treat warnings, migration drift, generated-contract drift, stale data-model documentation, and unexplained peer-dependency failures as unfinished work.
- Mark documentation as `target`, `implemented`, or `verified` based on evidence; never describe target behavior as complete.

## Commit and sync

- Every completed, gate-passing change is committed immediately and pushed to the GitHub remote. Verified work is never left uncommitted or out of sync.
- Commit only after the completion gate passes; commits are structured and follow the repository's message style.
- Secrets, local environment files, runtime artifacts, and anything listed under No junk are never committed.
