# UI audit scope

[UI rules](15-UI_EXPERIENCE_RULESET.md) own layout and accessibility;
[admin acceptance](31-ADMIN_UI_ACCEPTANCE.md) owns Site addresses. This guide
defines cross-screen review coverage. Historical route counts, timings and
screenshots are in Git; they do not establish current full-product acceptance.

## Review matrix

- Public home/login, authenticated member home/notifications, admin lists/detail,
  Page editor, Customiser and all affected dialogs/tabs across configured Sites.
- Loading, empty, missing-language prerequisite, permission, conflict, error and
  success states; stable Site identity and no invalid prerequisite requests.
- Four required viewports, keyboard/focus, 44px targets, compact alignment,
  overflow, console/requests and save/reload through the owning contracts.
- `system`, `light` and `dark`: `AppearanceModeProvider` supplies one browser
  preference to the global control and Customiser. System follows OS changes;
  semantic colors inherit the active Site Design System.

Public `/admin` resolves to not-found. Standalone public `/directory` and
`/content` routes are outside the supported matrix; member and Site content
flows own those capabilities. Empty Forms/Posts lists are valid states.

Use the [engineering workflow](28-ENGINEERING_RULES.md#ui-and-design) for live
development, frozen-source acceptance and ignored Playwright evidence/auth cleanup.
Track current review work and unverified journeys only in `pending_log.md`.
