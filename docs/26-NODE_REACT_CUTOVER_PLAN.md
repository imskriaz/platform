# Node and React cutover acceptance

This is the remaining acceptance authority for the authored Node/Fastify and
React/Vite cutover. The [architecture decision](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md)
owns comparative criteria; [operations](10-OPERATIONS.md) owns deployment and
recovery commands. Historical implementation phases and test receipts remain in Git.

## Implementation status

The single-listener Node/React runtime, independent extension packages, operation
receipts, fresh-child execution, task/asset recovery and bounded admission are
authored. Scoped PostgreSQL, browser and process-restart evidence exists. The
whole cutover is **not accepted for release**; those results do not establish full
SDK/lifecycle coverage, provider delivery, malicious-code isolation, reboot,
backup/restore or whole-product performance parity.

The rollback control point is `cutover-next-baseline-20261001`. Verify that tag and
its deployable artifact before relying on it. Do not create a permanent dual
runtime, compatibility bridge or second HTTP/schema/business authority.

| Area | Remaining acceptance |
| --- | --- |
| Extension SDK | Reconcile advertised settings, roles/Post types, cache/media/requester notifications, Tasks, records, blocks/widgets/shortcodes and owner catalogs with complete independent Plugin/Theme lifecycle and browser journeys. |
| Operations/recovery | Rendered durable-command recovery, Record witness plans, overload isolation and lifecycle-writer/contention evidence. Retain current exclusive installation fence until those gates justify replacement. |
| Managed pairing | Real provider artifact-to-scan-to-credential persistence and rendered lost-response recovery; revocation, update/disable, expiry, concurrent admins, lease loss, restart and physical cleanup. |
| Live transport | Restricted-role projection/query plans, cross-Site isolation, revocation/reconnect, saturation, cross-process/restart and representative load/browser acceptance. |
| Storage/resources | Aggregate quotas, reference-safe orphan retention, restore consistency, held-request admission and installation/body/expanded-byte deadline/cleanup cases. Authored unrun cases require execution. |
| Release | Representative comparison, OS reboot/backup restore, full security/resource/browser gates and reproducible combined regression. |

## Durable operation recovery

One fenced transaction owns command admission, Record writes, Task admission,
notification outbox reservation and completed receipt. The command scope includes
requester, Network/Site, owner, operation, version, activation generation, exact
payload identity and immutable expiry. No optional broker fallback or standalone
ledger may bypass that transaction. Failed work rolls back; exact completed replay
returns the authorized receipt without executing Plugin code again.

`plugin-operation-command.ts` owns UUIDv7 admission, 24-hour expiry and bounded
storage/receipts. Ordered host-effect identities distinguish several creates in
one collection. Replay rechecks current capabilities, Record revision/deletion
witnesses and activation. Cache changes remain private until commit and expire
from their original deadline; failed publication invalidates derived cache without
repeating committed effects.

The shared session-local recovery manager persists original command/input/settings
revision before admission, scoped to requester and tenant. Refresh/cancellation
retains intent; malformed/full/unavailable storage and ignored writes/removals fail
closed. Validate response version/generation before clearing intent. Retired,
expired or removed operations require review; explicit discard is confirmed.
Closing the browser session may remove local recovery state.

Migration `00079` refuses a nonempty older ledger: stop old writers and review
uncertain commands before deployment. An empty acceptance database does not prove
a different deployment is ready. Migration `00080` enforces completed admission at
commit with a deferred constraint trigger.

Interactive admission occurs before transaction acquisition. Its process-wide
budget reserves an ordinary pool slot; acquisition, authorization, execution and
settlement share the five-second default lifetime. Cancellation retains capacity
through actual settlement/cleanup. Cleanup that cannot settle closes admission,
fails readiness after bounded grace and requires process replacement. A late commit
is uncertain; recover the original command instead of claiming rollback.

## Post creation boundary

Migration `00075`, `CreatePost.command_key` and `post-creation-command.ts` own
bounded creation recovery; the Post remains the sole content authority. Shared
body limits include worst-case escaping across create/update/autosave/recovery.
Current requester/Post-type fences apply to effects and replay reads.

Restricted PostgreSQL, four-viewport committed-response-loss and actual web-process
restart drills recovered one Post. Keep confirmed identity/revision through later
update or cleanup failure, preserve translated Post identity, and reject corrupt
recovery before network admission. Exact revision equality governs receipt adoption;
a newer canonical read takes authority. Expiry/tombstones survive bounded pruning.
New-draft/discard decisions remain explicit. These results do not establish
exactly-once hooks or unrelated Plugin-operation recovery.

## Execution and managed connections

All installed targets use a fresh child. Frozen descriptors must match startup
registration; startup, execution, host draining and physical exit consume one
original deadline. Retirement aborts/drains active calls; unproven cleanup fails
retirement/shutdown and requires supervision. No release-wide executable heap reuse.

Managed pairing must keep its authorized child/context until final settlement;
artifact publication is not completion. Core uses the existing durable Task/lease
authority on a separate bounded lane, preserving notification throughput. Inputs
and artifacts stay encrypted with original expiry. Every effect fences current
requester, scope, release/activation, active Network and owned lease. Platform and
Network pairing cannot use a Site-only dispatcher unchanged.

