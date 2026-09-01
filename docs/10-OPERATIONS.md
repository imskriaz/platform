# Operations

Requires Node.js 24, Corepack, PostgreSQL 18, and untracked `.env`. `DATABASE_URL` is the canonical PostgreSQL runtime endpoint (including host and port). Schema-changing commands prefer `MIGRATION_DATABASE_URL`, when configured, for the dedicated deployment role; both URLs must target the same database. Use a non-superuser runtime role in `app_runtime` without `BYPASSRLS`; never grant it migration privileges just to apply schema changes.

Live PostgreSQL integration tests require `DATABASE_URL` to target an explicitly disposable database with the fixture/setup privileges required by the test. A production-style RLS-restricted runtime role is expected to fail those setup operations; never grant it broader access just to make tests pass.

Run `platform doctor`, `pnpm db:migrate`, then `npm run dev` or `npm start`; use `platform status|logs|stop`. `db:reset` is only for an exactly confirmed disposable database.

## Coding preferences

Session feedback that changes how work should be done is a durable project preference, not a one-off note. Record the preference in `AGENTS.md`, name its generic target (rule, workflow, or authority), and apply it consistently across future sessions; keep task-specific details in the log or issue context.

All repository work targets one clean current state. Remove superseded code and data paths in the same change; do not retain compatibility aliases, bridges, dual reads/writes, deprecated routes, fallback variables, wrappers, or parallel old/new behavior. A compatibility exception exists only when the user explicitly approves its owner, expiry, and measurable removal criteria.

An in-scope runtime, dependency, data, or verification failure is a recovery task: diagnose and repair its shared cause through the safest authorized path, then rerun the affected gate. Escalate only when recovery is exhausted or explicit destructive/external authorization is required; do not weaken or skip acceptance checks.

Back up PostgreSQL, `ASSET_STORAGE_ROOT`, and `MARKETPLACE_STORAGE_ROOT` together. Never commit secrets, dumps, stored files, logs, caches, or builds. Keep secrets and key rotation bounded; follow `AGENTS.md` delivery gates. Local builds, typechecks, tests, browser audits, and runtime profiles may use available PC CPU/RAM and safe parallelism for throughput, while stateful migrations, runtime cutovers, and browser contexts remain serialized.

Marketplace releases require an Ed25519 attestation. `MARKETPLACE_SIGNING_KEY_ID` and `MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64` belong only on the central Marketplace process. API installers receive `MARKETPLACE_TRUSTED_SIGNING_KEYS`, a JSON object containing 1-8 key-id to base64 SPKI public-key entries. Rotate by adding the new public key to every installer, deploying the new private key/id to Marketplace, and removing a retired public key only after its releases are no longer installable. Migration `00010_signed_release_attestations.sql` quarantines every pre-cutover unsigned submitted or approved release; publishers must submit a new version, and there is no unsigned fallback.

For Marketplace query-plan evidence, use a disposable PostgreSQL database populated with representative Plugin, Theme, and Language entries and the normal RLS role. Capture `EXPLAIN (ANALYZE, BUFFERS)` for: an unfiltered directory page, a status/owner-filtered page, a full-text search page, an exact approved release lookup, and the latest approved stable/beta release lookup. Confirm the directory indexes are selected, approved-release lookups use the release entry/channel index or a primary-key path, and there are no unexplained sequential scans, spills, lock waits, bad estimates, or excess round trips. Live evidence is currently pending because this checkout has no usable `DATABASE_URL` or `MIGRATION_DATABASE_URL`.

Repository delivery should use available sub-agents when work has independent, non-overlapping ownership and parallel execution materially reduces completion time. The primary agent reconciles every contribution and remains responsible for architecture, reliability, security, code/work quality, complete verification, and the final commit; parallelism never relaxes an acceptance gate.

Repository-required development, UI, and design tools must be free/open-source and reproducible from documented project inputs. Account-bound, credit-backed, proprietary, or machine-local tools may assist a developer only when optional; they cannot be the sole way to build, edit, verify, or release the product unless the user explicitly approves that dependency and a portable fallback is documented.

Set `PLATFORM_UPDATE_USER_ID` to an existing Platform administrator account to enable the bounded automatic extension update check (every 15 minutes, at most 10 staged updates per run). Stable releases are the default; beta updates require the extension's explicit `update_channel = beta` policy. Checks never overlap within the worker, rotate across Plugin/Theme/Language families and installation keys, reject downgrades, and validate all database identifiers before remote or SQL work.
