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
  usePreviewAdminPostBlocks,
} from '@platform/api-client';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  BlockInspector,
  ErrorState,
  LoadingState,
  Popover,
  PopoverTrigger,
  PopoverContent,
  applyBlockCommand,
  assertBlockTreeAuthoringTransition,
  pageBuilderCommandIntent,
  type BlockTreeAuthoringIntent,
  applyPageBuilderCommand,
  exportPageBuilderClipboard,
  parsePageBuilderClipboard,
  blockChildren,
  blockEditorFieldSchema,
  createBlockThemeRegistry,
  insertPageBuilderPattern,
  pageBuilderPatterns,
  validatePageBuilderTree,
  BLOCK_TREE_LIMITS,
} from '@platform/ui';
import type { PageBuilderInsertion } from '@platform/ui/page-builder';
import {
  Component,
  Suspense,
  lazy,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from 'react';
import { useSiteThemeState } from '@/themes/useSiteTheme';
import { localizeAdminSchema, useAdminLocale, useAdminTranslations } from './adminLocalization';
import { useOwnerCatalogs } from '@/extensions/owner-localization';
import { createInstalledBlockTheme, installedBlockDefaults, unavailableBlockNotice, unavailableBlockRenderer } from '@/extensions/installed-blocks';
import { validateBlockStyleSupports } from '@platform/extensions';
import { PageFormPicker } from '@/features/forms/PageFormPicker';
import { RichContentEditor } from './RichContentEditor';
import { BlockPatternLibrary } from './BlockPatternLibrary';
import { BlockAuthoringNotes } from './BlockAuthoringNotes';
import { BlockConditionControls } from './BlockConditionControls';
import { applyResourcePattern, BlockResourcePicker } from './BlockResourcePicker';
import { PageEditorToolbar } from './PageEditorToolbar';
import { Monitor, Tablet, Smartphone } from 'lucide-react';
import { PageImagePicker, PageMediaPicker } from './PageMediaPicker';
import { blockPreviewTree, samePageBlocks } from './contentPersistence';
import { useAdminResource } from './useAdminResource';
import { useSiteHref } from '@/components/SitePathProvider';
import { appendPageEditorHistory, PAGE_EDITOR_HISTORY_LIMIT, type PageEditorHistory, type PageEditorHistoryGroup } from './pageEditorHistory';

const MAX_HISTORY = PAGE_EDITOR_HISTORY_LIMIT;

export type BlockEditorHandle = Readonly<{
  save(): Promise<boolean>;
  getDraft(): BlockTree | undefined;
  restoreDraft(snapshot: BlockTree): boolean;
  acceptSaved(submittedDraft?: BlockTree): Promise<boolean>;
  reloadDraft(snapshot?: BlockTree): Promise<boolean>;
}>;

type BlockEditorPanelProps = Readonly<{
  postId?: string;
  markdown: string;
  title?: string;
  templateKey?: string;
  backHref?: string;
  published?: boolean;
  viewHref?: string;
  help?: ReactNode;
  disabled?: boolean;
  onCreateDraft: () => Promise<string>;
  onDirtyChange?: (dirty: boolean) => void;
  onDraftChange?: (tree: BlockTree | undefined) => void;
  onSaveDocument?: () => void | Promise<boolean>;
  onPublishDocument?: () => void | Promise<boolean>;
  publishLabel?: string;
  documentDirty?: boolean;
  documentSaving?: boolean;
  pageSettings?: ReactNode;
  draftFields?: ReactNode;
}>;

export const BlockEditorPanel = forwardRef<BlockEditorHandle, BlockEditorPanelProps>(function BlockEditorPanel({
  postId,
  markdown,
  title,
  templateKey = 'default',
  backHref,
  published = false,
  viewHref,
  help,
  disabled = false,
  onCreateDraft,
  onDirtyChange,
  onDraftChange,
  onSaveDocument,
  onPublishDocument,
  publishLabel,
  documentDirty = false,
  documentSaving = false,
  pageSettings,
  draftFields,
}, ref) {
  const __ = useAdminTranslations();
  const siteHref = useSiteHref();
  const catalog = useBlockTypes({ retry: false });
  const remote = useAdminPostBlocks(postId ?? '', { enabled: Boolean(postId), retry: false });
  const replace = useReplaceAdminPostBlocks();
  const replaceBlocks = replace.mutateAsync;
  const info = useApiInfo({ retry: false });
  const themeState = useSiteThemeState();
  const activeTheme = themeState.theme;
  const [history, setHistory] = useState<PageEditorHistory>();
  const [selectedId, setSelectedId] = useState<string>();
  const [patternSelectionIds, setPatternSelectionIds] = useState<readonly string[]>([]);
  const [notice, setNotice] = useState('');
  const [validationError, setValidationError] = useState('');
  const [latestConflict, setLatestConflict] = useState<BlockTree>();
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState(false);
  const [editorMode, setEditorMode] = useState<'visual' | 'code'>('visual');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [builderPanel, setBuilderPanel] = useState<'inserter' | 'canvas' | 'inspector'>('canvas');
  const [listView, setListView] = useState(false);
  const [outline, setOutline] = useState(false);
  const [distractionFree, setDistractionFree] = useState(false);
  const [topToolbar, setTopToolbar] = useState(false);
  const [spotlight, setSpotlight] = useState(false);
  const [settingsMode, setSettingsMode] = useState<'page' | 'block'>('block');
  const [resourcePicker, setResourcePicker] = useState<{
    baselineBlockTree: BlockTree;
    definition: BlockTypeDefinition;
    placement: PageBuilderInsertion;
    transformClientId?: string;
  }>();
  const workspace = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!distractionFree || !workspace.current) return;
    const isolated: HTMLElement[] = [];
    for (let current: HTMLElement | null = workspace.current; current?.parentElement; current = current.parentElement) {
      for (const sibling of current.parentElement.children) {
        if (sibling !== current && sibling instanceof HTMLElement && !sibling.inert) { sibling.inert = true; isolated.push(sibling); }
      }
    }
    return () => { for (const sibling of isolated) sibling.inert = false; };
  }, [distractionFree, postId]);
  const [pageTitleFocus, setPageTitleFocus] = useState(0);
  useEffect(() => {
    if (!pageTitleFocus) return;
    const frame = window.requestAnimationFrame(() => workspace.current?.querySelector<HTMLInputElement>('#content-title, #content-slug')?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [pageTitleFocus, postId]);
  const [editValid, setEditValid] = useState(true);
  const editValidity = useRef(true);
  const updateEditValidity = useCallback((valid: boolean) => { editValidity.current = valid; setEditValid(valid); }, []);
  const [patternKey, setPatternKey] = useState('');
  const [formId, setFormId] = useState('');
  const [editorGeneration, setEditorGeneration] = useState(0);
  // A fresh lazy instance can retry a failed chunk without replacing the owning draft.
  const editor = useMemo(() => ({ generation: editorGeneration, PageBuilder: lazy(() => import('@platform/ui/page-builder').then((module) => ({ default: module.PageBuilder }))) }), [editorGeneration]);
  const { PageBuilder } = editor;
  const saveAbort = useRef<AbortController | undefined>(undefined);
  const saving = useRef(false);
  const mounted = useRef(true);
  const currentOwner = useRef(postId);
  currentOwner.current = postId;
  const latestHistory = useRef(history); latestHistory.current = history;
  const historyGroup = useRef<PageEditorHistoryGroup | undefined>(undefined);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const dirty = Boolean(history?.past.length);
  const tree = history?.present;
  const previewBlocks = usePreviewAdminPostBlocks({ retry: false }).mutateAsync;
  const resolvedPreview = useAdminResource(async (signal) => {
    if (!preview || !tree) return { draft: tree, tree: undefined, unavailable: 0 };
    const result = await previewBlocks({ postId: tree.post_id, input: { revision: tree.revision, blocks: tree.blocks }, signal });
    return { draft: tree, tree: blockPreviewTree(result, tree), unavailable: result.unavailable_client_ids.length };
  }, [preview, tree, previewBlocks]);
  const previewTree = resolvedPreview.data && resolvedPreview.data.draft === tree ? resolvedPreview.data.tree : undefined;
  const previewUnavailable = previewTree ? resolvedPreview.data?.unavailable ?? 0 : 0;
  const definitions = useMemo(() => catalog.data?.items ?? [], [catalog.data?.items]);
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
  const patterns = pageBuilderPatterns(definitions, __);
  const pattern = patterns.find(({ key }) => key === patternKey);
  const selectedPatternBlocks = useMemo(() => {
    if (!tree) return [];
    const ids = patternSelectionIds.length ? patternSelectionIds : selectedId ? [selectedId] : [];
    try { return parsePageBuilderClipboard(exportPageBuilderClipboard(tree, ids)).blocks; } catch { return []; }
  }, [tree, patternSelectionIds, selectedId]);
  const defaults = useCallback((definition: BlockTypeDefinition) => installedBlockDefaults(definition) ?? defaultContent(definition.key, __), [__]);
  const renderInspector = useCallback((definition: BlockTypeDefinition, block: Block, onChange: (next: Block) => void, readOnly: boolean, onValidityChange: (valid: boolean) => void) => <>
    {definition.key === 'core.form' && <PageFormPicker value={typeof block.content.form_id === 'string' ? block.content.form_id : ''} disabled={readOnly} onChange={(form_id) => onChange({ ...block, content: { ...block.content, form_id } })} />}
    {definition.key === 'core.image' && <PageImagePicker selectionKey={`${postId}:${block.client_id}`} value={{ src: String(block.content.src ?? ''), alt: String(block.content.alt ?? ''), decorative: block.content.decorative === true }} disabled={readOnly} onChange={(content) => onChange({ ...block, content: { ...block.content, ...content } })} />}
    <BlockInspector definition={definition} block={block} disabled={readOnly} onChange={onChange} />
    <BlockConditionControls key={`${postId}:${tree?.revision}:${block.client_id}`} definition={definition} block={block} disabled={readOnly} onChange={onChange} onValidityChange={onValidityChange} />
    {postId && <BlockAuthoringNotes postId={postId} clientId={block.client_id} disabled={readOnly} />}
  </>, [postId, tree?.revision]);
  const unavailableBlocks = tree?.blocks.some((block) => !definitions.some((definition) => definition.key === block.block_type)) ?? false;
  const unavailableMessage = __('This block is unavailable. Its content is preserved.');
  const themeRegistry = useMemo(() => {
    try { return createBlockThemeRegistry(createInstalledBlockTheme(activeTheme.blockTheme, definitions, unavailableBlockNotice(unavailableMessage), siteHref, __, activeTheme), unavailableBlockRenderer(unavailableMessage)); }
    catch { return undefined; }
  }, [activeTheme, definitions, unavailableMessage, siteHref, __]);
  const previewRegistry = themeRegistry;

  useEffect(() => {
    setHistory(undefined); setSelectedId(undefined); setLatestConflict(undefined);
    setNotice(''); setValidationError(''); setPatternKey(''); setFormId(''); setPreview(false); setEditorMode('visual');
    setSettingsOpen(false); setBuilderPanel('canvas'); setListView(false); setOutline(false); setDistractionFree(false);
    historyGroup.current = undefined;
    setResourcePicker(undefined);
    editValidity.current = true; setEditValid(true);
    saveAbort.current?.abort();
  }, [postId]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; saveAbort.current?.abort(); }; }, []);
  useEffect(() => {
    if (!remote.data || remote.data.post_id !== postId) return;
    setHistory((current) => {
      if (current?.present.post_id === postId && (current.past.length > 0 || current.present.revision === remote.data!.revision)) return current;
      return { past: [], present: structuredClone(remote.data!), future: [] };
    });
    setSelectedId((current) => remote.data!.blocks.some((block) => block.client_id === current) ? current : remote.data!.blocks[0]?.client_id);
  }, [postId, remote.data]);

  useEffect(() => onDirtyChange?.(dirty || !editValid), [dirty, editValid, onDirtyChange]);
  useEffect(() => onDraftChange?.(tree && editValid && catalog.data && !catalog.error ? structuredClone(tree) : undefined), [tree, editValid, catalog.data, catalog.error, onDraftChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  function changeTree(next: BlockTree, group?: string, intent?: BlockTreeAuthoringIntent, trustedRecovery = false) {
    const current = latestHistory.current;
    if (!current || !mounted.current || disabled || documentSaving || replace.isPending || saving.current) return false;
    try {
      validatePageBuilderTree(next);
      if (next.post_id !== postId || next.post_id !== currentOwner.current) return false;
      if (!trustedRecovery) assertBlockTreeAuthoringTransition(current.present, next, intent);
      if (samePageBlocks(next.blocks, current.present.blocks)) return false;
      const updated = appendPageEditorHistory(current, next, historyGroup.current, group);
      historyGroup.current = updated.group;
      latestHistory.current = updated.history; setHistory(updated.history);
      setNotice(''); setValidationError(''); setLatestConflict(undefined); replace.reset();
      if (selectedId && !next.blocks.some(({ client_id }) => client_id === selectedId)) setSelectedId(undefined);
      return true;
    } catch { setValidationError(__('The block change is invalid.')); return false; }
  }

  function apply(command: Parameters<typeof applyBlockCommand>[1], nextSelectedId?: string) {
    if (!history || disabled || replace.isPending || saving.current) return;
    try {
      const current = latestHistory.current;
      if (!current) return;
      const next = applyBlockCommand(current.present, command);
      if (!changeTree(next, undefined, pageBuilderCommandIntent(command, current.present))) return;
      if (nextSelectedId !== undefined) setSelectedId(nextSelectedId);
      else if (command.type === 'delete' && selectedId === command.client_id) setSelectedId(next.blocks[0]?.client_id);
      setNotice('');
      setValidationError('');
      setLatestConflict(undefined);
    } catch {
      setValidationError(__('The block change is invalid.'));
    }
  }

  function insert(definition: BlockTypeDefinition, placement?: PageBuilderInsertion, content = defaults(definition)) {
    if (!tree) return;
    try {
      const reference = tree.blocks.find(({ client_id }) => client_id === placement?.referenceId);
      if (placement?.replaceEmpty && (!reference || reference.block_type !== 'core.text' || reference.content.text !== '' || blockChildren(tree, reference.client_id).length > 0)) { setValidationError(__('The block change is invalid.')); return; }
      const client_id = placement?.replaceEmpty ? reference!.client_id : newClientId();
      if (placement?.replaceEmpty) { const next = applyPageBuilderCommand(tree, { type: 'transform', client_id, block_type: definition.key, content }); if (changeTree(next)) setSelectedId(client_id); return; }
      const next = applyPageBuilderCommand(tree, { type: 'insert', reference_client_id: placement?.referenceId, position: placement?.position ?? 'inside', parent_client_id: null, block: { client_id, block_type: definition.key, parent_client_id: null, sort_order: 0, content, metadata: {} } });
      if (changeTree(next)) setSelectedId(client_id);
    } catch { setValidationError(__('The block change is invalid.')); }
  }

  const resourceDefinitionKeys = useMemo(() => new Set(['core.form', 'core.input', 'core.post-card', 'core.query', 'core.pattern']), []);
  const openResourcePicker = useCallback((definition: BlockTypeDefinition, placement: PageBuilderInsertion, transformClientId?: string): boolean => {
    const current = latestHistory.current;
    if (!current || disabled || documentSaving || replace.isPending || saving.current || !resourceDefinitionKeys.has(definition.key)) return false;
    setResourcePicker({ baselineBlockTree: structuredClone(current.present), definition, placement, transformClientId });
    return true;
  }, [disabled, documentSaving, replace.isPending, resourceDefinitionKeys]);

  function applyResource(baseline: BlockTree, next: BlockTree, selected: string): boolean {
    const current = latestHistory.current;
    if (!current || currentOwner.current !== baseline.post_id || current.present.post_id !== baseline.post_id || current.present.revision !== baseline.revision || !samePageBlocks(current.present.blocks, baseline.blocks)) {
      setValidationError(__('The page changed while this resource was open. Reopen the picker and try again.'));
      return false;
    }
    const accepted = changeTree(next);
    if (accepted) { setSelectedId(selected); setBuilderPanel('canvas'); setResourcePicker(undefined); }
    return accepted;
  }

  function addPattern(item: typeof patterns[number], placement: PageBuilderInsertion) {
    if (!tree || disabled || replace.isPending || saving.current) return;
    const reference = tree.blocks.find(({ client_id }) => client_id === placement.referenceId);
    if (placement.referenceId && !reference) { setValidationError(__('The block change is invalid.')); return; }
    if (placement.replaceEmpty && (!reference || reference.block_type !== 'core.text' || reference.content.text !== '' || blockChildren(tree, reference.client_id).length > 0)) { setValidationError(__('The block change is invalid.')); return; }
    const parent = reference ? placement.position === 'inside' ? reference.client_id : reference.parent_client_id : null;
    const index = reference && placement.position !== 'inside' ? blockChildren(tree, parent).findIndex(({ client_id }) => client_id === reference.client_id) + (placement.position === 'after' && !placement.replaceEmpty ? 1 : 0) : undefined;
    try {
      const base = placement.replaceEmpty ? applyPageBuilderCommand(tree, { type: 'delete', client_id: reference!.client_id }) : tree;
      const next = insertPageBuilderPattern(base, item, { id: newClientId, parentClientId: parent, index, formId });
      if (changeTree(next)) { setSelectedId(next.blocks.find(({ client_id, parent_client_id }) => parent_client_id === parent && !tree.blocks.some((block) => block.client_id === client_id))?.client_id); setBuilderPanel('canvas'); setPatternKey(''); }
    } catch { setValidationError(item.requiresForm ? __('Choose a valid form to embed.') : __('The block change is invalid.')); }
  }

  function addAuthoringPattern(pattern: import('@platform/api-client').BlockPattern, mode: 'copied' | 'synced', placement: PageBuilderInsertion): boolean {
    if (!tree || disabled || replace.isPending || saving.current) return false;
    try {
      const result = applyResourcePattern(tree, pattern, mode, placement);
      if (!changeTree(result.tree)) return false;
      setSelectedId(result.selectedId); setBuilderPanel('canvas'); return true;
    } catch { setValidationError(__('The pattern could not be inserted. Reload it and try again.')); return false; }
  }

  function undo() {
    if (disabled || replace.isPending || saving.current || !editValidity.current || !history?.past.length) return;
    const previous = history.past.at(-1)!;
    historyGroup.current = undefined;
    const next = { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future].slice(0, MAX_HISTORY) };
    latestHistory.current = next; setHistory(next);
    setSelectedId((current) => previous.blocks.some((block) => block.client_id === current) ? current : previous.blocks[0]?.client_id);
    setNotice('');
  }

  function redo() {
    if (disabled || replace.isPending || saving.current || !editValidity.current || !history?.future.length) return;
    const [next, ...future] = history.future;
    historyGroup.current = undefined;
    const updated = { past: [...history.past, history.present].slice(-MAX_HISTORY), present: next!, future };
    latestHistory.current = updated; setHistory(updated);
    setSelectedId((current) => next!.blocks.some((block) => block.client_id === current) ? current : next!.blocks[0]?.client_id);
    setNotice('');
  }

  const saveBlocks = useCallback(async (): Promise<boolean> => {
    if (disabled || replace.isPending || saving.current || !editValidity.current) return false;
    if (!history || !dirty) return true;
    const error = catalog.error || !catalog.data || unavailableBlocks ? 'Block editor unavailable' : validateTree(history.present, definitions);
    if (error) {
      setValidationError(__(error));
      return false;
    }
    if (!navigator.onLine) { setValidationError(__('You are offline. Your changes are kept here. Reconnect and save again.')); return false; }
    const owner = history.present.post_id;
    const abort = new AbortController(); saveAbort.current?.abort(); saveAbort.current = abort; saving.current = true;
    try {
      const saved = await replaceBlocks({
        postId: history.present.post_id,
        input: { revision: history.present.revision, blocks: history.present.blocks }, signal: abort.signal,
      });
      validatePageBuilderTree(saved);
      if (saved.post_id !== owner || !mounted.current || currentOwner.current !== owner || abort.signal.aborted) return false;
      setHistory({ past: [], present: structuredClone(saved), future: [] });
      setLatestConflict(undefined);
      setValidationError('');
      setNotice(__('Block changes saved.'));
      return true;
    } catch {
      if (mounted.current && currentOwner.current === owner && !abort.signal.aborted) setNotice(__('The save could not be confirmed. Check the latest version or retry the same changes.'));
      return false;
    } finally { saving.current = false; if (saveAbort.current === abort) saveAbort.current = undefined; }
  }, [__, catalog.data, catalog.error, definitions, disabled, dirty, history, replace.isPending, replaceBlocks, unavailableBlocks]);

  useImperativeHandle(ref, () => ({
    save: saveBlocks,
    getDraft: () => latestHistory.current && editValidity.current ? structuredClone(latestHistory.current.present) : undefined,
    restoreDraft: (snapshot) => {
      const current = latestHistory.current;
      if (!current || !mounted.current || current.present.post_id !== currentOwner.current || currentOwner.current !== postId
        || disabled || documentSaving || replace.isPending || saving.current || !editValidity.current || !catalog.data || catalog.error) return false;
      try {
        validatePageBuilderTree(snapshot);
        if (snapshot.post_id !== currentOwner.current) return false;
        if (samePageBlocks(current.present.blocks, snapshot.blocks)) {
          setNotice(''); setValidationError(''); setLatestConflict(undefined); replace.reset(); return true;
        }
        return changeTree({ ...current.present, blocks: structuredClone(snapshot.blocks) }, undefined, undefined, true);
      } catch { setValidationError(__('The block change is invalid.')); return false; }
    },
    acceptSaved: async (submittedDraft) => {
      const owner = currentOwner.current;
      const result = await remote.refetch();
      const current = latestHistory.current;
      if (result.error || !result.data || !current || !mounted.current || currentOwner.current !== owner || result.data.post_id !== owner) return false;
      if (submittedDraft && (submittedDraft.post_id !== owner || !samePageBlocks(current.present.blocks, submittedDraft.blocks))) return false;
      if (submittedDraft && !samePageBlocks(result.data.blocks, submittedDraft.blocks)) return false;
      setHistory({ past: [], present: structuredClone(result.data), future: [] }); setLatestConflict(undefined); setNotice(__('Block changes saved.')); return true;
    },
    reloadDraft: async (snapshot) => {
      if (replace.isPending || saving.current) return false;
      const owner = currentOwner.current;
      if (snapshot) {
        try { validatePageBuilderTree(snapshot); } catch { return false; }
        if (!mounted.current || snapshot.post_id !== owner) return false;
        setHistory({ past: [], present: structuredClone(snapshot), future: [] }); setSelectedId(snapshot.blocks[0]?.client_id); setLatestConflict(undefined); setValidationError(''); replace.reset(); setNotice(__('Latest block version loaded.')); return true;
      }
      const result = await remote.refetch();
      if (result.error || !result.data || !mounted.current || currentOwner.current !== owner || result.data.post_id !== owner) return false;
      setHistory({ past: [], present: structuredClone(result.data), future: [] }); setSelectedId(result.data.blocks[0]?.client_id); setLatestConflict(undefined); setValidationError(''); replace.reset(); setNotice(__('Latest block version loaded.')); return true;
    },
  }));

  async function compareLatest() {
    const owner = postId;
    const result = await remote.refetch();
    if (result.error) { setNotice(__('The latest version could not be loaded. Your changes are kept here.')); return; }
    if (mounted.current && currentOwner.current === owner && result.data?.post_id === owner) setLatestConflict(structuredClone(result.data));
  }

  async function reloadLatest() {
    if (dirty && !window.confirm(__('Discard your unsaved changes?'))) return;
    if (disabled || replace.isPending || saving.current) return;
    const owner = postId;
    const result = await remote.refetch();
    if (result.error) { setNotice(__('The latest version could not be loaded. Your changes are kept here.')); return; }
    const latest = result.data;
    if (!latest || !mounted.current || currentOwner.current !== owner || latest.post_id !== owner) return;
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
      block: { client_id: clientId, block_type: 'core.rich-text', parent_client_id: null, sort_order: 0, content: { markdown }, metadata: {} },
    }, clientId);
  }

  if (!postId) {
    return (
      <div className="grid min-h-44 place-items-center border border-dashed border-[var(--border-strong)] bg-[var(--surface-2)] p-5 text-center">
        <div className="w-full max-w-prose">
          {draftFields}
          <h3 className="font-semibold">{__('Start the block canvas')}</h3>
          <p className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">{__('Create a draft to start adding text, images, and other blocks.')}</p>
          {validationError && <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{validationError}</p>}
          <Button type="button" size="sm" className="mt-3 rounded-none" disabled={creating || disabled} onClick={createDraft}>{__(creating ? 'Creating draft…' : 'Create draft and start')}</Button>
        </div>
      </div>
    );
  }

  if ((catalog.error || remote.error || info.error || remote.isFetched && !remote.data) && !tree) return <ErrorState title={__('Block editor unavailable')} onRetry={() => Promise.all([catalog.refetch(), remote.refetch(), info.refetch()])} />;
  if (catalog.isLoading || remote.isLoading || info.isLoading || themeState.loading || !history || history.present.post_id !== postId) return <LoadingState message={__('Loading block editor…')} />;
  if (!themeState.available) return <ErrorState title={__('Block editor unavailable')} onRetry={themeState.retry} />;
  if (!catalog.data || !info.data || !themeRegistry) return <ErrorState title={__('Block editor unavailable')} onRetry={() => Promise.all([catalog.refetch(), remote.refetch(), info.refetch()])} />;

  const conflict = replace.error instanceof ApiError && replace.error.status === 409;
  const otherError = replace.error && !conflict ? replace.error : undefined;
  const currentTree = history.present;

  return (
    <section
      aria-label={__('Block editor')}
      ref={workspace}
      data-page-editor-shell
      className={`border border-[var(--border-strong)] bg-[var(--surface-2)] ${distractionFree ? 'fixed inset-0 z-[60] overflow-auto' : ''}`}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); event.stopPropagation(); if (!disabled && !replace.isPending && !saving.current && editValidity.current) { if (onSaveDocument) void onSaveDocument(); else void saveBlocks(); } return; }
        const historyKey = (event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase());
        if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) {
          if (historyKey) event.stopPropagation();
          return;
        }
        if (!historyKey) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey || event.key.toLowerCase() === 'y') redo(); else undo();
      }}
    >
      <PageEditorToolbar
        backHref={backHref ?? '/admin/pages'}
        title={title ?? __('Page blocks')}
        published={published}
        viewHref={viewHref}
        help={help}
        onSelectPageSettings={pageSettings ? () => { if (!editValidity.current) return; setEditorMode('visual'); setPreview(false); setSettingsMode('page'); setSettingsOpen(true); setBuilderPanel('inspector'); setPageTitleFocus((request) => request + 1); } : undefined}
        dirty={dirty || documentDirty || !editValid}
        saving={documentSaving || replace.isPending || saving.current}
        disabled={disabled || !editValid}
        saveDisabled={!editValid || unavailableBlocks || Boolean(catalog.error)}
        canUndo={Boolean(history.past.length)}
        canRedo={Boolean(history.future.length)}
        preview={preview}
        settingsOpen={settingsOpen}
        listView={listView}
        outline={outline}
        distractionFree={distractionFree}
        topToolbar={topToolbar}
        spotlight={spotlight}
        editorMode={editorMode}
        modeChangeDisabled={!editValid || documentSaving || replace.isPending || saving.current}
        onEditorModeChange={(mode) => { if (editValidity.current && !saving.current && !replace.isPending && !documentSaving) { setPreview(false); setEditorMode(mode); } }}
        onTopToolbarChange={setTopToolbar}
        onSpotlightChange={setSpotlight}
        onUndo={undo}
        onRedo={redo}
        onSave={() => { if (onSaveDocument) void onSaveDocument(); else void saveBlocks(); }}
        onPublish={onPublishDocument ? () => void onPublishDocument() : undefined}
        publishLabel={publishLabel}
        viewControls={editorMode === 'visual' && <Popover><PopoverTrigger asChild><Button type="button" size="sm" variant="outline" className="min-h-11 min-w-11 gap-1.5" aria-label={__('Preview size')} title={__('Preview size')}>
          {previewViewport === 'desktop' ? <Monitor className="size-4" aria-hidden="true" /> : previewViewport === 'tablet' ? <Tablet className="size-4" aria-hidden="true" /> : <Smartphone className="size-4" aria-hidden="true" />}<span className="hidden md:inline">{__(previewViewport === 'desktop' ? 'Desktop' : previewViewport === 'tablet' ? 'Tablet' : 'Mobile')}</span>
        </Button></PopoverTrigger><PopoverContent align="end" className="grid w-48 gap-1 p-1" aria-label={__('Preview size')}>
          {(['desktop', 'tablet', 'mobile'] as const).map((viewport) => <Button key={viewport} type="button" size="sm" className="min-h-11 justify-start gap-2" variant={previewViewport === viewport ? 'secondary' : 'ghost'} aria-pressed={previewViewport === viewport} onClick={() => setPreviewViewport(viewport)}>{viewport === 'desktop' ? <Monitor className="size-4" aria-hidden="true" /> : viewport === 'tablet' ? <Tablet className="size-4" aria-hidden="true" /> : <Smartphone className="size-4" aria-hidden="true" />}{__(viewport === 'desktop' ? 'Desktop' : viewport === 'tablet' ? 'Tablet' : 'Mobile')}</Button>)}
          {markdown && currentTree.blocks.length === 0 && <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={disabled || replace.isPending} onClick={importMarkdown}>{__('Import Markdown')}</Button>}
        </PopoverContent></Popover>}
        onTogglePreview={() => setPreview((current) => !current)}
        onToggleSettings={() => { if (!editValidity.current) return; setEditorMode('visual'); const next = !settingsOpen; setSettingsOpen(next); setBuilderPanel(next ? 'inspector' : 'canvas'); }}
        onToggleListView={() => { if (!editValidity.current) return; setEditorMode('visual'); setPreview(false); setListView((current) => !current); }}
        onToggleOutline={() => { if (!editValidity.current) return; setEditorMode('visual'); setPreview(false); setOutline((current) => !current); setListView(true); }}
        onDistractionFreeChange={setDistractionFree}
      />

      {unavailableBlocks && <p role="alert" className="border-b border-[var(--border)] px-3 py-2 text-sm text-[var(--danger)]">{__('Some blocks are unavailable. Their content is preserved. Restore the extension or remove those blocks before saving.')}</p>}
      {(notice || validationError || otherError) && <p className={`border-b border-[var(--border)] px-3 py-2 text-sm ${validationError || otherError ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'}`} role={validationError || otherError ? 'alert' : 'status'}>{validationError || (otherError instanceof ApiError ? __(otherError.message) : '') || notice}</p>}
      {(conflict || replace.error) && (
        <div className="border-b border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm" role="alert">
          <strong>{conflict ? __('Another author saved blocks first.') : __('The save could not be confirmed.')}</strong>
          <p className="mt-1 text-[var(--text-secondary)]">{__('Compare the latest revision before replacing your local draft. Nothing has been overwritten.')}</p>
          {latestConflict && <p className="mt-2">{__('Local blocks')}: {currentTree.blocks.length} · {__('Latest blocks')}: {latestConflict.blocks.length}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="rounded-none" onClick={() => void compareLatest()}>{__('Compare latest')}</Button>
            <Button type="button" size="sm" variant="outline" className="rounded-none" onClick={() => void reloadLatest()}>{__('Reload latest')}</Button>
            <Button type="button" size="sm" variant="ghost" className="rounded-none" onClick={() => void reloadLatest()}>{__('Discard local draft')}</Button>
          </div>
        </div>
      )}

      {catalog.error && <ErrorState title={__('Block editor unavailable')} onRetry={() => catalog.refetch()} />}
      {preview && previewUnavailable > 0 && <p role="alert" className="border-b border-[var(--border)] px-3 py-2 text-sm text-[var(--danger)]">{__('{count} blocks use unavailable fields. Review their display conditions.', { count: previewUnavailable })}</p>}
      <div className={preview ? previewWidthClass(previewViewport) : 'w-full'} data-preview-viewport={previewViewport}>
        {preview ? <div data-block-preview>{resolvedPreview.error ? <ErrorState title={__('Block preview unavailable')} onRetry={resolvedPreview.reload} /> : !previewTree || !previewRegistry ? <LoadingState message={__('Loading block preview…')} /> : <activeTheme.Page title={title ?? ''} template={templateKey === 'default' ? 'single' : templateKey}>{previewRegistry.render(previewTree, { mode: 'preview', viewport: previewViewport, path: '/', postId: currentTree.post_id, siteHref, site: { networkName: info.data.network_name, siteName: info.data.site_name } })}</activeTheme.Page>}</div> :
          <div>
            <EditorBoundary key={editor.generation} fallback={<ErrorState title={__('Block editor unavailable')} onRetry={() => setEditorGeneration((value) => value + 1)} />}><Suspense fallback={<LoadingState message={__('Loading block editor…')} />}><PageBuilder key={postId}
              tree={currentTree} definitions={localizedDefinitions} registry={themeRegistry} locale={locale}
              editorMode={editorMode} onEditorModeChange={setEditorMode}
              renderRichText={(options) => <RichContentEditor {...options} embedded onUndoRedo={(direction) => direction === 'undo' ? undo() : redo()} />}
              distractionFree={distractionFree} onDistractionFreeChange={setDistractionFree}
              context={{ mode: 'editor', viewport: previewViewport, path: '/', postId: currentTree.post_id, siteHref, site: { networkName: info.data.network_name, siteName: info.data.site_name } }}
              selectedId={selectedId} onInsert={insert} renderInspector={renderInspector}
              onInsertResource={(definition, placement) => openResourcePicker(definition, placement)}
              onTransformResource={(definition, clientId) => openResourcePicker(definition, { referenceId: clientId, position: 'inside' }, clientId)}
              onNotes={(ids) => { setSelectedId(ids.at(-1)); setBuilderPanel('inspector'); }}
              onSavePattern={(ids) => { setPatternSelectionIds(ids); setSelectedId(ids.at(-1)); setBuilderPanel('inserter'); }}
              disabled={disabled || documentSaving || replace.isPending || Boolean(catalog.error)} translate={__} defaults={defaults}
              onChange={changeTree} onSelect={setSelectedId} onError={() => setValidationError(__('The block change is invalid.'))}
              onEditValidityChange={updateEditValidity}
              activePanel={builderPanel} onActivePanelChange={(panel) => { setBuilderPanel(panel); setSettingsOpen(panel === 'inspector'); }}
              listViewOpen={listView} onListViewChange={setListView} listViewMode={outline ? 'outline' : 'list'} onListViewModeChange={(mode) => setOutline(mode === 'outline')} topToolbar={topToolbar} spotlight={spotlight}
              pageSettings={pageSettings} settingsMode={settingsMode} onSettingsModeChange={(mode) => { if (editValidity.current) setSettingsMode(mode); }}
              renderPatterns={(query, placement) => <div className="grid gap-2"><BlockPatternLibrary postId={postId} locale={locale} selectedBlocks={selectedPatternBlocks} disabled={disabled || replace.isPending} onInsert={(pattern, mode) => addAuthoringPattern(pattern, mode, placement)} />{patterns.filter((item) => item.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map((item) => <Button key={item.key} type="button" variant={patternKey === item.key ? 'secondary' : 'outline'} className="min-h-11 justify-start whitespace-normal" disabled={disabled || replace.isPending || currentTree.blocks.length + item.blocks.length > BLOCK_TREE_LIMITS.blocks} onClick={() => item.requiresForm ? setPatternKey(item.key) : addPattern(item, placement)}>{item.label}</Button>)}{pattern?.requiresForm && <><PageFormPicker value={formId} onChange={setFormId} disabled={disabled || replace.isPending} /><Button type="button" disabled={disabled || replace.isPending || !formId} onClick={() => addPattern(pattern, placement)}>{__('Add pattern')}</Button></>}</div>}
              renderMedia={(placement) => <PageMediaPicker selectionKey={`${postId}:inserter:${placement.referenceId ?? ''}:${placement.position}`} disabled={disabled || replace.isPending || currentTree.blocks.length >= BLOCK_TREE_LIMITS.blocks || !definitions.some(({ key }) => key === 'core.image')} onSelect={(content) => { const definition = definitions.find(({ key }) => key === 'core.image'); if (definition) { insert(definition, placement, content); setBuilderPanel('canvas'); } }} />}
            /></Suspense></EditorBoundary>
          </div>}
      </div>
      {resourcePicker && <Dialog open onOpenChange={(open) => { if (!open) setResourcePicker(undefined); }}>
        <DialogContent className="max-h-[90dvh]">
          <DialogHeader>
            <DialogTitle>{__(resourcePicker.transformClientId ? 'Configure transformed block' : 'Configure block')}</DialogTitle>
            <DialogDescription>{__('Choose the content for this block before applying it to the page.')}</DialogDescription>
          </DialogHeader>
          <DialogBody><BlockResourcePicker
            baselineBlockTree={resourcePicker.baselineBlockTree}
            definition={resourcePicker.definition}
            placement={resourcePicker.placement}
            transformClientId={resourcePicker.transformClientId}
            postId={postId}
            locale={locale}
            disabled={disabled || documentSaving || replace.isPending || saving.current}
            onCancel={() => setResourcePicker(undefined)}
            onApply={(next, selected) => applyResource(resourcePicker.baselineBlockTree, next, selected)}
          /></DialogBody>
        </DialogContent>
      </Dialog>}
    </section>
  );
});

