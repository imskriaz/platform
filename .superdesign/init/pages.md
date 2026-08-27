# Key page dependency trees

Trees include local UI-touching imports recursively. Package-internal implementation files are included when they materially define rendering.

## `/login` — member sign-in

Entry: `web/src/app/login/page.tsx`

Dependencies:

- `web/src/app/login/page.tsx`
  - `web/src/components/auth/LoginExperience.tsx`
    - `web/src/components/auth/OtpCodeInput.tsx`
    - `web/src/themes/useSiteTheme.ts`
      - `web/src/themes/registry.ts`
        - `themes/community/src/theme.tsx`
        - `themes/twentytwentyfive/src/theme.tsx`
    - `core/ui/src/primitives.tsx`
      - `core/ui/src/utils.ts`
    - `core/ui/src/dialog.tsx`
      - `core/ui/src/utils.ts`
  - `web/src/components/SitePathProvider.tsx`
    - `web/src/lib/sitePath.ts`
  - `web/src/lib/siteApplicationURL.ts`
    - `web/src/lib/safeLocalPath.ts`
  - `web/src/lib/safeLocalPath.ts`
- Global shell and styles:
  - `web/src/app/layout.tsx`
    - `web/src/app/providers.tsx`
      - `web/src/components/SitePathProvider.tsx`
      - `web/src/components/PublicLocalization.tsx`
  - `web/src/app/globals.css`
  - `themes/community/tokens.css`

## `/` — public/member home

Entry: `web/src/app/page.tsx`

Dependencies:

- `web/src/app/page.tsx`
  - `web/src/components/SiteChrome.tsx`
    - `web/src/components/WebsiteNotFound.tsx`
    - `web/src/components/admin-v2/adminLocalization.tsx`
    - `web/src/components/SitePathProvider.tsx`
    - `web/src/extensions/registry.ts`
    - `web/src/lib/siteNavigation.ts`
    - `web/src/themes/registry.ts`
    - `web/src/themes/useSiteTheme.ts`
  - `web/src/components/SitePathProvider.tsx`
  - `web/src/extensions/registry.ts`
  - `web/src/lib/dateFormat.ts`
  - `core/ui/src/states.tsx`
  - `core/ui/src/site-extension-renderer.tsx`
  - active Theme `theme.tsx` implementation

## `/notifications` — notification center

Entry: `web/src/app/notifications/page.tsx`

Dependencies:

- `web/src/app/notifications/page.tsx`
  - `web/src/components/notifications/NotificationsPage.tsx`
    - `web/src/components/notifications/NotificationCenter.tsx`
      - `web/src/components/notifications/NotificationItems.tsx`
      - `web/src/components/notifications/model.ts`
    - `web/src/components/SiteChrome.tsx`
    - `web/src/components/SitePathProvider.tsx`
    - `core/ui/src/states.tsx`

## `/admin/customiser` — Site identity and design system

Entry: `web/src/app/admin/customiser/page.tsx`

Dependencies:

- `web/src/app/admin/customiser/page.tsx`
  - `web/src/components/admin-v2/AdminEntry.tsx`
    - `web/src/components/admin-v2/CustomiserWorkspace.tsx`
      - `web/src/components/admin-v2/Accordion.tsx`
      - `web/src/components/admin-v2/AssetPickerDialog.tsx`
      - `web/src/components/admin-v2/settingsFieldDefinitions.ts`
      - `web/src/components/SitePathProvider.tsx`
      - `core/ui/src/form-adapters.tsx`
      - `core/ui/src/primitives.tsx`
      - `core/ui/src/states.tsx`
- Global shell and styles:
  - `web/src/app/layout.tsx`
  - `web/src/app/admin/layout.tsx`
  - `web/src/app/globals.css`

## `/forms/[formId]` — embedded member form

Entry: `web/src/app/forms/[formId]/page.tsx`

Dependencies:

- `web/src/app/forms/[formId]/page.tsx`
  - `web/src/features/forms/EmbeddedForm.tsx`
    - `web/src/components/SitePathProvider.tsx`
    - `web/src/features/forms/api.ts`
    - `web/src/features/forms/hooks.ts`
    - `web/src/features/forms/model.ts`
    - `web/src/features/forms/types.ts`
    - `core/ui/src/schema-form.tsx`
      - `core/ui/src/form-adapters.tsx`
      - `core/ui/src/form-controls.tsx`
      - `core/ui/src/form-runtime.ts`
    - `core/ui/src/states.tsx`

## `/admin`, `/admin/network`, and `/admin/platform`

Entries: `web/src/app/admin/page.tsx`, `web/src/app/admin/network/page.tsx`, `web/src/app/admin/platform/page.tsx`

Dependencies:

- route page
  - `web/src/components/admin-v2/AdminEntry.tsx`
    - `web/src/components/admin-v2/AdminShell.tsx`
    - `web/src/components/admin-v2/AdminDashboard.tsx`
    - `web/src/components/admin-v2/ScopedDashboard.tsx`
    - `web/src/components/admin-v2/adminNavigation.ts`
    - `web/src/components/admin-v2/adminLocalization.tsx`
    - `web/src/components/admin-v2/AdminScreenMeta.tsx`
    - `web/src/components/SitePathProvider.tsx`
    - `core/ui/src/primitives.tsx`
    - `core/ui/src/states.tsx`
- `web/src/app/admin/layout.tsx`
- `web/src/app/layout.tsx`
- `web/src/app/globals.css`
