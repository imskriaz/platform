# Operations

Requires Node.js 24, pnpm 11, PostgreSQL 18, and untracked `.env`. `DATABASE_URL` is the canonical PostgreSQL runtime endpoint (including host and port). Schema-changing commands prefer `MIGRATION_DATABASE_URL`, when configured, for the dedicated deployment role; both URLs must target the same database. Use a non-superuser runtime role in `app_runtime` without `BYPASSRLS`; never grant it migration privileges just to apply schema changes.

Live PostgreSQL integration tests require `DATABASE_URL` to target an explicitly disposable database with the fixture/setup privileges required by the test. A production-style RLS-restricted runtime role is expected to fail those setup operations; never grant it broader access just to make tests pass.

Run `platform doctor`, `pnpm db:migrate`, then `npm run dev` or `npm start`; use `platform status|logs|stop`. `db:reset` is only for an exactly confirmed disposable database. Startup opens the Node listener before migration work. Migration failures abort startup and clean up newly started, verified processes; unknown process ownership is preserved. Connections and migration waits are bounded. `/ready` verifies the complete applied migration inventory, PostgreSQL and the worker; startup also probes `/api/v1/info` and `/login`.

`PLATFORM_URL` identifies central administration independently of tenant Site URLs. Its origin binds the first active primary database Site without changing that Site's identity or stored URL. Other origins use database Sites and aliases when `MULTISITE=true`; false or unset selects the same first Site without changing database data. The launcher-owned dotenv refresh is bounded and retains the last complete values during missing or partial publication. API routing refreshes without restarting Node. Development permits the validated canonical hostname in Vite's Host guard; changing that hostname requires a dev restart. Build promotion uses atomic rename and preserves recovery backups on failure.

The launcher reads `.env` with Node's native parser from a regular file bounded
at 64 KiB; symbolic links, invalid UTF-8 and changed reads fail safely. Explicit
process variables take precedence. Launcher-issued `PLATFORM_ENV_REFRESH_KEYS`
tracks only file-owned routing values; environments without that metadata retain
their exported values. Publish all file-owned routing keys together. Missing,
partial or invalid snapshots retain the previous authority and retry after
250 ms. No credential values appear in loader errors.

`node tools/platform.mjs help`, `extension help` and `api-feature help` work
before environment loading, listener startup and process locks. Generated
external-directory examples use the originating checkout; set
`PLATFORM_REPOSITORY_ROOT` to the current checkout after moving it.

Diagnostics contain only an event, canonical request/operation IDs, status and
bounded duration. `LOG_LEVEL` defaults to `info` (`info|warn|error|silent`);
`LOG_MAX_EVENTS_PER_SECOND` defaults to 256 (1–4096), and
`LOG_MAX_BUFFERED_BYTES` to 65536 (1024–1048576). Saturated or broken sinks drop
diagnostics without blocking requests or adding retries. Request completion is
recorded after body EOF; cancellation and stream failure retain the original
request ID and sent HTTP status. A sent 200 status alone does not prove delivery.

The shared Web listener establishes password-admission client identity from
Fastify's socket address and `TRUSTED_PROXY_HOSTS` (default `127.0.0.1,::1`).
It replaces `X-Forwarded-For` with the resolved address and removes `X-Real-IP`
before API dispatch. An untrusted socket peer cannot choose its partition using
forwarding headers; a trusted chain stops at its nearest untrusted address.
Configure only actual proxy addresses/subnets and have the edge overwrite or
safely append its observed client address. Direct access from a trusted proxy
address has that proxy's authority. Internal Request dispatch has no socket and
must receive host-established forwarding metadata; it is not another listener.
Missing or invalid resolved addresses share the existing unattributed partition.
Client addresses stay out of diagnostics; Site admission remains authoritative.

