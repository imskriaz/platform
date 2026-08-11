---
type: Product Specification
title: AlumniCommons Admin System
status: implemented
---

# Admin System

The implemented admin is a focused platform operations surface. The active Site and Network are resolved from the host; URLs do not carry trusted tenant identifiers.

## Implemented destinations

| Route | Responsibility |
|---|---|
| `/admin` | Platform dashboard and core counts |
| `/admin/networks` | List and create Networks |
| `/admin/sites` | List, create, and update Sites |
| `/admin/settings` | Platform URL configuration backed by the platform-scoped `setting` row |
| `/admin/database` | Platform-only database report, bounded table browsing, metadata inspection, CSV operations, and timeout-constrained SQL tooling |

Every control must call a live API operation and reflect its result. Platform-only operations are enforced by the API, not only hidden in the interface. Database schema changes remain migration-managed.

## WordPress admin interaction model

The implemented destinations share one WordPress-style admin frame:

- a 32px desktop toolbar with AlumniCommons, My Networks, View Site, a real post shortcut, and the user avatar/account menu on the far right;
- a My Networks menu that loads every bounded page of Networks the user can access, followed by functional Network Admin and Site Admin links;
- a 160px desktop sidebar with current-item treatment and a functional 36px collapsed state;
- compact page titles and primary actions, contextual Screen Options and Help, dismissible inline notices, list tables, real row actions, server search, and bounded pagination;
- one shared content footer, skip links, visible focus treatment, Escape-close toolbar menus, and a focus-trapped mobile navigation drawer with focus restoration and scroll locking.

Toolbar menus, all-Network listing, Network Admin, user avatar, sidebar collapse, Dashboard, Networks, Sites, Settings, database, post creation form, and user-directory empty state were browser-verified through SmartOfficeChrome on `Windows PC 190E`. The Settings pass exercised loaded, unsaved, saving, canonicalized, and saved states on `myn.atebd.com`. At a 390 by 800 mobile viewport, the Settings layout, 44px primary controls, navigation drawer, current-item treatment, Escape close, and focus restoration were also browser-verified. The common Platform-administrator OTP login and Site-local cross-domain handoff from `myn.atebd.com` to `myn.tecnaa.org` were desktop browser-verified without a Platform-domain authentication hop; malformed handoff details were also verified to be removed immediately from the visible `/login` URL and replaced by plain-language recovery guidance.

Platform Settings implements one live field: Platform URL. Its single authority is the platform-scoped `setting` row keyed by `platform_url`; it controls Platform landing and navigation only. Deployment secrets, Site addresses, user identity values, package state, authentication routing, and other facts with existing authorities do not appear as duplicate settings. Additional settings are added only with a real runtime consumer and remain stored in the same `setting` table.

## Later modules

Profiles and forms will appear as independently registered modules. Both will use the shared core field engine rather than separate builders. Form definitions use `form` and `form_meta`; submissions use `form_data`. Profile definitions use the same field tables and profile values use `user_data`.

Themes, modules, and languages share the `packages` registry. Admin navigation is assembled in code from authorized destinations and package registration; it is not persisted in navigation tables.

The database workspace details retained from the current implementation—bounded data access, explicit Platform authorization, table structure visibility, import/export, and constrained SQL execution—are part of the implemented admin contract.
