# Full code audit and remediation plan

**Audit date:** 2026-10-07  
**Branch/baseline:** `feat/node-react-cutover` / `83fb8a6f`  
**Scope:** repository architecture, API/database/security, Core contracts, Web/UI, extensions and Marketplace, operations, tooling, tests, and release evidence.  
**Audit rule:** original findings below describe the baseline source/evidence audit;
implementation status is recorded separately. Remediation now changes application behavior. Captured
verification artifacts under ignored `output/audit/` are evidence to reproduce
and recheck; they do not replace current database, runtime, resource, or browser
acceptance.

## Current implementation status (2026-10-07)

- Implemented limiter saturation sentinel; focused 9/9 and API types pass. Simulator
  concurrency is not live PostgreSQL/RLS acceptance; that gate remains open.
- Marketplace strict Language input and pre-storage release-target authorization
  pass 62 focused tests and package types. Final locked ownership checks remain.
  Aggregate publisher quota and reference-safe orphan recovery remain open; never
  delete a content-addressed object merely because this put reported `created`.
- Production dependency audit now reports **zero advisories** after canonical
  overrides to js-yaml 4.3.2 and brace-expansion 5.0.12, lock regeneration and
  frozen install. Baseline was three high and one moderate, not four high.
- Canonical env parsing, exclusive scaffold reservation/owned rollback, and settled
  writes implemented. Focused tooling 38/38; final scaffold rerun 5/5.
- Admin resource cleanup aborts requests; all eight service read paths propagate
  signals to the existing shared transport. Focused client checks 12/12 and Web
  types pass. Hook/rendered identity-change acceptance remains under verification.
- Semantic TwentyTwentyFive tests are wired into its package script; full workspace
  tests/types/lint/build and response-schema assessment remain open.
- Factory-owned lazy Marketplace database pools, terminal disposal, canonical
  current tenant lookup, construction rollback, pending-listen cancellation and
  duplicate-signal shutdown are implemented. Specific authenticated eligibility
  routes now precede generic public slug routes for all three families. Final
  Marketplace suite 120/120 and package types/diff checks pass; live database,
  publisher process/signals and resource acceptance remain open.
- A2 runtime response validation remains open: read-only inventory found four
  impossible closed-base allOf extensions (BackgroundTaskDetail,
  NetworkSubscriptionSummary, FormDefinition, FormSubmissionDetail) and eight
  OpenAPI 3.1 `nullable: true` usages. Reconcile canonical YAML before generation;
  never silently disable schema keywords or add a second handwritten contract.
  Current transport bounds bytes/UTF-8/JSON/lifetime/cancellation, not JSON shape.
- Existing repository PostgreSQL cluster recovered without reset; canonical
  `node tools/platform.mjs dev` applied pending migrations and started the single
  monolith at 127.0.0.1:3000. Initial authenticated Playwright covered five
  affected screens at 1920/1440/1024/390 (20 checks): HTTP 200, no console errors,
  unexpected failed requests or page/main horizontal overflow; search and Tab
  focus exercised. Evidence: `output/playwright/audit-remediation-results.json`.
  Reloads and available Plan/Type editors checked at all four widths. Delayed
  real member-type reads intercepted in browser confirmed identity-change abort
  at canonical fetch and successful current-data rendering at all four widths,
  with no console errors (`output/playwright/audit-cancellation-results.json`).
  No credentials/auth state persisted. Existing untranslated membership/editor
  text remains an audit finding; save/new-data persistence was not tested here.

Baseline findings below remain historical until their complete gates close.

## Executive summary

The repository has strong architectural intent and substantial bounded/replay-safe implementation: forced RLS migrations, tenant/requester transaction contexts, generated API contracts, bounded upload/recovery paths, and a single Node web/API listener. Root tooling tests pass 68/68 in the captured run, and the final workspace type/lint/parity checks pass. However, the audit found multiple confirmed high-priority correctness/resource defects, several confirmed product or acceptance gaps, and a dependency audit failure that must block release until triaged.

### Release blockers

