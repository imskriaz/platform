---
type: Data Model
title: AlumniCommons Data Model
status: implemented
---

# Data Model

The executable baseline migration and generated sqlc contracts are the only schema authority. The current compact core has **28 application tables**.

## Tables

| Domain | Tables |
|---|---|
| Tenancy | `networks`, `network_meta`, `sites`, `site_meta` |
| Identity and auth | `users`, `user_session`, `otp`, `user_data`, `user_meta` |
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
- `packages.package_type` is constrained to `module`, `theme`, or `language`.
- The platform-scoped `setting` row keyed by `platform_url` is the single Platform landing and navigation URL authority. The seeded value is `https://new.alumnicommons.com`, which must resolve to an active root-path Site. Authentication remains on the participating Site URLs.

Queryable scope, status, ownership, ordering, recipient, channel, expiry, attempt, and lifecycle facts use typed columns. Metadata stores only extension values that are not used as relational facts. Critical access paths require indexes verified with `EXPLAIN (ANALYZE, BUFFERS)`, and every tenant-owned table is protected by forced RLS.
