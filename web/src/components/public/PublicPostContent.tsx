'use client';

import type { PublishedPostPage } from '@platform/api-client';
import { useSitePresentation } from '@/components/SiteChrome';
import { formatMediumDate } from '@platform/ui/date-format';
import { PublicPostBlocks } from './PublicPostBlocks';
import { PublicPostDiscussion } from './PublicPostDiscussion';

/** Pretty and plain permalinks share the same Theme and discussion composition. */
export function PublicPostContent({ post, path }: { post: PublishedPostPage['items'][number]; path: string }) {
  const { theme, presentation } = useSitePresentation();
  const postsPage = presentation.data?.posts_post;
  return (
    <div className="contents" data-site-post-id={post.id} data-site-post-type={post.post_type} data-site-post-site-id={post.source_site_id}>
    <theme.Page title={post.title} template={post.template_key === 'default' ? 'single' : post.template_key}>
      <article className="space-y-4">
        <p className="text-sm text-[var(--text-secondary,#646970)]">
          {post.published_at ? formatMediumDate(post.published_at, '') : post.status}
        </p>
        <PublicPostBlocks post={post} path={path} />
      </article>
      {post.comments_enabled === true && <PublicPostDiscussion post={post} postsPath={postsPage?.slug ? `/${postsPage.slug}` : '/'} />}
    </theme.Page>
    </div>
  );
}
