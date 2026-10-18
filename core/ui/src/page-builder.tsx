'use client';

import type { Block, BlockTree, BlockTypeDefinition } from '@platform/api-client';
import { validateBlockStyleSupports, BLOCK_STYLE_LIMITS, type BlockStyle } from '@platform/extensions/block-style';
import { BLOCK_METADATA_LIMITS, parseBlockMetadata } from '@platform/extensions';
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { BlockInspector, BlockPresentationControls } from './block-inspector.tsx';
import { FieldTranslationProvider } from './field-translation.tsx';
import { Button, Input } from './primitives.tsx';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './dialog.tsx';
import { Popover, PopoverContent, PopoverTrigger } from './popover.tsx';
import type { BlockRenderContext, BlockThemeRegistry } from './block-theme.ts';
import { isBlockVisible } from './block-theme.ts';
import { createBlockTreeAuthoringPolicy, type BlockTreeAuthoringPolicy, type BlockTreeAuthoringIntent } from './block-editor-model.ts';
import { BLOCK_TREE_LIMITS, movePageBuilderBlock, pageBuilderMoveTarget, validatePageBuilderTree, type PageBuilderMoveTarget } from './page-builder-model.ts';
import { applyPageBuilderCommand, canMovePageBuilderBlocks, canRemovePageBuilderBlocks, pageBuilderCommandIntent, exportPageBuilderClipboard, importPageBuilderClipboard, parsePageBuilderClipboard, PAGE_BUILDER_CLIPBOARD_LIMITS, pageBuilderSiblingRange, applyPageBuilderStyle, exportPageBuilderStyleClipboard, parsePageBuilderStyleClipboard } from './page-builder-commands.ts';
import './page-builder.css';
import { exportPageBuilderDocument, replacePageBuilderDocument, pageBuilderDocumentIntent } from './page-builder-document.ts';
import { pageBuilderDocumentStatistics } from './page-builder-statistics.ts';
import { blockPresentationStyle } from './block-theme.ts';

import { Command, List, Plus, PanelsTopLeft, Settings2, ArrowUp, ArrowDown, MoreVertical, Copy, ClipboardPaste, Scissors, Trash2, Lock, Eye, EyeOff, Pencil, MessageSquare, Layers, Move, Group, Ungroup } from 'lucide-react';

function PanelIcon({ name }: { name: 'command' | 'list' | 'add' | 'canvas' | 'settings' }) {
  const Icon = { command: Command, list: List, add: Plus, canvas: PanelsTopLeft, settings: Settings2 }[name];
  return <Icon className="size-4" aria-hidden="true" />;
}

export type PageBuilderProps = Readonly<{
  tree: BlockTree;
  definitions: readonly BlockTypeDefinition[];
  registry: BlockThemeRegistry;
  context: BlockRenderContext;
  selectedId?: string;
  disabled?: boolean;
  translate: (message: string) => string;
  defaults: (definition: BlockTypeDefinition) => Block['content'];
  renderRichText?: (options: PageBuilderRichTextOptions) => ReactNode;
  renderInspector?: (definition: BlockTypeDefinition, block: Block, onChange: (block: Block) => void, disabled: boolean, onValidityChange: (valid: boolean) => void) => ReactNode;
  onChange: (tree: BlockTree, historyGroup?: string, intent?: BlockTreeAuthoringIntent) => void | boolean;
  onEditValidityChange?: (valid: boolean) => void;
  onSelect: (id?: string) => void;
  onTransformResource?: (definition: BlockTypeDefinition, clientId: string) => boolean;
  onInsertResource?: (definition: BlockTypeDefinition, placement: PageBuilderInsertion) => boolean;
  onNotes?: (clientIds: readonly string[]) => void;
  onSavePattern?: (clientIds: readonly string[]) => void;
  onInsert: (definition: BlockTypeDefinition, placement?: PageBuilderInsertion) => void;
  renderPatterns?: (query: string, placement: PageBuilderInsertion) => ReactNode;
  renderMedia?: (placement: PageBuilderInsertion) => ReactNode;
  topToolbar?: boolean;
  spotlight?: boolean;
  distractionFree?: boolean;
  onDistractionFreeChange?: (enabled: boolean) => void;
  locale?: string;
  editorMode?: 'visual' | 'code';
  onEditorModeChange?: (mode: 'visual' | 'code') => void;
  pageSettings?: ReactNode;
  settingsMode?: 'page' | 'block';
  onSettingsModeChange?: (mode: 'page' | 'block') => void;
  onError: () => void;
  /** Optional host-controlled panel, used by the workspace toolbar on narrow screens. */
  activePanel?: 'inserter' | 'canvas' | 'inspector';
  onActivePanelChange?: (panel: 'inserter' | 'canvas' | 'inspector') => void;
  /** Optional host-controlled structure view, used by the workspace toolbar. */
  listViewOpen?: boolean;
  onListViewChange?: (open: boolean) => void;
  listViewMode?: 'list' | 'outline';
  onListViewModeChange?: (mode: 'list' | 'outline') => void;
}>;

export type PageBuilderRichTextOptions = Readonly<{ value: string; disabled: boolean; ownerKey: string; onChange: (value: string) => void; onValidityChange: (valid: boolean) => void }>;

export type PageBuilderInsertion = Readonly<{ referenceId?: string; position: 'before' | 'after' | 'inside'; replaceEmpty?: boolean }>;

type Drag = { id: string; ids: readonly string[]; baseline: BlockTree; pointerId: number; handle: HTMLButtonElement; x: number; y: number; moved: boolean; expiresAt: number; timer: ReturnType<typeof setTimeout> };
type FocusRequest = { id?: string; before?: Set<string>; type?: string; trigger: Element | null; attempts: number; expiresAt: number };
type CanvasContext = { props: PageBuilderProps; policy: BlockTreeAuthoringPolicy; moveHint: string; selectedIds: readonly string[]; select: (id: string, additive?: boolean) => void; selectPage: () => void; commitText: (id: string, text: string, baseline: Block, historyGroup: string) => boolean; reportEditValidity: (id: string, valid: boolean) => void; openInserter: (placement: PageBuilderInsertion) => void; copyBlocks: (ids: readonly string[]) => void; cutBlocks: (ids: readonly string[]) => Promise<void>; clipboardPending: boolean; toolbar: ReactNode; begin: (id: string, event: PointerEvent<HTMLButtonElement>) => void; update: (event: PointerEvent<HTMLButtonElement>) => void; finish: (event: PointerEvent<HTMLButtonElement>) => void; cancel: () => void; moving?: string; target?: PageBuilderMoveTarget; children: Map<string | null, Block[]> };
const BuilderContext = createContext<CanvasContext | null>(null);
function useBuilder() { const value = useContext(BuilderContext); if (!value) throw new Error('Page builder context is unavailable.'); return value; }
function blockLabel(block: Block, definitions: readonly BlockTypeDefinition[]) { return block.metadata.name ?? definitions.find(({ key }) => key === block.block_type)?.label ?? block.block_type; }

