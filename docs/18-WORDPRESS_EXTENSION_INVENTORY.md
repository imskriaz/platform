---
type: Architecture
title: WordPress-style extension inventory
status: target
---

# WordPress-style extension inventory

This is the implementation inventory for the AlumniCommons extension model. It follows the WordPress action/filter, menu, widget, and shortcode concepts, while keeping the Node.js runtime asynchronous and preserving server-side authorization, tenancy, field validation, and safe rendering. WordPress treats actions as event callbacks and filters as value transformations; `add_action()` and `add_filter()` use priority ordering, and `apply_filters()` returns the transformed value. See the official [Hooks handbook](https://developer.wordpress.org/apis/hooks/), [action reference](https://developer.wordpress.org/apis/hooks/action-reference/), [filter reference](https://developer.wordpress.org/apis/hooks/filter-reference/), and [Plugin API function reference](https://developer.wordpress.org/reference/functions/add_action/).

## Compatibility rules

| WordPress concept | AlumniCommons contract |
|---|---|
| Hook name | Same lowercase string name where listed below; Core names are declared and typed, and package names are constrained to the package namespace. |
| Callback | A typed TypeScript function. Callback arguments are the declared tuple; no positional argument is inferred from an untyped value. |
| Priority | Integer, default `10`; lower values run first and ties preserve registration order. |
| `accepted_args` | Accepted by the public WordPress-shaped registration function and validated against the declared argument tuple. |
| Action return | `Promise<void>` because callbacks may be asynchronous; callback return values are ignored, matching WordPress action semantics. |
| Filter return | `Promise<T>` containing the same declared value type after every filter runs. A filter must return its value. |
| Registration time | Boot only. Registries freeze before traffic or browser rendering. |
| Removal | Only before freeze and only by the registering package or Core. Runtime code cannot mutate the registry. |
| Failure | A callback failure fails the enclosing operation unless the hook is explicitly declared as a post-commit notification hook, whose failure is contained and logged. |
| HTML injection | Server callbacks never concatenate untrusted HTML. Frontend injection uses React components in declared regions; a future trusted-markup type must be created by Core sanitization. |

The public compatibility names are snake_case. The internal typed API keeps the existing camelCase methods (`addAction`, `applyFilters`, and so on) so TypeScript code can use either form without a second registry.

## Function inventory

### Actions and filters

| WordPress name | Input | Output | Status |
|---|---|---|---|
| `add_action` | `(hook_name, callback, priority?, accepted_args?)` | `boolean` registration result | implemented in the typed hook runtime |
| `remove_action` | `(hook_name, callback, priority?)` | `boolean` | implemented |
| `do_action` | `(hook_name, ...args)` | `Promise<void>` | implemented |
| `has_action` | `(hook_name, callback?)` | `number \| false` | implemented |
| `did_action` | `(hook_name)` | `number` | implemented |
| `doing_action` | `(hook_name?)` | `boolean \| string` | implemented |
| `current_action` | `()` | `string \| undefined` | implemented |
| `remove_all_actions` | `(hook_name?)` | `void` | implemented before freeze |
| `add_filter` | `(hook_name, callback, priority?, accepted_args?)` | `boolean` registration result | implemented in the typed hook runtime |
| `remove_filter` | `(hook_name, callback, priority?)` | `boolean` | implemented |
| `apply_filters` | `(hook_name, value, ...args)` | `Promise<T>` | implemented |
| `apply_filters_ref_array` | `(hook_name, args[])` | `Promise<args[0]>` | implemented with tuple typing |
| `has_filter` | `(hook_name, callback?)` | `number \| false` | implemented |
| `doing_filter` | `(hook_name?)` | `boolean \| string` | implemented |
| `current_filter` | `()` | `string \| undefined` | implemented |
| `remove_all_filters` | `(hook_name?)` | `void` | implemented before freeze |

### Declared Core hook names

These are the first stable names exposed by Core. Each name must have a typed value/argument definition before it is executable; package code cannot create an undeclared Core hook at runtime.

| Hook | Kind | Value/arguments |
|---|---|---|
| `core.posts.public.list` | filter | Published post page, tenant, bounded list input |
| `core.notifications.inbox.list` | filter | Notification page, tenant, principal, bounded list input |
| `core.notifications.inbox.state_changed` | action | Tenant, principal, notification ID, new status |
| `core.posts.created` | action | Created post, tenant, actor |
| `core.posts.updated` | action | Updated post, tenant, actor |
| `core.posts.deleted` | action | Deleted post ID, tenant, actor |
| `core.field.schema.before_validate` | filter | Field schema and Core field context before validation |
| `core.field.schema.validated` | action | Validated field schema and Core field context |
| `core.field.values.before_validate` | filter | Submitted field answers, schema, and Core field context |
| `core.field.values.validated` | action | Normalized field answers, schema, and Core field context |
| `core.field.conditions.evaluate` | filter | Conditional impacts, field, values, and Core field context |
| `core.field.source.records` | filter | Bounded option/suggestion source records and Core field context |
| `core.field.state.resolve` | filter | Effective field state and audience context |
| `core.field.default.resolve` | filter | Resolved default value and source records |
| `core.field.autofill.resolve` | filter | Auto-fill mapping and source record |
| `core.admin.posts.get` | filter | Authorized admin post and tenant/actor |
| `core.admin.posts.list` | filter | Authorized admin post page and tenant/actor/input |
| `core.admin.posts.editor_options` | filter | Post editor options and tenant/actor/input |
| `core.admin.posts.types` | filter | Authorized post-type page and tenant/actor |
| `core.admin.terms.list` | filter | Authorized term page and tenant/actor/input |
| `core.users.list` | filter | User page and tenant/actor/input |
| `core.networks.list` | filter | Network page and tenant/actor/input |
| `core.languages.list` | filter | Active language list and tenant |
| `core.field.list` | filter | Field-group page and tenant/input |
| `profile.fields.platform.get` | filter | Platform Profile schema and tenant/actor |
| `profile.fields.network.get` | filter | Network Profile schema and tenant/actor |
| `profile.fields.platform.updated` | action | Updated Platform Profile schema and tenant/actor |
| `profile.fields.network.updated` | action | Updated Network Profile schema and tenant/actor |
| `core.settings.site.get` | filter | Site settings and resolved tenant |
| `core.settings.network.get` | filter | Network settings and resolved tenant |
| `core.packages.list` | filter | Package page, request context, scope, and query |
| `core.packages.get` | filter | Package detail, request context, scope, and key |
| `core.packages.state.before_update` | filter | Validated package state command before persistence |
| `core.packages.state.updated` | action | Authoritative package state after persistence |
| `core.block.types` | filter | Compiled block type page |
| `core.block.tree` | filter | Authorized Site block tree, tenant, actor, post, and post type |
| `core.block.before_validate` | filter | Submitted block tree before validation |
| `core.block.before_save` | filter | Validated block tree before persistence |
| `core.block.render` | filter | Public block tree before Theme rendering |
| `core.block.validated` | action | Validated block tree before persistence |
| `core.block.saved` | action | Persisted block tree after the transaction |

The exact TypeScript definitions remain the source of truth in `api/src/core/extensions/core-hooks.ts`; this table is the developer inventory and must be updated with every new declaration.

### WordPress-shaped presentation hooks

These names describe frontend regions. They are not server string concatenation points. The host invokes the corresponding typed React region with the active Theme, current Site context, route, and authorized package contributions.

| Hook | Region |
|---|---|
| `wp_body_open` | immediately inside the public document root |
| `wp_head` | public document head metadata/style contribution |
| `wp_footer` | immediately before the public document root closes |
| `admin_head` | admin document head |
| `admin_notices` | authorized notice region above admin content |
| `admin_menu` | admin menu registration phase; package callbacks use `add_menu_page(page_title, menu_title, capability, menu_slug, callback, icon_url, position)` and `add_submenu_page(parent_slug, page_title, menu_title, capability, menu_slug, callback)` |
| `admin_enqueue_scripts` | admin asset registration phase |
| `login_header` | login frame before fields |
| `login_footer` | login frame footer |
| `widgets_init` | widget registration phase |
| `dynamic_sidebar_before` | before a declared Theme widget region |
| `dynamic_sidebar_after` | after a declared Theme widget region |
| `the_content` | content component filter, typed as a content model rather than raw HTML |
| `render_block` | block/component render filter, typed as a render contribution |

### Admin menu functions

| Function | Input | Output |
|---|---|---|
| `add_menu_page` | `(page_title, menu_title, capability, menu_slug, callback?, icon?, position?)` | stable menu key |
| `add_submenu_page` | `(parent_slug, page_title, menu_title, capability, menu_slug, callback?)` | stable submenu key |
| `remove_menu_page` | `(menu_slug)` | `boolean` |
| `remove_submenu_page` | `(parent_slug, menu_slug)` | `boolean` |
| `menu_page_url` | `(menu_slug, echo?)` | URL or `undefined` |
| `add_options_page` | WordPress convenience signature | `add_menu_page` result under the Settings parent |
| `add_management_page` | WordPress convenience signature | `add_menu_page` result under the Tools parent |

Admin menu callbacks are retained as typed package registrations for the host route surface; the current shell navigates to the canonical menu URL and does not execute arbitrary callback output inside the shell. A callback cannot grant its own capability; the host filters the contribution through the current Platform, Network, or Site authorization before it appears or routes.

### Core block APIs

| API | Contract |
|---|---|
| `GET /blocks/types` | Frozen Core and package block type definitions |
| `GET /posts/{post_id}/blocks` | Published public block tree for the resolved Site |
| `GET /admin/posts/{post_id}/blocks` | Authorized Site block tree |
| `PUT /admin/posts/{post_id}/blocks` | Revision-safe, bounded tree replacement using the shared `page_block` authority |

### Comment APIs

| API | Contract |
|---|---|
| `GET/POST /posts/{post_id}/comments` | Bounded public thread reads and retry-safe submissions when the post type supports comments |
| `GET /posts/{post_id}/comments/updates` | Bounded incremental moderation and thread updates |
| `PATCH /comments/{comment_id}` | Time-bounded owner editing with revision checks |
| `PUT/DELETE /comments/{comment_id}/reaction` | One typed reaction per actor and comment |
| `PUT/DELETE /comments/{comment_id}/subscription` | Independently mutable reply/thread notification preference |
| `GET/PATCH/DELETE /admin/comments/{comment_id}` | Authorized detail, editing, and lifecycle management |
| `PATCH /admin/comments/{comment_id}/moderation` | Explicit pending, approved, spam, or Trash moderation |
| `PUT/DELETE /admin/comments/{comment_id}/meta` | Administrator-only non-queryable comment extensions |

The implemented comment core adopts the relevant wpDiscuz interaction model—bounded threaded replies, moderation, reactions, subscriptions, attachments, and incremental updates—without introducing a second comment authority or allowing presentation features to bypass Site, Post, role, or asset validation. Core hooks cover public listing, pre-submit filtering, submission, editing, moderation, and deletion.

### Featured media APIs

| API | Contract |
|---|---|
| `GET /admin/posts/{post_id}/featured-media` | Reads the Post's canonical presentation and ordered media items |
| `PUT /admin/posts/{post_id}/featured-media` | Revision-safe replacement for single, gallery, or slideshow presentation |
| `DELETE /admin/posts/{post_id}/featured-media` | Revision-safe removal without deleting referenced assets |

Featured media extends the familiar Post thumbnail concept instead of creating parallel image metadata. A supporting post type exposes the editor panel through its `thumbnail` support flag. The bounded ordered items reference same-Site active image or video assets, support captions and focal points, and allow an image poster for video. The Media Library remains the sole media metadata and byte authority.

### Theme block renderer contract

Themes own block presentation through `@alumnicommons/ui/block-theme`:

| Contract | Purpose |
|---|---|
| `createBlockTheme(theme_key, register)` | Creates one immutable Theme renderer definition |
| `register_block_renderer(block_type, render)` | Maps a Core or package block type to Theme UI |
| `createBlockThemeRegistry(theme)` | Builds the active Theme renderer lookup |
| `renderBlockTree(tree, context, renderers)` | Renders bounded, validated block trees without allowing unregistered block output |
| `BlockInspector` | Renders a block’s `editor_schema` through the shared Field `SchemaForm` |
| `applyBlockCommand` / `applyBlockCommands` | Applies immutable insert, update, move, and subtree-delete editor operations; server validation and revision checks remain authoritative |

Each Core `BlockTypeDefinition` may expose `editor_schema.groups`. Those groups are the canonical Field definitions from `@alumnicommons/field`; block-specific control models are not permitted.
Block renderer visibility conditions use the same `matchesConditionGroup` operator processor as fields. A renderer receives bounded `context.values` and may only hide a block through validated `match`, `rules`, and `visible` condition entries in its content.

### Widget functions

| Function | Input | Output |
|---|---|---|
| Theme `widgetAreas` | bounded location definitions with `id` and label | compiled declaration |
| Core Widget manager | durable ordered placement for an active Theme area | target |
| `is_active_sidebar` | `(sidebar_id, context)` | target |
| `dynamic_sidebar` | `(sidebar_id, context)` | implemented by `ThemeWidgetArea` for compiled contributions |
| `wp_register_sidebar_widget` | namespaced widget key, Theme area ID, render callback, priority | implemented during package registration |
| `wp_unregister_sidebar_widget` | `(widget_id)` | `void` |
| `wp_register_widget_control` | widget key and settings callback | `void` |
| `wp_unregister_widget_control` | `(widget_id)` | `void` |

Themes declare the available regions. Modules register widgets for those regions. The current compiled registry validates namespace, bounds, ordering, and render isolation. Lifecycle- and authorization-filtered public contribution projection plus durable administrator placement remain required before third-party frontend widget delivery is enabled.

### Shortcode functions

| Function | Input | Output |
|---|---|---|
| `add_shortcode` | `(tag, callback)` | `void` | implemented during package registration |
| `remove_shortcode` | `(tag)` | `boolean` | implemented during package registration |
| `remove_all_shortcodes` | `()` | `void` | implemented during package registration |
| `shortcode_exists` | `(tag)` | `boolean` |
| `has_shortcode` | `(content, tag)` | `boolean` |
| `do_shortcode` | `(content, registry, context, tags?)` | `ReactNode` | bounded paired and self-closing tags |
| `strip_shortcodes` | `(content, registry, tags?)` | plain content model |
| `shortcode_atts` | `(defaults, supplied, shortcode?)` | merged typed attributes |
| `get_shortcode_tags` | `()` | readonly registered tag list |

Shortcode tags are package-namespaced (`forms.registration`, `core.posts`, or `module-key.tag`), have bounded attribute and nesting depth, and resolve to Theme-renderable components. Shortcodes cannot execute JavaScript, issue arbitrary database queries, bypass authorization, or emit unsanitized HTML.

## Package registration inventory

Every module, Theme, and language has one compiled registration entry point. A module registration may provide:

- its manifest and role/capability contribution;
- a scoped server hook registrar;
- frontend admin-menu contributions;
- public Theme region and widget contributions;
- shortcodes;
- API operation IDs and generated client hooks; and
- lifecycle-aware activation metadata.

The host validates package ownership, namespace, API versions, supported scopes, duplicate keys, menu/shortcode/widget identifiers, and exactly one default Theme before freezing registries. Runtime requests still re-check lifecycle activation and authorization.

## Performance contract

WordPress-like names describe the extension boundary; they do not require WordPress’s global mutable runtime. The implementation keeps the hot path bounded:

- package code is compiled and imported once at boot; there is no directory scan, runtime package loading, or database-backed callback lookup;
- each hook, region, menu, sidebar, widget, and shortcode is indexed in a `Map`, so dispatch starts with O(1) lookup;
- priority ordering is performed once while the registry is built, never on every request or render;
- callback counts, callback duration, request bodies, shortcode input, attribute count, nesting, and rendered contribution counts are bounded;
- frozen registries make dispatch read-only after boot and avoid locks or per-request mutation;
- Core does not expose a catch-all `all` hook on critical paths; packages subscribe to declared names so unrelated callbacks are not invoked;
- lifecycle activation and authorization are checked at the resource boundary, then only active, authorized contributions are passed to rendering; and
- a Theme renders its own layout directly, while extension regions render only the small contribution list for that region.

The performance acceptance evidence belongs with the affected package tests and query-plan checks. A new extension point must state its lookup path, bound, failure behavior, and expected contribution count before it is added to the inventory.

## Inventory status

The typed Core action/filter runtime and versioned Site Theme slots are implemented. The remaining rows marked target are deliberately not represented by ad-hoc callbacks; they will be added to the single registries and contracts described here, with tests for argument shape, return values, ordering, freeze behavior, activation, authorization, and failure containment.
