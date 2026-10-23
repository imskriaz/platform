# Community platform

This document is the product and ownership authority for member/community work.
The implementation is a clean current-state system: no PHP runtime, WordPress
database compatibility, old route aliases, dual contracts, or mobile-only API.

The [Core, Forms and community delivery plan](35-COMMUNITY_PARITY_DELIVERY_PLAN.md)
provides the requested source-backed BuddyBoss coverage and phased acceptance.
Forums are excluded from that delivery by user direction; this document retains
the broader product inventory and ownership. It remains the product authority.

## Ownership

| Authority | Owns | Does not own |
|---|---|---|
| Core | Global identity and sessions, Network/Site tenancy and forced RLS, roles/capabilities, typed fields, tasks, notification delivery, assets/media primitives, shared search/event/HTTP contracts, OpenAPI generation | Member directory/profile records, connections, groups, feeds, forums, conversations, reports, or community presentation |
| Profile Plugin | Profile schema and values, per-field audience/privacy, member types, Network member directory, member detail, blocks, and connections | Groups, posts/activity, forums, messages, memberships |
| Moderation Plugin | Reports, blocks shared with Profile/Messaging, moderation cases/actions, suspension integration, audit-safe reason codes | Owning the content or identity being moderated |
| Community Plugin | Groups, membership/invites, activity entries, comments/reactions over its records | Forum threads, private conversations, Profile facts |
| Forums Plugin | Forums, topics, replies, subscriptions, topic moderation state | Generic groups/activity and private messaging |
| Messaging Plugin | One-to-one/group conversations, participants, messages, receipts, attachments, inbox state | Profile connections and generic notifications |
| Memberships Plugin | Plans, eligibility, subscriptions, entitlement lifecycle | Social graph, group membership, Profile visibility |
| Mobile application | Later React Native client using the generated OpenAPI contract | Backend rules, storage, authorization, or mobile-only endpoints |

Every Plugin owns its migrations, repository, validation, service, capabilities,
hooks/contracts, HTTP operation wiring, generated types, browser surface, tests,
and translations. Cross-Plugin reads use declared versioned Plugin contracts or
shared Core primitives; no Plugin reads another Plugin's private tables.

## Framework inventory

The platform already has stronger typed, tenant-safe versions of many framework
facilities. The useful lesson is the capability, not source or runtime
compatibility.

| Reference capability | Current decision |
|---|---|
| Laravel container/config/routing/validation/database/auth/encryption/session/logging/testing | Keep current typed Node/PostgreSQL authorities; adding a second framework would duplicate them |
| Laravel events, queues, scheduler, notifications, cache, HTTP client, filesystem, pagination, concurrency/process controls | Keep and finish the existing bounded hooks, durable task ledger, notification outbox, cache/conditional HTTP, asset boundary, pagination, and outbound HTTP controls |
| Laravel mail/broadcasting | Add only as notification drivers and typed realtime delivery primitives when a product flow requires them |
| WordPress hooks, capabilities, REST resources, post types, blocks, themes, localization, media, settings, site health | Preserve the existing typed equivalents and complete parity where it improves extension usability |
| WordPress options/meta, rewrite/PHP APIs, XML-RPC, pingbacks, file editors, arbitrary shortcodes | Leave out; they weaken one-authority storage, security, or clean contracts |
| BuddyBoss profiles, directory, connections, groups, activity, forums, messaging, search, media, notifications, privacy, moderation | Implement through the Plugins and order below |
| BuddyBoss LMS, events, commerce, gamification, video meetings | Leave as future optional Plugins with declared contracts; do not place in Core |

## Delivery order

1. Profile foundation: move the member directory out of Core, expose `/members`,
   enforce Profile activation and `profile.profiles:view`, add bounded search and
   deterministic pagination, then add member detail and typed field audiences.
2. Safety foundation: Moderation reports, member blocks, suspension checks,
   retention, privacy export/erasure, and operator review surfaces.
3. Profile social graph: connection request/accept/decline/remove, privacy-aware
   counts, notifications, idempotency, and block interaction.
4. Community: groups, membership/invites, activity, comments/reactions, and media
   references using shared primitives.
5. Forums: forum/topic/reply lifecycle, subscriptions, search projection, and
   moderation integration.
6. Messaging: conversations, participants, messages, receipts, attachments,
   blocking, bounded inbox queries, and notification/realtime delivery.
7. Shared finish: global search, notification preferences, push driver, audit and
   health metrics, backup/restore, load/soak/fault gates, and accessibility parity.
8. Mobile: implement the client after operations above are stable; reuse generated
   OpenAPI types, auth/session rules, idempotency, pagination, and error contracts.

## Current delivery status

The Profile foundation directory, member-detail projection, and self-owned typed-value
slice are complete. The old Core
`/users` authority is removed; Profile owns the authenticated `/members` operation,
privacy-safe member projection, activation and capability enforcement, bounded
prefix search, deterministic pagination, generated client, navigation,
translations, and complete browser states. Member detail reads only active members
through a Profile-owned security-definer projection, applies Core typed field
audiences and redaction rules, and excludes password/hidden values. Self-value reads
project the effective schema and audience-visible answers; revision-safe updates use
the shared FieldRuntime and only replace addressed field identities. Seeded Networks
activate Profile explicitly through the real lifecycle hierarchy. Profile also
exposes a capability-gated export and revision-bound erasure operation for its own
field-value authority; Core identity, membership, legal, and audit records are not
implicitly deleted. The next Profile slice is the social graph.

## Slice acceptance

A slice is usable, not a placeholder. It must include schema constraints and
forced RLS where it stores data; typed input and authorization; bounded,
deterministic queries with query-plan evidence; idempotent repeated writes;
OpenAPI and generated-client parity; Plugin activation/dependency behavior;
complete loading/empty/permission/conflict/error/success UI states; translations;
focused and integration tests; clean install/reset evidence; and Playwright checks
at the repository viewports for rendered changes. The task loop is always
code -> focused test -> fix -> broader test -> performance/security/browser gate
-> document -> commit -> push, then resume the next incomplete slice.

## Performance and sustainability

- Use cursor pagination for growing feeds/messages and bounded offset pagination
  only for stable small directories and administration lists.
- Store queryable facts in relational columns; JSON is limited to opaque bounded
  extension data. Add indexes only from measured access paths.
- Emit domain events only after commit. Background work uses the existing task
  ledger and notification outbox, never a second queue or scheduler.
- Prefer one query per page projection, no N+1 hydration, bounded counts, explicit
  timeouts, and cache only public/revisioned representations.
- Activation fails closed. A disabled or unavailable Plugin exposes no routes,
  UI contribution, task handler, or partial data behavior.
- Public/private field audiences are server-enforced projections. Clients never
  receive hidden Profile values and are not trusted to filter them.
