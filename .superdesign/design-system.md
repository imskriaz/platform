# Network Site design system and member sign-in

## Product context

Platform is a multi-Site alumni/community product. The `/login` experience authenticates existing members by a phone number or email address, using either a password or a one-time code according to server-reported capabilities. It must feel trustworthy, fast, calm, and specific to the current Site.

The immediate targets are the Community Theme member sign-in page and the existing Site Customiser. Together they have four jobs:

1. Let an unauthenticated member begin signing in without perceivable startup flicker.
2. Explain the few details needed to complete sign-in, without distracting from the form.
3. Let a Site owner manage a bounded, reusable visual system instead of isolated page styling.
4. Make the primary Site in each Network the source of defaults while every other Site can override individual values.

## Network and Site inheritance

- Each Network has exactly one primary Site. Its configured design-system values are that Network's defaults.
- Every non-primary Site begins with all values inherited from that Network's primary Site.
- A non-primary Site may override one field at a time. Unchanged fields continue to inherit and automatically follow later primary-Site updates.
- The editor must clearly distinguish `Using default` from `Custom` for every field, with a direct `Use default` reset.
- The primary Site editor identifies itself as `Network default` and does not show misleading inheritance controls.
- Preview and runtime pages always render the effective combination, not only the locally stored overrides.
- Inheritance never crosses Network boundaries.
- Components contain no customer-, Network-, Site-, domain-, or route-specific visual values. The current effective Site Design System is the sole runtime styling input.

## Plain-language product rule

- The project's own semantic design system and shared primitives are the only styling authority. Feature UI never hardcodes raw visual values or customer-specific presentation.
- Customer-facing screens describe the task and result, not the implementation. Do not expose terms such as token, schema, resolver, inheritance source, or internal scope names.
- Keep guidance short, use one idea per label or sentence, and prefer visible state plus a direct action over explanatory paragraphs.
- Show advanced or technical values only when they help complete the current edit. For example, reveal a hexadecimal color while that color is open, not in every collapsed row.
- In the editor, use plain labels: `Site style`, `Using defaults`, `Custom`, `Use default`, `Find a setting`, and `All / Defaults / Custom`.
- Use familiar categories: `Logo & identity`, `Colors`, `Text`, `Spacing`, `Layout`, `Corners & borders`, `Buttons & fields`, `Cards & navigation`, and `Animation`.
- The Customiser uses a WordPress-style collapsible stack: one row per section, a chevron and concise state indicator, and only the selected section expanded. The live preview stays visible beside the stack on desktop and becomes a single scrollable panel on smaller screens.
- The preview includes a compact URL field with an explicit `Open` action for any supported Site route. The URL changes preview navigation only; it never becomes a styling or content authority.
- Visible preview elements are selectable with a clear outline and small edit affordance. Contextual edits reuse the same typed Site settings or supported content editor as the stack; unsupported routes and preview-only values are not editable.

## Customer-controlled design tokens

The supported, typed controls are comprehensive but bounded. Every token is inherited and overridden independently:

- Brand assets: Site logo from the existing asset library, logo presentation size, and favicon/site icon. Keep one canonical asset authority for each role.
- Brand colors: primary, secondary, and accent.
- Semantic colors: page background, surface, subdued surface, primary text, secondary text, border, link, focus ring, success, warning, and danger. Enforce contrast and semantic differentiation.
- Typography: UI/body font, optional heading font from the supported catalog, base size, modular heading scale, body line height, heading weight, and restrained letter spacing.
- Spacing and density: global spacing scale/density, page gutter, section gap, component gap, and card padding.
- Layout: content width, wide content width, header height, navigation width, and responsive container behavior.
- Shape and borders: control radius, card/panel radius, border width, and divider strength.
- Elevation: none/subtle/standard shadow presets; never expose raw shadow CSS.
- Controls: control height, button size, icon size, input density, and focus-ring width. Primary/secondary/destructive semantics remain fixed even when appearance tokens change.
- Components: card treatment, navigation treatment, form-field treatment, and button treatment through supported presets rather than arbitrary per-component CSS.
- Motion: none/reduced/standard preset and bounded transition duration; operating-system reduced-motion preference always wins.

Do not expose arbitrary CSS, arbitrary font URLs, per-page exceptions, duplicate authorities, or options that can remove accessible focus/feedback states. Show automatic contrast checks for color combinations before Publish.

## Site Customiser information architecture

- Preserve the existing full-viewport Customiser: compact settings workspace on the left, responsive live Site preview on the right, top-level Publish and close controls.
- Keep `Site identity` for title, tagline, and logo. Treat that logo as the design system's brand logo authority; do not create a second logo picker.
- Make `Site style` a focused workspace with a compact collapsible section stack and one active inspector. Keep the live preview visible beside it on desktop; do not place every field in one long always-open form.
- The primary Site shows a concise `Network default` notice explaining that changes flow to Sites that still inherit the value.
- Other Sites show an inheritance summary and a source badge for each field. An explicit override control reveals editing; resetting immediately restores the displayed primary-Site value.
- Category navigation covers Summary, Logo & identity, Colors, Text, Spacing, Layout, Corners & borders, Buttons & fields, Cards & navigation, and Animation. Show concise custom-state indicators without opening every category.
- Provide setting search and source filters (`All`, `Defaults`, `Custom`) so a large system remains manageable.
- The active inspector uses compact setting rows: name and purpose, source badge, edit action, and reset. Reveal the exact value and detailed controls only for the selected row.
- Summary shows useful system health: custom-setting count, readability problems when present, unsaved changes, and reset-category action.
- Show color swatch plus validated hex input; select or bounded numeric/slider inputs for other tokens; include exact current values.
- Keep Publish as the single primary action. Preview changes are immediate but unsaved; discard restores the server state.
- Preview toolbar provides device, representative surface/page, light/dark context where supported, and effective-source summary without changing Site data.
- Include clear loading, validation, contrast warning, save error, success, inherited, overridden, mixed-source, and primary-default states.
- Use generic labels and generic example data only: `Current Site`, `Primary Site`, and `Network defaults`. No customer or deployment names appear in editor copy or production behavior.

