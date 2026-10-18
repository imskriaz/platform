import { BLOCK_CLIENT_ID_PATTERN, BLOCK_TREE_LIMITS } from '@platform/extensions';
import { parseBlockMetadata } from '@platform/extensions/block-metadata';
import type { components } from './generated/openapi.ts';
type BlockTree = components['schemas']['BlockTree'];
type Block = components['schemas']['Block'];
const BLOCK_KEY = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u;
const BLOCK_KEYS = ['client_id', 'block_type', 'parent_client_id', 'sort_order', 'content', 'metadata'];

export function validateBlockTreeResponse(value: unknown, expectedPostId?: string): asserts value is BlockTree {
  if (!record(value) || typeof value.post_id !== 'string' || !/^[1-9][0-9]{0,18}$/u.test(value.post_id)
    || BigInt(value.post_id) > 9_223_372_036_854_775_807n || expectedPostId !== undefined && value.post_id !== expectedPostId
    || typeof value.revision !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(value.revision)) throw new Error('The block response is incomplete.');
  const tree = value as BlockTree;
  if (!Array.isArray(tree.blocks) || tree.blocks.length > BLOCK_TREE_LIMITS.blocks) throw new Error('The block tree exceeds its bound.');
  const blocks = new Map<string, Block>();
  const siblingOrders = new Set<string>();
  for (const block of tree.blocks) {
    if (!record(block) || Object.keys(block).length !== BLOCK_KEYS.length || Object.keys(block).some((key) => !BLOCK_KEYS.includes(key))) throw new Error('The block response is incomplete.');
    if (!record(block) || typeof block.client_id !== 'string' || !BLOCK_CLIENT_ID_PATTERN.test(block.client_id) || blocks.has(block.client_id)) throw new Error('Block client identifiers must be unique and bounded.');
    if (typeof block.block_type !== 'string' || !BLOCK_KEY.test(block.block_type)) throw new Error('Block type is invalid.');
    if (block.parent_client_id !== null && (typeof block.parent_client_id !== 'string' || !BLOCK_CLIENT_ID_PATTERN.test(block.parent_client_id))) throw new Error('Block parent is invalid.');
    if (!Number.isSafeInteger(block.sort_order) || block.sort_order < 0 || block.sort_order > BLOCK_TREE_LIMITS.blocks) throw new Error('Block order is invalid.');
    const orderIdentity = JSON.stringify([block.parent_client_id, block.sort_order]);
    if (siblingOrders.has(orderIdentity)) throw new Error('Block sibling order must be unique.');
    siblingOrders.add(orderIdentity);
    validateBlockContent(block.content);
    parseBlockMetadata(block.metadata);
    blocks.set(block.client_id, block);
  }
  for (const block of tree.blocks) {
    const visited = new Set<string>();
    let current: Block | undefined = block;
    while (current) {
      if (visited.has(current.client_id)) throw new Error('Block tree contains a cycle.');
      visited.add(current.client_id);
      if (visited.size > BLOCK_TREE_LIMITS.depth) throw new Error('Block nesting exceeds its bound.');
      if (current.parent_client_id === null) break;
      current = blocks.get(current.parent_client_id);
      if (!current) throw new Error('Block parent is not in the submitted tree.');
    }
  }
}


function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateBlockContent(value: unknown): asserts value is Block['content'] {
  if (!record(value)) throw new Error('Block content must be an object.');
  // Reject values JSON would silently discard or change, rather than saving a lossy draft.
  let minimumBytes = 0;
  const visit = (item: unknown, seen: Set<unknown>): void => {
    minimumBytes += typeof item === 'string' ? item.length + 2 : 1;
    if (minimumBytes > BLOCK_TREE_LIMITS.contentBytes) throw new Error('Block content exceeds its bound.');
    if (item === null || typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item))) return;
    if (typeof item !== 'object' || seen.has(item) || (!Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null)) throw new Error('Block content must be bounded JSON.');
    const keys = Reflect.ownKeys(item);
    if (Array.isArray(item) && Object.keys(item).length !== item.length) throw new Error('Block content must be bounded JSON.');
    seen.add(item);
    for (const key of keys) {
      if (Array.isArray(item) && key === 'length') continue;
      const descriptor = Object.getOwnPropertyDescriptor(item, key)!;
      if (typeof key !== 'string' || !descriptor.enumerable || !('value' in descriptor) || (Array.isArray(item) && !/^(0|[1-9][0-9]*)$/u.test(key))) throw new Error('Block content must be bounded JSON.');
      if (!Array.isArray(item)) minimumBytes += key.length + 2;
      visit(descriptor.value, seen);
    }
    seen.delete(item);
  };
  let serialized: string;
  try { visit(value, new Set()); serialized = JSON.stringify(value); }
  catch (error) { if (error instanceof Error && error.message === 'Block content exceeds its bound.') throw error; throw new Error('Block content must be bounded JSON.'); }
  if (new TextEncoder().encode(serialized).byteLength > BLOCK_TREE_LIMITS.contentBytes) throw new Error('Block content exceeds its bound.');
}