Exact retry recovers current rotated artifact/connected status or safe terminal
failure. Bind lookup to the original or verified local replacement channel;
cancellation waits for physical settlement before exact provider attempt cleanup.
Compiled and installed results share one Core projection/validation boundary.
Reject unsupported/stale artifacts and nonlocal mutation results; retain inherited
reads and new local override behavior. Real provider/rendered acceptance remains open.

## Storage and installation bounds

| Authority | Constraint |
| --- | --- |
| Platform/publisher/media | Separate `EXTENSION_STORAGE_ROOT`, `MARKETPLACE_STORAGE_ROOT`, `ASSET_STORAGE_ROOT`; no fallback or automatic moves. Validate absolute distinct nonnested physical paths, including junction/symlink aliases, loops and dangling targets. |
| Installation lifetime | `EXTENSION_INSTALL_TIMEOUT_MS`: 180,000 ms default, 50–600,000 range; cleanup grace 1,000 ms, 50–5,000 range. All phases and nested HTTP settlement share the lease. |
| Admission | `EXTENSION_INSTALL_CONCURRENCY`: two by default, 1–8 range; shared process-lifetime map, no waiting queue. Exact owner/release duplicates coalesce; conflicts/full capacity reject before another fetch. |
| Plan archive bytes | `EXTENSION_INSTALL_MAX_PLAN_BYTES`: 100 MiB default, 1 MiB–1 GiB range; distinct signed dependency releases count once; reject before expanding over-budget children. |
| Expanded bytes | `EXTENSION_INSTALL_MAX_EXPANDED_BYTES`: 200 MiB default, 1 MiB–2 GiB range; reserve validated ZIP totals before extraction, retaining the 100 MiB per-archive bound. Count each immutable release once across reuse/races. |

Frozen client policy and monotonic expiry checks prevent new phases/commit after
expiry. Keep admission through actual body/stream/file cleanup; bound decoded bytes
independently of compressed length. Invalid/partial bodies never cause transport
replay. Unresponsive work retains its physical slot, fails readiness and needs
process replacement. A late commit response uses exact-release recovery.

Startup path checks do not authorize deletion. Retention requires fresh physical
target checks, reference locks and bounded orphan/quota accounting. Plan ceilings
do not bound retained filesystem totals. Restore each storage owner consistently
with metadata, active releases and rollback artifacts before restart.

## Live content projection

One read-only batch projects connected Sites through existing Network ancestry and
exact Post distribution. Source IDs stay inside the host; clients receive `content`
cache hints. Distribution changes stay target-local; topology changes require fresh
authorization and HTTP resynchronization.

`LIVE_CONTENT_SOURCES` defaults to 32, maximum 256; one active lookup and one bounded
pending batch exist per process. Candidate Sites are connection-admission bounded.
`LIVE_CONTENT_TIMEOUT_MS` defaults to 5,000 ms, range 1,000–10,000. Failure, overflow,
expiry, listener loss or shutdown discards hints and requires resync. The lookup
retains its slot through actual settlement even after client disconnect.

## Comparative HTTP measurement

Run `node tools/compare-runtime.mjs` against pinned loopback origins. Supply
`COMPARE_OLD_URL`, `COMPARE_NEW_URL`, `COMPARE_OLD_REVISION`, `COMPARE_NEW_REVISION`
and optional canonical `COMPARE_OLD_HOST`/`COMPARE_NEW_HOST`. `COMPARE_SCENARIOS`
is a JSON array of `{path, authenticated}` GET scenarios. Auth uses environment-only
`COMPARE_IDENTITY`/`COMPARE_PASSWORD`; cookies stay in memory and logout is required.
Never retain credentials, cookies or response bodies.

Defaults: 40 requests/scenario/target, three alternating rounds, concurrency four,
five-second request timeout, 60-second total deadline, 2 MiB response limit.
Configuration enforces upper bounds. Reports contain numbered scenarios, sampled
response equivalence, bytes/errors and latency deltas. Reviewed whole-product
equivalence is identified by `COMPARE_EQUIVALENCE_SHA256`; missing equivalence,
transport/auth/cleanup failure or unequal responses makes the run inconclusive
(exit 1).

Earlier paired samples had mixed tail latency and working-set results. No stable
resource/performance parity conclusion was accepted. Repeat complete equivalent
workloads with CPU/RSS, database, browser, extension/live and recovery attribution;
retain all trials. Sampled GET equality alone cannot select a frontend.

## Remaining delivery and acceptance

1. Reconcile exact source/evidence and current ownership for every open row; finish
   its complete normal/recovery slice before testing. Do not repeat accepted fixes.
2. Finish independent SDK/Theme/provider/operation/live/storage journeys, preserving
   OpenAPI, RLS, catalogs, previews, immutable releases and typed resource bounds.
3. Run focused checks, full workspace regression/types/lint/build and applicable
   migration/OpenAPI/catalog/security gates under the [engineering rules](28-ENGINEERING_RULES.md).
4. Complete restricted PostgreSQL plans/resources, four-viewport authenticated
   browser flows, soak, overload and actual process/OS reboot/restore drills.
   Include lost responses, concurrency, expiry, queue/storage-full, denial,
   cancellation and dependency failure with bounded cleanup and safe retry.
5. Accept comparative criteria from the architecture authority, deploy in isolation,
   rehearse migration/restore/rollback and remove obsolete runtime/build authority
   coherently. Reconcile owning guides and compact verified results before release.

Completion requires every in-scope gate and recovery owner, reproducible evidence,
no material unexplained regression and no parallel production authority. Publishing
this document does not close release acceptance.
