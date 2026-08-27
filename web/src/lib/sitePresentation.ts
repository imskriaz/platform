import type { SiteNavigationPlacement, SitePresentation, SiteWidgetPlacement } from '@platform/api-client';
import type { SiteExtensionRegistry, ThemeNavigationItem } from '@platform/ui/site-theme';

export function configuredWidgetRegistry(
  registry: SiteExtensionRegistry,
  placements: readonly SiteWidgetPlacement[],
): SiteExtensionRegistry {
  const byKey = new Map(placements.filter((item) => item.visible).map((item) => [item.widget_key, item]));
  return {
    ...registry,
    widgets(sidebarId) {
      return registry.widgets(sidebarId)
        .filter((widget) => byKey.get(widget.key)?.sidebar_id === sidebarId)
        .sort((left, right) => (byKey.get(left.key)?.position ?? 0) - (byKey.get(right.key)?.position ?? 0));
    },
  };
}

export function configuredNavigation(
  items: readonly ThemeNavigationItem[],
  placements: readonly SiteNavigationPlacement[],
  locationIDs: readonly string[],
): readonly ThemeNavigationItem[] {
  const byKey = new Map(placements.map((item) => [item.item_key, item]));
  const allowed = new Set(locationIDs);
  return items
    .filter((item) => byKey.get(item.key)?.visible !== false)
    .map((item) => {
      const placement = byKey.get(item.key);
      const children = item.children ? configuredNavigation(item.children, placements, locationIDs) : undefined;
      return {
        ...item,
        ...(placement && allowed.has(placement.location_id) ? { slot: placement.location_id as ThemeNavigationItem['slot'] } : {}),
        ...(children ? { children } : {}),
      };
    })
    .sort((left, right) => (byKey.get(left.key)?.position ?? 1_000) - (byKey.get(right.key)?.position ?? 1_000));
}

export function postsPageNavigation(presentation?: SitePresentation): ThemeNavigationItem | undefined {
  const page = presentation?.posts_post;
  if (!page) return undefined;
  return { key: 'core.posts', href: `/${page.slug}`, label: page.title || 'Posts', slot: 'primary', surfaces: ['public', 'member'] };
}
