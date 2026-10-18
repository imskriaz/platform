import { validateBlockTreeResponse, type Block, type BlockTree } from '@platform/api-client';
import { BLOCK_TREE_LIMITS } from '@platform/extensions';
import { parseBlockStyle, type BlockStyle } from '@platform/extensions/block-style';
import { parseBlockMetadata } from '@platform/extensions/block-metadata';

export type BlockEditorCommand =
  | Readonly<{ type: 'insert'; block: Block; parent_client_id: string | null; index?: number }>
  | Readonly<{ type: 'update'; client_id: string; content: Readonly<Record<string, unknown>> }>
  | Readonly<{ type: 'transform'; client_id: string; block_type: string; content: Readonly<Record<string, unknown>> }>
  | Readonly<{ type: 'duplicate'; client_id: string; client_ids: Readonly<Record<string, string>>; index?: number }>
  | Readonly<{ type: 'move'; client_id: string; parent_client_id: string | null; index?: number }>
  | Readonly<{ type: 'delete'; client_id: string }>
  | Readonly<{ type: 'style'; client_ids: readonly string[]; style: BlockStyle | null }>
  | Readonly<{ type: 'rename'; client_id: string; name: string | null }>
  | Readonly<({ client_id: string; client_ids?: never } | { client_ids: readonly string[]; client_id?: never }) & { type: 'lock'; lock: NonNullable<Block['metadata']['lock']> | null }>
  | Readonly<({ client_id: string; client_ids?: never } | { client_ids: readonly string[]; client_id?: never }) & { type: 'visibility'; visibility: NonNullable<Block['metadata']['visibility']> | null }>;

export function applyBlockCommand(tree: BlockTree, command: BlockEditorCommand): BlockTree {
  validateBlockTreeResponse(tree);
  let next: BlockTree;
  switch (command.type) {
    case 'insert': next = insertBlock(tree, command); break;
    case 'update': next = updateBlock(tree, command); break;
    case 'transform': next = transformBlock(tree, command); break;
    case 'duplicate': next = duplicateBlock(tree, command); break;
    case 'move': next = moveBlock(tree, command); break;
    case 'delete': next = deleteBlock(tree, command.client_id); break;
    case 'rename': case 'lock': case 'visibility': case 'style': next = updateMetadata(tree, command); break;
    default: throw new Error('The block command is invalid.');
  }
  const intent: BlockTreeAuthoringIntent = command.type === 'move' ? { movedClientIds: [command.client_id] }
    : command.type === 'rename' ? { metadataClientIds: [command.client_id] }
    : command.type === 'lock' || command.type === 'visibility' || command.type === 'style' ? { metadataClientIds: command.client_ids ?? ('client_id' in command ? [command.client_id!] : []) } : {};
  assertBlockTreeAuthoringTransition(tree, next, intent);
  return next;
}

function transformBlock(tree: BlockTree, command: Extract<BlockEditorCommand, { type: 'transform' }>): BlockTree {
  let found = false;
  const blocks = tree.blocks.map((block) => {
    if (block.client_id !== command.client_id) return block;
    found = true;
    return { ...block, block_type: command.block_type, content: { ...command.content } };
  });
  if (!found) throw new Error('The block to transform does not exist.');
  return { ...tree, blocks };
}

function duplicateBlock(tree: BlockTree, command: Extract<BlockEditorCommand, { type: 'duplicate' }>): BlockTree {
  const source = tree.blocks.find((block) => block.client_id === command.client_id);
  if (!source) throw new Error('The block to duplicate does not exist.');
  const subtree = descendantIds(tree, source.client_id);
  if (!command.client_ids || typeof command.client_ids !== 'object' || Array.isArray(command.client_ids) || Object.keys(command.client_ids).length !== subtree.size || Object.keys(command.client_ids).some((id) => !subtree.has(id))) throw new Error('Every duplicated block requires an exact bounded client identifier map.');
  for (const sourceId of subtree) {
    const targetId = command.client_ids[sourceId];
    if (!targetId) throw new Error('Every duplicated block requires a new client identifier.');
    if (tree.blocks.some((block) => block.client_id === targetId) || Object.values(command.client_ids).filter((id) => id === targetId).length > 1) {
      throw new Error('A duplicated block client identifier is not unique.');
    }
  }
  const copies = tree.blocks
    .filter((block) => subtree.has(block.client_id))
    .map((block) => ({
      ...block,
      client_id: command.client_ids[block.client_id]!,
      parent_client_id: block.client_id === source.client_id
        ? source.parent_client_id
        : command.client_ids[block.parent_client_id!]!,
      content: structuredClone(block.content),
      metadata: structuredClone(block.metadata),
    }));
  const siblings = [...blockChildren(tree, source.parent_client_id)];
  const sourceIndex = siblings.findIndex((block) => block.client_id === source.client_id);
  const rootCopy = copies.find((block) => block.client_id === command.client_ids[source.client_id])!;
  siblings.splice(boundedIndex(command.index ?? sourceIndex + 1, siblings.length), 0, rootCopy);
  const remainder = tree.blocks.filter((block) => block.parent_client_id !== source.parent_client_id);
  return { ...tree, blocks: sortTree([...remainder, ...siblings, ...copies.filter((block) => block !== rootCopy)]) };
}

