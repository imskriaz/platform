---
title: Core implementation plan
status: target
authority: Core architecture and delivery order
---

# Core implementation plan

This is the execution plan for making Core complete before expanding Forms, Events, Payments, Commerce, or other modules. The dependency order is:

```text
Foundation → Field → Post Type → Blocks → Editor → Theme → Language → Module
```

Every phase is a complete vertical slice. A phase is not complete until its Core contract, HTTP API/OpenAPI, hooks, consumers, authorization, tests, and generated clients are finished together. Hooks and APIs are implemented during the phase that owns the capability; they are not deferred to a final integration pass.

The platform uses short canonical names:

```text
field
block
post
post-type
template
theme
module
```

There is one authority for each concept. A module consumes Core APIs and hooks; it does not create a private field engine, block tree, editor, permission system, or persistence model. A Theme owns frontend layout, CSS, design tokens, and block presentation; it does not own durable content or authorization.

## No-duplicate contract rule

There is exactly one field contract across the platform. Profile, Forms, Posts, Pages, Events, Payments, Commerce, Settings, and future features all use the same Core `field` types, schema validator, value processor, option/suggestion sources, condition matcher, renderer contract, and API payload shape. Feature code may add authorization, lifecycle, or storage context, but it must extend Core services rather than define `ProfileField*`, `FormField*`, or another parallel field contract.

`field` is the universal JSON-driven input runtime for the entire product UI. Any screen that accepts or edits values must declare a field schema and pass values through the Core field processor. This includes:

- Platform, Network, and Site settings.
- Role and capability editing.
- Package activation and configuration.
- Site and Network management.
- User and membership editing.
- Post and Page editing.
- Post-type configuration.
- Profile fields.
- Forms and submissions.
- Event registration.
- Payment and checkout workflows.
- Search, filters, query builders, and bulk actions.
- Theme settings and editor controls.

The runtime input is always schema-driven:

```ts
{
  schema: FieldSchemaDefinition,
  values: FieldValueMap,
  context: FieldRuntimeContext
}
```

The schema controls rendering, validation, defaults, suggestions, options, conditions, visibility, roles, membership, responsive behavior, and edit locks. A screen may compose multiple schemas, but it may not hand-code a second field model. Security-critical authentication steps still use the same field renderer and validation primitives while keeping authentication proof and authorization enforcement in their protected Core services.

The same rule applies to blocks, conditions, dynamic data, revisions, and editor state. A feature-specific workflow is allowed; a feature-specific copy of a Core contract is not.

## DRY database and Core rules

- Every durable business fact has exactly one typed PostgreSQL authority.
- `field_groups`, `fields`, and `field_meta` are the only field-definition tables.
- `user_data` is the only user-owned structured value authority; profile values are not copied into profile metadata or feature tables.
- `form_data` is the only form-submission value authority; Forms does not mirror answers into form metadata or another answer table.
- `page_block` is the only persisted block-tree authority; modules do not create block tables or duplicate block JSON.
- `post` and `post_meta` remain the post authorities; post types are registry definitions, not duplicate post tables.
- `term` and `term_meta` remain the taxonomy authorities.
- `assets` remains the only media metadata authority.
- `setting` and the existing typed settings tables remain the settings authority; no module-local settings table may duplicate a Core setting.
- JSON is permitted only for opaque, whole-value extension payloads. Any value used for filtering, joining, sorting, authorization, uniqueness, reporting, or lifecycle belongs in typed columns.
- A service wrapper may add scope, authorization, or lifecycle behavior, but it must delegate schema validation, normalization, persistence, and rendering to the Core primitive.
- A database migration that introduces a second authority, compatibility alias, mirror column, or feature-specific copy fails review.

## Current baseline

