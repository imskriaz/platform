# UI rules

- Use semantic tokens and shared primitives, layered primitive → composed UI → feature view.
- Treat the project's own design system as the single presentation authority. Feature UI must not contain raw colors, fonts, font sizes, spacing, radii, shadows, or customer-specific visual exceptions. Map typed Site Design System values into semantic tokens once, then consume only those tokens and shared primitives.
- Keep customer-facing copy brief, familiar, and outcome-focused. Do not show implementation language such as token, schema, resolver, inheritance source, or internal Network/Site scope when a plain label communicates the task. Put useful advanced detail behind progressive disclosure.
- Prefer visible state and direct actions over explanatory paragraphs. Use one idea per label or sentence, remove repeated guidance, and show technical values only while the related field is being edited.
- In appearance settings, prefer `Site style`, `Using defaults`, `Custom`, `Use default`, `Find a setting`, and `All / Defaults / Custom`. Prefer plain category names such as `Logo & identity`, `Colors`, `Text`, `Spacing`, `Layout`, `Corners & borders`, `Buttons & fields`, `Cards & navigation`, and `Animation`.
- Lead with state and one action. Show only task, material-risk, or recovery information; infer safe values and disclose advanced detail progressively without hiding consequences.
- Keep layouts compact, responsive, accessible, localized, role/scope-aware, and free of accidental overflow. Use ≥44px touch targets and visible focus.
- Use modals for compact work and pages for complex work. Confirm material/irreversible actions; keep reversible success quiet and recoverable.
- Reuse admin shell/list primitives. Cover loading, active, empty, permission, conflict, error, success, and applicable degraded states.
- Accept only after desktop/mobile browser evidence confirms hierarchy, density, accessibility, shortest flow, and clean console/network behavior.
- Member area linkedin parity, admin area wordpress parity
