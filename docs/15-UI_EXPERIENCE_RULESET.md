---
type: Design Ruleset
title: AlumniCommons Compact and Calm UI Experience Ruleset
description: Mandatory interaction, density, navigation, disclosure, and accessibility rules for every AlumniCommons interface.
tags: [ui, ux, design-system, navigation, progressive-disclosure, accessibility]
status: active
generated: { by: codex/gpt-5, at: '2026-08-05T22:15:00+06:00' }
sources:
  - { id: admin-system, resource: ./04-ADMIN_SYSTEM.md, title: Admin system }
  - { id: user-area, resource: ./05-MEMBER_AREA.md, title: User area }
---

# AlumniCommons Compact and Calm UI Experience Ruleset

## Experience Promise

AlumniCommons may contain many capabilities, but the interface must feel calm, familiar, and low-effort. Features are layered by task, role, and frequency so users see what they need now and can discover advanced power when they ask for it.

## Mandatory Principles

1. **Compact, never cramped.** Prefer information-dense layouts with readable type, clear grouping, and sufficient target sizes.
2. **Task before feature.** Screens and menus use the user’s goal as the label, not an internal subsystem name.
3. **Progressive disclosure.** Show common fields and actions first; place advanced, destructive, diagnostic, and rare controls behind an explicit secondary layer.
4. **One obvious next action.** Each view has at most one visually dominant primary action. Secondary actions remain available without competing for attention.
5. **Sensible defaults.** Preselect safe defaults, inherit policy, remember authorized preferences, and avoid asking users for information the system already knows.
6. **Role-aware simplicity.** Menus and actions reflect the active Platform, Network, Site, or member scope. Do not show controls the role can never use.
7. **Context stays visible.** Always show active scope, object status, unsaved state, and the consequence of publish, delete, privacy, or permission changes.
8. **Short paths for frequent work.** Common tasks complete inline, in a focused drawer/modal, or within one detail view without unnecessary route changes.
9. **Power remains available.** Search, screen options, bulk actions, advanced filters, revisions, audit, and configuration exist in secondary layers rather than crowding the default view.
10. **Plain language.** Prefer short human labels and explain consequences near the decision. Avoid database, tenant, schema, workflow-engine, and implementation jargon in ordinary UI.
11. **Minimum necessary interface.** Show only information and controls required to understand the current task, make a decision, or recover from a problem.
12. **Do not ask twice.** Reuse trusted user, profile, Network, Site, locale, timezone, permission, and prior-step context instead of asking the user to re-enter or re-verify it.
13. **Verify only at a real trust boundary.** Add confirmation or re-verification only for irreversible deletion, security/privacy changes, identity/contact ownership, payments, legal consent, publication with material impact, or genuinely ambiguous actions.
14. **Routine success stays quiet.** Autosave and reversible updates should confirm state unobtrusively. Do not interrupt users with success modals or repeated toasts when no decision is required.
15. **To the point by default.** Lead with the outcome, current state, and next action. Remove introductions, repeated explanations, and decorative copy that do not change a decision.
16. **Transparency in layers.** Keep the default view concise while making reasons, consequences, policies, history, and evidence available one layer deeper.
17. **Never bury material facts.** Cost, billing, privacy audience, permission change, data sharing, deadline, publication reach, destructive impact, and legal consent stay visible before commitment.

## Information and Transparency Layers

Use the smallest layer that gives the user an honest, complete decision:

1. **Immediate:** outcome/current state, essential value, and one next action.
2. **Explanation:** why this happened, material consequence, and what will change.
3. **Detail:** relevant fields, policy choices, revisions, dependencies, and affected records.
4. **Evidence:** audit history, timestamps, actors, raw validation results, exports, and diagnostics.

Rules:

- Put the direct answer or status in the first sentence; do not make users read background before the result.
- Use `Learn why`, `View details`, `Compare changes`, `History`, or `Audit` only when the deeper layer contains useful information.
- Keep expanded detail in context through drawers, accordions, side panels, or linked evidence views.
- Summaries must remain accurate when details are collapsed; progressive disclosure must never become misleading disclosure.
- Explain blocked or failed work with a concise cause and recovery action, then offer technical detail separately.
- Unknown or inactive Site origins use the concise user-facing state `This domain is invalid or inactive.`; registry and routing diagnostics remain in the evidence layer.
- Show before/after comparison for material configuration, permission, schema, publishing, billing, and privacy changes.
- Do not repeat the same explanation in banners, cards, helper text, and confirmation dialogs.
- Prefer one clear sentence, specific labels, and scannable values over paragraphs of generic guidance.

## Minimum Necessary Interface Test

Before showing any field, message, metric, status, option, or confirmation, answer:

1. Does the user need this to complete the current task correctly?
2. Does the user need this to understand a consequence or risk?
3. Does the user need this to fix an exception or recover work?

