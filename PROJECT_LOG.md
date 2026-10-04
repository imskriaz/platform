# Current coordination

- Admin UI acceptance (2026-10-04): full-width General/Address tabs persist
  Primary/Alias/Redirect types through migration 00083, contracts and routing.
  Current-session addresses have no delete action and are protected server-side;
  technical root-protection copy is removed. Shared layout, responsive lists,
  dialogs/portals and semantic theme contrast fixes cover the admin route inventory.
  Root 67/67; workspace 1,801 passed, zero failed, 29 environment skips;
  PostgreSQL API 1,139/1,139 without skips; final web 416/416. Types, lint,
  migration smoke, OpenAPI/gettext and query-plan gates pass. Playwright covered
  55 routes at four viewports in both modes (440 captures), plus address
  save/reload/routing/failure/keyboard flows and existing editor states. Acceptance
  boundary/evidence: docs/31-ADMIN_UI_ACCEPTANCE.md. Other product work remains
  separately owned; only this coherent admin milestone is included in its commit.

- UI reconciliation (2026-10-04): shared appearance now resolves the saved/system
  mode before hydration, remaps common light utility surfaces for dark mode, and
  admin navigation/menu hover states use a semantic theme hover surface. Web
  lint, focused admin/layout checks, and the full web suite pass (385/385).

- Managed-worker agent owns supervisor transaction/credential/progress denial and session admission hunks plus supervisor-managed-progress tests; no provider/task ownership. Full denial/duplicate/capacity/cancel/terminal audit precedes composed tests.

Read this file for ownership, then the [documentation index](docs/00-DOCUMENTATION_INDEX.md).
Completed history is in Git; detailed acceptance belongs in the owning plan.

## Ownership and current acceptance

Latest reconciliation: the composed recovery/queue-control suite is 49/49,
Baileys focused lifetime coverage is 34/34, browser notification components are
8/8, and authoritative OpenAPI parity is 213/213. `git diff --check` is clean.
The expanded affected Core/HTTP/task run is 125/127 with two PostgreSQL skips
and no failures.
The plugin/application/supervisor expansion is environment-blocked: 13 cases
fail before their assertions because esbuild or isolated workers cannot spawn
(`EPERM`); 24 cases pass. One final assertion is a consequence of that startup
failure, not an independent source diagnosis.
The post-client-generation workspace type sweep and direct TypeScript child
execution stalled in this Windows environment with no diagnostics; they remain
open gates. Full API/web runners and physical supervisor checks still stop before
test execution with `spawn EPERM`. Migration 00081 remains unapplied because the
configured database at `127.0.0.1:55432` is unavailable. Git metadata is
read-only, so this coherent dirty milestone cannot be committed or pushed here.

- Baileys lifetime agent claims managed recovery only: Core connection-task
  recover/poll extraction and tests, provider contract/registry wiring, managed
  HTTP recovery/router/contracts and tests, two OpenAPI POST recovery operations
  plus generated/client hook, dialog/workspace recovery and tests, owning SDK and
  operations guide hunks. Recovery reads the current requester's original live
  attempt and canonical provider snapshot; never enqueues/restarts or extends its
  deadline. Audit authorization/generation/scope/lineage, absent/expired/failed/
  cancelled state, offline/storage failures, concurrent/lost recovery responses,
  refresh/local override and session reset before focused/root gates. No database,
  browser, migration or Git mutation; tests await Root's composed readiness.

