# Project readiness and developer onboarding audit

Audit date: 2026-09-30. Source baseline: `7a660f2`, initially clean worktree.
Audience: developers installing and extending Platform. This is an evidence and
delivery plan, not a claim that all product flows have passed end-to-end acceptance.
Implementation authorities remain migrations, OpenAPI, compiled registries, typed
configuration, and code. Older completion notes are historical evidence only.

## Readiness decision

The repository has substantial working infrastructure and extension tooling, but
the documented fresh-clone journey is not yet a dependable self-service onboarding
path. Fix setup and verification first. A supported developer pilot is materially
smaller than completing the general-purpose extension SDK, community product, or
mobile application; those must have separate acceptance milestones.

The audit covers setup, runtime/data/auth, public and administrative browser
surfaces, extension development/distribution, background work, verification, and
operational recovery. Source findings below distinguish confirmed contract/tooling
gaps from failure hypotheses that still require fault-injection evidence.

## Module inventory

Source counts: 72 `web/src/app/**/page.tsx` files, 57 API SQL migration files
(highest sequence 00058), and three Marketplace migrations. Counts describe
source files, not usable journeys, coverage percentages, or production readiness.

| Module | Current evidence and remaining acceptance |
|---|---|
| Installation and runtime | Node 24/pnpm 11, one Next/API listener, managed launcher and resource profiles exist. Fresh environment/provisioning/bootstrap journey is incomplete; see D1-D3. |
| Identity and authentication | Password/OTP/session flows exist. Initial developer identity relies on fixture setup; no production user-create/invite/register contract found. Auth is not user provisioning. |
| Networks, Sites, roles, tenancy | Schema, management operations, forced-RLS primitives, hierarchy tests and scoped administration exist. Repeat clean-install, restricted-role and cross-tenant acceptance for the current revision. |
| Content, pages, taxonomy, comments, fields | API and administration surfaces exist. Acceptance still needs full author/edit/conflict/publish/translation/permission flows, not just route presence. |
| Block editor and design system | Typed block tree, editor, semantic UI and Theme renderers exist. Public rendering tests are omitted by the web test command; advanced builder promises remain outside a verified SDK. |
| Assets/media | Bounded asset operations and metadata/file persistence exist. Crash/storage-full/orphan reconciliation and large-object resource acceptance remain open (R3). |
| Forms Plugin | Compiled registry and API/browser implementation exist. Include author/publish/submit/duplicate/invalid/disabled-Plugin journeys in reference acceptance. |
| Profile Plugin | Directory, member detail, values/privacy API and social-connection code exist, including migration 00058. Browser self-edit/export/erase consumers and canonical Me journey are missing; active Profile ownership must be reconciled. |
| Memberships Plugin | Compiled registry, repositories/services and browser feature folder exist. Verify plan/eligibility/entitlement/expiry/retry behavior; do not infer commerce/payment completeness. |
| Notifications and provider connections | Inbox, encrypted outbox, mail/SMS/WhatsApp/push transport contracts and managed connections exist. Valid keys/provider configuration, client push enrollment, preferences and live delivery evidence remain separate gates. |
| Tasks and schedules | PostgreSQL durable queue, deduplication, claims, retry and heartbeat code exist. Capacity, terminal retention and lease/crash accounting need closure (R1-R2). |
| Plugin framework | Three compiled built-ins: Forms, Profile, Memberships. Isolated Marketplace Plugin protocol and WhatsApp artifact exist. Generic business-Plugin registrars and resumable cleanup are not complete (E3-E4). |
| Themes and Admin Themes | Two compiled Site Themes and Core production Admin Theme; declarative assets and validation exist. Reserved/non-rendering Theme features must remain explicit in developer promises. |
| Languages and translations | English/Bangla and catalog/build checks exist. Independent extension-domain catalog coverage and several actual rendered strings remain incomplete. |
| Marketplace | Separate server/client, signed attestation, dependency validation and deterministic archives exist. A local signed publish/install/upgrade/recovery walkthrough is not the same as pack success. |
| Customiser and UI parity | Preview/context selection exist. Some navigation is not URL-addressable and shared styling/catalog rules are violated in source (U2). |
| Search and operations | Public post search and scoped directory queries exist. Global community search, broader protected metrics, backup/restore and sustained fault/load evidence remain work. |
| Moderation, Community, Forums, Messaging | Absent from current compiled built-in registry; planned Plugin modules, not finished features. |
| Mobile | Framework-neutral generated-contract client exists; no native application delivered. Remains a later client of the same API. |

