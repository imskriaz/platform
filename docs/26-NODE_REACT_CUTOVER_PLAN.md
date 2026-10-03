# Node and React cutover implementation plan

Decision date: 2026-10-01. This plan turns the architecture audit in
[`25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md`](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md)
into an executable delivery sequence. It is a planning authority, not evidence
that the replacement has been implemented or that it is faster than the current
application.

## Implementation status

The cutover is active on `feat/node-react-cutover`; the rollback control point
is `cutover-next-baseline-20261001`. The work covers the full plan, including
independent extensions and recovery, rather than only replacing the web build.
The current worktree is implementation in progress and is not an accepted release.

| Area | Current state | Required before acceptance |
|---|---|---|
| Node HTTP and React browser cutover | Production build, 213-operation parity, startup/shutdown and general browser gates passed | Complete extension journeys, fault recovery and comparative gates |
| Real-time transport | Authorized Socket.IO hints, bounded connected-Site inheritance/distribution projection and HTTP resynchronization authored | Restricted-role/query-plan, isolation, revocation, reconnect, saturation and restart evidence |
| Installed Plugins and Themes | Independent application/UI packages, owner catalogs, safe Post hooks, typed records, declarative blocks/widgets/shortcodes and Theme reference authored | Remaining general SDK surfaces; complete lifecycle, browser and recovery acceptance |
| Tasks, outbox and assets | Restricted PostgreSQL admission/recovery checks passed | Actual process death, reboot and backup/restore evidence |
| Resource use and performance | Bounds and monitoring implemented; baseline dependencies provisioned | Reproducible comparative measurements and recovery gates |
| Release | No cutover acceptance yet | Full regression, database, security, Playwright, documentation, commit and push |

Passing a framework build or a reference Plugin alone does not close any remaining
SDK row or establish performance or reliability parity.

Current implementation and evidence:

- Settings now have signed bounded declarations, inherited source/revision metadata,
  explicit missing/saved-empty locale state, field override/reset commands, URL
  selection, draft recovery and a real independently packaged reference UI.
  Focused browser/API/artifact and restricted database concurrency checks pass;
  process restart and complete Settings Playwright acceptance remain open.
- Installed records use database-owned activation generations and owner permission
  checks; declarative blocks/widgets/shortcodes and owner catalogs are authored.
  Focused broker/task and packaging checks pass after fixture/runtime repairs.
  Full lifecycle and browser acceptance remain open.
- Installation has bounded admission, deadlines, shared expanded archive budgets,
  transactional dependency staging and awaited file cleanup. Tasks/live transport
  have recovery implementations. Comparative resource/restart evidence remains open.
- Verification on 2026-10-02: full API PostgreSQL regression passed 988/988
  with zero skips; the selected restricted database suite passed 31/31 and a
  disposable clean reset/seed applied all 75 migrations. Root tooling passed
  52/52; workspace regression passed (API 957 with 27 unconfigured database
  skips, browser 374/374). Node implements all 213 OpenAPI operations and generated
  types have no drift. Lint passed; production build passed all 16 tasks.
- Authenticated production Playwright covered public, admin and Plugins routes at
  all four required viewports, with keyboard, overflow, console and request checks.
  This does not cover every extension journey. Full extension lifecycle/browser
  acceptance remains open.
  The dedicated Post committed-response-loss drill also passed all four viewports:
  exact command replay returned one result, with zero console errors and complete
  canonical archive/delete cleanup. Three DELETE transport cancellation events
  were reconciled against their confirmed HTTP 204 results. Navigation-cancelled
  GETs were excluded; four intentional POST failures were recorded.
- The browser drill exposed an ambiguous PostgreSQL status parameter during Post
  updates. Explicit VARCHAR typing fixes archive/publish SQL; owning checks passed
  22/22 and the rebuilt production artifact passed all 16 build tasks. Subsequent
  workspace regression, lint, web types and browser recovery gates passed.

