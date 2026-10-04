# Tenancy, performance, and bug-fix plan

Date: 2026-10-04

This is the source audit and implementation record. Focused, full-workspace,
query-plan, migration-smoke, and PostgreSQL acceptance are complete. The
explicitly authorized development reset rebuilt the configured local database
through migration `00082` and removed the damaged relation.

## Findings

### P0 — cross-tenant correctness

- `api/src/core/comments/repository.ts:314` originally checked replies with
  only `parent_comment_id`. The composite parent foreign key prevents a true
  cross-tenant child, but the query did not express that invariant and could
  cause cross-tenant interference if identifier rules ever change. It now
  binds `network_id`, `site_id`, and the parent comment in one statement, with
  an index-backed existence query.
- `api/src/core/comments/repository.ts:333` deletes a reaction by
  `comment_id,user_id` without the tenant columns. The target comment is
  tenant-checked first, but the mutation should still carry the complete scope
  so every write is independently safe under retries, future ID changes, and
  RLS-policy changes.

### P1 — unbounded or avoidable database work

- `api/src/core/task-management/service.ts:128-136` aggregates the entire
  `background_tasks` table for every health request. It has no time window for
  historical rows and no bounded queue list before grouping. This will become a
  recurring full-table scan as the ledger grows. Add a bounded health snapshot
  query (active rows plus a fixed completed window), a supporting partial index,
  and a cached/periodic read model only if measurements prove the query remains
  expensive.
- `api/src/core/task-management/service.ts:152`, `:174`, and `:206` use
  `SELECT *`/`RETURNING *` for administrative task reads. Payloads can be up to
  the task limit and are not needed for summary responses. Replace these with
  one explicit column projection and return the inserted row directly from
  `INSERT ... RETURNING id,...`; cap attempt history and define ordering.
- `api/src/core/admin-assets-network/network-sites.ts:42-55` performs two
  correlated counts per Network, and `:79-95` performs a correlated metadata
  aggregate plus a grouped settings join for every Site. These are likely
  latency multipliers on large installations. Measure with seeded multi-tenant
  data, then replace with pre-aggregated joins or bounded lateral aggregates,
  keeping the same output contract.
- `api/src/core/field/repository.ts:32-87` repeats a complex count predicate and
  a `SELECT *` CTE before joining fields. Use a shared typed projection, avoid
  `SELECT *`, and verify indexes for `(network_id, site_id, status, sort_order,
  id)` and the form-root exclusion.
- `api/src/plugins/memberships/repository.ts:81-112` materializes the complete
  filtered membership set to calculate both page rows and a count. This is
  predictable but can be expensive for broad searches. Compare a bounded
  keyset endpoint (with an explicit count mode) against the current contract;
  do not change pagination semantics without an OpenAPI revision.

### P1 — API and hook boundary gaps

- Tenant scope is passed as an ordinary `TenantContext` argument across many
  services. Establish one request-scoped, validated context created by the
  resolver, and require repositories to accept a typed scope object rather than
  free-form IDs. Reject a site without its network, stale resolver generations,
  and missing context before opening a transaction.
- Every tenant-owned mutation should expose the same lifecycle shape:
  `beforeValidate`, `beforeCommit`, `afterCommit`, and `onFailure`, carrying
  tenant, actor, request/idempotency key, revision, and outcome. Hooks must be
  synchronous with bounded execution for validation and transactional phases;
  post-commit hooks must be safe to retry and must never authorize a write.
- API input/output schemas, generated clients, service methods, and hooks must
  be changed together. OpenAPI remains the HTTP authority; migrations remain
  the schema authority; Core owns generic tenancy and lifecycle primitives;
  Plugins own business behavior.

## Implementation order

1. **Contract and threat model** — document tenant invariants, actor/scope
   matrix, error mapping, idempotency and revision rules, hook ordering, and
   the edge-case matrix (offline, stale, missing, partial, reconnect, retry,
   duplicate/concurrent, queue/storage full, reboot, timeout, cancellation,
   malformed input, expiry, and dependency failure).
2. **Tenant guard** — add the validated request context and repository scope
   types; audit every tenant-owned query and mutation for explicit scope and
   forced-RLS coverage. Add cross-tenant negative tests before optimization.
3. **Immediate bug fixes** — correct comment deletion and reaction predicates;
   add regression tests proving foreign-tenant rows cannot block, change, or be
   observed. Keep the changes migration-free unless query-plan evidence needs
   an index.
4. **Query and index work** — capture `EXPLAIN (ANALYZE, BUFFERS)` for the
   affected paths at small and large tenant sizes. Add only indexes justified by
   plans; replace broad projections/correlated aggregates; bound health and
   history queries. Re-run restricted-role plans and lock/timeout checks.
5. **Lifecycle hooks and API** — implement the shared hook runner and typed
   events, wire one representative Core flow and one Plugin flow, regenerate
   clients, and verify authorization, transaction rollback, duplicate delivery,
   hook timeout/failure, and post-commit retry behavior.
6. **Operational and UI completion** — add metrics for query duration, rows,
   pool wait, hook duration/failure, and tenant mismatch denials. Update admin
   loading/empty/error/retry states and run rendered acceptance for all affected
   roles and four required viewports.

## Acceptance matrix

- **Security:** foreign Network/Site reads, writes, deletes, reactions, hooks,
  retries, and replay attempts fail closed; RLS remains forced; no client scope
  value is trusted as authorization.
- **Correctness:** duplicate and concurrent requests are idempotent or return
  a typed conflict; stale revisions are rejected; rollback leaves no partial
  rows or hook effects; reconnect and reboot recover from durable state.
- **Performance:** p50/p95/p99 budgets are recorded for list, detail, health,
  and mutation paths; plans show bounded scans, no unexplained sequential scan
  on large tenant tables, no disk spill, and bounded round trips.
- **API/hooks:** OpenAPI parity, generated client parity, typed errors, hook
  ordering, timeout/cancellation, and plugin isolation checks pass.
- **Verification:** focused tests, restricted PostgreSQL/query-plan checks,
  full API/web/type/lint/build regression, security/resource checks, then
  Playwright snapshots and request/console/overflow checks. Any unavailable
  environment gate remains explicitly open.

## Operational recovery

The configured development database previously reported `invalid page in block
0` for `plugin_operation_command_pkey`. Because the database was explicitly
declared disposable, the guarded development reset rebuilt it and reseeded all
migrations through `00082`. The repaired primary-key index is valid and the
PostgreSQL acceptance suite now runs against the configured database. Future
automation must keep the exact-database reset guard and must never reset a
database implicitly.

## Explicit exclusions

Do not add tenant-specific production exceptions, compatibility aliases, a
second API, an unbounded queue, or a cache before measurements establish the
need and invalidation/expiry ownership. Do not treat passing unit tests as
evidence for PostgreSQL isolation or whole-product performance.