Primary inventory evidence: `api/db/migrations/`, `api/openapi/openapi.yaml`,
`api/src/core/plugins/registry.ts`, `api/src/core/public-runtime.ts`,
`web/src/app/`, `web/src/features/`, `web/src/themes/registry.ts`,
`core/api-client/src/mobile.ts`, and the package manifests.

## Ordered findings and closure criteria

P0 blocks a dependable developer onboarding path. P1 blocks declaring the relevant
developer workflow complete. Production/community risks remain explicit even when
they are outside a bounded local developer pilot.

| ID / priority | Evidence and impact | Complete closure |
|---|---|---|
| D1 / P0 | `README.md` copies `.env` then calls `pnpm db:migrate`; `api/package.json` runs plain Node and `api/scripts/migrate.mjs` reads only `process.env`. The launcher alone loads the file. A fresh shell does not execute the documented path successfully. | Shared environment-loading authority for operational commands; a clean-shell walkthrough without hidden exports on supported OSes. |
| D2 / P0 | README assumes roles/database already exist; `.env.example` omits the separate migration URL required by operations. Normal migrations do not create the initial seeded Site/admin. No tracked provisioning/Compose recipe found. | Portable, explicit disposable DB provisioning; restricted runtime role and separate migration role; safe idempotent local bootstrap, repeat install and partial-install recovery without destructive reset. |
| D3 / P0 | `.env.example` has invalid cryptographic placeholders, no configured delivery provider and OTP echo disabled. `tools/platform.mjs` doctor checks TCP/envelope/file/Corepack but does not establish usable Site/auth/storage/key readiness and marks Node ready unconditionally. | Secure local key generation without outputting secrets; supported local sign-in; actionable, bounded doctor checks and correct exit status for missing/invalid dependencies. |
| V1 / P0 | Profile test contains ambiguous `.mts` generic arrow `async <T>` at `api/src/plugins/profile/connection-service.test.mts:18`; previously logged type failure remains in source. | Current owner resolves type gate, verifies the entire Profile slice and reconciles its active claim. Do not bypass the root build/type gate. |
| V2 / P1 | `.github/workflows/ci.yml` executes API plus root tests, not all workspace tests. Web's explicit test globs omit `components/public/*.test.mts`; Twenty Twenty-Five's package test script builds its artifact but omits `src/block-theme.test.mts`. | Test-discovery audit, root plus all intended package suites, explicit release gates, no silent omissions, and truthful reporting of DB skips. |
| V3 / P1 | CI token step filters `@platform/design-tokens`; actual token generation belongs to `@platform/theme-community` and root `check:theme-tokens`. Runtime smoke backgrounds the launcher then immediately makes one readiness request. | Use the owning token gate; bounded startup polling with early process-failure detection; preserve one-listener smoke. |
| V4 / P1 | No committed authenticated Playwright acceptance runner found; README uses an unpinned CLI download. Configuration exists but is not automated acceptance. | Reproducible free/open-source Playwright tooling and representative setup/extension/admin flows at all four required viewports, including roles, state recovery, keyboard, overflow and console/network checks. |
| E1 / P1 | `tools/extension.mjs` creates scaffold destination before all family-specific validation; invalid options can leave a directory that prevents retry. | Validate first; atomic owned staging/cleanup; cover existing destination, invalid inputs, interruption, storage-full and retry. |
| E2 / P1 | `extension pack` calls builders directly. Plugin builder parses manifest but package-version parity is in separate `check-manifest.mjs`. | Shared complete pre-pack validation; mismatched package/manifest, missing assets, stale catalogs, unsafe paths and interrupted writes fail consistently without a misleading artifact. |
| E3 / P1 | `docs/19-PLUGIN_DEVELOPMENT.md` acknowledges Core composition/OpenAPI edits for compiled operations; generic settings/routes/admin/cache registrars remain planned. | Keep initial onboarding explicitly bounded to supported models; complete generic owner-scoped registrars and one end-to-end reference business Plugin before promising arbitrary extension without Core edits. |
| E4 / P1 | Plugin guide requests durable cleanup progress; `lifecycle.ts` callback returns `void | Promise<void>` and ledger removal follows callback completion. Typed resumable progress is not established. | Resolve documentation/type-contract mismatch with the owning Plugin work; specify durable retries, interruption, file/DB partial cleanup and retained audit/legal records before claiming resumable uninstall. |
| E5 / P2 | Theme guide marks `theme.json` reserved and parts/patterns/styles non-rendering; Language guide acknowledges missing independent extension catalogs and incomplete stale/context/domain coverage. | Honest supported-feature matrix immediately; separately finish declared Theme behavior and catalog identity/coverage with reference extensions. |
| U1 / P1 product | Self-value/export/erase hooks exist in `core/api-client/src/index.ts` but have no web consumers; member detail is read-only and no `/me` page exists. | Profile owner delivers authorized/revision-aware self-service, translations, safe privacy operations and refresh/deep-link/browser acceptance. |
| U2 / P1 parity | `CustomiserWorkspace.tsx` keeps sections in local state and a fixed 300px rail; `FieldSchemaBuilder.tsx` contains raw colors/sizes and literal labels; `MemberProfile.tsx` emits English Yes/No. | Generic primitive/design-authority fixes, URL section state, catalog strings and parity acceptance; source observations are not claimed as rendered audit passes. |
| U3 / P1 rendered | Authenticated Theme workspace screenshots show long Bangla lifecycle actions compressing the title and clipping within the card at 390px; nested-overflow detection also flags 1024px and 1440px. `ThemesWorkspace.tsx:44` combines an overflow-hidden card and an unwrappable, shrink-0 action row. Member navigation's accessible notification label also exposes literal `{count}` in the snapshot (`NotificationCenter.tsx:65` translation call). | Repair shared extension-card/action composition and interpolation authority; rerun all extension families, locale/appearance/viewport and keyboard states. Do not hide overflow to pass the metric. |
| P1 / production | OpenAPI admin users collection is GET-only; repository-wide user inserts found only in fixtures/tests, and OTP service sends only to existing identities. | Owned secure bootstrap/invite/provisioning journey before real customer/member onboarding; developer fixture bootstrap does not satisfy this. |
| R1 / production | Task scheduler creates new time-bucket rows; completion retains rows; no terminal-task/attempt retention or queue admission policy found in `api/src/core/tasks/`. | Typed bounded capacity/retention with safe deduplication retention, backpressure, cleanup, metrics and sustained-load/storage-full evidence. |
| R2 / production | Tasks have a fixed 120s batch lease; worker executes sequentially without per-task deadline/renewal; attempt count advances on failure, not crash/reclaim. Notification work can exceed a lease under configured batch/driver bounds. | Verify and repair multi-worker/reboot semantics with fencing, bounded execution/renewal and crash attempt accounting; demonstrate no duplicate unsafe effects and bounded retries. This is a source-supported risk, not a reproduced incident. |
| R3 / production | `api/src/core/admin-assets-network/assets.ts` writes durable file before metadata; interruption can leave an orphan and cleanup failure is logged without durable reconciliation. | Persistent cleanup/reconciliation using existing authorities, storage-full/crash/DB-failure evidence and metadata/file backup consistency. |
| R4 / production | Backup guidance exists, but no tracked restore drill/automation found; performance gate targets short read workloads and query-plan script uses fixed small fixture projections. | Measured backup/restore, representative RLS query plans, bounded resource/soak, shutdown/restart and provider failure drills with explicit recovery objectives. |

