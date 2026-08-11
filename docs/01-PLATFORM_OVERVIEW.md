---
type: Product Specification
title: AlumniCommons Platform Overview
status: implemented
---

# Platform Overview

AlumniCommons is a multi-network, multi-site platform. A request resolves its Site and parent Network from the verified hostname and path. The API then applies tenant context before reading or writing tenant data.

`users` is the single identity authority. A user can hold several independently revocable `user_session` records, allowing simultaneous browser and mobile sessions. Authorization always comes from the resolved tenant, authenticated user, and current server-side session; request parameters are never authorization evidence.

## Current core

- Networks, sites, metadata, and settings
- Users, sessions, generic OTP challenges, user metadata, and user-owned field data
- Posts, page blocks, taxonomy, assets, and field definitions
- Generic notification channels and notification delivery records
- A package registry with exactly three types: `module`, `theme`, and `language`
- One enabled English language package
- Generic form definitions and submission storage, without a product form module yet

Navigation does not have its own database tables. Menus and links are derived by code and rules from posts, post metadata, page blocks, terms, settings, and the active theme.

## Product layering

Core packages own durable reusable primitives. Product capabilities compose those primitives as modules. Profiles and forms are later code modules: both use `field_groups`, `fields`, and `field_meta`; profiles store values in `user_data`, while non-profile form submissions store values in `form_data`.

The web application and future mobile application consume the same versioned OpenAPI contract and the same business rules. Client-specific API variants are not part of the architecture.

## Browser acceptance domains

The following production domains are the canonical browser acceptance targets. On 2026-08-11, every root route returned HTTP 200 and `/api/v1/info` resolved the exact expected Network, Site, hostname, and root path. Browser status remains separate because HTTP routing evidence does not prove the interactive experience.

| Domain | Network | Site role | Routing | Browser |
| --- | --- | --- | --- | --- |
| `new.alumnicommons.com` | AlumniCommons | Platform landing page and authentication broker | verified | OTP broker verified |
| `new.atebd.com` | ATEB | Landing page | verified | target |
| `myn.atebd.com` | ATEB | Root Site and LinkedIn-style member experience | verified | cross-domain handoff and admin verified |
| `new.tecnaa.org` | TECNAA | Landing page | verified | target |
| `myn.tecnaa.org` | TECNAA | Root Site | verified | cross-domain handoff and admin verified |

Local `*.alumnicommons.localhost` aliases may mirror these Sites for isolated development tests, but they do not replace acceptance against the production domains.
