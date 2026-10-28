# Verified results and observations

- Resizable Admin navigation, 2026-10-28: shared AdminShell navigation now supports bounded 220–420px pointer resizing and Arrow/Home/End keyboard control, with scoped localStorage persistence per administration area. Collapsed and mobile navigation behavior remains unchanged. Focused resize tests (3/3), web typecheck, diff check, and full Web regression (652/652) pass.

- Radix admin UI parity, 2026-10-28: Core Button/Card/Input/Textarea/Checkbox/Badge controls now delegate treatment to Radix Themes with legacy API compatibility; AdminShell, workspace canvas, list/table controls, tabs, comments actions, and native-control compatibility styling share one compact authority. Added the admin inventory and structural guards. Core focused10/10, Web focused26/26, Web regression649/649, root regression123/123, UI/Web typechecks and lint pass. Authenticated route audit covered 55 admin routes at 1920/1440/1024/390 (220 checks): all status200, no horizontal overflow, Radix root present, no console/request failures after excluding Chrome cache-write noise; standalone Customiser intentionally has no shell. Client and SSR production bundles compile; Windows promotion still hits existing `.web-build-dist` → `dist` EPERM.

- Admin parity polish, 2026-10-27: shared AdminShell/AdminWorkspace/list styling now gives all Site, Network, and Platform screens a consistent compact WordPress-style hierarchy, token-based canvas spacing, page-header separation, bordered list surfaces, responsive row treatment, and touch-safe toolbar/navigation geometry. Focused admin contracts41/41, web regression647/647, web typecheck/lint, authenticated route smoke22/22 at1920/390 with no overflow/errors, and web production compilation passed. Windows promotion remained blocked by the existing `.web-build-dist` → `dist` EPERM rename; root regression122/123 retained the existing generated-API reference timeout.

- Form Builder Radix Themes trial, 2026-10-27: native default controls, tabs,
  dialogs and tokens replace builder skins; field-relative controls reveal on
  hover/focus and remain available to touch. The canvas replaces the redundant
  editor preview. Ordered CSS layers, stable settings-control identities and
  long-title wrapping preserve native interaction and mobile layout.
  Workspace2897 pass/68 opt-in skips, root123, final affected UI187/Forms184/Web647,
  types/lint and OpenAPI248 pass. Browser acceptance passes all four required
  widths, tabs/dialogs, keyboard/touch, resize/duplicate/delete and save/reload;
  console/failed requests are empty and disposable form/session cleanup passed.
  Early rendering failures and one contention-related test timeout were repaired
  or rerun serially without weakening checks. Installed tooling/caches reused;
  dependency additions took2m56s and56s. Warm development navigation measured
  250 resources/78,663 transferred bytes, not a cold-load or capacity result.
  One listener remains on3000; readiness/info/login return200. Protected data,
  other pending milestones, app-wide adoption and native mobile remain outside
  this UI trial; no production build or publication was performed.

- Development runtime, 2026-10-27: official `node tools/platform.mjs dev`
  started on127.0.0.1:3000 with the balanced profile and isolated PostgreSQL54329.
  Launcher status confirms owned web/notification worker and all dependencies ready;
  `/ready`, `/api/v1/info` and `/login` return200 locally and for the Platform
  HTTPS host context. Runtime role has neither superuser nor BYPASSRLS privileges.
  Offline protected55432 was bypassed using launch-only environment overrides;
  `.env`, protected data and application source were unchanged. Existing dependencies
  and caches reused; 61 development routes warmed in10.1s. No regression suite run
  for this runtime-only operation; other pending acceptance gates remain open.

