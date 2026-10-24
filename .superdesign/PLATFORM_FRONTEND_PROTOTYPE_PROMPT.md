# Platform frontend prototype brief

Design a high-fidelity connected frontend prototype for the public/member Site and Site,
Network and Platform administration. This is a design deliverable, not application
code or evidence of implemented routes/features. Before designing, reconcile this
route brief with current registrations and the [documentation index](../docs/00-DOCUMENTATION_INDEX.md).
Current product contracts override this snapshot.

## Product and presentation

- Networks contain Sites. Site owns content/appearance and Site-scoped operations;
  Network owns Sites/people/profile/membership structures; Platform manages global
  inventory, Networks/subscriptions and operator tools. Actions follow capabilities.
- Plugins, Themes and Languages have separate lifecycle/availability states.
  Public/member presentation uses the active Theme; admin uses a shared compact
  publishing shell. Community presentation is professional and content-led.
- Reuse the typed Site Design System, semantic primitives, shared responsive canvas
  and light/dark/system modes. Apply [UI rules](../docs/15-UI_EXPERIENCE_RULESET.md)
  and [rendered acceptance](../docs/28-ENGINEERING_RULES.md#ui-and-design), including
  touch targets, keyboard, reduced motion, long Bangla labels and all four widths.
- Site style groups: colors, text, spacing, layout, corners/borders, buttons/fields,
  cards/navigation and animation. Show Default/Custom and Use default; keep internal
  schema/token/tenant terminology out of customer copy.
- Translation fallback is explicit and read-only until saved in the selected
  language. Preview stays draft-only; content edits use the canonical editor.

## Route templates

Cover every listed route through a connected representative screen or a named
variant of its reusable template. Routes below describe the requested prototype;
verify implementation/permission support before exposing real controls.

| Surface | Routes and required workflow |
| --- | --- |
| Public/member home | `/`: active Theme header/navigation/feed; member account controls or visitor sign-in. |
| Published content | `/[...sitePath]`: Page/Post/archive/search/author/category/tag/not-found variants, localization and empty results; no invented directory/content product. |
| Authentication | `/login`: phone/email, password/OTP availability, country input, password reveal, six-cell code, resend timer, challenge expiry/restart and recovery. |
| Notifications | `/notifications`: unread/all, mark read, pagination, loading/empty/retry. |
| Forms | `/forms/[formId]`: typed/conditional fields, validation, pending, success, replay-safe retry and unavailable. |
| Admin shell | `/admin/**`: scope/Site identity, view-Site, language/appearance/help/notifications/user menu, grouped accessible navigation, responsive drawer and full working canvas. |
| Site dashboard | `/admin`: metrics and Posts/Pages/Media/Settings actions with unavailable/loading states. |
| Content lists | `/admin/posts`, `/admin/pages`, dynamic Post types; search/filter/sort/locale/selection/bulk actions/pagination/trash. Taxonomies: `/admin/posts/categories`, `/admin/posts/tags`. |
| Content editor | `/admin/posts/new`, `/admin/posts/[postId]`, `/admin/pages/new`, `/admin/pages/[postId]`: title/permalink, blocks, status/publish, featured media, taxonomy, excerpt, language, parent/order, distribution, fields and revisions. |
| Blocks | Shared insert/select/edit/move/duplicate/delete/transform/undo/redo, keyboard alternative, responsive preview, explicit Markdown import and unavailable-Plugin preservation. Mobile uses drawers/sheets. |
| Media/comments | `/admin/media`: grid/list, search/upload/progress/retry/picker/details. `/admin/comments`: moderation status, thread context and bulk actions. |
| Forms admin | `/admin/forms`, `/admin/forms/[formId]`, `/admin/forms/[formId]/submissions`: create, compact builder/inspector/settings, conditional rules, preview/PDF, publish and Entries/detail/export. Follow the [Forms contract](../docs/29-FORM_BUILDER_PLAN.md). |
| People/roles | `/admin/users`, `/admin/users/[userId]`, `/admin/roles`, `/admin/roles/[roleKey]`: scoped assignment/capabilities, inherited state, consequences and safe save. |
| Extensions | `/admin/plugins`, `/admin/themes`, `/admin/languages`: release/dependency/installed/update/error states, parent availability, settings, enable/activate/update and Theme preview. |
| Site setup | `/admin/post-types`, `/admin/post-fields`, `/admin/connections`: registered types, typed schemas, provider setup/reconnect/disconnect or useful empty state. |
| Site settings | `/admin/settings` and writing/reading/discussion/media/privacy/language/permalinks sections: compact values/consequences, one Save, validation/conflict/retry. |
| Customiser | `/admin/customiser`: desktop settings/live preview, one mobile scroll surface, one-open section stack, editable preview URL, viewport tools, selection handoff, reset and explicit Save/Publish. Sections: identity/Theme/appearance/style/navigation/widgets/Site pages. |
| Network | `/admin/network` dashboard; `/sites`, `/users`, `/users/[userId]`, `/roles`, `/roles/[roleKey]`, `/member-types`, `/profile-fields`, `/membership-plans`, `/memberships`, `/plugins`, `/themes`, `/languages`, `/settings`, `/settings/notifications` under that prefix. Shared list/detail/settings templates and inherited availability. |
| Platform | `/admin/platform` dashboard; `/networks`, `/sites`, `/users`, `/users/[userId]`, `/roles`, `/roles/[roleKey]`, `/member-types`, `/profile-fields`, `/plugins`, `/themes`, `/languages`, `/network-subscriptions`, `/settings`, `/settings/notifications` under that prefix. |
| Operations | `/admin/platform/tasks`: status/filter/attempts/worker health/safe retry. `/admin/platform/database`: bounded read-oriented grid/search/filter/pagination; no arbitrary SQL console. |

## Connected flows

1. Visitor home → email/phone sign-in → password/OTP → member home → read notification.
2. Pages → new Page → configure blocks/media → desktop/mobile preview → save/publish → public Page.
3. Edit → revision conflict → informed reload/discard recovery without silent overwrite.
4. Customiser → identity/style → another preview URL → element selection → reset → save.
5. Forms → create → add/reorder/configure → preview/publish → public submit → Entries.
6. Network plans → eligibility → membership status/expiry → safe update.
7. Platform extension → Network availability → Site activation/settings/contribution.
8. Failed task → safe attempt details → authorized retry → pending/running/result.

## Components, states and deliverables

Build reusable Site/Admin shells, list/detail/editor/settings templates and field,
menu/dialog/sheet/media/notice controls. Use one primary action, concise copy,
visible consequences, labelled icons and safe back/cancel/retry behavior. Hide
unauthorized actions where appropriate and provide permission states.

Include loading/empty/active, validation, denied access, dependency outage,
conflict, unsaved/saving/saved, success, destructive confirmation, no results and
long localized content. Important failures cannot rely only on toasts. Preserve
responsive wrapping, hierarchy and focus; avoid page overflow/nested-scroll traps.

Deliver a semantic design-system page, reusable shells/templates, all eight
clickable flows and meaningful state variants at desktop/tablet/mobile widths.
Annotate major regions with their shared contract. Resolve inconsistencies in
shared primitives. Obtain prototype approval before application implementation; do
not imply unsupported backend behavior or invent parallel settings/content stores.
