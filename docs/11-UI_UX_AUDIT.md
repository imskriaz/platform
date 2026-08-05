---
type: Audit Report
title: AlumniCommons UI and UX Audit
description: Evidence-based assessment of the current web interface against product, accessibility, responsive, and design-system requirements.
tags: [audit, frontend, accessibility, ux, design-system]
status: superseded
stale_after: 2026-09-05
generated: { by: codex/gpt-5, at: '2026-08-05T20:57:22+06:00' }
sources:
  - { id: web-app, resource: ../apps/web, title: Web application source }
  - { id: shared-packages, resource: ../packages, title: Shared frontend packages }
---

# AlumniCommons Platform — Full UI/UX Audit & Gap List

> Historical snapshot. The duplicate prototype admin and ID-based Platform/Network/Site browser routes were removed on 2026-08-06. The current authority is the domain-resolved `/admin` application documented in `04-ADMIN_SYSTEM.md`.

> Audit of the current `apps/web` + `packages/*` UI surface against the intended design in `docs/`.

## What actually exists today

The `apps/web` Next.js app is a **design-reference prototype** (`ProtoApp`) that toggles between 4 "phases," plus 3 real-API-wired routes.

| Route | Source | Data source |
|---|---|---|
| `/` | `ProtoApp` → `PlatformApp.tsx` (1773-line LinkedIn clone) | **Hardcoded mock** |
| `/directory` | `directory/page.tsx` | **Real API** (users/spaces) |
| `/content` | `content/page.tsx` | **Real API** (posts/forms) |
| `/admin` | `ProtoApp` → `AdminPanel.tsx` (2132 lines, 12 views) | **Hardcoded mock** |
| `/admin/database` | `DatabaseBrowser.tsx` | **Real API** (DB admin) |
| `/admin/content`, `/admin/directory` | `ProtoApp` (initialView) | **Hardcoded mock** |

Supporting foundations: `packages/ui` (Button/Card/Input/Badge/Table/Skeleton + Loading/Empty/Error/RemoteDataContainer), `packages/design-tokens` (CSS vars + TS), `packages/api-client` (~15 TanStack Query hooks + 3 Zod schemas), `RemoteScreenState.tsx` (6-state simulator), Go API (~12 endpoints), Centrifugo config + docker-compose.

---

## Gap List (by category)

### A. Scope — intended vs. implemented features

1. **Member Area (LinkedIn clone) is mock-only.** `PlatformApp.tsx` renders Feed/Profile/Messaging/Jobs/Notifications/Search/Saved/Settings entirely from in-file arrays (`people`, `jobs`, `SECTIONS`, `SUGGESTIONS`). None of it calls `@alumnicommons/api-client`. Docs (`05-MEMBER_AREA.md`) + Roadmap Phase 4 expect this to be real.
2. **Only 1 of 9 site types is prototyped.** `06-SITE_TYPES.md` lists Member Area, Jobs, Events, Courses, Directory, Community, Content, Marketplace, Landing. Only the Member Area + a partial Directory exist. No Events/Courses/Community/Marketplace/Landing/Jobs-site UI.
3. **No 3-level admin split.** `04-ADMIN_SYSTEM.md` specifies Platform/Network/Site admins at `/admin/platform`, `/admin/network`, `/admin/site/{id}`. The single `AdminPanel` flattens all 12 views into one shell with no role-scoped layouts.
4. **Admin views missing vs. doc.** `AdminPanel` implements: networks, users, sites, settings, members, modules, fields, pages, posts, database. Doc also requires: Organizations, Content Types, Forms builder, Workflows builder, Theme customizer, Navigation builder, Roles & Permissions, Reports, Audit Log, System health, Site Templates, Type Library, Workflow Templates, Global Settings.
5. **No auth/identity flows.** Roadmap Phase 1 (OTP/magic-link, sessions, refresh rotation, registration, network join, membership, RBAC) has zero UI.
6. **No commerce/credentials.** Roadmap Phase 5 (offers, cart, checkout, subscriptions, entitlements, credential cards) — absent.
7. **No reporting/AI dashboards.** Roadmap Phase 6 (metric dashboards, AI action queues) — absent.
8. **No mobile app.** `07-TECH_STACK.md` specifies Expo + Gluestack + NativeWind. Nothing exists; the only mobile affordance is a `lg:hidden` FAB in `PlatformApp.tsx:1767`.
9. **`proto/` Figma reference is missing.** README + `08-REPOSITORY.md` reference `proto/` as the Figma Make prototype source. The folder doesn't exist on disk.

