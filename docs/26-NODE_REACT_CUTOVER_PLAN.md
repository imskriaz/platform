# Node and React cutover implementation plan

Decision date: 2026-10-01. This plan turns the architecture audit in
[`25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md`](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md)
into an executable delivery sequence. It is a planning authority, not evidence
that the replacement has been implemented or that it is faster than the current
application.

## Outcome

Deliver one Node.js application that preserves the existing PostgreSQL, OpenAPI,
authorization, translation, design-system, task, and mobile-client authorities
while allowing independently packaged Plugins, Themes, and Languages to be
built, installed, activated, updated, disabled, and removed without editing Core
or rebuilding the host.

The planned browser stack is React with Vite and React Router Data Mode. React
is retained to preserve the ecosystem of editors and UI packages, while Next.js
is removed from the runtime/build boundary. The frontend choice remains subject
to the equal whole-product comparison required by the architecture audit; no
performance or reliability advantage is claimed until the comparison passes.

## Target stack and ownership

| Surface | Target | Authority and boundary |
|---|---|---|
| Runtime | Node.js/TypeScript, one process and one listener | `WEB_HOST:WEB_PORT`; no separate API port or proxy authority |
| HTTP | Fastify | OpenAPI operations, request context, validation, response semantics |
| Browser build | Vite | Host assets and independently built extension UI artifacts |
| Browser UI | React, React Router Data Mode, controlled SSR | Typed components, route loaders/actions, design-system primitives |
| Live transport | Socket.IO | Authorized notifications/presence; durable state remains HTTP/database-owned |
| Data | PostgreSQL with direct `pg` | SQL migrations, forced RLS, transactions, query plans |
| Background work | Existing PostgreSQL task queue and notification outbox | One queue/cron and one delivery ledger; no Redis or second queue |
| Extensions | Versioned ESM packages and generated SDK contracts | Plugin/Theme/Language registries and lifecycle ledgers |
| Templates | Shared bounded declarative engine plus typed React slots | Escaped data, named layouts/partials/slots, trusted registered helpers |

## Delivery rules

- Preserve OpenAPI operation IDs, status/error/body/cookie semantics, migration
  identities, tenant/RLS behavior, translation identity, and design-system
  authorities unless an accepted contract change explicitly replaces them.
- Keep Plugin, Theme, and Language ownership separate. Community behavior remains
  Plugin-owned; Core supplies reusable primitives only.
- Do not add an `old/` directory, compatibility aliases, dual reads/writes, or
  two production authorities. Preserve the current release with a Git tag and
  deployable rollback artifact while the cutover branch is developed.
- Complete each vertical slice, including recovery and cleanup behavior, before
  starting its test commands. Record evidence in the roadmap and project log.
- Treat executable Marketplace extensions as trusted unless a real process or
  sandbox boundary is implemented. Node permission flags are not a sandbox.

## Phase 0: baseline and control point

1. Tag the current release and create the cutover branch.
2. Reconcile active ownership and resolve the existing Profile typecheck blocker
   before using a full type or build gate as migration evidence.
3. Pin source/dependency versions, hardware/OS, database data, enabled
   extensions, concurrency, and browser conditions.
4. Capture cold and warm API, public, member, admin, editor, theme, and media
   measurements: p50/p95/p99, throughput, errors, CPU, RSS, event-loop delay,
   browser bytes/requests, build time, startup, and install-to-use time.
5. Capture live behavior: event latency, reconnect/resync, revoked sessions,
   slow consumers, duplicate events, queue saturation, restart, and drain.

The baseline is a comparison control point. It is not a promise that the current
implementation already meets the target gates.

## Resource budget and measurement

Resource use is part of correctness and is measured at idle, normal, peak, and
degraded workloads. A faster request that leaks memory, exhausts the database
pool, grows an unbounded queue, or makes the browser unusable does not pass.

Capture steady-state, p95/p99, maximum, and recovery values for:

| Resource | Required measurements and bounds |
|---|---|
| Node process | CPU user/system, RSS, V8 heap, external/native memory, GC pause, event-loop delay, active handles, worker count, startup, and graceful-drain time |
| HTTP/API | Concurrent requests, response/request bytes, allocations where available, open connections, timeout rate, pool wait, query count, rows, locks, spills, and temporary-file use |
| PostgreSQL | Pool occupancy, transaction duration, connection churn, WAL/storage growth, cache hit rate, slow queries, RLS plan shape, and queue/outbox retention |
| Browser | Compressed and uncompressed JS/CSS/HTML, chunk count, transfer requests, hydration/interaction time, long tasks, tab memory, active subscriptions, and duplicate fetches |
| Plugins and Themes | Artifact size, install/activation time, per-extension CPU/RSS, worker/IPC count, synchronous hook time, open handles, generated assets, and cleanup time |
| Live transport | Connection count, rooms, event rate, bandwidth, queued bytes, slow-consumer disconnects, reconnect storms, and resync cost |
| Storage and logs | Staged artifact bytes, temporary upload bytes, orphan cleanup, cache growth, task/outbox growth, log volume, and retention enforcement |

