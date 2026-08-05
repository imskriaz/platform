---
type: Delivery Plan
title: AlumniCommons Project Completion Plan
description: Canonical outcome-driven delivery sequence, key results, dependencies, release gates, and definition of done.
tags: [delivery, plan, objectives, key-results, release-gates]
status: draft
generated: { by: codex/gpt-5, at: '2026-08-05T20:57:22+06:00' }
sources:
  - { id: parity-flows, resource: ./06-PRODUCT_PARITY_AND_FLOWS.md, title: Product parity and critical flows }
  - { id: full-audit, resource: ./12-FULL_CODE_AUDIT.md, title: Full code audit }
---

# AlumniCommons Project Completion Plan

## Planning Model

This is the canonical delivery plan. It is outcome/key-result based: work is complete only when a measurable result and its automated evidence exist.

Inputs:

- [Product parity & critical flows](06-PRODUCT_PARITY_AND_FLOWS.md)
- [Full code audit](12-FULL_CODE_AUDIT.md)
- [UI/UX audit](11-UI_UX_AUDIT.md)
- [Executable PostgreSQL migrations](../services/api/db/migrations/)
- Existing architecture, data model, admin, member, stack, and operations specifications

## Definition of Project Completion

AlumniCommons is complete when:

1. The agreed LinkedIn-class member capability matrix, WordPress Admin-class workflow matrix, and WordPress-class website/CMS matrix are signed off with no P0/P1 gaps.
2. All critical flows F1-F10 pass API integration, RLS isolation, browser, accessibility, and observability acceptance suites.
3. Security, privacy, payment, backup/restore, performance, and disaster-recovery gates pass in a production-like environment.
4. Web, admin, API, workers, realtime, storage, search, and mobile have owned runbooks, SLOs, rollback procedures, and versioned contracts.
5. Documentation says what is target vs implemented vs verified and is generated/checked where practical.

Visual prototypes, schemas without migrations, endpoints without authorization, and manual happy-path demonstrations do not count as completed capabilities.

## Delivery Principles

- Ship vertical user outcomes, not disconnected layers.
- Fail closed for tenant, identity, authorization, and external provider uncertainty.
- Keep commands transactional; publish side effects through the outbox after commit.
- Treat generated OpenAPI/sqlc artifacts and migrations as versioned contracts.
- Build shared CMS/admin primitives before duplicating feature-specific screens.
- Use parity references to test outcomes, while maintaining original AlumniCommons product design.
- Hold one release gate at a time; unfinished foundation work blocks downstream feature expansion.

## Objective 0 — Establish a Secure, Reproducible Foundation

**Outcome:** every contributor and CI can build, test, migrate, and run the same secure baseline.

### Key Results

- KR0.1: `pnpm install --frozen-lockfile`, root lint, typecheck, unit test, and production build pass non-interactively.
- KR0.2: Go format, vet, unit, race, integration, migration, and RLS suites pass in CI.
- KR0.3: No high/critical production dependency advisories; approved exceptions have owner and expiry.
- KR0.4: Raw SQL/generic DB admin endpoints are absent from production builds and protected locally.
- KR0.5: Secrets are supplied through environment/secret management; no real/default production secrets are committed.
- KR0.6: API starts only after configuration validation and dependency readiness; liveness and readiness are distinct.

### Work Packages

1. Add package-manager pin, ESLint flat config, Prettier, test tasks, Turbo outputs, CI workflow, and dependency policy.
2. Add config loaders for API/web/workers with environment validation and safe defaults.
3. Pin container versions/digests; use portable named volumes and development profiles.
4. Add request IDs, structured logs, graceful shutdown, timeouts, body limits, rate limiting, metrics, and traces.
5. Add Testcontainers-based PostgreSQL/Valkey/MinIO/Centrifugo test harness.
6. Use the permanent `alumnicommons` repository/package namespace and migrate every prior namespace, environment, database, container, and secret-key identifier through a documented clean cutover with no compatibility aliases.

### Exit Gate G0

Fresh clone to green CI and local stack using documented commands; security smoke suite confirms admin/DB endpoints are not publicly reachable.

## Objective 1 — Resolve the Data Model & Enforce Tenant Isolation

**Outcome:** one authoritative schema supports global identity, tenant-owned data, polymorphic entities, and tested fail-closed access.

### Architecture Decisions Required

