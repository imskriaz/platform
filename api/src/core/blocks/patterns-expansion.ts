import { createHash } from 'node:crypto';
import type { Block, BlockTree } from '@platform/api-client';
import { validateBlockTreeResponse } from '@platform/api-client/block-tree';
import { BLOCK_TREE_LIMITS } from '@platform/extensions';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { blockPatternId } from './patterns-validation.ts';
import { BlockPatternNotFoundError, InvalidBlockPatternError } from './patterns-types.ts';
import { validateBlockResourceTree } from './resources.ts';

export type PublishedBlockPattern = { id: string; revision: string; blocks: Block[] };
export async function readPublishedBlockPatterns(client: PoolClient, tenant: TenantContext, ids: readonly string[], sourcePostId?: string): Promise<ReadonlyMap<string, PublishedBlockPattern>> {
  const keys = [...new Set(ids.map(blockPatternId))];
  if (keys.length > BLOCK_TREE_LIMITS.blocks) throw new InvalidBlockPatternError('Too many synchronized pattern references.');
  if (!keys.length) return new Map();
  const rows = await client.query<PublishedBlockPattern>(`SELECT pattern.id::TEXT,published.revision,published.blocks
    FROM block_pattern AS pattern JOIN block_pattern_revision AS published
      ON published.network_id=pattern.network_id AND published.site_id=pattern.site_id AND published.pattern_id=pattern.id AND published.revision=pattern.published_revision
    WHERE pattern.id=ANY($3::UUID[]) AND pattern.mode='synced'
      AND pattern.network_id=$1::BIGINT AND pattern.site_id=$2::BIGINT
    FOR KEY SHARE OF pattern`, [tenant.network_id, tenant.site_id, keys]);
  const missing = keys.filter(id => !rows.rows.some(pattern => pattern.id === id));
  if (missing.length && sourcePostId) {
    if (!/^[1-9][0-9]{0,18}$/u.test(sourcePostId) || BigInt(sourcePostId) > 9_223_372_036_854_775_807n) throw new InvalidBlockPatternError('Invalid pattern source Post.');
    const inherited = await client.query<PublishedBlockPattern>('SELECT id,revision,blocks FROM published_block_patterns($1::BIGINT,$2::UUID[])', [sourcePostId, missing]);
    rows.rows.push(...inherited.rows);
  }
  const result = new Map(rows.rows.map(pattern => {
    validateBlockTreeResponse({ post_id: '1', revision: pattern.revision, blocks: pattern.blocks });
    if (pattern.blocks.some(block => block.block_type === 'core.pattern')) throw new InvalidBlockPatternError('Recursive patterns are not allowed.');
    return [pattern.id, pattern] as const;
  }));
  if (result.size !== keys.length) throw new BlockPatternNotFoundError('A synchronized pattern is missing or unpublished.');
  return result;
}

/** Resolve every reference once in the caller's pinned Site transaction. */
export function expandBlockPatternReferences(tree: BlockTree, patterns: ReadonlyMap<string, PublishedBlockPattern>): BlockTree {
  validateBlockTreeResponse(tree);
  const expanded: Block[] = [];
  const used: string[] = [];
  for (const block of tree.blocks) {
    if (block.block_type !== 'core.pattern') { expanded.push(structuredClone(block)); continue; }
    const id = blockPatternId(block.content.pattern_id), pattern = patterns.get(id);
    if (!pattern) throw new BlockPatternNotFoundError('A synchronized pattern is missing or unpublished.');
    if (pattern.blocks.some(node => node.block_type === 'core.pattern') || tree.blocks.some(node => node.parent_client_id === block.client_id)) throw new InvalidBlockPatternError('Synchronized pattern references cannot have authored children.');
    validateBlockTreeResponse({ ...tree, revision: pattern.revision, blocks: pattern.blocks });
    const ids = new Map(pattern.blocks.map(node => [node.client_id, `pattern_${createHash('sha256').update(`${block.client_id}:${node.client_id}`).digest('hex').slice(0, 64)}`]));
    expanded.push({ ...block, block_type: 'core.container', content: block.content.conditions === undefined ? {} : { conditions: structuredClone(block.content.conditions) } });
    for (const node of pattern.blocks) expanded.push({ ...structuredClone(node), client_id: ids.get(node.client_id)!, parent_client_id: node.parent_client_id === null ? block.client_id : ids.get(node.parent_client_id)! });
    used.push(`${id}:${pattern.revision}`);
    if (expanded.length > BLOCK_TREE_LIMITS.blocks) throw new InvalidBlockPatternError('Expanded synchronized patterns exceed the Page block limit.');
  }
  const result = { ...tree, blocks: expanded, revision: used.length ? createHash('sha256').update(JSON.stringify([tree.revision, used])).digest('base64url') : tree.revision };
  validateBlockTreeResponse(result);
  validateBlockResourceTree(result.blocks);
  return result;
}
