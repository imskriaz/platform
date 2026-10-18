import type { UpdateSiteSettingsInput } from '@platform/api-client';
import { emptyThemeLayout, parseThemeLayout } from '@platform/extensions/theme-layout';
import { contentCollectionPath } from './contentModel.ts';

export type CustomiserSection = 'identity' | 'theme' | 'style' | 'appearance' | 'navigation' | 'widgets' | 'pages' | 'composition' | 'content';
export type CustomiserContentTarget = { postId: string; postType: 'page' | 'post'; href: string };
export type CustomiserSelection = { section: CustomiserSection; subsection: string | null; content?: CustomiserContentTarget };

function validContentID(value: string | undefined): value is string {
  return Boolean(value && /^[1-9][0-9]{0,18}$/u.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n);
}

/** Content handoff carries public identity only; the canonical editor owns access. */
export function customiserContentTarget(target: HTMLElement, siteID: string | undefined): CustomiserContentTarget | null {
  const content = target.closest<HTMLElement>('[data-site-post-id]');
  const { sitePostId: postId, sitePostType: postType, sitePostSiteId } = content?.dataset ?? {};
  if (!validContentID(siteID) || !validContentID(postId) || sitePostSiteId !== siteID || (postType !== 'page' && postType !== 'post')) return null;
  return { postId, postType, href: `${contentCollectionPath(postType)}/${postId}` };
}

/** Semantic markers take priority over the surrounding Theme's layout elements. */
export function customiserPreviewSelection(target: HTMLElement, locations: readonly { id: string }[], areas: readonly { id: string }[], siteID?: string): CustomiserSelection {
  const brand = target.closest<HTMLElement>('[data-site-brand]');
  if (brand) return { section: 'identity', subsection: brand.dataset.siteBrand === 'details' ? 'details' : 'logo' };
  if (target.closest('[data-site-cover]')) return { section: 'identity', subsection: 'cover' };
  const widget = target.closest<HTMLElement>('[data-widget-area]');
  if (widget) return { section: 'composition', subsection: widget.dataset.widgetArea ?? areas[0]?.id ?? null };
  const navigation = target.closest<HTMLElement>('[data-site-navigation]');
  if (navigation || target.closest('nav,[data-theme-part^="navigation."]')) return {
    section: 'navigation', subsection: locations.find(({ id }) => id === navigation?.dataset.siteNavigation)?.id ?? locations[0]?.id ?? null,
  };
  const content = customiserContentTarget(target, siteID);
  if (content) return { section: 'content', subsection: content.postId, content };
  if (target.closest('[data-site-page-setting]')) return { section: 'pages', subsection: 'display' };
  if (target.closest('button,input,select,textarea,form')) return { section: 'style', subsection: 'controls' };
  if (target.closest('header,footer,[data-theme-part]')) return { section: 'composition', subsection: 'parts' };
  if (target.closest('article')) return { section: 'style', subsection: 'components' };
  if (target.closest('h1,h2,h3,h4,p,span')) return { section: 'style', subsection: 'text' };
  return { section: 'style', subsection: 'layout' };
}

/** Database ordering and a new revision do not change the submitted settings. */
export function samePublishedSettings(saved: UpdateSiteSettingsInput, submitted: UpdateSiteSettingsInput): boolean {
  const canonical = (input: UpdateSiteSettingsInput) => ({ ...input, ...(input.presentation ? { presentation: {
    ...input.presentation, revision: '',
    theme_layout: parseThemeLayout(input.presentation.theme_layout ?? emptyThemeLayout()),
    navigation_items: [...input.presentation.navigation_items].sort((a, b) => a.location_id.localeCompare(b.location_id) || a.position - b.position || a.item_key.localeCompare(b.item_key)),
    widgets: [...input.presentation.widgets].sort((a, b) => a.sidebar_id.localeCompare(b.sidebar_id) || a.position - b.position || a.placement_id.localeCompare(b.placement_id)),
  } } : {}) });
  return JSON.stringify(canonical(saved)) === JSON.stringify(canonical(submitted));
}

/** Move a placement without changing its identity, content source or visibility. */
export function relocatePlacement<T extends { position: number }>(
  placements: readonly T[], itemKey: keyof T, identity: string,
  areaKey: keyof T, destination: string, availableAreas: readonly string[],
): T[] {
  const selected = placements.find((item) => item[itemKey] === identity);
  if (!selected || selected[areaKey] === destination || !availableAreas.includes(destination)) return [...placements];
  const result = placements.filter((item) => item !== selected);
  result.push({ ...selected, [areaKey]: destination, position: Number.MAX_SAFE_INTEGER });
  const areas = new Map<unknown, T[]>();
  for (const item of result) {
    const siblings = areas.get(item[areaKey]) ?? [];
    siblings.push(item);
    areas.set(item[areaKey], siblings);
  }
  return [...areas.values()].flatMap((siblings) => siblings
    .sort((left, right) => left.position - right.position)
    .map((item, position) => ({ ...item, position })));
}
