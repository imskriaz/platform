---
type: Verification Report
title: Phase 1 Implementation and Product Parity Evidence
description: Verified implementation state for the WordPress-class administration and LinkedIn-class member experience.
tags: [phase-1, verification, wordpress-parity, linkedin-parity, profiles, tenancy]
status: active
generated: { by: codex/gpt-5, at: '2026-08-05T22:00:00+06:00' }
sources:
  - { id: parity-contract, resource: ./06-PRODUCT_PARITY_AND_FLOWS.md, title: Product parity and critical flows }
  - { id: completion-plan, resource: ./13-PROJECT_COMPLETION_PLAN.md, title: Project completion plan }
  - { id: migrations, resource: ../services/api/db/migrations/, title: Executable PostgreSQL migrations }
---

# Phase 1 Implementation and Product Parity Evidence

## Status Vocabulary

- **Verified:** implemented and exercised with automated or browser evidence.
- **Implemented:** code exists and builds, but production integration evidence is incomplete.
- **Partial:** a representative workflow exists; the complete parity contract does not.
- **Target:** specified but not implemented.

## Verified Foundation

| Capability | Status | Evidence |
|---|---|---|
| AlumniCommons package/service namespace | Verified | Go tests and pnpm production build use AlumniCommons names |
| Hostname tenant resolution | Verified | Unknown database/domain fails closed; no root-Network fallback |
| Raw database editor removal | Verified | API endpoints, components, and obsolete admin route removed |
| Global account and Network membership boundary | Verified | PostgreSQL 18 migration, data restore, idempotent seed, down/up, and RLS tests |
| Platform → Network profile inheritance | Verified | Resolver tests and browser Platform/Network/Site flows |
| Site profile mutation prohibition | Verified | No Site mutation model/API; Go resolver and disabled Site controls |
| Single schema authority | Verified | Forward PostgreSQL migrations and generated sqlc contracts are the only schema definition; duplicate DBML was removed |
| PostgreSQL 18 runtime | Verified | PostgreSQL 18.4 runs the consolidated baseline; RLS enabled and forced on 44/44 application tables |
| Runtime/bootstrap role separation | Verified | Runtime login is non-superuser/no-bypass and owns no schema; unscoped Site reads return 0; bootstrap credential is separate and disabled locally |
| Database data quality | Verified | Queryable profile visibility/value data is relational and typed; opaque JSON is retained only for whole unsupported values; evidence-backed indexes pass EXPLAIN |
| sqlc query generation | Verified | sqlc 1.31.1 generates the tenancy, identity, content, form, outbox, profile-value, and platform-database queries; tenant business services execute only generated queries and regeneration is diff-clean |
| Durable PostgreSQL outbox | Implemented | SKIP LOCKED claim, stale-lock recovery, exponential retry, explicit handler routing, and worker process |
| OpenTelemetry | Implemented | API and worker initialize OTLP tracing; Fiber request spans include route, request ID, and status |
| OpenAPI TypeScript contract | Verified | OpenAPI 3.1 generates the checked TypeScript contract and passes TypeScript 7 checking |
| OpenAPI Go contract | Verified | Pinned ogen 1.20.3 generates contract-only Go types; clean regeneration/drift, Go tests, and vet pass |
| CMS persistence contracts | Verified | Clean migration for revisions, blocks, navigation, themes, comments, and redirects |
| Approved-module persistence | Verified | Signed catalogue and scoped installation tables with RLS |
| Audit immutability | Verified | Append-only trigger rejects mutation |
| Opaque session authentication | Verified | Token hashes only; expiry, revocation, inactive-account, and malformed-token tests |
| Capability and scope enforcement | Verified | Platform/Network/Site permissions, deny precedence, and Site-to-Network elevation tests |
| Database-driven browser origins | Verified | Active `site_domain` hostnames allowed; unknown/inactive origins return `This domain is invalid or inactive.` in smoke tests |

