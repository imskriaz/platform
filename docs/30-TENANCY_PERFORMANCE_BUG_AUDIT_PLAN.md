# Tenancy and performance revalidation

The original remediation milestone was accepted; historical findings/test/reset
receipts remain in Git. Revalidate against current source before treating an old
finding as a new defect or current acceptance. Existing broader audit/release
work remains tracked in [pending](../pending_log.md).

## Owning contracts and next audit

| Area | Revalidate before changing |
| --- | --- |
| Comments/reactions | Every parent existence check and mutation carries Network/Site plus target identity. Forced RLS/composite foreign keys supplement explicit predicates; foreign tenants must not block/delete/react to another tenant's records. |
| Task health/history | Bound active/history windows and explicit safe projections; no payload-heavy `SELECT *` or unbounded ledger aggregation. Deterministic capped attempt history. Add indexes/read models only from plans. |
| Network/Site lists | Measure correlated counts/metadata at representative tenant sizes; use bounded aggregates without changing output semantics. |
| Field lists | Shared explicit projection/count predicate; check scope/status/order/form-root exclusion against actual indexes. |
| Membership lists | Measure full-set count/materialization versus bounded paging. Changing count/keyset semantics requires OpenAPI revision, not a hidden repository change. |
| Request context | Resolver establishes trusted request-scoped actor/Network/Site/generation; reject missing/stale/inconsistent scope before transaction. Repositories cannot authorize free client IDs. |
| Site writes and task isolation | Forced RLS permits own-Site writes, owning Network administration and Platform authority. Site task/attempt readers cannot inspect sibling payloads; producers bind the exact nullable Network/Site context. Workers retain their dedicated authority. |
| Browser and live scope | A document owns one tenant and actor/permission scope. Navigation revalidates tenant/session and permissions before cached reads. Each navigation observes its shared queries: canceling it detaches only that consumer; the last consumer cancels the read. Changed scope cancels and clears queries before a fresh document; retired or canceled routes cannot publish late locale/cache results. Session response headers bind live admission to the exact resolved Network/Site used for authentication; topology/authorization changes invalidate pending admissions. |
| Mutation hooks | Preserve typed bounded lifecycle/context, rollback and durable post-commit retry ownership. Audit actual `beforeValidate`, `beforeCommit`, `afterCommit`, `onFailure` contracts before adding/changing a runner. Post-commit hooks never authorize writes. |

Core owns reusable tenancy/lifecycle; Plugins own business behavior. OpenAPI,
clients, services/hooks, migrations and all affected consumers change together.
No new API, tenant-specific exception, compatibility alias, unbounded queue or
cache without measured need and invalidation/expiry ownership.

Routing compares literal path segments, including underscores, and chooses the
longest matching prefix. The resolver admits at most 1,024 distinct in-flight
lookups, coalesces duplicates and releases capacity on settlement; capacity and
database failures return unavailable rather than falling back to another tenant.
Redirect APIs retain the canonical Site prefix and the operation path/query.
Transaction admission snapshots identity/lifetime before pool waits and accepts
only boolean authority flags. URL authoring must satisfy the migrated URL grammar.

## Delivery order and gates

1. Define actor/scope/threat model, error/revision/replay rules and measurable
   workloads/budgets. Follow [complete-feature acceptance](09-ROADMAP.md#complete-feature-acceptance-workflow).
2. Audit explicit scope plus forced-RLS coverage, then fix verified defects once
   at their shared owner with cross-tenant negative checks.
3. Capture restricted-role `EXPLAIN (ANALYZE, BUFFERS)` at small/large tenant sizes;
   justify indexes/projection/aggregate changes, lock timeouts and round trips.
   Record p50/p95/p99 for list/detail/health/mutations; no unexplained large scans,
   spills or lock waits.
4. When lifecycle contracts change, prove one representative Core and Plugin flow:
   authorization, rollback, duplicate delivery, hook timeout/cancel/failure and
   durable post-commit retry. Include query/pool/hook metrics and tenant denials
   without leaking tenant data.
5. Finish implementation/recovery before focused checks, then full workspace,
   applicable PostgreSQL/migration/RLS/query-plan/API/client/type/lint/build and
   security/resource gates. Changed admin states require four-viewport rendered
   acceptance through [engineering rules](28-ENGINEERING_RULES.md#ui-and-design).

Unit passes cannot establish database isolation or whole-product performance.
Unavailable required environment gates stay open. For corruption recovery use
[operations](10-OPERATIONS.md); reset requires exact disposable-database
confirmation and is never implied by prior reset permission/history.
