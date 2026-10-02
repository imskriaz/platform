import { ApiError, useActiveLanguages, type PluginApplicationDescriptor, type PluginApplicationSettings } from '@platform/api-client';
import type { PluginScalar, PluginSetting } from '@platform/extensions';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, Button, Input, Textarea, Checkbox, NativeSelect, FieldGroup, ErrorState, LoadingState } from '@platform/ui';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { useExtensionTranslations } from './owner-localization';
import { applicationKeys, loadPluginApplicationSettings, mutatePluginApplicationSetting, usePluginApplicationSettings } from './application-api';
import { settingEditorPolicy, settingFieldCommand, settingsEditorLocale } from './setting-editor';

export function PluginSettingsEditor({ descriptor }: { descriptor: PluginApplicationDescriptor }) {
  const __ = useAdminTranslations(); const ownerTranslate = useExtensionTranslations();
  const [parameters, setParameters] = useSearchParams();
  const { locale, valid } = settingsEditorLocale(parameters);
  const invalid = !valid || parameters.getAll('setting').length > 1;
  const languages = useActiveLanguages({ retry: false, staleTime: 0 });
  const settings = usePluginApplicationSettings(descriptor.plugin_key, !invalid, locale);
  const selected = parameters.get('setting') ?? descriptor.application.settings[0]?.key;
  const field = descriptor.application.settings.find(({ key }) => key === selected);
  const select = (key: 'settings_locale' | 'setting', value: string) => {
    const next = new URLSearchParams(parameters); next.set('section', 'settings');
    if (value) next.set(key, value); else next.delete(key); setParameters(next);
  };
  const unavailableLocale = locale !== undefined && !languages.data?.some((language) => language.locale === locale);
  const permissionDenied = settings.error instanceof ApiError && [401, 403].includes(settings.error.status);
  let incomplete = false;
  if (settings.data && field) {
    try { settingEditorPolicy(field, settings.data); } catch { incomplete = true; }
  }
  return <Card><CardContent>
    <FieldGroup label={__('Settings')}>
      <label>{__('Language')}<NativeSelect aria-label={__('Language')} value={locale ?? ''} onChange={(event) => select('settings_locale', event.target.value)}>
        <option value="">{__('Primary language')}</option>
        {unavailableLocale && <option value={locale} disabled>{locale}</option>}
        {languages.data?.map((language) => <option key={language.locale} value={language.locale}>{language.name}</option>)}
      </NativeSelect></label>
      <label>{__('Setting')}<NativeSelect aria-label={__('Setting')} value={selected ?? ''} onChange={(event) => select('setting', event.target.value)}>
        {selected && !field && <option value={selected} disabled>{selected}</option>}
        {descriptor.application.settings.map((item) => <option key={item.key} value={item.key}>{ownerTranslate(item.label)}</option>)}
      </NativeSelect></label>
      {languages.error && <ErrorState title={__('Languages could not be refreshed.')} onRetry={() => { void languages.refetch(); }} />}
      {invalid || selected && !field ? <ErrorState title={__('Check the selected language or setting.')} />
        : permissionDenied ? <ErrorState title={__('Extension unavailable')} />
          : incomplete ? <ErrorState title={__('Settings could not be loaded.')} onRetry={() => { void settings.refetch(); }} />
          : settings.isLoading ? <LoadingState message={__('Loading settings…')} />
          : settings.error && !settings.data ? <ErrorState title={__('Settings could not be loaded.')} onRetry={() => { void settings.refetch(); void languages.refetch(); }} />
            : settings.data && field ? <SettingFieldEditor key={`${locale ?? 'primary'}:${field.key}`} descriptor={descriptor} field={field} snapshot={settings.data}
                readable={!settings.error} writable={!languages.error && !languages.isLoading && !unavailableLocale && !settings.error && descriptor.can_manage_settings} />
              : <p>{__('No settings are available.')}</p>}
    </FieldGroup>
  </CardContent></Card>;
}