### B. Data wiring — mock vs. real

10. **`PlatformApp` (the flagship screen) makes 0 API calls.** Feed posts, reactions, comments, messages, jobs, notifications, search results, profile sections are static literals. "Post"/"send message"/"like" only mutate local `useState`.
11. **`AdminPanel` is local-state only.** Networks/sites/users/members/fields live in `useState` arrays. CRUD buttons update local arrays and reset on reload. Only the embedded `DatabaseBrowser` sub-views hit the API.
12. **`useApiInfo` is the only hook the member/admin chrome use.** `useNetworks`, `useSites`, `useMembers`, `usePages`, `useFields` exist in api-client but are never called by any screen.
13. **No optimistic updates on the mock screens.** Real-data routes (`/directory`, `/content`) invalidate correctly, but prototype flows (composer, comment, connect) don't persist.

### C. Screen-state & error handling (AGENTS.md "Rule 6")

14. **No Next.js route-level boundaries.** Zero `loading.tsx`, `error.tsx`, `not-found.tsx`, or `global-error.tsx` anywhere in `src/app`. A thrown render error whitelabels the whole app. *(Partially closed: `loading.tsx`/`error.tsx`/`not-found.tsx`/`global-error.tsx` added at root.)*
15. **No React error boundary in screens.** The 6-state `RemoteStateWrapper` is purely a manual simulator toggle in `ProtoApp` — not wired to actual query `isLoading`/`error` states.
16. **`RemoteDataContainer` (the real helper) is used on only 2 routes.** The 1700-line Member Area and 2100-line Admin use none of it.
17. **No global toast/notification system.** Zero `sonner`/`react-hot-toast`. Mutations show inline banners only; DatabaseBrowser uses a transient `setNotification` string. Feedback is inconsistent.
18. **No "not found" UX for nested entities** (missing posts, profiles, jobs, invalid tenant). *(Root `not-found.tsx` added; per-entity empty/404 still needed.)*
19. **No "forbidden" handling in real flows.** Real API 403s surface as a destructive "Offline / Retrying" badge in `Header.tsx`.

### D. Accessibility

20. **Icon-only buttons lack labels** almost everywhere. Only `CMSBuilder` (4 buttons) and one `PlatformApp` modal use `aria-label`. `Header`/`AdminHeader`/`TenantSwitcher`/`PlatformApp` nav buttons are icon-only with no `aria-label`/`title`.
21. **Custom dropdowns are not accessible.** `TenantSwitcher` is a hand-rolled menu with no `role="menu"`/`role="menuitem"`, no arrow-key navigation, no `aria-expanded`, no `Escape`-to-close, no focus trap.
22. **Custom modals aren't trapped/focus-managed.** `AdminPanel`'s `Modal` and `PlatformApp`'s `AddExperience` use `role="dialog"`/`aria-modal` once, but no focus trap, no restore, no `Escape` handler. Radix Dialog (a dependency) is not used.
23. **No skip-to-content link**, no landmark roles (`<main>`/`<aside>` are plain `<div>`s), no `aria-current` on active nav.
24. **Color contrast risk.** Extensive `text-slate-400`/`text-[#94a3b8]` on `bg-white` and `text-white/40` on `bg-slate-900` likely fail WCAG AA for body text.
25. **No `prefers-reduced-motion` respect.** `animate-pulse`, `shimmer`, `slideUp`, `hover:scale` are unconditional.
26. **No live-region** for toasts/announcements; dynamic content (notifications badge, online status) isn't announced.

### E. Responsive & mobile

27. **Member Area has no mobile bottom nav.** `05-MEMBER_AREA.md` mandates a bottom navigation bar. `PlatformApp` only has a desktop top `<nav>` and a single FAB; on mobile the primary nav is unreachable.
28. **Admin sidebar has no mobile drawer.** `AdminPanel` `AdminShell` sidebar is `xl:flex`; below `xl` it's hidden with no hamburger/drawer — admin is unusable on tablet/mobile.
29. **CMS Builder right panel `hidden xl:flex`** — settings unreachable below `xl`.
30. **Fixed `max-w-[1128px]`** pixel widths throughout `PlatformApp` — not fluid; large dead margins on ~1200–1280px viewports.
31. **No pull-to-refresh, swipe, or offline-draft** affordances anywhere.

