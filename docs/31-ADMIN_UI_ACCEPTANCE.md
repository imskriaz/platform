# Admin UI acceptance

This guide owns Site address behavior and its admin acceptance scope. Shared
layout, controls, contrast and responsive rules live in
[UI rules](15-UI_EXPERIENCE_RULESET.md). Forms and tenancy retain separate gates.

## Behavior and authorities

- Site dialogs use full-width General/Address tabs with URL-addressable selection.
  Primary, Alias and Redirect values persist through migration `00083`, Site
  management transactions, OpenAPI/generated clients and the shared address model.
- Aliases retain their own route prefix; redirects use a temporary, uncached 307
  preserving path/query. Deployment primary and current session addresses remain
  available. The current address cannot be removed or converted to Redirect,
  enforced in the UI and server validation.
- Labels use gettext; shared controls, dialogs, tabs, lists and semantic Theme
  tokens own presentation. Portal controls inherit the admin palette.

## Recovery and limits

Malformed, missing, duplicate and over-limit addresses fail before writes.
Transactions serialize changes and roll back failures, including promotion
collisions. Offline/timeout/dependency failures retain the draft for explicit
retry. Hidden-tab validation reveals and focuses the invalid control. Focus
survives type changes/removal. Tenant/role checks remain service-owned.
Reboot/reconnect reads persisted configuration; routing is rechecked per request.
This slice adds no queue, upload or lease; shared resource limits still apply.

## Acceptance

Verify save/reload, real Alias/Redirect routing, current-address protection,
retained drafts on save failure, inactive-tab validation, Escape and focus at all
four required viewports and light/dark modes. Include migration/RLS/query-plan,
OpenAPI/client/catalog and affected shared-control checks before rendered
acceptance. Remove only owned temporary addresses and auth afterward.

The scoped Site address/admin audit was accepted; detailed historical receipts
remain in Git. New changes require the [engineering gates](28-ENGINEERING_RULES.md),
with evidence under ignored `output/playwright/` and `output/admin-*`.
