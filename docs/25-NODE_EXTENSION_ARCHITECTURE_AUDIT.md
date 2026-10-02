# Whole-platform Node architecture audit

Decision date: 2026-10-01. Scope: architecture-wide source and contract audit,
local dependency inventory, current regression checks, and primary-source
framework research. This is a stack recommendation and migration acceptance
record, not a runtime rewrite, security certification, fresh rendered acceptance,
or measured comparison with a replacement application.

Document map: this file owns evidence, alternatives, current coupling, trust
boundaries, and comparison criteria; [`09-ROADMAP.md`](09-ROADMAP.md) is the
short project summary; [`26-NODE_REACT_CUTOVER_PLAN.md`](26-NODE_REACT_CUTOVER_PLAN.md)
is the ordered implementation and resource-acceptance plan.

## Decision and bounded outcome

The ordered implementation authority for this audit is the
[Node and React cutover plan](26-NODE_REACT_CUTOVER_PLAN.md). It defines the
milestones, ownership boundaries, recovery matrix, verification gates, and
production cutover sequence; this audit remains the evidence and alternatives
authority.

Recommend **Node.js/TypeScript + Fastify + Socket.IO + PostgreSQL**, implemented
as one modular application with independently released Plugins, Themes, and
Languages, with Vite as the proposed browser build layer. These are architecture-
fit recommendations, not benchmark-proven comparative winners. The frontend
selection is open: React with Data Mode, Vue, and Svelte must be compared against
the same whole-product and extension journeys. Existing React components and
rewrite effort do not decide that comparison.

Preserve the schema/HTTP/authorization/translation/design authorities and their
behavioral contracts. Implementations may be rewritten where the chosen stack
requires it. Node-specific services do not inherently require rewriting to leave
Next; this is an implementation fact, not a selection advantage over other UI
stacks. Replace the Next-specific adapter/build/router and complete the extension
runtime only after the required selection and acceptance gates.

The developer outcome is a complete business Plugin or presentation Theme that
can be built once, installed, activated, used, updated, disabled, and removed
without editing Core or rebuilding the host. Real-time updates must recover
across disconnect, permission changes, overload, and reboot. Full flexibility
means published generic contribution seams, not bypassing authorization or
allowing arbitrary installed code to escape its declared trust level.

Node and WordPress-style extensibility are requirements. React/Vite is the
planned frontend target because it preserves the editor/UI ecosystem and fits
the extension model; final adoption remains conditional on the equal complete-
journey comparison below. No replacement benchmark exists, so this audit claims
no performance parity, improved uptime, or zero-downtime upgrade.

Exclusions from this audit change: implementing the replacement, changing schema
or OpenAPI, fixing the actively owned Profile slice, adding absent community
products, replacing the queue/database, measuring another repository, and
launching a database or browser. Real-time examples describe an experience target;
their project implementations are not this platform's authority.

## Verified inventory and coupling

Inventory uses tracked source at baseline `69df02e` and the installed dependency
tree; later documentation additions do not change these source counts. There are
16 tracked package manifests including the root, 868 JS/TS source/test files, 72
web page files including the root page, 57 API SQL migrations (names through
`00058`), three Marketplace migrations, and 194 declared OpenAPI operation IDs.
Only 26 tracked source files directly import Next, all in `web/`. A package/import
count is not a measure of behavioral migration effort.

The local pnpm virtual store has 562 entry directories, not necessarily 562
unique dependencies: peer resolutions can create multiple entries. Selected
Next package contents occupy approximately 276.8 MiB in logical file bytes:
`next` 175.5 MiB, Windows SWC 101.1 MiB, plus Next env/lint packages. This excludes
symlinks and does not measure allocated disk blocks, the pnpm store, runtime RSS,
or achievable savings. Vite and retained editor/media tooling have their own
dependencies. Raw inventory is local-only under ignored `output/audits/`.

