---
type: Data Model
title: AlumniCommons Data Model
status: implemented
---

# Data Model

The executable baseline migration and generated sqlc contracts are the only schema authority. The current compact core has **30 application tables**.

## Tables

| Domain | Tables |
|---|---|
| Tenancy | `networks`, `network_meta`, `sites`, `site_meta` |
| Identity and auth | `users`, `user_session`, `otp`, `user_data`, `user_meta` |
| Authorization policy | `roles`, `role_capabilities` |
| Notification transport | `channels`, `channel_meta` |
| Notifications | `notifications`, `notification_meta` |
| Field schema | `field_groups`, `fields`, `field_meta` |
| Content | `assets`, `post`, `post_meta`, `page_block` |
| Taxonomy | `term`, `term_meta`, `term_relationship` |
| Configuration | `setting`, `packages` |
| Forms | `form`, `form_meta`, `form_data` |

## Authorities

- Network and Site IDs are relational identity. `sites.url` is the only durable Site address and stores one canonical absolute URL, including an optional explicit port and path prefix; Networks and Sites do not store slugs. Routing origin and path are derived and expression-indexed rather than duplicated as columns. Canonical alternate URLs use `site_meta` keys in the `url_alias.*` namespace.
- `users` owns global user identity, including the canonical phone contact value; `user_session` owns independently revocable browser and mobile sessions.
- `otp` is the generic one-time challenge store. Typed columns identify purpose, channel, recipient, user, tenant, expiry, attempts, and consumption. Browser handoffs additionally bind the exact target origin, including any explicit port, and PKCE code challenge while retaining the same table authority.
- `channels` and `channel_meta` define email, WhatsApp, SMS, push, in-app, and package-provided transports.
- `notifications` owns delivery/read lifecycle; `notification_meta` is for non-queryable extension values only.
- `field_groups`, `fields`, and `field_meta` are the only structured-input schema definition model.
- Profile values belong only in `user_data`; non-profile form answers belong only in `form_data`.
- `post`, `post_meta`, `page_block`, terms, and code rules supply dynamic navigation. There are no navigation tables.
- `assets` owns Site-scoped Media and File metadata. Each row records its required global `users` uploader, one opaque object key, validated MIME type, byte size, SHA-256 checksum, optional image alternative text, and active/Trash lifecycle; durable bytes exist only in the configured object store. Platform authority does not require a lower-scope membership row merely to preserve uploader provenance. Content features reference assets instead of copying bytes or mutable asset facts.
- `packages` is the only database lifecycle authority for modules, themes, and languages; `packages.package_type` is constrained to `module`, `theme`, or `language`. Package lifecycle contains only `enabled` and `disabled` rows.
- The compiled core role registry owns role definitions, capability groups, namespaced capabilities, supported scopes, core defaults, and the actions `read`, `write`, `edit`, and `delete`. Modules extend that registry only through package registration. `roles` and `role_capabilities` store sparse explicit Platform, Network, or Site overrides; absence means inherit. Effective resolution is Core → Platform → Network → Site for each capability action.
- The reserved `platform_admin`, `network_admin`, and `admin` roles are immutable. `platform_admin` and `network_admin` remain authorization-only and are never returned by role-management contracts; `admin` is visible only as protected. Configurable policy is limited to `user` and `guest`. Role authority is cumulative: every higher role includes all capability access granted to lower roles.
- The platform-scoped `setting` row keyed by `platform_url` is the single Platform landing and navigation URL authority. The seeded value is `https://new.alumnicommons.com`, which must resolve to an active root-path Site. Authentication remains on the participating Site URLs.

## Identity and commerce authorities

- Internal roles use the canonical keys `platform_admin`, `network_admin`, `admin`, `user`, and `guest`. Existing global and Network authorization facts remain server-side inputs; lower-scope transports expose only their projected role and never reveal higher-scope authority.
- A future guest is a separate Site-bound principal, not a `users` row. Queryable lifecycle and permission facts belong in typed guest, guest-access, and guest-session columns. `guest_meta` is reserved for non-queryable extension values. OTP remains the only one-time challenge authority.
- `Plans` are commercial Network-level bundles. Individually priced Packages use the immutable compiled package key as their identity; pricing and entitlement state must not duplicate package manifests or scoped activation rows.
- Payment Methods are scoped configuration; Payment Records are immutable financial facts. Network ownership, amount in minor units, ISO currency, state, external idempotency/reference values, timestamps, refunds, and reconciliation facts require typed columns. Secrets never belong in metadata or API responses.

## Scoped package lifecycle

Package implementation facts do not belong in PostgreSQL. An immutable code catalog owns the manifest, implementation version, host-contract compatibility, dependencies, allowed scopes, and registration function. A `packages` row owns only one explicit desired state at a manifest-permitted Platform, Network, or Site scope. Module manifests normally allow Site scope and may allow Network scope or be Network-only; Platform scope is reserved for package types and implementations, such as appropriate themes or languages, whose manifest explicitly permits it.

An absent row means inherit; it is not a fourth persisted status. Generic theme and language resolution chooses the nearest manifest-permitted explicit row in the order Site, Network, Platform. Modules use WordPress Network semantics instead: an `enabled` Network row forces the module active for every Site in that Network, regardless of any Site row. If the module is not Network-enabled, a Site row may activate it only when its manifest permits Site scope; Network-only modules remain inactive until Network-enabled. Setting desired state to `inherit` deletes the exact-scope row, while `enabled` or `disabled` upserts that row. No plugin, extension, module-status, manifest, activation, dependency, or installation table is added.

Queryable scope, status, ownership, ordering, recipient, channel, expiry, attempt, and lifecycle facts use typed columns. Metadata stores only extension values that are not used as relational facts. Critical access paths require indexes verified with `EXPLAIN (ANALYZE, BUFFERS)`, and every tenant-owned table is protected by forced RLS.
