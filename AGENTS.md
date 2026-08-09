# AlumniCommons Repository Rules

These rules apply to every file and implementation in this repository.

## Clean implementation

- Keep code explicit, readable, cohesive, formatted, and maintainable. Do not compress logic into clever one-liners or dense abstractions that make review harder.
- Every fact, contract, configuration value, rule, and capability must have exactly one declared source of truth. Do not create or retain duplicate authorities.
- If two candidate sources of truth conflict, stop before applying any change. Report the conflicting sources, values, and likely impact, then ask the user to clarify which source is authoritative. Do not guess, merge the values, use last-write-wins, or update both.
- Deliver complete production paths. Do not leave placeholders, fake success states, disconnected controls, dead code, commented-out code, speculative abstractions, or TODO-only implementations.
- Keep responsibilities separated and names precise. Comments explain intent or risk; they do not restate the code.
- Remove unused imports, variables, dependencies, routes, components, configuration, and generated artifacts before considering work complete.

## No compatibility layer

- Use clean cutovers. Do not add or retain legacy aliases, namespace bridges, deprecated routes, dual-read or dual-write paths, fallback environment-variable names, compatibility wrappers, or transitional UI.
- When a contract changes, update all producers, consumers, tests, documentation, generated contracts, migrations, and operational configuration in the same change.
- Backward compatibility may be introduced only when the user explicitly requests a specific compatibility requirement.
- Version and dependency validation for current modules is required; it is not permission to retain legacy application behavior.

## No junk

- Do not commit runtime binaries, logs, error dumps, temporary files, caches, build output, editor state, local secrets, copied dependencies, or abandoned generated files.
- Generated source must have one authoritative input, a reproducible generation command, and drift verification in CI.
- Delete replaced implementation after the replacement is verified. Do not keep two paths “just in case.”

## Database quality and performance

- Executable PostgreSQL migrations and generated sqlc contracts are the only schema authority. Do not maintain a second schema definition.
- Store each business fact in one authoritative location. Do not duplicate mutable source data across tables, columns, JSON, caches, or projections.
- A derived copy is allowed only when it is an explicitly named, rebuildable projection with one documented source of truth and a tested refresh path.
- Use typed relational columns for every value used in filtering, joins, sorting, authorization, uniqueness, aggregation, reporting, retention, or indexing.
- Use JSON only for opaque payloads that are stored and retrieved as a whole. Do not place queryable business data in JSON.
- Design from real access patterns. Add the smallest useful constraints and indexes, verify important queries with `EXPLAIN (ANALYZE, BUFFERS)`, and remove unused or duplicate indexes.
- For every production query, use the fastest reliable access path that preserves exact results, forced RLS, constraints, and transaction semantics. Select only required columns, use deterministic bounded pagination, eliminate N+1 access, and prefer indexed joins or lookups proven against representative data.
- Treat an unexplained sequential scan, repeated lookup, excessive row estimate error, sort spill, lock wait, or avoidable network round trip on a critical path as unfinished work. Record the verified query plan and latency evidence for release-critical queries.
- Keep the schema free of abandoned tables, columns, indexes, policies, triggers, duplicated facts, and placeholder data structures.
- Database performance is a release requirement alongside correctness, tenant isolation, and data integrity; do not trade away any of these requirements.

## Completion gate

- Format, lint, type-check, test, build, and smoke-test every affected surface in proportion to risk.
- Use the SmartOfficeChrome browser bridge through the GAP controller for every browser inspection, navigation, interaction, screenshot, and UI verification. Use station `Windows PC 190E` unless the user explicitly names another station; do not substitute generic browser automation.
- Capture browser evidence for affected desktop and mobile states before declaring UI work complete.
- Confirm that every affected concept has one named authority and that no unresolved authority conflict remains.
- Treat warnings, migration drift, generated-contract drift, stale data-model documentation, and unexplained peer-dependency failures as unfinished work.
- Mark documentation as `target`, `implemented`, or `verified` based on evidence; never describe target behavior as complete.

## Commit and sync

- Every completed, gate-passing change is committed immediately and pushed to the GitHub remote. Verified work is never left uncommitted or out of sync.
- Commit only after the completion gate passes; commits are structured and follow the repository's message style.
- Secrets, local environment files, runtime artifacts, and anything listed under No junk are never committed.
