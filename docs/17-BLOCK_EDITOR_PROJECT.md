# Block Editor Project

Ready-library research and proposed adoption gates are in the
[builder library evaluation](34-BUILDER_LIBRARY_EVALUATION_PLAN.md). This document
continues to own the block and Theme authoring contracts.

This project brings a structured, block-first editor to Pages and other content types. It takes the useful editor concepts documented in the [Theme Handbook](https://developer.wordpress.org/themes/) and the [Gutenberg project](https://wordpress.org/gutenberg/) as inspiration, while keeping Platform’s own contracts, namespace, authorization, and storage authorities.

## Outcomes

- Authors compose content from typed blocks instead of editing an opaque body string.
- The same block tree can be edited, previewed, rendered publicly, and rendered by a Theme.
- Themes control presentation and block renderers; Core controls validation, permissions, persistence, revisions, and safe rendering.
- Plugins add block types and editor panels through registered, namespaced contracts.
- Existing Markdown remains readable during migration and is converted only through an explicit, lossless import step.

## Current Core contract

The API already exposes the stable seams that the editor will use:

- `GET /block-types` returns the compiled block catalog and each block’s bounded `editor_schema`.
- `GET /admin/posts/{postId}/blocks` reads the revisioned Site-local `BlockTree`.
- `PUT /admin/posts/{postId}/blocks` replaces the tree with an expected revision.
- `GET /posts/{postId}/blocks` reads only a published public tree.

A block has a stable client identity, a namespaced `block_type`, a nullable parent identity, a deterministic sibling order, and bounded JSON content. Core validates parent references, cycles, registered ownership, content limits, and conditional visibility before persistence. The current limits are 500 blocks per tree and 32 KiB for bounded post text fields.

## Editor model

The editor is a controlled application state machine:

1. Load the post, block tree, revision, editor options, and the block catalog in parallel.
2. Build a normalized tree with one selected block and one insertion point.
3. Apply local commands (insert, move, duplicate, remove, transform, edit, undo, redo) immutably.
4. Validate the draft against the catalog before save; never trust client-provided ownership or capabilities.
5. Save with the server revision. A stale revision opens a conflict view with reload, compare, and discard actions; it never silently overwrites another author.
6. Preview the exact draft through the active Theme renderer without publishing it.

The canvas is responsive and keyboard complete. The left inserter is catalog-driven, the center canvas is the only primary editing surface, and the right inspector shows the selected block’s schema-defined controls. On narrow screens these become an inserter drawer, canvas, and inspector sheet.

## Block type contract

Every block type is registered once by Core or a Plugin:

```ts
{
  key: 'core.heading',
  owner: 'core',
  name: 'Heading',
  category: 'text',
  supports: ['align', 'anchor'],
  editor_schema: { /* bounded field schema */ }
}
```

Keys are lowercase and namespaced (`core.*`, `plugin-key.*`). The editor schema is descriptive data, not executable code. A Theme may register a renderer for a block type, but it cannot bypass the Core block validator. Unknown, unowned, over-sized, cyclic, or malformed blocks are rejected before a write.

Core blocks are intentionally small: container, section, columns, heading, text, rich-text, image, button, query, post-card, form, and input. More specialized blocks belong in Plugins. The catalog, not a hard-coded editor switch, determines what appears in the inserter.

## Theme integration

Themes remain presentation authorities. A Theme supplies:

- typed site slots (`Root`, `Header`, `Home`, `Page`, `Collection`, `Card`, `Pagination`, and `Auth`);
- a block renderer registry for its supported block types;
- `theme.json`, `style.css`, `templates/`, `parts/`, `patterns/`, and optional `styles/` assets;
- safe fallbacks for a block it does not render.

The renderer receives an immutable block, its validated children, and a bounded render context (`mode`, `viewport`, path, Site, optional post and field values). Rendering is fail-closed: an unavailable renderer produces no unsafe HTML, and URLs/media are checked by Core UI helpers. The active Site Theme is selected only at Site scope; the default fallback is `twentytwentyfive`.

Template files use the `platform:*` block namespace. They are declarative assets and are never evaluated as server code. React Theme components may provide richer UI, but authorization, data fetching, and mutation remain in Core/application code.

### Visual Theme Builder boundary

The planned Elementor-like builder is a visual authoring view over the same Theme and block contracts. It may select rendered elements, rearrange registered template parts or block nodes, set typed responsive presentation values, and preview the resulting draft. Its durable output is a validated, versioned Theme asset or typed Site Design System setting; it does not store an alternative DOM, arbitrary inline CSS, executable markup, or a private block format.

Content and presentation remain separate. Editing a heading, image, post body, or other user-owned value opens the canonical Page/Post/block control and preserves that resource's authorization, revision, localization, tenancy, and publication rules. Editing spacing, color roles, layout, template composition, or a reusable part changes the presentation contract. Preview state stays draft-only until the normal validated publish action succeeds.

Theme layout areas are first-class presentation targets in the same builder surface: header, optional second header row, primary/sidebar rails, member right rail, public footer, and four footer columns. A Theme declares the supported area IDs and responsive composition; Core supplies registered widget/block nodes for those IDs. The builder can rearrange or configure those nodes, but page copy, media, and post fields always open the canonical localized Page/Post/block editor.

## Theme handbook parity matrix

The reference handbook separates a Theme into a small required foundation, standard block-theme folders, and optional authoring/build files. Platform keeps that mental model while making the executable boundary explicit:

| Handbook concept | Platform contract | Policy |
|---|---|---|
| `style.css` | Manifest `styleEntry` | Required, served as an inert asset and checked for a confined path. |
| `templates/index.html` | Manifest `templatesDirectory` | Required fallback template. Other hierarchy names (`404`, `archive`, `author`, `category`, `page`, `search`, `single`, `tag`) are supported assets. |
| `parts/` | Platform template-part discovery | Header, footer, sidebar, and other reusable fragments; included with `platform:template-part` and never evaluated as code. |
| `patterns/` | Platform pattern catalog | Reusable block trees with bounded metadata; available to the inserter and preview. |
| `styles/` | Theme style variations | JSON variations are validated data layered over `theme.json`, with a safe default. |
| `theme.json` | Manifest `themeConfigEntry` | Typed global settings, presets, and styles; Core sanitizes values before applying them. |
| `assets/` | Static Theme assets | Optional CSS, images, and browser scripts; immutable, size-bounded, and served from the Theme’s confined release. |
| `functions.php` / `inc/` | Typed React runtime and Theme registration | No arbitrary server code. Theme behavior is exported through the typed Theme API and compiled outside the API request process. |
| screenshot and README files | Marketplace metadata and documentation | Optional release metadata; never part of executable rendering or authorization. |

The handbook’s template hierarchy is a selection rule, not a second data authority. Core resolves the most-specific safe template for the request, then falls back to `templates/index.html`; a missing or malformed template never changes the authorized Site, post, or block tree. Template parts keep repeated structure DRY, while patterns are copyable block content rather than hidden runtime behavior.

Global settings cover color, typography, dimensions, layout, spacing, borders, shadows, and appearance tools. Platform stores the Theme’s declarative values once, bounds them at manifest/archive validation, and lets the active Theme map them to CSS variables or component props. Plugins can add block types and controls, but cannot mutate another Theme’s settings or bypass the active Site lifecycle.

The advanced handbook topics map as follows: child Themes are represented by a new Theme manifest with explicit dependencies; internationalization uses the separate Language catalog authority; assets are content-addressed Marketplace files; build steps run in Core tooling; security requires safe URLs, escaped text, CSP-compatible output, no server evaluation, and capability checks; testing includes manifest/archive checks, block validation, renderer snapshots, accessibility, responsive browser flows, and public-vs-preview parity. Publishing requires a deterministic archive, license/notice metadata, checksum verification, and a clean install into the isolated Theme root.

## Extension points

Plugins may register:

- block types and editor schemas;
- block transforms and inserter categories;
- inspector controls backed by the shared field contract;
- server-side validation filters and post-save actions;
- Theme block renderers and editor previews through the published Theme API.

Patterns are a planned fourth Marketplace surface, not a fourth extension authority. A future Pattern Marketplace will publish signed, content-addressed block-tree artifacts with the same isolated install and checksum rules as Themes. Patterns will be imported into the editor as data, validated against the active catalog, and copied into a Page; installing or disabling a Pattern must never execute code or change lifecycle state.

### Block Plugins in the Marketplace

A Block Plugin is a normal Plugin whose compiled registration contributes one or more block types. It is a Marketplace category and capability filter, not a new family, registry, folder, route, lifecycle table, or installation authority.

- Marketplace metadata is derived from the Plugin’s compiled block registrations; authors do not maintain a second block listing by hand.
- Search can filter Plugins by block category, supported Core API, Theme compatibility, accessibility status, and active installation count without changing the Plugin artifact contract.
- Only Platform administration installs the verified Plugin artifact. Network/Site administrators see it only after the parent scope enables availability.
- Network or Site activation registers its blocks for that scope. Deactivation removes them from new insertion while preserving existing stored block trees.
- The editor may offer “Browse block Plugins” from the inserter, but it routes to the Plugin Marketplace and never installs or evaluates code inside the editor/browser.
- One Plugin may contribute several related blocks, transforms, patterns, inspector schemas, and renderers; all registrations remain owned by that Plugin key and disappear together at its lifecycle boundary.
- Compatibility is checked before activation against host API, exact dependencies, declared scopes, registered block keys, and the active Theme renderer contract.

This keeps the public experience familiar—browse a directory of blocks and add the capability you need—without weakening the three extension authorities or creating a second way to install executable code.

Registrations are compiled before requests, bounded, frozen, and owned by the registering key. A disabled or unavailable Plugin removes its blocks from the catalog and from stored-tree validation. Existing content is preserved and rendered as an unavailable-block placeholder until the Plugin is restored.

## Security and performance requirements

- Enforce Site authorization and capability checks in the API transaction; the browser is never authority.
- Validate every tree with bounded depth, node count, content size, references, and registered block types.
- Keep revisions optimistic and idempotent; never perform a partial tree write.
- Render only published public trees on public routes and resolve field conditions using transaction-authoritative values.
- Avoid N+1 block queries: fetch one bounded tree and one catalog snapshot per editor load.
- Do not execute uploaded Theme, Plugin, Language, template, or pattern files in the API process.
- Keep preview state in memory and redact secrets from errors, logs, and serialized editor state.

## Delivery phases

1. **Foundation** — keep the existing API block contracts, add shared tree commands and schema-driven control primitives, and document the editor boundary.
2. **Page canvas** — replace the Markdown-only Page body panel with the controlled canvas, inserter, inspector, keyboard navigation, undo/redo, and revision conflict UI.
3. **Theme parity** — render editor and preview through the active Theme block registry; add template-part and pattern discovery for the standard Theme folders.
4. **Plugin SDK** — publish block registration, transforms, inspector controls, and lifecycle hooks with generated types and conformance tests.
5. **Migration and hardening** — provide explicit Markdown import, accessibility/performance tests, public rendering tests, and browser acceptance across desktop and mobile.

## Acceptance checklist

- A Page can be created, edited, previewed, saved, conflicted, and published without losing another author’s changes.
- The inserter and inspector are entirely catalog/schema driven.
- Core, Theme, and Plugin block renderers produce the same safe output in preview and public rendering.
- Disabling a Plugin removes its blocks from new insertion without deleting existing content.
- Theme changes affect presentation only; permissions, revisions, and persistence remain Core-owned.
- Every editor state has loading, empty, permission, validation, conflict, error, and success handling.
