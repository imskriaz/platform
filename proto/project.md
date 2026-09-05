# RUAA Platform — Project Record (project.md)

This file is the orientation pack for anyone joining the project. It records WHAT we
are building, WHY the app looks and behaves the way it does, and WHERE everything
lives. The rulebook itself is `design.md`; the build history is `worklog.md`.

---

## 1. What this is

A **multi-tenant alumni-association platform prototype** ("Riverside University Alumni
Association" — RUAA — inside the "Riverside" network). One codebase serves three
audiences at once:

| Audience | Experience | Entry |
|----------|-----------|-------|
| Visitors | Public marketing website + privacy-gated preview of the member app | `#/www`, `#/` |
| Members | A LinkedIn-style community app: directory, feed, jobs, courses, games, points, governance, services | `#/` after sign-in |
| Admins | Site / Network / Platform admin consoles (posts, members, finance, moderation, plugins…) | `#/admin`, `#/admin/network`, `#/admin/platform` |

It is a **front-end prototype**: all state is React state seeded from realistic data
(`src/proto/data.ts`) — no backend, no auth, no persistence between reloads. Every
interaction is real at the UI level (forms validate, mutations update the store,
toasts confirm, modals manage entities), which is exactly what makes it a design
and flow prototype rather than a static mock.

**Preview:** the production build serves on port 3000
(`https://preview-chat-e9ddd5a5-8c03-49ae-9ed8-28230dd41f0a.space-z.ai`).

---

## 2. Product principles (the "why")

1. **Fewer, focused screens.** One concern = one page; everything else is a layer
   (popover → sheet → modal) or a link to the canonical page. We continuously MERGE
   pages that share a concern and split only genuinely separate concerns.
2. **The user's time is the metric.** Menus shrink (nested groups, "More" overflow),
   settings collapse (accordions), empty tabs disappear, counts surface what's new.
3. **Everything earns.** Points are the central economy: every activity (post, event,
   donation, game, course, referral, blood donation) awards points; points spend
   (shop, courses, AI) and gate features.
4. **Trust through transparency.** Governance is a first-class module (minutes,
   elections, gazettes); compliance flags affect points and are visible to the
   people who need them; privacy is explicit (masked documents, consent-based
   contact requests, masked private sites).
5. **Levelled access.** Features gate on level / member type / membership status /
   persona (see `access.tsx`) — locked surfaces explain exactly how to unlock.
6. **Plain language.** Members are alumni, not engineers: no internal codes, no API
   jargon; the public site teases features without leaking member data.

---

## 3. Architecture

- **Next.js (App Router) + React 19 + TypeScript + Tailwind v4**, single-page feel
  via **hash routing** (`#/…`) — one page component tree, no server round-trips.
- **State:** a single Context store (`store.tsx`, `useApp()`) holds ALL app state:
  route, persona, appearance, locale, and every entity list (members, jobs,
  companies, groups, events, courses, games, applications, compliance flags…).
  Mutations are `patch*`/`add*` callbacks that update lists immutably; admin edits
  and member actions share the same functions, so edits propagate everywhere live.
- **Rendering shell:** `SiteShell` (member chrome: header, nav, subheader, footer)
  and `AdminShell` (dark admin chrome). Screens compose inside them.
- **Routing table:** `router.tsx` maps regex patterns → screen components, with
  scope guards (visitor login gate, admin scope walls) and 301-style redirects for
  merged pages (`/network → /directory`, `/cart → /shop?cart=1`, …).
- **Design system:** semantic CSS variables (`--st-*`) defined in `globals.css`,
  consumed by the UI kit (`ui.tsx`). No raw hex in components; both themes derive
  from the same tokens. `/design-system` documents them; the Customiser edits them.
- **Gating:** `access.tsx` — level ladder, member types, `useAccess().can(key)`,
  `FeatureLock`/`LockChip` UI.

### File map (`src/proto/`)

| Area | Files |
|------|-------|
| Foundation | `types.ts` (domain model), `data.ts` (seed data), `store.tsx` (state + mutations), `i18n.ts` (en/bn), `globals.css` (tokens) |
| Chrome | `site-shell.tsx` (header/nav/subheader/menus), `admin-shell.tsx`, `router.tsx`, `gate.tsx` (site privacy) |
| UI kit | `ui.tsx` (buttons, modals, sheets, accordions, tables…), `table.tsx` (DataTable), `map.tsx`, `visuals.tsx` (charts), `toaster.tsx` |
| Cross-cutting | `access.tsx` (gating), `search.ts` (global search), `create-flows.tsx` (create modals), `entity-edit.tsx` + `object-settings.tsx` (manage-in-modal), `resume.tsx` (profile-built CV), `chat.tsx` / `chat-panels.tsx` (docked chat rail), `social.ts` (connection graph) |
| Member screens | `screens-public.tsx` (directory, member profile, home), `screens-public2.tsx` (jobs, events, shop, /me workspace, notifications), `screens-hub.tsx` (groups, blood bank, CV bank), `screens-companies.tsx`, `screens-courses.tsx`, `screens-games.tsx`, `screens-rewards.tsx`, `screens-fundraising.tsx`, `screens-governance.tsx`, `screens-detail.tsx` (event/group/committee detail), `screens-articles.tsx`, `screens-connections.tsx` (contacts, card share), `screens-hr.tsx` (HR desk), `screens-messaging.tsx`, `screens-webmail.tsx`, `screens-support.tsx`, `screens-assistant.tsx`, `screens-settings.tsx`, `screens-saved.tsx`, `screens-onboarding.tsx` |
| Admin screens | `screens-admin.tsx`, `screens-ops.tsx`, `screens-network.tsx`, `screens-governance-admin.tsx`, `screens-finance.tsx`, `screens-moderation.tsx`, `screens-modules-admin.tsx` (courses/games/ads/payments), `screens-platform.tsx`, `screens-forms.tsx` (form builder) |
| Public website | `screens-website.tsx` (home, about, join, engage…), `screens-insights.tsx` |
| Demo tooling | `design-system.tsx`, `screens-customiser.tsx`, `screens-auth.tsx` |

---

## 4. Information architecture (current state)

**Member nav** = Home · Network · Association (+ Messaging / Create / Search / Avatar menu).

**Network** (12 grouped tabs): Connect (People, Contacts, Groups) · Grow (Jobs,
Courses, Games & Quizzes) · Meet & give (Events, Fundraising, Blood bank) ·
Showcase (Companies, Articles, CV bank).

**Association** (8 grouped tabs): Run the association (Governance, Documents) ·
Your standing (Points & awards, AI Assistant) · Member services (Webmail, Shop,
Mentorship, Support).

**Personal model:** `/me` = the account workspace (Profile · Resume · Membership ·
Payments · Applications · Saved · ID card · Activity — zero-count tabs hidden);
`/settings` = separate preferences concern (accordions). `/jobs?tab=hr` = the HR
desk for employer reps.

**Admin:** site scope (content, forms, events, points, games, ads, payments…),
network scope (people, sites, roles, member types, finance, governance…), platform
scope (networks, subscriptions, tasks, database…).

**Demo personas** (avatar menu → Demo personas): visitor, member (Sofia Jensen),
HR rep (Bilal Haque), site admin, network admin, platform admin — the `hr` persona
exercises the HR desk and compliance flows end-to-end.

---

## 5. Key flows worth knowing

- **Points economy:** actions award points (`awardPoints` / inline hooks) → member
  level updates (New→Bronze→Silver→Gold→Platinum) → levels gate features
  (access.tsx) → `/rewards` shows balance, plain-language ledger, redemption.
- **HR loop:** HR rep posts a role → members easy-apply (profile resume) → HR desk
  advances stages → compliance notes deduct points and stay on the member record
  (visible to HR + admins; members see their own).
- **Resume:** profile data (experiences, skills, education) renders as a CV in 3
  templates → print-to-PDF download → opt-in share to the CV bank (default template).
- **Games & Quizzes:** pick a game → solo / vs computer (3 strengths) / find-an-alum
  (falls back to the computer) → real chess engine or score duel → points land with
  daily caps → leaderboard; members submit ideas (games admin reviews).
- **Object management:** tabbed entities carry a settings gear → EntityEditModal
  patches the store → every screen that renders the entity updates live. Admins can
  do everything members can, from the same frontend pages, plus the admin console.

---

## 6. Quality gates (every change)

- `tsc --noEmit` clean; `eslint` clean on touched files (known pre-existing
  advisories in `screens-games.tsx` engines).
- Production build green; route sweep (all member routes, 0 page errors, 0 console
  errors, 0 horizontal overflow at 390 px).
- Both themes pass AA contrast; a11y labels on icon-only controls; empty/loading
  states on every list.
- New rules land in `design.md`; work sessions append to `worklog.md`.

---

## 7. Known gaps / next steps (honest list)

- `#/messaging` full-page view is still rougher than the docked chat rail.
- Form builder and profile builder are compact and functional, not final polish.
- Some admin surfaces (roles editor, member types matrix, memberships/plans) are
  read-mostly demos — the highest-traffic admin flows (people, content, jobs,
  events, courses, games, moderation queues, payments) are end-to-end.
- No real backend: persistence, auth and file uploads are simulated.
- Bangla translations cover the chrome, not every screen.