| Area | Current state | Target state |
|---|---|---|
| `field` | Shared `@alumnicommons/field`, `field_groups`, `fields`, `field_meta`, profile services, and form schema usage exist | One short `@alumnicommons/field` package and one Core field API used everywhere; feature-specific field transport types are removed |
| `post-type` | Compiled Core catalog contains `post` and `page` definitions | Frozen registration API with editor schema, block support, taxonomies, capabilities, and permalink rules |
| `block` | Core registry, validation, repository, service, API, typed hooks, client queries, shared Field-powered editor schemas, shared condition matching, Theme renderers, reusable Field-powered `BlockInspector`, and immutable editor commands now use `page_block`; dynamic values and the visual canvas remain | Core block registry, validation, repository, service, API, renderer contract, and editor integration |
| `editor` | Admin has separate post, form, and rich-content experiences | One Core visual editor for posts, pages, templates, and module resources |
| `template` | Theme/package contracts exist | Core template documents, conditions, hierarchy, and Theme rendering |
| `dynamic data` | Field sources and conditions exist in shared packages | One Core source registry used by fields, blocks, loops, and templates |
| `history` | Resource revisions exist in parts of Core | Editor actions, autosaves, revisions, restore, conflict handling, and publish history |
| `hooks` | Typed WordPress-shaped runtime exists and some Core boundaries are wired | Every legitimate Core extension boundary is declared, typed, tested, and documented |

## Non-negotiable Core rules

- `field_groups`, `fields`, and `field_meta` remain the sole field-definition authority.
- Profile values remain in `user_data`; form answers remain in `form_data`.
- Page Block data remains in `page_block`; do not create per-module block tables.
- Post types, posts, taxonomies, permalinks, assets, roles, settings, packages, and conditions remain Core capabilities.
- Hooks may extend data and presentation only after Core has established tenancy, authorization, validation, and revision context.
- Hooks cannot bypass authentication, authorization, RLS, canonical URL rules, revision checks, field integrity, or block-tree integrity.
- The HTTP API is the shared contract for web clients, modules, and future mobile clients.
- OpenAPI is the source of truth for transport types.
- Every phase must pass type checking, focused tests, integration tests, and migration/API verification before the next phase begins.

## Phase 0 — Core foundation

### Deliverables

- Finalize the Core package layout:

  ```text
  api/src/core/field
  api/src/core/post-type
  api/src/core/blocks
  api/src/core/editor
  api/src/core/template
  api/src/core/dynamic
  api/src/core/conditions
  ```

- Rename `@alumnicommons/field-engine` to `@alumnicommons/field` in one clean cutover.
- Remove old long-form imports and duplicate names.
- Replace feature-specific field types with the canonical Core `field` types in API, services, modules, and browser code.
- Convert every Core and module input screen to a JSON field schema rendered by the shared field UI runtime.
- Establish Core registration boot order and frozen registries.
- Establish one `CoreHooks` registry and package-scoped registrations.
- Add shared JSON, revision, pagination, validation, and error contracts.

### Completion gate

- No duplicate field, block, condition, or editor authority remains.
- All generated API clients compile from OpenAPI.
- Core boot freezes registries before traffic.
- Package and hook ownership isolation is tested.

## Phase 1 — Field

This is the first implementation phase and must be completed before Post Type work begins.

### Core responsibilities

- Field definitions and nested groups.
- Multipart steps.
- Field type and value-kind validation.
- Render type and presentation settings.
- Required, read-only, edit lock, redact, moderation, and removal behavior.
- Options, defaults, suggestions, delegates, queries, and auto-populate.
- Conditions, operators, matching, and impact actions.
- Role and membership visibility.
- Field values and field-level metadata.

### APIs

```text
GET /api/v1/fields/{context_key}/{schema_key}
PUT /api/v1/admin/fields/{context_key}/{schema_key}
POST /api/v1/fields/resolve-options
POST /api/v1/fields/resolve-suggestions
POST /api/v1/fields/validate
POST /api/v1/fields/evaluate-conditions
```

The OpenAPI document is updated in the same change and the generated API client is regenerated and consumed directly by web code.

### Hooks

```text
core.field.schema.before_validate
core.field.schema.validated
core.field.values.before_validate
core.field.values.validated
core.field.source.records
core.field.conditions.evaluate
core.field.state.resolve
core.field.default.resolve
core.field.autofill.resolve
```

Hooks are registered in the frozen Core registry, use typed arguments, enforce package ownership, and are exercised by integration tests. Filters run before the final Core validation boundary or after an authorized bounded read; actions run after the durable change. No hook can alter tenancy, authorization, revision, or value-integrity checks. Compiled modules may provide a `registerCoreHooks` callback in their package registration; the callback is invoked during Core boot before the registry freezes.

### Consumers

