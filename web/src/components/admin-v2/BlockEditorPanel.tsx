'use client';

import {
  ApiError,
  type Block,
  type BlockTree,
  type BlockTypeDefinition,
  useAdminPostBlocks,
  useApiInfo,
  useBlockTypes,
  useReplaceAdminPostBlocks,
} from '@platform/api-client';
import {
  BlockInspector,
  Button,
  ErrorState,
  LoadingState,
  applyBlockCommand,
  blockChildren,
  blockEditorFieldSchema,
  createBlockThemeRegistry,
} from '@platform/ui';
import { Copy, CornerDownRight, GripVertical, Plus, Redo2, Save, Trash2, Undo2 } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
  type KeyboardEvent,
} from 'react';
import { useSiteTheme } from '@/themes/useSiteTheme';
import { localizeAdminSchema, useAdminLocale, useAdminTranslations } from './adminLocalization';
import { useOwnerCatalogs } from '@/extensions/owner-localization';
import { createInstalledBlockTheme, installedBlockDefaults, unavailableBlockNotice } from '@/extensions/installed-blocks';

const MAX_HISTORY = 100;

type EditorHistory = Readonly<{
  past: readonly BlockTree[];
  present: BlockTree;
  future: readonly BlockTree[];
}>;

export type BlockEditorHandle = Readonly<{
  save(): Promise<boolean>;
}>;

type BlockEditorPanelProps = Readonly<{
  postId?: string;
  markdown: string;
  disabled?: boolean;
  onCreateDraft: () => Promise<string>;
  onDirtyChange?: (dirty: boolean) => void;
}>;