- Dynamic development hosts, 2026-10-26: HTTP assets/documents and HMR upgrades
  check active Site URLs/aliases/redirects in the database without a restart;
  unknown hosts and failed reads deny safely. Root123, focused24 and disposable
  PostgreSQL2 pass; workspace2857 pass/66 opt-in skips, API/Web types, affected
  lint and OpenAPI248 pass. Client/SSR build/promotion/cleanup passed in30s;
  owned dev runtime restored in37s on54329/3000. Platform and ATEB login/assets
  return200; unknown Vite host returns403. Installed tooling/caches reused.
  Earlier cold-fixture and invalid-fixture attempts failed before correction;
  local read measurements (median5.3ms/p95 25ms during regression) are not scale
  acceptance. Protected live data and other pending milestones were untouched.

- Documentation cleanup, 2026-10-24: reviewed 34 Markdown files, removed obsolete
  QA history and reduced words by about 59%. The [index](docs/00-DOCUMENTATION_INDEX.md)
  routes task-focused reading; current contracts, recovery and open gates remain.
- Local-reference/anchor/table/constraint and scaffold checks pass. Root regression:
  121/121 serialized; the initial parallel run hit a scaffold typecheck timeout.
  Tests/deadlines were unchanged. Runtime/build/browser gates were not applicable
  to this documentation-only change.

Earlier acceptance is slice/revision-scoped; plans do not establish implementation
or release acceptance. Detailed history is in Git. Current tasks/ownership belong
only in [pending_log.md](pending_log.md).

- Tenant routing, 2026-10-25: configured local Platform routing as
  `https://new.alumnicommons.com`; verified TECNAA `myn.tecnaa.org` /
  `new.tecnaa.org` and ASA `myn.asalumni.com` / `new.asalumni.com` retain their
  existing Site identities. Resolver focused checks and live readback passed;
  DNS/TLS publication remains outside this repository.
- Platform identity, 2026-10-25: removed tenant-specific cleanup tooling and made
  the Platform root Site the editable identity. Migration117 stores only the
  selected Site ID; the URL remains in `sites`, and resolver/Admin navigation read
  that current row after migration. Admin Site editing and identity bootstrap
  tests pass. Protected live113 was not migrated, so its current runtime still
  uses the bootstrap environment authority until the approved migration sequence.
- Runtime check, 2026-10-25: an existing web process owns port 3000 and returns
  `/ready` 200, but `/api/v1/info` for the configured Platform host returns
  `unknown_site_url` while the configured PostgreSQL endpoint is refused. Its
  startup lock was preserved; no process was replaced or killed.
- Runtime recovery, 2026-10-25: restarted the owned development runtime against
  the isolated tenant PostgreSQL cluster on `127.0.0.1:54329`; migrations through
  00117 and the canonical seed completed. `/ready`, Platform `/api/v1/info` and
  `/login`, plus `/api/v1/info` for TECNAA, ATEB and ASA member/public hosts,
  return successfully. The protected live database and Forms-owned PostgreSQL
  cluster were left unchanged.
- Form Builder UI polish, 2026-10-25: compact semantic canvas/header, selected
  field/group cards, settings surface, Entries action hierarchy, AdminList card
  treatment and respondent error colors use shared tokens. Explicit tab-panel
  names replace dangling references without mounting inactive pages. Full
  UI182/182, Forms177/177, Web613/613 and root123/123 pass; final focused tests,
  affected types/lints, OpenAPI and catalog checks pass. The initial Web failures
  exposed three Platform identity prerequisites, now repaired while retaining
  root-Site deletion protection. Print assertions remain strict; focused checks
  use actual CSS in all appearance modes. Client/SSR compiled; Windows rejected
  directory promotion, and cleanup passed. Browser/build/resource completion
  remains unproven; current gates belong in pending work.
- Forms settings navigation, 2026-10-26: shared Core Button composition now uses
  a desktop section rail and wrapping mobile choices, decorative icons and
  token-based active states. URL/draft/save handlers are retained. Focus10,
  Forms177 and root123 tests, Forms/Web types, lint and catalogs pass using
  installed tooling/caches. Framework direction belongs in the UI polish plan;
  complete rendered acceptance remains open in pending work.
