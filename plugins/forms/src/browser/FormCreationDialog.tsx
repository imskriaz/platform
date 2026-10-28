'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Callout, Dialog, Flex, Select, Text, TextField, Theme } from '@radix-ui/themes';
import { createDialogFocusHandlers } from '@platform/ui';
import { createFormCreationCommandKey, formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import { useAdminTranslations } from './host.tsx';
import { createForm, deleteFormTemplate, FormApiError, getAdminFormCreation, listFormTemplates } from './api.ts';
import { formQueryKeys } from './hooks.ts';
import { formCreationFragment, pendingFormCreation, pendingFormTemplate } from './creationRecovery.ts';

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
  const focusHandlers = useRef<ReturnType<typeof createDialogFocusHandlers> | null>(null);
  focusHandlers.current ??= createDialogFocusHandlers();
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
  return <Theme asChild><span><Dialog.Root open={open} onOpenChange={(next) => next ? onOpenChange(true) : close()}>
    <Dialog.Content
      onOpenAutoFocus={(event) => focusHandlers.current!.open(event, undefined)}
      onCloseAutoFocus={(event) => focusHandlers.current!.close(event, undefined, true)}
      onEscapeKeyDown={(event) => { if (abort.current) event.preventDefault(); }}
      onInteractOutside={(event) => { if (abort.current) event.preventDefault(); }}
    >
      <Dialog.Title>{__(recovering ? 'Recover form creation' : 'Create form')}</Dialog.Title><Dialog.Description mb="4">{__(recovering
        ? 'Check whether the form was created, or retry with its original name. Dismissing this request can leave a form in the list.'
        : 'Start blank or choose a template. You can edit every field.')}</Dialog.Description>
        {invalid && <Callout.Root color="red" role="alert" mb="4"><Callout.Text>{__('The creation recovery address is invalid. Check the forms list before starting another form.')}</Callout.Text></Callout.Root>}
        {error && <Callout.Root color="red" role="alert" mb="4"><Callout.Text>{creationErrorMessage(error, __)}</Callout.Text></Callout.Root>}
        <form onSubmit={(event) => { event.preventDefault(); void run('create', commandKey); }}>
          <Flex direction="column" gap="3">
            <Flex direction="column" gap="1">
            <Text as="label" htmlFor="create-form-name" size="2" weight="medium">{__(recovering ? 'Original name' : 'Name')} <span aria-hidden="true">*</span></Text>
            <TextField.Root id="create-form-name" autoFocus required maxLength={200} value={name} readOnly={intent.current !== null} disabled={!!pending || invalid} onChange={(event) => setName(event.target.value)} />
            </Flex>
            <Flex direction="column" gap="1">
            <Text as="label" htmlFor="create-form-template" size="2" weight="medium">{__('Template')}</Text>
            <Select.Root value={templateKey || 'blank'} disabled={!!pending || recovering || templates.isFetching} onValueChange={(value) => setTemplateKey(value === 'blank' ? '' : value)}>
              <Select.Trigger id="create-form-template" aria-describedby="create-form-template-description" />
              <Select.Content>
                <Select.Item value="blank">{__('Blank form')}</Select.Item>
                {templates.data?.items.map(item => <Select.Item key={item.key} value={item.key}>{__(item.label)}</Select.Item>)}
                {templateKey && !templates.data?.items.some(item => item.key === templateKey) && <Select.Item value={templateKey}>{templateKey}</Select.Item>}
              </Select.Content>
            </Select.Root>
            <Text as="p" id="create-form-template-description" size="2" color="gray">{templates.isFetching ? __('Loading templates…') : templateKey ? __(templates.data?.items.find(item => item.key === templateKey)?.description ?? 'This template is unavailable. You can still check an accepted creation request.') : __('Add your own fields to an empty form.')}</Text>
            </Flex>
            {!recovering && selectedCustomTemplate && <Button type="button" color="red" variant="soft" disabled={!!pending} onClick={() => void removeTemplate()}>{__(pending === 'delete' ? 'Deleting template…' : 'Delete saved template')}</Button>}
            {templates.isError && <Flex wrap="wrap" align="center" gap="2" role="alert"><Text size="2">{__('Templates could not be loaded. You can create a blank form or retry.')}</Text><Button type="button" variant="soft" onClick={() => void templates.refetch()} disabled={!!pending || templates.isFetching}>{__('Retry')}</Button></Flex>}
          </Flex>
          <Flex justify="end" wrap="wrap" gap="3" mt="4">
            {pending ? <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>{__('Cancel request')}</Button>
              : <Button type="button" variant="outline" onClick={close}>{__('Close')}</Button>}
            {recovering && <Button type="button" variant="outline" disabled={!!pending} onClick={() => {
              if (abort.current) return;
              try { preserve(null); intent.current = null; setName(''); setTemplateKey(''); setError(''); onOpenChange(false); }
              catch { setError('clear'); }
            }}>{__('Dismiss request')}</Button>}
            {recovering && <Button type="button" variant="outline" disabled={!!pending || invalid} onClick={() => { if (commandKey) void run('lookup', commandKey); }}>{__('Check again')}</Button>}
            <Button type="submit" disabled={!!pending || invalid || !name.trim() || (!!templateKey && !templates.data?.items.some(item => item.key === templateKey))}>{__(pending === 'lookup' ? 'Checking…' : pending === 'create' ? 'Creating…' : recovering ? 'Retry creation' : 'Create form')}</Button>
          </Flex>
        </form>
    </Dialog.Content>
  </Dialog.Root></span></Theme>;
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