| Surface | Source authority / observation | Decision |
|---|---|---|
| HTTP and mobile | `api/openapi/openapi.yaml`, `core/api-client/src/generated/openapi.ts`, `api/src/http/router.ts`; native Fetch Request/Response dispatched by `web/src/app/api/v1/[[...route]]/route.ts` | Rehost the existing operations; preserve IDs, status/error/body/cookie/header semantics. Mobile keeps the same HTTP authority. |
| Database and tenancy | `api/db/migrations/`, `api/src/database/pool.ts`, `api/src/core/tenancy/resolver.ts`; transaction-local context, bounded pool/timeouts, coalesced resolution | Retain PostgreSQL and direct `pg`; preserve restricted role, forced RLS, locks, deterministic queries, and migration identities. No ORM or second schema authority. |
| Authentication and capabilities | `api/src/core/auth/`, `api/src/core/roles/`, `api/src/http/auth-routes.ts`; hashed opaque tokens, Node scrypt, expiring one-use browser handoffs, origin checks | Retain; adapt transport and middleware without moving authorization into routing/UI. |
| Content and editing | `api/src/core/admin-content/`, `posts/`, `blocks/`, `comments/`, `featured-media/`, `core/ui/src/block-editor*`; publication, revisions and autosave | Preserve conflict behavior, identities, authorized preview, and deep links; choose the editor/UI implementation through the frontend evaluation. |
| Forms/Profile/Memberships | `api/src/plugins/`, `api/src/core/public-runtime.ts`, `web/src/features/` | Keep Plugin ownership; eventually register through the general SDK. Source presence does not close current Profile acceptance. |
| Community/Forums/Messaging/Moderation | Not registered as built-in product modules in `api/src/core/plugins/registry.ts` | Remain separate future Plugins; a new stack does not deliver these products. |
| Media and search | `api/src/core/admin-assets-network/assets.ts`, `posts/repository.ts`, migration `00055_public_post_search.sql` | Retain scope, storage lifecycle and PostgreSQL search; audit streaming, file/metadata recovery and real query plans independently. |
| Themes and customiser | `web/src/themes/registry.ts`, `core/ui/src/declarative-site-theme.ts`, `web/src/components/admin-v2/CustomiserWorkspace.tsx` | Retain bounded templates/design settings; make executable trusted presentation independently packaged. Preserve preview draft/publication boundaries. |
| Admin extension UI | `web/src/extensions/registry.ts`, `admin-theme.tsx`, `components/admin-v2/AdminEntry.tsx` | Replace static contribution lists/destination selection with one validated installed descriptor snapshot and lazy implementations. |
| Translations and Languages | `core/i18n`, `api/src/core/languages`, `languages/`, resource migrations/services | Keep data-only Language lifecycle, catalog extraction, translation identities and explicit fallback/override/reset. |
| Marketplace and lifecycle | `marketplace/client/src/artifacts.ts`, `api/src/core/extension-installation/`, `core/plugins/lifecycle-ledger.ts` | Reuse signed artifacts, exact dependency plans, staging, quarantine and migration ledgers; expand package/capability/cleanup contracts together. |
| Tasks/notifications | `api/src/core/tasks/`, `api/src/workers/notification-delivery-worker.ts`, notification outbox migrations | Keep one PostgreSQL task authority and delivery ledger; fix lease/admission/retention/recovery gaps before sustained live workloads. |
| Real-time UI | `NotificationCenter.tsx` polls while open; managed connections poll through `core/api-client/src/index.ts` and `NotificationDeliveryWorkspace.tsx` | Add a shared push transport; avoid repeated feature-specific socket connections or socket-owned business state. |
| Launch/CI/performance | `tools/platform.mjs`, `web/scripts/`, `tools/resource-profile.mjs`, `.github/workflows/ci.yml`, `tools/performance-gate.mjs` | Replace Next-specific launch/fingerprint/build behavior coherently; retain reproducible one-listener readiness and worker lifecycle. |

## Why this stack fits the whole project

