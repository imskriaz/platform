# Developer workflow adoption and expansion

Useful AdonisJS conventions are adopted selectively within Fastify, React/Vite,
OpenAPI, forced RLS and the existing extension/task/catalog authorities. The
supported Plugin/AdminTerms pilot and Codex repeat-verification improvement are
accepted within their tested scope. Broader audit, publisher/storage and release
gates remain independent in the [repository audit](32-FULL_CODE_AUDIT_AND_REMEDIATION_PLAN.md)
and [cutover plan](26-NODE_REACT_CUTOVER_PLAN.md). Detailed completed rollout and
measurement history remains in Git and ignored `output/adonis-implementation/`.

## Current decisions

| Capability | Authority / limit |
| --- | --- |
| Generators | Existing `tools/extension.mjs`, `tools/api-feature.mjs` and owned scaffold machinery. Plugin/Theme/Language output advertises only supported SDK capabilities. The API scaffold is an executable AdminTerms reference, not a new route/migration/permission registrar. |
| Validation/errors | Strict bounded standalone validators derive from canonical OpenAPI. Owner semantics and safe projections stay domain-owned; map typed errors once at existing HTTP boundaries. Binary/streams keep their own contracts. |
| Context/config | Explicit trusted actor/Site/request ID/signal/deadline through existing ports, capabilities and RLS. Native environment parsing preserves overrides; no global tenant singleton or hidden policy owner. |
| Diagnostics/lifecycle | Installed Fastify/Pino capability, bounded redacted sinks, existing factories and reverse disposal. Retain Node tests and Playwright; no DI container or duplicate Plugin lifecycle. |
| Verification | Generated references reuse native TypeScript incremental checks under authoritative API configuration. Disposable caches preserve full-graph/options/version/root invalidation and owned atomic replacement. Scaffold README owns cache/interruption recovery. |

No Adonis application, Edge/Inertia, Lucid, Bouncer, second queue/storage/mail/i18n
runtime or parallel HTTP authority is adopted. The architecture comparison remains
the route for reconsidering the full framework; rewrite cost alone is insufficient.

## ORM decision