PostgreSQL password admission keeps the existing 120/minute Site and 20/five-minute
client limits. New inserts are capped at 4,096 client buckets per Site plus its Site
bucket; existing clients remain usable without evicting active rejection windows.
After admitted Site checks, cleanup examines at most 4,097 primary-key candidates
and deletes at most 64 clients whose five-minute window has ended. The requesting
client and Site buckets are preserved; existing Site locking serializes admission
and cleanup across processes. Older excess rows drain in these batches, and dormant
Sites reclaim rows when admission resumes. Capacity denial uses the existing 429
contract with a 300-second retry; database failures roll back the whole admission.
PostgreSQL constructor windows cannot exceed five minutes. This is a per-Site
envelope, not a global storage limit or scheduled deletion guarantee.

pnpm is the pinned workspace installation/verification tool. The checked-in
`pnpm-workspace.yaml` uses pnpm's hoisted linker, so the repository and developer Plugin
workspaces install through one root `node_modules` tree instead of duplicating
the same packages in every extension. Keep developer Plugins under one of the
workspace roots in `pnpm-workspace.yaml`; `pnpm install` then links them into
that shared tree. Corepack and Turbo are not required by the runtime launcher.
Production compilation launches the existing Node build worker directly under
the resource profile and 15-minute deadline. Shortcut setup removes an old pnpm
wrapper only when its bytes match the launcher's generated file; unrelated
commands remain intact.

After a clean checkout, run `corepack pnpm install` once from the repository
root. Use `--offline` only when the pnpm store already contains every locked
package; a missing store entry fails the install without changing source. If
the shared tree is deleted or becomes stale, rerun the same root install rather
than installing inside an individual Plugin. Runtime and release archives never
include `node_modules`.

The launcher preserves a live startup lock or process record when ownership
cannot be inspected, including permission denial. Restore process inspection
and rerun the command; verify the recorded PID and full command before recovering
an orphaned lock. Empty inspection is not evidence of exit. Failed-start cleanup
retains unverifiable records instead of silently starting another process.

Queue Retry/Replay controls cannot regenerate managed connection attempts.
Raw replay of Plugin-authority Tasks is also rejected; use their owning feature
so requester, release, generation and original deadline remain authoritative.

Notification-worker heartbeat and shutdown markers publish through bounded atomic
rename retries. Replacement never removes the accepted destination first; failed
publication preserves that marker until its normal expiry and cleans only its
owned temporary file. Missing, stale, malformed or foreign markers fail closed.

Notification-worker signals start the existing ten-second stop deadline immediately,
including during pending startup or loop work; repeated signals cannot extend it.
Startup checks cancellation between dependencies. Operator drain retains the current
batch's task deadlines and cancellation grace; it stops admission without aborting
that batch. Once drain settles, disposal has ten seconds. A stuck forced stop or
disposal retires isolated Plugin children and exits unsuccessfully; the launcher
owns process replacement. Cleanup failures remain failures and preserve their causes.

## Coding preferences

Installed execution budgets are owned by `supervisor-configuration.ts`.
`PLUGIN_MAX_RELEASES` bounds retained metadata facades (default 256, maximum
1024); each descriptor is bounded at 1 MiB. Idle facades retain no child.
`PLUGIN_MAX_RELEASE_INVOCATIONS` bounds concurrent invocations per release
(default 16), while global invocation, starting-worker, physical-worker, heap
and host-operation bounds still apply. One invocation uses one fresh child;
startup and cleanup count against the caller's original deadline. Failed physical
cleanup fails shutdown/retirement; the process supervisor must reap the tree.
Heap reservations are limits on V8 old-space, not an RSS or OS sandbox claim.