function SettingFieldEditor({ descriptor, field, snapshot, writable, readable }: {
  descriptor: PluginApplicationDescriptor; field: PluginSetting; snapshot: PluginApplicationSettings; writable: boolean; readable: boolean;
}) {
  const __ = useAdminTranslations(); const ownerTranslate = useExtensionTranslations(); const cache = useQueryClient();
  const [base, setBase] = useState(snapshot);
  const policy = settingEditorPolicy(field, base);
  const [value, setValue] = useState<PluginScalar>(policy.initialValue);
  const [authoring, setAuthoring] = useState(false);
  const [reloadError, setReloadError] = useState(false); const [reloading, setReloading] = useState(false);
  const active = useRef<AbortController | undefined>(undefined); const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; active.current?.abort(); }; }, []);
  const begin = () => { active.current?.abort(); const controller = new AbortController(); active.current = controller; return controller.signal; };
  const accept = (saved: PluginApplicationSettings) => {
    setBase(saved); setValue(settingEditorPolicy(field, saved).initialValue); setAuthoring(false); setReloadError(false);
    cache.setQueryData(applicationKeys.settings(descriptor.plugin_key, saved.locale ?? undefined), saved);
  };
  const update = useMutation({ retry: false,
    mutationFn: async (action: 'override' | 'reset') => {
      const signal = begin();
      await cache.cancelQueries({ queryKey: applicationKeys.descriptor(descriptor.plugin_key) }); signal.throwIfAborted();
      const saved = await mutatePluginApplicationSetting(descriptor.plugin_key, field.key, settingFieldCommand(base, field, action, value), signal);
      signal.throwIfAborted(); return saved;
    },
    onSuccess: (saved) => {
      if (!alive.current) return;
      accept(saved); void cache.invalidateQueries({ queryKey: applicationKeys.descriptor(descriptor.plugin_key) });
    },
  });
  const dirty = authoring || value !== policy.initialValue;
  const stale = snapshot.revision !== base.revision || update.error instanceof ApiError && update.error.status === 409;
  const blocked = !writable || !readable || stale || update.isPending || update.isError || reloading || reloadError;
  useUnsavedChanges(dirty || update.isPending, __('Discard your unsaved changes?'));
  const reload = async () => {
    if (dirty && !window.confirm(__('Discard your unsaved changes?'))) return;
    const signal = begin(); setReloading(true); setReloadError(false);
    try {
      await cache.cancelQueries({ queryKey: applicationKeys.settings(descriptor.plugin_key, base.locale ?? undefined) });
      const latest = await loadPluginApplicationSettings(descriptor.plugin_key, signal, base.locale ?? undefined);
      signal.throwIfAborted(); if (!alive.current) return;
      accept(latest); update.reset();
    } catch { if (alive.current && !signal.aborted) setReloadError(true); }
    finally { if (alive.current && !signal.aborted) setReloading(false); }
  };
  const reset = () => {
    if (blocked || !policy.canReset) return;
    const message = base.locale === null && field.kind === 'text'
      ? __('Reset this setting? Its saved translations will also be removed.')
      : __('Remove this saved override?');
    if (window.confirm(message)) update.mutate('reset');
  };
  const editing = policy.canWrite && (policy.existing || authoring);
  const stateLabel = policy.state.source === 'site' ? __('Saved for this Site') : policy.state.source === 'network' ? __('Inherited from Network')
    : policy.state.source === 'platform' ? __('Inherited from Platform') : __('Default');
  const translationLabel = policy.state.translation_state === 'missing' ? __('Translation missing. Primary text is shown.')
    : policy.state.translation_state === 'saved' ? __('Saved translation') : policy.state.translation_state === 'primary' ? __('Primary language') : '';
  return <form aria-busy={update.isPending || reloading} onSubmit={(event) => {
    event.preventDefault(); if (!blocked && policy.canWrite && editing && dirty) update.mutate('override');
  }}>
    <FieldGroup label={ownerTranslate(field.label)} status={<>{stateLabel}{translationLabel && <p>{translationLabel} {policy.state.primary_locale}</p>}</>}
      actions={<>
        {editing ? <Button type="submit" disabled={blocked || !dirty}>{__('Save setting')}</Button>
          : policy.canWrite && <Button type="button" disabled={blocked} onClick={() => { setValue(field.default); setAuthoring(true); update.reset(); }}>
              {policy.localized ? __('Add translation') : __('Create local override')}</Button>}
        {policy.canReset && <Button type="button" variant="outline" disabled={blocked} onClick={reset}>{__('Reset')}</Button>}
        {authoring && <Button type="button" variant="ghost" disabled={update.isPending || reloading} onClick={() => { setAuthoring(false); setValue(policy.initialValue); }}>{__('Cancel')}</Button>}
      </>}>
      {!editing ? <output className="whitespace-pre-wrap break-words">{typeof base.values[field.key] === 'boolean' ? __(base.values[field.key] ? 'Yes' : 'No') : String(base.values[field.key])}</output>
        : field.kind === 'text' ? <Textarea aria-label={ownerTranslate(field.label)} maxLength={field.maxLength} value={String(value)} disabled={blocked} onChange={(event) => setValue(event.target.value)} />
          : field.kind === 'boolean' ? <Checkbox label={ownerTranslate(field.label)} checked={value === true} disabled={blocked} onChange={(event) => setValue(event.target.checked)} />
            : <Input aria-label={ownerTranslate(field.label)} required type="number" min={field.minimum} max={field.maximum} step={1} value={String(value)} disabled={blocked} onChange={(event) => setValue(event.target.value === '' ? '' : Number(event.target.value))} />}
      {policy.localized && !policy.local && <p>{__('Create a local override in the primary language before translating this setting.')}</p>}
      {update.isSuccess && <p role="status">{__('Setting saved.')}</p>}
      {(stale || update.error || reloadError || !readable) && <ErrorState title={stale ? __('This setting changed. Reload before saving.') : __('The result could not be confirmed. Reload before saving again.')}
        onRetry={() => { if (!update.isPending && !reloading) void reload(); }} />}
    </FieldGroup>
  </form>;
}
