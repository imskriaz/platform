'use client';

import {
  type Block,
  type BlockPattern,
  type BlockTree,
  type BlockTypeDefinition,
  type ListPostsQuery,
  usePosts,
} from '@platform/api-client';
import { flattenFields, type FieldDefinition } from '@platform/field';
import {
  BLOCK_TREE_LIMITS,
  Button,
  ErrorState,
  Input,
  LoadingState,
  NativeSelect,
  applyPageBuilderCommand,
  blockChildren,
  insertPageBuilderPattern,
} from '@platform/ui';
import type { PageBuilderInsertion } from '@platform/ui/page-builder';
import { isSafeThemeUrl } from '@platform/ui/theme-url';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PageFormPicker } from '@platform/forms/browser/PageFormPicker';
import { useAdminTranslations } from './adminLocalization';
import { BlockPatternLibrary } from './BlockPatternLibrary';
import { useAdminForm } from '@platform/forms/browser/hooks';

export type BlockResourcePickerProps = Readonly<{
  baselineBlockTree: BlockTree;
  definition: BlockTypeDefinition;
  placement: PageBuilderInsertion;
  transformClientId?: string;
  disabled?: boolean;
  /** The host records this once so the picker is one history entry. */
  onApply: (nextTree: BlockTree, selectedId: string) => boolean;
  onCancel: () => void;
  /** The host normally supplies the active locale; this is optional for old callers. */
  postId?: string;
  locale?: string;
}>;

type ResourceContent = Readonly<Record<string, unknown>>;

