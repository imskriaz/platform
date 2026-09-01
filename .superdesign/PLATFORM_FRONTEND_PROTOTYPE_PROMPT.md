# Platform frontend prototype master prompt

Copy the complete prompt below into Superdesign, Figma AI, Framer AI, or another product-design tool. Do not shorten the route matrix or remove the state and responsive requirements.

---

## Prompt

Design a complete, high-fidelity, clickable frontend prototype for **Platform**, a multi-Network, multi-Site publishing and community-management product. The prototype must cover the public Site, authenticated member experience, and three role-aware administration scopes: **Site**, **Network**, and **Platform**.

This is an existing production-oriented product, not a speculative landing page. Preserve its information architecture, terminology, capability boundaries, and reusable UI contracts. Improve visual hierarchy, consistency, clarity, accessibility, density, and responsive behavior without inventing a second product model.

### Product model

Platform hosts many Networks; each Network contains multiple Sites.

- A **Site** owns public/member content, branding, navigation, widgets, pages, posts, media, comments, forms, users, Site roles, Site settings, and the active Theme.
- A **Network** owns its Sites, Network users and roles, member types, profile fields, membership plans, memberships, enabled extensions, and Network operations/settings.
- The **Platform** scope manages all Networks and Sites, global users and roles, available extensions, member/profile foundations, Network subscriptions, task processing, database inspection, and Platform settings.
- **Plugins**, **Themes**, and **Languages** are separate extension families with separate install, enable, activate, update, settings, and lifecycle states.
- Public and member presentation comes from the active Site Theme. Administration uses a shared WordPress-inspired shell. The default Community Theme should feel LinkedIn-inspired: calm, credible, content-led, professional, and community oriented.
- Every user-facing value can be localized. Missing translations appear as explicit, read-only primary-language fallbacks until the user saves the translation. Never imply that fallback text is silently copied or detached.

### Users and permissions

Design for these personas and ensure navigation/actions visibly adapt to capability:

1. **Public visitor** — reads published Site content, searches, opens category/tag/author archives, views public forms, and signs in.
2. **Authenticated member** — sees the Site member experience, account-aware header, community/content feed, profile entry points, and notifications.
3. **Site administrator/editor** — manages one Site's content, appearance, users, roles, extensions made available by the parent scope, and Site behavior.
4. **Network administrator** — manages Sites, Network people/profile/membership structures, Network extension availability, and Network operations.
5. **Platform administrator/operator** — manages all Networks/Sites, global extension inventory, subscriptions, background tasks, database records, and Platform settings.

Show permission-denied states when a user can enter the shell but cannot access a workspace. Do not show unauthorized actions merely disabled when they should be absent.

### Visual direction

Create one coherent visual system with two related modes:

#### Public and member Theme surfaces

- Professional community product with the restraint and information hierarchy of LinkedIn, but not a clone.
- Use the existing Community Theme baseline: DM Sans for body text and DM Mono only for technical values.
- Baseline palette: page `#f8fafc`, surface `#ffffff`, secondary surface `#f1f5f9`, primary text `#0f172a`, secondary text `#475569`, muted text `#94a3b8`, border `#e2e8f0`, strong border `#cbd5e1`, teal accent `#0d9488`, strong/hover accent `#0f766e`, subtle accent `#f0fdfa`, danger `#ef4444`, warning `#f59e0b`, success `#22c55e`.
- These values are the default Theme only. Treat them as semantic roles, never as page-specific hardcoded styling.
- Favor clear typography, modest borders, subtle depth, quiet backgrounds, content-rich cards, strong focus rings, and restrained motion.

#### Administration surfaces

- WordPress-inspired information architecture and working density, modernized for accessibility and responsive use.
- Use a dark neutral top toolbar, dark left navigation, light working canvas, compact table/list rows, direct text links, clear status pills, and teal semantic accents inherited from the active Site design system.
- Administration should feel efficient and familiar, not decorative, oversized, glassy, neon, gradient-heavy, or consumer-marketing styled.
- Use the full available content canvas with responsive gutters. Do not center dashboards, lists, tables, editors, or workspaces inside arbitrary narrow max-width cards.
- A readable width may be used only for prose or a focused form where line length materially helps comprehension.

### Typed Site Design System

All Theme and administration styling must derive from one semantic Site Design System. The prototype should visibly demonstrate that changing this authority updates public, member, preview, and admin surfaces consistently.

Support these grouped settings:

