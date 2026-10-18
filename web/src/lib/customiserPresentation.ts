import type { PublishedPostPage, SitePresentation } from '@platform/api-client';
import type { CustomiserPreview } from './customiserPreview';
import { siteApplicationURL } from './siteApplicationURL';

type SitePage = NonNullable<SitePresentation['homepage_post']>;

/** Only the public endpoint may supply bodies for an unpublished Page selection. */
export function publicCustomiserPage(response: PublishedPostPage, id: string, siteID: string): SitePage {
  const post = response?.items?.length === 1 ? response.items[0] : undefined;
  if (!post || post.id !== id || post.source_site_id !== siteID || post.post_type !== 'page'
    || post.status !== 'published' || post.visibility !== 'public'
    || typeof post.published_at !== 'string' || !Number.isFinite(Date.parse(post.published_at)) || Date.parse(post.published_at) > Date.now()
    || typeof post.title !== 'string' || typeof post.slug !== 'string' || typeof post.body_markdown !== 'string' || typeof post.template_key !== 'string') {
    throw new Error('The selected public Page is unavailable.');
  }
  return { id: post.id, title: post.title, slug: post.slug, body_markdown: post.body_markdown, template_key: post.template_key };
}

export function customiserAssetURL(siteURL: string, id: string | null): string | null {
  return id ? siteApplicationURL(siteURL, `/api/v1/assets/${id}/content`) : null;
}

export function projectCustomiserPresentation(saved: SitePresentation, preview: CustomiserPreview, siteURL: string,
  pages: readonly [SitePage | null, SitePage | null, SitePage | null]): SitePresentation {
  const ids = [preview.page_settings.homepage_post_id, preview.page_settings.posts_post_id, preview.page_settings.privacy_policy_post_id];
  if (ids.some((id, index) => id !== (pages[index]?.id ?? null))) throw new Error('The selected public Page has not loaded.');
  return { ...saved, ...preview.page_settings, tagline: preview.tagline,
    cover_url: customiserAssetURL(siteURL, preview.page_settings.cover_asset_id),
    homepage_post: pages[0], posts_post: pages[1], privacy_policy_post: pages[2],
    navigation_items: preview.navigation_items, widgets: preview.widgets, theme_layout: preview.theme_layout };
}
