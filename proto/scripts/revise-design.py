#!/usr/bin/env python3
"""Revise design.md with the new interaction rules from this iteration."""
p = "/home/z/my-project/design.md"
s = open(p).read()

# --- section 1 additions: accordion + overflow rules ---
s = s.replace(
    "| **Disclosures** | Repeated rail/list content collapses to a count row + rotating chevron (Media, Files, Pinned, Saved in chat rails; invitations in Contacts; section groups in mobile menu). |",
    """| **Disclosures** | Repeated rail/list content collapses to a count row + rotating chevron (Media, Files, Pinned, Saved in chat rails; invitations in Contacts; section groups in mobile menu). |
| **Accordions for many settings** | Any surface with many settings renders as accordion rows — one section open at a time, deep links (`?sec=…`) open the right row. Settings, the /me profile builder and every future settings-heavy panel follow this. Never a long scroll of separate cards. |
| **Nested categories** | Menus with many items show categories nested (group headers), not a flat wall. |
| **Overflow \u2192 "More"** | When a list overflows its space, the last items fold behind a "More" picker/disclosure that expands in place. The desktop section picker shows 8 primary tabs then "More in this section"; mobile groups show 6 rows then "More (N)". |
| **Zero-count tabs** | A tab with nothing in it never renders. Tabs render only when their list has items (company Jobs/Courses/Showcase/Reviews/Ledger; group Discussions/Members/Events; event Agenda/Attendees/Fundraising; /me Applications/Saved/Payments). Structural tabs (Overview, Activity) stay. |""")

# --- section 2: games placement + cross-link rules ---
s = s.replace(
    """**Network section** (11 picker tabs): People `/directory` \u00b7 Contacts \u00b7 Jobs \u00b7 Courses \u00b7
Groups \u00b7 Events \u00b7 Fundraising \u00b7 Companies \u00b7 Articles \u00b7 CV bank \u00b7 Blood bank.

**Association section** (9 picker tabs): Governance \u00b7 Points & awards \u00b7 Games arcade \u00b7
AI Assistant \u00b7 Webmail \u00b7 Documents \u00b7 Shop \u00b7 Mentorship \u00b7 Support.""",
    """**Network section** (12 picker tabs, grouped): People `/directory` \u00b7 Contacts \u00b7 Groups
(*Connect*) | Jobs \u00b7 Courses \u00b7 **Games & Quizzes** \u00b7 Events \u00b7 Fundraising \u00b7 Blood bank
(*Grow / Meet & give*) | Companies \u00b7 Articles \u00b7 CV bank (*Showcase*).

**Association section** (8 picker tabs, grouped): Governance \u00b7 Documents (*Run the
association*) | Points & awards \u00b7 AI Assistant (*Your standing*) | Webmail \u00b7 Shop \u00b7
Mentorship \u00b7 Support (*Member services*).""")

s = s.replace(
    """- **Games are split from points** \u2014 `/games` is the standalone arcade; `/rewards` is
  the CENTRAL points economy (Overview/Ledger/Redeem) with an "Earn points everywhere"
  grid linking to every earning activity. Points are the basis of all activities, so
  the points hub links to all of them (and they all link back).""",
    """- **Games are split from points** \u2014 `/games` is the standalone "Games & Quizzes"
  arcade (professional-development skill play: real chess vs a computer, quizzes,
  duels with PC opponents at 3 strengths, solo practice, member-submitted ideas);
  `/rewards` is the CENTRAL points economy (Overview/Ledger/Redeem) with an "Earn
  points everywhere" grid linking to every earning activity. Points are the basis of
  all activities, so the points hub links to all of them (and they all link back).
- **Games & Quizzes belongs to Network** \u2014 skill development sits with jobs and
  courses, not with association services. Ranked duels are level-gated (Bronze+).""")

# --- new section: data one place + cross-links ---
s = s.replace(
    "**Placement rules:**",
    """**Data lives in ONE place \u2014 everything else links to it.** Never copy a concern into
a second screen; render a link/tab that jumps to the canonical page (deep-linked tab
where one exists):
- Courses live on `/courses`; company profiles get a **Courses tab** (a link \u2014 courses
  taught by alumni at that company). Course detail links back to the instructor's
  company.
- Fundraising lives on `/fundraising`; event detail keeps only the campaign tab link.
- Resumes live on `/me?tab=resume`; the CV bank shows a "Profile resume" pill and
  links to the builder (data = the member profile itself, not a second document).
- Points live on `/rewards`; every earning surface shows its points effect and links
  back to the ledger.
- HR compliance flags live in the store; the HR desk and member profiles render them.

**Placement rules:**""")