Remaining acceptance includes complete browser/lifecycle coverage of independent
role/Post-type contributions, cache/media/requester-notification brokers, tasks,
and aggregate artifact storage, plus actual process restart and backup/restore.
Their owning restricted database cases passed; this does not replace those gates.
Post creation now has bounded UUIDv7 command metadata, exact-payload replay,
current authorized result reads, transactional quota/cleanup and session-local
editor recovery. Restricted database and four-viewport lost-response browser
coverage passed. Actual web-process death/restart also passed: the same session
and command returned the same Post, with one list result and canonical cleanup. Expired or corrupt local commands require an explicit
new-draft decision after reviewing existing drafts.
Both creation entry points retain a confirmed Post and its latest revision if a
later update or browser recovery-storage cleanup fails. Corrupt recovery fields
are rejected before network admission. The authored four-viewport browser drill
drops a response only after a confirmed commit, refreshes, retries the same
command and checks canonical cleanup; this drill passed on 2026-10-02.
Post revisions remain opaque hashes. A mutation receipt may replace only its
scoped pre-save detail, using exact revision equality; newer refetched detail
for the same Post takes authority. A confirmed translation keeps its separate
Post identity during partial recovery. Ignored storage removals also fail closed
and preserve the command for retry.
Task requester identity and dispatch security corrections are now authored,
including current policy/requester transaction fences and atomic durable scheduler
progress. Migration00072 applied and restricted database authority checks passed;
actual process restart and complete security acceptance remain open.
All database, browser, security, resource comparison, final regression and cutover
gates below remain mandatory. No milestone is accepted or published yet.

## Runtime recovery and first comparative evidence

On 2026-10-02, an isolated production-runtime drill committed one Post, killed
the owning web process, restarted it with the same configuration and retried the
same command/session. The result retained its identity and the list contained
exactly one Post. A separate owning notification-worker death made readiness
unavailable after 13,844 ms against a configured 15,000 ms stale-heartbeat limit;
worker replacement restored readiness and the Post remained readable. Canonical
archive/delete and logout completed; all owned child processes settled. This
establishes those process cases, not operating-system reboot or backup restore.

The extended drill then cleanly stopped the exact isolated PostgreSQL cluster,
confirmed readiness failure within the request deadline, restarted the same
cluster and confirmed readiness recovery. The same authenticated Post command
again returned the original result. Latest worker-stale detection was 14,840 ms
against the same 15,000 ms limit; canonical cleanup succeeded. This covers a real
database stop/start and retained data, not backup consistency or restoration of
extension/media/publisher storage.

The first clean paired HTTP experiment used the pinned Next baseline and current
replacement, the same isolated seeded database/canonical Site and a shared audit
notification worker. Three alternating rounds measured 120 reads per scenario
per target at concurrency four; all sampled bodies matched and both targets had
zero request errors. Replacement-versus-baseline latency deltas were:

| Identical GET workload | p50 | p95 | p99 |
|---|---:|---:|---:|
| Platform info | -33.14% | -36.81% | -37.35% |
| Public Post list | -23.90% | -50.75% | -33.11% |
| Authorized admin Post list | -8.08% | +210.77% | +170.82% |

The admin tail-latency regression is unresolved. These small samples are not
sufficient to choose a frontend or establish performance parity. The runner
correctly reports inconclusive because the whole-product equivalence record is
missing. Repeated larger runs and resource attribution must investigate the
variance; no faster-platform claim is accepted from these measurements.

A larger follow-up used 600 reads per scenario/target (3,600 total HTTP reads).
All sampled responses matched with zero errors. Deltas remained mixed: info
p99 +26.20%, public-list p50 +2.49%, and admin p95 +5.88% / p99 +16.51%.
Windows owning web-process CPU during the paired experiment was 17.33 seconds
for Next and 14.41 seconds for the replacement. Working-set samples grew from
62.1 to 99.1 MiB for Next and 94.9 to 174.6 MiB for the replacement. These are
before/after samples, not memory peaks or complete system totals; the shared
worker/database and descendant processes are excluded. Higher replacement
memory remains unresolved pending repeated same-process/steady-state checks.
No resource-parity gate is accepted.