export function applyBlockCommands(tree: BlockTree, commands: readonly BlockEditorCommand[]): BlockTree {
  if (!Array.isArray(commands) || commands.length > BLOCK_TREE_LIMITS.blocks) throw new Error('The command sequence exceeds its bound.');
  return commands.reduce(applyBlockCommand, tree);
}

export function blockChildren(tree: BlockTree, parentClientId: string | null): readonly Block[] {
  return tree.blocks
    .filter((block) => block.parent_client_id === parentClientId)
    .sort((left, right) => left.sort_order - right.sort_order || left.client_id.localeCompare(right.client_id));
}

function insertBlock(tree: BlockTree, command: Extract<BlockEditorCommand, { type: 'insert' }>): BlockTree {
  if (tree.blocks.some((block) => block.client_id === command.block.client_id)) throw new Error('A block with this client identifier already exists.');
  assertParent(tree, command.parent_client_id);
  parseBlockMetadata(command.block.metadata);
  const block = { ...command.block, parent_client_id: command.parent_client_id, content: structuredClone(command.block.content), metadata: structuredClone(command.block.metadata) };
  const siblings = [...blockChildren(tree, command.parent_client_id)];
  const remainder = tree.blocks.filter((candidate) => candidate.parent_client_id !== command.parent_client_id);
  const index = boundedIndex(command.index, siblings.length);
  siblings.splice(index, 0, block);
  return { ...tree, blocks: sortTree([...remainder, ...siblings]) };
}

function updateBlock(tree: BlockTree, command: Extract<BlockEditorCommand, { type: 'update' }>): BlockTree {
  let found = false;
  const blocks = tree.blocks.map((block) => {
    if (block.client_id !== command.client_id) return block;
    found = true;
    return { ...block, content: { ...block.content, ...command.content } };
  });
  if (!found) throw new Error('The block to update does not exist.');
  return { ...tree, blocks };
}

function moveBlock(tree: BlockTree, command: Extract<BlockEditorCommand, { type: 'move' }>): BlockTree {
  const moving = tree.blocks.find((block) => block.client_id === command.client_id);
  if (!moving) throw new Error('The block to move does not exist.');
  assertParent(tree, command.parent_client_id);
  if (!canMovePageBuilderBlocks(tree, [command.client_id])) throw new Error('A selected block is locked against movement.');
  if (command.parent_client_id === command.client_id || isDescendant(tree, command.parent_client_id, command.client_id)) {
    throw new Error('A block cannot move into itself or one of its descendants.');
  }
  const without = tree.blocks.filter((block) => block.client_id !== command.client_id);
  const siblings = [...blockChildren({ ...tree, blocks: without }, command.parent_client_id)];
  const remainder = without.filter((block) => block.parent_client_id !== command.parent_client_id);
  const index = boundedIndex(command.index, siblings.length);
  siblings.splice(index, 0, { ...moving, parent_client_id: command.parent_client_id });
  return { ...tree, blocks: sortTree([...remainder, ...siblings]) };
}

function deleteBlock(tree: BlockTree, clientId: string): BlockTree {
  if (!tree.blocks.some((block) => block.client_id === clientId)) throw new Error('The block to delete does not exist.');
  if (!canRemovePageBuilderBlocks(tree, [clientId])) throw new Error('A selected block is locked against removal.');
  const removed = new Set([clientId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const block of tree.blocks) {
      if (block.parent_client_id && removed.has(block.parent_client_id) && !removed.has(block.client_id)) {
        removed.add(block.client_id);
        changed = true;
      }
    }
  }
  return { ...tree, blocks: tree.blocks.filter((block) => !removed.has(block.client_id)) };
}

function descendantIds(tree: BlockTree, clientId: string): Set<string> {
  const ids = new Set([clientId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const block of tree.blocks) {
      if (block.parent_client_id && ids.has(block.parent_client_id) && !ids.has(block.client_id)) {
        ids.add(block.client_id);
        changed = true;
      }
    }
  }
  return ids;
}

