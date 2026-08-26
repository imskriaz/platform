# Project Log

Coordination only. Claim exact ownership, preserve unrelated work, record exclusive operations, and move completed work to one recent handoff; older history stays in Git.

## Active

| Session | Ownership / status |
|---|---|
| `dead-code-cleanup` | `web/src/components/admin-v2/surfaceRoles.ts` and `web/src/components/admin-v2/surfaceRoles.test.mts`; removing an unreferenced role-projection abstraction and its isolated tests. |
| `extension-lifecycle-and-manifests` | Core now owns JSON manifest contracts and shared lifecycle policy: parent availability gates child visibility, Plugins/Languages activate at Network or Site, and Themes activate only at Site. Verification is in progress. |

## Recent

| Session | Result |
|---|---|
| `three-extension-authorities` | Moved `build-plugin-marketplace.test.mjs` into Core with its `yauzl` test dependency, removed the Plugin-local test/dependency, flattened Bangla Gettext catalogs into the Language root, isolated compiled Plugin Core-hook registrations by owner, and enabled registered extension admin menus across Site, Network, and Platform shells. Updated manifest asset paths, Core/Marketplace validators, generators, and Language checks; Plugin, Theme, Language, Marketplace, API language/hook tests, admin navigation tests, and typechecks pass. |
| `three-extension-authorities` | Completed the definition-driven extension framework audit: moved generic Plugin bundling and Theme token generation into Core, removed extension-local script folders, moved all physical manifests to neutral `manifest.json`, renamed Marketplace archive/install markers, and made Core own the Theme manifest contract/default resolution. Verification: workspace typecheck 14/14, production build 15/15, API 480 passed/6 expected skips plus OpenAPI 162/162, root tools 39/39, Plugin 36/36, Theme/Language checks, Marketplace client 6/6. |
| `three-extension-authorities` | Replaced Package/Module product authorities with separate Plugin, Theme, and Language registries, folders, routes, manifests, lifecycle/install contracts, Marketplace tables, WordPress-style Theme/Gettext assets, Core extension APIs, and admin surfaces. Added strict family archive validation and persisted Marketplace Language locale/flag metadata. Verification: workspace typecheck 14/14, build 15/15, API tests 480 passed/6 expected skips, web 256/256, Marketplace 13/13, Marketplace client 4/4, Plugin 36/36, Language and Theme checks passed, root tools 39/39, OpenAPI parity 162/162; migration smoke test remains unavailable without `MIGRATION_DATABASE_URL`, browser acceptance unavailable because the authenticated site was blocked by Chrome and SmartOffice returned HTTP 502. |
| `three-extension-authorities` | Stability hardening: shared identity/dependency validation is now runtime-safe and used by Plugin/Theme/Language registries; Marketplace artifact reads, marker parsing, and installed-entry checks fail with typed errors instead of leaking filesystem exceptions. Verification: extensions 2/2, API 480 passed/6 expected skips, API typecheck, Marketplace client 4/4 and typecheck. |
| `three-extension-authorities` | Standards hardening: Core Gettext generation now supports contexts, plural entries, catalog-specific `Plural-Forms`, strict indexed translations, deterministic MO output, and canonical locale/project validation. Archive inspection distinguishes files from directories and has typed missing-artifact coverage. Verification: i18n 3/3, Language 1/1, Marketplace client 6/6 plus typecheck, full workspace typecheck 14/14. |