Three additional same-process trials each ran 3,600 paired HTTP reads. All
responses matched and both targets had zero errors. Owning web CPU was lower
for the replacement in each trial (12.30/11.05/10.98 seconds versus
17.23/14.61/14.33 seconds). Final working sets varied with both processes:
replacement 135.8/106.5/155.2 MiB; Next 142.5/138.3/169.0 MiB. The earlier
higher-memory sample did not repeat consistently, but these samples establish
neither a steady-state plateau nor whole-system resource parity. Tail deltas
were also mixed, including +20.29% public-list p95 in trial two and +10.26%
admin p99 in trial one. Preserve all trials rather than selecting favorable
results; full frontend/extension journeys and resource/recovery gates stay open.

The Text analysis journey audit identified operation recovery as an acceptance gap.
Browser keys now survive refresh, and the broker has a shared effect/receipt
transaction. These changes still need real database and complete browser failure
acceptance. Pending-command recovery, expiry after pruning, and transactional
replay authorization remain open; per-effect deduplication alone does not prove
safe operation replay. Scope includes requester, Site, owner, operation and
generation; expiry must remain valid after downstream Task retention. Complete
Settings/Analyzer/record translation-reset-delete browser and failure acceptance
remains open; the Post recovery result must not be applied to this surface.

## Generic operation recovery: next complete slice

The bounded outcome is one authorized Plugin operation with a durable receipt:
record writes, Task admission and notification outbox reservation commit together;
unknown responses recover that original command. A command migration/RLS owns
scope, requester, owner, operation, payload identity, generation, deadline and
result. OpenAPI/generated clients own HTTP admission; the broker owns effect
permissions and transaction execution; the supervisor owns host-call settlement;
the shared UI owns bounded session-local recovery. No Plugin receives a client.

| Case | Required behavior |
|---|---|
| Exact retry/concurrency/response loss/refresh | Preserve original command/payload; completed authorized replay returns the stored receipt without rerunning callbacks or Tasks. |
| Several Record creations in one command | Bound and distinguish effect identities; independent rows in the same collection must not collide, while retries preserve each identity. The current invocation-only record namespace permits one creation per collection and needs an owning SDK/broker contract. |
| Queue full, invalid output, host failure, timeout or process death | Roll back PostgreSQL effects; seal and drain admitted host work, release connection/resources within bounded lifetimes. A swallowed host error cannot become success. |
| Payload/revision/scope/requester/generation change | Explicit conflict or denial; never substitute current input/settings or adopt another activation. |
| Expiry, pruning and downstream Task cleanup | Immutable deadline still rejects after pruning; completed replay cannot enqueue a Task again when its older dedup row is gone. |
| Capacity or recovery-storage failure | Deny before effects; bounded command count/bytes/cleanup. Corrupt state and ignored storage removal remain explicit recovery states. |
| Permission loss, edited/deleted result or partial recovery | Reauthorize before receipt/effect access; retain unresolved intent and provide review/recovery rather than silently issue another command. |
| Parallel calls and shared pool | Serialize service context changes; preacquire policy/Language/lifecycle locks in writer-compatible order; reserve capacity for ordinary HTTP/readiness. |
| Cache and external work | Stage derived cache changes until commit; failed publication invalidates cache without reexecuting committed effects. Provider/filesystem delivery uses its owning outbox/idempotency contract. |

Supervisor settlement is now implemented and focused checks passed 36/36. The
durable operation command authority and completed-receipt replay are implemented
in migrations 00076-00078 and the shared application service. It persists the
scoped requester, owner, version, generation, request hash, and expiry before
invocation, then returns a validated completed receipt on exact retry. The
atomic broker session is implemented: Record, Task, notification outbox, and
receipt settlement share one fenced transaction, and host calls are serialized
on its client. Keep the current exclusive installation fence
until Task dedup races, lifecycle writer coverage and contention gates are closed;
a shared-reader switch alone would make exact-envelope admission unsafe.

