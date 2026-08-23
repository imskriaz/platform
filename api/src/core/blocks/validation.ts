import type { ReplaceBlocks } from '@alumnicommons/api-client';
import type { BlockCatalog } from './types.ts';
import { InvalidBlockInputError } from './errors.ts';

const MAX_BLOCKS = 500;
const MAX_DEPTH = 32;
const MAX_CONTENT_BYTES = 100_000;
const BLOCK_KEY = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u;

export function normalizeBlockTree(input: ReplaceBlocks, catalog: BlockCatalog): ReplaceBlocks {
  if (!/^[A-Za-z0-9_-]{43}$/u.test(input.revision)) throw new InvalidBlockInputError('Block revision is invalid.');
  if (!Array.isArray(input.blocks) || input.blocks.length > MAX_BLOCKS) throw new InvalidBlockInputError('The block tree exceeds its bound.');
  const ids = new Set<string>();
  const parents = new Map<string, string | null>();
  const blocks = input.blocks.map((block, index) => {
    if (!/^[a-zA-Z0-9_-]{1,100}$/u.test(block.client_id) || ids.has(block.client_id)) throw new InvalidBlockInputError('Block client identifiers must be unique and bounded.');
    if (!BLOCK_KEY.test(block.block_type) || !catalog.get(block.block_type)) throw new InvalidBlockInputError(`Block type ${JSON.stringify(block.block_type)} is not registered.`);
    if (!Number.isSafeInteger(block.sort_order) || block.sort_order < 0 || block.sort_order > MAX_BLOCKS) throw new InvalidBlockInputError('Block order is invalid.');
    if (!isRecord(block.content)) throw new InvalidBlockInputError('Block content must be an object.');
    const bytes = Buffer.byteLength(JSON.stringify(block.content));
    if (bytes > MAX_CONTENT_BYTES) throw new InvalidBlockInputError('Block content exceeds its bound.');
    ids.add(block.client_id);
    parents.set(block.client_id, block.parent_client_id ?? null);
    return { ...block, sort_order: block.sort_order ?? index, parent_client_id: block.parent_client_id ?? null };
  });
  for (const block of blocks) {
    if (block.parent_client_id !== null && !ids.has(block.parent_client_id)) throw new InvalidBlockInputError('Block parent is not in the submitted tree.');
    let current: string | null = block.client_id;
    let depth = 0;
    while (current !== null) {
      current = parents.get(current) ?? null;
      depth += 1;
      if (depth > MAX_DEPTH) throw new InvalidBlockInputError('Block nesting exceeds its bound.');
      if (current === block.client_id) throw new InvalidBlockInputError('Block tree contains a cycle.');
    }
  }
  return { revision: input.revision, blocks };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