- **Colors:** primary, secondary, accent, page background, surface, text, muted text, border, links, focus, success, warning, danger.
- **Text:** body font, heading font, base size, heading scale, line height, heading weight, letter spacing.
- **Spacing:** overall scale, page gutter, section gap, component gap, card padding.
- **Layout:** content width, wide canvas width, header height, navigation width.
- **Corners and borders:** control radius, card radius, border width, shadow preset.
- **Buttons and fields:** control height, button size, icon size, input density, focus-ring width.
- **Cards and navigation:** card treatment, navigation treatment, field treatment, button treatment.
- **Animation:** none, reduced, or standard motion plus bounded transition duration.

Use friendly labels such as **Site style**, **Using defaults**, **Custom**, **Use default**, **All / Defaults / Custom**, **Logo & identity**, **Colors**, **Text**, **Spacing**, **Layout**, **Corners & borders**, **Buttons & fields**, **Cards & navigation**, and **Animation**. Do not expose internal words such as schema, token, resolver, inheritance source, or tenant in normal customer-facing copy.

### Global responsive and accessibility rules

- Design and connect layouts for `1920×1080`, `1440×900`, `1024×768`, and `390×844`.
- Minimum interactive target is 44×44 px on touch layouts. Compact desktop controls may appear denser only while retaining a clear interactive hit area.
- Use semantic hierarchy, visible keyboard focus, logical tab order, skip-to-content behavior, labelled icon buttons, accessible dialogs/sheets, sufficient contrast, and no color-only status communication.
- Prevent horizontal page overflow and nested scrolling traps. Tables may become responsive lists/cards or use one deliberate bounded horizontal scroller where columns genuinely require it.
- Respect reduced-motion preferences.
- Show `system`, `light`, and `dark` appearance using the same semantic system, not separate improvised palettes.
- Use a wide shared canvas so Theme header, navigation rows, member columns, preview, main content, and footer align to the same geometry.
- On narrow screens, replace structural sidebars with accessible drawers/sheets or compact navigation; do not simply scale desktop UI down.

### Shared component system

Create reusable components and variants before composing screens:

- Site header, logo/identity, primary navigation, member navigation, profile menu, notification button, Site footer.
- Admin top toolbar, scope switcher, Site/Network/Platform identity, collapsible left navigation, submenu, mobile navigation drawer, breadcrumb/context row, help affordance, footer.
- Page header with title, short context, current state, and one primary action.
- Button variants: primary, secondary/outline, quiet/text, danger; loading and disabled states.
- Inputs: text, search, email, phone, password with reveal, OTP cells, textarea, number, URL, date/time, select, checkbox, radio, toggle, color picker, file/media picker.
- Cards, panels, accordions, tabs, popovers, dialogs, confirmation dialogs, sheets, tooltips, menus, badges/status pills, notices, progress, skeletons.
- Standard remote-data states: loading, empty, permission, error with retry, degraded/unavailable, conflict, success.
- Admin list system: search, status filter, view options, sortable columns, select-all and row selection, bulk actions, row actions, image cells, metadata, status, pagination, empty state, and mobile representation.
- Editor system: title field, main canvas, side panels, publish panel, revision history, validation notice, conflict recovery, autosave/save state, preview, permalink editor, language/fallback state.
- Media library grid/list, upload dropzone, image editor entry, asset picker dialog, selected asset details.
- Form builder, field palette, field settings, conditional rules, live form preview, submission table, PDF preview.

Equivalent components must look and behave the same across every route, role, state, breakpoint, and appearance mode. Differences require named reusable variants.

### Information architecture and route templates

Build a connected prototype from reusable templates. Cover every route below either as a fully designed representative screen or as a clearly specified variant of the same tested template.

#### A. Public and member Site

1. **Public/member Site home** — `/`
   - Active Theme header and navigation.
   - Community-oriented feed/content layout using the configured wide canvas.
   - Authenticated members receive account/navigation affordances; visitors receive a clear sign-in action.
   - Show representative cover/identity, featured content, recent posts, and balanced member/community side content only when supported by the active Theme.

2. **Public content routes** — `/[...sitePath]`
   - Reusable templates for Page, single Post, collection/archive, search results, author, category, tag, and not-found.
   - Render only published content.
   - Include localized route/language behavior and explicit empty search/archive states.
   - Do not invent standalone `/directory` or `/content` products.