The durable operation recovery cutover is authored and awaiting acceptance.
`plugin-operation-command.ts` owns UUIDv7 syntax, immutable 24-hour expiry and
storage/admission/receipt bounds. OpenAPI requires Plugin version and activation
generation in both command and result; generic Task/record UUIDs remain separate.
Admission, current operation authorization, settings reads, worker host effects
and receipt settlement use one fenced database client. There is no standalone
ledger or optional broker fallback. Failed operations roll back admission;
committed receipts replay without invoking executable code again.

Receipts retain bounded exercised capabilities and final Record witnesses.
Replay rechecks current authorization and record revision/deletion state.
Ordered host effect identities permit multiple creates in one collection.
Cache mutations stay private until commit, expire from their original deadline,
and are disposed on rollback. Publication failure invalidates derived cache
without rerunning committed effects. Keep the exclusive installation fence
until lifecycle writer and measured contention gates justify changing it.

Both application surfaces use one host recovery manager. It persists the exact
original command before admission, scoped by AdminEnvironment requester,
Network, Site and Plugin. Refresh retains original input/settings revision;
expired, retired and removed operation intent remains available for review.
Unavailable/corrupt/full storage and ignored writes/removals fail closed.
Response version/generation are validated before removal; cancellation preserves
intent. Discard requires explicit confirmation. Recovery is session-local;
closing the browser session can remove its locally stored intent.

Migration 00079 refuses a nonempty ledger rather than erasing uncertain commands
or inventing authorization witnesses. Stop old writers and review existing
commands before deployment. The isolated acceptance database was empty when
inspected. This inspection does not prove another deployment is ready.
Migration 00080 enforces completed admission at commit with a deferred constraint
trigger; a transaction may temporarily hold pending admission and roll it back.

Focused browser checks pass 18/18 and corrected server checks pass 34/34. Both
real PostgreSQL commit-guard/rollback/concurrency checks pass. Workspace types,
lint, root tooling (52/52), production build and final full workspace regression
pass: API 1028/1028, web 384/384 and all remaining packages, with zero skips.
Generated OpenAPI types have no drift; catalog checks pass 4/4. Supervisor
fixtures close partially acquired workers and use the existing functional startup
default; explicit timeout/security checks remain intact.
Clean reset/seed applies all 80 migrations and passes forced-RLS/integrity smoke.
Restricted-role receipt lookup, capacity and bounded expiry-selection plans pass
with 4096 rows across 32 requesters: 0.733, 0.907 and 0.853 ms respectively,
using indexes without table scans or disk spill. Fixtures were rolled back.
Rendered recovery, Record witness plans and resource acceptance remain open.

Fresh execution per installed invocation is now authored behind the process
facade, retaining host-owned durable state and nested actions/filters. All six
targets share this boundary. Metadata is bounded and deeply frozen; fresh
registration must match it. Startup, execution, host draining and physical exit
consume the original deadline. Cancellation leaves a reusable release facade;
retirement aborts/drains its active calls. Unproven physical cleanup fails
retirement/shutdown and requires process supervision. Focused checks pass 48/48.
A direct hook probe completed 12 serial calls and 36 calls at concurrency three
under the default 250ms deadline with zero errors: p95 151.8ms and 100.8ms,
respectively, and peak observed child RSS 44.8MiB. All reservations returned to
baseline after close. This small probe does not establish product performance
parity. Web typechecking and OpenAPI parity pass; API typechecking found an
unsupported `toReversed` test call, now replaced with copy/reverse; all 15
workspace typechecks and final API revalidation pass. Explicit affected-file
lint passes. Unrestricted Windows verification on 2026-10-03 passed the physical
supervisor suite (31/31), launcher ownership/restart suite (41/41), all 15
workspace typechecks, production web build and full web regression (385/385).
PostgreSQL 18 clean migration/reset/seed applied through 00081; migration smoke
passed. All 11 seeded query plans passed under `app_runtime` (maximum 42.039 ms,
no disk sort or excessive scan); constrained database resource checks pass.
The final seeded API regression and delivery status are recorded in
[`PROJECT_LOG.md`](../PROJECT_LOG.md). These checks do not establish malicious-code
OS isolation, executable browser UI trust, operating-system reboot, backup
restore or whole-product performance parity.

