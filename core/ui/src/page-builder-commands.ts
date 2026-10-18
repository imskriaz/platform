import type { Block, BlockTree } from '@platform/api-client';
import { parseBlockStyle, validateBlockStyleSupports, BLOCK_STYLE_LIMITS, type BlockStyle } from '@platform/extensions/block-style';
import type { BlockTypeDefinition } from '@platform/api-client';
import { BLOCK_TREE_LIMITS } from '@platform/extensions';
import { validatePageBuilderTree } from './page-builder-model.ts';
import { applyBlockCommand, blockChildren, createBlockTreeAuthoringPolicy, canMovePageBuilderBlocks, canRemovePageBuilderBlocks, assertBlockTreeAuthoringTransition, type BlockTreeAuthoringIntent, type BlockEditorCommand } from './block-editor-model.ts';

/** A bounded, canonical fragment exchanged by the editor clipboard. */
export const PAGE_BUILDER_CLIPBOARD_LIMITS = Object.freeze({
  blocks: BLOCK_TREE_LIMITS.blocks,
  bytes: 1_000_000,
});

export type PageBuilderInsertPosition = 'before' | 'after' | 'inside';
export type PageBuilderSelection = readonly string[];
export type PageBuilderMoveCommand = Readonly<{
  type: 'move';
  client_ids: PageBuilderSelection;
  parent_client_id: string | null;
  index: number;
}>;
export type PageBuilderInsertCommand = Readonly<{
  type: 'insert';
  block: Block;
  parent_client_id?: string | null;
  reference_client_id?: string | null;
  position?: PageBuilderInsertPosition;
  index?: number;
}>;
export type PageBuilderDuplicateCommand = Readonly<{
  type: 'duplicate';
  client_ids: PageBuilderSelection;
  client_id_map: Readonly<Record<string, string>>;
  index?: number;
}>;
export type PageBuilderRemoveCommand = Readonly<{ type: 'remove'; client_ids: PageBuilderSelection }>;
export type PageBuilderGroupCommand = Readonly<{
  type: 'group';
  client_ids: PageBuilderSelection;
  group: Block;
  index?: number;
}>;
export type PageBuilderUngroupCommand = Readonly<{ type: 'ungroup'; client_id: string }>;

/** Structural commands are one host-history action and are validated atomically. */
export type PageBuilderStructuralCommand =
  | PageBuilderInsertCommand
  | PageBuilderMoveCommand
  | PageBuilderDuplicateCommand
  | PageBuilderRemoveCommand
  | PageBuilderGroupCommand
  | PageBuilderUngroupCommand;

/** Basic editor commands remain accepted through this same bounded entry point. */
export type PageBuilderCommand = PageBuilderStructuralCommand | BlockEditorCommand;

export type PageBuilderClipboard = Readonly<{ version: 1; blocks: readonly Block[] }>;
export type PageBuilderClipboardImportOptions = Readonly<{
  parent_client_id: string | null;
  index?: number;
  client_id_map: Readonly<Record<string, string>>;
}>;

/** Apply exactly one canonical command, returning the original tree only for a true no-op. */
export function applyPageBuilderCommand(tree: BlockTree, command: PageBuilderCommand): BlockTree {
  validatePageBuilderTree(tree);
  let next: BlockTree;
  switch (command.type) {
    case 'insert': next = insertPageBuilderBlock(tree, command); break;
    case 'move':
      next = Array.isArray((command as Partial<PageBuilderMoveCommand>).client_ids)
        ? movePageBuilderSelection(tree, command as PageBuilderMoveCommand)
        : applyBlockCommand(tree, command as BlockEditorCommand);
      break;
    case 'duplicate':
      next = Array.isArray((command as Partial<PageBuilderDuplicateCommand>).client_ids)
        ? duplicatePageBuilderSelection(tree, command as PageBuilderDuplicateCommand)
        : applyBlockCommand(tree, command as BlockEditorCommand);
      break;
    case 'remove': next = removePageBuilderSelection(tree, command.client_ids); break;
    case 'group': next = groupPageBuilderSelection(tree, command); break;
    case 'ungroup': next = ungroupPageBuilderBlock(tree, command.client_id); break;
    default: next = applyBlockCommand(tree, command);
  }
  validatePageBuilderTree(next);
  assertBlockTreeAuthoringTransition(tree, next, pageBuilderCommandIntent(command, tree));
  return next;
}