- Profile
- Forms
- Posts
- Pages
- Events
- Payments
- Commerce
- User settings
- Admin settings

### Completion gate

- Profile, Forms, and post editor all use the same schema and rendering engine.
- Conditions and option sources are tested with malformed input and authorization boundaries.
- No feature-specific field schema implementation remains.
- Field API routes return structured errors and bounded results.
- Field hooks are observable through `has_filter`, `has_action`, `did_action`, and execution tests.
- The generated client is the only transport type consumed by the browser.
- Profile and Forms are migrated to the final short `field` contract before this phase closes.
- Settings, role/package forms, user/member forms, post editor controls, and module forms are migrated to the same field runtime before this phase closes.
- A schema/table/query audit confirms there is one authority for every Field fact and no duplicate validator or persistence path.

## Phase 2 — Post Type

### Core responsibilities

- Post-type registration and validation.
- Labels and admin presentation.
- Capability key and action mapping.
- Public visibility.
- Hierarchical behavior.
- Taxonomy support.
- Permalink base and permalink resolver.
- Editor features.
- Field schema reference.
- Supported block types.
- Template support.

### APIs

```text
GET /api/v1/post-types
GET /api/v1/admin/post-types
GET /api/v1/admin/post-types/{post_type}
```

### Registration contract

```ts
register_post_type('event', {
  labels,
  public,
  publicly_queryable,
  show_ui,
  show_in_menu,
  show_in_nav_menus,
  show_in_admin_bar,
  show_in_rest,
  hierarchical,
  rewrite,
  menu_position,
  menu_icon,
  supports,
  taxonomies,
  has_archive,
});
```

The Core/package registration callback receives the scoped `register_post_type` function. Its argument names and default behavior follow WordPress; package ownership and the platform capability key are added by the scoped Core registry, while the normalized API response exposes the menu controls used by administration.

### Hooks

```text
core.post_type.register
core.post_type.registered
core.post_type.list
core.post_type.editor_options
core.post_type.permalink
```

### Completion gate

- `post` and `page` are registered through the same contract as future module post types.
- Post creation, editing, listing, permissions, and permalinks resolve through the registry.
- A module can add a post type without creating a separate content table.
- Post type, post, taxonomy, and permalink audits confirm no module-specific duplicate content authority exists.

The next Block substage has now established the registry, bounded tree validator, RLS repository, revision-safe replacement service, public/admin routes, generated client queries, and Core filters/actions. Theme renderer composition and visual editor insertion remain explicitly tracked under Phase 3 rather than being claimed as complete here.

## Phase 3 — Blocks

### Core responsibilities

- Block type registry.
- Block content, style, and advanced schemas.
- Block tree persistence using `page_block`.
- Parent/child validation.
- Ordering and nesting.
- Block revisions.
- Block renderer contract.
- Block editor control contract.
- Responsive values.
- Dynamic values.
- Display conditions.

### Core block groups

- Layout: `container`, `section`, `columns`, `grid`, `stack`, `row`, `spacer`, `divider`.
- Content: `heading`, `text`, `rich-text`, `image`, `video`, `audio`, `gallery`, `button`, `list`, `quote`.
- Interactive: `tabs`, `accordion`, `toggle`, `carousel`, `slider`, `modal`, `tooltip`, `counter`, `countdown`.
- Dynamic: `query`, `loop`, `loop-grid`, `post-card`, `post-title`, `post-content`, `post-meta`, `taxonomy-list`, `pagination`, `breadcrumbs`.
- Site: `site-logo`, `site-title`, `site-navigation`, `site-search`, `footer`, `header`, `sidebar`.
- Field-based: `form`, `form-field`, `form-step`, `input`, `select`, `file-input`, `submit`.

Commerce, event, payment, and directory blocks are module-owned registrations built on this Core contract.

### APIs

```text
GET /api/v1/blocks/types
GET /api/v1/admin/posts/{post_id}/blocks
PUT /api/v1/admin/posts/{post_id}/blocks
GET /api/v1/posts/{post_id}/blocks
```

### Registration contract

```ts
register_block({
  key,
  owner,
  category,
  label,
  icon,
  supports,
  schema,
  render_type,
  editor,
});
```

