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
| `/admin/database` | Platform-only database report, bounded table browsing, metadata inspection, CSV operations, and timeout-constrained SQL tooling |

Every control must call a live API operation and reflect its result. Platform-only operations are enforced by the API, not only hidden in the interface. Database schema changes remain migration-managed.

## WordPress admin interaction model

The implemented destinations share one WordPress-style admin frame:

- a 32px desktop toolbar with AlumniCommons, My Networks, View Site, a real post shortcut, and the user avatar/account menu on the far right;
- a My Networks menu that loads every bounded page of Networks the user can access, followed by functional Network Admin and Site Admin links;
- a 160px desktop sidebar with current-item treatment and a functional 36px collapsed state;
- compact page titles and primary actions, contextual Screen Options and Help, dismissible inline notices, list tables, real row actions, server search, and bounded pagination;
- one shared content footer, skip links, visible focus treatment, Escape-close toolbar menus, and a focus-trapped mobile navigation drawer with focus restoration and scroll locking.

Desktop login, toolbar menus, all-Network listing, Network Admin, user avatar, sidebar collapse, Dashboard, Networks, Sites, database, post creation form, and user-directory empty state were browser-verified through SmartOfficeChrome on `Windows PC 190E`. The same bridge verified the 390 by 800 phone layout, including the compact toolbar, far-right avatar, full-width content and footer, navigation drawer, focus placement, and keyboard dismissal.

## Later modules

Profiles and forms will appear as independently registered modules. Both will use the shared core field engine rather than separate builders. Form definitions use `form` and `form_meta`; submissions use `form_data`. Profile definitions use the same field tables and profile values use `user_data`.

Themes, modules, and languages share the `packages` registry. Admin navigation is assembled in code from authorized destinations and package registration; it is not persisted in navigation tables.

The database workspace details retained from the current implementation—bounded data access, explicit Platform authorization, table structure visibility, import/export, and constrained SQL execution—are part of the implemented admin contract.
