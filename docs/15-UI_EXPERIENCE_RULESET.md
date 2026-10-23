# UI rules

Durable user direction that materially changes future UI or UX work belongs in this ruleset and the repository rules as part of the same complete change. Keep one-off audit details and literal prompt transcripts in the task record rather than turning them into permanent design policy.

- Use semantic tokens and shared primitives, layered primitive → composed UI → feature view.
- Group related settings in compact aligned sections. Enable switches reveal only
  their dependent controls; disabling a configured feature retains its validated
  settings and stops its effect. Keep master switches independent of individual
  rule/mapping selections. Show missing dependencies with a repair action.
- Fill the available content canvas at each breakpoint with consistent responsive padding from the shared layout primitive. Do not waste space with arbitrary centered width caps on lists, tables, dashboards, editors, or workspaces; reserve line-length constraints for named readability cases such as prose and focused forms, and adapt the composition before it overflows or crowds at narrower widths.
- The typed Site Design System is the single geometry authority for every Theme surface. The configured wide canvas must align the header, navigation rows, main/member columns, preview, and footer; the configured navigation width drives rails, brand, menus, and structural columns; derived semantic widths drive forms and overlays. Fixed pixel/rem structural widths in Themes or screens are defects and must be corrected in the shared contract or primitive.
- Treat the project's own design system as the single presentation authority. Feature UI must not contain raw colors, fonts, font sizes, spacing, radii, shadows, or customer-specific visual exceptions. Map typed Site Design System values into semantic tokens once, then consume only those tokens and shared primitives.
- No variable visual or interaction behavior may be hardcoded in a screen, Theme, stylesheet, API, migration, or fixture. The owning typed design/configuration authority defines one bounded value and one standard default when input is missing; every surface consumes that same resolved value, preserving parity without case-by-case exceptions.
- Keep customer-facing copy brief, familiar, and outcome-focused. Do not show implementation language such as token, schema, resolver, inheritance source, or internal Network/Site scope when a plain label communicates the task. Put useful advanced detail behind progressive disclosure.
- Prefer visible state and direct actions over explanatory paragraphs. Use one idea per label or sentence, remove repeated guidance, and show technical values only while the related field is being edited.
- In appearance settings, prefer `Site style`, `Using defaults`, `Custom`, `Use default`, `Find a setting`, and `All / Defaults / Custom`. Prefer plain category names such as `Logo & identity`, `Colors`, `Text`, `Spacing`, `Layout`, `Corners & borders`, `Buttons & fields`, `Cards & navigation`, and `Animation`.
- For Customiser settings, use a WordPress-style collapsible stack: one clear row per section, a visible chevron and current-state indicator, and only the selected section expanded. Keep the preview visible beside the stack on desktop; use a single scrollable panel on smaller screens.
- The Customiser preview must support direct navigation to any supported Site URL through a compact URL field and explicit Open action. Treat the entered path as navigation state only; styling and content still come from the active Site configuration and existing route contracts.
- Preview elements must be selectable and editable in context. Show a clear selection outline and a small edit affordance, then route changes into the same typed Site settings or supported content editor used by the settings stack. Never create a preview-only styling authority or silently edit an unsupported route.
- Treat an Elementor-like visual builder as another view of the existing contracts, not another storage system. Selection, drag/resize, responsive overrides, template composition, and live preview may update only validated Site Design System settings, Theme templates/parts/slots, or registered block structures. Content changes hand off to the canonical Post/Page/block editor; arbitrary inline CSS, HTML, scripts, and preview-only published state are not valid outputs.
- Lead with state and one action. Show only task, material-risk, or recovery information; infer safe values and disclose advanced detail progressively without hiding consequences.
- Durable objects always open on stable detail URLs. Tabs and meaningful section choices update the URL, restore from it, and support refresh, browser history, sharing, and direct entry without losing the selected context.
- Keep related personal features in the canonical Me workspace, including profile, membership status/card, governance record, and settings. Use a compact responsive sidebar for numerous peer sections and reserve the top tab row for a small number of task-level modes.
- Keep layouts compact, responsive, accessible, localized, role/scope-aware, and free of accidental overflow. Use ≥44px touch targets and visible focus.
- Apply compact composition to every UI layout: remove unnecessary rows, repeated labels and unused spacing before adding more chrome. Group related controls in the existing toolbar or an accessible disclosure; review row count, alignment and whitespace until the result has clear hierarchy and balanced density at every required viewport. Preserve readable type, 44px touch targets and keyboard access.
- Compact means efficient, not crowded. Judge density, readability, professional composition, placement, and proportion together: keep readable type and line length, adequate control and touch-target size, clear grouping, balanced whitespace, deliberate navigation-to-content and content-to-action ratios, and stable alignment. Use correct, concise labels and put guidance beside the choice it explains. Equivalent screens must place primary, secondary, and destructive actions in the same semantic locations. Render every supported viewport to catch both sparse wide canvases and cramped narrow toolbars.
- Use smart staged or layered composition when content and secondary actions can remain in the user's current context; do not add another permanent horizontal row merely to expose them. Prefer an existing accessible disclosure, panel, popover, drawer, or overlay primitive chosen for the task's complexity and consequence. The compact treatment must keep the current stage and state visible, preserve hierarchy and reading order, remain keyboard and screen-reader operable, retain adequate touch targets, and adapt without crowding or overflow at every supported viewport.
- Use modals for compact work and pages for complex work. Confirm material/irreversible actions; keep reversible success quiet and recoverable.
- Reuse admin shell/list primitives. Cover loading, active, empty, permission, conflict, error, success, and applicable degraded states.
- Accept only after desktop/mobile browser evidence confirms hierarchy, density, accessibility, shortest flow, and clean console/network behavior.
- Member area linkedin parity, admin area wordpress parity

