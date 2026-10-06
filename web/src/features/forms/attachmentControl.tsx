import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, type FormControlRendererProps } from '@platform/ui';
import { decodeFieldValueKey } from '@platform/ui/form-occurrences';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { useSiteBasePath, useSiteHref } from '@/components/SitePathProvider';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';
import { discardFormAttachment, FormApiError, getFormAttachment, uploadFormAttachment } from './api';
import type { FormAttachment } from './types';
import { readAttachmentCommands, storeAttachmentCommand, type AttachmentCommand } from './attachmentRecovery';
import { AttachmentDownload } from './AttachmentDownload';

type AttachmentHost = { formId: string; revision: string; onBusy: (key: string, busy: boolean) => void };
const AttachmentContext = createContext<AttachmentHost | null>(null);
export function FormAttachments({ children, ...host }: AttachmentHost & { children: ReactNode }) {
  return <AttachmentContext.Provider value={host}>{children}</AttachmentContext.Provider>;
}
export const formAttachmentControls = Object.freeze({ file_upload: FormAttachmentControl });

function FormAttachmentControl({ adapter, controlId, describedBy, disabled, invalid, labelledBy, name, resolved, onChange }: FormControlRendererProps) {
  const host = useContext(AttachmentContext);
  if (!host) throw new Error('Missing Form attachment host');
  const { translate: __ } = usePublicLocalization();
  const siteHref = useSiteHref();
  const siteBasePath = useSiteBasePath();
  const [metadata, setMetadata] = useState<FormAttachment>();
  const [phase, setPhase] = useState<'checking' | 'uploading' | 'removing' | 'idle'>('checking');
  const [message, setMessage] = useState('');
  const [signIn, setSignIn] = useState(false);
  const controller = useRef<AbortController | undefined>(undefined);
  const command = useRef<AttachmentCommand | undefined>(undefined);
  const file = useRef<File | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const id = Array.isArray(resolved.value) && typeof resolved.value[0] === 'string' ? resolved.value[0] : undefined;
  const scope = `${siteBasePath}:${host.formId}:${name}`;
  const locked = disabled || resolved.readOnly;
  const busy = phase !== 'idle';

  useEffect(() => {
    host.onBusy(name, busy || Boolean(command.current && !metadata));
    return () => host.onBusy(name, false);
  }, [host, name, busy, metadata]);

  function remember(next?: AttachmentCommand) {
    storeAttachmentCommand(window.sessionStorage, scope, next);
    command.current = next;
  }

  function accept(value: FormAttachment) {
    const occurrence = decodeFieldValueKey(name);
    if (value.id !== command.current?.id || value.form_id !== host!.formId || value.field_key !== occurrence.fieldKey || JSON.stringify(value.occurrence_path) !== JSON.stringify(occurrence.occurrencePath)) throw new FormApiError(0, 'invalid_response');
    if (value.state !== 'ready') throw new FormApiError(409, 'attachment_not_ready');
    setMetadata(value);
    file.current = undefined;
    onChangeRef.current([value.id]);
    setMessage('');
    setSignIn(false);
  }

  async function run(operation: (signal: AbortSignal) => Promise<void>, nextPhase: typeof phase) {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setPhase(nextPhase);
    setMessage('');
    const timer = window.setTimeout(() => abort.abort(), formAttachmentPolicy.requestTimeoutMs);
    try { await operation(abort.signal); }
    catch (error) {
      if (!mounted.current || controller.current !== abort) return;
      setSignIn(error instanceof FormApiError && error.status === 401);
      setMessage(error instanceof FormApiError && error.status === 401
        ? __('Sign in again with the same account to recover your file.')
        : error instanceof FormApiError && error.status === 404
          ? __('This file is unavailable. Remove it and choose a file again.')
          : error instanceof FormApiError && error.status === 409 && error.code !== 'attachment_not_ready'
            ? __('The form or file changed. Remove this file, reload the form and choose it again.')
            : __('Your file could not be confirmed. Retry with the same file, or remove it before continuing.'));
    } finally {
      window.clearTimeout(timer);
      if (mounted.current && controller.current === abort) setPhase('idle');
    }
  }

  async function recoverOrUpload(signal: AbortSignal) {
    const pending = command.current;
    if (!pending) return;
    let existing: FormAttachment | undefined;
    try { existing = await getFormAttachment(host!.formId, pending.id, signal); }
    catch (error) { if (!(error instanceof FormApiError && error.status === 404)) throw error; }
    if (signal.aborted) return;
    // A reselected file must replay POST even if GET found a ready object;
    // the server fingerprint rejects a different file under the same identity.
    if (existing?.state === 'ready' && !file.current) { accept(existing); return; }
    if (!file.current) throw new FormApiError(409, 'attachment_not_ready');
    const occurrence = decodeFieldValueKey(name);
    const uploaded = await uploadFormAttachment(host!.formId, pending.id, {
      revision: pending.revision, field_key: occurrence.fieldKey, occurrence_path: [...occurrence.occurrencePath], file: file.current,
    }, signal);
    if (!signal.aborted && mounted.current) accept(uploaded);
  }

  useEffect(() => {
    mounted.current = true;
    try {
      const stored = readAttachmentCommands(window.sessionStorage)[scope];
      command.current = id ? { id, revision: host.revision } : stored;
      if (command.current) void run(recoverOrUpload, 'checking');
      else setPhase('idle');
    } catch { setMessage(__('File recovery storage is unavailable. Enable browser storage and reload before choosing a file.')); setPhase('idle'); }
    return () => { mounted.current = false; controller.current?.abort(); file.current = undefined; };
    // One controller belongs to this exact Form field occurrence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  useEffect(() => {
    if (!id && metadata) { setMetadata(undefined); command.current = undefined; }
    if (id && metadata?.id !== id && command.current?.id !== id) {
      command.current = { id, revision: host.revision };
      void run(recoverOrUpload, 'checking');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const remove = () => void run(async signal => {
    const pending = command.current;
    if (pending) {
      try { await discardFormAttachment(host.formId, pending.id, signal); }
      catch (error) { if (!(error instanceof FormApiError && error.status === 404)) throw error; }
    }
    if (signal.aborted || !mounted.current) return;
    remember();
    file.current = undefined;
    if (input.current) input.current.value = '';
    setMetadata(undefined);
    onChangeRef.current([]);
    setMessage('');
  }, 'removing');

  return <div className="min-w-0 space-y-2">
    {metadata && <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <AttachmentDownload attachment={metadata} className="min-w-0" />
      <span className="text-[var(--text-secondary)]">{__('{size} KB', { size: Math.ceil(metadata.size_bytes / 1024) })}</span>
    </div>}
    {!metadata && <input ref={input} id={controlId} name={name} type="file" className={adapter.controlClassName}
      aria-labelledby={labelledBy} aria-describedby={describedBy} aria-invalid={invalid || undefined}
      disabled={locked || busy} required={resolved.required && !id}
      onChange={event => {
        const selected = event.currentTarget.files?.[0];
        if (!selected) return;
        if (selected.size < 1 || selected.size > formAttachmentPolicy.maximumFileBytes) { setMessage(__('Choose a non-empty file up to {size} MB.', { size: formAttachmentPolicy.maximumFileBytes / (1024 * 1024) })); event.currentTarget.value = ''; return; }
        try {
          if (!command.current) remember({ id: createFormCreationCommandKey(), revision: host.revision });
          file.current = selected;
          void run(recoverOrUpload, 'uploading');
        } catch { setMessage(__('File recovery storage is unavailable. Enable browser storage and reload before choosing a file.')); event.currentTarget.value = ''; }
      }} />}
    {busy && <p role="status" className="text-sm">{phase === 'uploading' ? __('Uploading file…') : phase === 'removing' ? __('Removing file…') : __('Checking file…')}</p>}
    {message && <p role="alert" className="text-sm text-[var(--text-secondary)]">{message}</p>}
    <div className="flex flex-wrap gap-2">
      {busy && <Button type="button" variant="outline" onClick={() => controller.current?.abort()}>{__('Cancel')}</Button>}
      {!busy && !locked && command.current && !metadata && <Button type="button" variant="outline" onClick={() => void run(recoverOrUpload, 'checking')}>{__('Check or retry file')}</Button>}
      {!busy && !locked && (command.current || id) && <Button type="button" variant="outline" onClick={remove}>{__('Remove file')}</Button>}
      {signIn && <a className="inline-flex min-h-11 items-center underline" href={siteHref(`/login?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`)}`)}>{__('Sign in again')}</a>}
    </div>
  </div>;
}