## Fastest responsible onboarding plan

Estimates are engineering effort, not measurements or fixed delivery promises.
Assume stable scope, an experienced implementer, available review, Node/PostgreSQL
access, and cooperation from the active Profile owner. Work on independent files
may proceed in parallel; shared schema/build/browser work stays serialized.
Re-estimate after the first fresh-machine walkthrough and every completed gate.

| Milestone | Scope and owner role | Dependency | Effort / exit gate |
|---|---|---|---|
| A: supported developer pilot | Setup owner: D1-D3. Verification owner: V1-V4. Extension tooling owner: E1-E2. Include the current supported extension boundaries and baseline examples. | Reconcile exact file claims and current build blocker first. | 6-10 person-days; clean Windows/Linux clone -> authenticated local Site -> validated supported extension, complete regression/build, one-listener smoke and rendered acceptance. |
| B: self-service developer beta | SDK/docs owner with reviewer: complete reference Plugin, Theme and Language; signed local Marketplace exercise; dependency upgrade, failed activation, restart, deactivation and actual supported uninstall; troubleshooting and measured walkthrough. | A; resolve E4 contract mismatch for any advertised cleanup promise. | Additional 5-8 person-days; a second developer succeeds using only committed instructions and reproduces failure/recovery paths. |
| C: complete agreed extension SDK | Framework owner: E3-E5, generic contribution APIs, owned resumable cleanup, declared Theme/catalog capabilities, integration and conformance examples. | A/B, approved bounded capability list, resolved authority conflicts. | Additional 20-35 person-days; every advertised capability has a working reference and lifecycle/security/recovery/browser evidence. Re-estimate if capability scope grows. |
| D: production foundation | Core/operations owners: P1 and R1-R4; real provisioning, safety/privacy, provider/key lifecycle, least privilege, backup/restore, capacity and observability. | A; can overlap independent C work. | Provisional 10-20 person-days, low confidence until fault/restore baselines; production gate stays closed until evidence passes. |
| E: community product | Plugin owners: finish Profile -> Moderation safety -> complete connections/block interaction -> Community groups/activity -> Forums -> Messaging; then global search/preferences/push integration. | Canonical order in `23-COMMUNITY_PLATFORM.md`; D before real rollout. | Discovery/estimation milestone first. No credible total date without bounded requirements for these absent modules; estimate each complete slice before starting it. |
| F: native mobile | Client owner using existing generated contract. | Stable accepted API/browser journeys. | Separate scope and estimate; do not delay developer onboarding for it. |