- **ADR-001 — Entity identity:** universal BIGINT `entity` registry for polymorphic relations; recorded as the implemented Phase 1 decision.
- **ADR-002 — Global person model:** recommended split: global `account/person` identity; network-scoped profile/membership/roles. Do not store the same person as unrelated tenant users.
- **ADR-003 — Tenant integrity:** define composite tenant foreign keys/invariants, platform-scope rows, and system-template ownership.
- **ADR-004 — RLS execution:** least-privilege roles, `FORCE ROW LEVEL SECURITY`, transaction-local network/site/user/request context, and privileged maintenance path.
- **ADR-005 — Schema authority:** forward PostgreSQL migrations and generated sqlc contracts are the only schema authority; conceptual docs must not duplicate the executable schema.
- **ADR-006 — Module model:** define trusted first-party modules vs sandboxed/remote extensions and their schema/migration permissions.

### Key Results

- KR1.1: Migrations, seeds, sqlc queries, OpenAPI types, and conceptual docs use one identity/column model.
- KR1.2: Every tenant-owned table has an explicit ownership path and indexed RLS predicate.
- KR1.3: Cross-tenant read/write/delete/reference tests cover every tenant-owned table and fail closed.
- KR1.4: Unknown/inactive domains return an explicit error and never resolve to a default tenant.
- KR1.5: Application connections cannot bypass RLS; platform operations use an audited, narrowly scoped path.
- KR1.6: Baseline indexes/unique constraints support dedupe, idempotency, feed, messages, memberships, workflow, outbox, search, and reporting queries.

### Work Packages

1. Keep one manageable executable schema and add tables only for accepted Phase capabilities and measured access patterns.
2. Add missing constraints, compound tenant keys, partial unique constraints, check constraints, timestamps, retention fields, and indexes.
3. Build forward-only migrations and a migrate command; never edit applied migrations after baseline is declared.
4. Generate sqlc repositories and prohibit ad hoc SQL outside reviewed query packages/read models.
5. Implement one transaction runner that sets `app.network_id`, `app.site_id`, `app.user_id`, and request/correlation context safely.

### Exit Gate G1

Automated migration from empty DB and previous baseline succeeds; schema drift is zero; full cross-tenant matrix passes using the real application DB role.

## Objective 2 — Deliver Identity, Membership & Authorization

**Outcome:** a real person can securely register once, join multiple networks, and receive only permitted access.

### Key Results

- KR2.1: OTP/magic-link challenge issuance and consumption include hashing, expiry, attempt limits, rate limits, replay prevention, and audit.
- KR2.2: Access/session/refresh rotation supports reuse detection, revocation, device view, logout-all, and CSRF-safe web cookies.
- KR2.3: Invitation, join request, approval, suspension, leave, and rejoin flows are idempotent and tested.
- KR2.4: Stable permission keys, role inheritance/scope, deny rules, time limits, and impersonation audit are enforced server-side.
- KR2.5: All existing API routes require an explicit public/authenticated/permission policy.
- KR2.6: Auth, onboarding, forbidden, session-expired, recovery, and account settings UX pass browser and accessibility tests.

### Vertical Slice

Domain resolution → signup → verification → membership → profile basics → authenticated member shell → logout/recovery.

### Exit Gate G2

One global account joins two networks and receives different roles without data leakage; revoked sessions and denied permissions fail across API, web, and realtime authorization.

## Objective 3 — Build the WordPress-Class CMS & Admin Core

**Outcome:** a non-developer can create, configure, publish, and operate a complete multi-site website.

### Key Results

- KR3.1: Platform/network/site admin shells have URL-addressable navigation, scope indicators, breadcrumbs, responsive drawers, search, and permission-aware menus.
- KR3.2: Posts, pages, custom types, taxonomies, fields, media, comments, users, and settings support full CRUD, bulk action, trash/restore, and audit.
- KR3.3: Block editor supports registry, nested blocks, patterns, inspector controls, drag/reorder, undo/redo, preview, autosave, revisions, and conflict handling.
- KR3.4: Theme tokens, templates, template parts, navigation, logo/favicon, responsive preview, and safe inheritance are persistent.
- KR3.5: Publishing supports draft/review/schedule/private/published states, preview links, revisions, restore, cache invalidation, sitemap, canonical metadata, and structured data.
- KR3.6: Module lifecycle shows capabilities/dependencies, runs idempotent migrations, registers extensions safely, and supports disable/rollback.
- KR3.7: Site health covers DB, cache, queues, scheduler, storage, realtime, email, search, migrations, version, and security posture.

### Recommended Build Order

