# UI rules

Durable user direction belongs here and in the repository rules in the same change. Keep task history and prompt transcripts out of design policy. Detailed verification procedure belongs in [engineering rules](28-ENGINEERING_RULES.md#ui-and-design).

## Design authority and composition

- A polished, modern, professional appearance is a required acceptance gate for every delivered UI. Functional correctness alone cannot pass a visually unfinished surface. Review real rendered screens for coherent hierarchy, balanced density, aligned geometry, consistent corners, typography and complete interaction states; repair visible inconsistencies before claiming completion.
- Use the typed Site Design System, semantic tokens and shared primitives: primitive → composed UI → feature view. Map configuration into semantic roles once. Features and Themes must not hardcode colors, fonts, sizes, spacing, radii, shadows, structural widths or customer-specific exceptions.
- Trial Radix Themes in the Form Builder using its default component sizing and tokens, without custom control skins or a second component layer. Keep Tailwind only for layout and interaction positioning; app-wide adoption remains a separate decision after rendered review. Builder editing controls float relative to their field and appear on hover/focus, remaining available on touch; the canvas is the default authoring preview.
- Resolve variable visual and interaction behavior through one bounded typed configuration with a standard default. Light, dark and system modes consume the same authority; equivalent elements keep visual and behavioral parity across routes, roles, states and breakpoints. Differences require a named reusable variant.
- Use the configured wide canvas to align header, navigation, main/member columns, preview and footer. Navigation width drives rails, brand, menus and structural columns; derived semantic widths drive forms and overlays. Fill available workspace width with shared responsive padding. Reserve line-length caps for prose and focused forms; adapt before content crowds or overflows.
- Compact density is the default for every UI: show more useful information with fewer rows and less unused space. Place related labels, values, controls and actions in one aligned row when they fit cleanly; do not use two rows where one works. Wrap only for readability, long translations or narrow containers, using available component width rather than viewport assumptions.
- Reduce repeated container padding, excessive gaps, nested card chrome, redundant headings and helper text before shrinking content. Align rows and columns, use a restrained type hierarchy and one clear primary action. Preserve readable type, deliberate grouping, ≥44px touch targets, keyboard access and visible focus; equivalent screens keep action placement consistent.
- Keep corner treatment consistent across the entire UI. The existing Site radius tokens own controls, cards and overlays outside the Radix Themes builder trial; the trial uses the library's default corner and height roles. Equivalent surfaces use the same role/token in every route, state and Theme; do not add local radius utilities/inline values. Nested or joined surfaces follow shared clipping/border treatment, with focus and selected states preserving that geometry.
- Prefer contextual stages, accessible disclosures, panels, popovers, drawers or overlays over another permanent row. Keep current state, reading order and recovery visible. Use modals for compact work and pages for complex work; confirm material or irreversible actions and keep reversible success quiet and recoverable.
- Reuse admin shell/list and other semantic compositions. Extend the existing primitive before adding another; feature pages supply content, state and authorized actions rather than copying markup, CSS or behavior.
- Keep layouts responsive, localized and role/scope-aware, with loading, active, empty, permission, validation, conflict, error, success and applicable degraded states. Member workflows follow LinkedIn parity; administration follows WordPress parity.

## Copy, settings and navigation

- Lead with state and one primary action. Use brief familiar labels and outcome-focused copy; show only task, consequence or recovery information. Infer safe values and disclose advanced details progressively. Remove redundant guidance, duplicate actions, decorative labels and explanations of obvious controls.
- Keep implementation terms such as schema, resolver, token and internal scope out of customer copy. Show technical values only when useful to the current edit. Add requirements, consequences and empty-state/recovery guidance where the next safe action would otherwise be unclear; keep all new copy in the translation authority.
- Group related settings in aligned sections. Enable switches reveal dependent controls; disabling a configured feature retains validated settings and stops its effect. Keep master switches independent of individual rule/mapping selections. Missing dependencies need a repair action.
- Durable objects open on stable detail URLs. Tabs and meaningful section selections update and restore from the URL, supporting reload, history, sharing and direct entry.
- Keep profile, membership status/card, governance record and settings in the canonical Me workspace. Use a responsive sidebar for numerous peer sections and top tabs for a small number of task modes.

## Customiser and visual builder

- Prefer plain labels: `Site style`, `Using defaults`, `Custom`, `Use default`, `Find a setting`, and `All / Defaults / Custom`. Categories include `Logo & identity`, `Colors`, `Text`, `Spacing`, `Layout`, `Corners & borders`, `Buttons & fields`, `Cards & navigation`, and `Animation`.
- Use a WordPress-style collapsible settings stack: one row per section with a chevron and state indicator, only the selected section expanded. Keep preview beside it on desktop and use a single scrollable panel on narrow screens.
- Preview navigation accepts any supported Site URL through a compact path field and explicit Open action. The path is navigation state; active Site configuration and route contracts still own content and styling.
- Preview selection shows an outline and small edit affordance and opens the same typed Site setting or supported content editor as the stack. Unsupported routes cannot be silently edited.
- An Elementor-like builder is a view of existing contracts. Selection, drag/resize, responsive overrides and template composition update only validated Site Design System settings, Theme templates/parts/slots or registered block trees. Content edits open the canonical Post/Page/block editor. Arbitrary inline CSS, HTML, scripts and preview-only published state are invalid outputs.

## Implementation and review loop

Design the complete experience before implementing: inventory affected shared consumers, choose the existing framework/compositions, and settle density, alignment, responsive layout, action hierarchy and all applicable states together. Review long translations and real populated content, tabs and dialogs as a whole rather than polishing isolated happy-path screens. Reuse one shared rule for equivalent layouts and finish the implementation audit before tests. Prevent avoidable rework through this review; observed defects still require repair and renewed acceptance.

Every editable control must validate through its owning API/service, save, survive reload and produce its advertised effect. Local component state is sufficient only for an explicitly requested prototype. Enforce authorization and protection in the service as well as the UI.

Trace reproducible defects to the shared design authority, primitive, composition, state contract or data flow and fix the shared cause. Repeat the failing route/role/state/breakpoint and equivalent parity checks. Record evidence and user impact for unresolved external blockers or genuinely missing features; an all-admin audit requires an inventory and coverage for every route/state.

After moving content into a tab, dialog or panel, reassess column spans, alignment, long values and whitespace in that surface. Inspect newly opened tabs/dialogs, save/reload, focus, touch targets, overflow, loading/error/recovery and public/preview parity. Update assertions for changed requirements without relaxing shared guards.

Treat resource efficiency as UI correctness: measure cold/warm navigation, bound requests and polling, avoid duplicate fetches/subscriptions, lazy-load heavy workspaces and release temporary resources. A route matrix that makes the page or monolith unresponsive requires a shared fix before acceptance.

Follow the [Playwright acceptance contract](28-ENGINEERING_RULES.md#ui-and-design): committed configuration, one reused authenticated context, before/after snapshots, all four viewports, keyboard/accessibility, overflow, console and requests. Source assertions do not establish rendered acceptance. Keep temporary evidence/auth under ignored `output/playwright/` and remove auth afterward.
