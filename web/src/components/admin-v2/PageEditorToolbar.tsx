'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogBody,
  DialogHeader,
  DialogTitle,
} from '@platform/ui';
import {
  ArrowLeft,
  Check,
  CircleHelp,
  ExternalLink,
  Eye,
  EyeOff,
  Keyboard,
  List,
  LoaderCircle,
  Maximize2,
  MoreHorizontal,
  PanelRight,
  Redo2,
  Settings2,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { useAdminTranslations } from './adminLocalization';

const editorPreferenceKey = 'platform.page-editor.preferences';
type EditorPreferences = Readonly<{ version: 1; labels: boolean; topToolbar: boolean; spotlight: boolean }>;
const defaultPreferences: EditorPreferences = { version: 1, labels: true, topToolbar: false, spotlight: false };

export function parsePageEditorPreferences(value: string | null): EditorPreferences | undefined {
  if (value === null) return { ...defaultPreferences };
  if (value.length > 256) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const preference = parsed as Record<string, unknown>;
    if (Object.keys(preference).length !== 4 || preference.version !== 1 ||
      typeof preference.labels !== 'boolean' || typeof preference.topToolbar !== 'boolean' ||
      typeof preference.spotlight !== 'boolean') return undefined;
    return { version: 1, labels: preference.labels, topToolbar: preference.topToolbar, spotlight: preference.spotlight };
  } catch { return undefined; }
}

export type PageEditorToolbarProps = Readonly<{
  backHref: string;
  title: string;
  published?: boolean;
  viewHref?: string;
  onSelectPageSettings?: () => void;
  dirty: boolean;
  saving: boolean;
  disabled?: boolean;
  saveDisabled?: boolean;
  onPublish?: () => void;
  publishLabel?: string;
  viewControls?: ReactNode;
  help?: ReactNode;
  canUndo: boolean;
  canRedo: boolean;
  preview: boolean;
  settingsOpen: boolean;
  listView: boolean;
  outline: boolean;
  distractionFree: boolean;
  topToolbar: boolean;
  spotlight: boolean;
  editorMode?: 'visual' | 'code';
  onEditorModeChange?: (mode: 'visual' | 'code') => void;
  modeChangeDisabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onTogglePreview: () => void;
  onToggleSettings: () => void;
  onToggleListView: () => void;
  onToggleOutline: () => void;
  onDistractionFreeChange: (open: boolean) => void;
  onTopToolbarChange: (enabled: boolean) => void;
  onSpotlightChange: (enabled: boolean) => void;
}>;

