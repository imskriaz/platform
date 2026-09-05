# RUAA Platform — Design Rules (design.md)

Single source of truth for every design decision in this prototype. These rules were
agreed iteratively; new screens MUST comply. When a rule conflicts with a one-off
exception, fix the exception — not the rule.

---

## 1. Space & layering — the prime directive

**Goal: the user's screen and menus shrink; focus and levelling rise.**

| Rule | Meaning |
|------|---------|
| **Layer, don't scroll** | Anything secondary lives in a layer: popover, dropdown, menu, sheet, drawer, modal, disclosure — never as extra page real estate. |
| **Dock, don't float** | Persistent panels (chat rail) take LAYOUT space — docked to an edge with the page shifting (`md:pr-[400px]`), never overlaying content. Only transient overlays (call pill, toasts) may float. Quick access = a header button + docked panel, not a floating dock. |
| **2 rows → 1 row** | If two stacked rows can be one wrapped row, they must be. Toolbars = picker + filters (left, scrollable) + icon actions + ONE primary action (right, never scrolled away). |
| **One primary action per surface** | Everything else is an icon-only secondary (tooltip + `aria-label`) or hides behind a "Filters"/"More" popover. |
| **Stages** | Multi-step flows progress in stages inside one layer (e.g. cart sheet: lines → pay → confirmation; group create: details → photo → publish). |
| **Disclosures** | Repeated rail/list content collapses to a count row + rotating chevron (Media, Files, Pinned, Saved in chat rails; invitations in Contacts; section groups in mobile menu). |
| **Accordions for many settings** | Any surface with many settings renders as accordion rows — one section open at a time, deep links (`?sec=…`) open the right row. Settings, the /me profile builder and every future settings-heavy panel follow this. Never a long scroll of separate cards. |
| **Nested categories** | Menus with many items show categories nested (group headers), not a flat wall. |
| **Overflow → "More"** | When a list overflows its space, the last items fold behind a "More" picker/disclosure that expands in place. The desktop section picker shows 8 primary tabs then "More in this section"; mobile groups show 6 rows then "More (N)". |
| **Zero-count tabs** | A tab with nothing in it never renders. Tabs render only when their list has items (company Jobs/Courses/Showcase/Reviews/Ledger; group Discussions/Members/Events; event Agenda/Attendees/Fundraising; /me Applications/Saved/Payments). Structural tabs (Overview, Activity) stay. |
| **Depth ladder** | page → popover/menu (sub-100ms) → sheet/drawer (side layer) → modal (focus layer) → full lightbox (immersive). Pick the lowest rung that fits the job. |
| **URL is state** | Tab/filter/sort choices live in query params (`?tab=…&q=…`) so layers are deep-linkable and the back button works. |

**Interaction contract (global, no exceptions):**
- Every overlay closes on **outside click** (`useClickAway`, capture phase) AND **Escape**.
- Overlays close on route change.
- Clicking inside a panel never closes it.

---

## 2. Information architecture — one concern, one page

Top nav is exactly three destinations + utilities:

```
Home · Network · Association · (Messaging | Create | Search | Avatar menu)
```

**Network section** (12 picker tabs, grouped): People `/directory` · Contacts · Groups
(*Connect*) | Jobs · Courses · **Games & Quizzes** · Events · Fundraising · Blood bank
(*Grow / Meet & give*) | Companies · Articles · CV bank (*Showcase*).

**Association section** (8 picker tabs, grouped): Governance · Documents (*Run the
association*) | Points & awards · AI Assistant (*Your standing*) | Webmail · Shop ·
Mentorship · Support (*Member services*).

**Separation of concerns (never mix these):**
- **Settings is its own page** (`/settings`, 7 sections) — preferences are a separate
  concern from the /me profile workspace. `/me?tab=settings` redirects there.
- **Fundraising is split from events** (`/fundraising`) — campaigns, targets, donor
  walls and the fundraiser toolkit live there; event cards keep a one-line pointer only.
  Deep link `/events/{id}?tab=fundraising` opens a campaign's detail tab directly.
- **Games are split from points** — `/games` is the standalone "Games & Quizzes"
  arcade (professional-development skill play: real chess vs a computer, quizzes,
  duels with PC opponents at 3 strengths, solo practice, member-submitted ideas);
  `/rewards` is the CENTRAL points economy (Overview/Ledger/Redeem) with an "Earn
  points everywhere" grid linking to every earning activity. Points are the basis of
  all activities, so the points hub links to all of them (and they all link back).
- **Games & Quizzes belongs to Network** — skill development sits with jobs and
  courses, not with association services. Ranked duels are level-gated (Bronze+).