1. Shared admin shell, design system, accessible primitives, form/error/toast contracts.
2. OpenAPI-backed content/type/schema/media APIs.
3. Revision/autosave/publishing workflow.
4. Block registry, renderer, editor, templates, and theme system.
5. Navigation, SEO, forms, comments/moderation, import/export, settings, health.
6. Module/plugin contract and approved first-party modules.

### Exit Gate G3

From a new network, an admin creates a site, applies a theme, builds navigation and pages, uploads media, reviews/publishes content, maps a domain, and safely restores a revision with no developer/database action.

## Objective 4 — Deliver the LinkedIn-Class Member Core

**Outcome:** members can build professional identity, form a network, publish, discover opportunities, and communicate.

### Key Results

- KR4.1: Configurable professional profiles cover all baseline sections, visibility, verification, completion, and public/member views.
- KR4.2: Follow/connect/request/accept/decline/remove/block/mute flows enforce cardinality, privacy, dedupe, and graph permissions.
- KR4.3: Feed supports configured post formats, audience controls, reactions, comments/replies, repost/quote, mentions, hashtags, save, report, pagination, and ranking modes.
- KR4.4: Search covers people, posts, jobs, organizations, groups, events, and courses with permissions, filters, typeahead, and saved/recent searches.
- KR4.5: Organizations/groups support pages, membership/following, roles, content, moderation, jobs/events, and analytics.
- KR4.6: Notification center, preferences, email/push delivery, grouping, dedupe, deep links, and read state are implemented.
- KR4.7: Member web shell and core flows meet WCAG 2.2 AA, mobile breakpoints, reduced motion, locale, and performance budgets.

### Vertical Slice

Complete profile → discover person → connect/follow → publish post → interact → receive notification → search/find again.

### Exit Gate G4

Critical member flows run on persisted data, not prototype arrays; feed/search/notification projections reconcile from outbox events and recover idempotently after worker retries.

## Objective 5 — Deliver Jobs, Messaging, Realtime & Safety

**Outcome:** professional opportunity and communication workflows are durable, realtime, and safe.

### Key Results

- KR5.1: Organization job posting, review, search, alerts, save, apply, screening, applicant queue, workflow status, and notification flows pass end to end.
- KR5.2: 1:1/group messaging supports durable send, client idempotency, attachments, reply/reaction/edit policy, typing, presence, delivery/read state, search, archive, mute, and retention.
- KR5.3: Centrifugo tokens/channels are authorized by user, tenant, site, and thread; publication occurs only after commit.
- KR5.4: Report/block/mute, spam/abuse controls, moderation queue, policy action, appeal, and evidence/audit retention pass safety tests.
- KR5.5: Search/feed/message lists meet pagination and measured performance targets at representative scale.

### Exit Gate G5

Job application and messaging/safety flows pass concurrency, retry, abuse, access-revocation, and cross-tenant suites in a production-like environment.

## Objective 6 — Complete Commerce, Credentials, Reporting & AI Controls

**Outcome:** monetization and advanced platform capabilities are financially correct, auditable, and permission-safe.

### Key Results

- KR6.1: Offers, carts, immutable order snapshots, payment intents, authenticated webhook inbox, refunds, and reconciliation are idempotent.
- KR6.2: Subscriptions, trials, entitlements, quotas, cancellation, expiry, and revocation drive access consistently.
- KR6.3: Membership cards, tickets, certificates, QR verification/revocation, replacement, and asset generation are implemented.
- KR6.4: Point ledger, rank projection, daily metrics, and dashboards rebuild from authoritative events and reconcile nightly.
- KR6.5: AI/action runs record model/prompt version, input/output, token/cost, approval, audit, safety policy, cancellation, and idempotency.
- KR6.6: No AI or payment provider can directly mutate protected domain data outside authorized commands.

### Exit Gate G6

Purchase → payment webhook → entitlement/membership/credential and refund → revocation each reconcile exactly once; dashboards and AI approval queues are auditable and reproducible.

## Objective 7 — Mobile, Scale & Production Readiness

**Outcome:** AlumniCommons operates reliably across web/mobile under agreed load and recovery targets.

### Key Results

