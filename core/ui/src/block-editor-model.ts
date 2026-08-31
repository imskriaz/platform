import type { Block, BlockTree } from '@platform/api-client';

export type BlockEditorCommand =
  | Readonly<{ type: 'insert'; block: Block; parent_client_id: string | null; index?: number }>
  | Readonly<{ type: 'update'; client_id: string; content: Readonly<Record<string, unknown>> }>
  | Readonly<{ type: 'transform'; client_id: string; block_type: string; content: Readonly<Record<string, unknown>> }>
  | Readonly<{ type: 'duplicate'; client_id: string; client_ids: Readonly<Record<string, string>>; index?: number }>
  | Readonly<{ type: 'move'; client_id: string; parent_client_id: string | null; index?: number }>
  | Readonly<{ type: 'delete'; client_id: string }>;

export function applyBlockCommand(tree: BlockTree, command: BlockEditorCommand): BlockTree {
  switch (command.type) {
    case 'insert': return insertBlock(tree, command);
    case 'update': return updateBlock(tree, command);
    case 'transform': return transformBlock(tree, command);
    case 'duplicate': return duplicateBlock(tree, command);
    case 'move': return moveBlock(tree, command);
    case 'delete': return deleteBlock(tree, command.client_id);
  }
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
    }));
  const siblings = [...blockChildren(tree, source.parent_client_id)];
  const sourceIndex = siblings.findIndex((block) => block.client_id === source.client_id);
  const rootCopy = copies.find((block) => block.client_id === command.client_ids[source.client_id])!;
  siblings.splice(boundedIndex(command.index ?? sourceIndex + 1, siblings.length), 0, rootCopy);
  const remainder = tree.blocks.filter((block) => block.parent_client_id !== source.parent_client_id);
  return { ...tree, blocks: sortTree([...remainder, ...siblings, ...copies.filter((block) => block !== rootCopy)]) };
}

export function applyBlockCommands(tree: BlockTree, commands: readonly BlockEditorCommand[]): BlockTree {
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
  const block = { ...command.block, parent_client_id: command.parent_client_id };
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
  if (command.parent_client_id === command.client_id || isDescendant(tree, command.parent_client_id, command.client_id)) {
    throw new Error('A block cannot move into itself or one of its descendants.');
  }
  const without = tree.blocks.filter((block) => block.client_id !== command.client_id);
  const siblings = without.filter((block) => block.parent_client_id === command.parent_client_id);
  const remainder = without.filter((block) => block.parent_client_id !== command.parent_client_id);
  const index = boundedIndex(command.index, siblings.length);
  siblings.splice(index, 0, { ...moving, parent_client_id: command.parent_client_id });
  return { ...tree, blocks: sortTree([...remainder, ...siblings]) };
}

function deleteBlock(tree: BlockTree, clientId: string): BlockTree {
  if (!tree.blocks.some((block) => block.client_id === clientId)) throw new Error('The block to delete does not exist.');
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
