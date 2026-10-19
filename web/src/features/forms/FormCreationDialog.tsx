'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input } from '@platform/ui';
import { createFormCreationCommandKey, formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { createForm, deleteFormTemplate, FormApiError, getAdminFormCreation, listFormTemplates } from './api';
import { formQueryKeys } from './hooks';
import { formCreationFragment, pendingFormCreation, pendingFormTemplate } from './creationRecovery';

type CreationError = '' | 'storage' | 'clear' | 'forbidden' | 'conflict' | 'capacity' | 'unconfirmed' | 'uncertain' | 'template';

export function FormCreationDialog({ open, onOpenChange, onCreated }: {
  open: boolean; onOpenChange: (open: boolean) => void; onCreated: (formId: string) => void | Promise<void>;
}) {
  const __ = useAdminTranslations();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [templateKey, setTemplateKey] = useState('');
  const templates = useQuery({ queryKey: ['forms', 'admin', 'templates'], queryFn: ({ signal }) => listFormTemplates(signal), enabled: open, retry: false });
  const [commandKey, setCommandKey] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState<'create' | 'lookup' | 'delete' | null>(null);
  const [error, setError] = useState<CreationError>('');
  const intent = useRef<{ name: string; templateKey: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const callbacks = useRef({ onOpenChange, onCreated, open });
  callbacks.current = { onOpenChange, onCreated, open };
  const restoreLookup = useRef<(key: string) => Promise<void>>(async () => {});

  const preserve = (key: string | null, template = templateKey) => {
    const url = new URL(window.location.href);
    url.hash = formCreationFragment(url.hash, key, template);
    window.history.replaceState(window.history.state, '', url);
    setCommandKey(key);
    setInvalid(false);
  };
  const run = async (kind: 'create' | 'lookup', existingKey: string | null) => {
    if (abort.current || (kind === 'create' && invalid)) return;
    const normalizedName = intent.current?.name ?? name.trim();
    const template = intent.current?.templateKey ?? templateKey;
    const selectedTemplate = templates.data?.items.find(item => item.key === template);
    if (kind === 'create' && !normalizedName) return;
    if (kind === 'create' && template && !selectedTemplate) return;
    const controller = new AbortController();
    abort.current = controller;
    setPending(kind);
    setError('');
    let dispatched = false;
    let key: string | null = existingKey;
    const deadline = window.setTimeout(() => controller.abort(), formCreationCommandPolicy.requestTimeoutMs);
    try {
      key ??= createFormCreationCommandKey();
      if (kind === 'create') preserve(key, template);
      else if (pendingFormCreation(window.location.hash) !== key) return;
      dispatched = true;
      if (kind === 'create') { intent.current = { name: normalizedName, templateKey: template }; setName(normalizedName); }
      const form = kind === 'create'
        ? await createForm({ command_key: key, name: normalizedName, ...(selectedTemplate ? { template_key: selectedTemplate.key } : {}) }, controller.signal)
        : await getAdminFormCreation(key, controller.signal);
      if (!mounted.current || abort.current !== controller || controller.signal.aborted || pendingFormCreation(window.location.hash) !== key || (kind === 'create' && pendingFormTemplate(window.location.hash) !== template)) return;
      queryClient.setQueryData(formQueryKeys.adminDetail(form.id), form);
      void queryClient.invalidateQueries({ queryKey: formQueryKeys.adminLists });
      await callbacks.current.onCreated(form.id);
      if (mounted.current) callbacks.current.onOpenChange(false);
    } catch (failure) {
      if (!mounted.current || abort.current !== controller || (dispatched && pendingFormCreation(window.location.hash) !== key)) return;
      setError(!dispatched ? 'storage'
        : failure instanceof FormApiError && failure.status === 403 ? 'forbidden'
        : failure instanceof FormApiError && failure.status === 409 ? 'conflict'
        : failure instanceof FormApiError && failure.status === 429 ? 'capacity'
        : kind === 'lookup' && failure instanceof FormApiError && failure.status === 404 ? 'unconfirmed' : 'uncertain');
    } finally {
      window.clearTimeout(deadline);
      if (abort.current === controller) {
        abort.current = null;
        if (mounted.current) setPending(null);
      }
    }
  };
  restoreLookup.current = (key) => run('lookup', key);
  useEffect(() => {
    if (!open) { abort.current?.abort(); abort.current = null; setPending(null); }
  }, [open]);
  useEffect(() => {
    mounted.current = true;
    const restore = () => {
      abort.current?.abort();
      abort.current = null;
      setPending(null);
      setError('');
      intent.current = null;
      setName('');
      setTemplateKey(pendingFormTemplate(window.location.hash) ?? '');
      const key = pendingFormCreation(window.location.hash);
      const malformed = !key && new URLSearchParams(window.location.hash.slice(1)).has('form-create');
      setCommandKey(key);
      setInvalid(malformed);
      if (key || malformed) callbacks.current.onOpenChange(true);
      if (key) void restoreLookup.current(key);
    };
    restore();
    window.addEventListener('popstate', restore);
    window.addEventListener('hashchange', restore);
    return () => {
      mounted.current = false;
      abort.current?.abort();
      abort.current = null;
      window.removeEventListener('popstate', restore);
      window.removeEventListener('hashchange', restore);
    };
  }, [location.key]);
  const close = () => {
    if (abort.current) return;
    onOpenChange(false);
    if (!commandKey && !invalid) { setName(''); setTemplateKey(''); setError(''); }
  };
  const recovering = !!commandKey || invalid;
  const selectedCustomTemplate = templates.data?.items.find((item) => item.key === templateKey && item.custom === true);
  const removeTemplate = async () => {
    if (!mounted.current || !callbacks.current.open || abort.current || recovering || !selectedCustomTemplate) return;
    if (navigator.onLine === false) { setError('template'); return; }
    if (!window.confirm(__('Delete this reusable template?'))) return;
    const controller = new AbortController();
    const address = window.location.href;
    abort.current = controller;
    setPending('delete');
    setError('');
    const deadline = window.setTimeout(() => controller.abort(), formCreationCommandPolicy.requestTimeoutMs);
    try {
      await deleteFormTemplate(selectedCustomTemplate.key, controller.signal);
      if (!mounted.current || !callbacks.current.open || abort.current !== controller || window.location.href !== address) return;
      if (controller.signal.aborted) { setError('template'); return; }
      setTemplateKey('');
      void queryClient.invalidateQueries({ queryKey: ['forms', 'admin', 'templates'] });
    } catch {
      if (mounted.current && callbacks.current.open && abort.current === controller && window.location.href === address) setError('template');
    } finally {
      window.clearTimeout(deadline);
      controller.abort();
      if (abort.current === controller) {
        abort.current = null;
        if (mounted.current) setPending(null);
      }
    }
  };
  return <Dialog open={open} onOpenChange={(next) => next ? onOpenChange(true) : close()}>
    <DialogContent closeDisabled={!!pending}>
      <DialogHeader><DialogTitle>{__(recovering ? 'Recover form creation' : 'Create form')}</DialogTitle><DialogDescription>{__(recovering
        ? 'Check whether the form was created, or retry with its original name. Dismissing this request can leave a form in the list.'
        : 'Start blank or choose a template. You can edit every field.')}</DialogDescription></DialogHeader>
      <DialogBody>
        {invalid && <p role="alert" className="mb-4">{__('The creation recovery address is invalid. Check the forms list before starting another form.')}</p>}
        {error && <p className="mb-4 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{creationErrorMessage(error, __)}</p>}
        <form onSubmit={(event) => { event.preventDefault(); void run('create', commandKey); }}>
          <label htmlFor="create-form-name" className="block text-[13px] font-semibold text-[var(--text-primary)]">{__(recovering ? 'Original name' : 'Name')} <span aria-hidden="true">*</span></label>
          <Input id="create-form-name" autoFocus required maxLength={200} value={name} readOnly={intent.current !== null} disabled={!!pending || invalid} className="mt-1 min-h-11 rounded-[2px]" onChange={(event) => setName(event.target.value)} />
          <label htmlFor="create-form-template" className="mt-3 block text-[13px] font-semibold text-[var(--text-primary)]">{__('Template')}</label>
          <select id="create-form-template" className="mt-1 min-h-11 w-full min-w-0 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[14px]" value={templateKey} disabled={!!pending || recovering || templates.isFetching} onChange={event => setTemplateKey(event.target.value)} aria-describedby="create-form-template-description">
            <option value="">{__('Blank form')}</option>
            {templates.data?.items.map(item => <option key={item.key} value={item.key}>{__(item.label)}</option>)}
            {templateKey && !templates.data?.items.some(item => item.key === templateKey) && <option value={templateKey}>{templateKey}</option>}
          </select>
          <p id="create-form-template-description" className="mt-1 text-[13px] text-[var(--text-secondary)]">{templates.isFetching ? __('Loading templates…') : templateKey ? __(templates.data?.items.find(item => item.key === templateKey)?.description ?? 'This template is unavailable. You can still check an accepted creation request.') : __('Add your own fields to an empty form.')}</p>
          {!recovering && selectedCustomTemplate && <Button type="button" variant="destructive" size="sm" className="mt-2 min-h-11" disabled={!!pending} onClick={() => void removeTemplate()}>{__(pending === 'delete' ? 'Deleting template…' : 'Delete saved template')}</Button>}
          {templates.isError && <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]" role="alert"><span>{__('Templates could not be loaded. You can create a blank form or retry.')}</span><Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void templates.refetch()} disabled={!!pending || templates.isFetching}>{__('Retry')}</Button></div>}
          <DialogFooter className="sm:flex-wrap [&>button]:min-h-11">
            {pending ? <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>{__('Cancel request')}</Button>
              : <Button type="button" variant="outline" onClick={close}>{__('Close')}</Button>}
            {recovering && <Button type="button" variant="outline" disabled={!!pending} onClick={() => {
              if (abort.current) return;
              try { preserve(null); intent.current = null; setName(''); setTemplateKey(''); setError(''); onOpenChange(false); }
              catch { setError('clear'); }
            }}>{__('Dismiss request')}</Button>}
            {recovering && <Button type="button" variant="outline" disabled={!!pending || invalid} onClick={() => { if (commandKey) void run('lookup', commandKey); }}>{__('Check again')}</Button>}
            <Button type="submit" disabled={!!pending || invalid || !name.trim() || (!!templateKey && !templates.data?.items.some(item => item.key === templateKey))}>{__(pending === 'lookup' ? 'Checking…' : pending === 'create' ? 'Creating…' : recovering ? 'Retry creation' : 'Create form')}</Button>
          </DialogFooter>
        </form>
      </DialogBody>
    </DialogContent>
  </Dialog>;
}

function creationErrorMessage(error: CreationError, __: ReturnType<typeof useAdminTranslations>): string {
  switch (error) {
    case 'storage': return __('The recovery address could not be saved. No form was requested.');
    case 'clear': return __('The recovery address could not be cleared.');
    case 'forbidden': return __('Your access changed before the form could be recovered.');
    case 'conflict': return __('This creation request expired or its original name or template does not match. Check the forms list.');
    case 'capacity': return __('Too many recent forms. Retry this request later.');
    case 'unconfirmed': return __('Creation is not confirmed. Retry with the original name to recover the same request.');
    case 'template': return __('The request could not be completed.');
    default: return __('The form may already exist. Check again or retry with the original name.');
  }
}