/** Apply a bounded list as one accepted host action; no result escapes before final validation. */
export function applyPageBuilderCommands(tree: BlockTree, commands: readonly PageBuilderCommand[]): BlockTree {
  validatePageBuilderTree(tree);
  if (!Array.isArray(commands) || commands.length > BLOCK_TREE_LIMITS.blocks) throw new Error('The command sequence exceeds its bound.');
  let next = tree;
  for (const command of commands) next = applyPageBuilderCommand(next, command);
  return next;
}

/** Return the canonical inclusive range between two siblings. */
export function pageBuilderSiblingRange(tree: BlockTree, anchorClientId: string, focusClientId: string): string[] {
  validatePageBuilderTree(tree);
  const anchor = tree.blocks.find(({ client_id }) => client_id === anchorClientId);
  const focus = tree.blocks.find(({ client_id }) => client_id === focusClientId);
  if (!anchor || !focus || anchor.parent_client_id !== focus.parent_client_id) throw new Error('A selection range must contain siblings.');
  const siblings = blockChildren(tree, anchor.parent_client_id);
  const start = siblings.findIndex(({ client_id }) => client_id === anchorClientId);
  const end = siblings.findIndex(({ client_id }) => client_id === focusClientId);
  if (start < 0 || end < 0) throw new Error('The selection range is unavailable.');
  return siblings.slice(Math.min(start, end), Math.max(start, end) + 1).map(({ client_id }) => client_id);
}

/** Alias used by list-view callers. */
export const selectPageBuilderSiblingRange = pageBuilderSiblingRange;

export function insertPageBuilderBlock(tree: BlockTree, command: PageBuilderInsertCommand): BlockTree {
  validatePageBuilderTree(tree);
  const position = command.position ?? (command.reference_client_id === undefined ? 'inside' : 'after');
  if (!['before', 'after', 'inside'].includes(position)) throw new Error('The insertion position is invalid.');
  const reference = command.reference_client_id === undefined || command.reference_client_id === null
    ? undefined
    : tree.blocks.find(({ client_id }) => client_id === command.reference_client_id);
  if (command.reference_client_id !== undefined && command.reference_client_id !== null && !reference) throw new Error('The insertion reference is unavailable.');
  let parent = command.parent_client_id !== undefined ? command.parent_client_id : command.block.parent_client_id;
  let index = command.index;
  if (reference) {
    if (position === 'inside') {
      parent = reference.client_id;
      index = index ?? blockChildren(tree, parent).length;
    } else {
      parent = reference.parent_client_id;
      const siblings = blockChildren(tree, parent);
      const referenceIndex = siblings.findIndex(({ client_id }) => client_id === reference.client_id);
      index = referenceIndex + (position === 'after' ? 1 : 0);
    }
  } else if (position !== 'inside') {
    throw new Error('Before or after insertion requires a reference.');
  }
  if (parent === command.block.client_id) throw new Error('A block cannot contain itself.');
  return checkedTree(applyBlockCommand(tree, {
    type: 'insert',
    block: cloneBlock({ ...command.block, parent_client_id: parent }),
    parent_client_id: parent,
    index,
  }));
}

export function movePageBuilderSelection(tree: BlockTree, command: PageBuilderMoveCommand): BlockTree {
  validatePageBuilderTree(tree);
  const roots = selectionRoots(tree, command.client_ids);
  if (!canMovePageBuilderBlocks(tree, [...roots])) throw new Error('A selected block is locked against movement.');
  if (containsSelectedDescendant(tree, roots, command.parent_client_id)) throw new Error('A selection cannot move into itself.');
  if (!Number.isSafeInteger(command.index) || command.index < 0) throw new Error('The move target is unavailable.');
  const without = tree.blocks.filter((block) => !roots.has(block.client_id));
  const moving = blockChildren(tree, commonParent(tree, roots));
  const selected = moving.filter(({ client_id }) => roots.has(client_id));
  if (selected.length !== roots.size) throw new Error('A multi-selection must contain siblings.');
  const movedBlocks = tree.blocks
    .filter((block) => roots.has(block.client_id))
    .map((block) => ({ ...block, parent_client_id: command.parent_client_id }));
  const destinationTree = { ...tree, blocks: [...without, ...movedBlocks] };
  const destination = blockChildren(destinationTree, command.parent_client_id);
  const movedIds = new Set(selected.map(({ client_id }) => client_id));
  const existing = destination.filter(({ client_id }) => !movedIds.has(client_id));
  const insertAt = Math.min(command.index, existing.length);
  const orderedIds = [...existing.slice(0, insertAt).map(({ client_id }) => client_id), ...selected.map(({ client_id }) => client_id), ...existing.slice(insertAt).map(({ client_id }) => client_id)];
  return checkedTree(canonicalizeSiblingOrders(destinationTree, new Map([[command.parent_client_id, orderedIds]])));
}