**Same concern = one page** (legacy URLs redirect, they never render twice):

| Merged away | Now lives at |
|-------------|--------------|
| `/network` hub | `/directory` (People) — invitations moved into Contacts |
| `/association` hub | `/governance` — the picker IS the association map |
| `/saved` | `/me?tab=saved` |
| `/membership-card` | `/me?tab=id` |
| `/cart` | `/shop?cart=1` — cart is a sheet over the shop, not a page |

**Personal model:** `/me` is the single account workspace — section-free (no subheader),
7 tabs: Profile · Membership · Payments · Applications · Saved · ID card · Activity
(visitors folded in). Settings lives at `/settings` (separate concern, its own page,
section deep links `?sec=…`). Chat, profiles and `/me` never inherit
a section subheader (exact-prefix matching in `sectionFor`, so `/messaging` can't fall
into the `/me` bucket).

**Data lives in ONE place — everything else links to it.** Never copy a concern into
a second screen; render a link/tab that jumps to the canonical page (deep-linked tab
where one exists):
- Courses live on `/courses`; company profiles get a **Courses tab** (a link — courses
  taught by alumni at that company). Course detail links back to the instructor's
  company.
- Fundraising lives on `/fundraising`; event detail keeps only the campaign tab link.
- Resumes live on `/me?tab=resume`; the CV bank shows a "Profile resume" pill and
  links to the builder (data = the member profile itself, not a second document).
- Points live on `/rewards`; every earning surface shows its points effect and links
  back to the ledger.
- HR compliance flags live in the store; the HR desk and member profiles render them.

**Placement rules:**
- Blood bank + CV bank belong to **Network** (their URL is `/network/*`).
- Fundraising belongs to **Network** (community causes), split from Events.
- Groups are **website groups**; every group has a linked chat room (seeded or lazily
  created via `openGroupChat`) with cross-links and unread badges both directions.
- Nav "active" detection uses **longest-prefix matching** — a naive `startsWith("/network")`
  makes every child page claim the People tab.

**Nav badges — every nav item surfaces its OWN unseen activity (live from the store):**
- **Home** = all new unseen activities (unread notices + unread messages).
- **Network** = network-child news (job/publish/reply/mention notices + pending
  invitations for me).
- **Association** = association-child news (governance/payment/rewards/membership
  notices + unread webmail).
- Badges appear on desktop nav items, mobile hamburger group rows and the mobile
  bottom nav — counts update live as items are read.

**Feature gating — every feature is LEVELLED.** `src/proto/access.tsx` is the single
gatekeeper: gates combine member level (New → Bronze → Silver → Gold → Platinum),
member type (Life/Annual/Organization/Youth/HR), membership status, persona and
custom predicates (founder, HR rep). Surfaces ask `useAccess().can(key)` and render
`<FeatureLock>` with the exact unblock path — locked tabs show a lock chip with the
reason, never a broken page. Examples: ranked duels Bronze+; premium resume templates
Silver+; teaching Gold+; job posting needs an active employer membership; the HR desk
is HR-rep-only; founder tools (showcase) need a founder/company link.

**Menu hygiene — nested groups, one concern per group.** The avatar menu renders:
1. account header (avatar, headline, points pill),
2. **quick links** (Notifications, Open chat rail, Topics, AI assistant) with live badges,
3. **My workspace** group (My account, Saved, Membership card, Payments, Settings,
   Points & awards, Games & Quizzes, Help),
4. **Preferences** disclosure (appearance, language, profile frame),
5. **Demo personas** disclosure (prototype tooling, tucked away),
6. Sign out.

The mobile hamburger renders sections as **expandable groups** (Home + Network +
Association with badge counts + personal rows incl. Settings), never 18 flat rows.
Footer is a single row of pill links.

---

## 3. Rows, actions & icons

- **One search, one place:** the MAIN header search is the only search box. It is
  **contextual** — the placeholder, result ordering (section kinds first) and a scope
  chip ("In: Network") follow the current section. Subheaders NEVER carry their own
  search input (width bugs + duplication); section filtering happens through this one
  search + the /search results page.
- **Same row when it looks better:** Join · Group chat · share/send sit in ONE wrapping
  row on group detail; contact rows keep Message/Connect/QR/remove inline.
- **Icon-only secondary actions** in headers/subheaders (8×8 grid button + tooltip +
  badge slot). Label text is reserved for the primary action.
- **Flows get icons where they clarify:** paperclip = attach photo, gift = cart,
  sliders = filters, chevron = disclosure, rocket = entrepreneurship, hand-coins =
  fundraising.
