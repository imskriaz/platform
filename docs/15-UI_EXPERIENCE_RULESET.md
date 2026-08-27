# UI rules

- Use semantic tokens and shared primitives, layered primitive → composed UI → feature view.
- Treat the project's own design system as the single presentation authority. Feature UI must not contain raw colors, fonts, font sizes, spacing, radii, shadows, or customer-specific visual exceptions. Map typed Site Design System values into semantic tokens once, then consume only those tokens and shared primitives.
- Keep customer-facing copy brief, familiar, and outcome-focused. Do not show implementation language such as token, schema, resolver, inheritance source, or internal Network/Site scope when a plain label communicates the task. Put useful advanced detail behind progressive disclosure.
- Prefer visible state and direct actions over explanatory paragraphs. Use one idea per label or sentence, remove repeated guidance, and show technical values only while the related field is being edited.
- In appearance settings, prefer `Site style`, `Using defaults`, `Custom`, `Use default`, `Find a setting`, and `All / Defaults / Custom`. Prefer plain category names such as `Logo & identity`, `Colors`, `Text`, `Spacing`, `Layout`, `Corners & borders`, `Buttons & fields`, `Cards & navigation`, and `Animation`.
- For Customiser settings, use a WordPress-style collapsible stack: one clear row per section, a visible chevron and current-state indicator, and only the selected section expanded. Keep the preview visible beside the stack on desktop; use a single scrollable panel on smaller screens.
- The Customiser preview must support direct navigation to any supported Site URL through a compact URL field and explicit Open action. Treat the entered path as navigation state only; styling and content still come from the active Site configuration and existing route contracts.
- Preview elements must be selectable and editable in context. Show a clear selection outline and a small edit affordance, then route changes into the same typed Site settings or supported content editor used by the settings stack. Never create a preview-only styling authority or silently edit an unsupported route.
- Lead with state and one action. Show only task, material-risk, or recovery information; infer safe values and disclose advanced detail progressively without hiding consequences.
- Keep layouts compact, responsive, accessible, localized, role/scope-aware, and free of accidental overflow. Use ≥44px touch targets and visible focus.
- Use modals for compact work and pages for complex work. Confirm material/irreversible actions; keep reversible success quiet and recoverable.
- Reuse admin shell/list primitives. Cover loading, active, empty, permission, conflict, error, success, and applicable degraded states.
- Accept only after desktop/mobile browser evidence confirms hierarchy, density, accessibility, shortest flow, and clean console/network behavior.
- Member area linkedin parity, admin area wordpress parity

## Implementation and review loop

1. Start from the typed Site Design System and a shared Core UI primitive before adding feature markup.
2. Keep one primary action per view, expose the current state beside that action, and make recovery visible when a request fails.
3. Validate the affected route at desktop and mobile widths with Playwright CLI. Snapshot before using element references, then snapshot again after navigation or any substantial UI change.
4. Check keyboard focus, touch-target size, overflow, loading/empty/error/success states, console output, and failed network requests. Save temporary captures under `output/playwright/` and exclude them from commits.
5. Use Playwright CLI evidence for final rendered acceptance. Source review and automated interaction tests do not replace it, and another browser-control tool must not substitute for a blocked Playwright check.
