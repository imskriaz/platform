# Current coordination

Read this file for ownership, then the [documentation index](docs/00-DOCUMENTATION_INDEX.md).
Completed history is in Git; detailed acceptance belongs in the owning plan.

## Ownership

- Root owns durable Plugin operation recovery reconciliation: shared command
  policy, HTTP/OpenAPI, ledger/service/broker, Record witnesses/effect identities,
  cache staging, migrations 00079–00080, browser recovery/SDK/TextTools, catalogs
  and their tests. All editing agents have handed back their changes.
- Root owns this log and cutover-plan evidence; serialize database, build and
  browser gates. Preserve unrelated dirty work and protected data.
- Root owns ignored verification and rendered recovery evidence under
  `output/settings-verification/` and `output/playwright/`. The principal-isolation
  audit was read-only; no isolation correction has been implemented.
- The isolated PostgreSQL acceptance cluster remains intact. One fixture Network
  and its permanent root Site from failed cleanup remain by database invariant;
  its temporary requester/receipt were removed. Never disable the root guard.

## Current evidence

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

## Next acceptance

- Finish final regression and rendered Settings/Analyzer/record recovery, Record
  witness query plans and resource checks. Commit/push verified coherent work.
- Correct cross-principal installed-worker heap isolation and bound interactive
  operation database admission before acquiring a pool client.
- Complete remaining lifecycle, reboot/restore, security and whole-product
  comparative/resource gates in [the cutover plan](docs/26-NODE_REACT_CUTOVER_PLAN.md).
  The cutover remains unaccepted.