export function duplicatePageBuilderSelection(tree: BlockTree, command: PageBuilderDuplicateCommand): BlockTree {
  validatePageBuilderTree(tree);
  const roots = selectionRoots(tree, command.client_ids);
  const parent = commonParent(tree, roots);
  const sourceSiblings = blockChildren(tree, parent);
  const selected = sourceSiblings.filter(({ client_id }) => roots.has(client_id));
  if (selected.length !== roots.size) throw new Error('A multi-selection must contain siblings.');
  const subtree = descendantIds(tree, roots);
  const sourceIds = [...subtree];
  if (sourceIds.some((id) => !command.client_id_map[id])) throw new Error('Every duplicated block requires a new client identifier.');
  if (Object.keys(command.client_id_map).some((id) => !subtree.has(id))) throw new Error('The duplicated block map contains an unknown source identifier.');
  const mappedIds = sourceIds.map((id) => command.client_id_map[id]!);
  if (new Set(mappedIds).size !== mappedIds.length || mappedIds.some((id) => tree.blocks.some((block) => block.client_id === id))) throw new Error('A duplicated block client identifier is not unique.');
  const sourceSiblingOrder = new Map(documentOrder(tree).map((id, index) => [id, index]));
  const copies = tree.blocks
    .filter(({ client_id }) => subtree.has(client_id))
    .map((block) => cloneBlock({
      ...block,
      sort_order: sourceSiblingOrder.get(block.client_id) ?? block.sort_order,
      client_id: command.client_id_map[block.client_id]!,
      parent_client_id: block.parent_client_id === null || !subtree.has(block.parent_client_id)
        ? parent
        : command.client_id_map[block.parent_client_id]!,
    }));
  const copyRoots = selected.map(({ client_id }) => command.client_id_map[client_id]!);
  const existing = sourceSiblings.map(({ client_id }) => client_id);
  const defaultIndex = Math.max(...selected.map(({ client_id }) => existing.indexOf(client_id))) + 1;
  const insertAt = boundedIndex(command.index ?? defaultIndex, existing.length);
  const orderedIds = [...existing.slice(0, insertAt), ...copyRoots, ...existing.slice(insertAt)];
  return checkedTree(canonicalizeSiblingOrders({ ...tree, blocks: [...tree.blocks, ...copies] }, new Map([[parent, orderedIds]])));
}

export function removePageBuilderSelection(tree: BlockTree, clientIds: PageBuilderSelection): BlockTree {
  validatePageBuilderTree(tree);
  const roots = selectionRoots(tree, clientIds);
  if (!canRemovePageBuilderBlocks(tree, [...roots])) throw new Error('A selected block is locked against removal.');
  let next = tree;
  for (const clientId of documentOrder(tree).filter((id) => roots.has(id))) next = applyBlockCommand(next, { type: 'delete', client_id: clientId });
  return checkedTree(canonicalizeSiblingOrders(next));
}

export const removePageBuilderBlocks = removePageBuilderSelection;

