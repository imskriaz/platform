# Theme developer guide

A Theme owns presentation. Core owns routes, data loading, authorization, tenancy, persistence, translation state, and mutations. Public Site Themes and Admin Theme Plugins are different extension surfaces.

## Choose the Theme model

| Model | Distribution | Supported surface |
|---|---|---|
| Compiled Site Theme | Trusted web build | Full typed `SiteThemeDefinition` slots |
| Declarative Site Theme | Marketplace ZIP | Semantic variables and selected template wrappers over the Core base Theme |
| Admin Theme Plugin | Trusted web build | Admin shell and semantic tokens |

A declarative ZIP excludes `src/` and supplies validated presentation templates over trusted React slots. External CSS may only declare semantic `--site-*` variables. Core retains interactive behavior, data and submission authority; templates may rearrange the published slots.

## Package and manifest

Use `themes/<key>/` with `manifest.json`, `package.json`, `style.css`, `theme.json`, and `templates/`. A root Theme supplies all ten standard templates. A child Theme declares exact parent dependencies and may supply only the templates it overrides.

```json
{
  "key": "acme-site",
  "name": "Acme Site",
  "summary": "A restrained public Site Theme.",
  "author": "Acme",
  "version": "1.0.0",
  "hostApi": 1,
  "allowedScopes": ["site"],
  "dependencies": [],
  "slotApiVersion": 4,
  "styleEntry": "style.css",
  "themeConfigEntry": "theme.json",
  "templatesDirectory": "templates",
  "translation": { "textDomain": "acme-site", "sourceRoots": ["src", "templates"] }
}
```

Keys are lowercase kebab case and at most 64 characters. Package and manifest versions must match. Dependencies use exact key/version pairs and form an acyclic graph. Theme selection is Site-only; Platform and Network rows are availability gates. Enabling a child selects only that child while requiring its parent release to be installed and valid.

`slotApiVersion` must match the Core-owned `SUPPORTED_THEME_SLOT_API_VERSION`, re-exported to browser Theme code as `SITE_THEME_SLOT_API_VERSION`. Unsupported versions fail manifest validation before staging or activation.

## Declarative Theme assets

A root Theme must contain:

```text
templates/index.html       templates/single.html
templates/page.html        templates/archive.html
templates/category.html    templates/tag.html
templates/author.html      templates/search.html
templates/singular.html    templates/not-found.html
style.css                  theme.json
```

Templates use the shared non-executable Blade-like parser and the published `DECLARATIVE_THEME_SLOTS` contract, including `content`, `brand`, `navigation`, `areas`, `widgets` and `privacy`:

```html
<main class="contents" data-theme-template="page">@slot('content')</main>
```

Use escaped variables, bounded conditionals/iteration, validated layouts/partials, registered pure helpers, and named slots only when the runtime supplying the Theme declares them. JavaScript, event attributes, unregistered functions, routing, data loading, and mutations are forbidden.

`style.css` may contain only `:root` blocks and unique semantic custom properties:

```css
:root {
  --site-primary: #1f2937;
  --site-surface: #ffffff;
}
```

Imports, URLs, scripts, executable CSS, arbitrary selectors, and non-`--site-*` declarations fail validation. `theme.json` uses the bounded version3 behavior schema: appearance tools, content/wide widths, block gap and font family. Unknown settings fail closed. `parts/`, `patterns/`, and `styles/` may be archived but are not loaded by the public runtime; do not depend on them.

Named alternatives live beside Page templates, for example
`templates/header.compact.html`, `templates/footer.stacked.html` and
`templates/navigation.stacked.html`. The validated release template snapshot owns
discovery and rendering for compiled and installed Themes alike; no separate JSON
source map or template runtime is required. Site layout settings select existing
keys pinned to the Theme key/version. Missing alternatives or a changed release
use the trusted default presentation without discarding the stored selection;
foreign, incomplete or malformed asset snapshots fail closed.

## Child Themes

A child lists its parent as an exact dependency:

```json
"dependencies": [{ "key": "parent-theme", "version": "1.0.0" }]
```

Installed external parents compose dependency-first. Parent configuration, semantic properties, and templates are merged, then the child overrides matching values. The effective result must contain all ten templates. The active asset endpoint resolves and caches the complete dependency closure as one immutable snapshot.

Built-in compiled and installed Themes expose the same validated asset snapshots.
Exact-version child dependencies compose through that shared authority; a child
may override only its changed templates while inheriting the required remainder.

## Compiled Site Themes

