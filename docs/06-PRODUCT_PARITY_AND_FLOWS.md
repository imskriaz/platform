---
type: Product Requirements
title: Product Parity and Critical Flows
description: Canonical capability baseline and end-to-end flow contract for member, admin, and website experiences.
tags: [requirements, parity, flows, acceptance]
status: draft
generated: { by: codex/gpt-5, at: '2026-08-05T20:57:22+06:00' }
---

# Product Parity & Critical Flows

## Purpose

This document defines what “complete” means for AlumniCommons. It is the product baseline for requirements, architecture, API contracts, acceptance tests, and release gates.

AlumniCommons has three parity references:

1. **Member product:** LinkedIn-class professional identity, network, feed, jobs, messaging, organization, search, notification, creator, trust, and premium capabilities.
2. **Administration:** WordPress Admin-class content, media, appearance, user, role, tools, settings, health, extensibility, and multisite workflows.
3. **Website/CMS:** WordPress-class block authoring, themes, templates, navigation, publishing, revisions, media, SEO, forms, localization, and module behavior.

Parity means comparable user outcomes and workflow coverage. AlumniCommons uses original branding, interaction details, source code, data structures, and visual design. It does not copy proprietary code, assets, text, or trade dress.

## Product Surfaces

| Surface | Primary users | Promise |
|---|---|---|
| Public website | Visitors, prospects, search engines | Fast, accessible, branded, indexable sites built from reusable blocks |
| Member area | Members, creators, job seekers, recruiters | Professional identity, relationships, content, opportunities, and communication |
| Site admin | Editors, moderators, site owners | WordPress-class daily publishing and site operation |
| Network admin | Network owners, membership teams | Cross-site membership, roles, modules, branding, reporting, and governance |
| Platform admin | AlumniCommons operators | Tenant lifecycle, global policy, billing, templates, health, and support |
| Mobile | Members and moderators | Critical member journeys with push, realtime, and offline-safe drafts |

## Capability Baseline

### Member Product — LinkedIn-Class

| Domain | Required capability |
|---|---|
| Account & onboarding | Passwordless signup/login, contact verification, tenant discovery, invitations, onboarding, session/device management, recovery, account closure |
| Professional identity | Headline, about, photo/banner, experience, education, skills, endorsements, recommendations, licenses, projects, publications, languages, contact info, profile visibility, verification |
| Network graph | Follow, connect, invite, accept, decline, withdraw, remove, block, mute, suggestions, contacts import with consent, relationship visibility |
| Feed & publishing | Text, image, document, video, link, poll, article, newsletter, event, repost, quote, audience controls, drafts, scheduling, edit history, reactions, comments, replies, mentions, hashtags, save, report |
| Messaging | 1:1 and group threads, attachments, reactions, reply, edit/delete policy, typing, presence, delivery/read state, search, archive, mute, spam controls |
| Jobs | Search/filter, saved jobs, alerts, job detail, company context, application, Easy Apply-style flow, screening, application status, recruiter posting and applicant management |
| Organizations | Company/organization pages, communities/groups, membership/following, admin roles, posts, jobs, events, analytics, moderation |
| Search | People, posts, jobs, organizations, groups, events, courses, filters, typeahead, history, saved searches, permissions-aware ranking |
| Notifications | In-app, email, push, preferences, digesting, grouping, read/unread, deep links, deduplication |
| Creator & analytics | Creator/profile mode, content analytics, follower analytics, newsletter/article tools, audience and moderation controls |
| Trust & safety | Report, block, mute, abuse/spam queues, policy actions, appeals, rate limits, sensitive-content handling, audit evidence |
| Premium & commercial | Plans, trials, entitlements, invoices, priority tools, recruiter/organization upgrades, cancellation and refund flows |
| Accessibility & locale | WCAG 2.2 AA, keyboard/screen-reader parity, reduced motion, localization, timezone and number/date formatting |

### Administration — WordPress Admin-Class

