# Repository engineering rules

[AGENTS.md](../AGENTS.md) owns task intake, file claims, task-log cleanup and
milestone publication. Use the [documentation index](00-DOCUMENTATION_INDEX.md)
to find the single authority for each contract.

## Coordination and safety

- Preserve unrelated changes, protected data and other agents' claims; serialize
  shared fixtures, migrations, artifacts and browser operations. Root owns final
  reconciliation and acceptance evidence.
- Verify facts in the authority order defined by AGENTS; report conflicting
  authorities and their impact before proceeding. Logs coordinate work, not facts.
- Keep docs to current decisions, constraints, gaps, recovery and concise evidence
  needed to assess acceptance. Remove completed narratives, transcripts, raw logs,
  stale machine state and repeated rules; detailed history belongs in Git.
- Record durable user preferences in their owning guide; keep session details out
  of permanent rules. Protect secrets, personal data and credentials in files,
  commits, diagnostics and tool output. Prefer the smallest complete change.

## Architecture and ownership

- One authority/canonical name per fact or capability. Use reusable behavior and
  typed bounded configuration/defaults; no tenant, Site, Network, user or route
  exceptions. Do not hardcode variable behavior/presentation in code or fixtures.
- Keep routes, validation, services, repositories, types, registration and tests
  separate. Placement: `api` owns API/database, `web` browser, `core` shared
  contracts, and extension roots their implementations. Follow
  [Core boundaries](27-CORE_AND_SHARED_PACKAGES.md).
- Retain the Node monolith and one `WEB_HOST:WEB_PORT` listener (default
  `127.0.0.1:3000`), with `/ready`, `/api/v1/info`, `/login` probes. No separate
  API port or obsolete `API_INTERNAL_URL`/`API_UPSTREAM` configuration.
- Preserve public WordPress-style APIs/actions/filters and independent Plugin,
  Theme and Language registries/lifecycles. Extensions use public contribution
  contracts without routine Core edits or host rebuilds. A framework choice does
  not establish parity, trust or reliability; see the [architecture audit](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md).
- Evaluate stacks against complete product requirements and reproducible evidence.
  Separate capability evidence, inference and measured comparisons; reuse or
  migration cost alone does not prove better flexibility/performance/reliability.
  Unmeasured decisions remain provisional; current contracts remain authoritative.
- Community records, routes, policy and UI stay Plugin-owned: Profile owns fields,
  privacy, directory/connections; Community owns groups/activity; Forums, Messaging,
  Moderation and Memberships remain separate. Mobile is a later client of the
  same OpenAPI, without a second backend. Follow [community ownership](23-COMMUNITY_PLATFORM.md).
- Clean cutovers only: no legacy aliases, wrappers, bridges, dual reads/writes,
  fallback configuration or parallel old/new behavior. Any compatibility exception
  needs explicit user approval, owner, expiry and removal criteria; update all
  producers, consumers, contracts, migrations, configuration and docs together.

### Declarative templates and translations

- Use the shared Core Blade-like engine: escaped variables, bounded iteration/
  conditions, named layouts/partials, explicit React slots and pure helpers
  registered by trusted code. Compile/cache at registration/build; freeze helper
  registration, bound inputs/results and validate referenced assets/slots.
- Template text cannot evaluate JavaScript, resolve arbitrary functions or emit
  executable attributes. Typed Core/extension components own auth, routing, data,
  translation and mutations; templates cannot become another content authority.
- All authored/user-facing data uses one typed translation identity and language
  switch → fallback → override → reset. Missing translations are explicit read-only
  primary-language fallbacks until saved; never silently copy or detach values.
  Preserve owning revision, validation, auth, RLS and publish rules.
- Core/Plugin/Theme strings use declared catalogs; manifests, build and Marketplace
  reject missing/stale entries. Runtime catalogs are data-only. Settings, labels,
  descriptions, navigation and block content follow the same workflow; internal
  keys/capability IDs remain canonical. See [Languages](21-LANGUAGE_DEVELOPMENT.md).

## Data, API, and security

- Migrations own schema; OpenAPI owns HTTP and generated client types. Store each
  business fact once: relational columns for queried/constrained/authorized/
  reported/retained facts, JSON/meta for opaque extensions. New authorities need
  evidence and user approval.
- Enforce constraints, forced RLS, trusted tenant/current requester context,
  transactions and replay safety. Client identity/role/scope is never auth proof.
  Persist no raw session/challenge secrets; separate safe user errors from
  protected technical diagnostics.
