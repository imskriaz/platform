# AlumniCommons Repository Rules

These rules apply repository-wide.

## Evidence and coordination

- Read `PROJECT_LOG.md` first. Before editing, claim exact files or hunks; preserve unowned changes and avoid overlapping edits, builds, migrations, resets, or browser control. Record the final handoff before committing.
- Never guess a repository fact or claim work is implemented, passing, or verified without direct evidence. Inspect the authoritative source and distinguish observed behavior, inference, and target behavior.
- Authority order is: executable migrations for schema; OpenAPI for HTTP; compiled registries for declared capabilities; typed configuration for variable behavior; code and tests for implementation; status-marked docs for remaining intent. `PROJECT_LOG.md` coordinates only.
- If authorities conflict, stop and report both values and impact. Do not merge, duplicate, infer, or use last-write-wins.
- Keep secrets, personal data, credentials, raw logs, and transient output out of code, documentation, commits, and tool output.

## Engineering

- Make the smallest complete change. Prefer clear, focused functions and files, descriptive canonical names, direct control flow, existing patterns, and useful error propagation.
- Keep one source of truth for every fact, contract, rule, and capability. Remove duplication, synonyms, wrappers, dead code, unused dependencies, placeholders, TODO-only paths, and replaced artifacts.
- Build generic, reusable Core or Plugin behavior. Never add tenant-, Network-, Site-, user-, route-, or instance-specific production branches or hidden hard-coded exceptions.
- Keep configurable behavior in a declared typed authority with a safe default; never infer it from names, domains, identifiers, or incidental state. Security and integrity invariants stay in code.
- Separate routes, validation, services, repositories, types, registration, and tests by responsibility; do not split mechanically or introduce speculative abstractions.
- Model success, malformed input, authorization, tenancy, replay, expiry, partial failure, concurrency, dependency failure, and recovery. Bound timeouts, retries, pools, queues, batches, bodies, and result sets; make repeatable writes retry-safe.
- Comment only to explain intent or non-obvious risk. Add focused tests for behavior changes and keep formatting, lint, types, generated sources, and contracts clean.

## Architecture and extensions

- Keep API implementation, OpenAPI, migrations, seeds, and API tests in `/api`; browser code in `/web`; future app code in `/app`; shared contracts in `/core`; implementations in `/plugins`, `/themes`, `/languages`, and `/marketplace`.
- Core owns durable primitives. Plugins compose Core without wrapping, forking, or privately duplicating Core contracts. Each Plugin has one small registration entry point and focused implementation files.
- Preserve the WordPress developer model: stable public APIs, actions, and filters; Plugins and Themes extend Core without editing it. Prefer familiar WordPress concepts over new extension systems.
- Plugins, Themes, and Languages have separate compiled registries, lifecycle tables, manifests, dependencies, routes, and admin surfaces. Never combine them behind a generic type or lifecycle authority.
- Use clean cutovers during development. Do not retain legacy aliases, bridges, dual reads/writes, deprecated routes, fallback environment variables, or compatibility wrappers unless the user explicitly requires one. Update every producer, consumer, migration, contract, generated file, test, doc, and configuration in the same cutover.

## Canonical data authorities

- `field_groups`, `fields`, and `field_meta` are the only structured-schema definition authority and shared renderer/validator input. Root groups identify contexts; descendants organize sections. Queryable facts remain typed columns, not metadata.
- Store user-owned field values only in `user_data` and non-profile submissions only in `form_data`; never mirror or dual-write answers.
- `otp` is the only one-time challenge authority. Purpose, channel, recipient, scope, expiry, attempts, and consumption are typed facts.
- `notifications`/`notification_meta` and `channels`/`channel_meta` are the only notification and transport authorities. Lifecycle and queryable routing facts stay typed; metadata is for opaque extensions only.
- `assets` is the only Media/Files metadata authority; bytes live under `ASSET_STORAGE_ROOT`. Store uploader provenance, object key, validated type, size, checksum, accessibility text, scope, and lifecycle once.
- Compiled roles define capability/action keys, scopes, protected authorities, and defaults. PostgreSQL owns mutable visible roles, stable keys, hierarchy, assignments, defaults, and sparse scoped overrides. Do not create another permission registry.
- A new feature table or authority requires proof that existing primitives cannot preserve integrity, tenancy, query performance, or lifecycle semantics, plus explicit user approval.