With one full-time implementer, A is approximately 1-2 working weeks and A+B about
2-4 working weeks. Two implementers with non-overlapping ownership may target A in
4-7 working days and A+B in 7-12 working days, including review; this is a planning
scenario, not a guaranteed speedup. A+B+C totals 31-53 person-days (roughly 7-11
working weeks for one implementer). Production hardening and absent product
modules are excluded from that SDK total.

Post-fix onboarding targets to measure: authenticated local Site within 30 minutes,
then first supported extension exercised within another 60 minutes, excluding
prerequisite installation and dependency downloads. Record those external times
separately. Repeat with a warm dependency cache, a clean environment and a second
developer. Offline installation needs cached dependencies and a documented clear
failure when they are missing; do not promise offline first-time downloads.

## End-to-end acceptance matrix

| Journey | Required normal and recovery evidence |
|---|---|
| Clone/configure | Supported versions, fresh shell, missing/invalid variables, denied paths, interrupted install, cached offline install, missing-cache explanation; no secrets in output. |
| Database/bootstrap | Empty DB, repeat run, interrupted migration, checksum drift, unavailable DB/reconnect, restricted runtime role, no cross-tenant access, no reset of existing data. |
| Launch/sign in | `/ready`, `/api/v1/info`, `/login` on one listener; bounded readiness wait, wrong/expired/replayed auth, outage recovery, logout/session expiry and restart. |
| Create an extension | Each family scaffold/check/pack; invalid names/paths/options, missing assets, version mismatch, stale catalog, existing destination, storage-full/partial write and safe retry. |
| Install/use/update/remove | Signed artifact and dependency graph; role/scope enforcement, duplicate request, unavailable Marketplace, stale revision, failed activation/upgrade compensation, restart, retained data and explicit cleanup completion. |
| Use UI and translations | Refreshable URLs; loading/empty/denied/missing/conflict/error/success; language fallback/override/reset; required viewport/keyboard/overflow/console/network checks. |
| Operate and recover | Queue saturation, timeout, duplicate/replay, worker crash/lease expiry, provider reconnect, storage-full, backup/restore and bounded memory/query behavior. |

Apply the full acceptance record in `09-ROADMAP.md` to each implementation slice.
For this documentation/audit change, product repair is planned rather than silently
included. A passing documentation gate does not close any product finding.

## Verification record

Checks below ran against source baseline `7a660f2` with only this audit/rule
documentation changed. Node 24.18.0 and pnpm 11.20.0 were available. The configured
runtime and migration database endpoints refused connections. Recovery used a new
loopback PostgreSQL 18.6 cluster on port 55439, with an isolated disposable database;
the configured database and existing Profile cluster were not changed. Integration
fixtures used its setup role; live runtime and additional query plans used a
non-superuser, non-BYPASSRLS login granted only the existing `app_runtime` role.