The implemented Core callback is the scoped WordPress-shaped `register_block({ ... })` contract. Core owns the `core.*` block definitions; package blocks must use the package namespace and are compiled into the same frozen registry. Block content is persisted only in `page_block`, and the generated `BlockTree` contract is shared by admin, public, and future editor clients. Block editor controls are represented by the same Field group/field definitions used by every other input surface. The active Theme supplies a `blockTheme` with namespaced `register_block_renderer(block_type, render)` callbacks; Core data never contains frontend components or CSS.

### Hooks

```text
core.block.register
core.block.types
core.block.before_validate
core.block.validated
core.block.before_save
core.block.saved
core.block.before_delete
core.block.deleted
core.block.render
```

### Completion gate

- A block tree can be created, reordered, nested, validated, saved, restored, and rendered through one Core API.
- Invalid block types, malformed JSON, cross-post parents, excessive depth, and stale revisions fail safely.
- Theme and module renderers cannot bypass Core authorization or validation.

## Phase 4 — Editor

### Editor shell

- Top bar.
- Inspector panel.
- Canvas.
- Navigator.
- History panel.
- Responsive preview.
- Inline editing.
- Drag-and-drop insertion.
- Context menus.
- Preview and publish controls.

### APIs

```text
GET /api/v1/admin/editor/{resource}/{id}
PUT /api/v1/admin/editor/{resource}/{id}
POST /api/v1/admin/editor/{resource}/{id}/autosave
POST /api/v1/admin/editor/{resource}/{id}/publish
GET /api/v1/admin/editor/{resource}/{id}/history
POST /api/v1/admin/editor/{resource}/{id}/restore
GET /api/v1/editor/{resource}/{id}/preview
```

### Editor hooks

```text
core.editor.document.before_load
core.editor.document.loaded
core.editor.document.before_save
core.editor.document.saved
core.editor.document.before_publish
core.editor.document.published
core.editor.block.selected
core.editor.block.inserted
core.editor.block.updated
core.editor.block.moved
core.editor.block.deleted
core.editor.panel.register
core.editor.topbar
core.editor.navigator
core.editor.canvas
```

### Completion gate

- Post, page, template, and form editing use the same editor shell.
- Inspector controls are generated from Core field schemas.
- The editor renders the active Theme and registered blocks.
- Autosave, revision conflicts, undo/redo, preview, and publish are tested.
- Desktop, tablet, and mobile states are verified in Chrome.

## Phase 5 — Theme: templates and Theme Builder

### Core responsibilities

- Template documents.
- Template types.
- Template hierarchy.
- Include/exclude conditions.
- Header, footer, single, archive, loop, login, and error templates.
- Template precedence and conflict detection.

### APIs

```text
GET /api/v1/templates
POST /api/v1/templates
GET /api/v1/templates/{id}
PUT /api/v1/templates/{id}
PUT /api/v1/templates/{id}/conditions
```

Themes provide the layout and renderer. Core resolves which template applies.

## Phase 5A — Theme: dynamic data and conditions

### Dynamic sources

```text
post
field
user
site
network
asset
taxonomy
query
form
event
payment
```

### Conditions

- Post type.
- Specific post.
- Category and tag.
- Author.
- Network and Site.
- Role and membership.
- Locale.
- Device.
- Date/time.
- Authentication state.
- URL context.

Conditions use the shared matcher and are never arbitrary JavaScript.

## Phase 5B — Theme: global design system

- Global colors.
- Global typography.
- Spacing tokens.
- Radius tokens.
- Shadow tokens.
- Container widths.
- Button defaults.
- Form defaults.
- Responsive breakpoints.
- Theme style defaults.

Blocks may reference global tokens or provide local overrides.

## Phase 5C — Theme: runtime and rendering

### Theme responsibilities

- Frontend document layout.
- Header, footer, navigation, archive, single, login, and error templates.
- CSS and frontend assets.
- Design tokens and responsive defaults.
- Block renderers and visual presentation.
- Theme editor preview and template defaults.

Themes consume Core `field`, `post-type`, `block`, `template`, and `dynamic` contracts. Themes do not own content persistence, field validation, authorization, or package activation.

### Completion gate

- A Theme can render every Core block through the shared renderer contract.
- Theme tokens and responsive defaults are available in the editor.
- Theme activation, scope, dependencies, and fallback behavior are tested.
- Frontend desktop, tablet, and mobile rendering is verified.
- Theme data and block rendering audits confirm no Theme-owned duplicate content or block persistence exists.

