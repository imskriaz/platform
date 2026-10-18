import type { Block } from '@platform/api-client';
import { readPublicPostListQuery } from '../posts/validation.ts';
import { InvalidBlockInputError } from './errors.ts';

const queryFields = ['limit', 'offset', 'locale', 'post_id', 'search', 'category', 'tag', 'author'] as const;

export function normalizeBlockResourceContent(content: Record<string, unknown>, blockType: string): Record<string, unknown> {
  if (blockType === 'core.query' || blockType === 'core.post-card') {
    const parameters = new URLSearchParams();
    for (const key of blockType === 'core.query' ? queryFields : ['post_id'] as const) {
      const value = content[key];
      if (value === undefined || value === '') continue;
      if ((key === 'limit' || key === 'offset') ? typeof value !== 'number' || !Number.isSafeInteger(value) : typeof value !== 'string') throw new InvalidBlockInputError('The Post resource configuration is invalid.');
      parameters.set(key, String(value));
    }
    parameters.set('limit', String(blockType === 'core.post-card' ? 1 : content.limit || 10));
    try {
      const query = readPublicPostListQuery(new Request(`http://contract.invalid/api/v1/posts?${parameters}`));
      if (query.limit > 20) throw new Error('limit');
      if (blockType === 'core.query') return { ...content, ...query };
      return { ...content, ...(query.post_id ? { post_id: query.post_id } : {}) };
    } catch { throw new InvalidBlockInputError('The Post resource configuration is invalid.'); }
  }
  if (blockType === 'core.input' && content.field_key !== undefined && content.field_key !== ''
    && (typeof content.field_key !== 'string' || content.field_key.length > 100 || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(content.field_key))) throw new InvalidBlockInputError('The Form field reference is invalid.');
  if (blockType === 'core.pattern' && content.pattern_id !== undefined && content.pattern_id !== ''
    && (typeof content.pattern_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(content.pattern_id))) throw new InvalidBlockInputError('The pattern reference is invalid.');
  return content;
}

export function validateBlockResourceTree(blocks: readonly Block[]): void {
  const byId = new Map(blocks.map((block) => [block.client_id, block]));
  const formFields = new Set<string>(); let readers = 0; let output = blocks.length;
  for (const block of blocks) {
    let parent = block.parent_client_id ? byId.get(block.parent_client_id) : undefined;
    let form: Block | undefined; let query: Block | undefined; const visited = new Set<string>();
    while (parent && !visited.has(parent.client_id)) {
      visited.add(parent.client_id);
      if (!form && parent.block_type === 'core.form') form = parent;
      if (!query && parent.block_type === 'core.query') query = parent;
      parent = parent.parent_client_id ? byId.get(parent.parent_client_id) : undefined;
    }
    if (block.block_type === 'core.query' && query) throw new InvalidBlockInputError('Query blocks cannot contain another Query.');
    if (block.block_type === 'core.form' && form) throw new InvalidBlockInputError('Forms cannot contain another Form.');
    if (block.block_type === 'core.form' && query) throw new InvalidBlockInputError('Forms cannot be repeated by a Query.');
    if (block.block_type === 'core.query' || block.block_type === 'core.form' || block.block_type === 'core.pattern' || block.block_type === 'core.post-card' && (!query || Boolean(block.content.post_id))) readers += 1;
    if (query) output += (typeof query.content.limit === 'number' ? query.content.limit : 10) - 1;
    if (block.block_type === 'core.input' && block.content.field_key) {
      if (!form) throw new InvalidBlockInputError('Place this Input inside a Form before choosing its field.');
      const identity = JSON.stringify([form.client_id, block.content.field_key]);
      if (formFields.has(identity)) throw new InvalidBlockInputError('A Form field can be placed only once.');
      formFields.add(identity);
    }
  }
  if (readers > 20 || output > 500) throw new InvalidBlockInputError('Block resource reads or rendered results exceed their bound.');
}