- Bound input bodies, pages, batches, queues, pools, attempts, timeouts, retries
  and lifetimes; validate at trust boundaries, including extension output. Model
  malformed input, denial, expiry, concurrency and partial/dependency failure.
- Select required columns, avoid N+1, paginate deterministically and add only
  proven indexes. Inspect critical `EXPLAIN (ANALYZE, BUFFERS)` plans; unexplained
  scans, spills, lock waits, estimate errors or round trips remain unfinished.
- Treat resources as correctness: measure cold/warm navigation, lazy-load heavy
  workspaces, bound polling/request life, avoid duplicate subscriptions/fetches and
  release temporary resources. Local tooling may use available CPU/RAM safely;
  stateful work stays serialized.

## UI and design

- Follow [UI rules](15-UI_EXPERIENCE_RULESET.md). Shared semantic primitives and the
  typed Site Design System own colors, fonts, spacing, geometry, radii, shadows
  and appearance modes. Fix shared causes; no page/customer styling exceptions.
- Use one responsive canvas/gutter authority for header/navigation/content/preview/
  footer; no arbitrary structural widths except named readability variants.
  Equivalent elements retain parity across roles/routes/states and appearance.
- Keep layouts compact: grouped controls, aligned rows, clear hierarchy, one
  primary action, progressive disclosure, minimal repeated labels/rows/whitespace,
  44px touch targets, keyboard access, wrapping and readable consequences.
- Give durable objects stable detail URLs and meaningful sections URL state.
  Personal features use canonical `Me`; related tool families use compact section
  navigation rather than crowded top-level tabs. Show complete loading, empty,
  permission, validation, conflict, error and success states.
- Customiser uses one-open-at-a-time settings, desktop live preview and one mobile
  scroll surface; supported Site URLs/elements target canonical settings/content.
  Theme authoring emits only validated Theme assets/choices, registered block trees
  or typed responsive settings. No arbitrary CSS/HTML/JS or duplicate content/
  routing/auth authority; content edits hand off and preview never publishes.
- Use `node tools/platform.mjs dev` for UI work. No competing production listener,
  hand-built `web/dist` or `.web-production-*`; production start is explicit and
  the launcher owns generated-bundle cleanup.
- Playwright is rendered acceptance: committed `.playwright/cli.config.json`, one
  reused authenticated context, before/after snapshots at 1920×1080, 1440×900,
  1024×768 and 390×844. Inspect every changed tab/dialog/new window, save/reload,
  keyboard/touch, overflow, console and requests. Source assertions do not replace
  rendering; failed launch/auth leaves browser acceptance blocked, without another
  browser-controller substitute. Evidence is ignored under `output/playwright/`;
  auth only under its `.auth/`, removed afterward.

## Delivery

- Follow [module isolation and acceptance](09-ROADMAP.md). Define bounded outcome,
  files/owners, roles/scopes, dependencies, exclusions, consumers and acceptance
  matrix before editing. Prefer complete batches; smaller slices need a concrete
  regression, ownership or data-protection reason. Delegate independent files;
  root reconciles once before combined acceptance.
- Audit and implement the whole slice before test commands: normal, offline,
  stale, missing, partial, reconnect, retry, duplicate/concurrent, queue-full,
  storage-full, reboot, timeout, cancellation, dependency failure, malformed input,
  auth/tenant isolation, expiry and cleanup. Explain not-applicable cases.
- Include schema/RLS, generated contracts, services, UI, translations, extension
  lifecycle, operations and recovery. Visible controls must validate, save, reload
  and perform their effect; mocks, scaffolds or API-only journeys cannot close
  requested end-to-end scope. Do not bypass translations or weaken tests.
- After implementation run focused checks, then root/full regression and applicable
  types, lint, isolated build, migration/OpenAPI drift, database/query-plan,
  security, resource and rendered gates. Freeze source during browser acceptance;
  serialize shared fixtures. Fix failures and rerun affected gates on the final tree.
- Report implemented, verified and remaining separately with revision/environment,
  commands/waits, failures, skips and cache/dependency reuse. Keep requested scope
  open while a required gate fails or is skipped; historical passes are scoped.
  Exhaust authorized safe recovery before declaring a dependency blocked.
- Optimize measured Codex workflows; human stopwatch runs are optional. Use only
  free/open-source reproducible required tooling; proprietary/machine-local aids
  cannot become required without approval and a portable fallback. Prevent
  avoidable rework without promising zero defects or freezing future requirements.
- Clean task logs, then commit/push only the verified coherent milestone. Keep
  secrets, local environment files, runtime/build artifacts and unrelated work out.
