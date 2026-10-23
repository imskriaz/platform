# AdonisJS developer experience adoption plan

**Decision date:** 2026-10-10. **Status:** implementation published; twelve Codex walkthroughs complete. Codex repeat-verification improvement accepted (2026-10-11); further families require complete scoped acceptance.

**Planning review:** 2026-10-11. Source present in the worktree is not an accepted
milestone. The concrete first pilot and remaining gates below guide completion.
D2 producer parity now has fresh exact-source and rendered acceptance, including
canonical Unicode limits, pending writes and choices beyond the first 100 results.

## Outcome and boundaries

A developer can scaffold, implement, verify and package a supported extension or
API feature using documented commands and shared infrastructure, with less manual
wiring. Adopt useful AdonisJS conventions and independently usable code where it
removes work. Retain Fastify, React/Vite, direct `pg`, forced RLS, OpenAPI, the
existing extension registries, task/outbox, catalogs and semantic UI authorities.

Development is performed through Codex. Prioritize fewer agent wiring steps,
clear diagnostics and shorter repeated edit/verify loops. Human stopwatch runs
are optional, with no delivery dependency. Keep the original measurements and
unmet 30% aspiration visible; judge each further slice by measured Codex benefit,
maintenance removed and unchanged correctness gates.

Selective adoption is the first experiment. Its long-term value must come from
measured authoring effort, extension flexibility, safety and resource behavior.
If it cannot meet those gates, revisit the framework decision through the
[whole-platform architecture comparison](25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md).
Existing code and rewrite effort alone do not establish a better long-term stack.

This document owns the developer-speed execution backlog. The separate local
`32-FULL_CODE_AUDIT_AND_REMEDIATION_PLAN.md` owns existing remediation findings
and the selective-adoption decision; its publication and incomplete A0-A5 gates
remain with the audit owner. Publishing this plan does not close that dependency
or establish production-release acceptance. This plan does not reset those
statuses or replace the [engineering rules](28-ENGINEERING_RULES.md),
[Core boundaries](27-CORE_AND_SHARED_PACKAGES.md) or extension contracts.

Root owns integration, acceptance and publication. Implementation owners below
are package responsibilities, not active file claims. Before each milestone,
record the task, claim exact hunks and reconcile active work in `pending_log.md`. Independent
source/tooling work may be delegated; database, runtime, artifact and browser
operations remain serialized. The user authorized all implementation milestones
on 2026-10-11; completion still requires the acceptance gates below.

## What to adopt

| AdonisJS feature | Platform implementation and benefit | Decision |
| --- | --- | --- |
| Ace generators and command help | Extend `tools/extension.mjs` and `tools/platform.mjs`; deterministic templates, validated options and actionable diagnostics reduce manual setup. | Adopt conventions first; evaluate standalone Ace only if it replaces substantial command parsing/help/testing code. |
| Compiled validation | Derive HTTP structural validators from canonical OpenAPI, compile once, and retain owner-specific semantic checks. Reuse manifest/field validators outside HTTP. | Adopt outcome; first assess existing Fastify/Ajv facilities for OpenAPI 3.1 correctness. VineJS is a conditional experiment, not the default HTTP schema. |
| Global exception handling | Normalize typed errors once at each existing HTTP boundary using `api/src/http/response.ts`; services retain business rules and transaction cleanup. | Adopt convention without importing the Adonis HTTP runtime. |
| HTTP context and named policies | A typed trusted request scope carries actor/Site, request ID, signal, deadline and safe diagnostics through current ports; domain policies use existing capabilities and RLS. | Adopt convention; no second authorization engine or implicit global actor. |
| Provider/application lifecycle | Existing factories own registration, initialization, readiness and disposal; explicit dependency order and reverse cleanup replace repeated startup logic. | Adopt convention without a DI container or replacement Plugin lifecycle. |
| Validated environment and config | Extend `tools/load-env.mjs` and owning typed configuration; validate startup values and keep `.env.example` current. | Adopt convention; evaluate standalone `@adonisjs/env` only if it replaces the existing loader cleanly. |
| Request-aware structured logging | Use Fastify's Pino capability and a minimal typed logging port for API/worker consumers; correlate bounded diagnostics with canonical request IDs. | Reuse installed capability; no Adonis logger wrapper by default. |
| Health checks and test facilities | Extend existing readiness/resource checks and reusable Node-test fixtures; explicit setup/disposal and discoverable suites shorten debugging. | Adopt conventions; retain `node:test` and Playwright. |
| Transformers and typed route/client generation | Explicit safe response projections plus generated OpenAPI types, operation registration metadata and drift checks. | Adopt outcome using existing generators; no second response/route authority. |