/** The host owns canonical data, selection, history and persistence. */
export function PageBuilder(props: PageBuilderProps) {
  const { tree, definitions, selectedId, disabled = false, translate: __ } = props;
  validatePageBuilderTree(tree);
  const policy = useMemo(() => createBlockTreeAuthoringPolicy(tree), [tree]);
  const latest = useRef(props); latest.current = props;
  const invalidEditors = useRef(new Set<string>());
  function reportEditValidity(id: string, valid: boolean) { if (valid) invalidEditors.current.delete(id); else invalidEditors.current.add(id); latest.current.onEditValidityChange?.(invalidEditors.current.size === 0); }
  const [internalPanel, setInternalPanel] = useState<'inserter' | 'canvas' | 'inspector'>('canvas');
  const panel = props.activePanel ?? internalPanel;
  const selectPanel = (next: 'inserter' | 'canvas' | 'inspector') => {
    if (next !== 'canvas') props.onDistractionFreeChange?.(false);
    if (props.activePanel === undefined) setInternalPanel(next);
    props.onActivePanelChange?.(next);
  };
  const [notice, setNotice] = useState('');
  const [insertion, setInsertion] = useState<PageBuilderInsertion>({ position: 'inside' });
  const [inserterTab, setInserterTab] = useState<'blocks' | 'patterns' | 'media'>('blocks');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [clipboardMode, setClipboardMode] = useState<'import' | 'export'>();
  const [clipboardText, setClipboardText] = useState('');
  const commandResults = useRef<HTMLDivElement>(null);
  const inserterSearch = useRef<HTMLInputElement>(null);
  const [moving, setMoving] = useState<string>();
  const [target, setTarget] = useState<PageBuilderMoveTarget>();
  const [focusGeneration, setFocusGeneration] = useState(0);
  const [internalListViewOpen, setInternalListViewOpen] = useState(false);
  const [internalListViewMode, setInternalListViewMode] = useState<'list' | 'outline'>('list');
  const listViewOpen = props.listViewOpen ?? internalListViewOpen;
  const toggleListView = () => {
    props.onDistractionFreeChange?.(false);
    const next = !listViewOpen;
    if (props.listViewOpen === undefined) setInternalListViewOpen(next);
    props.onListViewChange?.(next);
  };
  const [selectedIds, setSelectedIds] = useState<readonly string[]>(selectedId ? [selectedId] : []);
  const selection = useRef({ ids: selectedIds, selectedId });
  if (selection.current.selectedId !== selectedId || selection.current.ids.length !== selectedIds.length || selection.current.ids.some((id, index) => id !== selectedIds[index])) selection.current = { ids: selectedIds, selectedId };
  const [clipboardPending, setClipboardPending] = useState(false);
  const clipboardOperation = useRef<{ cancel: () => void } | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clipboardOperation.current?.cancel(); clipboardOperation.current = undefined; }; }, []);
  const anchor = useRef<string | undefined>(selectedId);
  const canvas = useRef<HTMLDivElement>(null);
  const builder = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const suppressClick = useRef(false);
  const focus = useRef<FocusRequest | undefined>(undefined);
  const previousEditorMode = useRef(props.editorMode);
  useEffect(() => {
    const previous = previousEditorMode.current;
    previousEditorMode.current = props.editorMode;
    if (previous !== 'code' || props.editorMode === 'code') return;
    if (panel === 'canvas' || props.distractionFree) {
      const selected = selectedId ? canvas.current?.querySelector<HTMLElement>(`[data-builder-block="${selectedId}"]`) : undefined;
      (selected ?? canvas.current)?.focus();
    } else Array.from(builder.current?.querySelectorAll<HTMLElement>(`[data-builder-panel="${panel}"] input:not([type="hidden"]):not(:disabled), [data-builder-panel="${panel}"] textarea:not(:disabled), [data-builder-panel="${panel}"] button:not(:disabled)`) ?? []).find((element) => element.getClientRects().length)?.focus();
  }, [props.editorMode, props.distractionFree, panel, selectedId]);
  const moveHint = useId();
  useEffect(() => { if (panel === 'inserter') inserterSearch.current?.focus(); }, [panel]);
  const previousPanel = useRef(panel);
  useEffect(() => { const previous = previousPanel.current; previousPanel.current = panel; if (panel === 'canvas' && previous === 'inserter' && selectedId && !focus.current) requestFocus(selectedId); }, [panel, selectedId]);
  const children = useMemo(() => {
    const result = new Map<string | null, Block[]>();
    for (const block of tree.blocks) { const siblings = result.get(block.parent_client_id) ?? []; siblings.push(block); result.set(block.parent_client_id, siblings); }
    for (const siblings of result.values()) siblings.sort((a, b) => a.sort_order - b.sort_order || a.client_id.localeCompare(b.client_id));
    return result;
  }, [tree]);
  useEffect(() => {
    setSelectedIds((current) => {
      const valid = current.filter((id) => tree.blocks.some((block) => block.client_id === id));
      if (!selectedId) return [];
      if (selectedId && !valid.includes(selectedId)) return [selectedId];
      return valid.length ? valid : selectedId ? [selectedId] : [];
    });
  }, [selectedId, tree]);

  function select(id: string, additive = false) {
    if (!tree.blocks.some((block) => block.client_id === id)) return;
    if (invalidEditors.current.size && !invalidEditors.current.has(id)) { props.onError(); return; }
    if (!additive || !anchor.current) anchor.current = id;
    setSelectedIds(() => {
      if (!additive) return [id];
      try {
        const range = anchor.current ? pageBuilderSiblingRange(tree, anchor.current, id) : [id];
        return range.slice(0, BLOCK_TREE_LIMITS.blocks);
      } catch { return [id]; }
    });
    props.onSelect(id);
  }
  function selectPage() { if (invalidEditors.current.size) { props.onError(); return; } anchor.current = undefined; setSelectedIds([]); props.onSelect(undefined); }

  function commitText(id: string, text: string, baseline: Block, historyGroup: string) {
    if (latest.current.disabled) return false;
    const block = latest.current.tree.blocks.find((candidate) => candidate.client_id === id);
    if (!block || !latest.current.definitions.some(({ key }) => key === block.block_type) || block.block_type !== baseline.block_type || block.content.text !== baseline.content.text) { latest.current.onError(); return false; }
    if (typeof block.content.text !== 'string') return false;
    if (block.content.text === text) return true;
    try {
      const next = applyPageBuilderCommand(latest.current.tree, { type: 'update', client_id: id, content: { text } });
      if (latest.current.onChange(next, historyGroup) === false) return false;
      return true;
    } catch { latest.current.onError(); return false; }
  }

  function reset(message = '') {
    const current = drag.current; drag.current = undefined;
    if (current) { clearTimeout(current.timer); suppressClick.current = current.moved; if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId); }
    setMoving(undefined); setTarget(undefined); setNotice(message);
  }
  const resetRef = useRef(reset); resetRef.current = reset;
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => { if (drag.current && ['Escape', 'Tab'].includes(event.key)) { if (event.key === 'Escape') event.preventDefault(); resetRef.current(__('Move cancelled.')); } };
    const blur = () => { if (drag.current) resetRef.current(__('Move cancelled.')); };
    document.addEventListener('keydown', cancel, true); window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('keydown', cancel, true); window.removeEventListener('blur', blur);
      const current = drag.current; drag.current = undefined;
      if (current) { clearTimeout(current.timer); if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId); }
    };
  }, [__]);
  useEffect(() => { if (drag.current && (disabled || props.distractionFree || props.editorMode === 'code' || drag.current.baseline !== tree || panel !== 'canvas')) resetRef.current(__('Move cancelled.')); }, [__, disabled, props.distractionFree, props.editorMode, panel, tree]);
  useEffect(() => {
    const request = focus.current;
    if (!request || panel !== 'canvas' || disabled) return;
    let frame: number;
    const applyFocus = () => {
      if (focus.current !== request || performance.now() > request.expiresAt) { focus.current = undefined; return; }
      const current = latest.current;
      if (!request.id && current.selectedId && request.before && !request.before.has(current.selectedId) && current.tree.blocks.some((block) => block.client_id === current.selectedId && block.block_type === request.type)) request.id = current.selectedId;
      const node = request.id ? canvas.current?.querySelector<HTMLElement>(`[data-builder-block="${request.id}"]`) : undefined;
      if (current.disabled || request.id && current.selectedId !== request.id || document.activeElement !== request.trigger && document.activeElement !== document.body && document.activeElement !== node) { focus.current = undefined; return; }
      if (node?.isConnected && node.getClientRects().length) { node.focus(); if (document.activeElement === node) { focus.current = undefined; return; } }
      if (--request.attempts > 0) frame = requestAnimationFrame(applyFocus); else focus.current = undefined;
    };
    frame = requestAnimationFrame(applyFocus);
    return () => cancelAnimationFrame(frame);
  }, [disabled, focusGeneration, panel, selectedId, tree]);
  function requestFocus(id: string) { focus.current = { id, trigger: document.activeElement, attempts: 6, expiresAt: performance.now() + 1_000 }; setFocusGeneration((value) => value + 1); }

  function targetAt(current: Drag, x: number, y: number): PageBuilderMoveTarget | undefined {
    const element = document.elementFromPoint(x, y);
    if (!element || !builder.current?.contains(element)) return;
    const zone = element.closest<HTMLElement>('[data-builder-dropzone]');
    const node = element.closest<HTMLElement>('[data-builder-list-block], [data-builder-block]');
    try {
      if (zone) return pageBuilderMoveTarget(current.baseline, current.id, zone.dataset.builderDropzone || null, 'inside');
      if (!node) return;
      const bounds = node.getBoundingClientRect();
      return pageBuilderMoveTarget(current.baseline, current.id, node.dataset.builderListBlock ?? node.dataset.builderBlock!, y < bounds.y + bounds.height / 2 ? 'before' : 'after');
    } catch { return; }
  }
  function begin(id: string, event: PointerEvent<HTMLButtonElement>) {
    if (latest.current.disabled || event.button !== 0 || !event.isPrimary || drag.current) return;
    suppressClick.current = false;
    const ids = selectedIds.includes(id) ? selectedIds : [id];
    if (!canMovePageBuilderBlocks(latest.current.tree, ids)) return;
    if (!selectedIds.includes(id)) select(id);
    const timer = setTimeout(() => resetRef.current(latest.current.translate('Move cancelled.')), 30_000);
    drag.current = { id, ids, baseline: latest.current.tree, pointerId: event.pointerId, handle: event.currentTarget, x: event.clientX, y: event.clientY, moved: false, expiresAt: performance.now() + 30_000, timer };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { reset(__('Move cancelled.')); }
  }
  function update(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (latest.current.disabled || current.baseline !== latest.current.tree || performance.now() > current.expiresAt) { reset(__('Move cancelled.')); return; }
    if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 6) return;
    current.moved = true; event.preventDefault(); setMoving(current.id);
    const next = targetAt(current, event.clientX, event.clientY);
    setTarget(next);
    setNotice(next ? __('Release to move this block.') : __('That position is unavailable.'));
  }
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!current.moved) { reset(); return; }
    event.preventDefault();
    const destination = targetAt(current, event.clientX, event.clientY);
    const owner = latest.current;
    if (owner.disabled || current.baseline !== owner.tree || performance.now() > current.expiresAt || !destination) { reset(__('Move cancelled.')); return; }
    try {
      const destinationSiblings = owner.tree.blocks.filter((block) => block.parent_client_id === destination.parentClientId && block.client_id !== current.id).sort((a, b) => a.sort_order - b.sort_order || a.client_id.localeCompare(b.client_id));
      const index = destination.index - destinationSiblings.slice(0, destination.index).filter((block) => current.ids.includes(block.client_id)).length;
      const next = current.ids.length === 1 ? movePageBuilderBlock(owner.tree, current.id, destination) : applyPageBuilderCommand(owner.tree, { type: 'move', client_ids: current.ids, parent_client_id: destination.parentClientId, index }); reset();
      if (next === owner.tree) return;
      if (owner.onChange(next, undefined, { movedClientIds: current.ids }) === false) { setNotice(__('Move cancelled.')); return; }
      setSelectedIds(current.ids); owner.onSelect(current.id); requestFocus(current.id); setNotice(__('Block moved.'));
    } catch { reset(__('Move cancelled.')); owner.onError(); }
  }
  const applyCanonical = (command: Parameters<typeof applyPageBuilderCommand>[1], nextSelection?: readonly string[]) => {
    const owner = latest.current;
    if (owner.disabled || owner.tree !== tree || invalidEditors.current.size) return false;
    try {
      const next = applyPageBuilderCommand(owner.tree, command);
      if (next === owner.tree || owner.onChange(next, undefined, pageBuilderCommandIntent(command, owner.tree)) === false) return false;
      const selection = nextSelection?.filter((id) => next.blocks.some((block) => block.client_id === id));
      if (selection?.length) { setSelectedIds(selection); owner.onSelect(selection[selection.length - 1]); requestFocus(selection[selection.length - 1]!); }
      else if (command.type === 'remove' || command.type === 'delete') {
        const fallback = next.blocks[0]?.client_id;
        setSelectedIds(fallback ? [fallback] : []); owner.onSelect(fallback);
        if (fallback) requestFocus(fallback); else canvas.current?.focus();
      }
      setNotice('');
      return true;
    } catch { owner.onError(); return false; }
  };
  const moveSelection = (direction: -1 | 1) => {
    const roots = selectedRoots();
    const selected = tree.blocks.find(({ client_id }) => client_id === roots[0]);
    if (!selected || disabled || !canMovePageBuilderBlocks(tree, roots)) return;
    const siblings = children.get(selected.parent_client_id) ?? [];
    if (roots.some((id) => !siblings.some(({ client_id }) => client_id === id))) return;
    const indexes = siblings.flatMap((block, index) => roots.includes(block.client_id) ? [index] : []);
    const first = indexes[0]!; const last = indexes.at(-1)!;
    if (direction < 0 && first === 0 || direction > 0 && last === siblings.length - 1) return;
    applyCanonical({ type: 'move', client_ids: roots, parent_client_id: selected.parent_client_id, index: direction < 0 ? first - 1 : last + 2 - roots.length }, roots);
  };
  const openInserter = (placement: PageBuilderInsertion = { position: 'inside' }) => {
    setInsertion(placement); setInserterTab('blocks'); setQuery(''); setCategory(''); selectPanel('inserter');
  };
  const insertDefinition = (definition: BlockTypeDefinition, placement = insertion) => {
    if (latest.current.disabled || latest.current.tree !== tree || invalidEditors.current.size || latest.current.tree.blocks.length >= BLOCK_TREE_LIMITS.blocks) return;
    try { if (latest.current.onInsertResource?.(definition, placement)) return; } catch { latest.current.onError(); return; }
    focus.current = { id: placement.replaceEmpty ? placement.referenceId : undefined, before: new Set(tree.blocks.map(({ client_id }) => client_id)), type: definition.key, trigger: document.activeElement, attempts: 6, expiresAt: performance.now() + 1_000 };
    setFocusGeneration((value) => value + 1); props.onInsert(definition, placement); selectPanel('canvas');
  };
  const matchingDefinitions = definitions.filter((definition) => (!category || definition.category === category) && `${definition.label} ${definition.key} ${definition.category}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedRoots = () => selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
  const duplicateSelection = () => {
    if (!selectedRoots().length) return;
    try {
      const fragment = parsePageBuilderClipboard(exportPageBuilderClipboard(latest.current.tree, selectedRoots()));
      const map = Object.fromEntries(fragment.blocks.map(({ client_id }) => [client_id, `block_${crypto.randomUUID().replaceAll('-', '')}`]));
      applyCanonical({ type: 'duplicate', client_ids: selectedRoots(), client_id_map: map }, selectedRoots().map((id) => map[id]!));
    } catch { latest.current.onError(); }
  };
  const importClipboard = (value: string) => {
    if (latest.current.disabled || invalidEditors.current.size) return false;
    try {
      const owner = latest.current;
      const fragment = parsePageBuilderClipboard(value);
      if (fragment.blocks.some((block) => !owner.definitions.some(({ key }) => key === block.block_type))) throw new Error('A clipboard block is unavailable.');
      const reference = owner.tree.blocks.find(({ client_id }) => client_id === owner.selectedId);
      const parent = reference?.parent_client_id ?? null;
      const siblings = owner.tree.blocks.filter((block) => block.parent_client_id === parent).sort((a, b) => a.sort_order - b.sort_order);
      const index = reference ? siblings.findIndex(({ client_id }) => client_id === reference.client_id) + 1 : siblings.length;
      const map = Object.fromEntries(fragment.blocks.map(({ client_id }) => [client_id, `block_${crypto.randomUUID().replaceAll('-', '')}`]));
      const next = importPageBuilderClipboard(owner.tree, value, { parent_client_id: parent, index, client_id_map: map });
      if (owner.onChange(next) === false) return false;
      const id = map[fragment.blocks.find((block) => block.parent_client_id === null)!.client_id]!;
      setSelectedIds([id]); owner.onSelect(id); selectPanel('canvas'); requestFocus(id); setClipboardMode(undefined); setNotice(__('Blocks inserted.')); return true;
    } catch { setNotice(__('Paste valid block JSON from this editor. Your content is unchanged.')); return false; }
  };
  const openClipboard = (mode: 'import' | 'export', ids = selectedRoots()) => {
    try {
      setClipboardText(mode === 'export' ? exportPageBuilderClipboard(tree, ids.length ? ids : (children.get(null) ?? []).map(({ client_id }) => client_id)) : '');
      setNotice(''); setClipboardMode(mode);
    } catch { props.onError(); }
  };
  const cutBlocks = async (ids: readonly string[]) => {
    const owner = latest.current;
    if (!mounted.current || clipboardOperation.current || owner.disabled || invalidEditors.current.size || !canRemovePageBuilderBlocks(owner.tree, ids)) return;
    const baseline = owner.tree;
    const baselineSelection = selection.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancel: () => void = () => {};
    const cancelled = new Promise<boolean>((resolve) => { cancel = () => resolve(false); timer = setTimeout(cancel, 5_000); });
    const operation = { cancel }; clipboardOperation.current = operation; setClipboardPending(true);
    let writeSettled = false;
    let awaiting = true;
    const release = () => { if (clipboardOperation.current === operation) { clipboardOperation.current = undefined; if (mounted.current) setClipboardPending(false); } };
    try {
      const value = exportPageBuilderClipboard(baseline, ids);
      const nativeWrite = typeof navigator !== 'undefined' && navigator.clipboard?.writeText
        ? navigator.clipboard.writeText(value).then(() => true, () => false) : Promise.resolve(false);
      const write = nativeWrite.then((copied) => { writeSettled = true; if (!awaiting) release(); return copied; });
      const copied = await Promise.race([write, cancelled]);
      const current = latest.current;
      if (!mounted.current || clipboardOperation.current !== operation) return;
      if (current.disabled || current.tree !== baseline || baselineSelection !== selection.current || invalidEditors.current.size || !canRemovePageBuilderBlocks(current.tree, ids)) { setNotice(__('The blocks or selection changed. Nothing was removed.')); return; }
      if (!copied) { openClipboard('export', ids); setNotice(__(writeSettled ? 'Clipboard access failed. Your blocks are unchanged. Copy them manually.' : 'The clipboard write is still pending. Nothing was removed.')); return; }
      const next = applyPageBuilderCommand(baseline, { type: 'remove', client_ids: ids });
      if (current.onChange(next) === false) return;
      const fallback = next.blocks[0]?.client_id;
      setSelectedIds(fallback ? [fallback] : []); current.onSelect(fallback);
      if (fallback) requestFocus(fallback); else canvas.current?.focus();
      setNotice(__('Blocks cut.'));
    } catch { writeSettled = true; if (mounted.current) latest.current.onError(); }
    finally { awaiting = false; if (timer !== undefined) clearTimeout(timer); if (writeSettled) release(); }
  };
  const openWholeDocument = () => {
    try { setClipboardText(exportPageBuilderDocument(tree)); setNotice(''); setClipboardMode('export'); }
    catch { props.onError(); }
  };
  const commands: Array<{ key: string; label: string; disabled?: boolean; action: () => void }> = [
    { key: 'insert', label: __('Add blocks'), action: () => openInserter() },
    { key: 'list', label: __('List view'), action: toggleListView },
    { key: 'settings', label: __('Block settings'), action: () => selectPanel('inspector') },
    { key: 'duplicate', label: __('Duplicate'), disabled: disabled || selectedRoots().length === 0, action: duplicateSelection },
    { key: 'delete', label: __('Delete'), disabled: disabled || !policy.canRemove(selectedRoots()), action: () => { applyCanonical({ type: 'remove', client_ids: selectedRoots() }); } },
    { key: 'export', label: __('Copy blocks'), disabled: tree.blocks.length === 0, action: () => openClipboard('export') },
    { key: 'export-all', label: __('Copy all content'), action: openWholeDocument },
    ...(props.onEditorModeChange ? [{ key: 'code', label: __(props.editorMode === 'code' ? 'Visual editor' : 'Code editor'), disabled: disabled || invalidEditors.current.size > 0, action: () => props.onEditorModeChange?.(props.editorMode === 'code' ? 'visual' : 'code') }] : []),
    { key: 'import', label: __('Paste blocks'), disabled, action: () => openClipboard('import') },
    ...definitions.map((definition) => ({ key: definition.key, label: __('Insert {label}').replace('{label}', definition.label), disabled: disabled || tree.blocks.length >= BLOCK_TREE_LIMITS.blocks, action: () => insertDefinition(definition, selectedId ? { referenceId: selectedId, position: 'after' } : { position: 'inside' }) })),
  ];
  const toolbar = props.distractionFree ? null : <BlockToolbar apply={applyCanonical} onInsert={openInserter} />;
  const context = { props: { ...props, onSavePattern: props.onSavePattern ? (ids: readonly string[]) => { setInserterTab('patterns'); selectPanel('inserter'); props.onSavePattern?.(ids); } : undefined }, policy, moveHint, selectedIds, select, selectPage, commitText, reportEditValidity, openInserter, copyBlocks: (ids: readonly string[]) => openClipboard('export', ids), cutBlocks, clipboardPending, toolbar, begin, update, finish, cancel: () => reset(__('Move cancelled.')), moving, target, children };
  return <FieldTranslationProvider translate={__}><BuilderContext.Provider value={context}>
    <div ref={builder} className="platform-page-builder" data-builder-distraction-free={props.distractionFree || undefined} data-builder-dragging={moving || undefined} data-builder-spotlight={props.spotlight || undefined} data-builder-top-toolbar={props.topToolbar || undefined}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopPropagation(); props.onDistractionFreeChange?.(false); setCommandQuery(''); setCommandsOpen(true); return; }
        if (event.defaultPrevented || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]') || !canvas.current?.contains(event.target as Node)) return;
        if (event.key === 'Escape' && !props.distractionFree && selectedRoots().length) { event.preventDefault(); event.stopPropagation(); selectPage(); canvas.current?.focus(); return; }
        if (event.altKey && !event.ctrlKey && !event.metaKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); moveSelection(event.key === 'ArrowUp' ? -1 : 1); return; }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); event.stopPropagation(); const block = tree.blocks.find(({ client_id }) => client_id === selectedId); const ids = (children.get(block?.parent_client_id ?? null) ?? []).map(({ client_id }) => client_id); setSelectedIds(ids); if (ids.length) props.onSelect(ids.at(-1)); return; }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') { event.preventDefault(); event.stopPropagation(); duplicateSelection(); return; }
        if (['Delete', 'Backspace'].includes(event.key) && !(event.target as HTMLElement).closest('button, a') && selectedRoots().length) { event.preventDefault(); event.stopPropagation(); applyCanonical({ type: 'remove', client_ids: selectedRoots() }); }
      }}
      onCopy={(event) => { if (event.defaultPrevented || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]') || !canvas.current?.contains(event.target as Node) || !selectedRoots().length) return; try { event.clipboardData.setData('text/plain', exportPageBuilderClipboard(tree, selectedRoots())); event.preventDefault(); setNotice(__('Blocks copied.')); } catch { props.onError(); } }}
      onCut={(event) => { if (event.defaultPrevented || disabled || clipboardOperation.current || invalidEditors.current.size || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]') || !canvas.current?.contains(event.target as Node) || !canRemovePageBuilderBlocks(tree, selectedRoots())) return; try { event.clipboardData.setData('text/plain', exportPageBuilderClipboard(tree, selectedRoots())); event.preventDefault(); if (applyCanonical({ type: 'remove', client_ids: selectedRoots() })) setNotice(__('Blocks cut.')); } catch { props.onError(); } }}
      onPaste={(event) => { if (event.defaultPrevented || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]') || !canvas.current?.contains(event.target as Node)) return; event.preventDefault(); importClipboard(event.clipboardData.getData('text/plain')); }}
      onBlurCapture={(event) => { if (drag.current && !event.currentTarget.contains(event.relatedTarget)) reset(__('Move cancelled.')); }} onClickCapture={(event) => { if (suppressClick.current) { suppressClick.current = false; event.preventDefault(); event.stopPropagation(); } }}>
      <span id={moveHint} className="sr-only">{__('Drag to move. Use Placement and Move to placement for keyboard movement.')}</span>
      <p role="status" aria-live="polite" className="platform-page-builder-notice">{notice}</p>
      {!props.distractionFree && props.editorMode !== 'code' && <div className="platform-page-builder-panels" aria-label={__('Block editor panels')}>
        <Button type="button" size="sm" variant="ghost" className="platform-page-builder-panel-button" aria-label={__('Commands')} title={__('Commands')} onClick={() => { setCommandQuery(''); setCommandsOpen(true); }} aria-keyshortcuts="Control+k Meta+k"><PanelIcon name="command" /><span className="platform-page-builder-panel-label">{__('Commands')}</span></Button>
        <Button type="button" size="sm" className="platform-page-builder-panel-button platform-page-builder-list-view-toggle" variant={listViewOpen ? 'secondary' : 'ghost'} aria-label={__('List view')} title={__('List view')} aria-pressed={listViewOpen} onClick={toggleListView}><PanelIcon name="list" /><span className="platform-page-builder-panel-label">{__('List view')}</span></Button>
        {(['inserter', 'canvas', 'inspector'] as const).map((item) => <Button key={item} type="button" size="sm" className="platform-page-builder-panel-button" aria-label={item === 'inserter' ? __('Add blocks') : item === 'inspector' ? __('Settings') : __('Canvas')} title={item === 'inserter' ? __('Add blocks') : item === 'inspector' ? __('Settings') : __('Canvas')} variant={panel === item ? 'secondary' : 'ghost'} aria-pressed={panel === item} onClick={() => item === 'inserter' ? panel === 'inserter' ? selectPanel('canvas') : openInserter() : selectPanel(item)}><PanelIcon name={item === 'inserter' ? 'add' : item === 'inspector' ? 'settings' : 'canvas'} /><span className={item === 'inserter' ? undefined : 'platform-page-builder-panel-label'}>{item === 'inserter' ? __('Add blocks') : item === 'inspector' ? __('Settings') : __('Canvas')}</span></Button>)}
      </div>}
      <Dialog open={commandsOpen} onOpenChange={setCommandsOpen}><DialogContent onCloseAutoFocus={(event) => { if (focus.current) event.preventDefault(); }}>
        <DialogHeader><DialogTitle>{__('Commands')}</DialogTitle><DialogDescription>{__('Search editor actions or insert a block.')}</DialogDescription></DialogHeader>
        <DialogBody className="space-y-3">
          <input className="platform-page-builder-inline-editor" type="search" value={commandQuery} maxLength={160} aria-label={__('Search commands')} onChange={(event) => setCommandQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); commandResults.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(); } }} />
          <div ref={commandResults} className="platform-page-builder-command-results" onKeyDown={(event) => { if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return; const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')); const index = buttons.indexOf(document.activeElement as HTMLButtonElement); const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length; buttons[next]?.focus(); event.preventDefault(); }}>{commands.filter((command) => command.label.toLocaleLowerCase().includes(commandQuery.trim().toLocaleLowerCase())).map((command) => <Button key={command.key} type="button" variant="ghost" disabled={command.disabled || props.editorMode === 'code' && !['export', 'export-all', 'code'].includes(command.key)} onClick={() => { setCommandsOpen(false); command.action(); }}>{command.label}</Button>)}{!commands.some((command) => command.label.toLocaleLowerCase().includes(commandQuery.trim().toLocaleLowerCase())) && <p role="status">{__('No commands match your search.')}</p>}</div>
        </DialogBody>
        <DialogFooter><Button type="button" variant="outline" onClick={() => setCommandsOpen(false)}>{__('Cancel')}</Button></DialogFooter>
      </DialogContent></Dialog>
      <Dialog open={clipboardMode !== undefined} onOpenChange={(open) => { if (!open) { setClipboardMode(undefined); setClipboardText(''); } }}>
        <DialogContent onCloseAutoFocus={(event) => { if (focus.current) event.preventDefault(); }}>
          <DialogHeader><DialogTitle>{__(clipboardMode === 'export' ? 'Copy blocks' : 'Paste blocks')}</DialogTitle><DialogDescription>{__('Use block JSON from this editor. Pasted HTML and scripts are not accepted.')}</DialogDescription></DialogHeader>
          <DialogBody className="space-y-3">
            <textarea className="platform-page-builder-inline-editor platform-page-builder-code-input" spellCheck={false} rows={8} value={clipboardText} maxLength={PAGE_BUILDER_CLIPBOARD_LIMITS.bytes} readOnly={clipboardMode === 'export'} aria-label={__('Block JSON')} onFocus={(event) => { if (clipboardMode === 'export') event.currentTarget.select(); }} onChange={(event) => { setClipboardText(event.currentTarget.value); setNotice(''); }} />
            {clipboardMode === 'import' && notice && <p role="alert">{notice}</p>}
            {clipboardMode === 'export' && <p>{__('Select and copy the block JSON.')}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setClipboardMode(undefined); setClipboardText(''); }}>{__('Cancel')}</Button>
            {clipboardMode === 'import' && <Button type="button" disabled={disabled || !clipboardText} onClick={() => importClipboard(clipboardText)}>{__('Insert blocks')}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {props.editorMode === 'code' ? <DocumentCodeEditor props={props} reportValidity={(valid) => reportEditValidity('document_code', valid)} /> : <div className="platform-page-builder-workspace" data-list-open={!props.distractionFree && listViewOpen || undefined}>
      {listViewOpen && <ListView mode={props.listViewMode ?? internalListViewMode} onModeChange={(mode) => { if (props.listViewMode === undefined) setInternalListViewMode(mode); props.onListViewModeChange?.(mode); }} apply={applyCanonical} />}
      <div className="platform-page-builder-layout" data-active-panel={props.distractionFree ? 'canvas' : panel}>
        <aside data-builder-panel="inserter" aria-label={__('Block inserter')}><h3>{__('Add a block')}</h3>
          <label className="platform-page-builder-search"><span>{__('Search blocks and patterns')}</span><input ref={inserterSearch} type="search" value={query} maxLength={160} onChange={(event) => setQuery(event.currentTarget.value)} aria-label={__('Search blocks and patterns')} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); selectPanel('canvas'); canvas.current?.focus(); } }} /></label>
          <div className="platform-page-builder-inserter-tabs" aria-label={__('Inserter sections')}>{(['blocks', 'patterns', 'media'] as const).filter((tab) => tab === 'blocks' || tab === 'patterns' && props.renderPatterns || tab === 'media' && props.renderMedia).map((tab) => <Button key={tab} type="button" size="sm" variant={inserterTab === tab ? 'secondary' : 'ghost'} aria-pressed={inserterTab === tab} onClick={() => setInserterTab(tab)}>{tab === 'blocks' ? __('Blocks') : tab === 'patterns' ? __('Patterns') : __('Media')}</Button>)}</div>
          {inserterTab === 'blocks' && <><label className="platform-page-builder-search"><span>{__('Category')}</span><select aria-label={__('Category')} value={category} onChange={(event) => setCategory(event.currentTarget.value)}><option value="">{__('All categories')}</option>{[...new Set(definitions.map((definition) => definition.category))].sort().map((value) => <option key={value} value={value}>{value}</option>)}</select></label><div className="platform-page-builder-insert-buttons">{matchingDefinitions.map((definition) => <Button key={definition.key} type="button" size="sm" variant="outline" disabled={disabled || tree.blocks.length >= BLOCK_TREE_LIMITS.blocks} onClick={() => insertDefinition(definition)}>{definition.label}</Button>)}</div>{matchingDefinitions.length === 0 && <p role="status">{__('No blocks match your search.')}</p>}</>}
          {inserterTab === 'patterns' && props.renderPatterns?.(query, insertion)}
          {inserterTab === 'media' && props.renderMedia?.(insertion)}
        </aside>
        <div ref={canvas} data-builder-panel="canvas" className="platform-page-builder-canvas" role="group" aria-label={__('Page block canvas')} tabIndex={0} onKeyDown={(event) => {
          if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey && !(event.target as HTMLElement).closest('input, textarea, select, button, a, [contenteditable]')) { event.preventDefault(); openInserter(selectedId ? { referenceId: selectedId, position: 'after' } : { position: 'inside' }); return; }
          if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowUp', 'ArrowDown'].includes(event.key) || (event.target as HTMLElement).closest('input, textarea, select, button, a, [contenteditable]')) return;
          const ids: string[] = []; const visit = (parent: string | null) => { for (const block of children.get(parent) ?? []) { ids.push(block.client_id); visit(block.client_id); } }; visit(null);
          const id = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(selectedId ?? '') + (event.key === 'ArrowUp' ? -1 : 1)))];
          if (id) { event.preventDefault(); select(id, event.shiftKey); requestFocus(id); }
        }}>{!props.distractionFree && <CanvasBreadcrumbs />}{props.topToolbar && toolbar}<div className="platform-page-builder-content" data-builder-viewport={props.context.viewport}>{(children.get(null) ?? []).map((block) => <CanvasNode key={block.client_id} block={block} />)}{!props.distractionFree && <Button type="button" variant="outline" className="platform-page-builder-appender" disabled={disabled || tree.blocks.length >= BLOCK_TREE_LIMITS.blocks} onClick={() => openInserter()}>{__('Add a block')}</Button>}<DropTarget parentId={null} /></div></div>
        <aside data-builder-panel="inspector" aria-label={__('Editor settings')}>
          {props.pageSettings && <div className="platform-page-builder-inserter-tabs" aria-label={__('Settings sections')}>{(['page', 'block'] as const).map((mode) => <Button key={mode} type="button" size="sm" variant={(props.settingsMode ?? 'block') === mode ? 'secondary' : 'ghost'} aria-pressed={(props.settingsMode ?? 'block') === mode} onClick={() => { if (invalidEditors.current.size && mode !== (props.settingsMode ?? 'block')) { props.onError(); return; } props.onSettingsModeChange?.(mode); }}>{mode === 'page' ? __('Page') : __('Block')}</Button>)}</div>}
          {props.pageSettings && props.settingsMode === 'page' ? props.pageSettings : <><h3>{__('Block settings')}</h3><CanonicalInspector key={selectedId} /></>}
        </aside>
      </div>
      </div>}
    </div>
  </BuilderContext.Provider></FieldTranslationProvider>;
}

function DocumentCodeEditor({ props, reportValidity }: { props: PageBuilderProps; reportValidity: (valid: boolean) => void }) {
  const __ = props.translate;
  const [baseline] = useState(props.tree);
  const [source, setSource] = useState(() => { try { return exportPageBuilderDocument(props.tree); } catch { return ''; } });
  const [error, setError] = useState('');
  const reporter = useRef(reportValidity); reporter.current = reportValidity;
  const original = useRef(source);
  const dirty = source !== original.current;
  useEffect(() => { reporter.current(!dirty); }, [dirty]);
  useEffect(() => () => reporter.current(true), []);
  const unavailable = props.tree.blocks.some((block) => !props.definitions.some(({ key }) => key === block.block_type));
  const readOnly = props.disabled || unavailable || !original.current;
  const close = () => { reporter.current(true); props.onEditorModeChange?.('visual'); };
  return <section className="platform-page-builder-code" aria-label={__('Code editor')}>
    <p>{__('Edit block JSON. Apply changes before saving the page.')}</p>
    {props.tree.blocks.some((block) => block.metadata.lock?.move || block.metadata.lock?.remove) && <p>{__('Apply unlocked settings before moving or removing protected blocks.')}</p>}
    {!original.current && <p role="status">{__('Document is too large for code editing. Use the visual editor.')}</p>}
    <textarea className="platform-page-builder-inline-editor platform-page-builder-code-input" spellCheck={false} autoFocus rows={16} value={source} maxLength={PAGE_BUILDER_CLIPBOARD_LIMITS.bytes} readOnly={readOnly} aria-label={__('Document JSON')} onChange={(event) => { setSource(event.currentTarget.value); reporter.current(event.currentTarget.value === original.current); setError(''); }} />
    {error && <p role="alert">{error}</p>}
    {unavailable && <p role="status">{__('Some blocks are unavailable. Their content is preserved.')}</p>}
    <div className="platform-page-builder-toolbar-actions">
      <Button type="button" disabled={readOnly || !dirty} onClick={() => {
        if (readOnly) return;
        if (props.tree !== baseline) { setError(__('The page changed while code was open. Cancel and reopen Code editor.')); return; }
        try {
          const next = replacePageBuilderDocument(baseline, source);
          if (next.blocks.some((block) => !props.definitions.some(({ key }) => key === block.block_type))) throw new Error('Unavailable block type');
          if (JSON.stringify(next.blocks) === JSON.stringify(baseline.blocks) || props.onChange(next, undefined, pageBuilderDocumentIntent(baseline, next)) !== false) close();
          else setError(__('The block change is invalid.'));
        } catch { setError(__('Enter valid document JSON. Your content is unchanged.')); }
      }}>{__('Apply changes')}</Button>
      <Button type="button" variant="outline" onClick={close}>{__('Cancel')}</Button>
    </div>
  </section>;
}

function CanvasNode({ block, ancestorHidden = false }: { block: Block; ancestorHidden?: boolean }) {
  const { props, policy, moveHint, selectedIds, select, commitText, reportEditValidity, openInserter, toolbar, begin, update, finish, cancel, moving, children } = useBuilder();
  const { translate: __, selectedId, disabled } = props;
  const definition = props.definitions.find(({ key }) => key === block.block_type);
  const Renderer = definition ? props.registry.renderer(block.block_type) : undefined;
  const hidden = ancestorHidden || !isBlockVisible(block, props.context.values ?? {}, props.context.viewport);
  const label = blockLabel(block, props.definitions);
  const richSession = useId();
  const richMounted = useRef(true);
  const richOwner = useRef({ tree: props.tree, block, disabled, selectedId }); richOwner.current = { tree: props.tree, block, disabled, selectedId };
  useEffect(() => { richMounted.current = true; return () => { richMounted.current = false; }; }, []);
  const richValue = typeof block.content.markdown === 'string' ? block.content.markdown : '';
  const richEditing = !hidden && selectedId === block.client_id && block.block_type === 'core.rich-text' && Boolean(definition && props.renderRichText);
  useEffect(() => { if (!richEditing) reportEditValidity(block.client_id, true); return () => reportEditValidity(block.client_id, true); }, [richEditing, block.client_id]);
  const richEditor = richEditing ? props.renderRichText?.({ value: richValue, disabled: Boolean(disabled), ownerKey: `${props.tree.post_id}:${block.client_id}`, onValidityChange: (valid) => { if (richMounted.current && richOwner.current.selectedId === block.client_id && richOwner.current.block.client_id === block.client_id) reportEditValidity(block.client_id, valid); }, onChange: (value) => {
    const owner = richOwner.current;
    if (!richMounted.current || disabled || owner.disabled || owner.selectedId !== block.client_id || owner.tree.post_id !== props.tree.post_id || owner.block.client_id !== block.client_id || owner.block.block_type !== 'core.rich-text' || owner.block.content.markdown !== block.content.markdown) return;
    try { const next = applyPageBuilderCommand(owner.tree, { type: 'update', client_id: block.client_id, content: { markdown: value } }); props.onChange(next, `rich:${richSession}`); } catch { props.onError(); }
  } }) : undefined;
  const nested = (children.get(block.client_id) ?? []).map((child) => <CanvasNode key={child.client_id} block={child} ancestorHidden={hidden} />);
  const selected = selectedIds.includes(block.client_id) || selectedId === block.client_id;
  const editable = !disabled && !hidden && Boolean(definition && Renderer) && selected && ['core.heading', 'core.text', 'core.button'].includes(block.block_type) && typeof block.content.text === 'string';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(block.content.text ?? ''));
  const [invalidDraft, setInvalidDraft] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const editSession = useRef<{ owner: string; original: Block; accepted: Block; group: string } | undefined>(undefined);
  const validityReporter = useRef(reportEditValidity); validityReporter.current = reportEditValidity;
  useEffect(() => () => validityReporter.current(block.client_id, true), [block.client_id]);
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!editing) setDraft(String(block.content.text ?? '')); }, [block.content.text, editing]);
  useEffect(() => { if (editing) input.current?.focus(); }, [editing]);
  useEffect(() => { const session = editSession.current; if (editing && (!editable || !session || session.owner !== props.tree.post_id || session.accepted.content.text !== block.content.text || session.accepted.block_type !== block.block_type)) { editSession.current = undefined; setInvalidDraft(false); setEditing(false); validityReporter.current(block.client_id, true); } }, [editable, editing, block.content.text, block.block_type, props.tree.post_id, block.client_id]);
  const startEdit = () => { editSession.current = { owner: props.tree.post_id, original: block, accepted: block, group: `inline_${crypto.randomUUID()}` }; setDraft(String(block.content.text)); setInvalidDraft(false); reportEditValidity(block.client_id, true); setEditing(true); };
  const updateDraft = (text: string) => {
    setDraft(text);
    const session = editSession.current;
    if (!session || session.owner !== props.tree.post_id) { setInvalidDraft(true); reportEditValidity(block.client_id, false); return; }
    const accepted = commitText(block.client_id, text, session.accepted, session.group);
    setInvalidDraft(!accepted);
    reportEditValidity(block.client_id, accepted);
    if (accepted) session.accepted = { ...session.accepted, content: { ...session.accepted.content, text } };
  };
  const commit = () => { if (invalidDraft) return; editSession.current = undefined; reportEditValidity(block.client_id, true); setEditing(false); };
  const cancelEdit = () => {
    const session = editSession.current;
    if (session && !commitText(block.client_id, String(session.original.content.text), session.accepted, session.group)) { setInvalidDraft(true); reportEditValidity(block.client_id, false); return; }
    editSession.current = undefined; setDraft(String(session?.original.content.text ?? block.content.text ?? '')); setInvalidDraft(false); reportEditValidity(block.client_id, true); setEditing(false); node.current?.focus();
  };
  const onCanvasClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('[data-builder-block]') !== event.currentTarget) return;
    if ((event.target as HTMLElement).closest('a')) { event.preventDefault(); event.stopPropagation(); select(block.client_id, event.shiftKey); return; }
    if (!(event.target as HTMLElement).closest('button, input, textarea, select, a, [contenteditable], [data-builder-toolbar]')) { event.stopPropagation(); if (editable && !event.shiftKey) startEdit(); else select(block.client_id, event.shiftKey); }
  };
  return <div ref={node} className="platform-page-builder-node" data-builder-block={block.client_id} data-builder-selected={selected || undefined} data-builder-moving={moving === block.client_id || undefined} data-builder-hidden={hidden || undefined} role="group" tabIndex={selected ? 0 : -1} aria-label={label} style={block.metadata.style ? blockPresentationStyle(block.metadata.style, props.context.viewport) : undefined} onFocus={(event) => { if (event.target === event.currentTarget && !selectedIds.includes(block.client_id)) select(block.client_id); }} onKeyDown={(event) => { if (editable && event.target === event.currentTarget && ['Enter', 'F2'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); startEdit(); } }} onClick={onCanvasClick} onDoubleClick={(event) => { if (editable && (event.target as HTMLElement).closest('[data-builder-block]') === event.currentTarget && !(event.target as HTMLElement).closest('button, input, textarea, select, [contenteditable], [data-builder-toolbar]')) { event.preventDefault(); event.stopPropagation(); startEdit(); } }}>
    {!props.topToolbar && selectedId === block.client_id && toolbar}
    <button type="button" className="platform-page-builder-drag-handle" data-builder-drag-handle={block.client_id} disabled={disabled || !policy.canMove(selectedIds.includes(block.client_id) ? selectedIds : [block.client_id])} aria-label={__('Move {label}').replace('{label}', label)} aria-describedby={moveHint} onFocus={() => { if (!selectedIds.includes(block.client_id)) select(block.client_id); }} onPointerDown={(event) => begin(block.client_id, event)} onPointerMove={update} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}><span aria-hidden="true">⠿</span><span>{label}</span></button>
    {hidden ? <><p className="platform-page-builder-hidden-placeholder">{__('Hidden on this device')} · {label}</p>{nested}</> : richEditor ? <>{richEditor}{nested}</> : editing ? <><textarea ref={input} className="platform-page-builder-inline-editor" value={draft} maxLength={BLOCK_TREE_LIMITS.contentBytes + 1} aria-invalid={invalidDraft || undefined} rows={block.block_type === 'core.text' ? Math.min(6, Math.max(2, draft.split('\n').length)) : 1} aria-label={__('Edit {label}').replace('{label}', label)} onChange={(event) => updateDraft(event.currentTarget.value)} onBlur={commit} onKeyDown={(event) => {
      if (event.key === '/' && block.block_type === 'core.text' && draft === '' && block.content.text === '' && !nested.length && !event.nativeEvent.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); event.stopPropagation(); cancelEdit(); openInserter({ referenceId: block.client_id, position: 'after', replaceEmpty: true }); return; }
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && (block.block_type !== 'core.text' && !event.shiftKey || event.ctrlKey || event.metaKey)) { event.preventDefault(); event.stopPropagation(); if (!invalidDraft) { commit(); node.current?.focus(); } }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelEdit(); }
    }} />{invalidDraft && <p role="alert">{__('The block change is invalid.')}</p>}{nested}</> : Renderer ? <Renderer block={block} context={{ ...props.context, tree: props.tree }} children={nested} /> : <><p role="status">{__('This block is unavailable. Its content is preserved.')}</p>{nested}</>}
    {definition && <DropTarget parentId={block.client_id} />}
  </div>;
}

function ListView({ mode, onModeChange, apply }: { mode: 'list' | 'outline'; onModeChange: (mode: 'list' | 'outline') => void; apply: (command: Parameters<typeof applyPageBuilderCommand>[1], selection?: readonly string[]) => boolean }) {
  const { props, policy, children, selectedIds, select, moveHint, begin, update, finish, cancel, openInserter } = useBuilder();
  const __ = props.translate;
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const statistics = useMemo(() => pageBuilderDocumentStatistics(props.tree, { availableBlockTypes: new Set(props.definitions.map(({ key }) => key)), locale: props.locale }), [props.tree, props.definitions, props.locale]);
  useEffect(() => { setCollapsed((current) => new Set([...current].filter((id) => props.tree.blocks.some(({ client_id }) => client_id === id)))); }, [props.tree]);
  useEffect(() => { setCollapsed((current) => { const next = new Set(current); for (const id of selectedIds) { let parent = props.tree.blocks.find((block) => block.client_id === id)?.parent_client_id; while (parent) { next.delete(parent); parent = props.tree.blocks.find((block) => block.client_id === parent)?.parent_client_id; } } return next; }); }, [props.tree, selectedIds]);
  const render = (parent: string | null, depth = 0, ancestorHidden = false): ReactNode => <div role="group" aria-label={parent ? __('Nested blocks') : __('Top-level blocks')}>
    {(children.get(parent) ?? []).map((block) => {
      const hasChildren = (children.get(block.client_id)?.length ?? 0) > 0;
      const isCollapsed = collapsed.has(block.client_id);
      const hidden = ancestorHidden || !isBlockVisible(block, props.context.values ?? {}, props.context.viewport);
      const text = typeof block.content.text === 'string' ? block.content.text.trim().slice(0, 80) : '';
      const rowLabel = mode === 'outline' ? block.metadata.name ?? (text || __('Heading')) : `${blockLabel(block, props.definitions)}${text ? ` · ${text}` : ''}`;
      if (mode === 'outline' && block.block_type !== 'core.heading') return <div key={block.client_id} className="contents">{render(block.client_id, depth, hidden)}</div>;
      return <div key={block.client_id} className="platform-page-builder-list-item" style={{ paddingInlineStart: mode === 'list' && depth > 0 && depth <= 6 ? 'calc(var(--site-component-gap) / 2)' : 0 }}>
        <div className="platform-page-builder-list-row" data-builder-list-block={block.client_id}>
          <Button type="button" size="sm" variant={selectedIds.includes(block.client_id) ? 'secondary' : 'ghost'} style={mode === 'outline' ? { paddingInlineStart: `calc(var(--site-component-gap) * ${typeof block.content.level === 'number' && block.content.level >= 1 && block.content.level <= 6 ? (block.content.level - 1) / 2 : 0})` } : undefined} aria-current={selectedIds.includes(block.client_id) ? 'true' : undefined} onClick={(event) => { select(block.client_id, event.shiftKey); }} onKeyDown={(event) => {
            if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
              event.preventDefault(); event.stopPropagation();
              const siblings = children.get(block.parent_client_id) ?? []; const ids = selectedIds.includes(block.client_id) ? selectedIds : [block.client_id];
              if (!canMovePageBuilderBlocks(props.tree, ids)) return;
              if (ids.some((id) => !siblings.some(({ client_id }) => client_id === id))) return;
              const indexes = siblings.flatMap((candidate, index) => ids.includes(candidate.client_id) ? [index] : []);
              const first = indexes[0]!; const last = indexes.at(-1)!; const direction = event.key === 'ArrowUp' ? -1 : 1;
              if (direction < 0 && first > 0 || direction > 0 && last < siblings.length - 1) apply({ type: 'move', client_ids: ids, parent_client_id: block.parent_client_id, index: direction < 0 ? first - 1 : last + 2 - ids.length });
              return;
            }
            if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
            const rows = Array.from(event.currentTarget.closest('aside')!.querySelectorAll<HTMLButtonElement>('[data-builder-list-block] > button:first-child'));
            const at = rows.indexOf(event.currentTarget); const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowUp' ? -1 : 1)));
            const row = rows[next]; if (row) { event.preventDefault(); const id = row.parentElement?.dataset.builderListBlock; if (id) select(id, event.shiftKey); row.focus(); }
          }}>{rowLabel}</Button>
          {(block.metadata.lock?.move || block.metadata.lock?.remove) && <span className="platform-page-builder-list-status" aria-label={__('Block locks')} title={__('Block locks')}>▣</span>}
          {hidden && <span className="platform-page-builder-list-status" aria-label={__('Hidden on this device')} title={__('Hidden on this device')}>◌</span>}
          {selectedIds.includes(block.client_id) && mode === 'list' && <button type="button" className="platform-page-builder-list-toggle platform-page-builder-list-drag" disabled={props.disabled || !policy.canMove(selectedIds.includes(block.client_id) ? selectedIds : [block.client_id])} aria-label={__('Move {label}').replace('{label}', rowLabel)} aria-describedby={moveHint} onPointerDown={(event) => begin(block.client_id, event)} onPointerMove={update} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}>⠿</button>}
          {hasChildren && mode === 'list' && <Button type="button" size="sm" variant="ghost" className="platform-page-builder-list-toggle" aria-label={isCollapsed ? __('Expand block') : __('Collapse block')} aria-expanded={!isCollapsed} onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(block.client_id)) next.delete(block.client_id); else next.add(block.client_id); return next; })}>{isCollapsed ? '▸' : '▾'}</Button>}
          <BlockToolbar apply={apply} onInsert={openInserter} clientIds={selectedIds.includes(block.client_id) ? selectedIds : [block.client_id]} rowId={block.client_id} />
        </div>
        {(mode === 'outline' || !isCollapsed) && render(block.client_id, depth + 1, hidden)}
      </div>;
    })}
  </div>;
  return <aside className="platform-page-builder-list-view" data-builder-panel="list-view" aria-label={__(mode === 'outline' ? 'Heading outline' : 'List view')}><div className="platform-page-builder-inserter-tabs" aria-label={__('Document overview')}>{(['list', 'outline'] as const).map((item) => <Button key={item} type="button" size="sm" variant={mode === item ? 'secondary' : 'ghost'} aria-pressed={mode === item} onClick={() => onModeChange(item)}>{item === 'list' ? __('List view') : __('Outline')}</Button>)}</div><div className="platform-page-builder-list-heading"><h3>{__(mode === 'outline' ? 'Heading outline' : 'List view')}</h3><span>{__('{count} blocks').replace('{count}', String(props.tree.blocks.length))}</span></div>
    {mode === 'outline' && <dl className="platform-page-builder-statistics" aria-label={__('Document statistics')}>
      <dt>{__('Characters')}</dt><dd>{statistics.characters.toLocaleString(props.locale)}</dd>
      <dt>{__('Words')}</dt><dd>{statistics.words.toLocaleString(props.locale)}</dd>
      <dt>{__('Paragraphs')}</dt><dd>{statistics.paragraphs.toLocaleString(props.locale)}</dd>
      <dt>{__('Estimated reading time')}</dt><dd>{__('{count} min').replace('{count}', statistics.readingMinutes.toLocaleString(props.locale))}</dd>
    </dl>}
    {render(null)}{mode === 'outline' && !props.tree.blocks.some(({ block_type }) => block_type === 'core.heading') && <p>{__('Add headings to create a document outline.')}</p>}</aside>;
}

function CanvasBreadcrumbs() {
  const { props, selectedIds, select, selectPage } = useBuilder();
  const __ = props.translate;
  const selected = selectedIds.at(-1) ?? props.selectedId;
  if (!selected) return <nav className="platform-page-builder-breadcrumbs" aria-label={__('Block breadcrumbs')}><span>{__('Page')}</span></nav>;
  const blocks = new Map<string, Block>(props.tree.blocks.map((block): [string, Block] => [block.client_id, block]));
  const path: Block[] = [];
  let current = blocks.get(selected);
  while (current) { path.unshift(current); current = current.parent_client_id ? blocks.get(current.parent_client_id) : undefined; }
  return <nav className="platform-page-builder-breadcrumbs" aria-label={__('Block breadcrumbs')}><Button type="button" size="sm" variant="ghost" onClick={selectPage}>{__('Page')}</Button>{path.map((block) => <span key={block.client_id} className="platform-page-builder-breadcrumb"><span aria-hidden="true">/</span><Button type="button" size="sm" variant={block.client_id === selected ? 'secondary' : 'ghost'} aria-current={block.client_id === selected ? 'page' : undefined} onClick={() => select(block.client_id)}>{blockLabel(block, props.definitions)}</Button></span>)}</nav>;
}

function BlockToolbar({ apply, onInsert, clientIds, rowId }: { apply: (command: Parameters<typeof applyPageBuilderCommand>[1], selection?: readonly string[]) => boolean; onInsert: (placement: PageBuilderInsertion) => void; clientIds?: readonly string[]; rowId?: string }) {
  const { props, policy, children, selectedIds, copyBlocks, cutBlocks, clipboardPending } = useBuilder();
  const __ = props.translate;
  const selectionIds = clientIds ?? selectedIds;
  const blocks = props.tree.blocks.filter((block) => selectionIds.includes(block.client_id));
  const selected = blocks.find((block) => block.client_id === (rowId ?? props.selectedId)) ?? blocks.at(-1);
  const definitions = props.definitions;
  const [transformType, setTransformType] = useState(selected?.block_type ?? '');
  const [menuOpen, setMenuOpen] = useState(false);
  const [placement, setPlacement] = useState<{ tree: BlockTree; ids: readonly string[] }>();
  const placementSession = useRef<typeof placement>(undefined);
  const [placementParent, setPlacementParent] = useState<string>('');
  const [placementIndex, setPlacementIndex] = useState(0);
  const menuBaseline = useRef(props.tree);
  const actionAccepted = useRef(false);
  const optionsTrigger = useRef<HTMLButtonElement>(null);
  const placementAccepted = useRef(false);
  const [styleClipboard, setStyleClipboard] = useState<{ mode: 'copy' | 'paste'; tree: BlockTree; ids: readonly string[] }>();
  const styleSession = useRef<typeof styleClipboard>(undefined);
  const [styleText, setStyleText] = useState('');
  const [stylePending, setStylePending] = useState(false);
  const [styleNotice, setStyleNotice] = useState('');
  const styleOperation = useRef(0);
  const styleAccepted = useRef(false);
  const [metadataEdit, setMetadataEdit] = useState<{ mode: 'rename' | 'lock' | 'visibility'; tree: BlockTree; ids: readonly string[] }>();
  const metadataSession = useRef<typeof metadataEdit>(undefined);
  const [name, setName] = useState('');
  const [locks, setLocks] = useState({ move: false, remove: false });
  const [visibility, setVisibility] = useState({ mobile: true, tablet: true, desktop: true });
  const metadataAccepted = useRef(false);
  const current = useRef({ props, selectionIds }); current.current = { props, selectionIds };
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => setTransformType(selected?.block_type ?? ''), [selected?.block_type, selected?.client_id]);
  useEffect(() => { setMenuOpen(false); }, [props.tree, props.selectedId]);
  if (!selected) return null;
  const sameParent = blocks.every((block) => block.parent_client_id === selected.parent_client_id);
  const siblings = children.get(selected.parent_client_id) ?? [];
  const indexes = blocks.filter((block) => sameParent).map((block) => siblings.findIndex((candidate) => candidate.client_id === block.client_id)).sort((a, b) => a - b);
  const canMove = policy.canMove(selectionIds);
  const canRemove = policy.canRemove(selectionIds);
  const canMoveUp = canMove && sameParent && indexes.length > 0 && indexes[0]! > 0;
  const canMoveDown = canMove && sameParent && indexes.length > 0 && indexes[indexes.length - 1]! < siblings.length - 1;
  const canGroup = canMove && blocks.length > 1 && sameParent && definitions.some(({ key }) => key === 'core.container' || key === 'core.section');
  const childBlocks = children.get(selected.client_id) ?? [];
  const canUngroup = policy.canUngroup(selected.client_id) && blocks.length === 1 && childBlocks.length > 0 && definitions.some(({ key }) => key === selected.block_type) && ['core.container', 'core.section', 'core.columns'].includes(selected.block_type);
  const ids = (selection: readonly Block[]) => {
    const result = new Set(selection.map(({ client_id }) => client_id));
    let changed = true;
    while (changed) { changed = false; for (const block of props.tree.blocks) if (block.parent_client_id && result.has(block.parent_client_id) && !result.has(block.client_id)) { result.add(block.client_id); changed = true; } }
    return result;
  };
  const newId = () => `block_${crypto.randomUUID().replaceAll('-', '')}`;
  const duplicate = () => {
    const subtree = ids(blocks); const map: Record<string, string> = {}; for (const id of subtree) map[id] = newId();
    return apply({ type: 'duplicate', client_ids: blocks.map(({ client_id }) => client_id), client_id_map: map }, blocks.map(({ client_id }) => map[client_id]!));
  };
  const remove = () => apply({ type: 'remove', client_ids: blocks.map(({ client_id }) => client_id) });
  const move = (direction: -1 | 1) => {
    if (!sameParent || indexes.length === 0) return;
    const index = direction < 0 ? indexes[0]! - 1 : indexes[indexes.length - 1]! + 2 - indexes.length;
    apply({ type: 'move', client_ids: blocks.map(({ client_id }) => client_id), parent_client_id: selected.parent_client_id, index }, blocks.map(({ client_id }) => client_id));
  };
  const group = () => {
    const definition = definitions.find(({ key }) => key === 'core.container') ?? definitions.find(({ key }) => key === 'core.section');
    if (!definition || !canGroup) return;
    const groupBlock: Block = { client_id: newId(), block_type: definition.key, parent_client_id: selected.parent_client_id, sort_order: indexes[0] ?? 0, content: props.defaults(definition), metadata: {} };
    return apply({ type: 'group', client_ids: blocks.map(({ client_id }) => client_id), group: groupBlock, index: indexes[0] }, [groupBlock.client_id]);
  };
  const ungroup = () => { if (canUngroup) return apply({ type: 'ungroup', client_id: selected.client_id }, childBlocks.map(({ client_id }) => client_id)); return false; };
  const run = (action: () => void | boolean) => { if (actionAccepted.current || !mounted.current || props.disabled || current.current.props.disabled || current.current.props.tree !== props.tree || selectionIds.length !== current.current.selectionIds.length || selectionIds.some((id) => !current.current.selectionIds.includes(id)) || menuBaseline.current !== props.tree) return; setMenuOpen(false); actionAccepted.current = action() !== false; };
  const closePlacement = () => { placementSession.current = undefined; setPlacement(undefined); };
  const openPlacement = () => { placementAccepted.current = false; const session = { tree: props.tree, ids: blocks.map(({ client_id }) => client_id) }; placementSession.current = session; setPlacement(session); setPlacementParent(selected.parent_client_id ?? ''); setPlacementIndex(indexes[0] ?? 0); };
  const excluded = ids(blocks);
  const destination = children.get(placementParent || null) ?? [];
  const remaining = destination.filter(({ client_id }) => !placement?.ids.includes(client_id));
  const placementStale = !placement || placement.tree !== props.tree || placement.ids.some((id) => !selectionIds.includes(id));
  let placementInvalid = false;
  if (placement && !placementStale) { try { applyPageBuilderCommand(props.tree, { type: 'move', client_ids: placement.ids, parent_client_id: placementParent || null, index: Math.min(placementIndex, remaining.length) }); } catch { placementInvalid = true; } }
  const available = definitions.some(({ key }) => key === selected.block_type);
  const closeMetadata = () => { metadataSession.current = undefined; setMetadataEdit(undefined); };
  const openMetadata = (mode: 'rename' | 'lock' | 'visibility') => { metadataAccepted.current = false; const session = { mode, tree: props.tree, ids: selectionIds.slice() }; metadataSession.current = session; setMetadataEdit(session); setName(selected.metadata.name ?? ''); setLocks(selected.metadata.lock ?? { move: false, remove: false }); setVisibility(selected.metadata.visibility ?? { mobile: true, tablet: true, desktop: true }); };
  const metadataStale = !metadataEdit || metadataEdit.tree !== props.tree || metadataEdit.ids.length !== selectionIds.length || metadataEdit.ids.some((id) => !selectionIds.includes(id));
  const trimmedName = name.trim();
  let nameInvalid = false;
  try { parseBlockMetadata(trimmedName ? { name: trimmedName } : {}); } catch { nameInvalid = true; }
  const commitMetadata = () => {
    if (!metadataEdit || metadataSession.current !== metadataEdit || metadataStale || metadataAccepted.current || !mounted.current || current.current.props.disabled || current.current.props.tree !== metadataEdit.tree || metadataEdit.ids.some((id) => !current.current.selectionIds.includes(id)) || metadataEdit.mode === 'rename' && nameInvalid) return;
    const command: Parameters<typeof applyPageBuilderCommand>[1] = metadataEdit.mode === 'rename' ? { type: 'rename', client_id: metadataEdit.ids[0]!, name: trimmedName || null }
      : metadataEdit.mode === 'lock' ? { type: 'lock', client_ids: metadataEdit.ids, lock: locks }
      : { type: 'visibility', client_ids: metadataEdit.ids, visibility };
    try { if (applyPageBuilderCommand(metadataEdit.tree, command) === metadataEdit.tree) { closeMetadata(); return; } } catch { props.onError(); return; }
    metadataAccepted.current = true;
    if (apply(command, metadataEdit.ids)) closeMetadata(); else metadataAccepted.current = false;
  };
  const closeStyleClipboard = () => { styleOperation.current += 1; styleSession.current = undefined; setStyleClipboard(undefined); setStylePending(false); };
  const styleStale = !styleClipboard || styleClipboard.tree !== props.tree || styleClipboard.ids.length !== selectionIds.length || styleClipboard.ids.some((id) => !selectionIds.includes(id));
  let clipboardStyle: BlockStyle | undefined;
  if (styleClipboard?.mode === 'paste' && !styleStale) { try { clipboardStyle = parsePageBuilderStyleClipboard(styleText); for (const block of blocks) { const definition = definitions.find(({ key }) => key === block.block_type); if (!definition) throw new Error('Unavailable'); validateBlockStyleSupports(clipboardStyle, definition.supports); } } catch { clipboardStyle = undefined; } }
  const readStyles = async (session: NonNullable<typeof styleClipboard>) => {
    if (!navigator.clipboard?.readText || stylePending) return;
    const operation = ++styleOperation.current; setStylePending(true); setStyleNotice('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const source = await Promise.race([navigator.clipboard.readText(), new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Clipboard timeout')), 5000); })]);
      if (!mounted.current || operation !== styleOperation.current || styleSession.current !== session || current.current.props.tree !== session.tree || current.current.props.disabled || session.ids.length !== current.current.selectionIds.length || session.ids.some((id) => !current.current.selectionIds.includes(id))) return;
      if (source.length > BLOCK_STYLE_LIMITS.clipboardBytes || new TextEncoder().encode(source).byteLength > BLOCK_STYLE_LIMITS.clipboardBytes) throw new Error('Clipboard bound');
      setStyleText(source);
    } catch { if (mounted.current && operation === styleOperation.current && styleSession.current === session) setStyleNotice(__('Clipboard access failed. Paste the style JSON below.')); }
    finally { if (timer) clearTimeout(timer); if (mounted.current && operation === styleOperation.current) setStylePending(false); }
  };
  const openStyleClipboard = (mode: 'copy' | 'paste') => {
    const session = { mode, tree: props.tree, ids: selectionIds.slice() }; styleSession.current = session; styleAccepted.current = false;
    setStyleClipboard(session); setStyleText(mode === 'copy' ? exportPageBuilderStyleClipboard(selected) : ''); setStyleNotice('');
    if (mode === 'paste') void readStyles(session);
  };
  const applyStyles = () => {
    const session = styleSession.current;
    if (!session || !clipboardStyle || styleStale || styleAccepted.current || !mounted.current || current.current.props.disabled || current.current.props.tree !== session.tree || session.ids.length !== current.current.selectionIds.length || session.ids.some((id) => !current.current.selectionIds.includes(id))) return;
    try {
      const next = applyPageBuilderStyle(session.tree, session.ids, clipboardStyle, current.current.props.definitions);
      styleAccepted.current = true;
      if (next === session.tree || current.current.props.onChange(next, undefined, { metadataClientIds: session.ids }) !== false) closeStyleClipboard(); else styleAccepted.current = false;
    } catch { props.onError(); }
  };
  const globallyHidden = blocks.every((block) => block.metadata.visibility && Object.values(block.metadata.visibility).every((visible) => !visible));
  return <div className={rowId ? 'platform-page-builder-list-actions' : 'platform-page-builder-toolbar'} data-builder-toolbar={rowId ? undefined : ''} data-builder-list-actions={rowId} role="group" aria-label={__('Block toolbar')}>
    {!rowId && <strong>{blocks.length > 1 ? __('{count} blocks selected').replace('{count}', String(blocks.length)) : blockLabel(selected, definitions)}</strong>}
    <div className="platform-page-builder-toolbar-actions">
      {!rowId && <><Button type="button" size="sm" variant="ghost" disabled={props.disabled || !canMoveUp} aria-label={__('Move up')} onClick={() => move(-1)}><ArrowUp className="size-4" aria-hidden="true" /><span className="sr-only">{__('Move up')}</span></Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || !canMoveDown} aria-label={__('Move down')} onClick={() => move(1)}><ArrowDown className="size-4" aria-hidden="true" /><span className="sr-only">{__('Move down')}</span></Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || props.tree.blocks.length >= BLOCK_TREE_LIMITS.blocks} onClick={() => onInsert({ referenceId: selected.client_id, position: 'after' })} aria-label={__('Insert after')}><Plus className="size-4" aria-hidden="true" /></Button></>}
      <Popover open={menuOpen} onOpenChange={(open) => { menuBaseline.current = props.tree; actionAccepted.current = false; setMenuOpen(open); }}><PopoverTrigger asChild><Button ref={optionsTrigger} type="button" size="sm" variant="ghost" aria-label={rowId ? __('Block options for {label}').replace('{label}', blockLabel(selected, definitions)) : __('Block options')}><MoreVertical className="size-4" aria-hidden="true" /></Button></PopoverTrigger>
      {menuOpen && <PopoverContent className="platform-page-builder-options" align="start" onCloseAutoFocus={(event) => { if (actionAccepted.current) event.preventDefault(); }} onKeyDown={(event) => { if (!(event.target instanceof HTMLButtonElement) || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return; const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')); const index = buttons.indexOf(event.target); const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length; buttons[next]?.focus(); event.preventDefault(); }}>
      {rowId && <><Button type="button" size="sm" variant="ghost" disabled={props.disabled || !canMoveUp} onClick={() => run(() => move(-1))}>{__('Move up')}</Button><Button type="button" size="sm" variant="ghost" disabled={props.disabled || !canMoveDown} onClick={() => run(() => move(1))}>{__('Move down')}</Button></>}
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || !sameParent || !canMove} onClick={() => run(openPlacement)}><Move className="size-4" aria-hidden="true" />{__('Placement')}</Button>
      <hr className="platform-page-builder-option-separator" />
      {props.onNotes && <Button type="button" size="sm" variant="ghost" disabled={props.disabled || blocks.length !== 1} onClick={() => run(() => props.onNotes?.(selectionIds))}><MessageSquare className="size-4" aria-hidden="true" />{__('Notes')}</Button>}
      {props.onSavePattern && <Button type="button" size="sm" variant="ghost" disabled={props.disabled || blocks.some((block) => !definitions.some(({ key }) => key === block.block_type))} onClick={() => run(() => props.onSavePattern?.(selectionIds))}><Layers className="size-4" aria-hidden="true" />{__('Save as pattern')}</Button>}
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || blocks.length !== 1} onClick={() => run(() => openMetadata('rename'))}><Pencil className="size-4" aria-hidden="true" />{__('Rename')}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled} onClick={() => run(() => openMetadata('lock'))}><Lock className="size-4" aria-hidden="true" />{__('Lock')}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled} onClick={() => run(() => openMetadata('visibility'))}><Eye className="size-4" aria-hidden="true" />{__('Device visibility')}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled} onClick={() => run(() => apply({ type: 'visibility', client_ids: selectionIds, visibility: globallyHidden ? null : { mobile: false, tablet: false, desktop: false } }, selectionIds))}>{globallyHidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}{globallyHidden ? __('Show on all devices') : __('Hide on all devices')}</Button>
      <hr className="platform-page-builder-option-separator" />
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || !sameParent || props.tree.blocks.length + excluded.size > BLOCK_TREE_LIMITS.blocks} onClick={() => run(duplicate)}><Copy className="size-4" aria-hidden="true" />{__('Duplicate')}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => { if (mounted.current && current.current.props.tree === props.tree && selectionIds.length === current.current.selectionIds.length && selectionIds.every((id) => current.current.selectionIds.includes(id))) { actionAccepted.current = true; setMenuOpen(false); copyBlocks(selectionIds); } }}><Copy className="size-4" aria-hidden="true" />{__('Copy blocks')}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || clipboardPending || !canRemove} onClick={() => run(() => { void cutBlocks(selectionIds); })}><Scissors className="size-4" aria-hidden="true" />{__('Cut blocks')}</Button>
      {canGroup && <Button type="button" size="sm" variant="ghost" disabled={props.disabled} onClick={() => run(group)}><Group className="size-4" aria-hidden="true" />{__('Group')}</Button>}
      {canUngroup && <Button type="button" size="sm" variant="ghost" disabled={props.disabled} onClick={() => run(ungroup)}><Ungroup className="size-4" aria-hidden="true" />{__('Ungroup')}</Button>}
      {(['before', 'after', 'inside'] as const).map((position) => <Button key={position} type="button" size="sm" variant="ghost" disabled={props.disabled || props.tree.blocks.length >= BLOCK_TREE_LIMITS.blocks || position === 'inside' && !available} onClick={() => run(() => onInsert({ referenceId: selected.client_id, position }))}>{position === 'before' ? __('Insert before') : position === 'after' ? __('Insert after') : __('Insert inside')}</Button>)}
      {blocks.length === 1 && available && definitions.length > 0 && <><label className="platform-page-builder-search"><span>{__('Transform block')}</span><select value={transformType} disabled={props.disabled} onChange={(event) => setTransformType(event.currentTarget.value)}>{definitions.map((definition) => <option key={definition.key} value={definition.key}>{definition.label}</option>)}</select></label><Button type="button" size="sm" variant="ghost" disabled={props.disabled || !transformType || transformType === selected.block_type} onClick={() => run(() => {
        const definition = definitions.find(({ key }) => key === transformType);
        if (!definition) return false;
        if (current.current.props.onTransformResource?.(definition, selected.client_id)) return true;
        const compatible = ['core.heading', 'core.text', 'core.button'].includes(selected.block_type) && ['core.heading', 'core.text', 'core.button'].includes(definition.key);
        if (!compatible && !window.confirm(__('Change this block type? Its current content will be replaced.'))) return false;
        const content = { ...props.defaults(definition), ...(compatible ? { text: selected.content.text } : {}) };
        return apply({ type: 'transform', client_id: selected.client_id, block_type: definition.key, content }, [selected.client_id]);
      })}>{__('Transform')}</Button></>}
      <hr className="platform-page-builder-option-separator" />
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || blocks.length !== 1 || !available} onClick={() => run(() => openStyleClipboard('copy'))}><Copy className="size-4" aria-hidden="true" />{__('Copy styles')}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || blocks.some((block) => !definitions.some(({ key }) => key === block.block_type))} onClick={() => run(() => openStyleClipboard('paste'))}><ClipboardPaste className="size-4" aria-hidden="true" />{__('Paste styles')}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={props.disabled || !canRemove} className="platform-page-builder-delete" onClick={() => run(remove)}><Trash2 className="size-4" aria-hidden="true" />{__('Delete')}</Button>
      </PopoverContent>}</Popover>
    </div>
    {styleClipboard && <Dialog open onOpenChange={(open) => { if (!open) closeStyleClipboard(); }}><DialogContent onCloseAutoFocus={(event) => { if (optionsTrigger.current?.isConnected) { event.preventDefault(); optionsTrigger.current.focus(); } }}><DialogHeader><DialogTitle>{__(styleClipboard.mode === 'copy' ? 'Copy styles' : 'Paste styles')}</DialogTitle><DialogDescription>{__('Only presentation styles are copied. Block content and locks are preserved.')}</DialogDescription></DialogHeader><DialogBody>
      {styleStale && <p role="alert">{__('The blocks changed. Close this dialog and reopen their settings.')}</p>}{styleNotice && <p role="status">{styleNotice}</p>}
      <label className="platform-page-builder-search"><span>{__('Style JSON')}</span><textarea className="platform-page-builder-code-input" spellCheck={false} value={styleText} maxLength={BLOCK_STYLE_LIMITS.clipboardBytes} readOnly={styleClipboard.mode === 'copy'} disabled={props.disabled || styleStale || stylePending} onChange={(event) => setStyleText(event.currentTarget.value)} /></label>
      {styleClipboard.mode === 'paste' && styleText && !clipboardStyle && <p role="alert">{__('Enter compatible style JSON. The selected blocks are unchanged.')}</p>}
    </DialogBody><DialogFooter><Button type="button" variant="outline" onClick={closeStyleClipboard}>{__('Cancel')}</Button>{styleClipboard.mode === 'paste' ? <Button type="button" disabled={props.disabled || styleStale || stylePending || !clipboardStyle} onClick={applyStyles}>{__('Apply styles')}</Button> : <Button type="button" disabled={!navigator.clipboard?.writeText || props.disabled || styleStale} onClick={() => { void navigator.clipboard.writeText(styleText).then(() => { if (mounted.current && styleSession.current === styleClipboard) setStyleNotice(__('Styles copied.')); }, () => { if (mounted.current && styleSession.current === styleClipboard) setStyleNotice(__('Clipboard access failed. Copy the style JSON above.')); }); }}>{__('Copy to clipboard')}</Button>}</DialogFooter></DialogContent></Dialog>}
    {placement && <Dialog open onOpenChange={(open) => { if (!open) closePlacement(); }}><DialogContent onCloseAutoFocus={(event) => { if (placementAccepted.current) { event.preventDefault(); return; } if (optionsTrigger.current?.isConnected) { event.preventDefault(); optionsTrigger.current.focus(); } }}><DialogHeader><DialogTitle>{__('Placement')}</DialogTitle><DialogDescription>{__('Choose a parent and position for the selected blocks.')}</DialogDescription></DialogHeader><DialogBody>
      {placementStale && <p role="alert">{__('The blocks changed. Close this dialog and choose a placement again.')}</p>}
      {placementInvalid && <p role="alert">{__('That position is unavailable.')}</p>}
      <label className="platform-page-builder-search"><span>{__('Parent block')}</span><select value={placementParent} disabled={props.disabled || placementStale} onChange={(event) => { setPlacementParent(event.currentTarget.value); setPlacementIndex(0); }}><option value="">{__('Top level')}</option>{props.tree.blocks.filter((block) => !excluded.has(block.client_id) && definitions.some(({ key }) => key === block.block_type)).map((block) => <option key={block.client_id} value={block.client_id}>{blockLabel(block, definitions)} · {typeof block.content.text === 'string' ? block.content.text.slice(0, 60) : block.client_id.slice(-8)}</option>)}</select></label>
      <label className="platform-page-builder-search"><span>{__('Position')}</span><select value={Math.min(placementIndex, remaining.length)} disabled={props.disabled || placementStale} onChange={(event) => setPlacementIndex(Number(event.currentTarget.value))}>{Array.from({ length: remaining.length + 1 }, (_, index) => <option key={index} value={index}>{index === remaining.length ? __('At end') : __('Before {label}').replace('{label}', `${index + 1}. ${blockLabel(remaining[index]!, definitions)}`)}</option>)}</select></label>
    </DialogBody><DialogFooter><Button type="button" variant="outline" onClick={closePlacement}>{__('Cancel')}</Button><Button type="button" disabled={props.disabled || placementStale || placementInvalid} onClick={() => { if (!placement || placementSession.current !== placement || placementAccepted.current || !mounted.current || current.current.props.disabled || current.current.props.tree !== placement.tree || placementStale || placementInvalid) return; placementAccepted.current = true; if (apply({ type: 'move', client_ids: placement.ids, parent_client_id: placementParent || null, index: Math.min(placementIndex, remaining.length) }, placement.ids)) closePlacement(); else placementAccepted.current = false; }}>{__('Move to placement')}</Button></DialogFooter></DialogContent></Dialog>}
    {metadataEdit && <Dialog open onOpenChange={(open) => { if (!open) closeMetadata(); }}><DialogContent onCloseAutoFocus={(event) => { if (metadataAccepted.current) { event.preventDefault(); return; } if (optionsTrigger.current?.isConnected) { event.preventDefault(); optionsTrigger.current.focus(); } }}><DialogHeader><DialogTitle>{__(metadataEdit.mode === 'rename' ? 'Rename block' : metadataEdit.mode === 'lock' ? 'Block locks' : 'Device visibility')}</DialogTitle><DialogDescription>{__('These settings apply to the selected blocks and are saved with the Page.')}</DialogDescription></DialogHeader><DialogBody>
      {metadataStale && metadataEdit && <p role="alert">{__('The blocks changed. Close this dialog and reopen their settings.')}</p>}
      <fieldset disabled={props.disabled || metadataStale} className="platform-page-builder-metadata-fields">
        {metadataEdit?.mode === 'rename' ? <label className="platform-page-builder-search"><span>{__('Block name')}</span><Input aria-label={__('Block name')} maxLength={BLOCK_METADATA_LIMITS.nameCharacters * 2} value={name} aria-invalid={nameInvalid || undefined} onChange={(event) => setName(event.currentTarget.value)} /><span>{__('Leave empty to use the block type name.')}</span>{nameInvalid && <span role="alert">{__('Use a name of up to {count} characters without control characters.').replace('{count}', String(BLOCK_METADATA_LIMITS.nameCharacters))}</span>}</label>
          : metadataEdit?.mode === 'lock' ? <><label><input type="checkbox" checked={locks.move} onChange={(event) => { const checked = event.currentTarget.checked; setLocks((value) => ({ ...value, move: checked })); }} />{__('Prevent movement')}</label><label><input type="checkbox" checked={locks.remove} onChange={(event) => { const checked = event.currentTarget.checked; setLocks((value) => ({ ...value, remove: checked })); }} />{__('Prevent removal')}</label></>
          : (['mobile', 'tablet', 'desktop'] as const).map((device) => <label key={device}><input type="checkbox" checked={visibility[device]} onChange={(event) => { const checked = event.currentTarget.checked; setVisibility((value) => ({ ...value, [device]: checked })); }} />{__(device === 'mobile' ? 'Mobile' : device === 'tablet' ? 'Tablet' : 'Desktop')}</label>)}
      </fieldset>
    </DialogBody><DialogFooter><Button type="button" variant="outline" onClick={closeMetadata}>{__('Cancel')}</Button><Button type="button" disabled={props.disabled || metadataStale || metadataEdit.mode === 'rename' && nameInvalid} onClick={commitMetadata}>{__('Apply changes')}</Button></DialogFooter></DialogContent></Dialog>}
  </div>;
}
function DropTarget({ parentId }: { parentId: string | null }) {
  const { props, target } = useBuilder();
  const __ = props.translate;
  return <div className="platform-page-builder-drop-target" data-builder-dropzone={parentId ?? ''} data-builder-target={target?.parentClientId === parentId || undefined}>{parentId ? __('Insert inside') : __('Top level')}</div>;
}
function CanonicalInspector() {
  const { props, reportEditValidity } = useBuilder();
  const { tree, selectedId, definitions, disabled = false, translate: __, renderInspector, onChange, onError } = props;
  const current = useRef(props); current.current = props;
  const block = tree.blocks.find(({ client_id }) => client_id === selectedId);
  const definition = definitions.find(({ key }) => key === block?.block_type);
  if (!definition || !block) return <p>{__('Select an available block to edit its settings.')}</p>;
  const change = (next: Block) => { if (disabled || current.current.disabled || current.current.tree !== tree || current.current.selectedId !== block.client_id || next.client_id !== block.client_id) return; try { const updated = applyPageBuilderCommand(tree, { type: 'update', client_id: block.client_id, content: next.content }); validatePageBuilderTree(updated); onChange(updated); } catch { onError(); } };
  const styleChange = (style: BlockStyle | null) => { if (disabled || current.current.disabled || current.current.tree !== tree || current.current.selectedId !== block.client_id) return; try { const next = applyPageBuilderStyle(tree, [block.client_id], style, definitions); if (next !== tree) onChange(next, undefined, { metadataClientIds: [block.client_id] }); } catch { onError(); } };
  return <>{renderInspector?.(definition, block, change, disabled, (valid) => reportEditValidity(`inspector:${block.client_id}`, valid)) ?? <BlockInspector definition={definition} block={block} disabled={disabled} onChange={change} />}<BlockPresentationControls definition={definition} block={block} disabled={disabled} onChange={styleChange} /></>;
}
