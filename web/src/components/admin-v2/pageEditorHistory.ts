import type { BlockTree } from '@platform/api-client';
import { samePageBlocks } from './contentPersistence';

export const PAGE_EDITOR_HISTORY_LIMIT = 100;
export type PageEditorHistory = Readonly<{ past: readonly BlockTree[]; present: BlockTree; future: readonly BlockTree[] }>;
export type PageEditorHistoryGroup = Readonly<{ key: string; baseline: BlockTree }>;

export function appendPageEditorHistory(current: PageEditorHistory, next: BlockTree, previousGroup?: PageEditorHistoryGroup, key?: string): Readonly<{ history: PageEditorHistory; group?: PageEditorHistoryGroup }> {
  if (next.post_id !== current.present.post_id || next.revision !== current.present.revision) throw new Error('A history edit must retain its document and revision.');
  if (samePageBlocks(next.blocks, current.present.blocks)) return { history: current, group: key === previousGroup?.key ? previousGroup : undefined };
  const continuing = Boolean(key && previousGroup?.key === key);
  const group = key ? continuing ? previousGroup : { key, baseline: current.present } : undefined;
  let past = continuing ? current.past : [...current.past.slice(-(PAGE_EDITOR_HISTORY_LIMIT - 1)), current.present];
  const cancelled = Boolean(continuing && group && samePageBlocks(next.blocks, group.baseline.blocks));
  if (cancelled) past = past.slice(0, -1);
  return { history: { past, present: next, future: [] }, group: cancelled ? undefined : group };
}
