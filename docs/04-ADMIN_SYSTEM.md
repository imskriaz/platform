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
| `/admin` | Current-Site administration resolved from the admin domain: Dashboard, Posts, Pages, Media, Modules, Roles, and Settings. Users are intentionally absent. |
| `/admin/network` | Current-Network administration: Dashboard, Sites, Modules, Network-scoped Users, Roles, and Settings. Networks and Database are intentionally absent. |
| `/admin/platform` | Platform administration on the active root Site identified by `setting.platform_url`: Networks, global Users, Packages, Modules, default Roles, Database, and Settings. |

Site, Network, and Platform navigation and controls remain in their owning surface. `/admin/platform` additionally requires a Platform administrator and the server-derived `platform_site` fact; role alone does not turn `/admin` on every Site into Platform administration. Every control must call a live API operation and reflect its result. Authorization is enforced by the API, not only hidden in the interface. Database schema changes remain migration-managed.

Admin page requests are permission-bounded before Next.js renders the route. The proxy resolves the Site, forwards only the host-bound session cookie to the internal `AdminEnvironment` endpoint, derives the required Site, Network, or Platform area from the normalized application path, and fails closed. `AdminEnvironment` is the single immutable request-derived client contract for the resolved Site and Network identity, canonical Site and Platform URLs, signed-in user, and scoped administration authority. It is preloaded into the shared browser query cache so the shell and workspaces do not repeat environment calls. An unauthenticated principal, an authenticated principal without matching authority, or a Platform administrator on a non-Platform Site receives the ordinary website 404 with HTTP status `404`; the request is never redirected to login and the response is private and non-cacheable. `/login` remains directly reachable. API endpoints retain structured `401` and `403` responses, and every protected operation still performs its own server-side authorization.

Verified 2026-08-11 in production mode: anonymous Site, Network, and Platform admin requests returned the shared website 404 with HTTP `404` and no redirect or Admin metadata; `/login` remained reachable; an authenticated Platform administrator reached the Platform Users list at desktop and mobile widths. The public proxy also preserved host, path, and query while upgrading HTTP to HTTPS with `308`.

The Platform and Network Users lists are implemented as separate protected contracts. Platform may inspect global identity and Network memberships. Network reads are derived from the resolved Network and return only the projected `network_admin` or `user` role; they never disclose `is_platform_admin`. The ordinary member directory always returns `user`, never stored administrative authority. Site administration has no Users route. The shared WordPress-style composition places search in the header, bulk export in a full-width toolbar, count on the right, and compact list rows immediately below. Representative Platform name search and Network username search use verified expression indexes at 0.067 ms and 0.040 ms respectively in the isolated schema check.

The canonical internal roles are `platform_admin`, `network_admin`, `admin`, `user`, and `guest`. Authority is cumulative in that order: every higher role includes all access granted below it. Higher authority is projected downward without revealing its internal role: Platform Admin becomes Network Admin on a Network surface, Admin on a Site surface, and User in ordinary signed-in UI. Platform owns defaults; Network and Site overrides exist only for capabilities whose contracts explicitly support them.

Roles are implemented as a core capability. `/admin/roles`, `/admin/network/roles`, and `/admin/platform/roles` show the current Site, Network, and Platform policy respectively. The compact list exposes only Administrator, User, and Guest; Platform and Network authority roles are absent from the management API and UI. Administrator is protected and immutable. User and Guest use a dedicated grouped capability page with `read`, `write`, `edit`, and `delete` actions, visible effective inheritance, review-before-save, retry-safe replacement, and revision-conflict recovery that preserves the draft. The member directory enforces `core.directory/read`; Guest policy remains inactive until the separate guest principal and session path is implemented.

Media and Files are implemented as the core Site Media Library at `/admin/media`. The compact list supports server-side image/file/Trash filters, prefix search, bounded page sizes, selection and bulk Trash/restore, and focused upload, metadata-edit, and permanent-delete dialogs. Uploads are limited to 10 MiB and accept JPEG, PNG, GIF, WebP, PDF, plain text, Markdown, CSV, ZIP, DOCX, XLSX, and PPTX after extension and content inspection; SVG is intentionally excluded from this first safe set. Images support alternative text and inline delivery, while other files download as attachments. Trash is reversible and permanent deletion is available only from Trash. Every read and write is bound to the resolved Site, the `core.assets` capability, and forced RLS; public content lookup exposes only active assets on that Site.

The Media Library was browser-verified on 2026-08-12 through SmartOfficeChrome on `Windows PC 190E`. The production check covered the compact desktop empty and active lists, a real multipart file upload and content response, metadata editing, selection and bulk Trash, restore, the irreversible-delete warning, confirmed permanent deletion, and physical object cleanup. A 390 by 800 pass verified the collapsed shell, 44px search and bulk controls, full-width responsive composition, notices, empty Trash, and pagination without page overflow. The isolated schema check also verified forced Site isolation and used `assets_file_name_search_idx` for representative prefix search at 0.035 ms.

Guest access is a target capability, not part of the implemented user list. A guest will have no `users` or `user_data` row. Its Site-bound principal, typed grants, independently revocable session, and `guest_meta` extensions require a complete OTP issuance, authorization, expiry, revocation, retention, and audit path before schema activation.

Members, Plans, individual Package pricing, and Payments are target Platform/Network capabilities and are not exposed as navigation until their contracts are implemented. `Plans` bundle Network entitlements; individually priced Packages reference the existing compiled package key rather than creating a second package identity. Payments are grouped into Methods and immutable Records, with Network views restricted to the resolved Network. Provider credentials, webhook verification, idempotency, currency, refund, retention, and reconciliation contracts must be completed before payment writes are enabled.