# --- gating section ---
s = s.replace(
    "**Menu hygiene \u2014 nested groups, one concern per group.**",
    """**Feature gating \u2014 every feature is LEVELLED.** `src/proto/access.tsx` is the single
gatekeeper: gates combine member level (New \u2192 Bronze \u2192 Silver \u2192 Gold \u2192 Platinum),
member type (Life/Annual/Organization/Youth/HR), membership status, persona and
custom predicates (founder, HR rep). Surfaces ask `useAccess().can(key)` and render
`<FeatureLock>` with the exact unblock path \u2014 locked tabs show a lock chip with the
reason, never a broken page. Examples: ranked duels Bronze+; premium resume templates
Silver+; teaching Gold+; job posting needs an active employer membership; the HR desk
is HR-rep-only; founder tools (showcase) need a founder/company link.

**Menu hygiene \u2014 nested groups, one concern per group.**""")

# --- menu hygiene: games label ---
s = s.replace(
    """3. **My workspace** group (My account, Saved, Membership card, Payments, Settings,
   Points & awards, Games arcade, Help),""",
    """3. **My workspace** group (My account, Saved, Membership card, Payments, Settings,
   Points & awards, Games & Quizzes, Help),""")

# --- section 3: object settings gear ---
s = s.replace(
    "- Composer/header rows merge search + filters + tabs + bell into one wrapped row.",
    """- Composer/header rows merge search + filters + tabs + bell into one wrapped row.
- **Object settings gear:** every tabbed entity (company, group, event, course, job)
  carries a settings gear in its header \u2014 owners and admins edit details, pause/
  archive, and re-publish from the FRONTEND page via `ObjectSettingsGear` + the
  entity edit modal. No detour into the admin console for everyday edits.""")

# --- section 9 copy rules ---
s = s.replace(
    """- UI copy: sentence case, specific, verifiable. Numbers in DM Mono. Money via
  `money()` (\u09f3, BDT).""",
    """- UI copy: sentence case, specific, verifiable. Numbers in DM Mono. Money via
  `money()` (\u09f3, BDT).
- **Plain language, not engineering language.** Members never see internal codes:
  point ledger rows read "Played a game or quiz", not `game.played`; "refresh your
  details", not "sync via API"; "uses points", not "points-metered". The label sweep
  lives in `ledgerReason()`.
- **Public site teasers stay hungry:** each member feature gets ONE safe sentence on
  the public site plus 2\u20133 locked "members also get" bullets \u2014 concrete enough to
  entice, generic enough to leak nothing (no member data, no private internals).""")

# --- component map additions ---
s = s.replace(
    "| Disclosure | `RailDisclosure` / custom chevron row (menu groups, rail sections) |",
    """| Disclosure | `RailDisclosure` / custom chevron row (menu groups, rail sections) |
| Accordion | `Accordion` (settings sections, profile builder, any settings-heavy panel) |
| Feature gate | `useAccess` + `FeatureGate`/`FeatureLock`/`LockChip` (access.tsx) |
| Object settings | `ObjectSettingsGear` + `EntityEditModal` (per-entity field defs) |
| Grouped picker | `PickerGrid` (categories + "More" overflow; mega menu + subheader) |
| Resume | `ResumeTab` + `downloadResume` (profile-built, 3 templates) |""")

# --- domain patterns additions ---
s = s.replace(
    """- **Points hub** = `/rewards` overview with the "Earn points everywhere" link grid \u2014
  every earning activity links in, points link back out to all of them.""",
    """- **Points hub** = `/rewards` overview with the "Earn points everywhere" link grid \u2014
  every earning activity links in, points link back out to all of them.
- **HR desk** = `/jobs?tab=hr` (gated to HR reps): my roles + inline applicant
  pipeline (stage advance) + compliance notes that deduct points and stay on the
  member record. A sixth demo persona ("hr" \u2192 Bilal Haque, HR manager) exercises it.
- **Resume builder** = `/me?tab=resume`: profile data renders as a CV in 3 templates,
  print-to-PDF download, and an opt-in "share in CV bank" toggle (template = default).
  The CV bank links here instead of asking for uploads first.""")

s = s.replace(
    """**Definition of done for a new screen:** fits the layering/docking rules, one-row
toolbars, token-only styling, both themes pass, 390 px clean, a11y labels, empty/loading
states, URL-driven tabs, and it merges into an existing page if its concern already
exists \u2014 or splits out cleanly (own URL) when it's a genuinely separate concern.""",
    """**Definition of done for a new screen:** fits the layering/docking rules, one-row
toolbars, token-only styling, both themes pass, 390 px clean, a11y labels, empty/loading
states, URL-driven tabs, zero-count tabs hidden, gates declared in access.tsx when the
feature is level-gated, an object settings gear when the entity is tabbed, data linked
(not copied) from its canonical page, and it merges into an existing page if its
concern already exists \u2014 or splits out cleanly (own URL) when it's a genuinely
separate concern.""")

open(p, "w").write(s)
print("design.md revised:", len(s), "chars")