## WordPress Administration Parity

| Workflow | Status | Next acceptance requirement |
|---|---|---|
| Platform, Network, and Site admin shells | Verified | Connect dashboards to authorized live APIs |
| Scope navigation and familiar admin sidebar | Verified | Persist authorized scope selection |
| Profile base and Network profile builder | Implemented | Network draft, update, preview, and publish APIs are capability-gated; UI binding remains |
| Site resolved profile policy | Verified | Load resolved schema from `/api/v1/profile-schema/resolved` |
| Admin dashboard APIs | Implemented | Network/Site summaries are scope-safe; global Platform aggregation remains |
| Site content list | Partial | Live list/create/status/restore APIs exist; bulk actions and UI binding remain |
| Posts/pages editor and revisions | Partial | Revision snapshot/restore and scheduling state APIs exist; block editor, autosave, and preview remain |
| Media library | Target | Upload, variants, metadata, usage tracking, and safe deletion |
| Comments/moderation | Target | Queues, bulk moderation, spam, history, and permissions |
| Appearance, templates, and navigation | Target | Token editor, template parts, menu editor, and preview parity |
| Forms and workflows | Partial | Persist submissions, transitions, actions, exports, and retention |
| Approved modules UI and lifecycle | Partial | Catalogue/install/enable/disable and dependency checks exist; signed execution, health, migration rollback, and UI remain |
| Domains, imports, exports, and tools | Partial | Capability-gated API and complete operational workflows |

## LinkedIn Member Parity

| Workflow | Status | Next acceptance requirement |
|---|---|---|
| Public professional profile | Verified | Replace fixture data with tenant-resolved member API |
| Profile editing and completion | Partial | Same-profile modal editing and persistence are deferred until admin completion |
| Per-Network field privacy | Implemented | Schema policy is enforced; member choice persistence and audience tests remain |
| Search header and member navigation | Implemented | Connect search, results, recent queries, and keyboard flow |
| Connections and follows | Target | Requests, acceptance, removal, follows, blocking, and graph projection |
| Feed, reactions, comments, and reposts | Partial | Replace prototype arrays with durable APIs and ranking |
| Organizations and groups | Partial | Membership, roles, discovery, activity, and moderation |
| Messaging and notifications | Partial | Durable threads, outbox-first realtime, preferences, and revocation |
| Jobs and applications | Partial | Durable jobs, saved jobs, application workflow, and privacy |
| Recommendations and profile analytics | Target | Request/approve workflows and authorized analytics |

## Browser Evidence — 2026-08-05

This is historical evidence from before the domain-resolved admin cutover. The production Next.js build completed and the following former routes were exercised in the in-app browser:

- `/admin/platform`: Platform navigation, health, protected profile base, field policies, preview, and publish review.
- `/admin/network/1`: Network extension, inherited and custom sections, add-field interaction, unsaved state, and Network visibility.
- `/admin/site/11`: content list plus disabled, read-only resolved profile controls.
- `/members/alex-morgan`: LinkedIn-style identity, headline, network context, experience, education, skills, and privacy summary.
- `/settings/profile`: global facts, Network-specific values, managed private field, and visibility tab.

These former scope and ID routes are no longer authoritative. Current administration resolves scope from the verified hostname and authenticated role at `/admin`; the Platform operations surface lives at `/admin/database`. Additional task pages are added to the sidebar together with their routes as they land.

The browser run corrected the add-field accessible name. No console-level rendering failure or route error was observed after the development server was restarted cleanly.

## Release Interpretation

Phase 1 database, tenancy, authentication, authorization, and core admin-service foundations are verified. End-to-end Phase 1 and full WordPress-class and LinkedIn-class parity remain project completion targets and must not be reported as complete until every `Implemented`, `Partial`, and `Target` row above becomes `Verified` with API, RLS, browser, accessibility, and operational evidence.