If all three answers are no, do not show it in the default interface. Place genuinely useful but infrequent information in contextual help, an advanced layer, audit, or diagnostics.

The system must:

- Prefill known values from trusted context and let users change them only when change is meaningful.
- Derive safe values such as scope, owner, author, locale, timezone, status, and inherited policy whenever possible.
- Omit fields that do not apply to the selected type, role, state, or prior answer.
- Avoid showing implementation IDs, database names, provider details, policy keys, and system health unless the task requires them.
- Avoid asking users to confirm defaults that are safe, reversible, and already explained.
- Escalate only exceptions; healthy background work should not compete for attention.

## Density and Readability

- Default admin body text is 14–15px with at least 1.4 line height; long-form/member content is 16px or larger.
- Compact list rows target 40–44px; interactive controls remain at least 36px high, with 44px touch targets on mobile.
- Use whitespace to separate task groups, not to inflate every component.
- Use a maximum readable content width for forms and prose; data tables may use the available workspace.
- Prefer two-column label/control layouts only when scanning improves; collapse to one column before labels or values become crowded.
- Use color as reinforcement, never as the only carrier of status, permission, validation, or selection.

## Menu and Navigation Rules

- Show no more than seven primary destinations at once for a role/scope; group the rest under clear expandable sections.
- Order destinations by work frequency: Overview, primary records, people/content, appearance/configuration, reports, then settings/tools.
- `/admin` is current-Site administration, `/admin/network` is current-Network administration, and `/admin/platform` is Platform administration. Platform administration is available only on the active root Site identified by `PLATFORM_URL`; the three menus must not mix scope-specific actions.
- Resolve admin page authority before rendering. A browser request without the required authority returns the same website 404 and HTTP `404` as an unknown route, without a login redirect or administration-specific explanation. Keep `/login` independently reachable, keep the 404 response private and non-cacheable, and retain explicit `401`/`403` API authorization for programmatic clients.
- Platform owns Networks, all Sites, global Users, Network subscriptions, Platform Packages, default Roles, Database, and Platform Settings. The Profile module contributes the Platform- and Network-scoped `Types` and `Fields` destinations while effectively enabled; Membership contributes Network `Plans` and `Memberships` while effectively enabled. Network otherwise owns its Sites, Packages, Users, role overrides, and Network Settings. Site owns content, Media, Customiser, Packages, role overrides, Settings, and a Users projection of members from its current Network. Every Packages screen contains Modules, Themes, and Languages while the package manifest bounds available scopes. The Site Users surface must say that it is Network-scoped until a distinct Site-membership authority exists. Package pricing and Payments remain target ownership boundaries and stay out of navigation until their complete contracts exist.
- The canonical administration grouping is explicit and scope-bound:

  | Scope | Group | Destinations |
  | --- | --- | --- |
  | Site | Overview | Dashboard |
  | Site | Content | Posts, Pages, active package-contributed content workspaces such as Forms, Media |
  | Site | People | Users, Roles |
  | Site | Site setup | Customiser, Packages, Settings, including General and Permalinks |
  | Network | Overview | Dashboard |
  | Network | Network | Sites, Packages |
  | Network | People | Users, Roles |
  | Network | Profiles | Types, Fields; show this section only while the Profile module is effectively enabled |
  | Network | Membership | Plans, Memberships; show this section only while the Memberships module is effectively enabled |
  | Network | Operations | Settings and Notification delivery |
  | Platform | Overview | Dashboard |
  | Platform | Platform | Networks, Sites, Packages |
  | Platform | People | Users, Roles |
  | Platform | Profiles | Types, Fields; show this section only while the Profile module is effectively enabled |
  | Platform | Operations | Network subscriptions, Database, Settings, and Notification delivery |