3. **Sign in** — `/login`
   - Site-branded focused authentication card.
   - Phone/email identity tabs.
   - Password or one-time-code method switching based on availability.
   - Country-aware phone input, password reveal, six-cell OTP entry, resend timer, recovery/restart, loading, validation, invalid code, expired challenge, and service-error states.

4. **Notifications** — `/notifications`
   - Header: **Notifications** with concise description.
   - Filters such as all/unread, mark-read actions, grouped/chronological items, pagination, empty inbox, request failure, and loading skeleton.

5. **Public form** — `/forms/[formId]`
   - Theme-integrated form generated from typed fields.
   - Required/optional states, inline validation, conditional visibility, submission pending, success, duplicate/retry-safe error, and unavailable form.

#### B. Shared administration shell

All `/admin/**` routes use one role-aware shell:

- Dark top toolbar with product/Site identity, current scope, view-Site shortcut, language, appearance, help, notifications, and user menu.
- Left navigation grouped by work domain with current item, expanded submenu, icons with labels, keyboard support, collapsed desktop state, and mobile drawer.
- Main content fills the remaining canvas.
- Site paths preserve the active Site context.
- Plugin-contributed navigation/screens fit the same shell and primitive contracts.

#### C. Site administration

1. **Site dashboard** — `/admin`
   - At-a-glance metrics for published content and Network users.
   - Quick actions: manage Posts, Pages, Media, and General Settings.
   - Loading and metric-unavailable states.

2. **Posts and Pages lists** — `/admin/posts`, `/admin/pages`
   - Search, status filters, sortable columns, locale/fallback indicator, author/date/comments where applicable, bulk actions, pagination, trash/archive state, and Add New primary action.
   - Dynamic registered post types use this same content template.
   - Related taxonomy routes: `/admin/posts/categories`, `/admin/posts/tags`.

3. **Content editor** — `/admin/posts/new`, `/admin/posts/[postId]`, `/admin/pages/new`, `/admin/pages/[postId]`
   - Title and permalink at top; central block-first authoring canvas; publish/status panel; featured media; taxonomy; excerpt; language; parent/order for Pages; format where supported; distribution; post fields; revisions.
   - One clear primary action reflecting state: Save draft, Update, Publish, or Schedule.
   - Show saving/saved, dirty, validation error, permission, conflict, preview, publish success, and destructive move-to-trash states.
   - Translation fallback is read-only until saved in the selected language.

4. **Block editor detail**
   - Desktop: catalog-driven inserter on the left, the canvas as the central primary surface, schema-driven inspector on the right.
   - Tablet/mobile: segmented panel chooser; inserter drawer, canvas, and inspector sheet rather than three crushed columns.
   - Support insert, select, edit, move up/down or drag with keyboard alternative, duplicate, delete, transform, undo, redo, validation, desktop/tablet/mobile preview, explicit Markdown import, save-before-publish, and revision conflict recovery.
   - Represent unknown/unavailable Plugin blocks without deleting stored content.

5. **Media** — `/admin/media`
   - Grid/list toggle, search/filter, upload, progress, failed upload recovery, selection, metadata/details, and reuse through asset picker.

6. **Comments** — `/admin/comments`
   - Moderation list with pending/approved/spam/trash states, threaded context, bulk actions, permission, empty, and error states.

7. **Forms** — `/admin/forms`, `/admin/forms/[formId]`, `/admin/forms/[formId]/submissions`
   - Forms list with status, response counts, search, create action.
   - Form editor with title/status, typed field builder, ordering, field inspector, conditional rules, preview, PDF preview, validation, and save/update.
   - Submission list/detail with pagination and safe export affordances.

8. **Users and roles** — `/admin/users`, `/admin/users/[userId]`, `/admin/roles`, `/admin/roles/[roleKey]`
   - User list/editor with scope-aware role assignment and bulk actions.
   - Role list/detail showing capabilities, inherited state, dependency/consequence messaging, unsaved changes, and safe save.

9. **Extend** — `/admin/plugins`, `/admin/themes`, `/admin/languages`
   - Directory/list with installed/available/update/error states and search/filter.
   - Lifecycle controls must reflect the current scope and parent availability: settings, enable/disable, activate/deactivate, update, dependency issue, unavailable parent capability.
   - Themes include active state and preview/activate action; Languages include installed and active locale coverage.

