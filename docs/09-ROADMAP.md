---
type: Roadmap
title: AlumniCommons Roadmap
status: target
---

# Roadmap

## 1. Compact core

- Verify the 32-table baseline, forced RLS, constraints, and critical query plans.
- Complete the versioned OpenAPI contract and consume generated types in web code.
- Verify multi-session cookie/Bearer authentication and generic OTP behavior.
- Verify admin, login, directory, posts, and database UI on desktop and mobile breakpoints.

## 2. Generic package-lifecycle foundation — completed

- Define and boot-validate the immutable compiled package catalog and minimal registration contract.
- Keep scoped lifecycle state only in `packages`, with inherited state, manifest-permitted lower-scope overrides, and no new table.
- Establish `/admin` as current-Site administration, `/admin/network` as current-Network administration for Sites, Packages, Users, Roles, and Settings, and `/admin/platform` as the only administration surface that owns Networks and Database.
- Resolve package activation from the nearest explicit permitted scope: Site, current or ancestor Network, then Platform. A lower scope may override inherited state only when its manifest permits that scope.
- Add dependency-safe, revisioned, retry-safe activation management and indexed request-time route gating.
- Publish the shared web/mobile OpenAPI operations and implement WordPress-quality Site, Network, and Platform package-lifecycle controls at their canonical `/packages` destinations.
- Verify authorization, tenant isolation, concurrency, rollback, unavailable-code handling, query plans, builds, browser behavior, and the constrained runtime envelope.

This foundation passed its API, database, query-plan, build, browser, and constrained-runtime completion gate on 2026-08-11. Reusable Fields remain core; Profile field-definition administration is composed by the Profile module, and member Profile editing remains a later stage. Forms now has a registered module path, described below.

## 3. Profile module — definition administration implemented

The definition administration path passed its API, migration, query-plan, build, and desktop/mobile browser completion gate on 2026-08-21.

- Implement Profile as a registered `api/src/modules/profile` package that composes reusable core Fields and owns Member Types plus Profile-specific administration. **Implemented for definitions and administration.**
- Publish Platform definitions and sparse Network overrides from `field_groups`, `fields`, and `field_meta`. **Implemented.**
- Share bounded nested validation, conditions, impacts, sources, and auto-fill mappings through `@alumnicommons/field`. **Implemented.**
- Provide revision-safe Platform and Network definition administration through the shared OpenAPI contract and reusable web builder. **Implemented.**
- Render effective member Profiles and save one global user value per field only in `user_data`. **Target.**

## 4. Notification center — implemented

- Provide a signed-in utility bell and compact recent-item panel without adding a primary navigation destination.
- Provide a Site-local `/notifications` inbox with All, Unread, and Archived filters.
- Enforce recipient-scoped reads and exact lifecycle updates through the canonical notification authority.
- Keep pagination, unread summaries, and mark-all-read bounded and retry-safe.
- Keep provider configuration, delivery state, internal type keys, and metadata out of member-facing contracts.

The in-app inbox and generic external delivery path are implemented. Core exposes `send_notification`, `wp_mail`, `wp_sms`, and `wp_whatsapp`; Platform and Network administrators configure effective channels, and the bounded worker dispatches mail, SMS, WhatsApp, and package-defined transports through the shared registry. The independently published WhatsApp Web Marketplace package provides the optional unofficial Baileys driver with QR and pairing-code activation. Push delivery remains a target.

## 5. Form module — implemented, current browser acceptance pending

- Register a focused Forms module using the same field renderer and validator. **Implemented.**
- Store definitions in `form` and `form_meta` and submissions in `form_data`. **Implemented.**
- Add retry-safe submission semantics and notification integration. **Implemented in code and focused tests.**

This roadmap does not mark the current Forms administration rendering as browser-verified.

## 6. Profiles and Memberships — implemented; updated navigation pending browser verification

- Register Profile at Platform and Network scope, keep reusable Fields in core, and present its Member Types and field administration as Profiles → Types, Fields while effectively enabled. **Implemented in the module and navigation contracts; browser evidence pending.**
- Register the Network-only Memberships module with Membership plans, eligibility, memberships, role selection, and entitlement lifecycle contracts. **Implemented.**
- Keep People limited to Users and Roles; let the Profile module contribute Profiles → Types, Fields at Platform and Network scope while effectively enabled. **Implemented in the navigation contract; fresh browser evidence pending.**
- Show Membership plans and Memberships as Membership → Plans, Memberships only while the module is effectively enabled. **Implemented in the navigation contract; fresh browser evidence pending.**
- Keep Network subscriptions in Platform Operations. **Implemented in the navigation contract.**

The underlying workspaces and routes are implemented. The 2026-08-24 browser pass covered the previous labels and People grouping and does not verify the replacement Profiles and Membership sections; fresh desktop and mobile browser acceptance is pending.

## 7. Themes, languages, and clients

- Extend the verified package host to built-in themes without creating a parallel registry.
- Add language packages after the initial English package.
- Build the Expo mobile client from the same generated API types and authentication contract.

Additional social, messaging, commerce, and organization domains are deliberately outside the current schema and require explicit approval before new authorities are introduced.