## WordPress admin interaction model

The implemented destinations share one WordPress-style admin frame:

- a 32px desktop toolbar with the request-resolved Site, Network Admin, or Platform Admin name, My Networks, View Site, a real post shortcut, and the user avatar/account menu on the far right;
- a My Networks menu that loads every bounded page of Networks the user can access, followed by functional Network Admin and Site Admin links;
- a 160px desktop sidebar with current-item treatment and a functional 36px collapsed state;
- compact page titles and primary actions aligned directly below the toolbar, contextual overlaid Screen Options and Help, dismissible inline notices, shared `AdminList` table primitives, real row actions, server search, and bounded pagination;
- one shared content footer, skip links, visible focus treatment, Escape-close toolbar menus, and a focus-trapped mobile navigation drawer with focus restoration and scroll locking.

Toolbar menus, all-Network listing, Network Admin, user avatar, sidebar collapse, Dashboard, Networks, Sites, Settings, database, post creation form, and user-directory empty state were browser-verified through SmartOfficeChrome on `Windows PC 190E`. The Settings pass exercised loaded, unsaved, saving, canonicalized, and saved states on `myn.atebd.com`. At a 390 by 800 mobile viewport, the Settings layout, 44px primary controls, navigation drawer, current-item treatment, Escape close, and focus restoration were also browser-verified. The common Platform-administrator OTP login and Site-local cross-domain handoff from `myn.atebd.com` to `myn.tecnaa.org` were desktop browser-verified without a Platform-domain authentication hop; malformed handoff details were also verified to be removed immediately from the visible `/login` URL and replaced by plain-language recovery guidance.

The scope split and module workspaces were subsequently browser-verified through the same SmartOfficeChrome station. Desktop checks covered the Site, Network, and Platform navigation sets, fixed request-derived context, the English language lifecycle view, and a confirmation opened and cancelled without mutation. A responsive check covered the mobile toolbar, scope-appropriate destinations, 44px controls, focus entry into the drawer, and focus restoration on close.

The Platform and Network Users workspaces were browser-verified on 2026-08-11 through SmartOfficeChrome on `Windows PC 190E`. The checks covered the configured-Platform-URL boundary, cross-Site handoff into Platform administration, compact desktop lists, bounded search and pagination, Platform identity and membership detail, a Network-only detail modal, and lower-surface role projection that did not disclose Platform authority. The mobile Platform list and detail treatment were also inspected at a 390 by 800 viewport.

The Roles workspaces were browser-verified on 2026-08-12 through the same SmartOfficeChrome station. Platform, Network, and Site lists showed only Administrator, User, and Guest at their correct scope; the grouped User editor exposed effective and inherited decisions with their winning sources, and a draft change reached a detailed review without being persisted. A 390 by 800 pass covered the compact Platform list, horizontally contained capability matrix, 44px controls, sticky draft actions, and mobile review dialog. The isolated schema check verified role-policy ancestor resolution at 0.078 ms and exact capability lookup at 0.025 ms.

Platform Settings at `/admin/platform/settings` owns Platform URL. The single authority is the platform-scoped `setting` row keyed by `platform_url`; it controls Platform landing and navigation only. It is not exposed from Site or Network Settings. Deployment secrets, Site addresses, user identity values, package state, authentication routing, and other facts with existing authorities do not appear as duplicate settings. Additional settings are added only with a real runtime consumer and remain stored in the same `setting` table.

## Module management

Site module controls live at `/admin/modules`, Network-level module controls at `/admin/network/modules`, Platform module defaults at `/admin/platform/modules`, and the complete compiled registry at `/admin/platform/packages`. The administrator is never asked to choose context already known from the request. The Modules surfaces are fixed to modules; the Platform Packages surface provides Modules, Themes, and Languages filters. All use search, clear effective and explicit state, dependency consequences, and responsive list/detail treatment. They manage only built-in packages from the compiled catalog; there is no upload, remote installation, marketplace, or arbitrary code-loading action.

Site activation is available only when the module manifest permits Site scope. A Network activation control appears only when the manifest permits Network scope and the current administrator is authorized for that Network; a module may be Network-only. Once Network-enabled, the module is forced active for every Site in that Network. `/admin` must show that Network-managed state and must not offer a Site disable, inherit, or other override. When the module is not Network-enabled, Sites may activate it independently if the manifest permits. Platform-wide module activation is not a normal option. Platform scope remains available only for built-in package implementations, such as appropriate themes or languages, whose manifest explicitly allows it and whose administrator has matching authority. The API derives every boundary from the authenticated session and server-resolved tenant; hiding a control is never the authorization mechanism.

Lifecycle writes use the desired values `inherit`, `enabled`, and `disabled`. `inherit` removes the exact-scope row, while `enabled` and `disabled` persist the corresponding `packages.status`. A Site lifecycle write is rejected while Network enablement governs that module. The interface must show dependency and scope effects before confirmation, recover from revision conflicts without losing context, and present general users only with capability-oriented language. Technical manifest and compatibility diagnostics are restricted to authorized administration.

## Later capabilities

Profile will be implemented later as a core capability under `internal/core/profile`, not as a registered module. It will use the shared core field engine and store profile values only in `user_data`. Forms remains a future independently registered module using the same engine; its definitions use `form` and `form_meta`, and submissions use `form_data`.

Themes, modules, and languages share the `packages` registry. The current admin shell uses an explicit code-defined destination list. Package-contributed admin navigation is not currently implemented; if later introduced, it must be assembled in code from authorized, active registrations and must not create navigation tables or a second package authority.

The database workspace details retained from the current implementation—bounded data access, explicit Platform authorization, table structure visibility, import/export, and constrained SQL execution—are part of the implemented admin contract.
