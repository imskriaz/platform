---
type: Product Specification
title: AlumniCommons Platform Overview
status: implemented
---

# Platform Overview

AlumniCommons is a multi-network, multi-site platform. A request resolves its Site and parent Network from the verified scheme, authority, and path of one canonical Site URL. The API then applies tenant context before reading or writing tenant data.

`users` is the single identity authority. A user can hold several independently revocable `user_session` records, allowing simultaneous browser and mobile sessions. Authorization always comes from the resolved tenant, authenticated user, and current server-side session; request parameters are never authorization evidence.

## Current core

- Networks, sites, metadata, and settings
- Users, sessions, generic OTP challenges, user metadata, and user-owned field data
- Posts, page blocks, taxonomy, assets, and field definitions
- Generic notification channels and notification delivery records
- A `packages` lifecycle registry with exactly three types: `module`, `theme`, and `language`
- One enabled English language package
- Generic form definitions and immutable submission storage consumed by the registered Forms module

Core owns the canonical menu and widget contracts. The active theme only presents the navigation and widget regions it receives; it never declares feature destinations or feature blocks. The persistent WordPress-like Menu and Widget managers are a core administration capability and must use their own typed, tenant-scoped authorities rather than theme code or opaque metadata. Until those managers are implemented, the compiled core navigation and package registration contracts provide the safe default and unavailable destinations remain absent.

## Product layering

Core packages own durable reusable primitives and shared capabilities. Product capabilities with independent lifecycle compose those primitives as modules. The generic module-management host, immutable compiled catalog, scoped lifecycle API, and administrator workspaces are implemented. The registered Profile module owns Member Types and Profile field-definition administration under `api/src/modules/profile` while composing the shared core field engine and `@alumnicommons/field`; member Profile rendering and value mutation remain a later capability. Profile values have one global `user_data` row per user and Platform field. The registered Forms module uses the same engine and stores non-profile submissions only in `form_data`. The registered Memberships module uses core Users and Roles and provides Network membership plans and lifecycle management behind its own activation. Profile Types and Fields are optional eligibility integrations rather than a hard package dependency. The updated module navigation is not recorded as browser-verified until the current acceptance pass completes.

Administration follows WordPress scope separation: `/admin` manages the current Site resolved from its domain, while `/admin/network` manages the current Network. The shared Modules, Themes, and Languages package controls are at `/admin/packages`, `/admin/network/packages`, and `/admin/platform/packages`. Package activation inherits downward from Platform through the Network ancestry to Site. A lower scope may explicitly override the inherited state only when the package manifest permits that scope; otherwise the nearest permitted higher state governs.

The web application and future mobile application consume the same versioned OpenAPI contract and the same business rules. Client-specific API variants are not part of the architecture.

## Browser acceptance domains

The following production URLs are the canonical browser acceptance targets. On 2026-08-11, every root route returned HTTP 200 and `/api/v1/info` resolved the exact expected Network, Site, and canonical URL. Browser status remains separate because HTTP routing evidence does not prove the interactive experience.

| Domain | Network | Site role | Routing | Browser |
| --- | --- | --- | --- | --- |
| `new.alumnicommons.com` | AlumniCommons | Platform landing page | verified | landing verified |
| `new.atebd.com` | ATEB | Landing page | verified | target |
| `myn.atebd.com` | ATEB | Root Site and LinkedIn-style member experience | verified | cross-domain handoff and admin verified |
| `new.tecnaa.org` | TECNAA | Landing page | verified | target |
| `myn.tecnaa.org` | TECNAA | Root Site | verified | cross-domain handoff and admin verified |

Local `*.alumnicommons.localhost` aliases may mirror these Sites for isolated development tests, but they do not replace acceptance against the production domains.
