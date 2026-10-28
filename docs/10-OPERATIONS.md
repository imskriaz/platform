# Operations

## Install, startup and ownership

Use Node.js24, pinned pnpm11, PostgreSQL18 and untracked `.env`. Run root
`corepack pnpm install`, `node tools/platform.mjs doctor`, `pnpm db:migrate`, then
`node tools/platform.mjs dev`. Production `start` is explicit; launcher owns
atomic bundle promotion/backups. Use `status|logs|stop`; probe `/ready`,
`/api/v1/info`, `/login`. Readiness checks the complete migration inventory,
PostgreSQL and worker. Connections/migrations/builds have bounded waits; the
production build worker has a 15-minute deadline.

`DATABASE_URL` owns the runtime endpoint. Schema commands prefer
`MIGRATION_DATABASE_URL` for a dedicated role on the same database. Runtime is
non-superuser `app_runtime`, no `BYPASSRLS` or migration grants. Integration tests
need an explicitly disposable fixture-capable database; never broaden production
runtime privileges for setup. `db:reset` requires exact disposable-target confirmation.

One hoisted root `node_modules` serves declared workspace Plugins. Reinstall from
root if stale/deleted; `--offline` works only with every locked store entry.
Runtime/release archives exclude dependencies. Launcher needs neither Corepack
nor Turbo to run. It deletes a generated wrapper only on byte equality.

Startup opens the listener before migrations; failure cleans only verified owned
processes. Preserve locks/process records when inspection is denied/unknown;
restore inspection and verify PID/full command before orphan recovery. Empty
inspection does not prove exit. Never start another process by discarding an
unverifiable lock.

`help`, `extension help`, `api-feature help` work before env/listener/locks.
External-directory examples retain originating checkout; after moving, set
`PLATFORM_REPOSITORY_ROOT`.

## Routing and environment

`PLATFORM_URL` bootstraps central admin by selecting an active primary root Site.
Migration 117 stores that Site's ID as the platform identity; its current URL is
then read from the Site row, so changing the Site in Platform → Sites keeps the
same identity and updates routing/navigation together. If no saved identity is
available, central admin uses the bootstrap URL and stable primary-Site fallback.
`MULTISITE=true` resolves other origins through Sites/aliases; false/unset uses
the same preferred Site without data changes.
API routing and development host admission refresh without Node restart. Each
development document/asset request and Vite websocket upgrade verifies its
hostname against `active_site_resolution` (active Sites/Networks, primary URLs, aliases and
redirects). Only concurrent lookups coalesce; no successful-host cache survives
the lookup. Unknown hosts return 403 and database failure/capacity/timeout returns 503;
localhost/IP development access retains Vite's defaults. No hostname allowlist or
deployment-URL exception is needed.
Vite HMR shares the monolith listener and retains Vite's websocket token check.

Dotenv uses Node's native parser: regular file, ≤64KiB, valid UTF-8, stable read,
no symlink. Process exports win. Launcher-issued `PLATFORM_ENV_REFRESH_KEYS`
identifies only file-owned routing keys; publish those together. Missing/partial/
invalid snapshots retain last authority and retry after 250ms. No credential
values in errors; environments without refresh metadata retain exported values.

## Diagnostics and password admission

Diagnostics contain only event, canonical request/operation IDs, status and bounded
duration. `LOG_LEVEL=info` (`info|warn|error|silent`);
`LOG_MAX_EVENTS_PER_SECOND=256` (1–4096), `LOG_MAX_BUFFERED_BYTES=65536`
(1024–1048576). Broken/full sinks drop diagnostics, never block/retry requests.
Completion follows EOF; cancellation/stream failure preserve request ID/sent status.
A sent 200 does not prove body delivery.

Fastify resolves password-admission client identity from socket plus
`TRUSTED_PROXY_HOSTS` (default `127.0.0.1,::1`), replaces `X-Forwarded-For`, removes
`X-Real-IP`; trusted chains stop at nearest untrusted peer. Configure actual proxy
addresses/subnets only and overwrite/safely append observed edge addresses.
Trusted-address direct access has proxy authority. Internal dispatch requires
host-established metadata; missing/invalid identity shares unattributed admission.
Never log client addresses; Site admission remains authoritative.

Password limits: 120/minute/Site, 20/five-minutes/client; ≤4096 client buckets plus
Site bucket. Existing windows are never evicted. After Site admission, inspect
≤4097 PK candidates/delete ≤64 expired clients, preserving requester/Site buckets
under the Site lock. Dormant Sites reclaim on next admission; this is not global
storage/scheduled deletion. Capacity returns 429/300s retry; DB failure rolls back.
Constructor windows cannot exceed five minutes.

## Workers and Plugin budgets

Typed configuration/code owns actual limits. Queue management cannot regenerate
managed connection attempts or raw-replay Plugin-authority Tasks; use owning
features to retain requester/release/generation/original deadlines.

Heartbeat/shutdown markers use bounded atomic rename retries, preserving accepted
destination on failure/expiry and cleaning only owned temp files. Missing/stale/
malformed/foreign markers fail closed. Notification signals start a fixed 10s stop
deadline even during startup; repeated signals never extend it. Drain stops
admission while current batch retains deadlines/grace, then disposal gets 10s.
Stuck stop/disposal retires children and exits unsuccessfully; launcher replaces
process. Cleanup failure remains failure.

