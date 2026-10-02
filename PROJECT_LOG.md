# Current coordination

Read this file for ownership; use the [documentation index](docs/00-DOCUMENTATION_INDEX.md)
for project authorities. Completed history is in Git. Keep only current claims,
material acceptance points and next actions here; never store secrets or raw logs.

## Ownership

- Root claims `api/src/core/http/outbound.ts` deadline/backoff guards and
  `outbound.test.mts` deterministic boundary coverage. Regression exposed native
  backoff completing just before its deadline timer and accepting another
  response. Preserve caller cancellation, drain bodies, deny retries/success
  after budget exhaustion, and release physical admission before recovery.

- Root claims `application-broker.ts` operation admission/draining and requester
  helper, plus `application-broker.test.mts` and the operation rollback test in
  `application-host-services.test.mts`. Outcome: host failures cannot
  be swallowed into commit, queued work drains before client release, host calls
  are bounded, and service RLS flags and lock order match standalone calls.
  Acceptance covers success, caught failure, partial/queued failure, cancellation,
  late calls, overload, cache cleanup and requester revocation. Durable receipt
  recovery and browser journeys remain separate open requirements.
- Root claims the trust-boundary clarification in
  `docs/25-NODE_EXTENSION_ARCHITECTURE_AUDIT.md`: shared release workers isolate
  host RPC/database access but retain executable Plugin memory across callers.
  Untrusted cross-principal execution isolation remains an acceptance gap.

- Root is the only active agent. Preserve the existing dirty worktree.
- Root owns documentation cleanup: `AGENTS.md`, this log, `docs/00-DOCUMENTATION_INDEX.md`,
  `docs/26-NODE_REACT_CUTOVER_PLAN.md` status/history summary and `docs/28-ENGINEERING_RULES.md`.
- Current runtime slice hardens shared Plugin broker effect settlement and HTTP
  deadline enforcement. Durable command admission/recovery and browser journeys
  remain open. Test orchestration serializes shared fixtures.
- Existing isolated PostgreSQL verification cluster and protected data remain intact.
  Do not overlap another process's migrations, tests, builds, or browser control.

## Current acceptance points

- Latest database-backed workspace regression passed: API 1005/1005, web 376/376,
  and all remaining workspace package suites; OpenAPI parity 211/211.
- Workspace types and lint passed. Production build passed after web client and SSR artifacts completed.
- Browser operation keys survive refresh; receipts and shared broker effect
  transactions are authored. Command admission still commits separately; browser
  storage failure bypass and original-payload recovery remain open.
- Current hardening focused checks pass 41/41; root tooling tests pass 52/52.
  Full regression prompted a deterministic HTTP backoff deadline fix. Final API
  types, production build and serialized workspace regression pass with zero
  skips. Transaction hardening is verified; complete operation recovery is open.
- Detailed gates belong in [cutover plan](docs/26-NODE_REACT_CUTOVER_PLAN.md),
  not duplicated historical test transcripts here. Cutover remains unaccepted.

## Next actions

- Finish documentation link/consistency checks, then commit/push the coherent
  documentation and runtime milestone, excluding unrelated work.
- Complete same-transaction command admission/authorized replay, immutable expiry,
  durable browser recovery and full Settings/Analyzer/record journeys.
- Close remaining lifecycle/browser, process restart, backup/restore, query-plan and
  whole-product comparative/resource gates before accepting the cutover.
| root-operation-command-admission-hardening-20261003 | Added bounded per-requester command capacity and expiry pruning, canonical nested JSON request hashing, UUID v1–8 contract migration, and fail-closed pending/expired receipt handling. Focused Plugin application/ledger tests 19/19, API types, migration 00078 and clean migration smoke passed. Atomic Record/Task/outbox transaction was completed in the following milestone; full browser operation recovery remains open. |
| root-atomic-plugin-operation-session-20261003 | Added shared Plugin broker operation transactions: Record, Task, notification outbox host effects and receipt settlement now use one fenced PostgreSQL client with serialized host calls; added rollback and same-client settlement coverage. Full configured API 997/997, OpenAPI 211/211, root lint/types/build and focused failure reruns passed. Browser Text Tools acceptance, reboot/restore, performance comparison and remaining lifecycle gates remain open. |