function assertParent(tree: BlockTree, parentClientId: string | null): void {
  if (parentClientId !== null && !tree.blocks.some((block) => block.client_id === parentClientId)) {
    throw new Error('The block parent does not exist.');
  }
}

function isDescendant(tree: BlockTree, candidate: string | null, ancestor: string): boolean {
  let current = candidate;
  const visited = new Set<string>();
  while (current !== null && !visited.has(current)) {
    visited.add(current);
    const block = tree.blocks.find((item) => item.client_id === current);
    current = block?.parent_client_id ?? null;
    if (current === ancestor) return true;
  }
  return false;
}

function boundedIndex(value: number | undefined, length: number): number {
  if (value === undefined || !Number.isSafeInteger(value)) return length;
  return Math.max(0, Math.min(value, length));
}

function sortTree(blocks: readonly Block[]): Block[] {
  const normalized = blocks.map((block) => ({ ...block }));
  const byParent = new Map<string | null, Block[]>();
  for (const block of normalized) {
    const siblings = byParent.get(block.parent_client_id) ?? [];
    siblings.push(block);
    byParent.set(block.parent_client_id, siblings);
  }
  for (const siblings of byParent.values()) siblings.forEach((block, index) => { block.sort_order = index; });
  return normalized.sort((left, right) => {
    const parent = (left.parent_client_id ?? '').localeCompare(right.parent_client_id ?? '');
    return parent || left.sort_order - right.sort_order || left.client_id.localeCompare(right.client_id);
  });
}


export type BlockTreeAuthoringIntent = Readonly<{
  movedClientIds?: readonly string[];
  metadataClientIds?: readonly string[];
}>;

export type BlockTreeAuthoringPolicy = Readonly<{
  canMove(clientIds: readonly string[]): boolean;
  canRemove(clientIds: readonly string[]): boolean;
  canUngroup(clientId: string): boolean;
}>;

/** One immutable render snapshot indexes descendant locks; command admission always rebuilds it. */
export function createBlockTreeAuthoringPolicy(tree: BlockTree): BlockTreeAuthoringPolicy {
  validateBlockTreeResponse(tree);
  const locks = new Map(tree.blocks.map((block) => [block.client_id, {
    parent: block.parent_client_id, move: Number(block.metadata.lock?.move === true),
    remove: Number(block.metadata.lock?.remove === true), ownRemove: block.metadata.lock?.remove === true,
    ownMove: Number(block.metadata.lock?.move === true),
  }]));
  // Canonical validation already bounds depth and rejects cycles/missing parents.
  for (const block of tree.blocks) {
    const move = Number(block.metadata.lock?.move === true); const remove = Number(block.metadata.lock?.remove === true);
    if (!move && !remove) continue;
    let parent = block.parent_client_id;
    while (parent !== null) {
      const ancestor = locks.get(parent)!;
      ancestor.move += move; ancestor.remove += remove; parent = ancestor.parent;
    }
  }
  const canChange = (clientIds: readonly string[], lock: 'move' | 'remove'): boolean => {
    if (!Array.isArray(clientIds) || !clientIds.length || clientIds.length > BLOCK_TREE_LIMITS.blocks || new Set(clientIds).size !== clientIds.length) return false;
    return clientIds.every((id) => { const source = locks.get(id); return source !== undefined && source[lock] === 0; });
  };
  return Object.freeze({
    canMove: (clientIds: readonly string[]) => canChange(clientIds, 'move'),
    canRemove: (clientIds: readonly string[]) => canChange(clientIds, 'remove'),
    // Ungroup removes the wrapper and moves children; child removal locks survive unchanged.
    canUngroup: (clientId: string) => { const source = locks.get(clientId); return Boolean(source && !source.ownRemove && source.move === source.ownMove); },
  });
}

/** Descendant locks protect the whole selected subtree, including unavailable Plugin blocks. */
export function canMovePageBuilderBlocks(tree: BlockTree, clientIds: readonly string[]): boolean {
  return createBlockTreeAuthoringPolicy(tree).canMove(clientIds);
}

export function canRemovePageBuilderBlocks(tree: BlockTree, clientIds: readonly string[]): boolean {
  return createBlockTreeAuthoringPolicy(tree).canRemove(clientIds);
}

