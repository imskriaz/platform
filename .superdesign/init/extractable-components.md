# Extractable Superdesign components

## Layout components

## CommunitySiteHeader
- Source: `themes/community/src/theme.tsx`
- Category: layout
- Description: Public/member masthead with Site identity, navigation, notifications, and viewer actions.
- Extractable props: `surface` (public/member), `activePath`, `viewerDisplayName`, `navigation`.
- Hardcoded: semantic colors, Lucide icon choices, spacing, responsive breakpoints.

## CommunitySiteFooter
- Source: `themes/community/src/theme.tsx`
- Category: layout
- Description: Compact Theme footer shared by Community Site pages.
- Extractable props: Site/name content already present in the Theme contract.
- Hardcoded: footer structure, typography, spacing, and colors.

## CommunityAuthFrame
- Source: `themes/community/src/theme.tsx`
- Category: layout
- Description: Responsive authentication shell: instructional/brand panel on desktop and focused form panel on all sizes.
- Extractable props: `siteName`.
- Hardcoded: layout breakpoints, brand colors, panel structure, all instructional labels.

## SitePageChrome
- Source: `web/src/components/SiteChrome.tsx`
- Category: layout
- Description: Resolves Site, session, navigation, localization, and active Theme before rendering page content.
- Extractable props: none; state comes from Site context.
- Hardcoded: unavailable and loading branches.

## AdminShell
- Source: `web/src/components/admin-v2/AdminShell.tsx`
- Category: layout
- Description: WordPress-parity administration frame with toolbar, navigation, responsive panels, and role-aware destinations.
- Extractable props: `area`, `destination`, `activePath`, relevant counts and current user state.
- Hardcoded: icon names, semantic layout tokens, WordPress-style navigation structure.

## Basic components

## Button
- Source: `core/ui/src/primitives.tsx`
- Category: basic
- Description: Shared button primitive with default, outline, destructive, secondary, ghost, and link treatments.
- Extractable props: `variant`, `size`, `disabled`.
- Hardcoded: focus treatment, touch-target sizes, typography, and transitions.

## Input
- Source: `core/ui/src/primitives.tsx`
- Category: basic
- Description: Shared text input with accessible focus and disabled states.
- Extractable props: `type`, `placeholder`, `disabled`, `aria-invalid`.
- Hardcoded: height, border, background, typography, and focus ring.

## Dialog
- Source: `core/ui/src/dialog.tsx`
- Category: basic
- Description: Accessible modal composition used by one-time-code verification.
- Extractable props: `open`, `closeDisabled`, title and description text.
- Hardcoded: overlay, close icon, centered positioning, responsive dimensions.

## Tabs
- Source: `core/ui/src/tabs.tsx`
- Category: basic
- Description: Shared keyboard-accessible tabs primitive.
- Extractable props: `value`, tab labels, disabled state.
- Hardcoded: indicators, focus treatment, sizing.
