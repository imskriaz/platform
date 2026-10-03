import { ApiError, useAdminEnvironment, type PluginApplicationDescriptor, type PluginApplicationSettings } from '@platform/api-client';
import { type PluginField, type PluginOperation, type PluginScalar } from '@platform/extensions';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Textarea, NativeSelect, Card, CardContent, ErrorState, LoadingState } from '@platform/ui';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { AdminShell } from '@/components/admin-v2/AdminShell';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { canAccessAdminArea } from '@/lib/adminAccess';
import { WebsiteNotFound } from '@/components/WebsiteNotFound';
import { usePublicLocalization } from '@/components/PublicLocalization';
import { applicationKeys, usePluginApplication, usePluginApplicationSettings } from './application-api';
import { PluginSettingsEditor } from './PluginSettingsEditor';
import { PluginUiHost } from './trusted-ui/PluginUiHost';
import { ExtensionLocalizationProvider, useExtensionTranslations, useExtensionCatalogState } from './owner-localization';
import { PluginOperationRecovery, usePluginOperationRecovery } from './PluginOperationRecovery';

export function InstalledPluginWorkspace({ pluginKey }: { pluginKey: string }) {
  const { translate: __ } = usePublicLocalization();
  const environment = useAdminEnvironment();
  const descriptor = usePluginApplication(pluginKey);
  if (environment.isLoading || descriptor.isLoading) return <LoadingState message={__('Loading workspace')} />;
  if (denied(environment.error) || denied(descriptor.error) || environment.data && !canAccessAdminArea(environment.data, 'site')) return <WebsiteNotFound />;
  if (environment.error || descriptor.error || !environment.data || !descriptor.data) return <ErrorState title={__('Extension unavailable')} onRetry={() => { void environment.refetch(); void descriptor.refetch(); }} />;
  return (
    <AdminShell area="site" destination={`extension:${pluginKey}`} environment={environment.data} profileEnabled={false} membershipsEnabled={false}>
      <ExtensionLocalizationProvider textDomain={descriptor.data.text_domain}><PluginOperationRecovery key={`${environment.data.user.id}:${environment.data.network_id}:${environment.data.site_id}:${pluginKey}:${descriptor.data.version}:${descriptor.data.activation_generation}`} environment={environment.data} descriptor={descriptor.data}><PluginApplication descriptor={descriptor.data} /></PluginOperationRecovery></ExtensionLocalizationProvider>
    </AdminShell>
  );
}

function PluginApplication({ descriptor }: { descriptor: PluginApplicationDescriptor }) {
  const __ = useAdminTranslations();
  const ownerTranslate = useExtensionTranslations();
  const catalog = useExtensionCatalogState(descriptor.text_domain);
  const [parameters, setParameters] = useSearchParams();
  const application = descriptor.application;
  const selected = parameters.get('screen') ?? application.screens[0]?.key;
  const settingsSelected = parameters.get('section') === 'settings';
  const settings = usePluginApplicationSettings(descriptor.plugin_key, !settingsSelected);
  const screen = application.screens.find((candidate) => candidate.key === selected);
  const operation = application.operations.find((candidate) => candidate.key === screen?.operationKey);
  const select = (change: { screen?: string; section?: string }) => {
    const next = new URLSearchParams(parameters);
    next.delete('screen'); next.delete('section');
    if (change.screen) next.set('screen', change.screen);
    if (change.section) next.set('section', change.section);
    setParameters(next);
  };
  return (
    <AdminWorkspace title={ownerTranslate(application.label)} description="">
      {catalog.unavailable && <ErrorState title={__('Translations unavailable. Original text is shown.')} onRetry={catalog.retry} />}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span>{__('Workspace')}</span>
          <NativeSelect value={settingsSelected ? '' : selected} onChange={(event) => select({ screen: event.target.value })}>
            {settingsSelected && <option value="" disabled>{__('Settings')}</option>}
            {application.screens.map((item) => <option key={item.key} value={item.key}>{ownerTranslate(item.label)}</option>)}
          </NativeSelect>
        </label>
        {application.settings.length > 0 && <Button type="button" variant="outline" aria-pressed={settingsSelected} onClick={() => select({ section: 'settings' })}>{__('Settings')}</Button>}
      </div>
      {!settingsSelected && settings.error && settings.data && <ErrorState title={__('Settings could not be refreshed.')} onRetry={() => { void settings.refetch(); }} />}
      {settingsSelected ? <PluginSettingsEditor descriptor={descriptor} /> : settings.isLoading ? <LoadingState message={__('Loading settings…')} />
        : denied(settings.error) ? <WebsiteNotFound />
          : !settings.data ? <ErrorState title={__('Extension unavailable')} onRetry={() => { void settings.refetch(); }} />
            : descriptor.ui && screen && descriptor.ui.screens.includes(screen.key) ? <PluginUiHost key={`${descriptor.activation_generation}:${descriptor.ui.generation}:${screen.key}`} descriptor={descriptor} screenKey={screen.key} settings={settings.data} />
                : operation ? <PluginOperationForm key={operation.key} descriptor={descriptor} operation={operation} settings={settings.data} />
                : <WebsiteNotFound />}
    </AdminWorkspace>
  );
}

