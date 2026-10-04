# Admin UI acceptance

Accepted slice: Site address management and shared admin layout, controls, theme
contrast, and responsive behavior. Root owns schema, contracts, routing and final
acceptance; UI agents completed bounded shared/component audits. Separate Form
builder product work and tenancy/performance changes retain their own acceptance.

## Behavior and authorities

- Site dialogs use full-width General/Address tabs with URL-addressable selection.
  Primary, Alias and Redirect values persist through migration `00083`, Site
  management transactions, OpenAPI/generated clients and the shared address model.
- Aliases retain their own route prefix; redirects use a temporary, uncached 307
  preserving the requested path and query. The deployment primary and current
  session address remain available. The current address has no removal action;
  server validation also rejects removal or conversion to Redirect.
- Technical root-protection copy is removed. New labels use the gettext authority.
  Shared controls, dialogs, tab strips, lists and theme tokens own presentation;
  portal controls receive the same palette as the admin shell.

## Recovery and limits

Malformed, missing, duplicate and over-limit addresses fail before writes.
Transactions serialize Site changes and roll back failures, including promotion
collisions. Offline/timeout/dependency failures retain the draft for an explicit
retry. Hidden-tab validation reveals and focuses the invalid control. Keyboard
focus survives type changes and removal. Tenant/role checks remain service-owned.
Reboot/reconnect reads persisted configuration; routing is rechecked per request.
No new queue, storage upload, lease or background retry is introduced, so their
capacity/expiry cases do not apply. Existing shared resource gates remain required.

## Evidence (2026-10-04)

- Focused checks preceded the complete regression: root 67/67; workspace 1,801
  passed, zero failed and 29 environment skips. PostgreSQL-enabled API 1,139/1,139
  then covered database acceptance without skips. Final web palette regression
  passed 416/416. Types and lint passed.
- Migration smoke passed through `00083` in a disposable database. Query plans
  passed the 250 ms budget. OpenAPI/client and gettext generation checks passed.
- Playwright reused one authenticated context: 55 admin routes, 440 light/dark
  captures across 1920×1080, 1440×900, 1024×768 and 390×844, with no HTTP errors,
  console errors or horizontal overflow. Additional existing Form editor/response
  and User editor views passed all four sizes. Navigation cancellation produced
  only expected `ERR_ABORTED` requests; no unexpected request failure remained.
- Address acceptance covered save/reload, real Alias/Redirect routing, forbidden
  current-address removal, offline-style save failure retaining values, inactive-tab
  validation, Escape and keyboard focus. Temporary test addresses were removed.
  Final notice/control palette changes received another four-viewport pass.

Reproducible evidence is ignored under `output/playwright/` and `output/admin-*`.
The launcher serves the development UI; a production deployment/build was not
requested. Durable completion rules are in `AGENTS.md` and the UI guide.