10. **Site setup**
    - `/admin/post-types`: registered content types and their visibility/menu configuration.
    - `/admin/post-fields`: typed field schemas and conditional behavior.
    - `/admin/connections`: Plugin-contributed provider cards, setup dialog, connected/error/reconnect/disconnect states, and a useful empty state when no provider is registered.
    - `/admin/settings`: General.
    - `/admin/settings/writing`, `/reading`, `/discussion`, `/media`, `/privacy`, `/language`, `/permalinks`: compact settings screens with current values, consequences beside the relevant choice, one Save action, validation, saved, conflict, and error states.

11. **Customiser** — `/admin/customiser`
    - Desktop split view: compact settings panel on the left and always-visible live Site preview on the right.
    - Mobile/tablet: one scrollable panel at a time with an explicit preview transition; never create nested trapped scroll areas.
    - WordPress-style one-open-at-a-time collapsible stack.
    - Root sections: Site identity, Theme, Appearance, Site style, Navigation, Widgets, Site pages.
    - Site identity subsections: details, logo, icon, cover.
    - Site style subsections: Colors, Text, Spacing, Layout, Corners & borders, Buttons & fields, Cards & navigation, Animation.
    - Show Default versus Custom per setting and **Use default** reset.
    - Preview toolbar has editable Site URL/path plus explicit Open, refresh/loading state, and desktop/tablet/mobile viewport controls.
    - Support direct selection outline and a compact edit affordance on supported preview elements. Route editing to the same typed Site setting or canonical content editor.
    - Preview changes remain draft-only until Save/Publish. Never imply arbitrary CSS/HTML/JavaScript editing.

#### D. Network administration

Use `/admin/network` as the dashboard and the same shared templates for:

- `/admin/network/sites` — Sites in the Network.
- `/admin/network/users`, `/admin/network/users/[userId]` — Network people.
- `/admin/network/roles`, `/admin/network/roles/[roleKey]` — Network roles/capabilities.
- `/admin/network/member-types` — profile/member type definitions.
- `/admin/network/profile-fields` — typed shared profile fields.
- `/admin/network/membership-plans` — plans, eligibility, duration/status.
- `/admin/network/memberships` — memberships, status, expiry, recovery.
- `/admin/network/plugins`, `/themes`, `/languages` — Network availability/lifecycle.
- `/admin/network/settings` and `/admin/network/settings/notifications` — Network configuration and delivery policy.

The Network dashboard shows Sites and Users plus quick actions for Sites, Users, Plugins, and Settings. Make hierarchy and inherited/default state understandable in plain language.

#### E. Platform administration

Use `/admin/platform` as the dashboard and design:

- `/admin/platform/networks` — list plus Add Network flow.
- `/admin/platform/sites` — all Sites with Network context.
- `/admin/platform/users`, `/admin/platform/users/[userId]`.
- `/admin/platform/roles`, `/admin/platform/roles/[roleKey]`.
- `/admin/platform/member-types`, `/admin/platform/profile-fields`.
- `/admin/platform/plugins`, `/themes`, `/languages` — global inventory and release/lifecycle status.
- `/admin/platform/network-subscriptions` — Network subscription plans/status/expiry.
- `/admin/platform/tasks` — task queue with pending/running/retrying/failed/completed status, filters, safe retry/replay affordance, attempts, worker health, and bounded diagnostic detail.
- `/admin/platform/database` — operator data grid with table/entity selector, search/filter, pagination, safe read-oriented inspection, loading/error/permission states; do not suggest a general arbitrary SQL console.
- `/admin/platform/settings` and `/admin/platform/settings/notifications`.

The Platform dashboard shows Networks, Sites, active users, and published posts.

### Critical connected prototype flows

Create working hotspots, transitions, overlays, validation, and state changes for these flows:

1. **Visitor to member:** public home → sign in by email or phone → password/OTP → authenticated member home → notifications → mark one read.
2. **Publish a Page:** Site dashboard → Pages → Add New → insert and configure blocks → choose featured media → preview desktop/mobile → save draft → publish → open public Page.
3. **Resolve edit conflict:** edit existing Page → another revision is detected → compare/reload/discard decision → preserve user understanding and prevent silent overwrite.
4. **Customize Site:** Customiser → identity/logo → Site style color or spacing change → preview another Site URL → select a supported preview element → reset one value to default → save → see consistent Theme result.
5. **Build a form:** Forms → new Form → add/reorder/configure fields → preview → publish/update → open public form → submit → view submission.
6. **Manage membership:** Network dashboard → membership plans → create/edit eligibility → memberships → inspect status/expiry → complete a safe state change.
7. **Manage an extension:** Platform Plugins/Themes/Languages → inspect release/dependency status → make available at Network → activate at Site where allowed → open settings or see the resulting navigation contribution.
8. **Operate a failed task:** Platform Task Queue → filter failed → inspect safe attempt history → retry/replay through a confirmation → see pending/running/completed transition.

