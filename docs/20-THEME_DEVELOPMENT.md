# Theme development standard

A Theme owns presentation only. Core remains authoritative for routing, authorization, tenancy, persistence, validation, lifecycle, localization, and data contracts. A Theme replaces declared slots through typed components; it must never fork Core business logic.

## Package and manifest

`manifest.json` is the authority and must contain the shared identity fields (`key`, `name`, `summary`, public `author`, and semver `version`) plus `slotApiVersion`, `styleEntry: "style.css"`, `themeConfigEntry: "theme.json"`, and `templatesDirectory: "templates"`. `author` and `version` provide WordPress `Author`/`Version` header parity. Runtime activation requires `style.css`, `theme.json`, and the complete standard template set: index, single, page, archive, category, tag, author, search, singular, and not-found. Optional `parts/`, `patterns/`, and `styles/` remain data assets.
Marketplace updates use the same stable/beta channel, monotonic semver, signed central Marketplace attestation, and exact artifact verification rules as Plugins. A Theme update is staged, validated, and activated by the durable reconciliation task; no candidate replaces active presentation data in place, and long-lived API runtimes swap only to the complete committed registry snapshot.

Use lowercase kebab-case keys and semver. Dependencies are exact and validated before activation. Themes are Site presentation: activation is Site-scoped even when a manifest advertises the shared scope shape. The safe fallback is Core's compiled `twentytwentyfive` Theme; unknown or incompatible keys must resolve to it without losing the user's content or permissions.

## Typed slots

Implement `SiteThemeDefinition` and its `Root`, `Header`, `Footer`, `Home`, `Page`, `Collection`, `Card`, `Pagination`, and `Auth` components. Preserve the prop contracts, semantic landmarks, focus order, and loading/empty/error states. `slotApiVersion` must equal the supported `SITE_THEME_SLOT_API_VERSION`.

Use the shared `FormThemeAdapter` and `BlockThemeDefinition`; register block renderers with a stable `core.<type>` key. Unknown blocks must remain safely renderable or visibly recoverable. A Theme may style or compose a block, but may not bypass field validation, capability checks, or post persistence.

Core selects the standard templates. `index`, `page`, `single`, `singular`, `archive`, and `not-found` cover ordinary content; category, tag, author, and search archive routes select their matching templates from the effective Site archive bases and the typed public-post response. A Theme receives only the selected template and rendered slot. It must not interpret path segments, construct a search query, resolve a term/member, or choose a different content authority.

Declare `menuLocations` and `widgetAreas` as stable IDs. Core composes navigation from Core and Plugin contributions; preserve `href`, `aria-current`, parent/child relationships, and Site URL resolution. Do not hardcode Plugin routes or hide a destination based on tenant/user identity.

## Extension regions

The shared registry exposes these reusable regions: `platform_body_open`, `platform_footer`, `header.before`, `header.after`, `content.before`, `content.after`, `footer.before`, `footer.after`, `dynamic_sidebar_before`, `dynamic_sidebar_after`, `admin.before`, `admin.navigation.before`, `admin.navigation.after`, `admin.content.before`, `admin.content.after`, and `admin.footer`.

Themes may also declare typed layout areas for the Customiser and live preview. The reference areas are `header.primary`, optional `header.secondary`, `sidebar.primary`, `member.right`, `public.footer`, and four responsive `footer.column.1`–`footer.column.4` slots. Core passes these areas as named React nodes; Themes decide their composition while keeping the area IDs stable. Fluid layout changes use bounded, typed responsive settings from the Site Design System. They never create a second content or markup authority.

Render `ThemeRegion` and `ThemeWidgetArea` through the registry so Plugin contributions receive `ThemeExtensionContext` (`surface`, optional admin `area`, Site identity, path, and safe `siteHref`). Error boundaries isolate a broken contribution. Never call a Plugin's private component or repository directly.

## Design system and accessibility

All appearance comes from the typed Site Design System and semantic CSS variables. Do not introduce raw customer colors, fonts, spacing, radii, or shadows in feature components. Light, dark, and system modes use the same resolver. Reuse Core UI primitives and keep equivalent controls visually and behaviorally identical across routes and breakpoints.

Theme geometry and behavior follow the same authority rule: a Theme must consume resolved typed settings and their standard defaults, never inventing structural widths, spacing, or tenant-specific fallbacks in JSX/CSS or data assets. Missing settings resolve once in Core before a Theme renders.

Every interactive element needs an accessible name, keyboard operation, visible focus, correct heading/landmark structure, and a sufficiently large touch target. Preserve readable line length and balanced density at wide desktop, compact tablet, and mobile sizes. Keep customer-facing copy brief and outcome-focused; hide implementation detail behind progressive disclosure.

## Visual Theme Builder

An Elementor-like visual builder may sit above the Customiser, Core template engine, block editor, and typed Theme slots. It is not a separate Theme format or content store. Element selection, drag/resize, responsive editing, template/part composition, and live preview must resolve to one of these canonical outputs:

- typed Site Design System values and named responsive overrides;
- validated Blade-like layouts, partials, sections, and explicit slots;
- registered Theme parts, patterns, or block-tree operations; or
- typed slot/component configuration already published by Core.

The builder must reject arbitrary executable markup, event attributes, scripts, unbounded inline CSS, unknown blocks, unsupported routes, and edits that bypass revisions or capabilities. User content remains owned by its Page/Post/block authority and is edited through that authority's normal localized, revision-safe workflow. Preview changes remain isolated drafts until validation and publication complete, and exported Theme artifacts must be deterministic, portable, reviewable, and usable without the visual editor.

## Localization and content

Theme labels, menu locations, widget/pattern text, notices, accessibility text, and editable presentation values are catalog-addressable. User-editable content uses the shared language switch → marked primary fallback → locale override → reset workflow. Missing translations are read-only fallbacks until saved; never silently copy values across locales.

## HTTP/data boundary

Themes consume typed data supplied by Core and generated `@platform/api-client` clients. They do not define parallel API routes, database tables, session state, or authorization logic. If a presentation feature needs data, propose a Core contract and update OpenAPI, migrations, generated clients, and tests together.

## Verification

Run:

```text
pnpm --filter <theme> check:theme-assets
pnpm --filter <theme> check-types
pnpm --filter <theme> test
pnpm --filter <theme> build:marketplace
pnpm lint && pnpm check-types && pnpm test
```

Then use the committed Playwright CLI with a fresh snapshot before and after interactions at 1920×1080, 1440×900, 1024×768, and 390×844. Verify keyboard navigation, screen-reader names/roles, nested and horizontal overflow, loading/empty/permission/error/success states, console errors, failed requests, and all supported Site hosts. Do not substitute another browser controller when Playwright cannot launch or authenticate; report the acceptance block.

## Release checklist

- manifest and dependency graph validate;
- required assets and templates exist and stay inside the Theme root;
- slot and block API versions are supported;
- no route-, tenant-, role-, or customer-specific CSS exceptions;
- navigation, widgets, regions, and forms use shared typed contracts;
- all user-facing strings are in the shared catalog;
- fallback Theme and failure states are safe;
- typecheck, lint, tests, production build, and Playwright evidence pass;
- package contains no secrets, caches, generated `node_modules`, or unrelated files.
