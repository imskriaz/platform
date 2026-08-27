# Repository Rules

## Work safely

- Read `PROJECT_LOG.md`; claim exact files/hunks before editing. Preserve unrelated work and do not overlap active edits, builds, migrations, resets, or browser control.
- Never guess or overstate. Verify repository facts directly and label inference or target behavior. Authority order: migrations (schema), OpenAPI (HTTP), compiled registries (capabilities), typed configuration, then code/tests. The log coordinates only.
- If authorities conflict, stop and report both values and impact. Never merge or duplicate them. Keep secrets, personal data, credentials, and raw logs out of files, commits, and output.

## Code and architecture

- Make the smallest complete change. Prefer clear names, direct flow, cohesive files/functions, existing utilities, useful errors, and focused tests. Remove duplication, dead code, obsolete artifacts, unused dependencies, placeholders, and speculative abstractions.
- Give every fact, contract, configuration, and capability one authority and one canonical name. Build reusable Core/Plugin behavior; never add tenant-, Network-, Site-, user-, route-, or instance-specific production exceptions. Variable behavior requires typed configuration with a safe default.
- Keep routes, validation, services, repositories, types, registration, and tests separated by responsibility. Model malformed input, authorization, tenancy, replay, expiry, partial failure, concurrency, dependency failure, and recovery. Bound timeouts, retries, pools, queues, batches, bodies, and pages; make repeated writes safe.
- The web/API runtime is one Node monolith on `WEB_HOST:WEB_PORT` (default `127.0.0.1:3000`); never use a separate API port or stale `API_INTERNAL_URL`/`API_UPSTREAM`. Readiness must probe `/ready`, `/api/v1/info`, and `/login` through that listener.
- Preserve stable WordPress-style public APIs, actions, and filters. Plugins/Themes extend Core without editing or duplicating it. Plugins, Themes, and Languages remain separate registries and lifecycle authorities.
- Keep API/database work in `/api`, browser code in `/web`, shared contracts in `/core`, and implementations in `/plugins`, `/themes`, `/languages`, and `/marketplace`.
- Use clean cutovers. No legacy aliases, bridges, dual reads/writes, deprecated routes, fallback variables, or compatibility wrappers unless explicitly requested. Update all producers, consumers, migrations, contracts, generated files, tests, docs, and configuration together.

## Data, API, and security

- PostgreSQL migrations are the only schema authority; OpenAPI is the only web/mobile HTTP authority. Consume generated types directly.
- Store each business fact once. Use typed relational columns for queryable, sortable, constrained, authorized, reported, or retained facts; JSON/meta only for opaque extensions. Reuse existing primitives before proposing a new table or authority; new authorities require proof and user approval.
- Enforce constraints, forced RLS, fail-closed tenant context, and transactions. Client-provided identity, role, or scope is never authorization evidence. Persist no raw session/challenge secrets; expose safe user errors and protected technical diagnostics.
- Design queries from access patterns: select required columns, avoid N+1 work, use deterministic bounded pagination, and add only proven indexes. Verify critical paths with `EXPLAIN (ANALYZE, BUFFERS)`; unexplained scans, spills, lock waits, bad estimates, or excess round trips are unfinished.

## UI

- For UI work, follow `docs/15-UI_EXPERIENCE_RULESET.md`. The project's own semantic design system and shared primitives are the only styling authority: do not hardcode raw colors, fonts, sizes, spacing, radii, shadows, or customer-specific presentation in feature UI. Customer-controlled appearance must enter through the typed Site Design System and its semantic mappings.
- Keep customer-facing language brief, familiar, and outcome-focused. Do not expose implementation terms such as tokens, schemas, inheritance resolution, or internal scope names; reveal genuinely useful advanced detail only on demand.
- Customiser settings should use a compact collapsible stack with one section open at a time, while keeping the live preview visible on desktop and a single scrollable panel on smaller screens.
- Customiser previews should allow opening any supported Site URL and selecting visible elements for contextual editing, while preserving one typed Site Design System authority and existing route/content contracts.
- Ship compact, calm, role-aware, accessible, responsive flows with clear hierarchy, one primary action, safe defaults, progressive disclosure, plain language, material consequences, and complete loading/active/empty/permission/conflict/error/success states.
- Playwright browser rendering is the UI acceptance authority. After dependencies are healthy, every affected UI flow must be verified with the bundled Playwright CLI: use a headed browser when visual judgment matters, take a fresh snapshot before interaction and after material page changes, and cover desktop/mobile layout, keyboard and accessibility behavior, overflow, console errors, and failed network requests. Unit tests and static inspection do not replace this check. Keep temporary evidence only under `output/playwright/` and never commit it; if Playwright cannot launch or authenticate, report browser acceptance as blocked instead of substituting another browser-control tool.

## Delivery

- Sub-agents require independent non-overlapping ownership; the primary agent retains reconciliation, rule interpretation, destructive decisions, secrets, and final browser acceptance.
- Verify in proportion to risk: format, lint, types, tests, build, smoke, migration/OpenAPI drift, clean database behavior, query plans, browser evidence, and the 1–2 GiB runtime envelope where relevant. Warnings, drift, missing states, dependency failures, or authority conflicts mean unfinished work.
- Update the log, then commit and push each complete change. Never commit secrets, local environment files, runtime/build artifacts, or unrelated work.
