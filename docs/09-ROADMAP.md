# Remaining work

The Node/Next monolith has one PostgreSQL-backed orchestration queue for background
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

- Verify schema/RLS/constraints/query plans, OpenAPI parity, clean install/restore,
  provider delivery, scaling, and pending authenticated browser flows.
- Deliver the community Plugins in the dependency order defined by
  `docs/23-COMMUNITY_PLATFORM.md`: Profile, Moderation, Community, Forums, then
  Messaging. The Profile-owned member directory foundation is complete;
  connections ship with Profile and Memberships remains independent.
- Finish Profile self-owned typed-value editing and privacy export/erasure; member
  detail, typed values, server-enforced audiences, export, and Profile-owned erasure
  are now shipped. Continue with global member/community search,
  notification preferences, privacy export/erasure, push delivery through the
  existing channels, and operator health surfaces.
- Build the mobile application only after those browser/API slices are accepted.
  Mobile consumes the same OpenAPI-generated client and does not own backend
  behavior or a parallel API.

Implemented behavior belongs in executable sources. New domains or authorities require approval.
