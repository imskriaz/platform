# Remaining work

## Priority 1: module isolation

Develop and accept one owning module at a time. Keep the complete builder goal
open while using this delivery order; an accepted module does not accept the
other modules. Current tasks, ownership and recovery are tracked in `pending_log.md`;
compact completed results and observations belong in `PROJECT_LOG.md`.

1. Name the module, complete user journey, exact file ownership, public contracts,
   dependencies and acceptance gates before editing. Use the existing
   [Core/Plugin/Theme boundaries](27-CORE_AND_SHARED_PACKAGES.md).
2. Keep business behavior inside its owning module. Consume public package entries
   and registered contributions; shared primitives must not import sibling
   business modules or eagerly load unrelated authoring/extension registries.
   Reuse existing packages rather than creating a package or service per screen.
3. Treat a shared contract change as an explicit dependency slice. List every
   producer and consumer, update them together, and run their contract and journey
   checks. Preserve tenant isolation, independent extension lifecycles and the
   public WordPress-style APIs; never add a second authority to hide coupling.
4. Finish the module's UI, UX, layout, persistence and recovery before tests.
   Run focused module/consumer checks, then the required root/full workspace and
   release gates. Independent modules may run in parallel with separate ownership;
   shared fixtures and final acceptance stay serialized.
5. Record implemented, verified and remaining work separately, with exact source
   and evidence. Close a coherent verified milestone before starting the next
   module. Shared changes still require dependent regression checks; isolation
   does not establish that other modules cannot regress.

## Node architecture decision

Planned target: Node.js/TypeScript, one Fastify listener, React/Vite with React
Router Data Mode, independently packaged extensions, Socket.IO, and the existing
PostgreSQL/direct `pg`, forced RLS, OpenAPI, task/outbox, design-system, and
declarative-template authorities. React keeps the editor/UI ecosystem while
removing the Next.js build/runtime boundary.

Status: replacement implementation is active on `feat/node-react-cutover`, with
the original runtime retained at `cutover-next-baseline-20261001`. The cutover is
unaccepted and comparative parity is unmeasured. Before accepting removal of
Next.js from the release, run the equal complete-journey comparison
against Vue and Svelte for Plugin, Theme, editor, SSR, live recovery, and resource
usage. Use the [architecture audit](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md) for
evidence and alternatives, and the [cutover plan](26-NODE_REACT_CUTOVER_PLAN.md)
for the ordered implementation and acceptance gates. Existing product and
developer-onboarding work remains independent.

## Developer onboarding priority

The immediate audience is developers installing and extending the platform.
The evidence, gaps, dependency order, and conditional effort estimates are in
[the project readiness audit](24-PROJECT_READINESS_AUDIT.md). Deliver a reproducible
local installation and the currently supported Plugin/Theme/Language workflows
before advertising a complete general-purpose SDK or community product.

1. Repair fresh-shell environment loading, disposable PostgreSQL provisioning,
   least-privilege roles, initial Site/admin setup, local authentication, and
   actionable diagnostics. Installation and retries must not require resetting
   an existing database.
2. Restore trustworthy verification: reconcile the owned Profile type failure,
   include all intended test files and workspace suites, correct token drift
   checks, gate extension releases, and wait for readiness before runtime smoke.
3. Make scaffolding/packaging failure-safe and demonstrate one supported Plugin,
   Theme, and Language through validation, install, activation, use, upgrade,
   failure/recovery, deactivation, and documented cleanup boundaries.
4. Measure a fresh developer walkthrough on Windows and Linux, including
   authenticated Playwright acceptance. Publish measured setup time only after
   that gate passes. Broader extension capabilities and community modules follow
   the separate milestones in the audit and the community ownership document.

## AdonisJS developer experience adoption

The [adoption execution plan](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md)
applies the audit's selective-adoption decision to developer speed: reconcile
existing remediation and measure baseline workflows, improve generators, derive
validation from OpenAPI, standardize context/errors/config/diagnostics, consolidate
lifecycle/test fixtures, then measure complete matched feature journeys. First
pilot: all five AdminTerms operations and their existing editors, paired with a
supported Plugin lifecycle. Implementation, latest build and live database/browser
pilot gates pass; exact implementation is published through `2c474fdb`.
Twelve user-delegated Codex walkthroughs and their exact-output live journeys
pass. Measured gains miss the original 30% aspiration. Development is Codex-only;
the user authorized continued measured improvements to agent authoring and
repeat verification, without a human stopwatch gate. See the owning plan for
results. The accepted repeat API typechecking slice improves matched edited
checks from 8.19s to 3.73s (54.4%) with unchanged full gates; cold checks
and the original authoring results are separate. The explicitly requested ORM
slice adds Drizzle typed Terms mutations through the existing transaction client;
its scoped acceptance is recorded in the owning plan. Standalone
packages and borrowed code require demonstrated replacement value and provenance;
current API, tenancy, extension, queue and UI authorities remain owning contracts.
The separate audit document and its outstanding release gates retain their owner;
publishing this plan does not establish production-release acceptance.

## Complete-feature acceptance workflow

This is the delivery workflow authority paired with `AGENTS.md`. For every module
or feature, first record the assigned task and its short acceptance record in
`pending_log.md`, including when continuing it from another session or chat:

| Record | Required content |
|---|---|
| Outcome and boundary | The developer/user can finish a named journey; define roles, scopes, dependencies, owner, and explicit exclusions. Bound the slice without presenting an unfinished larger feature as complete. |
| Authority and impact | Identify canonical migrations, OpenAPI/generated clients, registries, typed configuration, shared primitives, translations, operations, and affected consumers. Resolve shared causes once. |
| State/recovery matrix | Normal, offline, stale, missing, partial, reconnect, retry, duplicate/concurrent, queue-full, storage-full, reboot, timeout, and dependency-failure cases; specify observable result, data safety, recovery, cleanup, and a reason for each not-applicable case. Include malformed input, denied access, tenancy isolation, expiry, and cancellation. |
| Implementation audit | Finish the entire agreed slice and its applicable state handling before starting test commands. No placeholders, abandoned paths, unowned cleanup, or silently deferred in-scope dependencies. |
| Evidence | Focused checks first, then root plus full workspace regression, required lint/types/build/drift, database/RLS/query-plan, security/resource/recovery, and rendered Playwright gates. State tested revision/environment and distinguish passed, failed, skipped, and not run. Repair failures and rerun affected gates; tests verify the audited design rather than repeatedly discover foreseeable missing behavior. |
| Closure | No known in-scope gaps or required skipped checks; remove the completed pending entry, record only compact results/observations in `PROJECT_LOG.md`, and commit/push the coherent change. Other unfinished tasks remain only in `pending_log.md`, with an owner and exact recovery action. |

For rendered journeys use the repository's four viewport sizes and role/state,
keyboard, overflow, console, and request checks. For non-rendered changes record
why browser acceptance is not applicable. Do not use a partial test pass, an
API-only implementation, or artifact creation as evidence of a whole feature.
Completion is against the agreed acceptance record; it reduces avoidable rework
and does not guarantee perfection or remove the need to handle new requirements.

## Existing platform foundations and remaining work

The Node monolith has one PostgreSQL-backed orchestration queue for background
tasks (`background_tasks`). It provides bounded JSON payloads, tenant scope/RLS,
idempotent enqueue keys, leases with `FOR UPDATE SKIP LOCKED`, priority ordering,
bounded attempts and exponential retry, terminal failures, attempt history, worker
heartbeats, and graceful shutdown. Typed handlers and interval schedules are the
only task/cron authorities. The notification outbox remains the delivery ledger;
its handler is scheduled by this queue alongside membership expiry and extension
update checks. Do not add a second queue, cron service, Redis dependency, ORM
migration, or framework runtime for work covered by this authority.

Implemented in this cutover:

- bounded in-memory API request metrics keyed by operation and status class;
- a loopback-only mixed read-route performance gate (`pnpm test:performance`);
- a shared outbound HTTP boundary with deadlines, idempotent-only retries,
  circuit breaking, and a fail-fast bulkhead.
- the central task queue with typed handler registration, durable leases, retry
  history, and interval cron scheduling for server work.

Core management contract:

- Settings: each core owns typed, bounded configuration (queue limits, retry
  policy, schedule intervals, and provider deadlines); no route-specific knobs.
- Logs: task attempt history records task type, outcome, safe error code, duration,
  and timestamps. Payloads, credentials, tenant secrets, and response bodies are
  never logged.
- Management: operators inspect queue snapshots (pending/running/failed/recent
  completions), retry or replay through idempotent enqueue keys, and use graceful
  shutdown/heartbeat status. Authorization and tenant visibility are enforced by
  the same forced-RLS context as the core that owns the task.

Next measurable improvements:

- expose protected, low-cardinality request, pool, worker, and event-loop metrics;
- add request cancellation and admission control across the monolith;
- add revision-aware tenant/public caching and safe conditional GETs;
- stream asset uploads/downloads and add range support;
- broaden query-plan, fault-injection, soak, and shutdown-under-load gates.

Every improvement must preserve OpenAPI as the HTTP authority, SQL migrations as
the schema authority, direct `pg` transactions with forced RLS, the shared semantic
Site Design System, and the existing notification outbox/worker. A feature is not
complete until its correctness, tenancy/security, latency, resource, and recovery
tests pass.

Remaining product work:

The [Core, Forms and community delivery plan](35-COMMUNITY_PARITY_DELIVERY_PLAN.md)
orders the requested BuddyBoss community feature scope, including Profiles,
Groups and Social Activity, with source-backed coverage and complete acceptance
gates. Forums are explicitly excluded from that scoped delivery; the broader
community inventory below retains them for independent future work. Publishing
the plan does not accept an implementation or close existing release gates.

- Verify schema/RLS/constraints/query plans, OpenAPI parity, clean install/restore,
  provider delivery, scaling, and pending authenticated browser flows.
- Deliver the community Plugins in the dependency order defined by
  `docs/23-COMMUNITY_PLATFORM.md`: Profile, Moderation, Community, Forums, then
  Messaging. The Profile-owned member directory foundation is complete;
  connections ship with Profile and Memberships remains independent.
- Finish the browser journey for Profile self-owned typed-value editing and
  privacy export/erasure. API/client support and social-connection code exist;
  end-to-end acceptance remains separate from source presence. Coordinate this
  work with the active Profile owner. Continue with global member/community
  search, notification preferences, cross-owner privacy export/erasure, client
  push registration/delivery acceptance, and operator health surfaces; reuse the
  existing push transport and shared notification authorities.
- Build the mobile application only after those browser/API slices are accepted.
  Mobile consumes the same OpenAPI-generated client and does not own backend
  behavior or a parallel API.

Implemented behavior belongs in executable sources. New domains or authorities require approval.