Installed managed pairing is an additional source-confirmed release blocker.
Baileys returns its artifact while its socket runs up to 120 seconds; the worker
then seals host access and the fresh-child facade stops it. Stateless target
checks do not prove that lifecycle. Reuse the durable Task repository/lease engine
for a Core-owned connection attempt on a separate bounded execution lane; the
current sequential server lane must not stall notification delivery. Keep a fresh
child and authorized host context until final settlement, distinguishing artifact
publication from completion. Revalidate requester authority and release/generation
at every effect, and fence cancellation/disconnect across processes. Platform and
Network pairing cannot use the current Site-only Plugin dispatcher unchanged.
Preserve bounded start-artifact responses, encrypted artifact/input storage,
original expiry and safe interrupted-attempt recovery; no release-wide heap reuse.
Acceptance requires artifact-to-scan-to-credential persistence, lost response,
refresh, concurrent admins, disconnect, revocation, disable/update, queue/storage
failure, lease loss, restart and physical cleanup. Core durable integration is now
authored: migration81 extends existing requester Task authority, a separate bounded
lane preserves notification throughput, input/artifact ciphertext stays in the Task
payload, and each host transaction fences current requester, release/activation,
active Network and owned task lease. Exact repeats recover publication or safe
terminal failure within original expiry. Cancellation waits for physical task
settlement before provider-owned exact attempt cleanup. Worker progress/lifetime
and Baileys integration are authored. Attempt lookup binds original or verified
local replacement channel; replay reads canonical rotated QR/connected status.
Connected-before-artifact is represented through HTTP, OpenAPI, client and UI.
Focused recovery/Core/HTTP checks pass 49/49, Baileys focused lifetime checks
pass 34/34 (broader Baileys evidence remains 48/48), Task regression 16/16 and
browser-component checks 8/8. OpenAPI parity is 213/213. Migration81 is applied
and physical child progress/settlement checks pass. The dialog preserves exact
start input for refresh/local replacement recovery, fetches the current artifact
without restarting and describes transport failure as an unknown outcome.
Real provider pairing and rendered lost-response recovery, operating-system
reboot and resource acceptance remain open; Core and component checks do not
establish those journeys.

Managed provider response validation now uses one Core boundary for compiled and
installed results. It copies only declared fields, enforces published bounds,
keeps status/disconnect channel identity and rejects stale artifacts or nonlocal
mutation results. Inherited reads and new local override channels are preserved.
Unsupported start artifacts are denied before provider execution. Focused checks
pass 22/22; affected-file lint and final API types pass. Channel regression passes
104/106 with two PostgreSQL skips in the earlier restricted environment.
Current seeded full API acceptance is recorded in `PROJECT_LOG.md`.

Launcher ownership recovery now preserves unknown live locks and process
records. Absent/invalid PIDs are stale; permission-denied liveness is unknown/live.
Missing inspection and partial records block launch/stop. Empty WMIC headers
fall through to the existing inspector. Failed-start cleanup persists unverified
records, preserving unrelated pre-existing processes. New liveness/ownership and
cleanup checks pass; focused tooling is 10/11 and root regression is 60/61, with
the native Windows command-line inspection check still failing. Affected-file
lint passes. Actual process-tree/reboot acceptance remains open; the guarded
source does not make native inspection available in this restricted environment.