1. **P1 — PostgreSQL password rate limiting is ineffective after saturation.** The upsert clamps `request_count` at the limit, while admission checks `<= limit`; after the limit is reached, every later request remains allowed for the rest of the window. This is selected whenever `DATABASE_URL` is configured and protects password verification.
2. **P1/P2 — Marketplace release uploads are durably stored before repository target authorization/existence is established.** Invalid or other-owned slugs can leave unreferenced artifacts. Repeating valid uploads can consume the shared publisher storage root and cause storage exhaustion.
3. **P1 security/dependency — production dependency audit reports three high and one moderate advisory (four advisories total).** Affected paths include `js-yaml` through MDX Editor and `brace-expansion` through Fastify static/glob/minimatch. The lockfile/package graph must be upgraded or an explicitly documented, bounded mitigation accepted.
4. **P1/P2 acceptance — no current PostgreSQL, runtime, or authenticated Playwright evidence was available in this audit environment.** No `DATABASE_URL` was inherited and nothing was listening on `127.0.0.1:3000`; source review cannot close those gates.

## Evidence and confidence

### Verification performed

| Check | Evidence | Result/interpretation |
|---|---|---|
| Root tooling tests | `output/audit/root-tests.log:1-79` | **68 passed, 0 failed, 0 skipped**. This is root tooling only, not full workspace acceptance. |
| Reproduction models | `output/audit/reproductions.log:1-2` | Plugin failed-scaffold directory reproduced; limiter model admitted 130/130, explicitly marked model-only. |
| Workspace type check | [`output/audit/types-final.log:1-34`](../output/audit/types-final.log#L1-L34) | **Pass:** all 19 participating workspace projects completed `check-types`. |
| Workspace lint | [`output/audit/lint-final.log:1-4`](../output/audit/lint-final.log#L1-L4) | **Pass:** Web ESLint completed successfully. |
| OpenAPI parity | [`output/audit/parity-final.log:1-2`](../output/audit/parity-final.log#L1-L2) | **Pass:** Node implements 231/231 authoritative operations. |
| Dependency audit | [`output/audit/dependency-audit.json:1-105`](../output/audit/dependency-audit.json#L1-L105) | `pnpm audit --prod --json` found 3 high and 1 moderate vulnerable advisories; command exit was 1. |
| Source review | Evidence locations in findings below | Direct inspection of relevant producers, consumers, migrations, tests, and docs. |

### Not performed / not proven

- No live PostgreSQL integration, migration application, RLS test, query-plan check, or database-backed rate-limit test: `DATABASE_URL` was absent.
- No Node/API listener or browser session was available at the documented local URL (`127.0.0.1:3000`). No replacement server was started.
- No authenticated Playwright run at 1920, 1440, 1024, and 390px; no rendered overflow, keyboard, console, request, persistence, reconnect, or dialog evidence.
- No process-death, reboot, backup/restore, storage-full, or live dependency-failure drill.
- The final verification sequence did not include a full workspace test/build run; only root tooling tests, types, lint, and OpenAPI operation parity are recorded here.
- The root tooling run is not a substitute for `pnpm test:all`, API/PostgreSQL acceptance, build, or browser acceptance. Historical claims in other docs were treated as leads, not current evidence.

## Prioritized gap register

Severity uses P0 (immediate data/security loss), P1 (release-blocking security/correctness/resource issue), P2 (important reliability/product/acceptance gap), and P3 (quality or follow-up gap).

### Confirmed defects

| ID | Severity | Finding and impact | Evidence | Owner | Required outcome |
|---|---|---|---|---|---|
| AUD-001 | **P1** | PostgreSQL password limiter allows indefinitely after saturation. `consumePostgresBucket` increments only while count `< limit` (otherwise leaves it at `limit`) and then accepts `request_count <= limit`. With a database configured, `passwordAttemptLimiter` selects this implementation; `verifyPassword` consumes it before credential verification. This defeats the intended site/client brute-force control. | [`api/src/core/auth/rate-limit.ts:141-148`](../api/src/core/auth/rate-limit.ts#L141-L148), [`api/src/core/auth/rate-limit.ts:159-183`](../api/src/core/auth/rate-limit.ts#L159-L183), [`api/src/http/auth-routes.ts:88-103`](../api/src/http/auth-routes.ts#L88-L103), reproduction [`output/audit/reproductions.log:2`](../output/audit/reproductions.log#L2) | API/security | Make the admission decision from the pre-increment count, or increment to `limit + 1` and reject it. Add database-backed tests for first over-limit request, sustained over-limit requests, concurrent requests, independent site/client buckets, and window reset. |
| AUD-002 | **P1/P2** | Marketplace release services write archive bytes before validating the repository slug in the repository transaction. A submitter can upload a valid archive to a missing or unauthorized target and leave an unreferenced object. The same ordering exists for Plugin, Theme, and Language services. The three stores share one physical publisher root, with no visible aggregate publisher quota/admission control in server construction. Repeated requests can fill disk. | [`marketplace/server/src/service.ts:21-34`](../marketplace/server/src/service.ts#L21-L34), analogous Theme/Language paths at [`marketplace/server/src/service.ts:49-65`](../marketplace/server/src/service.ts#L49-L65), shared root/store construction [`marketplace/server/src/server.ts:40-60`](../marketplace/server/src/server.ts#L40-L60) | Marketplace | Authorize/resolve target before durable put, or guarantee compensating deletion on every rejected transaction. Add owner/tenant checks, publisher and aggregate quotas, duplicate/content-addressed handling, orphan scan/recovery, and tests for missing slug, other owner, repository failure, concurrent duplicate, cancellation, and storage-full behavior. |
| AUD-003 | **P1** | Production dependency graph contains known denial-of-service advisories. `js-yaml@4.3.1` is below patched `4.3.2`; `brace-expansion@5.0.9` is below patched versions for three advisories. These are production dependency paths, not dev-only findings. | [`output/audit/dependency-audit.json:1-105`](../output/audit/dependency-audit.json#L1-L105) | Release/platform | Upgrade and regenerate lockfile, rerun tests/build/audit, and verify transitive paths. If an upgrade is not immediately possible, document exact reachable attack surface and temporary controls with expiry; do not waive silently. |
| AUD-004 | **P2** | Plugin scaffold creation creates the target directory before validating the required explicit MIT license. A failed command leaves an empty directory; retry then fails with `EEXIST`. This is a deterministic partial-scaffold cleanup defect. | [`tools/extension.mjs:28-40`](../tools/extension.mjs#L28-L40), license validation [`tools/extension.mjs:74-76`](../tools/extension.mjs#L74-L76), reproduction [`output/audit/reproductions.log:1`](../output/audit/reproductions.log#L1), test coverage [`tools/extension.test.mjs:25-35`](../tools/extension.test.mjs#L25-L35) | Tooling/extensions | Validate all options before `mkdir`, or remove only the directory created by that invocation on pre-scaffold failure. Add Plugin lifecycle and failed-cleanup tests, including pre-existing directory preservation. |
| AUD-015 | **P1** | Marketplace language listing input validates `locale` and `flag_emoji`, then reuses `extensionInput` without passing those permitted extras. Its strict `inputObject` rejects the same fields, so valid Language create payloads fail. This is a confirmed contract defect, not a reason to weaken unknown-key rejection. | [`marketplace/server/src/service.ts:109-128`](../marketplace/server/src/service.ts#L109-L128) | Marketplace | Compose one strict language schema that permits the required fields and rejects unknown fields. Add valid create, missing/malformed, unknown-key, forbidden-actor, and repository-not-called-on-failure tests. |
| AUD-016 | **P1/P2** | Marketplace tenant resolution caches a rejected Promise indefinitely. A transient first database failure therefore prevents subsequent authenticated requests from recovering without process restart. Successful-resolution invalidation/revalidation must be defined before changing the cache policy. | [`marketplace/server/src/server.ts:286-299`](../marketplace/server/src/server.ts#L286-L299) | Marketplace/operations | Clear rejected cache entries with an identity guard, preserve concurrent coalescing, and specify bounded successful revalidation/invalidation. Test database failure then recovery, concurrent callers, and no wrong-tenant dispatch. |

### Confirmed Web/UI defects and accessibility/product quality issues

| ID | Severity | Finding and impact | Evidence | Owner | Required outcome |
|---|---|---|---|---|---|
| AUD-005 | **P1/P2** | Public post/detail resolution fetches at most 100 posts for non-archive routes, then searches that page in memory. A published post beyond the first 100 can return Not Found. The client route and SSR route both encode this behavior. | Client [`web/src/app/[...sitePath]/page.tsx:25-33`](../web/src/app/%5B...sitePath%5D/page.tsx#L25-L33), lookup [`web/src/app/[...sitePath]/page.tsx:63-67`](../web/src/app/%5B...sitePath%5D/page.tsx#L63-L67), SSR [`web/src/lib/routeData.ts:97-114`](../web/src/lib/routeData.ts#L97-L114) | API/Web | Resolve canonical post routes through a bounded direct-slug/permalink API operation, or paginate deterministically until a bounded contract. Add a >100-post regression and SSR/client parity test. |
| AUD-006 | **P2** | Shared `RemoteDataContainer` renders an error state whenever `error` exists, even when usable cached `data` remains. This discards stale/offline data instead of rendering it with the available stale hint (`isStale`/`isOffline`). Affected public and admin callers can lose usable content during transient refetch failure. | [`core/ui/src/states.tsx:111-149`](../core/ui/src/states.tsx#L111-L149) | Core/Web | Define stale-data precedence: render cached data with a recoverable status when data exists; reserve full error state for no data or permission boundary. Add offline/stale/refetch tests and caller migration. |
| AUD-007 | **P2** | `/me` profile editing has a conflict message but no demonstrated in-place reload/compare path and no unsaved navigation protection. The source retains the local draft on 409 but only tells the user to reload; `MyProfileFieldsWorkspace` does not use the shared unsaved-change hook. | [`web/src/features/profile/MyProfileFieldsWorkspace.tsx:12-35`](../web/src/features/profile/MyProfileFieldsWorkspace.tsx#L12-L35), contrast shared hook [`web/src/components/admin-v2/useUnsavedChanges.ts:8-52`](../web/src/components/admin-v2/useUnsavedChanges.ts#L8-L52) | Web/profile | Add `useUnsavedChanges`, explicit reload-latest/compare/discard flow, revision-aware recovery, and tests for browser navigation, refresh, stale save, retry, and draft preservation. |
| AUD-008 | **P2/P3** | Notification UI bypasses semantic palette tokens in error and unread-count styling, using literal red utility colors while the surrounding component uses design tokens. This risks theme/contrast drift and violates the shared semantic UI contract. | [`web/src/components/notifications/NotificationItems.tsx:90-108`](../web/src/components/notifications/NotificationItems.tsx#L90-L108), [`web/src/components/notifications/NotificationCenter.tsx:65-80`](../web/src/components/notifications/NotificationCenter.tsx#L65-L80) | Core UI/Web | Replace literals with semantic danger/accent tokens, verify contrast in light/dark/high-contrast themes, and run four viewport + keyboard checks. |
| AUD-009 | **P2/P3** | Web audit found broad untranslated public notification/auth/member/membership strings in source paths and incorrect network Profile Fields draft counting/ownership behavior. Exact catalog and count cases still need a focused pass before implementation. | Web audit report from independent review; related Profile Fields state begins [`web/src/features/profile/ProfileFieldsWorkspace.tsx:83-95`](../web/src/features/profile/ProfileFieldsWorkspace.tsx#L83-L95) | Web/i18n/profile | Produce a field-by-field ownership/count contract, add fixtures for inherited/owned fields and empty/saved states, extract all user-visible literals into catalog authority, and test fallback/locale switching. |

### Confirmed tooling/operations and acceptance gaps

| ID | Severity | Gap | Evidence | Owner | Required outcome |
|---|---|---|---|---|---|
| AUD-010 | **P2** | Extension archive inspection reads the entire archive before bounded inspection. This creates avoidable memory pressure for a large input even if downstream archive checks are bounded. | [`tools/extension.mjs:59-70`](../tools/extension.mjs#L59-L70) | Tooling/extensions | Enforce a size limit before read and preferably stream/inspect with bounded compressed/uncompressed budgets. Add oversize, malformed, zip-bomb, cancellation, and storage-full tests. |
| AUD-011 | **P2** | Performance gate is a small loopback smoke: four GET scenarios, status and p95 only. It does not establish authenticated journeys, write/replay behavior, resource ceilings, failure comparison, reconnect, or restart acceptance. | [`tools/performance-gate.mjs:4-44`](../tools/performance-gate.mjs#L4-L44) | Platform/operations | Add named representative journeys, concurrency/resource budgets, error-rate and tail limits, baseline comparison, database/query-plan evidence, and recovery scenarios. Keep loopback and bounded inputs. |
| AUD-012 | **P2** | Readiness per-attempt fetch timeout is `min(2000, timeoutMs)` rather than remaining overall deadline. A final in-flight request can exceed the configured total timeout. | [`tools/wait-for-ready.mjs:9-23`](../tools/wait-for-ready.mjs#L9-L23) | Operations | Use `Math.min(2_000, Math.max(1, deadline - Date.now()))`, avoid starting attempts without remaining budget, and add a timing-bound test. |
| AUD-013 | **P2** | Windows state replacement remains a recovery/atomicity risk: `replaceFileSync` can unlink the destination before rename. The existing root tests cover failure cleanup and retry but not a process kill or power-loss boundary around the replacement. | `replaceFileSync` implementation/call in [`tools/platform.mjs:67-147`](../tools/platform.mjs#L67-L147) | Operations/tooling | Reproduce on supported Windows filesystems, use a same-volume atomic replacement strategy with backup/recovery, or explicitly document the guarantee and test restart after each boundary. |
| AUD-014 | **P2** | CI includes migration/reset, parity, query plans, tests, token drift, types, lint, build, runtime smoke and conditional CodeQL, but does not visibly run authenticated four-viewport Playwright, storage-full/restart drills, or a mandatory dependency audit gate. | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (lines 50-95 and 96-126) | CI/release | Add reproducible Playwright acceptance with a reused authenticated context, dependency audit policy, and serialized fault/recovery jobs; retain no-secret logs and ignored evidence. |

## Product and contract gaps (not necessarily defects)

These are capability gaps relative to the platform plans and acceptance authorities, not claims that existing code is incorrect:

- Extension lifecycle, SDK surface, install/upgrade/disable/remove, browser journeys, reconnect/revocation/saturation, and crash/restart evidence remain incomplete per the cutover plan. See [`docs/26-NODE_REACT_CUTOVER_PLAN.md:16-27`](../docs/26-NODE_REACT_CUTOVER_PLAN.md#L16-L27).
- Forms has source-level replay, draft, attachment, cleanup, and bounded validation paths, but database integration and rendered acceptance cannot be inferred from source. The Form plan explicitly keeps these gates open in [`docs/29-FORM_BUILDER_PLAN.md:193-215`](../docs/29-FORM_BUILDER_PLAN.md#L193-L215) and around notification delivery/database/rendered acceptance.
- Performance/reliability parity requires actual process death, reboot, backup/restore, storage pressure, dependency failure, and comparative measurements; bounded helper tools do not provide that evidence.
- The Marketplace needs an explicit publisher storage policy: per-publisher quota, aggregate quota, retention/orphan recovery, deduplication, and operational metrics. `.env.example` documents a root but no visible publisher quota contract.
- Acceptance must cover the failure matrix: normal, offline, stale, missing, partial, reconnect, retry, duplicate, concurrent, queue-full, storage-full, reboot, timeout, cancellation, dependency failure, authorization, tenancy, malformed input, expiry, and cleanup.

## Remediation plan and dependencies

### Phase 0 — Contain and reproduce (release gate)

**Owners:** API/security, Marketplace, release/platform.  
**Dependencies:** none; use disposable fixtures only.

1. Correct AUD-001 SQL semantics and add focused unit plus PostgreSQL concurrency/window-reset tests.
2. Correct AUD-015 Language schema composition and AUD-016 rejected tenant-cache recovery; add their focused service/concurrency/recovery tests.
3. Change Marketplace submission ordering for all three families; add compensating deletion as a defense-in-depth path.
4. Establish aggregate and publisher storage admission limits and orphan accounting before enabling public submission at scale.
5. Upgrade vulnerable production dependencies and regenerate lockfile; rerun dependency audit.
6. Add the failed Plugin scaffold cleanup regression.
7. Run focused tests and record SQL, storage, dependency, validation, and recovery evidence. No release if any of these remain open.

**Exit gate:** over-limit password attempts are rejected across processes; rejected Marketplace submissions leave no durable object; quota/storage-full behavior is bounded and observable; dependency audit is clean or has an approved, time-bounded mitigation.

### Phase 1 — Correct public read and stale/revision recovery

**Owners:** API/Web/Core.  
**Dependencies:** Phase 0 for shared test fixtures; API contract changes precede Web changes.

1. Add a canonical direct public post lookup or bounded resolver and make SSR/client use the same contract.
2. Update `RemoteDataContainer` stale-data precedence and migrate all callers with explicit offline/stale flags.
3. Implement `/me` in-place reload/compare/discard, unsaved navigation protection, and durable conflict recovery.
4. Fix Profile Fields inherited/owned draft counting and add translation catalog coverage.
5. Replace notification literal colors with semantic tokens.

**Exit gate:** >100-post routes resolve consistently in SSR/client; offline refetch preserves cached data; stale edits preserve drafts and provide compare/reload; keyboard and screen-reader states are verified.

### Phase 2 — Bound all tooling and operational failure paths

**Owners:** Tooling/extensions, operations, CI/release.  
**Dependencies:** Phase 0 dependency policy; Phase 1 contract test conventions.

1. Bound archive bytes before reading and compressed/uncompressed extraction budgets.
2. Fix readiness remaining-deadline handling.
3. Prove or replace Windows state-file promotion semantics and test restart/power-loss boundaries.
4. Expand performance gate with representative authenticated reads/writes, resource metrics, failure comparison, and restart/reconnect checks.
5. Add CI dependency audit, critical browser and fault jobs with serialized database/storage ownership.

**Exit gate:** every bounded helper has oversize/timeout/cancellation tests; CI reproduces all mandatory gates without secrets; performance results include status, tail, resource, and comparison evidence.

### Phase 3 — Complete product and release acceptance

**Owners:** feature owners listed in the acceptance matrix below.  
**Dependencies:** Phases 0–2.

1. Complete extension lifecycle/SDK and Marketplace browser journeys.
2. Apply Forms migration and run PostgreSQL/RLS/query-plan/replay/cleanup suites.
3. Run authenticated Playwright at all four widths with before/after snapshots, keyboard checks, overflow checks, console/request capture, reload persistence, and newly opened dialogs/tabs.
4. Run process death, reboot, backup/restore, reconnect, queue-full, storage-full, dependency-failure, and cancellation drills.
5. Reconcile docs and `PROJECT_LOG.md`; commit only the coherent audit remediation milestone.

**Exit gate:** all matrix rows are evidenced, not merely source-present; remaining P2/P3 items have an owner, deadline, and explicit release decision.

## Acceptance matrix

| Area | Required evidence | Current audit status | Owner/dependency |
|---|---|---|---|
| Authentication/rate limits | PostgreSQL first-over-limit, sustained rejection, concurrent sites/clients, reset; OTP/password/session revocation | **Blocked:** AUD-001 confirmed; no live DB | API/security; Phase 0 |
| Authorization/tenancy/RLS | Cross-network/Site/member/admin/task-worker matrix, forced-RLS queries, malformed IDs, requester context | **Open:** no DB/runtime evidence | API/database; Phase 3 |
| Replay/idempotency | Duplicate and concurrent command/submit/attachment/draft receipts, lost replies and retry | **Partially source-covered; not accepted** | API/Forms/Core; Phases 0/3 |
| Marketplace resources | Invalid/unauthorized slug cleanup, duplicate archive, per-publisher and aggregate quota, full disk, orphan scanner | **Blocked:** AUD-002 confirmed | Marketplace/operations; Phase 0 |
| Attachments/forms | Private object scope, checksum/size, cancellation, expiry/redaction, claimed ownership, purge retry, storage failure | **Source/tests present; DB/rendered gates open** | Forms/API/Web; Phase 3 |
| Migrations | Clean reset, immutable/checked history, irreversible attachment migration, rollback policy | **Not run in this environment** | API/database; Phase 3 |
| Query plans/performance | Canonical list/detail/form/notification queries, RLS plans, p95/p99, resource ceilings, comparison baseline | **Not run; current helper too narrow (AUD-011)** | Database/operations; Phase 2/3 |
| API/OpenAPI/client parity | Generated client drift, operation count, malformed input and error envelope parity | **Operation parity pass:** 231/231; malformed/error-envelope and live client behavior remain open | API/client; Phase 2 |
| Extensions | Plugin/Theme/Language create/check/pack/inspect, partial cleanup, archive budgets, lifecycle/recovery | **Root Theme/Language checks pass; Plugin cleanup defect; lifecycle open** | Tooling/extensions; Phase 0/2/3 |
| Web/UI four viewports | Authenticated Playwright 1920/1440/1024/390, keyboard, dialogs/tabs, overflow, console, requests, persistence | **Not run** | Web/UI; Phase 1/3 |
| Offline/stale/reconnect | Cached render on refetch failure, retry, reconnect resync, stale revision compare | **AUD-006/AUD-007 open** | Core/Web; Phase 1 |
| Operations | `/ready`, `/api/v1/info`, `/login`, cold start, timeout, process death, reboot, log/state recovery | **Source/root tests partial; live evidence open** | Operations; Phase 2/3 |
| Dependencies/security | `pnpm audit --prod`, CodeQL, secret-safe logs, archive DoS tests | **Dependency audit failed with 3 high/1 moderate (4 advisories)** | Release/security; Phase 0 |
| Localization/design | Catalog completeness, fallback, semantic tokens, contrast and responsive layout | **Translation/token findings open** | Web/Core i18n; Phase 1/3 |

## AdonisJS standards adoption decision

The audit adopts AdonisJS's useful engineering outcomes selectively, while
retaining the platform's existing authorities and runtime. The official guides
used for comparison are [HTTP context](https://docs.adonisjs.com/guides/basics/http-context),
[validation](https://docs.adonisjs.com/guides/basics/validation),
[exception handling](https://docs.adonisjs.com/guides/basics/exception-handling),
[authorization](https://docs.adonisjs.com/guides/auth/authorization),
[service providers](https://docs.adonisjs.com/guides/concepts/service-providers),
[application lifecycle](https://docs.adonisjs.com/guides/concepts/application-lifecycle),
[health checks](https://docs.adonisjs.com/guides/digging-deeper/health-checks),
[logger](https://docs.adonisjs.com/guides/digging-deeper/logger),
[scaffolding](https://docs.adonisjs.com/guides/concepts/scaffolding), and
[testing](https://docs.adonisjs.com/guides/testing/introduction).

### Adopt as conventions, in this order

1. **Boundary validation and typed errors.** Reuse strict, bounded schemas at
   Marketplace and API boundaries; keep OpenAPI authoritative for HTTP and
   manifest parsers authoritative for extensions. Normalize invalid input,
   authorization, conflict, artifact, dependency, and unexpected errors at the
   existing server/router boundaries. A VineJS pilot is optional only if it
   demonstrates Node/ESM compatibility, measurable value, and one schema owner.
2. **Explicit context and policy organization.** Create one validated request
   context at the resolver boundary, carrying request ID, trusted tenant scope,
   actor, cancellation, deadline, and authorization scope. Map policy naming and
   deny-by-default tests onto the current RLS transaction context, role service,
   and capability registry; do not add Bouncer or another policy runtime.
3. **Provider-style lifecycle without a container.** Document and test explicit
   `register`/`boot`/`ready`/`dispose` phases in existing factories. Apply this
   first to the Marketplace publisher's startup, rejection recovery, signal
   drain, pool disposal, and partial-start cleanup. The Web launcher already
   demonstrates the desired bounded shutdown shape.
4. **Typed configuration, health, and logging.** Make the canonical environment
   parser authoritative, preserve process overrides and launcher defaults, and
   extend readiness/resource checks without leaking secrets. Retain bounded
   request IDs, low-cardinality metrics, redaction, and generic client errors.
5. **Cancellation and test discoverability.** Propagate `AbortSignal` through
   existing API-client/Query ports, wire omitted semantic package tests, and add
   behavioral lifecycle/validation/recovery suites. Use Playwright only for
   applicable UI changes, with the repository's four viewport and keyboard gates.
6. **Deterministic generators.** Preflight extension identities and publish a
   complete scaffold atomically or roll it back. Test interrupted writes,
   existing destinations, cleanup, and retry. Do not generate parallel contracts
   or compatibility layers.

### Explicit non-adoptions

- No AdonisJS framework migration, second Fastify/HTTP listener, or Edge runtime.
- No Lucid ORM, framework auth/Bouncer, framework queue/storage, or second DI
  container; direct `pg`, forced RLS, transaction-local context, and host-owned
  authorization remain authoritative.
- No duplicate API schema, validator, environment source, API client/query
  cache, gettext/i18n runtime, or extension registry.
- No public Plugin/Theme/Language API or lifecycle change without an owner,
  migration, expiry, and removal criteria.

### Ordered execution plan

- **A0 — P1 containment:** fix the saturated PostgreSQL limiter and Marketplace
  language validator; separately repair cached tenant-lookup rejection. Add
  exact-threshold, concurrency, RLS, valid/invalid schema, repository-not-called,
  and DB-failure/recovery tests.
- **A1 — lifecycle/readiness:** refactor Marketplace startup into injectable,
  testable lifecycle ownership with bounded idempotent shutdown and pool close;
  retain one platform listener and the separate publisher listener.
- **A2 — validation/errors:** pilot strict compiled boundary schemas and typed
  artifact/input classification, then assess runtime response validation at the
  canonical API client. Preserve OpenAPI and manifest authorities.
- **A3 — context/policy/config:** standardize typed request scope and policy
  matrices over RLS/role/capability services; unify environment parsing and
  document trusted proxy provenance before changing client-key behavior.
- **A4 — client/tooling/tests:** add browser cancellation through existing
  transport/query ports, make scaffolding atomic, include semantic Theme tests,
  add Marketplace lifecycle/schema tests, and add applicable rendered acceptance.
- **A5 — reconciliation:** update language catalog documentation, CI/test
  discovery, the documentation index, roadmap status, and `PROJECT_LOG.md` with
  command-level evidence. Keep every unverified gate explicitly open.

### Acceptance matrix for this adoption

| Gate | Evidence required |
| --- | --- |
| P1 correctness | PostgreSQL exact limit+1 rejection, sustained rejection, concurrent site/client buckets, window reset, forced RLS; Marketplace valid language create, malformed/missing/unknown fields, authorization, repository-not-called; tenant lookup DB failure then recovery and coalescing. |
| Boundary and security | OpenAPI/generated-client parity; typed 400/401/403/404/409/429/503 mapping; malformed archive versus unavailable storage; authorization/tenancy/replay/idempotency and no secret leakage. |
| Lifecycle/resources | Startup and partial-start cleanup; SIGINT/SIGTERM stop-admission/drain; idempotent bounded shutdown; pool/server/artifact disposal; readiness failure/recovery; no leaked sockets/timers/clients. |
| Client/tooling | Abort on identity change/unmount/out-of-order response; timeout/size/cancellation/retry; interrupted scaffold leaves no partial root and retry works; bucket retention/capacity measured before cleanup design. |
| Full repository | Focused tests, workspace tests, types, lint, build, migration/query-plan, dependency/security and resource gates; package scripts must include semantic tests. |
| Browser and operations | Existing launcher probes `/ready`, `/api/v1/info`, `/login`; Marketplace health and graceful shutdown; applicable authenticated Playwright at 1920/1440/1024/390 with keyboard, overflow, console/request, and reload evidence. |
| Documentation | Index row, owning-authority reconciliation, concise log result, and no stale catalog/lifecycle guidance. |

## Audit limitations and interpretation rules

- Line references identify inspected source evidence at audit time; they are not a substitute for running the behavior.
- The `output/audit/reproductions.log` limiter result is an executable model of the SQL CASE, explicitly **not** live PostgreSQL acceptance.
- Existing planning documents may state prior passes. They remain historical unless the current run has matching evidence; this report does not promote them to current acceptance.
- Original findings describe the audit baseline. Only the separate current implementation status records fixes; partial tests do not close their full acceptance gates.
- A source-presence test, API-only test, or framework build does not close rendered UI, tenancy, database, recovery, or resource acceptance.