### F. Design system & tokens

32. ⏸️ **Deferred (high-churn, not "safe").** `packages/ui` (Shadcn-style, cva, `cn`) coexists with `components/proto/DesignSystem.tsx` (a separate `Btn`/`Avatar`/`Badge` with hardcoded hex). The flagship screens use the proto one, ignoring `@alumnicommons/ui`. Retiring `DesignSystem.tsx` requires first adding an `Avatar` primitive to `@alumnicommons/ui` (currently missing) plus prop-API remapping at every call site (`Btn variant='primary'`→`Button variant='default'`; `Badge label+color`→`children+variant`; `Avatar src/name/size/online`→new primitive). `PlatformApp` imports `Avatar, Btn`; `AdminPanel` imports `Btn, Badge`. Deferred until the missing primitives land.
33. ⏸️ **Deferred (needs per-component visual QA).** `PlatformApp`/`CMSBuilder`/`AdminPanel` use literal `teal-600`/`#0d9488`/`#e2e8f0` instead of semantic tokens (`--accent`, `--border`). `SKILL.md` says to use semantic tokens — not followed. Swapping Tailwind classes for semantic CSS vars is **not** a guaranteed visual no-op: e.g. `text-slate-500` = `#64748b` has no exact token (`--text-secondary` is `#475569`), so a naive migration shifts shades. Safe adoption needs visual QA across the 1773/2132-line flagship screens. Tiny safe slice done in `layout.tsx` (`bg-[#f8fafc]`→`bg-[var(--background)]`).
34. **No dark mode.** Zero `dark:` utilities or `prefers-color-scheme`. AdminHeader/DatabaseBrowser are permanently dark, the rest permanently light.
35. ✅ **RESOLVED (next/font).** `tokens.css` declared `DM Sans`/`DM Mono` and `globals.css` referenced them, but there was no `next/font` import or `@font-face` — they silently fell back to system-ui. Fixed in `layout.tsx` (loads `DM_Sans`/`DM_Mono` via `next/font/google`, exposing `--font-dm-sans`/`--font-dm-mono`, `display: 'swap'`), `tokens.css` + `globals.css` `@theme` now consume those vars (also fixed a latent self-referential `var(--font-sans, …)` cycle in `@theme`). Validated: `tsc --noEmit` = 0; `fonts.googleapis.com` = HTTP 200. Graceful `system-ui` fallback preserved if a fetch ever fails.
36. **Primitive set is thin.** `packages/ui` has Button/Card/Input/Badge/Table/Skeleton only. Missing: Dialog, DropdownMenu, Select, Tabs, Tooltip, Popover, Sheet, Toast, Checkbox, Switch, Textarea, Label, Separator, ScrollArea, Avatar, Accordion, Command.
37. **No theme customizer** (doc `04-ADMIN_SYSTEM.md`): primary/secondary color, font, radius, density, logo, favicon — absent.

### G. Information architecture & navigation

38. **Two conflicting IA models.** Public chrome (`Header.tsx`) offers Overview / Directory / Content / Admin. But `/` renders `ProtoApp`, which has its own phase nav + state simulator floating bottom-left. A user on `/` sees two competing navigation systems.
39. **`Header` is never rendered on `/`.** `page.tsx` returns `<ProtoApp/>` directly; `Header`/`AdminHeader` only appear on `/directory`, `/content`, `/admin/database`. The member area has no consistent global header.
40. **Admin routing is fake.** `/admin`, `/admin/content`, `/admin/directory` all mount `ProtoApp initialPhase="admin"` with different `initialView`, but `ProtoApp`'s top bar and floating controls still show, and there's no URL persistence for which admin view is active.
41. **No breadcrumbs** in admin despite 3-level hierarchy; no scope indicator beyond a hardcoded badge.

### H. Forms & validation

