# Block Editor Project

Ready-library selection evidence and adoption gates are in the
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
Every block also carries required Core-owned `metadata`, separate from Plugin
content. The shared `block-metadata` parser owns bounded names, independent
movement/removal locks and complete mobile/tablet/desktop visibility overrides;
`{}` uses the catalog name, unlocked structure and visible devices. Migration00104
adds this property to ordered revision/autosave snapshots without changing
historical tokens or content. Missing/malformed metadata subsequently fails
admission; code/clipboard documents use the same six-field contract.
Locks constrain authoring operations, including ancestors of protected descendants,
while explicit unlock and deliberate history/revision recovery remain available.
Hide suppresses descendant renderers in preview/public/widgets and retains
recoverable editor placeholders. These source changes await combined acceptance.

## Editor model

The editor is a controlled application state machine:

1. Load the post, block tree, revision, editor options, and the block catalog in parallel.
2. Build a normalized tree with one selected block and one insertion point.
3. Apply local commands (insert, move, duplicate, remove, transform, edit, undo, redo) immutably.
4. Validate the draft against the catalog before save; never trust client-provided ownership or capabilities.
5. Save with the server revision. A stale revision opens a conflict view with reload, compare, and discard actions; it never silently overwrites another author.
6. Preview the exact revisioned draft through the owning API projection and active Theme renderer without publishing it. The API expands published synchronized patterns and evaluates private field conditions; only the render tree and bounded decisions reach the browser.

The lazy shared canvas operates directly on the canonical tree. The left
inserter is catalog-driven, the center canvas owns pointer composition, and the
right inspector uses the selected block's shared schema controls. Narrow screens
switch between those panels. Keyboard insertion, tree navigation and canonical
reparent commands complement pointer/touch movement; bounded host history owns
undo/redo. Starter patterns copy existing registered blocks, and Form embeds
reference Forms resources without respondent mutations in preview. One host
history owns all edits. Puck was evaluated and rejected: its additional transient
tree, synchronization and bundle cost did not demonstrate lower authoring work.
Rendered acceptance is tracked in doc34.

Synchronized pattern references remain Site-owned. An inherited Page may render
its source's published patterns, but a local override cannot retain those foreign
references. Reject that save before writes with an actionable notice; an explicit
replacement with local patterns or independent blocks saves atomically without
first cloning the prohibited references. Never silently detach a synchronized use.

Numeric conditions use Core's exact decimal comparison and bounded integer/
decimal normalization. Migration00111 projects numeric answers as text through
the private owning API; rule operands are normalized to the field's value kind.
Shared Form inputs and condition/default authoring preserve values that a
JavaScript number would round. Incomplete numeric typing remains local and
blocks save/autosave until valid, without replacing the last valid condition.
Missing, malformed or unavailable sources hide only their affected subtrees.

### Gutenberg UI and UX parity

