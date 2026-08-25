---
type: Data Model
title: AlumniCommons Data Model
status: implemented
---

# Data Model

The executable migrations are the only schema authority. The current platform has **50 application tables**.

## Tables

| Domain | Tables |
|---|---|
| Tenancy | `networks`, `network_meta`, `sites`, `site_meta` |
| Identity and auth | `users`, `user_session`, `otp`, `user_data`, `user_meta` |
| Authorization policy | `roles`, `role_capabilities`, `role_assignments` |
| Notification transport | `channels`, `channel_meta` |
| Notifications | `notifications`, `notification_meta` |
| Field schema | `field_groups`, `fields`, `field_meta` |
| Content | `assets`, `post`, `post_distribution`, `post_meta`, `page_block`, `featured_media`, `featured_media_item` |
| Taxonomy | `term`, `term_meta`, `term_relationship` |
| Configuration | `setting`, `packages` |
| Forms | `form`, `form_meta`, `form_data` |
| Comments | `comment`, `comment_meta`, `comment_reaction`, `comment_subscription` |
| Memberships | `member_types`, `network_plans`, `network_plan_entitlements`, `network_subscriptions`, `network_subscription_commands`, `user_membership_plans`, `user_membership_plan_entitlements`, `user_memberships`, `user_membership_commands` |
| Package installation | `package_installations` |
| Projections and field extensions | `network_closure`, `field_group_meta` |

## Authorities

- Network and Site IDs are relational identity. `sites.url` is the only durable Site address and stores one canonical absolute URL, including an optional explicit port and path prefix; Networks and Sites do not store slugs. Routing origin and path are derived and expression-indexed rather than duplicated as columns. Alternate routes use ordered `site_meta` keys in the `url_alias.*` namespace but always expose the canonical `sites.url`. Every Network has exactly one permanent primary root Site, created in the same transaction as the Network; its root identity cannot be cleared, reassigned, or deleted. Theme packages are the sole Site presentation authority. Typed `sites.status` is the sole availability and visibility authority: `public` and `private` are active states, while `inactive` and `archived` are unavailable states. `networks.phone` owns the optional Network phone value; the scoped `setting` row with key `phone` owns the optional Site phone value. Networks do not store a separate logo: the primary root Site's canonical `icon_asset_id` supplies the Network icon, and every Site's same icon supplies its favicon.
- `users` owns global user identity, including the canonical phone contact value, password hash, verification timestamps, and bounded password lockout state; `user_session` owns independently revocable browser and mobile sessions.
- `otp` is the generic one-time challenge store. Typed columns identify purpose, channel, recipient, user, tenant, expiry, attempts, and consumption. Browser handoffs additionally bind the exact target origin, including any explicit port, and PKCE code challenge while retaining the same table authority.
- `channels` and `channel_meta` define email, WhatsApp, SMS, push, in-app, and package-provided transports.
- `notifications` owns delivery/read lifecycle; `notification_meta` is for non-queryable extension values only.
- `field_groups`, `fields`, and `field_meta` are the only structured-input schema definition model. Platform Profile definitions use Platform-scoped groups and fields; sparse Network behavior overrides use Network-scoped `field_meta` rows and never clone field identity or value type.
- Profile values belong only in global `user_data` field rows unique by user and Platform field, so the same value is reused across Networks. Network membership rows remain Network-scoped. Non-profile form answers belong only in `form_data`.
- `post`, `post_distribution`, `post_meta`, `page_block`, terms, and code rules supply dynamic navigation. There are no navigation tables. Hierarchical post types store their parent and menu order on `post`.
- `featured_media` owns a Post's presentation mode and revision while `featured_media_item` owns its bounded ordered image/video references, captions, focal points, and optional video poster. Both reference canonical `assets` rows and never copy asset metadata.
- `comment` owns the Site/Post thread and moderation lifecycle; `comment_meta` stores non-queryable extensions, `comment_reaction` stores one typed reaction per actor and comment, and `comment_subscription` stores independently mutable notification preferences.
- `assets` owns Site-scoped Media and File metadata. Each row records its required global `users` uploader, one opaque object key, validated MIME type, byte size, SHA-256 checksum, optional image alternative text, and active/Trash lifecycle; durable bytes exist only in the configured object store. Platform authority does not require a lower-scope membership row merely to preserve uploader provenance. Content features reference assets instead of copying bytes or mutable asset facts.
- `packages` is the only database lifecycle authority for modules, themes, and languages; `packages.package_type` is constrained to `module`, `theme`, or `language`. Package lifecycle contains only `enabled` and `disabled` rows.
- The compiled core registry owns capability groups, namespaced capability keys, each capability's ordered contextual action definitions, supported scopes, protected authority roles, and initial visible roles. Modules extend only that registry through package registration. PostgreSQL `roles` owns mutable visible role definitions, stable keys, labels, parent/default facts, and scoped definition overrides; `role_capabilities` stores sparse Platform, Network, or Site decisions only for registry-declared actions; `role_assignments` stores Network/Site User assignments. Effective policy resolves the stored role lineage and then Core → Platform → Network → Site for each declared capability action.
- The reserved `platform_admin`, `network_admin`, and `admin` roles are immutable. `platform_admin` and `network_admin` remain authorization-only and are never returned by role-management contracts; `admin` is visible only as protected. `user`, `guest`, and `custom.*` are visible mutable definitions subject to default, assignment, parent, and guest-policy integrity. Role authority is cumulative: every protected higher authority includes all capability access granted below it.
- Required deployment variable `PLATFORM_URL` is the single Platform landing and navigation URL authority. It has no database or code-default fallback, must already be canonical, and must identify an active primary root-path Site in an active Network. Authentication remains on the participating Site URLs.