function newClientId(tree: BlockTree): string {
  const existing = new Set(tree.blocks.map(({ client_id }) => client_id));
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const value = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replaceAll('-', '')
      : `resource-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    if (!existing.has(value)) return value;
  }
  throw new Error('A unique block identifier is unavailable.');
}

function treeSignature(tree: BlockTree): string {
  return JSON.stringify(tree);
}

/** Return the nearest authored Form for a placement, without trusting the client to name it. */
export function nearestFormClientId(tree: BlockTree, placement: PageBuilderInsertion, transformClientId?: string): string | undefined {
  const byId = new Map(tree.blocks.map((block) => [block.client_id, block]));
  let current = placement.referenceId ? byId.get(placement.referenceId) : undefined;
  if (placement.position !== 'inside' && current) current = current.parent_client_id ? byId.get(current.parent_client_id) : undefined;
  const seen = new Set<string>();
  while (current && !seen.has(current.client_id)) {
    seen.add(current.client_id);
    if (current.block_type === 'core.form' && current.client_id !== transformClientId) {
      return typeof current.content.form_id === 'string' ? current.content.form_id : undefined;
    }
    current = current.parent_client_id ? byId.get(current.parent_client_id) : undefined;
  }
  return undefined;
}

function nearestFormBlockId(tree: BlockTree, placement: PageBuilderInsertion, transformClientId?: string): string | undefined {
  const byId = new Map(tree.blocks.map((block) => [block.client_id, block]));
  let current = placement.referenceId ? byId.get(placement.referenceId) : undefined;
  if (placement.position !== 'inside' && current) current = current.parent_client_id ? byId.get(current.parent_client_id) : undefined;
  const seen = new Set<string>();
  while (current && !seen.has(current.client_id)) {
    seen.add(current.client_id);
    if (current.block_type === 'core.form' && current.client_id !== transformClientId) return current.client_id;
    current = current.parent_client_id ? byId.get(current.parent_client_id) : undefined;
  }
  return undefined;
}

function formFieldKeys(tree: BlockTree, formClientId: string, exceptClientId?: string): Set<string> {
  const byId = new Map(tree.blocks.map((block) => [block.client_id, block]));
  const keys = new Set<string>();
  for (const block of tree.blocks) {
    if (block.client_id === exceptClientId || block.block_type !== 'core.input' || typeof block.content.field_key !== 'string') continue;
    let parent = block.parent_client_id ? byId.get(block.parent_client_id) : undefined;
    const seen = new Set<string>();
    while (parent && !seen.has(parent.client_id) && parent.client_id !== formClientId) {
      seen.add(parent.client_id);
      parent = parent.parent_client_id ? byId.get(parent.parent_client_id) : undefined;
    }
    if (parent?.client_id === formClientId) keys.add(block.content.field_key);
  }
  return keys;
}

function resourceBlock(tree: BlockTree, blockType: string, content: ResourceContent): Block {
  const id = newClientId(tree);
  return { client_id: id, block_type: blockType, parent_client_id: null, sort_order: 0, content, metadata: {} };
}

/** Apply insertion or transformation as a single tree value. No host mutation occurs here. */
export function applyResourceTree(
  tree: BlockTree,
  definition: Pick<BlockTypeDefinition, 'key'>,
  placement: PageBuilderInsertion,
  content: ResourceContent,
  transformClientId?: string,
): { tree: BlockTree; selectedId: string } {
  if (tree.blocks.length >= BLOCK_TREE_LIMITS.blocks && !transformClientId && !placement.replaceEmpty) throw new Error('The block tree is full.');
  if (transformClientId) {
    const target = tree.blocks.find(({ client_id }) => client_id === transformClientId);
    if (!target) throw new Error('The transform target is unavailable.');
    const next = applyPageBuilderCommand(tree, { type: 'transform', client_id: transformClientId, block_type: definition.key, content });
    return { tree: next, selectedId: transformClientId };
  }
  if (placement.replaceEmpty) {
    const target = placement.referenceId ? tree.blocks.find(({ client_id }) => client_id === placement.referenceId) : undefined;
    if (!target || target.block_type !== 'core.text' || target.content.text !== '' || blockChildren(tree, target.client_id).length) throw new Error('The replacement target is not empty.');
    const next = applyPageBuilderCommand(tree, { type: 'transform', client_id: target.client_id, block_type: definition.key, content });
    return { tree: next, selectedId: target.client_id };
  }
  const block = resourceBlock(tree, definition.key, content);
  const next = applyPageBuilderCommand(tree, {
    type: 'insert', block, parent_client_id: null, reference_client_id: placement.referenceId, position: placement.position,
  });
  return { tree: next, selectedId: block.client_id };
}

function postQuery(search: string): ListPostsQuery {
  const query: ListPostsQuery = { limit: 20, offset: 0 };
  if (search.trim()) query.search = search.trim().slice(0, 160);
  return query;
}

function validPost(post: { id: string; permalink_path: string }): boolean {
  return /^[1-9][0-9]{0,18}$/u.test(post.id) && isSafeThemeUrl(post.permalink_path)
    && post.permalink_path.startsWith('/') && !post.permalink_path.startsWith('//');
}

function asFieldDefinitions(value: unknown): FieldDefinition[] {
  if (!Array.isArray(value)) return [];
  try { return flattenFields(value as Parameters<typeof flattenFields>[0]) as FieldDefinition[]; } catch { return []; }
}

export function applyResourcePattern(tree: BlockTree, pattern: BlockPattern, mode: 'copied' | 'synced', placement: PageBuilderInsertion, transformClientId?: string): { tree: BlockTree; selectedId: string } {
  if (mode === 'synced') {
    if (pattern.mode !== 'synced' || !pattern.published_revision) throw new Error('Publish this synchronized pattern first.');
    const target = transformClientId ? tree.blocks.find(block => block.client_id === transformClientId) : undefined;
    if (target && blockChildren(tree, target.client_id).length) throw new Error('A synchronized pattern cannot retain authored children.');
    return applyResourceTree(tree, { key: 'core.pattern' }, placement, { pattern_id: pattern.id }, transformClientId);
  }
  const referenceId = transformClientId ?? placement.referenceId;
  const reference = referenceId ? tree.blocks.find(block => block.client_id === referenceId) : undefined;
  if (referenceId && !reference) throw new Error('The insertion reference is unavailable.');
  if (placement.replaceEmpty && (!reference || reference.block_type !== 'core.text' || reference.content.text !== '' || blockChildren(tree, reference.client_id).length)) throw new Error('The replacement target is not empty.');
  const replacing = Boolean(transformClientId || placement.replaceEmpty);
  const parentClientId = reference ? !replacing && placement.position === 'inside' ? reference.client_id : reference.parent_client_id : null;
  const siblings = blockChildren(tree, parentClientId);
  const index = reference && (replacing || placement.position !== 'inside') ? siblings.findIndex(block => block.client_id === reference.client_id) + (!replacing && placement.position === 'after' ? 1 : 0) : undefined;
  const baseline = replacing ? applyPageBuilderCommand(tree, { type: 'delete', client_id: reference!.client_id }) : tree;
  const result = insertPageBuilderPattern(baseline, { key: 'hero', label: pattern.name, blocks: pattern.blocks }, { id: () => newClientId(tree), parentClientId, index });
  const selected = result.blocks.find(block => !baseline.blocks.some(node => node.client_id === block.client_id) && block.parent_client_id === parentClientId);
  if (!selected) throw new Error('The pattern is empty.');
  return { tree: result, selectedId: selected.client_id };
}

export function BlockResourcePicker({ baselineBlockTree, definition, placement, transformClientId, disabled = false, onApply, onCancel, postId, locale = 'en' }: BlockResourcePickerProps) {
  const __ = useAdminTranslations();
  const owner = `${baselineBlockTree.post_id}:${baselineBlockTree.revision}:${transformClientId ?? ''}:${treeSignature(baselineBlockTree)}`;
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const [formId, setFormId] = useState(() => nearestFormClientId(baselineBlockTree, placement, transformClientId) ?? '');
  const nearestForm = nearestFormBlockId(baselineBlockTree, placement, transformClientId);
  const [fieldKey, setFieldKey] = useState('');
  const [postSearch, setPostSearch] = useState('');
  const [settledSearch, setSettledSearch] = useState('');
  const [querySearch, setQuerySearch] = useState('');
  const [queryLimit, setQueryLimit] = useState('10');
  const [notice, setNotice] = useState('');
  const applied = useRef(false);
  const form = useAdminForm(formId);
  const formFields = useMemo(() => asFieldDefinitions(form.data?.schema?.groups), [form.data?.schema?.groups]);
  const boundKeys = useMemo(() => nearestForm ? formFieldKeys(baselineBlockTree, nearestForm, transformClientId) : new Set<string>(), [baselineBlockTree, nearestForm, transformClientId]);
  const inputFields = useMemo(() => formFields.filter((field) => !field.input.remove_field && (!boundKeys.has(field.key) || field.key === fieldKey)), [boundKeys, fieldKey, formFields]);
  const posts = usePosts(postQuery(settledSearch), { enabled: definition.key === 'core.post-card', retry: false });
  useEffect(() => { const timer = setTimeout(() => setSettledSearch(postSearch.slice(0, 160)), 250); return () => clearTimeout(timer); }, [postSearch]);
  useEffect(() => {
    const next = nearestFormClientId(baselineBlockTree, placement, transformClientId) ?? '';
    setFormId(next); setFieldKey(''); setNotice(''); applied.current = false;
  }, [owner, placement, baselineBlockTree, transformClientId]);

  function submit(content: ResourceContent, tree = baselineBlockTree, selectedId?: string): boolean {
    if (disabled || applied.current || ownerRef.current !== owner) return false;
    if (!navigator.onLine) { setNotice(__('Reconnect before applying this resource.')); return false; }
    try {
      const result = selectedId ? { tree, selectedId } : applyResourceTree(tree, definition, placement, content, transformClientId);
      const accepted = onApply(result.tree, result.selectedId);
      if (accepted) { applied.current = true; setNotice(''); return true; }
    } catch { setNotice(__('This resource cannot be inserted at that location.')); }
    return false;
  }

  function submitInput() {
    if (!fieldKey || !formId || form.isFetching || form.isError || !form.data || form.data.id !== formId || !inputFields.some(field => field.key === fieldKey) || boundKeys.has(fieldKey)) { setNotice(__('Choose an available Form field before applying.')); return; }
    try {
    const inputContent = { form_id: formId, field_key: fieldKey };
    const existingFormId = nearestFormBlockId(baselineBlockTree, placement, transformClientId);
    if (existingFormId) {
      submit(inputContent); return;
    }
    if (transformClientId) {
      // A standalone Input needs a Form parent; reuse the transform target as that parent.
      let next = applyPageBuilderCommand(baselineBlockTree, { type: 'transform', client_id: transformClientId, block_type: 'core.form', content: { form_id: formId } });
      const inputClientId = newClientId(next);
      next = applyPageBuilderCommand(next, { type: 'insert', block: { client_id: inputClientId, block_type: 'core.input', parent_client_id: transformClientId, sort_order: 0, content: inputContent, metadata: {} }, parent_client_id: transformClientId, index: 0 });
      submit(inputContent, next, inputClientId);
      return;
    }
    if (placement.replaceEmpty) {
      const target = placement.referenceId ? baselineBlockTree.blocks.find(({ client_id }) => client_id === placement.referenceId) : undefined;
      if (!target || target.block_type !== 'core.text' || target.content.text !== '' || blockChildren(baselineBlockTree, target.client_id).length) { setNotice(__('The replacement target is not empty.')); return; }
      let next = applyPageBuilderCommand(baselineBlockTree, { type: 'transform', client_id: target.client_id, block_type: 'core.form', content: { form_id: formId } });
      const inputClientId = newClientId(next);
      next = applyPageBuilderCommand(next, { type: 'insert', block: { client_id: inputClientId, block_type: 'core.input', parent_client_id: target.client_id, sort_order: 0, content: inputContent, metadata: {} }, parent_client_id: target.client_id, index: 0 });
      submit(inputContent, next, inputClientId);
      return;
    }
    // A standalone Input is never persisted: one host callback inserts its Form parent and child.
      const formClientId = newClientId(baselineBlockTree);
      const inputClientId = newClientId({ ...baselineBlockTree, blocks: [...baselineBlockTree.blocks, { client_id: formClientId, block_type: 'core.form', parent_client_id: null, sort_order: 0, content: { form_id: formId }, metadata: {} }] });
      const formBlock: Block = { client_id: formClientId, block_type: 'core.form', parent_client_id: null, sort_order: 0, content: { form_id: formId }, metadata: {} };
      const inputBlock: Block = { client_id: inputClientId, block_type: 'core.input', parent_client_id: formClientId, sort_order: 0, content: inputContent, metadata: {} };
      let next = applyPageBuilderCommand(baselineBlockTree, { type: 'insert', block: formBlock, parent_client_id: null, reference_client_id: placement.referenceId, position: placement.position });
      next = applyPageBuilderCommand(next, { type: 'insert', block: inputBlock, parent_client_id: formClientId, index: 0 });
      submit(inputContent, next, inputClientId);
    } catch { setNotice(__('This Form field cannot be inserted at that location.')); }
  }

  function submitPattern(pattern: BlockPattern, mode: 'copied' | 'synced'): boolean {
    try {
      const result = applyResourcePattern(baselineBlockTree, pattern, mode, placement, transformClientId);
      return submit({}, result.tree, result.selectedId);
    } catch { setNotice(__('The pattern could not be inserted. Reload it and try again.')); return false; }
  }

  const currentBlock = transformClientId ? baselineBlockTree.blocks.find(({ client_id }) => client_id === transformClientId) : undefined;
  const isInput = definition.key === 'core.input';
  return <section className="grid min-w-0 grid-cols-1 gap-3" aria-label={__('Resource settings')}>
    {notice && <p role="alert" className="text-sm text-[var(--danger)]">{notice}</p>}
    {definition.key === 'core.form' && <PageFormPicker value={formId} disabled={disabled || Boolean(nearestForm)} onChange={setFormId} />}
    {isInput && <>
      <PageFormPicker value={formId} disabled={disabled || Boolean(nearestForm)} onChange={setFormId} />
      {form.isLoading && <LoadingState message={__('Loading Form fields…')} />}
      {form.isError && <ErrorState title={__('Form unavailable')} onRetry={() => void form.refetch()} />}
      {form.data && <label className="grid min-w-0 grid-cols-1 gap-1"><span className="text-sm font-semibold">{__('Field')}</span><NativeSelect value={fieldKey} disabled={disabled || Boolean(nearestForm && formId !== nearestFormClientId(baselineBlockTree, placement, transformClientId)) || formFields.length === 0} onChange={(event) => setFieldKey(event.currentTarget.value)}><option value="">{__('Choose a field')}</option>{inputFields.map((field) => <option key={field.key} value={field.key}>{field.general.label || field.key}</option>)}</NativeSelect>{inputFields.length === 0 && <span className="text-xs text-[var(--text-secondary)]">{__('All available fields are already used in this Form.')}</span>}</label>}
    </>}
    {definition.key === 'core.post-card' && <PostPicker search={postSearch} setSearch={setPostSearch} query={posts} disabled={disabled} onPick={(id) => submit({ post_id: id })} __={__} />}
    {definition.key === 'core.query' && <label className="grid min-w-0 grid-cols-1 gap-1"><span className="text-sm font-semibold">{__('Search published Posts')}</span><Input value={querySearch} maxLength={160} disabled={disabled} onChange={(event) => setQuerySearch(event.currentTarget.value)} placeholder={__('Optional search')} /><NativeSelect value={queryLimit} disabled={disabled} onChange={(event) => setQueryLimit(event.currentTarget.value)}><option value="5">5</option><option value="10">10</option><option value="20">20</option></NativeSelect></label>}
    {definition.key === 'core.pattern' && <BlockPatternLibrary postId={postId ?? baselineBlockTree.post_id} locale={locale} disabled={disabled} onInsert={submitPattern} />}
    {definition.key !== 'core.pattern' && <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="ghost" disabled={disabled} onClick={onCancel}>{__('Cancel')}</Button><Button type="button" disabled={disabled || (isInput && (!formId || !fieldKey)) || (definition.key === 'core.form' && !formId)} onClick={() => {
      if (isInput) submitInput();
      else if (definition.key === 'core.query') submit({ search: querySearch.trim().slice(0, 160), limit: Math.min(20, Math.max(1, Number(queryLimit) || 10)), offset: 0 });
      else if (definition.key === 'core.form') submit({ form_id: formId });
      else submit(currentBlock?.content ?? {});
    }}>{__('Apply')}</Button></div>}
  </section>;
}

function PostPicker({ search, setSearch, query, disabled, onPick, __ }: { search: string; setSearch: (value: string) => void; query: ReturnType<typeof usePosts>; disabled: boolean; onPick: (id: string) => void; __: (message: string) => string }) {
  const items = query.data?.items.filter(validPost) ?? [];
  return <div className="grid min-w-0 grid-cols-1 gap-2"><label className="grid min-w-0 grid-cols-1 gap-1"><span className="text-sm font-semibold">{__('Search published Posts')}</span><Input type="search" maxLength={160} value={search} disabled={disabled} onChange={(event) => setSearch(event.currentTarget.value)} /></label>{query.isLoading && <LoadingState message={__('Loading Posts…')} />}{query.isError && <ErrorState title={__('Posts unavailable')} onRetry={() => void query.refetch()} />}{!query.isLoading && !query.isError && items.length === 0 && <p role="status" className="text-sm text-[var(--text-secondary)]">{__('No safe published Posts found.')}</p>}<div className="grid min-w-0 grid-cols-1 gap-2">{items.map((post) => <Button key={post.id} type="button" variant="outline" className="min-h-11 min-w-0 justify-start whitespace-normal break-words text-left [overflow-wrap:anywhere]" disabled={disabled} onClick={() => onPick(post.id)}>{post.title}</Button>)}</div></div>;
}
