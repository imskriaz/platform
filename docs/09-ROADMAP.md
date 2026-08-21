---
type: Roadmap
title: AlumniCommons Roadmap
status: target
---

# Roadmap

## 1. Compact core

- Verify the 31-table baseline, forced RLS, constraints, and critical query plans.
- Complete the versioned OpenAPI contract and consume generated types in web code.
- Verify multi-session cookie/Bearer authentication and generic OTP behavior.
- Verify admin, login, directory, posts, and database UI on desktop and mobile breakpoints.

## 2. Generic package-lifecycle foundation — completed

- Define and boot-validate the immutable compiled package catalog and minimal registration contract.
- Keep scoped lifecycle state only in `packages`, with inherited state, manifest-permitted scopes, forced Network enablement for modules, and no new table.
- Establish `/admin` as current-Site administration, `/admin/network` as current-Network administration for Sites, Packages, Users, Roles, and Settings, and `/admin/platform` as the only administration surface that owns Networks and Database.
- Expose Site activation only for Site-capable modules and Network activation only for Network-capable modules; a Network-enabled module must be active on every Site without a Site override.
- Add dependency-safe, revisioned, retry-safe activation management and indexed request-time route gating.
- Publish the shared web/mobile OpenAPI operations and implement WordPress-quality Site, Network, and Platform package-lifecycle controls at their canonical `/packages` destinations.
- Verify authorization, tenant isolation, concurrency, rollback, unavailable-code handling, query plans, builds, browser behavior, and the constrained runtime envelope.

This foundation passed its API, database, query-plan, build, browser, and constrained-runtime completion gate on 2026-08-11. Profile field-definition administration is a separate core stage; member Profile editing and Forms remain later stages.

## 3. Profile core capability — definition administration implemented

The definition administration path passed its API, migration, query-plan, build, and desktop/mobile browser completion gate on 2026-08-21.

- Implement the focused `api/src/core/profile` capability without package lifecycle state. **Implemented for definitions.**
- Publish Platform definitions and sparse Network overrides from `field_groups`, `fields`, and `field_meta`. **Implemented.**
- Share bounded nested validation, conditions, impacts, sources, and auto-fill mappings through `@alumnicommons/field-engine`. **Implemented.**
- Provide revision-safe Platform and Network definition administration through the shared OpenAPI contract and reusable web builder. **Implemented.**
- Render effective member Profiles and save one global user value per field only in `user_data`. **Target.**

## 4. Notification center — implemented

- Provide a signed-in utility bell and compact recent-item panel without adding a primary navigation destination.
- Provide a Site-local `/notifications` inbox with All, Unread, and Archived filters.
- Enforce recipient-scoped reads and exact lifecycle updates through the canonical notification authority.
- Keep pagination, unread summaries, and mark-all-read bounded and retry-safe.
- Keep provider configuration, delivery state, internal type keys, and metadata out of member-facing contracts.

The in-app inbox path is implemented. External transport drivers and producer dispatch remain targets.

## 5. Form module

- Register a focused Forms module using the same field renderer and validator.
- Store definitions in `form` and `form_meta` and submissions in `form_data`.
- Add retry-safe submission semantics and notification integration.

## 6. Themes, languages, and clients

- Extend the verified package host to built-in themes without creating a parallel registry.
- Add language packages after the initial English package.
- Build the Expo mobile client from the same generated API types and authentication contract.

Additional social, messaging, commerce, and organization domains are deliberately outside the current schema and require explicit approval before new authorities are introduced.