Implement `SiteThemeDefinition` and preserve every prop and state contract for `Root`, `Header`, `Footer`, `Home`, `Page`, `Collection`, `Card`, `Pagination`, and `Auth`. Use `FormThemeAdapter`, `BlockThemeDefinition`, `ThemeRegion`, and `ThemeWidgetArea` rather than private Plugin imports. Core selects routes/templates and supplies typed content; the Theme must not parse paths, perform authorization, or fetch an alternate record authority.

Use the semantic Site Design System and shared primitives. Menu locations, widget areas, and extension regions use stable IDs. Preserve landmarks, heading order, accessible names, focus, keyboard behavior, safe Site-local links, touch targets, and loading/empty/permission/error/success states.

The Visual Theme Builder may emit only validated declarative assets, typed responsive settings, or registered block-tree operations. It may not persist arbitrary HTML/CSS/JavaScript or become another content, routing, or authorization authority.

## Admin Theme Plugins

Admin presentation is not a public Site Theme. `@platform/ui/admin-theme` validates a compiled shell (`Root`, `Topbar`, `Navigation`, `Content`, `Footer`), semantic tokens, and bounded registered menus/screens/tables/panels/settings/assets. The production `AdminShell` consumes the immutable compiled registry. It persists only registered keys in browser storage, independently scoped to Platform, Network, or Site administration; missing, removed, or invalid keys resolve to the Core fallback, storage failure does not block administration, and cross-tab changes refresh the active selection.

The current product build compiles only the Core Admin Theme. A trusted Admin Theme Plugin must pass its definition to `createInstalledAdminThemeRegistry` during the web build before users can select it. This preference is per browser, not a server-synchronized user setting. Marketplace archives cannot contain or dynamically import Admin Theme code.

## Localization boundary

All user-facing Theme text must ultimately use the shared catalog identity, but Theme-owned POT/PO/MO packaging and translator injection are not implemented for Marketplace Themes. Keep declarative templates free of new hardcoded interface copy. Compiled Theme changes that introduce text must update the application catalog and coverage roots in the same change. Editable Page/Post/block content remains owned by its resource translation workflow.

## Developer tools

The shared CLI creates a complete declarative Theme scaffold and runs the same
manifest, template, semantic CSS, archive, and ZIP inspection checks used by
CI:

```text
pnpm extension create --family theme --root themes/acme-site --key acme-site --name "Acme Site" --author "Acme"
pnpm extension check --family theme --root themes/acme-site
pnpm extension pack --family theme --root themes/acme-site
pnpm extension inspect --family theme --archive themes/acme-site/dist/acme-site-1.0.0.zip
```

Child Themes may omit inherited templates when the exact parent is available in
the reconciled compiled/installed registry. The archive inspector rejects executable or
unknown files and validates the effective declarative asset contract.

Generated packages include an executable template check and checkout-aware tool
scripts. Run their `test` script before packaging. Creation supports
`--dry-run true` and refuses existing targets; interrupted targets use the shared
[scaffold recovery workflow](19-PLUGIN_DEVELOPMENT.md#developer-tools). Themes
retain their own data-only archive and lifecycle contracts.

```text
pnpm --filter @platform/theme-community generate:tokens
pnpm --filter @platform/theme-community check:tokens
pnpm --filter @platform/theme-community check:theme-assets
pnpm --filter @platform/theme-community check-types
pnpm --filter @platform/theme-community test
pnpm --filter @platform/theme-community build:marketplace
pnpm --filter @platform/theme-community check:release
```

`check:theme-assets` verifies manifest/package version parity, root-template completeness, file confinement, template syntax, bounded `theme.json`, and semantic CSS. `build:marketplace` repeats semantic validation and derives `dist/<key>-<version>.zip`. It includes `manifest.json`, `style.css`, `theme.json`, templates, and any present `parts/`, `patterns/`, or `styles/`; it excludes compiled source.

For UI changes, run typechecks/tests/build and the committed Playwright matrix at 1920×1080, 1440×900, 1024×768, and 390×844. Cover public routes, keyboard/accessibility, overflow, appearance modes, loading/empty/permission/error states, console errors, and failed requests.

## Release checklist

- Correct Theme model is declared; Marketplace claims do not describe compiled-only slots.
- Manifest, package version, slot API, exact parent graph, assets, and effective template composition validate.
- Presentation consumes Core data and semantic authorities without route, tenant, role, or customer exceptions.
- Strings follow the currently supported application catalog boundary.
- Focused tests, workspace gates, build, and required Playwright evidence pass.
- Archive is deterministic, confined, and contains no executable browser/server source, secrets, caches, or workspace links.