## Identity and commerce authorities

- Internal roles use the canonical keys `platform_admin`, `network_admin`, `admin`, `user`, and `guest`. Existing global and Network authorization facts remain server-side inputs; lower-scope transports expose only their projected role and never reveal higher-scope authority.
- A future guest is a separate Site-bound principal, not a `users` row. Queryable lifecycle and permission facts belong in typed guest, guest-access, and guest-session columns. `guest_meta` is reserved for non-queryable extension values. OTP remains the only one-time challenge authority.
- `Plans` are commercial Network-level bundles. Individually priced Packages use the immutable compiled package key as their identity; pricing and entitlement state must not duplicate package manifests or scoped activation rows.
- Payment Methods are scoped configuration; Payment Records are immutable financial facts. Network ownership, amount in minor units, ISO currency, state, external idempotency/reference values, timestamps, refunds, and reconciliation facts require typed columns. Secrets never belong in metadata or API responses.

## Scoped package lifecycle

Package implementation facts do not belong in PostgreSQL. An immutable code catalog owns the manifest, implementation version, host-contract compatibility, dependencies, allowed scopes, and registration function. A `packages` row owns only one explicit desired state at a manifest-permitted Platform, Network, or Site scope. Module manifests normally allow Site scope and may allow Network scope or be Network-only; Platform scope is reserved for package types and implementations, such as appropriate themes or languages, whose manifest explicitly permits it.

An absent row means inherit; it is not a fourth persisted status. Modules, themes, and languages all resolve the nearest manifest-permitted explicit row in the order Site, current and ancestor Network, then Platform. An enabled higher scope becomes the default below it, and a lower scope may override only when its manifest permits that scope. Setting desired state to `inherit` deletes the exact-scope row, while `enabled` or `disabled` upserts that row. No plugin, extension, module-status, manifest, activation, dependency, or installation table is added.

Queryable scope, status, ownership, ordering, recipient, channel, expiry, attempt, and lifecycle facts use typed columns. Metadata stores only extension values that are not used as relational facts. Critical access paths require indexes verified with `EXPLAIN (ANALYZE, BUFFERS)`, and every tenant-owned table is protected by forced RLS.