- Profiles is the Profile module's navigation section. Its `Types` destination preserves the member-types routes at `/admin/network/member-types` and `/admin/platform/member-types`, and its `Fields` destination preserves the profile-fields routes at `/admin/network/profile-fields` and `/admin/platform/profile-fields`; neither destination is nested under Settings. The entire section is present only while Profile is effectively enabled. At Network scope, the Membership module preserves `/admin/network/membership-plans` under the `Plans` label and `/admin/network/memberships` under the `Memberships` label, and its section is present only while Memberships is effectively enabled. Network subscriptions is a Platform Operations destination at `/admin/platform/network-subscriptions`, not a Network-owned or Networks-submenu destination. Group labels and capability-bounded destinations use the same canonical navigation tree on desktop, mobile, active-state resolution, and command search.
- Payment navigation is grouped as `Methods` and `Records` at both Platform and Network scope. Platform records may span Networks; Network records and methods are always restricted to the resolved Network.
- The Membership section's `Plans` destination is the Network user-membership plan work surface. It is distinct from future Network-level commercial package bundles, which reference package keys, never copy package definitions, and remain outside navigation until their complete contracts exist.
- Keep the current destination, active scope, and parent location visible.
- Keep the desktop administration toolbar at WordPress density and order it as Site icon and resolved Site/Network name, My Networks, New, Search, then the user account. Toolbar menus open on pointer hover and keyboard focus, and every trigger and Network row also toggles on click/tap for touch devices. My Networks contains each accessible Network and its active Sites, followed by Network Admin when authorized. Platform Admin appears immediately after Network Admin only inside the one Network that contains the canonical Site configured by `PLATFORM_URL`, while the shared toolbar remains available on every authorized administration surface.
- Do not declare or render a submenu whose only child is another label for the parent destination. A parent link owns its own list page; show child navigation only for distinct connected actions or destinations.
- Record editors use the shared WordPress-style administration editor composition: a primary content canvas and secondary sidebar of collapsible panels. Panels support pointer drag, keyboard reordering, keyboard movement between columns, and responsive stacking; Posts, Pages, Users, Roles, and future editors reuse this composition instead of implementing feature-local layouts.
- Role capability controls use native tri-state checkboxes so sparse inheritance remains visible: checked means allow, unchecked means deny, and mixed means inherit. Administrator is protected. Other visible roles may be added, renamed, edited, bulk-managed, or deleted only when assignment, dependency, default-role, and guest-policy integrity checks pass.
- Provide command search for experienced users without making it necessary for basic navigation.
- Badges appear only for actionable counts such as pending review, failed jobs, or unread items—not decorative metrics.
- Hide unavailable modules when policy says they do not exist; use a permission-bounded explanation when the user knows the capability exists but lacks access.

## Screen Composition

- Start with a concise title and primary action. Put general purpose copy in Help; keep only decision-changing current status visible in the work surface.
- Default dashboards show exceptions, pending work, and recent meaningful activity before vanity metrics.
- Lists start with search and the two or three most useful filters; advanced filters open in a secondary panel.
- Detail screens summarize first and group editing into named sections.
- Forms show required common fields first, reveal conditional fields only when relevant, and keep advanced settings collapsed by default.
- Forms request only values the system cannot safely derive; prefilled derived fields stay hidden unless changing them is a supported task.
- Use autosave for reversible drafts; clearly distinguish `Saved`, `Unsaved`, `Saving`, `Conflict`, and `Failed` states.
- Use a focused modal for compact, simple create and edit operations with limited fields. Use a separate page for complex, long, multi-section, or interruption-sensitive work; use a drawer only when persistent page context is essential to the task.
- Network creation remains one focused modal that captures the complete Network configuration and its required primary root Site details before one atomic submission. Site creation and editing capture the complete Site configuration and allow multiple canonical URL aliases. The primary root Site is visibly protected from deletion. Do not expose a separate Network logo field: show the primary root Site's Site Icon as the Network icon, and use each Site Icon as that Site's favicon.
- Destructive actions live in a separated danger area and require consequence-specific confirmation.
- Reversible actions do not receive destructive-style confirmation. Provide undo, revision restore, or trash recovery instead.

### Admin List Space Utilization

- Use one compact header band for list workspaces: title and the primary action occupy the left side; search alone uses the otherwise-empty right side at wide widths and stacks below at narrow widths. General explanatory copy belongs in Help, not beneath the title.
- Use a separate full-width table toolbar directly below the header: bulk actions anchor left and the item count anchors right. Never group bulk actions beneath search on the right.
- Let the table use the full available work-surface width. Keep the table within 8px of its header band and keep pagination within 8px of the table edge.
- Preserve 40–44px compact rows, 36px or larger desktop controls, and 44px mobile targets. Do not stretch sparse rows merely to fill viewport height; unused space belongs after the completed list, not between related controls.
- Reuse `AdminWorkspace`, `AdminPageHeader`, and the `AdminList` search, toolbar, table, header, row, empty-state, and pagination primitives for every new admin list. Feature code owns columns and real actions; it must not recreate borders, density, responsive visibility, hover/focus feedback, or page-local spacing rules.
- The shared administration shell is intentionally WordPress-dense: a 32 px desktop toolbar, 160 px expanded sidebar, 36 px primary navigation rows, 28 px active-submenu rows, 32 px desktop list controls, 44 px mobile controls, 13 px desktop table text, and flat `#c3c4c7` list borders on a `#f0f0f1` canvas. Administration uses the native system UI font and WordPress blue interaction color inside `.admin-shell`; public product typography and colors remain unchanged.
- Active administration destinations expand a compact submenu from the canonical navigation contract. Every submenu target must be a working route or a URL-addressable action backed by a real workflow; placeholder and speculative menu items are prohibited.
- Canonical administration lists render search in the page header, bulk actions and item count above the table, a repeated column footer, and bulk actions with pagination below the table. Row actions reserve a second line so hover and keyboard discovery never changes the table geometry. Do not add sortable header affordances until the authoritative API exposes deterministic sort input.
- Canonical administration lists offer the same two persisted views at every scope: `List` is the default WordPress-style list and becomes labeled cards on narrow screens, while `Table` is a compact spreadsheet grid that preserves every column and uses horizontal scrolling when space is limited.
- Screen Options and Help occupy the toolbar-edge overlay on desktop and must not reserve an empty row above a closed page header. An open panel re-enters layout flow, and mobile retains the required 44px target without overlapping the title.