## Database and performance

- Executable PostgreSQL migrations are the only schema authority. Use typed relational columns for facts used in filtering, joins, sorting, authorization, uniqueness, reporting, retention, or indexing; JSON is only for opaque whole-value payloads.
- Enforce constraints, forced RLS, fail-closed tenant context, and transaction semantics. Client-supplied scope, role, Site, Network, or user identifiers are never authorization evidence.
- Design queries from real access patterns: select required columns, use bounded deterministic pagination, eliminate N+1 work, and add only proven constraints and indexes.
- Verify critical paths with `EXPLAIN (ANALYZE, BUFFERS)`. Unexplained scans, bad estimates, spills, lock waits, excessive round trips, or regressions are unfinished.
- Keep the schema free of duplicate facts, abandoned objects, placeholder structures, and untested projections. A derived projection must name its authority and have a tested rebuild path.

## Tenancy, API, and authentication

- `sites.url` is the only durable Site address; aliases use `site_meta` `url_alias.*`. `PLATFORM_URL` is required deployment configuration and must identify the active primary root Site.
- OpenAPI is the single versioned web/mobile HTTP contract. Consume generated types directly; keep transport stateless, validation explicit, pagination bounded, writes retry-safe, and errors structured.
- Browser and mobile authentication share `user_session`: Secure HttpOnly SameSite cookies for web and the same opaque token as Bearer for mobile. Persist hashes only and support independent revocation.
- Cross-domain browser continuity uses the target/source `/login` flow and a target-bound, single-use, hashed, PKCE-style `otp` challenge expiring within 60 seconds. Never place sessions in URLs or accept arbitrary redirects.
- Unauthorized browser requests to `/admin` return the ordinary Site 404; APIs retain structured `401`/`403`. General UI errors use safe plain language; technical diagnostics stay in protected logs.
- Public HTTP is redirected to the same HTTPS host, path, and query with `308` before routing. Localhost and non-global development addresses may use HTTP.

## Scope and lifecycle

- `/admin`, `/admin/network`, and `/admin/platform` are Site, current-Network, and Platform surfaces. Show only resources and lifecycle actions owned by that scope; Platform administration is available only on the `PLATFORM_URL` root Site.
- Effective Plugin, Theme, or Language activation resolves independently from the nearest manifest-permitted Site, Network ancestor, then Platform state, defaulting disabled. Lower overrides exist only where permitted; activation may atomically enable dependencies and deactivation must block active dependents.
- Protected authority roles are `platform_admin`, `network_admin`, and immutable visible `admin`, in descending cumulative scope. Never expose higher authority on lower role-management surfaces. `user` and `guest` are mutable visible definitions subject to assignment, dependency, default, and guest-integrity checks; guest is never assigned to a User.

## UI

- For every UI task, use `.agents/skills/design-system-tools/SKILL.md` and `docs/15-UI_EXPERIENCE_RULESET.md`. Use semantic tokens and shared primitives; keep component layers primitive → composed UI → feature view.
- Ship a compact, calm, role-aware, accessible, responsive experience with clear hierarchy, one primary action, safe inferred defaults, progressive disclosure, plain language, and no unnecessary space or controls.
- Use focused modals for compact operations and pages for complex work. Preserve active context and material consequences; cover loading, active, empty, permission, conflict/stale, error, success, and applicable degraded states.
- Browser rendering is the acceptance authority. Verify affected desktop and mobile flows, accessibility, overflow, console, and network state only after dependencies are healthy. Use `chrome:control-chrome`; if unavailable use `smart-office-browser` on port 3002 and station `Windows PC 190E`, never generic browser automation.

## Delivery

- Use sub-agents only for independent, non-overlapping tasks with explicit ownership; the primary agent owns reconciliation and final verification. Never delegate clarification, destructive decisions, secrets, repository-rule interpretation, or final browser acceptance.
- Verify affected surfaces in proportion to risk: format, lint, type-check, tests, build, smoke, migration/OpenAPI drift, clean database behavior, query plans, browser evidence, and the 1–2 GiB runtime envelope where relevant.
- Warnings, drift, stale docs, unexplained dependency failures, missing states, or unresolved authority conflicts mean unfinished work.
- Commit and push each complete, verified change immediately. Never commit secrets, local environment files, runtime artifacts, or unrelated worktree changes.