| Domain | Required capability |
|---|---|
| Dashboard | Activity, drafts, moderation, health, quick actions, configurable widgets |
| Content | Posts, pages, custom types, taxonomies, status, scheduling, revisions, autosave, preview, bulk actions, trash/restore |
| Block editor | Registered blocks, patterns, reusable/synced blocks, nested layout, inspector controls, undo/redo, responsive preview, validation |
| Media | Upload, library, metadata, alt text, variants, crop, replace, usage references, permissions, quotas |
| Comments/moderation | Queues, threading, approve, spam, trash, reports, filters, bulk actions |
| Appearance | Themes, global styles/tokens, templates, template parts, navigation, logo, favicon, menus, customizer preview |
| Modules/plugins | Install/enable/disable/configure approved modules, dependency checks, capability declarations, migrations, rollback, audit |
| Users & roles | Invite, profile, role assignment, custom roles, permission matrix, session revocation, impersonation with audit |
| Tools | Import, export, personal-data export/erase, redirects, cache/search rebuild, migration status |
| Settings | General, writing, reading, discussion, media, permalinks, privacy, integrations, email, localization |
| Multisite | Platform/network/site scope switcher, site lifecycle, domain mapping, templates, quotas, network-wide modules and policy |
| Site health | Dependency status, queues, cron/scheduler, storage, DB, cache, realtime, email, security, diagnostics |
| Updates | Version visibility, compatibility checks, controlled rollout, maintenance mode, rollback evidence |

### Website/CMS — WordPress-Class

| Domain | Required capability |
|---|---|
| Rendering | Server-rendered public pages, preview/draft rendering, permission-aware member content, cache invalidation |
| Themes | Site tokens, templates, template parts, inheritance, responsive rules, safe custom settings |
| Authoring | Block editor, patterns, reusable content, dynamic fields, forms, embeds, tables, galleries, code-safe rich text |
| Information architecture | Pages, parent/child hierarchy, navigation menus, taxonomies, archives, breadcrumbs, redirects, canonical URLs |
| Publishing | Draft, review, scheduled, published, private, password/member restricted, revisions, restore, author/editor workflow |
| SEO & discovery | Metadata, social cards, sitemap, robots, canonical, structured data, redirects, search, feeds |
| Media | Responsive images, video/document handling, alt text, focal points, signed/private assets, lifecycle cleanup |
| Forms | Builder, validation, consent, spam protection, submissions, notifications, workflow trigger, export |
| Localization | Locale routing, translated content, fallback, timezone-aware scheduling, RTL readiness |
| Privacy & compliance | Consent, cookie categories, retention, export/erase, legal pages, audit trail |
| Performance | Core Web Vitals budgets, CDN/cache, image optimization, partial rendering, graceful degradation |

## Roles & Authority

| Role | Scope | Examples |
|---|---|---|
| Visitor | Public site | Browse, search public content, start signup |
| Member | Network/site | Profile, connect, publish within policy, message, apply |
| Creator | Network/site | Advanced publishing, analytics, newsletter/event tools |
| Recruiter/organization admin | Organization | Manage page, jobs, applicants, organization content |
| Editor/moderator | Site | Publish, moderate, manage media and assigned workflows |
| Site admin | Site | Full site configuration within network policy |
| Network admin | Network | Sites, members, roles, modules, billing, reporting |
| Platform admin | Platform | Networks, global templates/policy, health, support, billing |

Client-side checks are convenience only. The Go API is authoritative, and PostgreSQL RLS is the final tenant boundary.

## Critical End-to-End Flows

Every flow must have happy-path, validation, forbidden, empty, stale, offline, retry, concurrency, audit, and observability acceptance tests.

### F1 — Resolve Tenant & Render Site

1. Request arrives with a normalized trusted hostname.
2. Domain resolves to active site and network; unknown/inactive hosts fail closed.
3. Request context starts a transaction and sets network, site, user, and request identifiers.
4. Policy/RLS limits reads; site theme, navigation, locale, and page are loaded.
5. Public page renders with cache tags, SEO metadata, and trace ID.

**Outcome:** no fallback into another tenant; invalid domains receive an explicit domain error.

### F2 — Register, Verify & Join

1. User enters email/phone and accepts required policy.
2. Abuse controls issue a hashed, expiring challenge.
3. Challenge consumption creates or links one global account idempotently.
4. Invitation/join policy creates a pending or active membership.
5. Default role/entitlements apply in the same transaction with audit/outbox events.
6. Onboarding captures profile basics and routes to the member home.

**Outcome:** one global person can hold memberships in multiple networks without duplicate identity records.

### F3 — Create, Review & Publish Content

1. Author selects a configured type and schema version.
2. Autosave stores a draft and revision without generating public activity.
3. Server validates dynamic fields, assets, audience, and permissions.
4. Optional workflow routes review/approval.
5. Publish transaction writes content, revision, audit, and outbox event atomically.
6. Workers update search/feed/notifications and invalidate public caches idempotently.