## Implementation and review loop

Every editable control must reach its owning API/storage contract, survive save
and reload, and produce the advertised behavior. Do not ship an enabled selector
whose value exists only in component state unless a prototype was explicitly
requested. Authorization and protection rules must be enforced by the owning
service as well as reflected in the UI.

After moving content into a tab, dialog, or panel, reassess its layout in that
surface: inherited column spans must not leave accidental empty columns, labels
and controls must align, and long values must remain usable. Verify each affected
surface with the required Playwright viewports and save/reload interactions.
Keep regression assertions meaningful; update them for changed requirements,
never relax a shared guard merely to permit a shortcut. New copy must remain in
the translation authority. An all-admin audit requires a route/state inventory
and evidence for its coverage; report uninspected routes as open work.

Appearance fixes belong in the shared semantic resolver or reusable primitive, never in route-, screen-, tenant-, Site-, Network-, user-, customer-, or component-specific exceptions. Light, dark, and system modes must derive from the same customer-configurable Site Design System values. A feature may consume semantic roles, but it may not create a second palette or bypass the Customiser authority.

Reuse semantic CSS, shared UI primitives, and accessible HTML compositions wherever the same visual or interaction contract recurs. Pages should supply content, state, and authorized actions to shared cards, lists, forms, navigation, dialogs, notices, and layout compositions instead of copying their markup or presentation classes.

Extend an existing abstraction before adding a new one. Keep one reusable implementation for each visual or interaction contract and expose deliberate inputs for variants; do not fork or repeat its CSS, semantic HTML, state handling, or behavior in feature code.

The same semantic element must keep visual and behavioral parity across routes, roles, UI states, breakpoints, and light, dark, or system appearance. Equivalent buttons, links, fields, cards, tables, tabs, notices, dialogs, navigation items, and status treatments must come from the same shared primitive and semantic roles. Permit differences only through a named reusable variant with a documented purpose; treat unintentional page-specific drift as a design defect.

Review every label, instruction, status, and action as a normal working user. Remove redundant instructions, duplicate actions, implementation commentary, decorative labels, and explanations of obvious controls. Add short labels, consequences, requirements, empty-state guidance, or recovery text only when the next safe action would otherwise be unclear. Keep advanced detail available on demand instead of permanently increasing screen density.

Do not stop at identifying a reproducible UI or flow defect. Trace it to the shared design authority, primitive, composition, state contract, or data-flow cause; fix it generically; then repeat the failing route, role, state, breakpoint, and equivalent parity checks. Record a genuinely missing feature or external ownership blocker with evidence and user impact only when it cannot be safely completed in the current scope.

Treat resource efficiency as UI correctness. Measure cold and warm navigation, bound request and polling lifetimes, avoid duplicate fetches and subscriptions, lazy-load heavy workspaces, release temporary resources, and stay within the declared runtime envelope. If a supported route matrix makes the page or monolith unresponsive, trace and fix the shared cause before calling the audit complete.

For authenticated Playwright audits, sign in once and reuse the same browser context across member and administration routes. If restart recovery is needed, keep storage state only under the ignored `output/playwright/.auth/` directory, load it into the test browser, and delete it with the temporary evidence. Never commit, publish, log, or paste session cookies or storage-state contents.

1. Start from the typed Site Design System and a shared Core UI primitive before adding feature markup.
2. Keep one primary action per view, expose the current state beside that action, and make recovery visible when a request fails.
3. Validate the affected route at desktop and mobile widths with Playwright CLI. Snapshot before using element references, then snapshot again after navigation or any substantial UI change.
4. Start with the repository `.playwright/cli.config.json`, which opens headed Chrome with an OS-maximize request and a repeatable 1920×1080 full-HD layout viewport. Then resize explicitly and check 1440×900 standard desktop, 1024×768 compact/tablet, and 390×844 mobile too; a single maximized screenshot is not responsive acceptance.
5. Check cross-route component parity, keyboard focus, touch-target size, horizontal and nested overflow, loading/empty/error/success states, console output, failed network requests, and warm repeat-load performance. Save temporary captures under `output/playwright/` and exclude them from commits.
6. Use Playwright CLI evidence for final rendered acceptance. Source review and automated interaction tests do not replace it, and another browser-control tool must not substitute for a blocked Playwright check.
