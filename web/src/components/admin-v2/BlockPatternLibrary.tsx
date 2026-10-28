'use client';

import { ApiError, type Block, type BlockPattern, type BlockPatternSummary, useAdminBlockPattern, useAdminBlockPatterns, useCreateAdminBlockPattern, useUpdateAdminBlockPattern, usePublishAdminBlockPattern, useDeleteAdminBlockPattern } from '@platform/api-client';
import { validateBlockTreeResponse } from '@platform/api-client/block-tree';
import { createPostCommandKey } from '@platform/api-client/post-creation-command';
import { Button, Input, NativeSelect, Textarea, ErrorState, LoadingState, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@platform/ui';
import { useEffect, useRef, useState } from 'react';
import { useSiteBasePath } from '@/components/SitePathProvider';
import { useAdminTranslations } from './adminLocalization';
import { useUnsavedChanges } from './useUnsavedChanges';

type Draft = { owner: string; pattern?: BlockPattern; name: string; description: string; mode: 'copied' | 'synced'; source: string; command: string };
export function BlockPatternLibrary({ postId, locale, selectedBlocks = [], disabled = false, onInsert }: {
  postId: string; locale: string; selectedBlocks?: readonly Block[]; disabled?: boolean; onInsert: (pattern: BlockPattern, mode: 'copied' | 'synced') => boolean | void;
}) {
  const __ = useAdminTranslations(), owner = `${useSiteBasePath()}:${postId}:${locale}`;
  const [offset, setOffset] = useState(0), [draft, setDraft] = useState<Draft>(), [notice, setNotice] = useState(''), [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [lookup, setLookup] = useState<{ owner: string; summary: BlockPatternSummary; action: 'edit' | 'copied' | 'synced' }>();
  const detail = useAdminBlockPattern(postId, lookup?.summary.id ?? '', { retry: false, enabled: Boolean(lookup && lookup.owner === owner) });
  const list = useAdminBlockPatterns(postId, { locale, limit: 20, offset }, { retry: false, enabled: Boolean(postId) });
  const create = useCreateAdminBlockPattern({ retry: false }), update = useUpdateAdminBlockPattern({ retry: false }), publish = usePublishAdminBlockPattern({ retry: false }), remove = useDeleteAdminBlockPattern({ retry: false });
  const alive = useRef(true), operation = useRef<object | undefined>(undefined), latest = useRef({ owner, disabled, draft }); latest.current = { owner, disabled, draft };
  const callbacks = useRef({ translate: __, onInsert, open: (pattern: BlockPattern) => open(pattern) }); callbacks.current = { translate: __, onInsert, open: (pattern) => open(pattern) };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setOffset(0); setNotice(''); setLookup(undefined); }, [owner]);
  useEffect(() => {
    if (!lookup || lookup.owner !== owner || detail.isFetching) return;
    if (detail.isError) { setNotice(callbacks.current.translate('Could not load this pattern. Reload the library and try again.')); setLookup(undefined); return; }
    const pattern = detail.data;
    if (!pattern || pattern.id !== lookup.summary.id) return;
    if (pattern.locale !== locale || pattern.revision !== lookup.summary.revision || pattern.published_revision !== lookup.summary.published_revision) {
      setNotice(callbacks.current.translate('This pattern changed. Reload the library before inserting or editing it.')); setLookup(undefined); return;
    }
    if (lookup.action === 'edit') callbacks.current.open(pattern);
    else if (!latest.current.disabled) callbacks.current.onInsert(pattern, lookup.action);
    setLookup(undefined);
  }, [detail.data, detail.isFetching, detail.isError, lookup, owner, locale]);
  useUnsavedChanges(Boolean(draft), __('Discard unsaved pattern changes?'), false);
  const frozen = disabled || pending || Boolean(lookup) || Boolean(draft && draft.owner !== owner);
  async function perform(action: () => Promise<unknown>, clear = false) {
    if (latest.current.disabled || operation.current || draft && draft.owner !== owner) return;
    const token = {}, started = owner; operation.current = token; setPending(true); setNotice('');
    try {
      const result = await action();
      if (!alive.current || latest.current.owner !== started || operation.current !== token) return;
      if (clear) { setDraft(undefined); setUncertain(false); }
      await list.refetch();
      return result;
    } catch (error) { if (alive.current && latest.current.owner === started) {
      if (clear && !(error instanceof ApiError && error.status >= 400 && error.status < 500)) setUncertain(true);
      setNotice(error instanceof ApiError && error.status === 409 ? __('This pattern changed. Your draft is retained. Reload the library and compare before saving.')
        : __('The pattern operation could not be confirmed. Your draft is retained. Retry the same operation.'));
    } }
    finally { if (operation.current === token) { operation.current = undefined; if (alive.current) setPending(false); } }
  }
  function open(pattern?: BlockPattern) {
    if (disabled || pending) return;
    setNotice(''); setUncertain(false); setDraft({ owner, pattern, name: pattern?.name ?? '', description: pattern?.description ?? '', mode: pattern?.mode ?? 'copied', source: JSON.stringify(pattern?.blocks ?? selectedBlocks, null, 2), command: createPostCommandKey() });
  }
  function parsedBlocks(source: string): Block[] {
    if (source.length > 1_000_000 || new TextEncoder().encode(source).byteLength > 1_000_000) throw new Error();
    const blocks: unknown = JSON.parse(source);
    validateBlockTreeResponse({ post_id: postId, revision: 'A'.repeat(43), blocks });
    if (!(blocks as Block[]).length || (blocks as Block[]).some(block => block.block_type === 'core.pattern')) throw new Error();
    return blocks as Block[];
  }
  async function save() {
    const current = latest.current.draft;
    if (!current || current.owner !== owner || pending) return;
    let blocks: Block[];
    try { blocks = parsedBlocks(current.source); } catch { setNotice(__('Pattern blocks are invalid. Correct the JSON before saving.')); return; }
    const input = { locale, name: current.name, description: current.description, mode: current.mode, blocks };
    await perform(() => current.pattern ? update.mutateAsync({ postId, patternId: current.pattern.id, input: { revision: current.pattern.revision, ...input } })
      : create.mutateAsync({ postId, input: { command_key: current.command, translation_group_id: null, ...input } }), true);
  }
  return <section className="grid gap-3" aria-label={__('Saved patterns')}>
    <Button type="button" disabled={frozen || !selectedBlocks.length} onClick={() => open()}>{__('Create pattern from selection')}</Button>
    {list.isLoading && <LoadingState />}{list.isError && <><ErrorState title={__('Could not load saved patterns')} /><Button type="button" onClick={() => void list.refetch()}>{__('Reload patterns')}</Button></>}
    {notice && <p role="alert">{notice}</p>}
    {list.data?.items.map(pattern => <article key={pattern.id} className="grid gap-2 rounded-[var(--site-card-radius)] border border-[var(--border)] p-3">
      <p className="font-medium">{pattern.name}</p><p className="text-sm break-words">{pattern.description}</p>
      <p className="text-sm">{__(pattern.mode === 'synced' ? 'Synchronized pattern' : 'Copied pattern')}{pattern.published_revision !== pattern.revision ? ` · ${__('Unpublished changes')}` : ''}</p>
      <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={frozen} onClick={() => setLookup({ owner, summary: pattern, action: 'copied' })}>{__('Insert independent copy')}</Button>
        {pattern.mode === 'synced' && <Button type="button" size="sm" disabled={frozen || !pattern.published_revision} onClick={() => setLookup({ owner, summary: pattern, action: 'synced' })}>{__('Insert synchronized pattern')}</Button>}
        <Button type="button" size="sm" disabled={frozen} onClick={() => setLookup({ owner, summary: pattern, action: 'edit' })}>{__('Edit pattern')}</Button>
        <Button type="button" size="sm" disabled={frozen || pattern.published_revision === pattern.revision} onClick={() => { if (window.confirm(__('Publish this pattern revision? All synchronized uses will update.'))) void perform(() => publish.mutateAsync({ postId, patternId: pattern.id, input: { revision: pattern.revision } })); }}>{__('Publish pattern')}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={frozen} onClick={() => { if (window.confirm(__('Delete this unused pattern?'))) void perform(() => remove.mutateAsync({ postId, patternId: pattern.id, revision: pattern.revision })); }}>{__('Delete pattern')}</Button>
      </div>
    </article>)}
    <div className="flex gap-2"><Button type="button" size="sm" disabled={pending || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 20))}>{__('Previous')}</Button><Button type="button" size="sm" disabled={pending || !list.data || offset + 20 >= list.data.page.total} onClick={() => setOffset(value => value + 20)}>{__('Next')}</Button></div>
    <Dialog open={Boolean(draft)} onOpenChange={open => { if (!open && !pending && window.confirm(__('Discard unsaved pattern changes?'))) setDraft(undefined); }}>
      <DialogContent className="max-h-[90dvh]"><DialogHeader><DialogTitle>{__('Edit saved pattern')}</DialogTitle><DialogDescription>{__('Copied patterns create independent blocks. Synchronized patterns use the latest published revision.')}</DialogDescription></DialogHeader>
        <DialogBody className="space-y-3">
        {draft && draft.owner !== owner && <><ErrorState title={__('This pattern draft belongs to another Page or language')} /><Button type="button" onClick={() => { setDraft(undefined); setUncertain(false); }}>{__('Discard draft')}</Button></>}
        {draft && <fieldset disabled={frozen || uncertain} className="grid min-w-0 gap-3">
          <label className="grid gap-1"><span>{__('Pattern name')}</span><Input maxLength={200} value={draft.name} onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} /></label>
          <label className="grid gap-1"><span>{__('Description')}</span><Textarea maxLength={1000} value={draft.description} onChange={event => setDraft({ ...draft, description: event.currentTarget.value })} /></label>
          <label className="grid gap-1"><span>{__('Pattern behavior')}</span><NativeSelect value={draft.mode} disabled={Boolean(draft.pattern?.published_revision)} onChange={event => setDraft({ ...draft, mode: event.currentTarget.value as 'copied' | 'synced' })}><option value="copied">{__('Copied')}</option><option value="synced">{__('Synchronized')}</option></NativeSelect></label>
          <label className="grid gap-1"><span>{__('Pattern blocks')}</span><Textarea rows={12} value={draft.source} onChange={event => setDraft({ ...draft, source: event.currentTarget.value })} /></label>
          {notice && <p role="alert">{notice}</p>}
        </fieldset>}
        </DialogBody>
        {draft && <DialogFooter>
          <Button type="button" variant="ghost" disabled={frozen || uncertain} onClick={() => setDraft(undefined)}>{__('Cancel')}</Button>
          <Button type="button" disabled={frozen || !draft.name.trim() || Array.from(draft.name).length > 100 || Array.from(draft.description).length > 500} onClick={() => void save()}>{__('Save pattern draft')}</Button>
        </DialogFooter>}
      </DialogContent>
    </Dialog>
  </section>;
}