/** Arbitrary code/host replacement cannot silently unlock or displace a protected subtree. */
export function assertBlockTreeAuthoringTransition(previous: BlockTree, next: BlockTree, intent: BlockTreeAuthoringIntent = {}): void {
  validateBlockTreeResponse(previous); validateBlockTreeResponse(next);
  if (previous.post_id !== next.post_id || previous.revision !== next.revision) throw new Error('The block draft owner or revision changed.');
  for (const ids of [intent.movedClientIds ?? [], intent.metadataClientIds ?? []]) if (!Array.isArray(ids) || ids.length > BLOCK_TREE_LIMITS.blocks || new Set(ids).size !== ids.length) throw new Error('The authoring intent is invalid.');
  const moved = new Set(intent.movedClientIds ?? []);
  const metadata = new Set(intent.metadataClientIds ?? []);
  for (const ids of [moved, metadata]) if (ids.size > BLOCK_TREE_LIMITS.blocks || [...ids].some((id) => !previous.blocks.some((block) => block.client_id === id))) throw new Error('The authoring intent is invalid.');
  if (moved.size && !canMovePageBuilderBlocks(previous, [...moved])) throw new Error('A selected block is locked against movement.');
  const previousById = new Map(previous.blocks.map((block) => [block.client_id, block]));
  const nextById = new Map(next.blocks.map((block) => [block.client_id, block]));
  const siblingOrders = new Map<string | null, { before: string[]; after: string[] }>();
  const order = (parent: string | null) => {
    const cached = siblingOrders.get(parent);
    if (cached) return cached;
    const before = blockChildren(previous, parent).filter((sibling) => !moved.has(sibling.client_id) && nextById.get(sibling.client_id)?.parent_client_id === parent).map(({ client_id }) => client_id);
    const surviving = new Set(before);
    const result = { before, after: blockChildren(next, parent).filter(({ client_id }) => surviving.has(client_id)).map(({ client_id }) => client_id) };
    siblingOrders.set(parent, result); return result;
  };
  for (const block of previous.blocks) {
    const replacement = nextById.get(block.client_id);
    if (!replacement) {
      if (block.metadata.lock?.remove) throw new Error('A selected block is locked against removal.');
      continue;
    }
    if (!metadata.has(block.client_id) && (block.metadata.lock?.move && !replacement.metadata.lock?.move || block.metadata.lock?.remove && !replacement.metadata.lock?.remove)) throw new Error('Unlock the block before changing its protected structure.');
    if (!block.metadata.lock?.move) continue;
    let old: Block | undefined = block;
    while (old) {
      const current = nextById.get(old.client_id);
      if (!current || old.parent_client_id !== current.parent_client_id) throw new Error('A selected block is locked against movement.');
      // Insertions/removals and explicitly moved neighbors do not move this stationary block.
      const { before, after } = order(old.parent_client_id);
      const beforeIndex = before.indexOf(old.client_id); const afterIndex = after.indexOf(old.client_id);
      const priorNeighbors = new Set(after.slice(0, afterIndex));
      if (beforeIndex !== afterIndex || before.slice(0, beforeIndex).some((id) => !priorNeighbors.has(id))) throw new Error('A selected block is locked against movement.');
      old = old.parent_client_id === null ? undefined : previousById.get(old.parent_client_id);
    }
  }
}

function updateMetadata(tree: BlockTree, command: Extract<BlockEditorCommand, { type: 'rename' | 'lock' | 'visibility' | 'style' }>): BlockTree {
  const ids = command.type !== 'rename' && command.client_ids !== undefined ? command.client_ids : ['client_id' in command ? command.client_id! : ''];
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > BLOCK_TREE_LIMITS.blocks || new Set(ids).size !== ids.length || ids.some((id) => !tree.blocks.some(({ client_id }) => client_id === id))) throw new Error('The block metadata selection is invalid.');
  const changed = new Map<string, Block['metadata']>();
  for (const id of ids) {
    const source = tree.blocks.find(({ client_id }) => client_id === id)!;
    const metadata = structuredClone(source.metadata);
    switch (command.type) {
      case 'style': if (command.style === null) delete metadata.style; else metadata.style = parseBlockStyle(command.style); break;
      case 'rename': if (command.name === null) delete metadata.name; else metadata.name = command.name; break;
      case 'lock': if (command.lock === null) delete metadata.lock; else metadata.lock = structuredClone(command.lock); break;
      case 'visibility': if (command.visibility === null) delete metadata.visibility; else metadata.visibility = structuredClone(command.visibility); break;
    }
    parseBlockMetadata(metadata);
    if (JSON.stringify(metadata) !== JSON.stringify(source.metadata)) changed.set(id, metadata);
  }
  if (!changed.size) return tree;
  return { ...tree, blocks: tree.blocks.map((block) => changed.has(block.client_id) ? { ...block, metadata: changed.get(block.client_id)! } : block) };
}
