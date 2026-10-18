import type { BlockPreview, BlockTree, Post, UpdatePostInput } from '@platform/api-client';
import { validateBlockTreeResponse } from '@platform/api-client/block-tree';

export function blockPreviewTree(result: BlockPreview, draft: BlockTree): BlockTree {
  if (result.post_id !== draft.post_id || result.revision !== draft.revision || !/^[A-Za-z0-9_-]{43}$/u.test(result.source_revision)) throw new Error('The block preview is incomplete.');
  const tree = { post_id: result.post_id, revision: result.revision, blocks: result.rendered_blocks };
  validateBlockTreeResponse(tree, draft.post_id);
  if (tree.blocks.some(block => Object.hasOwn(block.content, 'conditions'))) throw new Error('The block preview contains private condition rules.');
  return tree;
}

function canonicalJSON(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => left.localeCompare(right))) : item);
}

export function samePageBlocks(left: BlockTree['blocks'], right: BlockTree['blocks']): boolean {
  const ordered = (blocks: BlockTree['blocks']) => [...blocks].sort((a, b) => a.client_id.localeCompare(b.client_id));
  return canonicalJSON(ordered(left)) === canonicalJSON(ordered(right));
}

export function savedPostMatchesInput(post: Post, input: UpdatePostInput, tree?: BlockTree): boolean {
  const ids = (values: readonly string[]) => canonicalJSON([...values].sort());
  return post.locale === input.locale && post.parent_post_id === input.parent_post_id
    && post.menu_order === input.menu_order && (post.template_key ?? 'default') === (input.template_key ?? 'default')
    && (post.post_format ?? 'standard') === (input.post_format ?? 'standard')
    && post.title === input.title.trim() && post.slug === input.slug.trim().toLowerCase()
    && (post.excerpt ?? '') === (input.excerpt ?? '').trim() && post.body_markdown === input.body_markdown
    && post.status === input.status && post.visibility === input.visibility
    && (input.status !== 'published' || input.published_at === null || post.published_at === input.published_at)
    && ids(post.category_term_ids) === ids(input.category_term_ids) && ids(post.tag_term_ids) === ids(input.tag_term_ids)
    && ids(post.distribution_site_ids) === ids(input.distribution_site_ids)
    && (input.translation_post_id === null || post.translations.some((translation) => translation.post_id === input.translation_post_id))
    && (input.blocks === undefined || Boolean(tree && tree.post_id === post.id && samePageBlocks(tree.blocks, input.blocks.blocks)));
}