Run the same measurements with no extensions, the supported reference Plugin and
Theme, the expected enabled set, and a deliberately failing extension. Define
typed ceilings for request bodies, batches, queues, rooms, socket payloads,
workers, memory, retries, artifact size, staging space, and log retention.
Admission control must reject or shed work before those ceilings are exceeded;
cleanup must return resources after cancellation, timeout, disconnect, failed
activation, restart, and rollback. Measurements must not include secrets,
personal data, or unbounded diagnostic payloads.

The comparison report must show both absolute usage and the delta from the
Next.js baseline under the same workload. Accept the replacement only when no
material unexplained regression appears in latency, throughput, CPU, memory,
database pressure, browser memory/bytes, storage growth, bandwidth, or recovery
time. Resource limits and observed variance belong in the release runbook.

## Comparative HTTP measurement

Run `node tools/compare-runtime.mjs` against two pinned loopback HTTP origins.
Set `COMPARE_OLD_URL`, `COMPARE_NEW_URL`, `COMPARE_OLD_REVISION` and
`COMPARE_NEW_REVISION`; use `COMPARE_OLD_HOST`/`COMPARE_NEW_HOST` when the
canonical Site authority differs from the listener. `COMPARE_SCENARIOS` is a
JSON array of `{path, authenticated}` GET scenarios. Authenticated scenarios
require `COMPARE_IDENTITY` and `COMPARE_PASSWORD` supplied through the process
environment; credentials and session cookies stay in memory and logout is
required. Do not put credentials in command history or retained reports.

Defaults are 40 requests per scenario/target, three alternating rounds, four
concurrent requests, a five-second request timeout, a 60-second overall deadline
and a 2 MiB response bound. Configuration validates explicit upper limits.
Reports retain only numbered scenarios, response equivalence, bytes, errors and
p50/p95/p99 latency deltas. `COMPARE_EQUIVALENCE_SHA256` identifies the separately
reviewed product-equivalence record; without it the result is inconclusive.
An inconclusive CLI run exits 1. Equal sampled bodies do not establish product,
resource, security or recovery parity; those gates require their own evidence.

## Phase 1: contracts and extension SDK

Define and validate the versioned contracts before moving feature code:

- Plugin manifest: owner, version, dependencies, capabilities, routes, menus,
  blocks, settings, hooks, tasks, translations, migrations, health, and removal.
- Theme manifest: parent relationship, assets, layouts, partials, slots, design
  settings, block/pattern declarations, translations, and preview/publication
  boundaries.
- Language manifest and catalog identity, fallback, override, reset, and release
  validation.
- Event envelope, authorization scope, revision, replay/resynchronization, and
  idempotency rules.
- SDK error, cancellation, timeout, resource-limit, and lifecycle behavior.

Build one business Plugin and one complete Theme reference package. Validate
install, activate, use, update, disable, remove, migration, failure, and cleanup
before broadening the SDK.

## Phase 2: Fastify application shell

1. Implement the Fastify server on the existing listener.
2. Mount the existing OpenAPI router and shared request context without moving
   authorization into React or route declarations.
3. Preserve `/ready`, `/api/v1/info`, `/login`, cookies, headers, error bodies,
   tenant resolution, forced RLS, and graceful shutdown.
4. Serve static assets and the selected renderer from the same Node process.
5. Add bounded request, pool, worker, event-loop, and extension metrics with
   protected low-cardinality diagnostics.

The old Next adapter remains available only in the tagged rollback release. The
new branch has one runtime and one API authority.

## Phase 3: React/Vite host and SSR

1. Add the Vite host build and controlled React SSR entrypoint.
2. Add React Router Data Mode with typed loaders, actions, error boundaries,
   authorization checks, abort cleanup, and URL-addressable detail/section
   routes.
3. Reuse the semantic design system and shared primitives; do not introduce
   page-specific styling authorities.
4. Add lazy loading for heavy workspaces and editors.
5. Verify published authorized content, locale, metadata, hydration, preview,
   draft, and failure behavior in server-rendered output.

Migrate complete vertical slices in this order:

1. Health, login, tenancy, and capability checks
2. Public Theme rendering and content navigation
3. Admin shell, navigation, and settings
4. Profile and member journeys
5. Community, Forums, Messaging, Moderation, and Membership Plugin journeys
6. Marketplace installation, activation, update, rollback, and removal
7. Editors, customizer, preview, and publishing flows

Each slice includes API, database/RLS, generated client, UI, translations,
extension registration, operations, and recovery before verification begins.

## Phase 4: runtime extension loading

1. Build signed, versioned ESM server artifacts and independently built UI
   artifacts from the manifest contract.
2. Register routes, hooks, blocks, menus, translations, and lifecycle handlers
   from an immutable generation-pinned descriptor snapshot.
3. Load browser implementations through validated manifests and lazy modules;
   expose behavior through typed React slots and shared primitives.
4. Keep templates data-only and bounded. Authorization, data loading, mutation,
   routing, and translation stay in typed Core or Plugin code.
5. Preserve staging, quarantine, dependency planning, migration ledgers,
   rollback, health checks, and cleanup. Add crash isolation, deadlines, retry
   bounds, memory limits, and native-dependency rejection where applicable.

Installing a Plugin or Theme must not rebuild the host application or change an
already active generation until validation and activation succeed.

## Phase 5: real-time and recovery

1. Keep business reads and writes in OpenAPI operations.
2. Publish durable changes through the existing notification outbox and task
   authority; Socket.IO announces authorized changes and bounded ephemeral state.
3. Authenticate every connection and subscription, enforce tenant/capability
   scope, and revoke access immediately when credentials or permissions change.
4. Use one browser connection per application context, bounded rooms/queues,
   slow-consumer handling, backoff, listener cleanup, and connection shutdown.
5. On reconnect or missed events, reauthorize and resynchronize from the
   canonical HTTP revision. Never treat an in-memory socket event as durable
   business state.
6. Test duplicate commands, stale revisions, partial delivery, process restart,
   cross-worker fanout, and recovery after database/provider failure.

## Phase 6: reliability completion

Close the current known gaps before cutover:

- task lease renewal, handler deadlines, retry accounting, admission limits, and
  retention;
- atomic upload staging, orphan-file cleanup, and storage-full recovery;
- plugin worker heartbeat, restart/backoff, resource limits, and failure isolation;
- dependency failure, partial installation, incompatible release, and rollback;
- request cancellation, pool/batch/body limits, and shutdown drain;
- tenant/RLS, replay, expiry, concurrent mutation, and authorization coverage;
- translation fallback/override/reset and unpublished preview behavior.

## Phase 7: acceptance gates

Run checks only after the complete slice is implemented:

1. Focused unit, service, contract, and lifecycle tests.
2. Full workspace regression, lint, typecheck, production build, migration,
   OpenAPI, generated-client, and catalog drift checks.
3. Clean database reset/seed, forced-RLS checks, query plans, and constrained
   resource tests.
4. Authenticated Playwright at 1920×1080, 1440×900, 1024×768, and 390×844,
   including keyboard access, loading/empty/error/conflict states, console
   errors, failed requests, and overflow.
5. Load and soak tests for authenticated mixed reads/writes, enabled Plugins,
   editors, live fanout, slow clients, queues, restarts, and resource ceilings.
6. Fault tests for worker death, database/provider outage, partial install,
   incompatible release, stale client, queue-full, storage-full, timeout,
   reconnect, and restore.
7. Resource tests at idle, normal, peak, degraded, reconnect, upgrade, rollback,
   and recovery workloads, including process RSS/CPU, pool pressure, browser
   memory/bytes, extension overhead, queue/storage growth, and cleanup.

Accept only results with no material unexplained regression against the baseline
for latency, throughput, resource use, errors, or recovery. Report variance,
workload, skipped cases, and environment for every comparison.

## Phase 8: cutover and closure

1. Deploy the new release in an isolated environment and complete every gate.
2. Run the migration and restore drill from a clean backup.
3. Switch production to the new single listener and monitor readiness, errors,
   resource bounds, queue health, live recovery, and extension lifecycle.
4. Keep the previous Git-tagged release available for rollback. Do not introduce
   a permanent dual-runtime bridge.
5. Remove Next imports, packages, configuration, launch/build fingerprints, and
   obsolete CI/docs in one coherent cleanup after parity is accepted.
6. Update the roadmap, architecture audit, extension guides, release runbook,
   and `PROJECT_LOG.md`; commit and push each completed milestone.

## Completion record

The cutover is complete only when the new stack passes the full acceptance
matrix, all required checks are reproducible, no in-scope recovery case is
unowned, the old runtime is no longer a production authority, and the measured
comparison is documented. Documentation of this plan alone does not close any
runtime, performance, security, browser, or reliability gate.