Fastify supplies a Node HTTP lifecycle, encapsulated composition, and schema
validation/serialization. It can host the existing Fetch-based API adapter,
selected UI renderer, static assets, and live transport on `WEB_HOST:WEB_PORT`.
Request-scoped typed Site/actor context can replace the current proxy's loopback
Site/auth/admin resolution. Fewer internal round trips are a plausible benefit,
not a measured result. Fastify does not provide this platform's Marketplace,
RLS, hot installation, or plugin sandbox. See its
[plugin guide](https://fastify.dev/docs/latest/Guides/Plugins-Guide/).

Vite is a build tool for the host and independently prebuilt browser extension
packages. React, Vue and Svelte all have rendering and independently built-module
approaches; none supplies the complete Marketplace SDK automatically. Component
reuse establishes lower migration effort, not better product suitability.

For the React candidate, React Router **Data Mode** leaves bundling and server
ownership with Core; it supports custom SSR and route data/error boundaries.
Framework Mode also supports SSR but its normal route modules belong to the host
build graph. For independently installed route implementations, Data Mode gives
a more direct React integration. See [modes](https://reactrouter.com/start/modes)
and [custom SSR](https://reactrouter.com/start/data/custom). This is not evidence
React outperforms another UI stack. Core owns asset manifests, response semantics,
hydration and abort cleanup in any custom renderer integration.

Socket.IO is the recommended single browser push transport for rooms,
connection lifecycle and reconnect handling. Keep business reads/writes under
OpenAPI; sockets announce authorized changes and carry bounded ephemeral
interaction such as presence. It adds protocol/client overhead compared with
bare WebSockets, so include its cost in the benchmark. It is not a replacement
for durable state: default delivery can lose an event, and connection recovery
is conditional. See [delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)
and [connection recovery](https://socket.io/docs/v4/connection-state-recovery).

PostgreSQL, the current task/outbox system and generated API already match the
multi-Network/Site authorization and future mobile requirements. Introduce no
Redis, second queue, generic event database, or new business authority by default.
Core may offer a reusable event transport; each Plugin owns its durable records,
history, replay/resynchronization operations, privacy and retention.

| Candidate | Assessment for the complete platform |
|---|---|
| Fastify + React/Vite/Data Mode candidate | Supports custom routing/SSR and lazy UI implementation loading. Requires SDK/loader engineering and full editor/Theme/live-state evaluation; current React code is not a winning criterion. |
| Keep Next + custom extension loader | Technically possible, particularly for current declarative Themes. A catch-all can delegate to a runtime renderer; Next is not inherently incapable. Retains Next build/server conventions while still requiring the same loader, so offers less architectural simplification for the stated target. |
| React Router Framework Mode / TanStack Start | Useful application conventions; changing full-stack frameworks alone does not remove compiled route/browser dependency coupling. No evidence of an advantage over the explicitly owned runtime route design here. |
| Hono on Node | A credible simpler Fetch-native adapter matching the existing API. It still needs the identical Marketplace/SSR/live lifecycle work. Fastify is preferred for explicit server composition and schemas, not because a benchmark proves Hono slower. [Node adapter](https://hono.dev/docs/getting-started/nodejs). |
| NestJS with Fastify | Can use Fastify but adds another module/DI/application abstraction over the existing separated service architecture. No established need for that extra layer or evidence it improves installed extension flexibility. [Adapter](https://docs.nestjs.com/techniques/performance). |
| Express | Viable HTTP host; no automatic extension loader or reliability benefit. The current project has no Express dependency or demonstrated migration advantage. |
| Vue + Vite/custom Node SSR candidate | Supports async component loaders, slots, SSR and explicit loading/error handling. Evaluate complete editor/Theme/live-state behavior, module sharing/disposal and runtime routes against the same contracts. Rewriting React is acceptable, not grounds for rejection. |
| Svelte + Vite/custom Node rendering candidate | Supports compiled client/server components and custom elements. Evaluate compiler/runtime version compatibility, independent release loading, SSR/hydration, complete editor/Theme behavior and disposal; no smaller/faster claim without equivalent workloads. |
| Nuxt, SvelteKit, Astro | Evaluate full-stack conventions or islands against runtime installation, interactive authoring, SSR and one-listener requirements. Their normal application build model is not the general extension loader; no rejection based solely on rewrite effort. |
| Bun/Deno; PHP/Elixir/Go | Runtime/language changes are unnecessary for independent Node packaging and fall outside the retained Node requirement. Do not attribute dependency or reliability guarantees to a runtime switch. |

## Frontend selection gate

Capability evidence: React supports [lazy components](https://react.dev/reference/react/lazy)
and [Node streaming SSR](https://react.dev/reference/react-dom/server/renderToPipeableStream).
Vue supports [async components with loading/error states](https://vuejs.org/guide/components/async.html)
and [custom Node SSR](https://vuejs.org/guide/scaling-up/ssr.html).
Svelte documents [server rendering](https://svelte.dev/docs/svelte/svelte-server)
and [compiled custom elements](https://svelte.dev/docs/svelte/custom-elements).
These show feasibility, not comparative latency, ecosystem completeness, or
plugin isolation. A Web Component boundary alone does not solve public SSR,
authorization, release compatibility or shared runtime ownership.

Use separate evaluation checkouts with the same product contracts, dataset,
visual/accessibility requirements and backend. Implement a complete representative
slice per candidate: public SSR/locale/Theme, paginated admin editing with autosave
and rich text/blocks, live updates/reconnect, and an independently built Plugin
and Theme through load/update/disable/recovery. Do not compare an optimized
candidate's empty demo against the current full editor/application.

| Criterion | Required evidence |
|---|---|
| Extension flexibility | Install owner-scoped UI/routes/Theme without host rebuild; validate shared runtime and contract versions, stale assets, collisions, update rollback and disposal. |
| Authoring completeness | Equivalent block/rich-text editor, uploads, forms, revision conflicts, semantic design, translations, keyboard access and four responsive viewports. |
| Public rendering | Published authorized content, correct locale/metadata/status, request-isolated SSR and generation-consistent hydration. |
| Live behavior | Same event rate and visible UI updates; reconnect/permission loss/duplicate events, slow consumers and bounded subscriptions/queues. |
| Resource/performance | Equivalent browser payload/dependency footprint, build/start time, p50/p95/p99 interaction/navigation, server throughput/CPU/RSS and repeated mount/update cleanup. |
| Reliability/developer contract | Fault/reboot/stale-generation recovery, portable releases, debugging and reference extension creation using only documented APIs. |

Predeclare criteria and acceptance thresholds before measurements. Require
correctness and supported flexibility first, then compare performance/resources
under complete equivalent behavior. Report tradeoffs and inconclusive results;
do not invent scores or call a candidate superior because it already exists in
the repository. Lock the frontend-specific SDK and renderer only after this gate.

## Actual extension blockers and recovery findings

| ID | Source-backed finding | Required target behavior |
|---|---|---|
| X1 | `core/extensions/scripts/build-plugin-marketplace.mjs:20` already produces one bundled Node ESM file; `marketplace/client/src/artifacts.ts:106` accepts only manifest/server/license/notices | Extend the versioned artifact contract to explicitly declared prebuilt browser/assets/contracts where needed; do not run npm or compile customer code at installation. |
| X2 | `isolated-plugin-worker.mjs:33` accepts only notification drivers, managed connections and contracts; broader hooks/blocks/post types/roles/lifecycle are compiled-only in `registry.ts` | One generic SDK exposes supported business contributions, ownership and trust semantics; an installed reference business Plugin must use them end to end. |
| X3 | `web/src/themes/registry.ts:1`, `web/src/extensions/registry.ts:36`, `AdminEntry.tsx` and `admin-theme.tsx:152` statically select implementations | A release-pinned installed registry selects independently built Theme/UI implementations. API active keys alone do not load code. |
| X4 | Marketplace declarative Themes wrap the base Theme using a `content` slot; downloaded Theme archives exclude React source | Expand named presentation slots generically. Full executable Theme replacement is an explicit trusted-code surface, distinct from safe declarative assets. |
| X5 | `supervisor.ts:124` uses Node permissions and a 128 MiB old-space limit; 16 concurrent calls, invocation deadlines/cancellation | Retain bounds, but provide actual OS/container isolation for malicious-code threat models. Old-space is not RSS or a CPU/network quota. |
| X6 | Worker restart happens on `start`/reconciliation after ping failure; no continuous supervisor restart/backoff loop was found | Explicit bounded restart/backoff/health, tenant-aware overload, no unsafe write replay, graceful draining and operator-visible failures. |
| X7 | `runtime.ts:169` stages dependencies individually; extraction precedes DB staging; `artifacts.ts:71` reuses marker/entry checks | Define resumable whole-plan status, immutable extracted-file integrity, orphan reconciliation and durable cleanup after crash/storage/DB failure. |
| X8 | Existing reconciler uses staged/active/retired releases, quarantine, dependency locks and bounded rollback; compiled lifecycle ledger validates append-only migrations | Reuse these protections. Separate code rollback from data rollback: a DB upgrade is not reversible merely because an old bundle remains available. |
| X9 | Single-file bundling and worker entry-only reads cannot generally support native addons, dynamic requires or runtime-loaded package assets | Initially support portable bundleable JS. Declare reproducible platform-specific native packages/assets only after their policy and conformance gates exist; otherwise reject with a precise reason. |
| X10 | A child process is used per installed plugin; registry bounds allow up to 100 runtime plugins | Measure aggregate idle/active RSS, process admission and CPU. Use typed resource limits; do not assume 100 isolated plugins cost the same as one host. |
| O1 | `tasks/repository.ts:6` leases a whole batch for 120s; `worker.ts:30` executes sequentially; caught failure, not crash reclaim, increments attempts | Lease-safe execution, crash attempt accounting, fencing/idempotency and deadlines/renewal where needed. |
| O2 | Task selection is bounded, but no terminal-row retention or durable queue-size admission was found in inspected task sources | Bound accumulated work/storage, preserve deduplication windows, expose saturation and reconcile cleanup. |
| O3 | Asset file write precedes metadata; failed compensation or reboot can leave an orphan (`admin-assets-network/assets.ts`) | Durable storage reconciliation and restore consistency; retain existing purge states rather than inventing a second media authority. |
| O4 | `public-runtime.ts` refreshes on a 60s interval and retries after 5s, retaining last-known-good state | Explicit generation propagation/revocation semantics across HTTP, worker, browser and live subscriptions; stale authorization must fail closed. |
| O5 | CI omits some intended test families and uses a stale design-token package name; readiness/onboarding gaps remain in `24-PROJECT_READINESS_AUDIT.md` | Restore truthful complete gates and fresh-machine installation. A framework replacement does not repair these automatically. |
| U1 | Public pages use client hooks; the generic detail path scans a fetched post collection; root locale initially uses English | Public complete HTML/metadata/locale and bounded authoritative detail lookup are improvement targets, not already-proven SSR behavior. |
| U2 | Customiser uses same-origin iframe access; preference storage and module disposal need recovery semantics | Keep preview authorized/unpublished; use validated messaging for supported cross-origin Sites, preserve drafts and dispose temporary resources. |

These are architectural findings, not reproduced production incidents. Existing
readiness findings remain independently owned. No production repair is included
in this documentation slice.

## WordPress-style SDK and package design

Publish one versioned descriptor/contribution contract shared by trusted and
isolated execution modes. Contributions cover actions/filters, HTTP operations,
post types/blocks/widgets/shortcodes, settings, admin navigation/screens, scoped
capabilities, tasks/schedules, notifications/live event topics, translations,
Plugin contracts, and install/upgrade/activate/deactivate/uninstall behavior.
Pure data Theme/Language packages retain their separate authorities. Capability
expansion must update contracts, packaging, registries, OpenAPI, tests and docs
together; none of these new installed capabilities exists merely by selecting
Fastify.

Build extension packages on the author/release side with the existing esbuild
server bundling and Vite library browser bundling. Ship validated manifest,
server/browser ESM as applicable, declared hashed assets, contract/catalog
artifacts and notices. Private bundleable dependencies are contained in the
release. The platform still has development and some server runtime dependencies;
the target is no routine per-plugin production npm install, not zero dependencies.
Bundling limitations are documented by [esbuild](https://esbuild.github.io/api/).

Externalize the selected UI runtime, router and shared UI/SDK contexts to one
host-owned browser module identity and a strict API-version contract. For the
React candidate this includes React, React DOM and JSX runtime; other candidates
must specify their equivalent runtime/compiler sharing and compatibility rules.
Externalization alone is insufficient: the loader/import mapping must resolve
the identical instances in host and extension. Prebuilt CSS remains semantic and
scoped; arbitrary imported styles must not bypass the Site Design System.
[Vite library mode](https://vite.dev/guide/build.html#library-mode) supports
separate builds and external dependencies, but does not provide this runtime
loader.

Use a lightweight complete authorized route/slot descriptor snapshot, then
lazy-load implementations. Server rendering and browser hydration pin identical
generation, route IDs, Theme release and asset hashes. For React, React Router
supports runtime route discovery; complete descriptors avoid routine discovery
round trips and ranking ambiguity. On incompatible updates or stale modules,
preserve drafts and perform a controlled fresh-snapshot/reload flow. Loaded ESM
is not generally unloadable; explicit dispose hooks release timers, listeners,
requests and observers, and bounded process/browser turnover controls retained
module generations.

Keep Fastify's physical host routes stable. Dispatch extension operations through
a bounded host-owned runtime route table with reserved-path/conflict checks and
generation swaps. Do not claim `fastify.register()` can add arbitrary routes after
the host has booted; boot-time physical route changes need controlled restart.
See [Fastify errors](https://fastify.dev/docs/latest/Reference/Errors/).

OpenAPI remains the sole HTTP authority. Core operations keep their existing
generated clients. Independently installed operations need validated owner-
namespaced OpenAPI contributions shipped with the release, conformance between
runtime descriptors and those operations, and version-matched generated extension
clients. Publish a deterministic installed-contract view rather than unrelated
handwritten endpoints. This is a required future contract-authority evolution,
not permission to insert arbitrary undocumented routes today. Validation of
downloaded schemas must enforce a bounded supported subset; do not execute
untrusted schema code in host compilers. Fastify warns that its schema compilation
is an application-code boundary in its
[validation reference](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/).

Migration execution remains privileged host-owned lifecycle work, separated from
the restricted runtime. Plugin-owned schema changes need reviewed ownership,
constraints/RLS, checksums/order, resource limits and durable ledger semantics;
do not grant downloaded workers database credentials or arbitrary DDL. Introduce
no generic JSON business store as a shortcut around relational authority.

## Trust, flexibility and reliability

Trusted, operator-approved executable Plugins/Themes can use broad published
seams and render executable UI, with in-process hooks where measured latency
requires it. They have host privileges and can still block the event loop, leak
memory or crash the process. Signed artifacts establish provenance, not harmless
behavior. Promise flexibility only within the documented trust model.

Current downloaded server releases also share one imported module and heap
across Sites/requesters (`supervisor.ts`, `isolated-plugin-worker.mjs`). Host RPC
and forced RLS fence each call, but executable code can retain previously
received data and return it to another caller. AsyncLocalStorage does not isolate
module globals. Shared workers therefore require trusted code to preserve
caller confidentiality. Host OS/container protection alone does not close this
gap; untrusted execution requires a fresh authorization-scoped environment or a
proven equivalent isolation boundary. A per-Site worker still mixes requesters.
Prove cross-caller noninterference and measure its resource cost before claiming
secure untrusted extension support or performance parity.

Isolated extensions use capability RPC and bounded resource admission. Actual
malicious-code isolation requires OS/container policies and controlled filesystem,
network, credentials, CPU/RSS and process access. Node's own
[permission documentation](https://nodejs.org/download/release/v24.20.0/docs/api/permissions.html)
states that permissions do not protect against malicious code. Same-origin
browser JS and executable SSR are also trusted application code; a Node child
cannot safely transmit arbitrary executable UI functions over RPC. Less-trusted UI uses
bounded declarative host components or a separately isolated origin, with an
explicit reduced contract.

Default expensive/long-lived provider work runs outside the request event loop.
Repeated writes require idempotency and transaction/fencing discipline. Timeouts
can cancel cooperative work or stop a worker; they cannot preempt arbitrary
synchronous code already running inside the host. Full executable freedom and
guaranteed unaffected host performance cannot both be unconditional promises.

## Real-time behavior and recovery

Attach one Socket.IO transport to the same Node listener; do not start a second
API backend. Core resolves Site and session before subscription, validates each
owner-scoped topic/resource against capabilities and RLS-visible records, and
rechecks expiry/revocation and lifecycle changes while connected. Client room
names, tenant IDs and roles are requests, never authorization evidence. Set
typed bounded connection counts, message sizes/rates, subscriptions, heartbeat,
reconnect delay and per-client outbound queues. Do not enable recovery that
silently skips current authorization checks.

HTTP/OpenAPI remains the canonical mutation/read/recovery path. Emit resource
identity/revision invalidations after committed changes; coalesce bursts and
refresh the owning query once. Missed push events are repaired from canonical
state on reconnect and foreground return. Notification delivery uses its existing
outbox; future Messaging owns durable messages/history and replay cursors. Presence
and typing are ephemeral, expiring, and droppable. Do not claim transport acknowledgments
provide exactly-once business effects or durable replay across restart.

On permission loss, deactivate/revoke subscriptions and remove inaccessible cached
state. On overload, drop/coalesce ephemeral updates, flag resynchronization for
durable resource views, or disconnect slow consumers. On restart, resubscribe only
after fresh authorization and revision reconciliation. Bound recovery retries,
release listeners/timers on navigation, and share one connection per browser
application context. Cross-process/cross-instance fanout needs a tested adapter
and generation propagation; do not assume an in-memory room map reaches other
workers. No new infrastructure dependency is selected without evidence.

## Performance parity and reliability acceptance

The current `tools/performance-gate.mjs` measures four short unauthenticated read
scenarios, normally 100 requests with concurrency eight and p95 thresholds of
250/750ms. It does not measure interactive editors, authenticated tenants, cold
starts, large media, installed plugin overhead, sustained queues or socket fanout.
Bounded process metrics retain counts/total/max durations, not comparative
percentiles. Historical readiness evidence is not a new benchmark.

Retaining Node/V8 and database/query semantics can preserve those parts of the
execution path, but does not establish frontend or end-to-end parity. A rewritten
UI may have different rendering, hydration, editor and live-update costs. Reusing
React components or client code is not a comparative performance finding.
Removing Next build participation from extension installation and removing
internal proxy round trips create concrete optimization opportunities. Custom
SSR, dynamic routing, Socket.IO, isolated workers and extra SDK validation can
also add cost. Only a like-for-like complete prototype can establish the result.

| Gate | Reproducible comparison and acceptance |
|---|---|
| Baseline | Pin source/dependency versions, hardware/OS, restricted DB role, same realistic data, enabled Plugin set and concurrency; distinguish cold/warm runs. Fix or explicitly classify existing blockers first. |
| API/DB | Compare p50/p95/p99, throughput, errors/timeouts, CPU/RSS/event-loop delay, pool waits, queries/round trips and RLS plans under authenticated mixed reads/writes. No skipped authorization or reduced payload/features to improve numbers. |
| Navigation/rendering | Measure complete meaningful content, browser bytes/requests, hydration/interactivity, cold/warm public/member/admin navigation and heavy editors. New SSR HTML must contain published authorized content, locale and metadata. |
| Build/deployment | Measure clean/warm host build, independent extension build, artifact size, production dependency tree, startup/readiness, install-to-use latency and update disruption. Installing a bundle must not change/rebuild the host. |
| Plugins/live traffic | Measure idle and active memory per Plugin, synchronous hook overhead, IPC cost, fanout latency, connections/rooms, slow clients, bounded queues, reconnect storms, subscription cleanup and revoked sessions. |
| Reliability | Fault injection and soak: worker death, DB/provider/Marketplace outage, partial install, incompatible release, asset loss, queue/storage saturation, restart during upgrade, stale client, drain under load and restore drill. Demonstrate retained state, bounded retries/cleanup and explicit error/recovery. |
| Acceptance | Predeclare comparable workload and tolerances from baseline variance; accept only no material unexplained regression in latency, throughput, resource use, errors or recovery. Report all runs; do not call architectural expectation measured parity. |

Reliability means durable records, transactional authority, safe repetition,
contained failure, recovery and reproducible operations. It is not guaranteed by
the Fastify name or proved by a short throughput test. Full-freedom trusted
extensions still require author conformance and operator resource management.

## Complete migration slices and state matrix

1. Restore reproducible baseline gates and capture representative measurements.
   Reconcile active ownership and the existing Profile type blocker first.
   Complete the frontend selection gate without favoring component reuse.
2. Complete a versioned generic SDK/artifact contract and an independently built
   business Plugin plus full Theme reference. Exercise every advertised seam,
   trusted/isolated boundaries, migrations, recovery and cleanup.
3. Implement the Fastify adapter and shared request context, preserving current
   API operations/auth/RLS. Implement public SSR and the selected Vite/frontend
   host, metadata, locale, asset delivery and lazy workspace navigation.
4. Implement generation-pinned extension route/UI loading and bounded update
   lifecycle; finish recovery/resource gaps and the one live transport.
5. Run focused checks, complete regression, clean DB/migration/OpenAPI/token
   drift, production builds, representative RLS plans, fault/soak/restore and
   authenticated four-viewport Playwright gates; compare the full workloads.
6. Cut over production atomically. Remove Next dependencies/imports/config,
   generated types, launch/build fingerprints and obsolete CI/docs in the same
   coherent cutover. Evaluation can use isolated checkouts; do not ship a
   permanent old/new bridge or parallel production authorities.

| Case | Observable safe behavior and required evidence |
|---|---|
| Normal | Install/use/update/remove each family; independent business Plugin/full Theme; authorized HTTP/live/UI paths and immutable release identity. |
| Offline / missing | Cached artifact/assets work where supported; uncached dependencies fail clearly. Existing data/drafts remain; no silent selected-Theme success on fallback. |
| Stale / partial | Revision conflicts, incompatible SDK, route collisions, stale chunks and interrupted stages remain explicit; pin generations, quarantine bad candidates and reconcile owned artifacts. |
| Reconnect / retry | Reauthenticate, rebuild allowed subscriptions and refetch authoritative revisions; bounded backoff, canceled work cleanup, no duplicate listeners or unsafe mutation replay. |
| Duplicate / concurrent | Idempotent install/write keys, dependency ordering, lifecycle/revision locks and fenced leases; one active generation, bounded pending work. |
| Queue-full | Reject/defer explicitly; coalesce transient events, preserve durable business records and deduplication windows; measure bounded memory and eventual recovery. |
| Storage-full | Atomic staging, safe partial cleanup, no misleading installed/published status; metadata/file reconciliation and retry after capacity recovery. |
| Reboot / process death | Reconcile ledger/artifacts, restart workers with bounded policy, recover leases and subscriptions, preserve durable data, avoid obsolete module generations. |
| Timeout / cancellation | Propagate aborts, bound DB/provider/worker/render lifetimes; release pool/file/socket resources; show a safe retry route and retain drafts. |
| Dependency failure / denial | Fail closed for tenancy/auth/schema/key/signature failures; isolate extension failure, retain valid active release where authorized, report protected diagnostics. |
| Language / preview | Primary read-only fallback, explicit override/reset, revision and RLS safety; preview changes stay unpublished and canonical content editing remains separate. |

All listed runtime cases apply to the proposed implementation; none is waived
because the frontend changes. For this audit-only change they are acceptance
requirements, not executed runtime tests. No database, HTTP, browser or executable
behavior changed, so new migrations, runtime smoke, performance comparison and
Playwright are not applicable to the documentation gate. The proposed stack
remains unimplemented and these future gates remain open.

## Audit verification record

Source evidence was reconciled across independent read-only plugin, frontend and
platform audits, the authorities above and current primary framework references.
Local inventory excludes secrets, environment values and application records.
Verification ran on Node 24.18.0 against baseline `69df02e` plus only the five
claimed documentation/rule files. No runtime database URL was configured and
no database/browser was started. Passing existing tests is evidence about the
current code, not acceptance of the proposed architecture.

| Check | Result and boundary |
|---|---|
| Documentation | Local Markdown links resolve; `git diff --check` passes. Only claimed files changed; dependency inventory remains ignored. |
| Root tools | `pnpm test` passed. |
| Omitted renderer coverage | `node --test web/src/components/public/PublicPostBlocks.test.mts themes/twentytwentyfive/src/block-theme.test.mts` passed separately; this does not repair the configured discovery omission. |
| Full configured workspace regression | `pnpm test:all` passed: 1,127 tests passed, eight API database-dependent tests skipped. API 639 passed/8 skipped; web 296; UI 48; field 34; API client 7; i18n 6; extension contracts 15; Marketplace client 12; Marketplace server 35; WhatsApp 35. Theme/Language test scripts also validated/built their declared release assets. OpenAPI checker ran through the API test script. |
| Lint | `pnpm lint` passed; the configured web lint task was cached. |
| Types | `pnpm check-types` failed on the existing owned `api/src/plugins/profile/connection-service.test.mts:18` TS7060 generic-arrow syntax; 11 tasks passed/cached and the API task failed. No waiver or source repair applied. |
| Production build | Not run: root build depends on the failing type prerequisite; no executable code or build configuration changed in this slice. Migration baseline must resolve that gate first. |
| DB/RLS/live/browser/performance | Not run for this documentation-only slice. Eight existing DB regression skips are disclosed, not accepted as production evidence. No replacement application exists for comparative measurements; required cutover gates remain open. |

Selection-rule correction verification used baseline `fa7ecec` plus only four
documentation/rule files: local links and `git diff --check` passed, root tests
passed 47/47, and the full configured workspace regression again passed 1,127
tests with eight database-dependent API skips. No runtime code changed; types,
build/database/browser and comparative prototypes were not rerun, and the
previously recorded Profile type blocker remains open.

The source audit is complete; the complete stack remains provisional until the
frontend selection and comparative gates pass. The backend proposals remain
architecture-fit recommendations. Product readiness, performance parity,
real-time delivery and migration acceptance remain open implementation outcomes;
documentation acceptance does not close them.

## Bounded HTTP comparison runner

`tools/compare-runtime.mjs` supplies reproducible paired loopback GET measurements
for pinned baseline/replacement revisions. It alternates round order and reports
exact status/media/body-digest equivalence, bounded errors, transferred bytes and
p50/p95/p99 latency. Canonical authentication/session validation/logout is
bounded; credentials, cookies and response bodies are never retained. Six owning
tests passed; full root tooling passed 52/52. Configuration and invocation are
documented in the [cutover plan](26-NODE_REACT_CUTOVER_PLAN.md).

Missing reviewed equivalence, unequal/dynamic responses, transport/authentication
or cleanup failures make the result inconclusive. The runner establishes only
its sampled HTTP evidence; complete frontend candidate journeys, CPU/RSS,
database pressure and fault recovery remain separate mandatory comparisons.