42. **Inconsistent form approaches.** Real routes use React Hook Form + Zod. Proto screens use raw `useState` + manual checks. No shared form primitive.
43. **No dynamic field renderer.** `04-ADMIN_SYSTEM.md` Field Builder lists 20 field types; `05-MEMBER_AREA.md` requires a dynamic form renderer. `DesignSystem.tsx` has a `DynamicFieldWrapper` stub but no renderer consuming `FieldDef[]`. `useFields` is unused.
44. **No Tiptap rich-text editor.** Posts use a plain `<textarea>` ("Markdown Supported") with no rendering, preview, or sanitization.
45. **Slug/type_def_id exposed as raw UUIDs/text** in `content/page.tsx` — users paste a `type_def_id` UUID by hand. No type selector.

### I. Realtime

46. **Centrifugo configured but zero client integration.** `config.json` defines `chat` + `activity` namespaces; `docker-compose.yml` runs it. But there's no WebSocket client, no `centrifuge-js`, no `subscribe`, no presence hook in `apps/web`. Messaging "send" appends to local state; no typing indicators/read receipts despite being drawn.
47. **No live notification feed.** The bell icon shows a static badge; notifications are a hardcoded array.

### J. Authentication, security & tenancy UX

48. **No auth UI at all** — every screen assumes a logged-in superuser. No login redirect, no protected-route guard, no session refresh handling.
49. **Tenant switching is dev-only.** `TenantSwitcher` navigates to `*.localhost` subdomains on port 80; not a real multi-tenant selector. No site switcher.
50. **`AllowOrigins` open in dev** (`AllowOriginsFunc: return true`); no CSRF token handling on the client (mutations rely on `X-Tenant-Domain` header only).
51. **No impersonation/suspend UI** (Platform Admin per doc) — not present.

### K. i18n / localization

52. **No `next-intl`.** All strings are hardcoded English literals scattered through JSX. No message catalog, no locale switcher, no `useTranslations`.

### L. Performance & rendering strategy

53. **Everything is `'use client'`.** No server components, no SEO metadata beyond a static `title`/`description`. Stack says "Public SEO pages: Server Components + cached server queries."
54. **No code-splitting/lazy loading.** `PlatformApp` (1773 lines) + `AdminPanel` (2132 lines) + `CMSBuilder` load eagerly. No `next/dynamic`.
55. **No image optimization.** Raw `<img src="https://images.unsplash...">` — no `next/image`, no responsive `sizes`.
56. **No TanStack Virtual/Table.** `DatabaseBrowser` renders all records in a plain table; no virtualization — will break on large tables.

### M. Page builder

57. **No real drag-and-drop.** `CMSBuilder` shows a block canvas but there's no `dndkit` (only in docs). Blocks can't actually be dragged/reordered despite a `Move` icon and "Drag to reorder" title.
58. **No persistence.** Canvas state is `useState(INITIAL_CANVAS)`; "Save" is decorative. No `page_block` API calls (`usePages` unused).
59. **No shared page renderer** (admin editor + public site).
60. **Block registry is hardcoded** (`BLOCK_CATEGORIES`), not a "controlled block registry."

### N. Search

61. **Search is fake.** `PlatformApp`'s `SearchBar` filters a 5-item hardcoded `SUGGESTIONS` array client-side. No FTS, no `search_document`, no saved/recent searches persistence.
62. **No typeahead debouncing / API call.**

### O. Content & moderation

63. **No content moderation UI.** Site Admin Moderation (reports, flags, review queue) — absent.
64. **No comments/reactions as real data.** Drawn in feed but stored in local component state; no `entity_link` wiring.
65. **No report/save that persists.** "Report"/"Bookmark" buttons are no-ops or local state.

### P. Operations / observability UX

66. **No system health/admin "System" view** (health checks, queue status, cache management) — absent.
67. **No audit-log UI** despite `audit_log` table and doc specifying platform-level security events.
68. **No error tracking hookup** (Sentry-compatible) — no client `Sentry.init`.

### Q. Testing & quality

69. **Zero UI tests.** Stack mandates Vitest + RTL + Playwright + axe. `apps/web` has no test files, no test config. `turbo.json` has `lint`/`check-types` but no test task.
70. **No axe/accessibility harness** — the a11y gaps above would fail it.
71. **`any` used extensively** (`Btn({...}: any)`, `initialView?: any`) despite strict tsconfig; no `check-types` green guarantee.

### R. Polish / micro-UX