No Edge/Inertia renderer, Lucid schema/ORM, framework auth/Bouncer, queue, storage,
mail, Redis or alternative i18n runtime enters this slice. Those capabilities
already have owners; adding a parallel implementation would increase wiring.

## First complete pilot

Use the existing **AdminTerms** family: `listAdminTerms`, `getAdminTerm`,
`createAdminTerm`, `updateAdminTerm` and `deleteAdminTerm`. Complete all five
operations and their existing taxonomy-editor consumers together. This pilot
includes authentication, trusted Site context, current-requester policy checks,
RLS transactions, structural validation, semantic normalization, safe response
projection, cancellation, revision conflicts and browser save/reload. New
operation families wait until this one passes acceptance.

| Responsibility | Owning files/packages and required reach |
| --- | --- |
| HTTP contract and generation | `api/openapi/openapi.yaml`, `api/scripts/generate-openapi-validation.mjs`, API operation registration and generated `core/api-client` artifacts; types, validators and drift checks share OpenAPI. |
| HTTP and domain behavior | `api/src/http/{admin-routes,admin-term-routes,input,errors,router}.ts`, Core auth/context, `api/src/core/admin-content/{service,repository,types,mutation-validation,taxonomy-policy}.ts`; update all callers, fixtures and exports together. |
| Existing browser consumers | Shared API transport and taxonomy editors, including `TaxonomyWorkspace`, `PostTaxonomyPanels` and `SiteBehaviorSettingsWorkspace`; verify defaults, limits, errors, revision handling and persistence through reload. |
| Authoring tools | `tools/{platform,extension,api-feature,scaffold-target}.mjs`, supported fixtures and owning package scripts; help, preflight, generated checks and crash recovery use the same supported contracts. |
| Runtime and configuration | Core request lifetime/observability, `tools/load-env.mjs`, typed API/Web configuration, Web factory and notification worker; synchronize `.env.example` and operations guidance. |
| Author documentation | Update the existing Plugin/Theme/Language guides and operations guide; link this rollout plan rather than introduce another contract authority. |

The API scaffold initially provides an executable reference to this existing
family. It must say clearly that it creates no new route, migration or permission.
A general feature generator requires a separate supported registration seam and
complete acceptance; copied reference files alone do not prove that capability.

Pair it with a minimal Plugin using the currently published `registerContracts`
SDK seam. Exercise package, install, activation, observable registered behavior,
update, deactivation and owned cleanup. Do not invent HTTP/UI contributions the
SDK cannot register. Theme and Language scaffolds retain their actual supported
capabilities; source-only Language checks must not advertise a distributable
catalog until its catalog is complete.

## Package and borrowed-code policy

Prefer using an installed capability, then a maintained standalone dependency,
then a small locally implemented convention. Do not copy framework controllers,
providers or middleware that require `HttpContext`, container bindings or booting
Adonis. Do not create a miniature Adonis framework inside Core.

### ORM decision

Drizzle ORM integration accepted on 2026-10-12.