export function groupPageBuilderSelection(tree: BlockTree, command: PageBuilderGroupCommand): BlockTree {
  validatePageBuilderTree(tree);
  const roots = selectionRoots(tree, command.client_ids);
  if (!canMovePageBuilderBlocks(tree, [...roots])) throw new Error('A selected block is locked against movement.');
  if (roots.size < 2) throw new Error('Grouping requires at least two blocks.');
  const parent = commonParent(tree, roots);
  if (tree.blocks.some(({ client_id }) => client_id === command.group.client_id)) throw new Error('The group client identifier is already in use.');
  const siblings = blockChildren(tree, parent);
  const selected = siblings.filter(({ client_id }) => roots.has(client_id));
  const first = siblings.findIndex(({ client_id }) => roots.has(client_id));
  const group = cloneBlock({ ...command.group, parent_client_id: parent });
  const blocks = tree.blocks.filter(({ client_id }) => !roots.has(client_id));
  const changed = [...blocks, group, ...selected.map((block) => ({ ...block, parent_client_id: group.client_id }))];
  const order = siblings.filter(({ client_id }) => !roots.has(client_id)).map(({ client_id }) => client_id);
  order.splice(boundedIndex(command.index ?? first, order.length), 0, group.client_id);
  return checkedTree(canonicalizeSiblingOrders({ ...tree, blocks: changed }, new Map([[parent, order], [group.client_id, selected.map(({ client_id }) => client_id)] ])));
}

export function ungroupPageBuilderBlock(tree: BlockTree, clientId: string): BlockTree {
  validatePageBuilderTree(tree);
  const group = tree.blocks.find(({ client_id }) => client_id === clientId);
  if (!group) throw new Error('The group block does not exist.');
  const children = blockChildren(tree, clientId);
  if (!canUngroupPageBuilderBlock(tree, clientId)) throw new Error('A selected block is locked against movement or removal.');
  const parent = group.parent_client_id;
  const siblings = blockChildren(tree, parent);
  const groupIndex = siblings.findIndex(({ client_id }) => client_id === clientId);
  const blocks = tree.blocks
    .filter(({ client_id }) => client_id !== clientId)
    .map((block) => block.parent_client_id === clientId ? { ...block, parent_client_id: parent } : block);
  const remaining = siblings.filter(({ client_id }) => client_id !== clientId).map(({ client_id }) => client_id);
  remaining.splice(Math.max(0, groupIndex), 0, ...children.map(({ client_id }) => client_id));
  return checkedTree(canonicalizeSiblingOrders({ ...tree, blocks }, new Map([[parent, remaining]])));
}

export function exportPageBuilderClipboard(tree: BlockTree, clientIds: PageBuilderSelection): string {
  validatePageBuilderTree(tree);
  const roots = selectionRoots(tree, clientIds);
  const ids = descendantIds(tree, roots);
  const blocks = documentOrder(tree).filter((id) => ids.has(id)).map((id) => {
    const block = tree.blocks.find(({ client_id }) => client_id === id)!;
    return cloneBlock({ ...block, parent_client_id: block.parent_client_id && ids.has(block.parent_client_id) ? block.parent_client_id : null });
  });
  const payload: PageBuilderClipboard = { version: 1, blocks };
  const text = JSON.stringify(payload);
  assertClipboardBytes(text);
  return text;
}

export function parsePageBuilderClipboard(value: string): PageBuilderClipboard {
  if (typeof value !== 'string') throw new Error('The block clipboard must be JSON text.');
  assertClipboardBytes(value);
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { throw new Error('The block clipboard is not valid JSON.'); }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.blocks) || Object.keys(parsed).some((key) => key !== 'version' && key !== 'blocks')) throw new Error('The block clipboard format is unsupported.');
  const blocks = parsed.blocks as Block[];
  const ids = new Set<string>();
  for (const block of blocks) {
    if (!isRecord(block) || typeof block.client_id !== 'string' || ids.has(block.client_id)) throw new Error('The block clipboard contains duplicate identities.');
    ids.add(block.client_id);
  }
  const fragment: BlockTree = { post_id: '1', revision: 'A'.repeat(43), blocks };
  validatePageBuilderTree(fragment);
  if (blocks.length === 0) throw new Error('The block clipboard is empty.');
  return Object.freeze({ version: 1 as const, blocks: fragment.blocks.map((block) => cloneBlock(block)) });
}

