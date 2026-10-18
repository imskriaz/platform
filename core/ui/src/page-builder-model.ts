import type { BlockTree } from '@platform/api-client';
import { validateBlockTreeResponse } from '@platform/api-client';
import { applyBlockCommand, blockChildren } from './block-editor-model.ts';

export { BLOCK_TREE_LIMITS } from '@platform/extensions';
export type PageBuilderMoveTarget = Readonly<{ parentClientId: string | null; index: number }>;

/** The editor consumes the same canonical validation as API replies. */
export function validatePageBuilderTree(tree: BlockTree): void { validateBlockTreeResponse(tree); }

export function pageBuilderMoveTarget(tree: BlockTree, sourceId: string, targetId: string | null, position: 'before' | 'after' | 'inside'): PageBuilderMoveTarget {
  validatePageBuilderTree(tree);
  const source = tree.blocks.find(({ client_id }) => client_id === sourceId);
  const target = tree.blocks.find(({ client_id }) => client_id === targetId);
  if (!source || targetId !== null && !target || targetId === null && position !== 'inside') throw new Error('The move target is unavailable.');
  const parentClientId = position === 'inside' ? targetId : target!.parent_client_id;
  const siblings = blockChildren(tree, parentClientId).filter(({ client_id }) => client_id !== sourceId);
  const index = position === 'inside' ? siblings.length : siblings.findIndex(({ client_id }) => client_id === targetId) + (position === 'after' ? 1 : 0);
  if (index < 0 || targetId === sourceId) throw new Error('The move target is unavailable.');
  const destination = { parentClientId, index };
  movePageBuilderBlock(tree, sourceId, destination);
  return destination;
}

/** Pointer previews remain transient; one accepted command creates one host history entry. */
export function movePageBuilderBlock(tree: BlockTree, sourceId: string, target: PageBuilderMoveTarget): BlockTree {
  validatePageBuilderTree(tree);
  const source = tree.blocks.find(({ client_id }) => client_id === sourceId);
  const siblings = blockChildren(tree, target.parentClientId).filter(({ client_id }) => client_id !== sourceId);
  if (!source || !Number.isSafeInteger(target.index) || target.index < 0 || target.index > siblings.length) throw new Error('The move target is unavailable.');
  if (source.parent_client_id === target.parentClientId && blockChildren(tree, target.parentClientId).findIndex(({ client_id }) => client_id === sourceId) === target.index) return tree;
  const next = applyBlockCommand(tree, { type: 'move', client_id: sourceId, parent_client_id: target.parentClientId, index: target.index });
  validatePageBuilderTree(next);
  return next;
}