- Managed lifetime agents have returned ownership to Root. Composed audit added
  original/result channel binding, database-verified override lineage, current
  provider status for rotated-QR replay and producer/worker resource parity.
  Connected-before-artifact HTTP/OpenAPI/client/UI reconciliation is authored.
  Composed implementation audit is complete: expiry/cancel/late sockets drain;
  requester/release/Task lease fence each host effect, queue/storage failures
  cannot acknowledge artifacts, exact retries read current QR, reboot cannot
  regenerate an attempt, and other channel attempts remain separate. Offline
  dependencies fail closed; there is no Plugin reconnect/retry loop. Physical
  process, PostgreSQL/query-plan and rendered recovery gates remain required.
  The composed recovery/queue-control slice now passes 49/49 focused checks,
  including Core/HTTP recovery, queue controls, task authority, and operation
  contracts. Baileys lifetime checks pass 34/34 in the final focused run;
  earlier broader Baileys evidence remains 48/48. OpenAPI parity is 213/213.
  Channel regression 97/99 has
  two PostgreSQL skips. Physical progress checks fail before worker startup
  (spawn EPERM); full API runner fails to spawn all 244 files, none executed.
  Root regression 60/61 retains native Windows inspection failure. Affected lint
  found worker cleanup/unused-state issues now corrected; final worker lint passes.
  Full web runner also fails to spawn all 112 files. A native in-process probe
  passed 366 checks but cannot load four TSX-dependent files without the required
  loader; it is not web regression acceptance. All 14 declared workspace type
  checks and final API revalidation pass. Affected lint and diff check pass.
  Migration81 is unapplied.
  Migration status cannot run without DATABASE_URL/MIGRATION_DATABASE_URL.
  Browser exact-input recovery across refresh/local override and uncertain-outcome
  copy remain source-confirmed work; Core recovery checks do not close this gate.
- Baileys-lifetime agent now owns the next complete browser recovery slice:
  dedicated authorized artifact recovery that never enqueues/restarts, Core
  attempt recovery/refactor hunks, provider/registry/HTTP/OpenAPI/client wiring,
  dialog/parent flow and tests, SDK/operations documentation. Root retains
  reconciliation and gates. Complete source audit before new tests; no database,
  browser runtime or Git mutations delegated.
  Its pre-test audit also owns an explicit physical-settlement Task marker:
  terminal crash/lease failure cannot authorize provider lease preemption.
  Pending cancellation proves no child was claimed; actual invoke/drain settlement
  records cleanup. Unproven expired attempts use ordinary provider lease expiry,
  without an exact-generation preemption claim. OS supervision remains required.
- Root owns Task administration retry/replay guards and service checks. Outcome:
  managed attempts cannot be regenerated through queue controls; raw replay
  cannot lose Plugin authority. Audit missing/nonterminal/expired/owned Tasks,
  concurrent updates and capacity before tests. Configured database status was
  read-only and refused connection at127.0.0.1:55432; no migration was applied.
  Queue-control source audit is complete: the retry UPDATE excludes managed
  attempts atomically; replay rejects managed and Plugin-authority Tasks before
  INSERT. Missing/nonterminal cases and ordinary retry/capacity/error behavior
  retain the existing contracts. No timers/storage/network/queues are added;
  those failures remain owned by the Task repository and caller transaction.
  New checks await browser recovery's composed pre-test gate.

- Root claims durable managed attempt integration: task repository atomic enqueue,
  Task authority validation/migration81, new Core channel attempt service/config
  and its checks, installed registry delegation, managed HTTP requester context,
  public runtime and separate worker lane, shared progress/host guards, Baileys
  socket settlement, connected HTTP/client/UI contract and their checks.
  Acceptance: artifact before final socket settlement without heap reuse;
  encrypted durable input/artifact, requester/release/lease fences per effect,
  bounded separate execution, original expiry, duplicate/retry/response loss,
  concurrent admin/disconnect, revoke/update, offline/full/reboot and cleanup.
- Root also claims Plugin removal's pending-task cleanup predicate/test to include
  managed attempts by their existing owner authority. Tombstones and generation
  fences deny running effects; task retention remains the queue's single owner.