export function importPageBuilderClipboard(tree: BlockTree, value: string, options: PageBuilderClipboardImportOptions): BlockTree {
  validatePageBuilderTree(tree);
  const fragment = parsePageBuilderClipboard(value);
  if (options.parent_client_id !== null && !tree.blocks.some(({ client_id }) => client_id === options.parent_client_id)) throw new Error('The clipboard destination does not exist.');
  const sourceIds = fragment.blocks.map(({ client_id }) => client_id);
  const mappedIds = sourceIds.map((id) => options.client_id_map[id]);
  if (Object.keys(options.client_id_map).some((id) => !sourceIds.includes(id)) || mappedIds.some((id) => !id) || new Set(mappedIds).size !== mappedIds.length || mappedIds.some((id) => tree.blocks.some(({ client_id }) => client_id === id))) throw new Error('The clipboard identities are not unique.');
  const sourceParent = new Map(fragment.blocks.map(({ client_id, parent_client_id }) => [client_id, parent_client_id]));
  let next = tree;
  const destinationSiblings = blockChildren(tree, options.parent_client_id);
  const insertAt = boundedIndex(options.index, destinationSiblings.length);
  let rootOffset = 0;
  for (const block of fragment.blocks) {
    const mappedParent = block.parent_client_id === null
      ? options.parent_client_id
      : options.client_id_map[block.parent_client_id];
    if (block.parent_client_id !== null && !sourceParent.has(block.parent_client_id)) throw new Error('The clipboard parent is missing.');
    next = applyBlockCommand(next, {
      type: 'insert',
      parent_client_id: mappedParent ?? null,
      index: block.parent_client_id === null ? insertAt + rootOffset++ : undefined,
      block: cloneBlock({ ...block, client_id: options.client_id_map[block.client_id]!, parent_client_id: mappedParent ?? null }),
    });
  }
  return checkedTree(canonicalizeSiblingOrders(next));
}


function selectionRoots(tree: BlockTree, clientIds: PageBuilderSelection): Set<string> {
  if (!Array.isArray(clientIds) || clientIds.length === 0 || clientIds.length > BLOCK_TREE_LIMITS.blocks) throw new Error('A block selection is required.');
  const selected = new Set<string>();
  for (const clientId of clientIds) {
    if (typeof clientId !== 'string' || selected.has(clientId) || !tree.blocks.some(({ client_id }) => client_id === clientId)) throw new Error('The block selection is invalid.');
    selected.add(clientId);
  }
  return new Set(documentOrder(tree).filter((id) => selected.has(id) && !hasSelectedAncestor(tree, id, selected)));
}

function hasSelectedAncestor(tree: BlockTree, id: string, selected: ReadonlySet<string>): boolean {
  let current = tree.blocks.find(({ client_id }) => client_id === id)?.parent_client_id ?? null;
  while (current !== null) {
    if (selected.has(current)) return true;
    current = tree.blocks.find(({ client_id }) => client_id === current)?.parent_client_id ?? null;
  }
  return false;
}

function commonParent(tree: BlockTree, roots: ReadonlySet<string>): string | null {
  const parents = new Set([...roots].map((id) => tree.blocks.find(({ client_id }) => client_id === id)?.parent_client_id ?? null));
  if (parents.size !== 1) throw new Error('Selected blocks must share a parent.');
  return parents.values().next().value as string | null;
}

function containsSelectedDescendant(tree: BlockTree, roots: ReadonlySet<string>, parent: string | null): boolean {
  if (parent === null) return false;
  return roots.has(parent) || [...roots].some((root) => isDescendant(tree, parent, root));
}

function descendantIds(tree: BlockTree, roots: ReadonlySet<string>): Set<string> {
  const ids = new Set(roots);
  let changed = true;
  while (changed) {
    changed = false;
    for (const block of tree.blocks) {
      if (block.parent_client_id !== null && ids.has(block.parent_client_id) && !ids.has(block.client_id)) { ids.add(block.client_id); changed = true; }
    }
  }
  return ids;
}

function isDescendant(tree: BlockTree, candidate: string, ancestor: string): boolean {
  let current: string | null = candidate;
  while (current !== null) {
    if (current === ancestor) return true;
    current = tree.blocks.find(({ client_id }) => client_id === current)?.parent_client_id ?? null;
  }
  return false;
}

function documentOrder(tree: BlockTree): string[] {
  const result: string[] = [];
  const visit = (parent: string | null): void => {
    for (const block of blockChildren(tree, parent)) { result.push(block.client_id); visit(block.client_id); }
  };
  visit(null);
  return result;
}