The Page editor must reproduce the complete authoring workflow described in
[WordPress's editor guide](https://wordpress.org/documentation/article/wordpress-block-editor/),
[block interactions](https://wordpress.org/documentation/article/work-with-blocks/),
[List view](https://wordpress.org/documentation/article/list-view/) and
[keyboard guide](https://wordpress.org/documentation/article/keyboard-shortcuts-block-editor/).
Parity is judged by working interactions and persisted results, not screenshots
alone. Platform's compiled catalog, canonical tree, safe Theme renderer, typed
Site settings and existing Page publication contracts remain the authorities.

| Workflow | Required behavior and acceptance |
| --- | --- |
| Workspace | Compact editor header, back to Pages, document title, undo/redo, save state, preview/publish, collapsible overview/inserter and Page/Block settings; usable fullscreen, distraction-free and top-toolbar modes with recoverable preferences. Published Pages have one Update action and View Page opening the saved canonical URL in a new tab; distraction-free hides authoring chrome and restores prior presentation on exit. |
| Insertion | Search and categories, Blocks/Patterns/Media discovery, contextual before/after/inside insertion, keyboard slash insertion and empty-canvas appender; one accepted insertion with selected-block focus. |
| Canvas | Active outline and contextual toolbar, direct editing for supported text/heading/button blocks, media selection and safe URL/alt controls; authored values stay canonical and Theme preview/public output agrees. Every registered insert control has its effect, including typed Query/Post card resource reads and Input through the existing Forms field/submission authority. |
| Structure | Collapsible List view with contextual actions, heading outline and document character/word/paragraph/reading-time statistics, breadcrumbs/parent selection, mouse/touch and keyboard ordering/reparenting, multi-selection, duplicate/remove, group/ungroup and transforms; atomic bounded commands and one history entry per action. Lock, hide and rename use typed canonical metadata; authored reusable patterns need durable revisioned fragments and explicit copied/synchronized semantics. |
| Inspector | Selected block settings separated from Page settings, catalog-derived capability controls with working alignment, spacing, responsive and condition effects, nested and disabled Plugin recovery, clear empty/loading/error states and focus restoration. Rich text supplies formatting and the same safe rendered output across both Themes. |
| Commands | Scoped shortcuts, command search, keyboard help, contextual actions, Escape deselection and safe Cut; bounded canonical clipboard import/export with a separate Copy all content action and editable validated JSON code view. Preserve native text undo and never execute HTML/scripts from pasted data; malformed code cannot replace the current draft. |
| Persistence | Draft creation, explicit save/update/publication, unsaved navigation protection, durable existing autosave/revision recovery, optimistic conflicts, uncertain receipt reconciliation, no silent retry or publishing on reconnect. |
| Presentation | Theme-driven canvas and preview at desktop/tablet/mobile, full-width composition with compact sidebars and contextual controls; no permanent handles/drop labels on every block. |
| Extensions | Compiled Plugin blocks retain authored content through disable/restore; Theme changes update output without replacing content; preview never mounts respondent mutation effects. |
| Acceptance | Complete source/recovery audit, focused and full regression, contracts/types/lint/build/resources and four-viewport rendered evidence including menus/dialogs/new tabs, keyboard/touch, overflow, console, actual save/reload/publish. |

WordPress-specific HTML serialization, PHP, remote block directories and arbitrary
CSS/HTML execution map to Platform's existing safe contracts. Their absence must
not be replaced with inert controls. Every advertised option must have its effect
and recovery; unsupported capabilities remain explicit gaps until implemented.
The inherited docs34 scope stays open during this parity delivery.
The current [List guide](https://wordpress.org/documentation/article/list-view/)
also includes private authoring notes and style copy/paste; these remain required
contextual actions. [Device visibility](https://make.wordpress.org/core/2026/03/15/block-visibility-in-wordpress-7-0/)
must cover mobile/tablet/desktop as well as hiding the whole block. These controls
need durable owning contracts and working effects before acceptance.

The List/metadata implementation reuses canonical commands/history. Core metadata
owns bounded names, visibility and independent movement/removal locks outside
opaque Plugin content, persisted through blocks, inherited overrides, autosaves/
revisions, clipboard/code and publication. Locks constrain every movement/removal
entry point and protected descendants; explicit unlock remains available.
Neighbor insertion does not treat normalized sibling order as moving a locked
block. Hidden subtrees remain recoverable in the editor and suppress public,
preview and widget effects in both Themes. Malformed/stale metadata and disabled
Plugins retain their owning validation/recovery contracts.

The combined metadata/List, notes, style clipboard, patterns, semantic styles,
rich text/resources, Page publication/new-tab, statistics/code/Cut and Escape/
distraction-free source passes the full gates recorded in doc34. Published Pages
have one Update action and a View Page link using saved status/canonical URL.
Complete four-viewport/two-Theme rendered acceptance remains open; partial browser
receipts do not establish the full matrix.

Retired text-capability recovery compares unchanged stored title/body/excerpt
through current and transaction-owned Post values on update/autosave. Unsupported
changes stay rejected; stale stored-value conflicts retain revision recovery.
New unsupported fields remain empty on creation. Current source gates and scoped
live/browser evidence are recorded in doc34; combined acceptance remains open.

The Page workspace has one document toolbar. Its title opens the existing Page
settings and focuses the canonical metadata field; title/permalink and secondary
document actions live there. New Pages expose the same title control before
canonical draft creation. Post editors keep their owning header. Displayed
permalinks come from the saved API path, including plain/localized/subdirectory
Sites; changing a slug remains staged until the document save succeeds.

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

Compiled block columns and headings honor the typed viewport in every rendering
mode, including explicit editor previews. The shared browser observer uses mobile
below640px, tablet640–1023px and desktop from1024px. Both compiled Themes use
one mobile column and two tablet/desktop columns; this reconciles the former
768px-only column switch so public and Customiser output agree at640–767px.

Template files use the `platform:*` block namespace. They are declarative assets and are never evaluated as server code. React Theme components may provide richer UI, but authorization, data fetching, and mutation remain in Core/application code.

Published Posts and selected homepage/privacy Pages project the canonical
`template_key`. Built-in and installed Themes expose release-pinned assets through
the same Theme asset service. The built-in Page adapter selects only validated,
compiled HTML templates around trusted React content; missing custom names use
the safe Theme fallback. Draft preview uses the same selected Page template and
keeps respondent effects disabled. No Astro or additional template driver is used.

Published Posts project `comments_enabled` from the effective Site post-type
capability, so public discussion mounts only where comments are supported. Public
block reads retain unavailable nodes as structural placeholders with validated
Core visibility, redact their Plugin values and preserve valid known children.
Condition groups use the inverse of the first action as their default: Show
requires a match, Hide stays visible until a match. Later matching groups override
earlier decisions. Missing or repeated sources suppress the affected subtree.
Invalid saved values/conditions still suppress the unsafe subtree. Stored editor
trees/revisions remain unchanged. Mutable presentation/block HTTP reads revalidate
immediately; block validators cover the projected representation so activation
changes cannot return304 for stale output at an unchanged stored revision.
Successful Plugin lifecycle mutations invalidate capability-dependent API reads
without waiting for live delivery. Remote extension events refresh public content
and Admin editor options; failed mutations retain cached state and local drafts.

### Visual Theme Builder boundary

The Customiser authors release-pinned header/footer/navigation template choices,
registered widget/rail placements and typed mobile/tablet/desktop layout values.
Compiled declarative template source remains immutable and Theme-owned. Layout
choices use the Site settings revision and transaction (`site_theme_layout_*`,
migration00102), with at most three part choices and three responsive rows.
Overrides cover page gutter, header height, content width and navigation width;
the shared typed bounds match OpenAPI and database constraints. A stale or retired
release remains visible until explicitly reset. Live preview stays in memory and
cannot submit Forms or publish settings. This adds no alternative DOM, arbitrary
inline CSS, executable markup or private block format.

Platform and Network Theme rows offer multiple available Themes; only Site
activation is exclusive. Migration00103 aligns the index, lifecycle writer and
public resolver with that boundary. Availability does not select a public Theme;
an explicit parent disable blocks a saved Site choice, and the compiled default
remains the fallback. Reverting00103 requires at most one enabled availability
choice at each scope and refuses incompatible state without deleting it.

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

Registrations are compiled before requests, bounded, frozen, and owned by the registering key. A disabled or unavailable Plugin removes its blocks from the catalog and from stored-tree validation. Existing content is preserved and rendered as an unavailable-block placeholder until the Plugin is restored. Editor preview and public rendering retain registered children through the shared recovery renderer without reading the unavailable parent's fields; existing block visibility conditions still apply.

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