- KR7.1: Expo app covers auth, profile, feed, connections, jobs, messaging, notifications, offline-safe drafts, deep links, and push.
- KR7.2: Public pages meet agreed p75 Core Web Vitals; API and worker SLOs pass representative load/soak tests.
- KR7.3: Backup restore and PITR drills meet documented RPO/RTO with evidence; tenant export/erase is tested.
- KR7.4: Alerting, dashboards, on-call runbooks, incident response, capacity triggers, and cost budgets are operational.
- KR7.5: Security review covers threat model, SAST/SCA/secret scanning, RLS, auth, SSRF/upload, XSS/CSRF, realtime, payments, privacy, and penetration testing.
- KR7.6: Blue/green or canary deployment, migration compatibility, maintenance mode, feature flags, and rollback drills pass.

### Exit Gate G7

Production readiness review signs off security, reliability, performance, accessibility, privacy, support, and rollback evidence; no unresolved P0/P1 findings remain.

## Release Sequence

| Release | Objectives | User-visible result |
|---|---|---|
| R0 — Secure foundation | O0-O1 | Reproducible stack, authoritative schema, enforced isolation |
| R1 — Identity & site launch | O2 + CMS subset | Register/join; admin launches a real branded site |
| R2 — CMS/admin parity core | O3 | WordPress-class daily publishing and site operations |
| R3 — Member parity core | O4 | Real profile, graph, feed, organization, search, notification flows |
| R4 — Opportunity & communication | O5 | Jobs, applications, realtime messaging, moderation |
| R5 — Commercial platform | O6 | Billing, entitlements, credentials, reporting, controlled AI |
| R6 — General availability | O7 | Mobile and production readiness at target scale |

Do not attach calendar dates until team capacity, target load, supported locales, payment providers, and the signed parity matrix are known. Estimate each release after architecture decisions and backlog decomposition.

## Parallel Workstreams After G1

| Workstream | Owns | Depends on |
|---|---|---|
| Platform security | Auth, authorization, tenancy, audit, policy | O0-O1 |
| CMS/admin | Content, media, editor, themes, navigation, modules | Contracts + identity |
| Member/social | Profile, graph, feed, organizations, search | Identity + content/outbox |
| Realtime/safety | Messaging, notifications, Centrifugo, moderation | Identity + outbox |
| Commerce | Offers, orders, payments, entitlement, credentials | Identity + audit/idempotency |
| Experience systems | Design system, accessibility, responsive, i18n | Can begin at G0; integrates each vertical slice |
| Quality/platform engineering | CI, test harness, performance, observability, release | Begins immediately; gates every objective |

## Mandatory Definition of Done for Every Capability

- Requirement and critical-flow link.
- Permission matrix and tenant ownership rule.
- OpenAPI contract and generated client.
- Migration/sqlc query with rollback and clean-cutover plan.
- Transaction, idempotency, audit, and outbox behavior documented.
- Loading, active, empty, forbidden, stale/offline, validation, error, and success UI states.
- Unit, integration, RLS, contract, browser, accessibility, and risk-appropriate performance tests.
- Metrics, structured logs, traces, alerts, and support/runbook notes.
- Security/privacy review and data retention/export/erase behavior where applicable.
- Documentation updated from target to implemented/verified.

## First Implementation Backlog

Execute these in order:

1. Remove production access to database browser/raw SQL and add an explicit local-only guard.
2. Add root package-manager pin, deterministic lint/test/build scripts, and CI.
3. Write ADR-001 through ADR-006 and keep migrations/sqlc as the sole schema contract.
4. Add migration runner, least-privilege DB roles, forced RLS, and the cross-tenant test matrix.
5. Introduce OpenAPI 3.1, error envelope, generated TypeScript client, and sqlc repositories.
6. Implement trusted-host fail-closed tenancy and transaction context.
7. Implement passwordless auth, sessions/refresh rotation, CSRF, and rate limits.
8. Implement membership/RBAC and apply route policies to every endpoint.
9. Build the shared accessible admin/member shell and remove prototype/state simulators from production routes.
10. Deliver the first real vertical slice: create type/schema → draft/review/publish → public render → feed/search/notification.

## Progress Reporting

Use a release dashboard with these fields:

| Field | Meaning |
|---|---|
| Objective/KR | Outcome being advanced |
| Capability/flow | Parity matrix row and F1-F10 flow |
| Status | Target, in progress, implemented, verified, blocked |
| Evidence | CI run, test, trace, benchmark, screenshot, audit report, or runbook |
| Risk | P0/P1/P2/P3 with owner and mitigation date |
| Dependencies | ADR, contract, migration, provider, or upstream capability |
| Release gate | G0-G7 criterion satisfied by the work |

A phase is complete only when all key results have durable evidence and the corresponding exit gate is signed off.