function useRequestCancellation() {
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => active.current?.abort(), []);
  return () => {
    active.current?.abort();
    active.current = new AbortController();
    return active.current.signal;
  };
}

function PluginOperationForm({ descriptor, operation, settings }: { descriptor: PluginApplicationDescriptor; operation: PluginOperation; settings: PluginApplicationSettings }) {
  const __ = useAdminTranslations();
  const ownerTranslate = useExtensionTranslations();
  const queryClient = useQueryClient();
  const requestSignal = useRequestCancellation();
  const [values, setValues] = useState<Record<string, PluginScalar>>(() => initialValues(operation.input));
  const { commands, execute, setDirty } = usePluginOperationRecovery();
  useEffect(() => () => setDirty(false), [setDirty]);
  const invoke = useMutation({
    retry: false,
    mutationFn: async () => {
      const signal = requestSignal(); signal.throwIfAborted();
      const command = commands.input(operation.key, settings.revision, values);
      return execute(operation.key, command, signal);
    },
    onSuccess: (result) => {
      if (result.version !== descriptor.version) { invoke.reset(); void queryClient.invalidateQueries({ queryKey: applicationKeys.descriptor(descriptor.plugin_key) }); }
    },
  });
  const stale = invoke.error instanceof ApiError && invoke.error.status === 409;
  const resetInvocation = invoke.reset;
  useEffect(() => { resetInvocation(); }, [settings.revision, resetInvocation]);
  const inaccessible = denied(invoke.error);
  if (inaccessible) return <WebsiteNotFound />;
  return (
    <Card><CardContent className="space-y-4 pt-4">
      <h2 className="text-lg font-semibold">{ownerTranslate(operation.label)}</h2>
      <form className="grid gap-3" aria-busy={invoke.isPending} onSubmit={(event) => { event.preventDefault(); if (!invoke.isPending && !stale) invoke.mutate(); }}>
        {operation.input.map((field) => <ScalarField key={field.key} field={field} value={values[field.key]!} disabled={invoke.isPending} onChange={(value) => { setDirty(true); if (!stale) invoke.reset(); setValues((current) => ({ ...current, [field.key]: value })); }} />)}
        <div><Button disabled={invoke.isPending || stale} type="submit">{__('Run')}</Button></div>
      </form>
      {invoke.error && <div role="alert" className="space-y-2 text-[var(--danger)]"><p>{stale ? __('The extension changed. Reload before running again.') : __('The request could not be completed.')}</p><Button variant="outline" type="button" onClick={() => { void queryClient.invalidateQueries({ queryKey: applicationKeys.descriptor(descriptor.plugin_key) }); }}>{__('Reload latest')}</Button></div>}
      {invoke.data && invoke.data.version === descriptor.version && <section aria-live="polite" className="space-y-2"><h3 className="font-semibold">{__('Result')}</h3><dl className="grid gap-2">{operation.output.map((field) => <div key={field.key}><dt className="text-sm text-[var(--text-secondary)]">{ownerTranslate(field.label)}</dt><dd className="whitespace-pre-wrap break-words text-[var(--text-primary)]">{typeof invoke.data.output[field.key] === 'boolean' ? __(invoke.data.output[field.key] ? 'Yes' : 'No') : String(invoke.data.output[field.key])}</dd></div>)}</dl></section>}
    </CardContent></Card>
  );
}

function ScalarField({ field, value, disabled, onChange }: { field: PluginField; value: PluginScalar; disabled: boolean; onChange: (value: PluginScalar) => void }) {
  const ownerTranslate = useExtensionTranslations();
  const id = `extension-field-${field.key}`;
  return <label htmlFor={id} className="grid gap-1 text-sm text-[var(--text-primary)]"><span className="font-medium">{ownerTranslate(field.label)}</span>{field.kind === 'boolean'
    ? <input id={id} type="checkbox" className="size-5 accent-[var(--accent)]" checked={value === true} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    : field.kind === 'text' ? <Textarea id={id} maxLength={field.maxLength} value={String(value)} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
    : <Input id={id} required type={field.kind === 'integer' ? 'number' : 'text'} min={field.minimum} max={field.maximum} maxLength={field.maxLength} step={field.kind === 'integer' ? 1 : undefined} value={String(value)} disabled={disabled} onChange={(event) => onChange(field.kind === 'integer' ? event.target.value === '' ? '' : Number(event.target.value) : event.target.value)} />}</label>;
}

function initialValues(fields: readonly PluginField[]): Record<string, PluginScalar> {
  return Object.fromEntries(fields.map((field) => [field.key, field.kind === 'boolean' ? false : field.kind === 'integer' ? field.minimum ?? 0 : '']));
}

function denied(error: unknown) { return error instanceof ApiError && [401, 403, 404].includes(error.status); }
