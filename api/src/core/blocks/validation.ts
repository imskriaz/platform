import type { ReplaceBlocks } from '@alumnicommons/api-client';
import { conditionOperators } from '@alumnicommons/field';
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
    const content = normalizeBlockContent(block.content);
    const bytes = Buffer.byteLength(JSON.stringify(content));
    if (bytes > MAX_CONTENT_BYTES) throw new InvalidBlockInputError('Block content exceeds its bound.');
    ids.add(block.client_id);
    parents.set(block.client_id, block.parent_client_id ?? null);
    return { ...block, sort_order: block.sort_order ?? index, parent_client_id: block.parent_client_id ?? null, content };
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

function normalizeBlockContent(content: Record<string, unknown>): Record<string, unknown> {
  const normalized = structuredClone(content);
  if (normalized.conditions === undefined) return normalized;
  if (!Array.isArray(normalized.conditions) || normalized.conditions.length > 20) throw new InvalidBlockInputError('Block conditions exceed their bound.');
  normalized.conditions = normalized.conditions.map(normalizeCondition);
  return normalized;
}

function normalizeCondition(value: unknown): Record<string, unknown> {
  if (!isRecord(value) || !hasOnlyKeys(value, ['match', 'rules', 'visible']) || !['all', 'any'].includes(String(value.match)) || typeof value.visible !== 'boolean') {
    throw new InvalidBlockInputError('Block condition is invalid.');
  }
  if (!Array.isArray(value.rules) || value.rules.length === 0 || value.rules.length > 20) throw new InvalidBlockInputError('Block condition rules are invalid.');
  return {
    match: value.match,
    visible: value.visible,
    rules: value.rules.map(normalizeRule),
  };
}

function normalizeRule(value: unknown): Record<string, unknown> {
  if (!isRecord(value) || !hasOnlyKeys(value, ['field_key', 'operator', 'value']) || typeof value.field_key !== 'string' || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(value.field_key) || !conditionOperators.includes(value.operator as typeof conditionOperators[number])) {
    throw new InvalidBlockInputError('Block condition rule is invalid.');
  }
  if (value.value !== undefined && !isFieldValue(value.value)) throw new InvalidBlockInputError('Block condition value is invalid.');
  return {
    field_key: value.field_key,
    operator: value.operator,
    ...(value.value === undefined ? {} : { value: structuredClone(value.value) }),
  };
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const allowed = new Set(keys);
  return Object.keys(value).every((key) => allowed.has(key));
}

function isFieldValue(value: unknown): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return typeof value !== 'string' || [...value].length <= 4_000;
  if (typeof value === 'number') return Number.isFinite(value);
  return Array.isArray(value) && value.length <= 100 && value.every((item) => item === null || typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item)));
}
