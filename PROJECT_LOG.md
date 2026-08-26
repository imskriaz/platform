# Project Log

Coordination only. Claim exact ownership, preserve unrelated work, record exclusive operations, and move completed work to one recent handoff; older history stays in Git.

## Active

| Session | Ownership / status |
|---|---|
| `form-builder-gutenberg` | `FieldSchemaBuilder*`; toolbar portion blocked |
| `comment-ui` | `web/src/comments/**`, admin comment routes, comment-only API/client/admin hunks; browser/shared-cutover blocked |
| `three-extension-authorities` | Plugin/Theme/Language-related API, DB, OpenAPI, Core, registries, marketplace, admin, tests; audit active |
| `site-icon-modal-ui` | `SiteIconControl*`, `SiteConfigurationFields*`, Site-dialog integrations; shared/browser blocked |
| `user-editor-membership-ui` | `UserEditorWorkspaces*`; waits for localization ownership |
| `admin-language-memory` | Admin localization plus language/settings/admin-content surfaces; waits for shared runtime |

## Recent

| Session | Result |
|---|---|
| `markdown-token-budget-2` | All 8 tracked Markdown files reduced to 121 lines/1,210 words. Facts, links, duplicates, stale references, conflicts, diff, and skill frontmatter checked; bundled skill validator unavailable because PyYAML is absent. Delivered by this handoff's commit. |