Accepted `drizzle-orm@0.45.4` authors AdminTerms create/update/delete SQL through
three typed table mutations. Existing `PoolClient` execution via `executeOrm`
retains string BIGINT/date/native error identity, forced RLS, policy/revision locks,
transaction ownership and safe projections. The partial table mapping is verified
against migrations. [Typed database authoring](27-CORE_AND_SHARED_PACKAGES.md#typed-database-authoring)
owns usage and upgrades; Drizzle adds no pool, retry, cache or migration authority.

Scoped live PostgreSQL and four-viewport Terms save/reload/recovery acceptance
passed, including mapping, concurrency, rollback and inherited/reparent behavior.
Migration `00101_term_read_ancestor_set.sql` reuses the existing guarded ancestry
authority once per read statement; write policies/public relationships retain
their owners and the unchanged query budget. No comparative ORM authoring-speed
or fresh cold-install improvement was established.

## Package and borrowed-code policy

Prefer an installed capability, then a maintained standalone package, then a small
local convention. An addition must replace meaningful maintenance across real
consumers. Record exact version, Node 24/ESM behavior, license/notices, transitive
cost/security, removed code and an upgrade owner. Lockfile presence does not grant
permission to import an undeclared dependency.

Accepted API build-time pins are `ajv@8.20.0`, `ajv-formats@3.0.1`,
`esbuild@0.28.2`; the API owns upgrades/drift and retained notices. HTTP Terms
validation and shared-client transport consume generated standalone ESM without
runtime imports, bounded to 128 KiB. Native Node environment parsing and current
typed configuration remain preferred over adding an env framework.

For copied/adapted source, verify its exact file license, upstream commit/URL,
required notices, local changes and update owner; port behavioral/security tests.
No Adonis framework source was copied by this adoption. Framework-bound context,
provider and controller code must not become a miniature framework inside Core.

| Conditional candidate | Required replacement evidence |
| --- | --- |
| Ace | Replace substantial parsing/help/template code across current commands, proving native `.mjs` and decorator/build compatibility. Otherwise retain existing tooling. |
| Adonis Env | Replace an evidenced shared parsing/validation gap while preserving bounded reads and exported-variable precedence; native Node remains first choice. |
| VineJS | An existing non-HTTP authority with multiple real consumers and a complete cutover. JSON Schema export does not prove lossless OpenAPI 3.1 import; never maintain duplicate handwritten HTTP schemas or put backend-only runtime in the browser. |

Check exact published version/license/security at adoption time. Negative
experiments close without dependencies and do not block convention improvements.

## Accepted scope and remaining limits

The complete AdminTerms family and taxonomy/default/Post-editor consumers use
one OpenAPI-derived authoring/validation contract. Canonical Unicode limits,
search/paging beyond page one, pending-write locking, partial Tag retries,
save/reload/default effects and stale/offline/cancellation recovery have scoped
rendered acceptance. Supported Plugin output has signed publication/install/use/
upgrade/restart/deactivation evidence through the published contract seam.

Current trusted proxy provenance, request/body lifetimes, bounded worker shutdown
and owned scaffold failure/retry behavior have pilot evidence. Process fixtures
with substituted providers do not prove physical provider behavior or Windows OS
signal delivery. Global Plugin contracts do not acquire Site-disable fencing merely
because the scaffold pilot passed. Aggregate production-volume storage, publisher
browser authentication, quotas/orphan recovery and full release security remain
with their owners.

Password buckets cap new clients at 4,096 per Site and reclaim at most 64 expired
rows from bounded candidates per admission. Active/requesting buckets are retained;
legacy excess drains gradually and dormant Sites reclaim only when admission
resumes. Logical-time experiments do not prove wall-aged production storage.

## Next expansion

The next candidate is the existing AdminPosts family. Inventory all operations,
rich-content/field contracts, editor consumers, fixtures/config/exports and failure
paths before deriving validators. Migrate the complete family through its public
contracts, preserving Post policies, transactions and projections. Do not expand
an API-reference generator into unsupported public registration.

Each bounded slice must remove duplicate rules/wiring, measure Codex benefit and
complete caller/contract/fixture/documentation cutover. Existing audit remediation
is a dependency; unrelated repository rewrites are outside the slice.

## Measure development speed

Original matched Codex authoring results did **not** reach the 30% aspiration:
Plugin median reduction was 22.5%, AdminTerms 8.1%. Repeated edited-reference
verification improved from 8.19s to 3.73s (54.4%); this is command-loop improvement,
not end-to-end authoring or first-use savings. Machine load was uncontrolled and
warm manual code reuse was disclosed. Keep those limits when citing results.

For further work use at least three matched runs per supported workflow with the
same requirements, operator, dataset, installed dependencies and recovery matrix.
Recover/pin historical source in an isolated checkout; never revert active dirty
work to invent a baseline. Without valid provenance, report absolute timings and
leave comparative claims open.

Record actual starts/ends, command waits, cold/warm reuse, failures, manual wiring,
docs/cleanup work and source/dependency identity. Separate prerequisite/download,
full regression/resource and live publication/browser journeys from focused
measurements. File-copy/command timing is not human authoring-speed evidence.
Human stopwatch walkthroughs are optional. Current acceptance requires measured
Codex-loop benefit, fewer wiring steps, no duplicate authority, unchanged safety
and no resource regression; the original unmet aspiration stays visible.

`tools/scaffold-benchmark.mjs` measures the command runbook. AdminTerms common
acceptance uses `check`, `check-types`, then `node --test common.test.mts`; record
extra `example.test.mts` safety checks separately. Default generated tests include
both. The API CLI exposes `check-types --root <directory>`.

## Acceptance and recovery

Finish the complete slice before tests; follow [engineering rules](28-ENGINEERING_RULES.md)
for focused/full regression, types/lint/build, contract/catalog/security and
applicable database/plan/resource/rendered gates. Source doubles do not prove
actual RLS, HTTP streaming, installed lifecycle or browser behavior.

- Invalid/missing/foreign/denied input fails before effects; preserve strict shape,
  safe projections, current tenant/requester authority and expiry.
- Offline dependencies fail clearly; stale/reconnect paths reauthorize/resync.
  Do not automatically replay unsafe writes.
- Concurrent/interrupted scaffolds preserve foreign files, detect owned partial
  output and offer explicit recovery; storage-full never reports partial success.
- Timeout/cancel/startup/shutdown failure retains admission until physical
  settlement and bounded cleanup; no runtime-startup generators or unbounded logs.
- Invalid schemas/references fail generation/build explicitly. Bound input/depth,
  compilation/time/errors and browser payload rather than disabling keywords.

Applicable UI consumers require the owning four-viewport save/reload, keyboard,
overflow, console/request and recovery evidence. Generator-only changes need
rendered acceptance when their generated example changes UI. Clean owned fixtures
and authentication, then record only compact verified outcomes.