function newClientId(): string {
  return `block_${crypto.randomUUID().replaceAll('-', '')}`;
}

function defaultContent(blockType: string, translate: (message: string) => string): Record<string, unknown> {
  if (blockType === 'core.heading') return { text: translate('Heading'), level: 2 };
  if (blockType === 'core.text') return { text: '' };
  if (blockType === 'core.rich-text') return { markdown: '' };
  if (blockType === 'core.image') return { src: '', alt: '', decorative: false };
  if (blockType === 'core.button') return { text: translate('Learn more'), href: '/' };
  return {};
}

function validateTree(tree: BlockTree, definitions: readonly BlockTypeDefinition[]): string | undefined {
  try { validatePageBuilderTree(tree); } catch { return 'The block change is invalid.'; }
  const known = new Set(definitions.map((definition) => definition.key));
  const ids = new Set<string>();
  for (const block of tree.blocks) {
    if (!known.has(block.block_type)) return `Block type ${block.block_type} is unavailable.`;
    if (ids.has(block.client_id)) return 'Every block needs a unique client identifier.';
    ids.add(block.client_id);
    if (block.metadata.style) {
      const definition = definitions.find((candidate) => candidate.key === block.block_type);
      try { if (definition) validateBlockStyleSupports(block.metadata.style, definition.supports); else return 'A block style cannot be validated while its extension is unavailable.'; }
      catch { return 'The block style is not supported by this block.'; }
    }
  }
  if (tree.blocks.some((block) => block.parent_client_id !== null && !ids.has(block.parent_client_id))) return 'A block parent is unavailable.';
  return undefined;
}

function previewWidthClass(viewport: 'desktop' | 'tablet' | 'mobile'): string {
  if (viewport === 'mobile') return 'mx-auto max-w-sm';
  if (viewport === 'tablet') return 'mx-auto max-w-3xl';
  return 'w-full';
}

class EditorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
