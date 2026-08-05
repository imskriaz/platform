---
type: Roadmap
title: AlumniCommons Implementation Roadmap
description: Original phased delivery outline retained for traceability and linked to the canonical completion plan.
tags: [roadmap, delivery, phases, release-gates]
status: draft
---

# Implementation Roadmap

> This document preserves the original phase outline. The current, measurable source of truth is the [project completion plan](13-PROJECT_COMPLETION_PLAN.md), informed by the [full code audit](12-FULL_CODE_AUDIT.md) and [product parity flows](06-PRODUCT_PARITY_AND_FLOWS.md).

## Phase 0 — Foundation

**Goal**: Working development environment with database, API skeleton, and web app shell.

- [ ] Repository setup (pnpm workspace, Turborepo, Go workspace)
- [ ] Environment/configuration system
- [ ] PostgreSQL migrations (Goose) and sqlc setup
- [ ] Network/site resolution middleware
- [ ] RLS policies and transaction-local context
- [ ] OpenAPI contract skeleton + code generation pipeline
- [ ] Shadcn UI + design-token foundation
- [ ] Health check endpoints
- [ ] Observability (OpenTelemetry) skeleton

**Exit Gate**: Cross-tenant isolation tests pass. Generated-client CI tests pass.

---

## Phase 1 — Identity & Tenancy

**Goal**: Users can register, authenticate, and join networks.

- [ ] OTP/magic-link authentication
- [ ] Session management + refresh token rotation
- [ ] User registration and profile creation
- [ ] Network creation (Platform Admin)
- [ ] Site creation (Network Admin)
- [ ] Membership system (join network, site access)
- [ ] RBAC: roles, permissions, assignments
- [ ] Admin shell: Platform + Network + Site layouts
- [ ] Member area shell (header, navigation, basic profile)

**Exit Gate**: User can register, join a network, and see the member area shell.

---

## Phase 2 — Dynamic Content Engine

**Goal**: Admins can define content types and fields; users can create and view content.

- [ ] Type definitions (type_def) admin UI
- [ ] Schema definitions (schema_def) versioning
- [ ] Field definitions (field_def) admin UI
- [ ] Entity field values (entity_field_value) storage
- [ ] Post creation with dynamic fields
- [ ] Dynamic form renderer (web)
- [ ] Content cards and detail layouts
- [ ] PostgreSQL search projection (search_document)
- [ ] Asset upload (MinIO presigned)

**Exit Gate**: Admin can create a "job_listing" type with fields; user can post a job.

---

## Phase 3 — Workflows & Page Builder

**Goal**: Approval flows and page building work end-to-end.

- [ ] Workflow definitions (workflow_def, states, transitions)
- [ ] Workflow instances and runtime
- [ ] Workflow inbox UI (admin)
- [ ] Form submissions (form_submission)
- [ ] Page block tree (page_block)
- [ ] dnd-kit page builder editor
- [ ] Shared page renderer (admin + public)
- [ ] Complete durable outbox handlers and operational retry/dead-letter dashboards (claim/retry worker foundation implemented)

**Exit Gate**: Job application goes through approval workflow; admin can build a landing page.

---

## Phase 4 — Social & Realtime

**Goal**: Member area is fully functional with social features.

- [ ] Entity links (follow, connect, react, comment)
- [ ] Activity feed generation from outbox events
- [ ] Feed UI (posts, reactions, comments, shares)
- [ ] Profile pages (experience, education, skills)
- [ ] Connection management (requests, accept, follow)
- [ ] Messaging (threads, messages, Centrifugo realtime)
- [ ] Notifications (in-app, push, email)
- [ ] Search (people, posts, jobs, organizations)
- [ ] Organization/space pages

**Exit Gate**: Member area matches LinkedIn clone prototype with real data.

---

## Phase 5 — Commerce & Credentials

**Goal**: Paid features work (memberships, tickets, courses).

- [ ] Offers (products, tickets, memberships)
- [ ] Cart and checkout
- [ ] Payment integration (Stripe/provider)
- [ ] Subscriptions and recurring billing
- [ ] Entitlement grants
- [ ] Credentials (membership cards, event tickets, certificates)
- [ ] Immutable order snapshots
- [ ] Inventory management

**Exit Gate**: User can buy a membership and receive a credential card.

---

## Phase 6 — Reporting & AI

**Goal**: Dashboards work; AI actions are available with safety controls.

- [ ] Metric daily aggregation (metric_daily)
- [ ] Platform/Network/Site reporting dashboards
- [ ] User rank projection
- [ ] AI provider adapters
- [ ] AI agent/prompt definitions (as posts)
- [ ] Action runs (action_run) with audit
- [ ] Human approval queue for AI actions
- [ ] Cost and safety controls

**Exit Gate**: Admin sees network dashboard; AI can draft content for approval.

---

## Phase 7 — Hardening & Scale

**Goal**: Production-ready with tested backups and performance.

- [ ] Load testing (k6)
- [ ] Security testing (penetration, RLS verification)
- [ ] Backup/restore drills (pgBackRest PITR)
- [ ] Partitioning where measured
- [ ] PgBouncer when connection pressure requires
- [ ] Read replicas for reporting
- [ ] Mobile app (Expo) - offline drafts, push
- [ ] CDN for public assets
- [ ] Documentation finalization

**Exit Gate**: Platform handles target load; backups restore successfully.

---

## Priority Order

```
Phase 0 (Foundation)
    ↓
Phase 1 (Identity) ← Most critical - need auth + tenancy
    ↓
Phase 2 (Content) ← Need dynamic types for all features
    ↓
Phase 3 (Workflows) ← Need approvals for applications
    ↓
Phase 4 (Social) ← Member area = LinkedIn clone
    ↓
Phase 5 (Commerce) ← Paid features
    ↓
Phase 6 (Reporting) ← Dashboards + AI
    ↓
Phase 7 (Hardening) ← Production ready
```

## Quick Wins (Can Start in Parallel)

During Phase 1-2, these can be worked on in parallel:
- Admin UI shell (layout, navigation, tables)
- Design system components (cards, forms, tables)
- Page builder editor (dnd-kit)
- Figma Make prototype → React component conversion
