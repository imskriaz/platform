# AlumniCommons Knowledge Bundle Log

## 2026-08-10 — Fast Development and Direct API Routing

* **Runtime modes**: `platform dev` uses Turbopack and Fast Refresh; `platform start` uses a fingerprinted production build through `next start`, so shared-domain navigation never performs development compilation.
* **Public routing**: Caddy owns port 80, sends `/api/*` directly to Go, and sends page traffic to the internal Next.js listener on port 3000. The duplicate Next.js API proxy was removed.
* **Constrained hosts**: The 8 GiB profile retains single-job Go builds while raising the web heap ceiling to 1024 MB; Turbopack's incremental filesystem cache replaces forced webpack compilation.

## 2026-08-10 — WordPress-Style Tenancy and Central Login

* **Site addressing**: Site Address is one free-text hostname plus optional path. Resolution uses an indexed exact-host/ancestor-prefix lookup, so subdomains, custom domains, and subdirectories share one routing authority.
* **Administration**: Platform Sites can be created, edited, and moved between Networks. Live Site-owned rows and role assignments move atomically; immutable audit history retains its original Network fact.
* **Central identity**: Every login issues an Account-scoped session. Membership and role metadata are loaded for the resolved Site/Network on every authorization check; accounts are never copied between tenants.
* **Cross-domain SSO**: All custom-domain `/login` routes use the central auth origin and a 60-second single-use handoff to establish a first-party cookie on the destination domain.
* **Database management**: `/admin/database` now includes the operational report, bounded table rows/structure, and an audited, timeout-constrained SQL console for the dedicated Platform capability.

## 2026-08-08 — Schema Consolidation and Production-Path Cutover

* **Schema**: The 00001–00011 migration chain was consolidated into one reviewed baseline (44 application tables, all forced RLS). Dead structures were dropped (`refresh_token`, the unused workflow engine, `location`/`entity_location`); `entity_field_value` became the canonical typed meta store; `setting`, `entity_term`, and an entity-subtype `form_submission` were added.
* **Access model**: One role model for all scopes (platform roles merged into `role` with `scope_type='platform'`). Access levels: guest (anonymous), user (active membership), moderator and administrator (seeded roles).
* **Production paths**: Form submissions persist; post creation records authorship and emits an outbox event consumed by the search projection; fabricated DTO data was removed; member profile read/write APIs exist with privacy-rule enforcement; the admin overview, profile builder, member profile, and settings pages bind to live APIs; the prototype frontend surface was deleted.
* **Data model doc**: [Data Model](03-DATA_MODEL.md) rewritten against the consolidated baseline.

## 2026-08-06 — Domain-Resolved Administration

* **Single admin authority**: Removed the duplicate prototype admin and obsolete scope/ID browser routes. Verified domains now enter administration through `/admin`.
* **Role resolution**: The API derives available Platform, Network, and Site scopes from the authenticated account and the Network/Site resolved from the hostname; browser URLs do not carry tenant identifiers.
* **Task routes**: Admin work surfaces live beneath `/admin`; currently implemented: the scoped overview and `/admin/database`.
* **Historical state**: This entry described the read-only database surface before the 2026-08-10 Platform SQL console cutover.

## 2026-08-06 — Repository Documentation Migration

* **Migration**: Moved the repository guide and local development project log into the `docs/` knowledge bundle.
* **Knowledge model**: Added typed Open Knowledge metadata to both documents and registered them in the bundle index.
* **References**: Updated documentation links and the documented repository tree for the clean cutover.

## 2026-08-05 — Stack, Database, and Contract Convergence

