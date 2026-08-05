---
type: Engineering Ruleset
title: AlumniCommons Clean Implementation Ruleset
description: Mandatory clean-cutover, maintainability, repository hygiene, and verification rules for every implementation.
tags: [engineering, code-quality, clean-cutover, repository-hygiene, verification]
status: active
generated: { by: codex/gpt-5, at: '2026-08-05T23:18:00+06:00' }
sources:
  - { id: repository-rules, resource: ../AGENTS.md, title: Repository rules }
  - { id: repository, resource: ./08-REPOSITORY.md, title: Repository structure }
  - { id: completion-plan, resource: ./13-PROJECT_COMPLETION_PLAN.md, title: Project completion plan }
---

# AlumniCommons Clean Implementation Ruleset

## Decision

AlumniCommons uses clean implementation and clean cutovers. The repository does not retain legacy compatibility paths or implementation junk unless a specific compatibility requirement is explicitly approved.

## Mandatory Rules

1. **No compatibility layer.** Do not keep legacy aliases, namespace bridges, deprecated routes, dual-read/dual-write behavior, fallback variable names, compatibility wrappers, or transitional screens.
2. **One authoritative path.** Every capability, contract, setting, and generated artifact has one current source of truth.
3. **Authority conflict stops work.** If two candidate sources of truth disagree, do not change either source or its consumers. Report the conflicting sources, values, and impact, then ask the user to designate the authority before implementation continues. Never guess, merge, use last-write-wins, or update both.
4. **Readable implementation.** Prefer explicit control flow, precise names, focused functions, and clear module boundaries over compressed or clever code.
5. **No placeholders.** A visible control or documented capability must connect to real authorization, persistence, validation, failure handling, and tests before it is presented as implemented.
6. **No repository junk.** Runtime binaries, logs, caches, dumps, temporary files, build output, secrets, abandoned source, dead code, and unused dependencies do not belong in source control.
7. **Replace completely.** When a new implementation is verified, remove the replaced path in the same change.
8. **Update the whole contract.** A breaking change updates code, database, APIs, generated contracts, tests, configuration, operations, and OKF documentation together.
9. **Evidence before completion.** Formatting, lint, types, tests, builds, migrations, drift checks, and relevant smoke tests must pass before status becomes `verified`.

## Database Rules

1. **Single executable authority.** PostgreSQL migrations and generated sqlc contracts define the schema. Do not maintain a duplicate DBML/schema representation.
2. **One fact, one authority.** A mutable business fact has exactly one authoritative storage location.
3. **Projections are derived.** Search, analytics, feed, rank, and reporting copies must be explicitly rebuildable from their named source of truth; they never become a second authority.
4. **Typed columns for queried data.** Values used by filters, joins, sorting, permissions, uniqueness, aggregation, reporting, retention, or indexes use typed relational columns.
5. **JSON is opaque.** JSON is allowed only when the application stores and retrieves the payload as a whole. Queryable business attributes do not belong in JSON.
6. **Performance is designed.** Every important access pattern has an intentional constraint/index plan and is verified with `EXPLAIN (ANALYZE, BUFFERS)` against representative data.
7. **Fastest reliable query path.** Every production query uses the lowest-latency proven path that returns exact results and preserves forced RLS, constraints, transactions, and audit behavior. Select only required columns, use deterministic bounded pagination, eliminate N+1 access, and use indexed joins or lookups verified against representative data.
8. **Critical plan failures block release.** An unexplained sequential scan, repeated lookup, excessive row estimate error, sort spill, lock wait, or avoidable network round trip on a critical path remains unfinished until the plan and latency evidence are acceptable.
9. **No database junk.** Remove abandoned or duplicated tables, columns, indexes, policies, triggers, projections, and placeholder structures.
10. **Integrity and isolation remain mandatory.** Performance work cannot weaken constraints, forced RLS, transaction boundaries, audit integrity, or recovery behavior.

## Clean-Cutover Test

Before accepting a change, verify:

- Searching for the replaced name, route, variable, type, and component returns no live implementation reference.
- Every affected concept has one named source of truth, and no unresolved authority conflict remains.
- Only one production path can perform the behavior.
- No fallback silently changes tenant, scope, identity, policy, domain, or configuration.
- Generated files reproduce from their authoritative schema without manual edits.
- Queryable values are typed columns, each fact has one authority, and every derived copy has a tested rebuild path.
- Release-critical queries have representative `EXPLAIN (ANALYZE, BUFFERS)` and latency evidence showing the fastest reliable path without isolation or integrity regressions.
- Failed or partial work is reported as `target` or `implemented`, never `verified`.

## Relationship to Interface Density

The [UI Experience Ruleset](15-UI_EXPERIENCE_RULESET.md) requires compact but readable interfaces. That is an interface-density decision, not permission to compress source code. UI may be concise; implementation must remain explicit and clean.
