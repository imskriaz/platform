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

Playwright screenshots and interaction checks covered the public home, sign-in, authenticated member home, and notifications inbox at desktop and mobile sizes. The home feature card was corrected to retain the configured primary background and readable light text. Notification surfaces now consume semantic surface, text, border, and accent variables so they remain legible in dark mode.

The route inventory includes public, member, Customiser, content, form, Network, Platform, language, theme, plugin, role, user, media, comment, and settings templates under `web/src/app`. A complete route sweep is currently blocked by the development runtime: the active Post Types workstream has an unresolved `./PostTypesWorkspace` module import, and tenant resolution intermittently returns 503 for localhost. No route is marked accepted from static inspection alone; rerun the full Playwright sweep after that workstream restores a healthy runtime.

## Appearance implementation

- `AppearanceModeProvider` is mounted globally in the application providers.
- `System` resolves through `prefers-color-scheme` and responds to OS changes.
- The fixed global control and the Customiser’s Appearance → Color mode panel share one context and local browser preference.
- Dark-mode mappings are semantic and inherit the active Site Design System values; feature UI does not introduce customer-specific raw colors.

## Follow-up inventory

No additional primary navigation or content-management feature was invented during this audit. The only blocking follow-up is to rerun rendered acceptance for every reachable route once the runtime/module and tenant-resolution failures are cleared; record any route-specific missing state in this file before release.