* **Runtime**: Upgraded to Go 1.26.5, Fiber 3.4, pgx 5.10, PostgreSQL 18.4, Node 24.18 LTS, Next.js 16.3.0, React 19.2.8, TypeScript 7.0.2, ESLint 10.8, pnpm 11.20, and Turbo 2.10.8.
* **Contracts**: Added sqlc 1.31.1 generated queries, OpenAPI TypeScript generation, pinned ogen OpenAPI 3.1 Go contracts, and drift verification.
* **Database quality**: Normalized queryable profile visibility and typed profile values, retained JSON only for opaque whole values, and added EXPLAIN-verified current-path indexes.
* **Security**: Separated bootstrap and non-superuser runtime roles; verified unscoped runtime reads return zero and forced RLS covers 52/52 tables.
* **Operations**: Added OpenTelemetry OTLP tracing, durable PostgreSQL outbox claiming/retry, bounded pre-tenant routing views, and clean runtime restarts on ports 80 and 8080.
* **Branding**: Migrated remaining persisted seed-era namespace values to AlumniCommons without a compatibility path.

## 2026-08-05 — Clean Implementation Rules

* **Decision**: Adopted clean cutovers with no legacy compatibility aliases, shims, fallback variables, deprecated routes, or dual implementation paths unless explicitly required.
* **Quality**: Required readable code, complete production paths, removal of repository junk and replaced code, reproducible generation, and evidence-backed verification.
* **Creation**: Added the [Clean Implementation Ruleset](16-ENGINEERING_RULESET.md) and repository-wide `AGENTS.md` instructions.
* **Database decision**: One authoritative location per fact; typed columns for queryable data; JSON only for opaque payloads; rebuildable projections; performance and index evidence required; no abandoned database structures.
* **Schema authority**: PostgreSQL migrations and generated sqlc contracts are the single executable truth; the duplicate DBML was removed to prevent drift and invented schema claims.
* **Query performance rule**: Production queries must use the fastest reliable path proven with representative plans and latency evidence while preserving exact results, forced RLS, integrity, and transaction behavior.
* **Source-of-truth conflict gate**: Every concept has one authority. When candidate authorities conflict, implementation stops before writes and the user must designate the governing source; guessing, merging, last-write-wins, and updating both are prohibited.

## 2026-08-05 — Admin Security and Runtime Configuration

* **Implementation**: Added opaque token sessions, scoped capabilities, deny precedence, Network/Site admin services, CMS revision/status operations, approved module lifecycle operations, and capability-gated admin/profile routes.
* **Security**: Browser origins now derive from active database `site_domain` records; unknown or inactive domains fail as invalid. Static origin environment lists were removed.
* **Configuration**: Standardized runtime variables to generic names. `WEB_PORT=80` is the website and administration entrypoint; `API_PORT=8080` remains internal.
* **Historical verification**: PostgreSQL 16 migration/rollback/seed, Go tests, Compose expansion, and Caddy validation passed before the PostgreSQL 18 upgrade.

## 2026-08-05 — UI Experience Rules

* **Creation**: Added the [Compact and Calm UI Experience Ruleset](15-UI_EXPERIENCE_RULESET.md).
* **Decision**: AlumniCommons interfaces must remain compact but readable, task-first, role-aware, progressively disclosed, and layered from common work to advanced evidence/recovery.

## 2026-08-05 — Phase 1 Implementation

* **Implementation**: Added the global account and Network-membership boundary, Platform-to-Network profile inheritance, CMS contracts, approved modules, audit immutability, and forced RLS.
* **Verification**: Validated PostgreSQL migration/seed/down-up behavior, tenant denial rules, Go profile resolution, pnpm production build, and browser flows.
* **Creation**: Added [Phase 1 Implementation and Parity Evidence](14-PHASE1_IMPLEMENTATION_AND_PARITY.md) with explicit Verified, Implemented, Partial, and Target status.
* **Correction**: Completed the AlumniCommons technical namespace migration and removed the raw database editor product surface.

## 2026-08-05

* **Migration**: Converted all documentation concepts to Open Knowledge Format v0.2 with typed YAML frontmatter.
* **Creation**: Added the bundle [index](index.md) for progressive disclosure and this update log.
* **Creation**: Added [Product Parity and Critical Flows](06-PRODUCT_PARITY_AND_FLOWS.md), [Full Code Audit](12-FULL_CODE_AUDIT.md), and [Project Completion Plan](13-PROJECT_COMPLETION_PLAN.md).
* **Update**: Standardized user-facing product branding as AlumniCommons and reconciled the executable migration model.