## Information architecture

Desktop at 1024px and wider:

- Two-panel, full-viewport layout.
- Left panel: Site/product context and concise sign-in instructions.
- Right panel: Site identity header, sign-in form, validation, method switching, and verification dialog.
- The form remains the visual and keyboard priority.

Mobile and tablet below 1024px:

- One white full-height panel.
- Site identity and form appear first.
- Desktop instructions collapse into a short, low-emphasis inline hint or disclosure; they must not push the primary fields below the initial viewport on common phones.

## Authentication flow requirements

- Direct `/login` visits render the usable sign-in form immediately; do not show an intermediate “Opening your destination” screen in the normal unauthenticated path.
- Browser handoff, exchange, and authorization transitions may use a quiet progress state only when navigation is genuinely pending.
- Authentication-method discovery must not replace the whole form with a second loading screen. Render stable field geometry and disable or progressively resolve unavailable methods.
- Phone and email values, per-identity method choices, and passwords remain preserved while switching.
- Server availability determines whether password and/or one-time-code actions are offered.
- Phone validation uses the existing international phone input and E.164 value.
- Verification remains a focused accessible dialog with six-digit input, expiry, resend, alternate method, errors, and busy serialization.
- Complete busy, unavailable, invalid input, rate limit, offline, expired, permission, and success/navigation states.

## Instructional content

Desktop left panel should use plain, action-oriented copy:

- Eyebrow: “Member access”
- Heading: “Sign in to your community”
- Short explanation: use the phone number or email address connected to the member account.
- Three concise steps:
  1. Choose phone or email.
  2. Enter the account detail.
  3. Use a password or the one-time code sent to that contact.
- Reassurance: account access is for members of the named Site; contact the Site administrator when the saved contact is no longer available.

Keep the copy scannable. Do not repeat “sign in” in the form heading, button, and surrounding helper text unnecessarily.

## Visual foundations and preview values

- Typeface: use the effective supported Site UI font; DM Mono remains reserved for technical/code values.
- Primary brand color: use the current effective value for the Site.
- Secondary brand color: use the current effective value; hover may be derived by safely darkening the same token.
- Existing teal `#0d9488` remains a semantic repository preview color only where the effective design-system mapping calls for it; it is not an additional customer brand authority.
- Warm supporting emphasis uses the effective secondary color and is limited to an eyebrow, marker, instruction numeral, or primary action.
- Surface: `#ffffff`; page background `#f8fafc`; secondary surface `#f1f5f9`.
- Text: `#0f172a`, secondary `#475569`, muted `#94a3b8`.
- Borders: `#e2e8f0`; strong `#cbd5e1`.
- Error: red 700 text with red 50 background and red 200 border.
- Warning: amber 950 text with amber 50 background and amber 200 border.
- Avoid gradients, glass effects, decorative illustrations, oversized shadows, and invented brand marks.

## Typography

- Instruction eyebrow: 12px, 700, uppercase, tracked.
- Left-panel heading: responsive 36–44px, 700–800, tight line height.
- Left-panel body: 16px, 400, 24–27px line height.
- Site name: 16–18px, 600–700.
- Form labels/helper text: 13–14px.
- Inputs/actions: 15–16px.
- Error and status copy: 14px.

## Spacing and composition

- Use an 8px base rhythm.
- Form groups: 16px vertical separation; related label/input: 6–8px.
- Form container max width: approximately 440–480px.
- Desktop panels must remain balanced at short laptop heights; avoid excessive top/bottom empty space.
- Inputs and primary buttons: at least 48px high in the redesigned form.
- All interactive touch targets: at least 44px.
- Use 8–10px radii for form controls, 12–16px for contained panels/dialogs.
- Shadows remain subtle and only clarify elevation; borders and contrast do most of the work.

## Component behavior

- Identity selector: a clearly grouped two-option segmented control with selected state indicated by background, text, and border—not color alone.
- Fields: visible labels above fields; icons may support recognition but must not replace labels.
- Phone country control: visually integrated with the field, keyboard reachable, and at least 44px wide.
- Password visibility: icon button with accessible name and visible focus.
- Primary action: full width, high contrast, enabled only when required values are present.
- Method switch: secondary text action placed near the primary action without competing with it.
- Errors: adjacent to the relevant field or action; never rely on toast-only feedback.
- Verification dialog: single clear primary action and contained secondary alternatives.

## Accessibility and responsive rules

- Meet WCAG AA contrast for text and controls.
- Maintain visible focus rings on every interactive element.
- Preserve semantic labels, `aria-invalid`, `aria-describedby`, `aria-live`, and busy states.
- No horizontal overflow at 320px.
- The active form action and first field should remain discoverable without excess scrolling at 375×667.
- Respect reduced-motion preferences; do not animate the whole layout on first paint.
- Server and hydrated client markup must be deterministic to prevent layout flashes.

## Design constraints

Use ONLY the effective Site design-system values and semantic repository tokens defined here. When the configured Site logo is present, render that exact asset; never substitute initials or an invented mark. Preserve Community Theme identity and authentication capabilities. Do not introduce Network-specific production branches, new authentication methods, marketing claims, account registration, or password-recovery flows that are not supported by existing contracts.