/** The editor's compact command bar. All actions are controlled by the canonical host. */
export function PageEditorToolbar({
  backHref,
  title,
  published = false,
  viewHref,
  onSelectPageSettings,
  dirty,
  saving,
  disabled = false,
  saveDisabled = false,
  onPublish,
  publishLabel,
  viewControls,
  help,
  canUndo,
  canRedo,
  preview,
  settingsOpen,
  listView,
  outline,
  distractionFree,
  topToolbar,
  spotlight,
  editorMode = 'visual',
  onEditorModeChange,
  modeChangeDisabled = false,
  onUndo,
  onRedo,
  onSave,
  onTogglePreview,
  onToggleSettings,
  onToggleListView,
  onToggleOutline,
  onDistractionFreeChange,
  onTopToolbarChange,
  onSpotlightChange,
}: PageEditorToolbarProps) {
  const __ = useAdminTranslations();
  const [menuOpen, setMenuOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [fullscreenPending, setFullscreenPending] = useState(false);
  const [fullscreenFailed, setFullscreenFailed] = useState(false);
  const toolbar = useRef<HTMLDivElement>(null);
  const exitDistraction = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const wasDistractionFree = useRef(false);
  useEffect(() => {
    if (distractionFree) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      exitDistraction.current?.focus();
    } else if (wasDistractionFree.current) {
      const root = toolbar.current?.closest<HTMLElement>('[data-page-editor-shell]');
      if (previousFocus.current?.isConnected && root?.contains(previousFocus.current)) previousFocus.current.focus();
      else menuButton.current?.focus();
    }
    wasDistractionFree.current = distractionFree;
  }, [distractionFree]);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuFocusLast = useRef(false);
  const mounted = useRef(false);
  const fullscreenRequest = useRef(false);
  const preferenceCallbacks = useRef({ onTopToolbarChange, onSpotlightChange });
  preferenceCallbacks.current = { onTopToolbarChange, onSpotlightChange };
  const preferences = useRef<EditorPreferences>(defaultPreferences);
  preferences.current = { version: 1, labels: showLabels, topToolbar, spotlight };

  useEffect(() => {
    const apply = (preference: EditorPreferences) => {
      preferences.current = preference;
      setShowLabels(preference.labels);
      preferenceCallbacks.current.onTopToolbarChange(preference.topToolbar);
      preferenceCallbacks.current.onSpotlightChange(preference.spotlight);
    };
    try {
      const stored = parsePageEditorPreferences(window.localStorage.getItem(editorPreferenceKey));
      if (stored) apply(stored);
    } catch {
      setStorageUnavailable(true);
    }
    const sync = (event: StorageEvent) => {
      if (event.key !== editorPreferenceKey && event.key !== null) return;
      try { if (event.storageArea !== window.localStorage) return; } catch { return; }
      const stored = parsePageEditorPreferences(event.newValue);
      if (stored) apply(stored);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const items = menu.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)');
    items?.[menuFocusLast.current ? items.length - 1 : 0]?.focus();
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !menuButton.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!distractionFree) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      const root = toolbar.current?.closest('[data-page-editor-shell]');
      const target = event.target instanceof Element ? event.target : null;
      if (event.key === 'Escape' && !event.defaultPrevented && !menuOpen && !preferencesOpen && !shortcutsOpen && !helpOpen &&
        target && root?.contains(target) && !target.closest('[role="dialog"], [role="menu"], [role="listbox"]')) {
        event.preventDefault();
        onDistractionFreeChange(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [distractionFree, onDistractionFreeChange, menuOpen, preferencesOpen, shortcutsOpen, helpOpen]);

  useEffect(() => {
    mounted.current = true;
    const syncFullscreen = () => {
      const root = toolbar.current?.closest<HTMLElement>('[data-page-editor-shell]');
      const ownFullscreen = Boolean(root && document.fullscreenElement && root.contains(document.fullscreenElement));
      setFullscreenActive(ownFullscreen);
      setFullscreenSupported(Boolean(typeof root?.requestFullscreen === 'function' && typeof document.exitFullscreen === 'function' && document.fullscreenEnabled &&
        (!document.fullscreenElement || ownFullscreen)));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    syncFullscreen();
    return () => { mounted.current = false; document.removeEventListener('fullscreenchange', syncFullscreen); };
  }, []);

  function setPreference(key: 'labels' | 'topToolbar' | 'spotlight', next: boolean) {
    const value = { ...preferences.current, [key]: next };
    preferences.current = value;
    if (key === 'labels') setShowLabels(next);
    if (key === 'topToolbar') onTopToolbarChange(next);
    if (key === 'spotlight') onSpotlightChange(next);
    try { window.localStorage.setItem(editorPreferenceKey, JSON.stringify(value)); setStorageUnavailable(false); }
    catch { setStorageUnavailable(true); }
  }

  async function toggleFullscreen() {
    const root = toolbar.current?.closest<HTMLElement>('[data-page-editor-shell]');
    if (!fullscreenSupported || !root || fullscreenRequest.current) return;
    fullscreenRequest.current = true;
    setFullscreenPending(true);
    setFullscreenFailed(false);
    try {
      if (document.fullscreenElement && root.contains(document.fullscreenElement)) await document.exitFullscreen();
      else if (!document.fullscreenElement) await root.requestFullscreen();
    } catch {
      if (mounted.current) setFullscreenFailed(true);
    } finally {
      fullscreenRequest.current = false;
      if (mounted.current) setFullscreenPending(false);
    }
  }

  function closeMenu() { setMenuOpen(false); menuButton.current?.focus(); }

  const label = (text: string) => showLabels ? text : undefined;
  const actionClass = 'min-h-11 min-w-11 shrink-0 rounded-md shadow-sm';
  const menuItemClass = 'flex min-h-11 w-full justify-start gap-2 rounded-none px-3 text-left text-sm hover:bg-[var(--surface-2)] focus-visible:bg-[var(--surface-2)] focus-visible:ring-2 focus-visible:ring-[var(--focus)] disabled:opacity-50';

  return (
    <>
      {distractionFree && <div className="flex justify-end border-b border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"><Button ref={exitDistraction} type="button" variant="ghost" className="min-h-11 min-w-11" onClick={() => onDistractionFreeChange(false)}>{__('Leave distraction-free mode')}</Button></div>}
      <div ref={toolbar} style={distractionFree ? { display: 'none' } : undefined} className="flex min-h-12 flex-wrap items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 shadow-sm" data-page-editor-toolbar>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-1 sm:w-auto sm:flex-[1_0_20rem]" data-page-editor-document-actions>
          <Button asChild type="button" size="sm" variant="ghost" className={actionClass} aria-label={__('Back to Pages')}>
            <Link href={backHref}><ArrowLeft className="size-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only sm:ml-1">{__('Pages')}</span></Link>
          </Button>
          <span className="mx-1 hidden h-5 w-px bg-[var(--border)] sm:block" aria-hidden="true" />
          {onSelectPageSettings ? <Button type="button" size="sm" variant="ghost" className="min-h-11 min-w-11 flex-1 justify-start overflow-hidden rounded-none px-1" disabled={disabled} onClick={onSelectPageSettings} aria-label={__('Page settings')} title={title}><strong className="truncate text-sm font-semibold">{title}</strong></Button> : <strong className="min-w-0 flex-1 truncate px-1 text-sm font-semibold" title={title}>{title}</strong>}
          <span className="mr-1 inline-flex min-h-8 shrink-0 items-center gap-1 text-xs text-[var(--text-secondary)]" role="status" aria-live="polite" title={saving ? __('Saving…') : dirty ? __('Unsaved changes') : __('Saved')}>
            {saving ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : dirty ? <span className="mx-0.5 size-2 rounded-full bg-[var(--warning)]" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
            <span className="sr-only sm:not-sr-only">{saving ? __('Saving…') : dirty ? __('Unsaved changes') : __('Saved')}</span>
          </span>
          {!published && <Button type="button" size="sm" variant={onPublish ? 'outline' : 'default'} className={actionClass} disabled={disabled || saveDisabled || saving || !dirty} onClick={onSave} aria-label={__('Save')}>
            {label(__('Save')) ?? <Check className="size-4" aria-hidden="true" />}
          </Button>}
          {onPublish && <Button type="button" size="sm" variant="default" className={actionClass} disabled={disabled || saveDisabled || saving || published && !dirty} onClick={onPublish}>{publishLabel ?? __(published ? 'Update' : 'Publish')}</Button>}
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-1 sm:w-auto" data-page-editor-view-actions>
          <Button type="button" size="sm" variant="ghost" className={actionClass} disabled={disabled || !canUndo} onClick={onUndo} aria-label={__('Undo')} title={__('Undo')}>
            <Undo2 className="size-4" aria-hidden="true" />{label(__('Undo')) && <span className="ml-1 hidden lg:inline">{label(__('Undo'))}</span>}
          </Button>
          <Button type="button" size="sm" variant="ghost" className={actionClass} disabled={disabled || !canRedo} onClick={onRedo} aria-label={__('Redo')} title={__('Redo')}>
            <Redo2 className="size-4" aria-hidden="true" />{label(__('Redo')) && <span className="ml-1 hidden lg:inline">{label(__('Redo'))}</span>}
          </Button>
          {published && viewHref && <Button asChild type="button" size="sm" variant="outline" className={actionClass}><a href={viewHref} target="_blank" rel="noopener noreferrer" aria-label={__('View Page')} title={__('View Page')}><ExternalLink className="size-4" aria-hidden="true" /><span className="hidden sm:inline">{__('View Page')}</span></a></Button>}
          <Button type="button" size="sm" variant="outline" className={actionClass} disabled={modeChangeDisabled} onClick={onTogglePreview} aria-pressed={preview} aria-label={preview ? __('Edit') : __('Preview')}>
            {preview ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            {label(preview ? __('Edit') : __('Preview')) && <span className="ml-1 hidden md:inline">{label(preview ? __('Edit') : __('Preview'))}</span>}
          </Button>
          <Button type="button" size="sm" variant={settingsOpen ? 'secondary' : 'ghost'} className={actionClass} disabled={modeChangeDisabled} onClick={onToggleSettings} aria-pressed={settingsOpen} aria-label={__('Settings')} title={__('Settings')}>
            <Settings2 className="size-4" aria-hidden="true" />{label(__('Settings')) && <span className="ml-1 hidden lg:inline">{label(__('Settings'))}</span>}
          </Button>
          {viewControls}
          <div className="relative" onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenuOpen(false);
          }}>
            <Button ref={menuButton} type="button" size="sm" variant="ghost" className={actionClass} aria-haspopup="menu" aria-expanded={menuOpen} aria-label={__('More options')} title={__('More options')} onClick={() => { menuFocusLast.current = false; setMenuOpen((open) => !open); }} onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              event.preventDefault();
              menuFocusLast.current = event.key === 'ArrowUp';
              setMenuOpen(true);
            }}>
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </Button>
            {menuOpen && (
              <div ref={menu} className="absolute right-0 top-full z-[80] mt-1 max-h-[60dvh] min-w-56 max-w-[calc(100vw-2rem)] overflow-y-auto border border-[var(--border-strong)] bg-[var(--surface)] py-1 shadow-lg" role="menu" aria-label={__('Editor options')} onKeyDown={(event) => {
                if (event.defaultPrevented) return;
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(); return; }
                if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                event.stopPropagation();
                const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)'));
                if (!items.length) return;
                const current = items.indexOf(document.activeElement as HTMLButtonElement);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
                  (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
                items[next]?.focus();
              }}>
                <Button type="button" size="sm" variant="ghost" role="menuitem" tabIndex={-1} className={menuItemClass} onClick={() => { closeMenu(); setPreferencesOpen(true); }}><Settings2 className="size-4" aria-hidden="true" />{__('Preferences')}</Button>
                <Button type="button" size="sm" variant="ghost" role="menuitem" tabIndex={-1} className={menuItemClass} onClick={() => { closeMenu(); setShortcutsOpen(true); }}><Keyboard className="size-4" aria-hidden="true" />{__('Keyboard shortcuts')}</Button>
                {help && <Button type="button" size="sm" variant="ghost" role="menuitem" tabIndex={-1} className={menuItemClass} onClick={() => { closeMenu(); setHelpOpen(true); }}><CircleHelp className="size-4" aria-hidden="true" />{__('Help')}</Button>}
                {onEditorModeChange && <Button type="button" size="sm" variant="ghost" role="menuitem" tabIndex={-1} disabled={modeChangeDisabled} className={menuItemClass} onClick={() => { closeMenu(); onEditorModeChange(editorMode === 'visual' ? 'code' : 'visual'); }}>{__(editorMode === 'visual' ? 'Code editor' : 'Visual editor')}</Button>}
                <Button type="button" size="sm" variant="ghost" role="menuitemcheckbox" tabIndex={-1} aria-checked={topToolbar} className={menuItemClass} onClick={() => { closeMenu(); setPreference('topToolbar', !topToolbar); }}><PanelRight className="size-4" aria-hidden="true" />{__('Top toolbar')}</Button>
                <Button type="button" size="sm" variant="ghost" role="menuitemcheckbox" tabIndex={-1} aria-checked={spotlight} className={menuItemClass} onClick={() => { closeMenu(); setPreference('spotlight', !spotlight); }}><Eye className="size-4" aria-hidden="true" />{__('Spotlight mode')}</Button>
                <Button type="button" size="sm" variant="ghost" role="menuitemcheckbox" tabIndex={-1} aria-checked={distractionFree} className={menuItemClass} onClick={() => { closeMenu(); onDistractionFreeChange(!distractionFree); }}><EyeOff className="size-4" aria-hidden="true" />{__('Distraction-free')}</Button>
                <Button type="button" size="sm" variant="ghost" role="menuitem" tabIndex={-1} disabled={!fullscreenSupported || fullscreenPending} title={!fullscreenSupported ? __('Fullscreen is unavailable in this browser.') : undefined} className={menuItemClass} onClick={() => { closeMenu(); void toggleFullscreen(); }}><Maximize2 className="size-4" aria-hidden="true" />{fullscreenActive ? __('Exit fullscreen') : __('Fullscreen')}</Button>
                <div className="my-1 border-t border-[var(--border)]" role="separator" />
                <Button type="button" size="sm" variant="ghost" role="menuitemcheckbox" tabIndex={-1} disabled={modeChangeDisabled} aria-checked={listView} className={menuItemClass} onClick={() => { closeMenu(); onToggleListView(); }}><List className="size-4" aria-hidden="true" />{__('List view')}</Button>
                <Button type="button" size="sm" variant="ghost" role="menuitemcheckbox" tabIndex={-1} disabled={modeChangeDisabled} aria-checked={outline} className={menuItemClass} onClick={() => { closeMenu(); onToggleOutline(); }}><PanelRight className="size-4" aria-hidden="true" />{__('Outline')}</Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {help && <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-w-md" onCloseAutoFocus={(event) => { event.preventDefault(); menuButton.current?.focus(); }}>
          <DialogHeader><DialogTitle>{__('Help')}</DialogTitle><DialogDescription>{help}</DialogDescription></DialogHeader>
        </DialogContent>
      </Dialog>}
      <Dialog open={preferencesOpen} onOpenChange={setPreferencesOpen}>
        <DialogContent className="max-w-md" onCloseAutoFocus={(event) => { event.preventDefault(); menuButton.current?.focus(); }}>
          <DialogHeader><DialogTitle>{__('Preferences')}</DialogTitle><DialogDescription>{__('Choose how the page editor presents its controls.')}</DialogDescription></DialogHeader>
          <DialogBody className="grid gap-2">
            <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={showLabels} onChange={(event) => setPreference('labels', event.target.checked)} />{__('Show toolbar labels')}</label>
            <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={topToolbar} onChange={(event) => setPreference('topToolbar', event.target.checked)} />{__('Top toolbar')}</label>
            <p className="text-sm text-[var(--text-secondary)]">{__('Keep block controls above the canvas.')}</p>
            <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={spotlight} onChange={(event) => setPreference('spotlight', event.target.checked)} />{__('Spotlight mode')}</label>
            <p className="text-sm text-[var(--text-secondary)]">{__('Emphasize the selected block while keeping other blocks available.')}</p>
            {storageUnavailable && <p role="status" className="text-sm text-[var(--text-secondary)]">{__('Preferences apply here, but could not be saved on this device.')}</p>}
          </DialogBody>
        </DialogContent>
      </Dialog>
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="max-w-md" onCloseAutoFocus={(event) => { event.preventDefault(); menuButton.current?.focus(); }}>
          <DialogHeader><DialogTitle>{__('Keyboard shortcuts')}</DialogTitle><DialogDescription>{__('Block shortcuts apply to the canvas. Typing, text undo and clipboard actions inside fields keep their normal behavior. Use Command instead of Ctrl on a Mac.')}</DialogDescription></DialogHeader>
          <DialogBody>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 text-sm">
              <dt>{__('Save')}</dt><dd><kbd>Ctrl</kbd>+<kbd>S</kbd></dd>
              <dt>{__('Undo')}</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd></dd>
              <dt>{__('Redo')}</dt><dd><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></dd>
              <dt>{__('Move selected block')}</dt><dd><kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd></dd>
              <dt>{__('Select previous or next block')}</dt><dd><kbd>↑</kbd>/<kbd>↓</kbd></dd>
              <dt>{__('Open commands')}</dt><dd><kbd>Ctrl</kbd>+<kbd>K</kbd></dd>
              <dt>{__('Select sibling blocks')}</dt><dd><kbd>Ctrl</kbd>+<kbd>A</kbd></dd>
              <dt>{__('Duplicate selected blocks')}</dt><dd><kbd>Ctrl</kbd>+<kbd>D</kbd></dd>
              <dt>{__('Remove selected blocks')}</dt><dd><kbd>Delete</kbd> / <kbd>Backspace</kbd></dd>
              <dt>{__('Copy or paste blocks')}</dt><dd><kbd>Ctrl</kbd>+<kbd>C</kbd>/<kbd>V</kbd></dd>
              <dt>{__('Cut selected blocks')}</dt><dd><kbd>Ctrl</kbd>+<kbd>X</kbd></dd>
              <dt>{__('Deselect blocks')}</dt><dd><kbd>Esc</kbd></dd>
              <dt>{__('Open block inserter')}</dt><dd><kbd>/</kbd></dd>
              <dt>{__('Edit selected text block')}</dt><dd><kbd>Enter</kbd> / <kbd>F2</kbd></dd>
              <dt>{__('Apply paragraph edit')}</dt><dd><kbd>Ctrl</kbd>+<kbd>Enter</kbd></dd>
              <dt>{__('Apply heading or button edit')}</dt><dd><kbd>Enter</kbd></dd>
              <dt>{__('Cancel an inline edit')}</dt><dd><kbd>Esc</kbd></dd>
              <dt>{__('Cancel a move')}</dt><dd><kbd>Esc</kbd></dd>
              <dt>{__('Leave distraction-free mode')}</dt><dd><kbd>Esc</kbd></dd>
              <dt>{__('Navigate options')}</dt><dd><kbd>↑</kbd>/<kbd>↓</kbd>, <kbd>Home</kbd>/<kbd>End</kbd></dd>
            </dl>
          </DialogBody>
        </DialogContent>
      </Dialog>
      <span className="sr-only" aria-live="polite">{fullscreenActive ? __('Fullscreen active') : __('Fullscreen inactive')}</span>
      {fullscreenFailed && <p role="alert" className="border-b border-[var(--border)] px-3 py-2 text-sm text-[var(--danger)]">{__('Fullscreen could not be changed. Try again.')}</p>}
    </>
  );
}
