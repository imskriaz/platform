import * as React from 'react';
import { Children, createContext, useContext, type ReactNode } from 'react';
import { usePosts, type BlockTree, type ListPostsQuery, type PublishedPostPage } from '@platform/api-client';
import { validateOperationRequest } from '@platform/api-client/validation';
import { ErrorState, LoadingState, type BlockRendererProps, type BlockRendererContribution, type SiteThemeDefinition, type FormInputBinding, type BlockViewport } from '@platform/ui';
import { parseBlockMetadata } from '@platform/extensions';
import { isSafeThemeUrl } from '@platform/ui/theme-url';

const PostResourceContext = createContext<PublishedPostPage['items'][number] | undefined>(undefined);
type Options = { theme: Pick<SiteThemeDefinition, 'Card' | 'Collection'>; siteHref: (path: string) => string; translate: (message: string) => string };
const queryFields = ['limit', 'offset', 'locale', 'post_id', 'search', 'category', 'tag', 'author'] as const;

export function blockPostQuery(content: Readonly<Record<string, unknown>>, single = false): ListPostsQuery | undefined {
  const query: Record<string, unknown> = {};
  for (const key of single ? ['post_id'] as const : queryFields) if (content[key] !== undefined && content[key] !== '') query[key] = content[key];
  query.limit = single ? 1 : query.limit ?? 10; query.offset ??= 0;
  try {
    if (typeof query.limit !== 'number' || query.limit < 1 || query.limit > 20) return undefined;
    validateOperationRequest('listPosts', { path: {}, query });
    return query as ListPostsQuery;
  } catch { return undefined; }
}

/** A binding uses the original Forms schema; no Page-authored definition or answer. */
export function formInputBindings(tree: BlockTree, formClientId: string, viewport?: BlockViewport): FormInputBinding[] {
  const byId = new Map(tree.blocks.map((block) => [block.client_id, block]));
  const keys = new Set<string>(); const result: FormInputBinding[] = [];
  for (const block of tree.blocks) {
    if (block.block_type !== 'core.input' || typeof block.content.field_key !== 'string' || !block.content.field_key) continue;
    try { if (viewport && parseBlockMetadata(block.metadata).visibility?.[viewport] === false) continue; } catch { continue; }
    let parent = block.parent_client_id ? byId.get(block.parent_client_id) : undefined; const seen = new Set<string>();
    while (parent && parent.block_type !== 'core.form' && !seen.has(parent.client_id)) { seen.add(parent.client_id); parent = parent.parent_client_id ? byId.get(parent.parent_client_id) : undefined; }
    if (parent?.client_id !== formClientId) continue;
    if (keys.has(block.content.field_key)) return [];
    keys.add(block.content.field_key); result.push({ client_id: block.client_id, field_key: block.content.field_key });
  }
  return result;
}

export function createBlockResourceRenderers({ theme, siteHref, translate: __ }: Options): BlockRendererContribution[] {
  function Card({ post, children }: { post: PublishedPostPage['items'][number]; children?: ReactNode }) {
    const path = post.permalink_path;
    if (!path.startsWith('/') || path.startsWith('//') || !isSafeThemeUrl(path)) return null;
    return <><theme.Card eyebrow={post.post_type} title={<a href={siteHref(path)}>{post.title}</a>} description={(post.excerpt || post.body_markdown).slice(0, 4000)} metadata={<time dateTime={post.published_at}>{post.published_at.slice(0, 10)}</time>} />{children}</>;
  }
  function Query({ block, children, context }: BlockRendererProps) {
    const input = blockPostQuery(block.content);
    const query = usePosts(input ?? { limit: 1 }, { enabled: Boolean(input), retry: false });
    if (!input) return <p role="status">{__('Choose valid Post query settings.')}</p>;
    if (query.error) return <ErrorState title={__('Posts unavailable')} onRetry={() => query.refetch()} />;
    if (query.isFetching || !query.data) return <LoadingState message={__('Loading posts…')} />;
    if (query.data.items.length === 0) return <p role="status">{__('No posts found.')}</p>;
    const items = context.mode === 'editor' ? query.data.items.slice(0, 1) : query.data.items;
    return <theme.Collection>{items.map((post) => <PostResourceContext.Provider key={post.id} value={post}>{Children.count(children) ? children : <Card post={post} />}</PostResourceContext.Provider>)}</theme.Collection>;
  }
  function PostCard({ block, children, context }: BlockRendererProps) {
    const inherited = useContext(PostResourceContext);
    const input = blockPostQuery(block.content, true);
    const explicit = Boolean(input?.post_id);
    const query = usePosts(input ?? { limit: 1 }, { enabled: explicit, retry: false });
    if (!explicit && inherited) return <Card post={inherited}>{children}</Card>;
    if (!explicit) return <>{context.mode !== 'public' && <p role="status">{__('Choose a Post or place this card inside a Query.')}</p>}{children}</>;
    if (query.error) return <ErrorState title={__('Post unavailable')} onRetry={() => query.refetch()} />;
    if (query.isFetching || !query.data) return <LoadingState message={__('Loading post…')} />;
    const post = query.data.items[0];
    return post ? <Card post={post}>{children}</Card> : <>{context.mode !== 'public' && <p role="status">{__('Post unavailable')}</p>}{children}</>;
  }
  function Input({ block, children, context }: BlockRendererProps) {
    const bound = context.tree?.blocks.filter(node => node.block_type === 'core.form').some(node => formInputBindings(context.tree!, node.client_id, context.viewport).some(binding => binding.client_id === block.client_id)) ?? false;
    return <>{context.mode === 'editor' && <p role="status">{bound ? __('This Input uses the field rendered by its Form.') : __('Place this Input inside a Form and choose its field key.')}</p>}{children}</>;
  }
  return [
    { key: 'core.query-resource', block_type: 'core.query', render: Query },
    { key: 'core.post-card-resource', block_type: 'core.post-card', render: PostCard },
    { key: 'core.input-resource', block_type: 'core.input', render: Input },
  ];
}
