---
type: Product Specification
title: AlumniCommons Admin System
status: implemented
---

# Admin System

The WordPress-style admin shell and scope-separated routing are implemented. The active Site and Network are resolved from the host; URLs do not carry trusted tenant identifiers.

## Scope routing

| Route | Responsibility |
|---|---|
| `/admin` | Current-Site administration resolved from the admin domain: Dashboard, Posts, Pages, Media, Users, Modules, and Settings |
| `/admin/network` | Current-Network administration: Dashboard, Networks, Sites, Modules, Users, Membership, Roles, Database, and Settings |

Site and Network navigation, controls, settings, and package actions must remain in their owning surface. Every control must call a live API operation and reflect its result. Authorization is enforced by the API, not only hidden in the interface. Database schema changes remain migration-managed.

## WordPress admin interaction model

The implemented destinations share one WordPress-style admin frame:

- a 32px desktop toolbar with AlumniCommons, My Networks, View Site, a real post shortcut, and the user avatar/account menu on the far right;
- a My Networks menu that loads every bounded page of Networks the user can access, followed by functional Network Admin and Site Admin links;
- a 160px desktop sidebar with current-item treatment and a functional 36px collapsed state;
- compact page titles and primary actions, contextual Screen Options and Help, dismissible inline notices, list tables, real row actions, server search, and bounded pagination;
- one shared content footer, skip links, visible focus treatment, Escape-close toolbar menus, and a focus-trapped mobile navigation drawer with focus restoration and scroll locking.

Toolbar menus, all-Network listing, Network Admin, user avatar, sidebar collapse, Dashboard, Networks, Sites, Settings, database, post creation form, and user-directory empty state were browser-verified through SmartOfficeChrome on `Windows PC 190E`. The Settings pass exercised loaded, unsaved, saving, canonicalized, and saved states on `myn.atebd.com`. At a 390 by 800 mobile viewport, the Settings layout, 44px primary controls, navigation drawer, current-item treatment, Escape close, and focus restoration were also browser-verified. The common Platform-administrator OTP login and Site-local cross-domain handoff from `myn.atebd.com` to `myn.tecnaa.org` were desktop browser-verified without a Platform-domain authentication hop; malformed handoff details were also verified to be removed immediately from the visible `/login` URL and replaced by plain-language recovery guidance.

The scope split and module workspaces were subsequently browser-verified through the same SmartOfficeChrome station. Desktop checks covered both navigation sets, fixed request-derived context, the English language lifecycle view, and a confirmation opened and cancelled without mutation. A 520px responsive check covered the mobile toolbar, all nine Network destinations, 44px controls, focus entry into the drawer, and focus restoration on close.

Network Settings at `/admin/network/settings` exposes the Platform Settings workspace to Platform administrators. Its one live field is Platform URL. The single authority is the platform-scoped `setting` row keyed by `platform_url`; it controls Platform landing and navigation only. Deployment secrets, Site addresses, user identity values, package state, authentication routing, and other facts with existing authorities do not appear as duplicate settings. Additional settings are added only with a real runtime consumer and remain stored in the same `setting` table.

## Module management

Site package controls live at `/admin/modules`, where the current Site is already resolved from the admin domain. Network-level package controls live at `/admin/network/modules`. The administrator is never asked to choose context already known from the request. Both surfaces use the established admin frame with Modules/Themes/Languages filters, search, clear effective and explicit state, dependency consequences, and responsive list/detail treatment. They manage only built-in packages from the compiled catalog; there is no upload, remote installation, marketplace, or arbitrary code-loading action.

Site activation is available only when the module manifest permits Site scope. A Network activation control appears only when the manifest permits Network scope and the current administrator is authorized for that Network; a module may be Network-only. Once Network-enabled, the module is forced active for every Site in that Network. `/admin` must show that Network-managed state and must not offer a Site disable, inherit, or other override. When the module is not Network-enabled, Sites may activate it independently if the manifest permits. Platform-wide module activation is not a normal option. Platform scope remains available only for built-in package implementations, such as appropriate themes or languages, whose manifest explicitly allows it and whose administrator has matching authority. The API derives every boundary from the authenticated session and server-resolved tenant; hiding a control is never the authorization mechanism.

Lifecycle writes use the desired values `inherit`, `enabled`, and `disabled`. `inherit` removes the exact-scope row, while `enabled` and `disabled` persist the corresponding `packages.status`. A Site lifecycle write is rejected while Network enablement governs that module. The interface must show dependency and scope effects before confirmation, recover from revision conflicts without losing context, and present general users only with capability-oriented language. Technical manifest and compatibility diagnostics are restricted to authorized administration.

## Later capabilities

Profile will be implemented later as a core capability under `internal/core/profile`, not as a registered module. It will use the shared core field engine and store profile values only in `user_data`. Forms remains a future independently registered module using the same engine; its definitions use `form` and `form_meta`, and submissions use `form_data`.

Themes, modules, and languages share the `packages` registry. The current admin shell uses an explicit code-defined destination list. Package-contributed admin navigation is not currently implemented; if later introduced, it must be assembled in code from authorized, active registrations and must not create navigation tables or a second package authority.

The database workspace details retained from the current implementation—bounded data access, explicit Platform authorization, table structure visibility, import/export, and constrained SQL execution—are part of the implemented admin contract.
