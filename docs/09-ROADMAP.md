# Remaining work

[Pending](../pending_log.md) is the sole current assignment/ownership record.
This roadmap owns delivery order and acceptance; completed evidence belongs in
[PROJECT_LOG](../PROJECT_LOG.md), with detailed history in Git.

## Priority 1: module isolation

1. Define one owning module's complete journey, roles, exact files, public
   contracts, dependencies, exclusions and acceptance before editing. Follow
   [Core/Plugin/Theme boundaries](27-CORE_AND_SHARED_PACKAGES.md).
2. Keep business behavior module-owned; consume public entries/contributions.
   Shared primitives must not import sibling business modules or eagerly load
   unrelated registries. Extend existing packages before creating another.
3. For a shared dependency, list every producer/consumer and change them together.
   Preserve forced RLS, tenant isolation, independent extension lifecycles and
   public WordPress-style APIs; verify dependent journeys together.
4. Finish UI, layout, persistence and applicable recovery before tests. Use the
   acceptance workflow below. Parallel work requires separate ownership;
   shared fixtures, database/browser operations and final acceptance serialize.
5. Accept and publish a coherent module milestone, then continue the next.
   An accepted module does not close the complete builder or other module goals.

## Node architecture decision

Target: Node.js/TypeScript, one Fastify listener, React/Vite/React Router Data
Mode, independently packaged extensions, Socket.IO and existing PostgreSQL/`pg`,
forced RLS, OpenAPI, tasks/outbox, design-system and declarative-template contracts.
The replacement is active but cutover acceptance and comparative parity remain
separate gates. Preserve the baseline for the equal complete-journey Vue/Svelte
comparison covering Plugins, Themes, editor, SSR, live recovery and resources.
Use the [architecture audit](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md) and
[cutover plan](26-NODE_REACT_CUTOVER_PLAN.md) for evidence and release gates.

## Developer onboarding priority

Deliver reproducible local installation and supported Plugin/Theme/Language
workflows before advertising a complete SDK/community product. The
[readiness audit](24-PROJECT_READINESS_AUDIT.md) owns detailed gaps and estimates.

1. Fresh-shell environment loading, disposable PostgreSQL, least-privilege roles,
   initial Site/admin, authentication and actionable diagnostics. Retry without
   resetting an existing database.
2. Reconcile current type/test/token-drift issues; include all workspace suites,
   extension release gates and readiness-before-smoke checks.
3. Failure-safe scaffold/package/install/activate/use/upgrade/recover/deactivate
   for one supported Plugin, Theme and Language, with explicit cleanup boundaries.
4. Reproducible Windows/Linux Codex setup and authenticated browser acceptance;
   disclose waits/cache reuse. Human stopwatch walkthroughs are optional.

## AdonisJS developer experience adoption

[The execution plan](33-ADONISJS_DEVELOPER_EXPERIENCE_ADOPTION_PLAN.md) owns selective
adoption: measured baseline, generators, OpenAPI-derived validation, typed context/
errors/config/diagnostics, lifecycle/fixtures and matched complete Codex journeys.
Continue measured agent authoring/verification improvements; accepted incremental
checks and typed Drizzle Terms mutations do not accept whole-release readiness.
Standalone packages/borrowed code need replacement value and provenance. Keep
existing tenancy, HTTP, extension, queue and UI authorities.

## Complete-feature acceptance workflow

Record each assigned task in `pending_log.md` before work, including continuations.

| Record | Required content |
| --- | --- |
| Outcome/boundary | Complete developer/user journey, roles/scopes, owner/files, dependencies, exclusions and measurable exits. A smaller milestone cannot close an unfinished larger goal. |
| Authority/impact | Migrations, OpenAPI/generated clients, registries, typed config, shared consumers, translations and operations. Resolve shared causes once. |
| State/recovery | Normal, offline, stale, missing, partial, reconnect, retry, duplicate/concurrent, queue/storage-full, reboot, timeout, cancellation, dependency failure, malformed input, denied access/tenancy and expiry. Define observable result, data safety, recovery/cleanup; explain each inapplicable case. |
| Implementation | Complete the whole slice and state handling before test commands. No placeholders, silently deferred dependencies or unowned cleanup. |
| Evidence | Focused checks, then root/full workspace and applicable lint/types/build/drift, database/RLS/query-plan, security/resource/recovery and rendered gates. Record revision/environment and passed/failed/skipped/not-run; fix failures and rerun affected gates. |
| Closure | No known required gap or skipped gate; remove only completed pending entries, record compact PROJECT_LOG results and commit/push the verified coherent change. Retain other unfinished tasks. |

Rendered journeys require the [UI/engineering workflow](28-ENGINEERING_RULES.md#ui-and-design),
all four viewports, roles/states, keyboard, overflow, console/requests and durable
save/reload/public effects. Explain browser non-applicability for other changes.
Partial tests, API-only code and artifact creation never accept a whole feature.

## Core management and remaining work

The existing `background_tasks` ledger owns orchestration: bounded tenant/RLS
payloads, idempotent enqueue, `SKIP LOCKED` leases, priority, attempts/backoff,
terminal history, heartbeat and shutdown. Typed handlers/interval schedules are
sole task/cron authorities. The notification outbox remains the delivery ledger.
Reuse these for expiry/update checks; no second queue/cron/Redis/runtime.

Core owners provide typed configuration, safe task-attempt logs, authorized queue
snapshots, idempotent retry/replay and worker health. Never log payloads, credentials
or response bodies. Concrete budgets/recovery live in [operations](10-OPERATIONS.md).

Remaining performance dependencies: protected low-cardinality request/pool/worker/
event-loop metrics; request cancellation/admission; revision-aware public/tenant
caching and conditional GET; streaming/range assets; broader query-plan, fault,
soak and shutdown-under-load evidence. Measure before adding caches/indexes.

## Remaining product delivery

- Close applicable schema/RLS/constraint/query-plan, clean-install/restore,
  OpenAPI, provider, scaling and authenticated browser gates.
- Follow [community ownership](23-COMMUNITY_PLATFORM.md). The current
  [Core/Forms/community plan](35-COMMUNITY_PARITY_DELIVERY_PLAN.md) includes Profile,
  Groups and Activity and explicitly excludes Forums. Forums remain independent
  broader-product work; Memberships stays separate.
- Reconcile Profile self-edit/export/erasure and connection source against current
  rendered evidence before assigning acceptance; source presence is insufficient.
- Complete module journeys then shared search, preferences, cross-owner privacy,
  push registration/delivery and operator health through existing contracts.
- Build mobile after browser/API journeys are accepted; use the same generated
  client and backend rules, with no mobile-only API.

New domains or authorities require approval. Existing builder, audit, cutover and
release goals retain their own acceptance even when a module milestone passes.