- Root additionally claims launcher PID liveness, process matching, startup-lock
  ownership and failed-start cleanup plus process tests. Outcome: unknown live
  ownership blocks launch/stop and retains lock/process records. Audit dead,
  unrelated/reused PID, inaccessible/empty inspection, partial inspection,
  permission denial, malformed IDs and cleanup failure before tests. No process
  is launched or killed by verification; database/browser operations are excluded.
- PID ownership pre-test audit is complete: only absent/invalid PIDs are stale;
  denied/unknown liveness and blank inspection remain live/unknown. Partial live
  records block matching, empty WMIC headers fall through to the existing probe,
  lock inspection failure preserves the lock, and failed-start cleanup retains
  unverifiable records. Existing start/stop/reuse/health callers share the guard;
  no retry/queue is added. Native inspection and actual reboot/runtime remain
  separate open gates. Verification mocks liveness and does not send signals.
- Root owns supervisor/configuration and their checks; operation admission,
  application broker/service/tests, pool default, runtime failure/resources,
  ProcessResourceSnapshot OpenAPI/client; launcher/build/shortcut helpers/tests;
  Core managed-result validator/tests, Marketplace registry/tests and managed
  HTTP responses/tests. Owning docs: operations, Plugin guide, architecture,
  cutover and roadmap wording. All editing agents have handed back ownership.
- Outcomes: fresh installed execution with pinned bounded metadata; admission
  before pool acquisition with one ordinary slot reserved and one deadline;
  direct Node builds and atomic owned shortcuts without Corepack; one bounded
  provider response contract, safe inherited reads and local mutation results.
- Pre-test audits covered cancellation, expiry, malformed/stale/partial inputs,
  concurrency/capacity, dependency failure, storage-full and physical settlement.
  Admission has no waiting queue/schema: original durable replay owns duplicates
  and reboot. Response validation is pure: no socket/storage/retry authority.
  Shortcut partial writes preserve publication; unrelated paths fail closed.
- Current focused evidence: admission 38/38, launcher 41/41, managed responses
  22/22. All 15 workspace types passed; final API and affected-file lint pass.
  Client drift and OpenAPI parity pass (211/211). Root regression is 60/61;
  Windows command-line inspection fails. Channel regression is 104/106 with
  two PostgreSQL skips. Final launcher ownership lint passes.
- Worker isolation had 48/48 focused checks before the final cleanup refactor;
  physical revalidation remains required. Resource microprobes and their limits
  are in [the cutover plan](docs/26-NODE_REACT_CUTOVER_PLAN.md); neither proves
  whole-product performance parity. Raw hostile IPC, OS/browser trust remain open.
- The authored managed Task lane and explicit owned work address pairing's
  artifact-before-socket-settlement lifetime; physical acceptance is still open.
  Launcher guards now retain unreadable live lock/process
  ownership; actual native inspection/runtime acceptance remains open. Required
  pairing integration and all remaining acceptance are in the cutover plan.
- Full API source runner cannot spawn (EPERM, 216 files, none executed); Vite
  production compilation also cannot spawn. Git metadata is read-only in the
  current permission profile: current work is uncommitted/unpushed. These gates
  are open; prior baseline evidence does not apply to the dirty implementation.
- Root retains durable operation recovery reconciliation (commands, HTTP/SDK,
  witnesses/receipts/effects, cache staging, migrations79–80 and browser/catalog
  consumers), log/cutover evidence and ignored output/settings-verification and
  output/playwright. Serialize database/build/browser work and preserve unrelated
  dirty work and protected data.
- Isolated PostgreSQL fixtures remain intact: the permanent fixture root Site
  cannot be deleted; temporary requester/receipt were removed. Never bypass
  that database invariant. Rendered recovery, witness plans, reboot/restore,
  lifecycle, security and comparative/resource gates remain unaccepted.

## Verified baseline (`963ebbd1`, before current dirty changes)

- Operation admission, effects and authorized receipt settlement now share one
  transaction. Both browser surfaces persist exact original scoped commands;
  storage failures fail closed. Recovery is session-local.