| Authority | Bounds and recovery |
| --- | --- |
| `supervisor-configuration.ts` | `PLUGIN_MAX_RELEASES=256` (max1024), descriptor ≤1MiB; idle facades have no child. `PLUGIN_MAX_RELEASE_INVOCATIONS=16`; global invocation/start/physical-worker/heap/host-operation bounds still apply. Fresh child per invocation; startup/cleanup spend original deadline. Physical cleanup failure requires supervisor reaping. Old-space limits do not establish RSS/OS sandbox. |
| `operation-admission.ts` | `PLUGIN_OPERATION_CONCURRENCY=2` (1–16), capped at pool−1, no waiting queue; pool1 cannot admit. `PLUGIN_OPERATION_TIMEOUT_MS=5000` (100–60000) covers acquire/auth/fences/start/effects/receipt. `PLUGIN_OPERATION_CLEANUP_GRACE_MS=1000` (50–5000). Unsettled cleanup retains slot, closes admission/fails readiness and requires replacement. Protected snapshot shows active/admission; unknown commit requires original-command recovery. |
| Managed connection lane | Existing encrypted vault/Task storage, `CONNECTION_TASK_CONCURRENCY=2` (1–8), cap pool−1; pool1 cannot run. `CONNECTION_TASK_LIFETIME_MS=120000` (1000–120000), `CONNECTION_ARTIFACT_WAIT_MS=10000` (100–15000), `CONNECTION_TASK_POLL_MS=250` (100–1000), `CONNECTION_CANCEL_WAIT_MS=6000` (100–15000). Accepted attempt runs once; exact repeats recover original publication/failure until immutable expiry. Reboot cannot regenerate it. Disconnect waits for settlement before provider lease cleanup. Fence requester/release/activation/Network/task lease at each effect. |

Real provider pairing, rendered recovery and OS reboot/restore remain separate
[cutover gates](26-NODE_REACT_CUTOVER_PLAN.md); old receipts are not substitutes.

## Storage backup and cutover

Back up PostgreSQL, `ASSET_STORAGE_ROOT`, `EXTENSION_STORAGE_ROOT` and
`MARKETPLACE_STORAGE_ROOT` consistently, including required keys. Use absolute,
non-equal/non-nested roots: media, Platform archive/extracted releases and central
publisher bytes have different owners. Startup resolves ancestors and rejects
physical alias overlap/dangling/looping aliases/filesystem roots without creating
storage; standalone Marketplace binds upload/download to publisher root.

Stop writers and capture DB/files snapshot. Restore publisher bytes to Marketplace
root and validated Platform releases to extension root; verify every active/
rollback release before restart. No old-directory fallback. Preserve source
snapshot; never recursively move/prune shared publisher data from Platform refs.
Missing bytes require snapshot or verified signed release recovery. Alias coverage,
bounded orphan retention and restore/restart acceptance remain cutover gates.

## Marketplace trust and migrations

Ed25519 attestation required. Only Marketplace has `MARKETPLACE_SIGNING_KEY_ID`
and `MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64`; installers receive
`MARKETPLACE_TRUSTED_SIGNING_KEYS` (JSON, 1–8 id/base64-SPKI entries). Rotate by
installing new public key everywhere, switching Marketplace key/id, then retiring
old public key only after its releases cease installability. Migration00010
quarantines unsigned pre-cutover submissions/approvals; submit a new version,
never unsigned fallback.

Apply separate `marketplace_schema_migrations` after Core, using dedicated migration
URL. Migration00012 publisher-authority cutover aborts transactionally on misplaced
Plugin metadata, unreleasable key, reserved `submissions`/`submission-access` slug
or inconsistent Language manifests. Stop publisher writers/back up first. Recovery:

- Review/export obsolete Plugin fields; only an explicitly approved owner
  transaction may drop their two NOT NULL constraints and clear reviewed values.
  Preserve entries/release refs and retry the clean migration.
- Recover Language metadata from verified unanimous manifests; reconcile conflicts/
  reserved identities through reviewed repair. Never delete entries, truncate
  identities, invent locale/flag defaults or disable RLS. Failed cutover preserves
  schema/data.
- Use the same validated `MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY` for service and
  transaction-local RLS admission. Publisher permissions cannot review own submissions.

Query-plan acceptance uses disposable representative Plugin/Theme/Language data
under normal RLS: unfiltered and status/owner directory, full-text search, exact
approved release and latest stable/beta. Confirm bounded index/PK paths; investigate
scans, spills, lock waits, estimates/round trips without weakening forced RLS.
SQL fixture results do not establish production-scale or signature/archive trust.

## Automatic updates

Set `PLATFORM_UPDATE_USER_ID` to an existing Platform administrator. Worker checks
every 15min, ≤10 staged updates/run, non-overlapping and rotating families/keys.
Stable default; beta requires explicit `update_channel=beta`. Reject downgrades
and validate DB identifiers before remote/SQL work.

Delivery, tool licensing, secrets, ownership and verification policies remain in
[AGENTS](../AGENTS.md) and [engineering rules](28-ENGINEERING_RULES.md).