### Required states

For each representative template, include realistic variants for:

- initial loading and skeleton;
- empty with one useful next action;
- active/selected/current;
- permission denied;
- validation error next to the field and summary when appropriate;
- recoverable request error with Retry;
- dependency/provider unavailable;
- optimistic concurrency conflict;
- unsaved/dirty and saving/saved;
- success that is quiet for reversible work;
- confirmation for destructive or material changes;
- no results after search/filter;
- long localized labels and Bangla text stress case;
- narrow mobile and compact tablet layouts;
- light, dark, and system appearance.

Do not use toast messages as the only record of important failures, conflicts, or consequences.

### Content and copy rules

- Keep customer-facing copy concise, familiar, and outcome-focused.
- Lead with current state and the next action.
- Use one primary action per view.
- Put requirements and consequences beside the choice they explain.
- Remove redundant instructional paragraphs, decorative labels, repeated actions, and implementation terms.
- Use realistic sample content and names, but no real credentials, secrets, tokens, private logs, or personal data.
- Use title case sparingly; prefer sentence case for controls and supporting text.

### Architectural constraints visible in the design

- Do not create a separate API product, second settings authority, second Theme editor, or second content store.
- The visual Theme Builder/Customiser may output only typed responsive settings, validated Theme layout/template choices, or registered block trees.
- Content edits hand off to the canonical Post/Page/block editor.
- Preview never silently publishes.
- Plugin/Theme/Language contributions integrate through existing shared shells, registries, lists, settings, and lifecycle controls.
- Public content is published-only; preview is clearly marked and isolated.
- Do not add legacy/compatibility screens or duplicate old/new flows.

### Prototype deliverables

Produce:

1. A compact design-system page with semantic colors, typography, spacing, layout geometry, radii, borders, shadows, motion, icons, and component states.
2. Desktop and mobile shared Site/Member shell.
3. Desktop, tablet, and mobile shared Admin shell for Site, Network, and Platform scopes.
4. The complete reusable screen-template set covering the route matrix above.
5. High-fidelity screens for all eight critical connected flows.
6. Component variants and the required state matrix.
7. Clickable prototype connections with meaningful back/cancel/retry/confirm behavior.
8. A short annotation layer naming the shared component or semantic contract used by each major region.

### Quality bar

The result should feel like one mature product, not a collage of dashboard templates. It must be calm, compact, role-aware, accessible, responsive, localized, and implementation-feasible in React 19, Next.js 16, Tailwind CSS 4, and the existing shared Core UI primitives. Favor semantic HTML compositions and reusable layouts over ornamental effects.

Before finishing, audit every representative screen at all four target sizes for hierarchy, navigation-to-content balance, density, touch targets, keyboard focus, clipping, horizontal/nested overflow, long translations, and complete loading/empty/permission/conflict/error/success behavior. Correct inconsistencies at the shared component or semantic design-system level.

Do not generate application code in this phase. Deliver the design prototype for review and approval first.

---

## Repository grounding for reviewers

This prompt was derived from the current repository authorities and frontend implementation, especially:

- `AGENTS.md`
- `README.md`
- `docs/15-UI_EXPERIENCE_RULESET.md`
- `docs/16-SITE_SETTINGS_PARITY.md`
- `docs/17-BLOCK_EDITOR_PROJECT.md`
- `docs/18-UI_AUDIT.md`
- `docs/09-ROADMAP.md`
- `web/src/app/**`
- `web/src/components/admin-v2/adminNavigation.ts`
- `web/src/components/admin-v2/AdminShell.tsx`
- `web/src/components/admin-v2/AdminList.tsx`
- `web/src/components/admin-v2/ContentWorkspace.tsx`
- `web/src/components/admin-v2/BlockEditorPanel.tsx`
- `web/src/components/admin-v2/CustomiserWorkspace.tsx`
- `web/src/components/auth/LoginExperience.tsx`
- `web/src/components/notifications/**`
- `web/src/features/forms/**`
- `web/src/features/profile/**`
- `web/src/features/memberships/**`
- `core/ui/src/**`
- `themes/community/tokens.json`