| Gate | Observed result |
|---|---|
| Documentation links/encoding and `git diff --check` | Passed. |
| OpenAPI parity, generated client drift, Theme token drift | Passed; 194/194 operations implemented. Operation presence does not prove every product journey. |
| Root tools | Passed 47/47. |
| Configured recursive workspace regression | Passed; API 651/651 with zero skips, web 296/296, UI 48, extensions 15, fields 34, i18n 6, API client 7, Marketplace client 12, Marketplace server 35 and WhatsApp 35. Language/Theme package checks also passed. Discovery omissions remain V2. |
| Omitted existing tests invoked explicitly | PublicPostBlocks and Twenty Twenty-Five renderer source tests passed 2/2. These source assertions are not rendered acceptance. |
| Shipped extension `check:release` scripts | All passed; Bangla coverage checked 921 literal messages. This does not close runtime/domain translation gaps. |
| Workspace lint | Passed without reported warnings. |
| Workspace types and root production build | Both failed at Profile `connection-service.test.mts:18`, TS7060. No source fix or waiver applied; V1 remains open under the existing owner. |
| Supplemental isolated web build | Passed compilation and 61 generated build entries. Next deliberately skips type validation here; this provides browser audit artifacts and does not replace the failed root gate. |
| API and Marketplace migrations | All 57 API files plus three Marketplace files applied; disposable reset/seed and independent migration smoke passed. |
| PostgreSQL envelope and query plans | Passed configured constrained envelope and 11 fixture plans; repeated plans under restricted runtime role passed, largest observed execution 9.458ms. Small-fixture evidence does not establish production-size capacity. |
| One-listener runtime | `/ready`, `/api/v1/info`, `/login` returned 200; smoke passed 11 Site authorities and 80 post requests (p95 289ms). |
| Browser auth HTTP smoke | Passed cross-Site authorization/session flow against disposable fixtures. |
| Bounded read performance | Four scenarios, 100 requests each at configured concurrency eight, all HTTP 200; p95 health 140.2ms, readiness 115ms, info 16.7ms, posts 304.9ms. Not a soak, write workload or production SLA. |
| Playwright navigation | Authenticated once in an in-memory context; Plugins, Themes, Languages and members visited at 1920x1080, 1440x900, 1024x768, 390x844. All 16 navigations returned 200, no login redirects or console/page errors, no document horizontal overflow, keyboard Tab focused links. Before/after snapshots and screenshots are under ignored `output/playwright/readiness-audit-20260930/`. U3 remains a rendered defect. |
| Request cancellation | Browser recorded `net::ERR_ABORTED` during bootstrap/prefetch/navigation, including member links and language/session queries. These were cancellations, not recorded server-error responses; duplicate-fetch/cancellation behavior still needs flow-specific diagnosis and cannot be counted as a clean zero-failed-request gate. |

The first browser attempt failed because the isolated runtime lacked Marketplace
trusted signing keys even though readiness/info/login returned 200. Generating an
ephemeral public trust key and restarting the audit-only runtime restored auth;
the private key was not retained. This reinforces D3: readiness alone does not
prove a usable developer configuration. No production keys or provider sends were
used. Browser authentication state was never written to disk.

Not executed: clean Linux setup, actual developer onboarding stopwatch, complete
role/locale/appearance/state browser matrix, extension install/upgrade/uninstall
mutations, live provider delivery, disk/queue saturation, reboot/lease fault
injection, representative production-size plans, sustained soak, and backup/restore.
These remain explicit plan gates. The documentation audit is complete; the product
is not certified end-to-end ready or defect-free. Audit runtime/cluster are stopped.
Automatic approval review rejected deletion of the isolated build/database artifacts
with "blocked by policy"; they remain under ignored `web/.next-readiness-audit/`
and `output/readiness-audit-20260930/`, alongside local audit helpers. No generated
artifacts, logs, database data, or browser evidence are included in this commit.

## Coordination and documentation reconciliation

The pre-existing Profile claim remains active and owns its implementation and
canonical community status. Source now includes social-connection code although
older roadmap/status prose calls it the next slice. Ask that owner to reconcile
status based on current evidence; do not overwrite the claim or mark it complete.
`23-COMMUNITY_PLATFORM.md` also retains a code -> focused-test loop; the stronger
complete-slice-before-tests rule in `AGENTS.md` and `09-ROADMAP.md` governs future
work. Reconcile that paragraph with the Profile owner in its owned change.

The Plugin uninstall guide/type mismatch is recorded as E4; no new cleanup
authority or behavior is selected by this audit. Resolve it before dependent SDK
work. Temporary machine state and old audit dates must not become product truth.