- Composer/header rows merge search + filters + tabs + bell into one wrapped row.
- **Object settings gear:** every tabbed entity (company, group, event, course, job)
  carries a settings gear in its header — owners and admins edit details, pause/
  archive, and re-publish from the FRONTEND page via `ObjectSettingsGear` + the
  entity edit modal. No detour into the admin console for everyday edits.
- Icon-only buttons MUST have `aria-label` and a tooltip (title attr alone is not enough).

---

## 4. Photos & uploads — support everywhere

- Avatars accept uploaded `avatarUrl` (member + contact + chat participants).
- Chat composer paperclip → real file input → `readImageFile` (5 MB guard) → image
  message renders inline → opens **PhotoLightbox** (enlarge, caption, meta, download).
- Group creation takes an optional group photo (cards + detail header render it).
- Group Media grids open the same lightbox.
- Upload zones: `UploadDropzone` (compact variant for modals). Every upload shows a
  toast on success and a size-guard message on failure.
- Seeded content uses deterministic SVG `photoUrl(seed)` placeholders — never broken images.

---

## 5. Visual system — semantic tokens only

No raw hex in components. Everything derives from `--st-*` tokens (see
`/design-system` screen and the Customiser):

- **Roles:** page, surface, surface-2, text, text-2, muted, border, border-strong,
  accent, accent-strong, accent-subtle, success/warning/danger (+subtle).
- **Shape:** `--st-radius-ctl` (controls) / `--st-radius-card`; soft shadows
  `--st-shadow-md`; hairline borders `1px --st-border`.
- **Type:** DM Sans (UI), DM Mono (numbers, IDs, tabular figures via
  `font-mono-technical`), Noto Sans Bengali fallback. Scale: 10.5/11/11.5/12/12.5/13/
  13.5/14.5/15/17/20 — never invent sizes.
- **Type roles:** uppercase micro-labels for card headers (`text-[11.5px] font-bold
  tracking-wide`), bold names, `--st-text-2` for meta, `--st-muted` for timestamps.
- **Density:** controls h-9 (subheader) / h-10 (header) / h-11 (touch); card padding
  `--st-card-pad`; section gap `--st-section-gap`.
- **Motion:** `t-anim` on every stateful element (160 ms); `anim-pop` for entering
  layers; `[data-motion=reduced]` kills it all.
- **Width contract:** header and page content share one max width
  (`--st-wide-w` for wide screens, `--st-content-w` otherwise) — edges align exactly.
- **Tables:** min-width + `overflow-x-auto` wrapper, hairline rows, uppercase column heads.

---

## 6. Dark / light — system default

- Appearance modes: **light / dark / system**; **system is the default** — the app
  follows the OS `prefers-color-scheme` and live-updates when the OS changes.
- An explicit choice persists in `localStorage("ruaa-appearance")`.
- `<html data-appearance>` carries the resolved mode; `[data-appearance="dark"]`
  re-maps every token — components never branch on theme.
- `color-scheme: light/dark` is set on `:root`/dark so native scrollbars and form
  controls match.
- **No flash:** inline boot script in `layout.tsx` resolves + applies the mode before
  first paint; the provider re-applies idempotently after hydration.
- Both modes must pass AA contrast for body text and muted text.

---

## 7. Mobile (≤ md)

- Bottom nav = 5 slots: Home · Network · Association · Chat (unread badge) · Me (avatar)
  — Home/Network/Association carry the same live unseen counts as desktop.
- Hamburger menu uses **grouped disclosures** (section rows expand their picker tabs,
  each row with its unseen count).
- Fixed elements (bottom nav) get clearance: main container `pb-24`; footer gets a
  56 px spacer.
- The chat rail opens as a **full-height sheet** on mobile (scrim tap or Esc closes);
  the bottom-nav Chat button opens the full /messaging page.
- **Zero horizontal overflow at 390 px** — grids declare `grid-cols-1` base, cards
  `min-w-0` + truncate, flex rows wrap instead of `nowrap`, popovers cap at
  `min(392, vw−16)`.
- Sheets/modals become bottom-friendly (right sheet on desktop, full-width feel on mobile).
- Subheader filter row scrolls horizontally (`no-scrollbar`) — the primary action stays pinned.

---

## 8. Accessibility & quality gates

- Skip link to `#main`; landmarks (`header/main/footer/nav` + `aria-label`).
- Focus: visible 3 px accent `:focus-visible` ring everywhere; overlays trap Escape.
- Icon-only controls: `aria-label` + tooltip. Menus: `role=menu`, `aria-haspopup`,
  `aria-expanded` on disclosures. Tabs: real `role=tablist/tab` + `aria-selected`.