export const BlockEditorPanel = forwardRef<BlockEditorHandle, BlockEditorPanelProps>(function BlockEditorPanel({
  postId,
  markdown,
  disabled = false,
  onCreateDraft,
  onDirtyChange,
}, ref) {
  const __ = useAdminTranslations();
  const catalog = useBlockTypes({ retry: false });
  const remote = useAdminPostBlocks(postId ?? '', { enabled: Boolean(postId), retry: false });
  const replace = useReplaceAdminPostBlocks();
  const replaceBlocks = replace.mutateAsync;
  const info = useApiInfo({ retry: false });
  const activeTheme = useSiteTheme();
  const [history, setHistory] = useState<EditorHistory>();
  const [selectedId, setSelectedId] = useState<string>();
  const [insertParent, setInsertParent] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [validationError, setValidationError] = useState('');
  const [latestConflict, setLatestConflict] = useState<BlockTree>();
  const [creating, setCreating] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'canvas' | 'inserter' | 'inspector'>('canvas');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const dirty = Boolean(history?.past.length);
  const tree = history?.present;
  const definitions = useMemo(() => catalog.data?.items ?? [], [catalog.data?.items]);
  const selected = tree?.blocks.find((block) => block.client_id === selectedId);
  const orderedBlocks = tree ? flattenBlocks(tree) : [];
  const locale = useAdminLocale();
  const ownerDomains = useMemo(() => definitions.flatMap((definition) => definition.presentation ? [definition.presentation.text_domain] : []), [definitions]);
  const ownerTranslators = useOwnerCatalogs(locale, ownerDomains);
  const labelFor = (definition: BlockTypeDefinition, message: string) => definition.presentation
    ? ownerTranslators.get(definition.presentation.text_domain)?.(message) ?? message : __(message);
  const localizedDefinitions = definitions.map((definition) => {
    const schema = blockEditorFieldSchema(definition);
    return { ...definition, label: labelFor(definition, definition.label), category: labelFor(definition, definition.category),
      editor_schema: schema ? { groups: localizeAdminSchema(schema, (message) => labelFor(definition, message)).groups as NonNullable<BlockTypeDefinition['editor_schema']>['groups'] } : undefined,
    };
  });
  const localizedSelectedDefinition = localizedDefinitions.find((definition) => definition.key === selected?.block_type);
  const unavailableBlocks = tree?.blocks.some((block) => !definitions.some((definition) => definition.key === block.block_type)) ?? false;
  const unavailableMessage = __('This block is unavailable. Its content is preserved.');
  const themeRegistry = useMemo(() => {
    try { return createBlockThemeRegistry(createInstalledBlockTheme(activeTheme.blockTheme, definitions, unavailableBlockNotice(unavailableMessage))); }
    catch { return undefined; }
  }, [activeTheme, definitions, unavailableMessage]);

  useEffect(() => {
    if (!remote.data) return;
    setHistory((current) => {
      if (current && (current.past.length > 0 || current.present.revision === remote.data!.revision)) return current;
      return { past: [], present: structuredClone(remote.data!), future: [] };
    });
    setSelectedId((current) => remote.data!.blocks.some((block) => block.client_id === current) ? current : remote.data!.blocks[0]?.client_id);
  }, [remote.data]);

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  function apply(command: Parameters<typeof applyBlockCommand>[1], nextSelectedId?: string) {
    if (!history || disabled || replace.isPending) return;
    try {
      const next = applyBlockCommand(history.present, command);
      setHistory({
        past: [...history.past.slice(-(MAX_HISTORY - 1)), history.present],
        present: next,
        future: [],
      });
      if (nextSelectedId !== undefined) setSelectedId(nextSelectedId);
      else if (command.type === 'delete' && selectedId === command.client_id) setSelectedId(next.blocks[0]?.client_id);
      setNotice('');
      setValidationError('');
      setLatestConflict(undefined);
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : __('The block change is invalid.'));
    }
  }

  function insert(definition: BlockTypeDefinition) {
    if (!tree) return;
    const clientId = newClientId();
    apply({
      type: 'insert', parent_client_id: insertParent,
      block: {
        client_id: clientId,
        block_type: definition.key,
        parent_client_id: insertParent,
        sort_order: blockChildren(tree, insertParent).length,
        content: installedBlockDefaults(definition) ?? defaultContent(definition.key),
      },
    }, clientId);
  }

  function duplicate(block: Block) {
    if (!tree) return;
    const ids: Record<string, string> = {};
    for (const candidate of subtree(tree, block.client_id)) ids[candidate.client_id] = newClientId();
    apply({ type: 'duplicate', client_id: block.client_id, client_ids: ids }, ids[block.client_id]);
  }

  function move(block: Block, offset: -1 | 1) {
    if (!tree) return;
    const siblings = blockChildren(tree, block.parent_client_id);
    const index = siblings.findIndex((candidate) => candidate.client_id === block.client_id);
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= siblings.length) return;
    apply({ type: 'move', client_id: block.client_id, parent_client_id: block.parent_client_id, index: nextIndex });
  }

  function undo() {
    if (disabled || replace.isPending || !history?.past.length) return;
    const previous = history.past.at(-1)!;
    setHistory({ past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future].slice(0, MAX_HISTORY) });
    setSelectedId((current) => previous.blocks.some((block) => block.client_id === current) ? current : previous.blocks[0]?.client_id);
    setNotice('');
  }

  function redo() {
    if (disabled || replace.isPending || !history?.future.length) return;
    const [next, ...future] = history.future;
    setHistory({ past: [...history.past, history.present].slice(-MAX_HISTORY), present: next!, future });
    setSelectedId((current) => next!.blocks.some((block) => block.client_id === current) ? current : next!.blocks[0]?.client_id);
    setNotice('');
  }

  const saveBlocks = useCallback(async (): Promise<boolean> => {
    if (disabled || replace.isPending) return false;
    if (!history || !dirty) return true;
    const error = validateTree(history.present, definitions);
    if (error) {
      setValidationError(__(error));
      return false;
    }
    try {
      const saved = await replaceBlocks({
        postId: history.present.post_id,
        input: { revision: history.present.revision, blocks: history.present.blocks },
      });
      setHistory({ past: [], present: structuredClone(saved), future: [] });
      setLatestConflict(undefined);
      setValidationError('');
      setNotice(__('Block changes saved.'));
      return true;
    } catch {
      return false;
    }
  }, [__, definitions, disabled, dirty, history, replace.isPending, replaceBlocks]);

  useImperativeHandle(ref, () => ({ save: saveBlocks }), [saveBlocks]);

  async function compareLatest() {
    const result = await remote.refetch();
    if (result.data) setLatestConflict(structuredClone(result.data));
  }

  async function reloadLatest() {
    if (dirty && !window.confirm(__('Discard your unsaved changes?'))) return;
    const latest = latestConflict ?? (await remote.refetch()).data;
    if (!latest) return;
    setHistory({ past: [], present: structuredClone(latest), future: [] });
    setSelectedId(latest.blocks[0]?.client_id);
    setLatestConflict(undefined);
    replace.reset();
    setNotice(__('Latest block version loaded.'));
  }

  async function createDraft() {
    if (creating || disabled) return;
    setCreating(true);
    setValidationError('');
    try { await onCreateDraft(); }
    catch { setValidationError(__('The draft could not be created. Try again.')); }
    finally { setCreating(false); }
  }

  function importMarkdown() {
    if (!tree || !markdown || tree.blocks.length > 0) return;
    const clientId = newClientId();
    apply({
      type: 'insert', parent_client_id: null,
      block: { client_id: clientId, block_type: 'core.rich-text', parent_client_id: null, sort_order: 0, content: { markdown } },
    }, clientId);
  }

  if (!postId) {
    return (
      <div className="grid min-h-44 place-items-center border border-dashed border-[var(--border-strong)] bg-[var(--surface-2)] p-5 text-center">
        <div className="max-w-prose">
          <h3 className="font-semibold">{__('Start the block canvas')}</h3>
          <p className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">{__('Save a Site-local draft first so every block has a revision-safe content owner.')}</p>
          {validationError && <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{validationError}</p>}
          <Button type="button" size="sm" className="mt-3 rounded-none" disabled={creating || disabled} onClick={createDraft}>{__(creating ? 'Creating draft…' : 'Create draft and start')}</Button>
        </div>
      </div>
    );
  }

  if (catalog.error || remote.error || info.error || remote.isFetched && !remote.data) return <ErrorState title={__('Block editor unavailable')} onRetry={() => Promise.all([catalog.refetch(), remote.refetch(), info.refetch()])} />;
  if (catalog.isLoading || remote.isLoading || info.isLoading || !history) return <LoadingState message={__('Loading block editor…')} />;
  if (!catalog.data || !info.data || !themeRegistry) return <ErrorState title={__('Block editor unavailable')} onRetry={() => Promise.all([catalog.refetch(), remote.refetch(), info.refetch()])} />;

  const conflict = replace.error instanceof ApiError && replace.error.status === 409;
  const otherError = replace.error && !conflict ? replace.error : undefined;
  const currentTree = history.present;

  return (
    <section
      aria-label={__('Block editor')}
      className="border border-[var(--border-strong)] bg-[var(--surface-2)]"
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      }}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] p-2">
        <strong className="mr-auto px-1 text-sm">{__('Page blocks')}</strong>
        <Button type="button" size="sm" variant="ghost" className="rounded-none" disabled={!history.past.length || replace.isPending} onClick={undo}><Undo2 className="mr-1 size-4" aria-hidden="true" />{__('Undo')}</Button>
        <Button type="button" size="sm" variant="ghost" className="rounded-none" disabled={!history.future.length || replace.isPending} onClick={redo}><Redo2 className="mr-1 size-4" aria-hidden="true" />{__('Redo')}</Button>
        <Button type="button" size="sm" className="rounded-none" disabled={!dirty || replace.isPending || disabled || unavailableBlocks} onClick={() => void saveBlocks()}><Save className="mr-1 size-4" aria-hidden="true" />{__(replace.isPending ? 'Saving…' : 'Save blocks')}</Button>
      </div>

      {unavailableBlocks && <p role="alert" className="border-b border-[var(--border)] px-3 py-2 text-sm text-[var(--danger)]">{__('Some blocks are unavailable. Their content is preserved. Restore the extension or remove those blocks before saving.')}</p>}
      {(notice || validationError || otherError) && <p className={`border-b border-[var(--border)] px-3 py-2 text-sm ${validationError || otherError ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'}`} role={validationError || otherError ? 'alert' : 'status'}>{validationError || (otherError instanceof ApiError ? __(otherError.message) : '') || notice}</p>}
      {conflict && (
        <div className="border-b border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm" role="alert">
          <strong>{__('Another author saved blocks first.')}</strong>
          <p className="mt-1 text-[var(--text-secondary)]">{__('Compare the latest revision before replacing your local draft. Nothing has been overwritten.')}</p>
          {latestConflict && <p className="mt-2">{__('Local blocks')}: {currentTree.blocks.length} · {__('Latest blocks')}: {latestConflict.blocks.length}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="rounded-none" onClick={() => void compareLatest()}>{__('Compare latest')}</Button>
            <Button type="button" size="sm" variant="outline" className="rounded-none" onClick={() => void reloadLatest()}>{__('Reload latest')}</Button>
            <Button type="button" size="sm" variant="ghost" className="rounded-none" onClick={() => void reloadLatest()}>{__('Discard local draft')}</Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 border-b border-[var(--border)] bg-[var(--surface)] xl:hidden" aria-label={__('Block editor panels')}>
        {(['inserter', 'canvas', 'inspector'] as const).map((panel) => <button key={panel} type="button" className={`min-h-11 border-r border-[var(--border)] px-2 text-sm capitalize last:border-r-0 ${mobilePanel === panel ? 'bg-[var(--surface-2)] font-semibold' : ''}`} aria-pressed={mobilePanel === panel} onClick={() => setMobilePanel(panel)}>{__(panel === 'inserter' ? 'Add blocks' : panel === 'inspector' ? 'Settings' : 'Canvas')}</button>)}
      </div>

      <div className="grid gap-3 p-3 xl:grid-cols-4">
        <aside className={`${mobilePanel === 'inserter' ? '' : 'hidden xl:block'} border border-[var(--border)] bg-[var(--surface)] xl:col-span-1`} aria-label={__('Block inserter')}>
          <div className="border-b border-[var(--border)] p-3">
            <h3 className="text-sm font-semibold">{__('Add a block')}</h3>
            <label className="mt-2 grid gap-1 text-xs font-semibold" htmlFor="block-placement">{__('Placement')}
              <select id="block-placement" className="h-9 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm font-normal" value={insertParent ?? ''} onChange={(event) => setInsertParent(event.target.value || null)}>
                <option value="">{__('Top level')}</option>
                {orderedBlocks.map(({ block, depth }) => <option key={block.client_id} value={block.client_id}>{`${'— '.repeat(Math.min(depth, 6))}${blockLabel(block, localizedDefinitions)}`}</option>)}
              </select>
            </label>
          </div>
          <div className="max-h-80 overflow-y-auto p-2">
            {groupDefinitions(localizedDefinitions).map(([category, items]) => <div key={category} className="mb-3 last:mb-0"><h4 className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{category}</h4><div className="grid grid-cols-2 gap-1">{items.map((definition) => <button key={definition.key} type="button" className="flex min-h-11 items-center gap-2 border border-transparent px-2 text-left text-sm hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" disabled={disabled || replace.isPending || currentTree.blocks.length >= 500} onClick={() => insert(definition)}><Plus className="size-4 shrink-0" aria-hidden="true" /><span>{definition.label}</span></button>)}</div></div>)}
          </div>
        </aside>

        <div className={`${mobilePanel === 'canvas' ? '' : 'hidden xl:block'} min-w-0 xl:col-span-2`}>
          <div className="border border-[var(--border)] bg-[var(--surface)] p-3">
            <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{__('Canvas')}</h3><span className="text-xs text-[var(--text-secondary)]">{currentTree.blocks.length}/500</span></div>
            {currentTree.blocks.length === 0 ? (
              <div className="grid min-h-52 place-items-center border border-dashed border-[var(--border-strong)] p-5 text-center">
                <div className="max-w-prose"><p className="font-semibold">{__('This page has no blocks yet.')}</p><p className="mt-1 text-sm text-[var(--text-secondary)]">{__('Choose a registered block from the inserter or import the existing Markdown body.')}</p>{markdown && <Button type="button" size="sm" variant="outline" className="mt-3 rounded-none" onClick={importMarkdown}>{__('Import Markdown')}</Button>}</div>
              </div>
            ) : (
              <div role="list" aria-label={__('Page block canvas')} className="space-y-1">
                {orderedBlocks.map(({ block, depth }) => {
                  const siblings = blockChildren(currentTree, block.parent_client_id);
                  const siblingIndex = siblings.findIndex((candidate) => candidate.client_id === block.client_id);
                  return <div key={block.client_id} id={`canvas-${block.client_id}`} role="listitem" aria-current={selectedId === block.client_id ? 'true' : undefined} tabIndex={selectedId === block.client_id ? 0 : -1} className={`group flex min-h-12 items-center gap-2 border px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${blockDepthClass(depth)} ${selectedId === block.client_id ? 'border-[var(--accent)] bg-[var(--surface-2)]' : 'border-[var(--border)] bg-[var(--surface)]'}`} onClick={() => setSelectedId(block.client_id)} onFocus={() => setSelectedId(block.client_id)} onKeyDown={(event) => handleCanvasKey(event, block, orderedBlocks, setSelectedId, move)}><GripVertical className="size-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" /><div className="min-w-0 flex-1"><strong className="block truncate text-sm">{blockLabel(block, localizedDefinitions)}</strong><span className="block truncate text-xs text-[var(--text-secondary)]">{blockSummary(block)}</span></div><div className="flex shrink-0"><button type="button" className="grid size-9 place-items-center hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" disabled={siblingIndex === 0} aria-label={__('Move block up')} onClick={(event) => { event.stopPropagation(); move(block, -1); }}>↑</button><button type="button" className="grid size-9 place-items-center hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" disabled={siblingIndex === siblings.length - 1} aria-label={__('Move block down')} onClick={(event) => { event.stopPropagation(); move(block, 1); }}>↓</button><button type="button" className="grid size-9 place-items-center hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" aria-label={__('Duplicate block')} onClick={(event) => { event.stopPropagation(); duplicate(block); }}><Copy className="size-4" aria-hidden="true" /></button><button type="button" className="grid size-9 place-items-center text-[var(--danger)] hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" aria-label={__('Delete block')} onClick={(event) => { event.stopPropagation(); apply({ type: 'delete', client_id: block.client_id }); }}><Trash2 className="size-4" aria-hidden="true" /></button></div></div>;
                })}
              </div>
            )}
          </div>

          {currentTree.blocks.length > 0 && <div className="mt-3 border border-[var(--border)] bg-[var(--surface)]"><div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2"><div className="mr-auto"><h3 className="text-sm font-semibold">{__('Active Theme preview')}</h3><p className="text-xs text-[var(--text-secondary)]">{activeTheme.key}</p></div>{(['desktop', 'tablet', 'mobile'] as const).map((viewport) => <button key={viewport} type="button" className={`min-h-9 px-2 text-xs capitalize ${previewViewport === viewport ? 'bg-[var(--surface-2)] font-semibold' : ''}`} aria-pressed={previewViewport === viewport} onClick={() => setPreviewViewport(viewport)}>{__(viewport)}</button>)}</div><div className={`${previewWidthClass(previewViewport)} min-h-32 p-4`} data-block-preview data-preview-viewport={previewViewport}>{themeRegistry.render(currentTree, { mode: 'preview', viewport: previewViewport, path: '/', postId: currentTree.post_id, site: { networkName: info.data.network_name, siteName: info.data.site_name, ...(info.data.site_icon_url ? { iconUrl: info.data.site_icon_url } : {}) } })}</div></div>}
        </div>

        <aside className={`${mobilePanel === 'inspector' ? '' : 'hidden xl:block'} border border-[var(--border)] bg-[var(--surface)] xl:col-span-1`} aria-label={__('Block inspector')}>
          <div className="border-b border-[var(--border)] p-3"><h3 className="text-sm font-semibold">{__('Block settings')}</h3>{selected && <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">{blockLabel(selected, localizedDefinitions)}</p>}</div>
          {!selected || !localizedSelectedDefinition ? <p className="p-3 text-sm text-[var(--text-secondary)]">{__('Select an available block to edit its settings.')}</p> : <div className="space-y-3 p-3"><label className="grid gap-1 text-xs font-semibold" htmlFor="block-transform">{__('Block type')}<select id="block-transform" className="h-9 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm font-normal" value={selected.block_type} disabled={disabled || replace.isPending} onChange={(event) => { const definition = definitions.find((candidate) => candidate.key === event.target.value); if (definition) apply({ type: 'transform', client_id: selected.client_id, block_type: definition.key, content: installedBlockDefaults(definition) ?? defaultContent(definition.key) }); }}>{localizedDefinitions.map((definition) => <option key={definition.key} value={definition.key}>{definition.label}</option>)}</select></label><Button type="button" size="sm" variant="outline" className="w-full rounded-none" onClick={() => setInsertParent(selected.client_id)}><CornerDownRight className="mr-1 size-4" aria-hidden="true" />{__('Insert inside')}</Button><BlockInspector definition={localizedSelectedDefinition} block={selected} disabled={disabled || replace.isPending} onChange={(next) => apply({ type: 'update', client_id: next.client_id, content: next.content })} /></div>}
        </aside>
      </div>
    </section>
  );
});

function newClientId(): string {
  return `block_${crypto.randomUUID().replaceAll('-', '')}`;
}

function defaultContent(blockType: string): Record<string, unknown> {
  if (blockType === 'core.heading') return { text: 'Heading', level: 2 };
  if (blockType === 'core.text') return { text: '' };
  if (blockType === 'core.rich-text') return { markdown: '' };
  if (blockType === 'core.image') return { src: '', alt: '', decorative: false };
  if (blockType === 'core.button') return { text: 'Learn more', href: '/' };
  return {};
}

function flattenBlocks(tree: BlockTree): Array<{ block: Block; depth: number }> {
  const rows: Array<{ block: Block; depth: number }> = [];
  const seen = new Set<string>();
  const visit = (parent: string | null, depth: number) => {
    for (const block of blockChildren(tree, parent)) {
      if (seen.has(block.client_id)) continue;
      seen.add(block.client_id);
      rows.push({ block, depth });
      visit(block.client_id, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}

function subtree(tree: BlockTree, clientId: string): Block[] {
  const selected: Block[] = [];
  const visit = (id: string) => {
    const block = tree.blocks.find((candidate) => candidate.client_id === id);
    if (!block) return;
    selected.push(block);
    for (const child of blockChildren(tree, id)) visit(child.client_id);
  };
  visit(clientId);
  return selected;
}

function groupDefinitions(definitions: readonly BlockTypeDefinition[]) {
  const groups = new Map<string, BlockTypeDefinition[]>();
  for (const definition of definitions) groups.set(definition.category, [...(groups.get(definition.category) ?? []), definition]);
  return [...groups.entries()];
}

function blockLabel(block: Block, definitions: readonly BlockTypeDefinition[]) {
  return definitions.find((definition) => definition.key === block.block_type)?.label ?? block.block_type;
}

function blockSummary(block: Block): string {
  for (const key of ['text', 'markdown', 'alt', 'src', 'href']) {
    const value = block.content[key];
    if (typeof value === 'string' && value.trim()) return value.trim().replaceAll(/\s+/gu, ' ').slice(0, 120);
  }
  return block.block_type;
}

function validateTree(tree: BlockTree, definitions: readonly BlockTypeDefinition[]): string | undefined {
  if (tree.blocks.length > 500) return 'A page can contain at most 500 blocks.';
  const known = new Set(definitions.map((definition) => definition.key));
  const ids = new Set<string>();
  for (const block of tree.blocks) {
    if (!known.has(block.block_type)) return `Block type ${block.block_type} is unavailable.`;
    if (ids.has(block.client_id)) return 'Every block needs a unique client identifier.';
    ids.add(block.client_id);
  }
  if (tree.blocks.some((block) => block.parent_client_id !== null && !ids.has(block.parent_client_id))) return 'A block parent is unavailable.';
  return undefined;
}

function blockDepthClass(depth: number): string {
  return ['ms-0', 'ms-3', 'ms-6', 'ms-9', 'ms-12', 'ms-16', 'ms-20', 'ms-24'][Math.min(depth, 7)]!;
}

function previewWidthClass(viewport: 'desktop' | 'tablet' | 'mobile'): string {
  if (viewport === 'mobile') return 'mx-auto max-w-sm';
  if (viewport === 'tablet') return 'mx-auto max-w-3xl';
  return 'w-full';
}

function handleCanvasKey(
  event: KeyboardEvent<HTMLDivElement>,
  block: Block,
  rows: readonly { block: Block; depth: number }[],
  select: (clientId: string) => void,
  move: (block: Block, offset: -1 | 1) => void,
) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  const offset = event.key === 'ArrowUp' ? -1 : 1;
  if (event.altKey) {
    move(block, offset);
    return;
  }
  const index = rows.findIndex((row) => row.block.client_id === block.client_id);
  const next = rows[index + offset]?.block.client_id;
  if (next) {
    select(next);
    document.getElementById(`canvas-${next}`)?.focus();
  }
}