Interactive operation admission is now authored before acquiring its transaction
client. One process-wide budget caps concurrency and reserves one ordinary pool
slot. Acquisition, authorization/fences, fresh worker execution and settlement
share a five-second default lifetime, including a monotonic expiry check. A
cancelled or expired operation retains its slot through actual rollback/commit
and cache cleanup. Unsettled cleanup closes admission and fails readiness after
bounded grace; late commit results remain uncertain and recover the original
command. Protected resource counters and OpenAPI now describe operation admission
and retained release metadata. Configuration, broker settlement and readiness
checks pass 38/38, including one default-reporter readiness check. Explicit
affected-file lint and generated-client drift pass. All 15 workspace typechecks
and final API revalidation pass; restricted database and rendered overload recovery acceptance remain
open. Short discovery reads and background Tasks keep
their existing owners; no queue, schema or additional dependency is introduced.
The admission-only 10,000-cycle probe returns counters to baseline: p50/p95 batch
means 0.007/0.024ms per cycle and 78ms combined CPU. Before/after RSS was
46.2/49.4MiB; these are not peaks, a soak plateau or whole-product parity.

## Post creation recovery acceptance record

The outcome is an authorized editor recovering one draft creation after an unknown
response, including a browser refresh. Migration00075 owns bounded recovery
metadata; the Post remains the sole content authority. `CreatePost.command_key`
is the HTTP contract, and `post-creation-command.ts` owns deadline/admission
policy and the shared Post JSON body bound (including worst-case escaping).
Create/update/autosave and local creation recovery consume that same bound.
All creation entry points use one session-local command per authenticated
user, Site and editor intent. The current transaction rechecks requester policy
and effective Post-type availability before effects and replay reads.

| Case | Required result and evidence |
|---|---|
| Normal and exact concurrent retry | One committed Post; every exact retry returns its current authorized result. Six independent database clients and production browser flow required. |
| Offline, timeout, response loss and refresh | Retain original payload/key before dispatch; recover that command before applying later edits. Browser network interruption/refresh required. |
| Changed payload or expired key | Conflict; never infer identity from a slug or silently issue another command. Unit and database checks required. |
| Missing/deleted result | Fail closed; retain the command tombstone until expiry. Review existing drafts before explicit new intent. Database and browser checks required. |
| Permission/identity/type revocation | Current same-transaction fences deny creation or replay; no quota consumption or Post effects. Concurrent revocation coverage required. |
| Partial creation/publication | Creation metadata and Post effects commit together. Failed later publication/reconciliation keeps edits and the confirmed Post in context. Browser failure evidence required. |
| Command capacity and storage full | Bounded metadata admission and cleanup; database/file failure rolls back; local command-storage failure prevents dispatch. Injected database/local-storage checks required. |
| Reboot and reconnect | New process/client sees committed metadata; lost response is recovered from canonical HTTP state. Cross-client fixtures alone do not prove actual restart. |
| Queue full and hook failure | Creation introduces no queue. Existing action admission can fail after a durable Post commit; retry recovers the Post and does not repeat the creation action. Owning hook/outbox gates remain separate. |
| Cleanup and recovery | Prune only a bounded expired batch; immutable key expiry prevents recreation after pruning. Explicit user confirmation is required to discard an unresolved local command. |

This slice does not change publishing, translation, block, media, notification or
Plugin data authorities. Their current contracts and cutover acceptance gates
remain required. Restricted database, four-viewport response-loss and actual web-process restart
evidence passed. Remaining failure/lifecycle gates stay open; exactly-once hook
delivery is not claimed.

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