**Outcome:** published content is consistent across public site, member feed, search, and admin.

### F4 — Connect, Follow & Moderate Relationships

1. Actor requests connection or follows a user/organization.
2. Server validates block state, cardinality, scope, rate limits, and dedupe key.
3. Accepted relations update graph projections and emit one event.
4. Block/remove actions revoke visibility and future communication according to policy.

**Outcome:** graph state is symmetric where required, idempotent, and privacy-aware.

### F5 — Message in Realtime

1. Authorized member creates or opens a thread.
2. Message is persisted with a client idempotency key.
3. Post-commit event authorizes Centrifugo delivery to thread members.
4. Clients reconcile optimistic state, delivery/read receipts, edits, and retries.
5. Abuse, retention, and moderation rules apply server-side.

**Outcome:** realtime delivery never precedes durable commit and never crosses thread/tenant membership.

### F6 — Post & Apply for a Job

1. Authorized organization creates a job using a versioned type/schema.
2. Review/publish makes it searchable and eligible for alerts.
3. Applicant submits configured fields/assets with consent and idempotency key.
4. Submission starts a workflow; recruiter sees a permission-scoped applicant queue.
5. State transitions notify the applicant and create an audit trail.

**Outcome:** one application cannot be duplicated by retry and sensitive applicant data is restricted.

### F7 — Build & Launch a Website

1. Admin creates a site from a template and attaches a verified domain.
2. Theme tokens, navigation, templates, and modules inherit from network policy.
3. Editor builds pages from registered blocks and previews responsive states.
4. Publish creates immutable revision references and invalidates cache.
5. Domain cutover, health, sitemap, robots, and analytics are verified.

**Outcome:** a non-developer can launch and operate a complete site with safe rollback.

### F8 — Install or Enable a Module

1. Admin selects an approved module compatible with the platform version.
2. System displays permissions, data ownership, dependencies, and migration impact.
3. Enablement runs idempotent migrations/configuration under scope policy.
4. Module registers types, blocks, workflows, permissions, and navigation.
5. Disable/uninstall respects retention/export policy and supports rollback.

**Outcome:** extensions cannot bypass authorization, RLS, audit, or design-system contracts.

### F9 — Purchase, Subscribe & Grant Access

1. Buyer selects an offer and server calculates immutable price/tax snapshots.
2. Idempotent payment intent is created; authenticated webhooks enter an inbox.
3. Successful payment atomically finalizes order state and emits an event.
4. Worker grants membership/entitlement/credential exactly once.
5. Refund/cancellation/revocation follows an auditable state machine.

**Outcome:** financial retries cannot double-charge or double-grant access.

### F10 — Report, Review & Appeal

1. User reports an entity with policy reason and evidence.
2. Dedupe/rate limits prevent abuse while preserving urgent escalation.
3. Moderator queue applies scope and conflict-of-interest permissions.
4. Action is recorded with redacted before/after evidence and notifications.
5. Appeal follows a separate reviewer workflow where policy requires it.

**Outcome:** safety actions are explainable, reversible where allowed, and tenant-isolated.

## Shared UI State Contract

Every remote or stateful screen must support:

- Loading/skeleton without layout shift.
- Active and keyboard-operable interaction.
- Empty state with an appropriate next action.
- Permission-bounded/forbidden state distinct from network failure.
- Validation state with field-level guidance and focus management.
- Stale/offline state with last-known data and safe retry where possible.
- Error state with trace/reference id and a recovery path.
- Success feedback through an accessible live region.
- Destructive confirmation or undo.
- Unsaved-change protection for editors and builders.

## Cross-Cutting Release Requirements

- Tenant isolation fails closed and is integration-tested for every tenant-owned table.
- Authorization is checked in API/domain code; RLS is defense in depth.
- All commands are transactional, auditable, idempotent where retried, and emit outbox events where required.
- Public pages meet WCAG 2.2 AA and agreed Core Web Vitals budgets.
- All user-generated content is validated, sanitized, permission-scoped, and retention-aware.
- Every critical flow has unit, integration, contract, browser, accessibility, and observability coverage appropriate to risk.
- “Parity complete” requires a signed capability matrix and passing flow tests; a visual mock does not count as implementation.