## Scoped roles and exposure

- The canonical internal role vocabulary is `platform_admin`, `network_admin`, `admin`, `user`, and `guest`, in descending cumulative authority order.
- Capability groups, capability keys, ordered capability-specific actions, supported scopes, protected authority roles, and initial defaults come only from the compiled core registry. A capability exposes only meaningful actions; publishing may distinguish own, others, private, create, edit, delete, and publish decisions while Settings exposes its smaller contextual set. A module extends the same registry through its package hook; it does not create another permission system. PostgreSQL is authoritative for mutable visible role definitions, stable keys, labels, parent/default facts, scoped assignments, and sparse capability decisions.
- `platform_admin`, `network_admin`, and `admin` are reserved and immutable. Role-management contracts and interfaces omit `platform_admin` and `network_admin` completely. `admin` may appear only as a protected, read-only role. `user`, `guest`, and `custom.*` definitions may be renamed, edited, or deleted only when default, assignment, dependency, and guest-policy integrity remains valid. Each protected higher authority always retains all access granted below it.
- Role labels disclose only the authority relevant to the current surface. Platform administration may show `platform`; Network administration projects any higher authority as `network`; Site administration projects it as `admin`; ordinary signed-in UI shows `user`. A lower surface never reveals that a principal has higher-scope access.
- Core role definitions provide the built-in defaults. Platform may override them, a Network may store an explicit override only when that capability supports Network policy, and a Site override exists only when explicitly supported. Effective resolution is Core default, then Platform override, then Network override, then Site override, with the winning source visible to administrators.
- Complex grouped capability editing uses a dedicated page, not a modal. Every action shows its current effective result and source before editing; a write requires a review step, uses an opaque revision, and preserves the draft when a concurrent change wins.
- `guest` is not a user or membership. It is a temporary Site-bound principal established by a purpose-bound OTP and an independently revocable session. Guest access is authorized on every request from typed capability, action, resource-scope, expiry, and revocation facts.
- `guest_meta` stores only non-queryable guest extensions. It never stores scope, permission, session, OTP, expiry, status, or revocation facts.

## Layer Model

Every substantial capability uses four layers:

1. **Overview:** status, exceptions, and the next best action.
2. **Work surface:** the common create, review, edit, publish, or moderate flow.
3. **Advanced controls:** bulk operations, policies, revisions, automation, and configuration.
4. **Evidence and recovery:** audit, diagnostics, exports, health, rollback, and support context.

Users enter at the shallowest layer that completes their task. Deep layers must preserve a clear path back to the work surface.

Feature depth is allowed; default-screen complexity is not. Adding a feature requires deciding its correct layer, trigger, default, and permission boundary before adding navigation or controls.

## Required View States

Every data-backed view must intentionally render:

- Loading or optimistic progress
- Active/interactive data
- Useful empty state with one next action
- Permission-bounded state
- Stale/conflict state
- Recoverable error state
- Offline/degraded state where applicable

## Acceptance Checklist

A UI change cannot be marked verified unless:

- Visual quality is treated as functional correctness: the default state must have intentional hierarchy, bounded dimensions, balanced density, and no oversized empty canvas, stretched control, placeholder-like composition, or dependency-default styling that makes the interface look unfinished.
- The browser-rendered result—not JSX, component props, or a successful build—is the design authority. Compare desktop and mobile evidence against the intended task density before accepting the change, and iterate when the rendered hierarchy or spacing is visibly weak.
- A first-time user can identify the screen purpose and primary action without documentation.
- The default view omits advanced controls that are not needed for the common task.
- No displayed field, metric, message, or confirmation fails the Minimum Necessary Interface Test.
- Defaults and trusted context remove redundant data entry and verification steps.
- The immediate layer is to the point, while material consequences and deeper evidence remain transparently accessible.
- No material cost, privacy, permission, deadline, destructive effect, or legal term is hidden in an advanced layer.
- Keyboard order, focus visibility, labels, errors, and modal focus management pass accessibility checks.
- The layout remains readable at phone, tablet, laptop, and wide desktop widths.
- Loading, empty, permission, conflict, and error states have been exercised.
- The active Platform/Network/Site context and the effect of the action are unambiguous.
- Browser evidence confirms the shortest common flow and no redundant navigation step.
