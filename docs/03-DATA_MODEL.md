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

- `users` owns user identity; `user_session` owns independently revocable browser and mobile sessions.
- `otp` is the generic one-time challenge store. Typed columns identify purpose, channel, recipient, tenant, expiry, attempts, and consumption.
- `channels` and `channel_meta` define email, WhatsApp, SMS, push, in-app, and package-provided transports.
- `notifications` owns delivery/read lifecycle; `notification_meta` is for non-queryable extension values only.
- `field_groups`, `fields`, and `field_meta` are the only structured-input schema definition model.
- Profile values belong only in `user_data`; non-profile form answers belong only in `form_data`.
- `post`, `post_meta`, `page_block`, terms, and code rules supply dynamic navigation. There are no navigation tables.
- `packages.package_type` is constrained to `module`, `theme`, or `language`.

Queryable scope, status, ownership, ordering, recipient, channel, expiry, attempt, and lifecycle facts use typed columns. Metadata stores only extension values that are not used as relational facts. Critical access paths require indexes verified with `EXPLAIN (ANALYZE, BUFFERS)`, and every tenant-owned table is protected by forced RLS.