72. **Inconsistent button component.** Three different buttons: `@alumnicommons/ui` `Button` (cva), proto `Btn` (object map), raw `<button className=...>`.
73. **Ad-hoc colors** like `slate-750`/`slate-950` not in the token palette leak.
74. **No loading skeletons on flagship screens.** `Skeleton` + a nice skeleton in `RemoteScreenState` exist, but `PlatformApp`/`AdminPanel` render instantly from mock data.
75. **BOM characters** at the top of `PlatformApp.tsx`, `CMSBuilder.tsx`, `DesignSystem.tsx`, `RemoteScreenState.tsx`.

## Priority recommendations (top 12)

1. Add `loading.tsx`/`error.tsx`/`not-found.tsx`/`global-error.tsx` + a React `ErrorBoundary` + a global toast (sonner). *(C14–17 — partially done: root route boundaries added)*
2. Wire `PlatformApp` feeds/messaging/jobs to `@alumnicommons/api-client` + `RemoteDataContainer`; replace mock arrays. *(B10–13)*
3. Replace `ProtoApp`'s floating phase/state simulator with a real app shell; pick one IA (use `Header`/`AdminHeader` everywhere; URL-persist admin view). *(G38–41)*
4. Add auth UI (OTP/magic-link, sessions, route guards) — Phase 1 blocker. *(A5, J48)*
5. Consolidate to `@alumnicommons/ui` primitives; delete/merge `DesignSystem.tsx`; adopt semantic tokens; add `next/font`. *(F32–36 — partially done: F35 next/font landed & validated; F32/F33 deferred as high-churn/visual-QA)*
6. Add Radix Dialog/DropdownMenu/Select/Tooltip to `packages/ui`; use them for modals/menus; add focus traps + `aria-label`. *(D20–22, F36)*
7. Add mobile bottom nav for Member Area + admin drawer. *(E27–28)*
8. Implement the 3-level admin (Platform/Network/Site) with missing sections. *(A3–4)*
9. Add `dnd-kit` to `CMSBuilder` + persist via `usePages` + shared block renderer. *(M57–60)*
10. Integrate Centrifugo client (messaging presence, typing, live notifications). *(I46–47)*
11. Add Tiptap for post body + a real dynamic field renderer consuming `useFields`. *(H43–44)*
12. Add Vitest + RTL + Playwright + axe; fix BOMs. *(Q69–71, R75)*

---

## What was fixed in this pass

- Created `apps/web/src/app/loading.tsx` — route-level loading boundary using `@alumnicommons/ui` `LoadingState`, with `role="status"`/`aria-live`. *(C14)*
- Created `apps/web/src/app/error.tsx` — client route error boundary using `ErrorState` + `reset()`, logs to console. *(C14/C15)*
- Created `apps/web/src/app/not-found.tsx` — global 404 with a focusable, accessible return link. *(C18)*
- Created `apps/web/src/app/global-error.tsx` — dependency-free root-layout error boundary rendering its own `<html>/<body>`. *(C14/C15)*
- Verified the suspected `text-cente` typo does **not** exist (regex `text-cente[^r]` → 0 matches / 81 files); removed that false finding.
- Verified `lucide-react@^1.28.0` resolves correctly (`lucide-react@1.28.0` + `react@19.2.8`) and `check-types` passes; removed the false "non-existent version" finding.

---

## Summary

The codebase has a polished-looking but largely **non-functional visual prototype** on top of a small but real API + design-token foundation. The biggest UI/UX gaps are: (1) the flagship Member Area and Admin are mock-data with no persistence/realtime, (2) no auth/identity layer, (3) no route-level error/loading/404 handling or toasts (now partially closed), (4) shallow/inconsistent design-system and accessibility, (5) only 1 of 9 site types and a fraction of the admin sections are built. The `packages/ui` + `api-client` + Go API + Centrifugo infra are the right foundations — the work is mostly **wiring the prototype to the real backend and hardening the UX contracts (states, a11y, responsive, forms)**.

---

*Audit total: **75 confirmed gaps** across categories A–R. (Two earlier findings were re-verified as false and removed: a `text-cente` typo that doesn't exist, and a claim that `lucide-react@^1.28.0` is invalid — it resolves correctly to `lucide-react@1.28.0` and `check-types` passes.)*