Interactive Plugin transactions use `operation-admission.ts` before acquiring a
database client. `PLUGIN_OPERATION_CONCURRENCY` defaults to 2 (1–16), capped at
the configured pool size minus one; a one-connection pool cannot admit these
operations. There is no waiting queue. `PLUGIN_OPERATION_TIMEOUT_MS` defaults
to 5000 (100–60000), covering acquisition, authorization/fences, cold worker
startup, effects and receipt settlement. `PLUGIN_OPERATION_CLEANUP_GRACE_MS`
defaults to 1000 (50–5000) after cancellation/expiry. Unsettled cleanup retains
its slot, closes admission, fails readiness and requires process replacement.
The protected resource snapshot reports active operations and admission state.
An unknown commit response must recover the original command; it is not proof
of rollback. Short discovery reads and background Tasks retain their owning
request/queue budgets.

Managed pairing uses the existing durable Task queue on the separate `connections`
lane. `CONNECTION_TASK_CONCURRENCY` defaults to 2 (1–8), capped at pool size minus
one; a one-connection pool cannot run this lane. `CONNECTION_TASK_LIFETIME_MS`
defaults to 120000 (1000–120000); `CONNECTION_ARTIFACT_WAIT_MS` defaults to 10000
(100–15000), `CONNECTION_TASK_POLL_MS` to 250 (100–1000), and
`CONNECTION_CANCEL_WAIT_MS` to 6000 (100–15000). Input/artifacts are encrypted under
the existing vault and Task retention/capacity. An accepted attempt runs once;
exact repeats recover its publication or safe terminal failure until original
expiry. Reboot cannot silently regenerate a running attempt. Disconnect cancels
and waits for settlement before exact provider-owned lease cleanup. Requester,
release, activation, Network and task lease are fenced on each host effect.
Migration 00081 and physical child progress/settlement checks pass. Real provider
pairing, rendered recovery and OS reboot/restore remain required in the cutover
plan; see `PROJECT_LOG.md` for current full regression evidence.

Session feedback that changes how work should be done is a durable project preference, not a one-off note. Record the preference in `AGENTS.md`, name its generic target (rule, workflow, or authority), and apply it consistently across future sessions; keep task-specific details in the log or issue context.

All repository work targets one clean current state. Remove superseded code and data paths in the same change; do not retain compatibility aliases, bridges, dual reads/writes, deprecated routes, fallback variables, wrappers, or parallel old/new behavior. A compatibility exception exists only when the user explicitly approves its owner, expiry, and measurable removal criteria.

An in-scope runtime, dependency, data, or verification failure is a recovery task: diagnose and repair its shared cause through the safest authorized path, then rerun the affected gate. Escalate only when recovery is exhausted or explicit destructive/external authorization is required; do not weaken or skip acceptance checks.

Back up PostgreSQL, `ASSET_STORAGE_ROOT`, `EXTENSION_STORAGE_ROOT`, and `MARKETPLACE_STORAGE_ROOT` together. Media bytes, Platform-downloaded/extracted extensions, and Marketplace publisher bytes have separate owners. Configure absolute directories without equality or nesting. Platform startup validates all three; the standalone Marketplace explicitly binds its upload and download stores to its publisher root. Never commit secrets, dumps, stored files, logs, caches, or builds. Keep secrets and key rotation bounded; follow `AGENTS.md` delivery gates. Local builds, typechecks, tests, browser audits, and runtime profiles may use available PC CPU/RAM and safe parallelism for throughput, while stateful migrations, runtime cutovers, and browser contexts remain serialized.

The storage cutover uses no fallback to the former shared directory. Stop writers, capture a consistent database/files snapshot, restore publisher bytes to `MARKETPLACE_STORAGE_ROOT` and validated Platform archives/extracted releases to `EXTENSION_STORAGE_ROOT`, and verify every active/rollback release before starting the replacement. The source snapshot stays intact for recovery; do not recursively move or prune a shared publisher directory from Platform references. Missing bytes fail closed and must be recovered from the snapshot or a verified signed release. Authored listener startup resolves existing ancestors and rejects physical alias overlap, dangling/looping aliases and filesystem-root targets without creating storage. Configuration/alias coverage, bounded orphan retention and restore/restart acceptance remain unverified gates in the cutover plan.