## Phase 6 — Language

### Language responsibilities

- Locale manifests.
- Translation catalogs.
- Date, number, and timezone formatting.
- Localized field labels and descriptions.
- Localized post-type, block, editor, and Theme strings.
- Language fallback and active-scope resolution.

Languages do not own content definitions or rendering layout. They provide translations consumed by Core, Themes, and Modules.

### APIs and hooks

```text
GET /api/v1/languages
GET /api/v1/languages/{locale}

core.language.register
core.language.resolve
core.language.translate
core.language.format
```

### Completion gate

- Core and the editor can switch language without changing data identity.
- Missing translations use the declared fallback locale.
- Locale, date, number, and timezone formatting is tested.
- Language package activation follows package scope and dependency rules.
- Translation and formatting audits confirm no module or Theme-local duplicate locale authority exists.

## Phase 7 — Module

Modules may register:

- Post types.
- Blocks.
- Field sources.
- Dynamic values.
- Conditions.
- Templates.
- Editor panels.
- Admin menus.
- Shortcodes.
- Capability contributions.

Themes may register:

- Layouts.
- Regions.
- Block renderers.
- Templates.
- Design tokens.
- Responsive defaults.
- CSS and frontend assets.

Forms, Events, Payments, Commerce, and Directory must consume Core `field`, `post-type`, `block`, `template`, `dynamic`, and `editor` APIs.

## Phase 8 — Completion gate

Before Core is considered complete:

- Type checks pass for every workspace.
- Lint passes.
- Unit and integration tests pass.
- Migration smoke tests pass.
- OpenAPI generation and drift checks pass.
- Authorization and tenancy isolation tests pass.
- Revision conflict and replay tests pass.
- Invalid field and block-tree input tests pass.
- Module registration tests pass.
- Theme rendering tests pass.
- Desktop, tablet, mobile, preview, and frontend-editor browser evidence is captured.
- No duplicate field engine, block engine, editor, template, or condition implementation remains.
- A final Core and database DRY audit reports every table, API type, validator, repository, service, and renderer with its single authority.

## Shared Core placement

Shared code is moved to Core when two or more capabilities need the same behavior. The placement is deliberate:

| Shared capability | Pure shared package | Tenant/API Core authority | Must not remain duplicated in |
|---|---|---|---|
| Field definitions and value kinds | `packages/field` | `api/src/core/field` | Profile, Forms, Posts, Events, Payments |
| Field validation and submission processing | `packages/field` | `api/src/core/field` | Module validators and browser-only validators |
| Conditions and operators | `packages/field` | `api/src/core/conditions` | Profile, Forms, block, and Theme condition copies |
| Options, defaults, suggestions, and dynamic sources | `packages/field` | `api/src/core/dynamic` | Feature-specific query builders |
| Block schemas and block tree types | `packages/block` | `api/src/core/blocks` | Forms, Themes, and module block tables |
| Post-type definitions | `packages/core-contracts` | `api/src/core/post-type` | Module-local post registries |
| Templates and display conditions | `packages/core-contracts` | `api/src/core/template` | Theme-local template resolvers |
| Hook runtime and WordPress-shaped API | `packages/core-contracts` | `api/src/core/extensions` | Module-local hook registries for Core concepts |
| Pagination and bounded query contracts | `packages/core-contracts` | `api/src/core/pagination` | Per-feature pagination implementations |
| Revision and optimistic-lock contracts | `packages/core-contracts` | Core repositories/services | Module-local revision algorithms |
| Renderer and editor contribution contracts | `packages/ui` | Core editor registry | Feature-specific editor shells |
| AlumniCommons design tokens and responsive values | `packages/theme-alumnicommons` | Theme package | Parallel token authorities outside the owning Theme |

Pure packages must remain deterministic and tenant-agnostic. They may define types, schemas, validators, processors, and renderer contracts, but they must not query PostgreSQL, resolve authorization, or infer the active Site. The API Core layer owns tenancy, RLS context, persistence, lifecycle, authorization, and hooks.

Modules may add definitions and implementations through these Core registries. They may not fork the package, wrap it with a second authority, or bypass the Core API.
- The completed phase is committed and pushed before the next phase begins.
