# Route map

Routing is file-based through the Next.js App Router. All pages use `web/src/app/layout.tsx`; `/admin/**` additionally uses `web/src/app/admin/layout.tsx`. There is no separate router configuration file.

| Route | Page component | Layout |
|---|---|---|
| `/admin/comments` | `web/src/app/admin/comments/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/customiser` | `web/src/app/admin/customiser/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/forms/[formId]` | `web/src/app/admin/forms/[formId]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/forms/[formId]/submissions` | `web/src/app/admin/forms/[formId]/submissions/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/forms` | `web/src/app/admin/forms/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/languages` | `web/src/app/admin/languages/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/media` | `web/src/app/admin/media/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/languages` | `web/src/app/admin/network/languages/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/member-types` | `web/src/app/admin/network/member-types/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/membership-plans` | `web/src/app/admin/network/membership-plans/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/memberships` | `web/src/app/admin/network/memberships/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network` | `web/src/app/admin/network/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/plugins` | `web/src/app/admin/network/plugins/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/profile-fields` | `web/src/app/admin/network/profile-fields/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/roles/[roleKey]` | `web/src/app/admin/network/roles/[roleKey]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/roles` | `web/src/app/admin/network/roles/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/settings/notifications` | `web/src/app/admin/network/settings/notifications/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/settings` | `web/src/app/admin/network/settings/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/sites` | `web/src/app/admin/network/sites/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/themes` | `web/src/app/admin/network/themes/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/users/[userId]` | `web/src/app/admin/network/users/[userId]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/network/users` | `web/src/app/admin/network/users/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin` | `web/src/app/admin/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/pages/[postId]` | `web/src/app/admin/pages/[postId]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/pages/new` | `web/src/app/admin/pages/new/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/pages` | `web/src/app/admin/pages/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/database` | `web/src/app/admin/platform/database/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/languages` | `web/src/app/admin/platform/languages/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/member-types` | `web/src/app/admin/platform/member-types/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/network-subscriptions` | `web/src/app/admin/platform/network-subscriptions/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/networks` | `web/src/app/admin/platform/networks/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform` | `web/src/app/admin/platform/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/plugins` | `web/src/app/admin/platform/plugins/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/profile-fields` | `web/src/app/admin/platform/profile-fields/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/roles/[roleKey]` | `web/src/app/admin/platform/roles/[roleKey]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/roles` | `web/src/app/admin/platform/roles/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/settings/notifications` | `web/src/app/admin/platform/settings/notifications/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/settings` | `web/src/app/admin/platform/settings/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/sites` | `web/src/app/admin/platform/sites/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/themes` | `web/src/app/admin/platform/themes/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/users/[userId]` | `web/src/app/admin/platform/users/[userId]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/platform/users` | `web/src/app/admin/platform/users/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/plugins` | `web/src/app/admin/plugins/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/posts/[postId]` | `web/src/app/admin/posts/[postId]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/posts/categories` | `web/src/app/admin/posts/categories/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/posts/new` | `web/src/app/admin/posts/new/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/posts` | `web/src/app/admin/posts/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/posts/tags` | `web/src/app/admin/posts/tags/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/roles/[roleKey]` | `web/src/app/admin/roles/[roleKey]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/roles` | `web/src/app/admin/roles/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/settings/language` | `web/src/app/admin/settings/language/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/settings` | `web/src/app/admin/settings/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/settings/permalinks` | `web/src/app/admin/settings/permalinks/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/themes` | `web/src/app/admin/themes/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/users/[userId]` | `web/src/app/admin/users/[userId]/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/admin/users` | `web/src/app/admin/users/page.tsx` | `web/src/app/layout.tsx` + `web/src/app/admin/layout.tsx` |
| `/forms/[formId]` | `web/src/app/forms/[formId]/page.tsx` | `web/src/app/layout.tsx` |
| `/login` | `web/src/app/login/page.tsx` | `web/src/app/layout.tsx` |
| `/notifications` | `web/src/app/notifications/page.tsx` | `web/src/app/layout.tsx` |
| `/` | `web/src/app/page.tsx` | `web/src/app/layout.tsx` |

## Key page summaries

- `/login`: resolves direct and browser-handoff authentication, then renders the Community Theme authentication frame with phone/email and password/one-time-code options.
- `/`: public or authenticated member home, rendered through the active Site Theme and shared Site chrome.
- `/notifications`: authenticated notification center within the member Site shell.
- `/forms/[formId]`: member-facing form runtime using the active Site Theme's form adapter.
- `/admin`: role-aware Site administration dashboard.
- `/admin/network`: Network administration dashboard.
- `/admin/platform`: Platform administration dashboard.
