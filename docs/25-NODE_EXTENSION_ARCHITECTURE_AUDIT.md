# Node architecture and extension constraints

This document owns architecture decisions and comparison criteria. The
[cutover plan](26-NODE_REACT_CUTOVER_PLAN.md) owns implementation acceptance;
[extension contracts](16-EXTENSION_FRAMEWORK.md) own supported public APIs.
Historical inventories, rejected alternatives and audit receipts remain in Git.

## Decision and bounded outcome

Retain Node.js/TypeScript, Fastify, PostgreSQL, one web/API listener and the
existing task/outbox authorities. The authored browser stack is React, Vite and
React Router Data Mode with controlled SSR; Socket.IO carries authorized change
hints and bounded ephemeral interaction. Framework selection establishes neither
performance parity nor complete extension support.

Deliver independently released Plugins, Themes and Languages through published
owner-scoped install/activate/use/update/disable/remove contracts, without Core
edits or host rebuilds. Community behavior stays Plugin-owned. Real-time flows
recover from disconnect, revoked authority, overload and restart.

The equal whole-product frontend comparison remains required: React/Data Mode,
Vue and Svelte use the same backend, data, editor, Theme and extension journeys.
Existing components and rewrite effort do not establish long-term superiority.
Other Node hosts require measured complete replacement evidence. No language
switch, second queue or generic business store is selected.

## Preserved authorities

| Surface | Boundary |
| --- | --- |
| HTTP/mobile | OpenAPI/generated clients; preserve operation identity, status/error/body/cookie/header and cancellation semantics. Installed contributions need validated owner namespaces and a deterministic installed-contract view. |
| Database/auth | Migrations, forced RLS, trusted transaction-local requester/tenant context and capabilities. [Typed database authoring](27-CORE_AND_SHARED_PACKAGES.md#typed-database-authoring) adds no schema, pool or transaction authority. |
| Content/UI | Publication, opaque revisions, preview, autosave, deep links, catalogs and semantic design remain owning contracts. SSR contains authorized published content, locale and metadata. |
| Extensions | Signed immutable releases, exact dependency plans, staging/quarantine, lifecycle/migration ledgers and bounded cleanup. Code rollback does not imply data rollback. |
| Tasks/media | One PostgreSQL queue/outbox and existing asset states; retain fencing, safe replay, privacy, retention and storage recovery. |

## SDK and package constraints

- One versioned descriptor defines supported hooks, operations, content/blocks,
  settings, admin UI, capabilities, tasks, notifications, catalogs and lifecycle.
  Contracts, packaging, registries and consumers change together; unsupported
  seams cannot be advertised.
- Build server/browser artifacts on the author side. Installation validates
  manifests, hashes, dependencies, SDK versions, paths and bounded schemas; it
  does not run npm or compile downloaded code. Portable bundleable JavaScript is
  the initial boundary; native/runtime-loaded assets need explicit policy.
- Resolve one host-owned browser runtime/router/UI-context identity. Externalizing
  dependencies alone is insufficient. CSS remains scoped and semantic.
  [Vite library mode](https://vite.dev/guide/build.html#library-mode) supplies
  builds, not an installed loader.
- Pin SSR/hydration to identical route IDs, Theme release, generation and hashes.
  Validate reserved paths/collisions before descriptor swaps. Fastify physical
  routes stay stable after boot; dynamic operations use the host-owned table.
- Dispose listeners, timers, requests and observers on retirement. ESM generally
  cannot unload; bound retained generations and use controlled turnover. Stale
  clients preserve drafts and obtain a fresh authorized snapshot.
- Privileged reviewed migrations stay host-owned and ledgered. Downloaded workers
  receive no database credentials/arbitrary DDL. Untrusted schemas cannot enter
  unbounded host code generation.

## Trust and isolation

Operator-approved executable Plugins/Themes and same-origin UI/SSR are trusted
application code. Signatures establish provenance. In-process code can block,
leak or crash; deadlines cannot preempt arbitrary synchronous host execution.

Installed server targets use a fresh child per operation, Task, hook, contract or
driver call. Frozen startup metadata must match registration. Startup, execution,
host draining and physical exit share the original deadline. Current host RPC
authorization and forced RLS remain necessary; stateless tests do not prove
long-lived provider lifecycle or aggregate resource acceptance.

Node permissions are not malicious-code isolation; V8 old-space is not RSS/CPU/
network quota. Malicious-code support requires OS/container controls over files,
network, credentials, processes and resources. Less-trusted UI needs bounded
host declarations or a separate isolated origin with an explicit reduced contract.
See [Node permissions](https://nodejs.org/download/release/v24.20.0/docs/api/permissions.html).

## Real-time behavior and recovery

Use one browser connection and one Node listener. Every topic/resource checks
current capabilities and RLS-visible records. Client room names, roles and tenant
IDs are requests, never proof. Recheck expiry, revocation and lifecycle changes,
including recovered connections.

OpenAPI/database state owns reads, writes and recovery. Emit committed revision
invalidations, coalesce bursts and refetch on reconnect/foreground return.
Durable history/replay belongs to its Plugin; presence/typing expires and may drop.
Transport acknowledgments do not create exactly-once business effects; see
[delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/).

Bound connections, payloads/rates, rooms, heartbeat/backoff and outbound queues.
Coalesce/drop ephemeral hints or disconnect slow consumers; require resync for
durable views. Permission loss clears inaccessible cached data. Cross-process
fanout and generation propagation need tested support, not assumed shared rooms.

## Comparative acceptance

Use pinned isolated checkouts, dependencies, hardware, realistic data, restricted
database role and equivalent enabled features. Predeclare thresholds from
baseline variance; retain unfavorable and inconclusive runs.

| Gate | Required comparison |
| --- | --- |
| Product/extensions | Public SSR/locale/Theme; complete rich/block editor, uploads/forms/revisions; independent business Plugin/full Theme through update, disable and recovery. |
| HTTP/database | Authenticated mixed reads/writes, p50/p95/p99, throughput/errors, CPU/RSS/event-loop delay, pool waits, query counts/locks/spills and RLS plans. |
| Browser/build | Meaningful rendering/interactivity, bytes/requests, editors/navigation, memory/subscription cleanup, cold/warm build/start and install-to-use latency. |
| Extension/live | Aggregate child CPU/RSS, IPC/hooks, fanout, slow clients, reconnect storms, revocation, bounded queues and disposal. |
| Recovery | Worker/process death, dependency outage, partial/stale/incompatible installs, queue/storage-full, upgrade restart, drain and restore. |

Accept no material unexplained regression in latency, throughput, resources,
errors or recovery. A short read-only smoke does not establish parity.
`tools/compare-runtime.mjs` supplies sampled HTTP evidence only; use its
[invocation and limits](26-NODE_REACT_CUTOVER_PLAN.md#comparative-http-measurement).
Remaining blockers belong to the cutover plan and
[repository audit](32-FULL_CODE_AUDIT_AND_REMEDIATION_PLAN.md).