- Focused browser 18/18, corrected server 34/34, real PostgreSQL rollback and
  concurrent replay 2/2, supervisor/live-content 12/12 and root tooling 52/52 pass.
  Workspace types/lint and production build pass; generated OpenAPI has no drift.
- Full workspace regression passes: API 1028/1028, web 384/384 and all remaining
  package suites, with zero skips. Catalog checks pass 4/4; saved suite exit is 0.
- Clean reset/seed passes all 80 migrations. Restricted-role ledger query plans
  pass with 4096 rolled-back fixture rows, indexed paths and no disk spill.
- Ponytail 4.10.1 is installed/enabled in the Codex cache; no project dependency.

## Current acceptance evidence (2026-10-03)

- PostgreSQL 18 disposable cluster at `127.0.0.1:55432` passed constrained
  resource checks (`max_connections=40`, `shared_buffers=64MB`, `work_mem=2MB`,
  parallel workers bounded, JIT off). Clean migration reset/seed and migration
  smoke passed all migrations through `00081_managed_connection_tasks.sql`.
- Restricted query-plan gate passed all 11 seeded authorities under
  `app_runtime`: maximum execution time 42.039 ms, no disk sort and no
  unexplained sequential scan over 1,000 rows. The gate explicitly sets the
  runtime role before planning.
- Full API regression passed **1,096/1,096**, zero failures and zero skips in
  `output/settings-verification/api-full-seeded-final4.log`. Full web regression
  passed **385/385** in `web-full-final.log`. OpenAPI parity is 213/213.
- Workspace type sweep passed all 15 packages in
  `workspace-types-unrestricted.log`; production web build passed client and SSR
  compilation. Physical supervisor/worker acceptance passed 31/31 and launcher
  reboot/ownership checks passed 41/41. `platform doctor` passes the resource,
  database, environment and Node checks.
- The local PostgreSQL cluster is intentionally disposable and ignored by Git;
  no installed service was stopped or reloaded. Real OS reboot, backup/restore,
  live provider pairing, complete rendered recovery and whole-product resource
  comparison remain separate cutover gates.

## Next acceptance

- Finish final regression and rendered Settings/Analyzer/record recovery, Record
  witness query plans and resource checks. Commit/push verified coherent work.
- Complete final acceptance of fresh installed-worker execution and interactive
  operation database admission; both are authored and have focused evidence.
- Complete remaining lifecycle, reboot/restore, security and whole-product
  comparative/resource gates in [the cutover plan](docs/26-NODE_REACT_CUTOVER_PLAN.md).
  The cutover remains unaccepted.

- Root owns ignored output/playwright/dashboard-audit driver and evidence: read-only authenticated screen/navigation audit across four viewports; no business-data mutations. Recovery and CRUD journeys remain separate open gates.
- Dashboard browser audit: Playwright CLI login succeeded; 12 Site-admin routes passed 48 rendering checks across 1920x1080, 1440x900, 1024x768 and 390x844, with zero recorded HTTP errors, console/page errors, alerts or page overflow. Evidence: ignored output/playwright/dashboard-audit/screens.json and screenshots. This proves read-only rendering and initial Tab focus only; CRUD, complete keyboard/accessibility, Network/Platform and fault recovery remain open. Broader attempts repeatedly lost the CLI browser session; listener remains live on port 3000. Preserve in-progress broker hardening edits; no code staging or test overlap.

- Root added the documented public Profile self-edit journey at `/me`: schema-driven answers load from and save through the revisioned `members/me/fields` contract, repeat identities are preserved, and unauthorized, unavailable, conflict, retry, dirty, pending and success states are rendered. The member navigation exposes the route. Web typecheck passes; the affected web suite passes 385/385 after adding the new catalog messages. Full browser/rendered acceptance, database-backed profile mutation, and commit/push remain open because the current environment has unrelated dirty work and those gates were not run.