function canonicalizeSiblingOrders(tree: BlockTree, overrides?: ReadonlyMap<string | null, readonly string[]>): BlockTree {
  const byParent = new Map<string | null, Block[]>();
  for (const block of tree.blocks) {
    const list = byParent.get(block.parent_client_id) ?? [];
    list.push({ ...block });
    byParent.set(block.parent_client_id, list);
  }
  for (const [parent, siblings] of byParent) {
    const override = overrides?.get(parent);
    const byId = new Map(siblings.map((block) => [block.client_id, block]));
    if (override && (override.length !== siblings.length || new Set(override).size !== siblings.length || [...override].some((id) => !byId.has(id)))) throw new Error('The sibling order is incomplete.');
    const ordered = override ? [...override].map((id) => byId.get(id)).filter((block): block is Block => Boolean(block)) : siblings.sort((left, right) => left.sort_order - right.sort_order || left.client_id.localeCompare(right.client_id));
    for (const [index, block] of ordered.entries()) block.sort_order = index;
  }
  return { ...tree, blocks: [...byParent.values()].flat() };
}

function cloneBlock(block: Block): Block {
  return { ...block, content: structuredClone(block.content), metadata: structuredClone(block.metadata) };
}

function checkedTree(tree: BlockTree): BlockTree {
  validatePageBuilderTree(tree);
  return tree;
}

function boundedIndex(value: number | undefined, length: number): number {
  if (value === undefined) return length;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('The insertion index is invalid.');
  return Math.min(value, length);
}

function assertClipboardBytes(text: string): void {
  if (new TextEncoder().encode(text).byteLength > PAGE_BUILDER_CLIPBOARD_LIMITS.bytes) throw new Error('The block clipboard exceeds its bound.');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}







export { canMovePageBuilderBlocks, canRemovePageBuilderBlocks } from './block-editor-model.ts';

export function pageBuilderCommandIntent(command: PageBuilderCommand, tree?: BlockTree): BlockTreeAuthoringIntent {
  switch (command.type) {
    case 'move': return { movedClientIds: 'client_ids' in command ? command.client_ids : [command.client_id] };
    case 'group': return { movedClientIds: command.client_ids };
    // Ungroup changes only surviving child parents; the removed group is checked separately.
    case 'ungroup': return { movedClientIds: tree ? blockChildren(tree, command.client_id).map(({ client_id }) => client_id) : [] };
    case 'rename': return { metadataClientIds: [command.client_id] };
    case 'style': return { metadataClientIds: command.client_ids };
    case 'lock': case 'visibility': return { metadataClientIds: command.client_ids ?? [command.client_id!] };
    default: return {};
  }
}


/** Ungroup removes only the wrapper; surviving children are moved, never removed. */
export function canUngroupPageBuilderBlock(tree: BlockTree, clientId: string): boolean {
  return createBlockTreeAuthoringPolicy(tree).canUngroup(clientId);
}


/** The style clipboard never contains content, identities, names, locks or visibility. */
export function exportPageBuilderStyleClipboard(block: Block): string {
  const style = parseBlockStyle(block.metadata.style ?? {});
  return JSON.stringify({ version: 1, kind: 'style', style });
}
export function parsePageBuilderStyleClipboard(value: string): BlockStyle {
  if (typeof value !== 'string' || value.length > BLOCK_STYLE_LIMITS.clipboardBytes || new TextEncoder().encode(value).byteLength > BLOCK_STYLE_LIMITS.clipboardBytes) throw new Error('The style clipboard exceeds its bound.');
  let parsed: unknown; try { parsed = JSON.parse(value); } catch { throw new Error('The style clipboard is not valid JSON.'); }
  if (!isRecord(parsed) || Object.keys(parsed).length !== 3 || Object.keys(parsed).some((key) => !['version', 'kind', 'style'].includes(key)) || parsed.version !== 1 || !['style', 'block-style'].includes(String(parsed.kind))) throw new Error('The style clipboard format is unsupported.');
  return parseBlockStyle(parsed.style);
}
export function applyPageBuilderStyle(tree: BlockTree, clientIds: readonly string[], value: BlockStyle | null, definitions: readonly BlockTypeDefinition[]): BlockTree {
  validatePageBuilderTree(tree);
  const style = value === null ? null : parseBlockStyle(value);
  for (const id of clientIds) {
    const block = tree.blocks.find(({ client_id }) => client_id === id);
    const definition = definitions.find(({ key }) => key === block?.block_type);
    if (!definition) throw new Error('A selected block is unavailable.');
    if (style !== null) validateBlockStyleSupports(style, definition.supports);
  }
  return applyPageBuilderCommand(tree, { type: 'style', client_ids: clientIds, style });
}