Artifact cleanup must distinguish Platform download/extraction ownership
from Marketplace publisher ownership. The authored cutover now gives Platform
stores `EXTENSION_STORAGE_ROOT` and binds publisher upload/download stores
explicitly to `MARKETPLACE_STORAGE_ROOT`. Media retains `ASSET_STORAGE_ROOT`.
One shared typed validator rejects missing, relative, filesystem-root, equal
or nested paths at Platform startup; publisher startup requires its own root.
There is no old-root fallback or automatic filesystem move. Restore each owner
from a consistent snapshot and validate active/rollback releases before restart.
The authored listener startup also resolves existing ancestors without creating
storage, rejecting symlink/junction equal or nested roots, dangling aliases,
loops and filesystem-root targets. Destructive retention still requires fresh
physical-target checks and reference locks; startup validation alone does not
authorize pruning. Bounded retention and restore/restart acceptance remain
required before deletion can be enabled. Ownership/default-root, configuration
and physical alias cases are authored, unrun. Production
installer clients now have authored process-lifetime ownership so registry
refresh retains live admission; the held-request acceptance case is unrun.
The authored shared HTTP body operation now retains its deadline and admission
through metadata/archive consumption and cancellation settlement. Decoded bytes
are bounded independently from compressed wire lengths; archives stop at their
signed byte ceiling. Invalid or partial bodies never trigger transport replay.
An unresponsive provider fails readiness after bounded cleanup grace and keeps
its physical slot until actual settlement; replacing the process is required.
Body, late-response, cleanup, circuit and all-family metadata cases are authored
but unrun. The authored installation lifetime now also covers graph traversal,
snapshots, archive download, file storage/preparation and guarded database
staging. `EXTENSION_INSTALL_TIMEOUT_MS` defaults to 180,000 ms (50–600,000);
cleanup grace defaults to 1,000 ms (50–5,000). Production Plugin/Theme/Language
families share one process-lifetime admission map with concurrency two (1–8)
through `EXTENSION_INSTALL_CONCURRENCY`; there is no waiting queue. Duplicate
owner/release work coalesces, conflicting/full work fails before another fetch,
and nested HTTP operations await actual settlement before returning the outer
lease. Monotonic checks prevent another phase or a new commit after expiry.
Existing database bounds remain unchanged. A late commit response remains
uncertain and requires the existing exact-release recovery; no rollback is
claimed for an already committed result. Non-responsive work keeps its slot,
fails readiness once and requires process replacement. Unit, all-family phase,
default-reporter and restricted PostgreSQL expiry cases are authored, unrun.
Artifact retention remains unfinished.

The authored installation resource configuration caps distinct signed archive
bytes across each dependency plan before file preparation or database staging.
`EXTENSION_INSTALL_MAX_PLAN_BYTES` defaults to 100 MiB with a 1 MiB–1 GiB range;
an over-budget dependency is rejected before expanding its children. Shared
diamond nodes count once, and the exact ceiling remains admissible. Startup
policy is frozen per client. Public all-family boundary/restart cases are
authored, unrun. A separate `EXTENSION_INSTALL_MAX_EXPANDED_BYTES` ceiling now
reserves validated uncompressed ZIP totals before extraction: default 200 MiB,
range 1 MiB–2 GiB, alongside the existing 100 MiB per-archive limit. Each immutable
release counts once across preparation, cached reuse and race retry. Sequential
inspection/extraction/integrity readers await stream/file cleanup before returning.
Expanded boundary, identity and delayed storage-failure cases are authored, unrun.
These plan limits do not bound retained orphan bytes or total filesystem usage;
retention/global quota, measured admission/deadline overhead and recovery acceptance
remain open.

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

Post/block hints retain source identifiers only inside the host. One read-only
batch projects connected Sites through the existing Network ancestry and exact
Post distribution records; it publishes only a `content` cache hint. Site
availability uses the same projection. Direct distribution changes stay local
to their target, and rare topology changes force fresh authorization and HTTP
resynchronization. No durable event replay or second hierarchy is introduced.

`LIVE_CONTENT_SOURCES` bounds each coalesced source batch (default 32, maximum
256). There is one active lookup and one bounded pending batch per process;
candidate Sites are bounded by connection admission. `LIVE_CONTENT_TIMEOUT_MS`
defaults to 5,000 ms and is bounded from 1,000 to 10,000 ms. Overflow, lookup
failure, deadline, listener loss and shutdown revoke pending hints and require
resynchronization. A lookup retains its slot until actual settlement, including
after its clients disconnect. Unit, restricted PostgreSQL projection/query-plan
and Socket.IO recovery cases are authored and unrun; representative load and
full browser/production recovery evidence remain required.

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