- Status/empty/loading states are mandatory: EmptyState with ONE clear CTA,
  LoadingView skeletons, ErrorView retry.
- Zero dead CTAs: every button navigates, opens a real layer, or fires a real action —
  no `href="#"`, no "coming soon" placeholders in shipped screens.
- Toast on every mutation (success/info/danger) — feedback is never silent.
- Route sweeps must stay 0 page errors / 0 console errors / 0 overflow at 390 px.

---

## 9. Copy & language

- English is the base; Bangla via `setLocale` with graceful fallback (untranslated
  strings show English).
- UI copy: sentence case, specific, verifiable. Numbers in DM Mono. Money via
  `money()` (৳, BDT).
- **Plain language, not engineering language.** Members never see internal codes:
  point ledger rows read "Played a game or quiz", not `game.played`; "refresh your
  details", not "sync via API"; "uses points", not "points-metered". The label sweep
  lives in `ledgerReason()`.
- **Public site teasers stay hungry:** each member feature gets ONE safe sentence on
  the public site plus 2–3 locked "members also get" bullets — concrete enough to
  entice, generic enough to leak nothing (no member data, no private internals).
- Empty states explain the *why* and show the way out ("Accept a connection or scan a
  membership card QR — contacts sync here automatically").

---

## 10. Component map (where the rules live)

| Need | Use |
|------|-----|
| Popover/menu | `Menu` + `MenuItem` (portal, click-away, Escape) |
| Side layer | `Sheet` (cart, drawers) |
| Docked panel | `FloatingChat` — right rail, takes layout space (`md:pr-[400px]` on the shell), full-sheet on mobile |
| Focus layer | `Modal` / `ConfirmDialog` |
| Immersive | `PhotoLightbox` |
| Tabs L1 | `Tabs` (underline, page sections) |
| Tabs L2 | `SegTabs` (segmented, in-page sub-sections) |
| Filters row | `SubheaderRow` + `SubFilterSelect/More` (no search — the header search is contextual) |
| Contextual search | `GlobalSearch` (placeholder + kind ordering + scope chip follow `sectionFor`) |
| Disclosure | `RailDisclosure` / custom chevron row (menu groups, rail sections) |
| Accordion | `Accordion` (settings sections, profile builder, any settings-heavy panel) |
| Feature gate | `useAccess` + `FeatureGate`/`FeatureLock`/`LockChip` (access.tsx) |
| Object settings | `ObjectSettingsGear` + `EntityEditModal` (per-entity field defs) |
| Grouped picker | `PickerGrid` (categories + "More" overflow; mega menu + subheader) |
| Resume | `ResumeTab` + `downloadResume` (profile-built, 3 templates) |
| Icon action | `SubIconAction` (tooltip + badge) |
| Click-away | `useClickAway` |
| File → data URL | `readImageFile` + `UploadDropzone` |

**Domain patterns:**
- **Fundraising page** = stat band + toolkit card (target/donor/share/export tools) +
  campaign cards with progress/target/donor telemetry + donor wall + "My giving" (txn
  receipts). Donations deep-link `/events/{id}?tab=fundraising`.
- **Company showcase** = Showcase tab (product cards: name, tagline, stage pill, price,
  Enquire → founder chat) + "Add product" modal (`addCompanyProduct`, awards points) +
  API connector (`syncCompany` refreshes registry data). "For entrepreneurs" tools row
  on the companies page (browse showcases / refresh via API / list your company).
- **Points hub** = `/rewards` overview with the "Earn points everywhere" link grid —
  every earning activity links in, points link back out to all of them.
- **HR desk** = `/jobs?tab=hr` (gated to HR reps): my roles + inline applicant
  pipeline (stage advance) + compliance notes that deduct points and stay on the
  member record. A sixth demo persona ("hr" → Bilal Haque, HR manager) exercises it.
- **Resume builder** = `/me?tab=resume`: profile data renders as a CV in 3 templates,
  print-to-PDF download, and an opt-in "share in CV bank" toggle (template = default).
  The CV bank links here instead of asking for uploads first.

**Definition of done for a new screen:** fits the layering/docking rules, one-row
toolbars, token-only styling, both themes pass, 390 px clean, a11y labels, empty/loading
states, URL-driven tabs, zero-count tabs hidden, gates declared in access.tsx when the
feature is level-gated, an object settings gear when the entity is tabbed, data linked
(not copied) from its canonical page, and it merges into an existing page if its
concern already exists — or splits out cleanly (own URL) when it's a genuinely
separate concern.