Canonical runtime acceptance also requires reliable Windows process ownership
inspection. The existing launcher tries installed PowerShell 7 before Windows
PowerShell, with a five-second bound per reader; empty, failed or unavailable
inspection still preserves the record and refuses process actions.
The owning HTTP host also treats missing Content-Length and Transfer-Encoding
as a zero-length HTTP/1 body; overlapping autosave/post DELETE operations no
longer consume two maximum body reservations. Unknown/chunked bodies retain
their full reservation through cancellation until physical work settles.
Use stable exact `drizzle-orm@0.45.4` for Terms create/update/delete. Typed table
builders replace three positional SQL mutation definitions, with named write
fields and a migration-verified partial table mapping. The same checked-out
`PoolClient` executes compiled SQL through `executeOrm`; native errors, string
BIGINT IDs, date parsers, RLS, authorization, revision locks and safe projections
stay with their existing owners. The [database authoring contract](27-CORE_AND_SHARED_PACKAGES.md#typed-database-authoring)
owns usage and maintenance.

Drizzle supports the existing `pg` driver independently of an application
framework. Lucid would require lifecycle/transaction integration with Adonis.
This scope adopts ORM query authoring while retaining the current runtime and
migration authority. No comparative ORM authoring-speed improvement is claimed;
the original scaffold timings remain unchanged. This removes positional mutation
wiring and catches field/value type mistakes through the compiler.

The package declares Apache-2.0 and ESM exports, with optional driver peers and
no runtime dependency graph beyond existing `pg`/types. Verify exact pin and lock
integrity, Node 24, license, dependency security, native failure identity,
mapping parity, live forced RLS/rollback/concurrency/query plans, root/full
regression and the existing Terms browser journey before publication. Direct ORM
execution, another pool/transaction/cache/retry owner and generated migrations
are outside this bounded contract. API owns upgrades and future family cutovers.

The existing 250ms inherited-read gate exposed repeated guarded ancestor checks
under forced Term RLS. Migration `00101_term_read_ancestor_set.sql` centralizes
that same guard in `app_network_ancestor_ids()` and lets the Term read policy
materialize the authorized set once per statement. The scalar helper delegates
to that authority; public relationship reads and write policies are unchanged.
Verify equivalence under valid/missing/malformed/foreign scopes, migration
up/down, inherited content/reparent behavior and captured plans. This removes
repeated read work without changing the budget or introducing an ORM migration.

Acceptance: 60 ORM/process focused, 15 host focused and 117 root passes; full workspace 2265 passes with 45 existing environment skips. Types, lint, build, contract/OpenAPI drift and dependency audit pass. Disposable PostgreSQL 13 checks plus descendant editing/reparenting pass without skips: mapping/default/identity parity, native string BIGINT/date/errors, forced RLS, concurrency, stale/foreign access, rollback/retry, cancellation/timeout/reconnect and unchanged query-plan bounds. Migration 00101 reuses the existing ancestry authority once per Terms read statement; policy equivalence and up/down/up pass. Captured inherited count: 608 ms before, 49 ms after, within the unchanged 250 ms budget. Canonical Chrome passes four viewports, save/reload/default effects, paging, keyboard/overflow, held/partial/offline/stale recovery and restart/reconnect; owned fixtures/auth removed. Bodyless HTTP/1 requests reserve zero body bytes; chunked work retains its budget through cancellation until physical settlement. Bounded Windows ownership inspection still refuses unknown processes. The harness waits at most 15s for editor mount before unchanged 5s value assertions. Shutdown read failures require exact native closing responses during stop and recovered authenticated reads; normal console/request failures remain fatal. Failed admission/readiness, WebSocket buffer and contended timing attempts remain in ignored evidence. Pinned installed packages use frozen workspace imports; all 757 resolutions stayed unchanged after correcting alias placement. Fresh cold installation and ORM authoring-speed gains remain unclaimed.

For any proposed external package, record the exact version, Node 24/ESM support,
transitive dependencies, license, security status, removed local code and two
real consumers. Transitive Ajv/Pino presence in the lockfile is not permission to
import undeclared dependencies: use a supported Fastify API or declare the
required direct dependency in its owning package. Reject an addition that cannot
replace meaningful maintenance work.

For actual copied/adapted source, inspect the specific file's license, pin its
upstream commit and URL, retain required copyright/license notices, and record
local changes plus an update owner in the repository's existing notice/artifact
mechanism. Port behavioral tests and verify tenant, cancellation and resource
bounds. This planning review copies no source or installs packages. Existing
worktree dependency changes still require their implementation acceptance.

Accepted build-time packages are exact API pins `ajv@8.20.0`,
`ajv-formats@3.0.1` and `esbuild@0.28.2`, all MIT. Ajv/formats expose CommonJS
entries without engine declarations; Node 24 ESM imports are verified by the
generator gates. Esbuild requires Node 18 or newer. Ajv's resolved dependencies
are `fast-deep-equal@3.1.3`, `fast-uri@3.1.8` (BSD-3-Clause),
`json-schema-traverse@1.0.0` and `require-from-string@2.0.2` (otherwise MIT);
formats resolves that Ajv, and esbuild uses matching optional platform binaries.
Commit `425d1184` replaced handwritten Terms query rules and HTTP body allowlists;
domain semantics remain owner-held. The real consumers are
`api/src/http/admin-term-routes.ts` and `core/api-client/src/transport.ts`.
Generated standalone ESM has no runtime imports and stays within 128 KiB;
the generator retains Ajv/formats license notices. API/shared-client maintainers
own package upgrades and drift acceptance. No Adonis framework source was copied.
The retained `dependency-audit-final.json` reports zero advisories; its file time
is 2026-10-10T19:45:19Z, not an embedded audit timestamp or an ongoing guarantee.

VineJS's schema-to-JSON-Schema capability does not establish lossless OpenAPI
3.1-to-Vine generation. Permit a bounded experiment only after identifying an
existing non-HTTP validator authority and migrating all its consumers together;
otherwise reject it rather than maintain handwritten HTTP schemas twice. Ace
and env experiments must likewise demonstrate a clean replacement, not a wrapper
over unchanged tooling. A negative result closes the experiment with no runtime
dependency. These experiments do not block the convention milestones.

Env and Ace are independently usable without `@adonisjs/core`; their current
source branches require Node 24, matching the platform's engine. Ace's official
examples use decorators: settle native-script/build compatibility before adding
it to the existing `.mjs` tooling. VineJS is backend-only, so its runtime cannot
become the browser's shared validator. Verify published versions at execution;
source-branch manifests do not establish registry availability.

Start the env evaluation with Node 24's native `util.parseEnv` and the current
typed configuration, preserving exported-variable precedence and bounded file
reads. Add `@adonisjs/env` only if remaining shared validation needs justify it.
Keep Ace conditional on replacing enough existing command code to offset its
dependencies and any decorator/build requirements. Reject VineJS for HTTP if it
would create another schema authority. These are concrete replacement gates,
not a requirement to install every Adonis package.

| Reusable code candidate | Existing consumer and replacement gate | First decision |
| --- | --- | --- |
| `@adonisjs/ace` commands, options and stubs | `tools/platform.mjs` and `tools/extension.mjs`; replace repeated parsing/help and template wiring, including their checks, rather than wrap it. Prove compatibility with native `.mjs` commands before cutover. | Keep current tooling until the replacement demonstrably reduces maintenance. |
| `@adonisjs/env` parser and startup validation | `tools/load-env.mjs` and owning typed API/Web config; preserve exported-variable precedence, bounded reads and routing refresh. Replace shared loading/validation code across consumers together. | Prefer native Node parsing plus current typed configuration; add Env only for an evidenced remaining gap. |
| VineJS compiled validators | An existing non-HTTP validation owner with at least two consumers; migrate that authority entirely. Its documented JSON Schema export is Draft 7, not an OpenAPI 3.1 import path. | Keep HTTP validation derived from OpenAPI; no handwritten parallel Vine schemas. |

## Ordered milestones

| Milestone / owner | Complete work slice and dependencies | Exit gate |
| --- | --- | --- |
| D0 — reconcile and measure / root + API + tooling | Reconcile audit A0-A5 with current code/evidence; close required security and schema blockers before runtime adoption. Record current commands, manual wiring and timings for the matched workflows below. Check existing generators, registry seams and test fixtures before creating new ones. | Evidence-backed baseline, exact claims and per-milestone state matrix. Do not repeat already accepted fixes or invent speed estimates. |
| D1 — usable generators / tooling + extension owners | Extend current Plugin/Theme/Language scaffolds and help using only supported manifest/SDK capabilities. Generated output includes valid package/check scripts, translation declarations and runnable supported examples. Add API-feature templates only after validating current route/service/repository/policy conventions; reference existing OpenAPI types and registration, never duplicate schemas. Preflight all outputs; exclusively reserve a target, settle writes and roll back only owned files on handled failure. Define crash-left partial-directory detection and explicit safe recovery. | Generated supported examples check, package, install and execute without hand-editing Core; malformed options, collisions, concurrent creators, failed writes, disk-full and interrupted/retry cases preserve existing files. No generator advertises unsupported extension contributions. |
| D2 — validation, errors and response projections / API + shared client + Marketplace | Complete the audit's canonical `allOf`/nullability reconciliation before deriving validators. First convert one complete existing operation family and its callers. Compile bounded strict request/response validation from OpenAPI; distinguish structural checks from business/DB constraints. Preserve contract coercion, unknown-key, status, error-code, header and cookie semantics. Map typed errors at boundaries; explicitly select safe response fields. Extend API-client validation only with a bounded browser bundle and unchanged cancellation/size limits. | Old duplicate structural checks are removed for migrated consumers; drift detection and malformed/foreign/stale/oversize/error cases pass. Binary/streaming operations retain their content contracts and byte bounds rather than being forced through JSON validation. |
| D3 — context, policies, config and diagnostics / API + Web host + Marketplace | Extend current request/context ports, tenant resolver, transaction context, typed config and observability modules. Resolve trusted actor/Site once per applicable boundary, pass context explicitly, correlate errors, and name domain policy functions beside their owners. Preserve request-to-RLS mapping and request-local isolation. Enable redacted structured logging with a documented bounded sink/failure policy. Keep deployment env overrides and readiness semantics. | Concurrent foreign-tenant requests, denied access, expiry, reconnect reauthorization, invalid startup config, timeout/abort and secret-redaction gates pass. No global tenant singleton, hidden service lookup or domain policies moved into Core. |
| D4 — lifecycle and reusable fixtures / runtime + API + extension + tooling | Reuse Marketplace/Web lifecycle fixes rather than reimplementing them. Standardize factory setup, readiness and reverse disposal where duplication remains; differentiate cold process startup from installed-extension lifecycle. Consolidate reusable actor/tenant/repository/provider fixtures and named Node-test suites inside current owners. Generated tests use real boundaries and observable outcomes. | Partial initialization, listen/shutdown races, repeated signals, failed disposal, worker/provider failure and restart recovery leave bounded resources. Fixtures isolate state, forbid destructive resets of existing data and clean up owned artifacts. Package scripts discover all intended suites. |
| D5 — demonstrate and expand / root + domain owners | Complete the same supported Plugin and API-family journeys used for baseline, including save/reload and lifecycle/recovery where applicable. Measure gains, remove abandoned experiments/templates/duplicate helpers, update owning guides and identify the next existing operation family to migrate. | Correctness and recovery gates close; developer-speed targets below are measured. Further rollout occurs family by family with complete caller/contract/test cutovers. No perpetual old/new validator paths. |

D1 may improve existing scaffolds before D2/D3, but templates for newly standardized
API behavior wait for those contracts. D4 fixture consolidation can proceed after
the relevant boundaries settle. Existing remediation work is a dependency, not
an excuse to broaden this plan into an unrelated whole-repository rewrite.

## Current evidence and next actions

Evidence checked on 2026-10-11. Source implementation and acceptance are recorded
separately. Delegated acceptance closes the bounded walkthrough; broader rollout
and audit gates remain explicit.

| Milestone | Current evidence | Acceptance decision and remaining gates |
| --- | --- | --- |
| D0 | Exact Git baseline plus all36 pre-adoption dirty overlays recovered and hashed in an isolated checkout. Owning contracts and package decisions reconciled. Published password admission passes7/7 live PostgreSQL cases with exact bigint Network/Site identities through the canonical upper bound; Marketplace authority/schema prerequisites pass16/16, including real HTTP, current revocation, concurrency and restart. Measured pre-cleanup distinct-client growth informs the published per-Site resource envelope. Admission caps new client rows at 4,096 and reclaims at most 64 expired clients from 4,097 indexed candidates. Eleven live PostgreSQL cases cover active retention, last-slot concurrency, fresh-process persistence, 20,000-client legacy overflow, rollback and foreign deletion. Three forced-RLS plans peak at 3.999 ms without sequential scans or spills; owned database removed. | Codex authored the historical source-module reference and bounded SQL fixture, then executed common and live PostgreSQL acceptance. It adds no historical public SDK seam. Per-Site admission/retention verified. Legacy excess drains in bounded batches; dormant Sites reclaim on renewed admission. Aggregate production-volume storage remains unverified. Broader quotas/orphan recovery, security and publisher browser acceptance remain open with their owners. Separate audit publication remains independent. |
| D1 | Generated Plugin/Theme/Language checks and packaging execute; signed Plugin install/invoke/upgrade/restart/deactivation pass in disposable PostgreSQL. Exact-source focused 100/100 and root 113/113 pass. Real child-process disk-full/write/sync/close and rollback faults preserve foreign outputs and original failures; concurrent token recovery/retry remains exclusive. Marker removal followed by lock cleanup failure reports inspection-only recovery, never a valid-token success. | Six delegated Plugin runs and their exact-output publication/install/recovery journeys pass. Global contract calls do not become Site-disable fenced. |
| D2 | OpenAPI generates frozen authoring limits consumed by standalone validators, the domain service and all Terms producers. Full 160-code-point names and 4,000-code-point descriptions round-trip together; the field-derived bounded body reader accepts raw and escaped Unicode while rejecting oversized input. Bounded Terms slugs handle long and Unicode-only names. Bounded search/paging, actual created-term retention, saved Post labels and one parent/default detail read preserve choices beyond page one. Inputs stay locked through pending writes; partial tag failure retains successful IDs and retries only unfinished names. Exact-source focused 91/91 plus complete regression pass. Chrome passes 127 states/four widths with 125 Categories and 125 Tags, eight Next/Previous cases, sixteen held actual-write responses, partial failure/retry without duplicates, save/reload/default effects, stale/offline retry, keyboard/overflow and four native cancellation/late-response cases. Raw middleware completion releases request/body admission; disconnects and timeouts retain unfinished dependency work until settlement. Eight maximum-Unicode Category/Tag rows are captured and inspected across the same four widths. Retained PostgreSQL/RLS/query-plan evidence remains scoped to unchanged authorities. | Pilot behavior verified; further families require bounded Codex benefit and complete contract/caller acceptance. |
| D3 | Native env/context/request lifetime and diagnostics checks pass, including cancellation, expiry, bounded input and failing sinks. The shared host replaces raw client forwarding headers with Fastify's configured socket/proxy address. Ten trust-chain cases and real HTTP through the actual auth route prove sustained rejection before credential work and window recovery; focused29/29 pass. Types/lint/build and canonical200 probes pass. One127.0.0.1:3000 listener; earlier post-journey OS snapshot Web684MiB/worker89MiB. | Terms pilot, host client provenance and shared bigint context validation verified. Trusted edges must supply observed addresses as documented in Operations. V8 old-space bounds managed heap, not RSS; the OS snapshot is observational. |
| D4 | Production worker orchestration runs in actual isolated child processes with substituted provider boundaries: partial startup, repeated stop, pending loop/read, deadline, cleanup failure, foreign heartbeat and fresh-process recovery pass. The existing deadline of 10 seconds starts on signal/fatal loop/startup failure and never extends; running operator drains retain task/batch bounds. Process tests scale the deadline and emit signals through IPC; they do not prove Windows OS signal delivery or physical provider behavior. Canonical stop/dev preserves authenticated session, post, term, defaults and live reconnect in the browser journey. Published Marketplace bounded lifecycle and 16 live PostgreSQL cases retain their owning evidence. | Pilot/factory lifecycle gates verified. Publisher browser authentication, aggregate quota/orphan recovery and broader audit release gates remain open. |
| D5 | Exact implementation retains 91 focused, 113 root and 2,261 workspace passes with 45 environment skips; types/lint/build and contract/OpenAPI drift pass. Twelve Codex authoring runs pass common acceptance; all six API references also pass type checking. Current safety and historical rollback checks remain separate. All twelve exact outputs pass live journeys (48 checks, no skips), including actual Marketplace submission/signing/reviewer approval/download, install/use/update/activation restart, and Terms forced RLS, all-five routes, reconstructed-service reload, concurrency and post-write rollback/retry. Fresh canonical Chrome acceptance passes 127 states/four widths, cancellation, paging, held writes, partial retry, offline/stale recovery, keyboard/overflow, save/reload/default effects and listener restart/reconnect; owned fixtures/auth removed. | Codex walkthrough complete; original 30% aspiration unmet. Continue measured Codex authoring/verification improvements under the updated acceptance decision. Framework/ORM additions need replacement evidence; separate audit release gates retain their owners. |

The user delegated walkthrough execution to Codex. Three matched pairs per
workflow alternate manual/generated order; each workflow keeps one operator,
requirements, dataset and installed dependency set.

| Agent-assisted authoring through common acceptance | Manual median | Generated median | Reduction |
| --- | --- | --- | --- |
| Plugin | 25.35s | 19.65s | 22.5% |
| AdminTerms | 43.24s | 39.75s | 8.1% |

Manual Plugin wiring touches four files; API reference wiring touches five.
Generated packages need no source edits. Warm manual runs reuse reviewed code;
wall time includes agent/tool overhead and concurrent machine load was not
controlled. These are proxy measurements, not human speed proof. Command waits
are recorded separately; live migration/publication/recovery/cleanup and browser
journeys are outside the focused comparison. Two live adapter failures (CommonJS
import and historical defaults/error expectations) remain in the evidence;
comparison timers were not rewritten. Exact outputs, commands, hashes and raw
measurements live under ignored `output/adonis-implementation/agent-walkthrough/`.

Retain the small supported scaffolds and accepted safety fixes. Continue bounded
Codex improvements under the user's Codex-only acceptance decision; the original
30% aspiration remains unmet. Framework and ORM additions still require the
replacement evidence above; lower command cost alone does not establish their value.

The measured growth experiment uses controlled logical time with unchanged default
admission limits; recent `updated_at` values do not establish wall-aged cleanup.
The implemented policy uses the admission window timestamp and a five-minute
maximum PostgreSQL window. It never evicts active or requesting-client buckets,
reclaims at most 64 expired rows per admitted request, and caps new inserts per
Site. Legacy overflow drains gradually; dormant Sites retain rows until admission
resumes. Ignored `bucket-growth-*` and `bucket-retention-*` own the baseline and
exact-source behavioral/resource evidence. No migration or global storage cap
was introduced. Aggregate production-volume and separate audit gates stay open.

Prioritize pilot correctness and recovery before expanding template coverage.
Source assertions and repository doubles cannot establish actual PostgreSQL RLS,
HTTP streaming, installed-Plugin behavior or rendered UI acceptance.

The next candidate is the existing AdminPosts family: inventory its complete
operations, rich-content/field contracts and editor consumers before deriving
validators. Each expansion needs measured benefit and a complete family cutover,
preserving Post-owned policies, transactions and projections.

### Repeat Codex verification acceptance

Generated references reuse installed TypeScript 5.9.3's [native incremental
builder](https://www.typescriptlang.org/tsconfig/incremental.html), following the
existing Web compiler pattern. The API compiler configuration remains authoritative.

| Three matched command checks | Before median | After median | Reduction |
| --- | --- | --- | --- |
| After the same valid source edit | 8.19s | 3.73s | 54.4% |
| Cold, before the edit | 7.57s | 7.29s | Recorded separately |

Same source graph, compiler/dependencies and alternating order; residual machine
load is uncontrolled. This is repeat-command improvement, not first-use or
end-to-end authoring savings. The twelve original timings remain unchanged.
Per-reference ignored build information is disposable; full-graph diagnostics
and source/options/version/root invalidation remain enabled. Atomic replacement
uses exclusively owned temporary files and preserves original/cleanup failures.
The scaffold README owns cache/interruption recovery. The API CLI now exposes
`check-types --root <directory>` alongside the generated package script.

Acceptance: 36 focused, 114 root and 2,261 workspace passes, with 45 existing
environment skips. Types, lint, build, contract and OpenAPI drift pass on the
isolated exact source. Changed entry/imported source, options/roots, missing files,
truncated/old-version/missing cache, cold concurrent publication, partial disk-full,
close/rename/cleanup failure, foreign collision preservation and explicit retry
pass. Two failed Windows test attempts and the corrected cache path/preload URL
remain in ignored evidence. Offline dependency linking was stopped before tests;
hash-identical package sources reused the accepted installed dependencies. The
isolated harness prevents automatic reinstall of these shared junctions; it
does not establish fresh-install acceptance. No dependency, runtime, schema or
rendered UI changed, so database/query-plan and browser gates do not apply.
Exact sources, command logs and measurements are in ignored
`output/adonis-implementation/codex-dx-*`. Separate release gates retain owners.

## Acceptance and recovery matrix

Each implementation milestone finishes its entire agreed slice before testing.
Record observable outcomes, cleanup and exact bounds; explain any inapplicable
case. Preserve existing limits unless measured evidence supports a typed change.

| Cases | Required behavior |
| --- | --- |
| Normal, missing, malformed, denied, foreign tenant | Supported commands/features complete; invalid data is rejected before side effects, auth/tenancy fails closed, response projections expose only declared fields. |
| Offline, stale, reconnect, expiry | Generators need no network access; package retrieval failure is explicit. Client cached/conflict/recovery behavior remains owned by current shared transport/UI; reconnect revalidates scope and resyncs. Expired actors/leases cannot be revived by retained context. |
| Partial, retry, duplicate/concurrent | Interrupted scaffolds are detectable and recoverable without deleting unrelated files. Transaction cleanup and immutable replay stay authoritative. Repeated initialization/shutdown is bounded; concurrent contexts cannot cross tenants. No automatic replay of unsafe writes. |
| Queue-full, storage-full, log failure | Existing queue/admission limits reject safely; setup and filesystem operations leave no reported-success partial outputs. Diagnostics have bounded buffering/loss behavior and never hold an unbounded request lifetime. No new queue is introduced. |
| Reboot, timeout, cancellation, dependency failure | No generators run during application startup. Owned resource cleanup settles; stale work cannot publish after abort. Database/provider failure reports safe errors and bounded readiness failure/recovery; process replacement does not rely on in-memory command history. |
| Schema/resource failure | Invalid schemas fail generation/build/startup as applicable, never silently disable validation. Bound compilation count/time, input bytes/depth, error count and browser payload. Unsupported keywords and invalid `$ref` fail explicitly. |

After implementation audit, run focused behavioral checks, then `pnpm test` and
`pnpm test:all` (workspace fixtures serialized), `pnpm check-types`, `pnpm lint`
and the applicable build. Include OpenAPI parity/generated drift, manifest/catalog
checks, dependency/security and resource gates. Add migration/RLS/query-plan gates
when SQL or query behavior changes; otherwise record why no migration is needed.
Use the canonical launcher and probe `/ready`, `/api/v1/info`, `/login` for runtime
changes. Applicable UI/client changes require the committed Playwright config,
one authenticated context, before/after snapshots, save/reload, keyboard,
overflow, console/request checks at 1920x1080, 1440x900, 1024x768 and 390x844;
remove saved authentication afterward. Generator-only slices have no rendered
composition gate unless their generated example introduces or changes UI.

## Measure development speed

Before implementation, select two existing supported workflows: a minimal
Plugin contract through package/install/use/update/disable, and one tenant-owned
API CRUD family with validation, policy, PostgreSQL repository and client
save/reload. Keep the same requirements, operator experience, dataset and recovery
matrix before/after; use isolated owned fixtures. Choose identities at execution,
not tenant-specific production exceptions. If a public SDK seam is unavailable,
record the blocker rather than simulate support.

Because implementation work already exists, recover the baseline from the
recorded pre-adoption snapshot/revision in an isolated checkout and verify its
exact provenance. Never reconstruct the baseline by reverting the active dirty
worktree. If a valid runnable baseline cannot be recovered, leave the speed gate
open and report absolute timings without a before/after improvement claim.

Record at least three matched runs per workflow: time through focused acceptance,
manual files/registration edits, handwritten infrastructure lines, failed setup
attempts, docs lookups and cleanup time. Report environment/download/setup time
separately and do not hide test duration. Track final regression/resource gates
separately. The original aspiration is at least 30% lower median time through
focused acceptance for each workflow. Current Codex-only acceptance requires
measured improvement in the targeted loop, fewer manual wiring steps, no duplicate
authorities or weakened failure handling, and no regression against the owning
runtime/browser resource budgets. This is a target, not a measured saving or
guaranteed delivery estimate. The twelve runs did not meet that aspiration;
the user authorized continued Codex-focused work. Reject additions without
measured benefit before expanding; accepted safety remediation remains independently
required. Record implemented, verified and remaining work separately.

Automation timing from `tools/scaffold-benchmark.mjs` measures the command
runbook. Record agent authoring and command waits separately; file-copy timing
cannot establish end-to-end authoring savings. Keep requirements and environment
identities with the results, using ignored evidence files for raw measurements.
At the user's request, Codex executed the walkthrough as an explicitly labeled
agent-assisted workflow. Keep actual UTC starts/ends, command waits, disclosed code
reuse and source/dependency identities. Residual wall time includes reading,
editing and orchestration; never label it human thinking/typing time. The same
common acceptance and stronger current safety gates apply. These measurements
describe the Codex workflow and do not turn the original unmet target into a pass.
The optional human walkthrough and twelve blank records remain under
`output/adonis-implementation/benchmark-human-*`. AdminTerms common acceptance
uses `check`, `check-types`, then `node --test common.test.mts`; record the current
extra `example.test.mts` safety suite separately. Default generated tests run
both. Bounded scaffold results do not close the full installed/browser journey.

## Primary references

Reviewed on 2026-10-10 and package/validation references rechecked on 2026-10-11;
these establish capabilities, not comparative speed:
[AdonisJS v7](https://adonisjs.com/blog/v7),
[HTTP context](https://docs.adonisjs.com/guides/basics/http-context),
[exceptions](https://docs.adonisjs.com/guides/basics/exception-handling),
[providers](https://docs.adonisjs.com/guides/concepts/service-providers),
[logger](https://docs.adonisjs.com/guides/digging-deeper/logger),
[testing](https://docs.adonisjs.com/guides/testing/introduction).
Package feasibility sources:
[Env README](https://github.com/adonisjs/env) and
[manifest](https://github.com/adonisjs/env/blob/7.x/package.json),
[Ace manifest](https://github.com/adonisjs/ace/blob/14.x/package.json) and
[standalone example](https://github.com/adonisjs/ace/blob/14.x/examples/main.ts),
[VineJS introduction](https://vinejs.dev/docs/introduction) and
[JSON Schema limits](https://vinejs.dev/docs/json-schema-generation).
Native env parsing: [Node 24 `util.parseEnv`](https://nodejs.org/docs/latest-v24.x/api/util.html#utilparseenvcontent).
Standalone-package findings and exact upstream license/version checks remain
mandatory before adopting code or dependencies; see the package policy above.
