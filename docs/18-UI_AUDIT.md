# UI audit and design QA

This document records the cross-screen review for the shared Site and administration experience. The semantic Site Design System remains the only styling authority; feature screens consume its variables and shared primitives.

## Acceptance rules

- Keep one clear primary action per surface, with loading, empty, permission, conflict, error, and success states.
- Use the compact spacing scale and 44px minimum touch targets. Keep page gutters, card padding, and control heights consistent with the active Site Design System.
- Preserve readable hierarchy: title, supporting context, primary action, then secondary actions. Avoid repeated implementation language in customer-facing copy.
- Verify desktop and narrow mobile layouts for overflow, focus visibility, keyboard order, touch targets, and console/request failures.
- Verify `system`, `light`, and `dark` appearance modes. The global control and Customiser setting must update the same browser preference, while Site colors continue to come from the typed design system.
- Capture temporary browser evidence only under `output/playwright/`; browser rendering is the acceptance authority.

## Reviewed surfaces

The production build generated all 59 application routes, including public, member, Customiser, content, form, Network, Platform, language, theme, plugin, role, user, media, comment, and settings templates. Playwright rendered every static route plus representative role, user, and Page editor records at the authenticated Platform Site. Empty Page revision history now returns a valid zero-item response after fixing the shared pagination fallback that previously turned an empty result into `503 admin_unavailable`.

The seven configured tenant hosts were exercised through the same headed Chrome context: ASA, ATEB, and TECNAA public roots and login pages, plus all three authenticated member roots, notification inboxes, and admin entry points. Public `/admin` URLs correctly resolve to the shared not-found state. Member and public surfaces preserve their Site identity while reusing the same semantic primitives. The development fixture now activates English and Bangla at every seeded Network, so all seven Sites expose the same usable locale-backed content and taxonomy flows.

Screenshots and interaction checks covered public home, sign-in, authenticated member home, notifications, admin dashboard/list surfaces, Page editor, and Customiser. The home feature card retains the configured primary background and readable light text. Notification, admin, and Customiser surfaces consume semantic surface, text, border, focus, and accent variables so light, dark, and system modes remain legible and consistent.

Warm production navigations were consistently sub-second to roughly 1.6 seconds including a settled-state wait; the Page editor was the slowest representative route at about 1.6 seconds after the revision fix. Development hard navigations that compile a new route remain materially slower and are not used as production performance evidence. No route in the accepted matrix retained horizontal overflow, a console error, a non-2xx application response, or a stuck loading state.

## Appearance implementation

- `AppearanceModeProvider` is mounted globally in the application providers.
- `System` resolves through `prefers-color-scheme` and responds to OS changes.
- The fixed global control and the Customiser’s Appearance → Color mode panel share one context and local browser preference.
- Dark-mode mappings are semantic and inherit the active Site Design System values; feature UI does not introduce customer-specific raw colors.

## Follow-up inventory

No additional primary navigation or content-management feature was invented during this audit. Sites with no active language now show a concise prerequisite state and do not issue invalid taxonomy requests. Empty data remains an intentional state (for example, an empty Forms or Posts list), not a missing screen. The supported route matrix does not include standalone public `/directory` or `/content` pages; those capabilities remain intentionally represented by the authenticated member and Site content flows.
