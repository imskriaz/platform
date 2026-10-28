'use client';

import { ApiError, type BlockAuthoringNote, useAdminBlockNotes, useCreateAdminBlockNote, useUpdateAdminBlockNote, useDeleteAdminBlockNote } from '@platform/api-client';
import { createPostCommandKey } from '@platform/api-client/post-creation-command';
import { validateContractSchema, validateOperationResponse } from '@platform/api-client/validation';
import { Button, ErrorState, LoadingState, Textarea } from '@platform/ui';
import { useEffect, useRef, useState } from 'react';
import { useSiteBasePath } from '@/components/SitePathProvider';
import { useAdminTranslations } from './adminLocalization';
import { useUnsavedChanges } from './useUnsavedChanges';

type Draft = { owner: string; body: string; reply: string | null; command: string; note?: BlockAuthoringNote };
type Intent = { kind: 'create'; draft: Draft } | { kind: 'update'; note: BlockAuthoringNote; body: string; resolved: boolean; clear: boolean } | { kind: 'delete'; note: BlockAuthoringNote };
type Recovery = { owner: string; intent: Intent; uncertain: boolean; mode: 'reload' | 'retry' | 'missing' };

export function BlockAuthoringNotes({ postId, clientId, disabled = false }: { postId: string; clientId: string; disabled?: boolean }) {
  const __ = useAdminTranslations(), owner = `${useSiteBasePath()}:${postId}:${clientId}`;
  const notes = useAdminBlockNotes(postId, { client_id: clientId, limit: 50, offset: 0 }, { retry: false, enabled: Boolean(postId && clientId) });
  const create = useCreateAdminBlockNote({ retry: false }), update = useUpdateAdminBlockNote({ retry: false }), remove = useDeleteAdminBlockNote({ retry: false });
  const [offset, setOffset] = useState(0);
  const more = useAdminBlockNotes(postId, { client_id: clientId, limit: 50, offset }, { retry: false, enabled: offset > 0 });
  const secondPage = useAdminBlockNotes(postId, { client_id: clientId, limit: 50, offset: 50 }, { retry: false, enabled: false });
  const [draft, setDraft] = useState<Draft>({ owner, body: '', reply: null, command: createPostCommandKey() });
  const [notice, setNotice] = useState(''), [pending, setPending] = useState(false), [recovery, setRecovery] = useState<Recovery>();
  const latest = useRef({ owner, disabled, draft, recovery }); latest.current = { owner, disabled, draft, recovery };
  const operation = useRef<object | undefined>(undefined), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setOffset(0); setNotice(''); }, [owner]);
  useUnsavedChanges(Boolean(draft.body || recovery), __('Discard unsaved authoring note?'), false);
  const foreign = draft.owner !== owner && Boolean(draft.body) || Boolean(recovery && recovery.owner !== owner);
  const ownRecovery = recovery?.owner === owner ? recovery : undefined;
  const frozen = disabled || pending || foreign;
  const query = offset > 0 ? more : notes;
  const rows = query.data?.items ?? [];
  const clearDraft = () => { if (!alive.current || operation.current || latest.current.disabled || latest.current.owner !== owner || draft !== latest.current.draft) return; setRecovery(undefined); setNotice(''); setDraft({ owner, body: '', reply: null, command: createPostCommandKey() }); };
  const startDraft = (next: Draft) => { if (!alive.current || operation.current || latest.current.disabled || latest.current.owner !== owner || draft !== latest.current.draft || latest.current.recovery || foreign || draft.body) return; setDraft(next); };
  const live = (token: object, started: string) => alive.current && latest.current.owner === started && operation.current === token;
  function checkedNote(value: unknown): BlockAuthoringNote {
    validateContractSchema('BlockAuthoringNote', value);
    if (value.post_id !== postId || value.client_id !== clientId) throw new Error('Foreign note receipt');
    return value;
  }
  async function perform(intent: Intent) {
    const newNote = ownRecovery?.mode === 'missing' && intent.kind === 'create' && intent.draft.owner === owner
      && intent.draft.reply === null && intent.draft.body === draft.body && intent.draft.command !== draft.command;
    if (!alive.current || latest.current.disabled || operation.current || latest.current.owner !== owner || foreign
      || draft !== latest.current.draft || recovery !== latest.current.recovery
      || ownRecovery && !(ownRecovery.mode === 'retry' && intent === ownRecovery.intent) && !newNote) return;
    const token = {}, started = owner; operation.current = token; setPending(true); setNotice('');
    try {
      if (intent.kind === 'delete') await remove.mutateAsync({ postId, noteId: intent.note.id, revision: intent.note.revision });
      else {
        const result = checkedNote(intent.kind === 'create'
          ? await create.mutateAsync({ postId, input: { command_key: intent.draft.command, client_id: clientId, body: intent.draft.body, reply_to: intent.draft.reply } })
          : await update.mutateAsync({ postId, noteId: intent.note.id, input: { revision: intent.note.revision, body: intent.body, resolved: intent.resolved } }));
        if (result.body !== (intent.kind === 'create' ? intent.draft.body : intent.body)
          || result.reply_to !== (intent.kind === 'create' ? intent.draft.reply : intent.note.reply_to)
          || result.resolved !== (intent.kind === 'create' ? false : intent.resolved)
          || intent.kind === 'update' && result.id !== intent.note.id) throw new Error('Unconfirmed note receipt');
      }
      if (!live(token, started)) return;
      setRecovery(undefined);
      if (intent.kind === 'create' || intent.kind === 'update' && intent.clear) setDraft({ owner: started, body: '', reply: null, command: createPostCommandKey() });
      // A failed refresh must never turn a confirmed mutation into a replay.
      try { await notes.refetch(); if (offset > 0) await more.refetch(); } catch { if (live(token, started)) setNotice(__('Could not load authoring notes')); }
    } catch (error) {
      if (live(token, started)) {
        setRecovery({ owner: started, intent, uncertain: Boolean(ownRecovery?.uncertain) || !(error instanceof ApiError && error.status >= 400 && error.status < 500), mode: 'reload' });
        setNotice(error instanceof ApiError && error.status === 409 ? __('This note changed. Reload notes before trying again.') : __('The note could not be confirmed. Your text is retained. Retry the same operation.'));
      }
    } finally { if (operation.current === token) { operation.current = undefined; if (alive.current) setPending(false); } }
  }
  async function reload() {
    if (!alive.current || latest.current.disabled || operation.current || latest.current.owner !== owner || foreign) return;
    const token = {}, started = owner, previous = ownRecovery; operation.current = token; setPending(true);
    try {
      const first = await notes.refetch(); if (first.error) throw first.error;
      validateOperationResponse('listAdminBlockNotes', 200, first.data);
      const initial = first.data!;
      if (initial.page.limit !== 50) throw new Error('Unexpected notes recovery page');
      const collected = initial.items.map(checkedNote);
      // The database caps each Page at two bounded authoring result pages.
      if (initial.page.total > collected.length) {
        const second = await secondPage.refetch(); if (second.error) throw second.error;
        validateOperationResponse('listAdminBlockNotes', 200, second.data);
        if (second.data!.page.limit !== 50 || second.data!.page.total !== initial.page.total || second.data!.page.offset !== 50) throw new Error('Notes changed during recovery');
        collected.push(...second.data!.items.map(checkedNote));
      }
      if (initial.page.offset !== 0 || collected.length !== initial.page.total || new Set(collected.map(note => note.id)).size !== collected.length) throw new Error('Incomplete notes recovery');
      if (!live(token, started)) return;
      setOffset(0); setNotice('');
      if (!previous) return;
      const intent = previous.intent;
      if (intent.kind === 'create') {
        // Only exact command replay can identify a committed create, even if its
        // parent thread was subsequently resolved or removed.
        const parentAvailable = !intent.draft.reply || collected.some(note => note.id === intent.draft.reply && !note.reply_to && !note.resolved);
        setRecovery({ ...previous, mode: previous.uncertain || parentAvailable ? 'retry' : 'missing' });
      } else {
        const current = collected.find(note => note.id === intent.note.id);
        if (intent.kind === 'delete' || !intent.clear) setRecovery(undefined);
        else if (!current || current.reply_to && !collected.some(note => note.id === current.reply_to && !note.reply_to && !note.resolved)) setRecovery({ ...previous, mode: 'missing' });
        else if (previous.uncertain && current.body === intent.body && current.resolved === intent.resolved) {
          setRecovery(undefined); setDraft({ owner: started, body: '', reply: null, command: createPostCommandKey() });
        } else {
          setRecovery(undefined); setDraft(previousDraft => ({ ...previousDraft, note: current }));
        }
      }
    } catch { if (live(token, started)) setNotice(__('Could not load authoring notes')); }
    finally { if (operation.current === token) { operation.current = undefined; if (alive.current) setPending(false); } }
  }
  const change = (body: string) => { if (alive.current && !latest.current.disabled && !operation.current && latest.current.owner === owner && !latest.current.recovery && !foreign) setDraft(current => ({ owner, body, reply: current.owner === owner ? current.reply : null, command: current.owner === owner ? current.command : createPostCommandKey(), note: current.owner === owner ? current.note : undefined })); };
  const mutate = (note: BlockAuthoringNote, resolved: boolean) => perform({ kind: 'update', note, body: note.body, resolved, clear: false });
  const blocked = frozen || Boolean(ownRecovery);
  return <section aria-label={__('Authoring notes')} className="grid gap-3">
    <p className="text-sm">{__('Notes are visible to authorized Page editors and are never published.')}</p>
    {foreign && <><ErrorState title={__('Unsaved note belongs to another block')} /><p>{__('Discard that text before editing this block.')}</p><Button type="button" disabled={disabled || pending} onClick={clearDraft}>{__('Discard note')}</Button></>}
    {query.isLoading && <LoadingState />}
    {query.isError && <ErrorState title={__('Could not load authoring notes')} />}
    {notice && <p role="alert">{notice}</p>}
    {(ownRecovery || query.isError || notice) && <Button type="button" disabled={frozen} onClick={() => void reload()}>{__('Reload notes')}</Button>}
    {ownRecovery?.mode === 'missing' && <><p role="alert">{__('This note or thread is no longer available. Your text is kept.')}</p><Button type="button" disabled={frozen || !draft.body.trim() || Array.from(draft.body).length > 2000} onClick={() => void perform({ kind: 'create', draft: { owner, body: draft.body, reply: null, command: createPostCommandKey() } })}>{__('Save as a new note')}</Button></>}
    {rows.map(note => <article key={note.id} className="grid gap-2 rounded-[var(--site-card-radius)] border border-[var(--border)] p-3" aria-label={note.reply_to ? __('Note reply') : __('Authoring note')}>
      <p className="text-sm font-medium">{note.author_display_name}</p>
      <p className="whitespace-pre-wrap break-words">{note.body}</p>
      {note.resolved && <p role="status">{__('Resolved')}</p>}
      <div className="flex flex-wrap gap-2">
        {!note.reply_to && <><Button type="button" size="sm" disabled={blocked || note.resolved || Boolean(draft.body)} onClick={() => startDraft({ owner, body: '', reply: note.id, command: createPostCommandKey() })}>{__('Reply')}</Button><Button type="button" size="sm" disabled={blocked || Boolean(draft.body)} onClick={() => void mutate(note, !note.resolved)}>{__(note.resolved ? 'Reopen thread' : 'Resolve thread')}</Button></>}
        <Button type="button" size="sm" disabled={blocked || Boolean(draft.body)} onClick={() => startDraft({ owner, body: note.body, reply: note.reply_to, note, command: createPostCommandKey() })}>{__('Edit note')}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={blocked || Boolean(draft.body)} onClick={() => { if (window.confirm(__('Delete this note and its replies?'))) void perform({ kind: 'delete', note }); }}>{__('Delete note')}</Button>
      </div>
    </article>)}
    <div className="flex gap-2"><Button type="button" size="sm" disabled={blocked || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 50))}>{__('Previous')}</Button><Button type="button" size="sm" disabled={blocked || !query.data || offset + 50 >= query.data.page.total} onClick={() => setOffset(value => value + 50)}>{__('Next')}</Button></div>
    <fieldset disabled={frozen} className="grid gap-2">
      <label className="grid gap-1"><span>{__(draft.reply ? 'Reply text' : 'Note text')}</span><Textarea value={draft.owner === owner ? draft.body : ''} readOnly={Boolean(ownRecovery)} maxLength={4000} rows={4} onChange={event => change(event.currentTarget.value)} /></label>
      <p className="text-sm">{__('Maximum 2,000 characters.')}</p>
    </fieldset>
    {(draft.body || draft.reply || draft.note || ownRecovery) && <Button type="button" variant="ghost" disabled={frozen} onClick={clearDraft}>{__('Cancel')}</Button>}
    <Button type="button" disabled={frozen || Boolean(ownRecovery && ownRecovery.mode !== 'retry') || !draft.body.trim() || Array.from(draft.body).length > 2000} onClick={() => void perform(ownRecovery?.mode === 'retry' ? ownRecovery.intent : draft.note
      ? { kind: 'update', note: draft.note, body: draft.body, resolved: draft.note.resolved, clear: true }
      : { kind: 'create', draft })}>{__('Save note')}</Button>
  </section>;
}
