import type { Block, ReplaceBlocks, BlockTypeDefinition } from '@platform/api-client';
import { validateBlockContent } from '@platform/api-client/block-tree';
import { conditionOperators } from '@platform/field';
import type { BlockCatalog } from './types.ts';
import { InvalidBlockInputError } from './errors.ts';
import { sameBlocks } from './repository.ts';
import { validatePluginValues, BLOCK_CLIENT_ID_PATTERN, BLOCK_TREE_LIMITS, parseBlockMetadata, validateBlockStyleSupports } from '@platform/extensions';
import { normalizeBlockResourceContent, validateBlockResourceTree } from './resources.ts';

const BLOCK_KEY = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u;

export function normalizeBlockTree(input: ReplaceBlocks, catalog: BlockCatalog, stored: readonly Block[] = []): ReplaceBlocks {
  if (!isRecord(input) || Object.keys(input).some((key) => !['revision', 'blocks'].includes(key))) throw new InvalidBlockInputError('The block tree is invalid.');
  if (typeof input.revision !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(input.revision)) throw new InvalidBlockInputError('Block revision is invalid.');
  if (!Array.isArray(input.blocks) || input.blocks.length > BLOCK_TREE_LIMITS.blocks) throw new InvalidBlockInputError('The block tree exceeds its bound.');
  const ids = new Set<string>();
  const parents = new Map<string, string | null>();
  const siblingOrders = new Set<string>();
  const blocks = input.blocks.map((block, index) => {
    if (!isRecord(block) || Object.keys(block).some((key) => !['client_id', 'block_type', 'parent_client_id', 'sort_order', 'content', 'metadata'].includes(key))
      || typeof block.client_id !== 'string' || typeof block.block_type !== 'string'
      || (block.parent_client_id !== null && typeof block.parent_client_id !== 'string')) throw new InvalidBlockInputError('The block is invalid.');
    if (!BLOCK_CLIENT_ID_PATTERN.test(block.client_id) || ids.has(block.client_id)) throw new InvalidBlockInputError('Block client identifiers must be unique and bounded.');
    const definition = catalog.get(block.block_type);
    if (!BLOCK_KEY.test(block.block_type)) throw new InvalidBlockInputError(`Block type ${JSON.stringify(block.block_type)} is not registered.`);
    if (!Number.isSafeInteger(block.sort_order) || block.sort_order < 0 || block.sort_order > BLOCK_TREE_LIMITS.blocks) throw new InvalidBlockInputError('Block order is invalid.');
    const orderIdentity = JSON.stringify([block.parent_client_id, block.sort_order]);
    if (siblingOrders.has(orderIdentity)) throw new InvalidBlockInputError('Block sibling order must be unique.');
    siblingOrders.add(orderIdentity);
    if (!isRecord(block.content)) throw new InvalidBlockInputError('Block content must be an object.');
    let metadata: ReplaceBlocks['blocks'][number]['metadata'];
    try { metadata = parseBlockMetadata(block.metadata); }
    catch { throw new InvalidBlockInputError('Block metadata is invalid.'); }
    if (definition && metadata.style) {
      try { metadata.style = validateBlockStyleSupports(metadata.style, definition.supports); }
      catch { throw new InvalidBlockInputError('The block style is not supported by this block.'); }
    }
    try { validateBlockContent(block.content); }
    catch { throw new InvalidBlockInputError('Block content must be bounded JSON.'); }
    if (!definition && !preservesUnavailableBlock(block, input.blocks, stored)) throw new InvalidBlockInputError(`Block type ${JSON.stringify(block.block_type)} is not registered or its unavailable content was changed.`);
    const content = definition ? normalizeBlockContentForType(block.content, definition) : structuredClone(block.content);
    const bytes = Buffer.byteLength(JSON.stringify(content));
    if (bytes > BLOCK_TREE_LIMITS.contentBytes) throw new InvalidBlockInputError('Block content exceeds its bound.');
    ids.add(block.client_id);
    parents.set(block.client_id, block.parent_client_id ?? null);
    return { ...block, sort_order: block.sort_order ?? index, parent_client_id: block.parent_client_id ?? null, content, metadata };
  });
  for (const block of blocks) {
    if (block.parent_client_id !== null && !ids.has(block.parent_client_id)) throw new InvalidBlockInputError('Block parent is not in the submitted tree.');
    let current: string | null = block.client_id;
    let depth = 0;
    while (current !== null) {
      current = parents.get(current) ?? null;
      depth += 1;
      if (depth > BLOCK_TREE_LIMITS.depth) throw new InvalidBlockInputError('Block nesting exceeds its bound.');
      if (current === block.client_id) throw new InvalidBlockInputError('Block tree contains a cycle.');
    }
  }
  validateBlockResourceTree(blocks);
  return { revision: input.revision, blocks };
}

function preservesUnavailableBlock(block: Block, next: readonly Block[], stored: readonly Block[]): boolean {
  const baseline = stored.find(candidate => candidate.client_id === block.client_id);
  if (!baseline || !sameBlocks([{ ...baseline, metadata: {} }], [{ ...block, sort_order: baseline.sort_order, metadata: {} }])) return false;
  // Numeric sibling orders can normalize after inserting a known neighbor.
  const nextById = new Map(next.filter(candidate => isRecord(candidate)).map(candidate => [candidate.client_id, candidate]));
  return stored.filter(candidate => candidate.client_id !== block.client_id && candidate.parent_client_id === baseline.parent_client_id)
    .every(candidate => {
      const sibling = nextById.get(candidate.client_id);
      return !sibling || sibling.parent_client_id !== block.parent_client_id
        || (candidate.sort_order < baseline.sort_order) === (sibling.sort_order < block.sort_order);
    });
}

export function normalizeBlockContentForType(value: unknown, definition: BlockTypeDefinition): Record<string, unknown> {
  if (!isRecord(value)) throw new InvalidBlockInputError('Block content must be an object.');
  const content = normalizeBlockResourceContent(normalizeBlockContent(value), definition.key);
  if (definition.key === 'core.form' && content.form_id !== undefined) {
    if (content.form_id === '') delete content.form_id;
    else if (typeof content.form_id !== 'string' || !/^[1-9][0-9]{0,18}$/u.test(content.form_id) || BigInt(content.form_id) > 9_223_372_036_854_775_807n) {
      throw new InvalidBlockInputError('The form reference is invalid.');
    }
  }
  if (definition.presentation) {
    const { conditions, ...values } = content;
    try { validatePluginValues(definition.presentation.fields, values); }
    catch { throw new InvalidBlockInputError('The Plugin block content is invalid.'); }
    if (conditions !== undefined && !definition.supports.includes('conditions')) throw new InvalidBlockInputError('This Plugin block does not support conditions.');
  }
  return content;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeBlockContent(content: Record<string, unknown>): Record<string, unknown> {
  const normalized = structuredClone(content);
  if (normalized.conditions === undefined) return normalized;
  normalized.conditions = normalizeBlockConditions(normalized.conditions);
  return normalized;
}

export function normalizeBlockConditions(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > 20) throw new InvalidBlockInputError('Block conditions exceed their bound.');
  return value.map(normalizeCondition);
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