Marketplace releases require an Ed25519 attestation. `MARKETPLACE_SIGNING_KEY_ID` and `MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64` belong only on the central Marketplace process. API installers receive `MARKETPLACE_TRUSTED_SIGNING_KEYS`, a JSON object containing 1-8 key-id to base64 SPKI public-key entries. Rotate by adding the new public key to every installer, deploying the new private key/id to Marketplace, and removing a retired public key only after its releases are no longer installable. Migration `00010_signed_release_attestations.sql` quarantines every pre-cutover unsigned submitted or approved release; publishers must submit a new version, and there is no unsigned fallback.

Apply Marketplace migrations through its separate `marketplace_schema_migrations` history after Core migrations, using the dedicated `MIGRATION_DATABASE_URL` when configured. Cutover `00012_marketplace_publisher_authority.sql` corrects misplaced Plugin Language columns and admits current eligible publishers under forced RLS. It aborts transactionally when existing Plugin metadata needs review, a key cannot be released, a slug collides with `submissions`/`submission-access`, or Language metadata cannot be recovered unanimously from canonical release manifests. Stop publisher writers and back up the database and publisher files. For misplaced Plugin fields, review/export their values before an explicitly approved owner transaction drops those two columns' NOT NULL constraints and clears only their reviewed obsolete values; preserve Plugin entries and release references, then retry the clean cutover. Recover Language metadata from verified manifests and reconcile conflicting evidence or reserved identities through an explicitly reviewed repair before retrying; never delete entries, truncate identities, invent locale/flag defaults, or disable RLS. A failed cutover leaves the previous schema/data intact. Publishers use the same validated `MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY` for service eligibility and transaction-local RLS admission; owners cannot review their own submissions through publisher permissions.

For Marketplace query-plan evidence, use a disposable PostgreSQL database populated with representative Plugin, Theme, and Language entries and the normal RLS role. Capture `EXPLAIN (ANALYZE, BUFFERS)` for: an unfiltered directory page, a status/owner-filtered page, a full-text search page, an exact approved release lookup, and the latest approved stable/beta release lookup. Confirm the directory indexes are selected, approved-release lookups use the release entry/channel index or a primary-key path, and there are no unexplained sequential scans, spills, lock waits, bad estimates, or excess round trips. Owned PostgreSQL 18.6 acceptance covers 2,000 entries and 4,000 approved releases per family: 24 cases/36 actual `app_runtime` plans, maximum 22.444 ms, no spills or observed blocking at 20 ms sampling. Rare search returns 20 matches with bounded RLS scans; identical owner controls select GIN, consistent with [PostgreSQL security-barrier rules](https://www.postgresql.org/docs/18/rules-privileges.html). Keep forced RLS intact. Ignored evidence is `output/adonis-implementation/marketplace-query-plans.json`; these SQL fixtures establish neither production-volume performance nor archive/signature trust.

Repository delivery should use available sub-agents when work has independent, non-overlapping ownership and parallel execution materially reduces completion time. The primary agent reconciles every contribution and remains responsible for architecture, reliability, security, code/work quality, complete verification, and the final commit; parallelism never relaxes an acceptance gate.

Repository-required development, UI, and design tools must be free/open-source and reproducible from documented project inputs. Account-bound, credit-backed, proprietary, or machine-local tools may assist a developer only when optional; they cannot be the sole way to build, edit, verify, or release the product unless the user explicitly approves that dependency and a portable fallback is documented.

Set `PLATFORM_UPDATE_USER_ID` to an existing Platform administrator account to enable the bounded automatic extension update check (every 15 minutes, at most 10 staged updates per run). Stable releases are the default; beta updates require the extension's explicit `update_channel = beta` policy. Checks never overlap within the worker, rotate across Plugin/Theme/Language families and installation keys, reject downgrades, and validate all database identifiers before remote or SQL work.
